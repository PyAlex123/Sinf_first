using System.Drawing.Drawing2D;
using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The student's "Ищем компьютер учителя…" screen (K9), laid out as the page's waiting screen (R6):
/// a light background with "Sinf" at the top, a white card in the middle — a sign, the title, the
/// state, the check list after half a minute (K4), "Ввести адрес вручную" — and a dark bar below with
/// the computer's name, the state of the search, the room and "Выход". Nothing moves but three dots,
/// once a second, and only while the screen is shown (CLAUDE.md §3.1).
/// </summary>
internal sealed class SearchPanel : Panel
{
    private const int CardWidth = 640;
    private const int CardPadding = 40;
    private const int Radius = 24;
    private const int TextWidth = CardWidth - (2 * CardPadding);

    private readonly Panel center = new() { Dock = DockStyle.Fill, BackColor = Palette.Background };
    private readonly FlowLayoutPanel card = new()
    {
        FlowDirection = FlowDirection.TopDown,
        WrapContents = false,
        AutoSize = true,
        AutoSizeMode = AutoSizeMode.GrowAndShrink,
        BackColor = Palette.Surface,
    };
    private readonly Sign sign = new() { Size = new Size(88, 88) };
    private readonly Label dots = Line(16f, FontStyle.Regular, Palette.Accent);
    private readonly Label title = Line(24f, FontStyle.Bold, Palette.Text);
    private readonly Label status = Line(13f, FontStyle.Regular, Palette.Muted);
    private readonly Label help = Line(11.5f, FontStyle.Regular, Palette.Text, ContentAlignment.TopLeft);
    private readonly Button manual = new()
    {
        Text = "Ввести адрес вручную",
        AutoSize = true,
        FlatStyle = FlatStyle.Flat,
        BackColor = Palette.Forest,
        ForeColor = Palette.OnForest,
        Font = new Font("Segoe UI", 12f, FontStyle.Bold),
        Padding = new Padding(16, 8, 16, 8),
        Cursor = Cursors.Hand,
    };
    private readonly Label chip = new()
    {
        AutoSize = true,
        BackColor = Palette.Forest2,
        ForeColor = Palette.OnForest,
        Font = new Font("Segoe UI", 12f, FontStyle.Bold),
        Padding = new Padding(12, 8, 12, 8),
    };
    private readonly Dot dot = new() { Size = new Size(12, 12) };
    private readonly Label line = new()
    {
        AutoSize = true,
        ForeColor = Palette.OnForestSoft,
        Font = new Font("Segoe UI", 11.5f),
    };
    private readonly Button exit = new()
    {
        Text = "Выход",
        AutoSize = false,
        Size = new Size(160, 48),
        FlatStyle = FlatStyle.Flat,
        BackColor = Palette.Forest,
        ForeColor = Palette.OnForest,
        Font = new Font("Segoe UI", 12f, FontStyle.Bold),
        Cursor = Cursors.Hand,
    };
    private readonly System.Windows.Forms.Timer tick = new() { Interval = 1000 };
    private readonly string? room;
    private int ticks;

