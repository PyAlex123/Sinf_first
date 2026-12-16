using System.Text.RegularExpressions;

namespace Sinf.Desktop.Core;

/// <summary>A program of the classroom (K8, ADR-029): set on the teacher's computer, beyond the eight.</summary>
/// <param name="Id">"room-1" … "room-20": what the lesson page asks for.</param>
/// <param name="Name">What the tile says, as the teacher wrote it.</param>
/// <param name="Exe">The program's file name alone: "kumir2.exe".</param>
public sealed record RoomApp(string Id, string Name, string Exe);

/// <summary>
/// The rules of the classroom's own programs (K8, ADR-029). The same rules are in
/// packages/shared/src/protocol.ts (isRoomExe, RoomAppSchema); the teacher's window, the lesson server
/// and the student computer all check them, and the student computer's check is the one that counts.
/// What travels is the file name; a student computer looks for that file only under Program Files,
/// where a student cannot put a program of their own.
/// </summary>
public static partial class RoomApps
{
    public const int Max = 20;

    public const int NameMax = 40;

    /// <summary>Shells, script hosts and system tools: never opened for a lesson, whatever is written.</summary>
    public static IReadOnlyList<string> Denied { get; } =
    [
        "bash", "cmd", "conhost", "control", "cscript", "explorer", "mmc", "msiexec", "mshta", "net",
        "net1", "powershell", "powershell_ise", "pwsh", "reg", "regedit", "regedt32", "regsvr32",
        "rundll32", "sc", "schtasks", "taskkill", "taskmgr", "wscript", "wsl", "wt",
        "sh", "git-bash", "git-cmd", "mintty", "wmic", "certutil", "bitsadmin", "cmstp", "forfiles",
        "hh", "at",
        // What the agent's process watcher closes in the student's session (AgentPlan.ShouldClose):
        // a tile that opens a program only for the watcher to close it would be a lie.
        "browser", "calc", "calculator", "calculatorapp", "chrome", "firefox", "iexplore", "magnify",
        "msconfig", "msedge", "msinfo32", "narrator", "opera", "osk", "perfmon", "resmon",
        "screensketch", "snippingtool", "systemsettings", "windowsterminal", "wordpad", "write",
    ];

    /// <summary>Where a classroom's program may be: one or two folders deep under Program Files.</summary>
    public static IReadOnlyList<string> Roots { get; } = [@"%ProgramFiles%", @"%ProgramFiles(x86)%"];

    [GeneratedRegex(@"^room-([1-9]|1\d|20)$")]
    private static partial Regex IdPattern();

    [GeneratedRegex(@"^[\p{L}\p{N}][\p{L}\p{N} ._()+-]{0,63}\.exe$", RegexOptions.IgnoreCase)]
    private static partial Regex ExePattern();

    public static bool IsId(string? id) => id is not null && IdPattern().IsMatch(id);

    /// <summary>A bare file name ending in .exe, not a shell, a system tool or Sinf itself.</summary>
    public static bool IsAllowedExe(string? exe)
    {
        if (exe is null || !ExePattern().IsMatch(exe))
        {
            return false;
        }

        var name = exe[..^4].ToLowerInvariant();
        // The watcher's own list decides too, whatever is added to it later.
        return !Denied.Contains(name)
            && !name.StartsWith("sinf", StringComparison.Ordinal)
            && !AgentPlan.ShouldClose(name);
    }

    /// <summary>Why the teacher's entry cannot be taken, in the window's words; null — it can.</summary>
    public static string? Problem(string? name, string? exe)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return "Напишите название программы — так будет подписана плитка у учеников.";
        }

        if (name.Trim().Length > NameMax)
        {
            return $"Название длиннее {NameMax} знаков.";
        }

        if (string.IsNullOrWhiteSpace(exe) || !exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            return "Выберите файл программы (.exe) в Program Files.";
        }

        if (!IsAllowedExe(exe))
        {
            return "Эту программу нельзя открывать на уроке: командная строка, системные программы и сам Sinf "
                + "запрещены.";
        }

        return null;
    }

    /// <summary>The first free id, or null when the list is full.</summary>
    public static string? NextId(IEnumerable<RoomApp> apps)
    {
        var taken = apps.Select(a => a.Id).ToHashSet(StringComparer.Ordinal);
        for (var n = 1; n <= Max; n++)
        {
            if (!taken.Contains($"room-{n}"))
            {
                return $"room-{n}";
            }
        }

        return null;
    }

    /// <summary>
    /// A student computer's view of what the lesson sent: only well-formed entries, each id once, at
    /// most <see cref="Max"/>. Anything else is dropped without a word.
    /// </summary>
    public static IReadOnlyList<RoomApp> Accept(IEnumerable<(string? Id, string? Exe)> sent)
    {
        var apps = new List<RoomApp>();
        foreach (var (id, exe) in sent)
        {
            if (apps.Count < Max && IsId(id) && IsAllowedExe(exe) && apps.All(a => a.Id != id))
            {
                apps.Add(new RoomApp(id!, id!, exe!));
            }
        }

        return apps;
    }

    /// <summary>
    /// How the catalog opens it: never through App Paths (a student's own registry can name any file
    /// there), only the file found one or two folders deep under Program Files.
    /// </summary>
    public static AppSpec Spec(RoomApp app) =>
        new(
            app.Id,
            app.Exe,
            [Path.GetFileNameWithoutExtension(app.Exe)],
            UseAppPaths: false,
            Locations: Roots
                .SelectMany(root => new AppLocation[] { new($@"{root}\*\{app.Exe}"), new($@"{root}\*\*\{app.Exe}") })
                .ToList());
}
