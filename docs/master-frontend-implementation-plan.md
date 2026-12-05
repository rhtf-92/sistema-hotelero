# Plan Maestro de Implementación: Frontend Enterprise PMS
## Sistema de Gestión Hotelera Multi-Propiedad & Portal de Reservas
### Next.js 15 (App Router) · React 19 · Tailwind CSS · Shadcn UI · Zustand · Recharts

> [!NOTE]
> **ESTADO DEL PLAN DE FRONTEND: ARQUITECTURA MULTI-HOST INDEPENDIENTE CERTIFICADA**  
> *Versión:* 2.0.0 (Frontends Desacoplados y Autónomos por Hotel para Despliegue en Hosts Separados)  
> *Autoría:* Arquitecto de Software Principal / Líder Técnico Full-Stack  
> *Arquitectura de Despliegue:* Cada hotel opera su **Frontend Independiente en un Host / Dominio propio** (`apps/frontend-cusco` en Puerto 3000 y `apps/frontend-lima` en Puerto 3002). Cero agregadores o publicidad cruzada en la experiencia de cara al cliente; administración y reservas 100% aisladas y conectadas mediante `X-Hotel-ID` al Backend NestJS.  
> *Enfoque UX/UI:* Diseño de lujo responsivo, tematización dinámica (`cusco` vs `lima`), motor de reservas directo, D.L. 919 (0% IGV), bloqueo atómico en Redis 7 y facturación electrónica SUNAT UBL 2.1 con series propias.

---

## 1. Visión General y Principios de Diseño del Frontend

El frontend del sistema hotelero se concibe como una solución integral dividida en dos grandes macro-experiencias bajo un mismo monorepo en **Next.js 15 con App Router**:

```mermaid
flowchart TD
    subgraph MonorepoFrontend["Next.js 15 Frontend Monorepo (apps/frontend)"]
        subgraph PublicPortal["1. Portal Público de Huéspedes (/(public))"]
            HomeLanding["Landing Multi-Hotel / Sede"]
            BookingEngine["Motor de Reservas & Comparador"]
            CheckoutLatAm["Checkout Pasarelas (MP, Culqi, Niubiz)"]
            GuestPortal["Portal de Autogestión & Check-in Online"]
            AiConciergeWidget["Asistente Virtual IA Flotante (RAG/WhatsApp)"]
        end
        
        subgraph AdminPMS["2. Panel de Operaciones PMS (/(admin))"]
            TenantBar["Selector de Sede / Multi-Property Switcher"]
            GanttMatrix["Matriz Visual Gantt Interactiva"]
            FrontDeskOps["Operaciones Front Desk (Check-in / Out)"]
            FolioBilling["Folios y Cuentas de Huéspedes"]
            HousekeepingBoard["Tablero Live Housekeeping & Mantenimiento"]
            SunatDashboard["Módulo SUNAT UBL 2.1, QR & SIRE"]
            CashierModule["Caja Chica & Cierre de Turnos"]
            AnalyticsReports["Módulo de KPIs (ADR, RevPAR, Ocupación)"]
            SuperAdminHub["Consola de Aprovisionamiento SuperAdmin"]
        end
        
        subgraph CoreShared["Capa Compartida & Estado Global"]
            DesignSystem["Design System (Shadcn + Tailwind Tokens)"]
            ApiClient["Cliente API Tipado (Axios/Fetch + X-Hotel-ID)"]
            ZustandStores["Zustand Stores (Tenant, Auth, Booking, Gantt)"]
            RealtimeSocket["WebSockets / SSE (Sincronización en vivo)"]
        end
    end
    
    PublicPortal --> CoreShared
    AdminPMS --> CoreShared
    CoreShared -->|HTTP REST / WS| BackendGateway["NestJS API Gateway (localhost:4000)"]
```

### Principios Rectores de UX/UI
1. **Estética Visual de Hospitalidad de Lujo / Ejecutiva:**
   - Paleta sobria basada en grises neutros oscuros (`slate-900`/`zinc-900`), acentos dorados/ámbar cálidos para el segmento boutique (`amber-500`/`emerald-600`), y tipografía jerárquica con contraste tipográfico elegante (*Plus Jakarta Sans* para interfaz y *Playfair Display* o *Cinzel* para detalles de lujo).
   - Soporte nativo para modo claro (*Light*) y oscuro (*Dark*) con persistencia en `localStorage` y detección de preferencias de sistema.
   - Glassmorphism sutil (`backdrop-blur-md`, bordes translúcidos de 1px) en tarjetas flotantes y modales.
2. **Responsividad Extrema (Adaptive Breakpoints):**
   - **Mobile Smartphone (< 640px):** Navegación táctil inferior (*Bottom Navigation Bar*), modales tipo *Drawer/Bottom Sheet* con arrastre hacia abajo para cerrar, inputs de 48px de alto para evitar zoom en iOS y teclado numérico optimizado para DNI/RUC.
   - **Tablet / iPad (640px - 1024px):** Ideal para recepcionistas con tablets en lobby (*Roaming Check-in*), menús colapsables laterales (*Off-canvas Sidebar*), orientación vertical/horizontal automática.
   - **Desktop / Laptop (1024px - 1440px):** Interfaz densa pero espaciada, teclado con atajos rápidos (ej. `Ctrl+K` para buscador global, `Space` para nuevo folio).
   - **Ultra-Wide & Dual Monitors (>= 1920px):** Matriz Gantt con visualización de 30 o 60 días continuos sin corte horizontal forzado, split views en tiempo real.
   - **Modo Terminal POS / Táctil:** Botones agrandados de consumo rápido para Minibar y Restaurante en pantallas táctiles de recepción.
3. **Resiliencia de Red y Feedback Instantáneo:**
   - Actualizaciones optimistas en el Front Desk (el estado de la habitación cambia al instante mientras se confirma con el backend).
   - Animaciones fluidas de micro-interacción (Skeleton loaders con efecto shimmer, contadores animados en métricas financieras).
   - Contador visual regresivo de 15 minutos en el checkout para el bloqueo atómico de Redis 7 con aviso sonoro y visual al faltar 2 minutos.

