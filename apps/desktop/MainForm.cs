using System.Diagnostics;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The whole app: one window with the Sinf teacher panel inside it. The interface is the web client that
/// ships in the package, shown by WebView2 — no external browser is ever opened (ADR-001, ADR-008).
/// </summary>
internal sealed class MainForm : Form
{
    private readonly AppPaths paths;
    private readonly WebView2 view = new() { Dock = DockStyle.Fill, Visible = false };
    private readonly Panel bar = new() { Dock = DockStyle.Top, Height = 40, BackColor = Palette.Surface };
    // The bar is quiet (K2): when the screen is repeated on the projector, the class sees it. The room
    // and how many of its computers are on the line; everything else is in one menu. One light line,
    // as the author approved it in the simulator (stage 10, S4; `TeacherBar.svelte`).
    private readonly Label titleLabel = new() { AutoSize = true, ForeColor = Palette.Text };
    private readonly RoundDot statusDot = new() { Color = Palette.LineStrong };
    private readonly Label statusLabel = new() { AutoSize = true, ForeColor = Palette.Muted };
    private readonly NativeButton roomButton = new("⚙  Кабинет", ButtonVariant.Ghost, ButtonSize.Sm);
    private readonly ContextMenuStrip roomMenu = new();
    private readonly ToolStripMenuItem addressItem = new("Адрес для учеников") { Enabled = false };
    private readonly ToolStripMenuItem schoolItem = new("Привязать к школе…");
    private readonly ToolStripMenuItem updateItem = new("Обновить материалы");
    private readonly ToolStripMenuItem keyItem = new("Ключ этого компьютера…") { Enabled = false };
    private readonly ToolStripMenuItem roomItem = new("Кабинет и код…");
    private readonly ToolStripMenuItem fullScreenItem = new("Во весь экран");
    /// <summary>Counts the computers on the line every two seconds; the beacon writes them down.</summary>
    private readonly System.Windows.Forms.Timer statusTimer = new() { Interval = 2000 };
    private SeenComputers computers = new();
    private string? lanUrl;
    /// <summary>Drawn from the room code (ADR-028): the beacon proves it in every answer.</summary>
    private RoomKey? roomKey;
    /// <summary>What the platform last said about this computer (unpaired by the school, …).</summary>
    private string? platformNote;
    private readonly Label splash = new()
    {
        Dock = DockStyle.Fill,
        TextAlign = ContentAlignment.MiddleCenter,
        Text = "Запускаем Sinf…",
        ForeColor = Palette.Text,
    };

    // When the start fails, the reason is on the screen: the end of the server's log, where it is
    // kept, and a second try. The author once had to dig the log out of AppData (pc-test.md 8.3).
    private readonly Panel failurePanel = new()
    {
        Dock = DockStyle.Bottom,
        Height = 280,
        Padding = new Padding(32, 0, 32, 24),
        Visible = false,
    };
    private readonly TextBox failureLog = new()
    {
        Dock = DockStyle.Fill,
        Multiline = true,
        ReadOnly = true,
        ScrollBars = ScrollBars.Vertical,
        BorderStyle = BorderStyle.FixedSingle,
        BackColor = Palette.Background,
        ForeColor = Palette.Text,
    };
    private readonly NativeButton openLogButton = new("Открыть журнал", ButtonVariant.Plain);
    private readonly NativeButton retryButton = new("Повторить", ButtonVariant.Accent);

