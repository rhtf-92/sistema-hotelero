import { create } from 'zustand';

export const ACTIVE_HOTEL_STORAGE_KEY = 'pms_active_hotel_code';

export interface HotelHighlight {
  title: string;
  description: string;
  icon: string;
}

export interface HotelPolicy {
  title: string;
  description: string;
}

export interface RoomTypeCatalog {
  id: string;
  name: string;
  code: string;
  basePrice: number;
  capacity: number;
  bedType?: string;
  description?: string;
  amenities?: string[];
  imageUrl?: string;
}

export interface HotelCurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  isDefault: boolean;
  exchangeRate: number;
  useOfficialRate?: boolean;
  isActive: boolean;
}

export interface HotelConfig {
  id: string;
  code: string;
  name: string;
  tradeName?: string;
  companyId?: string;
  companyName?: string;
  tagline: string;
  description: string;
  city: string;
  country: string;
  department?: string | null;
  province?: string | null;
  district?: string | null;
  address: string;
  ruc: string;
  phone: string;
  email: string;
  website?: string | null;
  currency: string;
  defaultCurrency?: string;
  supportedCurrencies: string[];
  currencies: HotelCurrencyInfo[];
  timezone: string;
  theme: 'cusco' | 'lima' | string;
  accentColor: string;
  checkInTime: string;
  checkOutTime: string;
  sunatSeries: {
    factura: string;
    boleta: string;
  };
  database?: {
    dbName?: string;
    dbPort?: number;
    containerName?: string | null;
    status?: string;
  } | null;
  highlights: HotelHighlight[];
  policies: HotelPolicy[];
  roomTypes: RoomTypeCatalog[];
}

export type WorkspaceMode = 'HQ' | 'HOTEL';

const EMPTY_HOTEL_CONFIG: HotelConfig = {
  id: '',
  code: '',
  name: 'Consola Central',
  tagline: 'Administración Multi-Empresa',
  description: '',
  city: '',
  country: 'Perú',
  address: '',
  ruc: '',
  phone: '',
  email: '',
  currency: 'PEN',
  defaultCurrency: 'PEN',
  supportedCurrencies: ['PEN'],
  currencies: [
    { code: 'PEN', name: 'Sol Peruano', symbol: 'S/', isDefault: true, exchangeRate: 1.0, isActive: true },
  ],
  timezone: 'America/Lima',
  theme: 'cusco',
  accentColor: '#f59e0b',
  checkInTime: '14:00',
  checkOutTime: '11:00',
  sunatSeries: { factura: 'F001', boleta: 'B001' },
  highlights: [],
  policies: [],
  roomTypes: [],
};

// Purge any legacy cross-tab localStorage key on client init so tabs NEVER contaminate each other
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem(ACTIVE_HOTEL_STORAGE_KEY);
  } catch {}
}

interface TenantState {
  workspaceMode: WorkspaceMode;
  activeHotelCode: string | null;
  activeHotel: HotelConfig | null;
  /** Non-null alias for operational pages that expect currentTenant */
  currentTenant: HotelConfig;
  isLoading: boolean;
  error: string | null;
  enterHotelWorkspace: (hotelCode: string) => Promise<HotelConfig | null>;
  exitToControlPlane: () => void;
  fetchConfig: (explicitCode?: string) => Promise<void>;
}

export const useTenantStore = create<TenantState>((set, get) => ({
  workspaceMode: 'HQ',
  activeHotelCode: null,
  activeHotel: null,
  currentTenant: EMPTY_HOTEL_CONFIG,
  isLoading: false,
  error: null,

  enterHotelWorkspace: async (hotelCode: string) => {
    const normalized = (hotelCode || '').trim();
    if (!normalized) return null;

    set({ workspaceMode: 'HOTEL', activeHotelCode: normalized, isLoading: true, error: null });

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
    try {
      const res = await fetch(`${apiUrl}/hotels/config/${encodeURIComponent(normalized)}`, {
        cache: 'no-store',
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || `No se encontró la sede hotelera (${normalized})`);
      }

      const json = await res.json();
      const data = json?.data ?? json;

      const baseCur = data.defaultCurrency || data.currency || 'PEN';
      const normalizedCurrencies: HotelCurrencyInfo[] =
        Array.isArray(data.currencies) && data.currencies.length > 0
          ? data.currencies.map((c: any) => ({
              code: c.code,
              name: c.name || c.code,
              symbol: c.symbol || c.code,
              isDefault: Boolean(c.isDefault),
              exchangeRate: Number(c.exchangeRate ?? 1),
              useOfficialRate: c.useOfficialRate !== false,
              isActive: c.isActive !== false,
            }))
          : [{ code: baseCur, name: baseCur, symbol: baseCur === 'USD' ? '$' : 'S/', isDefault: true, exchangeRate: 1, isActive: true }];

      const normalizedSupported: string[] =
        Array.isArray(data.supportedCurrencies) && data.supportedCurrencies.length > 0
          ? data.supportedCurrencies
          : normalizedCurrencies.map((c) => c.code);

      const hotelConfig: HotelConfig = {
        ...EMPTY_HOTEL_CONFIG,
        ...data,
        id: data.id || normalized,
        code: data.code || normalized,
        name: data.name || normalized,
        currency: baseCur,
        defaultCurrency: baseCur,
        supportedCurrencies: normalizedSupported,
        currencies: normalizedCurrencies,
        sunatSeries: data.sunatSeries || { factura: 'F001', boleta: 'B001' },
        highlights: Array.isArray(data.highlights) ? data.highlights : [],
        policies: Array.isArray(data.policies) ? data.policies : [],
        roomTypes: Array.isArray(data.roomTypes) ? data.roomTypes : [],
      };

      set({
        workspaceMode: 'HOTEL',
        activeHotelCode: hotelConfig.code,
        activeHotel: hotelConfig,
        currentTenant: hotelConfig,
        isLoading: false,
        error: null,
      });

      return hotelConfig;
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'No se pudo cargar la configuración de la sede.',
      });
      return null;
    }
  },

  exitToControlPlane: () => {
    set({
      workspaceMode: 'HQ',
      activeHotelCode: null,
      activeHotel: null,
      currentTenant: EMPTY_HOTEL_CONFIG,
      isLoading: false,
      error: null,
    });
  },

  fetchConfig: async (explicitCode?: string) => {
    const code = explicitCode || get().activeHotelCode;
    if (!code) {
      set({ isLoading: false });
      return;
    }
    await get().enterHotelWorkspace(code);
  },
}));
