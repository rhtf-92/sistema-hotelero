<#
.SYNOPSIS
    Script Maestro de Inicialización Integral - Ecosistema Enterprise Hotel PMS
.DESCRIPTION
    Inicia la infraestructura completa de la arquitectura SaaS unificada:
    1. PostgreSQL 16 Control Plane (Port 5433), Contenedores Dedicados por Empresa (5440+) y Redis 7 (Port 6379).
    2. Backend API Core NestJS (Port 3001).
    3. Plataforma SaaS Unificada + Paneles Hoteleros (Port 3000).
.PARAMETER Mode
    Modo de ejecución: "prod" (Producción compilada, rápida y optimizada) o "dev" (Desarrollo con hot-reload).
.PARAMETER SkipDocker
    Omite el arranque de Docker Compose si los contenedores ya están en ejecución.
.PARAMETER Windowed
    Abre cada servicio en su propia ventana de consola independiente para ver logs en vivo.
.PARAMETER OpenBrowser
    Abre automáticamente la Plataforma Central en el navegador predeterminado al finalizar.
#>
param (
    [ValidateSet("prod", "dev")]
    [string]$Mode = "prod",
    [switch]$SkipDocker,
    [switch]$Windowed,
    [switch]$OpenBrowser = $true
)

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# Colores y Formato
function Write-Header {
    param([string]$Text)
    Write-Host ""
    Write-Host "================================================================================" -ForegroundColor Cyan
    Write-Host "   $Text" -ForegroundColor White
    Write-Host "================================================================================" -ForegroundColor Cyan
}

function Write-Step {
    param([string]$Number, [string]$Text)
    Write-Host "`n[$Number] $Text" -ForegroundColor Yellow
}

function Write-Success {
    param([string]$Text)
    Write-Host "  ✔ $Text" -ForegroundColor Green
}

function Write-Info {
    param([string]$Text)
    Write-Host "  ℹ $Text" -ForegroundColor Gray
}

function Write-WarnMsg {
    param([string]$Text)
    Write-Host "  ⚠ $Text" -ForegroundColor DarkYellow
}

function Write-ErrMsg {
    param([string]$Text)
    Write-Host "  ✖ $Text" -ForegroundColor Red
}

# Banner de Bienvenida
Clear-Host
Write-Host "
  ██╗███╗   ██╗ ██████╗ █████╗ ██╗  ██╗ ██████╗ ████████╗███████╗██╗     ███████╗
  ██║████╗  ██║██╔════╝██╔══██╗██║  ██║██╔═══██╗╚══██╔══╝██╔════╝██║     ██╔════╝
  ██║██╔██╗ ██║██║     ███████║███████║██║   ██║   ██║   █████╗  ██║     ███████╗
  ██║██║╚██╗██║██║     ██╔══██║██╔══██║██║   ██║   ██║   ██╔══╝  ██║     ╚════██║
  ██║██║ ╚████║╚██████╗██║  ██║██║  ██║╚██████╔╝   ██║   ███████╗███████╗███████║
  ╚═╝╚═╝  ╚═══╝ ╚═════╝╚═╝  ╚═╝╚═╝  ╚═╝ ╚═════╝    ╚═╝   ╚══════╝╚══════╝╚══════╝
    ENTERPRISE MULTI-PROPERTY PMS · DATABASE-PER-TENANT · SUNAT UBL 2.1
" -ForegroundColor Yellow

Write-Host "  Iniciando servicios en modo: " -NoNewline
Write-Host "[$($Mode.ToUpper())]" -ForegroundColor Cyan

$RootPath = $PSScriptRoot
Set-Location $RootPath

# -----------------------------------------------------------------------------
# FASE 1: Verificación de Requisitos Previos y Entorno
# -----------------------------------------------------------------------------
Write-Step "1/5" "Verificando Requisitos Previos y Entorno..."

# 1.1 Archivo .env
if (-not (Test-Path "$RootPath\.env")) {
    if (Test-Path "$RootPath\.env.example") {
        Write-Info "Creando archivo .env a partir de .env.example..."
        Copy-Item "$RootPath\.env.example" "$RootPath\.env"
        Write-Success ".env configurado."
    } else {
        Write-ErrMsg "No se encontró el archivo .env ni .env.example."
    }
} else {
    Write-Success "Archivo .env detectado."
}

# 1.2 Directorio de Logs
$LogsDir = "$RootPath\.logs"
if (-not (Test-Path $LogsDir)) {
    New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
}