    public SearchPanel(string? pcName, string? roomCode)
    {
        Dock = DockStyle.Fill;
        BackColor = Palette.Background;
        room = roomCode;
        title.Text = SearchScreen.Title;
        status.Text = SearchScreen.Lead;
        dots.Text = SearchScreen.Dots(0);

        manual.FlatAppearance.BorderSize = 0;
        manual.Margin = new Padding((TextWidth - manual.PreferredSize.Width) / 2, 20, 0, 0);
        manual.Click += (_, _) => ManualClicked?.Invoke();
        sign.Margin = new Padding((TextWidth - sign.Width) / 2, 0, 0, 12);
        help.BackColor = Palette.SunSofter;
        help.Padding = new Padding(16, 12, 16, 12);
        help.Margin = new Padding(0, 16, 0, 0);
        help.Visible = false;
        card.Padding = new Padding(CardPadding, 36, CardPadding, 36);
        card.Controls.AddRange([sign, dots, title, status, help, manual]);
        center.Controls.Add(card);
        center.Paint += (_, e) => PaintCard(e.Graphics);
        center.Resize += (_, _) => PlaceCard();
        card.SizeChanged += (_, _) => PlaceCard();

        var top = new Panel { Dock = DockStyle.Top, Height = 72, BackColor = Palette.Background };
        top.Controls.Add(new Label
        {
            Text = "Sinf",
            AutoSize = true,
            Location = new Point(32, 20),
            ForeColor = Palette.Forest,
            Font = new Font("Segoe UI", 18f, FontStyle.Bold),
        });

        var bar = new Panel { Dock = DockStyle.Bottom, Height = 88, BackColor = Palette.Forest };
        chip.Text = SearchScreen.Computer(pcName);
        exit.FlatAppearance.BorderColor = Palette.ForestLine;
        exit.FlatAppearance.BorderSize = 1;
        exit.Click += (_, _) => ExitClicked?.Invoke();
        bar.Controls.AddRange([chip, dot, line, exit]);
        bar.Resize += (_, _) => PlaceBar(bar);

        Controls.Add(center);
        Controls.Add(top);
        Controls.Add(bar);
        SetLine(SearchLine.Searching);
        Fit(title);
        Fit(status);
        Fit(dots);

        tick.Tick += (_, _) => dots.Text = SearchScreen.Dots(++ticks);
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
            Fit(help);
        }
    }

    /// <summary>The dark bar's state: searching, no network, or found.</summary>
    public void SetLine(SearchLine state)
    {
        dot.Color = state switch
        {
            SearchLine.NoNetwork => Palette.Danger,
            SearchLine.Connecting => Palette.Accent,
            _ => Palette.Sun,
        };
        line.Text = $"{SearchScreen.State(state)}   ·   {SearchScreen.Room(room)}";
        dot.Invalidate();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            tick.Dispose();
        }

        base.Dispose(disposing);
    }

    private static Label Line(float size, FontStyle style, Color color, ContentAlignment align = ContentAlignment.TopCenter) =>
        new()
        {
            AutoSize = false,
            Width = TextWidth,
            TextAlign = align,
            ForeColor = color,
            Font = new Font("Segoe UI", size, style),
            Margin = new Padding(0, 4, 0, 4),
        };

    /// <summary>A label as tall as its text at the card's width.</summary>
    private static void Fit(Label label)
    {
        var inner = TextWidth - label.Padding.Horizontal;
        var size = TextRenderer.MeasureText(
            label.Text.Length == 0 ? " " : label.Text,
            label.Font,
            new Size(inner, int.MaxValue),
            TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl);
        label.Height = size.Height + label.Padding.Vertical + 4;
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
        // Wider than the content by a third of the radius: the content's square corners fall inside the arcs.
        var box = Rectangle.Inflate(card.Bounds, Radius / 3, Radius / 3);
        using var path = Rounded(box, Radius);
        using var fill = new SolidBrush(Palette.Surface);
        using var edge = new Pen(Palette.Line);
        g.FillPath(fill, path);
        g.DrawPath(edge, path);
    }

    private void PlaceBar(Panel bar)
    {
        chip.Left = 32;
        chip.Top = (bar.Height - chip.Height) / 2;
        dot.Left = chip.Right + 20;
        dot.Top = (bar.Height - dot.Height) / 2;
        line.Left = dot.Right + 10;
        line.Top = (bar.Height - line.Height) / 2;
        exit.Left = bar.Width - exit.Width - 32;
        exit.Top = (bar.Height - exit.Height) / 2;
    }

    private static GraphicsPath Rounded(Rectangle box, int radius)
    {
        var path = new GraphicsPath();
        var d = radius * 2;
        path.AddArc(box.Left, box.Top, d, d, 180, 90);
        path.AddArc(box.Right - d, box.Top, d, d, 270, 90);
        path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
        path.AddArc(box.Left, box.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    /// <summary>A magnifying glass in a soft green circle, as the page draws its clock (R6).</summary>
    private sealed class Sign : Control
    {
        public Sign()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            BackColor = Palette.Surface;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using var soft = new SolidBrush(Palette.AccentSoft);
            g.FillEllipse(soft, 0, 0, Width - 1, Height - 1);
            using var pen = new Pen(Palette.Forest, 4f) { StartCap = LineCap.Round, EndCap = LineCap.Round };
            var lens = new Rectangle(Width * 30 / 100, Height * 28 / 100, Width * 32 / 100, Height * 32 / 100);
            g.DrawEllipse(pen, lens);
            g.DrawLine(pen, lens.Right - 2, lens.Bottom - 2, Width * 70 / 100, Height * 70 / 100);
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
