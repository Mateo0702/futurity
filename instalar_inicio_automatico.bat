@echo off
chcp 65001 >nul
setlocal EnableExtensions

:: Auto-elevar a Administrador si no se ejecuto con privilegios elevados
net session >nul 2>&1
if %errorlevel% neq 0 (
    if /i "%~1"=="ELEVATED" (
        echo [ERROR] No se pudieron obtener permisos de Administrador.
        echo Haz clic derecho sobre este archivo y elige "Ejecutar como administrador".
        pause
        exit /b 1
    )
    echo Solicitando permisos de Administrador ^(UAC^)...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList 'ELEVATED' -Verb RunAs"
    exit /b 0
)

echo ============================================================
echo   FUTURITY ATLAS - INSTALACION DE INICIO AUTOMATICO Y FIREWALL
echo ============================================================
echo.

set "WORK_DIR=C:\Users\Operaciones\Documents\Futurity\futurity"
set "STACK_PS1=%WORK_DIR%\iniciar_stack.ps1"

echo [1/4] Configurando servicio MySQL97 en inicio automatico...
sc.exe config MySQL97 start= auto >nul 2>&1
sc.exe start MySQL97 >nul 2>&1
echo      OK.

echo [2/4] Creando tarea programada ONSTART (sin necesidad de iniciar sesion RDP)...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"C:\Users\Operaciones\Documents\Futurity\futurity\iniciar_stack.ps1\"' -WorkingDirectory 'C:\Users\Operaciones\Documents\Futurity\futurity'; " ^
  "$trigger = New-ScheduledTaskTrigger -AtStartup; " ^
  "$trigger.Delay = 'PT10S'; " ^
  "$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest; " ^
  "$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1); " ^
  "Register-ScheduledTask -TaskName 'Futurity_Atlas_AutoStart' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Inicia Waitress, Caddy HTTPS y Sync Worker automaticamente al encender la VM' -Force | Out-Null"
if %errorlevel% neq 0 (
    echo [ERROR] Fallo al registrar la tarea programada Futurity_Atlas_AutoStart.
    pause
    exit /b 1
)
echo      Tarea 'Futurity_Atlas_AutoStart' registrada correctamente.

echo [3/4] Asegurando reglas de Firewall para Web (80, 443, 5000, 7565) en todos los perfiles...
netsh advfirewall firewall delete rule name="Futurity Caddy Web" >nul 2>&1
netsh advfirewall firewall delete rule name="Futurity Caddy HTTP3" >nul 2>&1
netsh advfirewall firewall delete rule name="Futurity Caddy Exe" >nul 2>&1
netsh advfirewall firewall add rule name="Futurity Caddy Web" dir=in action=allow protocol=TCP localport=80,443,7565 profile=any enable=yes >nul
netsh advfirewall firewall add rule name="Futurity Caddy HTTP3" dir=in action=allow protocol=UDP localport=443,7565 profile=any enable=yes >nul
netsh advfirewall firewall add rule name="Futurity Caddy Exe" dir=in action=allow program="%WORK_DIR%\caddy.exe" profile=any enable=yes >nul
echo      Reglas de Firewall aplicadas (Dominio, Privada y Publica).

echo [4/4] Verificando inicio limpio mediante la tarea programada...
schtasks /Run /TN "Futurity_Atlas_AutoStart" >nul 2>&1
timeout /t 6 /nobreak >nul
powershell -NoProfile -Command "Get-ScheduledTask -TaskName 'Futurity_Atlas_AutoStart' | Select-Object TaskName, State; Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { 80,443,5000,7565 -contains $_.LocalPort } | Select-Object LocalAddress, LocalPort, OwningProcess | Sort-Object LocalPort -Unique | Format-Table -AutoSize"

echo.
echo ============================================================
echo   LISTO! Ante cualquier reinicio del servidor, Atlas subira solo
echo   en ~15 segundos sin necesidad de abrir sesion remota.
echo   Log de arranque: %WORK_DIR%\logs\autostart.log
echo ============================================================
pause