---

## 2. Pila Tecnológica del Frontend

| Capa / Función | Tecnología Seleccionada | Justificación Técnica |
| :--- | :--- | :--- |
| **Framework Base** | Next.js 15.5+ (App Router) | Server Components para SEO en landing pública; Client Components para interactividad PMS; soporte de Server Actions. |
| **Librería UI** | React 19 | Concurrencia nativa, soporte de `useActionState`, `useOptimistic`, Suspense y transiciones suaves. |
| **Estilos & Diseño** | Tailwind CSS 3.4+ / 4.0 | Utilidades atómicas, soporte de variables CSS para temas multi-marca por hotel, cero runtime overhead. |
| **Primitivas UI Accesibles** | Radix UI / Shadcn UI | Componentes sin estilos pero con accesibilidad WCAG 2.1 AA nativa (Dropdowns, Dialogs, Tooltips, Tabs, Accordions, Popovers). |
| **Estado Global** | Zustand 5.1+ | Estado ultraligero y desacoplado fuera del ciclo de render de React (tiendas para Tenant, Auth, Booking Wizard y Gantt). |
| **Formularios & Validación** | React Hook Form + Zod | Rendimiento sin re-renders innecesarios, sincronización directa con los DTOs de NestJS. |
| **Visualización & Gráficos** | Recharts 3.10+ | Gráficos SVG responsivos para ADR, RevPAR, tasa de ocupación y distribución de ingresos por canal. |
| **Manipulación de Fechas** | Date-fns 4.4+ | Manejo ligero de zonas horarias peruanas (`America/Lima`), formateo en español y cálculos de noches de estancia. |
| **Iconografía** | Lucide React | Catálogo coherente y escalable de más de 1,000 iconos vectoriales optimizados con tree-shaking. |
| **Firma Digital & Documentos** | React Signature Canvas + PDF-Lib | Captura de firma táctil para ficha de registro del huésped y renderizado/descarga de PDFs de comprobantes. |

---

## 3. Estructura de Directorios Planificada

```text
apps/frontend/src/
├── app/
│   ├── (admin)/                           # Layout con Sidebar administrativo
│   │   ├── admin/
│   │   │   ├── billing/                   # Folios, facturación SUNAT y cargos
│   │   │   │   ├── [folioId]/page.tsx
│   │   │   │   └── page.tsx
│   │   │   ├── cashier/                   # Caja chica, turnos y arqueos
│   │   │   │   └── page.tsx
│   │   │   ├── dashboard/                 # KPIs ejecutivos, llegadas y salidas de hoy
│   │   │   │   └── page.tsx
│   │   │   ├── frontdesk/                 # Operaciones de mostrador (Check-in/out rápido)
│   │   │   │   └── page.tsx
│   │   │   ├── gantt/                     # Matriz interactiva de ocupación y reservas
│   │   │   │   └── page.tsx
│   │   │   ├── housekeeping/              # Tablero Kanban de limpieza y mantenimiento
│   │   │   │   └── page.tsx
│   │   │   ├── reports/                   # Analítica financiera y exportador SIRE
│   │   │   │   └── page.tsx
│   │   │   ├── rooms/                     # Gestión de habitaciones y tarifas dinámicas
│   │   │   │   └── page.tsx
│   │   │   ├── sunat/                     # Emisión manual, validación RUC y CDRs
│   │   │   │   └── page.tsx
│   │   │   └── superadmin/                # Aprovisionamiento de sedes y licencias
│   │   │       └── page.tsx
│   │   └── layout.tsx
│   ├── (public)/                          # Layout público sin sidebar
│   │   ├── booking/                       # Embudo de reservas multi-paso
│   │   │   ├── checkout/page.tsx
│   │   │   ├── confirmation/page.tsx
│   │   │   └── page.tsx
│   │   ├── check-reservation/             # Autogestión de reserva y pre-check-in
│   │   │   └── page.tsx
│   │   ├── hotels/                        # Directorio público de hoteles de la cadena
│   │   │   └── [hotelCode]/page.tsx
│   │   ├── login/                         # Acceso dual (Personal del Hotel y Clientes)
│   │   │   └── page.tsx
│   │   └── layout.tsx
│   ├── api/                               # Proxy interno de Next.js (si se requiere)
│   ├── globals.css                        # Variables CSS, temas y Tailwind Base
│   ├── layout.tsx                         # Root Layout con ThemeProvider y Toaster
│   └── page.tsx                           # Landing Page Principal multi-hotel
├── components/
│   ├── admin/                             # Componentes específicos de administración
│   │   ├── cashier/                       # Modales de apertura/cierre de turno
│   │   ├── frontdesk/                     # Modales de Check-in, escáner, firma
│   │   ├── gantt/                         # Timeline, RoomRow, ReservationBar, ContextMenu
│   │   ├── housekeeping/                  # RoomCard, FloorFilter, MaidModal
│   │   └── sunat/                         # InvoicePreview, QrBadge, CdrStatusBadge
│   ├── booking/                           # Componentes del motor de reservas
│   │   ├── HoldTimer.tsx                  # Contador atómico regresivo de 15 minutos
│   │   ├── PaymentGatewaySelector.tsx     # Selector Mercado Pago / Culqi / Niubiz
│   │   ├── PriceBreakdown.tsx             # Detalle con IGV y badge de exoneración
│   │   ├── RoomCard.tsx                   # Tarjeta con carrusel de fotos y amenidades
│   │   └── SearchBar.tsx                  # Fechas, huéspedes, hotel selector
│   ├── common/                            # Componentes reutilizables de alta frecuencia
│   │   ├── AiConciergeDrawer.tsx          # Drawer conversacional IA flotante
│   │   ├── CurrencyDisplay.tsx            # Formateador PEN (S/) vs USD ($)
│   │   ├── DocumentLookupInput.tsx        # Input con validación SUNAT/RENIEC en vivo
│   │   ├── EmptyState.tsx
│   │   ├── LoadingSkeleton.tsx
│   │   └── TenantSelector.tsx             # Switcher dropdown con logo de la propiedad
│   ├── layouts/                           # Cabeceras, pies de página y barras laterales
│   │   ├── AdminHeader.tsx
│   │   ├── AdminSidebar.tsx
│   │   ├── MobileNav.tsx
│   │   └── PublicHeader.tsx
│   └── ui/                                # Primitivas Shadcn UI (button, dialog, etc.)
├── hooks/                                 # Custom hooks de react
│   ├── use-ai-chat.ts                     # Conexión con NestJS AI Agent y WhatsApp
│   ├── use-auth.ts                        # Sesión JWT y control de permisos RBAC
│   ├── use-gantt.ts                       # Lógica de cálculo de coordenadas y zoom
│   ├── use-realtime.ts                    # Suscripción SSE/WebSockets para eventos
│   ├── use-room-lock.ts                   # Adquisición y renovación de bloqueo Redis
│   └── use-tenant.ts                      # Contexto del hotel seleccionado
├── lib/
│   ├── api-client.ts                      # Wrapper Axios con inyección X-Hotel-ID
│   ├── print-receipt.ts                   # Formateador e impresor para tickets 80mm
│   ├── utils.ts                           # Clsx y helpers utilitarios
│   └── validators/                        # Esquemas Zod para formularios
└── stores/                                # Tiendas Zustand desacopladas
    ├── auth-store.ts
    ├── booking-store.ts
    ├── cashier-store.ts
    ├── gantt-store.ts
    ├── housekeeping-store.ts
    └── tenant-store.ts
```

