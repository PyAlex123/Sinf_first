using System.Drawing.Drawing2D;
using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The student's "Ищем компьютер учителя…" screen (K9), in the look the author approved in the
/// simulator (stage 10, S4; `SearchScreen.svelte`):
/// <list type="bullet">
/// <item>a white card in the middle — the "Sinf" mark, the title, the state, three dots, the check list
/// after half a minute (K4), and the buttons "Ввести адрес вручную" and "Выход";</item>
/// <item>a dark bar below — the computer's name, the state of the search and the room.</item>
/// </list>
/// Nothing moves but the dots, once a second, and only while the screen is shown (CLAUDE.md §3.1).
/// </summary>
internal sealed class SearchPanel : Panel
{
    private const int CardWidth = 560;
    private const int CardPaddingX = 32;
    private const int CardPaddingY = 40;
    private const int Radius = 22;
    private const int TextWidth = CardWidth - (2 * CardPaddingX);

    private readonly Panel center = new() { Dock = DockStyle.Fill, BackColor = Palette.Background };
    private readonly FlowLayoutPanel card = new()
    {
        FlowDirection = FlowDirection.TopDown,
        WrapContents = false,
        AutoSize = true,
        AutoSizeMode = AutoSizeMode.GrowAndShrink,
        BackColor = Palette.Surface,
    };
    private readonly Pill brand = new("Sinf", Palette.AccentSoft, Palette.AccentInk, Palette.Surface);
    private readonly Label title = Line(20f, FontStyle.Bold, Palette.Text);
    private readonly Label status = Line(11.5f, FontStyle.Regular, Palette.Muted);
    private readonly Dots dots = new();
    private readonly SoftBox help = new() { Width = TextWidth, Visible = false };
    private readonly NativeButton manual = new("Ввести адрес вручную", ButtonVariant.Plain);
    private readonly NativeButton exit = new("Выход", ButtonVariant.Ghost);
    private readonly FlowLayoutPanel actions = new()
    {
        AutoSize = true,
        FlowDirection = FlowDirection.LeftToRight,
        WrapContents = false,
        BackColor = Palette.Surface,
    };
    private readonly Pill chip = new(string.Empty, Palette.Forest2, Palette.OnForest, Palette.Forest);
    private readonly Dot dot = new() { Size = new Size(10, 10) };
    private readonly Label line = new()
    {
        AutoSize = true,
        ForeColor = Palette.OnForest,
        Font = new Font("Segoe UI", 10.5f),
    };
    private readonly Label roomLine = new()
    {
        AutoSize = true,
        ForeColor = Palette.OnForestMuted,
        Font = new Font("Segoe UI", 10.5f),
    };
    private readonly System.Windows.Forms.Timer tick = new() { Interval = 1000 };
    private readonly string? room;

    public SearchPanel(string? pcName, string? roomCode)
    {
        Dock = DockStyle.Fill;
        BackColor = Palette.Background;
        room = roomCode;
        title.Text = SearchScreen.Title;
        status.Text = SearchScreen.Lead;

        manual.Click += (_, _) => ManualClicked?.Invoke();
        exit.Click += (_, _) => ExitClicked?.Invoke();
        actions.Controls.AddRange([manual, exit]);
        help.Margin = new Padding(0, 12, 0, 0);
        card.Padding = new Padding(CardPaddingX, CardPaddingY, CardPaddingX, CardPaddingY);
        card.Controls.AddRange([brand, title, status, dots, help, actions]);
        center.Controls.Add(card);
        center.Paint += (_, e) => PaintCard(e.Graphics);
        center.Resize += (_, _) => PlaceCard();
        card.SizeChanged += (_, _) => PlaceCard();

        var bar = new Panel { Dock = DockStyle.Bottom, Height = 52, BackColor = Palette.Forest };
        chip.Text = SearchScreen.Computer(pcName);
        roomLine.Text = SearchScreen.Room(room);
        bar.Controls.AddRange([chip, dot, line, roomLine]);
        bar.Resize += (_, _) => PlaceBar(bar);

        Controls.Add(center);
        Controls.Add(bar);
        SetLine(SearchLine.Searching);
        Fit(title);
        Fit(status);
        CenterInCard(brand, top: 0, bottom: 12);
        CenterInCard(dots, top: 12, bottom: 4);
        CenterInCard(actions, top: 20, bottom: 0);

        tick.Tick += (_, _) => dots.Step();
        VisibleChanged += (_, _) => tick.Enabled = Visible;
    }

    /// <summary>"Ввести адрес вручную".</summary>
    public event Action? ManualClicked;

    /// <summary>"Выход": the window asks for the password, as the key combination does.</summary>
    public event Action? ExitClicked;

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public string Title
    {
        get => title.Text;
        set
        {
            title.Text = value;
            Fit(title);
        }
    }

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public string Status
    {
        get => status.Text;
        set
        {
            status.Text = value;
            Fit(status);
        }
    }

    /// <summary>The check list (K4); null takes it away.</summary>
    public void SetHelp(IReadOnlyList<string>? lines)
    {
        help.Text = SearchScreen.Help(lines);
        help.Visible = lines is not null;
        if (help.Visible)
        {
            help.Fit();
        }
    }

    /// <summary>The dark bar's state: searching, no network, or found.</summary>
    public void SetLine(SearchLine state)
    {
        dot.Color = state switch
        {
            SearchLine.NoNetwork => Palette.Danger,
            SearchLine.Connecting => Palette.Ok,
            _ => Palette.Sun,
        };
        line.Text = SearchScreen.State(state);
        dot.Invalidate();
        if (line.Parent is Panel bar)
        {
            PlaceBar(bar);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            tick.Dispose();
        }

        base.Dispose(disposing);
    }

