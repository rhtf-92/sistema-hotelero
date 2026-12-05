<div align="center">

# Sistema Hotelero Enterprise PMS

**Plataforma SaaS Multi-Empresa y Multi-Propiedad para Gestión Hotelera**

*Container-per-Company · Database-per-Hotel · IAM RBAC/ABAC · SUNAT UBL 2.1 · RENIEC / SUNAT · Concurrencia Atómica Redis*

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6.19-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-9.12-F69220?style=for-the-badge&logo=pnpm&logoColor=white)
![Tests](https://img.shields.io/badge/Jest-19_Suites_%7C_224_Tests-15C213?style=for-the-badge&logo=jest&logoColor=white)

</div>

---

## Tabla de Contenidos

1. [Resumen del Proyecto](#1-resumen-del-proyecto)
2. [Funcionalidades Principales](#2-funcionalidades-principales)
3. [Arquitectura del Sistema](#3-arquitectura-del-sistema)
4. [Estructura del Monorepo](#4-estructura-del-monorepo)
5. [Stack Tecnológico](#5-stack-tecnológico)
6. [Instalación y Puesta en Marcha](#6-instalación-y-puesta-en-marcha)
7. [URLs, Puertos y Acceso Inicial](#7-urls-puertos-y-acceso-inicial)
8. [Scripts Útiles y Testing](#8-scripts-útiles-y-testing)
9. [Seguridad y Buenas Prácticas](#9-seguridad-y-buenas-prácticas)
10. [Documentación Técnica](#10-documentación-técnica)

---

## 1. Resumen del Proyecto

**Sistema Hotelero Enterprise PMS** es una solución integral de gestión hotelera diseñada para holdings hoteleros, cadenas multi-sede y hoteles independientes en Perú y Latinoamérica. Construido sobre **Clean Architecture**, **Domain-Driven Design (DDD)** y una arquitectura SaaS de aislamiento físico estricto (**Container-per-Company** + **Database-per-Hotel**), combina operación hotelera en tiempo real, cumplimiento tributario SUNAT UBL 2.1, control financiero multi-moneda y gobierno granular de accesos.

---

## 2. Funcionalidades Principales

### Multi-Tenancy y Aislamiento Físico
- **Plano de Control Centralizado (`pms_global_control`):** Administra empresas matrices (holdings), sedes hoteleras, provisionamiento automático de contenedores PostgreSQL por empresa (`DockerProvisionerService`), usuarios globales y configuración dinámica de marca (`PlatformSettings`).
- **Contenedor Dedicado por Empresa (`pms_company_pg_<RUC>`):** Cada empresa opera sobre su propio motor PostgreSQL 16 con volumen persistente independiente (`Puertos 5440+`).
- **Base de Datos por Sede (`pms_tenant_<codigo>`):** Cada propiedad posee su propia base de datos aislada y pool dinámico de conexiones (`ConnectionManagerService`), con cadenas de conexión cifradas en reposo mediante **AES-256-GCM** (`CryptoService`).
- **Aislamiento de Sesión por Pestaña:** Sesión de consola central (`/admin/*`) en `localStorage` y sesiones independientes por sede (`/h/[hotelCode]/admin/*`) en `sessionStorage`.

### Gobernanza IAM & Seguridad (RBAC / ABAC)
- **Jerarquía de Acceso:** Soporte para `SUPERADMIN`, `GLOBAL_ADMIN`, `COMPANY_SUPERADMIN`, `COMPANY_ADMIN` y roles locales configurables por sede (`GERENTE`, `SUBGERENTE`, `RECEPCIONISTA`, `CAJERO`, `JEFE_HOUSEKEEPING`, `HOUSEKEEPING`, `MANTENIMIENTO`, `CONTADOR`, `AUDITOR`).
- **Matriz IAM Completa:** Administración de usuarios, roles, perfiles, permisos granulares por módulo y registro de auditoría.
- **Autogestión de Cuenta:** Menú estático en la barra lateral con gestión de perfil, cambio de contraseña autenticado y selector de apariencia (**Claro / Oscuro / Solar automático**).

### Front Desk, Reservas Walk-In, Gantt y Housekeeping
- **Mostrador Express y Matriz Gantt en Vivo:** Gestión visual de arribos, estadías activas, check-in, check-out y bloqueos atómicos anti-overbooking en Redis (`SET NX EX`, TTL de 15 min por defecto).
- **Validación de Identidad y Catálogo Mundial:**
  - Consulta en tiempo real de **DNI en RENIEC** y **RUC en SUNAT**, con formulario adaptativo para `DNI`, `RUC`, `Pasaporte` y `Carné de Extranjería`.
  - Selector buscable de **195 países ISO-3166-1 en español** con visualización automática de su **gentilicio / nacionalidad**.
- **Gestión Inteligente de Habitaciones y Tarifas:**
  - Filtro reactivo de habitaciones físicas disponibles según categoría y rango de fechas (`GET /api/v1/rooms/available`).
  - Detección automática de numeración por piso (`GET /api/v1/rooms/next-number`), categorías, temporadas y tarifas dinámicas.
  - Motor de **políticas de cancelación** con previsualización de penalidades según días previos al check-in y opción de condonación gerencial.
- **Housekeeping:** Control de estados operativos de habitación (`CLEAN`, `DIRTY`, `INSPECTED`, `MAINTENANCE`) y bitácora de mantenimiento.

### Cotización Tributaria, Folios, Caja Chica y SUNAT (Perú)
- **Cotización Automática en Vivo (Doble Modalidad):**
  - **Con IGV — Gravada (18% incluido):** Desglosa `Base Imponible = Total / 1.18` e `IGV = Total - Base Imponible` garantizando que la suma coincida exactamente con la tarifa por categoría.
  - **Sin IGV — Exonerada (0%):** Mantiene `Base Imponible = Tarifa por categoría` e `IGV = 0.00`, compatible con D.L. 919 (turistas extranjeros no domiciliados) y regímenes regionales exonerados (ej. Ley 27037 Amazonía).
- **Folios & Minibar POS:** Cargos de alojamiento, consumos, ajustes, pagos parciales o totales y soporte multi-moneda (`PEN`, `USD`, `EUR`) con sincronización de tipos de cambio SUNAT/SBS y adaptadores de pasarelas LatAm (**Mercado Pago**, **Culqi**, **Niubiz**).
- **Caja Chica & Turnos:** Soporte multi-caja registradora, apertura/cierre con arqueo multi-moneda y registro de movimientos manuales de ingreso/egreso.
- **Facturación Electrónica SUNAT UBL 2.1, SIRE RVIE y KPIs:** Emisión UBL 2.1, catálogo oficial **Ubigeo INEI Perú** y tablero analítico con ocupación histórica real, ADR y RevPAR.

### Portal Público, Concierge IA y Experiencia Visual
- **Motor Público por Sede (`/h/[hotelCode]`):** Portal de reservas públicas con temporizador de retención (`HoldTimer`), checkout y consulta de reserva (`/check-reservation`).
- **Ecosistema IA:** Asistente conversacional (`AiModule`) con memoria en Redis e integración preparada para canales tipo WhatsApp.
- **Diseño Hotelero Adaptativo:** Identidad visual moderna y personalizable desde base de datos (`PlatformSettings`) compatible con modos **Claro**, **Oscuro** y **Solar**.

---

## 3. Arquitectura del Sistema

```mermaid
flowchart TD
    Client["Plataforma Web Next.js 15 (Puerto 3000)"] --> API["Backend Core NestJS 10 (Puerto 3001)"]
    API --> TRM["TenantResolverMiddleware"]

    subgraph ControlPlane ["Plano de Control Centralizado (Puerto 5433)"]
        CP_DB[("pms_global_control - PostgreSQL 16")]
        CP_Entities["Empresas, Sedes, IAM, Monedas ISO 4217, Ubigeo INEI, PlatformSettings"]
        CP_DB --- CP_Entities
    end

    subgraph Caching ["Caché, Concurrencia y Colas (Puerto 6379)"]
        RedisNode[("Redis 7 Alpine")]
        R_Locks["Locks Atómicos Anti-Overbooking (SET NX EX)"]
        R_Config["Caché Tenant y BullMQ"]
        R_AI["Memoria Conversacional IA"]
        RedisNode --- R_Locks
        RedisNode --- R_Config
        RedisNode --- R_AI
    end

    TRM --> R_Config
    R_Config -. Fallback .-> CP_DB
    TRM --> DCM["ConnectionManagerService (Pool Dinámico)"]
    DCM --> Crypto["CryptoService (AES-256-GCM)"]

    subgraph DataPlane ["Contenedores Dedicados por Empresa (Puertos 5440+)"]
        CompanyPG["pms_company_pg_<RUC> (PostgreSQL 16)"]
        HotelDB1[("pms_tenant_<sede_1>")]
        HotelDB2[("pms_tenant_<sede_2>")]
        CompanyPG --- HotelDB1
        CompanyPG --- HotelDB2
    end

    DCM --> CompanyPG
```

---

## 4. Estructura del Monorepo

```text
sistema_hotelero/
├── apps/
│   ├── backend/                     # API REST NestJS 10 (/api/v1) y Swagger (/docs)
│   │   └── src/
│   │       ├── core/                # Config, decorators, filters, guards, interceptors, AES-256-GCM
│   │       └── modules/
│   │           ├── ai/              # Concierge IA, base de conocimiento y adaptador WhatsApp
│   │           ├── auth/            # Autenticación JWT, perfil de cuenta y cambio de clave
│   │           ├── bookings/        # Reservas, Gantt, folios, pagos y locks atómicos Redis
│   │           ├── currencies/      # Monedas ISO 4217 y tipos de cambio SUNAT/SBS
│   │           ├── hotels/          # Provisionamiento Docker por empresa y sedes
│   │           ├── housekeeping/    # Estado de habitaciones y mantenimiento
│   │           ├── iam/             # Usuarios, roles, perfiles, permisos y auditoría
│   │           ├── payments/        # Adaptadores Mercado Pago, Culqi y Niubiz
│   │           ├── platform-settings/ # Configuración global de marca y plataforma
│   │           ├── reports/         # KPIs en vivo, ocupación histórica y turnos de caja
│   │           ├── rooms/           # Categorías, disponibilidad, temporadas y pricing IGV
│   │           ├── sunat/           # Consulta DNI/RUC, Ubigeo INEI y generador UBL 2.1
│   │           ├── tenancy/         # Resolución dinámica de tenant y pool PostgreSQL
│   │           └── tenant-users/    # Personal operativo y RBAC por sede
│   └── frontend/                    # Plataforma SaaS Next.js 15 (App Router + React 19)
│       └── src/
│           ├── app/                 # Consola central (/admin/*), portal público y paneles (/h/[hotelCode])
│           ├── components/          # Layouts, modales operativos, IAM, monedas, UI y Gantt
│           ├── hooks/               # Sesión activa y sincronización de tema solar/claro/oscuro
│           ├── lib/                 # Cliente HTTP, RBAC, catálogos de países/gentilicios y utilidades
│           └── stores/              # Stores Zustand (auth, booking, platform-settings, tenant)
├── packages/
│   └── database/                    # Esquemas Prisma duales (control + tenant), seeds y migrador
├── docker/                          # Scripts de inicialización PostgreSQL para Docker
├── docs/                            # Planes técnicos y especificaciones maestras
├── scripts/                         # Pruebas de carga y concurrencia k6
├── docker-compose.yml               # Orquestación local PostgreSQL 16 + Redis 7
├── start-all.ps1 / start-all.bat    # Inicializador integral (Docker + Backend + Frontend)
└── stop-all.ps1 / stop-all.bat      # Apagado controlado (opcional -KeepDocker)
```

---

## 5. Stack Tecnológico

| Capa | Tecnologías | Propósito |
| :--- | :--- | :--- |
| **Monorepo** | `pnpm 9.12` Workspaces, `TypeScript 5.9` | Gestión unificada de `packages/database`, `apps/backend` y `apps/frontend` |
| **Backend Core** | `NestJS 10`, `Express`, `Swagger`, `BullMQ`, `class-validator` | API REST modular (`/api/v1`), colas asíncronas y documentación OpenAPI |
| **Frontend Web** | `Next.js 15`, `React 19`, `Tailwind CSS 3.4`, `Zustand 5`, `Recharts 3`, `React Hook Form`, `Zod` | Consola central multi-empresa, paneles aislados por sede y motor de reservas |
| **Persistencia** | `PostgreSQL 16 Alpine`, `Prisma ORM 6.19` (Dual Clients) | Control Plane (`5433`) + Contenedores dedicados por empresa (`5440+`) |
| **Caché & Concurrencia** | `Redis 7 Alpine`, `ioredis 5` | Locks anti-overbooking (`SET NX EX`), caché tenant y colas BullMQ |
| **Integraciones Perú** | `SUNAT UBL 2.1`, `RENIEC / SUNAT APIs`, `Ubigeo INEI` | Validación documental en vivo, emisión electrónica y cumplimiento tributario |
| **Calidad & Carga** | `Jest 29`, `Supertest`, `k6` | 19 suites (224 tests) y pruebas de concurrencia anti-overbooking |

---

## 6. Instalación y Puesta en Marcha

### Requisitos Previos
- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9.0.0`
- **Docker Desktop** (en ejecución para PostgreSQL 16, Redis 7 y contenedores por empresa)

### 1. Clonar el repositorio
```powershell
git clone https://github.com/rhtf-92/sistema-hotelero.git
cd sistema-hotelero
```

### 2. Configurar variables de entorno
Copia las tres plantillas incluidas en el repositorio y ajusta tus claves locales antes de iniciar:

```powershell
Copy-Item .env.example .env
Copy-Item packages\database\.env.example packages\database\.env
Copy-Item apps\frontend\.env.example apps\frontend\.env
```

> Nunca subas archivos `.env` reales al repositorio. `.gitignore` ya excluye `.env`, `.env.*`, certificados y cachés locales preservando únicamente los archivos `.env.example`.

### 3. Instalar dependencias y compilar todo el monorepo
```powershell
pnpm install
pnpm build:all
```

### 4. Iniciar infraestructura, backend y frontend

```powershell
# Modo producción compilada (recomendado)
.\start-all.ps1 -Mode prod

# Modo desarrollo con hot-reload
.\start-all.ps1 -Mode dev

# Omitir arranque Docker si los contenedores ya están arriba y no abrir navegador
.\start-all.ps1 -Mode prod -SkipDocker -OpenBrowser:$false
```

### 5. Detener servicios limpiamente
```powershell
# Detiene Backend, Frontend y Docker Compose
.\stop-all.ps1

# Detiene solo Backend y Frontend conservando los contenedores Docker activos
.\stop-all.ps1 -KeepDocker
```

---

## 7. URLs, Puertos y Acceso Inicial

| Servicio | URL / Dirección | Descripción |
| :--- | :--- | :--- |
| **Plataforma Web (Frontend)** | `http://localhost:3000` | Aplicación SaaS unificada (consola central y sedes) |
| **Consola Central de Administración** | `http://localhost:3000/login` | Acceso global multi-empresa y gestión SaaS |
| **Portal Público de Sede** | `http://localhost:3000/h/<CODIGO>` | Motor público de reservas y verificación de estadía |
| **Panel Administrativo de Sede** | `http://localhost:3000/h/<CODIGO>/login` | Sesión aislada por pestaña para personal de hotel |
| **Backend API Core** | `http://localhost:3001/api/v1` | Endpoints REST v1 protegidos con JWT + Tenant Guard |
| **Documentación Swagger OpenAPI** | `http://localhost:3001/docs` | Especificación interactiva de endpoints |
| **PostgreSQL Control Plane** | `localhost:5433` | Base `pms_global_control` |
| **PostgreSQL por Empresa** | `localhost:5440+` | Contenedores `pms_company_pg_<RUC>` (`pms_tenant_<sede>`) |
| **Redis 7** | `localhost:6379` | Locks distribuidos, caché de configuración y BullMQ |

> **Credencial seed inicial de desarrollo (Consola Central):** `admin@hotel-pms.com` / `SuperAdmin2026!` *(cambiar inmediatamente en entornos productivos).*

---

## 8. Scripts Útiles y Testing

| Comando | Descripción |
| :--- | :--- |
| `pnpm dev` | Inicia backend y frontend en modo watch en paralelo |
| `pnpm build:all` | Genera clientes Prisma y compila `database`, `backend` y `frontend` |
| `pnpm --filter @hotel-pms/database run prisma:validate` | Valida `schema.control.prisma` y `schema.tenant.prisma` |
| `pnpm db:migrate:all` | Aplica sincronización de esquema en bases control y tenant |
| `pnpm db:seed` | Ejecuta el seed inicial del plano de control |
| `pnpm --filter @hotel-pms/backend exec tsc --noEmit --noUnusedLocals` | Verificación estricta de tipos y variables sin uso en backend |
| `pnpm --filter @hotel-pms/frontend exec tsc --noEmit --noUnusedLocals` | Verificación estricta de tipos y variables sin uso en frontend |
| `pnpm --filter @hotel-pms/backend run test` | Ejecuta las **19 suites / 224 pruebas** Jest en secuencia (`--runInBand`) |

### Prueba de concurrencia anti-overbooking (k6)
```powershell
k6 run -e HOTEL_ID=<CODIGO_SEDE> -e ROOM_ID=<UUID_HABITACION> scripts/k6-overbooking-test.js
```

---

## 9. Seguridad y Buenas Prácticas

- **Llaves criptográficas:** Reemplaza `TENANT_CREDENTIALS_ENCRYPTION_KEY` (hexadecimal de 64 caracteres / 32 bytes para AES-256-GCM), `JWT_SECRET`, `JWT_REFRESH_SECRET` y contraseñas de PostgreSQL/Redis antes de desplegar fuera de desarrollo.
- **Certificados SUNAT:** Coloca tu certificado digital `.pfx` / `.p12` fuera del historial Git (ruta configurable en `SUNAT_CERTIFICATE_PATH`).
- **Tokens externos:** Configura `CONSULTA_DOCUMENTOS_TOKEN` y claves de pasarelas en `.env` para habilitar consultas RENIEC/SUNAT y cobros reales.

---

## 10. Documentación Técnica

- [Plan Maestro de Arquitectura Backend y Base de Datos](docs/master-backend-database-implementation-plan.md)
- [Plan Maestro de Implementación Frontend](docs/master-frontend-implementation-plan.md)
- [Especificación Maestra del Sistema](docs/master-prompt.md)
- [Plantilla de Entorno Raíz](.env.example) · [Plantilla Database](packages/database/.env.example) · [Plantilla Frontend](apps/frontend/.env.example)
