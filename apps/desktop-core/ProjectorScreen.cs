namespace Sinf.Desktop.Core;

/// <summary>A monitor as Windows reports it: its rectangle in screen pixels and whether it is the main one.</summary>
public readonly record struct ScreenArea(int X, int Y, int Width, int Height, bool Primary);

/// <summary>Where the projector window goes, and whether it shares the teacher's only screen.</summary>
/// <param name="Screen">The monitor the window fills.</param>
/// <param name="Solo">
/// True when there is no other monitor: the projector repeats the teacher's screen, so the window
/// covers it with a small panel of its own (§4.4).
/// </param>
public sealed record ProjectorPlace(ScreenArea Screen, bool Solo);

/// <summary>
/// The presenter's mode of CLAUDE.md §4.4 (K1): with a projector connected as a second screen the
/// lesson goes there and the panel stays on the teacher's monitor; with one screen the show takes it
/// whole. Pure, so the choice is tested without Windows.
/// </summary>
public static class ProjectorScreen
{
    /// <param name="screens">Every monitor, in Windows' order.</param>
    /// <param name="teacher">The monitor the teacher's window is on.</param>
    public static ProjectorPlace Choose(IReadOnlyList<ScreenArea> screens, ScreenArea teacher)
    {
        // Another monitor than the teacher's: a projector is rarely the main screen, and of two
        // others the bigger picture is the one on the wall.
        var other = screens
            .Where(screen => screen != teacher && screen.Width > 0 && screen.Height > 0)
            .OrderBy(screen => screen.Primary)
            .ThenByDescending(screen => (long)screen.Width * screen.Height)
            .Select(screen => (ScreenArea?)screen)
            .FirstOrDefault();
        return other is { } projector ? new ProjectorPlace(projector, Solo: false) : new ProjectorPlace(teacher, Solo: true);
    }
}

/// <summary>The projector page's address in the teacher's window (K1).</summary>
public static class ProjectorAddress
{
    /// <summary>
    /// The lesson of a <c>/present/&lt;id&gt;</c> address, or null for any other page. Only the id's
    /// own characters pass, so the window that opens is always our projector page.
    /// </summary>
    public static string? SessionId(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return null;
        }

        var parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts is not ["present", var id] || id.Length is 0 or > 64)
        {
            return null;
        }

        return id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') ? id : null;
    }
}
