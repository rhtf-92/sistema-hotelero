'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Building2,
  Briefcase,
  Database,
  ShieldCheck,
  Users,
  UserCheck,
  KeyRound,
  ScrollText,
  RefreshCw,
  ArrowRight,
  Sun,
  Moon,
  Server,
  CalendarDays,
  BedDouble,
  Sparkles,
  Receipt,
  FileText,
  Wallet,
  BarChart3,
  Plus,
  Lock,
  CheckCircle2,
  Layers,
  Settings,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';
import { Button } from '../../../../components/ui/button';
import { useAuthStore } from '../../../../stores/auth-store';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { verifyHotelSessionLive } from '../../../../lib/hotel-session';
import { apiClient } from '../../../../lib/api-client';
import { iamApi, IamSummaryDto } from '../../../../lib/iam-api';
import {
  isSuperAdmin,
  canAccessRoute,
  canAccessAnyModule,
  hasAnyPermission,
} from '../../../../lib/rbac';

interface CentralMetricsDto {
  companiesCount: number;
  hotelsCount: number;
  activeDatabasesCount?: number;
  activeSubscriptionsCount?: number;
}

interface HotelSetupStatusDto {
  staffCount: number;
  rolesCount: number;
  roomTypesCount: number;
  roomsCount: number;
  seasonsCount: number;
  policiesCount: number;
  cashRegistersCount: number;
  openShiftsCount: number;
  bookingsCount: number;
  invoicesCount: number;
}

interface QuickModuleCard {
  id: string;
  title: string;
  description: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
  accentBg: string;
  accentText: string;
  hotelOperationalModule?: string;
}

