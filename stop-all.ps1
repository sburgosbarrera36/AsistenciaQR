$ErrorActionPreference = 'Stop'

$backendPort = 3000
$frontendPort = 5173

function Get-PidsByPort([int]$Port) {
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

  return ($pids | Sort-Object -Unique)
}

function Stop-PortListener([int]$Port) {
  $pids = Get-PidsByPort -Port $Port

  if (-not $pids -or $pids.Count -eq 0) {
    Write-Host "Puerto $Port ya está libre." -ForegroundColor DarkGray
    return
  }

  foreach ($pid in $pids) {
    try {
      Stop-Process -Id $pid -Force -ErrorAction Stop
      Write-Host "Proceso detenido en puerto $Port (PID $pid)." -ForegroundColor Yellow
    } catch {
      Write-Host "No se pudo detener PID $pid en puerto ${Port}: $($_.Exception.Message)" -ForegroundColor Red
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

Write-Host 'Deteniendo frontend y backend...' -ForegroundColor Cyan

Stop-PortListener -Port $backendPort
Stop-PortListener -Port $frontendPort

$backendFree = Wait-PortFree -Port $backendPort
$frontendFree = Wait-PortFree -Port $frontendPort

if ($backendFree -and $frontendFree) {
  Write-Host 'Puertos liberados correctamente. Proyecto detenido.' -ForegroundColor Green
  exit 0
}

if (-not $backendFree) {
  Write-Host "No se logró liberar el puerto $backendPort." -ForegroundColor Red
}

if (-not $frontendFree) {
  Write-Host "No se logró liberar el puerto $frontendPort." -ForegroundColor Red
}

exit 1
