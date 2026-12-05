'use client';

import { useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { usePlatformSettingsStore } from '../stores/platform-settings-store';
import {
  ThemeContext,
  ThemeContextValue,
  ThemePreference,
  ResolvedTheme,
  THEME_STORAGE_KEY,
  THEME_SYNC_EVENT,
  resolveThemeScopeKey,
  resolveThemeScopeLabel,
  resolveSolarHours,
  isSolarDark,
  resolveTheme,
  getMsUntilNextSolarBoundary,
  getNextSolarBoundaryLabel,
  applyThemeToDom,
  readStoredPreference,
} from '../components/providers/theme-provider';

export {
  THEME_STORAGE_KEY,
  THEME_SYNC_EVENT,
  resolveThemeScopeKey,
  resolveThemeScopeLabel,
  resolveSolarHours,
  isSolarDark,
  resolveTheme,
  getMsUntilNextSolarBoundary,
  getNextSolarBoundaryLabel,
  applyThemeToDom,
  readStoredPreference,
};
export type { ThemePreference, ResolvedTheme, ThemeContextValue };

/**
 * Shared real-time solar theme synchronization hook.
 * Consumes the global ThemeProvider context mounted in RootLayout, with a
 * self-contained scoped fallback if ever used outside ThemeProvider.
 */
export function useThemeSync(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  const pathname = usePathname();
  const scopeKey = useMemo(() => resolveThemeScopeKey(pathname), [pathname]);
  const scopeLabel = useMemo(() => resolveThemeScopeLabel(pathname), [pathname]);

  const rawDayStart = usePlatformSettingsStore((s) => s.settings.solarDayStartHour);
  const rawNightStart = usePlatformSettingsStore((s) => s.settings.solarNightStartHour);
  const { dayStart, nightStart } = useMemo(
    () => resolveSolarHours(rawDayStart, rawNightStart),
    [rawDayStart, rawNightStart],
  );

  const [fallbackPref, setFallbackPref] = useState<ThemePreference>('auto');
  const [fallbackResolved, setFallbackResolved] = useState<ResolvedTheme>('light');
  const [fallbackMounted, setFallbackMounted] = useState(false);
  const [fallbackNextLabel, setFallbackNextLabel] = useState<string>('18:00');
  const prefRef = useRef<ThemePreference>('auto');

  const syncFallback = useCallback(
    (pref: ThemePreference) => {
      prefRef.current = pref;
      const now = new Date();
      const resolved = resolveTheme(pref, now, dayStart, nightStart);
      setFallbackPref(pref);
      setFallbackResolved(resolved);
      setFallbackNextLabel(getNextSolarBoundaryLabel(now, dayStart, nightStart));
      applyThemeToDom(resolved);
      return resolved;
    },
    [dayStart, nightStart],
  );

  const setFallbackPreference = useCallback(
    (newPref: ThemePreference) => {
      const resolved = syncFallback(newPref);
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
    [scopeKey, syncFallback],
  );

  const cycleFallbackPreference = useCallback(() => {
    const current = prefRef.current;
    const next: ThemePreference =
      current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto';
    setFallbackPreference(next);
  }, [setFallbackPreference]);

  useEffect(() => {
    if (ctx) return;
    setFallbackMounted(true);
    syncFallback(readStoredPreference(scopeKey));

    let boundaryTimeout: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      if (boundaryTimeout) clearTimeout(boundaryTimeout);
      boundaryTimeout = setTimeout(() => {
        if (readStoredPreference(scopeKey) === 'auto') {
          syncFallback('auto');
        }
        scheduleNext();
      }, getMsUntilNextSolarBoundary(new Date(), dayStart, nightStart));
    };
    scheduleNext();

    const timer = setInterval(() => {
      if (prefRef.current === 'auto') {
        syncFallback('auto');
      }
    }, 15000);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      syncFallback(readStoredPreference(scopeKey));
      scheduleNext();
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === scopeKey) {
        syncFallback(readStoredPreference(scopeKey));
      }
    };

    const handleCustom = (e: Event) => {
      const customEvent = e as CustomEvent<{ scopeKey?: string }>;
      if (customEvent.detail?.scopeKey !== scopeKey) return;
      syncFallback(readStoredPreference(scopeKey));
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorage);
    window.addEventListener(THEME_SYNC_EVENT, handleCustom);

    return () => {
      if (boundaryTimeout) clearTimeout(boundaryTimeout);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(THEME_SYNC_EVENT, handleCustom);
    };
  }, [ctx, scopeKey, dayStart, nightStart, syncFallback]);

  if (ctx) {
    return ctx;
  }

  return {
    preference: fallbackPref,
    resolvedTheme: fallbackResolved,
    isDark: fallbackResolved === 'dark',
    isAuto: fallbackPref === 'auto',
    isMounted: fallbackMounted,
    nextTransitionLabel: fallbackNextLabel,
    scopeKey,
    scopeLabel,
    setPreference: setFallbackPreference,
    cyclePreference: cycleFallbackPreference,
  };
}