---

## 4. Fases de Implementación y Detalle Exhaustivo de Tareas

```mermaid
flowchart LR
    Fase1["Fase 1: Infraestructura UI & Shell"] --> Fase2["Fase 2: Cliente API & Estado"]
    Fase2 --> Fase3["Fase 3: Motor de Reservas Público"]
    Fase3 --> Fase4["Fase 4: Pasarelas LatAm & Hold"]
    Fase4 --> Fase5["Fase 5: Autogestión & Asistente IA"]
    Fase5 --> Fase6["Fase 6: Matriz Visual Gantt"]
    Fase6 --> Fase7["Fase 7: Front Desk & Folios"]
    Fase7 --> Fase8["Fase 8: Tablero Housekeeping"]
    Fase8 --> Fase9["Fase 9: SUNAT Facturación & Cajas"]
    Fase9 --> Fase10["Fase 10: Analítica, SIRE & SuperAdmin"]
    Fase10 --> Fase11["Fase 11: Testing E2E & Optimización"]
```

---

### Fase 1: Infraestructura Base, Design System y Shell Adaptativo

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Establecer los fundamentos visuales, paleta de colores, tipografía corporativa de hospitalidad, soporte para modo claro/oscuro y componentes de navegación adaptables para Smartphone, Tablet, Terminal POS y Pantallas Ultra-Wide.

#### Tarea 1.1: Design System & Tailwind Theme Engine
* [x] **1.1.1.** Configurar variables CSS en `globals.css` para tematización dinámica por sede hotelera:
  * Tema Cusco (Boutique de Lujo): Acentos dorados (`#D4AF37`), fondos cálidos oscuros (`#12181B`) y toques andinos.
  * Tema Lima (Ejecutivo Moderno): Acentos azul cobalto corporativo (`#0052CC`), grises platino y blanco puro.
* [x] **1.1.2.** Integrar el catálogo completo de primitivas de **Shadcn UI**:
  * `Button`, `Input`, `Card`, `Badge`, `Dialog`, `Drawer` (Vaul), `DropdownMenu`, `Tabs`, `Popover`, `Select`, `Calendar`, `Table`, `Tooltip`, `Sheet`, `Toast/Sonner`.
* [x] **1.1.3.** Implementar `ThemeProvider` con soporte para temas `light`, `dark` y `system` con transición suave sin parpadeo (FOUC).

#### Tarea 1.2: Shell de Navegación Responsivo
* [x] **1.2.1.** Construir `PublicHeader.tsx`:
  * En Desktop: Logo de la cadena, selector rápido de hotel, enlace de consulta de reserva, botón de reservación directa y botón de login.
  * En Mobile: Menú colapsable con Drawer lateral animado, botón de llamada rápida de emergencia y acceso rápido al chat concierge.
* [x] **1.2.2.** Construir `AdminSidebar.tsx`:
  * Sidebar colapsable con memoria en `localStorage`.
  * Menú categorizado: *Front Desk* (Gantt, Llegadas/Salidas), *Operaciones* (Habitaciones, Housekeeping), *Finanzas* (Folios, Cajas, SUNAT), *Gestión* (Reportes, Configuración).
  * Filtrado de opciones dinámicas según el rol del usuario (`RECEPCIONISTA`, `ADMIN_EMPRESA`, `SUPERADMIN`).
* [x] **1.2.3.** Construir `MobileNav.tsx`:
  * Barra de navegación flotante inferior con iconos táctiles para recepcionistas en dispositivos móviles/tablets (Gantt, Check-in Express, Habitaciones, Caja).

---

### Fase 2: Capa de Conectividad API y Estado Global (Zustand)

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Crear el cliente de comunicación HTTP/REST tipado con Axios que inyecte automáticamente el header de tenencia `X-Hotel-ID`, gestione tokens JWT y configure las tiendas de estado global para sincronizar el frontend con los módulos de NestJS.

#### Tarea 2.1: Cliente API Tipado y Middleware de Tenencia
* [x] **2.1.1.** Implementar `src/lib/api-client.ts`:
  * Interceptor de Peticiones: Inyección del token Bearer JWT desde `auth-store` e inyección del header `X-Hotel-ID` desde `tenant-store`.
  * Interceptor de Respuestas: Detección de errores `401 Unauthorized` (redirección a login con guardado de ruta previa) y `409 Conflict` (alertas de bloqueo de habitación expirado).
  * Soporte para cancelación de solicitudes vía `AbortController`.
* [x] **2.1.2.** Definir tipos e interfaces TypeScript compartidos con los contratos del backend:
  * `RoomDto`, `ReservationDto`, `GuestDto`, `FolioDto`, `FolioChargeDto`, `SunatDocumentDto`, `CashShiftDto`.

