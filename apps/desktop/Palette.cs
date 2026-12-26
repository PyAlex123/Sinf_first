namespace Sinf.Desktop;

/// <summary>
/// The colours of the app's own window — the teacher's bar, the student's waiting screen, the strip
/// over a practice program, the small dialogs (ADR-027, R9). They are the colours of
/// <c>apps/web/src/styles/tokens.css</c>, so the window and the page inside it look like one thing;
/// <c>apps/web/test/palette-sync.test.ts</c> fails when the two drift apart. The window keeps
/// Segoe UI: Onest ships inside the web page, not in Windows.
/// </summary>
internal static class Palette
{
    /// <summary><c>--c-forest</c>: the dark bar and the waiting screen.</summary>
    public static readonly Color Forest = Color.FromArgb(0x0b, 0x33, 0x27);

    /// <summary><c>--c-accent</c>: the action — "back to the lesson" over a program.</summary>
    public static readonly Color Accent = Color.FromArgb(0x12, 0x80, 0x5c);

    /// <summary><c>--c-sun</c>: "help", and the address on the dark bar; as a fill, always with dark text.</summary>
    public static readonly Color Sun = Color.FromArgb(0xf0, 0xb4, 0x29);

    /// <summary><c>--c-danger</c>: a mistake in a dialog.</summary>
    public static readonly Color Danger = Color.FromArgb(0xc2, 0x3a, 0x22);

    /// <summary><c>--c-bg</c>: the background behind the page while it loads, the log box.</summary>
    public static readonly Color Background = Color.FromArgb(0xf2, 0xf6, 0xf4);

    /// <summary><c>--c-surface</c>: buttons and cards.</summary>
    public static readonly Color Surface = Color.FromArgb(0xff, 0xff, 0xff);

    /// <summary><c>--c-dark</c>: text on light surfaces.</summary>
    public static readonly Color Text = Color.FromArgb(0x10, 0x26, 0x1f);

    /// <summary><c>--c-on-forest</c>: text on the dark bar.</summary>
    public static readonly Color OnForest = Color.FromArgb(0xff, 0xff, 0xff);

    /// <summary><c>--c-on-forest-2</c>: the second line on the dark bar and the waiting screen.</summary>
    public static readonly Color OnForestSoft = Color.FromArgb(0xd6, 0xe5, 0xde);

    /// <summary><c>--c-on-sun</c>: text on saffron.</summary>
    public static readonly Color OnSun = Color.FromArgb(0x10, 0x26, 0x1f);

    /// <summary><c>--c-muted</c>: the second line on a light card (K9).</summary>
    public static readonly Color Muted = Color.FromArgb(0x56, 0x69, 0x5f);

    /// <summary><c>--c-line</c>: the edge of a card (K9).</summary>
    public static readonly Color Line = Color.FromArgb(0xd5, 0xe0, 0xdb);

    /// <summary><c>--c-accent-soft</c>: the circle behind the waiting screen's sign (K9).</summary>
    public static readonly Color AccentSoft = Color.FromArgb(0xdf, 0xf1, 0xe8);

    /// <summary><c>--c-forest-2</c>: the computer's name on the dark bar (K9).</summary>
    public static readonly Color Forest2 = Color.FromArgb(0x17, 0x51, 0x3f);

    /// <summary><c>--c-forest-line</c>: the edge of a button on the dark bar (K9).</summary>
    public static readonly Color ForestLine = Color.FromArgb(0x8f, 0xb5, 0xa4);

    /// <summary><c>--c-sun-softer</c>: the check list on the waiting screen (K9).</summary>
    public static readonly Color SunSofter = Color.FromArgb(0xfd, 0xf7, 0xe6);
}
