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
