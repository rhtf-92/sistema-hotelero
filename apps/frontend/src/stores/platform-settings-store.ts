import { create } from 'zustand';

export interface PlatformSettingsDto {
  id?: string;
  code?: string;
  platformName: string;
  platformShortName: string;
  platformTagline: string;
  platformDescription?: string | null;
  logoUrl?: string | null;
  logoDarkUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor: string;
  companyLegalName?: string | null;
  companyRuc?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  websiteUrl?: string | null;
  address?: string | null;
  footerText: string;
  termsUrl?: string | null;
  privacyUrl?: string | null;
  defaultTimezone: string;
  defaultCurrency: string;
  solarDayStartHour: number;
  solarNightStartHour: number;
  sessionTimeoutMinutes: number;
  enforceStrongPasswords: boolean;
  maintenanceMode: boolean;
  maintenanceMessage?: string | null;
  updatedAt?: string | null;
}

export const BRANDING_CACHE_KEY = 'pms_platform_branding_cache';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsDto = {
  code: 'GLOBAL',
  platformName: 'Plataforma PMS',
  platformShortName: 'PMS',
  platformTagline: 'Consola Central',
  platformDescription:
    'Plataforma SaaS Multi-Empresa con arquitectura Database-per-Tenant, facturación electrónica SUNAT y operación hotelera en tiempo real.',
  logoUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  primaryColor: '#F59E0B',
  companyLegalName: null,
  companyRuc: null,
  supportEmail: null,
  supportPhone: null,
  websiteUrl: null,
  address: null,
  footerText: '© 2026 Plataforma PMS',
  termsUrl: null,
  privacyUrl: null,
  defaultTimezone: 'America/Lima',
  defaultCurrency: 'PEN',
  solarDayStartHour: 6,
  solarNightStartHour: 18,
  sessionTimeoutMinutes: 480,
  enforceStrongPasswords: true,
  maintenanceMode: false,
  maintenanceMessage: null,
  updatedAt: null,
};

function loadCachedSettings(): PlatformSettingsDto {
  if (typeof window === 'undefined') return DEFAULT_PLATFORM_SETTINGS;
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return DEFAULT_PLATFORM_SETTINGS;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return { ...DEFAULT_PLATFORM_SETTINGS, ...parsed };
    }
  } catch {}
  return DEFAULT_PLATFORM_SETTINGS;
}

function saveCachedSettings(settings: PlatformSettingsDto): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(settings));
  } catch {}
}

interface PlatformSettingsState {
  settings: PlatformSettingsDto;
  loaded: boolean;
  loading: boolean;
  fetchSettings: (force?: boolean) => Promise<PlatformSettingsDto>;
  setSettings: (next: Partial<PlatformSettingsDto>) => void;
}

export const usePlatformSettingsStore = create<PlatformSettingsState>((set, get) => ({
  settings: loadCachedSettings(),
  loaded: false,
  loading: false,

  setSettings: (next) => {
    const merged: PlatformSettingsDto = {
      ...get().settings,
      ...next,
    };
    saveCachedSettings(merged);
    set({ settings: merged, loaded: true });
  },

  fetchSettings: async (force = false) => {
    if (get().loading) return get().settings;
    if (get().loaded && !force) return get().settings;

    set({ loading: true });
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const res = await fetch(`${apiUrl}/platform-settings`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        const data = json?.data ?? json;
        if (data && typeof data === 'object') {
          const merged: PlatformSettingsDto = {
            ...DEFAULT_PLATFORM_SETTINGS,
            ...data,
          };
          saveCachedSettings(merged);
          set({ settings: merged, loaded: true, loading: false });
          return merged;
        }
      }
    } catch {
      // Keep cached/default branding silently
    }
    set({ loaded: true, loading: false });
    return get().settings;
  },
}));
