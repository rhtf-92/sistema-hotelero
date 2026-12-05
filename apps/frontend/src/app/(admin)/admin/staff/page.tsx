'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  ShieldCheck,
  KeyRound,
  ScrollText,
  Database,
  Plus,
  Search,
  RefreshCw,
  Pencil,
  Trash2,
  Lock,
  CheckCircle2,
  XCircle,
  Loader2,
  SlidersHorizontal,
  Grid3X3,
  Save,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Badge } from '../../../../components/ui/badge';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import {
  tenantIamApi,
  TenantIamSummaryDto,
  TenantUserIamDto,
  HotelRoleDto,
  HotelPermissionDto,
  TenantAuditLogDto,
  PermissionEffect,
} from '../../../../lib/tenant-iam-api';

type StaffTab = 'users' | 'roles' | 'matrix' | 'audit';
type MatrixViewMode = 'editor' | 'overview';

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  gantt: 'Matriz Gantt',
  reservations: 'Reservas',
  frontdesk: 'Front Desk',
  rooms: 'Habitaciones',
  housekeeping: 'Housekeeping',
  guests: 'Huéspedes',
  billing: 'Folios & POS',
  sunat: 'SUNAT UBL',
  cashier: 'Caja Chica',
  reports: 'Reportes & SIRE',
  staff: 'IAM & Personal',
};

const ROLE_COLOR_CLASSES: Record<string, string> = {
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  sky: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
  indigo: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30',
  violet: 'bg-violet-500/15 text-violet-700 dark:text-violet-400 border-violet-500/30',
  teal: 'bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/30',
  rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
  slate: 'bg-muted text-foreground border-border',
};

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'U').toUpperCase();
}

