@echo off
rem Sinf on a student computer from a flash drive (STAGE8 K7, docs/classroom-setup.md).
rem Put this file next to Sinf-setup-....exe and run it on every student computer.
rem The teacher's Sinf writes it with the room code filled in: Room menu, "Room and code",
rem "Prepare a flash drive". An exit password may be added to the setup line below as
rem /EXITPASSWORD=... but then it lies on the flash drive in plain text.
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
set "ROOM="

set "SETUP="
for %%f in (Sinf-setup-*.exe) do set "SETUP=%%~ff"
if not defined SETUP (
  echo Рядом с этим файлом нет Sinf-setup-....exe. Положите его на флешку и запустите снова.
  pause
  exit /b 1
)
echo Sinf — установка на компьютер ученика
echo.

:room
if not defined ROOM set /p "ROOM=Код кабинета — 6 цифр из окна учителя, «Кабинет»: "
if not defined ROOM goto room
set "ROOM=!ROOM: =!"
set "ROOM=!ROOM:-=!"
set "BAD="
for /f "delims=0123456789" %%a in ("!ROOM!") do set "BAD=1"
if "!ROOM:~5,1!"=="" set "BAD=1"
if not "!ROOM:~6!"=="" set "BAD=1"
if defined BAD (
  echo Код кабинета — ровно 6 цифр.
  set "ROOM="
  goto room
)

:pc
set "PC="
set /p "PC=Номер этого компьютера, например 07: "
if not defined PC goto pc
set "DIGITS=1"
for /f "delims=0123456789" %%a in ("!PC!") do set "DIGITS="
if defined DIGITS set "PC=ПК-!PC!"

set "AUTO="
set /p "AUTO=Запускать Sinf вместе с Windows? 1 — да, 2 — нет, Enter — да: "
set "AUTOARG=/AUTOSTART=1"
if "!AUTO!"=="2" set "AUTOARG=/AUTOSTART=0"

echo.
echo Ставим Sinf: «!PC!», код кабинета !ROOM!. Подождите минуту...
start "" /wait "!SETUP!" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /ROLE=student "/PC=!PC!" /ROOM=!ROOM! !AUTOARG! "/LOG=!TEMP!\Sinf-setup.log"
set "RC=!errorlevel!"
if not "!RC!"=="0" (
  echo Установка не удалась, код !RC!. Подробности — в файле !TEMP!\Sinf-setup.log
  pause
  exit /b 1
)
echo Готово: Sinf стоит на этом компьютере как «!PC!».
if "!AUTOARG!"=="/AUTOSTART=1" (
  echo После перезагрузки Sinf откроется сам и найдёт компьютер учителя.
) else (
  echo Откройте Sinf из меню «Пуск» — он сам найдёт компьютер учителя.
)
pause
