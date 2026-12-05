import type { CompanyHotelSummary, UserSession } from '../stores/auth-store';

const TOKEN_PREFIX = 'pms_hotel_token_';
const USER_PREFIX = 'pms_hotel_user_';
export const HOTEL_SESSION_EVENT = 'pms-hotel-session-change';

function normalizeCode(hotelCode: string): string {
  return decodeURIComponent(hotelCode || '').trim().toUpperCase();
}

export function extractHotelCodeFromPathname(pathname?: string | null): string | null {
  if (!pathname) return null;
  const match = pathname.match(/^\/h\/([^/]+)(?:\/|$)/);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function isHotelAdminPath(pathname?: string | null): boolean {
  if (!pathname) return false;
  return /^\/h\/[^/]+\/admin(?:\/|$)/.test(pathname);
}

export function getHotelAdminBasePath(hotelCode: string): string {
  return `/h/${encodeURIComponent(hotelCode)}/admin`;
}

function notifyHotelSessionChange(hotelCode: string) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(HOTEL_SESSION_EVENT, { detail: { hotelCode } }));
  } catch {}
}

export function saveHotelSession(hotelCode: string, token: string, user: UserSession): void {
  if (typeof window === 'undefined' || !hotelCode) return;
  const key = normalizeCode(hotelCode);
  try {
    sessionStorage.setItem(`${TOKEN_PREFIX}${key}`, token);
    sessionStorage.setItem(`${USER_PREFIX}${key}`, JSON.stringify(user));
    notifyHotelSessionChange(key);
  } catch {}
}

export function getHotelSessionToken(hotelCode: string): string | null {
  if (typeof window === 'undefined' || !hotelCode) return null;
  const key = normalizeCode(hotelCode);
  try {
    const direct = sessionStorage.getItem(`${TOKEN_PREFIX}${key}`);
    if (direct) return direct;
    const companySession = findCompanySessionForHotel(hotelCode);
    return companySession?.token || null;
  } catch {
    return null;
  }
}

export function getHotelSessionUser(hotelCode: string): UserSession | null {
  if (typeof window === 'undefined' || !hotelCode) return null;
  const key = normalizeCode(hotelCode);
  try {
    const raw = sessionStorage.getItem(`${USER_PREFIX}${key}`);
    if (raw) {
      return JSON.parse(raw) as UserSession;
    }
    const companySession = findCompanySessionForHotel(hotelCode);
    return companySession?.user || null;
  } catch {
    return null;
  }
}

/**
 * Busca en el sessionStorage de ESTA pestaña una sesión activa de COMPANY_SUPERADMIN / COMPANY_ADMIN
 * que tenga acceso a `hotelCode` dentro de sus `companyHotels`.
 * NUNCA lee ni toca `localStorage` de la Plataforma Central.
 */
export function findCompanySessionForHotel(
  hotelCode: string,
): { token: string; user: UserSession } | null {
  if (typeof window === 'undefined' || !hotelCode) return null;
  const target = normalizeCode(hotelCode);
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (!k || !k.startsWith(USER_PREFIX)) continue;
      const sourceCode = k.slice(USER_PREFIX.length);
      const userRaw = sessionStorage.getItem(k);
      const token = sessionStorage.getItem(`${TOKEN_PREFIX}${sourceCode}`);
      if (!userRaw || !token) continue;

      const parsed = JSON.parse(userRaw) as UserSession;
      if (!parsed?.isCompanyAdmin) continue;

      const hotels: CompanyHotelSummary[] = Array.isArray(parsed.companyHotels)
        ? parsed.companyHotels
        : [];
      const matched = hotels.find(
        (h) => normalizeCode(h.code) === target || normalizeCode(h.id) === target,
      );
      if (matched) {
        const adaptedUser: UserSession = {
          ...parsed,
          hotelId: matched.id,
          hotelCode: matched.code,
          hotelName: matched.name,
        };
        sessionStorage.setItem(`${TOKEN_PREFIX}${target}`, token);
        sessionStorage.setItem(`${USER_PREFIX}${target}`, JSON.stringify(adaptedUser));
        return { token, user: adaptedUser };
      }
    }
  } catch {}
  return null;
}

/**
 * Copia la sesión de COMPANY_SUPERADMIN desde la sede actual a otra sede de la MISMA empresa
 * dentro del sessionStorage de esta pestaña.
 */
export function copyCompanySessionToHotel(sourceHotelCode: string, targetHotelCode: string): boolean {
  if (typeof window === 'undefined' || !sourceHotelCode || !targetHotelCode) return false;
  const srcKey = normalizeCode(sourceHotelCode);
  const dstKey = normalizeCode(targetHotelCode);
  try {
    const token = sessionStorage.getItem(`${TOKEN_PREFIX}${srcKey}`);
    const userRaw = sessionStorage.getItem(`${USER_PREFIX}${srcKey}`);
    if (!token || !userRaw) return false;

    const user = JSON.parse(userRaw) as UserSession;
    if (!user?.isCompanyAdmin) return false;

    const matched = (user.companyHotels || []).find(
      (h) => normalizeCode(h.code) === dstKey || normalizeCode(h.id) === dstKey,
    );
    if (!matched) return false;

    const nextUser: UserSession = {
      ...user,
      hotelId: matched.id,
      hotelCode: matched.code,
      hotelName: matched.name,
    };
    saveHotelSession(dstKey, token, nextUser);
    return true;
  } catch {
    return false;
  }
}

/**
 * Limpia SOLO el sessionStorage de la sede/pestaña actual.
 * NUNCA toca localStorage de la Plataforma Central HQ.
 */
