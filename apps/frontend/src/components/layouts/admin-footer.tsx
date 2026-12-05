'use client';

import React from 'react';
import { ShieldCheck, Database, FileCheck2 } from 'lucide-react';
import { useTenantStore } from '../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useActiveSession } from '../../hooks/use-active-session';

export function AdminFooter() {
  const { activeHotel } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);
  const { user, isHotelTab, hotelCode } = useActiveSession();

  const isHotelWorkspace = isHotelTab;
  const hotelLabel = activeHotel?.name || user?.hotelName || hotelCode || 'Sede Hotelera';
  const companyLabel = activeHotel?.companyName || user?.companyName;

  return (
    <footer className="border-t border-border/80 bg-card/80 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3.5 text-xs text-muted-foreground transition-colors duration-200">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          <span className="font-semibold text-foreground/85">
            {isHotelWorkspace
              ? `© 2026 ${hotelLabel}${companyLabel ? ` · ${companyLabel}` : ''}`
              : platformSettings.footerText || `© 2026 ${platformSettings.platformName || 'Plataforma PMS'}`}
          </span>
          <span className="text-border hidden sm:inline">·</span>
          <span className="text-[11px] text-muted-foreground">
            {isHotelWorkspace
              ? `Sede ${activeHotel?.code || user?.hotelCode || hotelCode || ''} · ${activeHotel?.defaultCurrency || activeHotel?.currency || 'PEN'}`
              : platformSettings.supportEmail
              ? `Soporte: ${platformSettings.supportEmail}`
              : platformSettings.platformTagline || 'Consola Central · Multi-Empresa'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 text-[10px]">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted/70 border border-border/80 font-medium text-muted-foreground">
            <Database className="w-3 h-3 text-amber-500" />
            Database-per-Tenant
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted/70 border border-border/80 font-medium text-muted-foreground">
            <ShieldCheck className="w-3 h-3 text-emerald-500" />
            RBAC
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted/70 border border-border/80 font-medium text-muted-foreground">
            <FileCheck2 className="w-3 h-3 text-sky-500" />
            SUNAT UBL 2.1
          </span>
          <span className="px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-500/25 font-mono font-bold text-amber-700 dark:text-amber-300">
            v2.5
          </span>
        </div>
      </div>
    </footer>
  );
}
