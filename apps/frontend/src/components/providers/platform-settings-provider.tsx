'use client';

import React, { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useTenantStore } from '../../stores/tenant-store';
import { extractHotelCodeFromPathname } from '../../lib/hotel-session';
import { resolvePageTitle } from '../../lib/page-title';

export function PlatformSettingsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const platformName = usePlatformSettingsStore((s) => s.settings.platformName);
  const platformTagline = usePlatformSettingsStore((s) => s.settings.platformTagline);
  const faviconUrl = usePlatformSettingsStore((s) => s.settings.faviconUrl);
  const fetchSettings = usePlatformSettingsStore((s) => s.fetchSettings);

  const activeHotel = useTenantStore((s) => s.activeHotel);
  const enterHotelWorkspace = useTenantStore((s) => s.enterHotelWorkspace);

  const urlHotelCode = extractHotelCodeFromPathname(pathname);

  useEffect(() => {
    void fetchSettings();
  }, [fetchSettings]);

  // Hydrate memory-only hotel workspace on /h/[code]* routes (including public portal & login)
  // so the real hotel name (e.g. "HootSuite Hotel", "Ucayali Resort") is always available for <title>.
  useEffect(() => {
    if (!urlHotelCode) return;
    if (activeHotel?.code?.toUpperCase() !== urlHotelCode.toUpperCase()) {
      void enterHotelWorkspace(urlHotelCode);
    }
  }, [urlHotelCode, activeHotel?.code, enterHotelWorkspace]);

  // Dynamically sync document.title whenever route, platform branding, or active hotel changes
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const matchedHotelName =
      urlHotelCode && activeHotel?.code?.toUpperCase() === urlHotelCode.toUpperCase()
        ? activeHotel.name
        : null;

    document.title = resolvePageTitle({
      pathname,
      platformName,
      platformTagline,
      hotelCode: urlHotelCode,
      hotelName: matchedHotelName,
    });
  }, [pathname, platformName, platformTagline, urlHotelCode, activeHotel?.code, activeHotel?.name]);

  // Dynamically sync favicon whenever branding updates
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = faviconUrl;
    }
  }, [faviconUrl]);

  return <>{children}</>;
}
