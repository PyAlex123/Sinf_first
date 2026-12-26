using System.ComponentModel;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// A button of the app's own window, drawn the way the author approved in the simulator (stage 10,
/// S3–S4; <c>apps/web/src/pages/teacher/simulator/native/NativeButton.svelte</c>): rounded, a hair of
/// edge, a stronger colour under the mouse, a step down when pressed. Colours and sizes come from
/// <see cref="NativeLook"/>, which a test compares with the simulator.
/// </summary>
internal sealed class NativeButton : Button
{
    private ButtonVariant variant;
    private ButtonSize size;
    private bool hover;
    private bool pressed;

    public NativeButton(string text, ButtonVariant variant = ButtonVariant.Plain, ButtonSize size = ButtonSize.Md)
    {
        SetStyle(
            ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer
                | ControlStyles.UserPaint
                | ControlStyles.ResizeRedraw
                | ControlStyles.SupportsTransparentBackColor,
            true);
        Text = text;
        this.variant = variant;
        this.size = size;
        BackColor = Color.Transparent;
        Cursor = Cursors.Hand;
        Font = new Font("Segoe UI Semibold", size == ButtonSize.Lg ? 11.5f : 10f);
        AutoSize = false;
        Margin = new Padding(4);
        FitText();
    }

    /// <summary>The kind of button; changing it repaints.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public ButtonVariant Variant
    {
        get => variant;
        set
        {
            variant = value;
            Invalidate();
        }
    }

    /// <summary>
    /// False for the strips over a program: a click reaches the button and the program keeps the
    /// keyboard (H6), so Paint goes on drawing.
    /// </summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool TakesFocus
    {
        get => GetStyle(ControlStyles.Selectable);
        set
        {
            SetStyle(ControlStyles.Selectable, value);
            TabStop = value;
        }
    }

    protected override void OnTextChanged(EventArgs e)
    {
        base.OnTextChanged(e);
        FitText();
    }

    protected override void OnFontChanged(EventArgs e)
    {
        base.OnFontChanged(e);
        FitText();
    }

    protected override void OnDpiChangedAfterParent(EventArgs e)
    {
        base.OnDpiChangedAfterParent(e);
        FitText();
    }

    /// <summary>With AutoSize on, a layout asks this: the same size the button gives itself.</summary>
    public override Size GetPreferredSize(Size proposedSize) => Size;

    /// <summary>As wide as the words and the padding, as high as the size says.</summary>
    private void FitText()
    {
        var words = TextRenderer.MeasureText(Text.Length == 0 ? " " : Text, Font);
        var side = LogicalToDeviceUnits(NativeLook.SidePadding(size));
        Size = new Size(words.Width + (2 * side), Math.Max(LogicalToDeviceUnits(NativeLook.Height(size)), words.Height + 6));
    }

    protected override void OnMouseEnter(EventArgs e)
    {
        hover = true;
        Invalidate();
        base.OnMouseEnter(e);
    }

    protected override void OnMouseLeave(EventArgs e)
    {
        hover = false;
        pressed = false;
        Invalidate();
        base.OnMouseLeave(e);
    }

    protected override void OnMouseDown(MouseEventArgs mevent)
    {
        pressed = mevent.Button == MouseButtons.Left;
        Invalidate();
        base.OnMouseDown(mevent);
    }

    protected override void OnMouseUp(MouseEventArgs mevent)
    {
        pressed = false;
        Invalidate();
        base.OnMouseUp(mevent);
    }

    protected override void OnEnabledChanged(EventArgs e)
    {
        Cursor = Enabled ? Cursors.Hand : Cursors.Default;
        base.OnEnabledChanged(e);
    }

