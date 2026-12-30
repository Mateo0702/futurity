param(
    [switch]$OnlyIfDown
)

$ErrorActionPreference = "Continue"
$WorkDir = "C:\Users\Operaciones\Documents\Futurity\futurity"
Set-Location $WorkDir

$LogDir = Join-Path $WorkDir "logs"
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}
$LogFile = Join-Path $LogDir "autostart.log"

function Write-Log($msg) {
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Add-Content -Path $LogFile -Value "[$ts] $msg" -Encoding UTF8
}

$Mutex = $null
$HasMutex = $false
try {
    $Mutex = New-Object System.Threading.Mutex($false, "FuturityAtlasStartLock")
    $HasMutex = $Mutex.WaitOne(15000)
    if (-not $HasMutex) {
        Write-Log "Otro arranque ya esta en curso. Saliendo sin duplicar."
        exit 0
    }
} catch {}

function Test-TcpPortOpen($port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect("127.0.0.1", $port, $null, $null)
        $wait = $iar.AsyncWaitHandle.WaitOne(500, $false)
        if ($wait -and $client.Connected) {
            $client.EndConnect($iar)
            $client.Close()
            return $true
        }
        $client.Close()
    } catch {}
    return $false
}

function Get-ListeningPids($ports) {
    $pids = @()
    try {
        $conns = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort }
        if ($conns) {
            $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
        }
    } catch {
        $lines = netstat -ano | Select-String "LISTENING"
        foreach ($line in $lines) {
            $parts = ($line.ToString().Trim() -split "\s+")
            if ($parts.Length -ge 5) {
                foreach ($p in $ports) {
                    if ($parts[1].EndsWith(":$p")) {
                        $pids += [int]$parts[-1]
                    }
                }
            }
        }
        $pids = $pids | Select-Object -Unique
    }
    return $pids | Where-Object { $_ -gt 4 }
}

if ($OnlyIfDown) {
    $webUp = Test-TcpPortOpen 5000
    $caddyUp = Test-TcpPortOpen 443
    $workerUp = $null -ne (Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*sync_clientes_worker.py*" })
    if ($webUp -and $caddyUp -and $workerUp) {
        Write-Log "OnlyIfDown: todos los servicios ya estan activos (5000, 443, sync_worker). No se reinicia."
        exit 0
    }
    Write-Log "OnlyIfDown: servicio faltante detectado (web=$webUp, caddy=$caddyUp, worker=$workerUp). Iniciando stack..."
} else {
    Write-Log "Iniciando stack completo Futurity/Atlas (usuario: $([Security.Principal.WindowsIdentity]::GetCurrent().Name))..."
}

# 1. Asegurar MySQL97 activo antes de arrancar Python
$mysqlSvc = Get-Service -Name "MySQL97" -ErrorAction SilentlyContinue
if ($mysqlSvc -and $mysqlSvc.Status -ne "Running") {
    Write-Log "Intentando iniciar servicio MySQL97..."
    Start-Service -Name "MySQL97" -ErrorAction SilentlyContinue
}

$mysqlReady = $false
for ($i = 0; $i -lt 30; $i++) {
    if (Test-TcpPortOpen 3306) {
        $mysqlReady = $true
        break
    }
    Start-Sleep -Seconds 2
}
Write-Log "Estado MySQL (puerto 3306): ready=$mysqlReady"

# 2. Detener instancias previas para evitar duplicados o conflicto de puertos (2019/443/5000)
Write-Log "Limpiando instancias previas..."
Stop-Process -Name "caddy" -Force -ErrorAction SilentlyContinue

$ParentPid = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -ErrorAction SilentlyContinue).ParentProcessId
$procsToKill = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessId -ne $PID -and $_.ProcessId -ne $ParentPid -and (
        ($_.Name -like "python*" -and ($_.CommandLine -like "*run_prod.py*" -or $_.CommandLine -like "*sync_clientes_worker.py*")) -or
        ($_.Name -eq "cmd.exe" -and ($_.CommandLine -like "*run_caddy.bat*" -or $_.CommandLine -like "*run_prod.bat*" -or $_.CommandLine -like "*run_sync_worker.bat*"))
    )
}
foreach ($proc in $procsToKill) {
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
}

foreach ($oldPid in (Get-ListeningPids @(80, 443, 2019, 5000, 7565))) {
    if ($oldPid -ne $PID) {
        Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
    }
}

# Esperar liberacion de puertos hasta 8 segundos
for ($i = 0; $i -lt 16; $i++) {
    $remaining = Get-ListeningPids @(80, 443, 2019, 5000, 7565)
    if (-not $remaining) { break }
    Start-Sleep -Milliseconds 500
}

# 3. Asegurar que Caddy use los certificados SSL existentes aunque corra como SYSTEM
$CaddyProfileAppData = "C:\Users\Operaciones\AppData\Roaming"
if (Test-Path (Join-Path $CaddyProfileAppData "Caddy")) {
    $env:APPDATA = $CaddyProfileAppData
}
$env:PYTHONUNBUFFERED = "1"
$env:PYTHONIOENCODING = "utf-8"

$PythonExe = Join-Path $WorkDir ".venv\Scripts\python.exe"
$CaddyExe = Join-Path $WorkDir "caddy.exe"

# 4. Iniciar Servidor Web (Waitress) y esperar a que escuche en :5000 antes de abrir Caddy
Start-Process -FilePath $PythonExe `
    -ArgumentList "run_prod.py" `
    -WorkingDirectory $WorkDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $LogDir "web_out.log") `
    -RedirectStandardError (Join-Path $LogDir "web_err.log")
Write-Log "Lanzado run_prod.py"

$webReady = $false
for ($i = 0; $i -lt 30; $i++) {
    if (Test-TcpPortOpen 5000) {
        $webReady = $true
        break
    }
    Start-Sleep -Milliseconds 500
}
Write-Log "Estado Waitress (puerto 5000): ready=$webReady"

# 5. Iniciar Proxy HTTPS (Caddy)
Start-Process -FilePath $CaddyExe `
    -ArgumentList "run --config Caddyfile" `
    -WorkingDirectory $WorkDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $LogDir "caddy_out.log") `
    -RedirectStandardError (Join-Path $LogDir "caddy_err.log")
Write-Log "Lanzado caddy.exe"

# 6. Iniciar Worker de Sincronizacion
Start-Process -FilePath $PythonExe `
    -ArgumentList "sync_clientes_worker.py" `
    -WorkingDirectory $WorkDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $LogDir "sync_out.log") `
    -RedirectStandardError (Join-Path $LogDir "sync_err.log")
Write-Log "Lanzado sync_clientes_worker.py"

# 7. Verificacion breve
Start-Sleep -Seconds 2
$up5000 = Test-TcpPortOpen 5000
$up443 = Test-TcpPortOpen 443
$up7565 = Test-TcpPortOpen 7565
Write-Log "Verificacion post-arranque: 5000=$up5000, 443=$up443, 7565=$up7565"

if ($HasMutex -and $Mutex) {
    try { $Mutex.ReleaseMutex() } catch {}
    $Mutex.Dispose()
}