    private HostConfig config;
    private readonly Platform platform;
    private ServerProcess? server;
    private ActivityBeat? beat;
    /// <summary>"Мой экран" (H14): this computer's screen for the class, while the teacher shows it.</summary>
    private ScreenShare? share;
    /// <summary>Answers student computers that look for this lesson on the network (ADR-014 §3).</summary>
    private TeacherBeacon? beacon;
    private TeacherIdentity? identity;
    /// <summary>The panel's WebView2 environment; the projector window shares it (one profile, one sign-in).</summary>
    private CoreWebView2Environment? webEnvironment;
    /// <summary>The projector window while it is open (K1).</summary>
    private ProjectorForm? projector;
    /// <summary>The small panel over other programs while the class sees this screen (K5).</summary>
    private TeacherPanel? teacherPanel;
    /// <summary>Looks twice a second, only while the screen is shown, whether Sinf is behind another program.</summary>
    private readonly System.Windows.Forms.Timer panelWatch = new() { Interval = 500 };
    /// <summary>The class is under "Attention!", as the lesson page last said (K5).</summary>
    private bool attentionOn;
    /// <summary>For the beacon's question to the lesson server; short, the student asks again in 5 s.</summary>
    private readonly HttpClient lockClient = new() { Timeout = TimeSpan.FromMilliseconds(700) };
    private FormWindowState beforeFullScreen = FormWindowState.Maximized;
    private bool fullScreen;

    public MainForm(AppPaths paths, HostConfig config)
    {
        this.paths = paths;
        this.config = config;
        platform = new Platform(message => BeginInvoke(() =>
        {
            platformNote = message;
            ShowStatus();
        }));

        Text = "Sinf";
        WindowState = FormWindowState.Maximized;
        MinimumSize = new Size(1024, 640);
        BackColor = Palette.Background;
        Font = new Font("Segoe UI", 9.75f);
        splash.Font = new Font("Segoe UI", 14f);
        try
        {
            Icon = new Icon(Path.Combine(paths.Root, "sinf.ico"));
        }
        catch (Exception error) when (error is IOException or ArgumentException)
        {
            // The window simply keeps the default icon.
        }

        BuildBar();
        BuildFailurePanel();
        Controls.Add(view);
        Controls.Add(splash);
        Controls.Add(failurePanel);
        Controls.Add(bar);
        bar.Visible = false;
    }

    private void BuildBar()
    {
        var left = new FlowLayoutPanel
        {
            Dock = DockStyle.Left,
            AutoSize = true,
            FlowDirection = FlowDirection.LeftToRight,
            Padding = new Padding(16, 0, 12, 0),
            WrapContents = false,
        };
        titleLabel.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
        titleLabel.Margin = new Padding(0, 11, 16, 0);
        statusDot.Margin = new Padding(0, 16, 8, 0);
        statusLabel.Margin = new Padding(0, 11, 0, 0);
        ShowTitle();
        left.Controls.Add(titleLabel);
        left.Controls.Add(statusDot);
        left.Controls.Add(statusLabel);
        // "ПК на связи" opens the list of the room's computers (K4).
        statusLabel.Cursor = Cursors.Hand;
        statusLabel.Click += (_, _) => ShowComputers();

        var right = new FlowLayoutPanel
        {
            Dock = DockStyle.Right,
            AutoSize = true,
            FlowDirection = FlowDirection.RightToLeft,
            Padding = new Padding(8, 2, 8, 0),
            WrapContents = false,
        };
        roomButton.Click += (_, _) => roomMenu.Show(roomButton, new Point(0, roomButton.Height));
        right.Controls.Add(roomButton);

        roomMenu.Font = new Font("Segoe UI", 10.5f);
        roomMenu.Renderer = new NativeMenuRenderer();
        roomMenu.Padding = new Padding(4);
        addressItem.Click += (_, _) => CopyAddress();
        schoolItem.Click += (_, _) => PairWithSchool();
        updateItem.Click += async (_, _) => await UpdateContentAsync(manual: true).ConfigureAwait(true);
        keyItem.Click += (_, _) => ShowKey();
        roomItem.Click += (_, _) => ShowRoom(firstRun: false);
        fullScreenItem.Click += (_, _) => ToggleFullScreen();
        // In groups, as in the simulator: the room, its computers and programs, the school, the window.
        roomMenu.Items.AddRange(
        [
            addressItem,
            roomItem,
            new ToolStripSeparator(),
            new ToolStripMenuItem("Компьютеры кабинета…", null, (_, _) => ShowComputers()),
            new ToolStripMenuItem("Пароль учеников…", null, (_, _) => SetExitPassword()),
            new ToolStripMenuItem("Программы кабинета…", null, (_, _) => ShowRoomApps()),
            new ToolStripSeparator(),
            schoolItem,
            updateItem,
            new ToolStripMenuItem("Пароль демо-учётки…", null, (_, _) => ShowDemoPassword()),
            keyItem,
            new ToolStripSeparator(),
            fullScreenItem,
            new ToolStripMenuItem("Обновить страницу", null, (_, _) => view.CoreWebView2?.Reload()),
            new ToolStripMenuItem("Журнал работы", null, (_, _) => OpenLog()),
        ]);

        statusTimer.Tick += (_, _) => ShowStatus();
        panelWatch.Tick += (_, _) => PlaceTeacherPanel();
        bar.Controls.Add(left);
        bar.Controls.Add(right);
        bar.Paint += (_, e) =>
        {
            using var line = new Pen(Palette.Line);
            e.Graphics.DrawLine(line, 0, bar.Height - 1, bar.Width, bar.Height - 1);
        };
    }

