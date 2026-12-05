'use client';

import React, { useState, useMemo } from 'react';
import {
  KeyRound,
  Search,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  FolderLock,
} from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/modal';
import { useToast } from '../ui/toast';
import {
  IamPermissionDto,
  GroupedPermissionsDto,
  iamApi,
  CreatePermissionDto,
  UpdatePermissionDto,
} from '../../lib/iam-api';

interface PermissionsTabProps {
  groupedPermissions: GroupedPermissionsDto | null;
  loading: boolean;
  onRefresh: () => void;
}

export function PermissionsTab({
  groupedPermissions,
  loading,
  onRefresh,
}: PermissionsTabProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingPerm, setEditingPerm] = useState<IamPermissionDto | null>(null);

  // Create Form
  const [createForm, setCreateForm] = useState<CreatePermissionDto>({
    code: '',
    name: '',
    description: '',
    module: 'custom',
    action: 'READ',
  });

  // Edit Form
  const [editForm, setEditForm] = useState<UpdatePermissionDto>({});

  const allPermissions = groupedPermissions?.permissions || [];
  const modulesList = groupedPermissions ? Object.keys(groupedPermissions.groupedByModule) : [];

  // Memoized Filtered Permissions & Grouping
  const { filteredGrouped } = useMemo(() => {
    const filtered = allPermissions.filter((p) => {
      const matchesSearch =
        p.code.toLowerCase().includes(search.toLowerCase()) ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(search.toLowerCase()));

      const matchesAction = !actionFilter || p.action.toUpperCase() === actionFilter.toUpperCase();
      const matchesModule = !moduleFilter || p.module === moduleFilter;

      return matchesSearch && matchesAction && matchesModule;
    });

    const grouped: Record<string, IamPermissionDto[]> = {};
    for (const perm of filtered) {
      if (!grouped[perm.module]) {
        grouped[perm.module] = [];
      }
      grouped[perm.module].push(perm);
    }

    return { filteredGrouped: grouped };
  }, [allPermissions, search, actionFilter, moduleFilter]);

  // Handle Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.code || !createForm.name || !createForm.module) {
      toast.error('Campos obligatorios', 'Código, nombre y módulo son obligatorios.');
      return;
    }
    setSubmitting(true);
    try {
      await iamApi.createPermission({
        ...createForm,
        code: createForm.code.toLowerCase().trim(),
        name: createForm.name.trim(),
        module: createForm.module.toLowerCase().trim(),
      });
      toast.success('Permiso Creado', `El permiso ${createForm.code} fue registrado.`);
      setIsCreateOpen(false);
      setCreateForm({
        code: '',
        name: '',
        description: '',
        module: 'custom',
        action: 'READ',
      });
      onRefresh();
    } catch (err: any) {
      toast.error('Error al registrar permiso', err.message || 'No fue posible crear el permiso.');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit
  const handleOpenEdit = (p: IamPermissionDto) => {
    setEditingPerm(p);
    setEditForm({
      name: p.name,
      description: p.description || '',
    });
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPerm) return;
    setSubmitting(true);
    try {
      await iamApi.updatePermission(editingPerm.id, editForm);
      toast.success('Permiso Actualizado', `El permiso ${editingPerm.code} fue actualizado.`);
      setEditingPerm(null);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al actualizar', err.message || 'No fue posible actualizar el permiso.');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Permission
  const handleDelete = async (p: IamPermissionDto) => {
    if (p.isSystem) {
      toast.error('Bloqueado', 'Los permisos base del sistema están protegidos.');
      return;
    }
    if (!confirm(`¿Eliminar definitivamente el permiso "${p.code}"?`)) return;

    try {
      await iamApi.deletePermission(p.id);
      toast.success('Permiso Eliminado', `El permiso ${p.code} fue eliminado.`);
      onRefresh();
    } catch (err: any) {
      toast.error('Error al eliminar', err.message || 'No se pudo eliminar el permiso.');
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
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por código, nombre o descripción de permiso..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 text-xs h-10 bg-card border-border/80"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Module Filter */}
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground"
          >
            <option value="">Todos los Módulos</option>
            {modulesList.map((m) => (
              <option key={m} value={m}>
                Módulo: {m}
              </option>
            ))}
          </select>

          {/* Action Filter */}
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground"
          >
            <option value="">Todas las Acciones</option>
            <option value="READ">READ (Lectura)</option>
            <option value="CREATE">CREATE (Creación)</option>
            <option value="UPDATE">UPDATE (Modificación)</option>
            <option value="DELETE">DELETE (Eliminación)</option>
            <option value="MANAGE">MANAGE (Gestión Integral)</option>
          </select>

          <Button
            onClick={() => setIsCreateOpen(true)}
            size="sm"
            className="h-10 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs gap-1.5 shadow-md shadow-sky-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Permiso</span>
          </Button>
        </div>
      </div>

      {/* Grouped Catalog View */}
      {loading && allPermissions.length === 0 ? (
        <div className="p-12 text-center text-muted-foreground">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-sky-500 mb-2" />
          Cargando catálogo de permisos...
        </div>
      ) : Object.keys(filteredGrouped).length === 0 ? (
        <Card className="border-dashed border-border/80 p-12 text-center text-muted-foreground space-y-2">
          <KeyRound className="w-8 h-8 mx-auto text-muted-foreground/40" />
          <p className="text-sm font-medium">No se encontraron permisos con los filtros seleccionados.</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {Object.entries(filteredGrouped).map(([modName, perms]) => (
            <Card key={modName} className="border-border/80 shadow-xs overflow-hidden">
              {/* Module Header Bar */}
              <div className="p-4 bg-muted/40 border-b border-border/70 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-sky-500/10 text-sky-500 flex items-center justify-center font-bold">
                    <FolderLock className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">
                      Módulo {modName}
                    </h3>
                    <span className="text-[10px] text-muted-foreground">
                      {perms.length} permisos granulares disponibles
                    </span>
                  </div>
                </div>
              </div>

              {/* Permissions Table inside Module */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/20 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                      <th className="py-2.5 px-4">Código Único</th>
                      <th className="py-2.5 px-4">Nombre / Capacidad</th>
                      <th className="py-2.5 px-4">Descripción Funcional</th>
                      <th className="py-2.5 px-4">Acción</th>
                      <th className="py-2.5 px-4 text-center">Tipo</th>
                      <th className="py-2.5 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 text-xs">
                    {perms.map((p) => (
                      <tr key={p.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          {p.code}
                        </td>
                        <td className="py-3 px-4 font-medium text-foreground">
                          {p.name}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground text-[11px] max-w-xs truncate">
                          {p.description || '-'}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={getActionBadgeVariant(p.action)}
                            className="text-[9px] uppercase font-bold"
                          >
                            {p.action}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-center">
                          {p.isSystem ? (
                            <Badge variant="gold" className="text-[9px] uppercase font-bold">
                              Sistema
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[9px] text-muted-foreground">
                              Personalizado
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenEdit(p)}
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                              title="Editar permiso"
                            >
                              <Edit2 className="w-3 h-3" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(p)}
                              disabled={p.isSystem}
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-500 disabled:opacity-30"
                              title={p.isSystem ? 'Permiso de sistema protegido' : 'Eliminar permiso'}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Crear Permiso */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Registrar Nuevo Permiso Granular"
        description="Agrega una nueva capacidad al catálogo de seguridad de la plataforma."
        maxWidth="md"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 pt-2">
          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Código del Permiso (dot-notation) *
            </label>
            <Input
              placeholder="Ej. audit.export"
              value={createForm.code}
              onChange={(e) => setCreateForm({ ...createForm, code: e.target.value.toLowerCase() })}
              required
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Nombre de la Capacidad *
            </label>
            <Input
              placeholder="Ej. Exportar registros de auditoría a CSV/PDF"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Descripción Detallada
            </label>
            <Input
              placeholder="Ej. Permite descargar trazas de seguridad completas"
              value={createForm.description || ''}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-border/60">
            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Módulo *
              </label>
              <Input
                placeholder="Ej. audit"
                value={createForm.module}
                onChange={(e) => setCreateForm({ ...createForm, module: e.target.value.toLowerCase() })}
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                Acción *
              </label>
              <select
                value={createForm.action}
                onChange={(e) => setCreateForm({ ...createForm, action: e.target.value })}
                className="w-full h-10 px-3 text-xs rounded-lg border border-border/80 bg-background text-foreground font-medium"
              >
                <option value="READ">READ (Lectura)</option>
                <option value="CREATE">CREATE (Creación)</option>
                <option value="UPDATE">UPDATE (Modificación)</option>
                <option value="DELETE">DELETE (Eliminación)</option>
                <option value="MANAGE">MANAGE (Gestión Total)</option>
              </select>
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
              className="bg-sky-600 hover:bg-sky-700 text-white font-bold"
            >
              {submitting ? 'Guardando...' : 'Crear Permiso'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Editar Permiso */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(editingPerm)}
        onClose={() => setEditingPerm(null)}
        title={`Editar Permiso: ${editingPerm?.code}`}
        description="Modifica la descripción y nombre de la capacidad."
        maxWidth="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Código del Permiso
            </label>
            <Input value={editingPerm?.code || ''} disabled className="bg-muted font-mono" />
          </div>

          <div>
            <label className="text-[11px] font-bold text-muted-foreground block mb-1">
              Nombre de la Capacidad *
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

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingPerm(null)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-sky-600 hover:bg-sky-700 text-white font-bold"
            >
              {submitting ? 'Guardando...' : 'Actualizar Permiso'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