const MODULE_CATALOG: QuickModuleCard[] = [
  {
    id: 'superadmin',
    title: 'Consola Multi-Empresa & Sedes',
    description:
      'Gobernanza de holdings matrices, aprovisionamiento de hoteles y monitoreo de bases de datos tenant aisladas.',
    href: '/admin/superadmin',
    icon: Server,
    badge: 'Control Plane',
    accentBg: 'bg-amber-500/15 border-amber-500/30',
    accentText: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'iam',
    title: 'Centro de Identidad & Acceso (IAM)',
    description:
      'Administración de usuarios centrales, perfiles de seguridad, roles jerárquicos, matriz de permisos y auditoría.',
    href: '/admin/iam',
    icon: ShieldCheck,
    badge: 'Seguridad RBAC',
    accentBg: 'bg-indigo-500/15 border-indigo-500/30',
    accentText: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'settings',
    title: 'Configuración General de Plataforma',
    description:
      'Personalización de marca blanca, logos claro/oscuro, datos legales, horario solar, planes SaaS y diagnóstico en vivo.',
    href: '/admin/settings',
    icon: Settings,
    badge: 'Marca Blanca',
    accentBg: 'bg-emerald-500/15 border-emerald-500/30',
    accentText: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'gantt',
    title: 'Matriz Gantt de Reservas',
    description: 'Visualización cronológica de ocupación, check-ins y bloqueos anti-overbooking en vivo.',
    href: '/admin/gantt',
    icon: CalendarDays,
    badge: 'Operación',
    accentBg: 'bg-sky-500/15 border-sky-500/30',
    accentText: 'text-sky-600 dark:text-sky-400',
    hotelOperationalModule: 'gantt',
  },
  {
    id: 'frontdesk',
    title: 'Mostrador Express (Front Desk)',
    description: 'Recepción rápida de huéspedes, asignaciones de habitación y registro de arribos.',
    href: '/admin/frontdesk',
    icon: UserCheck,
    badge: 'Recepción',
    accentBg: 'bg-emerald-500/15 border-emerald-500/30',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    hotelOperationalModule: 'frontdesk',
  },
  {
    id: 'rooms',
    title: 'Habitaciones & Tarifas',
    description: 'Inventario de habitaciones, categorías, amenidades y tarifas dinámicas por temporada.',
    href: '/admin/rooms',
    icon: BedDouble,
    badge: 'Inventario',
    accentBg: 'bg-violet-500/15 border-violet-500/30',
    accentText: 'text-violet-600 dark:text-violet-400',
    hotelOperationalModule: 'rooms',
  },
  {
    id: 'housekeeping',
    title: 'Housekeeping & Limpieza',
    description: 'Control de estado de limpieza, inspecciones y prioridades de piso en tiempo real.',
    href: '/admin/housekeeping',
    icon: Sparkles,
    badge: 'Operación',
    accentBg: 'bg-teal-500/15 border-teal-500/30',
    accentText: 'text-teal-600 dark:text-teal-400',
    hotelOperationalModule: 'housekeeping',
  },
  {
    id: 'billing',
    title: 'Folios & Minibar POS',
    description: 'Gestión de cargos por estadía, consumos de restaurante/minibar y liquidación de cuentas.',
    href: '/admin/billing',
    icon: Receipt,
    badge: 'Finanzas',
    accentBg: 'bg-orange-500/15 border-orange-500/30',
    accentText: 'text-orange-600 dark:text-orange-400',
    hotelOperationalModule: 'billing',
  },
  {
    id: 'sunat',
    title: 'Facturación Electrónica SUNAT',
    description: 'Emisión de Facturas, Boletas y Notas UBL 2.1 con firma XAdES-BES y exoneración D.L. 919.',
    href: '/admin/sunat',
    icon: FileText,
    badge: 'UBL 2.1',
    accentBg: 'bg-blue-500/15 border-blue-500/30',
    accentText: 'text-blue-600 dark:text-blue-400',
    hotelOperationalModule: 'sunat',
  },
  {
    id: 'cashier',
    title: 'Caja Chica & Turnos',
    description: 'Apertura, arqueo y cierre de turnos de caja con trazabilidad de medios de pago.',
    href: '/admin/cashier',
    icon: Wallet,
    badge: 'Tesorería',
    accentBg: 'bg-rose-500/15 border-rose-500/30',
    accentText: 'text-rose-600 dark:text-rose-400',
    hotelOperationalModule: 'cashier',
  },
  {
    id: 'reports',
    title: 'Reportes & SIRE RVIE',
    description: 'Reportes gerenciales, auditoría contable y exportación de registro de ventas SIRE.',
    href: '/admin/reports',
    icon: BarChart3,
    badge: 'Analítica',
    accentBg: 'bg-purple-500/15 border-purple-500/30',
    accentText: 'text-purple-600 dark:text-purple-400',
    hotelOperationalModule: 'reports',
  },
  {
    id: 'staff',
    title: 'Usuarios, Roles & Permisos',
    description: 'Consola IAM de la sede: personal local, roles jerárquicos, matriz de permisos por módulo y auditoría.',
    href: '/admin/staff',
    icon: ShieldCheck,
    badge: 'IAM Sede',
    accentBg: 'bg-amber-500/15 border-amber-500/30',
    accentText: 'text-amber-600 dark:text-amber-400',
    hotelOperationalModule: 'staff',
  },
];

function getSolarGreeting(): { greeting: string; isNight: boolean } {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 12) return { greeting: 'Buenos días', isNight: false };
  if (hour >= 12 && hour < 18) return { greeting: 'Buenas tardes', isNight: false };
  return { greeting: 'Buenas noches', isNight: true };
}

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'U').toUpperCase();
}

