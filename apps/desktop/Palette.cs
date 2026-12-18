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

    // ---------- Stage 10, S4: the look approved in the simulator (`NativeStyle.cs`).

    /// <summary><c>--c-on-accent</c>: words on the green and the red buttons.</summary>
    public static readonly Color OnAccent = Color.FromArgb(0xff, 0xff, 0xff);

    /// <summary><c>--c-text</c>: the words of a plain button and of a dialog.</summary>
    public static readonly Color Body = Color.FromArgb(0x2f, 0x44, 0x3c);

    /// <summary><c>--c-accent-strong</c>: a green button under the mouse, and its edge.</summary>
    public static readonly Color AccentStrong = Color.FromArgb(0x0d, 0x6b, 0x4c);

    /// <summary><c>--c-accent-softer</c>: the menu's line under the mouse.</summary>
    public static readonly Color AccentSofter = Color.FromArgb(0xee, 0xf7, 0xf2);

    /// <summary><c>--c-accent-ink</c>: the room's code, the "Sinf" mark on the search card.</summary>
    public static readonly Color AccentInk = Color.FromArgb(0x0b, 0x33, 0x27);

    /// <summary><c>--c-sun-strong</c>: a saffron button under the mouse, and its edge.</summary>
    public static readonly Color SunStrong = Color.FromArgb(0xc9, 0x8a, 0x0a);

    /// <summary><c>--c-sun-soft</c>: the edge of the check list on the search card.</summary>
    public static readonly Color SunSoft = Color.FromArgb(0xfd, 0xf0, 0xd2);

    /// <summary><c>--c-danger-strong</c>: a red button under the mouse, and its edge.</summary>
    public static readonly Color DangerStrong = Color.FromArgb(0x9c, 0x2c, 0x18);

    /// <summary><c>--c-surface-2</c>: a plain or quiet button under the mouse.</summary>
    public static readonly Color Surface2 = Color.FromArgb(0xf7, 0xfa, 0xf8);

    /// <summary><c>--c-bg-2</c>: the background of a list in a dialog.</summary>
    public static readonly Color Background2 = Color.FromArgb(0xe8, 0xef, 0xeb);

    /// <summary><c>--c-line-soft</c>: the menu's dividers.</summary>
    public static readonly Color LineSoft = Color.FromArgb(0xe3, 0xeb, 0xe7);

    /// <summary><c>--c-line-strong</c>: the edge of a plain button, the menu, the idle dots.</summary>
    public static readonly Color LineStrong = Color.FromArgb(0xb4, 0xc4, 0xbc);

    /// <summary><c>--c-field-line</c>: the edge of a text field.</summary>
    public static readonly Color FieldLine = Color.FromArgb(0x75, 0x88, 0x7f);

    /// <summary><c>--c-on-forest-muted</c>: the quiet words on the dark bar and panel.</summary>
    public static readonly Color OnForestMuted = Color.FromArgb(0xb9, 0xd3, 0xc8);

    /// <summary><c>--c-ok</c>: the dot of "ПК на связи".</summary>
    public static readonly Color Ok = Color.FromArgb(0x2a, 0x74, 0x30);

    /// <summary>A colour by its token, for the kinds of button of <c>NativeLook</c>.</summary>
    public static Color Of(string token) => token switch
    {
        "--c-accent" => Accent,
        "--c-accent-strong" => AccentStrong,
        "--c-on-accent" => OnAccent,
        "--c-sun" => Sun,
        "--c-sun-strong" => SunStrong,
        "--c-on-sun" => OnSun,
        "--c-danger" => Danger,
        "--c-danger-strong" => DangerStrong,
        "--c-forest" => Forest,
        "--c-forest-2" => Forest2,
        "--c-forest-line" => ForestLine,
        "--c-on-forest" => OnForest,
        "--c-surface" => Surface,
        "--c-surface-2" => Surface2,
        "--c-text" => Body,
        "--c-line-strong" => LineStrong,
        _ => throw new ArgumentOutOfRangeException(nameof(token), token, "No such colour in the palette"),
    };
}
