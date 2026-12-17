using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// The room of this teacher's computer (K2, K3; ADR-028): its name on the bar and its code. Shown by
/// itself at the first start — the code is what the installer of every student computer is given —
/// and afterwards from ⚙ Кабинет.
/// </summary>
internal sealed class RoomWizard : Form
{
    public const int MaxNameLength = 40;

    private readonly TextBox name = new() { Width = 320, MaxLength = MaxNameLength };
    private readonly Label code = new() { AutoSize = true, Font = new Font("Segoe UI", 28f, FontStyle.Bold), ForeColor = Palette.AccentInk };

    public RoomWizard(string? currentName, string currentCode, bool firstRun)
    {
        RoomCode = currentCode;
        Text = firstRun ? "Sinf — кабинет" : "Кабинет";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        NativeStyle.Dialog(this);
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(24);
        BackColor = Palette.Surface;
        ForeColor = Palette.Text;
        name.Text = currentName ?? string.Empty;
        code.Text = Core.RoomCode.Format(currentCode);

        var ok = new NativeButton("Готово", ButtonVariant.Accent) { AutoSize = true };
        ok.Click += (_, _) =>
        {
            RoomName = Normalize(name.Text);
            DialogResult = DialogResult.OK;
        };
        AcceptButton = ok;
        var buttons = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0, 12, 0, 0) };
        buttons.Controls.Add(ok);
        if (!firstRun)
        {
            var cancel = new NativeButton("Отмена", ButtonVariant.Ghost) { AutoSize = true, DialogResult = DialogResult.Cancel };
            CancelButton = cancel;
            buttons.Controls.Add(cancel);
        }

        var renew = new NativeButton("Новый код…", ButtonVariant.Plain) { AutoSize = true, Margin = new Padding(16, 16, 0, 0) };
        renew.Click += (_, _) => Renew();
        var codeRow = new FlowLayoutPanel { AutoSize = true, WrapContents = false };
        codeRow.Controls.Add(code);
        codeRow.Controls.Add(renew);
        var flash = new NativeButton("Подготовить флешку…", ButtonVariant.Plain) { AutoSize = true, Margin = new Padding(0, 8, 0, 0) };
        flash.Click += (_, _) => PrepareFlash(currentCode);

        var layout = new FlowLayoutPanel
        {
            AutoSize = true,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            Dock = DockStyle.Fill,
        };
        if (firstRun)
        {
            layout.Controls.Add(new Label
            {
                Text = "Это компьютер учителя. Назовите кабинет и запишите его код.",
                AutoSize = true,
                Font = new Font("Segoe UI", 13f, FontStyle.Bold),
                Margin = new Padding(0, 0, 0, 12),
            });
        }

        layout.Controls.Add(new Label { Text = "Название кабинета, например «Кабинет 204»:", AutoSize = true });
        layout.Controls.Add(name);
        layout.Controls.Add(new Label { Text = "Код кабинета:", AutoSize = true, Margin = new Padding(0, 16, 0, 0) });
        layout.Controls.Add(codeRow);
        layout.Controls.Add(new Label
        {
            Text = "Этот код вводят при установке Sinf на компьютеры учеников (поле «Код кабинета» "
                + "или /ROOM=; проще — «Подготовить флешку»). С ним ПК учеников сами находят этот "
                + "компьютер, без пароля на каждом, "
                + "и не путают его с соседним кабинетом. Код всегда можно посмотреть: ⚙ Кабинет → "
                + "«Кабинет и код».",
            AutoSize = true,
            MaximumSize = new Size(460, 0),
        });
        layout.Controls.Add(flash);
        layout.Controls.Add(buttons);
        Controls.Add(layout);
    }

    /// <summary>The name typed, or null when it was left empty.</summary>
    public string? RoomName { get; private set; }

    /// <summary>The room's code: the one it had, or a new one.</summary>
    public string RoomCode { get; private set; }

    private void Renew()
    {
        var answer = MessageBox.Show(
            this,
            "Новый код нужен, если старый узнали посторонние.\n\n"
            + "ПК учеников, которые уже нашли этот компьютер, останутся с ним. Новые ПК ставьте с новым "
            + "кодом. ПК, поставленные со старым кодом, но ещё ни разу не нашедшие учителя, его не найдут — "
            + "их нужно переставить с новым кодом.\n\nСделать новый код?",
            "Sinf",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2);
        if (answer != DialogResult.Yes)
        {
            return;
        }

        RoomCode = Core.RoomCode.New();
        code.Text = Core.RoomCode.Format(RoomCode);
    }

    /// <summary>
    /// «Установить ученику.cmd» with this room's code on a flash drive (K7, docs/classroom-setup.md):
    /// next to Sinf-setup-….exe it installs a student computer with one question, its number.
    /// </summary>
    private void PrepareFlash(string savedCode)
    {
        if (RoomCode != savedCode)
        {
            // The new code is not kept until "Готово": a flash drive with it would point nowhere.
            MessageBox.Show(this, "Новый код ещё не сохранён. Нажмите «Готово», откройте это окно снова "
                + "(⚙ Кабинет → «Кабинет и код») и подготовьте флешку.", "Sinf",
                MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        using var pick = new FolderBrowserDialog
        {
            Description = "Флешка (или папка), где лежит или будет лежать установщик Sinf-setup-….exe",
            UseDescriptionForTitle = true,
            ShowNewFolderButton = true,
        };
        if (pick.ShowDialog(this) != DialogResult.OK)
        {
            return;
        }

        var target = Path.Combine(pick.SelectedPath, StudentInstallScript.FileName);
        try
        {
            File.WriteAllText(target, StudentInstallScript.Build(RoomCode), new System.Text.UTF8Encoding(false));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, $"Не удалось записать файл: {e.Message}", "Sinf", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        var hasSetup = Directory.EnumerateFiles(pick.SelectedPath, "Sinf-setup-*.exe").Any();
        MessageBox.Show(
            this,
            $"Записан файл «{StudentInstallScript.FileName}» с кодом кабинета {Core.RoomCode.Format(RoomCode)}.\n\n"
            + (hasSetup
                ? "Установщик рядом уже лежит. "
                : "Положите рядом установщик Sinf-setup-….exe — тот же, которым ставили этот компьютер. ")
            + "На каждом ПК ученика запустите этот файл и введите номер компьютера: Sinf встанет сам и "
            + "найдёт этот компьютер.",
            "Sinf",
            MessageBoxButtons.OK,
            hasSetup ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
    }

    public static string? Normalize(string? text)
    {
        var clean = string.Join(' ', (text ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        clean = new string(clean.Where(c => !char.IsControl(c)).ToArray());
        return clean.Length == 0 ? null : clean[..Math.Min(clean.Length, MaxNameLength)];
    }
}
