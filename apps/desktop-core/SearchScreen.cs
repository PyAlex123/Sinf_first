namespace Sinf.Desktop.Core;

/// <summary>What the dark bar of the search screen says about this computer (K9).</summary>
public enum SearchLine
{
    /// <summary>Looking for the teacher: a saffron dot.</summary>
    Searching,

    /// <summary>No network at all: a red dot, and that comes first in the check list too.</summary>
    NoNetwork,

    /// <summary>The teacher answered; the lesson page is on its way: a green dot.</summary>
    Connecting,
}

/// <summary>
/// The words of the student's "Ищем компьютер учителя…" screen (K9), the same layout as the page's
/// waiting screen (R6): a card in the middle, a dark bar below with the computer, the state and the
/// room. The window paints them; the words live here so they can be tested.
/// </summary>
public static class SearchScreen
{
    public const string Title = "Ищем компьютер учителя…";

    public const string Lead = "Урок откроется сам, как только компьютер учителя ответит.";

    /// <summary>The chip at the bar's left: the computer's name, or that it has none.</summary>
    public static string Computer(string? pcName) =>
        string.IsNullOrWhiteSpace(pcName) ? "ПК без номера" : pcName.Trim();

    public static string State(SearchLine line) => line switch
    {
        SearchLine.NoNetwork => "Нет сети",
        SearchLine.Connecting => "Компьютер учителя найден",
        _ => "Ищем компьютер учителя",
    };

    /// <summary>The room's code by its last two digits, as the check list names it (K4).</summary>
    public static string Room(string? roomCode) =>
        roomCode is { Length: RoomCode.Length } ? $"Кабинет …{roomCode[^2..]}" : "Без кода кабинета";

    /// <summary>Three dots, one of them full, moving once a second: the search is alive, at no cost.</summary>
    public static string Dots(int tick) =>
        string.Join("  ", Enumerable.Range(0, 3).Select(i => i == ((tick % 3) + 3) % 3 ? "●" : "○"));

    /// <summary>The check list's heading and lines (K4), or nothing before half a minute has passed.</summary>
    public static string Help(IReadOnlyList<string>? lines) =>
        lines is null
            ? string.Empty
            : "Не находим компьютер учителя. Проверьте:\n\n" + string.Join("\n", lines.Select(line => $"•  {line}"));
}