    protected override void OnPaint(PaintEventArgs pevent)
    {
        var g = pevent.Graphics;
        // What is behind the corners: the parent's colour.
        using (var behind = new SolidBrush(Parent?.BackColor ?? Palette.Surface))
        {
            g.FillRectangle(behind, ClientRectangle);
        }

        g.SmoothingMode = SmoothingMode.AntiAlias;
        var tokens = NativeLook.Tokens(variant);
        var fill = hover && Enabled ? Palette.Of(tokens.Hover) : tokens.Fill is { } f ? Palette.Of(f) : (Color?)null;
        var ink = Palette.Of(tokens.Ink);
        if (!Enabled)
        {
            ink = Blend(ink, fill ?? Parent?.BackColor ?? Palette.Surface);
        }

        var box = new Rectangle(0, pressed ? 1 : 0, Width - 1, Height - (pressed ? 2 : 1));
        using var path = NativeStyle.Rounded(box, LogicalToDeviceUnits(NativeLook.Radius(size)));
        if (fill is { } paint)
        {
            using var brush = new SolidBrush(paint);
            g.FillPath(brush, path);
        }

        if (tokens.Edge is { } edge)
        {
            using var pen = new Pen(Palette.Of(edge));
            g.DrawPath(pen, path);
        }

        if (Focused && ShowFocusCues)
        {
            using var ring = new Pen(Palette.Accent, 2f);
            using var outer = NativeStyle.Rounded(Rectangle.Inflate(box, -2, -2), LogicalToDeviceUnits(NativeLook.Radius(size)) - 2);
            g.DrawPath(ring, outer);
        }

        TextRenderer.DrawText(
            g,
            Text,
            Font,
            box,
            ink,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
    }

    /// <summary>Half way to the background: the words of a button that does nothing now.</summary>
    private static Color Blend(Color a, Color b) =>
        Color.FromArgb((a.R + b.R) / 2, (a.G + b.G) / 2, (a.B + b.B) / 2);
}

/// <summary>The shared pieces of the approved look: rounded shapes, rounded windows, the dialogs, the menu.</summary>
internal static class NativeStyle
{
    private const int DwmWindowCornerPreference = 33;
    private const int DwmCornerRound = 2;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    public static GraphicsPath Rounded(Rectangle box, int radius)
    {
        var path = new GraphicsPath();
        var d = Math.Max(1, Math.Min(radius * 2, Math.Min(box.Width, box.Height)));
        path.AddArc(box.Left, box.Top, d, d, 180, 90);
        path.AddArc(box.Right - d, box.Top, d, d, 270, 90);
        path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
        path.AddArc(box.Left, box.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    /// <summary>
    /// Rounded corners for a window without a frame (the strip over a program, the teacher's small
    /// panel). Windows 11 rounds it itself, smooth and with a shadow; Windows 10 cannot, so the window
    /// is cut to the shape — corners without smoothing, still round. <paramref name="radius"/> at 96 DPI.
    /// </summary>
    public static void Round(Form form, int radius)
    {
        var preference = DwmCornerRound;
        var rounded = false;
        void Apply()
        {
            if (!rounded)
            {
                try
                {
                    rounded = DwmSetWindowAttribute(form.Handle, DwmWindowCornerPreference, ref preference, sizeof(int)) == 0
                        && Environment.OSVersion.Version.Build >= 22000;
                }
                catch (Exception error) when (error is DllNotFoundException or EntryPointNotFoundException)
                {
                    rounded = false;
                }
            }

            if (!rounded)
            {
                using var path = Rounded(new Rectangle(0, 0, form.Width, form.Height), form.LogicalToDeviceUnits(radius));
                var old = form.Region;
                form.Region = new Region(path);
                old?.Dispose();
            }
        }

        form.HandleCreated += (_, _) => Apply();
        form.SizeChanged += (_, _) =>
        {
            if (form.IsHandleCreated && !rounded)
            {
                Apply();
            }
        };
    }

    /// <summary>
    /// The look of a small window (S4): white, Segoe UI, room around the content. The title bar stays
    /// Windows' own (the author's choice): it moves, closes and reads aloud as every window does.
    /// </summary>
    public static void Dialog(Form form)
    {
        form.BackColor = Palette.Surface;
        form.ForeColor = Palette.Body;
        form.Font = new Font("Segoe UI", 10.5f);
        form.Padding = new Padding(24);
    }

    /// <summary>A row of buttons at the right: the main one last, as in the simulator's windows.</summary>
    public static FlowLayoutPanel ButtonRow(params Button[] buttons)
    {
        var row = new FlowLayoutPanel
        {
            AutoSize = true,
            FlowDirection = FlowDirection.RightToLeft,
            WrapContents = false,
            Dock = DockStyle.Fill,
            Margin = new Padding(0, 16, 0, 0),
        };
        foreach (var button in buttons.Reverse())
        {
            row.Controls.Add(button);
        }

        return row;
    }

    /// <summary>A quiet line under a field: what it is for.</summary>
    public static Label Hint(string text, int width = 420) => new()
    {
        Text = text,
        AutoSize = true,
        MaximumSize = new Size(width, 0),
        ForeColor = Palette.Muted,
        Font = new Font("Segoe UI", 9.75f),
        Margin = new Padding(0, 4, 0, 8),
    };
}

/// <summary>The ⚙ Кабинет menu in the approved look (`NativeMenu.svelte`): a soft line under the mouse.</summary>
internal sealed class NativeMenuRenderer : ToolStripProfessionalRenderer
{
    public NativeMenuRenderer()
        : base(new MenuColours())
    {
        RoundedEdges = true;
    }

    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
    {
        if (!e.Item.Selected || !e.Item.Enabled)
        {
            return;
        }

        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        var box = new Rectangle(4, 1, e.Item.Width - 8, e.Item.Height - 2);
        using var path = NativeStyle.Rounded(box, 6);
        using var brush = new SolidBrush(Palette.AccentSofter);
        g.FillPath(brush, path);
    }

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
    {
        e.TextColor = e.Item.Enabled ? Palette.Body : Palette.Muted;
        base.OnRenderItemText(e);
    }

    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
    {
        var y = e.Item.Height / 2;
        using var pen = new Pen(Palette.LineSoft);
        e.Graphics.DrawLine(pen, 8, y, e.Item.Width - 8, y);
    }

    private sealed class MenuColours : ProfessionalColorTable
    {
        public override Color ToolStripDropDownBackground => Palette.Surface;

        public override Color ImageMarginGradientBegin => Palette.Surface;

        public override Color ImageMarginGradientMiddle => Palette.Surface;

        public override Color ImageMarginGradientEnd => Palette.Surface;

        public override Color MenuBorder => Palette.LineStrong;

        public override Color MenuItemBorder => Palette.AccentSofter;

        public override Color MenuItemSelected => Palette.AccentSofter;

        public override Color SeparatorDark => Palette.LineSoft;

        public override Color SeparatorLight => Palette.Surface;
    }
}

/// <summary>A small round dot: "ПК на связи" on the teacher's bar.</summary>
internal sealed class RoundDot : Control
{
    public RoundDot()
    {
        SetStyle(
            ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor,
            true);
        BackColor = Color.Transparent;
        Size = new Size(8, 8);
    }

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public Color Color { get; set; } = Palette.LineStrong;

    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var brush = new SolidBrush(Color);
        e.Graphics.FillEllipse(brush, 0, 0, Width - 1, Height - 1);
    }
}
