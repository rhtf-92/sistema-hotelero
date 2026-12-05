'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarDays,
  UserCheck,
  BedDouble,
  Sparkles,
  Receipt,
  FileText,
  Wallet,
  BarChart3,
  Server,
  ShieldCheck,
  Building2,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTenantStore } from '../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useActiveSession } from '../../hooks/use-active-session';
import { canAccessRoute } from '../../lib/rbac';
import { PlatformBrandLogo } from '../common/platform-brand-logo';
import { SidebarUserMenu } from './sidebar-user-menu';

const SIDEBAR_STORAGE_KEY = 'pms_sidebar_collapsed';

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  alwaysVisible?: boolean;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const HQ_NAV_GROUPS: NavGroup[] = [
  {
    group: 'Control Plane & Gobernanza',
    items: [
      {
        name: 'Dashboard Ejecutivo',
        href: '/admin/dashboard',
        icon: LayoutDashboard,
        alwaysVisible: true,
      },
      {
        name: 'Consola Multi-Empresa',
        href: '/admin/superadmin',
        icon: Server,
        badge: 'SaaS',
      },
      {
        name: 'Usuarios, Perfiles & IAM',
        href: '/admin/iam',
        icon: ShieldCheck,
        badge: 'IAM',
      },
      {
        name: 'Configuración General',
        href: '/admin/settings',
        icon: Settings,
        badge: 'CONFIG',
      },
    ],
  },
];

