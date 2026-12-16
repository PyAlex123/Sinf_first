using System.Runtime.InteropServices;
using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The low-level keyboard and mouse hooks of a student's kiosk (stage 3, H3 and H4; CLAUDE.md §8), on a
/// thread of their own. A low-level hook runs on the thread that set it; Windows waits for it only
/// LowLevelHooksTimeout (well under a second) and, since Windows 7, silently removes a hook that is
/// late — after that no key is caught, the way out included (test 2026-12-16). The lesson window's
/// thread is busy with WebView2, the network and dialogs, so the hooks live here, where nothing else
/// runs, and are set again every few seconds in case Windows took them away all the same.
/// It cannot see Ctrl+Alt+Del or Win+L: those belong to Windows; the agent's policies empty them (6.4).
/// </summary>
internal sealed class InputGuard : IDisposable
{
    private static readonly TimeSpan Rearm = TimeSpan.FromSeconds(5);

    private const int WhKeyboardLl = 13;
    private const int WhMouseLl = 14;
    private const int WmKeyDown = 0x0100;
    private const int WmKeyUp = 0x0101;
    private const int WmSysKeyDown = 0x0104;
    private const int WmSysKeyUp = 0x0105;
    private const int WmTimer = 0x0113;
    private const int WmQuit = 0x0012;
    private const int WmApp = 0x8000;
    private const int MouseOn = WmApp + 1;
    private const int MouseOff = WmApp + 2;
    private const int LlkhfAltDown = 0x20;

    private const int VkShift = 0x10;
    private const int VkControl = 0x11;
    private const int VkLeftShift = 0xA0;
    private const int VkRightShift = 0xA1;
    private const int VkLeftControl = 0xA2;
    private const int VkRightControl = 0xA3;

    private readonly Action exitCombination;
    private readonly Action<string> log;
    // Kept in fields: a collected delegate would crash the process at the next key or mouse move.
    private readonly HookProc keyboardProc;
    private readonly HookProc mouseProc;
    private readonly Thread thread;
    private readonly ManualResetEventSlim started = new();

    // Touched only on the guard's thread.
    private IntPtr keyboardHook;
    private IntPtr mouseHook;
    private bool mouseWanted;
    private bool winDown;
    private bool ctrlDown;
    private bool shiftDown;
    private readonly HashSet<int> swallowedDown = [];

    private uint threadId;
    private volatile bool lockAll;

    /// <param name="exitCombination">Ctrl+Alt+Shift+F12; called on the guard's thread, so it only posts.</param>
    /// <param name="log">A line for kiosk.log; called on the guard's thread.</param>
    public InputGuard(Action exitCombination, Action<string> log)
    {
        this.exitCombination = exitCombination;
        this.log = log;
        keyboardProc = KeyboardProc;
        mouseProc = (code, message, data) => code >= 0 ? 1 : CallNextHookEx(IntPtr.Zero, code, message, data);
        thread = new Thread(Run)
        {
            IsBackground = true,
            Name = "Sinf input guard",
            // Keys must not wait for the lesson: a late hook is a removed hook.
            Priority = ThreadPriority.Highest,
        };
        thread.Start();
        started.Wait(TimeSpan.FromSeconds(5));
    }

    /// <summary>"Attention!" (H4): every key is swallowed but the administrator's combination.</summary>
    public bool LockAll
    {
        get => lockAll;
        set => lockAll = value;
    }

    /// <summary>"Attention!" (H4): no mouse movement or click reaches any window. Off, the mouse costs nothing.</summary>
    public bool LockMouse
    {
        set
        {
            if (threadId != 0)
            {
                PostThreadMessage(threadId, value ? MouseOn : MouseOff, IntPtr.Zero, IntPtr.Zero);
            }
        }
    }

    private void Run()
    {
        threadId = GetCurrentThreadId();
        // The thread's message queue exists from the first peek: messages posted to it are kept.
        PeekMessage(out _, IntPtr.Zero, 0, 0, 0);
        SetKeyboard();
        log(keyboardHook == IntPtr.Zero
            ? $"input guard: keyboard hook NOT set (error {Marshal.GetLastWin32Error()})"
            : "input guard: keyboard hook set");
        var timer = SetTimer(IntPtr.Zero, IntPtr.Zero, (uint)Rearm.TotalMilliseconds, IntPtr.Zero);
        started.Set();

        while (GetMessage(out var message, IntPtr.Zero, 0, 0) > 0)
        {
            switch (message.Message)
            {
                case WmTimer:
                    SetKeyboard();
                    if (mouseWanted)
                    {
                        SetMouse(true);
                    }

                    break;
                case MouseOn:
                    mouseWanted = true;
                    SetMouse(true);
                    break;
                case MouseOff:
                    mouseWanted = false;
                    SetMouse(false);
                    break;
            }
        }

        KillTimer(IntPtr.Zero, timer);
        SetMouse(false);
        if (keyboardHook != IntPtr.Zero)
        {
            UnhookWindowsHookEx(keyboardHook);
            keyboardHook = IntPtr.Zero;
        }
    }

