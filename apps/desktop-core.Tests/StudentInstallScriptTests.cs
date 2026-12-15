using System.Runtime.CompilerServices;
using Sinf.Desktop.Core;
using Xunit;

namespace Sinf.Desktop.Core.Tests;

public class StudentInstallScriptTests
{
    private static string RepoFile([CallerFilePath] string here = "") =>
        Path.Combine(Path.GetDirectoryName(here)!, "..", "..", "tools", "installer", "install-student.cmd");

    [Fact]
    public void TheRepositoryKeepsTheSameFileWithTheCodeEmpty()
    {
        var file = File.ReadAllText(RepoFile());
        Assert.Equal(StudentInstallScript.Build(null).ReplaceLineEndings("\n"), file.ReplaceLineEndings("\n"));
    }

    [Fact]
    public void TheFileIsCrlfWithoutAByteOrderMark()
    {
        var text = StudentInstallScript.Build("482193");
        Assert.StartsWith("@echo off\r\n", text, StringComparison.Ordinal);
        Assert.DoesNotContain("\n", text.Replace("\r\n", string.Empty, StringComparison.Ordinal), StringComparison.Ordinal);
        var bytes = File.ReadAllBytes(RepoFile());
        Assert.False(bytes is [0xEF, 0xBB, 0xBF, ..]);
    }

    [Theory]
    [InlineData("482193")]
    [InlineData("482 193")]
    [InlineData("482-193")]
    public void TheRoomCodeGoesIntoTheTopLineOnly(string typed)
    {
        var text = StudentInstallScript.Build(typed);
        Assert.Contains("\r\nset \"ROOM=482193\"\r\n", text, StringComparison.Ordinal);
        // The line that clears a wrong code stays as it was.
        Assert.Contains("\r\n  set \"ROOM=\"\r\n", text, StringComparison.Ordinal);
        Assert.Equal(2, text.Split("ROOM=482193").Length);
    }

    [Theory]
    [InlineData("12345")]
    [InlineData("abcdef")]
    [InlineData("")]
    public void NotARoomCodeIsRefused(string typed) =>
        Assert.Throws<ArgumentException>(() => StudentInstallScript.Build(typed));

    [Fact]
    public void ItInstallsQuietlyAsAStudentWithTheRoomAndThePc()
    {
        var text = StudentInstallScript.Build("482193");
        Assert.Contains("/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /ROLE=student \"/PC=!PC!\" /ROOM=!ROOM!", text, StringComparison.Ordinal);
        Assert.Contains("chcp 65001", text, StringComparison.Ordinal);
    }

    [Fact]
    public void NoClosingBracketInsideABlockButTheBlockEnds()
    {
        // cmd ends an "if ( … )" block at the first ")" — even one inside an echo.
        var depth = 0;
        foreach (var line in StudentInstallScript.Build(null).Split("\r\n"))
        {
            var body = line.Trim();
            if (depth > 0 && body.Contains(')', StringComparison.Ordinal))
            {
                Assert.True(body is ")" or ") else (", $"«{line}»");
            }

            if (body.EndsWith('('))
            {
                depth = 1;
            }
            else if (body == ")")
            {
                depth = 0;
            }
        }
    }
}
