using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// "Программы кабинета" (K8, ADR-029): programs of this room beyond the eight, by name and file. The
/// teacher picks the file on this computer; only its name is kept, and each student computer finds
/// the same file under its own Program Files. Takes effect from the next lesson.
/// </summary>
internal sealed class RoomAppsDialog : Form
{
    private readonly List<RoomApp> apps;
    private readonly ListView list = new()
    {
        View = View.Details,
        FullRowSelect = true,
        MultiSelect = false,
        HeaderStyle = ColumnHeaderStyle.Nonclickable,
        Size = new Size(560, 220),
    };
    private readonly TextBox name = new() { Width = 260, PlaceholderText = "Например, Кумир" };
    private readonly TextBox exe = new() { Width = 260, ReadOnly = true, PlaceholderText = "kumir2.exe" };
    private readonly Label problem = new()
    {
        AutoSize = true,
        MaximumSize = new Size(560, 0),
        ForeColor = Palette.Danger,
    };
    private readonly NativeButton add = new("Добавить", ButtonVariant.Accent) { AutoSize = true };
    private readonly NativeButton remove = new("Удалить выбранную", ButtonVariant.Plain) { AutoSize = true, Enabled = false };

    public RoomAppsDialog(IReadOnlyList<RoomApp> current)
    {
        apps = [.. current.Where(a => RoomApps.IsId(a.Id) && RoomApps.Problem(a.Name, a.Exe) is null)];
        Text = "Программы кабинета";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        NativeStyle.Dialog(this);
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        BackColor = Palette.Surface;
        ForeColor = Palette.Text;
        list.Columns.Add("Название на плитке", 240);
        list.Columns.Add("Файл программы", 300);
        list.SelectedIndexChanged += (_, _) => remove.Enabled = list.SelectedItems.Count > 0;

        var pick = new NativeButton("Выбрать файл…", ButtonVariant.Plain) { AutoSize = true };
        pick.Click += (_, _) => PickFile();
        add.Click += (_, _) => Add();
        remove.Click += (_, _) => Remove();

        var form = new TableLayoutPanel { AutoSize = true, ColumnCount = 3, Margin = new Padding(0, 12, 0, 0) };
        form.Controls.Add(new Label { Text = "Название", AutoSize = true, Anchor = AnchorStyles.Left }, 0, 0);
        form.Controls.Add(name, 1, 0);
        form.Controls.Add(new Label { Text = "Файл", AutoSize = true, Anchor = AnchorStyles.Left }, 0, 1);
        form.Controls.Add(exe, 1, 1);
        form.Controls.Add(pick, 2, 1);

        var save = new NativeButton("Сохранить", ButtonVariant.Accent) { AutoSize = true, DialogResult = DialogResult.OK };
        var cancel = new NativeButton("Отмена", ButtonVariant.Ghost) { AutoSize = true, DialogResult = DialogResult.Cancel };
        AcceptButton = save;
        CancelButton = cancel;
        var buttons = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0, 12, 0, 0) };
        buttons.Controls.Add(save);
        buttons.Controls.Add(cancel);
        var listButtons = new FlowLayoutPanel { AutoSize = true };
        listButtons.Controls.Add(add);
        listButtons.Controls.Add(remove);

        var layout = new FlowLayoutPanel
        {
            AutoSize = true,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            Dock = DockStyle.Fill,
        };
        layout.Controls.Add(new Label
        {
            Text = "Кроме восьми программ Sinf (Paint, Блокнот, Word, Excel, PowerPoint, Scratch, Arduino, "
                + "Python) ученикам можно дать свои программы кабинета: Кумир, GIMP, Lazarus и другие. "
                + "Программа должна стоять на компьютерах учеников в Program Files; путь на каждом искать "
                + "не нужно — ученический компьютер найдёт файл сам. Плитка появится в «Программы у "
                + "учеников» со следующего урока.",
            AutoSize = true,
            MaximumSize = new Size(560, 0),
            Margin = new Padding(0, 0, 0, 12),
        });
        layout.Controls.Add(list);
        layout.Controls.Add(form);
        layout.Controls.Add(listButtons);
        layout.Controls.Add(problem);
        layout.Controls.Add(buttons);
        Controls.Add(layout);
        Fill();
    }

    /// <summary>The list as saved by "Сохранить".</summary>
    public IReadOnlyList<RoomApp> Apps => apps;

    private void Fill()
    {
        list.Items.Clear();
        foreach (var app in apps)
        {
            list.Items.Add(new ListViewItem([app.Name, app.Exe]) { Tag = app.Id });
        }

        add.Enabled = apps.Count < RoomApps.Max;
        remove.Enabled = false;
    }

    private void PickFile()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Файл программы",
            Filter = "Программа (*.exe)|*.exe",
            InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            CheckFileExists = true,
        };
        if (dialog.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        exe.Text = Path.GetFileName(dialog.FileName);
        if (string.IsNullOrWhiteSpace(name.Text))
        {
            name.Text = Path.GetFileNameWithoutExtension(dialog.FileName);
        }

        var under = RoomApps.Roots
            .Select(Environment.ExpandEnvironmentVariables)
            .Where(root => !root.Contains('%'))
            .Any(root => dialog.FileName.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase));
        problem.Text = under
            ? string.Empty
            : "Этот файл лежит не в Program Files: ученические компьютеры ищут программу только там. "
                + "Поставьте её «для всех пользователей».";
    }

    private void Add()
    {
        var why = RoomApps.Problem(name.Text, exe.Text);
        if (why is null && apps.Any(a => string.Equals(a.Exe, exe.Text, StringComparison.OrdinalIgnoreCase)))
        {
            why = "Эта программа уже в списке.";
        }

        var id = RoomApps.NextId(apps);
        if (why is null && id is null)
        {
            why = $"В списке уже {RoomApps.Max} программ.";
        }

        problem.Text = why ?? string.Empty;
        if (why is not null)
        {
            return;
        }

        apps.Add(new RoomApp(id!, name.Text.Trim(), exe.Text));
        name.Text = string.Empty;
        exe.Text = string.Empty;
        Fill();
    }

    private void Remove()
    {
        if (list.SelectedItems.Count == 0)
        {
            return;
        }

        var id = (string)list.SelectedItems[0].Tag!;
        apps.RemoveAll(a => a.Id == id);
        Fill();
    }
}