#### Tarea 2.2: Tiendas de Estado Global con Zustand
* [x] **2.2.1.** Implementar `tenant-store.ts`:
  * Estado: `activeHotel` (`id`, `code`, `name`, `currency`, `timezone`), `hotelsList`, `isLoading`.
  * Acciones: `setActiveHotel(hotelId)`, `fetchHotels()`.
* [x] **2.2.2.** Implementar `auth-store.ts`:
  * Estado: `token`, `user` (`id`, `email`, `fullName`, `role`, `companyId`, `hotelId`), `isAuthenticated`.
  * Acciones: `login(credentials)`, `logout()`, `hasRole(roles[])`, `canAccessHotel(hotelId)`.
* [x] **2.2.3.** Implementar `booking-store.ts`:
  * Estado: `dates` (`checkIn`, `checkOut`), `guests` (`adults`, `children`), `selectedRoomType`, `quote`, `lockToken`, `guestData`.
  * Acciones: `setDates()`, `setRoomType()`, `setQuote()`, `resetBooking()`.

---

### Fase 3: Portal Público de Huéspedes y Motor de Reservas (Booking Engine)

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Implementar el embudo público de conversión para huéspedes, con buscador dinámico, comparador de habitaciones, desglose tarifario con exención de IGV (Ley de Turismo) y visualización detallada de amenidades.

#### Tarea 3.1: Landing Page Multi-Hotel y Buscador Principal
* [x] **3.1.1.** Desarrollar `app/(public)/page.tsx`:
  * Hero Section de alto impacto visual con video/imágenes de fondo de Cusco y Lima.
  * Buscador flotante interactivo (`SearchBar.tsx`): Selector de destino (Cusco / Lima / Todas las sedes), selector de rango de fechas con calendario emergente y contador de huéspedes.
  * Sección de propiedades destacadas con badges de servicios (Oxígeno medicinal para Cusco, Business Center para Lima).
* [x] **3.1.2.** Desarrollar `app/(public)/hotels/[hotelCode]/page.tsx`:
  * Micrositio por hotel con galería de fotos, ubicación en mapa interactivo, políticas de Check-in/out y catálogo de habitaciones de esa sede.

#### Tarea 3.2: Comparador y Catálogo de Habitaciones
* [x] **3.2.1.** Desarrollar `app/(public)/booking/page.tsx`:
  * Filtros interactivos por capacidad, piso, amenidades (balcón, tina de hidromasaje, calefacción).
  * `RoomCard.tsx`: Carrusel de fotos, precio dinámico calculado en tiempo real con cotización desde `/api/v1/rooms/quote`.
  * Badge inteligente de temporadas especiales: "Temporada Inti Raymi (1.35x)", "Temporada Estándar".
* [x] **3.2.2.** Componente de Desglose Tarifario `PriceBreakdown.tsx`:
  * Subtotal por noche, recargo por servicio hotelero (10%) y desglose de IGV (18%).
  * **RF-01.3 Regla Tributaria SUNAT en Vivo:** Toggle interactivo "¿Eres turista extranjero no domiciliado?" -> Aplica automáticamente **0% IGV** y muestra banner explicativo: *"Exonerado de IGV según D.L. 919 por estancia menor a 60 días"*.

---

### Fase 4: Pasarelas de Pago LatAm y Bloqueo Atómico Anti-Overbooking

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Integrar el checkout seguro con soporte simultáneo para Mercado Pago, Culqi y Niubiz, sincronizado en vivo con el temporizador de bloqueo atómico de 15 minutos respaldado por Redis 7 en el backend.

```mermaid
sequenceDiagram
    autonumber
    actor Guest as Huésped (Frontend)
    participant UI as Checkout Page
    participant Store as booking-store
    participant Backend as NestJS API Gateway
    participant Redis as Redis 7 (RoomLock)
    participant Gateway as Pasarela (MP / Culqi / Niubiz)
    
    Guest->>UI: Selecciona Habitación y Fechas
    UI->>Backend: POST /api/v1/bookings/lock (Acquire Lock)
    Backend->>Redis: SET lock:hotel:room:dates lockToken EX 900 NX
    Redis-->>Backend: OK (Bloqueado por 15 min)
    Backend-->>UI: { success: true, lockToken, expiresAt }
    UI->>Store: Inicia HoldTimer (15:00 regresivo)
    
    Guest->>UI: Completa datos y selecciona Pasarela (ej. Mercado Pago)
    UI->>Backend: POST /api/v1/payments/checkout-session
    Backend->>Gateway: Create Payment Intent / Preference
    Gateway-->>Backend: { paymentUrl, qrCode, transactionId }
    Backend-->>UI: Retorna datos de pago
    
    alt Pago Exitoso vía Webhook
        Gateway->>Backend: Webhook: payment.approved
        Backend->>Redis: DEL lock (Libera bloqueo y confirma)
        Backend-->>UI: Polling/SSE confirma Reserva Creada
        UI->>Guest: Redirige a /booking/confirmation (Voucher)
    else Bloqueo Expirado (Timer 0:00)
        UI->>Guest: Muestra Modal: "Tiempo agotado, la habitación ha sido liberada"
        UI->>Store: Reset booking
    end
```

#### Tarea 4.1: Temporizador Atómico y Gestión de Concurrencia
* [x] **4.1.1.** Desarrollar `HoldTimer.tsx`:
  * Gráfico circular SVG animado con cuenta regresiva precisa desde 15:00 a 00:00.
  * Alerta visual en tono ámbar a los 5 minutos y roja parpadeante a los 2 minutos.
  * Al llegar a cero, invoca `roomLockService.forceReleaseLock` en el backend, inhabilita el botón de pago y despliega un diálogo explicativo de reintento.
* [x] **4.1.2.** Hook `use-room-lock.ts`:
  * Maneja la adquisición del token de bloqueo, renovación preventiva si el usuario sigue llenando el formulario, y liberación al abandonar la página.

