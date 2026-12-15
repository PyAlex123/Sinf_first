using System.Net;
using Sinf.Desktop.Core;
using Xunit;

namespace Sinf.Desktop.Core.Tests;

public class SeenComputersTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 15, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Counts_computers_that_asked_lately_among_all_known()
    {
        var seen = new SeenComputers();
        seen.Saw("ПК-01", Now);
        seen.Saw("ПК-02", Now - TimeSpan.FromSeconds(10));
        seen.Saw("ПК-03", Now - TimeSpan.FromMinutes(5));
        Assert.Equal((2, 3), seen.Count(Now));
        Assert.Equal((0, 3), seen.Count(Now + TimeSpan.FromMinutes(1)));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("ПК-01-очень-длинное-имя-компьютера")]
    [InlineData("ПК\u0007")]
    public void A_question_without_a_proper_name_is_not_counted(string? pc)
    {
        var seen = new SeenComputers();
        seen.Saw(pc, Now);
        Assert.Equal((0, 0), seen.Count(Now));
    }

    [Fact]
    public void The_same_computer_is_one_whatever_the_case_and_spaces()
    {
        var seen = new SeenComputers();
        seen.Saw("пк-05", Now - TimeSpan.FromMinutes(2));
        seen.Saw("  ПК-05 ", Now);
        Assert.Equal((1, 1), seen.Count(Now));
    }

    [Fact]
    public void Lists_in_room_order()
    {
        var seen = new SeenComputers();
        foreach (var pc in new[] { "ПК-10", "ПК-2", "Учитель", "ПК-1" })
        {
            seen.Saw(pc, Now);
        }

        Assert.Equal(["ПК-1", "ПК-2", "ПК-10", "Учитель"], seen.List().Select(c => c.Pc));
    }

    [Fact]
    public void A_flood_of_names_keeps_the_list_bounded_and_drops_the_oldest()
    {
        var seen = new SeenComputers();
        seen.Saw("ПК-01", Now - TimeSpan.FromDays(1));
        for (var i = 0; i < 500; i++)
        {
            seen.Saw($"x{i}", Now + TimeSpan.FromSeconds(i));
        }

        Assert.Equal(SeenComputers.MaxKnown, seen.Count(Now).Known);
        Assert.DoesNotContain(seen.List(), c => c.Pc == "ПК-01");
    }

    [Fact]
    public void Says_once_when_the_list_changed()
    {
        var seen = new SeenComputers();
        Assert.False(seen.TakeChanged());
        seen.Saw("ПК-01", Now);
        Assert.True(seen.TakeChanged());
        Assert.False(seen.TakeChanged());
        seen.Saw("ПК-01", Now + TimeSpan.FromSeconds(5));
        Assert.False(seen.TakeChanged());
        Assert.True(seen.Forget("ПК-01"));
        Assert.True(seen.TakeChanged());
        Assert.False(seen.Forget("ПК-01"));
        Assert.Equal((0, 0), seen.Count(Now));
    }

    [Fact]
    public void Survives_a_restart()
    {
        var seen = new SeenComputers();
        seen.Saw("ПК-01", Now);
        seen.Saw("ПК-02", Now - TimeSpan.FromHours(1));
        var again = SeenComputers.Parse(seen.Serialize());
        Assert.Equal(seen.List(), again.List());
        Assert.False(again.TakeChanged());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("{\"Pc\":1}")]
    [InlineData("[null,{\"Pc\":null}]")]
    public void An_unreadable_file_gives_an_empty_list(string? json)
    {
        Assert.Equal((0, 0), SeenComputers.Parse(json).Count(Now));
    }

    [Fact]
    public async Task The_beacon_writes_down_who_asked()
    {
        using var teacher = TeacherIdentity.Create();
        var seen = new SeenComputers();
        using var beacon = new TeacherBeacon(
            () => "http://192.168.1.15:3000",
            "ПК учителя",
            teacher,
            bind: new IPEndPoint(IPAddress.Loopback, 0),
            seen: seen);
        var found = await TeacherFinder.FindAsync(
            [new IPEndPoint(IPAddress.Loopback, beacon.Port)],
            TimeSpan.FromSeconds(3),
            pc: "ПК-07");
        Assert.NotNull(found);
        Assert.Equal(["ПК-07"], seen.List().Select(c => c.Pc));
        Assert.Equal(1, seen.Count(DateTimeOffset.UtcNow).Online);
    }
}

