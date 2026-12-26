namespace Sinf.Desktop;

/// <summary>
/// The teacher's small panel over other programs (K5): while the class sees "Мой экран" and the
/// teacher works in Paint or Word, the lesson window is behind. The strip at the top of the screen
/// calls "Attention!", turns the lesson, stops the show and brings the lesson back — without taking
/// the focus from the program being shown, like the child's strip over Paint (H6).
/// </summary>
internal sealed class TeacherPanel : Form
{
    private const int WsExNoActivate = 0x08000000;
    private const int WsExToolWindow = 0x00000080;
    private const int WsExTopMost = 0x00000008;

    private readonly Button attention;

    public TeacherPanel(Action attentionToggle, Action next, Action stopShow, Action backToLesson)
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Palette.Forest;
        Font = new Font("Segoe UI", 11f, FontStyle.Bold);
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(8, 4, 8, 4);

        var row = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight, WrapContents = false };
        var label = new Label
        {
            Text = "Ученики видят ваш экран",
            AutoSize = true,
            ForeColor = Palette.OnForestSoft,
            Font = new Font("Segoe UI", 10f),
            Margin = new Padding(6, 10, 10, 4),
        };
        attention = Pill("Внимание всем", Palette.Danger, Palette.OnForest);
        var forward = Pill("Дальше ›", Palette.Surface, Palette.Text);
        var stop = Pill("Стоп показ", Palette.Surface, Palette.Text);
        var back = Pill("← К уроку", Palette.Accent, Palette.OnForest);
        attention.Click += (_, _) => attentionToggle();
        forward.Click += (_, _) => next();
        stop.Click += (_, _) => stopShow();
        back.Click += (_, _) => backToLesson();
        row.Controls.Add(label);
        row.Controls.Add(attention);
        row.Controls.Add(forward);
        row.Controls.Add(stop);
        row.Controls.Add(back);
        Controls.Add(row);
    }

    /// <summary>The class is under "Attention!": the button lifts it.</summary>
    public void ShowAttention(bool on)
    {
        attention.Text = on ? "Снять у всех" : "Внимание всем";
        attention.BackColor = on ? Palette.Surface : Palette.Danger;
        attention.ForeColor = on ? Palette.Text : Palette.OnForest;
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

    /// <summary>Top centre of the given screen, over the program's title bar.</summary>
    public void ShowOn(Screen screen)
    {
        var area = screen.WorkingArea;
        if (!Visible)
        {
            Show();
        }

        Location = new Point(area.Left + ((area.Width - Width) / 2), area.Top);
    }

    private static Button Pill(string text, Color colour, Color ink)
    {
        var button = new Button
        {
            Text = text,
            AutoSize = true,
            FlatStyle = FlatStyle.Flat,
            BackColor = colour,
            ForeColor = ink,
            Margin = new Padding(4),
            Padding = new Padding(10, 4, 10, 4),
            // Clicks reach the button without taking the focus from the program being shown.
            TabStop = false,
        };
        button.FlatAppearance.BorderColor = Palette.Forest;
        return button;
    }
}