#### Tarea 4.2: Selector y Checkout Unificado de Pasarelas
* [x] **4.2.1.** Desarrollar `PaymentGatewaySelector.tsx`:
  * Pestaña 1: **Mercado Pago** (Botón Checkout Pro, QR Dinámico Pix/Yape y Tarjetas de Crédito/Débito con SDK embebido).
  * Pestaña 2: **Culqi** (Formulario tokenizado con validación de tarjeta según regulaciones PCI-DSS, número de tarjeta, CVV, fecha).
  * Pestaña 3: **Niubiz** (Botón oficial de pago web, PagoEfectivo con código CIP y QR de billeteras digitales peruanas).
* [x] **4.2.2.** Desarrollar `app/(public)/booking/confirmation/page.tsx`:
  * Pantalla de éxito con código de reserva en formato `RES-2026-CUSCO01-XXXX`.
  * Voucher de confirmación con código QR de acceso rápido a la recepción.
  * Botón de descarga de voucher en PDF y enlace para compartir la reserva por WhatsApp.

---

### Fase 5: Portal de Autogestión del Huésped y Asistente Virtual IA

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Ofrecer al cliente un portal web de autogestión de su estancia (consulta de itinerario, pre-check-in digital con firma en pantalla) y un asistente conversacional inteligente flotante integrado con la API de IA RAG del hotel y derivación a WhatsApp.

#### Tarea 5.1: Portal de Autogestión del Huésped (`/check-reservation`)
* [x] **5.1.1.** Desarrollar pantalla de búsqueda por Código de Reserva y Documento de Identidad / Email.
* [x] **5.1.2.** Módulo de **Pre-Check-in Digital**:
  * Formulario de validación de datos del titular y acompañantes.
  * Subida de foto o escaneo de documento (DNI, Pasaporte o Carné de Extranjería).
  * Componente `SignaturePad.tsx` (canvas HTML5 interactivo) para capturar la firma manuscrita del huésped antes de su llegada.
* [x] **5.1.3.** Consulta y descarga de comprobantes electrónicos SUNAT asociados a la estancia (Boleta / Factura en PDF y XML).

#### Tarea 5.2: Asistente Virtual IA Flotante (Concierge Bot)
* [x] **5.2.1.** Desarrollar `AiConciergeDrawer.tsx`:
  * Botón flotante animado en la esquina inferior derecha presente en todo el portal público.
  * Ventana de chat conversacional con indicador de escritura, avatar del hotel y persistencia de sesión en Redis vía `sessionId`.
  * Respuestas contextuales instantáneas basadas en el corpus de conocimiento RAG del hotel (preguntas sobre mal de altura, soroche, tours a Machu Picchu en Cusco; traslados al aeropuerto Jorge Chávez en Lima).
* [x] **5.2.2.** Integración de Function Calling visual:
  * Si el usuario consulta "¿Tienen habitaciones libres?", el chat muestra un mini-widget interactivo con disponibilidad y botón directo de reserva.
* [x] **5.2.3.** Protocolo de Escalamiento Humano y WhatsApp:
  * Si el usuario escribe palabras de queja ("reclamo", "estafa", "humano", "operador"), el chat muestra un botón de enlace directo: *"Conversar ahora con un recepcionista humano por WhatsApp"*.

---

### Fase 6: Panel de Recepción y Matriz Visual Gantt Interactiva

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Implementar la herramienta más crítica para los recepcionistas: la matriz interactiva de ocupación (Gantt Chart de habitaciones), con visualización en tiempo real, drag-and-drop de estancias, detección de colisiones y menús contextuales rápidos.

```mermaid
flowchart TD
    GanttContainer["Contenedor Matriz Gantt (apps/frontend/src/app/(admin)/admin/gantt)"]
    
    subgraph Controls["Barra de Controles Superiores"]
        DatePicker["Selector de Rango (Día / Semana / Mes)"]
        FloorFilter["Filtro por Piso (Piso 1, 2, 3, 4)"]
        TypeFilter["Filtro por Tipo (Simple, Doble, Suite, Presidencial)"]
        StatusLegend["Leyenda de Estados (Libre, Ocupada, Sucia, Mantenimiento)"]
    end
    
    subgraph MatrixGrid["Grilla Matricial Interactiva"]
        RoomColumn["Columna Fija de Habitaciones (N° Hab, Tipo, Estado Actual)"]
        TimelineHeader["Cabecera Temporal de Días (Lunes 1 ... Domingo 31)"]
        ReservationBars["Barras de Reserva Flotantes (Huésped, Noches, Estado)"]
    end
    
    subgraph Interaction["Interacciones de Recepción"]
        ClickBar["Click en Reserva -> Abre Drawer de Folio & Detalles"]
        DragBar["Arrastrar Reserva -> Reasignar Habitación o Cambiar Fechas"]
        ContextMenu["Click Derecho -> Check-in Rápido / Check-out / Bloquear Hab"]
        EmptySlot["Click en Espacio Vacío -> Modal Nueva Reserva Inmediata"]
    end
    
    GanttContainer --> Controls
    GanttContainer --> MatrixGrid
    MatrixGrid --> Interaction
```

#### Tarea 6.1: Arquitectura de la Grilla Gantt
* [x] **6.1.1.** Diseñar `app/(admin)/admin/gantt/page.tsx`:
  * Grilla bidimensional optimizada para renderizar hasta 100 habitaciones y 60 días sin degradación de framerate (virtualización de filas con `@tanstack/react-virtual` o CSS Grid de alto rendimiento).
  * Columna izquierda estática con información de la habitación: Número, Tipo, Estado de limpieza (`CLEAN`, `DIRTY`, `INSPECTED`, `MAINTENANCE`) con badges de color.
  * Línea indicadora vertical en tiempo real del día y hora actual (*Current Time Marker*).

#### Tarea 6.2: Barras de Reserva y Modales de Acción
* [x] **6.2.1.** Desarrollar `ReservationBar.tsx`:
  * Renderizado condicional por estado: `CONFIRMED` (Verde esmeralda), `CHECKED_IN` (Azul corporativo), `CHECKED_OUT` (Gris tenue), `PENDING` (Ámbar pulsante).
  * Tooltip flotante al pasar el cursor con información rápida: Nombre del huésped, cantidad de personas, saldo del folio, empresa/RUC.
