'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Users,
  UserCheck,
  KeyRound,
  ScrollText,
  RefreshCw,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';
import { Badge } from '../../../../components/ui/badge';
import { Button } from '../../../../components/ui/button';
import { useToast } from '../../../../components/ui/toast';
import {
  iamApi,
  IamSummaryDto,
  IamUserDto,
  IamProfileDto,
  IamRoleDto,
  GroupedPermissionsDto,
  PaginatedAuditDto,
} from '../../../../lib/iam-api';
import { IamSummaryCards } from '../../../../components/iam/iam-summary-cards';
import { UsersTab } from '../../../../components/iam/users-tab';
import { ProfilesTab } from '../../../../components/iam/profiles-tab';
import { RolesTab } from '../../../../components/iam/roles-tab';
import { PermissionsTab } from '../../../../components/iam/permissions-tab';
import { AuditTab } from '../../../../components/iam/audit-tab';

export default function IamManagementPage() {
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'users' | 'profiles' | 'roles' | 'permissions' | 'audit'>('users');
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Data States
  const [summary, setSummary] = useState<IamSummaryDto | null>(null);
  const [users, setUsers] = useState<IamUserDto[]>([]);
  const [profiles, setProfiles] = useState<IamProfileDto[]>([]);
  const [roles, setRoles] = useState<IamRoleDto[]>([]);
  const [groupedPermissions, setGroupedPermissions] = useState<GroupedPermissionsDto | null>(null);
  const [auditData, setAuditData] = useState<PaginatedAuditDto | null>(null);

  const fetchedOnceRef = useRef(false);

  // Fetch all core IAM data
  const fetchData = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setInitialLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setFetchError(null);

    try {
      const [sumRes, usersRes, profRes, rolesRes, permsRes, auditRes] = await Promise.all([
        iamApi.getSummary().catch((e) => {
          console.warn('Error al obtener /iam/summary:', e);
          return null;
        }),
        iamApi.getUsers().catch((e) => {
          console.warn('Error al obtener /iam/users:', e);
          return [];
        }),
        iamApi.getProfiles().catch((e) => {
          console.warn('Error al obtener /iam/profiles:', e);
          return [];
        }),
        iamApi.getRoles().catch((e) => {
          console.warn('Error al obtener /iam/roles:', e);
          return [];
        }),
        iamApi.getPermissions().catch((e) => {
          console.warn('Error al obtener /iam/permissions:', e);
          return null;
        }),
        iamApi.getAuditLogs({ limit: 50, page: 1 }).catch((e) => {
          console.warn('Error al obtener /iam/audit:', e);
          return null;
        }),
      ]);

      if (sumRes) setSummary(sumRes);
      if (Array.isArray(usersRes)) setUsers(usersRes);
      if (Array.isArray(profRes)) setProfiles(profRes);
      if (Array.isArray(rolesRes)) setRoles(rolesRes);
      if (permsRes) setGroupedPermissions(permsRes);
      if (auditRes) setAuditData(auditRes);
    } catch (err: any) {
      const errMsg = err?.message || 'Error de conexión con el Control Plane IAM.';
      setFetchError(errMsg);
      toast.error('Error al sincronizar IAM', errMsg);
    } finally {
      setInitialLoading(false);
      setIsRefreshing(false);
    }
  }, [toast]);

  // Fetch paginated audit logs
  const fetchAudit = useCallback(
    async (page = 1, entity = '', action = '') => {
      setLoadingAudit(true);
      try {
        const res = await iamApi.getAuditLogs({ limit: 50, page, entity, action });
        setAuditData(res);
      } catch (err: any) {
        toast.error('Error al cargar auditoría', err.message || 'No fue posible paginar auditoría.');
      } finally {
        setLoadingAudit(false);
      }
    },
    [toast]
  );

  // Run initial fetch strictly once on mount
  useEffect(() => {
    if (fetchedOnceRef.current) return;
    fetchedOnceRef.current = true;
    fetchData(true);
  }, [fetchData]);

  const tabs = [
    {
      id: 'users' as const,
      name: 'Usuarios Centrales',
      icon: Users,
      count: summary?.users ?? users.length,
      color: 'text-amber-500',
    },
    {
      id: 'profiles' as const,
      name: 'Perfiles de Seguridad',
      icon: UserCheck,
      count: summary?.profiles ?? profiles.length,
      color: 'text-indigo-500',
    },
    {
      id: 'roles' as const,
      name: 'Roles y Jerarquías',
      icon: ShieldCheck,
      count: summary?.roles ?? roles.length,
      color: 'text-emerald-500',
    },
    {
      id: 'permissions' as const,
      name: 'Catálogo de Permisos',
      icon: KeyRound,
      count: summary?.permissions ?? groupedPermissions?.total ?? 0,
      color: 'text-sky-500',
    },
    {
      id: 'audit' as const,
      name: 'Auditoría IAM',
      icon: ScrollText,
      count: summary?.auditLogsTotal ?? auditData?.total ?? 0,
      color: 'text-purple-500',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Centro de Identidad y Control de Acceso (IAM)
            </h1>
            <Badge variant="gold" className="text-xs">
              Gobernanza RBAC
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Gobernanza corporativa centralizada: Usuarios, Perfiles de Seguridad, Roles Jerárquicos y Permisos Granulares
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/admin/superadmin">
            <Button
              variant="outline"
              size="sm"
              className="text-xs flex items-center gap-1.5 h-9"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Consola Multi-Empresa</span>
            </Button>
          </Link>

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchData(false)}
            disabled={isRefreshing || initialLoading}
            className="text-xs flex items-center gap-1.5 h-9"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-500' : ''}`} />
            <span>{isRefreshing ? 'Sincronizando...' : 'Sincronizar IAM'}</span>
          </Button>
        </div>
      </div>

      {/* Network Error Banner with Retry */}
      {fetchError && users.length === 0 && !initialLoading && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-rose-500">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Fallo de sincronización:</strong> {fetchError}. Verifique que el servicio Backend (puerto 3001) esté activo.
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchData(true)}
            className="h-8 text-xs border-rose-500/40 text-rose-500 hover:bg-rose-500/20"
          >
            Reintentar Conexión
          </Button>
        </div>
      )}

      {/* KPI Cards Row (Summary) */}
      <IamSummaryCards
        summary={summary}
        loading={initialLoading}
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
      />

      {/* Main Tabs Navigation */}
      <div className="border-b border-border/80">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-px scrollbar-thin">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  isActive
                    ? 'border-amber-500 text-foreground bg-muted/30 rounded-t-lg'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/15 rounded-t-lg'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? tab.color : 'text-muted-foreground'}`} />
                <span>{tab.name}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Panes */}
      <div className="pt-2">
        {activeTab === 'users' && (
          <UsersTab
            users={users}
            roles={roles}
            profiles={profiles}
            permissions={groupedPermissions?.permissions || []}
            loading={initialLoading}
            onRefresh={() => fetchData(false)}
          />
        )}

        {activeTab === 'profiles' && (
          <ProfilesTab
            profiles={profiles}
            roles={roles}
            loading={initialLoading}
            onRefresh={() => fetchData(false)}
          />
        )}

        {activeTab === 'roles' && (
          <RolesTab
            roles={roles}
            groupedPermissions={groupedPermissions}
            loading={initialLoading}
            onRefresh={() => fetchData(false)}
          />
        )}

        {activeTab === 'permissions' && (
          <PermissionsTab
            groupedPermissions={groupedPermissions}
            loading={initialLoading}
            onRefresh={() => fetchData(false)}
          />
        )}

        {activeTab === 'audit' && (
          <AuditTab
            auditData={auditData}
            loading={loadingAudit}
            onRefresh={fetchAudit}
          />
        )}
      </div>
    </div>
  );
}
