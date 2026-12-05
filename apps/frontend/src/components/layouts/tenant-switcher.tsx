'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useTenantStore } from '../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useActiveSession } from '../../hooks/use-active-session';
import { copyCompanySessionToHotel, getHotelAdminBasePath } from '../../lib/hotel-session';
import { Building2, Globe2, ArrowLeftRight } from 'lucide-react';

export function TenantSwitcher() {
  const router = useRouter();
  const { user, isHotelTab, hotelCode: routeHotelCode } = useActiveSession();
  const { activeHotel, activeHotelCode } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);

  const isHotelWorkspace = isHotelTab;

  if (!isHotelWorkspace) {
    return (
      <div className="flex items-center gap-2.5 bg-card/85 text-foreground px-3 py-1.5 rounded-xl border border-border/80 shadow-2xs">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 shrink-0">
          <Globe2 className="w-3.5 h-3.5" />
        </div>
        <div className="flex flex-col text-left leading-tight">
          <span className="text-[9px] text-muted-foreground font-bold tracking-[0.12em] uppercase">
            {`${platformSettings.platformName || 'Consola Central'}${platformSettings.platformShortName ? ` · ${platformSettings.platformShortName}` : ''}`}
          </span>
          <span className="text-xs font-semibold text-foreground truncate max-w-[220px]">
            {platformSettings.platformTagline || 'Administración Multi-Empresa'}
          </span>
        </div>
      </div>
    );
  }

  const currentHotelCode =
    routeHotelCode || activeHotel?.code || user?.hotelCode || activeHotelCode || '';
  const hotelName = activeHotel?.name || user?.hotelName || currentHotelCode || 'Sede Activa';
  const companyHotels = Array.isArray(user?.companyHotels) ? user.companyHotels : [];
  const canSwitchCompanyHotels = Boolean(isHotelTab && user?.isCompanyAdmin && companyHotels.length > 0);

  const handleSwitchHotel = (nextCode: string) => {
    if (!nextCode || nextCode === currentHotelCode) return;
    if (currentHotelCode) {
      copyCompanySessionToHotel(currentHotelCode, nextCode);
    }
    router.push(`${getHotelAdminBasePath(nextCode)}/dashboard`);
  };

  if (canSwitchCompanyHotels) {
    return (
      <div className="flex items-center gap-2.5 bg-card/85 text-foreground px-3 py-1.5 rounded-xl border border-border/80 ring-1 ring-amber-500/20 shadow-2xs">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 shrink-0">
          <ArrowLeftRight className="w-3.5 h-3.5" />
        </div>
        <div className="flex flex-col text-left leading-tight min-w-0">
          <span className="text-[9px] text-amber-700 dark:text-amber-300 font-bold tracking-[0.12em] uppercase truncate max-w-[220px]">
            {user?.companyName || 'SuperAdmin de Empresa'} · Sedes ({companyHotels.length})
          </span>
          <select
            aria-label="Cambiar sede de la empresa"
            value={currentHotelCode}
            onChange={(e) => handleSwitchHotel(e.target.value)}
            className="bg-transparent text-xs font-semibold text-foreground focus:outline-none cursor-pointer pr-1 max-w-[240px] truncate"
          >
            {companyHotels.map((h) => (
              <option key={h.id} value={h.code} className="bg-popover text-popover-foreground">
                {h.name} ({h.code}) · {h.city}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  }

  const dbLabel = activeHotel?.database?.containerName
    ? `${activeHotel.database.containerName} · Port ${activeHotel.database.dbPort || 5440}`
    : activeHotel?.companyName || user?.companyName || 'Base de Datos Dedicada';

  return (
    <div className="flex items-center gap-2.5 bg-card/85 text-foreground px-3 py-1.5 rounded-xl border border-border/80 ring-1 ring-emerald-500/20 shadow-2xs">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
        <Building2 className="w-3.5 h-3.5" />
      </div>
      <div className="flex flex-col text-left leading-tight">
        <span className="text-[9px] text-emerald-700 dark:text-emerald-300 font-bold tracking-[0.12em] uppercase truncate max-w-[220px]">
          {dbLabel}
        </span>
        <span className="text-xs font-semibold text-foreground truncate max-w-[220px]">
          {hotelName} {currentHotelCode ? `· ${currentHotelCode}` : ''}
        </span>
      </div>
    </div>
  );
}
