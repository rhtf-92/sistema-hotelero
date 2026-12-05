import { create } from 'zustand';

export type UserRole =
  | 'SUPERADMIN'
  | 'SUPER_ADMIN'
  | 'GLOBAL_ADMIN'
  | 'ENTERPRISE_ADMIN'
  | 'COMPANY_SUPERADMIN'
  | 'COMPANY_ADMIN'
  | 'GERENTE'
  | 'RECEPCIONISTA'
  | 'HOUSEKEEPING'
  | 'CONTADOR'
  | 'AUDITOR'
  | 'HOTEL_MANAGER'
  | 'GUEST'
  | string;

export interface CompanyHotelSummary {
  id: string;
  code: string;
  name: string;
  city: string;
}

export interface UserSession {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isGlobal?: boolean;
  isCompanyAdmin?: boolean;
  tokenScope?: 'HQ' | 'HOTEL';
  hotelId?: string;
  hotelCode?: string;
  hotelName?: string;
  companyId?: string;
  companyName?: string;
  companyHotels?: CompanyHotelSummary[];
  assignedHotelIds: string[];
  roleId?: string;
  roleName?: string;
  profileId?: string;
  profileName?: string;
  profileScope?: 'GLOBAL' | 'HOLDING' | 'HOTEL' | string;
  allowedModules?: string[];
  permissions?: string[];
}

export function isValidHqUser(user: UserSession | null | undefined): boolean {
  if (!user) return false;
  const roleUpper = (user.role || '').toUpperCase();
  return (
    user.isGlobal === true &&
    !user.isCompanyAdmin &&
    roleUpper !== 'COMPANY_SUPERADMIN' &&
    roleUpper !== 'COMPANY_ADMIN' &&
    user.tokenScope !== 'HOTEL'
  );
}

function purgeHqLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    localStorage.removeItem('pms_active_hotel_code');
  } catch {}
}

interface AuthState {
  token: string | null;
  user: UserSession | null;
  isAuthenticated: boolean;
  sessionSynced: boolean;
  login: (token: string, user: UserSession) => boolean;
  logout: () => void;
  refreshSession: () => Promise<boolean>;
  hasRole: (roles: UserRole[]) => boolean;
  hasPermission: (permission: string) => boolean;
  canAccessHotel: (hotelId: string) => boolean;
}

function getInitialAuth(): { token: string | null; user: UserSession | null; isAuthenticated: boolean } {
  if (typeof window === 'undefined') {
    return { token: null, user: null, isAuthenticated: false };
  }
  try {
    const token = localStorage.getItem('auth_token');
    const userStr = localStorage.getItem('auth_user');
    const user = userStr ? (JSON.parse(userStr) as UserSession) : null;
    if (token && user && isValidHqUser(user)) {
      return { token, user, isAuthenticated: true };
    }
    if (token || userStr) {
      purgeHqLocalStorage();
    }
    return { token: null, user: null, isAuthenticated: false };
  } catch {
    purgeHqLocalStorage();
    return { token: null, user: null, isAuthenticated: false };
  }
}

const initialAuth = getInitialAuth();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initialAuth.token,
  user: initialAuth.user,
  isAuthenticated: initialAuth.isAuthenticated,
  sessionSynced: false,

  login: (token, user) => {
    if (!isValidHqUser(user)) {
      purgeHqLocalStorage();
      set({ token: null, user: null, isAuthenticated: false, sessionSynced: false });
      return false;
    }
    const hqUser: UserSession = { ...user, isGlobal: true, isCompanyAdmin: false, tokenScope: 'HQ' };
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('auth_token', token);
        localStorage.setItem('auth_user', JSON.stringify(hqUser));
        localStorage.removeItem('pms_active_hotel_code');
      } catch {}
    }
    set({ token, user: hqUser, isAuthenticated: true, sessionSynced: true });
    return true;
  },

  logout: () => {
    purgeHqLocalStorage();
    set({ token: null, user: null, isAuthenticated: false, sessionSynced: false });
  },

  refreshSession: async () => {
    const currentToken =
      get().token || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null);
    if (!currentToken) {
      get().logout();
      return false;
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const res = await fetch(`${apiUrl}/auth/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${currentToken}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
      });

      if (res.status === 401 || res.status === 403) {
        get().logout();
        return false;
      }

      if (!res.ok) {
        set({ sessionSynced: true });
        return isValidHqUser(get().user);
      }

      const json = await res.json();
      const me = json?.data ?? json;
      if (!me || (!me.userId && !me.id && !me.email)) {
        set({ sessionSynced: true });
        return isValidHqUser(get().user);
      }

      const prevUser = get().user;
      const updatedUser: UserSession = {
        id: me.userId || me.id || prevUser?.id || '',
        email: me.email || prevUser?.email || '',
        fullName: me.fullName || prevUser?.fullName || 'Usuario',
        role: me.role || prevUser?.role || 'GUEST',
        isGlobal: me.isGlobal ?? false,
        isCompanyAdmin: Boolean(me.isCompanyAdmin),
        tokenScope: me.tokenScope,
        hotelId: me.hotel_id || me.hotelId || prevUser?.hotelId,
        hotelCode: me.hotelCode || prevUser?.hotelCode,
        hotelName: me.hotelName || prevUser?.hotelName,
        companyId: me.companyId || prevUser?.companyId,
        companyName: me.companyName || prevUser?.companyName,
        assignedHotelIds: Array.isArray(me.assignedHotelIds)
          ? me.assignedHotelIds
          : prevUser?.assignedHotelIds || [],
        roleId: me.roleId ?? prevUser?.roleId,
        roleName: me.roleName ?? prevUser?.roleName,
        profileId: me.profileId ?? prevUser?.profileId,
        profileName: me.profileName ?? prevUser?.profileName,
        profileScope: me.profileScope ?? prevUser?.profileScope ?? 'GLOBAL',
        allowedModules: Array.isArray(me.allowedModules)
          ? me.allowedModules
          : prevUser?.allowedModules || ['dashboard'],
        permissions: Array.isArray(me.permissions)
          ? me.permissions
          : prevUser?.permissions || [],
      };

      if (!isValidHqUser(updatedUser)) {
        get().logout();
        return false;
      }

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('auth_user', JSON.stringify(updatedUser));
        } catch {}
      }

      set({
        token: currentToken,
        user: updatedUser,
        isAuthenticated: true,
        sessionSynced: true,
      });
      return true;
    } catch {
      // Network hiccup: keep existing cached session only if valid HQ user
      set({ sessionSynced: true });
      return isValidHqUser(get().user);
    }
  },

  hasRole: (roles) => {
    const { user } = get();
    if (!user) return false;
    if (user.role === 'SUPERADMIN' || user.role === 'SUPER_ADMIN') return true;
    return roles.includes(user.role);
  },

  hasPermission: (permission) => {
    const { user } = get();
    if (!user) return false;
    if (user.role === 'SUPERADMIN' || user.role === 'SUPER_ADMIN') return true;
    if (user.permissions?.includes('*')) return true;
    return Boolean(user.permissions?.includes(permission));
  },

  canAccessHotel: (hotelId) => {
    const { user } = get();
    if (!user) return false;
    if (user.role === 'SUPERADMIN' || user.role === 'SUPER_ADMIN') return true;
    return user.assignedHotelIds?.includes(hotelId) || user.hotelId === hotelId;
  },
}));
