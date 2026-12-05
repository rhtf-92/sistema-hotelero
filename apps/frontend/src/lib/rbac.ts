import type { UserSession } from '../stores/auth-store';

export interface RoutePolicy {
  prefix: string;
  modules?: string[];
  permissions?: string[];
  alwaysAllowed?: boolean;
}

/**
 * Route-level RBAC policies for Central Platform HQ (/admin/*).
 * /admin/dashboard is ALWAYS allowed for any authenticated user.
 */
export const ROUTE_POLICIES: RoutePolicy[] = [
  {
    prefix: '/admin/dashboard',
    alwaysAllowed: true,
  },
  {
    prefix: '/admin/superadmin',
    modules: ['companies', 'hotels', 'subscriptions'],
    permissions: [
      'companies.read',
      'companies.manage',
      'hotels.read',
      'hotels.provision',
      'hotels.manage',
      'subscriptions.manage',
    ],
  },
  {
    prefix: '/admin/iam',
    modules: ['iam', 'audit'],
    permissions: [
      'users.read',
      'users.create',
      'users.update',
      'users.delete',
      'profiles.read',
      'profiles.manage',
      'roles.read',
      'roles.manage',
      'permissions.read',
      'permissions.manage',
      'audit.read',
    ],
  },
  {
    prefix: '/admin/settings',
    modules: ['settings', 'companies', 'subscriptions'],
    permissions: ['system.settings', 'subscriptions.manage'],
  },
  {
    prefix: '/admin/gantt',
    modules: ['gantt'],
    permissions: ['reservations.read', 'reservations.manage'],
  },
  {
    prefix: '/admin/frontdesk',
    modules: ['frontdesk'],
    permissions: ['frontdesk.read', 'reservations.read', 'reservations.manage'],
  },
  {
    prefix: '/admin/rooms',
    modules: ['rooms'],
    permissions: ['rooms.read', 'rooms.manage'],
  },
  {
    prefix: '/admin/housekeeping',
    modules: ['housekeeping'],
    permissions: ['housekeeping.read', 'housekeeping.manage'],
  },
  {
    prefix: '/admin/billing',
    modules: ['billing'],
    permissions: ['billing.read', 'billing.manage'],
  },
  {
    prefix: '/admin/sunat',
    modules: ['sunat'],
    permissions: ['sunat.read', 'sunat.manage', 'billing.manage'],
  },
  {
    prefix: '/admin/cashier',
    modules: ['cashier'],
    permissions: ['cashier.read', 'cashier.manage'],
  },
  {
    prefix: '/admin/reports',
    modules: ['reports', 'audit'],
    permissions: ['reports.read', 'audit.read'],
  },
  {
    prefix: '/admin/staff',
    modules: ['staff'],
    permissions: ['staff.read', 'users.manage', 'roles.read', 'roles.manage', 'hotels.manage', 'staff.manage'],
  },
];

export function isSuperAdmin(user: UserSession | null | undefined): boolean {
  if (!user) return false;
  const roleUpper = (user.role || '').toUpperCase();
  return (
    roleUpper === 'SUPERADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    Boolean(user.permissions?.includes('*'))
  );
}

export function hasPermission(user: UserSession | null | undefined, code: string): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (!Array.isArray(user.permissions) || user.permissions.length === 0) return false;
  if (user.permissions.includes(code)) return true;
  // Support module wildcard e.g. "users.*" or "users.manage"
  const [mod] = code.split('.');
  if (mod && user.permissions.includes(`${mod}.*`)) return true;
  return false;
}

export function hasAnyPermission(user: UserSession | null | undefined, codes: string[]): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (!codes || codes.length === 0) return true;
  return codes.some((code) => hasPermission(user, code));
}

export function canAccessModule(user: UserSession | null | undefined, moduleKey: string): boolean {
  if (!user) return false;
  if (moduleKey === 'dashboard') return true;
  if (isSuperAdmin(user)) return true;
  if (!Array.isArray(user.allowedModules) || user.allowedModules.length === 0) {
    return false;
  }
  return user.allowedModules.includes('*') || user.allowedModules.includes(moduleKey);
}

