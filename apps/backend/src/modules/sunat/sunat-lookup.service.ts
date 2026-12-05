import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';

export interface SunatRucLookupResult {
  ruc: string;
  razonSocial: string;
  tradeName: string | null;
  estado: string;
  condicion: string;
  country: string;
  department: string | null;
  province: string | null;
  district: string | null;
  address: string | null;
  ubigeo: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  source: string;
  cached: boolean;
  verifiedAt: string;
}

export interface ReniecDniLookupResult {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  nombreCompleto: string;
  estado: string;
  source: string;
  cached: boolean;
  verifiedAt: string;
}

export interface ReverseGeocodeResult {
  latitude: number;
  longitude: number;
  postalCode: string | null;
  country: string | null;
  department: string | null;
  province: string | null;
  district: string | null;
  address: string | null;
  displayName: string | null;
  source: string;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 7000;
const NOMINATIM_USER_AGENT = 'Hotel-PMS-Enterprise/2.5';
const RUC_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/**
 * Official MTC Perú postal codes by 2-digit department Ubigeo prefix
 */
const MTC_POSTAL_BY_DEPT_CODE: Record<string, string> = {
  '01': '01001', // Amazonas (Chachapoyas)
  '02': '02001', // Áncash (Huaraz)
  '03': '03001', // Apurímac (Abancay)
  '04': '04001', // Arequipa
  '05': '05001', // Ayacucho
  '06': '06001', // Cajamarca
  '07': '07001', // Callao
  '08': '08002', // Cusco
  '09': '09001', // Huancavelica
  '10': '10001', // Huánuco
  '11': '11001', // Ica
  '12': '12001', // Junín (Huancayo)
  '13': '13001', // La Libertad (Trujillo)
  '14': '14001', // Lambayeque (Chiclayo)
  '15': '15001', // Lima
  '16': '16001', // Loreto (Iquitos)
  '17': '17001', // Madre de Dios (Puerto Maldonado)
  '18': '18001', // Moquegua
  '19': '19001', // Pasco (Cerro de Pasco)
  '20': '20001', // Piura
  '21': '21001', // Puno
  '22': '22001', // San Martín (Moyobamba)
  '23': '23001', // Tacna
  '24': '24001', // Tumbes
  '25': '25001', // Ucayali (Callería / Pucallpa)
};

/**
 * Specific high-traffic Peruvian district Ubigeo -> MTC postal code overrides
 */
const MTC_POSTAL_BY_UBIGEO: Record<string, string> = {
  '150101': '15001', // Lima Cercado
  '150104': '15063', // Barranco
  '150114': '15026', // La Molina
  '150115': '15033', // La Victoria
  '150116': '15046', // Lince
  '150122': '15074', // Miraflores
  '150130': '15036', // San Borja
  '150131': '15073', // San Isidro
  '150140': '15023', // Santiago de Surco
  '150141': '15038', // Surquillo
  '220901': '22201', // Tarapoto (San Martín)
  '250101': '25001', // Callería / Pucallpa (Ucayali)
  '250105': '25004', // Yarinacocha (Ucayali)
  '250107': '25002', // Manantay (Ucayali)
  '080101': '08002', // Cusco
  '080108': '08003', // Wanchaq
  '040101': '04001', // Arequipa
  '040126': '04013', // Yanahuara
};

const MTC_POSTAL_BY_DEPT_NAME: Record<string, string> = {
  amazonas: '01001',
  ancash: '02001',
  apurimac: '03001',
  arequipa: '04001',
  ayacucho: '05001',
  cajamarca: '06001',
  callao: '07001',
  cusco: '08002',
  cuzco: '08002',
  huancavelica: '09001',
  huanuco: '10001',
  ica: '11001',
  junin: '12001',
  'la libertad': '13001',
  lambayeque: '14001',
  lima: '15001',
  loreto: '16001',
  'madre de dios': '17001',
  moquegua: '18001',
  pasco: '19001',
  piura: '20001',
  puno: '21001',
  'san martin': '22001',
  tacna: '23001',
  tumbes: '24001',
  ucayali: '25001',
};

const MTC_POSTAL_BY_DISTRICT_NAME: Record<string, string> = {
  miraflores: '15074',
  'san isidro': '15073',
  barranco: '15063',
  'san borja': '15036',
  'santiago de surco': '15023',
  surco: '15023',
  calleria: '25001',
  pucallpa: '25001',
  yarinacocha: '25004',
  tarapoto: '22201',
  iquitos: '16001',
  trujillo: '13001',
  chiclayo: '14001',
  huancayo: '12001',
};

/**
 * Official Peruvian RUC validator (11 digits, prefix 10|15|17|20, Modulo 11 check digit)
 */
export function isValidPeruvianRuc(ruc: string): boolean {
  const clean = (ruc || '').trim();
  if (!/^(10|15|17|20)\d{9}$/.test(clean)) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(clean[i]) * RUC_WEIGHTS[i];
  }
  const remainder = sum % 11;
  const diff = 11 - remainder;
  const expectedDigit = diff === 10 ? 0 : diff === 11 ? 1 : diff;