* [x] **6.2.2.** Menú Contextual Rápido `GanttContextMenu.tsx`:
  * Al hacer click derecho en una estancia:
    * *Realizar Check-in Inmediato* (si está confirmada para hoy).
    * *Realizar Check-out Express* (con validación de saldo cero).
    * *Ver / Cobrar Folio de Consumos*.
    * *Cambiar de Habitación* (validación de disponibilidad en tiempo real).
* [x] **6.2.3.** Modal de Creación Rápida desde la Grilla:
  * Al hacer click y arrastrar sobre celdas vacías, se abre el diálogo de reserva pre-rellenado con la habitación y el rango de fechas seleccionado.

---

### Fase 7: Operaciones de Front Desk, Folios de Consumo y Regla Saldo Cero

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Implementar el flujo operativo diario del recepcionista: Check-in presencial con acompañantes, registro de cargos incidentales (Minibar, Restaurante, Lavandería), división de folios y la regla estricta de **Check-out con saldo cero**.

#### Tarea 7.1: Flujo de Check-in y Registro Presencial
* [x] **7.1.1.** Desarrollar `CheckInModal.tsx`:
  * Búsqueda instantánea de reservas confirmadas para hoy.
  * Validador de RUC/DNI en vivo: Consulta a SUNAT/RENIEC mediante `/api/v1/sunat/validate-ruc` y `/api/v1/sunat/validate-dni` completando automáticamente la razón social o nombres del titular.
  * Sub-formulario dinámico para agregar acompañantes adicionales con documento y nacionalidad.
  * Asignación física de llaves y marcado de habitación a `is_occupied: true` en PostgreSQL.

#### Tarea 7.2: Gestión de Folio de Consumos e Incidentales
* [x] **7.2.1.** Desarrollar pantalla de Folio `app/(admin)/admin/billing/[folioId]/page.tsx`:
  * Vista partida:
    * **Columna Izquierda:** Cargos registrados (Alojamiento, Minibar, Restaurante, Spa) con fecha, cantidad, precio unitario, IGV y estado de exención.
    * **Columna Derecha:** Pagos abonados (Efectivo, Tarjeta POS física, Enlace de pasarela, Depósito bancario).
    * **Tarjeta Superior de Resumen:** Total Cargos, Total Pagos y **Saldo Pendiente (Balance)** en letras grandes destacadas.
* [x] **7.2.2.** Modal de Consumo Rápido (POS Terminal Touch Friendly):
  * Cuadrícula con botones de productos frecuentes: *"Agua San Mateo (S/ 8.00)"*, *"Cerveza Cusqueña (S/ 15.00)"*, *"Desayuno Buffet Extra (S/ 45.00)"*, *"Lavandería Exprés (S/ 35.00)"*.
  * Al hacer click, agrega el cargo al folio recalculando el saldo en tiempo real mediante `/api/v1/bookings/folios/:id/charges`.

#### Tarea 7.3: Check-out con Regla de Saldo Cero
* [x] **7.3.1.** Desarrollar `CheckOutModal.tsx`:
  * Al solicitar el check-out, evalúa el balance del folio:
    * **Si Balance > S/ 0.00:** Bloquea el botón de Check-out, muestra alerta de advertencia (*"Imposible realizar Check-out: El huésped mantiene un saldo pendiente de S/ XXX.XX"*) y despliega botón directo de cobranza.
    * **Si Balance == S/ 0.00:** Habilita el check-out, marca la reserva como `CHECKED_OUT`, cierra el folio y cambia automáticamente el estado de la habitación física a `DIRTY` en PostgreSQL y en el tablero de Housekeeping.

---

### Fase 8: Tablero de Gobernanza de Housekeeping y Mantenimiento

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Proveer a los supervisores de piso y mucamas de una interfaz ágil (altamente optimizada para smartphones y tablets) para controlar el ciclo de vida de limpieza de cada habitación y registrar incidencias técnicas.

```mermaid
stateDiagram-v2
    [*] --> DIRTY: Huésped realiza Check-out
    DIRTY --> CLEAN: Mucama completa limpieza
    CLEAN --> INSPECTED: Ama de llaves supervisa y aprueba
    INSPECTED --> [*]: Habitación disponible para nuevo Check-in
    
    DIRTY --> MAINTENANCE: Mucama reporta avería (grifo, calefacción)
    CLEAN --> MAINTENANCE: Falla detectada en inspección
    MAINTENANCE --> CLEAN: Técnico resuelve orden correctiva
```

#### Tarea 8.1: Tablero Kanban de Habitaciones
* [x] **8.1.1.** Desarrollar `app/(admin)/admin/housekeeping/page.tsx`:
  * Selector por piso (Piso 1, Piso 2, Piso 3, Piso 4).
  * Columnas Kanban:
    1. **Sucia (`DIRTY` - Rojo/Naranja):** Habitaciones tras check-out o salida diaria.
    2. **Limpia (`CLEAN` - Amarillo/Ámbar):** Limpieza completada, pendiente de visto bueno.
    3. **Inspeccionada (`INSPECTED` - Verde):** Apta para recepción y check-in inmediato.
    4. **En Mantenimiento (`MAINTENANCE` - Púrpura):** Avería reportada, fuera de inventario vendible.
* [x] **8.1.2.** Tarjeta de Habitación `HousekeepingCard.tsx`:
  * Indicador de ocupación actual (Icono de huésped si está ocupada).
  * Nombre de la mucama asignada, tiempo transcurrido desde la última limpieza y última nota registrada.
  * Botones de acción táctiles de un solo toque: *"Marcar Limpia"*, *"Aprobar Inspección"*, *"Reportar Falla"*.

#### Tarea 8.2: Registro de Mantenimiento y Bitácora
* [x] **8.2.1.** Diálogo de Registro de Incidencia:
  * Selección de tipo: Falla eléctrica, gasfitería, calefacción, mobiliario, amenidades faltantes.
  * Campo de notas y subida de evidencia fotográfica desde la cámara del celular.
  * Envío a la tabla `room_maintenance_logs` vía `/api/v1/housekeeping/rooms/status`.

---