    /// <summary>"Sinf · Кабинет 204": which room this window runs (K2).</summary>
    private void ShowTitle()
    {
        titleLabel.Text = string.IsNullOrWhiteSpace(config.RoomName) ? "Sinf · ПК учителя" : $"Sinf · {config.RoomName}";
    }

    /// <summary>
    /// The room's code (ADR-028, K3): made once, at the first start of this version, and kept. A new
    /// code is made only from the room's window, by the teacher.
    /// </summary>
    /// <returns>True when the code was just made: the room's window is shown at this start.</returns>
    private bool EnsureRoomCode()
    {
        var made = false;
        if (!Core.RoomCode.TryNormalize(config.RoomCode, out _))
        {
            config = config with { RoomCode = Core.RoomCode.New() };
            HostConfig.Save(paths, config);
            made = true;
        }

        roomKey = RoomKey.From(config.RoomCode);
        roomItem.Text = $"Кабинет и код: {Core.RoomCode.Format(config.RoomCode!)}…";
        return made;
    }

    /// <summary>The room's name and code; at the first start it comes by itself.</summary>
    private void ShowRoom(bool firstRun)
    {
        using var dialog = new RoomWizard(config.RoomName, config.RoomCode!, firstRun);
        if (dialog.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        config = config with { RoomName = dialog.RoomName, RoomCode = dialog.RoomCode };
        HostConfig.Save(paths, config);
        ShowTitle();
        EnsureRoomCode();
    }

    /// <summary>
    /// "Программы кабинета" (K8, ADR-029): the room's own programs beyond the eight. Saved in this
    /// computer's settings, where the lesson server reads them at the start of the next lesson.
    /// </summary>
    private void ShowRoomApps()
    {
        using var dialog = new RoomAppsDialog(config.RoomApps ?? []);
        if (dialog.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        config = config with { RoomApps = dialog.Apps };
        HostConfig.Save(paths, config);
    }

    /// <summary>
    /// The second line of the bar: the room's computers on the line (K2), or why students cannot
    /// reach this one. The beacon writes down who asked; a newcomer is saved for the next run.
    /// </summary>
    private void ShowStatus()
    {
        string text;
        var warning = false;
        if (lanUrl is null)
        {
            text = "Сеть не найдена — ученики не смогут подключиться";
            warning = true;
        }
        else if (beacon is null)
        {
            text = "Поиск по сети недоступен — ученики вводят адрес (⚙ Кабинет → Адрес)";
            warning = true;
        }
        else
        {
            var (online, known) = computers.Count(DateTimeOffset.UtcNow);
            text = known == 0 ? "ПК учеников ещё не подключались" : $"ПК на связи: {online} из {known}";
            // The lesson page shows the same in its class block (K6).
            PostToPanel(new { type = "computers", online, known });
        }

        if (!string.IsNullOrWhiteSpace(platformNote))
        {
            text += $" · {platformNote}";
        }

        statusLabel.Text = text;
        statusLabel.ForeColor = warning ? Palette.Danger : Palette.Muted;
        statusDot.Color = warning ? Palette.Danger : beacon is not null && computers.Count(DateTimeOffset.UtcNow).Online > 0 ? Palette.Ok : Palette.LineStrong;
        statusDot.Invalidate();
        if (computers.TakeChanged())
        {
            SaveComputers();
        }
    }

    private void ShowComputers()
    {
        using var dialog = new RoomComputersDialog(computers, config.RoomCode);
        dialog.ShowDialog(this);
        ShowStatus();
    }

    private void LoadComputers()
    {
        try
        {
            computers = File.Exists(paths.ComputersFile)
                ? SeenComputers.Parse(File.ReadAllText(paths.ComputersFile))
                : new SeenComputers();
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            computers = new SeenComputers();
        }
    }

    private void SaveComputers()
    {
        try
        {
            File.WriteAllText(paths.ComputersFile, computers.Serialize());
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            // The count still works; the list is only not kept until the next run.
        }
    }

    private void ShowDemoPassword()
    {
        MessageBox.Show(
            this,
            $"Демо-учётка: demo@sinf.local\nПароль: {config.TeacherPassword}\n\nВойти ею можно только на этом компьютере.",
            "Sinf",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    /// <summary>The key a new student computer shows when it meets this one (H9): the two must match.</summary>
    private void ShowKey()
    {
        if (identity is null)
        {
            return;
        }

        MessageBox.Show(
            this,
            $"Ключ этого компьютера: {TeacherIdentity.Fingerprint(identity.PublicKey)}\n\n"
            + "Когда новый ПК ученика находит учителя, он показывает ключ. Если ключи совпадают — это ваш компьютер.",
            "Sinf",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    private void BuildFailurePanel()
    {
        failureLog.Font = new Font("Consolas", 9.75f);
        var buttons = new FlowLayoutPanel
        {
            Dock = DockStyle.Top,
            AutoSize = true,
            Padding = new Padding(0, 0, 0, 8),
            WrapContents = false,
        };
        foreach (var button in new Button[] { retryButton, openLogButton })
        {
            button.Margin = new Padding(0, 0, 8, 0);
            buttons.Controls.Add(button);
        }

        openLogButton.Click += (_, _) => OpenLog();
        retryButton.Click += async (_, _) => await StartAsync().ConfigureAwait(true);
        failurePanel.Controls.Add(failureLog);
        failurePanel.Controls.Add(buttons);
    }

    private void OpenLog()
    {
        try
        {
            Process.Start(new ProcessStartInfo(paths.LogFile) { UseShellExecute = true })?.Dispose();
        }
        catch (Exception error) when (error is System.ComponentModel.Win32Exception or IOException)
        {
            failureLog.AppendText($"{Environment.NewLine}Не удалось открыть журнал: {error.Message}");
        }
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        await StartAsync().ConfigureAwait(true);
    }

    private async Task StartAsync()
    {
        failurePanel.Visible = false;
        splash.Font = new Font("Segoe UI", 14f);
        splash.Text = "Запускаем Sinf…";
        splash.Visible = true;
        view.Visible = false;
        // Before the server starts, so a lesson that arrived on the platform is there from the first screen.
        if (config.IsPaired)
        {
            splash.Text = "Проверяем материалы уроков…";
            await UpdateContentAsync(manual: false).ConfigureAwait(true);
        }

        try
        {
            server = await ServerProcess
                .StartAsync(paths, config, message => splash.Text = message, CancellationToken.None)
                .ConfigureAwait(true);
        }
        catch (Exception error)
        {
            // Nothing is running yet, so a second try starts from scratch.
            ShowFailure(error.Message, (error as ServerStartException)?.LogTail, canRetry: true);
            return;
        }

        // For the updater (B6): this computer's own lesson server, which also says when a lesson is on.
        var local = server.LocalUrl;
        beat = new ActivityBeat(paths, () => new Core.Activity(
            DateTimeOffset.UtcNow,
            HostConfig.TeacherRole,
            InLesson: false,
            ServerUrl: local,
            PlatformUrl: config.IsPaired ? config.PlatformUrl : null));

        var lan = LanAddress.Find();
        lanUrl = lan is null ? null : $"http://{lan}:{server.Port}";
        addressItem.Text = lanUrl is null ? "Адрес для учеников: сети нет" : $"Адрес для учеников: {lanUrl} — копировать";
        addressItem.Enabled = lanUrl is not null;
        LoadComputers();
        var firstRoom = EnsureRoomCode();
        StartBeacon(lanUrl);
        keyItem.Enabled = identity is not null;
        ShowStatus();
        statusTimer.Start();

        splash.Text = "Открываем панель учителя…";
        try
        {
            await OpenPanelAsync(lanUrl).ConfigureAwait(true);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            OfferRuntimeInstall();
            return;
        }
        catch (Exception error)
        {
            ShowFailure(error.Message);
            return;
        }

        splash.Visible = false;
        view.Visible = true;
        bar.Visible = true;
        ShowSchool();
        platform.StartHeartbeat(config);
        if (firstRoom)
        {
            // The code is what the student computers are installed with: the teacher sees it first.
            ShowRoom(firstRun: true);
        }

        if (!config.HasExitPassword)
        {
            // Without it the student kiosks have no way out for the administrator (H3).
            SetExitPassword();
        }
    }

    /// <summary>
    /// The one exit password of the student kiosks in this room (H3, author's choice). Only the hash
    /// is kept; the beacon hands it to student computers at their next search.
    /// </summary>
    private void SetExitPassword()
    {
        using var dialog = new NewExitPasswordDialog();
        if (dialog.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        config = config with { ExitPasswordHash = dialog.Hash };
        HostConfig.Save(paths, config);
        MessageBox.Show(
            this,
            "Пароль сохранён. Компьютеры учеников получат его, когда в следующий раз найдут этот компьютер.",
            "Sinf",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    /// <summary>
    /// Whether a student computer is to stay locked, from this computer's own lesson server (review
    /// 2026-11-25). The beacon signs the answer, so the kiosk takes an unlock only from here, never
    /// from a page. Asked on the beacon's thread; a server that does not answer says "not locked".
    /// </summary>
    private bool LockedOnServer(string? pc)
    {
        var current = server;
        if (current is null)
        {
            return false;
        }

        try
        {
            var query = pc is null ? string.Empty : $"?pc={Uri.EscapeDataString(pc)}";
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{current.LocalUrl}/api/join/room/locked{query}");
            request.Headers.Add("x-host-token", current.HostToken);
            using var answer = lockClient.Send(request);
            if (!answer.IsSuccessStatusCode)
            {
                return false;
            }

            using var body = answer.Content.ReadAsStream();
            using var document = JsonDocument.Parse(body);
            return document.RootElement.TryGetProperty("locked", out var locked) && locked.ValueKind == JsonValueKind.True;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or IOException or InvalidOperationException)
        {
            return false;
        }
    }

    /// <summary>
    /// Student computers find this one by a broadcast question (ADR-014 §3). If the port is taken —
    /// another Sinf already answers on this machine — the lesson still runs; students type the address.
    /// </summary>
    private void StartBeacon(string? lanUrl)
    {
        if (lanUrl is null)
        {
            return;
        }

        try
        {
            // The key that signs every answer (H9); student computers remember it at their first meeting.
            identity = TeacherIdentity.LoadOrCreate(paths.TeacherKeyFile);
            beacon = new TeacherBeacon(
                () => lanUrl,
                Environment.MachineName,
                identity,
                () => config.ExitPasswordHash,
                isLocked: LockedOnServer,
                seen: computers,
                room: () => roomKey);
        }
        catch (System.Net.Sockets.SocketException)
        {
            // The bar says so (ShowStatus): students type the address from the menu.
        }
    }

    /// <summary>
    /// Fetches whatever lesson material this computer lacks (S2.5). No internet is not a failure: the
    /// lesson runs from the copy already here.
    /// </summary>
    private async Task UpdateContentAsync(bool manual)
    {
        if (!config.IsPaired)
        {
            if (manual)
            {
                MessageBox.Show(
                    this,
                    "Сначала привяжите компьютер к школе.",
                    "Sinf",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }

            return;
        }

        updateItem.Enabled = false;
        try
        {
            var sync = new ContentSync(platform.Http, paths);
            var result = await sync.SyncAsync(config, CancellationToken.None).ConfigureAwait(true);
            if (manual)
            {
                MessageBox.Show(
                    this,
                    result.Downloaded == 0
                        ? "Материалы уже свежие."
                        : $"Загружено файлов: {result.Downloaded}. Перезапустите Sinf, чтобы новые уроки появились в списке.",
                    "Sinf",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            if (manual)
            {
                MessageBox.Show(
                    this,
                    "Нет связи с платформой. Урок идёт на материалах, которые уже есть на этом компьютере.",
                    "Sinf",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }
        }
        catch (Exception error) when (error is InvalidOperationException or IOException)
        {
            if (manual)
            {
                MessageBox.Show(this, error.Message, "Sinf", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
        finally
        {
            updateItem.Enabled = true;
        }
    }

    /// <summary>Says which school this computer belongs to, or offers to attach it (S2.4).</summary>
    private void ShowSchool()
    {
        schoolItem.Text = config.IsPaired ? "Школа: привязан (привязать заново…)" : "Привязать к школе…";
    }

    private void PairWithSchool()
    {
        using var dialog = new PairDialog(platform, config.PlatformUrl);
        if (dialog.ShowDialog(this) != DialogResult.OK || dialog.Result is null)
        {
            return;
        }

        config = config with
        {
            PlatformUrl = Platform.Normalize(dialog.PlatformUrl),
            DeviceToken = dialog.Result.DeviceToken,
        };
        HostConfig.Save(paths, config);
        ShowSchool();
        platform.StartHeartbeat(config);
        MessageBox.Show(
            this,
            $"Компьютер «{dialog.Result.Name}» привязан к школе «{dialog.Result.School.Name}».",
            "Sinf",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

    private async Task OpenPanelAsync(string? lanUrl)
    {
        var environment = await CoreWebView2Environment
            .CreateAsync(browserExecutableFolder: null, userDataFolder: paths.WebViewDir)
            .ConfigureAwait(true);
        await view.EnsureCoreWebView2Async(environment).ConfigureAwait(true);
        webEnvironment = environment;

        var core = view.CoreWebView2;
        var settings = core.Settings;
        settings.AreDevToolsEnabled = false;
        settings.AreDefaultContextMenusEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsGeneralAutofillEnabled = false;

        // The bridge of CLAUDE.md §5.5: the web client reads this through `platform.ts`.
        var host = JsonSerializer.Serialize(new
        {
            isDesktop = true,
            role = "teacher",
            version = typeof(MainForm).Assembly.GetName().Version?.ToString() ?? "0",
            lanUrl,
            // The panel's window: a projector page opened here goes to the projector's own window.
            window = "main",
        });
        await core.AddScriptToExecuteOnDocumentCreatedAsync($"window.sinfHost = {host};")
            .ConfigureAwait(true);

        // Everything stays in this window — no new windows, no navigation away from our own server —
        // except the projector, which gets a window of its own so the panel stays (K1).
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            if (!IsOurs(e.Uri))
            {
                return;
            }

            if (ProjectorAddress.SessionId(e.Uri) is { } lesson)
            {
                OpenProjector(lesson);
                return;
            }

            core.Navigate(e.Uri);
        };
        core.NavigationStarting += (_, e) =>
        {
            if (!IsOurs(e.Uri))
            {
                e.Cancel = true;
            }
        };

        // The panel asks this app for two things: to film this screen for the class (H14) and to open
        // or close the projector (K1).
        core.WebMessageReceived += (_, e) =>
        {
            if (server is not null && Uri.TryCreate(e.Source, UriKind.Absolute, out var from) && IsOurs(from.ToString()))
            {
                OnPanelMessage(e.WebMessageAsJson);
            }
        };

        core.Navigate($"{server!.LocalUrl}/teacher");
    }

    private void OnPanelMessage(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("type", out var type))
            {
                return;
            }

            var on = root.TryGetProperty("on", out var o) && o.ValueKind == JsonValueKind.True;
            var sessionId = root.TryGetProperty("sessionId", out var s) && s.ValueKind == JsonValueKind.String
                ? s.GetString()
                : null;
            switch (type.GetString())
            {
                case "share":
                    _ = SetShareAsync(on ? sessionId : null);
                    break;
                case "projector" when on && sessionId is not null:
                    OpenProjector(sessionId);
                    break;
                case "projector":
                    projector?.Close();
                    break;
                case "attention":
                    attentionOn = on;
                    teacherPanel?.ShowAttention(on);
                    break;
            }
        }
        catch (JsonException)
        {
            // Not ours.
        }
    }

    /// <summary>
    /// "Мой экран" on (a lesson id) or off (null). The screen goes to this computer's own lesson
    /// server with the secret it was started with; the server passes it on to every child.
    /// </summary>
    private async Task SetShareAsync(string? sessionId)
    {
        var old = share;
        share = null;
        if (old is not null)
        {
            await old.DisposeAsync().ConfigureAwait(true);
        }

        if (sessionId is null || server is null)
        {
            panelWatch.Stop();
            teacherPanel?.Hide();
            return;
        }

        var next = new ScreenShare(
            new Uri($"ws://127.0.0.1:{server.Port}/ws/demo?session={Uri.EscapeDataString(sessionId)}"),
            server.HostToken);
        try
        {
            await next.StartAsync().ConfigureAwait(true);
            share = next;
            panelWatch.Start();
        }
        catch (Exception error) when (error is System.Net.WebSockets.WebSocketException or OperationCanceledException)
        {
            await next.DisposeAsync().ConfigureAwait(true);
        }
    }

    /// <summary>
    /// The projector of this lesson in a window of its own (§4.4, K1): on the second screen when there
    /// is one, else over the teacher's screen with the page's own small panel. A new show replaces an
    /// old one; the panel hears when it opens and closes, and the clicker keys pressed there.
    /// </summary>
    private void OpenProjector(string sessionId)
    {
        if (server is null || webEnvironment is null)
        {
            return;
        }

        var url = $"{server.LocalUrl}/present/{sessionId}";
        if (ProjectorAddress.SessionId(url) != sessionId)
        {
            return;
        }

        projector?.Close();
        var place = ProjectorScreen.Choose(
            Screen.AllScreens.Select(ToArea).ToList(),
            ToArea(Screen.FromControl(this)));
        var form = new ProjectorForm(webEnvironment, url, place, IsOurs, lanUrl);
        form.KeyPressed += key => PostToPanel(new { type = "key", key });
        form.FormClosed += (_, _) =>
        {
            if (projector == form)
            {
                projector = null;
                PostToPanel(new { type = "projector", open = false });
            }

            // A window shown with Show() disposes itself when it closes.
        };
        projector = form;
        // Not owned by this window: minimising the panel must not take the projector's picture away.
        form.Show();
        PostToPanel(new { type = "projector", open = true });
        if (!place.Solo)
        {
            // The focus stays on the panel, where the clicker already turns the lesson.
            Activate();
        }
    }

    /// <summary>
    /// The small panel (K5) stands over the program the teacher shows, and goes when Sinf itself is
    /// in front: its own page has all of it.
    /// </summary>
    private void PlaceTeacherPanel()
    {
        if (share is null)
        {
            panelWatch.Stop();
            teacherPanel?.Hide();
            return;
        }

        if (AppLauncher.OurWindowInFront() && WindowState != FormWindowState.Minimized)
        {
            teacherPanel?.Hide();
            return;
        }

        teacherPanel ??= new TeacherPanel(
            attentionToggle: () => PostToPanel(new { type = "key", key = "attention" }),
            next: () => PostToPanel(new { type = "key", key = "next" }),
            stopShow: () => PostToPanel(new { type = "stopShare" }),
            backToLesson: BackToLesson);
        teacherPanel.ShowAttention(attentionOn);
        teacherPanel.ShowOn(Screen.FromControl(this));
    }

    private void BackToLesson()
    {
        if (WindowState == FormWindowState.Minimized)
        {
            WindowState = FormWindowState.Maximized;
        }

        Activate();
        teacherPanel?.Hide();
    }

    private static ScreenArea ToArea(Screen screen) =>
        new(screen.Bounds.X, screen.Bounds.Y, screen.Bounds.Width, screen.Bounds.Height, screen.Primary);

    /// <summary>Tells the panel page something (K1); it hears it through <c>onHostEvent</c>.</summary>
    private void PostToPanel(object message)
    {
        if (!IsDisposed)
        {
            view.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message));
        }
    }

    private bool IsOurs(string uri)
    {
        return Uri.TryCreate(uri, UriKind.Absolute, out var parsed)
            && parsed.Port == server?.Port
            && parsed.Host is "127.0.0.1" or "localhost";
    }

    private void CopyAddress()
    {
        if (lanUrl is null)
        {
            return;
        }

        try
        {
            Clipboard.SetText(lanUrl);
        }
        catch (ExternalException)
        {
            // Another program held the clipboard; nothing to do but let the teacher read the address.
        }
    }

    private void ToggleFullScreen()
    {
        fullScreen = !fullScreen;
        if (fullScreen)
        {
            beforeFullScreen = WindowState;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Normal;
            WindowState = FormWindowState.Maximized;
            fullScreenItem.Text = "Выйти из полного экрана";
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = beforeFullScreen;
            fullScreenItem.Text = "Во весь экран";
        }
    }

    private void ShowFailure(string message, string? logTail = null, bool canRetry = false)
    {
        splash.Visible = true;
        view.Visible = false;
        splash.Text = message;
        splash.Font = new Font("Segoe UI", 12f);
        var nl = Environment.NewLine;
        failureLog.Text = string.IsNullOrWhiteSpace(logTail)
            ? $"Журнал: {paths.LogFile}"
            : $"Конец журнала ({paths.LogFile}):{nl}{nl}{logTail}";
        retryButton.Visible = canRetry;
        openLogButton.Enabled = File.Exists(paths.LogFile);
        failurePanel.Visible = true;
    }

    private void OfferRuntimeInstall()
    {
        var installer = Path.Combine(paths.Root, "MicrosoftEdgeWebview2Setup.exe");
        if (!File.Exists(installer))
        {
            ShowFailure(
                "На этом компьютере нет WebView2 Runtime, и установщика нет в папке программы. "
                + "Установите Microsoft Edge WebView2 Runtime и запустите Sinf снова.");
            return;
        }

        var answer = MessageBox.Show(
            this,
            "Для работы нужен компонент Windows «WebView2 Runtime». Установить его сейчас?",
            "Sinf",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Question);
        if (answer != DialogResult.Yes)
        {
            ShowFailure("Без WebView2 Runtime программа работать не может.");
            return;
        }

        try
        {
            Process.Start(new ProcessStartInfo(installer) { UseShellExecute = true })?.Dispose();
            ShowFailure("Установите компонент и запустите Sinf снова.");
        }
        catch (Exception error) when (error is System.ComponentModel.Win32Exception or IOException)
        {
            ShowFailure($"Не удалось запустить установщик: {error.Message}");
        }
    }

    protected override async void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.Cancel || server is null)
        {
            return;
        }

        // Hold the window open until the server is really gone, otherwise node.exe can outlive it.
        e.Cancel = true;
        projector?.Close();
        projector = null;
        panelWatch.Stop();
        teacherPanel?.Close();
        teacherPanel = null;
        var stopping = server;
        server = null;
        view.Visible = false;
        splash.Text = "Завершаем урок…";
        splash.Visible = true;
        platform.Dispose();
        if (share is not null)
        {
            await share.DisposeAsync().ConfigureAwait(true);
            share = null;
        }

        statusTimer.Stop();
        beacon?.Dispose();
        SaveComputers();
        lockClient.Dispose();
        beacon = null;
        beat?.Dispose();
        beat = null;
        identity?.Dispose();
        identity = null;
        await stopping.DisposeAsync().ConfigureAwait(true);
        Close();
    }
}