public class ComputerStateTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 15, 9, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(5, "на связи")]
    [InlineData(45, "был меньше минуты назад")]
    [InlineData(5 * 60, "был 5 мин назад")]
    [InlineData(3 * 3600, "был 3 ч назад")]
    public void Says_when_a_computer_was_last_heard(int secondsAgo, string expected)
    {
        Assert.Equal(expected, new SeenComputer("ПК-01", Now - TimeSpan.FromSeconds(secondsAgo)).State(Now));
    }

    [Fact]
    public void Says_when_a_computer_runs_an_old_sinf()
    {
        Assert.Equal(
            "на связи · старая версия Sinf, обновится сама",
            new SeenComputer("ПК-01", Now, Version: 3).State(Now));
    }

    [Fact]
    public void A_computer_of_another_room_is_shown_apart_and_not_counted()
    {
        var seen = new SeenComputers();
        seen.SawStranger("ПК-09", Now);
        seen.SawStranger(null, Now);
        Assert.Equal((0, 0), seen.Count(Now));
        Assert.Equal(["ПК-09"], seen.Strangers(Now, TimeSpan.FromMinutes(10)).Select(c => c.Pc));
        Assert.Empty(seen.Strangers(Now + TimeSpan.FromMinutes(11), TimeSpan.FromMinutes(10)));

        // Reinstalled with this room's code: it moves to this room.
        seen.Saw("ПК-09", Now);
        Assert.Empty(seen.Strangers(Now, TimeSpan.FromMinutes(10)));
        Assert.Equal((1, 1), seen.Count(Now));
    }

    [Fact]
    public void The_version_is_kept_and_a_new_one_is_saved()
    {
        var seen = new SeenComputers();
        seen.Saw("ПК-01", Now, 3);
        Assert.True(seen.TakeChanged());
        seen.Saw("ПК-01", Now, 4);
        Assert.True(seen.TakeChanged());
        var again = SeenComputers.Parse(seen.Serialize());
        Assert.Equal(4, again.List().Single().Version);
        Assert.Equal(3, SeenComputers.Parse("[{\"Pc\":\"ПК-02\",\"LastSeen\":\"2026-12-15T09:00:00+00:00\",\"Version\":3}]").List().Single().Version);
        Assert.Equal(Discovery.Version, SeenComputers.Parse("[{\"Pc\":\"ПК-02\",\"Version\":99}]").List().Single().Version);
    }
}

public class SearchHelpTests
{
    [Fact]
    public void Nothing_in_the_first_half_minute()
    {
        Assert.Null(SearchHelp.Lines(TimeSpan.FromSeconds(29), false, null));
    }

    [Fact]
    public void Then_the_usual_causes_in_order()
    {
        var lines = SearchHelp.Lines(TimeSpan.FromSeconds(30), network: true, "482193")!;
        Assert.StartsWith("Компьютер учителя включён", lines[0]);
        Assert.Contains("Wi‑Fi", lines[1]);
        Assert.Contains("«93»", lines[2]);
        Assert.DoesNotContain("482193", string.Join(' ', lines));
        Assert.Contains("Ввести адрес вручную", lines[^1]);
    }

    [Fact]
    public void No_network_comes_first_and_no_code_is_said_so()
    {
        var lines = SearchHelp.Lines(TimeSpan.FromMinutes(5), network: false, null)!;
        Assert.Contains("не подключён к сети", lines[0]);
        Assert.Contains(lines, l => l.Contains("нет кода кабинета"));
    }
}