const HOTEL_NAV_GROUPS: NavGroup[] = [
  {
    group: 'Front Desk & Operaciones',
    items: [
      {
        name: 'Dashboard Operativo',
        href: '/admin/dashboard',
        icon: LayoutDashboard,
        alwaysVisible: true,
      },
      {
        name: 'Matriz Gantt',
        href: '/admin/gantt',
        icon: CalendarDays,
        badge: 'En Vivo',
      },
      {
        name: 'Mostrador Express',
        href: '/admin/frontdesk',
        icon: UserCheck,
      },
      {
        name: 'Habitaciones & Tarifas',
        href: '/admin/rooms',
        icon: BedDouble,
      },
      {
        name: 'Housekeeping',
        href: '/admin/housekeeping',
        icon: Sparkles,
      },
    ],
  },
  {
    group: 'Finanzas & SUNAT',
    items: [
      {
        name: 'Folios & Minibar POS',
        href: '/admin/billing',
        icon: Receipt,
      },
      {
        name: 'Facturación SUNAT',
        href: '/admin/sunat',
        icon: FileText,
        badge: 'UBL 2.1',
      },
      {
        name: 'Caja Chica & Turnos',
        href: '/admin/cashier',
        icon: Wallet,
      },
      {
        name: 'Reportes & SIRE RVIE',
        href: '/admin/reports',
        icon: BarChart3,
      },
    ],
  },
  {
    group: 'Gobernanza & Matriz IAM',
    items: [
      {
        name: 'Usuarios, Roles & Permisos',
        href: '/admin/staff',
        icon: ShieldCheck,
        badge: 'IAM',
      },
    ],
  },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const { activeHotel, activeHotelCode } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);
  const { user, isHotelTab, hotelCode: routeHotelCode, basePath } = useActiveSession();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'true') setCollapsed(true);
    } catch {}
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const isHotelWorkspace = isHotelTab;

  const visibleGroups = useMemo(() => {
    const source = isHotelWorkspace ? HOTEL_NAV_GROUPS : HQ_NAV_GROUPS;
    return source
      .map((group) => {
        const items = group.items
          .map((item) => ({
            ...item,
            href: isHotelTab ? item.href.replace(/^\/admin(?=\/|$)/, basePath) : item.href,
          }))
          .filter((item) => {
            if (item.alwaysVisible) return true;
            if (!user) return false;
            return canAccessRoute(user, item.href);
          });
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [user, isHotelWorkspace, isHotelTab, basePath]);

  const effectiveHotelCode = routeHotelCode || activeHotel?.code || user?.hotelCode || activeHotelCode;
  const brandName = isHotelWorkspace
    ? activeHotel?.name || user?.hotelName || effectiveHotelCode || 'Sede Hotelera'
    : platformSettings.platformName || 'Plataforma PMS';
  const brandBadge = isHotelWorkspace
    ? effectiveHotelCode || 'PMS'
    : platformSettings.platformShortName || 'PMS';
  const brandSubtitle = isHotelWorkspace
    ? activeHotel?.companyName || user?.companyName || 'Panel Operativo de Sede'
    : platformSettings.platformTagline || 'Consola Central';

  return (
    <aside
      className={cn(
        'hidden md:flex flex-col flex-shrink-0 sidebar-surface text-sidebar-foreground border-r border-sidebar-border shadow-xl shadow-slate-950/15 h-screen sticky top-0 z-30 overflow-visible transition-all duration-200',
        collapsed ? 'w-[74px]' : 'w-64',
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          'h-16 flex items-center border-b border-sidebar-border transition-all duration-200',
          collapsed ? 'justify-center px-2' : 'justify-between px-4',
        )}
      >
        <Link
          href={`${basePath}/dashboard`}
          className={cn('flex items-center gap-2.5 min-w-0 group', collapsed && 'justify-center')}
          title={collapsed ? `${brandName} · ${brandBadge}` : undefined}
        >
          {isHotelWorkspace ? (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 via-amber-600 to-amber-700 flex items-center justify-center font-bold text-slate-950 shadow-md shadow-amber-500/20 ring-1 ring-amber-400/30 shrink-0 group-hover:scale-105 transition-transform">
              <Building2 className="w-5 h-5 text-slate-950" />
            </div>
          ) : (
            <PlatformBrandLogo size="sm" className="group-hover:scale-105 transition-transform" />
          )}
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sidebar-foreground text-sm tracking-tight truncate">
                  {brandName}
                </span>
                <span className="text-[9px] bg-amber-400/15 text-amber-300 font-bold px-1.5 py-0.5 rounded-md border border-amber-400/30 uppercase tracking-wider shrink-0">
                  {brandBadge}
                </span>
              </div>
              <span className="text-[11px] text-sidebar-muted truncate block">
                {brandSubtitle}
              </span>
            </div>
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Colapsar menú lateral"
            title="Colapsar menú lateral"
            className="p-1.5 rounded-lg text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Expand button when collapsed */}
      {collapsed && (
        <div className="flex justify-center pt-2.5 pb-1">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Expandir menú lateral"
            title="Expandir menú lateral"
            className="p-1.5 rounded-lg text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Groups */}
      <nav className={cn('flex-1 py-4 space-y-5 overflow-y-auto', collapsed ? 'px-2' : 'px-3')}>
        {visibleGroups.map((group) => (
          <div key={group.group} className="space-y-1">
            {!collapsed ? (
              <h4 className="px-3 text-[10px] font-bold text-sidebar-muted/75 uppercase tracking-[0.14em]">
                {group.group}
              </h4>
            ) : (
              <div className="mx-2 my-1 border-t border-sidebar-border/80" />
            )}

            <div className="space-y-1 pt-1">
              {group.items.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
                const Icon = item.icon;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    title={collapsed ? item.name : undefined}
                    className={cn(
                      'relative group flex items-center rounded-xl text-xs font-medium transition-all duration-150',
                      collapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5',
                      isActive
                        ? 'bg-amber-400/12 text-amber-300 border border-amber-400/25 shadow-sm font-semibold'
                        : 'text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-accent border border-transparent',
                    )}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-gradient-to-b from-amber-300 to-amber-500"
                      />
                    )}

                    <div className={cn('flex items-center min-w-0', collapsed ? 'justify-center' : 'gap-2.5')}>
                      <Icon
                        className={cn(
                          'w-4 h-4 flex-shrink-0 transition-colors',
                          isActive
                            ? 'text-amber-300'
                            : 'text-sidebar-muted group-hover:text-sidebar-foreground',
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.name}</span>}
                    </div>

                    {!collapsed && item.badge && (
                      <span
                        className={cn(
                          'text-[9px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider shrink-0',
                          isActive
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/[0.06] text-sidebar-muted',
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Static Sidebar Footer: Compact DB Status + User Menu */}
      <div
        className={cn(
          'border-t border-sidebar-border bg-black/15 space-y-2.5',
          collapsed ? 'p-2' : 'p-3',
        )}
      >
        {collapsed ? (
          <div
            title={
              isHotelWorkspace
                ? `BD Dedicada: ${activeHotel?.database?.dbName || `pms_tenant_${brandBadge.toLowerCase()}`}`
                : 'Infraestructura saludable: PostgreSQL 16 & Redis 7'
            }
            className="flex items-center justify-center p-2 rounded-xl bg-white/[0.04] border border-sidebar-border text-sidebar-foreground"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          </div>
        ) : (
          <div className="flex items-center justify-between px-3 py-1.5 text-xs bg-white/[0.04] border border-sidebar-border text-sidebar-foreground rounded-xl shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="text-[11px] text-sidebar-foreground/90 font-semibold truncate">
                {isHotelWorkspace
                  ? activeHotel?.database?.dbName || `BD ${brandBadge}`
                  : 'PostgreSQL 16 · Redis 7'}
              </span>
            </div>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </div>
        )}

        <SidebarUserMenu variant={collapsed ? 'sidebar-collapsed' : 'sidebar'} />
      </div>
    </aside>
  );
}
