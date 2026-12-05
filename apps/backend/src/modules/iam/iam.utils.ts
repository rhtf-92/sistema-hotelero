export interface EffectivePermissionsBreakdown {
  effective: string[];
  fromRole: string[];
  fromProfile: string[];
  directAllow: string[];
  directDeny: string[];
  isSuperAdmin: boolean;
}

export interface GlobalUserWithRbac {
  role?: string | null;
  rbac_role?: {
    id: string;
    code: string;
    name: string;
    is_active?: boolean;
    permissions?: Array<{
      permission?: {
        code: string;
      } | null;
    }>;
  } | null;
  profile?: {
    id: string;
    code: string;
    name: string;
    is_active?: boolean;
    roles?: Array<{
      role?: {
        is_active?: boolean;
        permissions?: Array<{
          permission?: {
            code: string;
          } | null;
        }>;
      } | null;
    }>;
  } | null;
  direct_permissions?: Array<{
    effect: string;
    permission?: {
      code: string;
    } | null;
  }>;
}

/**
 * Computes effective permissions for a GlobalUser combining:
 * 1. Direct rbac_role permissions
 * 2. Profile -> linked roles -> permissions
 * 3. Direct UserPermission overrides (ALLOW adds, DENY revokes)
 */
export function computeEffectivePermissions(
  user: GlobalUserWithRbac,
): EffectivePermissionsBreakdown {
  const fromRoleSet = new Set<string>();
  const fromProfileSet = new Set<string>();
  const directAllowSet = new Set<string>();
  const directDenySet = new Set<string>();

  if (user.rbac_role && user.rbac_role.is_active !== false) {
    for (const rp of user.rbac_role.permissions || []) {
      if (rp.permission?.code) {
        fromRoleSet.add(rp.permission.code);
      }
    }
  }

  if (user.profile && user.profile.is_active !== false) {
    for (const pr of user.profile.roles || []) {
      const linkedRole = pr.role;
      if (linkedRole && linkedRole.is_active !== false) {
        for (const rp of linkedRole.permissions || []) {
          if (rp.permission?.code) {
            fromProfileSet.add(rp.permission.code);
          }
        }
      }
    }
  }

  for (const dp of user.direct_permissions || []) {
    const code = dp.permission?.code;
    if (!code) continue;
    if (dp.effect === 'DENY') {
      directDenySet.add(code);
    } else {
      directAllowSet.add(code);
    }
  }

  const combined = new Set<string>([
    ...fromRoleSet,
    ...fromProfileSet,
    ...directAllowSet,
  ]);
  for (const denied of directDenySet) {
    combined.delete(denied);
  }

  const isSuperAdmin =
    user.role === 'SUPERADMIN' || user.rbac_role?.code === 'SUPERADMIN';

  return {
    effective: Array.from(combined).sort(),
    fromRole: Array.from(fromRoleSet).sort(),
    fromProfile: Array.from(fromProfileSet).sort(),
    directAllow: Array.from(directAllowSet).sort(),
    directDeny: Array.from(directDenySet).sort(),
    isSuperAdmin,
  };
}
