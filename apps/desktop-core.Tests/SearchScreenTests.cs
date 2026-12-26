using Sinf.Desktop.Core;
using Xunit;

namespace Sinf.Desktop.Core.Tests;

/// <summary>The student's search screen (K9).</summary>
public class SearchScreenTests
{
    [Fact]
    public void Names_the_computer_on_the_bar()
    {
        Assert.Equal("ПК-05", SearchScreen.Computer(" ПК-05 "));
        Assert.Equal("ПК без номера", SearchScreen.Computer(null));
        Assert.Equal("ПК без номера", SearchScreen.Computer("  "));
    }

    [Fact]
    public void Says_what_it_is_doing()
    {
        Assert.Equal("Ищем компьютер учителя", SearchScreen.State(SearchLine.Searching));
        Assert.Equal("Нет сети", SearchScreen.State(SearchLine.NoNetwork));
        Assert.Equal("Компьютер учителя найден", SearchScreen.State(SearchLine.Connecting));
    }

    [Fact]
    public void Shows_the_room_by_its_last_two_digits_as_the_check_list_does()
    {
        Assert.Equal("Кабинет …93", SearchScreen.Room("482193"));
        Assert.Equal("Без кода кабинета", SearchScreen.Room(null));
        Assert.Equal("Без кода кабинета", SearchScreen.Room("12345"));
        var help = SearchHelp.Lines(SearchHelp.After, network: true, roomCode: "482193")!;
        Assert.Contains(help, line => line.Contains("«93»", StringComparison.Ordinal));
    }

    [Fact]
    public void Moves_one_dot_at_a_time()
    {
        Assert.Equal("●  ○  ○", SearchScreen.Dots(0));
        Assert.Equal("○  ●  ○", SearchScreen.Dots(1));
        Assert.Equal("○  ○  ●", SearchScreen.Dots(2));
        Assert.Equal(SearchScreen.Dots(0), SearchScreen.Dots(3));
        Assert.Equal("○  ○  ●", SearchScreen.Dots(-1));
    }

    [Fact]
    public void Lists_the_checks_under_a_heading_only_after_half_a_minute()
    {
        Assert.Equal(string.Empty, SearchScreen.Help(SearchHelp.Lines(TimeSpan.FromSeconds(5), true, null)));
        var text = SearchScreen.Help(SearchHelp.Lines(SearchHelp.After, false, null));
        Assert.StartsWith("Не находим компьютер учителя. Проверьте:", text, StringComparison.Ordinal);
        Assert.Contains("•  Этот компьютер не подключён к сети", text, StringComparison.Ordinal);
    }
}
