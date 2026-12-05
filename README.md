# IncaHotels Enterprise PMS — Arquitectura SaaS Unificada Multi-Empresa
### Container-per-Company · Database-per-Hotel · IAM Empresarial · Multi-Moneda SUNAT · Facturación UBL 2.1

Bienvenido a la documentación técnica oficial del **Sistema Integral de Gestión Hotelera Multi-Propiedad y Multi-Empresa (IncaHotels Enterprise PMS)**. Este proyecto implementa una arquitectura SaaS unificada de nivel empresarial para holdings y hoteles independientes en Perú y Latinoamérica, basada en **Clean Architecture**, **Domain-Driven Design (DDD)** y aislamiento físico de datos (**Container-per-Company** + **Database-per-Hotel**).

---

## 1. Arquitectura de Datos y Aislamiento

```mermaid
flowchart TD
    Client(["Plataforma SaaS Unificada (Puerto 3000)"]) --> Gateway["NestJS API Core (Puerto 3001)"]
    Gateway --> TRM["TenantResolverMiddleware"]

    subgraph ControlPlane ["Plano de Control Centralizado (Puerto 5433)"]
        CP_DB[("pms_global_control (PostgreSQL 16)")]
        CP_Entities["Empresas, Sedes, IAM, CompanyUsers, Monedas ISO 4217, Ubigeo INEI"]
        CP_DB --- CP_Entities
    end

    subgraph Caching ["Capa de Caché y Concurrencia"]
        RedisNode[("Redis 7 (Puerto 6379)")]
        R_Locks["Bloqueos Atómicos Anti-Overbooking (SET NX EX)"]
        R_Config["Caché de Configuración Tenant"]
        R_AI["Memoria Conversacional IA"]
        RedisNode --- R_Locks
        RedisNode --- R_Config
        RedisNode --- R_AI
    end

    TRM --> R_Config
    R_Config -. Fallback .-> CP_DB
    TRM --> DCM["ConnectionManagerService (Dynamic Pool)"]
    DCM --> Crypto["CryptoService (AES-256-GCM)"]

    subgraph DataPlane ["Contenedores Dedicados por Empresa (Puertos 5440+)"]
        CompanyPG["pms_company_pg_<RUC> (PostgreSQL 16)"]
        HotelDB1[("pms_tenant_<codigo_sede_1>")]
        HotelDB2[("pms_tenant_<codigo_sede_2>")]
        CompanyPG --- HotelDB1
        CompanyPG --- HotelDB2
    end

    DCM --> CompanyPG
```

1. **Plano de Control (`pms_global_control` en `localhost:5433`)**:
   - Administra holdings/empresas, sedes hoteleras, usuarios globales (`SUPERADMIN`), administradores independientes de empresa (`COMPANY_SUPERADMIN`), catálogo de monedas ISO 4217 con sincronización oficial SUNAT/SBS y catálogo oficial Ubigeo Perú INEI (25 departamentos, 196 provincias, 1,890 distritos).
2. **Contenedor Dedicado por Empresa (`pms_company_pg_<RUC>` en `localhost:5440+`)**:
   - Cada empresa matriz obtiene su propio contenedor PostgreSQL 16 Alpine y volumen persistente `pms_company_vol_<RUC>`.
   - Cada sede hotelera de la empresa vive en su propia base de datos aislada `pms_tenant_<codigo>` dentro del contenedor de su empresa.
3. **Aislamiento de Sesión por Pestaña**:
   - **Control Plane HQ (`/admin/*`)**: sesión global en `localStorage`.
   - **Panel Independiente de Sede (`/h/[hotelCode]/login` y `/h/[hotelCode]/admin/*`)**: sesión aislada en `sessionStorage` por pestaña para `COMPANY_SUPERADMIN` y personal local de sede (`GERENTE`, `RECEPCIONISTA`, `HOUSEKEEPING`, `AUDITOR`).

---

## 2. Stack Tecnológico

| Capa | Tecnologías | Propósito |
| :--- | :--- | :--- |
| **Monorepo** | pnpm Workspaces, TypeScript 5.9 | Paquetes compartidos (`packages/database`, `apps/backend`, `apps/frontend`) |
| **Backend Core** | NestJS 10, Express, Swagger / OpenAPI | API REST v1 en puerto `3001` (`/docs`) |
| **Plataforma Web** | Next.js 15 (App Router), React 19, Tailwind CSS | Plataforma SaaS Unificada en puerto `3000` con Modo Claro/Oscuro solar en tiempo real |
| **Bases de Datos** | PostgreSQL 16 Alpine, Prisma ORM (Dual Clients) | Control Plane (`5433`) + Contenedores Dedicados (`5440+`) |
| **Caché & Locks** | Redis 7 Alpine, ioredis | Bloqueos atómicos anti-overbooking y sesiones de IA (`6379`) |
| **Integraciones PE** | SUNAT UBL 2.1, Consulta RUC SUNAT, TC SUNAT/SBS, Ubigeo INEI, GPS Reverse Geocoding | Cumplimiento fiscal y onboarding automatizado |

---

## 3. Guía de Inicio Rápido (Quickstart)

### Requisitos Previos
- **Node.js**: v20.x o superior
- **pnpm**: v9.x o superior
- **Docker Desktop**: Para PostgreSQL 16, Contenedores por Empresa y Redis 7

### 1. Instalar dependencias y compilar el monorepo
```powershell
pnpm install
pnpm build:all
```

### 2. Inicializar todo el ecosistema (Comando Maestro)
```powershell
# Producción (compilado, recomendado):
.\start-all.ps1 -Mode prod

# Desarrollo (hot-reload):
.\start-all.ps1 -Mode dev
```

Servicios activos:
- **Plataforma SaaS Unificada + Paneles Hoteleros**: `http://localhost:3000`
  - Control Plane HQ: `http://localhost:3000/login` (`admin@hotel-pms.com` / `SuperAdmin2026!`)
  - Portal Público de Sede: `http://localhost:3000/h/<CODIGO>`
  - Panel Administrativo de Sede (aislado por pestaña): `http://localhost:3000/h/<CODIGO>/login`
- **Backend API Core & Swagger OpenAPI**: `http://localhost:3001/docs`
- **PostgreSQL 16 Control Plane**: `localhost:5433` (`pms_global_control`)
- **Contenedores Dedicados por Empresa**: `localhost:5440+` (`pms_company_pg_<RUC>`)
- **Redis 7**: `localhost:6379`

### 3. Detener servicios limpiamente
```powershell
.\stop-all.ps1
# O conservando los contenedores Docker activos:
.\stop-all.ps1 -KeepDocker
```

### 4. Pruebas automatizadas y carga
```powershell
# Suite unitaria y E2E de Backend (Jest):
pnpm --filter @hotel-pms/backend run test

# Prueba de concurrencia anti-overbooking (k6):
k6 run -e HOTEL_ID=<CODIGO_SEDE> -e ROOM_ID=<ID_HABITACION> scripts/k6-overbooking-test.js
```