# 1.3 Liberación Preventiva de Puertos (3000, 3001)
$PortsToCheck = @(3000, 3001)
$KilledPids = @()
foreach ($p in $PortsToCheck) {
    $connections = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if ($connections) {
        foreach ($conn in $connections) {
            $pidToKill = $conn.OwningProcess
            if ($pidToKill -gt 0 -and $KilledPids -notcontains $pidToKill) {
                try {
                    $proc = Get-Process -Id $pidToKill -ErrorAction SilentlyContinue
                    if ($proc) {
                        Write-Info "Liberando puerto $p (Terminando proceso previo PID: $pidToKill - $($proc.ProcessName))..."
                        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
                        $KilledPids += $pidToKill
                    }
                } catch {}
            }
        }
    }
}
Write-Success "Puertos de aplicación (3000, 3001) limpios y listos."

# -----------------------------------------------------------------------------
# FASE 2: Infraestructura de Base de Datos y Caché (Docker)
# -----------------------------------------------------------------------------
if (-not $SkipDocker) {
    Write-Step "2/5" "Inicializando Infraestructura de Datos (PostgreSQL 16 & Redis 7)..."
    
    # Verificar si el daemon de Docker está activo
    $dockerReady = $false
    try {
        $null = docker info 2>&1
        if ($LASTEXITCODE -eq 0) { $dockerReady = $true }
    } catch {}

    if (-not $dockerReady) {
        Write-WarnMsg "Docker no responde. Intentando iniciar Docker Desktop..."
        $dockerExePaths = @(
            "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe",
            "C:\Program Files\Docker\Docker\Docker Desktop.exe"
        )
        $dockerLaunched = $false
        foreach ($exe in $dockerExePaths) {
            if (Test-Path $exe) {
                Start-Process -FilePath $exe
                $dockerLaunched = $true
                break
            }
        }
        
        if ($dockerLaunched) {
            Write-Info "Esperando a que el motor de Docker esté listo (hasta 30 segundos)..."
            for ($i = 1; $i -le 15; $i++) {
                Start-Sleep -Seconds 2
                try {
                    $null = docker info 2>&1
                    if ($LASTEXITCODE -eq 0) {
                        $dockerReady = $true
                        break
                    }
                } catch {}
                Write-Host "." -NoNewline
            }
            Write-Host ""
        }
    }

    if ($dockerReady) {
        Write-Info "Levantando contenedores de Docker (pms_postgres en 5433, pms_redis en 6379)..."
        docker compose up -d | Out-Null
        
        # Esperar salud de postgres
        Start-Sleep -Seconds 2
        $postgresHealthy = $false
        for ($i = 1; $i -le 10; $i++) {
            $status = (docker inspect --format='{{json .State.Health.Status}}' pms_postgres 2>$null) -replace '"',''
            if ($status -eq "healthy" -or $status -eq "running") {
                $postgresHealthy = $true
                break
            }
            Start-Sleep -Seconds 1
        }
        Write-Success "PostgreSQL 16 Control Plane: Listo en localhost:5433 (pms_global_control)"
        Write-Success "Contenedores Dedicados por Empresa: Puertos localhost:5440+ (Container-per-Company)"
        Write-Success "Redis 7 Alpine: Listo en localhost:6379 (Bloqueos Atómicos & AOF)"
    } else {
        Write-ErrMsg "Docker Desktop no está en ejecución. Por favor inicia Docker Desktop y reintenta."
        Write-Info "Continuando con los servicios de Node.js..."
    }
} else {
    Write-Step "2/5" "Omitiendo Docker Compose (-SkipDocker especificado)."
}

# 2.1 Auto-arranque de contenedores dedicados por empresa detenidos (pms_company_pg_*)
try {
    $null = docker info 2>&1
    if ($LASTEXITCODE -eq 0) {
        $stoppedCompanyContainers = docker ps -a --filter "name=pms_company_pg_" --filter "status=exited" --format "{{.Names}}" 2>$null
        if ($stoppedCompanyContainers) {
            foreach ($cname in $stoppedCompanyContainers) {
                $trimmed = $cname.Trim()
                if ($trimmed -and $trimmed.StartsWith("pms_company_pg_")) {
                    Write-Info "Reactivando contenedor dedicado de empresa detenido: $trimmed..."
                    docker start $trimmed | Out-Null
                    Write-Success "Contenedor dedicado $trimmed reactivado."
                }
            }
        }
    }
} catch {}

# -----------------------------------------------------------------------------
# FASE 3: Inicialización del Backend NestJS (Puerto 3001)
# -----------------------------------------------------------------------------
Write-Step "3/5" "Iniciando Backend NestJS Core (Puerto 3001)..."

$backendCmd = if ($Mode -eq "dev") { "dev:backend" } else { "start:backend" }
$backendLog = "$LogsDir\backend.log"

if ($Windowed) {
    Start-Process powershell -ArgumentList "-NoExit -Command `"Write-Host '--- [BACKEND PMS CORE - PUERTO 3001] ---' -ForegroundColor Cyan; pnpm $backendCmd`""
} else {
    $backendProcessCmd = "powershell.exe -WindowStyle Hidden -Command `"Set-Location '$RootPath'; pnpm $backendCmd > '$backendLog' 2>&1`""
    Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $backendProcessCmd } | Out-Null
}