  return Number(clean[10]) === expectedDigit;
}

/**
 * Official Peruvian DNI validator (exactly 8 numeric digits)
 */
export function isValidPeruvianDni(dni: string): boolean {
  const clean = (dni || '').trim();
  return /^\d{8}$/.test(clean);
}

function isConfiguredRealUrl(rawUrl?: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  if (/(placeholder|mock|changeme|your[_-]?|xxxx|<|>)/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function buildDniProviderUrl(baseUrl: string, cleanDni: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (trimmed.includes('{dni}')) {
    return trimmed.replace(/\{dni\}/g, cleanDni);
  }
  if (/[?&]numero=$/i.test(trimmed)) {
    return `${trimmed}${cleanDni}`;
  }
  if (trimmed.includes('?')) {
    return trimmed.includes('numero=') ? trimmed : `${trimmed}&numero=${cleanDni}`;
  }
  if (trimmed.endsWith('/dni') && !/apis\.net\.pe|decolecta\.com/i.test(trimmed)) {
    return `${trimmed}/${cleanDni}`;
  }
  return `${trimmed}?numero=${cleanDni}`;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanSunatText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed === '-' || trimmed === '--' || trimmed.toUpperCase() === 'SIN DATO') {
    return null;
  }
  return trimmed;
}

function toTitleCaseEs(value: string | null): string | null {
  if (!value) return null;
  const smallWords = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en']);
  return value
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((word, idx) =>
      idx > 0 && smallWords.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

function suggestTradeName(razonSocial: string): string | null {
  if (!razonSocial) return null;
  const stripped = razonSocial
    .replace(
      /\b(S\.?A\.?C\.?|S\.?A\.?A\.?|S\.?A\.?|E\.?I\.?R\.?L\.?|S\.?R\.?L\.?|S\.?C\.?R\.?L\.?)\b\.?/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || null;
}

export function resolvePeruPostalCode(
  ubigeo?: string | null,
  department?: string | null,
  district?: string | null,
): string | null {
  const cleanUbigeo = (ubigeo || '').replace(/\D/g, '');
  if (cleanUbigeo.length === 6) {
    if (MTC_POSTAL_BY_UBIGEO[cleanUbigeo]) {
      return MTC_POSTAL_BY_UBIGEO[cleanUbigeo];
    }
    const deptPrefix = cleanUbigeo.slice(0, 2);
    if (MTC_POSTAL_BY_DEPT_CODE[deptPrefix]) {
      return MTC_POSTAL_BY_DEPT_CODE[deptPrefix];
    }
  }

  if (district) {
    const key = stripDiacritics(district);
    if (MTC_POSTAL_BY_DISTRICT_NAME[key]) {
      return MTC_POSTAL_BY_DISTRICT_NAME[key];
    }
  }

  if (department) {
    const key = stripDiacritics(department)
      .replace(/^departamento de\s+/, '')
      .replace(/^region\s+/, '')
      .replace(/^provincia constitucional del\s+/, '');
    if (MTC_POSTAL_BY_DEPT_NAME[key]) {
      return MTC_POSTAL_BY_DEPT_NAME[key];
    }
  }

  return null;
}

@Injectable()
export class SunatLookupService {
  private readonly logger = new Logger(SunatLookupService.name);
  private readonly rucCache = new Map<string, { data: SunatRucLookupResult; expiresAt: number }>();
  private readonly dniCache = new Map<string, { data: ReniecDniLookupResult; expiresAt: number }>();
  private readonly geoCache = new Map<string, { data: ReverseGeocodeResult; expiresAt: number }>();

  constructor(
    @Optional() private readonly connectionManager?: ConnectionManagerService,
  ) {}

  private async lookupUbigeoPostalFromDb(
    ubigeo: string | null,
    department: string | null,
    district: string | null,
  ): Promise<{
    ubigeo: string | null;
    postalCode: string | null;
    department: string | null;
    province: string | null;
    district: string | null;
  } | null> {
    try {
      const controlPrisma: any = this.connectionManager?.getControlClient?.();
      if (!controlPrisma?.ubigeoDistrict) return null;

      if (ubigeo && /^\d{6}$/.test(ubigeo) && controlPrisma.ubigeoDistrict.findUnique) {
        const row = await controlPrisma.ubigeoDistrict.findUnique({
          where: { code: ubigeo },
          include: {
            province: {
              include: {
                department: true,
              },
            },
          },
        });
        if (row) {
          return {
            ubigeo: row.code,
            postalCode: row.postal_code ?? row.province?.department?.postal_prefix ?? null,
            department: row.province?.department?.name ?? null,
            province: row.province?.name ?? null,
            district: row.name ?? null,
          };
        }
      }

      if (district && controlPrisma.ubigeoDistrict.findMany) {
        const normDist = stripDiacritics(district);
        const normDept = department ? stripDiacritics(department) : '';
        const rows: any[] = await controlPrisma.ubigeoDistrict.findMany({
          include: {
            province: {
              include: {
                department: true,
              },
            },
          },
        });
        const matched = rows.find((r) => {
          const distMatch = stripDiacritics(r.name || '') === normDist;
          if (!distMatch) return false;
          if (!normDept) return true;
          return stripDiacritics(r.province?.department?.name || '') === normDept;
        });
        if (matched) {
          return {
            ubigeo: matched.code,
            postalCode: matched.postal_code ?? matched.province?.department?.postal_prefix ?? null,
            department: matched.province?.department?.name ?? null,
            province: matched.province?.name ?? null,
            district: matched.name ?? null,
          };
        }
      }
    } catch (err: any) {
      this.logger.debug(`Could not enrich SUNAT postal/ubigeo from Control DB: ${err?.message}`);
    }
    return null;
  }

  isValidPeruvianRuc(ruc: string): boolean {
    return isValidPeruvianRuc(ruc);
  }

  isValidPeruvianDni(dni: string): boolean {
    return isValidPeruvianDni(dni);
  }

  private async fetchJsonWithTimeout(
    url: string,
    headers: Record<string, string> = {},
    timeoutMs = FETCH_TIMEOUT_MS,
  ): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...headers,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Queries official Peruvian SUNAT RUC registries with Modulo 11 validation,
   * 24h in-memory cache, multi-provider fallback, and MTC postal code enrichment.
   */
  async lookupRuc(ruc: string): Promise<SunatRucLookupResult> {
    const cleanRuc = (ruc || '').trim();
    if (!isValidPeruvianRuc(cleanRuc)) {
      throw new BadRequestException('RUC inválido según dígito verificador SUNAT');
    }

    const cached = this.rucCache.get(cleanRuc);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.data, cached: true };
    }

    const apisToken =
      process.env.SUNAT_RUC_API_TOKEN ||
      process.env.APIS_NET_PE_TOKEN ||
      process.env.CONSULTA_DOCUMENTOS_TOKEN ||
      '';
    const decolectaToken = process.env.DECOLECTA_API_TOKEN || '';

    const providers: Array<{
      name: string;
      url: string;
      headers?: Record<string, string>;
    }> = [];

    if (apisToken) {
      providers.push({
        name: 'APIS_NET_PE_V2',
        url: `https://api.apis.net.pe/v2/sunat/ruc?numero=${cleanRuc}`,
        headers: { Authorization: `Bearer ${apisToken}` },
      });
    }

    providers.push({
      name: 'APIS_NET_PE_V1',
      url: `https://api.apis.net.pe/v1/ruc?numero=${cleanRuc}`,
    });

    if (decolectaToken) {
      providers.push({
        name: 'DECOLECTA_SUNAT',
        url: `https://api.decolecta.com/v1/sunat/ruc?numero=${cleanRuc}`,
        headers: { Authorization: `Bearer ${decolectaToken}` },
      });
    } else if (apisToken) {
      providers.push({
        name: 'APIS_NET_PE_V2_FULL',
        url: `https://api.apis.net.pe/v2/sunat/ruc/full?numero=${cleanRuc}`,
        headers: { Authorization: `Bearer ${apisToken}` },
      });
    }

    let rawData: any = null;
    let usedSource = '';
    const errors: string[] = [];

    for (const provider of providers) {
      try {
        const res = await this.fetchJsonWithTimeout(provider.url, provider.headers || {});
        const razonSocial = cleanSunatText(res?.nombre || res?.razonSocial || res?.razon_social);
        if (razonSocial) {
          rawData = res;
          usedSource = provider.name;
          break;
        }
        errors.push(`${provider.name}: respuesta sin razón social`);
      } catch (err: any) {
        errors.push(`${provider.name}: ${err?.message || 'error'}`);
        this.logger.debug(`SUNAT lookup provider ${provider.name} failed for ${cleanRuc}: ${err?.message}`);
      }
    }

    if (!rawData) {
      this.logger.warn(`All SUNAT RUC providers failed for ${cleanRuc}: ${errors.join(' | ')}`);
      throw new NotFoundException(
        `No se encontró información en el padrón SUNAT para el RUC '${cleanRuc}'`,
      );
    }

    const razonSocial = cleanSunatText(
      rawData.nombre || rawData.razonSocial || rawData.razon_social,
    )!;
    const rawTradeName = cleanSunatText(
      rawData.nombreComercial || rawData.nombre_comercial || rawData.tradeName,
    );
    const ubigeoRaw = cleanSunatText(rawData.ubigeo);
    let ubigeo = ubigeoRaw && /^\d{6}$/.test(ubigeoRaw) ? ubigeoRaw : null;
    let department = toTitleCaseEs(cleanSunatText(rawData.departamento));
    let province = toTitleCaseEs(cleanSunatText(rawData.provincia));
    let district = toTitleCaseEs(cleanSunatText(rawData.distrito));
    const address = cleanSunatText(rawData.direccion);
    const estado = (cleanSunatText(rawData.estado) || 'ACTIVO').toUpperCase();
    const condicion = (cleanSunatText(rawData.condicion) || 'HABIDO').toUpperCase();

    const dbUbigeo = await this.lookupUbigeoPostalFromDb(ubigeo, department, district);
    if (dbUbigeo) {
      ubigeo = ubigeo || dbUbigeo.ubigeo;
      department = department || dbUbigeo.department;
      province = province || dbUbigeo.province;
      district = district || dbUbigeo.district;
    }

    const postalCode =
      cleanSunatText(rawData.codigoPostal || rawData.postalCode) ||
      dbUbigeo?.postalCode ||
      resolvePeruPostalCode(ubigeo, department, district);

    const result: SunatRucLookupResult = {
      ruc: cleanRuc,
      razonSocial,
      tradeName: rawTradeName || suggestTradeName(razonSocial),
      estado,
      condicion,
      country: 'Perú',
      department,
      province,
      district,
      address,
      ubigeo,
      postalCode,
      latitude: null,
      longitude: null,
      source: usedSource,
      cached: false,
      verifiedAt: new Date().toISOString(),
    };

    this.rucCache.set(cleanRuc, {
      data: result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    return result;
  }

  /**
   * Queries official Peruvian RENIEC DNI registries with 8-digit validation,
   * 24h in-memory cache, and multi-provider fallback.
   */
  async lookupDni(dni: string): Promise<ReniecDniLookupResult> {
    const cleanDni = (dni || '').trim();
    if (!isValidPeruvianDni(cleanDni)) {
      throw new BadRequestException('DNI inválido. Debe constar de exactamente 8 dígitos numéricos.');
    }

    const cached = this.dniCache.get(cleanDni);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.data, cached: true };
    }

    const providers: Array<{
      name: string;
      url: string;
      headers?: Record<string, string>;
    }> = [];

    const addProvider = (candidate: {
      name: string;
      url: string;
      headers?: Record<string, string>;
    }) => {
      const duplicate = providers.some(
        (p) =>
          p.url === candidate.url &&
          (p.headers?.Authorization || '') === (candidate.headers?.Authorization || ''),
      );
      if (!duplicate) {
        providers.push(candidate);
      }
    };

    const customUrl = isConfiguredRealUrl(process.env.RENIEC_CONSULTA_DNI_API_URL);
    if (customUrl) {
      const customToken = (
        process.env.CONSULTA_DOCUMENTOS_TOKEN ||
        process.env.RENIEC_DNI_API_TOKEN ||
        process.env.APIS_NET_PE_TOKEN ||
        ''
      ).trim();
      addProvider({
        name: 'RENIEC_CUSTOM_API',
        url: buildDniProviderUrl(customUrl, cleanDni),
        ...(customToken ? { headers: { Authorization: `Bearer ${customToken}` } } : {}),
      });
    }

    const apisToken = (
      process.env.RENIEC_DNI_API_TOKEN ||
      process.env.APIS_NET_PE_TOKEN ||
      process.env.CONSULTA_DOCUMENTOS_TOKEN ||
      process.env.SUNAT_RUC_API_TOKEN ||
      ''
    ).trim();
    if (apisToken) {
      addProvider({
        name: 'APIS_NET_PE_V2',
        url: `https://api.apis.net.pe/v2/reniec/dni?numero=${cleanDni}`,
        headers: { Authorization: `Bearer ${apisToken}` },
      });
    }

    addProvider({
      name: 'APIS_NET_PE_V1',
      url: `https://api.apis.net.pe/v1/dni?numero=${cleanDni}`,
    });

    const decolectaToken = (process.env.DECOLECTA_API_TOKEN || '').trim();
    if (decolectaToken) {
      addProvider({
        name: 'DECOLECTA_RENIEC',
        url: `https://api.decolecta.com/v1/reniec/dni?numero=${cleanDni}`,
        headers: { Authorization: `Bearer ${decolectaToken}` },
      });
    }

    let parsedResult: ReniecDniLookupResult | null = null;
    const errors: string[] = [];

    for (const provider of providers) {
      try {
        const res = await this.fetchJsonWithTimeout(provider.url, provider.headers || {});
        const data =
          res?.nombres ||
          res?.first_name ||
          res?.prenombres ||
          res?.nombre ||
          res?.nombreCompleto ||
          res?.full_name
            ? res
            : res?.data && typeof res.data === 'object' && !Array.isArray(res.data)
              ? res.data
              : res;

        let nombres = cleanSunatText(data?.nombres || data?.first_name || data?.prenombres);
        let apellidoPaterno = cleanSunatText(
          data?.apellidoPaterno || data?.first_last_name || data?.apellido_paterno,
        );
        let apellidoMaterno = cleanSunatText(
          data?.apellidoMaterno || data?.second_last_name || data?.apellido_materno,
        );
        const rawNombreCompleto = cleanSunatText(
          data?.nombre || data?.nombreCompleto || data?.full_name,
        );

        if ((!nombres || !apellidoPaterno) && rawNombreCompleto) {
          const tokens = rawNombreCompleto.split(/\s+/).filter(Boolean);
          if (tokens.length >= 3) {
            apellidoMaterno = apellidoMaterno || tokens[tokens.length - 1];
            apellidoPaterno = apellidoPaterno || tokens[tokens.length - 2];
            nombres = nombres || tokens.slice(0, tokens.length - 2).join(' ');
          } else if (tokens.length === 2) {
            nombres = nombres || tokens[0];
            apellidoPaterno = apellidoPaterno || tokens[1];
          }
        }

        if (nombres && apellidoPaterno) {
          const finalApellidoMaterno = apellidoMaterno || '';
          const finalNombreCompleto =
            rawNombreCompleto ||
            [nombres, apellidoPaterno, finalApellidoMaterno].filter(Boolean).join(' ');

          parsedResult = {
            dni: cleanDni,
            nombres,
            apellidoPaterno,
            apellidoMaterno: finalApellidoMaterno,
            nombreCompleto: finalNombreCompleto,
            estado: 'ACTIVO',
            source: provider.name,
            cached: false,
            verifiedAt: new Date().toISOString(),
          };
          break;
        }

        errors.push(`${provider.name}: respuesta sin nombres y apellidoPaterno`);
      } catch (err: any) {
        errors.push(`${provider.name}: ${err?.message || 'error'}`);
        this.logger.debug(
          `RENIEC lookup provider ${provider.name} failed for ${cleanDni}: ${err?.message}`,
        );
      }
    }

    if (!parsedResult) {
      this.logger.warn(`All RENIEC DNI providers failed for ${cleanDni}: ${errors.join(' | ')}`);
      throw new NotFoundException(
        `No se encontró información en RENIEC para el DNI '${cleanDni}'`,
      );
    }

    this.dniCache.set(cleanDni, {
      data: parsedResult,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    return parsedResult;
  }

  /**
   * Reverse geocodes GPS coordinates (lat, lon) into postalCode + full Peruvian/international address
   * using OpenStreetMap Nominatim (primary) + BigDataCloud (fallback) + MTC Peru postal enrichment.
   */
  async reverseGeocode(lat: number, lon: number): Promise<ReverseGeocodeResult> {
    if (
      typeof lat !== 'number' ||
      typeof lon !== 'number' ||
      isNaN(lat) ||
      isNaN(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      throw new BadRequestException(
        'Coordenadas GPS inválidas. lat debe estar entre -90 y 90, y lon entre -180 y 180.',
      );
    }

    const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    const cached = this.geoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    // Provider 1: OpenStreetMap Nominatim
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat,
      )}&lon=${encodeURIComponent(lon)}&addressdetails=1&accept-language=es`;
      const data = await this.fetchJsonWithTimeout(url, {
        'User-Agent': NOMINATIM_USER_AGENT,
      });

      if (data && data.address) {
        const addr = data.address;
        const rawCountry = cleanSunatText(addr.country) || 'Perú';
        const country = stripDiacritics(rawCountry) === 'peru' ? 'Perú' : rawCountry;

        const department = cleanSunatText(addr.state || addr.region);
        const province = cleanSunatText(
          addr.county || addr.province || addr.state_district || addr.city,
        );
        const district = cleanSunatText(
          addr.city_district ||
            addr.suburb ||
            addr.town ||
            addr.village ||
            addr.municipality ||
            addr.city,
        );

        const roadPart = [cleanSunatText(addr.road), cleanSunatText(addr.house_number)]
          .filter(Boolean)
          .join(' ');
        const address = roadPart || cleanSunatText(addr.neighbourhood) || null;

        let postalCode = cleanSunatText(addr.postcode);
        if (!postalCode && country === 'Perú') {
          postalCode = resolvePeruPostalCode(null, department, district || province);
        }

        const result: ReverseGeocodeResult = {
          latitude: Number(lat.toFixed(7)),
          longitude: Number(lon.toFixed(7)),
          postalCode,
          country,
          department,
          province,
          district,
          address,
          displayName: cleanSunatText(data.display_name),
          source: 'NOMINATIM',
        };

        this.geoCache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
        return result;
      }
    } catch (err: any) {
      this.logger.warn(`Nominatim reverse geocode failed (${cacheKey}): ${err?.message}`);
    }

    // Provider 2 (Fallback): BigDataCloud
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat,
      )}&longitude=${encodeURIComponent(lon)}&localityLanguage=es`;
      const data = await this.fetchJsonWithTimeout(url);

      if (data && (data.countryName || data.principalSubdivision || data.city)) {
        const rawCountry = cleanSunatText(data.countryName) || 'Perú';
        const country = stripDiacritics(rawCountry) === 'peru' ? 'Perú' : rawCountry;
        const department = cleanSunatText(data.principalSubdivision);
        const district = cleanSunatText(data.locality || data.city);
        const adminList: any[] = Array.isArray(data.localityInfo?.administrative)
          ? data.localityInfo.administrative
          : [];
        const provinceObj = adminList.find((a) => a.adminLevel === 6);
        const province = cleanSunatText(provinceObj?.name || data.city || department);

        let postalCode = cleanSunatText(data.postcode);
        if (!postalCode && country === 'Perú') {
          postalCode = resolvePeruPostalCode(null, department, district || province);
        }

        const displayParts = [district, province, department, country].filter(Boolean);
        const result: ReverseGeocodeResult = {
          latitude: Number(lat.toFixed(7)),
          longitude: Number(lon.toFixed(7)),
          postalCode,
          country,
          department,
          province,
          district,
          address: district ? `${district}, ${department || country}` : null,
          displayName: displayParts.join(', ') || null,
          source: 'BIGDATACLOUD',
        };

        this.geoCache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
        return result;
      }
    } catch (err: any) {
      this.logger.warn(`BigDataCloud reverse geocode failed (${cacheKey}): ${err?.message}`);
    }

    throw new BadRequestException(
      'No se pudo resolver la ubicación GPS en este momento. Intente nuevamente o ingrese el código postal manualmente.',
    );
  }
}
