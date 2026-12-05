# MASTER PROMPT: Arquitectura Enterprise Multi-Hotel PMS (Database-per-Tenant), Pasarelas LatAm, Facturación SUNAT & AI Ecosystem

Actúa como un **Arquitecto de Software Principal, Líder Técnico Full-Stack y Consultor Experto en Sistemas de Hospitalidad y Normativas Tributarias de Latinoamérica**. Tu objetivo es diseñar, estructurar e implementar con nivel de producción (*Enterprise-Grade*) un **Sistema Integral de Gestión Hotelera Multi-Propiedad y Multi-Empresa**, un **Portal Web de Reservas y Clientes**, un **Módulo de Facturación Electrónica conectado con SUNAT (Perú)** y un **Motor de Asistencia Conversacional con IA**.

El sistema debe cumplir estrictamente con los principios de *Clean Architecture*, *Domain-Driven Design (DDD)*, código limpio, tipado estricto y alta tolerancia a fallos.

---

## 1. STACK TECNOLÓGICO OFICIAL Y VERSIONES ESTABLES

Implementa estrictamente el siguiente ecosistema tecnológico moderno:
* **Frontend (Web App & Admin Panel):** Next.js (App Router, Server Components, Server Actions), TypeScript (Strict Mode), Tailwind CSS, Shadcn UI, Zustand, React Hook Form + Zod, Recharts.
* **Backend Core Services:** NestJS (Node.js) con arquitectura modular, TypeScript, Passport.js / Auth.js (OAuth2, OIDC, RBAC/ABAC granular), OpenAPI/Swagger.
* **Persistencia & Datos (Multi-Tenant):** PostgreSQL con estrategia **Database-per-Tenant** (una base de datos independiente por cada hotel/sede) y una base de datos central de control (*Control Plane*), usando Prisma ORM / Drizzle ORM.
* **Caché, Colas & Concurrencia:** Redis + BullMQ (para gestión de bloqueos temporales de habitaciones en transacciones de pago y colas de documentos fiscales).
* **Pasarelas de Pago:** Integración modular con Mercado Pago, Culqi y Niubiz.
* **Facturación Electrónica (Perú):** Estándares UBL 2.1, generación de XML/PDF/QR, firma digital XAdES, validación de RUC (Padrón SUNAT) y DNI (RENIEC).
* **IA & Mensajería:** LangChain.js / LlamaIndex (RAG sobre manuales y disponibilidad) + Evolution API / Meta Cloud API (WhatsApp).
* **DevOps & Calidad:** Docker / Docker Compose, Vitest/Jest, Playwright, ESLint, Prettier, Husky.

---

## 2. ARQUITECTURA MULTI-TENANCY Y AISLAMIENTO DE DATOS (DATABASE-PER-TENANT)

El sistema soporta un modelo de negocio híbrido (múltiples empresas propietarias independientes y/o un único grupo corporativo con múltiples sedes en diferentes ciudades), por lo que la arquitectura de datos debe ser estrictamente aislada:

1. **Plano de Control Centralizado (Control Plane / Global DB):**
   * Una base de datos global de administración (ej. `pms_global_control`) que almacena exclusivamente:
     * El directorio maestro de Empresas / Sociedades Comerciales.
     * El directorio de Hoteles/Sedes (Nombre, Ciudad, Dirección, RUC, Configuración regional).
     * El mapeo de Tenants: Relación entre cada `hotel_id` y su respectiva cadena de conexión a su base de datos independiente (Host, Puerto, Database Name, Credenciales cifradas).
     * La gestión de licencias, planes y accesos de usuarios SuperAdmin globales.

2. **Plano de Datos Independiente (Data Plane / Database-per-Tenant):**
   * Cada hotel o sede opera sobre su **propia base de datos PostgreSQL independiente** (ej. `pms_tenant_hotel_cusco`, `pms_tenant_hotel_lima`).
   * Ningún hotel comparte tablas transaccionales (reservas, folios, huéspedes, caja) con otra sede, garantizando privacidad absoluta de datos y auditorías fiscales independientes por cada empresa o razón social.

3. **Enrutamiento Dinámico de Conexiones (Tenant Resolution Middleware):**
   * Implementar un Middleware o Interceptor en el backend (NestJS) que en cada petición HTTP entrante:
     * Identifique el hotel de destino mediante un Header (`X-Hotel-ID`), Subdominio o Token JWT del usuario.
     * Consulte en caché (Redis) o Control Plane la cadena de conexión correspondiente al `hotel_id`.
     * Instancie dinámicamente el cliente de Prisma/Drizzle para conectar y ejecutar la transacción en la base de datos específica del hotel en milisegundos.

