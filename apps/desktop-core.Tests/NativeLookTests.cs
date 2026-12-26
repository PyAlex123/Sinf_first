using Sinf.Desktop.Core;
using Xunit;

namespace Sinf.Desktop.Core.Tests;

public class NativeLookTests
{
    [Fact]
    public void Sizes_are_the_simulators()
    {
        Assert.Equal(28, NativeLook.Height(ButtonSize.Sm));
        Assert.Equal(34, NativeLook.Height(ButtonSize.Md));
        Assert.Equal(44, NativeLook.Height(ButtonSize.Lg));
        Assert.Equal(8, NativeLook.Radius(ButtonSize.Md));
        Assert.Equal(12, NativeLook.Radius(ButtonSize.Lg));
        Assert.True(NativeLook.SidePadding(ButtonSize.Sm) < NativeLook.SidePadding(ButtonSize.Lg));
    }

    [Fact]
    public void Ghost_has_no_fill_and_every_other_kind_has()
    {
        Assert.Null(NativeLook.Tokens(ButtonVariant.Ghost).Fill);
        foreach (var variant in Enum.GetValues<ButtonVariant>().Where(v => v != ButtonVariant.Ghost))
        {
            var tokens = NativeLook.Tokens(variant);
            Assert.StartsWith("--c-", tokens.Fill);
            Assert.StartsWith("--c-", tokens.Ink);
            Assert.NotEqual(tokens.Fill, tokens.Ink);
        }
    }

    [Fact]
    public void Strip_sits_at_the_top_centre_of_its_screen()
    {
        Assert.Equal(new Spot(483, 8), NativeLook.StripLocation(new Area(0, 0, 1366, 728), 400));
        // A second screen to the right of the first.
        Assert.Equal(new Spot(1366 + 760, 8), NativeLook.StripLocation(new Area(1366, 0, 1920, 1040), 400));
    }

    [Fact]
    public void Small_panel_sits_in_the_bottom_right_corner_of_its_screen()
    {
        Assert.Equal(new Spot(1366 - 260 - 16, 728 - 120 - 16), NativeLook.CornerLocation(new Area(0, 0, 1366, 728), 260, 120));
        Assert.Equal(new Spot(1366 + 1920 - 276, 1040 - 136), NativeLook.CornerLocation(new Area(1366, 0, 1920, 1040), 260, 120));
    }

    [Fact]
    public void Clock_shows_minutes_and_seconds_and_turns_saffron_in_the_last_minute()
    {
        Assert.Equal(string.Empty, StripClock.Format(null));
        Assert.Equal("⏱ 12:34", StripClock.Format(new TimeSpan(0, 12, 34)));
        Assert.Equal("⏱ 00:00", StripClock.Format(TimeSpan.FromSeconds(-5)));
        Assert.Equal("⏱ 75:00", StripClock.Format(TimeSpan.FromMinutes(75)));
        Assert.False(StripClock.Soon(null));
        Assert.False(StripClock.Soon(TimeSpan.FromSeconds(60)));
        Assert.True(StripClock.Soon(TimeSpan.FromSeconds(59)));
    }
}
