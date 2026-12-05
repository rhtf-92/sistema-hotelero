import { apiClient } from './api-client';

export interface SunatRucLookupResult {
  ruc: string;
  razonSocial: string;
  tradeName?: string | null;
  estado?: string | null;
  condicion?: string | null;
  country?: string | null;
  department?: string | null;
  province?: string | null;
  district?: string | null;
  address?: string | null;
  ubigeo?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  source?: string | null;
  cached?: boolean;
  verifiedAt?: string | null;
}

export interface GeoReverseResult {
  latitude: number;
  longitude: number;
  postalCode?: string | null;
  country?: string | null;
  department?: string | null;
  province?: string | null;
  district?: string | null;
  address?: string | null;
  displayName?: string | null;
  source?: string | null;
}

export interface UbigeoDepartmentItem {
  code: string;
  name: string;
  postalPrefix?: string | null;
}

export interface UbigeoProvinceItem {
  code: string;
  departmentCode: string;
  name: string;
}

export interface UbigeoDistrictItem {
  code: string;
  provinceCode: string;
  departmentCode: string;
  name: string;
  postalCode?: string | null;
}

export interface UbigeoResolveResult {
  department: { code: string; name: string } | null;
  province: { code: string; name: string } | null;
  district: { code: string; name: string; postalCode?: string | null } | null;
}

/**
 * Valida un RUC peruano de 11 dígitos usando prefijo oficial (10, 15, 17, 20)
 * y dígito verificador Módulo 11 de SUNAT.
 */
export function isValidPeruvianRuc(ruc: string): boolean {
  const clean = (ruc || '').replace(/\D/g, '');
  if (!/^(10|15|17|20)\d{9}$/.test(clean)) return false;

  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(clean[i]) * weights[i];
  }
  const remainder = 11 - (sum % 11);
  const checkDigit = remainder === 10 ? 0 : remainder === 11 ? 1 : remainder;
  return checkDigit === Number(clean[10]);
}

/**
 * Genera una sugerencia limpia de Nombre Comercial removiendo sufijos societarios comunes
 * (S.A.C., S.A., S.R.L., E.I.R.L., etc.) y formateando en Title Case.
 */
export function suggestTradeNameFromRazonSocial(razonSocial: string): string {
  if (!razonSocial) return '';
  const cleaned = razonSocial
    .replace(/\b(S\.?\s*A\.?\s*C\.?|S\.?\s*A\.?\s*A\.?|S\.?\s*A\.?|S\.?\s*R\.?\s*L\.?|E\.?\s*I\.?\s*R\.?\s*L\.?|S\.?\s*C\.?\s*R\.?\s*L\.?)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return razonSocial.trim();
  // Si viene todo en mayúsculas, convertir a Title Case amigable
  if (cleaned === cleaned.toUpperCase()) {
    return cleaned
      .toLowerCase()
      .replace(/(^|\s|-)([a-zñáéíóúü])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
  }
  return cleaned;
}

export function getSunatStatusTone(
  status?: string | null,
  condition?: string | null,
): 'healthy' | 'warning' | 'danger' {
  const s = (status || '').trim().toUpperCase();
  const c = (condition || '').trim().toUpperCase();
  if (s === 'ACTIVO' && (!c || c === 'HABIDO')) {
    return 'healthy';
  }
  if (s.includes('BAJA') || s.includes('INACTIVO') || c.includes('NO HABIDO')) {
    return 'danger';
  }
  return 'warning';
}

export async function lookupSunatRuc(ruc: string): Promise<SunatRucLookupResult> {
  const clean = ruc.replace(/\D/g, '');
  return apiClient.get<SunatRucLookupResult>(`/sunat/ruc/${clean}`);
}

export async function reverseGeocodeCoords(lat: number, lon: number): Promise<GeoReverseResult> {
  return apiClient.get<GeoReverseResult>(
    `/geo/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
  );
}

export function requestBrowserGpsCoords(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Tu navegador no soporta geolocalización GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: Number(position.coords.latitude.toFixed(7)),
          longitude: Number(position.coords.longitude.toFixed(7)),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Permiso de ubicación GPS denegado. Habilita la ubicación en tu navegador e intenta nuevamente.',
            ),
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('No se pudo determinar tu ubicación GPS actual.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Tiempo de espera agotado al obtener señal GPS (10s).'));
        } else {
          reject(new Error(err.message || 'Error al obtener coordenadas GPS.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  });
}

export async function fetchUbigeoDepartments(search?: string): Promise<UbigeoDepartmentItem[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  const data = await apiClient.get<UbigeoDepartmentItem[]>(`/geo/ubigeo/departments${qs}`);
  return Array.isArray(data) ? data : [];
}

export async function fetchUbigeoProvinces(
  departmentCode: string,
  search?: string,
): Promise<UbigeoProvinceItem[]> {
  if (!departmentCode) return [];
  const params = new URLSearchParams({ departmentCode });
  if (search) params.set('search', search);
  const data = await apiClient.get<UbigeoProvinceItem[]>(`/geo/ubigeo/provinces?${params.toString()}`);
  return Array.isArray(data) ? data : [];
}

export async function fetchUbigeoDistricts(
  provinceCode: string,
  search?: string,
): Promise<UbigeoDistrictItem[]> {
  if (!provinceCode) return [];
  const params = new URLSearchParams({ provinceCode });
  if (search) params.set('search', search);
  const data = await apiClient.get<UbigeoDistrictItem[]>(`/geo/ubigeo/districts?${params.toString()}`);
  return Array.isArray(data) ? data : [];
}

export async function resolveUbigeoByNames(params: {
  department?: string;
  province?: string;
  district?: string;
}): Promise<UbigeoResolveResult> {
  const qs = new URLSearchParams();
  if (params.department?.trim()) qs.set('department', params.department.trim());
  if (params.province?.trim()) qs.set('province', params.province.trim());
  if (params.district?.trim()) qs.set('district', params.district.trim());
  if (!qs.toString()) {
    return { department: null, province: null, district: null };
  }
  const data = await apiClient.get<UbigeoResolveResult>(`/geo/ubigeo/resolve?${qs.toString()}`);
  return data || { department: null, province: null, district: null };
}