    /// <summary>
    /// Sets a fresh keyboard hook and only then removes the old one, so no key slips between them.
    /// The modifiers are read again: a release missed while no hook was set must not stick.
    /// </summary>
    private void SetKeyboard()
    {
        var fresh = SetWindowsHookEx(WhKeyboardLl, keyboardProc, GetModuleHandle(null), 0);
        if (fresh == IntPtr.Zero)
        {
            if (keyboardHook == IntPtr.Zero)
            {
                log($"input guard: keyboard hook NOT set (error {Marshal.GetLastWin32Error()})");
            }

            return;
        }

        if (keyboardHook != IntPtr.Zero)
        {
            UnhookWindowsHookEx(keyboardHook);
        }

        keyboardHook = fresh;
        ctrlDown = IsPressed(VkControl);
        shiftDown = IsPressed(VkShift);
    }

    private void SetMouse(bool on)
    {
        if (on)
        {
            var fresh = SetWindowsHookEx(WhMouseLl, mouseProc, GetModuleHandle(null), 0);
            if (fresh == IntPtr.Zero)
            {
                log($"input guard: mouse hook NOT set (error {Marshal.GetLastWin32Error()})");
                return;
            }

            if (mouseHook != IntPtr.Zero)
            {
                UnhookWindowsHookEx(mouseHook);
            }

            mouseHook = fresh;
        }
        else if (mouseHook != IntPtr.Zero)
        {
            UnhookWindowsHookEx(mouseHook);
            mouseHook = IntPtr.Zero;
        }
    }

    private IntPtr KeyboardProc(int code, IntPtr message, IntPtr data)
    {
        if (code < 0)
        {
            return CallNextHookEx(IntPtr.Zero, code, message, data);
        }

        var info = Marshal.PtrToStructure<KbdLlHookStruct>(data);
        var key = (int)info.VkCode;
        var kind = (int)message;
        var down = kind is WmKeyDown or WmSysKeyDown;
        var up = kind is WmKeyUp or WmSysKeyUp;

        switch (key)
        {
            case KeyRules.LeftWin or KeyRules.RightWin:
                winDown = down;
                break;
            case VkLeftControl or VkRightControl or VkControl:
                ctrlDown = down;
                break;
            case VkLeftShift or VkRightShift or VkShift:
                shiftDown = down;
                break;
        }

        if (down)
        {
            var decision = KeyRules.Decide(
                key,
                ctrl: ctrlDown || IsPressed(VkControl),
                alt: (info.Flags & LlkhfAltDown) != 0,
                shift: shiftDown || IsPressed(VkShift),
                win: winDown,
                locked: lockAll);
            if (decision == KeyDecision.AskPassword)
            {
                try
                {
                    exitCombination();
                }
                catch (Exception error) when (error is InvalidOperationException or ObjectDisposedException)
                {
                    // The window is not there yet or any more; the key is swallowed all the same.
                }
            }

            if (decision != KeyDecision.Pass)
            {
                swallowedDown.Add(key);
                return 1;
            }
        }
        else if (up && swallowedDown.Remove(key))
        {
            // The release of a swallowed key is swallowed too, or Windows would act on it (Win opens Start on release).
            return 1;
        }

        return CallNextHookEx(IntPtr.Zero, code, message, data);
    }

    private static bool IsPressed(int key) => (GetAsyncKeyState(key) & 0x8000) != 0;

    public void Dispose()
    {
        if (threadId != 0)
        {
            PostThreadMessage(threadId, WmQuit, IntPtr.Zero, IntPtr.Zero);
            thread.Join(TimeSpan.FromSeconds(2));
        }

        started.Dispose();
    }

    private delegate IntPtr HookProc(int code, IntPtr message, IntPtr data);

    [StructLayout(LayoutKind.Sequential)]
    private struct KbdLlHookStruct
    {
        public uint VkCode;
        public uint ScanCode;
        public int Flags;
        public uint Time;
        public IntPtr ExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Msg
    {
        public IntPtr Window;
        public int Message;
        public IntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public int X;
        public int Y;
        public uint Private;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int hookId, HookProc proc, IntPtr module, uint threadId);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UnhookWindowsHookEx(IntPtr hook);

    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int key);

    [DllImport("user32.dll")]
    private static extern int GetMessage(out Msg message, IntPtr window, uint min, uint max);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool PeekMessage(out Msg message, IntPtr window, uint min, uint max, uint remove);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool PostThreadMessage(uint threadId, int message, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern IntPtr SetTimer(IntPtr window, IntPtr id, uint elapse, IntPtr timerProc);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool KillTimer(IntPtr window, IntPtr id);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string? name);
}
