using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The teacher's small panel over other programs (K5): while the class sees "Мой экран" and the
/// teacher works in Paint or Word, the lesson window is behind. The panel calls "Attention!", turns
/// the lesson, stops the show and brings the lesson back — without taking the focus from the program
/// being shown, like the child's strip over Paint (H6). The look is the simulator's
/// `TeacherMiniPanel.svelte` (stage 10, S4): a dark card in the bottom right corner, out of the way of
/// the program's title bar and menus (the author's choice).
/// </summary>
internal sealed class TeacherPanel : Form
{
    private const int WsExNoActivate = 0x08000000;
    private const int WsExToolWindow = 0x00000080;
    private const int WsExTopMost = 0x00000008;
    private const int CardWidth = 260;

    private readonly NativeButton attention;

    public TeacherPanel(Action attentionToggle, Action next, Action stopShow, Action backToLesson)
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Palette.Forest;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(12);

        var inner = LogicalToDeviceUnits(CardWidth - 24);
        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            ColumnCount = 2,
            BackColor = Palette.Forest,
            MinimumSize = new Size(inner, 0),
            Margin = Padding.Empty,
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));

        var title = new Label
        {
            Text = "Мой экран",
            AutoSize = true,
            ForeColor = Palette.OnForest,
            Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
            Margin = new Padding(0, 0, 0, 0),
        };
        var lead = new Label
        {
            Text = "Ученики видят ваш экран",
            AutoSize = true,
            ForeColor = Palette.OnForestMuted,
            Font = new Font("Segoe UI", 9f),
            Margin = new Padding(0, 0, 0, 6),
        };
        attention = Cell(new NativeButton("Внимание всем", ButtonVariant.Plain, ButtonSize.Sm));
        var forward = Cell(new NativeButton("Дальше ›", ButtonVariant.Plain, ButtonSize.Sm));
        var stop = Cell(new NativeButton("Стоп показ", ButtonVariant.Danger, ButtonSize.Sm));
        var back = Cell(new NativeButton("← К уроку", ButtonVariant.Accent, ButtonSize.Sm));
        attention.Click += (_, _) => attentionToggle();
        forward.Click += (_, _) => next();
        stop.Click += (_, _) => stopShow();
        back.Click += (_, _) => backToLesson();

        layout.Controls.Add(title, 0, 0);
        layout.SetColumnSpan(title, 2);
        layout.Controls.Add(lead, 0, 1);
        layout.SetColumnSpan(lead, 2);
        layout.Controls.Add(attention, 0, 2);
        layout.Controls.Add(forward, 1, 2);
        layout.Controls.Add(stop, 0, 3);
        layout.Controls.Add(back, 1, 3);
        Controls.Add(layout);
        NativeStyle.Round(this, 18);
    }

    /// <summary>A button filling half the card's width.</summary>
    private static NativeButton Cell(NativeButton button)
    {
        button.TakesFocus = false;
        button.Dock = DockStyle.Fill;
        button.Margin = new Padding(3);
        return button;
    }

    /// <summary>The class is under "Attention!": the button lifts it.</summary>
    public void ShowAttention(bool on)
    {
        attention.Text = on ? "Снять у всех" : "Внимание всем";
        attention.Variant = on ? ButtonVariant.Sun : ButtonVariant.Plain;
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

    /// <summary>The bottom right corner of the given screen.</summary>
    public void ShowOn(Screen screen)
    {
        var area = screen.WorkingArea;
        if (!Visible)
        {
            Show();
        }

        var spot = NativeLook.CornerLocation(new Area(area.Left, area.Top, area.Width, area.Height), Width, Height);
        Location = new Point(spot.X, spot.Y);
    }
}
