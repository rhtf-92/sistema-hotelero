export interface ResolvePageTitleInput {
  pathname?: string | null;
  platformName?: string | null;
  platformTagline?: string | null;
  hotelCode?: string | null;
  hotelName?: string | null;
}

const HOTEL_ROUTE_PREFIX_REGEX = /^\/h\/([^/]+)(\/.*)?$/;

/**
 * Resolves the exact dynamic browser <title> for any route in the application:
 * - Hotel routes (/h/[code]*): NEVER display the Central HQ platform name.
 * - Central HQ routes (/, /login, /admin/*, /check-reservation, /booking): display
 *   the dynamic PlatformSettings name & section title.
 */
export function resolvePageTitle({
  pathname,
  platformName,
  platformTagline,
  hotelCode,
  hotelName,
}: ResolvePageTitleInput): string {
  const rawPath = (pathname || '/').split('?')[0].split('#')[0];
  const normalizedPath = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '');

  // 1. Hotel property routes (/h/[code]*)
  const hotelMatch = normalizedPath.match(HOTEL_ROUTE_PREFIX_REGEX);
  if (hotelMatch) {
    let extractedCode = hotelMatch[1];
    try {
      extractedCode = decodeURIComponent(hotelMatch[1]);
    } catch {}
    const code = (hotelCode || extractedCode).trim().toUpperCase();
    const cleanHotelName = hotelName?.trim();
    const hotelBrand = cleanHotelName ? `${cleanHotelName} (${code})` : `Sede ${code}`;
    const subpath = (hotelMatch[2] || '').replace(/\/+$/, '');

    if (!subpath || subpath === '/') {
      return `Portal de Sede · ${hotelBrand}`;
    }
    if (subpath === '/login') {
      return `Iniciar Sesión · ${hotelBrand}`;
    }
    if (subpath === '/admin' || subpath === '/admin/dashboard') {
      return `Dashboard Operativo · ${hotelBrand}`;
    }
    if (subpath === '/admin/staff') {
      return `Usuarios, Roles & Permisos · ${hotelBrand}`;
    }
    if (subpath === '/admin/rooms') {
      return `Habitaciones & Tarifas · ${hotelBrand}`;
    }
    if (subpath === '/admin/gantt') {
      return `Matriz Gantt · ${hotelBrand}`;
    }
    if (subpath === '/admin/frontdesk') {
      return `Mostrador Express · ${hotelBrand}`;
    }
    if (subpath === '/admin/housekeeping') {
      return `Housekeeping · ${hotelBrand}`;
    }
    if (subpath === '/admin/billing') {
      return `Folios & Minibar POS · ${hotelBrand}`;
    }
    if (subpath.startsWith('/admin/billing/')) {
      return `Detalle de Folio · ${hotelBrand}`;
    }
    if (subpath === '/admin/sunat') {
      return `Facturación SUNAT · ${hotelBrand}`;
    }
    if (subpath === '/admin/cashier') {
      return `Caja Chica & Turnos · ${hotelBrand}`;
    }
    if (subpath === '/admin/reports') {
      return `Reportes & SIRE RVIE · ${hotelBrand}`;
    }

    return `Panel Hotelero · ${hotelBrand}`;
  }

  // 2. Central HQ routes
  const hqBrand = platformName?.trim() || 'Plataforma PMS';
  const tagline = platformTagline?.trim() || 'Consola Central';

  if (normalizedPath === '/' || normalizedPath === '') {
    return `${hqBrand} · ${tagline}`;
  }
  if (normalizedPath === '/login') {
    return `Iniciar Sesión · ${hqBrand}`;
  }
  if (normalizedPath === '/check-reservation') {
    return `Consultar Reserva · ${hqBrand}`;
  }
  if (normalizedPath === '/booking') {
    return `Reservas en Línea · ${hqBrand}`;
  }
  if (normalizedPath === '/admin' || normalizedPath === '/admin/dashboard') {
    return `Dashboard Ejecutivo · ${hqBrand}`;
  }
  if (normalizedPath === '/admin/superadmin') {
    return `Consola Multi-Empresa · ${hqBrand}`;
  }
  if (normalizedPath === '/admin/iam') {
    return `Centro IAM & Seguridad · ${hqBrand}`;
  }
  if (normalizedPath === '/admin/settings') {
    return `Configuración General · ${hqBrand}`;
  }

  return hqBrand;
}
