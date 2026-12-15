using Sinf.Desktop.Core;
using Xunit;

namespace Sinf.Desktop.Core.Tests;

public class ProjectorScreenTests
{
    private static readonly ScreenArea Laptop = new(0, 0, 1366, 768, Primary: true);
    private static readonly ScreenArea Projector = new(1366, 0, 1024, 768, Primary: false);
    private static readonly ScreenArea Wide = new(-1920, 0, 1920, 1080, Primary: false);

    [Fact]
    public void One_screen_takes_the_show_whole_with_its_panel()
    {
        var place = ProjectorScreen.Choose([Laptop], Laptop);
        Assert.Equal(new ProjectorPlace(Laptop, Solo: true), place);
    }

    [Fact]
    public void No_screens_reported_still_shows_on_the_teachers()
    {
        Assert.Equal(new ProjectorPlace(Laptop, Solo: true), ProjectorScreen.Choose([], Laptop));
    }

    [Fact]
    public void A_second_screen_gets_the_projector_and_the_panel_stays()
    {
        var place = ProjectorScreen.Choose([Laptop, Projector], Laptop);
        Assert.Equal(new ProjectorPlace(Projector, Solo: false), place);
    }

    [Fact]
    public void The_teacher_on_the_second_screen_sends_the_show_to_the_main_one()
    {
        var place = ProjectorScreen.Choose([Laptop, Projector], Projector);
        Assert.Equal(new ProjectorPlace(Laptop, Solo: false), place);
    }

    [Fact]
    public void Of_two_other_screens_the_bigger_non_main_one_wins()
    {
        var desk = new ScreenArea(0, 0, 1920, 1080, Primary: true);
        var place = ProjectorScreen.Choose([desk, Projector, Wide], desk);
        Assert.Equal(Wide, place.Screen);
        Assert.False(place.Solo);
    }

    [Fact]
    public void A_screen_without_size_is_not_a_projector()
    {
        var broken = new ScreenArea(1366, 0, 0, 0, Primary: false);
        Assert.True(ProjectorScreen.Choose([Laptop, broken], Laptop).Solo);
    }

    [Theory]
    [InlineData("http://127.0.0.1:3000/present/43b489a2-bfde-4555-a9cb-01a246d84826", "43b489a2-bfde-4555-a9cb-01a246d84826")]
    [InlineData("http://127.0.0.1:3000/present/abc_1?solo=1", "abc_1")]
    [InlineData("http://localhost:3000/present/abc/", "abc")]
    public void Reads_the_lesson_of_a_projector_address(string url, string id)
    {
        Assert.Equal(id, ProjectorAddress.SessionId(url));
    }

    [Theory]
    [InlineData("http://127.0.0.1:3000/teacher")]
    [InlineData("http://127.0.0.1:3000/present/")]
    [InlineData("http://127.0.0.1:3000/present/a/b")]
    [InlineData("http://127.0.0.1:3000/present/%3Cscript%3E")]
    [InlineData("http://127.0.0.1:3000/teacher/present/abc")]
    [InlineData("not a url")]
    public void Any_other_page_is_not_the_projector(string url)
    {
        Assert.Null(ProjectorAddress.SessionId(url));
    }
}
