'use client';

import React, { useState, useMemo } from 'react';
import {
  UserCheck,
  Search,
  Plus,
  Edit2,
  Trash2,
  Users,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/modal';
import { useToast } from '../ui/toast';
import {
  IamProfileDto,
  IamRoleDto,
  iamApi,
  CreateProfileDto,
  UpdateProfileDto,
} from '../../lib/iam-api';

interface ProfilesTabProps {
  profiles: IamProfileDto[];
  roles: IamRoleDto[];
  loading: boolean;
  onRefresh: () => void;
}

const AVAILABLE_MODULES = [
  { id: 'dashboard', name: 'Dashboard Global', desc: 'Métricas, KPIs y estado de la plataforma' },
  { id: 'companies', name: 'Holdings & Empresas', desc: 'Gestión corporativa multi-empresa' },
  { id: 'hotels', name: 'Hoteles & Sedes', desc: 'Aprovisionamiento de sedes y bases de datos' },
  { id: 'iam', name: 'Gestión IAM', desc: 'Usuarios, roles, perfiles y catálogo de permisos' },
  { id: 'audit', name: 'Auditoría & Seguridad', desc: 'Registro histórico inmutable de eventos' },
  { id: 'subscriptions', name: 'Planes & Facturación', desc: 'Suscripciones y límites de capacidad' },
  { id: 'settings', name: 'Configuración Central', desc: 'Parámetros del sistema y mantenimiento' },
];

export function ProfilesTab({
  profiles,
  roles,
  loading,
  onRefresh,
}: ProfilesTabProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<IamProfileDto | null>(null);

  // Create Form State
  const [createForm, setCreateForm] = useState<CreateProfileDto>({
    code: '',
    name: '',
    description: '',
    scope: 'GLOBAL',
    sessionTimeoutMinutes: 480,
    maxConcurrentSessions: 3,
    requireMfa: false,
    allowedModules: ['dashboard', 'companies', 'hotels', 'iam', 'audit', 'settings'],
    roleIds: [],
    isActive: true,
  });

  // Edit Form State
  const [editForm, setEditForm] = useState<UpdateProfileDto>({});

  // Memoized Filter profiles
  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.code.toLowerCase().includes(search.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(search.toLowerCase()));

      const matchesScope = !scopeFilter || p.scope === scopeFilter;
      return matchesSearch && matchesScope;
    });
  }, [profiles, search, scopeFilter]);

  // Handle Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.code || !createForm.name) {
      toast.error('Campos obligatorios', 'Código y nombre de perfil son requeridos.');
      return;
    }
    setSubmitting(true);
    try {
      await iamApi.createProfile({
        ...createForm,
        code: createForm.code.toUpperCase().trim(),
        name: createForm.name.trim(),
      });
      toast.success('Perfil Creado', `El perfil de seguridad ${createForm.name} fue registrado.`);
      setIsCreateOpen(false);
      setCreateForm({
        code: '',
        name: '',
        description: '',
        scope: 'GLOBAL',
        sessionTimeoutMinutes: 480,
        maxConcurrentSessions: 3,
        requireMfa: false,
        allowedModules: ['dashboard', 'companies', 'hotels', 'iam', 'audit', 'settings'],
        roleIds: [],
        isActive: true,
      });
      onRefresh();
    } catch (err: any) {
      toast.error('Error al crear perfil', err.message || 'No se pudo crear el perfil.');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit
  const handleOpenEdit = (p: IamProfileDto) => {
    setEditingProfile(p);
    setEditForm({
      name: p.name,
      description: p.description || '',
      scope: p.scope,
      sessionTimeoutMinutes: p.sessionTimeoutMinutes,
      maxConcurrentSessions: p.maxConcurrentSessions,
      requireMfa: p.requireMfa,
      allowedModules: p.allowedModules || [],
      roleIds: p.roleIds || p.roles?.map((r) => r.id) || [],
      isActive: p.isActive,
    });
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSubmitting(true);
    try {
      await iamApi.updateProfile(editingProfile.id, editForm);
      toast.success('Perfil Actualizado', `El perfil ${editForm.name || editingProfile.name} fue actualizado.`);
      setEditingProfile(null);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al actualizar', err.message || 'No se pudo actualizar el perfil.');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Delete
  const handleDelete = async (p: IamProfileDto) => {
    if (p.isSystem) {
      toast.error('Bloqueado', 'Los perfiles del sistema están protegidos contra eliminación.');
      return;
    }
    if (p.usersCount > 0) {
      toast.error('Conflicto de integridad', `No se puede eliminar: tiene ${p.usersCount} usuarios asignados.`);
      return;
    }
    if (!confirm(`¿Desea eliminar definitivamente el perfil "${p.name}"?`)) return;

    try {
      await iamApi.deleteProfile(p.id);
      toast.success('Perfil Eliminado', `El perfil ${p.name} fue eliminado.`);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al eliminar', err.message || 'No se pudo eliminar el perfil.');
    }
  };

  const toggleModuleInCreate = (modId: string) => {
    const current = createForm.allowedModules || [];
    if (current.includes(modId)) {
      setCreateForm({ ...createForm, allowedModules: current.filter((m) => m !== modId) });
    } else {
      setCreateForm({ ...createForm, allowedModules: [...current, modId] });
    }
  };

  const toggleModuleInEdit = (modId: string) => {
    const current = editForm.allowedModules || [];
    if (current.includes(modId)) {
      setEditForm({ ...editForm, allowedModules: current.filter((m) => m !== modId) });
    } else {
      setEditForm({ ...editForm, allowedModules: [...current, modId] });
    }
  };

  const toggleRoleInCreate = (roleId: string) => {
    const current = createForm.roleIds || [];
    if (current.includes(roleId)) {
      setCreateForm({ ...createForm, roleIds: current.filter((r) => r !== roleId) });
    } else {
      setCreateForm({ ...createForm, roleIds: [...current, roleId] });
    }
  };

  const toggleRoleInEdit = (roleId: string) => {
    const current = editForm.roleIds || [];
    if (current.includes(roleId)) {
      setEditForm({ ...editForm, roleIds: current.filter((r) => r !== roleId) });
    } else {
      setEditForm({ ...editForm, roleIds: [...current, roleId] });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por código, nombre o descripción..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 text-xs h-10 bg-card border-border/80"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground"
          >
            <option value="">Todos los Scopes</option>
            <option value="GLOBAL">Alcance GLOBAL</option>
            <option value="HOLDING">Alcance HOLDING</option>
            <option value="HOTEL">Alcance HOTEL</option>
          </select>

          <Button
            onClick={() => setIsCreateOpen(true)}
            size="sm"
            className="h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5 shadow-md shadow-indigo-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Perfil</span>
          </Button>
        </div>
      </div>

      {/* Profiles Cards Grid */}
      {loading && profiles.length === 0 ? (
        <div className="p-12 text-center text-muted-foreground">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-indigo-500 mb-2" />
          Cargando perfiles de seguridad...
        </div>
      ) : filteredProfiles.length === 0 ? (
        <Card className="border-dashed border-border/80 p-12 text-center text-muted-foreground space-y-2">
          <UserCheck className="w-8 h-8 mx-auto text-muted-foreground/40" />
          <p className="text-sm font-medium">No se encontraron perfiles de seguridad registrados.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProfiles.map((p) => {
            const scopeBadgeVariant =
              p.scope === 'GLOBAL'
                ? 'default'
                : p.scope === 'HOLDING'
                ? 'warning'
                : 'success';

            return (
              <Card
                key={p.id}
                className="border-border/80 shadow-xs hover:border-border transition-all flex flex-col justify-between overflow-hidden"
              >
                <CardContent className="p-5 space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-base text-foreground leading-tight">
                          {p.name}
                        </h3>
                        {p.isSystem && (
                          <Badge variant="gold" className="text-[9px] uppercase font-bold">
                            Sistema
                          </Badge>
                        )}
                      </div>
                      <span className="text-[11px] font-mono font-medium text-muted-foreground block">
                        {p.code}
                      </span>
                    </div>

                    <Badge variant={scopeBadgeVariant} className="text-[10px] uppercase font-bold shrink-0">
                      {p.scope}
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground min-h-[32px] line-clamp-2">
                    {p.description || 'Sin descripción adicional para esta política de acceso.'}
                  </p>

                  {/* Security Policies Grid */}
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/60 grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div>
                      <span className="text-muted-foreground block">Sesión Máx</span>
                      <strong className="text-foreground font-mono font-bold block mt-0.5">
                        {p.sessionTimeoutMinutes ? `${Math.round(p.sessionTimeoutMinutes / 60)}h (${p.sessionTimeoutMinutes}m)` : '480m'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Concurrencia</span>
                      <strong className="text-foreground font-mono font-bold block mt-0.5">
                        {p.maxConcurrentSessions ?? 3} ses.
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">MFA</span>
                      <strong
                        className={`font-bold block mt-0.5 ${
                          p.requireMfa ? 'text-emerald-500' : 'text-muted-foreground'
                        }`}
                      >
                        {p.requireMfa ? 'Exigido' : 'Opcional'}
                      </strong>
                    </div>
                  </div>

                  {/* Allowed Modules */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                      Módulos Habilitados ({p.allowedModules?.length || 0})
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {p.allowedModules?.map((mod) => (
                        <span
                          key={mod}
                          className="px-2 py-0.5 rounded text-[10px] font-medium bg-secondary text-secondary-foreground"
                        >
                          {mod}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Linked Roles */}
                  {p.roles && p.roles.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                        Roles Vinculados ({p.roles.length})
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {p.roles.map((r) => (
                          <span
                            key={r.id}
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1"
                            style={{
                              borderColor: `${r.color}40`,
                              backgroundColor: `${r.color}15`,
                              color: r.color,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: r.color }}
                            />
                            {r.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bottom Stats & Actions */}
                  <div className="pt-3 border-t border-border/60 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Users className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="font-mono font-bold text-foreground">{p.usersCount ?? 0}</span>
                      <span>usuarios</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(p)}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        title="Editar perfil"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(p)}
                        disabled={p.isSystem || p.usersCount > 0}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 disabled:opacity-30"
                        title={
                          p.isSystem
                            ? 'Perfil de sistema protegido'
                            : p.usersCount > 0
                            ? 'Tiene usuarios asignados'
                            : 'Eliminar perfil'
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Crear Perfil */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Crear Nuevo Perfil de Seguridad"
        description="Define políticas de sesión, alcance de gobernanza y módulos autorizados."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Código Único *
              </label>
              <Input
                placeholder="Ej. AUDITOR_CORPORATIVO"
                value={createForm.code}
                onChange={(e) => setCreateForm({ ...createForm, code: e.target.value.toUpperCase() })}
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Nombre Descriptivo *
              </label>
              <Input
                placeholder="Ej. Auditor Externo Holding"
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                required
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Descripción de la Política
            </label>
            <Input
              placeholder="Ej. Acceso de solo lectura a métricas financieras y facturación"
              value={createForm.description || ''}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Alcance (Scope) *
              </label>
              <select
                value={createForm.scope || 'GLOBAL'}
                onChange={(e) => setCreateForm({ ...createForm, scope: e.target.value as any })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground"
              >
                <option value="GLOBAL">GLOBAL (Toda la plataforma)</option>
                <option value="HOLDING">HOLDING (A nivel corporativo)</option>
                <option value="HOTEL">HOTEL (A nivel propiedad)</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Timeout de Sesión (Minutos)
              </label>
              <Input
                type="number"
                min="15"
                max="1440"
                value={createForm.sessionTimeoutMinutes ?? 480}
                onChange={(e) =>
                  setCreateForm({ ...createForm, sessionTimeoutMinutes: parseInt(e.target.value) || 480 })
                }
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Máx. Sesiones Simultáneas
              </label>
              <Input
                type="number"
                min="1"
                max="10"
                value={createForm.maxConcurrentSessions ?? 3}
                onChange={(e) =>
                  setCreateForm({ ...createForm, maxConcurrentSessions: parseInt(e.target.value) || 3 })
                }
              />
            </div>
          </div>

          {/* MFA Checkbox */}
          <div className="pt-2">
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={createForm.requireMfa ?? false}
                onChange={(e) => setCreateForm({ ...createForm, requireMfa: e.target.checked })}
                className="rounded border-border"
              />
              <span>Exigir Doble Factor de Autenticación (MFA) para este perfil</span>
            </label>
          </div>

          {/* Allowed Modules */}
          <div className="pt-2 border-t border-border/60">
            <label className="text-[11px] font-bold text-muted-foreground block mb-2">
              Módulos Habilitados en Consola Central
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {AVAILABLE_MODULES.map((m) => {
                const isChecked = createForm.allowedModules?.includes(m.id);
                return (
                  <label
                    key={m.id}
                    onClick={() => toggleModuleInCreate(m.id)}
                    className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      isChecked
                        ? 'border-indigo-500/50 bg-indigo-500/10 text-foreground'
                        : 'border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {}}
                      className="mt-0.5 rounded border-border"
                    />
                    <div>
                      <strong className="block font-bold">{m.name}</strong>
                      <span className="text-[10px] text-muted-foreground">{m.desc}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Linked Roles */}
          <div className="pt-2 border-t border-border/60">
            <label className="text-[11px] font-bold text-muted-foreground block mb-2">
              Roles Vinculados al Perfil
            </label>
            <div className="flex flex-wrap gap-2">
              {roles.map((r) => {
                const isSelected = createForm.roleIds?.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRoleInCreate(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-2 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                        : 'border-border bg-card text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateOpen(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {submitting ? 'Guardando...' : 'Crear Perfil'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Editar Perfil */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(editingProfile)}
        onClose={() => setEditingProfile(null)}
        title={`Editar Perfil: ${editingProfile?.name}`}
        description="Actualiza políticas de seguridad, módulos y roles vinculados."
        maxWidth="lg"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Código del Perfil
              </label>
              <Input value={editingProfile?.code || ''} disabled className="bg-muted font-mono" />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Nombre Descriptivo *
              </label>
              <Input
                value={editForm.name || ''}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                required
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Descripción
            </label>
            <Input
              value={editForm.description || ''}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Alcance (Scope)
              </label>
              <select
                value={editForm.scope || 'GLOBAL'}
                onChange={(e) => setEditForm({ ...editForm, scope: e.target.value as any })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground"
              >
                <option value="GLOBAL">GLOBAL</option>
                <option value="HOLDING">HOLDING</option>
                <option value="HOTEL">HOTEL</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Timeout de Sesión (Minutos)
              </label>
              <Input
                type="number"
                min="15"
                max="1440"
                value={editForm.sessionTimeoutMinutes ?? 480}
                onChange={(e) =>
                  setEditForm({ ...editForm, sessionTimeoutMinutes: parseInt(e.target.value) || 480 })
                }
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Máx. Sesiones Simultáneas
              </label>
              <Input
                type="number"
                min="1"
                max="10"
                value={editForm.maxConcurrentSessions ?? 3}
                onChange={(e) =>
                  setEditForm({ ...editForm, maxConcurrentSessions: parseInt(e.target.value) || 3 })
                }
              />
            </div>
          </div>

          <div className="pt-2">
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.requireMfa ?? false}
                onChange={(e) => setEditForm({ ...editForm, requireMfa: e.target.checked })}
                className="rounded border-border"
              />
              <span>Exigir Autenticación MFA para este perfil</span>
            </label>
          </div>

          {/* Allowed Modules */}
          <div className="pt-2 border-t border-border/60">
            <label className="text-[11px] font-bold text-muted-foreground block mb-2">
              Módulos Habilitados
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {AVAILABLE_MODULES.map((m) => {
                const isChecked = editForm.allowedModules?.includes(m.id);
                return (
                  <label
                    key={m.id}
                    onClick={() => toggleModuleInEdit(m.id)}
                    className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      isChecked
                        ? 'border-indigo-500/50 bg-indigo-500/10 text-foreground'
                        : 'border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {}}
                      className="mt-0.5 rounded border-border"
                    />
                    <div>
                      <strong className="block font-bold">{m.name}</strong>
                      <span className="text-[10px] text-muted-foreground">{m.desc}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Linked Roles */}
          <div className="pt-2 border-t border-border/60">
            <label className="text-[11px] font-bold text-muted-foreground block mb-2">
              Roles Vinculados al Perfil
            </label>
            <div className="flex flex-wrap gap-2">
              {roles.map((r) => {
                const isSelected = editForm.roleIds?.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRoleInEdit(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-2 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                        : 'border-border bg-card text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingProfile(null)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {submitting ? 'Guardando...' : 'Actualizar Perfil'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
