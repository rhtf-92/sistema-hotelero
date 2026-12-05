import type { PrismaClient as TenantPrismaClient, TenantRole } from '../../client/tenant';

export interface HotelPermissionDef {
  code: string;
  module: string;
  action: string;
  name: string;
  description: string;
}

export interface HotelRoleDef {
  code: string;
  name: string;
  description: string;
  base_role: TenantRole;
  hierarchy_level: number;
  color: string;
  is_system: boolean;
  permissions: string[];
}

export const HOTEL_PERMISSIONS_CATALOG: HotelPermissionDef[] = [
  // 1. Dashboard (1)
  {
    code: 'dashboard.read',
    module: 'dashboard',
    action: 'READ',
    name: 'Ver Dashboard Operativo',
    description: 'Visualizar KPIs de ocupación, llegadas, salidas e ingresos del hotel',
  },

  // 2. Gantt / Planning (2)
  {
    code: 'gantt.read',
    module: 'gantt',
    action: 'READ',
    name: 'Ver Matriz Gantt',
    description: 'Consultar el calendario visual de ocupación por habitación',
  },
  {
    code: 'gantt.manage',
    module: 'gantt',
    action: 'MANAGE',
    name: 'Gestionar Matriz Gantt',
    description: 'Reasignar habitaciones, mover fechas y gestionar bloqueos en Gantt',
  },

  // 3. Reservations (4)
  {
    code: 'reservations.read',
    module: 'reservations',
    action: 'READ',
    name: 'Ver Reservas',
    description: 'Listar y consultar el detalle de reservas de la sede',
  },
  {
    code: 'reservations.create',
    module: 'reservations',
    action: 'CREATE',
    name: 'Crear Reservas',
    description: 'Registrar nuevas reservas directas o walk-in para huéspedes',
  },
  {
    code: 'reservations.update',
    module: 'reservations',
    action: 'UPDATE',
    name: 'Modificar Reservas',
    description: 'Editar fechas, tarifas, habitación o datos de reservas existentes',
  },
  {
    code: 'reservations.cancel',
    module: 'reservations',
    action: 'CANCEL',
    name: 'Anular Reservas',
    description: 'Cancelar reservas o marcar no-show aplicando políticas de cancelación',
  },

  // 4. Front Desk (4)
  {
    code: 'frontdesk.read',
    module: 'frontdesk',
    action: 'READ',
    name: 'Ver Mostrador Express',
    description: 'Consultar llegadas, huéspedes en casa y salidas del día',
  },
  {
    code: 'frontdesk.manage',
    module: 'frontdesk',
    action: 'MANAGE',
    name: 'Gestionar Recepción',
    description: 'Administrar operaciones integrales del mostrador y asignaciones',
  },
  {
    code: 'frontdesk.checkin',
    module: 'frontdesk',
    action: 'CHECKIN',
    name: 'Realizar Check-In',
    description: 'Registrar el ingreso de huéspedes y asignar llaves/habitaciones',
  },
  {
    code: 'frontdesk.checkout',
    module: 'frontdesk',
    action: 'CHECKOUT',
    name: 'Realizar Check-Out',
    description: 'Procesar salidas, cierre de estadía y liberación de habitaciones',
  },

  // 5. Rooms & Rates (3)
  {
    code: 'rooms.read',
    module: 'rooms',
    action: 'READ',
    name: 'Ver Habitaciones y Tarifas',
    description: 'Consultar inventario físico de habitaciones, tipos y precios',
  },
  {
    code: 'rooms.manage',
    module: 'rooms',
    action: 'MANAGE',
    name: 'Gestionar Habitaciones',
    description: 'Crear, editar y administrar habitaciones y categorías de la sede',
  },
  {
    code: 'rooms.rates',
    module: 'rooms',
    action: 'RATES',
    name: 'Administrar Tarifas Dinámicas',
    description: 'Configurar temporadas, tarifas dinámicas y precios base por categoría',
  },

  // 6. Housekeeping (3)
  {
    code: 'housekeeping.read',
    module: 'housekeeping',
    action: 'READ',
    name: 'Ver Tablero de Housekeeping',
    description: 'Consultar estado de limpieza y mantenimiento de habitaciones',
  },
  {
    code: 'housekeeping.manage',
    module: 'housekeeping',
    action: 'MANAGE',
    name: 'Actualizar Limpieza y Mantenimiento',
    description: 'Cambiar estados de limpieza y reportar incidencias de mantenimiento',
  },
  {
    code: 'housekeeping.inspect',
    module: 'housekeeping',
    action: 'INSPECT',
    name: 'Inspeccionar y Aprobar Habitaciones',
    description: 'Supervisar limpieza y marcar habitaciones como inspeccionadas listas para venta',
  },

  // 7. Guests (2)
  {
    code: 'guests.read',
    module: 'guests',
    action: 'READ',
    name: 'Ver Directorio de Huéspedes',
    description: 'Consultar perfiles, documentos e historial de estadías de huéspedes',
  },
  {
    code: 'guests.manage',
    module: 'guests',
    action: 'MANAGE',
    name: 'Gestionar Huéspedes',
    description: 'Crear y actualizar perfiles de huéspedes y exoneración de IGV extranjero',
  },

  // 8. Billing / Folios / POS (5)
  {
    code: 'billing.read',
    module: 'billing',
    action: 'READ',
    name: 'Ver Folios y Cuentas',
    description: 'Consultar estados de cuenta, consumos y abonos de huéspedes',
  },
  {
    code: 'billing.manage',
    module: 'billing',
    action: 'MANAGE',
    name: 'Administrar Folios',
    description: 'Abrir, cerrar, ajustar y reconciliar cuentas y folios de la sede',
  },
  {
    code: 'billing.charge',
    module: 'billing',
    action: 'CHARGE',
    name: 'Registrar Consumos (POS/Minibar)',
    description: 'Cargar consumos de minibar, restaurante, lavandería y extras al folio',
  },
  {
    code: 'billing.payment',
    module: 'billing',
    action: 'PAYMENT',
    name: 'Registrar Pagos y Cobros',
    description: 'Cobrar saldos en efectivo, tarjeta, transferencia o pasarela multi-moneda',
  },
  {
    code: 'billing.discount',
    module: 'billing',
    action: 'DISCOUNT',
    name: 'Aplicar Descuentos y Cortesías',
    description: 'Autorizar rebajas comerciales, ajustes de tarifa o cortesías en folio',
  },

  // 9. SUNAT e-Invoicing (3)
  {
    code: 'sunat.read',
    module: 'sunat',
    action: 'READ',
    name: 'Ver Comprobantes SUNAT',
    description: 'Consultar boletas, facturas electrónicas, XML y estados CDR',
  },
  {
    code: 'sunat.emit',
    module: 'sunat',
    action: 'EMIT',
    name: 'Emitir Comprobantes Electrónicos',
    description: 'Generar y transmitir facturas y boletas UBL 2.1 hacia SUNAT',
  },
  {
    code: 'sunat.void',
    module: 'sunat',
    action: 'VOID',
    name: 'Emitir Notas de Crédito / Anulaciones',
    description: 'Anular comprobantes electrónicos o emitir notas de crédito/débito SUNAT',
  },

  // 10. Cashier / Shifts (3)
  {
    code: 'cashier.read',
    module: 'cashier',
    action: 'READ',
    name: 'Ver Caja Chica y Turnos',
    description: 'Consultar sesiones de caja, saldos esperados y arqueos de turno',
  },
  {
    code: 'cashier.manage',
    module: 'cashier',
    action: 'MANAGE',
    name: 'Administrar Cajas y Arqueos',
    description: 'Supervisar cajas de la sede, auditar diferencias y gestionar registros',
  },
  {
    code: 'cashier.open_close',
    module: 'cashier',
    action: 'OPEN_CLOSE',
    name: 'Abrir y Cerrar Turnos de Caja',
    description: 'Iniciar y liquidar sesiones propias de caja chica con monto inicial y cierre',
  },

  // 11. Reports & SIRE RVIE (2)
  {
    code: 'reports.read',
    module: 'reports',
    action: 'READ',
    name: 'Ver Reportes Gerenciales y SIRE',
    description: 'Consultar indicadores RevPAR, ADR, ocupación y registro de ventas RVIE',
  },
  {
    code: 'reports.export',
    module: 'reports',
    action: 'EXPORT',
    name: 'Exportar Reportes Contables',
    description: 'Descargar reportes financieros, cierres y archivos TXT/CSV SIRE SUNAT',
  },

  // 12. Staff, Local Roles & Audit (5)
  {
    code: 'staff.read',
    module: 'staff',
    action: 'READ',
    name: 'Ver Personal de la Sede',
    description: 'Consultar el directorio del equipo operativo y sus cargos asignados',
  },
  {
    code: 'users.manage',
    module: 'staff',
    action: 'MANAGE',
    name: 'Gestionar Usuarios de la Sede',
    description: 'Crear, editar, suspender, cambiar claves y eliminar cuentas locales del hotel',
  },
  {
    code: 'roles.read',
    module: 'staff',
    action: 'READ',
    name: 'Ver Roles y Matriz de Permisos',
    description: 'Consultar los roles locales configurados y el catálogo de permisos del hotel',
  },
  {
    code: 'roles.manage',
    module: 'staff',
    action: 'MANAGE',
    name: 'Gestionar Roles y Permisos Locales',
    description: 'Crear roles personalizados y asignar permisos granulares dentro de la sede',
  },
  {
    code: 'audit.read',
    module: 'staff',
    action: 'READ',
    name: 'Ver Bitácora de Auditoría Local',
    description: 'Consultar el historial de eventos, accesos y cambios realizados en la sede',
  },
];