export default function HotelStaffIamConsolePage() {
  const { toast } = useToast();
  const { activeHotel, currentTenant } = useTenantStore();
  const { user: currentSessionUser, hotelCode } = useActiveSession();

  const [activeTab, setActiveTab] = useState<StaffTab>('users');
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [summary, setSummary] = useState<TenantIamSummaryDto | null>(null);
  const [users, setUsers] = useState<TenantUserIamDto[]>([]);
  const [roles, setRoles] = useState<HotelRoleDto[]>([]);
  const [permissions, setPermissions] = useState<HotelPermissionDto[]>([]);
  const [permissionsByModule, setPermissionsByModule] = useState<Record<string, HotelPermissionDto[]>>({});
  const [auditLogs, setAuditLogs] = useState<TenantAuditLogDto[]>([]);

  // Users filters
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Audit filters
  const [auditSearch, setAuditSearch] = useState('');

  // Matrix state
  const [matrixMode, setMatrixMode] = useState<MatrixViewMode>('editor');
  const [selectedMatrixRoleId, setSelectedMatrixRoleId] = useState<string>('');
  const [draftPermissionIds, setDraftPermissionIds] = useState<Set<string>>(new Set());
  const [savingMatrix, setSavingMatrix] = useState(false);

  // User Create / Edit Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<TenantUserIamDto | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: '',
    email: '',
    password: '',
    roleId: '',
    jobTitle: '',
    department: '',
    phone: '',
    documentNumber: '',
    shiftSchedule: '',
    isActive: true,
  });
  const [userOverrides, setUserOverrides] = useState<Record<string, PermissionEffect>>({});
  const [showOverridesEditor, setShowOverridesEditor] = useState(false);
  const [savingUser, setSavingUser] = useState(false);

  // Password Modal
  const [passwordUser, setPasswordUser] = useState<TenantUserIamDto | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Role Create / Edit Modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<HotelRoleDto | null>(null);
  const [roleForm, setRoleForm] = useState({
    code: '',
    name: '',
    description: '',
    baseRole: 'RECEPCIONISTA' as 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR',
    hierarchyLevel: 50,
    color: 'amber',
    isActive: true,
  });
  const [savingRole, setSavingRole] = useState(false);

  const loadAll = useCallback(
    async (isInitial = false) => {
      if (isInitial) setInitialLoading(true);
      else setIsRefreshing(true);

      try {
        const [summaryRes, usersRes, rolesRes, permsRes, auditRes] = await Promise.all([
          tenantIamApi.getSummary().catch(() => null),
          tenantIamApi.getUsers().catch(() => ({ items: [] })),
          tenantIamApi.getRoles().catch(() => []),
          tenantIamApi.getPermissions().catch(() => ({ items: [], byModule: {} })),
          tenantIamApi.getAudit({ limit: 80 }).catch(() => ({ items: [], total: 0 })),
        ]);

        if (summaryRes) setSummary(summaryRes);
        setUsers(Array.isArray(usersRes?.items) ? usersRes.items : []);
        const roleList = Array.isArray(rolesRes) ? rolesRes : [];
        setRoles(roleList);
        setPermissions(Array.isArray(permsRes?.items) ? permsRes.items : []);
        setPermissionsByModule(
          permsRes?.byModule && typeof permsRes.byModule === 'object'
            ? (permsRes.byModule as Record<string, HotelPermissionDto[]>)
            : {},
        );
        setAuditLogs(Array.isArray(auditRes?.items) ? auditRes.items : []);

        if (roleList.length > 0) {
          setSelectedMatrixRoleId((prev) => {
            const exists = prev && roleList.some((r) => r.id === prev);
            return exists ? prev : roleList[0].id;
          });
        }
      } catch (err: any) {
        toast.error('Error al cargar IAM de sede', err?.message || 'No se pudo consultar la matriz.');
      } finally {
        setInitialLoading(false);
        setIsRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void loadAll(true);
  }, [loadAll]);

  // Sync draft matrix permissions when selected role changes
  const selectedMatrixRole = useMemo(
    () => roles.find((r) => r.id === selectedMatrixRoleId) || null,
    [roles, selectedMatrixRoleId],
  );

  useEffect(() => {
    if (selectedMatrixRole) {
      setDraftPermissionIds(new Set(selectedMatrixRole.permissionIds || []));
    }
  }, [selectedMatrixRole]);

  const matrixUnsavedCount = useMemo(() => {
    if (!selectedMatrixRole) return 0;
    const orig = new Set(selectedMatrixRole.permissionIds || []);
    let diff = 0;
    draftPermissionIds.forEach((id) => {
      if (!orig.has(id)) diff++;
    });
    orig.forEach((id) => {
      if (!draftPermissionIds.has(id)) diff++;
    });
    return diff;
  }, [selectedMatrixRole, draftPermissionIds]);

  const moduleKeys = useMemo(() => {
    const keys = Object.keys(permissionsByModule);
    const ordered = Object.keys(MODULE_LABELS).filter((k) => keys.includes(k));
    const extras = keys.filter((k) => !ordered.includes(k));
    return [...ordered, ...extras];
  }, [permissionsByModule]);

  const departmentsList = useMemo(() => {
    const set = new Set<string>();
    users.forEach((u) => {
      if (u.department?.trim()) set.add(u.department.trim());
    });
    return Array.from(set).sort();
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.roleId !== roleFilter && u.roleCode !== roleFilter) return false;
      if (deptFilter !== 'ALL' && (u.department || '') !== deptFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.jobTitle || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q) ||
        (u.roleName || u.role || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, roleFilter, deptFilter, statusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        (log.action || '').toLowerCase().includes(q) ||
        (log.actorName || '').toLowerCase().includes(q) ||
        (log.actorEmail || '').toLowerCase().includes(q) ||
        (log.entityType || '').toLowerCase().includes(q) ||
        JSON.stringify(log.details || '').toLowerCase().includes(q),
    );
  }, [auditLogs, auditSearch]);

  // --- User Modal Handlers ---
  const openCreateUserModal = () => {
    setEditingUser(null);
    const defaultRole = roles.find((r) => r.code === 'RECEPCIONISTA') || roles[0];
    setUserForm({
      fullName: '',
      email: '',
      password: '',
      roleId: defaultRole?.id || '',
      jobTitle: '',
      department: 'Operaciones',
      phone: '',
      documentNumber: '',
      shiftSchedule: 'Mañana (07:00 - 15:00)',
      isActive: true,
    });
    setUserOverrides({});
    setShowOverridesEditor(false);
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: TenantUserIamDto) => {
    setEditingUser(u);
    setUserForm({
      fullName: u.fullName || '',
      email: u.email || '',
      password: '',
      roleId: u.roleId || roles.find((r) => r.code === u.roleCode || r.code === u.role)?.id || '',
      jobTitle: u.jobTitle || '',
      department: u.department || '',
      phone: u.phone || '',
      documentNumber: u.documentNumber || '',
      shiftSchedule: u.shiftSchedule || '',
      isActive: u.isActive !== false,
    });
    const ovMap: Record<string, PermissionEffect> = {};
    (u.directPermissions || []).forEach((dp) => {
      ovMap[dp.permissionId] = dp.effect;
    });
    setUserOverrides(ovMap);
    setShowOverridesEditor((u.directPermissions || []).length > 0);
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userForm.fullName.trim() || !userForm.email.trim()) {
      toast.error('Campos Requeridos', 'Nombre completo y correo son obligatorios.');
      return;
    }
    if (!editingUser && userForm.password.trim().length < 8) {
      toast.error('Contraseña Inválida', 'La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    const directPermissions = Object.entries(userOverrides).map(([permissionId, effect]) => ({
      permissionId,
      effect,
    }));

    setSavingUser(true);
    try {
      if (editingUser) {
        await tenantIamApi.updateUser(editingUser.id, {
          fullName: userForm.fullName.trim(),
          email: userForm.email.trim(),
          roleId: userForm.roleId || undefined,
          jobTitle: userForm.jobTitle.trim() || null,
          department: userForm.department.trim() || null,
          phone: userForm.phone.trim() || null,
          documentNumber: userForm.documentNumber.trim() || null,
          shiftSchedule: userForm.shiftSchedule.trim() || null,
          isActive: userForm.isActive,
          directPermissions,
        });
        toast.success('Usuario Actualizado', `${userForm.fullName.trim()} fue actualizado.`);
      } else {
        await tenantIamApi.createUser({
          fullName: userForm.fullName.trim(),
          email: userForm.email.trim(),
          password: userForm.password.trim(),
          roleId: userForm.roleId || undefined,
          jobTitle: userForm.jobTitle.trim() || undefined,
          department: userForm.department.trim() || undefined,
          phone: userForm.phone.trim() || undefined,
          documentNumber: userForm.documentNumber.trim() || undefined,
          shiftSchedule: userForm.shiftSchedule.trim() || undefined,
          isActive: userForm.isActive,
          directPermissions,
        });
        toast.success('Usuario Creado', `${userForm.email.trim()} ya puede acceder a esta sede.`);
      }
      setUserModalOpen(false);
      await loadAll(false);
    } catch (err: any) {
      toast.error('Error al Guardar Usuario', err?.message || 'No se pudo guardar el usuario.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (u: TenantUserIamDto) => {
    try {
      await tenantIamApi.updateUser(u.id, { isActive: !u.isActive });
      toast.success(u.isActive ? 'Usuario Desactivado' : 'Usuario Activado', u.email);
      await loadAll(false);
    } catch (err: any) {
      toast.error('Error', err?.message || 'No se pudo cambiar el estado.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordUser || newPassword.trim().length < 8) {
      toast.error('Contraseña Inválida', 'Mínimo 8 caracteres.');
      return;
    }
    setSavingPassword(true);
    try {
      await tenantIamApi.changePassword(passwordUser.id, newPassword.trim());
      toast.success('Contraseña Actualizada', `Clave actualizada para ${passwordUser.email}.`);
      setPasswordUser(null);
      setNewPassword('');
    } catch (err: any) {
      toast.error('Error', err?.message || 'No se pudo actualizar la contraseña.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteUser = async (u: TenantUserIamDto) => {
    try {
      await tenantIamApi.deleteUser(u.id);
      toast.success('Usuario Eliminado', `${u.email} fue eliminado de esta sede.`);
      await loadAll(false);
    } catch (err: any) {
      toast.error('Error al Eliminar', err?.message || 'No se pudo eliminar el usuario.');
    }
  };

  // --- Role Modal Handlers ---
  const openCreateRoleModal = () => {
    setEditingRole(null);
    setRoleForm({
      code: '',
      name: '',
      description: '',
      baseRole: 'RECEPCIONISTA',
      hierarchyLevel: 50,
      color: 'sky',
      isActive: true,
    });
    setRoleModalOpen(true);
  };

  const openEditRoleModal = (r: HotelRoleDto) => {
    setEditingRole(r);
    setRoleForm({
      code: r.code,
      name: r.name,
      description: r.description || '',
      baseRole: (r.baseRole as any) || 'RECEPCIONISTA',
      hierarchyLevel: r.hierarchyLevel,
      color: r.color || 'amber',
      isActive: r.isActive !== false,
    });
    setRoleModalOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleForm.name.trim() || (!editingRole && !roleForm.code.trim())) {
      toast.error('Campos Requeridos', 'Código y nombre del rol son obligatorios.');
      return;
    }
    setSavingRole(true);
    try {
      if (editingRole) {
        await tenantIamApi.updateRole(editingRole.id, {
          name: roleForm.name.trim(),
          description: roleForm.description.trim() || null,
          baseRole: roleForm.baseRole,
          hierarchyLevel: Number(roleForm.hierarchyLevel) || 50,
          color: roleForm.color,
          isActive: roleForm.isActive,
        });
        toast.success('Rol Actualizado', `Rol ${roleForm.name.trim()} actualizado.`);
      } else {
        const created = await tenantIamApi.createRole({
          code: roleForm.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
          name: roleForm.name.trim(),
          description: roleForm.description.trim() || undefined,
          baseRole: roleForm.baseRole,
          hierarchyLevel: Number(roleForm.hierarchyLevel) || 50,
          color: roleForm.color,
          isActive: roleForm.isActive,
        });
        toast.success('Rol Creado', `Rol ${created.name} creado. Ahora configura su matriz de permisos.`);
        setSelectedMatrixRoleId(created.id);
      }
      setRoleModalOpen(false);
      await loadAll(false);
    } catch (err: any) {
      toast.error('Error al Guardar Rol', err?.message || 'No se pudo guardar el rol.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (r: HotelRoleDto) => {
    try {
      await tenantIamApi.deleteRole(r.id);
      toast.success('Rol Eliminado', `Se eliminó el rol ${r.name}.`);
      await loadAll(false);
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'Este rol no puede ser eliminado.');
    }
  };

  // --- Matrix Handlers ---
  const togglePermissionInDraft = (permId: string) => {
    setDraftPermissionIds((prev) => {
      const next = new Set(prev);
      if (next.has(permId)) next.delete(permId);
      else next.add(permId);
      return next;
    });
  };

  const toggleWholeModuleInDraft = (modKey: string) => {
    const modPerms = permissionsByModule[modKey] || [];
    const allSelected = modPerms.every((p) => draftPermissionIds.has(p.id));
    setDraftPermissionIds((prev) => {
      const next = new Set(prev);
      modPerms.forEach((p) => {
        if (allSelected) {
          if (p.code !== 'dashboard.read') next.delete(p.id);
        } else {
          next.add(p.id);
        }
      });
      return next;
    });
  };

  const handleSaveMatrix = async () => {
    if (!selectedMatrixRole) return;
    setSavingMatrix(true);
    try {
      await tenantIamApi.updateRolePermissions(selectedMatrixRole.id, Array.from(draftPermissionIds));
      toast.success(
        'Matriz Guardada',
        `Permisos actualizados para el rol ${selectedMatrixRole.name} (${draftPermissionIds.size} permisos).`,
      );
      await loadAll(false);
    } catch (err: any) {
      toast.error('Error al Guardar Matriz', err?.message || 'No se pudo actualizar la matriz.');
    } finally {
      setSavingMatrix(false);
    }
  };

  const hotelName = activeHotel?.name || currentSessionUser?.hotelName || currentTenant.name;
  const activeHotelCode = hotelCode || activeHotel?.code || currentSessionUser?.hotelCode || 'SEDE';
  const dbName = activeHotel?.database?.dbName || `pms_tenant_${activeHotelCode.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Usuarios, Roles & Permisos
            </h1>
            <Badge variant="gold" className="text-xs gap-1">
              <ShieldCheck className="w-3 h-3" />
              IAM Sede · {activeHotelCode}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Matriz RBAC independiente para <strong className="text-foreground">{hotelName}</strong> · Sesión activa:{' '}
            <span className="font-mono">{currentSessionUser?.email || '—'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAll(false)}
            disabled={isRefreshing || initialLoading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sincronizar</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openCreateRoleModal}
            variant="outline"
            className="h-9 text-xs font-bold border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Rol</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openCreateUserModal}
            className="h-9 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Usuario</span>
          </Button>
        </div>
      </div>

      {/* 5 Live KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Personal de Sede</span>
              <div className="text-2xl font-black font-mono text-foreground mt-0.5">
                {summary?.totalUsers ?? users.length}
              </div>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                {summary?.activeUsers ?? users.filter((u) => u.isActive).length} activos
              </span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Roles de Sede</span>
              <div className="text-2xl font-black font-mono text-foreground mt-0.5">
                {summary?.totalRoles ?? roles.length}
              </div>
              <span className="text-[10px] text-muted-foreground">
                {summary?.activeRoles ?? roles.filter((r) => r.isActive).length} activos
              </span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Catálogo Permisos</span>
              <div className="text-2xl font-black font-mono text-foreground mt-0.5">
                {summary?.totalPermissions ?? permissions.length}
              </div>
              <span className="text-[10px] text-muted-foreground">{moduleKeys.length} módulos</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Auditoría Local</span>
              <div className="text-2xl font-black font-mono text-foreground mt-0.5">
                {summary?.auditEventsCount ?? auditLogs.length}
              </div>
              <span className="text-[10px] text-muted-foreground">eventos registrados</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <ScrollText className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-muted-foreground uppercase">BD Dedicada</span>
              <div className="text-xs font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1 truncate" title={dbName}>
                {dbName}
              </div>
              <span className="text-[10px] text-muted-foreground">Aislamiento Tenant</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 4 Tabs Navigation */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-muted/50 border border-border">
        {[
          { id: 'users' as StaffTab, label: `Personal de Sede (${users.length})`, icon: Users },
          { id: 'roles' as StaffTab, label: `Roles del Hotel (${roles.length})`, icon: ShieldCheck },
          { id: 'matrix' as StaffTab, label: 'Matriz de Permisos', icon: Grid3X3 },
          { id: 'audit' as StaffTab, label: `Auditoría Local (${auditLogs.length})`, icon: ScrollText },
        ].map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-background text-foreground shadow-sm border border-border/80'
                  : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-amber-500' : ''}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {initialLoading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            <span>Cargando consola IAM de {hotelName}...</span>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* TAB 1: PERSONAL DE SEDE (USUARIOS) */}
          {activeTab === 'users' && (
            <Card className="border-border bg-card shadow-sm rounded-2xl overflow-hidden">
              <CardHeader className="p-4 sm:p-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por nombre, correo, cargo o rol..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
                  >
                    <option value="ALL">Todos los roles</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
                  >
                    <option value="ALL">Todos los departamentos</option>
                    {departmentsList.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    className="h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
                  >
                    <option value="ALL">Todos los estados</option>
                    <option value="ACTIVE">Activos</option>
                    <option value="INACTIVE">Inactivos</option>
                  </select>
                </div>
              </CardHeader>

              <CardContent className="p-0 overflow-x-auto">
                {filteredUsers.length === 0 ? (
                  <div className="p-10 text-center text-xs text-muted-foreground">
                    No se encontraron usuarios de sede con los filtros aplicados.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="p-3.5">Usuario</th>
                        <th className="p-3.5">Cargo & Dpto.</th>
                        <th className="p-3.5">Rol Asignado</th>
                        <th className="p-3.5">Permisos Efectivos</th>
                        <th className="p-3.5">Último Acceso</th>
                        <th className="p-3.5">Estado</th>
                        <th className="p-3.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredUsers.map((u) => {
                        const colorCls = ROLE_COLOR_CLASSES[u.roleColor || 'amber'] || ROLE_COLOR_CLASSES.amber;
                        const overridesCount = (u.directPermissions || []).length;
                        return (
                          <tr key={u.id} className="hover:bg-muted/20 transition-colors">
                            <td className="p-3.5">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                                  {getInitials(u.fullName)}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-foreground truncate">{u.fullName}</div>
                                  <div className="text-[11px] font-mono text-muted-foreground truncate">{u.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="p-3.5">
                              <div className="font-medium text-foreground">{u.jobTitle || '—'}</div>
                              <div className="text-[10px] text-muted-foreground">{u.department || 'Sin departamento'}</div>
                            </td>
                            <td className="p-3.5">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${colorCls}`}>
                                {u.roleName || u.role}
                                {u.hierarchyLevel ? ` · L${u.hierarchyLevel}` : ''}
                              </span>
                            </td>
                            <td className="p-3.5">
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant="outline" className="text-[10px] font-mono">
                                  {(u.effectivePermissions || []).length} perms
                                </Badge>
                                {overridesCount > 0 && (
                                  <Badge variant="gold" className="text-[9px]">
                                    {overridesCount} override{overridesCount > 1 ? 's' : ''}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="p-3.5 font-mono text-[11px] text-muted-foreground">
                              {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('es-PE') : 'Nunca'}
                            </td>
                            <td className="p-3.5">
                              <button
                                type="button"
                                onClick={() => handleToggleUserActive(u)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold hover:opacity-80"
                              >
                                {u.isActive ? (
                                  <Badge variant="success" className="text-[10px] gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Activo
                                  </Badge>
                                ) : (
                                  <Badge variant="destructive" className="text-[10px] gap-1">
                                    <XCircle className="w-3 h-3" /> Inactivo
                                  </Badge>
                                )}
                              </button>
                            </td>
                            <td className="p-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditUserModal(u)}
                                  className="h-7 px-2 text-[11px] gap-1"
                                  title="Editar usuario y permisos directos"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Editar</span>
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setPasswordUser(u);
                                    setNewPassword('');
                                  }}
                                  className="h-7 px-2 text-[11px]"
                                  title="Cambiar contraseña"
                                >
                                  <Lock className="w-3 h-3" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleDeleteUser(u)}
                                  className="h-7 px-2 text-[11px] border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                                  title="Eliminar usuario"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          )}

          {/* TAB 2: ROLES DEL HOTEL */}
          {activeTab === 'roles' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {roles.map((role) => {
                const colorCls = ROLE_COLOR_CLASSES[role.color || 'amber'] || ROLE_COLOR_CLASSES.amber;
                return (
                  <Card key={role.id} className="border-border bg-card rounded-2xl flex flex-col justify-between">
                    <CardContent className="p-5 space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${colorCls}`}>
                              {role.code}
                            </span>
                            <Badge variant="outline" className="text-[10px] font-mono">
                              Nivel {role.hierarchyLevel}
                            </Badge>
                            {role.isSystem && (
                              <Badge variant="gold" className="text-[9px]">
                                Sistema
                              </Badge>
                            )}
                          </div>
                          <h3 className="font-extrabold text-sm text-foreground">{role.name}</h3>
                          {role.description && (
                            <p className="text-[11px] text-muted-foreground leading-relaxed">{role.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2 rounded-lg bg-muted/40 border border-border/70">
                          <span className="text-muted-foreground block text-[10px]">Usuarios</span>
                          <strong className="font-mono text-foreground">{role.usersCount}</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-muted/40 border border-border/70">
                          <span className="text-muted-foreground block text-[10px]">Permisos</span>
                          <strong className="font-mono text-foreground">{(role.permissionIds || []).length}</strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {(role.allowedModules || []).map((mod) => (
                          <span
                            key={mod}
                            className="px-1.5 py-0.5 rounded bg-muted/60 border border-border/70 text-[10px] font-medium text-muted-foreground"
                          >
                            {MODULE_LABELS[mod] || mod}
                          </span>
                        ))}
                      </div>
                    </CardContent>

                    <div className="p-4 pt-3 border-t border-border/60 flex flex-wrap items-center justify-between gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setSelectedMatrixRoleId(role.id);
                          setMatrixMode('editor');
                          setActiveTab('matrix');
                        }}
                        className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Configurar Matriz</span>
                      </Button>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openEditRoleModal(role)}
                          className="h-8 px-2 text-xs"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={role.isSystem || role.usersCount > 0}
                          onClick={() => handleDeleteRole(role)}
                          title={
                            role.isSystem
                              ? 'Los roles del sistema no pueden eliminarse'
                              : role.usersCount > 0
                              ? 'Reasigna los usuarios antes de eliminar'
                              : 'Eliminar rol personalizado'
                          }
                          className="h-8 px-2 text-xs border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* TAB 3: MATRIZ DE PERMISOS (ROLES x MÓDULOS) */}
          {activeTab === 'matrix' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 rounded-xl bg-muted/60 border border-border">
                  <button
                    type="button"
                    onClick={() => setMatrixMode('editor')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      matrixMode === 'editor'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Editor Detallado por Rol
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatrixMode('overview')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      matrixMode === 'overview'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Vista Panorámica (Roles × Módulos)
                  </button>
                </div>

                {matrixMode === 'editor' && selectedMatrixRole && (
                  <div className="flex items-center gap-2">
                    {matrixUnsavedCount > 0 && (
                      <Badge variant="warning" className="text-[11px]">
                        {matrixUnsavedCount} cambio{matrixUnsavedCount > 1 ? 's' : ''} sin guardar
                      </Badge>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingMatrix || matrixUnsavedCount === 0}
                      onClick={handleSaveMatrix}
                      className="h-9 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
                    >
                      {savingMatrix ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>Guardar Matriz de Permisos</span>
                    </Button>
                  </div>
                )}
              </div>

              {matrixMode === 'editor' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left Role Selector */}
                  <Card className="lg:col-span-3 border-border bg-card h-fit">
                    <CardHeader className="p-4 border-b border-border">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Roles ({roles.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-2 space-y-1">
                      {roles.map((r) => {
                        const active = r.id === selectedMatrixRoleId;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelectedMatrixRoleId(r.id)}
                            className={`w-full px-3 py-2.5 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-amber-500/15 border border-amber-500/35 text-foreground font-bold'
                                : 'hover:bg-muted/50 text-muted-foreground hover:text-foreground border border-transparent'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">{r.name}</div>
                              <div className="text-[10px] font-mono opacity-75">
                                L{r.hierarchyLevel} · {(r.permissionIds || []).length} perms
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </CardContent>
                  </Card>

                  {/* Right 12-Module Permissions Editor */}
                  <div className="lg:col-span-9 space-y-3">
                    {moduleKeys.map((modKey) => {
                      const modPerms = permissionsByModule[modKey] || [];
                      const selectedCount = modPerms.filter((p) => draftPermissionIds.has(p.id)).length;
                      const allChecked = modPerms.length > 0 && selectedCount === modPerms.length;
                      return (
                        <Card key={modKey} className="border-border bg-card">
                          <CardHeader className="p-4 pb-3 border-b border-border/60 flex flex-row items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Layers className="w-4 h-4 text-amber-500" />
                              <CardTitle className="text-sm font-bold">
                                {MODULE_LABELS[modKey] || modKey}
                              </CardTitle>
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {selectedCount}/{modPerms.length}
                              </Badge>
                            </div>
                            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground cursor-pointer">
                              <input
                                type="checkbox"
                                checked={allChecked}
                                onChange={() => toggleWholeModuleInDraft(modKey)}
                                className="rounded border-border accent-amber-500"
                              />
                              <span>Todo el módulo</span>
                            </label>
                          </CardHeader>
                          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {modPerms.map((perm) => {
                              const checked = draftPermissionIds.has(perm.id);
                              const locked = perm.code === 'dashboard.read';
                              return (
                                <label
                                  key={perm.id}
                                  className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 cursor-pointer transition-colors ${
                                    checked
                                      ? 'border-amber-500/35 bg-amber-500/5'
                                      : 'border-border/70 bg-muted/20 hover:bg-muted/40'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={locked}
                                    onChange={() => togglePermissionInDraft(perm.id)}
                                    className="mt-0.5 rounded border-border accent-amber-500"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-bold text-foreground flex items-center gap-1.5">
                                      <span>{perm.name}</span>
                                    </div>
                                    <div className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                                      {perm.code}
                                    </div>
                                    {perm.description && (
                                      <div className="text-[10px] text-muted-foreground mt-0.5">
                                        {perm.description}
                                      </div>
                                    )}
                                  </div>
                                </label>
                              );
                            })}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Overview Table: Roles x Modules */
                <Card className="border-border bg-card overflow-hidden">
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                          <th className="p-3 sticky left-0 bg-card z-10 border-r border-border min-w-[160px]">
                            Rol / Módulo
                          </th>
                          {moduleKeys.map((m) => (
                            <th key={m} className="p-2.5 text-center font-bold whitespace-nowrap">
                              {MODULE_LABELS[m] || m}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {roles.map((r) => (
                          <tr key={r.id} className="hover:bg-muted/20">
                            <td className="p-3 sticky left-0 bg-card z-10 border-r border-border">
                              <div className="font-bold text-foreground">{r.name}</div>
                              <div className="text-[10px] font-mono text-muted-foreground">
                                {r.code} · L{r.hierarchyLevel}
                              </div>
                            </td>
                            {moduleKeys.map((m) => {
                              const modPerms = permissionsByModule[m] || [];
                              const count = modPerms.filter((p) => (r.permissionIds || []).includes(p.id)).length;
                              const full = modPerms.length > 0 && count === modPerms.length;
                              return (
                                <td key={m} className="p-2.5 text-center font-mono">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      full
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                        : count > 0
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                        : 'bg-muted/50 text-muted-foreground/60'
                                    }`}
                                  >
                                    {count}/{modPerms.length}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* TAB 4: AUDITORÍA LOCAL DE SEDE */}
          {activeTab === 'audit' && (
            <Card className="border-border bg-card shadow-sm rounded-2xl overflow-hidden">
              <CardHeader className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-bold">Bitácora de Auditoría Local</CardTitle>
                  <CardDescription className="text-xs">
                    Registro inmutable de cambios de usuarios, roles y matriz de permisos en {dbName}.
                  </CardDescription>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Filtrar por acción, actor o entidad..."
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {filteredAuditLogs.length === 0 ? (
                  <div className="p-10 text-center text-xs text-muted-foreground">
                    Sin eventos de auditoría registrados aún.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="p-3">Fecha / Hora</th>
                        <th className="p-3">Actor</th>
                        <th className="p-3">Acción</th>
                        <th className="p-3">Entidad</th>
                        <th className="p-3">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-muted/20">
                          <td className="p-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString('es-PE')}
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-foreground">{log.actorName || 'Sistema'}</div>
                            <div className="text-[10px] font-mono text-muted-foreground">{log.actorEmail || '—'}</div>
                          </td>
                          <td className="p-3">
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {log.action}
                            </Badge>
                          </td>
                          <td className="p-3 font-mono text-[11px] text-muted-foreground">
                            {log.entityType || '—'}
                          </td>
                          <td className="p-3 font-mono text-[10px] text-muted-foreground max-w-xs truncate">
                            {log.details ? JSON.stringify(log.details) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Modal: Create / Edit User + Direct Permission Overrides */}
      <Modal
        isOpen={userModalOpen}
        onClose={() => !savingUser && setUserModalOpen(false)}
        title={editingUser ? `Editar Personal · ${editingUser.fullName}` : 'Registrar Nuevo Usuario de Sede'}
        description="Asigna el rol del hotel, datos laborales y excepciones directas de permisos (ALLOW/DENY)."
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Nombre Completo *</label>
              <Input
                required
                value={userForm.fullName}
                onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                placeholder="ej. María Fernanda Quispe"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Correo de Acceso *</label>
              <Input
                required
                type="email"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                placeholder="recepcion@tuhotel.com"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Rol en la Sede *</label>
              <select
                required
                value={userForm.roleId}
                onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-semibold"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} (L{r.hierarchyLevel} · {(r.permissionIds || []).length} permisos)
                  </option>
                ))}
              </select>
            </div>
            {!editingUser && (
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Contraseña Inicial (mín. 8) *</label>
                <Input
                  required
                  type="password"
                  minLength={8}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder="••••••••"
                  className="h-9 text-xs"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Cargo</label>
              <Input
                value={userForm.jobTitle}
                onChange={(e) => setUserForm({ ...userForm, jobTitle: e.target.value })}
                placeholder="ej. Recepcionista Senior"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Departamento</label>
              <Input
                value={userForm.department}
                onChange={(e) => setUserForm({ ...userForm, department: e.target.value })}
                placeholder="ej. Front Desk"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Turno</label>
              <Input
                value={userForm.shiftSchedule}
                onChange={(e) => setUserForm({ ...userForm, shiftSchedule: e.target.value })}
                placeholder="ej. Mañana 07:00-15:00"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Teléfono</label>
              <Input
                value={userForm.phone}
                onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                placeholder="+51 987 654 321"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">DNI / Documento</label>
              <Input
                value={userForm.documentNumber}
                onChange={(e) => setUserForm({ ...userForm, documentNumber: e.target.value })}
                placeholder="ej. 45891234"
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          {/* Direct Permission Overrides (ALLOW / DENY) */}
          <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                <span>Excepciones Directas de Permisos ({Object.keys(userOverrides).length})</span>
              </span>
              <button
                type="button"
                onClick={() => setShowOverridesEditor((prev) => !prev)}
                className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
              >
                {showOverridesEditor ? 'Ocultar' : 'Personalizar ALLOW / DENY'}
              </button>
            </div>
            {showOverridesEditor && (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 pt-1 border-t border-border/60">
                {permissions.map((p) => {
                  const eff = userOverrides[p.id] || 'INHERIT';
                  return (
                    <div key={p.id} className="flex items-center justify-between gap-2 py-1">
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground">{p.name}</span>{' '}
                        <span className="font-mono text-[10px] text-muted-foreground">({p.code})</span>
                      </div>
                      <select
                        value={eff}
                        onChange={(e) => {
                          const val = e.target.value;
                          setUserOverrides((prev) => {
                            const next = { ...prev };
                            if (val === 'INHERIT') delete next[p.id];
                            else next[p.id] = val as PermissionEffect;
                            return next;
                          });
                        }}
                        className="h-7 rounded border border-input bg-background text-foreground px-2 text-[10px] font-bold"
                      >
                        <option value="INHERIT">Heredar del Rol</option>
                        <option value="ALLOW">+ ALLOW</option>
                        <option value="DENY">- DENY</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-border">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={userForm.isActive}
                onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })}
                className="rounded border-border accent-amber-500"
              />
              <span className="font-semibold text-foreground">Cuenta Activa</span>
            </label>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setUserModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingUser}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {savingUser ? 'Guardando...' : editingUser ? 'Guardar Cambios' : 'Crear Usuario'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal: Change Password */}
      <Modal
        isOpen={Boolean(passwordUser)}
        onClose={() => !savingPassword && setPasswordUser(null)}
        title={`Cambiar Contraseña · ${passwordUser?.fullName || ''}`}
        description={passwordUser?.email || ''}
        maxWidth="md"
      >
        <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Nueva Contraseña (mín. 8 caracteres)</label>
            <Input
              required
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
              className="h-9 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setPasswordUser(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={savingPassword}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {savingPassword ? 'Guardando...' : 'Actualizar Contraseña'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create / Edit Role */}
      <Modal
        isOpen={roleModalOpen}
        onClose={() => !savingRole && setRoleModalOpen(false)}
        title={editingRole ? `Editar Rol · ${editingRole.name}` : 'Crear Nuevo Rol de Sede'}
        description="Define la jerarquía y metadata del rol; luego asigna sus permisos granulares en la Matriz."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveRole} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Código de Rol *</label>
              <Input
                required
                disabled={Boolean(editingRole)}
                value={roleForm.code}
                onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value.toUpperCase() })}
                placeholder="ej. SUPERVISOR_NOCTURNO"
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Nombre Visible *</label>
              <Input
                required
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder="ej. Supervisor Nocturno"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Descripción</label>
            <Input
              value={roleForm.description}
              onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              placeholder="Responsabilidades operativas del rol..."
              className="h-9 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Rol Base Operativo</label>
              <select
                value={roleForm.baseRole}
                onChange={(e) => setRoleForm({ ...roleForm, baseRole: e.target.value as any })}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-semibold"
              >
                <option value="GERENTE">GERENTE</option>
                <option value="RECEPCIONISTA">RECEPCIONISTA</option>
                <option value="HOUSEKEEPING">HOUSEKEEPING</option>
                <option value="AUDITOR">AUDITOR</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Nivel Jerárquico (10–100)</label>
              <Input
                type="number"
                min={10}
                max={100}
                value={roleForm.hierarchyLevel}
                onChange={(e) => setRoleForm({ ...roleForm, hierarchyLevel: Number(e.target.value) || 50 })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Color de Badge</label>
              <select
                value={roleForm.color}
                onChange={(e) => setRoleForm({ ...roleForm, color: e.target.value })}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
              >
                <option value="amber">Ámbar</option>
                <option value="emerald">Esmeralda</option>
                <option value="sky">Zafiro</option>
                <option value="indigo">Índigo</option>
                <option value="violet">Violeta</option>
                <option value="teal">Turquesa</option>
                <option value="rose">Rubí</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setRoleModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={savingRole}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {savingRole ? 'Guardando...' : editingRole ? 'Guardar Cambios' : 'Crear Rol'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