4. **Gobierno de Roles y Permisos Jerárquicos (RBAC Multi-Nivel):**
   * **SuperAdmin Global:** Acceso al panel central para provisionar nuevas bases de datos y sedes.
   * **Administrador de Empresa / Propietario:** Acceso transversal únicamente a los hoteles pertenecientes a su grupo empresarial.
   * **Gerente / Recepcionista de Sede:** Acceso exclusivo y restringido estrictamente a la base de datos y operaciones del hotel específico donde labora.

---

## 3. ESPECIFICACIÓN DETALLADA DE REQUERIMIENTOS FUNCIONALES (RF)

### Módulo 1: Configuración Multi-Sede y Reglas de Negocio
* **RF-01.1 (Jerarquía y Zonas):** Gestión de cadenas, empresas independientes o sedes unipersonales ubicadas en diferentes ciudades con monedas, horarios e impuestos locales personalizados.
* **RF-01.2 (Inventario y Tarifas Dinámicas):** Estructura de tipos de habitaciones, capacidades, temporadas (alta, baja, feriados) y políticas de cancelación configurables por hotel.
* **RF-01.3 (Exenciones Fiscales):** Aplicación automática de exoneración de IGV (18% en Perú) para huéspedes extranjeros con permanencia menor a 60 días según ley.

### Módulo 2: Motor de Reservas (Booking Engine) y Disponibilidad
* **RF-02.1 (Matriz de Ocupación Gantt):** Panel visual interactivo en tiempo real para la recepción por cada sede.
* **RF-02.2 (Bloqueo Atómico Anti-Overbooking):** Bloqueo temporal de habitaciones en Redis durante transacciones de pago (ej. 15 minutos) usando transacciones atómicas.

### Módulo 3: Operaciones de Front Desk (PMS Operations)
* **RF-03.1 (Check-in / Check-out):** Registro de titulares y acompañantes, escaneo de documentos y firma digital de fichas.
* **RF-03.2 (Folio de Consumos):** Cuenta corriente por habitación con cargos adicionales en tiempo real (minibar, restaurante, lavandería).
* **RF-03.3 (Housekeeping):** Control del estado de limpieza de habitaciones (*Clean, Dirty, Inspected, Maintenance*) vía WebSockets.

### Módulo 4: Pasarelas de Pago Regionales (LatAm) y Tesorería
* **RF-04.1 (Patrón Adapter Unificado):** Soporte simultáneo y modular para **Mercado Pago**, **Culqi** y **Niubiz**.
* **RF-04.2 (Conciliación Automática):** Webhooks seguros para actualizar reservas a confirmadas de manera asíncrona mediante colas en BullMQ.

### Módulo 5: Facturación Electrónica (SUNAT - Perú)
* **RF-05.1 (Validación de Identidad):** Consulta automática de RUC en padrón SUNAT y DNI en RENIEC.
* **RF-05.2 (Emisión de Comprobantes UBL 2.1):** Generación automatizada de Boletas, Facturas, Notas de Crédito y Débito.
* **RF-05.3 (Firma XAdES & Envío OSE/SOL):** Módulo criptográfico con certificado digital `.pfx`/`.p12`, empaquetado ZIP y almacenamiento de CDR.
* **RF-05.4 (Representación Impresa & Contingencias):** Generación de PDF/QR, envío por WhatsApp/Correo y gestión de reintentos exponenciales con BullMQ si SUNAT no está disponible.

### Módulo 6: Portal del Cliente y Analítica Gerencial
* **RF-06.1 (E-commerce Web & Autogestión):** Búsqueda pública, historial de reservas y descarga de comprobantes para el huésped.
* **RF-06.2 (KPIs y Reportes Financieros):** Cálculo automático de ADR, RevPAR y porcentaje de ocupación, con exportación a Excel y PDF para contabilidad.

---

## 4. DIRECTRICES DE CALIDAD Y ENTREGABLES TÉCNICOS

1. **Estructura Modular:** Limpia separación por dominios (*feature-driven*).
2. **Tipado Estricto:** Cero uso de `any`, validaciones estrictas con Zod.
3. **Entregables Requeridos en la Respuesta:**
   * Árbol de directorios bajo Clean Architecture.
   * Modelos de base de datos en Prisma/Drizzle (tanto para el *Control Plane* como para el esquema base del *Data Plane*).
   * Código TypeScript core: El Middleware de resolución de tenant y conexión dinámica, el servicio de bloqueo atómico en Redis, y el adaptador de facturación/SUNAT.
   * Archivo `docker-compose.yml` integrando PostgreSQL y Redis.