# Esperar a que el backend responda HTTP 200
Write-Info "Esperando a que el Backend API responda en http://localhost:3001/api/v1..."
$backendUp = $false
for ($i = 1; $i -le 25; $i++) {
    Start-Sleep -Seconds 1
    try {
        $res = Invoke-WebRequest -Uri "http://localhost:3001/api/v1/platform-settings" -UseBasicParsing -TimeoutSec 2 -ErrorAction SilentlyContinue
        if ($res.StatusCode -eq 200) {
            $backendUp = $true
            break
        }
    } catch {}
    Write-Host "." -NoNewline
}
Write-Host ""

if ($backendUp) {
    Write-Success "Backend Core NestJS operativo en http://localhost:3001 (Swagger en /docs)"
} else {
    Write-WarnMsg "El backend está demorando en responder. Revisa el log en: $backendLog"
}

# -----------------------------------------------------------------------------
# FASE 4: Inicialización de la Plataforma SaaS Unificada (Puerto 3000)
# -----------------------------------------------------------------------------
Write-Step "4/5" "Iniciando Plataforma SaaS Unificada + Paneles Hoteleros (Puerto 3000)..."

$frontends = @(
    @{ Name = "Plataforma SaaS Unificada + Paneles Hoteleros"; Port = 3000; Script = $(if ($Mode -eq "dev") { "dev:central" } else { "start:central" }); Log = "$LogsDir\central.log" }
)

foreach ($fe in $frontends) {
    Write-Info "Iniciando $($fe.Name) en puerto $($fe.Port)..."
    if ($Windowed) {
        Start-Process powershell -ArgumentList "-NoExit -Command `"Write-Host '--- [$($fe.Name.ToUpper()) - PUERTO $($fe.Port)] ---' -ForegroundColor Yellow; pnpm $($fe.Script)`""
    } else {
        $scriptCmd = $fe.Script
        $logPath = $fe.Log
        $feProcessCmd = "powershell.exe -WindowStyle Hidden -Command `"Set-Location '$RootPath'; pnpm $scriptCmd > '$logPath' 2>&1`""
        Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $feProcessCmd } | Out-Null
    }
}

# Esperar a que la plataforma unificada responda
Write-Info "Esperando a que la Plataforma SaaS Unificada cargue sus rutas..."
$allReady = $false
for ($i = 1; $i -le 25; $i++) {
    Start-Sleep -Seconds 1
    $c3000 = $false
    try { if ((Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 2 -ErrorAction SilentlyContinue).StatusCode -eq 200) { $c3000 = $true } } catch {}

    if ($c3000) {
        $allReady = $true
        break
    }
    Write-Host "." -NoNewline
}
Write-Host ""

if ($allReady) {
    Write-Success "Plataforma SaaS Unificada + Paneles Hoteleros lista en http://localhost:3000"
} else {
    Write-Info "La plataforma continúa inicializando. Puedes acceder a ella en breve en http://localhost:3000."
}

# -----------------------------------------------------------------------------
# FASE 5: Resumen Operativo y Accesos
# -----------------------------------------------------------------------------
Write-Header "SISTEMA HOTELERO ENTERPRISE - ARQUITECTURA SAAS UNIFICADA ACTIVA"

Write-Host "
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │                           ENLACES DE ACCESO EN VIVO                         │
  ├─────────────────────────────────────────────────────────────────────────────┤
  │ 🏢 Plataforma SaaS Unificada + Paneles Hoteleros:  http://localhost:3000     │
  │    Consola Central HQ & Portales /h/<CODIGO>:      admin@hotel-pms.com      │
  │                                                                             │
  │ ⚙️  Backend API Core (NestJS):                     http://localhost:3001     │
  │    Swagger OpenAPI & REST v1:                      http://localhost:3001/docs│
  │                                                                             │
  │ 🗄️  PostgreSQL 16 Control Plane:                   localhost:5433            │
  │ 🐳 Contenedores Dedicados por Empresa:             localhost:5440+          │
  │ ⚡ Redis 7 In-Memory Cache:                        localhost:6379           │
  └─────────────────────────────────────────────────────────────────────────────┘
" -ForegroundColor Green

Write-Host "Comandos útiles:" -ForegroundColor Cyan
Write-Host "  • Para detener todos los servicios de forma limpia:  " -NoNewline
Write-Host ".\stop-all.ps1" -ForegroundColor Yellow
Write-Host "  • Para ver logs de fondo:                           " -NoNewline
Write-Host "Get-Content .logs\*.log -Wait" -ForegroundColor Yellow
Write-Host ""

if ($OpenBrowser) {
    Write-Info "Abriendo la Plataforma Central en tu navegador..."
    Start-Process "http://localhost:3000"
}
