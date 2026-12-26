namespace Sinf.Desktop.Core;

/// <summary>
/// What the student's waiting screen says when the teacher's computer is not found (K4): after
/// <see cref="After"/> a short check a pupil or a teacher can do without a technician, in the order
/// the usual causes come — the network, Sinf on the teacher's computer, the room code, the address.
/// </summary>
public static class SearchHelp
{
    /// <summary>A teacher's computer answers within seconds; half a minute of silence is worth a word.</summary>
    public static readonly TimeSpan After = TimeSpan.FromSeconds(30);

    /// <param name="searching">How long this computer has been looking.</param>
    /// <param name="network">Whether it has a working network at all.</param>
    /// <param name="roomCode">Its room code (ADR-028); null when it was installed without one.</param>
    /// <returns>Null before <see cref="After"/>; otherwise the lines to show.</returns>
    public static IReadOnlyList<string>? Lines(TimeSpan searching, bool network, string? roomCode)
    {
        if (searching < After)
        {
            return null;
        }

        var lines = new List<string>();
        if (!network)
        {
            lines.Add("Этот компьютер не подключён к сети: проверьте кабель или Wi‑Fi кабинета.");
        }

        lines.Add("Компьютер учителя включён, и на нём открыт Sinf.");
        lines.Add("Этот компьютер в той же сети, что и учитель: кабель кабинета или та же сеть Wi‑Fi "
            + "(не гостевая — в ней компьютеры друг друга не видят).");
        lines.Add(roomCode is { Length: RoomCode.Length }
            ? $"Код кабинета этого компьютера заканчивается на «{roomCode[^2..]}». У учителя он в "
                + "⚙ Кабинет → «Кабинет и код». Другой — переставьте Sinf с верным кодом."
            : "У этого компьютера нет кода кабинета: он подключится к первому учителю в сети.");
        lines.Add("Не помогло — «Ввести адрес вручную»: адрес у учителя в ⚙ Кабинет → «Адрес для учеников».");
        return lines;
    }
}