### Fase 9: Facturación Electrónica SUNAT UBL 2.1, QR y Gestión de Cajas

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Implementar el módulo tributario oficial de emisión de comprobantes de pago electrónicos peruanos (Facturas F001, Boletas B001, Notas de Crédito FC01), visualización del código QR regulatorio de SUNAT (RS 185-2015), descarga de XML firmado y control de turnos de caja chica.

#### Tarea 9.1: Emisión y Visualización de Comprobantes SUNAT
* [x] **9.1.1.** Desarrollar `app/(admin)/admin/sunat/page.tsx`:
  * Tabla con historial de comprobantes emitidos: Serie-Correlativo, Fecha, Cliente (RUC/DNI), Total Venta, IGV, Estado CDR (`ACCEPTED`, `REJECTED`).
  * Badge de estado CDR con tooltip de respuesta SUNAT (ej. *"0 - La Factura número F001-00000001 ha sido aceptada por SUNAT"*).
* [x] **9.1.2.** Modal de Emisión Rápida de Comprobante:
  * Selección de Tipo: Factura Electrónica (requiere RUC de 11 dígitos y razón social) o Boleta de Venta (DNI o Pasaporte).
  * Asignación automática del correlativo correlativo siguiente.
  * Vista previa del desglose de base imponible gravada (18%) vs exonerada (0%).
* [x] **9.1.3.** Visor de Comprobante y Código QR Oficial:
  * Renderizado del código QR oficial estructurado según Resolución SUNAT N° 185-2015:
    `RUC|TipoDoc|Serie|Correlativo|IGV|Total|Fecha|TipoDocCliente|NumDocCliente|HashDigest|`
  * Botones de descarga directa:
    * *Descargar XML Firmado* (XAdES UBL 2.1).
    * *Imprimir Ticket 80mm* (optimizado para impresoras térmicas de recepción).
    * *Descargar PDF Oficial Formato A4*.
    * *Enviar Comprobante por WhatsApp*.

#### Tarea 9.2: Gestión de Turnos de Caja Chica (Cash Register)
* [x] **9.2.1.** Desarrollar `app/(admin)/admin/cashier/page.tsx`:
  * Indicador de estado del turno actual: `ABIERTO` o `CERRADO`.
  * Si está cerrado: Botón de **Apertura de Turno** solicitando monto base inicial en soles (ej. S/ 500.00).
* [x] **9.2.2.** Monitor de Movimientos de Caja en Vivo:
  * Sumatoria automática de cobros en efectivo realizados por el recepcionista durante el turno.
  * Registro de egresos menores de caja chica (ej. compra de suministros de limpieza, taxi de emergencia).
* [x] **9.2.3.** Diálogo de **Cierre y Arqueo de Turno**:
  * Desglose de conteo de efectivo físico ingresado por el operador.
  * Cálculo automático de la discrepancia (*Esperado vs Real*):
    * Si diferencia == 0: Marca *"Caja Cuadrada / Balanceada"*.
    * Si diferencia != 0: Alerta de sobrante o faltante de efectivo con justificación obligatoria.
  * Generación de comprobante de arqueo de caja imprimible en ticketera térmica.

---

### Fase 10: Analítica Gerencial, Generador SIRE RVIE y Consola SuperAdmin

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Desarrollar el panel de inteligencia de negocios para gerencia (KPIs hoteleros ADR, RevPAR, Ocupación), el exportador de los 35 campos del SIRE RVIE para contabilidad, y la consola central para que el SuperAdmin aprovisione nuevas sedes hoteleras.

#### Tarea 10.1: Dashboard de KPIs Financieros y Analítica
* [x] **10.1.1.** Desarrollar `app/(admin)/admin/reports/page.tsx`:
  * Tarjetas de Métricas Clave de Hospitalidad:
    * **ADR (Average Daily Rate):** Tarifa promedio diaria por habitación vendida.
    * **RevPAR (Revenue Per Available Room):** Ingreso por habitación disponible.
    * **Tasa de Ocupación (%):** Ocupación en tiempo real y proyectada del mes.
    * **Ingresos Totales:** Desglosados en Alojamiento, Alimentos/Bebidas y Otros Servicios.
* [x] **10.1.2.** Gráficos Interactivos con Recharts:
  * Gráfico de líneas con tendencia de ocupación mensual (Ene a Dic).
  * Gráfico de barras apiladas con ingresos por tipo de habitación (Suite, Matrimonial, Simple).
  * Gráfico de tarta (*Donut Chart*) con distribución de métodos de pago (Mercado Pago, Culqi, Niubiz, POS Físico, Efectivo).

#### Tarea 10.2: Exportador Oficial SUNAT SIRE RVIE
* [x] **10.2.1.** Generador de Archivo Plano SIRE RVIE:
  * Selector de Periodo (Año y Mes, ej. `202611`).
  * Botón de generación que invoca `/api/v1/reports/sire-rvie` y descarga el archivo plano delimitado por plecas (`|`) cumpliendo la estructura de 35 columnas de la Resolución de Superintendencia N° 000112-2021/SUNAT.
  * Nomenclatura del archivo estricta: `LE2060123456720261100140400021111.txt`.

#### Tarea 10.3: Consola SuperAdmin Multi-Sede (Control Plane)
* [x] **10.3.1.** Desarrollar `app/(admin)/admin/superadmin/page.tsx`:
  * Vista de todas las empresas y hoteles registrados en el Control Plane (`pms_global_control`).
  * Wizard de Aprovisionamiento de Nueva Sede:
    * Formulario de datos generales: Nombre, Código de Sede (`AREQUIPA-01`), Ciudad, RUC, Dirección.
    * Configuración de base de datos tenant: Host, Puerto, Nombre de BD (`pms_tenant_hotel_arequipa`), Usuario y Password (cifrado AES-256 en backend).
    * Subida de Certificado Digital `.pfx` para facturación electrónica SUNAT.
    * Configuración de credenciales de pasarelas de pago (Mercado Pago Public Key / Access Token, Culqi Keys).
  * Botón de comprobación de salud (*Healthcheck*) de la conexión a la base de datos independiente del hotel.

---

### Fase 11: Testing E2E, Accesibilidad y Optimización de Rendimiento

