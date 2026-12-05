'use client';

import React, { createContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { BRANDING_CACHE_KEY, usePlatformSettingsStore } from '../../stores/platform-settings-store';

export type ThemePreference = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pms_theme_hq';
export const THEME_SYNC_EVENT = 'pms-theme-sync';

const DEFAULT_SOLAR_DAY_START = 6;
const DEFAULT_SOLAR_NIGHT_START = 18;
const HOTEL_ROUTE_REGEX = /^\/h\/([^/]+)(?:\/|$)/;

/**
 * Resolves the isolated localStorage key for the current route context:
 * - Hotel routes (/h/[code]*): pms_theme_hotel_<CODE> (e.g. pms_theme_hotel_HSH)
 * - Central HQ routes (/, /login, /admin/*, /check-reservation, /booking): pms_theme_hq
 */
export function resolveThemeScopeKey(pathname?: string | null): string {
  if (pathname) {
    const match = pathname.match(HOTEL_ROUTE_REGEX);
    if (match?.[1]) {
      try {
        const code = decodeURIComponent(match[1]).trim().toUpperCase();
        if (code) return `pms_theme_hotel_${code}`;
      } catch {
        const code = match[1].trim().toUpperCase();
        if (code) return `pms_theme_hotel_${code}`;
      }
    }
  }
  return 'pms_theme_hq';
}

/**
 * Resolves a human-readable label for the current theme scope.
 */
export function resolveThemeScopeLabel(pathname?: string | null): string {
  if (pathname) {
    const match = pathname.match(HOTEL_ROUTE_REGEX);
    if (match?.[1]) {
      try {
        const code = decodeURIComponent(match[1]).trim().toUpperCase();
        if (code) return `Sede ${code}`;
      } catch {
        const code = match[1].trim().toUpperCase();
        if (code) return `Sede ${code}`;
      }
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(BRANDING_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.platformName === 'string' && parsed.platformName.trim()) {
          return parsed.platformName.trim();
        }
      }
    } catch {}
  }
  return 'Consola Central';
}

/**
 * Validates solar day/night start hours (0..23 and dayStart < nightStart),
 * falling back to 6 and 18 if invalid.
 */
export function resolveSolarHours(
  dayStart?: number | null,
  nightStart?: number | null,
): { dayStart: number; nightStart: number } {
  const validDay =
    typeof dayStart === 'number' &&
    Number.isInteger(dayStart) &&
    dayStart >= 0 &&
    dayStart <= 23;
  const validNight =
    typeof nightStart === 'number' &&
    Number.isInteger(nightStart) &&
    nightStart >= 0 &&
    nightStart <= 23;

  if (validDay && validNight && dayStart < nightStart) {
    return { dayStart, nightStart };
  }
  return {
    dayStart: DEFAULT_SOLAR_DAY_START,
    nightStart: DEFAULT_SOLAR_NIGHT_START,
  };
}

/**
 * Solar rule (configurable from DB PlatformSettings):
 * [dayStart:00:00 .. nightStart-1:59:59] local time -> 'light'
 * [nightStart:00:00 .. dayStart-1:59:59] local time -> 'dark'
 */
export function isSolarDark(
  date: Date = new Date(),
  dayStart: number = DEFAULT_SOLAR_DAY_START,
  nightStart: number = DEFAULT_SOLAR_NIGHT_START,
): boolean {
  const { dayStart: d, nightStart: n } = resolveSolarHours(dayStart, nightStart);
  const hours = date.getHours();
  return hours < d || hours >= n;
}

/**
 * Resolves effective theme based on preference and current local solar time.
 */
export function resolveTheme(
  preference: ThemePreference,
  date: Date = new Date(),
  dayStart: number = DEFAULT_SOLAR_DAY_START,
  nightStart: number = DEFAULT_SOLAR_NIGHT_START,
): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return isSolarDark(date, dayStart, nightStart) ? 'dark' : 'light';
}

/**
 * Computes exact milliseconds until the next solar boundary (dayStart:00 or nightStart:00 local time).
 */
export function getMsUntilNextSolarBoundary(
  date: Date = new Date(),
  dayStart: number = DEFAULT_SOLAR_DAY_START,
  nightStart: number = DEFAULT_SOLAR_NIGHT_START,
): number {
  const { dayStart: d, nightStart: n } = resolveSolarHours(dayStart, nightStart);
  const next = new Date(date.getTime());
  const hours = date.getHours();

  if (hours < d) {
    next.setHours(d, 0, 0, 50);
  } else if (hours < n) {
    next.setHours(n, 0, 0, 50);
  } else {
    next.setDate(next.getDate() + 1);
    next.setHours(d, 0, 0, 50);
  }

  return Math.max(1000, next.getTime() - date.getTime());
}

/**
 * Returns the next solar transition label (e.g. '06:00' or '18:00').
 */
export function getNextSolarBoundaryLabel(
  date: Date = new Date(),
  dayStart: number = DEFAULT_SOLAR_DAY_START,
  nightStart: number = DEFAULT_SOLAR_NIGHT_START,
): string {
  const { dayStart: d, nightStart: n } = resolveSolarHours(dayStart, nightStart);
  const hours = date.getHours();
  const nextHour = hours >= d && hours < n ? n : d;
  return `${String(nextHour).padStart(2, '0')}:00`;
}

/**
 * Applies resolved theme class, native colorScheme, and data-color-mode attribute to <html>.
 */
export function applyThemeToDom(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = theme === 'dark';
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  root.dataset.colorMode = isDark ? 'dark' : 'light';
}

/**
 * Reads EXCLUSIVELY the scoped localStorage key (default 'auto').
 * Intentionally ignores legacy global 'pms_theme_preference' and 'theme' keys
 * so HQ and each hotel property maintain strictly independent theme settings.
 */
