namespace Sinf.Desktop;

/// <summary>
/// A few lines about the kiosk itself (test 2026-12-16): whether the key hook was set, and how the
/// administrator's combination arrived — by the hook, or by the reserve hot key, which means the hook
/// had stopped catching. %LOCALAPPDATA%\Sinf\logs\kiosk.log; started afresh past 1 MB. Any thread:
/// the disk is touched on the thread pool, so the key hook's thread never waits for a slow HDD.
/// </summary>
internal sealed class KioskLog(string file)
{
    private const long Limit = 1024 * 1024;
    private readonly object gate = new();

    public void Write(string line)
    {
        var stamped = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {line}{Environment.NewLine}";
        ThreadPool.QueueUserWorkItem(_ => Append(stamped));
    }

    private void Append(string stamped)
    {
        lock (gate)
        {
            try
            {
                var info = new FileInfo(file);
                if (info.Exists && info.Length > Limit)
                {
                    info.Delete();
                }

                File.AppendAllText(file, stamped);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                // The log is a help, never a reason to stop the lesson.
            }
        }
    }
}