    private static Label Line(float size, FontStyle style, Color color) =>
        new()
        {
            AutoSize = false,
            Width = TextWidth,
            TextAlign = ContentAlignment.TopCenter,
            ForeColor = color,
            Font = new Font("Segoe UI", size, style),
            Margin = new Padding(0, 4, 0, 4),
        };

    /// <summary>A label as tall as its text at the card's width.</summary>
    private static void Fit(Label label)
    {
        var size = TextRenderer.MeasureText(
            label.Text.Length == 0 ? " " : label.Text,
            label.Font,
            new Size(TextWidth - label.Padding.Horizontal, int.MaxValue),
            TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl);
        label.Height = size.Height + label.Padding.Vertical + 4;
    }

    /// <summary>In the middle of the card's width: the card stacks top-down from its left edge.</summary>
    private static void CenterInCard(Control control, int top, int bottom)
    {
        var size = control.GetPreferredSize(Size.Empty);
        control.Margin = new Padding(Math.Max(0, (TextWidth - size.Width) / 2), top, 0, bottom);
    }

    private void PlaceCard()
    {
        card.Left = Math.Max(16, (center.Width - card.Width) / 2);
        card.Top = Math.Max(16, (center.Height - card.Height) / 2);
        center.Invalidate();
    }

    /// <summary>The card's rounded edge, drawn around the content so its square corners stay inside.</summary>
    private void PaintCard(Graphics g)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        var box = Rectangle.Inflate(card.Bounds, Radius / 3, Radius / 3);
        using var path = NativeStyle.Rounded(box, Radius);
        using var fill = new SolidBrush(Palette.Surface);
        using var edge = new Pen(Palette.Line);
        g.FillPath(fill, path);
        g.DrawPath(edge, path);
    }

    private void PlaceBar(Panel bar)
    {
        chip.Left = 24;
        chip.Top = (bar.Height - chip.Height) / 2;
        dot.Left = chip.Right + 24;
        dot.Top = (bar.Height - dot.Height) / 2;
        line.Left = dot.Right + 8;
        line.Top = (bar.Height - line.Height) / 2;
        roomLine.Left = bar.Width - roomLine.Width - 24;
        roomLine.Top = (bar.Height - roomLine.Height) / 2;
    }

    /// <summary>Words in a rounded pill: the "Sinf" mark, the computer's name on the bar.</summary>
    private sealed class Pill : Label
    {
        private readonly Color fill;
        private readonly Color behind;

        public Pill(string text, Color fill, Color ink, Color behind)
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            this.fill = fill;
            this.behind = behind;
            Text = text;
            ForeColor = ink;
            BackColor = behind;
            AutoSize = true;
            Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            Padding = new Padding(12, 4, 12, 4);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(behind);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using var path = NativeStyle.Rounded(new Rectangle(0, 0, Width - 1, Height - 1), Height / 2);
            using var brush = new SolidBrush(fill);
            g.FillPath(brush, path);
            TextRenderer.DrawText(g, Text, Font, ClientRectangle, ForeColor,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
        }
    }

    /// <summary>The check list: soft saffron with a rounded edge (K4).</summary>
    private sealed class SoftBox : Label
    {
        public SoftBox()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            AutoSize = false;
            BackColor = Palette.Surface;
            ForeColor = Palette.Text;
            Font = new Font("Segoe UI", 10.5f);
            Padding = new Padding(16, 12, 16, 12);
        }

        public void Fit()
        {
            var size = TextRenderer.MeasureText(
                Text.Length == 0 ? " " : Text,
                Font,
                new Size(Width - Padding.Horizontal, int.MaxValue),
                TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl);
            Height = size.Height + Padding.Vertical + 4;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Palette.Surface);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using var path = NativeStyle.Rounded(new Rectangle(0, 0, Width - 1, Height - 1), 12);
            using var brush = new SolidBrush(Palette.SunSofter);
            using var pen = new Pen(Palette.SunSoft);
            g.FillPath(brush, path);
            g.DrawPath(pen, path);
            var inner = new Rectangle(Padding.Left, Padding.Top, Width - Padding.Horizontal, Height - Padding.Vertical);
            TextRenderer.DrawText(g, Text, Font, inner, ForeColor, TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl);
        }
    }

    /// <summary>Three dots, one of them full, moving once a second: the search is alive, at no cost.</summary>
    private sealed class Dots : Control
    {
        private const int Diameter = 10;
        private const int Gap = 8;
        private int step;

        public Dots()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            BackColor = Palette.Surface;
            Size = GetPreferredSize(Size.Empty);
        }

        public override Size GetPreferredSize(Size proposedSize) => new((3 * Diameter) + (2 * Gap), Diameter);

        public void Step()
        {
            step = (step + 1) % 3;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            for (var i = 0; i < 3; i++)
            {
                using var brush = new SolidBrush(i == step ? Palette.Accent : Palette.LineStrong);
                g.FillEllipse(brush, i * (Diameter + Gap), 0, Diameter - 1, Diameter - 1);
            }
        }
    }

    /// <summary>The state's dot on the dark bar.</summary>
    private sealed class Dot : Control
    {
        public Dot()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            BackColor = Palette.Forest;
        }

        [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
        public Color Color { get; set; } = Palette.Sun;

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using var brush = new SolidBrush(Color);
            e.Graphics.FillEllipse(brush, 0, 0, Width - 1, Height - 1);
        }
    }
}
