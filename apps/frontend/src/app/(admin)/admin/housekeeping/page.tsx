'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { Input } from '../../../../components/ui/input';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { apiClient } from '../../../../lib/api-client';
import {
  Sparkles,
  RefreshCw,
  Loader2,
  BedDouble,
  CheckCircle2,
  Wrench,
  AlertCircle,
  ClipboardCheck,
} from 'lucide-react';

interface HousekeepingRoom {
  id: string;
  roomNumber: string;
  floor: number;
  roomType: string;
  status: 'CLEAN' | 'DIRTY' | 'INSPECTED' | 'MAINTENANCE' | string;
  isOccupied: boolean;
  lastCleanedAt?: string;
}

interface MaintenanceOrder {
  id: string;
  roomNumber: string;
  type: string;
  notes: string;
  reportedBy: string;
  createdAt: string;
  resolvedAt?: string | null;
}

export default function HousekeepingPage() {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();
  const { basePath } = useActiveSession();

  const [activeTab, setActiveTab] = useState<'board' | 'maintenance'>('board');
  const [rooms, setRooms] = useState<HousekeepingRoom[]>([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState<MaintenanceOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Filters
  const [floorFilter, setFloorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Maintenance modal
  const [maintModalRoom, setMaintModalRoom] = useState<HousekeepingRoom | null>(null);
  const [maintType, setMaintType] = useState<'PLUMBING' | 'ELECTRICAL' | 'DEEP_CLEANING' | 'CORRECTIVE' | 'PREVENTIVE'>('CORRECTIVE');
  const [maintNotes, setMaintNotes] = useState('');

  const fetchBoard = useCallback(async () => {
    setLoading(true);
    try {
      const [boardData, maintData] = await Promise.all([
        apiClient.get<any>('/housekeeping/board').catch(() => null),
        apiClient.get<any[]>('/housekeeping/maintenance').catch(() => []),
      ]);

      const list: any[] = Array.isArray(boardData?.rooms)
        ? boardData.rooms
        : Array.isArray(boardData)
        ? boardData
        : [];
      setRooms(
        list.map((r: any) => ({
          id: r.id,
          roomNumber: r.roomNumber || r.room_number || '—',
          floor: Number(r.floor ?? 1),
          roomType: r.roomType || r.room_type?.name || 'Estándar',
          status: (r.status || 'CLEAN').toUpperCase(),
          isOccupied: Boolean(r.isOccupied ?? r.is_occupied),
          lastCleanedAt: r.lastCleanedAt,
        })),
      );

      setMaintenanceLogs(
        Array.isArray(maintData)
          ? maintData.map((m: any) => ({
              id: m.id,
              roomNumber: m.room?.room_number || m.roomNumber || '—',
              type: m.type || m.maintenance_type || 'CORRECTIVE',
              notes: m.notes || m.description || 'Sin observaciones',
              reportedBy: m.user?.full_name || m.reportedBy || 'Staff',
              createdAt: String(m.created_at || m.createdAt || '').slice(0, 16).replace('T', ' '),
              resolvedAt: m.resolved_at || m.resolvedAt || null,
            }))
          : [],
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBoard();
  }, [fetchBoard]);

  const handleStatusChange = async (
    roomId: string,
    status: string,
    extra?: { maintenanceType?: string; notes?: string },
  ) => {
    setUpdatingId(roomId);
    try {
      await apiClient.patch('/housekeeping/status', {
        roomId,
        status,
        ...(extra?.maintenanceType ? { maintenanceType: extra.maintenanceType } : {}),
        ...(extra?.notes ? { notes: extra.notes } : {}),
      });
      toast.success('Estado Actualizado', `Habitación actualizada a ${status}.`);
      setMaintModalRoom(null);
      setMaintNotes('');
      await fetchBoard();
    } catch (err: any) {
      toast.error('Error', err?.message || 'No se pudo actualizar el estado de limpieza.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleResolveMaintenance = async (orderId: string) => {
    setUpdatingId(orderId);
    try {
      await apiClient.patch(`/housekeeping/maintenance/${encodeURIComponent(orderId)}/resolve`, {
        roomStatus: 'CLEAN',
      });
      toast.success('Orden Resuelta', 'Mantenimiento cerrado y habitación liberada.');
      await fetchBoard();
    } catch (err: any) {
      toast.error('Error', err?.message || 'No se pudo resolver la orden.');
    } finally {
      setUpdatingId(null);
    }
  };

  const kpis = useMemo(() => {
    return {
      clean: rooms.filter((r) => r.status === 'CLEAN').length,
      dirty: rooms.filter((r) => r.status === 'DIRTY').length,
      inspected: rooms.filter((r) => r.status === 'INSPECTED').length,
      maintenance: rooms.filter((r) => r.status === 'MAINTENANCE').length,
    };
  }, [rooms]);

  const uniqueFloors = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b),
    [rooms],
  );

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (floorFilter !== 'ALL' && String(r.floor) !== floorFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      return true;
    });
  }, [rooms, floorFilter, statusFilter]);

  const openOrdersCount = maintenanceLogs.filter((m) => !m.resolvedAt).length;
  const hotelName = activeHotel?.name || currentTenant.name;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Housekeeping & Mantenimiento
            </h1>
            <Badge variant="gold">Operaciones</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Tablero sanitario, inspección de pisos y órdenes de mantenimiento para {hotelName}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void fetchBoard()}
          disabled={loading}
          className="h-9 text-xs gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar Tablero</span>
        </Button>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground">Limpias (CLEAN)</span>
              <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                {kpis.clean}
              </div>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground">Sucias (DIRTY)</span>
              <div className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                {kpis.dirty}
              </div>
            </div>
            <AlertCircle className="w-5 h-5 text-rose-500" />
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground">Inspeccionadas</span>
              <div className="text-2xl font-black font-mono text-sky-600 dark:text-sky-400 mt-0.5">
                {kpis.inspected}
              </div>
            </div>
            <ClipboardCheck className="w-5 h-5 text-sky-500" />
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground">Mantenimiento</span>
              <div className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                {kpis.maintenance}
              </div>
            </div>
            <Wrench className="w-5 h-5 text-amber-500" />
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('board')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeTab === 'board'
                ? 'bg-amber-500 text-slate-950 border-amber-500'
                : 'bg-card text-muted-foreground border-border hover:text-foreground'
            }`}
          >
            Tablero de Habitaciones ({rooms.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('maintenance')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeTab === 'maintenance'
                ? 'bg-amber-500 text-slate-950 border-amber-500'
                : 'bg-card text-muted-foreground border-border hover:text-foreground'
            }`}
          >
            Órdenes de Mantenimiento ({openOrdersCount} abiertas)
          </button>
        </div>

        {activeTab === 'board' && rooms.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              className="h-8 rounded-lg border border-input bg-background text-foreground px-2.5 text-xs"
            >
              <option value="ALL">Todos los pisos</option>
              {uniqueFloors.map((f) => (
                <option key={f} value={String(f)}>
                  Piso {f}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg border border-input bg-background text-foreground px-2.5 text-xs"
            >
              <option value="ALL">Todos los estados</option>
              <option value="CLEAN">CLEAN</option>
              <option value="DIRTY">DIRTY</option>
              <option value="INSPECTED">INSPECTED</option>
              <option value="MAINTENANCE">MAINTENANCE</option>
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Cargando tablero de housekeeping...</span>
          </CardContent>
        </Card>
      ) : activeTab === 'board' ? (
        rooms.length === 0 ? (
          <Card className="border border-dashed border-border bg-card rounded-2xl">
            <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-foreground">Sin habitaciones registradas para limpieza</h2>
              <p className="text-xs text-muted-foreground">
                Registra tus habitaciones en el módulo de Inventario para administrar su estado de limpieza e inspección.
              </p>
              <Link href={`${basePath}/rooms`}>
                <Button size="sm" variant="outline" className="text-xs gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-amber-500" />
                  <span>Configurar Habitaciones</span>
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRooms.map((room) => (
              <Card key={room.id} className="border-border bg-card">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm text-foreground flex items-center gap-2">
                        <span>Hab. {room.roomNumber}</span>
                        {room.isOccupied && (
                          <Badge variant="outline" className="text-[9px]">
                            Ocupada
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Piso {room.floor} · {room.roomType}
                      </div>
                    </div>
                    <Badge
                      variant={
                        room.status === 'CLEAN' || room.status === 'INSPECTED'
                          ? 'success'
                          : room.status === 'MAINTENANCE'
                          ? 'warning'
                          : 'destructive'
                      }
                      className="text-[10px]"
                    >
                      {room.status}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border/60">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updatingId === room.id}
                      onClick={() => void handleStatusChange(room.id, 'CLEAN')}
                      className="h-7 px-2 text-[11px] gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      <span>Limpia</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updatingId === room.id}
                      onClick={() => void handleStatusChange(room.id, 'DIRTY')}
                      className="h-7 px-2 text-[11px] gap-1 text-rose-600 dark:text-rose-400"
                    >
                      <span>Sucia</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updatingId === room.id}
                      onClick={() => void handleStatusChange(room.id, 'INSPECTED')}
                      className="h-7 px-2 text-[11px]"
                    >
                      Inspeccionada
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updatingId === room.id}
                      onClick={() => {
                        setMaintModalRoom(room);
                        setMaintType('CORRECTIVE');
                        setMaintNotes('');
                      }}
                      className="h-7 px-2 text-[11px] gap-1"
                    >
                      <Wrench className="w-3 h-3 text-amber-500" />
                      <span>Mant.</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : (
        <Card className="border-border bg-card overflow-hidden">
          <CardHeader className="p-4 border-b border-border">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-500" />
              <span>Órdenes de Mantenimiento ({maintenanceLogs.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {maintenanceLogs.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">
                No hay órdenes de mantenimiento registradas en esta sede.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr>
                    <th className="p-3">Habitación</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Observaciones</th>
                    <th className="p-3">Reportado</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {maintenanceLogs.map((m) => (
                    <tr key={m.id} className="hover:bg-muted/20">
                      <td className="p-3 font-mono font-bold text-foreground">Hab. {m.roomNumber}</td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-[10px]">
                          {m.type}
                        </Badge>
                      </td>
                      <td className="p-3 text-foreground">{m.notes}</td>
                      <td className="p-3 text-muted-foreground font-mono text-[11px]">
                        {m.reportedBy} · {m.createdAt}
                      </td>
                      <td className="p-3">
                        <Badge variant={m.resolvedAt ? 'success' : 'warning'} className="text-[10px]">
                          {m.resolvedAt ? 'Resuelta' : 'Pendiente'}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        {!m.resolvedAt && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={updatingId === m.id}
                            onClick={() => void handleResolveMaintenance(m.id)}
                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                          >
                            Resolver
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Maintenance Modal */}
      <Modal
        isOpen={Boolean(maintModalRoom)}
        onClose={() => setMaintModalRoom(null)}
        title={maintModalRoom ? `Reportar Mantenimiento · Hab. ${maintModalRoom.roomNumber}` : 'Mantenimiento'}
        description="Bloquea la habitación en estado MAINTENANCE y genera la orden técnica."
        maxWidth="md"
      >
        {maintModalRoom && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleStatusChange(maintModalRoom.id, 'MAINTENANCE', {
                maintenanceType: maintType,
                notes: maintNotes.trim() || 'Mantenimiento programado',
              });
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Tipo de Mantenimiento *</label>
              <select
                value={maintType}
                onChange={(e) => setMaintType(e.target.value as any)}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
              >
                <option value="PLUMBING">Gasfitería (PLUMBING)</option>
                <option value="ELECTRICAL">Eléctrico (ELECTRICAL)</option>
                <option value="DEEP_CLEANING">Limpieza Profunda (DEEP_CLEANING)</option>
                <option value="CORRECTIVE">Correctivo General (CORRECTIVE)</option>
                <option value="PREVENTIVE">Preventivo (PREVENTIVE)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Notas / Detalle *</label>
              <Input
                required
                placeholder="ej. Revisión de terma de agua caliente / aire acondicionado"
                value={maintNotes}
                onChange={(e) => setMaintNotes(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <Button type="button" variant="outline" size="sm" onClick={() => setMaintModalRoom(null)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={updatingId === maintModalRoom.id}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                Enviar a Mantenimiento
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
