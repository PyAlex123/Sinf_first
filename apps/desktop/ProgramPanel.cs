using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The thin strip over a practice program (stage 3, H6; CLAUDE.md §8): "back to the lesson", the
/// stage's clock and "help". It never takes the focus, so Paint keeps the keyboard while the child
/// draws. The look is the simulator's `ProgramStrip.svelte` (stage 10, S4): a dark pill at the top
/// centre of the screen, its buttons rounded.
/// </summary>
internal sealed class ProgramPanel : Form
{
    private const int WsExNoActivate = 0x08000000;
    private const int WsExToolWindow = 0x00000080;
    private const int WsExTopMost = 0x00000008;

    /// <summary>The stage timer over the program (H15): "⏱ 12:34", or nothing.</summary>
    private readonly Label timer = new()
    {
        AutoSize = true,
        ForeColor = Palette.OnForest,
        Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
        Margin = new Padding(8, 9, 8, 4),
        Text = string.Empty,
    };

    private readonly System.Windows.Forms.Timer tick = new() { Interval = 1000 };
    private DateTime? endsAt;

    public ProgramPanel(Action backToLesson, Action help)
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Palette.Forest;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(6, 4, 6, 4);

        var row = new FlowLayoutPanel
        {
            AutoSize = true,
            FlowDirection = FlowDirection.LeftToRight,
            WrapContents = false,
            BackColor = Palette.Forest,
        };
        var back = new NativeButton("← Вернуться к уроку", ButtonVariant.Accent, ButtonSize.Sm) { TakesFocus = false };
        var hand = new NativeButton("✋ Помогите", ButtonVariant.Sun, ButtonSize.Sm) { TakesFocus = false };
        back.Click += (_, _) => backToLesson();
        hand.Click += (_, _) => help();
        row.Controls.Add(back);
        row.Controls.Add(timer);
        row.Controls.Add(hand);
        Controls.Add(row);
        // A pill: as round as it is high.
        NativeStyle.Round(this, 24);
        tick.Tick += (_, _) => ShowTime();
    }

    /// <summary>When the stage ends, by this computer's clock; null when paused or untimed.</summary>
    public void SetDeadline(DateTime? until)
    {
        endsAt = until;
        ShowTime();
        tick.Enabled = until is not null;
    }

    private void ShowTime()
    {
        TimeSpan? left = endsAt is { } end ? end - DateTime.UtcNow : null;
        timer.Text = StripClock.Format(left);
        timer.Visible = timer.Text.Length > 0;
        timer.ForeColor = StripClock.Soon(left) ? Palette.Sun : Palette.OnForest;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            tick.Dispose();
        }

        base.Dispose(disposing);
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var p = base.CreateParams;
            p.ExStyle |= WsExNoActivate | WsExToolWindow | WsExTopMost;
            return p;
        }
    }

    /// <summary>Top centre of the screen, a little below its edge, over the program's title bar.</summary>
    public void ShowOnTop()
    {
        var screen = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1366, 768);
        Show();
        var spot = NativeLook.StripLocation(new Area(screen.Left, screen.Top, screen.Width, screen.Height), Width);
        Location = new Point(spot.X, spot.Y);
    }
}
