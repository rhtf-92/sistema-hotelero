export const HOTEL_MODULE_ORDER = [
  'dashboard',
  'gantt',
  'frontdesk',
  'rooms',
  'housekeeping',
  'billing',
  'sunat',
  'cashier',
  'reports',
  'staff',
] as const;

export function deriveAllowedModulesFromPermissions(permissionCodes: string[]): string[] {
  const modules = new Set<string>(['dashboard']);

  for (const raw of permissionCodes || []) {
    const code = (raw || '').trim().toLowerCase();
    if (!code) continue;
    const [prefix] = code.split('.');
    switch (prefix) {
      case 'dashboard':
        modules.add('dashboard');
        break;
      case 'gantt':
        modules.add('gantt');
        break;
      case 'reservations':
        modules.add('gantt');
        modules.add('frontdesk');
        break;
      case 'frontdesk':
      case 'guests':
        modules.add('frontdesk');
        break;
      case 'rooms':
        modules.add('rooms');
        break;
      case 'housekeeping':
        modules.add('housekeeping');
        break;
      case 'billing':
        modules.add('billing');
        break;
      case 'sunat':
        modules.add('sunat');
        break;
      case 'cashier':
        modules.add('cashier');
        break;
      case 'reports':
        modules.add('reports');
        break;
      case 'staff':
      case 'users':
      case 'roles':
      case 'audit':
        modules.add('staff');
        break;
      default:
        break;
    }
  }

  return HOTEL_MODULE_ORDER.filter((m) => modules.has(m));
}

export interface TenantEffectivePermissionsResult {
  fromRole: string[];
  directAllow: string[];
  directDeny: string[];
  effective: string[];
  allowedModules: string[];
}

/**
 * Pure RBAC resolver for a hotel TenantUser:
 * effective = (role.permissions ∪ direct ALLOW) \ direct DENY
 * Always includes 'dashboard.read' when user has any permission or is active.
 */
export function computeTenantEffectivePermissions(user: {
  is_active?: boolean;
  rbac_role?: {
    is_active?: boolean;
    permissions?: Array<{ permission?: { code: string } | null }>;
  } | null;
  direct_permissions?: Array<{
    effect?: 'ALLOW' | 'DENY' | string;
    permission?: { code: string } | null;
  }> | null;
}): TenantEffectivePermissionsResult {
  const fromRoleSet = new Set<string>();
  if (user?.rbac_role && user.rbac_role.is_active !== false) {
    for (const rp of user.rbac_role.permissions || []) {
      if (rp?.permission?.code) {
        fromRoleSet.add(rp.permission.code);
      }
    }
  }

  const allowSet = new Set<string>();
  const denySet = new Set<string>();
  for (const dp of user?.direct_permissions || []) {
    const code = dp?.permission?.code;
    if (!code) continue;
    if (String(dp.effect || 'ALLOW').toUpperCase() === 'DENY') {
      denySet.add(code);
    } else {
      allowSet.add(code);
    }
  }

  const effectiveSet = new Set<string>();
  for (const code of fromRoleSet) effectiveSet.add(code);
  for (const code of allowSet) effectiveSet.add(code);
  for (const code of denySet) effectiveSet.delete(code);

  if (effectiveSet.size > 0 || user?.is_active !== false) {
    effectiveSet.add('dashboard.read');
  }

  const effective = Array.from(effectiveSet).sort();

  return {
    fromRole: Array.from(fromRoleSet).sort(),
    directAllow: Array.from(allowSet).sort(),
    directDeny: Array.from(denySet).sort(),
    effective,
    allowedModules: deriveAllowedModulesFromPermissions(effective),
  };
}
