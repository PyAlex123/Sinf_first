using Sinf.Desktop.Core;
using Xunit;
using FakeComputer = Sinf.Desktop.Core.Tests.AppCatalogTests.FakeComputer;

namespace Sinf.Desktop.Core.Tests;

/// <summary>The classroom's own programs (K8, ADR-029).</summary>
public class RoomAppsTests
{
    private static readonly RoomApp Kumir = new("room-1", "Кумир", "kumir2.exe");

    [Theory]
    [InlineData("kumir2.exe", true)]
    [InlineData("GIMP-2.10.exe", true)]
    [InlineData("Kumir2 Classic.exe", true)]
    [InlineData("Lazarus.EXE", true)]
    [InlineData("кумир.exe", true)]
    [InlineData("kumir2", false)]
    [InlineData("kumir2.bat", false)]
    [InlineData(@"C:\Program Files\Kumir\kumir2.exe", false)]
    [InlineData(@"..\kumir2.exe", false)]
    [InlineData("bin/kumir2.exe", false)]
    [InlineData("D:kumir2.exe", false)]
    [InlineData(" kumir2.exe", false)]
    [InlineData("\"kumir2.exe\"", false)]
    [InlineData(".exe", false)]
    [InlineData("cmd.exe", false)]
    [InlineData("CMD.EXE", false)]
    [InlineData("powershell.exe", false)]
    [InlineData("pwsh.exe", false)]
    [InlineData("git-bash.exe", false)]
    [InlineData("sh.exe", false)]
    [InlineData("regedit.exe", false)]
    [InlineData("explorer.exe", false)]
    [InlineData("Sinf.exe", false)]
    [InlineData("Sinf.Updater.exe", false)]
    [InlineData(null, false)]
    public void Take_a_bare_allowed_file_name_only(string? exe, bool expected)
    {
        Assert.Equal(expected, RoomApps.IsAllowedExe(exe));
    }

    [Fact]
    public void Deny_the_same_programs_as_the_lesson_server()
    {
        var protocol = File.ReadAllText(Path.Combine(RepoRoot(), "packages", "shared", "src", "protocol.ts"));
        var start = protocol.IndexOf("export const ROOM_EXE_DENIED = [", StringComparison.Ordinal);
        var end = protocol.IndexOf("] as const;", start, StringComparison.Ordinal);
        var names = System.Text.RegularExpressions.Regex.Matches(protocol[start..end], "'([^']+)'")
            .Select(m => m.Groups[1].Value)
            .Order(StringComparer.Ordinal);
        Assert.Equal(RoomApps.Denied.Order(StringComparer.Ordinal), names);
    }

    [Theory]
    [InlineData("chrome.exe")]
    [InlineData("msedge.exe")]
    [InlineData("firefox.exe")]
    [InlineData("calc.exe")]
    [InlineData("SnippingTool.exe")]
    [InlineData("SystemSettings.exe")]
    [InlineData("WindowsTerminal.exe")]
    public void Never_a_program_the_agents_watcher_closes(string exe)
    {
        // Merged with the closed environment (2026-12-16): the watcher closes these in the student's
        // session, so a classroom tile must not offer them.
        Assert.True(AgentPlan.ShouldClose(exe));
        Assert.False(RoomApps.IsAllowedExe(exe));
        Assert.NotNull(RoomApps.Problem("Программа", exe));
    }

    [Fact]
    public void The_watcher_leaves_a_classroom_program_alone()
    {
        Assert.True(RoomApps.IsAllowedExe("kumir2.exe"));
        Assert.False(AgentPlan.ShouldClose("kumir2"));
        Assert.False(AgentPlan.ShouldClose("gimp-2.10.exe"));
    }

    [Fact]
    public void Explain_to_the_teacher_what_is_wrong()
    {
        Assert.Null(RoomApps.Problem("Кумир", "kumir2.exe"));
        Assert.NotNull(RoomApps.Problem(" ", "kumir2.exe"));
        Assert.NotNull(RoomApps.Problem(new string('x', 41), "kumir2.exe"));
        Assert.NotNull(RoomApps.Problem("Кумир", ""));
        Assert.NotNull(RoomApps.Problem("Кумир", "kumir2.lnk"));
        Assert.Contains("нельзя", RoomApps.Problem("Командная строка", "cmd.exe"));
    }