export default function ExecutiveDashboardPage() {
  const { refreshSession } = useAuthStore();
  const { user, isHotelTab, hotelCode: routeHotelCode, basePath } = useActiveSession();
  const { activeHotel, activeHotelCode } = useTenantStore();

  const isHotelWorkspace = isHotelTab;

  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [metrics, setMetrics] = useState<CentralMetricsDto | null>(null);
  const [iamSummary, setIamSummary] = useState<IamSummaryDto | null>(null);
  const [hotelStaffCount, setHotelStaffCount] = useState<number>(0);
  const [setupStatus, setSetupStatus] = useState<HotelSetupStatusDto | null>(null);
  const fetchedOnceRef = useRef(false);

  const superAdmin = isSuperAdmin(user);

  const canViewCompanies = useMemo(() => {
    if (!user || isHotelWorkspace) return false;
    if (superAdmin) return true;
    return (
      canAccessAnyModule(user, ['companies', 'hotels']) &&
      hasAnyPermission(user, ['companies.read', 'companies.manage', 'hotels.read', 'hotels.manage', 'hotels.provision'])
    );
  }, [user, superAdmin, isHotelWorkspace]);

  const canViewIam = useMemo(() => {
    if (!user || isHotelWorkspace) return false;
    if (superAdmin) return true;
    return (
      canAccessAnyModule(user, ['iam', 'audit']) &&
      hasAnyPermission(user, ['users.read', 'profiles.read', 'roles.read', 'permissions.read', 'audit.read'])
    );
  }, [user, superAdmin, isHotelWorkspace]);

  const fetchDashboardData = useCallback(
    async (isInitial = false) => {
      if (isInitial) {
        setInitialLoading(true);
      } else {
        setIsRefreshing(true);
        if (isHotelTab && routeHotelCode) {
          await verifyHotelSessionLive(routeHotelCode);
        } else {
          await refreshSession();
        }
      }

      try {
        const tasks: Promise<void>[] = [];

        if (isHotelWorkspace) {
          tasks.push(
            apiClient
              .get<HotelSetupStatusDto>('/reports/setup-status')
              .then((res) => {
                if (res && typeof res === 'object') {
                  setSetupStatus(res);
                  if (typeof res.staffCount === 'number') {
                    setHotelStaffCount(res.staffCount);
                  }
                }
              })
              .catch(() => setSetupStatus(null)),
          );
          if (canAccessRoute(user, `${basePath}/staff`)) {
            tasks.push(
              apiClient
                .get<{ summary?: { total?: number } }>('/tenant-users')
                .then((res) => {
                  if (typeof res?.summary?.total === 'number') {
                    setHotelStaffCount(res.summary.total);
                  }
                })
                .catch(() => {}),
            );
          }
        } else {
          if (canViewCompanies) {
            tasks.push(
              apiClient
                .get<CentralMetricsDto>('/hotels/central/metrics')
                .then((res) => {
                  if (res && typeof res === 'object') {
                    setMetrics({
                      companiesCount: res.companiesCount ?? 0,
                      hotelsCount: res.hotelsCount ?? 0,
                      activeDatabasesCount: res.activeDatabasesCount ?? res.hotelsCount ?? 0,
                      activeSubscriptionsCount: res.activeSubscriptionsCount ?? 0,
                    });
                  }
                })
                .catch(() => {
                  setMetrics({ companiesCount: 0, hotelsCount: 0, activeDatabasesCount: 0, activeSubscriptionsCount: 0 });
                }),
            );
          }

          if (canViewIam) {
            tasks.push(
              iamApi
                .getSummary()
                .then((res) => {
                  if (res) setIamSummary(res);
                })
                .catch(() => {}),
            );
          }
        }

        await Promise.all(tasks);
      } finally {
        setInitialLoading(false);
        setIsRefreshing(false);
      }
    },
    [canViewCompanies, canViewIam, isHotelWorkspace, user, refreshSession],
  );

  useEffect(() => {
    if (!user) return;
    fetchedOnceRef.current = true;
    fetchDashboardData(true);
  }, [user, isHotelWorkspace, activeHotelCode, fetchDashboardData]);

  const authorizedModules = useMemo(() => {
    if (!user) return [];
    const candidates = isHotelWorkspace
      ? MODULE_CATALOG.filter((mod) => Boolean(mod.hotelOperationalModule))
      : MODULE_CATALOG.filter((mod) => !mod.hotelOperationalModule);

    return candidates
      .map((mod) => ({
        ...mod,
        href: isHotelTab ? mod.href.replace(/^\/admin(?=\/|$)/, basePath) : mod.href,
      }))
      .filter((mod) => canAccessRoute(user, mod.href));
  }, [user, isHotelWorkspace, isHotelTab, basePath]);

  const { greeting, isNight } = getSolarGreeting();
  const fullName = user?.fullName || 'Usuario Corporativo';
  const roleLabel = user?.roleName || user?.role || 'Usuario';
  const profileLabel = user?.profileName || 'Perfil Estándar';
  const profileScope = user?.profileScope || (user?.isGlobal ? 'GLOBAL' : 'HOTEL');
  const allowedModulesList = Array.isArray(user?.allowedModules) ? user.allowedModules : ['dashboard'];
  const effectivePermissions = Array.isArray(user?.permissions) ? user.permissions : [];

  return (
    <div className="space-y-8">
      {/* Solar Welcome Executive Header */}
      <Card className="card-elevated relative border-border/85 bg-gradient-to-br from-card via-card to-muted/40 overflow-hidden rounded-2xl">
        <div className="h-1 w-full bg-gradient-to-r from-amber-400/25 via-amber-500 to-amber-400/25" />
        <div className="pointer-events-none absolute -top-24 right-8 h-48 w-80 rounded-full bg-amber-500/10 blur-3xl" />
        <CardContent className="relative z-10 p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-700 text-slate-950 font-black text-lg flex items-center justify-center shadow-lg shadow-amber-500/20 ring-2 ring-amber-500/25 shrink-0">
              {getInitials(fullName)}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {isNight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  {greeting},
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
                  {fullName}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Badge variant="gold" className="text-[11px] font-bold gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  {roleLabel}
                </Badge>
                <Badge variant="info" className="text-[11px] font-semibold gap-1">
                  <UserCheck className="w-3 h-3" />
                  {profileLabel} · {profileScope}
                </Badge>
                <Badge variant="outline" className="text-[11px] font-mono text-muted-foreground gap-1 border-border/85">
                  <KeyRound className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  {superAdmin && effectivePermissions.length === 0
                    ? 'Acceso Total (*)'
                    : `${effectivePermissions.length} permisos activos`}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchDashboardData(false)}
              disabled={isRefreshing || initialLoading}
              className="h-9 text-xs font-semibold gap-1.5 border-border/85 bg-background/70 hover:bg-accent"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-600 dark:text-amber-400' : ''}`} />
              <span>{isRefreshing ? 'Sincronizando...' : 'Sincronizar'}</span>
            </Button>

            {canViewCompanies && (
              <Link href="/admin/superadmin">
                <Button
                  size="sm"
                  className="h-9 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-semibold text-xs gap-1.5 shadow-sm shadow-amber-500/20 border border-amber-400/40"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Consola Multi-Empresa</span>
                </Button>
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Hotel Operational KPIs Section (when in HOTEL workspace) */}
      {isHotelWorkspace && (() => {
        const s = setupStatus;
        const checklistSteps = [
          {
            step: 1,
            title: 'Equipo, Roles & Permisos',
            description: 'Define roles locales y registra al personal operativo de la sede.',
            href: `${basePath}/staff`,
            cta: 'Abrir IAM Sede',
            done: (s?.rolesCount ?? 0) >= 1 && (s?.staffCount ?? hotelStaffCount) >= 1,
            metric: `${s?.staffCount ?? hotelStaffCount} usuarios · ${s?.rolesCount ?? 0} roles`,
          },
          {
            step: 2,
            title: 'Categorías y Habitaciones Físicas',
            description: 'Configura tipos de habitación, tarifas base y numeración por piso.',
            href: `${basePath}/rooms`,
            cta: 'Configurar Habitaciones',
            done: (s?.roomTypesCount ?? activeHotel?.roomTypes?.length ?? 0) > 0 && (s?.roomsCount ?? 0) > 0,
            metric: `${s?.roomTypesCount ?? activeHotel?.roomTypes?.length ?? 0} categorías · ${s?.roomsCount ?? 0} habs.`,
          },
          {
            step: 3,
            title: 'Temporadas y Políticas de Cancelación',
            description: 'Establece tarifas dinámicas por temporada y reglas de cancelación.',
            href: `${basePath}/rooms`,
            cta: 'Definir Reglas',
            done: (s?.policiesCount ?? 0) > 0 || (s?.seasonsCount ?? 0) > 0,
            metric: `${s?.seasonsCount ?? 0} temporadas · ${s?.policiesCount ?? 0} políticas`,
          },
          {
            step: 4,
            title: 'Caja Registradora Operativa',
            description: 'Registra cajas de recepción y habilita turnos de cobro.',
            href: `${basePath}/cashier`,
            cta: 'Configurar Caja',
            done: (s?.cashRegistersCount ?? 0) > 0,
            metric: `${s?.cashRegistersCount ?? 0} cajas · ${s?.openShiftsCount ?? 0} abiertas`,
          },
          {
            step: 5,
            title: 'Operación Front Desk & Reservas',
            description: 'Registra tu primera reserva o walk-in, realiza check-in y emite comprobantes.',
            href: `${basePath}/frontdesk`,
            cta: 'Abrir Front Desk',
            done: (s?.bookingsCount ?? 0) > 0,
            metric: `${s?.bookingsCount ?? 0} reservas · ${s?.invoicesCount ?? 0} CPE`,
          },
        ];
        const completedCount = checklistSteps.filter((st) => st.done).length;
        const progressPct = Math.round((completedCount / checklistSteps.length) * 100);

        return (
        <div className="space-y-6">
          {isHotelTab && (
            <Card className="card-elevated relative border-amber-500/35 bg-gradient-to-br from-amber-500/8 via-card to-card rounded-2xl overflow-hidden">
              <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-500/75 to-transparent" />
              <CardContent className="p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={progressPct === 100 ? 'success' : 'gold'} className="text-[10px] font-bold uppercase tracking-wider">
                        {progressPct === 100 ? 'Sede Lista al 100%' : 'Puesta en Marcha del Gerente'}
                      </Badge>
                      <span className="text-xs font-mono text-muted-foreground tabular-nums">
                        {completedCount} de {checklistSteps.length} pasos completados ({progressPct}%)
                      </span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-foreground tracking-tight">
                      Checklist Operativo de Sede en Vivo
                    </h2>
                  </div>
                  <div className="w-full sm:w-56 space-y-1.5">
                    <div className="flex justify-between text-[11px] font-mono font-bold">
                      <span className="text-muted-foreground">Progreso</span>
                      <span className="text-amber-700 dark:text-amber-300 tabular-nums">{progressPct}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-muted/80 overflow-hidden border border-border/70">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-500"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  {checklistSteps.map((item) => (
                    <Link key={item.step} href={item.href} className="group">
                      <div
                        className={`h-full p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                          item.done
                            ? 'border-emerald-500/35 bg-emerald-500/8 hover:border-emerald-500/65'
                            : 'border-border/85 bg-background/85 hover:border-amber-500/55 hover:shadow-md'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider ${
                                item.done
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              Paso {item.step}
                            </span>
                            {item.done ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <span className="w-2 h-2 rounded-full bg-amber-500/75 shrink-0" />
                            )}
                          </div>
                          <h3 className="text-xs font-extrabold text-foreground group-hover:text-amber-700 dark:group-hover:text-amber-300 leading-snug transition-colors">
                            {item.title}
                          </h3>
                          <p className="text-[11px] text-muted-foreground leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                        <div className="space-y-1.5 pt-2 border-t border-border/60">
                          <span className="text-[10px] font-mono text-muted-foreground block truncate">
                            {item.metric}
                          </span>
                          <span className="text-[11px] font-bold text-foreground/85 group-hover:text-amber-700 dark:group-hover:text-amber-300 inline-flex items-center gap-1 transition-colors">
                            {item.cta} <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Panel Operativo de Sede · {activeHotel?.name || user?.hotelName || activeHotelCode}
            </h2>
            <span className="text-[11px] text-muted-foreground font-mono">
              BD Dedicada · {activeHotel?.database?.dbName || `pms_tenant_${(activeHotel?.code || activeHotelCode || 'sede').toLowerCase()}`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-amber-500/40 transition-colors">
              <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                    Categorías de Habitación
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                    {initialLoading ? '—' : (setupStatus?.roomTypesCount ?? activeHotel?.roomTypes?.length ?? 0)}
                  </span>
                  <span className="text-[11px] text-muted-foreground mt-1 block">
                    {setupStatus?.seasonsCount ?? 0} temp. · {setupStatus?.policiesCount ?? 0} políticas
                  </span>
                </div>
                <div className="h-11 w-11 rounded-2xl bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-sky-500/40 transition-colors">
              <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                    Habitaciones Físicas
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                    {initialLoading ? '—' : (setupStatus?.roomsCount ?? 0)}
                  </span>
                  <span className="text-[11px] text-muted-foreground mt-1 block">
                    {setupStatus?.bookingsCount ?? 0} reservas registradas
                  </span>
                </div>
                <div className="h-11 w-11 rounded-2xl bg-sky-500/12 text-sky-700 dark:text-sky-400 border border-sky-500/25 flex items-center justify-center shrink-0">
                  <BedDouble className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-emerald-500/40 transition-colors">
              <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                    Personal de Sede
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                    {initialLoading ? '—' : (setupStatus?.staffCount ?? hotelStaffCount)}
                  </span>
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-1 block">
                    {setupStatus?.rolesCount ?? 0} roles en BD local
                  </span>
                </div>
                <div className="h-11 w-11 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-purple-500/40 transition-colors">
              <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                    Cajas & Tesorería
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                    {initialLoading ? '—' : (setupStatus?.cashRegistersCount ?? 0)}
                  </span>
                  <span className="text-[11px] text-muted-foreground mt-1 block">
                    {setupStatus?.openShiftsCount ?? 0} turno(s) abierto(s) · {activeHotel?.defaultCurrency || activeHotel?.currency || 'PEN'}
                  </span>
                </div>
                <div className="h-11 w-11 rounded-2xl bg-purple-500/12 text-purple-700 dark:text-purple-400 border border-purple-500/25 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
        );
      })()}

      {/* Authorized Live KPIs Section */}
      {(canViewCompanies || canViewIam) && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Indicadores Ejecutivos en Vivo
            </h2>
            <span className="text-[11px] text-muted-foreground font-mono">
              Control Plane · pms_global_control
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {canViewCompanies && (
              <>
                <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-amber-500/40 transition-colors">
                  <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                        Empresas Matrices
                      </span>
                      <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                        {initialLoading && !metrics ? (
                          <span className="inline-block w-10 h-7 bg-muted animate-pulse rounded" />
                        ) : (
                          metrics?.companiesCount ?? 0
                        )}
                      </span>
                      <span className="text-[11px] text-muted-foreground mt-1 block">
                        Holdings registrados en BD
                      </span>
                    </div>
                    <div className="h-11 w-11 rounded-2xl bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 flex items-center justify-center shrink-0">
                      <Briefcase className="w-5 h-5" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-sky-500/40 transition-colors">
                  <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                        Hoteles Aprovisionados
                      </span>
                      <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                        {initialLoading && !metrics ? (
                          <span className="inline-block w-10 h-7 bg-muted animate-pulse rounded" />
                        ) : (
                          metrics?.hotelsCount ?? 0
                        )}
                      </span>
                      <span className="text-[11px] text-muted-foreground mt-1 block">
                        Bases de datos tenant: {metrics?.activeDatabasesCount ?? 0}
                      </span>
                    </div>
                    <div className="h-11 w-11 rounded-2xl bg-sky-500/12 text-sky-700 dark:text-sky-400 border border-sky-500/25 flex items-center justify-center shrink-0">
                      <Database className="w-5 h-5" />
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            {canViewIam && (
              <>
                <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-emerald-500/40 transition-colors">
                  <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                        Usuarios IAM
                      </span>
                      <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                        {initialLoading && !iamSummary ? (
                          <span className="inline-block w-10 h-7 bg-muted animate-pulse rounded" />
                        ) : (
                          iamSummary?.users ?? 0
                        )}
                      </span>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-1 block">
                        {iamSummary?.activeUsers ?? 0} activos · {iamSummary?.roles ?? 0} roles · {iamSummary?.profiles ?? 0} perfiles
                      </span>
                    </div>
                    <div className="h-11 w-11 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl hover:border-purple-500/40 transition-colors">
                  <CardContent className="p-5 sm:p-6 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                        Permisos & Auditoría
                      </span>
                      <span className="text-2xl sm:text-3xl font-black text-foreground mt-1.5 block font-mono tabular-nums">
                        {initialLoading && !iamSummary ? (
                          <span className="inline-block w-10 h-7 bg-muted animate-pulse rounded" />
                        ) : (
                          iamSummary?.permissions ?? effectivePermissions.length
                        )}
                      </span>
                      <span className="text-[11px] text-muted-foreground mt-1 block">
                        {iamSummary?.auditLogsTotal ?? 0} eventos de auditoría
                      </span>
                    </div>
                    <div className="h-11 w-11 rounded-2xl bg-purple-500/12 text-purple-700 dark:text-purple-400 border border-purple-500/25 flex items-center justify-center shrink-0">
                      <ScrollText className="w-5 h-5" />
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      {/* Clean Onboarding Banner when 0 companies exist (only for users authorized to provision) */}
      {canViewCompanies && !initialLoading && metrics && metrics.companiesCount === 0 && (
        <Card className="card-elevated border-dashed border-amber-500/40 bg-amber-500/6 rounded-2xl">
          <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-foreground">
                  Entorno Control Plane limpio y listo para aprovisionar
                </h3>
                <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
                  Actualmente existen 0 empresas matrices y 0 hoteles registrados. Puedes dar de alta tu primera empresa
                  matriz (Holding) y su primera sede hotelera con base de datos aislada desde la Consola Multi-Empresa.
                </p>
              </div>
            </div>

            <Link href="/admin/superadmin" className="shrink-0">
              <Button
                size="sm"
                className="bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-semibold text-xs h-9 px-4 gap-1.5 shadow-sm shadow-amber-500/20"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar Primera Empresa</span>
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Authorized Modules Grid */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Módulos Autorizados para tu Perfil ({authorizedModules.length})
          </h2>
        </div>

        {authorizedModules.length === 0 ? (
          <Card className="border-dashed border-border/85 p-8 text-center space-y-2 rounded-2xl">
            <Lock className="w-7 h-7 mx-auto text-muted-foreground/50" />
            <p className="text-sm font-semibold text-foreground">
              Tu perfil actual tiene acceso únicamente al Dashboard Ejecutivo
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Solicita al Super Administrador la habilitación de módulos adicionales en tu perfil de seguridad.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {authorizedModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link key={mod.id} href={mod.href} className="group block">
                  <Card className="card-elevated h-full border-border/85 bg-card/95 hover:border-amber-500/45 transition-all duration-200 rounded-2xl">
                    <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${mod.accentBg} ${mod.accentText}`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          <Badge variant="outline" className="text-[10px] font-semibold border-border/80">
                            {mod.badge}
                          </Badge>
                        </div>

                        <div>
                          <h3 className="font-bold text-base text-foreground group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                            {mod.title}
                          </h3>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {mod.description}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-border/70 flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300">
                        <span>Abrir módulo</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* My Profile, Role & Effective Permissions Panel */}
      <Card className="card-elevated border-border/85 bg-card/95 rounded-2xl overflow-hidden">
        <CardHeader className="border-b border-border/75 bg-muted/35 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Mi Perfil, Rol y Permisos Efectivos
              </CardTitle>
              <CardDescription className="text-xs">
                {isHotelTab
                  ? 'Políticas de acceso y permisos operativos de esta sede hotelera.'
                  : 'Políticas de acceso sincronizadas en tiempo real desde el motor RBAC del Control Plane.'}
              </CardDescription>
            </div>
            <Badge variant="success" className="text-[10px] w-fit gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Sesión Verificada
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Identity & Allowed Modules */}
          <div className="lg:col-span-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-muted/45 border border-border/80 text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase text-muted-foreground block">Rol Asignado</span>
                <strong className="text-foreground font-bold mt-0.5 block">{roleLabel}</strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-muted-foreground block">Perfil de Seguridad</span>
                <strong className="text-foreground font-bold mt-0.5 block">{profileLabel}</strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-muted-foreground block">Alcance (Scope)</span>
                <strong className="text-foreground font-mono font-bold mt-0.5 block">{profileScope}</strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-muted-foreground block">Correo Corporativo</span>
                <strong className="text-foreground font-mono text-[11px] truncate mt-0.5 block" title={user?.email}>
                  {user?.email || '—'}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                Módulos Habilitados en tu Perfil ({allowedModulesList.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {allowedModulesList.map((mod) => (
                  <Badge key={mod} variant="default" className="text-[11px] font-mono">
                    {mod}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Effective Permissions Chips */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Permisos Efectivos Activos ({effectivePermissions.length})
              </span>
              {superAdmin && (
                <Badge variant="gold" className="text-[10px] font-bold">
                  SuperAdmin Wildcard (*)
                </Badge>
              )}
            </div>

            <div className="p-4 rounded-xl bg-muted/35 border border-border/80 flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
              {effectivePermissions.length === 0 ? (
                <span className="text-xs text-muted-foreground italic">
                  {superAdmin
                    ? 'Super Administrador con acceso irrestricto a todos los recursos.'
                    : 'Sin permisos granulares adicionales asignados.'}
                </span>
              ) : (
                effectivePermissions.map((perm) => (
                  <span
                    key={perm}
                    className="px-2.5 py-1 rounded-md text-[11px] font-mono font-medium bg-background/90 border border-border/85 text-foreground shadow-2xs"
                  >
                    {perm}
                  </span>
                ))
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