const ALL_HOTEL_PERMISSION_CODES = HOTEL_PERMISSIONS_CATALOG.map((p) => p.code);

export const HOTEL_DEFAULT_ROLES: HotelRoleDef[] = [
  {
    code: 'GERENTE',
    name: 'Gerente de Sede',
    description: 'Control operativo, financiero, tributario y de personal completo sobre la sede hotelera',
    base_role: 'GERENTE',
    hierarchy_level: 95,
    color: 'amber',
    is_system: true,
    permissions: ALL_HOTEL_PERMISSION_CODES,
  },
  {
    code: 'SUBGERENTE',
    name: 'Subgerente Operativo',
    description: 'Supervisión diaria de operaciones, tarifas, personal y reportes sin gestión estructural de roles ni anulaciones SUNAT',
    base_role: 'GERENTE',
    hierarchy_level: 85,
    color: 'indigo',
    is_system: true,
    permissions: ALL_HOTEL_PERMISSION_CODES.filter(
      (code) => code !== 'roles.manage' && code !== 'sunat.void',
    ),
  },
  {
    code: 'CONTADOR',
    name: 'Contador / Tributación',
    description: 'Gestión contable, facturación electrónica SUNAT, arqueos de caja, reportes SIRE RVIE y auditoría',
    base_role: 'AUDITOR',
    hierarchy_level: 70,
    color: 'emerald',
    is_system: true,
    permissions: [
      'dashboard.read',
      'reservations.read',
      'guests.read',
      'billing.read',
      'billing.manage',
      'billing.payment',
      'sunat.read',
      'sunat.emit',
      'sunat.void',
      'cashier.read',
      'cashier.manage',
      'reports.read',
      'reports.export',
      'audit.read',
    ],
  },
  {
    code: 'JEFE_HOUSEKEEPING',
    name: 'Jefe de Housekeeping',
    description: 'Planificación, supervisión e inspección de limpieza y mantenimiento de habitaciones',
    base_role: 'HOUSEKEEPING',
    hierarchy_level: 65,
    color: 'teal',
    is_system: true,
    permissions: [
      'dashboard.read',
      'gantt.read',
      'reservations.read',
      'rooms.read',
      'housekeeping.read',
      'housekeeping.manage',
      'housekeeping.inspect',
      'staff.read',
    ],
  },
  {
    code: 'RECEPCIONISTA',
    name: 'Recepcionista / Front Desk',
    description: 'Atención de reservas, check-in, check-out, registro de huéspedes, cargos de folio y cobro en turno',
    base_role: 'RECEPCIONISTA',
    hierarchy_level: 60,
    color: 'sky',
    is_system: true,
    permissions: [
      'dashboard.read',
      'gantt.read',
      'gantt.manage',
      'reservations.read',
      'reservations.create',
      'reservations.update',
      'frontdesk.read',
      'frontdesk.manage',
      'frontdesk.checkin',
      'frontdesk.checkout',
      'rooms.read',
      'housekeeping.read',
      'guests.read',
      'guests.manage',
      'billing.read',
      'billing.charge',
      'billing.payment',
      'sunat.read',
      'sunat.emit',
      'cashier.read',
      'cashier.open_close',
    ],
  },
  {
    code: 'CAJERO',
    name: 'Cajero / Facturación',
    description: 'Apertura y cierre de turnos de caja, registro de pagos multi-moneda y emisión de comprobantes SUNAT',
    base_role: 'RECEPCIONISTA',
    hierarchy_level: 55,
    color: 'violet',
    is_system: true,
    permissions: [
      'dashboard.read',
      'reservations.read',
      'guests.read',
      'billing.read',
      'billing.charge',
      'billing.payment',
      'sunat.read',
      'sunat.emit',
      'cashier.read',
      'cashier.manage',
      'cashier.open_close',
      'reports.read',
    ],
  },
  {
    code: 'AUDITOR',
    name: 'Auditor Interno',
    description: 'Acceso de solo lectura a todos los módulos operativos y financieros con exportación de reportes y bitácora',
    base_role: 'AUDITOR',
    hierarchy_level: 50,
    color: 'slate',
    is_system: true,
    permissions: [
      'dashboard.read',
      'gantt.read',
      'reservations.read',
      'frontdesk.read',
      'rooms.read',
      'housekeeping.read',
      'guests.read',
      'billing.read',
      'sunat.read',
      'cashier.read',
      'reports.read',
      'reports.export',
      'staff.read',
      'roles.read',
      'audit.read',
    ],
  },
  {
    code: 'HOUSEKEEPING',
    name: 'Personal de Housekeeping',
    description: 'Actualización de limpieza de habitaciones y registro de novedades de mantenimiento',
    base_role: 'HOUSEKEEPING',
    hierarchy_level: 40,
    color: 'cyan',
    is_system: true,
    permissions: [
      'dashboard.read',
      'rooms.read',
      'housekeeping.read',
      'housekeeping.manage',
    ],
  },
];

