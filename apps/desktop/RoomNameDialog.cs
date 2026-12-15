namespace Sinf.Desktop;

/// <summary>The room's name on the teacher's bar, "Кабинет 204" (K2): which room this window runs.</summary>
internal sealed class RoomNameDialog : Form
{
    public const int MaxLength = 40;

    private readonly TextBox name = new() { Width = 300, MaxLength = MaxLength };

    public RoomNameDialog(string? current)
    {
        Text = "Название кабинета";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Font = new Font("Segoe UI", 11f);
        Padding = new Padding(20);
        name.Text = current ?? string.Empty;

        var ok = new Button { Text = "Сохранить", AutoSize = true };
        var cancel = new Button { Text = "Отмена", AutoSize = true, DialogResult = DialogResult.Cancel };
        ok.Click += (_, _) =>
        {
            RoomName = Normalize(name.Text);
            DialogResult = DialogResult.OK;
        };
        AcceptButton = ok;
        CancelButton = cancel;

        var buttons = new FlowLayoutPanel { AutoSize = true };
        buttons.Controls.Add(ok);
        buttons.Controls.Add(cancel);

        var layout = new FlowLayoutPanel
        {
            AutoSize = true,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            Dock = DockStyle.Fill,
        };
        layout.Controls.Add(new Label
        {
            Text = "Как в школе называют этот компьютерный класс, например «Кабинет 204». Название видно в полосе окна.",
            AutoSize = true,
            MaximumSize = new Size(420, 0),
        });
        layout.Controls.Add(name);
        layout.Controls.Add(buttons);
        Controls.Add(layout);
    }

    /// <summary>The name typed, or null when it was left empty.</summary>
    public string? RoomName { get; private set; }

    public static string? Normalize(string? text)
    {
        var clean = string.Join(' ', (text ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        clean = new string(clean.Where(c => !char.IsControl(c)).ToArray());
        return clean.Length == 0 ? null : clean[..Math.Min(clean.Length, MaxLength)];
    }
}
