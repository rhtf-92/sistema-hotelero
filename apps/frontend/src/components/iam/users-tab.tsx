'use client';

import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  Plus,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Edit2,
  Lock,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/modal';
import { useToast } from '../ui/toast';
import {
  IamUserDto,
  IamUserDetailDto,
  IamRoleDto,
  IamProfileDto,
  IamPermissionDto,
  iamApi,
  CreateUserDto,
  UpdateUserDto,
} from '../../lib/iam-api';
import { useAuthStore } from '../../stores/auth-store';

interface UsersTabProps {
  users: IamUserDto[];
  roles: IamRoleDto[];
  profiles: IamProfileDto[];
  permissions: IamPermissionDto[];
  loading: boolean;
  onRefresh: () => void;
}

export function UsersTab({
  users,
  roles,
  profiles,
  permissions,
  loading,
  onRefresh,
}: UsersTabProps) {
  const { toast } = useToast();
  const currentUser = useAuthStore((s) => s.user);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [profileFilter, setProfileFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modal States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<IamUserDto | null>(null);
  const [passwordUser, setPasswordUser] = useState<IamUserDto | null>(null);
  const [effectivePermsUser, setEffectivePermsUser] = useState<IamUserDetailDto | null>(null);

  // Form Submitting state
  const [submitting, setSubmitting] = useState(false);

  // Form States for Create
  const [createForm, setCreateForm] = useState<CreateUserDto>({
    email: '',
    password: '',
    fullName: '',
    phone: '',
    jobTitle: '',
    department: '',
    documentType: 'DNI',
    documentNumber: '',
    roleId: '',
    profileId: '',
    mfaEnabled: false,
    isActive: true,
  });

  const handleOpenCreate = () => {
    setCreateForm({
      email: '',
      password: '',
      fullName: '',
      phone: '',
      jobTitle: '',
      department: '',
      documentType: 'DNI',
      documentNumber: '',
      roleId: roles[0]?.id || '',
      profileId: profiles[0]?.id || '',
      mfaEnabled: false,
      isActive: true,
    });
    setIsCreateModalOpen(true);
  };

  // Form States for Edit
  const [editForm, setEditForm] = useState<UpdateUserDto>({});
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Memoized Filtered Users
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesSearch =
        u.fullName.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()) ||
        (u.jobTitle && u.jobTitle.toLowerCase().includes(search.toLowerCase())) ||
        (u.department && u.department.toLowerCase().includes(search.toLowerCase())) ||
        (u.documentNumber && u.documentNumber.includes(search));

      const matchesRole = !roleFilter || u.roleId === roleFilter || u.role === roleFilter;
      const matchesProfile = !profileFilter || u.profileId === profileFilter;
      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'active'
          ? u.isActive
          : !u.isActive;

      return matchesSearch && matchesRole && matchesProfile && matchesStatus;
    });
  }, [users, search, roleFilter, profileFilter, statusFilter]);

  // Toggle user status
  const handleToggleStatus = async (user: IamUserDto) => {
    if (user.id === currentUser?.id) {
      toast.error('Operación no permitida', 'No puedes suspender tu propia cuenta activa.');
      return;
    }
    try {
      await iamApi.updateUserStatus(user.id, !user.isActive);
      toast.success(
        'Estado Actualizado',
        `Usuario ${user.fullName} ahora está ${!user.isActive ? 'ACTIVO' : 'SUSPENDIDO'}.`
      );
      onRefresh();
    } catch (err: any) {
      toast.error('Error al actualizar estado', err.message || 'No fue posible cambiar el estado.');
    }
  };

  // View Effective Permissions
  const handleViewEffectivePermissions = async (user: IamUserDto) => {
    try {
      const detail = await iamApi.getUserById(user.id);
      setEffectivePermsUser(detail);
    } catch (err: any) {
      toast.error('Error al cargar permisos', err.message || 'No se pudieron calcular los permisos.');
    }
  };

  // Handle Create User
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.email || !createForm.password || !createForm.fullName) {
      toast.error('Campos incompletos', 'Nombre, email y contraseña son obligatorios.');
      return;
    }
    setSubmitting(true);
    try {
      await iamApi.createUser({
        ...createForm,
        email: createForm.email.trim(),
        fullName: createForm.fullName.trim(),
      });
      toast.success('Usuario Creado', `Usuario ${createForm.fullName} registrado exitosamente.`);
      setIsCreateModalOpen(false);
      setCreateForm({
        email: '',
        password: '',
        fullName: '',
        phone: '',
        jobTitle: '',
        department: '',
        documentType: 'DNI',
        documentNumber: '',
        roleId: roles[0]?.id || '',
        profileId: profiles[0]?.id || '',
        mfaEnabled: false,
        isActive: true,
      });
      onRefresh();
    } catch (err: any) {
      toast.error('Error al crear usuario', err.message || 'No fue posible registrar el usuario.');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (user: IamUserDto) => {
    setEditingUser(user);
    setEditForm({
      fullName: user.fullName,
      phone: user.phone || '',
      jobTitle: user.jobTitle || '',
      department: user.department || '',
      documentType: user.documentType || 'DNI',
      documentNumber: user.documentNumber || '',
      roleId: user.roleId || '',
      profileId: user.profileId || '',
      mfaEnabled: user.mfaEnabled,
      isActive: user.isActive,
    });
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSubmitting(true);
    try {
      await iamApi.updateUser(editingUser.id, editForm);
      toast.success('Usuario Actualizado', `Los datos de ${editForm.fullName || editingUser.fullName} fueron guardados.`);
      setEditingUser(null);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al actualizar', err.message || 'No fue posible guardar los cambios.');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Password Submit
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordUser) return;
    if (newPassword.length < 8) {
      toast.error('Contraseña débil', 'La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Discrepancia', 'Las contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      await iamApi.updateUserPassword(passwordUser.id, newPassword);
      toast.success('Contraseña Actualizada', `Se cambió la contraseña de ${passwordUser.fullName}.`);
      setPasswordUser(null);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast.error('Error al cambiar contraseña', err.message || 'No se pudo actualizar la contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Delete User
  const handleDeleteUser = async (user: IamUserDto) => {
    if (user.id === currentUser?.id) {
      toast.error('Operación bloqueada', 'No puedes eliminar tu propia cuenta de usuario.');
      return;
    }
    if (user.role === 'SUPERADMIN' || user.rbacRole?.code === 'SUPERADMIN') {
      const superAdmins = users.filter((u) => u.role === 'SUPERADMIN' || u.rbacRole?.code === 'SUPERADMIN');
      if (superAdmins.length <= 1) {
        toast.error('Seguridad Crítica', 'No se puede eliminar el único SuperAdmin de la plataforma.');
        return;
      }
    }
    if (!confirm(`¿Está seguro de eliminar definitivamente al usuario ${user.fullName} (${user.email})?`)) {
      return;
    }
    try {
      await iamApi.deleteUser(user.id);
      toast.success('Usuario Eliminado', `El usuario ${user.fullName} fue eliminado del Control Plane.`);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al eliminar', err.message || 'No se pudo eliminar el usuario.');
    }
  };

  // Get Initials for Avatar
  const getInitials = (name: string) => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (name[0] || 'U').toUpperCase();
  };

  return (
    <div className="space-y-6">
      {/* Controls & Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre, email, cargo, documento..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 text-xs h-10 bg-card border-border/80"
          />
        </div>

        {/* Filters and New User Action */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Role Filter */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Todos los Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          {/* Profile Filter */}
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Todos los Perfiles</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">Todos los Estados</option>
            <option value="active">Solo Activos</option>
            <option value="inactive">Solo Suspendidos</option>
          </select>

          {/* Create User Button */}
          <Button
            onClick={handleOpenCreate}
            size="sm"
            className="h-10 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 shadow-md shadow-amber-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Usuario</span>
          </Button>
        </div>
      </div>

      {/* Users Table / Grid */}
      <Card className="border-border/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/80 bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Rol & Nivel</th>
                <th className="py-3 px-4">Perfil de Seguridad</th>
                <th className="py-3 px-4">Políticas & MFA</th>
                <th className="py-3 px-4">Permisos Efectivos</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 text-xs">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
                    Cargando usuarios del Control Plane...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                    No se encontraron usuarios registrados con los criterios seleccionados.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const isSuperAdmin = user.role === 'SUPERADMIN' || user.rbacRole?.code === 'SUPERADMIN';
                  const roleName = user.rbacRole?.name || user.role;
                  const roleColor = isSuperAdmin ? '#f59e0b' : (user.rbacRole?.color || '#f59e0b');
                  const profileName = user.profile?.name || (isSuperAdmin ? 'Perfil Super Administrador Global' : 'Perfil Estándar');
                  const profileScope = user.profile?.scope || 'GLOBAL';

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-muted/30 transition-colors group"
                    >
                      {/* User Info */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl font-bold flex items-center justify-center shrink-0 text-xs transition-all ${
                              isSuperAdmin
                                ? 'bg-gradient-to-br from-amber-500/25 to-amber-600/40 border-2 border-amber-500 text-amber-500 shadow-md shadow-amber-500/20 ring-1 ring-amber-500/30'
                                : 'bg-gradient-to-br from-amber-500/20 to-amber-700/20 border border-amber-500/30 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {getInitials(user.fullName)}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-foreground">{user.fullName}</span>
                              {isSuperAdmin && (
                                <Badge variant="gold" className="text-[9px] px-1.5 py-0 font-bold">
                                  SuperAdmin
                                </Badge>
                              )}
                              {user.id === currentUser?.id && (
                                <Badge variant="outline" className="text-[9px] px-1.5 py-0 text-muted-foreground">
                                  Tú
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {user.email}
                            </div>
                            {(user.jobTitle || user.department) && (
                              <div className="text-[10px] text-muted-foreground mt-0.5">
                                {user.jobTitle} {user.department ? `· ${user.department}` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role & Level */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
                            style={{
                              borderColor: `${roleColor}40`,
                              backgroundColor: `${roleColor}15`,
                              color: roleColor,
                            }}
                          >
                            {isSuperAdmin ? (
                              <ShieldCheck className="w-3 h-3 text-amber-500" />
                            ) : (
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: roleColor }}
                              />
                            )}
                            {roleName}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            Nivel Jerárquico: {user.rbacRole?.hierarchyLevel ?? (isSuperAdmin ? 100 : 10)}
                          </span>
                        </div>
                      </td>

                      {/* Profile */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="font-medium text-foreground">{profileName}</span>
                          <Badge
                            variant={
                              profileScope === 'GLOBAL'
                                ? 'default'
                                : profileScope === 'HOLDING'
                                ? 'warning'
                                : 'success'
                            }
                            className="text-[9px] uppercase tracking-wider"
                          >
                            Scope: {profileScope}
                          </Badge>
                        </div>
                      </td>

                      {/* Security Policies & MFA */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1">
                          {user.mfaEnabled ? (
                            <Badge variant="success" className="text-[10px] gap-1 w-fit">
                              <CheckCircle2 className="w-3 h-3" />
                              MFA Habilitado
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] gap-1 text-muted-foreground w-fit">
                              <XCircle className="w-3 h-3" />
                              Sin MFA
                            </Badge>
                          )}
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {user.documentType || 'DOC'}: {user.documentNumber || 'No reg.'}
                          </span>
                        </div>
                      </td>

                      {/* Effective Permissions */}
                      <td className="py-3.5 px-4">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleViewEffectivePermissions(user)}
                          className="text-xs h-7 px-2.5 gap-1.5 border-border hover:border-amber-500/50 hover:text-amber-500"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                          <span className="font-mono font-bold">
                            {user.effectivePermissionsCount ?? (isSuperAdmin ? 18 : 0)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">permisos</span>
                        </Button>
                      </td>

                      {/* Status Toggle */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => !isSuperAdmin && handleToggleStatus(user)}
                          disabled={user.id === currentUser?.id || isSuperAdmin}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-all ${
                            isSuperAdmin || user.id === currentUser?.id ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                          } ${
                            user.isActive
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 border border-rose-500/30'
                          }`}
                          title={
                            isSuperAdmin
                              ? 'SuperAdmin protegido contra suspensión'
                              : user.id === currentUser?.id
                              ? 'Tu propia cuenta activa'
                              : 'Clic para alternar estado'
                          }
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              user.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {user.isActive ? 'Activo' : 'Suspendido'}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEdit(user)}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                            title="Editar usuario"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPasswordUser(user);
                              setNewPassword('');
                              setConfirmPassword('');
                            }}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-amber-500"
                            title="Cambiar contraseña"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteUser(user)}
                            disabled={user.id === currentUser?.id || isSuperAdmin}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 disabled:opacity-30"
                            title={
                              isSuperAdmin
                                ? 'SuperAdmin protegido contra eliminación'
                                : user.id === currentUser?.id
                                ? 'No puedes eliminar tu propia cuenta'
                                : 'Eliminar usuario'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Crear Usuario */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Registrar Nuevo Usuario Central"
        description="Aprovisiona un usuario en el Control Plane corporativo con asignación RBAC."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Nombre Completo *
              </label>
              <Input
                placeholder="Ej. Carlos Mendoza Salazar"
                value={createForm.fullName}
                onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Correo Electrónico (Login) *
              </label>
              <Input
                type="email"
                placeholder="carlos.mendoza@empresa.com"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Contraseña Inicial *
              </label>
              <Input
                type="password"
                placeholder="Mínimo 8 caracteres"
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Teléfono de Contacto
              </label>
              <Input
                placeholder="+51 987 654 321"
                value={createForm.phone || ''}
                onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Cargo / Puesto
              </label>
              <Input
                placeholder="Ej. Director de Operaciones"
                value={createForm.jobTitle || ''}
                onChange={(e) => setCreateForm({ ...createForm, jobTitle: e.target.value })}
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Departamento / Área
              </label>
              <Input
                placeholder="Ej. Auditoría & Finanzas"
                value={createForm.department || ''}
                onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Tipo de Documento
              </label>
              <select
                value={createForm.documentType || 'DNI'}
                onChange={(e) => setCreateForm({ ...createForm, documentType: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground"
              >
                <option value="DNI">DNI (Documento Nacional de Identidad)</option>
                <option value="CE">CE (Carnet de Extranjería)</option>
                <option value="PASSPORT">Pasaporte</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Número de Documento
              </label>
              <Input
                placeholder="Ej. 45678912"
                value={createForm.documentNumber || ''}
                onChange={(e) => setCreateForm({ ...createForm, documentNumber: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Rol Jerárquico *
              </label>
              <select
                value={createForm.roleId || ''}
                onChange={(e) => setCreateForm({ ...createForm, roleId: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground font-medium"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} (Nivel {r.hierarchyLevel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Perfil de Seguridad *
              </label>
              <select
                value={createForm.profileId || ''}
                onChange={(e) => setCreateForm({ ...createForm, profileId: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground font-medium"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.scope})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-6 pt-2">
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={createForm.mfaEnabled ?? false}
                onChange={(e) => setCreateForm({ ...createForm, mfaEnabled: e.target.checked })}
                className="rounded border-border"
              />
              <span>Exigir Autenticación MFA</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={createForm.isActive ?? true}
                onChange={(e) => setCreateForm({ ...createForm, isActive: e.target.checked })}
                className="rounded border-border"
              />
              <span>Cuenta Activa de Inmediato</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateModalOpen(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {submitting ? 'Guardando...' : 'Crear Usuario'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Editar Usuario */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={`Editar Usuario: ${editingUser?.fullName}`}
        description="Modifica datos de perfil, cargo, departamento y asignación de rol."
        maxWidth="lg"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Nombre Completo *
              </label>
              <Input
                value={editForm.fullName || ''}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Teléfono de Contacto
              </label>
              <Input
                value={editForm.phone || ''}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Cargo / Puesto
              </label>
              <Input
                value={editForm.jobTitle || ''}
                onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Departamento / Área
              </label>
              <Input
                value={editForm.department || ''}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Tipo de Documento
              </label>
              <select
                value={editForm.documentType || 'DNI'}
                onChange={(e) => setEditForm({ ...editForm, documentType: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground"
              >
                <option value="DNI">DNI</option>
                <option value="CE">CE</option>
                <option value="PASSPORT">Pasaporte</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Número de Documento
              </label>
              <Input
                value={editForm.documentNumber || ''}
                onChange={(e) => setEditForm({ ...editForm, documentNumber: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Rol Jerárquico
              </label>
              <select
                value={editForm.roleId || ''}
                onChange={(e) => setEditForm({ ...editForm, roleId: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground font-medium"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} (Nivel {r.hierarchyLevel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Perfil de Seguridad
              </label>
              <select
                value={editForm.profileId || ''}
                onChange={(e) => setEditForm({ ...editForm, profileId: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground font-medium"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.scope})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-6 pt-2">
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.mfaEnabled ?? false}
                onChange={(e) => setEditForm({ ...editForm, mfaEnabled: e.target.checked })}
                className="rounded border-border"
              />
              <span>Exigir Autenticación MFA</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.isActive ?? true}
                onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                className="rounded border-border"
              />
              <span>Cuenta Activa</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingUser(null)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {submitting ? 'Guardando...' : 'Actualizar Usuario'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Cambiar Contraseña */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(passwordUser)}
        onClose={() => setPasswordUser(null)}
        title={`Cambiar Contraseña: ${passwordUser?.fullName}`}
        description="Establece una nueva clave de acceso para este usuario."
        maxWidth="md"
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4 pt-2">
          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Nueva Contraseña *
            </label>
            <Input
              type="password"
              placeholder="Mínimo 8 caracteres"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Confirmar Contraseña *
            </label>
            <Input
              type="password"
              placeholder="Repite la contraseña"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPasswordUser(null)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {submitting ? 'Guardando...' : 'Guardar Nueva Contraseña'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Permisos Efectivos */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(effectivePermsUser)}
        onClose={() => setEffectivePermsUser(null)}
        title={`Permisos Efectivos: ${effectivePermsUser?.fullName}`}
        description={`Desglose en tiempo real calculado por el motor de resolución RBAC para ${effectivePermsUser?.email}.`}
        maxWidth="2xl"
      >
        {effectivePermsUser && (
          <div className="space-y-5 pt-2 max-h-[70vh] overflow-y-auto pr-1">
            {/* Header Status Card */}
            <div className="p-4 rounded-xl bg-muted/40 border border-border flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-foreground">
                      {effectivePermsUser.effectivePermissions.effective.length} Permisos Concedidos
                    </span>
                    {effectivePermsUser.effectivePermissions.isSuperAdmin && (
                      <Badge variant="gold" className="text-[10px] uppercase font-bold">
                        SuperAdmin Wildcard (*)
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Rol: {effectivePermsUser.rbacRole?.name || effectivePermsUser.role} · Perfil: {effectivePermsUser.profile?.name || 'N/A'}
                  </p>
                </div>
              </div>
            </div>

            {/* Breakdown sections */}
            <div className="space-y-4">
              {/* Inherited from Role */}
              <div>
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Heredados del Rol ({effectivePermsUser.effectivePermissions.fromRole.length})
                </h4>
                <div className="flex flex-wrap gap-1.5 p-3 rounded-lg bg-card border border-border/80">
                  {effectivePermsUser.effectivePermissions.fromRole.length === 0 ? (
                    <span className="text-xs text-muted-foreground italic">Sin permisos de rol.</span>
                  ) : (
                    effectivePermsUser.effectivePermissions.fromRole.map((code) => (
                      <span
                        key={code}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                      >
                        {code}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Inherited from Profile */}
              <div>
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-500" />
                  Heredados del Perfil ({effectivePermsUser.effectivePermissions.fromProfile.length})
                </h4>
                <div className="flex flex-wrap gap-1.5 p-3 rounded-lg bg-card border border-border/80">
                  {effectivePermsUser.effectivePermissions.fromProfile.length === 0 ? (
                    <span className="text-xs text-muted-foreground italic">Sin permisos adicionales del perfil.</span>
                  ) : (
                    effectivePermsUser.effectivePermissions.fromProfile.map((code) => (
                      <span
                        key={code}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                      >
                        {code}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Direct Overrides ALLOW */}
              <div>
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  Overrides Directos Concedidos (ALLOW: {effectivePermsUser.effectivePermissions.directAllow.length})
                </h4>
                <div className="flex flex-wrap gap-1.5 p-3 rounded-lg bg-card border border-border/80">
                  {effectivePermsUser.effectivePermissions.directAllow.length === 0 ? (
                    <span className="text-xs text-muted-foreground italic">Sin excepciones ALLOW directas.</span>
                  ) : (
                    effectivePermsUser.effectivePermissions.directAllow.map((code) => (
                      <span
                        key={code}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20"
                      >
                        +{code}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Direct Overrides DENY */}
              <div>
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Overrides Directos Revocados (DENY: {effectivePermsUser.effectivePermissions.directDeny.length})
                </h4>
                <div className="flex flex-wrap gap-1.5 p-3 rounded-lg bg-card border border-border/80">
                  {effectivePermsUser.effectivePermissions.directDeny.length === 0 ? (
                    <span className="text-xs text-muted-foreground italic">Sin restricciones DENY directas.</span>
                  ) : (
                    effectivePermsUser.effectivePermissions.directDeny.map((code) => (
                      <span
                        key={code}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                      >
                        -{code}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-border/80">
              <Button variant="outline" onClick={() => setEffectivePermsUser(null)}>
                Cerrar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