    [Fact]
    public void Give_ids_room_1_to_room_20()
    {
        Assert.Equal("room-1", RoomApps.NextId([]));
        Assert.Equal("room-2", RoomApps.NextId([Kumir, Kumir with { Id = "room-3" }]));
        var full = Enumerable.Range(1, RoomApps.Max).Select(n => Kumir with { Id = $"room-{n}" }).ToList();
        Assert.Null(RoomApps.NextId(full));
        Assert.True(RoomApps.IsId("room-20"));
        Assert.False(RoomApps.IsId("room-21"));
        Assert.False(RoomApps.IsId("room-01"));
        Assert.False(RoomApps.IsId("paint"));
    }

    [Fact]
    public void Keep_only_well_formed_entries_from_a_lesson()
    {
        var accepted = RoomApps.Accept(
        [
            ("room-1", "kumir2.exe"),
            ("room-1", "gimp.exe"),
            ("room-2", "cmd.exe"),
            ("room-3", @"C:\x\y.exe"),
            ("paint", "mspaint.exe"),
            (null, "gimp.exe"),
            ("room-4", "gimp-2.10.exe"),
        ]);
        Assert.Equal(["room-1", "room-4"], accepted.Select(a => a.Id));
        Assert.Equal("gimp-2.10.exe", accepted[1].Exe);
    }

    [Fact]
    public void Are_found_one_or_two_folders_under_Program_Files()
    {
        var spec = RoomApps.Spec(Kumir);
        Assert.Equal(["kumir2"], spec.ProcessNames);
        Assert.Equal(
            new LocatedApp(@"C:\Program Files (x86)\Kumir-2.1.0\bin\kumir2.exe", []),
            AppCatalog.Locate(spec, new FakeComputer(@"C:\Program Files (x86)\Kumir-2.1.0\bin\kumir2.exe")));
        Assert.Equal(
            @"C:\Program Files\Kumir\kumir2.exe",
            AppCatalog.Locate(spec, new FakeComputer(@"C:\Program Files\Kumir\kumir2.exe"))?.Exe);
        // Not deeper, and not straight in Program Files.
        Assert.Null(AppCatalog.Locate(spec, new FakeComputer(@"C:\Program Files\A\B\C\kumir2.exe")));
        Assert.Null(AppCatalog.Locate(spec, new FakeComputer(@"C:\Program Files\kumir2.exe")));
    }

    [Fact]
    public void Are_never_taken_from_where_a_student_can_write()
    {
        var spec = RoomApps.Spec(Kumir);
        // The student's own folders.
        Assert.Null(AppCatalog.Locate(spec, new FakeComputer(@"C:\Users\Ученик\AppData\Local\Programs\Kumir\kumir2.exe")));
        Assert.Null(AppCatalog.Locate(spec, new FakeComputer(@"E:\Kumir\kumir2.exe")));
        // App Paths can be written by the user (HKCU): not believed for a classroom's program.
        var registered = new FakeComputer(@"C:\Users\Ученик\Desktop\kumir2.exe");
        registered.AppPaths["kumir2.exe"] = @"C:\Users\Ученик\Desktop\kumir2.exe";
        Assert.Null(AppCatalog.Locate(spec, registered));
    }

    [Fact]
    public void Join_the_catalog_for_this_lesson_only()
    {
        var catalog = AppCatalog.With([Kumir]);
        Assert.Equal(AppCatalog.All.Count + 1, catalog.Count);
        Assert.Equal("kumir2.exe", AppCatalog.Find("room-1", catalog)?.Command);
        Assert.Null(AppCatalog.Find("room-1"));
        Assert.True(AppCatalog.IsPracticeProcess("KUMIR2", catalog));
        Assert.False(AppCatalog.IsPracticeProcess("kumir2"));
        Assert.Equal(["room-1"], AppCatalog.ToClose(["paint"], ["paint", "room-1"], catalog).Select(a => a.Id));
    }

    private static string RepoRoot([System.Runtime.CompilerServices.CallerFilePath] string here = "") =>
        Path.Combine(Path.GetDirectoryName(here)!, "..", "..");
}