export function readStoredPreference(scopeKey: string = 'pms_theme_hq'): ThemePreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = localStorage.getItem(scopeKey);
    if (stored === 'light' || stored === 'dark' || stored === 'auto') {
      return stored;
    }
  } catch {}
  return 'auto';
}

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  isAuto: boolean;
  isMounted: boolean;
  nextTransitionLabel: string;
  scopeKey: string;
  scopeLabel: string;
  setPreference: (newPref: ThemePreference) => void;
  cyclePreference: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const scopeKey = useMemo(() => resolveThemeScopeKey(pathname), [pathname]);
  const platformName = usePlatformSettingsStore((s) => s.settings.platformName);
  const scopeLabel = useMemo(() => {
    const resolved = resolveThemeScopeLabel(pathname);
    if (pathname && HOTEL_ROUTE_REGEX.test(pathname)) return resolved;
    return platformName?.trim() || resolved;
  }, [pathname, platformName]);

  const rawDayStart = usePlatformSettingsStore((s) => s.settings.solarDayStartHour);
  const rawNightStart = usePlatformSettingsStore((s) => s.settings.solarNightStartHour);
  const { dayStart, nightStart } = useMemo(
    () => resolveSolarHours(rawDayStart, rawNightStart),
    [rawDayStart, rawNightStart],
  );

  const [preference, setPreferenceState] = useState<ThemePreference>('auto');
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light');
  const [isMounted, setIsMounted] = useState(false);
  const [nextTransitionLabel, setNextTransitionLabel] = useState<string>('18:00');
  const prefRef = useRef<ThemePreference>('auto');

  const syncFromPreference = useCallback(
    (pref: ThemePreference) => {
      prefRef.current = pref;
      const now = new Date();
      const resolved = resolveTheme(pref, now, dayStart, nightStart);
      setPreferenceState(pref);
      setResolvedTheme(resolved);
      setNextTransitionLabel(getNextSolarBoundaryLabel(now, dayStart, nightStart));
      applyThemeToDom(resolved);
      return resolved;
    },
    [dayStart, nightStart],
  );

  const setPreference = useCallback(
    (newPref: ThemePreference) => {
      const resolved = syncFromPreference(newPref);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(scopeKey, newPref);
        } catch {}
        window.dispatchEvent(
          new CustomEvent(THEME_SYNC_EVENT, {
            detail: { scopeKey, preference: newPref, resolvedTheme: resolved },
          }),
        );
      }
    },
    [scopeKey, syncFromPreference],
  );

  const cyclePreference = useCallback(() => {
    const current = prefRef.current;
    const next: ThemePreference =
      current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto';
    setPreference(next);
  }, [setPreference]);

  // Initial mount + reactive re-sync when scopeKey or DB solar hours change
  useEffect(() => {
    setIsMounted(true);
    const initialPref = readStoredPreference(scopeKey);
    syncFromPreference(initialPref);

    let boundaryTimeout: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextBoundary = () => {
      if (boundaryTimeout) clearTimeout(boundaryTimeout);
      const ms = getMsUntilNextSolarBoundary(new Date(), dayStart, nightStart);
      boundaryTimeout = setTimeout(() => {
        const currentPref = readStoredPreference(scopeKey);
        if (currentPref === 'auto') {
          syncFromPreference('auto');
        }
        scheduleNextBoundary();
      }, ms);
    };

    scheduleNextBoundary();

    // 15-second fallback interval for clock adjustments or sleep/wake drift
    const fallbackInterval = setInterval(() => {
      const now = new Date();
      setNextTransitionLabel(getNextSolarBoundaryLabel(now, dayStart, nightStart));
      if (prefRef.current === 'auto') {
        const currentResolved = resolveTheme('auto', now, dayStart, nightStart);
        setResolvedTheme((prev) => {
          if (prev !== currentResolved) {
            applyThemeToDom(currentResolved);
            return currentResolved;
          }
          return prev;
        });
      }
    }, 15000);

    // Instant sync when tab becomes visible or window regains focus
    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const latestPref = readStoredPreference(scopeKey);
      syncFromPreference(latestPref);
      scheduleNextBoundary();
    };

    // Strict cross-tab synchronization: react ONLY when e.key === scopeKey
    // (NEVER when e.key === null or when another hotel/HQ context changes)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === scopeKey) {
        const latestPref = readStoredPreference(scopeKey);
        syncFromPreference(latestPref);
        scheduleNextBoundary();
      }
    };

    // Strict same-tab synchronization: react ONLY for matching scopeKey
    const handleCustomSync = (e: Event) => {
      const customEvent = e as CustomEvent<{
        scopeKey?: string;
        preference?: ThemePreference;
      }>;
      if (customEvent.detail?.scopeKey !== scopeKey) return;
      const nextPref = customEvent.detail?.preference ?? readStoredPreference(scopeKey);
      if (nextPref !== prefRef.current) {
        syncFromPreference(nextPref);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener(THEME_SYNC_EVENT, handleCustomSync);

    return () => {
      if (boundaryTimeout) clearTimeout(boundaryTimeout);
      clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener(THEME_SYNC_EVENT, handleCustomSync);
    };
  }, [scopeKey, dayStart, nightStart, syncFromPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      isDark: resolvedTheme === 'dark',
      isAuto: preference === 'auto',
      isMounted,
      nextTransitionLabel,
      scopeKey,
      scopeLabel,
      setPreference,
      cyclePreference,
    }),
    [
      preference,
      resolvedTheme,
      isMounted,
      nextTransitionLabel,
      scopeKey,
      scopeLabel,
      setPreference,
      cyclePreference,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
