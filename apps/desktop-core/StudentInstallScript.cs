namespace Sinf.Desktop.Core;

/// <summary>
/// «Установить ученику.cmd» (STAGE8 K7, docs/classroom-setup.md): put next to Sinf-setup-….exe on a
/// flash drive, it installs Sinf on a student computer with one question — the computer's number. The
/// teacher's window writes it with the room code (ADR-028) filled in; the repository keeps the same
/// file with the code empty (tools/installer/install-student.cmd), and then it asks for the code too.
/// </summary>
/// <remarks>
/// UTF-8 without a byte order mark (a mark would break the first line) and CRLF; cmd reads the lines
/// after "chcp 65001" as UTF-8. set /p under 65001 is not to be trusted (it reads nothing from a
/// redirected input; not every Windows 10 reads Cyrillic with it), so answers are read under the
/// computer's own code page, or 437 when that is 65001 already (:ask); a console shows the Cyrillic
/// question either way. Twenty empty answers end the script, not an endless loop. The answers may also
/// come as arguments — the installer's own test (smoke.ps1) runs it so. No pipes, so the typed text is
/// checked with delayed expansion; no ")" inside blocks.
/// </remarks>
public static class StudentInstallScript
{
    public const string FileName = "Установить ученику.cmd";

    // The line at the top, not the one that clears a wrong code inside a block (that one is indented).
    private const string EmptyRoom = "\r\nset \"ROOM=\"\r\n";

    private const string Template = """
        @echo off
        rem Sinf on a student computer from a flash drive (STAGE8 K7, docs/classroom-setup.md).
        rem Put this file next to Sinf-setup-....exe and run it on every student computer.
        rem The teacher's Sinf writes it with the room code filled in: Room menu, "Room and code",
        rem "Prepare a flash drive". An exit password may be added to the setup line below as
        rem /EXITPASSWORD=... but then it lies on the flash drive in plain text.
        rem Without questions (a script, the installer's own test): the computer's number, then 1 or 2
        rem for "start with Windows", then the room code when it is not written in below.
        setlocal EnableExtensions EnableDelayedExpansion
        for /f "tokens=2 delims=:." %%c in ('chcp') do set /a "CP=%%c" 2>nul
        if not defined CP set "CP=437"
        if "!CP!"=="65001" set "CP=437"
        chcp 65001 >nul
        set "ASKS=0"
        cd /d "%~dp0"
        set "ROOM="
        set "PC="
        set "AUTO="
        set "ARGS="
        if not "%~1"=="" (
          set "ARGS=1"
          set "PC=%~1"
          set "AUTO=%~2"
          if not defined ROOM set "ROOM=%~3"
        )

        set "SETUP="
        for %%f in (Sinf-setup-*.exe) do set "SETUP=%%~ff"
        if not defined SETUP (
          echo Рядом с этим файлом нет Sinf-setup-....exe. Положите его на флешку и запустите снова.
          if not defined ARGS pause
          if defined ARGS exit 1
          exit /b 1
        )
        echo Sinf — установка на компьютер ученика
        echo.

        :room
        if not defined ROOM call :ask ROOM "Код кабинета — 6 цифр из окна учителя, «Кабинет»: "
        if not defined ROOM goto room
        set "ROOM=!ROOM: =!"
        set "ROOM=!ROOM:-=!"
        set "BAD="
        for /f "delims=0123456789" %%a in ("!ROOM!") do set "BAD=1"
        if "!ROOM:~5,1!"=="" set "BAD=1"
        if not "!ROOM:~6!"=="" set "BAD=1"
        if defined BAD (
          echo Код кабинета — ровно 6 цифр.
          rem "exit /b" from a block reaches "cmd /c" as 0: a script that called us needs the code.
          if defined ARGS exit 2
          set "ROOM="
          goto room
        )

        :pc
        if not defined PC call :ask PC "Номер этого компьютера, например 07: "
        if not defined PC goto pc
        set "DIGITS=1"
        for /f "delims=0123456789" %%a in ("!PC!") do set "DIGITS="
        if defined DIGITS set "PC=ПК-!PC!"

        if not defined ARGS call :ask AUTO "Запускать Sinf вместе с Windows? 1 — да, 2 — нет, Enter — да: "
        set "AUTOARG=/AUTOSTART=1"
        if "!AUTO!"=="2" set "AUTOARG=/AUTOSTART=0"

        echo.
        echo Ставим Sinf: «!PC!», код кабинета !ROOM!. Подождите минуту...
        start "" /wait "!SETUP!" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /ROLE=student "/PC=!PC!" /ROOM=!ROOM! !AUTOARG! "/LOG=!TEMP!\Sinf-setup.log"
        set "RC=!errorlevel!"
        if not "!RC!"=="0" (
          echo Установка не удалась, код !RC!. Подробности — в файле !TEMP!\Sinf-setup.log
          if not defined ARGS pause
          if defined ARGS exit 1
          exit /b 1
        )
        echo Готово: Sinf стоит на этом компьютере как «!PC!».
        if "!AUTOARG!"=="/AUTOSTART=1" (
          echo После перезагрузки Sinf откроется сам и найдёт компьютер учителя.
        ) else (
          echo Откройте Sinf из меню «Пуск» — он сам найдёт компьютер учителя.
        )
        if not defined ARGS pause
        exit /b 0

        rem One answer, read under the computer's own code page: set /p under 65001 reads nothing
        rem from a redirected input. The question shows right in a console all the same.
        :ask
        set /a ASKS+=1
        if !ASKS! gtr 20 (
          echo.
          echo Ответа нет — установка не начата.
          exit 1
        )
        chcp !CP! >nul
        set "%~1="
        set /p "%~1=%~2"
        chcp 65001 >nul
        exit /b 0

        """;

    /// <summary>The file's text, CRLF, with the room code (or empty, and then the script asks for it).</summary>
    public static string Build(string? roomCode)
    {
        var text = Template.ReplaceLineEndings("\r\n");
        if (roomCode is null)
        {
            return text;
        }

        if (!RoomCode.TryNormalize(roomCode, out var code))
        {
            throw new ArgumentException("Not a room code.", nameof(roomCode));
        }

        var at = text.IndexOf(EmptyRoom, StringComparison.Ordinal);
        return text[..at] + $"\r\nset \"ROOM={code}\"\r\n" + text[(at + EmptyRoom.Length)..];
    }
}
