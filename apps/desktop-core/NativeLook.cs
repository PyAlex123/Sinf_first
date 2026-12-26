namespace Sinf.Desktop.Core;

/// <summary>The kinds of button of the app's own window (stage 10, S4): the simulator's `NativeButton.svelte`.</summary>
public enum ButtonVariant
{
    /// <summary>The one main action: "Готово", "← Вернуться к уроку".</summary>
    Accent,

    /// <summary>The usual button: white with an edge.</summary>
    Plain,

    /// <summary>Saffron: "✋ Помогите", "Снять у всех".</summary>
    Sun,

    /// <summary>Red: "Стоп показ".</summary>
    Danger,

    /// <summary>No fill until the mouse is over it: "Отмена", "⚙ Кабинет".</summary>
    Ghost,

    /// <summary>On a dark bar.</summary>
    Dark,
}

/// <summary>Three heights of button, as the simulator's `sm`, `md`, `lg`.</summary>
public enum ButtonSize
{
    Sm,
    Md,
    Lg,
}

/// <summary>
/// The colours of one kind of button, as token names of <c>apps/web/src/styles/tokens.css</c>. Null
/// is "transparent": the button shows what is behind it. <c>apps/web/test/native-sync.test.ts</c>
/// compares these with the simulator's CSS, so the window and the simulator stay one look.
/// </summary>
public sealed record ButtonTokens(string? Fill, string Ink, string? Edge, string Hover);

/// <summary>A point on the screen, in pixels.</summary>
public readonly record struct Spot(int X, int Y);

/// <summary>A rectangle on the screen, in pixels: a screen's working area.</summary>
public readonly record struct Area(int Left, int Top, int Width, int Height)
{
    public int Right => Left + Width;

    public int Bottom => Top + Height;
}

/// <summary>
/// The look the author approved in the simulator (stage 10, S3), in numbers the window paints with:
/// the buttons, the places of the windows over programs, the strip's clock. Sizes are at 96 DPI; the
/// window scales them to its screen.
/// </summary>
public static class NativeLook
{
    /// <summary>The strip over a program sits this far below the top of the screen (<c>--space-2</c>).</summary>
    public const int StripGap = 8;

    /// <summary>The teacher's small panel sits this far from the corner (<c>--space-4</c>).</summary>
    public const int CornerGap = 16;

    public static ButtonTokens Tokens(ButtonVariant variant) => variant switch
    {
        ButtonVariant.Accent => new("--c-accent", "--c-on-accent", "--c-accent-strong", "--c-accent-strong"),
        ButtonVariant.Sun => new("--c-sun", "--c-on-sun", "--c-sun-strong", "--c-sun-strong"),
        ButtonVariant.Danger => new("--c-danger", "--c-on-accent", "--c-danger-strong", "--c-danger-strong"),
        ButtonVariant.Dark => new("--c-forest-2", "--c-on-forest", "--c-forest-line", "--c-forest"),
        ButtonVariant.Ghost => new(null, "--c-text", null, "--c-surface-2"),
        _ => new("--c-surface", "--c-text", "--c-line-strong", "--c-surface-2"),
    };

    public static int Height(ButtonSize size) => size switch
    {
        ButtonSize.Sm => 28,
        ButtonSize.Lg => 44,
        _ => 34,
    };

    /// <summary>Space left and right of the words.</summary>
    public static int SidePadding(ButtonSize size) => size switch
    {
        ButtonSize.Sm => 12,
        ButtonSize.Lg => 24,
        _ => 16,
    };

    /// <summary>The corner's radius: <c>--radius-sm</c>, or <c>--radius</c> for the large one.</summary>
    public static int Radius(ButtonSize size) => size == ButtonSize.Lg ? 12 : 8;

    /// <summary>The strip over a program: top centre of the screen, a little below its edge.</summary>
    public static Spot StripLocation(Area screen, int width) =>
        new(screen.Left + ((screen.Width - width) / 2), screen.Top + StripGap);

    /// <summary>The teacher's small panel: the bottom right corner, clear of the program's own bars.</summary>
    public static Spot CornerLocation(Area screen, int width, int height) =>
        new(screen.Right - width - CornerGap, screen.Bottom - height - CornerGap);
}

/// <summary>The stage's clock on the strip over a program (CLAUDE.md §8, H15).</summary>
public static class StripClock
{
    /// <summary>"⏱ 12:34"; nothing when the stage has no clock or it is paused.</summary>
    public static string Format(TimeSpan? left)
    {
        if (left is not { } time)
        {
            return string.Empty;
        }

        if (time < TimeSpan.Zero)
        {
            time = TimeSpan.Zero;
        }

        return $"⏱ {(int)time.TotalMinutes:00}:{time.Seconds:00}";
    }

    /// <summary>Under a minute left: the clock turns saffron, as in the simulator.</summary>
    public static bool Soon(TimeSpan? left) => left is { } time && time < TimeSpan.FromMinutes(1);
}
