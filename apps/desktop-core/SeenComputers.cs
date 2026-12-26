using System.Text.Json;

namespace Sinf.Desktop.Core;

/// <summary>A student computer the teacher's beacon has heard, and when it last asked.</summary>
/// <param name="Version">The search protocol it asked with: an older one is a Sinf not updated yet.</param>
public sealed record SeenComputer(string Pc, DateTimeOffset LastSeen, int Version = Discovery.Version)
{
    /// <summary>What the teacher reads in "Компьютеры кабинета" (K4): on the line, or when it was.</summary>
    public string State(DateTimeOffset now)
    {
        var ago = now - LastSeen;
        var text = ago <= SeenComputers.OnlineWindow ? "на связи"
            : ago < TimeSpan.FromMinutes(1) ? "был меньше минуты назад"
            : ago < TimeSpan.FromHours(1) ? $"был {(int)ago.TotalMinutes} мин назад"
            : ago < TimeSpan.FromDays(1) ? $"был {(int)ago.TotalHours} ч назад"
            : LastSeen == DateTimeOffset.MinValue ? "давно не был"
            : $"был {LastSeen.ToLocalTime():dd.MM HH:mm}";
        return Version < Discovery.Version ? $"{text} · старая версия Sinf, обновится сама" : text;
    }
}

/// <summary>
/// The student computers of this room, as the teacher's beacon hears them (K2): every student computer
/// asks "where is the lesson?" by name every few seconds, so one that asked recently is on the line.
/// The window shows "ПК на связи: 18 из 20"; the list is kept between runs, so the morning starts at
/// "0 из 20", not "0 из 0". Questions come from the network, so the list is bounded and only names
/// that are computer names count.
/// </summary>
public sealed class SeenComputers
{
    /// <summary>A student computer asks every 3–5 s; one that kept silent this long is off the line.</summary>
    public static readonly TimeSpan OnlineWindow = TimeSpan.FromSeconds(30);

    /// <summary>A room has up to 40 pupils; anything beyond this is somebody's flood, the oldest go.</summary>
    public const int MaxKnown = 100;

    private readonly object gate = new();
    private readonly Dictionary<string, (DateTimeOffset At, int Version)> seen = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>Computers of another room that ask in this network (ADR-028): shown, not counted, not kept.</summary>
    private readonly Dictionary<string, DateTimeOffset> strangers = new(StringComparer.OrdinalIgnoreCase);
    private bool changed;

    /// <summary>A question from <paramref name="pc"/> at <paramref name="at"/>; a missing or odd name is ignored.</summary>
    public void Saw(string? pc, DateTimeOffset at, int version = Discovery.Version)
    {
        if (!PcName.TryNormalize(pc, out var name))
        {
            return;
        }

        lock (gate)
        {
            if (!seen.TryGetValue(name, out var before) || before.Version != version)
            {
                changed = true;
            }

            Bound(seen, name, entry => entry.At);
            seen[name] = (at, version);
            strangers.Remove(name);
        }
    }

    /// <summary>A computer that asks with another room's code (ADR-028): it is put in the other room.</summary>
    public void SawStranger(string? pc, DateTimeOffset at)
    {
        if (!PcName.TryNormalize(pc, out var name))
        {
            return;
        }

        lock (gate)
        {
            Bound(strangers, name, entry => entry);
            strangers[name] = at;
        }
    }

    /// <summary>Computers of another room heard within <paramref name="within"/>: "спрашивает другой кабинет".</summary>
    public IReadOnlyList<SeenComputer> Strangers(DateTimeOffset now, TimeSpan within)
    {
        lock (gate)
        {
            return strangers
                .Where(entry => now - entry.Value <= within)
                .Select(entry => new SeenComputer(entry.Key, entry.Value))
                .OrderBy(computer => computer.Pc, RoomOrder.Instance)
                .ToList();
        }
    }

    /// <summary>Makes room for <paramref name="name"/>: the one heard longest ago goes when the list is full.</summary>
    private static void Bound<T>(Dictionary<string, T> list, string name, Func<T, DateTimeOffset> at)
    {
        if (!list.ContainsKey(name) && list.Count >= MaxKnown)
        {
            list.Remove(list.MinBy(entry => at(entry.Value)).Key);
        }
    }

    /// <summary>How many asked within <see cref="OnlineWindow"/> of <paramref name="now"/>, and how many are known.</summary>
    public (int Online, int Known) Count(DateTimeOffset now)
    {
        lock (gate)
        {
            return (seen.Values.Count(entry => now - entry.At <= OnlineWindow), seen.Count);
        }
    }

    /// <summary>Every known computer in room order: ПК-2 before ПК-10.</summary>
    public IReadOnlyList<SeenComputer> List()
    {
        lock (gate)
        {
            return seen
                .Select(entry => new SeenComputer(entry.Key, entry.Value.At, entry.Value.Version))
                .OrderBy(computer => computer.Pc, RoomOrder.Instance)
                .ToList();
        }
    }

    /// <summary>A computer that left the room (another cabinet, written off): it is not counted any more.</summary>
    public bool Forget(string pc)
    {
        lock (gate)
        {
            var removed = seen.Remove(pc);
            changed |= removed;
            return removed;
        }
    }

    /// <summary>True once after a computer appeared or was forgotten: the time to save the list.</summary>
    public bool TakeChanged()
    {
        lock (gate)
        {
            var was = changed;
            changed = false;
            return was;
        }
    }

    public string Serialize()
    {
        lock (gate)
        {
            return JsonSerializer.Serialize(
                seen.Select(entry => new SeenComputer(entry.Key, entry.Value.At, entry.Value.Version)).ToList());
        }
    }

    /// <summary>The list saved by <see cref="Serialize"/>; anything unreadable gives an empty list.</summary>
    public static SeenComputers Parse(string? json)
    {
        var result = new SeenComputers();
        if (string.IsNullOrWhiteSpace(json))
        {
            return result;
        }

        try
        {
            foreach (var computer in JsonSerializer.Deserialize<List<SeenComputer>>(json) ?? [])
            {
                result.Saw(
                    computer?.Pc,
                    computer?.LastSeen ?? DateTimeOffset.MinValue,
                    computer is { Version: >= Discovery.OldestVersion and <= Discovery.Version } ? computer.Version : Discovery.Version);
            }
        }
        catch (JsonException)
        {
            return new SeenComputers();
        }

        result.changed = false;
        return result;
    }

    /// <summary>Names compared as a person reads them: the same text, then the number in it as a number.</summary>
    private sealed class RoomOrder : IComparer<string>
    {
        public static readonly RoomOrder Instance = new();

        public int Compare(string? x, string? y)
        {
            var (xText, xNumber) = Split(x ?? string.Empty);
            var (yText, yNumber) = Split(y ?? string.Empty);
            var byText = string.Compare(xText, yText, StringComparison.OrdinalIgnoreCase);
            return byText != 0 ? byText : xNumber.CompareTo(yNumber);
        }

        private static (string Text, long Number) Split(string name)
        {
            var end = name.Length;
            while (end > 0 && char.IsAsciiDigit(name[end - 1]))
            {
                end--;
            }

            var digits = name[end..];
            return (name[..end], digits.Length is > 0 and <= 9 ? long.Parse(digits, System.Globalization.CultureInfo.InvariantCulture) : -1);
        }
    }
}
