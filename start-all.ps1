$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendPath = Join-Path $root 'backend'
$frontendPath = Join-Path $root 'frontend-vue'
$frontendPort = 5173
$backendPort = 3000

$npmCommand = $null
$npmCmdInfo = Get-Command npm.cmd -ErrorAction SilentlyContinue
if ($npmCmdInfo) {
  $npmCommand = $npmCmdInfo.Source
}

if (-not $npmCommand) {
  $npmInfo = Get-Command npm -ErrorAction SilentlyContinue
  if ($npmInfo) {
    $npmCommand = $npmInfo.Source
  }
}

if (-not $npmCommand) {
  throw 'No se encontró npm en el sistema.'
}

function Stop-PortListener([int]$Port) {
  $pids = @()

  $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  if ($connections) {
    $pids += $connections.OwningProcess
  }

  if (-not $pids) {
    $netstatLines = netstat -ano | Select-String ":$Port\s+.*LISTENING"
    foreach ($line in $netstatLines) {
      if ($line -match '\s+(\d+)\s*$') {
        $pids += [int]$matches[1]
      }
    }
  }

  $pids = $pids | Sort-Object -Unique

  foreach ($pid in $pids) {
    try {
      Stop-Process -Id $pid -Force -ErrorAction Stop
      Write-Host "Puerto $Port liberado (PID $pid)." -ForegroundColor Yellow
    } catch {
      Write-Host "No se pudo detener el proceso $pid en puerto ${Port}: $($_.Exception.Message)" -ForegroundColor Red
    }
  }
}

function Wait-PortFree([int]$Port, [int]$TimeoutSeconds = 10) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $conn) {
      return $true
    }
    Start-Sleep -Milliseconds 250
  } while ((Get-Date) -lt $deadline)

  return $false
}

function Start-Backend {
  $cmd = "Set-Location '$backendPath'; & '$npmCommand' run start"
  Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', $cmd | Out-Null
  Write-Host 'Backend iniciado en una nueva ventana.' -ForegroundColor Green
}

function Start-FrontendServer {
  if (-not (Test-Path $frontendPath)) {
    Write-Host "No se encontró frontend-vue en $frontendPath" -ForegroundColor Red
    return
  }

  $frontendCmd = "Set-Location '$frontendPath'; & '$npmCommand' run dev -- --host 127.0.0.1 --port $frontendPort"
  Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', $frontendCmd | Out-Null
  Write-Host 'Frontend Vue iniciado en una nueva ventana.' -ForegroundColor Green
}

Stop-PortListener -Port $backendPort
Stop-PortListener -Port $frontendPort

if (-not (Wait-PortFree -Port $backendPort)) {
  Write-Host "El puerto $backendPort sigue ocupado después de intentar liberarlo." -ForegroundColor Red
  exit 1
}

if (-not (Wait-PortFree -Port $frontendPort)) {
  Write-Host "El puerto $frontendPort sigue ocupado después de intentar liberarlo." -ForegroundColor Red
  exit 1
}

Start-Backend
Start-FrontendServer

Start-Process "http://127.0.0.1:$frontendPort" | Out-Null

Write-Host 'Proyecto lanzado. Abriendo interfaz en navegador...' -ForegroundColor Cyan
