'use client';

import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  Search,
  Plus,
  KeyRound,
  Edit2,
  Trash2,
  Users,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/modal';
import { useToast } from '../ui/toast';
import {
  IamRoleDto,
  IamPermissionDto,
  GroupedPermissionsDto,
  iamApi,
  CreateRoleDto,
  UpdateRoleDto,
} from '../../lib/iam-api';

interface RolesTabProps {
  roles: IamRoleDto[];
  groupedPermissions: GroupedPermissionsDto | null;
  loading: boolean;
  onRefresh: () => void;
}

const PRESET_COLORS = [
  '#f59e0b', // Amber / Gold
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#0ea5e9', // Sky
  '#ec4899', // Pink
  '#8b5cf6', // Violet
  '#f97316', // Orange
  '#64748b', // Slate
];

export function RolesTab({
  roles,
  groupedPermissions,
  loading,
  onRefresh,
}: RolesTabProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<IamRoleDto | null>(null);
  const [matrixRole, setMatrixRole] = useState<IamRoleDto | null>(null);
  const [matrixSelectedIds, setMatrixSelectedIds] = useState<string[]>([]);
  const [matrixSearch, setMatrixSearch] = useState('');

  // Create Form
  const [createForm, setCreateForm] = useState<CreateRoleDto>({
    code: '',
    name: '',
    description: '',
    color: '#f59e0b',
    hierarchyLevel: 10,
    isActive: true,
  });

  // Edit Form
  const [editForm, setEditForm] = useState<UpdateRoleDto>({});

  const totalCatalogPermissions = groupedPermissions?.total || 18;

  // Memoized Filtered Roles
  const filteredRoles = useMemo(() => {
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        r.code.toLowerCase().includes(search.toLowerCase()) ||
        (r.description && r.description.toLowerCase().includes(search.toLowerCase()))
    );
  }, [roles, search]);

  // Handle Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.code || !createForm.name) {
      toast.error('Campos obligatorios', 'Código y nombre de rol requeridos.');
      return;
    }
    setSubmitting(true);
    try {
      await iamApi.createRole({
        ...createForm,
        code: createForm.code.toUpperCase().trim(),
        name: createForm.name.trim(),
      });
      toast.success('Rol Creado', `El rol ${createForm.name} fue registrado.`);
      setIsCreateOpen(false);
      setCreateForm({
        code: '',
        name: '',
        description: '',
        color: '#f59e0b',
        hierarchyLevel: 10,
        isActive: true,
      });
      onRefresh();
    } catch (err: any) {
      toast.error('Error al crear rol', err.message || 'No fue posible crear el rol.');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (r: IamRoleDto) => {
    setEditingRole(r);
    setEditForm({
      name: r.name,
      description: r.description || '',
      color: r.color,
      hierarchyLevel: r.hierarchyLevel,
      isActive: r.isActive,
    });
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    setSubmitting(true);
    try {
      await iamApi.updateRole(editingRole.id, editForm);
      toast.success('Rol Actualizado', `El rol ${editForm.name || editingRole.name} fue actualizado.`);
      setEditingRole(null);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al actualizar', err.message || 'No fue posible actualizar el rol.');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Role
  const handleDeleteRole = async (r: IamRoleDto) => {
    if (r.isSystem) {
      toast.error('Operación bloqueada', 'Los roles de sistema no pueden eliminarse.');
      return;
    }
    if (r.usersCount > 0) {
      toast.error('Conflicto', `No se puede eliminar: tiene ${r.usersCount} usuarios asignados.`);
      return;
    }
    if (!confirm(`¿Eliminar definitivamente el rol "${r.name}"?`)) return;

    try {
      await iamApi.deleteRole(r.id);
      toast.success('Rol Eliminado', `El rol ${r.name} fue eliminado.`);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al eliminar', err.message || 'No fue posible eliminar el rol.');
    }
  };

  // Open Matrix Modal
  const handleOpenMatrix = (r: IamRoleDto) => {
    setMatrixRole(r);
    setMatrixSelectedIds(r.permissionIds || r.permissions?.map((p) => p.id) || []);
    setMatrixSearch('');
  };

  // Toggle single permission
  const togglePermission = (id: string) => {
    if (matrixSelectedIds.includes(id)) {
      setMatrixSelectedIds(matrixSelectedIds.filter((item) => item !== id));
    } else {
      setMatrixSelectedIds([...matrixSelectedIds, id]);
    }
  };

  // Toggle entire module
  const toggleModulePermissions = (modulePerms: IamPermissionDto[]) => {
    const moduleIds = modulePerms.map((p) => p.id);
    const allSelected = moduleIds.every((id) => matrixSelectedIds.includes(id));

    if (allSelected) {
      // Remove all module IDs
      setMatrixSelectedIds(matrixSelectedIds.filter((id) => !moduleIds.includes(id)));
    } else {
      // Add missing module IDs
      const toAdd = moduleIds.filter((id) => !matrixSelectedIds.includes(id));
      setMatrixSelectedIds([...matrixSelectedIds, ...toAdd]);
    }
  };

  // Save Matrix
  const handleSaveMatrix = async () => {
    if (!matrixRole) return;
    setSubmitting(true);
    try {
      await iamApi.updateRole(matrixRole.id, {
        permissionIds: matrixSelectedIds,
      });
      toast.success(
        'Matriz de Permisos Guardada',
        `Se asignaron ${matrixSelectedIds.length} permisos al rol ${matrixRole.name}.`
      );
      setMatrixRole(null);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al guardar matriz', err.message || 'No fue posible actualizar los permisos.');
    } finally {
      setSubmitting(false);
    }
  };

  const getActionBadgeVariant = (action: string) => {
    switch (action.toUpperCase()) {
      case 'READ':
        return 'info';
      case 'CREATE':
        return 'success';
      case 'UPDATE':
        return 'warning';
      case 'DELETE':
        return 'destructive';
      case 'MANAGE':
      default:
        return 'gold';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar roles por nombre, código o nivel..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 text-xs h-10 bg-card border-border/80"
          />
        </div>

        <Button
          onClick={() => setIsCreateOpen(true)}
          size="sm"
          className="h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 shadow-md shadow-emerald-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo Rol</span>
        </Button>
      </div>

      {/* Roles Cards Grid */}
      {loading && roles.length === 0 ? (
        <div className="p-12 text-center text-muted-foreground">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-emerald-500 mb-2" />
          Cargando roles jerárquicos...
        </div>
      ) : filteredRoles.length === 0 ? (
        <Card className="border-dashed border-border/80 p-12 text-center text-muted-foreground space-y-2">
          <ShieldCheck className="w-8 h-8 mx-auto text-muted-foreground/40" />
          <p className="text-sm font-medium">No se encontraron roles registrados.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredRoles.map((r) => {
            const permCount = r.permissionsCount ?? r.permissionIds?.length ?? r.permissions?.length ?? 0;
            const percentage = totalCatalogPermissions > 0 ? Math.round((permCount / totalCatalogPermissions) * 100) : 0;

            return (
              <Card
                key={r.id}
                className="border-border/80 shadow-xs hover:border-border transition-all flex flex-col justify-between overflow-hidden"
              >
                <CardContent className="p-5 space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 shadow-xs"
                          style={{ backgroundColor: r.color }}
                        />
                        <h3 className="font-bold text-base text-foreground leading-tight">
                          {r.name}
                        </h3>
                        {r.isSystem && (
                          <Badge variant="gold" className="text-[9px] uppercase font-bold">
                            Sistema
                          </Badge>
                        )}
                      </div>
                      <span className="text-[11px] font-mono font-medium text-muted-foreground block pl-5">
                        {r.code}
                      </span>
                    </div>

                    <Badge variant="outline" className="text-[10px] font-mono font-bold shrink-0">
                      Nivel {r.hierarchyLevel}
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground min-h-[32px] line-clamp-2">
                    {r.description || 'Sin descripción detallada para este rol de seguridad.'}
                  </p>

                  {/* Permission Coverage Bar */}
                  <div className="space-y-1.5 p-3 rounded-xl bg-muted/40 border border-border/60">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-foreground flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                        Cobertura de Permisos
                      </span>
                      <span className="font-mono font-bold text-foreground">
                        {permCount} / {totalCatalogPermissions} ({percentage}%)
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, percentage)}%`,
                          backgroundColor: r.color || '#f59e0b',
                        }}
                      />
                    </div>
                  </div>

                  {/* Users and Profiles stats */}
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground pt-1">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      <span className="font-mono font-bold text-foreground">{r.usersCount ?? 0}</span>
                      <span>usuarios</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      <span className="font-mono font-bold text-foreground">{r.profilesCount ?? 0}</span>
                      <span>perfiles</span>
                    </div>
                  </div>

                  {/* Matrix Button & Actions */}
                  <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenMatrix(r)}
                      className="text-xs h-8 px-3 gap-1.5 flex-1 border-border hover:border-amber-500/50 hover:text-amber-500 font-bold"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                      <span>Matriz de Permisos</span>
                    </Button>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(r)}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        title="Editar rol"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteRole(r)}
                        disabled={r.isSystem || r.usersCount > 0}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 disabled:opacity-30"
                        title={
                          r.isSystem
                            ? 'Rol de sistema protegido'
                            : r.usersCount > 0
                            ? 'Tiene usuarios asignados'
                            : 'Eliminar rol'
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
      {/* Modal: Crear Rol */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Crear Nuevo Rol Jerárquico"
        description="Registra un nuevo rol dentro del modelo de control de acceso corporativo."
        maxWidth="md"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 pt-2">
          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Código del Rol *
            </label>
            <Input
              placeholder="Ej. AUDITOR_FINANCIERO"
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
              placeholder="Ej. Auditor Financiero Central"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Descripción
            </label>
            <Input
              placeholder="Ej. Supervisión y conciliación de transacciones SUNAT"
              value={createForm.description || ''}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Nivel Jerárquico (1 - 100)
              </label>
              <Input
                type="number"
                min="1"
                max="100"
                value={createForm.hierarchyLevel ?? 10}
                onChange={(e) =>
                  setCreateForm({ ...createForm, hierarchyLevel: parseInt(e.target.value) || 10 })
                }
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Color Distintivo
              </label>
              <div className="flex items-center gap-2 pt-1">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCreateForm({ ...createForm, color: c })}
                    className={`w-6 h-6 rounded-full transition-transform ${
                      createForm.color === c ? 'scale-125 ring-2 ring-primary ring-offset-2' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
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
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {submitting ? 'Guardando...' : 'Crear Rol'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Editar Rol */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(editingRole)}
        onClose={() => setEditingRole(null)}
        title={`Editar Rol: ${editingRole?.name}`}
        description="Actualiza nombre, nivel jerárquico y atributos del rol."
        maxWidth="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Código del Rol
            </label>
            <Input value={editingRole?.code || ''} disabled className="bg-muted font-mono" />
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

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Descripción
            </label>
            <Input
              value={editForm.description || ''}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Nivel Jerárquico (1 - 100)
              </label>
              <Input
                type="number"
                min="1"
                max="100"
                value={editForm.hierarchyLevel ?? 10}
                onChange={(e) =>
                  setEditForm({ ...editForm, hierarchyLevel: parseInt(e.target.value) || 10 })
                }
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Color Distintivo
              </label>
              <div className="flex items-center gap-2 pt-1">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEditForm({ ...editForm, color: c })}
                    className={`w-6 h-6 rounded-full transition-transform ${
                      editForm.color === c ? 'scale-125 ring-2 ring-primary ring-offset-2' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingRole(null)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {submitting ? 'Guardando...' : 'Actualizar Rol'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Matriz Visual de Permisos */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(matrixRole)}
        onClose={() => setMatrixRole(null)}
        title={`Matriz de Permisos: Rol ${matrixRole?.name}`}
        description="Asignación directa de capacidades por módulo para este rol de seguridad."
        maxWidth="4xl"
      >
        <div className="space-y-4 pt-2">
          {/* Header Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-muted/40 border border-border">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-foreground">
                Seleccionados: {matrixSelectedIds.length} de {totalCatalogPermissions}
              </span>
              <span className="text-xs text-muted-foreground font-mono">
                ({totalCatalogPermissions > 0 ? Math.round((matrixSelectedIds.length / totalCatalogPermissions) * 100) : 0}%)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const allIds = groupedPermissions?.permissions.map((p) => p.id) || [];
                  setMatrixSelectedIds(allIds);
                }}
                className="text-xs h-8"
              >
                Conceder Todos
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setMatrixSelectedIds([])}
                className="text-xs h-8"
              >
                Revocar Todos
              </Button>
            </div>
          </div>

          {/* Matrix Search */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar permiso en la matriz (código, nombre, acción)..."
              value={matrixSearch}
              onChange={(e) => setMatrixSearch(e.target.value)}
              className="pl-9 text-xs h-9 bg-card border-border/80"
            />
          </div>

          {/* Grouped Modules List */}
          <div className="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
            {groupedPermissions &&
              Object.entries(groupedPermissions.groupedByModule).map(([modName, perms]) => {
                const filteredModPerms = perms.filter(
                  (p) =>
                    p.code.toLowerCase().includes(matrixSearch.toLowerCase()) ||
                    p.name.toLowerCase().includes(matrixSearch.toLowerCase()) ||
                    p.action.toLowerCase().includes(matrixSearch.toLowerCase()) ||
                    (p.description && p.description.toLowerCase().includes(matrixSearch.toLowerCase()))
                );

                if (filteredModPerms.length === 0) return null;

                const allInModSelected = filteredModPerms.every((p) => matrixSelectedIds.includes(p.id));

                return (
                  <Card key={modName} className="border-border/80 overflow-hidden shadow-xs">
                    {/* Module Header */}
                    <div className="p-3 bg-muted/40 border-b border-border/60 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                        <h4 className="font-bold text-xs uppercase tracking-wider text-foreground">
                          Módulo: {modName}
                        </h4>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          ({filteredModPerms.length} permisos)
                        </span>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleModulePermissions(filteredModPerms)}
                        className="text-[11px] h-7 px-2 font-medium text-muted-foreground hover:text-foreground"
                      >
                        {allInModSelected ? 'Deseleccionar Módulo' : 'Seleccionar Todo el Módulo'}
                      </Button>
                    </div>

                    {/* Module Permissions Grid */}
                    <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                      {filteredModPerms.map((p) => {
                        const isSelected = matrixSelectedIds.includes(p.id);

                        return (
                          <div
                            key={p.id}
                            onClick={() => togglePermission(p.id)}
                            className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex items-start gap-2.5 ${
                              isSelected
                                ? 'border-amber-500/50 bg-amber-500/10 text-foreground'
                                : 'border-border/60 bg-card/60 text-muted-foreground hover:bg-muted/30'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="mt-0.5 rounded border-border"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <strong className="font-mono text-[11px] text-foreground truncate block">
                                  {p.code}
                                </strong>
                                <Badge
                                  variant={getActionBadgeVariant(p.action)}
                                  className="text-[9px] uppercase font-bold shrink-0"
                                >
                                  {p.action}
                                </Badge>
                              </div>
                              <span className="text-[11px] text-foreground font-medium block mt-0.5">
                                {p.name}
                              </span>
                              {p.description && (
                                <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1">
                                  {p.description}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-4 border-t border-border/80">
            <span className="text-xs text-muted-foreground">
              Se aplicarán los cambios a todos los usuarios con este rol asignado.
            </span>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setMatrixRole(null)}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSaveMatrix}
                disabled={submitting}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {submitting ? 'Guardando...' : 'Guardar Matriz de Permisos'}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