export interface SeedHotelRbacResult {
  permissionsCount: number;
  rolesCount: number;
  linkedUsersCount: number;
}

/**
 * Idempotently seeds the per-hotel IAM matrix (37 granular permissions + 8 system roles)
 * and links legacy TenantUsers (role_id === null) to their corresponding HotelRole.
 * Never overwrites custom role permissions and NEVER creates fake rooms, guests or bookings.
 */
export async function seedHotelRbacFoundation(
  tenantPrisma: TenantPrismaClient,
): Promise<SeedHotelRbacResult> {
  // 1. Upsert all 37 granular hotel permissions
  const permCodeToId = new Map<string, string>();
  for (const perm of HOTEL_PERMISSIONS_CATALOG) {
    const upserted = await tenantPrisma.hotelPermission.upsert({
      where: { code: perm.code },
      update: {
        module: perm.module,
        action: perm.action,
        name: perm.name,
        description: perm.description,
      },
      create: {
        code: perm.code,
        module: perm.module,
        action: perm.action,
        name: perm.name,
        description: perm.description,
        is_system: true,
      },
    });
    permCodeToId.set(upserted.code, upserted.id);
  }

  // 2. Ensure all 8 default roles exist (only populate permissions when new or empty)
  const roleCodeToId = new Map<string, string>();
  for (const roleDef of HOTEL_DEFAULT_ROLES) {
    const existing = await tenantPrisma.hotelRole.findUnique({
      where: { code: roleDef.code },
      include: { _count: { select: { permissions: true } } },
    });

    let roleId: string;
    let shouldSeedPerms = false;

    if (!existing) {
      const created = await tenantPrisma.hotelRole.create({
        data: {
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
          base_role: roleDef.base_role,
          hierarchy_level: roleDef.hierarchy_level,
          color: roleDef.color,
          is_system: roleDef.is_system,
          is_active: true,
        },
      });
      roleId = created.id;
      shouldSeedPerms = true;
    } else {
      roleId = existing.id;
      shouldSeedPerms = existing._count.permissions === 0;
    }

    roleCodeToId.set(roleDef.code, roleId);

    if (shouldSeedPerms) {
      const links = roleDef.permissions
        .map((code) => permCodeToId.get(code))
        .filter((pid): pid is string => Boolean(pid))
        .map((permission_id) => ({ role_id: roleId, permission_id }));

      if (links.length > 0) {
        await tenantPrisma.hotelRolePermission.createMany({
          data: links,
          skipDuplicates: true,
        });
      }
    }
  }

  // 3. Link any legacy TenantUsers with role_id === null to their matching HotelRole
  const unlinkedUsers = await tenantPrisma.tenantUser.findMany({
    where: { role_id: null },
    select: { id: true, role: true },
  });

  let linkedUsersCount = 0;
  for (const user of unlinkedUsers) {
    const targetRoleId =
      roleCodeToId.get(String(user.role)) || roleCodeToId.get('RECEPCIONISTA');
    if (targetRoleId) {
      await tenantPrisma.tenantUser.update({
        where: { id: user.id },
        data: { role_id: targetRoleId },
      });
      linkedUsersCount += 1;
    }
  }

  const [permissionsCount, rolesCount] = await Promise.all([
    tenantPrisma.hotelPermission.count(),
    tenantPrisma.hotelRole.count(),
  ]);

  return {
    permissionsCount,
    rolesCount,
    linkedUsersCount,
  };
}