export function canAccessAnyModule(user: UserSession | null | undefined, moduleKeys: string[]): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (!moduleKeys || moduleKeys.length === 0) return true;
  return moduleKeys.some((m) => canAccessModule(user, m));
}

const HQ_ONLY_PREFIXES = ['/admin/superadmin', '/admin/iam', '/admin/settings'];
const HOTEL_ONLY_PREFIXES = [
  '/admin/gantt',
  '/admin/frontdesk',
  '/admin/rooms',
  '/admin/housekeeping',
  '/admin/billing',
  '/admin/sunat',
  '/admin/cashier',
  '/admin/reports',
  '/admin/staff',
];

export function canAccessRoute(user: UserSession | null | undefined, pathname: string | null | undefined): boolean {
  if (!user) return false;

  const rawPath = pathname || '';
  const isHotelRoute = /^\/h\/[^/]+\/admin(?:\/|$)/.test(rawPath);
  const roleUpper = (user.role || '').toUpperCase();
  const isHqGlobalUser =
    user.isGlobal === true &&
    !user.isCompanyAdmin &&
    roleUpper !== 'COMPANY_SUPERADMIN' &&
    roleUpper !== 'COMPANY_ADMIN' &&
    user.tokenScope !== 'HOTEL';

  // Normalize /h/[hotelCode]/admin/... -> /admin/... for policy evaluation
  const normalizedPath = isHotelRoute
    ? rawPath.replace(/^\/h\/[^/]+\/admin(?=\/|$)/, '/admin')
    : rawPath;

  if (isHotelRoute) {
    // 1. HQ GlobalUsers NEVER operate inside isolated /h/[hotelCode]/admin/* panels
    if (isHqGlobalUser) {
      return false;
    }
    // 2. HQ-only routes are NEVER accessible inside /h/[hotelCode]/admin/*
    if (HQ_ONLY_PREFIXES.some((p) => normalizedPath === p || normalizedPath.startsWith(`${p}/`))) {
      return false;
    }
    // 3. Hotel dashboard is always allowed for authenticated hotel/company users
    if (
      !normalizedPath ||
      normalizedPath === '/admin' ||
      normalizedPath === '/admin/' ||
      normalizedPath.startsWith('/admin/dashboard')
    ) {
      return true;
    }
  } else {
    // Central HQ (/admin/*) is 100% EXCLUSIVE to valid HQ GlobalUsers (even for /admin/dashboard!)
    if (!isHqGlobalUser) {
      return false;
    }
    // Operational hotel-only routes NEVER operate directly under /admin/*
    if (HOTEL_ONLY_PREFIXES.some((p) => normalizedPath === p || normalizedPath.startsWith(`${p}/`))) {
      return false;
    }
    if (
      !normalizedPath ||
      normalizedPath === '/admin' ||
      normalizedPath === '/admin/' ||
      normalizedPath.startsWith('/admin/dashboard')
    ) {
      return true;
    }
    if (isSuperAdmin(user)) return true;
  }

  const matchedPolicy = ROUTE_POLICIES.find(
    (p) => normalizedPath === p.prefix || normalizedPath.startsWith(`${p.prefix}/`),
  );

  if (!matchedPolicy) {
    // Unknown admin route: allow only if superadmin (already handled above)
    return false;
  }

  if (matchedPolicy.alwaysAllowed) return true;

  const hasModulesInfo = Array.isArray(user.allowedModules) && user.allowedModules.length > 0;
  const hasPermsInfo = Array.isArray(user.permissions) && user.permissions.length > 0;

  const moduleOk = matchedPolicy.modules
    ? hasModulesInfo
      ? canAccessAnyModule(user, matchedPolicy.modules)
      : false
    : true;

  const permOk = matchedPolicy.permissions
    ? hasPermsInfo
      ? hasAnyPermission(user, matchedPolicy.permissions)
      : false
    : true;

  // Require BOTH profile module authorization AND role/direct permission when both are defined
  if (matchedPolicy.modules && matchedPolicy.permissions) {
    if (hasModulesInfo && hasPermsInfo) {
      return moduleOk && permOk;
    }
    return hasModulesInfo ? moduleOk : permOk;
  }

  return moduleOk && permOk;
}
