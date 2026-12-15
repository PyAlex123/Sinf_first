<#
.SYNOPSIS
  Installs, reinstalls and removes Sinf silently and checks what each step left (stage 3, H17).

.DESCRIPTION
  Run on a Windows runner (administrator) after the installer was built. Fails on the first thing
  that is not as it should be:
    1. a student computer, silently: files, setup.json with the role, the name and the room code
       (ADR-028; kept by an update, a wrong one left out), the same from a flash drive with
       «Установить ученику.cmd» (K7), no start with
       Windows unless asked (finding 5), then with /AUTOSTART=1 — for every user, and kept by an
       update; the exit password's hash in HKLM, which users may read and not change (finding 4);
       the firewall rule for Sinf.exe and none for the server;
    2. the same computer again as the teacher's: setup.json says teacher, no start with Windows, the
       server is let through the firewall too, and the installed server really starts
       (`Sinf.exe --selftest`, as the teacher's window starts it — pc-test.md 8.3);
    3. an update over it (no /ROLE, as the updater runs it, B6): still the teacher's computer, and
       the server still starts;
    4. removal: no program, no start with Windows, no firewall rules, no update tasks.

.PARAMETER Setup
  The installer to test; by default the newest one in out/installer.
#>
[CmdletBinding()]
param([string]$Setup)

$ErrorActionPreference = 'Stop'
if (-not $Setup) {
    $Setup = (Get-ChildItem 'out/installer/Sinf-setup-*.exe' | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
}
if (-not $Setup -or -not (Test-Path $Setup)) { throw 'Установщик не найден' }
$app = Join-Path $env:ProgramFiles 'Sinf'
$runKey = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'
$logs = Join-Path (Get-Location) 'out/installer-logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

# A silent install that stops to ask something never ends: ten minutes, then the log and a failure,
# not six hours of a stuck runner (run 73).
function Install([string[]]$Extra, [string]$Log) {
    $logFile = Join-Path $logs $Log
    $arguments = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=$logFile") + $Extra
    $p = Start-Process -FilePath $Setup -ArgumentList $arguments -PassThru
    if (-not $p.WaitForExit(600000)) {
        Get-Process -Name 'Sinf-setup*', 'Sinf-update*' -ErrorAction SilentlyContinue | Stop-Process -Force
        if (Test-Path $logFile) { Get-Content $logFile -Tail 40 -Encoding UTF8 }
        throw "Установка не закончилась за 10 минут: $Log"
    }
    if ($p.ExitCode -ne 0) { throw "Установка: код $($p.ExitCode), журнал $Log" }
}

function Rule([string]$Name) {
    & netsh advfirewall firewall show rule name="$Name" | Out-Null
    return $LASTEXITCODE -eq 0
}

function Autostart {
    return (Get-ItemProperty -Path $runKey -ErrorAction SilentlyContinue).Sinf
}

function Task([string]$Name) {
    & schtasks /Query /TN $Name *> $null
    return $LASTEXITCODE -eq 0
}

function Expect([bool]$Ok, [string]$What) {
    if (-not $Ok) { throw "НЕ ТАК: $What" }
    Write-Host "  ok: $What"
}

# The installed program's own server, started the way the teacher's window starts it. The build folder
# can be fine while Program Files is not (pc-test.md 8.3): only this run shows it.
function SelfTest([string]$When) {
    $p = Start-Process -FilePath (Join-Path $app 'Sinf.exe') -ArgumentList '--selftest' -Wait -PassThru
    $logDir = Join-Path $env:LOCALAPPDATA 'Sinf\logs'
    $result = Join-Path $logDir 'selftest.log'
    if ($p.ExitCode -ne 0) {
        foreach ($file in @($result, (Join-Path $logDir 'server.log'))) {
            Write-Host "--- $file"
            if (Test-Path $file) { Get-Content $file -Raw -Encoding UTF8 } else { Write-Host '(файла нет)' }
        }
    }
    $said = if (Test-Path $result) { (Get-Content $result -Raw -Encoding UTF8).Trim() } else { 'нет итога' }
    Expect ($p.ExitCode -eq 0) "сервер установленной программы отвечает ($When): $said"
}

Write-Host '1. Компьютер ученика, тихо'
Install @('/ROLE=student', '/PC=ПК-05', '/ROOM=482-193') 'student.log'
Expect (Test-Path (Join-Path $app 'Sinf.exe')) 'Sinf.exe на месте'
Expect (Test-Path (Join-Path $app 'server/node.exe')) 'сервер на месте'
Expect (Test-Path (Join-Path $app 'content')) 'уроки на месте'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.role -eq 'student' -and $setupJson.pc -eq 'ПК-05') "setup.json: $($setupJson | ConvertTo-Json -Compress)"
Expect ($setupJson.room -eq '482193') "код кабинета в setup.json: $($setupJson.room)"
Expect (-not (Autostart)) 'без /AUTOSTART с Windows не запускается'
Expect (Test-Path (Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Sinf.lnk')) 'значок на рабочем столе — открывать вручную'
Expect (Rule 'Sinf') 'брандмауэр пускает Sinf.exe'
Expect (-not (Rule 'Sinf server')) 'сервер урока на ПК ученика не открыт'
Expect (Test-Path (Join-Path $app 'Sinf.Updater.exe')) 'программа обновления на месте'
Expect (Task 'Sinf\Update') 'задача обновления каждые 30 минут'
Expect (Task 'Sinf\Update at start') 'задача обновления после запуска Windows'
$status = & (Join-Path $app 'Sinf.Updater.exe') --status | Out-String
Write-Host "  Sinf.Updater --status: $($status.Trim())"
Expect ($status -match 'installed 0\.') 'программа обновления видит установленную версию'

Write-Host '1б. Тот же компьютер ученика с /AUTOSTART=1, затем обновление поверх'
Install @('/ROLE=student', '/PC=ПК-05', '/AUTOSTART=1', '/EXITPASSWORD=smoke-exit-123') 'student-autostart.log'
Expect ((Autostart) -eq "`"$app\Sinf.exe`"") "запуск с Windows для всех: $(Autostart)"
$exitHash = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Sinf' -ErrorAction SilentlyContinue).ExitPasswordHash
Expect ($exitHash -like 'pbkdf2-sha256$*') 'пароль выхода сохранён хэшем в HKLM\SOFTWARE\Sinf'
Expect (-not ($exitHash -match 'smoke-exit-123')) 'самого пароля там нет'
$writers = (Get-Acl 'HKLM:\SOFTWARE\Sinf').Access | Where-Object {
    $_.AccessControlType -eq 'Allow' -and $_.IdentityReference -match 'Users|Пользователи|Everyone' -and
    # SetValue | CreateSubKey only: WriteKey would also match the read-permissions bit every reader has.
    ([int]$_.RegistryRights -band 6)
}
Expect (-not $writers) 'пользователи не могут менять пароль выхода'
Install @('/UPDATE=1') 'student-update.log'
Expect ((Autostart) -eq "`"$app\Sinf.exe`"") 'обновление сохранило запуск с Windows'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.room -eq '482193') "обновление сохранило код кабинета: $($setupJson.room)"
Install @('/ROLE=student', '/PC=ПК-05', '/ROOM=12345') 'student-badroom.log'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.room -eq '482193') "неверный /ROOM не заменил код: $($setupJson.room)"

Write-Host '1в. С флешки: «Установить ученику.cmd» рядом с установщиком (K7)'
# The answers as arguments (number, 1 or 2 for "with Windows", the room code when not written in):
# the questions themselves (set /p) need a console and are checked by hand (pc-test.md 11.6). Should
# the script ask anyway, set /p finds no input and twenty empty answers end it — no hanging runner.
function FromFlash([string]$Script, [string]$Arguments, [string]$Name, [int]$Expected = 0) {
    $flash = Join-Path $env:TEMP "sinf-flash-$Name"
    Remove-Item -Recurse -Force $flash -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Path $flash | Out-Null
    Copy-Item $Setup $flash
    $cmd = Join-Path $flash 'Установить ученику.cmd'
    [IO.File]::WriteAllText($cmd, $Script, (New-Object Text.UTF8Encoding($false)))
    $out = Join-Path $logs "flash-$Name.txt"
    $line = "/d /c `"`"$cmd`" $Arguments < nul > `"$out`" 2>&1`""
    $p = Start-Process -FilePath 'cmd.exe' -ArgumentList $line -WorkingDirectory $flash -NoNewWindow -PassThru
    if (-not $p.WaitForExit(600000)) {
        $p.Kill($true)
        Get-Process -Name 'Sinf-setup*' -ErrorAction SilentlyContinue | Stop-Process -Force
        if (Test-Path $out) { Get-Content $out -Encoding UTF8 | ForEach-Object { Write-Host "  | $_" } }
        throw "«Установить ученику.cmd» не закончил за 10 минут: $Name"
    }
    Get-Content $out -Encoding UTF8 | ForEach-Object { Write-Host "  | $_" }
    if ($p.ExitCode -ne $Expected) { throw "«Установить ученику.cmd»: код $($p.ExitCode), а не $Expected ($Name)" }
}
Write-Host "  кодовая страница консоли: $((& cmd.exe /d /c chcp) -join ' ')"
$template = Get-Content 'tools/installer/install-student.cmd' -Raw -Encoding UTF8
# The teacher's window fills in the line at the top (StudentInstallScript.Build); the indented one stays.
$withRoom = [regex]::new('(?m)^set "ROOM="(?=\r?$)').Replace($template, 'set "ROOM=731004"', 1)
Expect ($withRoom -ne $template) 'окно учителя вписывает код в шаблон'
FromFlash $withRoom '07' 'room'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.pc -eq 'ПК-07' -and $setupJson.room -eq '731004') "с флешки: $($setupJson | ConvertTo-Json -Compress)"
Expect ((Autostart) -eq "`"$app\Sinf.exe`"") 'без ответа про Windows — запускать вместе с Windows'
# The repository's file takes the code too; a wrong one installs nothing.
FromFlash $template '08 2 12345' 'badroom' 2
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.pc -eq 'ПК-07') "неверный код — ничего не поставлено: $($setupJson | ConvertTo-Json -Compress)"
FromFlash $template '08 2 "482 193"' 'ask'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.pc -eq 'ПК-08' -and $setupJson.room -eq '482193') "код из параметра: $($setupJson | ConvertTo-Json -Compress)"
Expect (-not (Autostart)) '«2» — без запуска с Windows'

Write-Host '2. Тот же компьютер — учителя'
Install @('/ROLE=teacher') 'teacher.log'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.role -eq 'teacher') 'setup.json: учитель'
Expect (-not (Autostart)) 'с Windows больше не запускается'
Expect (Rule 'Sinf') 'брандмауэр пускает Sinf.exe'
Expect (Rule 'Sinf server') 'брандмауэр пускает сервер урока'
SelfTest 'после установки'

Write-Host '3. Обновление поверх, без /ROLE (так его запускает программа обновления)'
Install @('/UPDATE=1') 'update.log'
$setupJson = Get-Content (Join-Path $app 'setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Expect ($setupJson.role -eq 'teacher') 'роль компьютера сохранилась: учитель'
Expect (-not (Autostart)) 'с Windows по-прежнему не запускается'
Expect (Task 'Sinf\Update') 'задача обновления на месте'
SelfTest 'после обновления'

Write-Host '4. Удаление'
$uninstaller = Join-Path $app 'unins000.exe'
Expect (Test-Path $uninstaller) 'есть программа удаления'
Start-Process -FilePath $uninstaller -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait
# The uninstaller hands over to a copy of itself in a temporary folder and returns at once.
foreach ($try in 1..60) {
    if (-not (Test-Path (Join-Path $app 'Sinf.exe'))) { break }
    Start-Sleep -Seconds 1
}
Expect (-not (Test-Path (Join-Path $app 'Sinf.exe'))) 'программа удалена'
Expect (-not (Test-Path (Join-Path $app 'setup.json'))) 'setup.json удалён'
Expect (-not (Autostart)) 'автозапуска нет'
Expect (-not (Rule 'Sinf')) 'правила Sinf нет'
Expect (-not (Rule 'Sinf server')) 'правила сервера нет'
Expect (-not (Task 'Sinf\Update')) 'задачи обновления нет'
Expect (-not (Task 'Sinf\Update at start')) 'задачи обновления при запуске нет'
Expect (-not (Test-Path 'HKLM:\SOFTWARE\Sinf')) 'пароля выхода в реестре нет'
Write-Host 'Установщик в порядке.'
# The last netsh said "no such rule" with exit code 1, as it should: that is not the script's result.
exit 0