export function clearHotelSession(hotelCode?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (hotelCode) {
      const key = normalizeCode(hotelCode);
      const userRaw = sessionStorage.getItem(`${USER_PREFIX}${key}`);
      let isCompanyAdmin = false;
      try {
        isCompanyAdmin = Boolean(userRaw && (JSON.parse(userRaw) as UserSession)?.isCompanyAdmin);
      } catch {}

      if (isCompanyAdmin) {
        // Si es Company SuperAdmin cerrando sesión en esta pestaña, limpiar todas las claves de sedes de esta pestaña
        const keysToRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && (k.startsWith(TOKEN_PREFIX) || k.startsWith(USER_PREFIX))) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => sessionStorage.removeItem(k));
      } else {
        sessionStorage.removeItem(`${TOKEN_PREFIX}${key}`);
        sessionStorage.removeItem(`${USER_PREFIX}${key}`);
      }
      notifyHotelSessionChange(key);
      return;
    }

    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith(TOKEN_PREFIX) || k.startsWith(USER_PREFIX))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    notifyHotelSessionChange('');
  } catch {}
}

/**
 * Valida en vivo la sesión de sessionStorage de una sede contra GET /api/v1/auth/me.
 * Garantiza aislamiento estricto: rechaza GlobalUser de HQ o sesiones de otra empresa/sede.
 */
export async function verifyHotelSessionLive(
  hotelCode: string,
): Promise<{ valid: boolean; token?: string; user?: UserSession }> {
  const token = getHotelSessionToken(hotelCode);
  const cachedUser = getHotelSessionUser(hotelCode);
  if (!token) {
    return { valid: false };
  }

  const targetCode = normalizeCode(hotelCode);
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
    const res = await fetch(`${apiUrl}/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Hotel-ID': hotelCode,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    });

    if (res.status === 401 || res.status === 403) {
      clearHotelSession(hotelCode);
      return { valid: false };
    }

    if (!res.ok) {
      if (cachedUser) {
        return { valid: true, token, user: cachedUser };
      }
      return { valid: false };
    }

    const json = await res.json();
    const me = json?.data ?? json;
    if (!me || (!me.userId && !me.id && !me.email)) {
      clearHotelSession(hotelCode);
      return { valid: false };
    }

    // Strict isolation: HQ GlobalUser tokens are NEVER accepted in /h/[hotelCode]/admin
    if ((me.isGlobal === true && !me.isCompanyAdmin) || me.tokenScope === 'HQ') {
      clearHotelSession(hotelCode);
      return { valid: false };
    }

    const companyHotels: CompanyHotelSummary[] = Array.isArray(me.companyHotels)
      ? me.companyHotels
      : cachedUser?.companyHotels || [];

    // Verify membership for this hotel
    let matchedHotel: CompanyHotelSummary | undefined;
    if (me.isCompanyAdmin) {
      matchedHotel = companyHotels.find(
        (h) => normalizeCode(h.code) === targetCode || normalizeCode(h.id) === targetCode,
      );
      if (!matchedHotel && normalizeCode(me.hotelCode || '') !== targetCode) {
        clearHotelSession(hotelCode);
        return { valid: false };
      }
    } else {
      const userHotelCode = normalizeCode(me.hotelCode || cachedUser?.hotelCode || '');
      const userHotelId = normalizeCode(me.hotel_id || me.hotelId || cachedUser?.hotelId || '');
      if (userHotelCode && userHotelCode !== targetCode && userHotelId !== targetCode) {
        clearHotelSession(hotelCode);
        return { valid: false };
      }
    }

    const freshUser: UserSession = {
      id: me.userId || me.id || cachedUser?.id || '',
      email: me.email || cachedUser?.email || '',
      fullName: me.fullName || cachedUser?.fullName || 'Usuario de Sede',
      role: me.role || cachedUser?.role || 'RECEPCIONISTA',
      isGlobal: false,
      isCompanyAdmin: Boolean(me.isCompanyAdmin),
      hotelId: matchedHotel?.id || me.hotel_id || me.hotelId || cachedUser?.hotelId,
      hotelCode: matchedHotel?.code || me.hotelCode || hotelCode,
      hotelName: matchedHotel?.name || me.hotelName || cachedUser?.hotelName || hotelCode,
      companyId: me.companyId || cachedUser?.companyId,
      companyName: me.companyName || cachedUser?.companyName,
      companyHotels,
      assignedHotelIds: Array.isArray(me.assignedHotelIds)
        ? me.assignedHotelIds
        : cachedUser?.assignedHotelIds || [],
      roleId: me.roleId ?? cachedUser?.roleId,
      roleName: me.roleName ?? cachedUser?.roleName,
      profileId: me.profileId ?? cachedUser?.profileId,
      profileName: me.profileName ?? cachedUser?.profileName,
      profileScope: me.profileScope ?? cachedUser?.profileScope ?? (me.isCompanyAdmin ? 'HOLDING' : 'HOTEL'),
      allowedModules: Array.isArray(me.allowedModules)
        ? me.allowedModules
        : cachedUser?.allowedModules || ['dashboard'],
      permissions: Array.isArray(me.permissions)
        ? me.permissions
        : cachedUser?.permissions || [],
    };

    saveHotelSession(hotelCode, token, freshUser);
    return { valid: true, token, user: freshUser };
  } catch {
    if (cachedUser) {
      return { valid: true, token, user: cachedUser };
    }
    return { valid: false };
  }
}
