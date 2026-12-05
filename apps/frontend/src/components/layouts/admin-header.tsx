'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { TenantSwitcher } from './tenant-switcher';
import { SidebarUserMenu } from './sidebar-user-menu';
import { useTenantStore } from '../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useActiveSession } from '../../hooks/use-active-session';

function resolveBreadcrumb(pathname: string | null, isHotelWorkspace: boolean): { section: string; title: string } {
  if (!pathname || pathname.startsWith('/admin/dashboard')) {
    return isHotelWorkspace
      ? { section: 'Panel de Sede', title: 'Dashboard Operativo' }
      : { section: 'Control Plane', title: 'Dashboard Ejecutivo' };
  }
  if (pathname.startsWith('/admin/superadmin')) {
    return { section: 'Control Plane', title: 'Consola Multi-Empresa' };
  }
  if (pathname.startsWith('/admin/iam')) {
    return { section: 'Control Plane', title: 'Centro IAM & Seguridad' };
  }
  if (pathname.startsWith('/admin/settings')) {
    return { section: 'Control Plane', title: 'Configuración General' };
  }
  if (pathname.startsWith('/admin/staff')) {
    return { section: 'Gobernanza de Sede', title: 'Usuarios, Roles & Permisos' };
  }
  if (pathname.startsWith('/admin/gantt')) {
    return { section: 'Operaciones', title: 'Matriz Gantt' };
  }
  if (pathname.startsWith('/admin/frontdesk')) {
    return { section: 'Operaciones', title: 'Mostrador Express' };
  }
  if (pathname.startsWith('/admin/rooms')) {
    return { section: 'Operaciones', title: 'Habitaciones & Tarifas' };
  }
  if (pathname.startsWith('/admin/housekeeping')) {
    return { section: 'Operaciones', title: 'Housekeeping' };
  }
  if (pathname.startsWith('/admin/billing')) {
    return { section: 'Finanzas', title: 'Folios & Minibar POS' };
  }
  if (pathname.startsWith('/admin/sunat')) {
    return { section: 'Finanzas', title: 'Facturación SUNAT' };
  }
  if (pathname.startsWith('/admin/cashier')) {
    return { section: 'Finanzas', title: 'Caja Chica & Turnos' };
  }
  if (pathname.startsWith('/admin/reports')) {
    return { section: 'Analítica', title: 'Reportes & SIRE RVIE' };
  }
  return { section: isHotelWorkspace ? 'Panel de Sede' : 'Control Plane', title: 'Panel Administrativo' };
}

export function AdminHeader() {
  const pathname = usePathname();
  const { user, isHotelTab, hotelCode: routeHotelCode } = useActiveSession();
  const { activeHotel, activeHotelCode } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);

  const isHotelWorkspace = isHotelTab;

  const normalizedPathname = pathname
    ? pathname.replace(/^\/h\/[^/]+\/admin(?=\/|$)/, '/admin')
    : pathname;

  const { section, title } = resolveBreadcrumb(normalizedPathname, isHotelWorkspace);
  const effectiveHotelCode = routeHotelCode || activeHotel?.code || user?.hotelCode || activeHotelCode;

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-header-border bg-header/85 px-4 sm:px-6 shadow-2xs backdrop-blur-xl transition-colors duration-200">
      {/* Left: Dynamic Breadcrumb + Refined TenantSwitcher */}
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <span className="truncate">{section}</span>
            <ChevronRight className="w-3 h-3 shrink-0 text-amber-500/75" />
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 font-bold tracking-wider truncate">
              {isHotelWorkspace ? effectiveHotelCode || 'SEDE' : platformSettings.platformShortName || 'PMS'}
            </span>
          </div>
          <h2 className="text-sm sm:text-base font-bold text-foreground tracking-tight truncate leading-tight mt-0.5">
            {title}
          </h2>
        </div>

        <div className="hidden xl:block h-7 w-px bg-border/80" />

        <div className="hidden lg:block">
          <TenantSwitcher />
        </div>
      </div>

      {/* Right: Mobile-only compact account menu (desktop controls live in Sidebar footer) */}
      <div className="md:hidden">
        <SidebarUserMenu variant="header-mobile" />
      </div>
    </header>
  );
}
