'use client';

import React from 'react';
import { Users, ShieldCheck, KeyRound, UserCheck, ScrollText } from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { IamSummaryDto } from '../../lib/iam-api';

interface IamSummaryCardsProps {
  summary: IamSummaryDto | null;
  loading: boolean;
  activeTab?: string;
  onTabChange?: (tab: 'users' | 'profiles' | 'roles' | 'permissions' | 'audit') => void;
}

export function IamSummaryCards({
  summary,
  loading,
  activeTab,
  onTabChange,
}: IamSummaryCardsProps) {
  const cards = [
    {
      id: 'users' as const,
      title: 'Usuarios Centrales',
      value: summary?.users ?? 0,
      detail: `${summary?.activeUsers ?? 0} activos · ${summary?.inactiveUsers ?? 0} suspendidos`,
      subdetail: 'Control Plane RBAC',
      icon: Users,
      color: 'amber',
      gradient: 'from-amber-500/10 to-amber-600/5',
      iconBg: 'bg-amber-500/15 text-amber-500 border border-amber-500/30',
      activeRing: 'ring-2 ring-amber-500/50',
    },
    {
      id: 'profiles' as const,
      title: 'Perfiles de Seguridad',
      value: summary?.profiles ?? 0,
      detail: 'Políticas MFA, Sesiones y Módulos',
      subdetail: 'Scopes Global / Holding / Hotel',
      icon: UserCheck,
      color: 'indigo',
      gradient: 'from-indigo-500/10 to-indigo-600/5',
      iconBg: 'bg-indigo-500/15 text-indigo-500 border border-indigo-500/30',
      activeRing: 'ring-2 ring-indigo-500/50',
    },
    {
      id: 'roles' as const,
      title: 'Roles & Jerarquías',
      value: summary?.roles ?? 0,
      detail: 'Niveles de acceso jerárquico',
      subdetail: 'SUPERADMIN & Roles del Sistema',
      icon: ShieldCheck,
      color: 'emerald',
      gradient: 'from-emerald-500/10 to-emerald-600/5',
      iconBg: 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30',
      activeRing: 'ring-2 ring-emerald-500/50',
    },
    {
      id: 'permissions' as const,
      title: 'Catálogo de Permisos',
      value: summary?.permissions ?? 0,
      detail: 'Acciones granulares por módulo',
      subdetail: 'Read / Create / Update / Delete',
      icon: KeyRound,
      color: 'sky',
      gradient: 'from-sky-500/10 to-sky-600/5',
      iconBg: 'bg-sky-500/15 text-sky-500 border border-sky-500/30',
      activeRing: 'ring-2 ring-sky-500/50',
    },
    {
      id: 'audit' as const,
      title: 'Eventos de Auditoría',
      value: summary?.auditLogsTotal ?? 0,
      detail: 'Trazabilidad y seguridad inmutable',
      subdetail: 'Control Plane Audit Trail',
      icon: ScrollText,
      color: 'purple',
      gradient: 'from-purple-500/10 to-purple-600/5',
      iconBg: 'bg-purple-500/15 text-purple-500 border border-purple-500/30',
      activeRing: 'ring-2 ring-purple-500/50',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
      {cards.map((c) => {
        const Icon = c.icon;
        const isActive = activeTab === c.id;

        return (
          <Card
            key={c.id}
            onClick={() => onTabChange?.(c.id)}
            className={`cursor-pointer transition-all duration-200 hover:scale-[1.02] border-border/70 hover:border-border shadow-xs ${
              isActive ? `${c.activeRing} bg-card shadow-md` : 'hover:bg-muted/30'
            }`}
          >
            <CardContent className="p-4 flex flex-col justify-between h-full space-y-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] xl:text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-snug min-h-[2rem] flex items-center" title={c.title}>
                  {c.title}
                </span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${c.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>

              <div>
                <div className="text-2xl sm:text-3xl font-black text-foreground font-mono tracking-tight">
                  {loading ? (
                    <span className="inline-block w-10 h-7 bg-muted animate-pulse rounded" />
                  ) : (
                    c.value
                  )}
                </div>
                <p className="text-[11px] font-medium text-foreground/80 mt-1 line-clamp-1">
                  {loading ? 'Cargando datos...' : c.detail}
                </p>
                <span className="text-[10px] text-muted-foreground block line-clamp-1">
                  {c.subdetail}
                </span>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
