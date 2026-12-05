<#
.SYNOPSIS
    Script Maestro de Detención Limpia - Ecosistema Enterprise Hotel PMS
.DESCRIPTION
    Detiene de forma segura y ordenada todos los servicios:
    1. Plataforma SaaS Unificada + Paneles Hoteleros (Puerto 3000)
    2. Backend NestJS API Core (Puerto 3001)
    3. Contenedores de Docker (PostgreSQL 16 Control Plane y Redis 7)
.PARAMETER KeepDocker
    Mantiene los contenedores de Docker en ejecución (detiene únicamente los servidores de Node.js).
#>
param (
    [switch]$KeepDocker
)

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "`n================================================================================" -ForegroundColor Cyan
Write-Host "   DETENIENDO SERVICIOS DEL ECOSISTEMA HOTEL PMS" -ForegroundColor White
Write-Host "================================================================================" -ForegroundColor Cyan

# 1. Detener procesos en puertos 3000 y 3001
$ports = @(3000, 3001)
$stoppedPids = @()

foreach ($port in $ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($connections) {
        foreach ($conn in $connections) {
            $pidToStop = $conn.OwningProcess
            if ($pidToStop -gt 0 -and $stoppedPids -notcontains $pidToStop) {
                try {
                    $proc = Get-Process -Id $pidToStop -ErrorAction SilentlyContinue
                    $procName = if ($proc) { $proc.ProcessName } else { "node" }
                    Write-Host "  ✖ Deteniendo servicio en puerto $port (PID: $pidToStop - $procName)..." -ForegroundColor Yellow
                    Stop-Process -Id $pidToStop -Force -ErrorAction SilentlyContinue
                    $stoppedPids += $pidToStop
                } catch {
                    Write-Host "  ⚠ No se pudo terminar PID $pidToStop : $_" -ForegroundColor DarkYellow
                }
            }
        }
    } else {
        Write-Host "  ✔ Puerto $port ya está libre." -ForegroundColor Green
    }
}

# 2. Detener Docker si no se especificó -KeepDocker
if (-not $KeepDocker) {
    Write-Host "`nDeteniendo contenedores de Docker (pms_postgres y pms_redis)..." -ForegroundColor Cyan
    try {
        $null = docker compose stop 2>&1
        Write-Host "  ✔ Contenedores detenidos con éxito." -ForegroundColor Green
    } catch {
        Write-Host "  ℹ Docker no está activo o ya estaba detenido." -ForegroundColor Gray
    }
} else {
    Write-Host "  ℹ Contenedores de Docker conservados (-KeepDocker)." -ForegroundColor Gray
}

Write-Host "`n✔ Todos los servicios han sido detenidos correctamente.`n" -ForegroundColor Green
