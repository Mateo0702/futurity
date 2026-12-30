@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

net session >nul 2>&1
if %errorlevel% neq 0 (
    if /i "%~1"=="ELEVATED" (
        echo [ERROR] Se requieren permisos de Administrador para reiniciar el servicio del sistema.
        pause
        exit /b 1
    )
    echo Solicitando permisos de Administrador ^(UAC^)...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList 'ELEVATED' -Verb RunAs"
    exit /b 0
)

echo ======================================================
echo    REINICIANDO SERVICIOS DE FUTURITY ATLAS (HTTPS)
echo ======================================================
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar_stack.ps1"
echo.
powershell -NoProfile -Command "Get-Content '%~dp0logs\autostart.log' -Tail 8"
echo.
echo ======================================================
echo   LISTO! URL de acceso: https://atlas.futurity.com.ec
echo ======================================================
timeout /t 4
