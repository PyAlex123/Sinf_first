using Sinf.Desktop.Core;

namespace Sinf.Desktop;

/// <summary>
/// "Компьютеры кабинета" (K4): every student computer the beacon has heard, on the line or when it
/// was, and the computers of another room that ask in this network. A computer that left the room is
/// forgotten here, so the bar stops counting it.
/// </summary>
internal sealed class RoomComputersDialog : Form
{
    /// <summary>A computer of another room is shown while it keeps asking.</summary>
    private static readonly TimeSpan StrangerWindow = TimeSpan.FromMinutes(10);

    private readonly SeenComputers computers;
    private readonly ListView list = new()
    {
        View = View.Details,
        FullRowSelect = true,
        MultiSelect = true,
        HeaderStyle = ColumnHeaderStyle.Nonclickable,
        Size = new Size(560, 360),
    };
    private readonly Label summary = new() { AutoSize = true, MaximumSize = new Size(560, 0) };
    private readonly System.Windows.Forms.Timer refresh = new() { Interval = 2000 };

    public RoomComputersDialog(SeenComputers computers, string? roomCode)
    {
        this.computers = computers;
        Text = "Компьютеры кабинета";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Font = new Font("Segoe UI", 10.5f);
        Padding = new Padding(20);
        list.Columns.Add("Компьютер", 160);
        list.Columns.Add("Состояние", 380);

        var forget = new Button { Text = "Забыть выбранные", AutoSize = true };
        forget.Click += (_, _) => Forget();
        var close = new Button { Text = "Закрыть", AutoSize = true, DialogResult = DialogResult.Cancel };
        CancelButton = close;
        var buttons = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0, 8, 0, 0) };
        buttons.Controls.Add(forget);
        buttons.Controls.Add(close);

        var layout = new FlowLayoutPanel
        {
            AutoSize = true,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            Dock = DockStyle.Fill,
        };
        layout.Controls.Add(summary);
        layout.Controls.Add(list);
        layout.Controls.Add(new Label
        {
            Text = "Компьютер не на связи — на его экране «Ищем компьютер учителя…» через полминуты "
                + "появится, что проверить. Компьютер унесли из кабинета — «Забыть выбранные»."
                + (roomCode is null ? string.Empty : $" Код кабинета: {RoomCode.Format(roomCode)}."),
            AutoSize = true,
            MaximumSize = new Size(560, 0),
            Margin = new Padding(0, 8, 0, 0),
        });
        layout.Controls.Add(buttons);
        Controls.Add(layout);

        refresh.Tick += (_, _) => Fill();
        Fill();
        refresh.Start();
    }

    private void Fill()
    {
        var now = DateTimeOffset.UtcNow;
        var selected = list.SelectedItems.Cast<ListViewItem>().Select(item => item.Text).ToHashSet();
        var (online, known) = computers.Count(now);
        summary.Text = known == 0
            ? "Компьютеры учеников ещё не подключались. Откройте Sinf на них — они появятся здесь."
            : $"На связи {online} из {known}.";

        list.BeginUpdate();
        list.Items.Clear();
        foreach (var computer in computers.List())
        {
            var item = new ListViewItem([computer.Pc, computer.State(now)]) { Tag = true };
            item.Selected = selected.Contains(computer.Pc);
            list.Items.Add(item);
        }

        foreach (var stranger in computers.Strangers(now, StrangerWindow))
        {
            list.Items.Add(new ListViewItem([stranger.Pc, "спрашивает другой кабинет — поставлен с другим кодом"])
            {
                Tag = false,
                ForeColor = Palette.Danger,
            });
        }

        list.EndUpdate();
    }

    private void Forget()
    {
        foreach (ListViewItem item in list.SelectedItems)
        {
            if (item.Tag is true)
            {
                computers.Forget(item.Text);
            }
        }

        Fill();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            refresh.Dispose();
        }

        base.Dispose(disposing);
    }
}