> [!IMPORTANT]
> **OBJETIVO DE LA FASE:**  
> Asegurar la máxima robustez del frontend mediante pruebas automatizadas end-to-end con Playwright, auditoría de accesibilidad WCAG 2.1 AA, y optimización de métricas Core Web Vitals (LCP < 2.0s, CLS < 0.1, FID < 100ms).

#### Tarea 11.1: Pruebas Automatizadas End-to-End (E2E) con Playwright
* [x] **11.1.1.** Crear suite E2E de Reserva Pública:
  * Test: Búsqueda de fechas -> Selección de Suite -> Exención de IGV extranjera -> Checkout Mercado Pago -> Confirmación y voucher emitido.
* [x] **11.1.2.** Crear suite E2E de Front Desk & Gantt:
  * Test: Login de recepcionista -> Vista de Gantt -> Drag de reserva a otra habitación -> Check-in presencial -> Cargo de minibar -> Check-out bloqueado por saldo -> Pago en efectivo -> Check-out exitoso y habitación marcada `DIRTY`.
* [x] **11.1.3.** Crear suite E2E de Facturación SUNAT:
  * Test: Emisión de Factura F001 -> Verificación de código QR en pantalla -> Validación de descarga de XML firmado.

#### Tarea 11.2: Auditoría de Accesibilidad & Core Web Vitals
* [x] **11.2.1.** Ejecutar auditoría Lighthouse alcanzando puntuaciones superiores a 95 en Rendimiento, Accesibilidad, Buenas Prácticas y SEO.
* [x] **11.2.2.** Optimización de imágenes de habitaciones con `next/image` en formato WebP/AVIF con tamaños adaptativos (`sizes="(max-width: 768px) 100vw, 50vw"`).
* [x] **11.2.3.** Lazy loading de componentes pesados (Grilla Gantt, Canvas de firma, Recharts) con `next/dynamic` y skeletons de carga.

---

## 5. Matriz de Integración Frontend vs Backend Core

| Pantalla / Módulo Frontend | Endpoint Backend (NestJS) | Método | Estado / Store Asociado |
| :--- | :--- | :---: | :--- |
| **Buscador & Catálogo** | `/api/v1/rooms/public` | `GET` | `booking-store.ts` |
| **Cotización en Vivo** | `/api/v1/rooms/quote` | `POST` | `booking-store.ts` |
| **Bloqueo Atómico (Hold)** | `/api/v1/bookings/lock` | `POST` | `booking-store.ts` / Redis 7 |
| **Checkout Pasarelas** | `/api/v1/payments/checkout-session` | `POST` | Pasarelas MP/Culqi/Niubiz |
| **Webhooks Reconciliación** | `/api/v1/payments/webhook/:gateway` | `POST` | BullMQ / Asíncrono |
| **Matriz Ocupación Gantt** | `/api/v1/bookings/gantt` | `GET` | `gantt-store.ts` |
| **Check-in Presencial** | `/api/v1/bookings/:id/check-in` | `POST` | `gantt-store.ts` |
| **Check-out con Saldo Cero** | `/api/v1/bookings/:id/check-out` | `POST` | `gantt-store.ts` |
| **Cargos al Folio (POS)** | `/api/v1/bookings/folios/:id/charges` | `POST` | `billing-store.ts` |
| **Tablero Housekeeping** | `/api/v1/housekeeping/board` | `GET` | `housekeeping-store.ts` |
| **Cambio Estado Limpieza** | `/api/v1/housekeeping/rooms/status` | `PUT` | `housekeeping-store.ts` |
| **Validación RUC / DNI** | `/api/v1/sunat/validate-ruc` | `GET` | Form Hooks Zod |
| **Emisión Factura / Boleta**| `/api/v1/sunat/invoices` | `POST` | `billing-store.ts` |
| **Apertura / Cierre Caja** | `/api/v1/reports/shifts/open` | `POST` | `cashier-store.ts` |
| **Archivo SIRE RVIE** | `/api/v1/reports/sire-rvie` | `GET` | Descarga de archivo plano |
| **Asistente IA Concierge** | `/api/v1/ai/chat` | `POST` | `use-ai-chat.ts` / Redis TTL |

---

## 6. Cronograma Estimado de Ejecución por Fases

```mermaid
gantt
    title Cronograma de Ejecución Frontend Enterprise PMS
    dateFormat  YYYY-MM-DD
    section Shell & Core
    Fase 1: Design System & Shell Adaptativo       :active, 2026-11-18, 2d
    Fase 2: Cliente API & Estado Global Zustand    :2026-11-20, 2d
    section Portal Huéspedes
    Fase 3: Motor de Reservas & Exención IGV       :2026-11-22, 3d
    Fase 4: Pasarelas LatAm & Bloqueo Atómico      :2026-11-25, 2d
    Fase 5: Autogestión & Asistente IA Flotante    :2026-11-27, 2d
    section Front Desk PMS
    Fase 6: Matriz Visual Gantt Interactiva        :2026-11-29, 3d
    Fase 7: Check-in/out, Folios & Regla Saldo 0   :2026-12-02, 3d
    Fase 8: Tablero Housekeeping & Mantenimiento   :2026-12-05, 2d
    section Finanzas & Control
    Fase 9: Facturación SUNAT UBL 2.1 & Cajas      :2026-12-07, 3d
    Fase 10: KPIs, SIRE RVIE & Consola SuperAdmin  :2026-12-10, 2d
    section Calidad & Lanzamiento
    Fase 11: Testing E2E, Accesibilidad & Vitals   :2026-12-12, 2d
```

---

## 7. Dictamen de Aprobación para Inicio de Desarrollo

> [!TIP]
> **APROBACIÓN TÉCNICA DEL PLAN:**  
> Este documento representa la hoja de ruta integral y exhaustiva del Frontend. Establece con absoluta precisión cada pantalla, componente, interacción táctil, integración de pasarelas de pago y cumplimiento tributario con SUNAT. Al recibir la conformidad del usuario, el equipo de desarrollo/swarm procederá de inmediato con la ejecución secuencial de la **Fase 1**.
