'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Card, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { Input } from '../../../../components/ui/input';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { apiClient } from '../../../../lib/api-client';
import {
  RefreshCw,
  BedDouble,
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Layers,
  CalendarRange,
  ShieldAlert,
  Sparkles,
  Building,
} from 'lucide-react';

interface RoomTypeItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  base_capacity: number;
  max_capacity: number;
  base_price: number;
  default_amenities: string[];
  is_active: boolean;
  _count?: { rooms?: number };
}

interface RoomItem {
  id: string;
  room_number: string;
  floor: number;
  room_type_id: string;
  room_type?: { id: string; name: string; code: string; base_price: number };
  status: string;
  is_occupied: boolean;
  is_active: boolean;
}

interface SeasonItem {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  price_multiplier: number;
  is_active: boolean;
}

interface PolicyItem {
  id: string;
  name: string;
  description?: string | null;
  penalty_percentage: number;
  days_before_checkin: number;
  is_active: boolean;
}

interface NextRoomNumberSuggestion {
  floor: number;
  prefix: string;
  baseStart: number;
  nextStartNumber: number;
  nextRoomNumber: string;
  firstGapNumber: number | null;
  firstGapRoomNumber: string | null;
  existingCountOnFloor: number;
  existingNumbersOnFloor: string[];
  previewFrom: string;
  previewTo: string;
  collisionsInRange: string[];
}

type ActiveTab = 'types' | 'rooms' | 'seasons' | 'policies';

export default function AdminRoomsPage() {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('types');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [roomTypes, setRoomTypes] = useState<RoomTypeItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [seasons, setSeasons] = useState<SeasonItem[]>([]);
  const [policies, setPolicies] = useState<PolicyItem[]>([]);

  // Filters for physical rooms
  const [floorFilter, setFloorFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modal: RoomType Create/Edit
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<RoomTypeItem | null>(null);
  const [typeForm, setTypeForm] = useState({
    code: '',
    name: '',
    description: '',
    base_capacity: '2',
    max_capacity: '3',
    base_price: '180',
    amenitiesText: 'Wi-Fi, TV Cable, Aire Acondicionado, Agua Caliente',
    is_active: true,
  });

  // Modal: Room Create/Edit
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomForm, setRoomForm] = useState({
    room_number: '',
    floor: '1',
    room_type_id: '',
    status: 'CLEAN',
    is_active: true,
  });
  const [roomNumberTouched, setRoomNumberTouched] = useState(false);
  const [roomSuggestion, setRoomSuggestion] = useState<NextRoomNumberSuggestion | null>(null);
  const [loadingRoomSuggestion, setLoadingRoomSuggestion] = useState(false);
  const roomSuggestionSeqRef = useRef(0);

  // Modal: Bulk Room Generator
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    room_type_id: '',
    floor: '1',
    prefix: '',
    startNumber: '101',
    count: '10',
  });
  const [bulkStartTouched, setBulkStartTouched] = useState(false);
  const [bulkSuggestion, setBulkSuggestion] = useState<NextRoomNumberSuggestion | null>(null);
  const [loadingBulkSuggestion, setLoadingBulkSuggestion] = useState(false);
  const bulkSuggestionSeqRef = useRef(0);

  // Modal: Season Create/Edit
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [editingSeason, setEditingSeason] = useState<SeasonItem | null>(null);
  const [seasonForm, setSeasonForm] = useState({
    name: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    price_multiplier: '1.25',
    is_active: true,
  });

  // Modal: Cancellation Policy Create/Edit
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<PolicyItem | null>(null);
  const [policyForm, setPolicyForm] = useState({
    name: '',
    description: '',
    penalty_percentage: '50',
    days_before_checkin: '3',
    is_active: true,
  });

  const hotelName = activeHotel?.name || currentTenant.name;
  const currency = activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [typesRes, roomsRes, seasonsRes, policiesRes] = await Promise.all([
        apiClient.get<any[]>('/rooms/types').catch(() => []),
        apiClient.get<any[]>('/rooms').catch(() => []),
        apiClient.get<any[]>('/rooms/seasons').catch(() => []),
        apiClient.get<any[]>('/rooms/policies').catch(() => []),
      ]);

      setRoomTypes(
        Array.isArray(typesRes)
          ? typesRes.map((t: any) => ({
              id: t.id,
              code: t.code || '',
              name: t.name || '',
              description: t.description ?? null,
              base_capacity: Number(t.base_capacity ?? 2),
              max_capacity: Number(t.max_capacity ?? 2),
              base_price: Number(t.base_price ?? 0),
              default_amenities: Array.isArray(t.default_amenities) ? t.default_amenities : [],
              is_active: t.is_active !== false,
              _count: t._count,
            }))
          : [],
      );

      setRooms(
        Array.isArray(roomsRes)
          ? roomsRes.map((r: any) => ({
              id: r.id,
              room_number: r.room_number || r.number || '—',
              floor: Number(r.floor ?? 1),
              room_type_id: r.room_type_id || r.room_type?.id || '',
              room_type: r.room_type
                ? {
                    id: r.room_type.id,
                    name: r.room_type.name,
                    code: r.room_type.code,
                    base_price: Number(r.room_type.base_price ?? 0),
                  }
                : undefined,
              status: (r.status || 'CLEAN').toUpperCase(),
              is_occupied: Boolean(r.is_occupied),
              is_active: r.is_active !== false,
            }))
          : [],
      );

      setSeasons(
        Array.isArray(seasonsRes)
          ? seasonsRes.map((s: any) => ({
              id: s.id,
              name: s.name || '',
              start_date: String(s.start_date || '').slice(0, 10),
              end_date: String(s.end_date || '').slice(0, 10),
              price_multiplier: Number(s.price_multiplier ?? 1),
              is_active: s.is_active !== false,
            }))
          : [],
      );

      setPolicies(
        Array.isArray(policiesRes)
          ? policiesRes.map((p: any) => ({
              id: p.id,
              name: p.name || '',
              description: p.description ?? null,
              penalty_percentage: Number(p.penalty_percentage ?? 0),
              days_before_checkin: Number(p.days_before_checkin ?? 0),
              is_active: p.is_active !== false,
            }))
          : [],
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const uniqueFloors = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b),
    [rooms],
  );

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (floorFilter !== 'ALL' && String(r.floor) !== floorFilter) return false;
      if (typeFilter !== 'ALL' && r.room_type_id !== typeFilter) return false;
      if (statusFilter === 'OCCUPIED' && !r.is_occupied) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'OCCUPIED' && r.status !== statusFilter) return false;
      return true;
    });
  }, [rooms, floorFilter, typeFilter, statusFilter]);

  // --- RoomType Handlers ---
  const openCreateType = () => {
    setEditingType(null);
    setTypeForm({
      code: '',
      name: '',
      description: '',
      base_capacity: '2',
      max_capacity: '3',
      base_price: '180',
      amenitiesText: 'Wi-Fi, TV Cable, Aire Acondicionado, Agua Caliente',
      is_active: true,
    });
    setTypeModalOpen(true);
  };

  const openEditType = (t: RoomTypeItem) => {
    setEditingType(t);
    setTypeForm({
      code: t.code,
      name: t.name,
      description: t.description || '',
      base_capacity: String(t.base_capacity),
      max_capacity: String(t.max_capacity),
      base_price: String(t.base_price),
      amenitiesText: (t.default_amenities || []).join(', '),
      is_active: t.is_active,
    });
    setTypeModalOpen(true);
  };

  const handleSaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code: typeForm.code.trim().toUpperCase(),
        name: typeForm.name.trim(),
        description: typeForm.description.trim() || undefined,
        base_capacity: Number(typeForm.base_capacity) || 1,
        max_capacity: Number(typeForm.max_capacity) || 2,
        base_price: Number(typeForm.base_price) || 0,
        default_amenities: typeForm.amenitiesText
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        is_active: typeForm.is_active,
      };
      if (editingType) {
        await apiClient.patch(`/rooms/types/${encodeURIComponent(editingType.id)}`, payload);
        toast.success('Categoría actualizada', `${payload.name} guardada correctamente.`);
      } else {
        await apiClient.post('/rooms/types', payload);
        toast.success('Categoría creada', `${payload.name} agregada al catálogo de la sede.`);
      }
      setTypeModalOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error al guardar categoría', err?.message || 'Revisa los datos ingresados.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteType = async (t: RoomTypeItem) => {
    if (!window.confirm(`¿Eliminar la categoría "${t.name}" (${t.code})?`)) return;
    try {
      await apiClient.delete(`/rooms/types/${encodeURIComponent(t.id)}`);
      toast.success('Categoría eliminada', `${t.name} fue eliminada.`);
      await fetchAll();
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'Tiene habitaciones o reservas asociadas.');
    }
  };

  // --- Physical Room Handlers ---
  useEffect(() => {
    if (!bulkModalOpen) return;
    const rawFloor = bulkForm.floor.trim();
    if (rawFloor === '') return;
    const parsedFloor = Number(rawFloor);
    if (!Number.isInteger(parsedFloor) || parsedFloor < 0) return;

    const parsedCount = Number(bulkForm.count);
    const safeCount =
      Number.isInteger(parsedCount) && parsedCount >= 1 ? Math.min(parsedCount, 100) : 1;
    const trimmedPrefix = bulkForm.prefix.trim();

    const seq = ++bulkSuggestionSeqRef.current;
    setLoadingBulkSuggestion(true);

    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          floor: String(parsedFloor),
          count: String(safeCount),
        });
        if (trimmedPrefix) {
          params.set('prefix', trimmedPrefix);
        }
        const res = await apiClient.get<NextRoomNumberSuggestion>(
          `/rooms/next-number?${params.toString()}`,
        );
        if (seq !== bulkSuggestionSeqRef.current) return;
        setBulkSuggestion(res);
        if (!bulkStartTouched) {
          setBulkForm((prev) => ({
            ...prev,
            startNumber: String(res.nextStartNumber),
          }));
        }
      } catch {
        if (seq === bulkSuggestionSeqRef.current) {
          setBulkSuggestion(null);
        }
      } finally {
        if (seq === bulkSuggestionSeqRef.current) {
          setLoadingBulkSuggestion(false);
        }
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [bulkModalOpen, bulkForm.floor, bulkForm.prefix, bulkForm.count, bulkStartTouched]);

  useEffect(() => {
    if (!roomModalOpen || editingRoom) return;
    const rawFloor = roomForm.floor.trim();
    if (rawFloor === '') return;
    const parsedFloor = Number(rawFloor);
    if (!Number.isInteger(parsedFloor) || parsedFloor < 0) return;

    const seq = ++roomSuggestionSeqRef.current;
    setLoadingRoomSuggestion(true);

    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          floor: String(parsedFloor),
          count: '1',
        });
        const res = await apiClient.get<NextRoomNumberSuggestion>(
          `/rooms/next-number?${params.toString()}`,
        );
        if (seq !== roomSuggestionSeqRef.current) return;
        setRoomSuggestion(res);
        if (!roomNumberTouched) {
          setRoomForm((prev) => ({
            ...prev,
            room_number: res.nextRoomNumber,
          }));
        }
      } catch {
        if (seq === roomSuggestionSeqRef.current) {
          setRoomSuggestion(null);
        }
      } finally {
        if (seq === roomSuggestionSeqRef.current) {
          setLoadingRoomSuggestion(false);
        }
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [roomModalOpen, editingRoom, roomForm.floor, roomNumberTouched]);

  const manualBulkCollisions = useMemo(() => {
    const prefix = bulkForm.prefix.trim();
    const rawStart = bulkForm.startNumber.trim();
    if (rawStart === '') return [] as string[];
    const startNum = Number(rawStart);
    const countNum = Number(bulkForm.count);
    if (!Number.isInteger(startNum) || startNum < 0 || !Number.isInteger(countNum) || countNum < 1) {
      return [] as string[];
    }
    const existingSet = new Set(rooms.map((r) => r.room_number));
    const capped = Math.min(countNum, 100);
    const hits: string[] = [];
    for (let i = 0; i < capped; i++) {
      const candidate = `${prefix}${startNum + i}`;
      if (existingSet.has(candidate)) hits.push(candidate);
    }
    return hits;
  }, [rooms, bulkForm.prefix, bulkForm.startNumber, bulkForm.count]);

  const manualSingleRoomCollision = useMemo(() => {
    if (editingRoom) return false;
    const num = roomForm.room_number.trim();
    if (!num) return false;
    return rooms.some((r) => r.room_number === num);
  }, [rooms, editingRoom, roomForm.room_number]);

  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomNumberTouched(false);
    setRoomSuggestion(null);
    setRoomForm({
      room_number: '',
      floor: '1',
      room_type_id: roomTypes[0]?.id || '',
      status: 'CLEAN',
      is_active: true,
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (r: RoomItem) => {
    setEditingRoom(r);
    setRoomNumberTouched(true);
    setRoomSuggestion(null);
    setRoomForm({
      room_number: r.room_number,
      floor: String(r.floor),
      room_type_id: r.room_type_id,
      status: r.status,
      is_active: r.is_active,
    });
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.room_type_id) {
      toast.error('Falta categoría', 'Crea primero una categoría de habitación.');
      return;
    }
    const parsedFloor = Number(roomForm.floor);
    const safeFloor = Number.isInteger(parsedFloor) && parsedFloor >= 0 ? parsedFloor : 1;
    const validStatuses = ['CLEAN', 'DIRTY', 'INSPECTED', 'MAINTENANCE'] as const;
    const safeStatus = validStatuses.includes(roomForm.status as any) ? roomForm.status : 'CLEAN';
    setSaving(true);
    try {
      const payload = {
        room_number: roomForm.room_number.trim(),
        floor: safeFloor,
        room_type_id: roomForm.room_type_id,
        status: safeStatus,
        is_active: Boolean(roomForm.is_active),
      };
      if (editingRoom) {
        await apiClient.patch(`/rooms/${encodeURIComponent(editingRoom.id)}`, payload);
        toast.success('Habitación actualizada', `Habitación ${payload.room_number} actualizada.`);
      } else {
        await apiClient.post('/rooms', payload);
        toast.success('Habitación creada', `Habitación ${payload.room_number} agregada al inventario.`);
      }
      setRoomModalOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error al guardar habitación', err?.message || 'Número de habitación duplicado o inválido.');
    } finally {
      setSaving(false);
    }
  };

  const openBulkModal = () => {
    setBulkStartTouched(false);
    setBulkSuggestion(null);
    setBulkForm({
      room_type_id: roomTypes[0]?.id || '',
      floor: '1',
      prefix: '',
      startNumber: '101',
      count: '10',
    });
    setBulkModalOpen(true);
  };

  const handleBulkCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkForm.room_type_id) {
      toast.error('Falta categoría', 'Selecciona una categoría para generar el lote.');
      return;
    }
    const parsedFloor = Number(bulkForm.floor);
    const safeFloor = Number.isInteger(parsedFloor) && parsedFloor >= 0 ? parsedFloor : 1;
    const parsedStart = Number(bulkForm.startNumber);
    const safeStart = Number.isInteger(parsedStart) && parsedStart >= 0 ? parsedStart : 101;
    setSaving(true);
    try {
      const res = await apiClient.post<any>('/rooms/bulk', {
        room_type_id: bulkForm.room_type_id,
        floor: safeFloor,
        prefix: bulkForm.prefix.trim() || undefined,
        startNumber: safeStart,
        count: Math.min(100, Math.max(1, Number(bulkForm.count) || 1)),
      });
      const created = res?.created ?? 0;
      const skipped = res?.skipped ?? 0;
      toast.success(
        'Lote generado',
        `Se crearon ${created} habitaciones${skipped > 0 ? ` (${skipped} omitidas por duplicado)` : ''}.`,
      );
      setBulkModalOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error en generación por lote', err?.message || 'No se pudo generar el lote.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRoomStatus = async (r: RoomItem, status: string) => {
    try {
      await apiClient.patch(`/rooms/${encodeURIComponent(r.id)}`, { status });
      toast.success('Estado actualizado', `Hab. ${r.room_number} marcada como ${status}.`);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error', err?.message || 'No se pudo cambiar el estado.');
    }
  };

  const handleDeleteRoom = async (r: RoomItem) => {
    if (!window.confirm(`¿Eliminar la habitación física ${r.room_number}?`)) return;
    try {
      await apiClient.delete(`/rooms/${encodeURIComponent(r.id)}`);
      toast.success('Habitación eliminada', `Hab. ${r.room_number} eliminada del inventario.`);
      await fetchAll();
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'La habitación está ocupada o tiene reservas.');
    }
  };

  // --- Season Handlers ---
  const openCreateSeason = () => {
    setEditingSeason(null);
    setSeasonForm({
      name: '',
      start_date: new Date().toISOString().slice(0, 10),
      end_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      price_multiplier: '1.25',
      is_active: true,
    });
    setSeasonModalOpen(true);
  };

  const openEditSeason = (s: SeasonItem) => {
    setEditingSeason(s);
    setSeasonForm({
      name: s.name,
      start_date: s.start_date,
      end_date: s.end_date,
      price_multiplier: String(s.price_multiplier),
      is_active: s.is_active,
    });
    setSeasonModalOpen(true);
  };

  const handleSaveSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: seasonForm.name.trim(),
        start_date: seasonForm.start_date,
        end_date: seasonForm.end_date,
        price_multiplier: Number(seasonForm.price_multiplier) || 1,
        is_active: seasonForm.is_active,
      };
      if (editingSeason) {
        await apiClient.patch(`/rooms/seasons/${encodeURIComponent(editingSeason.id)}`, payload);
        toast.success('Temporada actualizada', `${payload.name} guardada.`);
      } else {
        await apiClient.post('/rooms/seasons', payload);
        toast.success('Temporada creada', `${payload.name} activada.`);
      }
      setSeasonModalOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error al guardar temporada', err?.message || 'Revisa fechas y multiplicador.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSeason = async (s: SeasonItem) => {
    if (!window.confirm(`¿Eliminar la temporada "${s.name}"?`)) return;
    try {
      await apiClient.delete(`/rooms/seasons/${encodeURIComponent(s.id)}`);
      toast.success('Temporada eliminada', `${s.name} eliminada.`);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error', err?.message || 'No se pudo eliminar la temporada.');
    }
  };

  // --- Policy Handlers ---
  const openCreatePolicy = () => {
    setEditingPolicy(null);
    setPolicyForm({
      name: '',
      description: '',
      penalty_percentage: '50',
      days_before_checkin: '3',
      is_active: true,
    });
    setPolicyModalOpen(true);
  };

  const openEditPolicy = (p: PolicyItem) => {
    setEditingPolicy(p);
    setPolicyForm({
      name: p.name,
      description: p.description || '',
      penalty_percentage: String(p.penalty_percentage),
      days_before_checkin: String(p.days_before_checkin),
      is_active: p.is_active,
    });
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: policyForm.name.trim(),
        description: policyForm.description.trim() || undefined,
        penalty_percentage: Number(policyForm.penalty_percentage) || 0,
        days_before_checkin: Number(policyForm.days_before_checkin) || 0,
        is_active: policyForm.is_active,
      };
      if (editingPolicy) {
        await apiClient.patch(`/rooms/policies/${encodeURIComponent(editingPolicy.id)}`, payload);
        toast.success('Política actualizada', `${payload.name} guardada.`);
      } else {
        await apiClient.post('/rooms/policies', payload);
        toast.success('Política creada', `${payload.name} agregada.`);
      }
      setPolicyModalOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error al guardar política', err?.message || 'Revisa los datos ingresados.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePolicy = async (p: PolicyItem) => {
    if (!window.confirm(`¿Eliminar la política "${p.name}"?`)) return;
    try {
      await apiClient.delete(`/rooms/policies/${encodeURIComponent(p.id)}`);
      toast.success('Política eliminada', `${p.name} eliminada.`);
      await fetchAll();
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'La política está asociada a reservas.');
    }
  };

  const tabs: Array<{ id: ActiveTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'types', label: 'Categorías y Tarifas', count: roomTypes.length, icon: Layers },
    { id: 'rooms', label: 'Habitaciones Físicas', count: rooms.length, icon: BedDouble },
    { id: 'seasons', label: 'Temporadas', count: seasons.length, icon: CalendarRange },
    { id: 'policies', label: 'Políticas de Cancelación', count: policies.length, icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Habitaciones, Tarifas & Reglas Comerciales
            </h1>
            <Badge variant="gold">Inventario</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Configuración integral de categorías, unidades físicas, temporadas y políticas para{' '}
            <strong className="text-foreground">{hotelName}</strong> ({currency})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchAll()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground hover:border-amber-500/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                  active ? 'bg-slate-950/15 text-slate-950' : 'bg-muted text-foreground'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Cargando inventario y reglas de la sede...</span>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* TAB 1: ROOM TYPES */}
          {activeTab === 'types' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Define las categorías comerciales (ej. Estándar, Matrimonial, Suite Ejecutiva) y sus tarifas base por noche.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreateType}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva Categoría</span>
                </Button>
              </div>

              {roomTypes.length === 0 ? (
                <Card className="border border-dashed border-border bg-card rounded-2xl">
                  <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
                    <Layers className="w-8 h-8 mx-auto text-amber-500" />
                    <h3 className="text-sm font-bold text-foreground">Sin categorías de habitación registradas</h3>
                    <p className="text-xs text-muted-foreground">
                      Crea tu primera categoría con tarifa base y capacidad para luego registrar tus habitaciones físicas.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={openCreateType}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Crear Primera Categoría</span>
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {roomTypes.map((t) => {
                    const unitsCount =
                      t._count?.rooms ?? rooms.filter((r) => r.room_type_id === t.id).length;
                    return (
                      <Card key={t.id} className="border-border bg-card hover:border-amber-500/40 transition-colors">
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <Badge variant="gold" className="font-mono text-[10px]">
                                  {t.code}
                                </Badge>
                                {!t.is_active && (
                                  <Badge variant="outline" className="text-[10px]">
                                    Inactiva
                                  </Badge>
                                )}
                              </div>
                              <h3 className="text-base font-extrabold text-foreground mt-1.5">{t.name}</h3>
                            </div>
                            <div className="text-right">
                              <span className="text-lg font-black font-mono text-amber-600 dark:text-amber-400">
                                {currency} {t.base_price.toFixed(2)}
                              </span>
                              <span className="block text-[10px] text-muted-foreground">por noche</span>
                            </div>
                          </div>

                          {t.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>
                          )}

                          <div className="flex items-center justify-between text-xs pt-1 border-t border-border/60">
                            <span className="text-muted-foreground">
                              Capacidad: <strong className="text-foreground">{t.base_capacity}–{t.max_capacity}</strong> pers.
                            </span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {unitsCount} hab(s). físicas
                            </Badge>
                          </div>

                          {t.default_amenities.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {t.default_amenities.slice(0, 5).map((am, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded-md bg-muted text-[10px] text-muted-foreground"
                                >
                                  {am}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/60">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEditType(t)}
                              className="h-7 px-2.5 text-[11px] gap-1"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Editar</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleDeleteType(t)}
                              className="h-7 px-2.5 text-[11px] gap-1 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Eliminar</span>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PHYSICAL ROOMS */}
          {activeTab === 'rooms' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={floorFilter}
                    onChange={(e) => setFloorFilter(e.target.value)}
                    className="h-9 rounded-lg border border-input bg-background text-foreground px-3 text-xs"
                  >
                    <option value="ALL">Todos los pisos</option>
                    {uniqueFloors.map((fl) => (
                      <option key={fl} value={String(fl)}>
                        Piso {fl}
                      </option>
                    ))}
                  </select>

                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="h-9 rounded-lg border border-input bg-background text-foreground px-3 text-xs"
                  >
                    <option value="ALL">Todas las categorías</option>
                    {roomTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code})
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-9 rounded-lg border border-input bg-background text-foreground px-3 text-xs"
                  >
                    <option value="ALL">Todos los estados</option>
                    <option value="CLEAN">CLEAN (Limpia)</option>
                    <option value="DIRTY">DIRTY (Sucia)</option>
                    <option value="INSPECTED">INSPECTED (Inspeccionada)</option>
                    <option value="MAINTENANCE">MAINTENANCE (Mant.)</option>
                    <option value="OCCUPIED">Ocupadas</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={openBulkModal}
                    disabled={roomTypes.length === 0}
                    className="h-9 text-xs gap-1.5 font-semibold"
                  >
                    <Building className="w-3.5 h-3.5 text-amber-500" />
                    <span>+ Generar por Piso (Lote)</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={openCreateRoom}
                    disabled={roomTypes.length === 0}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Nueva Habitación</span>
                  </Button>
                </div>
              </div>

              {roomTypes.length === 0 ? (
                <Card className="border border-dashed border-amber-500/40 bg-amber-500/5 rounded-2xl">
                  <CardContent className="p-8 text-center space-y-2">
                    <p className="text-sm font-bold text-foreground">Crea al menos una categoría primero</p>
                    <p className="text-xs text-muted-foreground">
                      Para crear habitaciones físicas o generar pisos en lote, registra primero una categoría en la pestaña 1.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setActiveTab('types')}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs mt-1"
                    >
                      Ir a Categorías y Tarifas
                    </Button>
                  </CardContent>
                </Card>
              ) : filteredRooms.length === 0 ? (
                <Card className="border border-dashed border-border bg-card rounded-2xl">
                  <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
                    <BedDouble className="w-8 h-8 mx-auto text-muted-foreground" />
                    <p className="text-sm font-bold text-foreground">No hay habitaciones físicas para este filtro</p>
                    <p className="text-xs text-muted-foreground">
                      Agrega habitaciones individualmente o genera un piso completo (ej. 101..110) en segundos.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border bg-card overflow-hidden">
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                        <tr>
                          <th className="p-3.5">Habitación</th>
                          <th className="p-3.5">Piso</th>
                          <th className="p-3.5">Categoría</th>
                          <th className="p-3.5 text-right">Tarifa Base</th>
                          <th className="p-3.5">Ocupación</th>
                          <th className="p-3.5">Estado Sanitario</th>
                          <th className="p-3.5 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {filteredRooms.map((r) => (
                          <tr key={r.id} className="hover:bg-muted/20">
                            <td className="p-3.5 font-mono font-extrabold text-foreground">Hab. {r.room_number}</td>
                            <td className="p-3.5 text-muted-foreground">Piso {r.floor}</td>
                            <td className="p-3.5 font-semibold text-foreground">
                              {r.room_type?.name || '—'}
                              {r.room_type?.code && (
                                <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
                                  ({r.room_type.code})
                                </span>
                              )}
                            </td>
                            <td className="p-3.5 text-right font-mono font-bold text-foreground">
                              {currency} {Number(r.room_type?.base_price ?? 0).toFixed(2)}
                            </td>
                            <td className="p-3.5">
                              <Badge variant={r.is_occupied ? 'warning' : 'success'} className="text-[10px]">
                                {r.is_occupied ? 'OCUPADA' : 'DISPONIBLE'}
                              </Badge>
                            </td>
                            <td className="p-3.5">
                              <select
                                value={r.status}
                                onChange={(e) => void handleQuickRoomStatus(r, e.target.value)}
                                className="h-7 rounded-md border border-input bg-background text-foreground px-2 text-[11px] font-semibold"
                              >
                                <option value="CLEAN">CLEAN</option>
                                <option value="DIRTY">DIRTY</option>
                                <option value="INSPECTED">INSPECTED</option>
                                <option value="MAINTENANCE">MAINTENANCE</option>
                              </select>
                            </td>
                            <td className="p-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditRoom(r)}
                                  className="h-7 px-2 text-[11px]"
                                  title="Editar habitación"
                                >
                                  <Pencil className="w-3 h-3" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleDeleteRoom(r)}
                                  className="h-7 px-2 text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                                  title="Eliminar habitación"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* TAB 3: SEASONS */}
          {activeTab === 'seasons' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Aplica multiplicadores tarifarios automáticos por temporadas altas, feriados o eventos (ej. 1.30x).
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreateSeason}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva Temporada</span>
                </Button>
              </div>

              {seasons.length === 0 ? (
                <Card className="border border-dashed border-border bg-card rounded-2xl">
                  <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
                    <CalendarRange className="w-8 h-8 mx-auto text-amber-500" />
                    <h3 className="text-sm font-bold text-foreground">Sin temporadas configuradas</h3>
                    <p className="text-xs text-muted-foreground">
                      Las tarifas base se aplican 1.00x hasta que registres temporadas especiales.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={openCreateSeason}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Crear Temporada</span>
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border bg-card overflow-hidden">
                  <CardContent className="p-0 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                        <tr>
                          <th className="p-3.5">Nombre de Temporada</th>
                          <th className="p-3.5">Vigencia</th>
                          <th className="p-3.5 text-right">Multiplicador</th>
                          <th className="p-3.5">Estado</th>
                          <th className="p-3.5 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {seasons.map((s) => (
                          <tr key={s.id} className="hover:bg-muted/20">
                            <td className="p-3.5 font-bold text-foreground">{s.name}</td>
                            <td className="p-3.5 font-mono text-muted-foreground">
                              {s.start_date} → {s.end_date}
                            </td>
                            <td className="p-3.5 text-right font-mono font-extrabold text-amber-600 dark:text-amber-400">
                              {s.price_multiplier.toFixed(2)}x
                            </td>
                            <td className="p-3.5">
                              <Badge variant={s.is_active ? 'success' : 'outline'} className="text-[10px]">
                                {s.is_active ? 'Activa' : 'Inactiva'}
                              </Badge>
                            </td>
                            <td className="p-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditSeason(s)}
                                  className="h-7 px-2 text-[11px]"
                                >
                                  <Pencil className="w-3 h-3" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleDeleteSeason(s)}
                                  className="h-7 px-2 text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* TAB 4: CANCELLATION POLICIES */}
          {activeTab === 'policies' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Define políticas flexibles, moderadas o no reembolsables con porcentaje de penalidad y días previos al check-in.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreatePolicy}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva Política</span>
                </Button>
              </div>

              {policies.length === 0 ? (
                <Card className="border border-dashed border-border bg-card rounded-2xl">
                  <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
                    <ShieldAlert className="w-8 h-8 mx-auto text-amber-500" />
                    <h3 className="text-sm font-bold text-foreground">Sin políticas de cancelación configuradas</h3>
                    <p className="text-xs text-muted-foreground">
                      Registra las reglas de penalidad aplicables a reservas directas y canales OTA.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={openCreatePolicy}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Crear Política</span>
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {policies.map((p) => (
                    <Card key={p.id} className="border-border bg-card">
                      <CardContent className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-extrabold text-foreground">{p.name}</h3>
                            <p className="text-xs text-muted-foreground mt-1">
                              {p.description || 'Sin descripción adicional.'}
                            </p>
                          </div>
                          <Badge variant={p.is_active ? 'success' : 'outline'} className="text-[10px]">
                            {p.is_active ? 'Activa' : 'Inactiva'}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60 text-xs">
                          <div className="p-2.5 rounded-lg bg-muted/40">
                            <span className="text-[10px] text-muted-foreground block">Penalidad</span>
                            <span className="font-mono font-extrabold text-foreground">
                              {p.penalty_percentage}%
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-muted/40">
                            <span className="text-[10px] text-muted-foreground block">Anticipación</span>
                            <span className="font-mono font-extrabold text-foreground">
                              {p.days_before_checkin} día(s)
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/60">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditPolicy(p)}
                            className="h-7 px-2.5 text-[11px] gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Editar</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleDeletePolicy(p)}
                            className="h-7 px-2.5 text-[11px] gap-1 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Eliminar</span>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* MODAL: RoomType Create/Edit */}
      <Modal
        isOpen={typeModalOpen}
        onClose={() => setTypeModalOpen(false)}
        title={editingType ? `Editar Categoría · ${editingType.code}` : 'Nueva Categoría de Habitación'}
        description="Define código, nombre comercial, capacidad, tarifa base y amenidades incluidas."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveType} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Código *</label>
              <Input
                required
                placeholder="STD / MAT / STE"
                value={typeForm.code}
                onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value.toUpperCase() })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-muted-foreground block mb-1">Nombre Comercial *</label>
              <Input
                required
                placeholder="ej. Habitación Matrimonial Deluxe"
                value={typeForm.name}
                onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Descripción</label>
            <Input
              placeholder="Vista panorámica, cama King Size, escritorio ejecutivo..."
              value={typeForm.description}
              onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })}
              className="h-9 text-xs"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Cap. Base</label>
              <Input
                type="number"
                min={1}
                value={typeForm.base_capacity}
                onChange={(e) => setTypeForm({ ...typeForm, base_capacity: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Cap. Máxima</label>
              <Input
                type="number"
                min={1}
                value={typeForm.max_capacity}
                onChange={(e) => setTypeForm({ ...typeForm, max_capacity: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Tarifa Base ({currency}) *</label>
              <Input
                type="number"
                min={0}
                step="0.01"
                required
                value={typeForm.base_price}
                onChange={(e) => setTypeForm({ ...typeForm, base_price: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Amenidades (separadas por coma)
            </label>
            <Input
              placeholder="Wi-Fi, TV Smart, Minibar, Aire Acondicionado"
              value={typeForm.amenitiesText}
              onChange={(e) => setTypeForm({ ...typeForm, amenitiesText: e.target.value })}
              className="h-9 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={typeForm.is_active}
              onChange={(e) => setTypeForm({ ...typeForm, is_active: e.target.checked })}
              className="rounded border-input"
            />
            <span>Categoría activa para ventas y reservas</span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setTypeModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {saving ? 'Guardando...' : editingType ? 'Guardar Cambios' : 'Crear Categoría'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Single Room Create/Edit */}
      <Modal
        isOpen={roomModalOpen}
        onClose={() => setRoomModalOpen(false)}
        title={editingRoom ? `Editar Habitación ${editingRoom.room_number}` : 'Nueva Habitación Física'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Número *</label>
              <Input
                required
                placeholder="ej. 101"
                value={roomForm.room_number}
                onChange={(e) => {
                  setRoomNumberTouched(true);
                  setRoomForm({ ...roomForm, room_number: e.target.value });
                }}
                className="h-9 text-xs font-mono"
              />
              {!editingRoom && (
                <div className="mt-1 text-[10px] leading-tight space-y-0.5">
                  {loadingRoomSuggestion ? (
                    <span className="text-muted-foreground inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Consultando BD del piso…
                    </span>
                  ) : manualSingleRoomCollision ? (
                    <span className="text-amber-600 dark:text-amber-400 font-medium block">
                      El número {roomForm.room_number.trim()} ya existe en esta sede.
                    </span>
                  ) : roomSuggestion ? (
                    <div className="text-muted-foreground flex flex-wrap items-center gap-1.5">
                      <span>
                        Sugerido BD (piso {roomSuggestion.floor}):{' '}
                        <strong className="font-mono text-foreground">{roomSuggestion.nextRoomNumber}</strong>
                      </span>
                      {roomSuggestion.firstGapRoomNumber && (
                        <button
                          type="button"
                          onClick={() => {
                            setRoomNumberTouched(true);
                            setRoomForm((prev) => ({
                              ...prev,
                              room_number: roomSuggestion.firstGapRoomNumber!,
                            }));
                          }}
                          className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono hover:bg-amber-500/25 transition-colors"
                        >
                          Hueco: {roomSuggestion.firstGapRoomNumber}
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Piso *</label>
              <Input
                type="number"
                min={0}
                required
                value={roomForm.floor}
                onChange={(e) => {
                  if (!editingRoom) {
                    setRoomNumberTouched(false);
                  }
                  setRoomForm({ ...roomForm, floor: e.target.value });
                }}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Categoría *</label>
            <select
              required
              value={roomForm.room_type_id}
              onChange={(e) => setRoomForm({ ...roomForm, room_type_id: e.target.value })}
              className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
            >
              <option value="">Selecciona categoría...</option>
              {roomTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code}) — {currency} {t.base_price.toFixed(2)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Estado Sanitario</label>
            <select
              value={roomForm.status}
              onChange={(e) => setRoomForm({ ...roomForm, status: e.target.value })}
              className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
            >
              <option value="CLEAN">CLEAN (Limpia)</option>
              <option value="DIRTY">DIRTY (Sucia)</option>
              <option value="INSPECTED">INSPECTED (Inspeccionada)</option>
              <option value="MAINTENANCE">MAINTENANCE (Mantenimiento)</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setRoomModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {saving ? 'Guardando...' : editingRoom ? 'Guardar Cambios' : 'Crear Habitación'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Bulk Room Generator */}
      <Modal
        isOpen={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        title="Generar Habitaciones por Piso (Lote)"
        description="Crea habitaciones consecutivas automáticamente (ej. 101..110) omitiendo números existentes."
        maxWidth="md"
      >
        <form onSubmit={handleBulkCreate} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Categoría *</label>
            <select
              required
              value={bulkForm.room_type_id}
              onChange={(e) => setBulkForm({ ...bulkForm, room_type_id: e.target.value })}
              className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
            >
              <option value="">Selecciona categoría...</option>
              {roomTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Piso *</label>
              <Input
                type="number"
                min={0}
                required
                value={bulkForm.floor}
                onChange={(e) => {
                  setBulkStartTouched(false);
                  setBulkForm({ ...bulkForm, floor: e.target.value });
                }}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Prefijo (opcional)</label>
              <Input
                placeholder="ej. A- o vacío"
                value={bulkForm.prefix}
                onChange={(e) => {
                  setBulkStartTouched(false);
                  setBulkForm({ ...bulkForm, prefix: e.target.value });
                }}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Número Inicial *</label>
              <Input
                type="number"
                min={0}
                required
                value={bulkForm.startNumber}
                onChange={(e) => {
                  setBulkStartTouched(true);
                  setBulkForm({ ...bulkForm, startNumber: e.target.value });
                }}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Cantidad (1..100) *</label>
              <Input
                type="number"
                min={1}
                max={100}
                required
                value={bulkForm.count}
                onChange={(e) => setBulkForm({ ...bulkForm, count: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border/60 text-[11px] text-muted-foreground space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {loadingBulkSuggestion ? (
                  <Loader2 className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
                ) : (
                  <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <span>
                  Vista previa:{' '}
                  <strong className="font-mono text-foreground">
                    {(() => {
                      const raw = bulkForm.startNumber.trim();
                      const parsedStart = raw === '' ? NaN : Number(raw);
                      const validStart =
                        Number.isInteger(parsedStart) && parsedStart >= 0
                          ? parsedStart
                          : (bulkSuggestion?.nextStartNumber ?? 101);
                      const safeCount = Math.max(1, Math.min(100, Number(bulkForm.count) || 1));
                      const pfx = bulkForm.prefix.trim();
                      return `${pfx}${validStart} .. ${pfx}${validStart + safeCount - 1}`;
                    })()}
                  </strong>
                </span>
              </div>
              {bulkStartTouched &&
                bulkSuggestion &&
                String(bulkSuggestion.nextStartNumber) !== bulkForm.startNumber.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkStartTouched(false);
                      setBulkForm((prev) => ({
                        ...prev,
                        startNumber: String(bulkSuggestion.nextStartNumber),
                      }));
                    }}
                    className="text-[10px] font-medium px-2 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors"
                  >
                    Usar sugerido ({bulkSuggestion.nextRoomNumber})
                  </button>
                )}
            </div>

            {bulkSuggestion && (
              <div className="pl-6 text-[10px] flex flex-wrap items-center gap-1.5">
                <span>
                  {bulkSuggestion.existingCountOnFloor === 0
                    ? `Piso ${bulkSuggestion.floor} libre en BD (0 habitaciones).`
                    : `Piso ${bulkSuggestion.floor} en BD: ${bulkSuggestion.existingCountOnFloor} registrada(s) (${bulkSuggestion.existingNumbersOnFloor.slice(0, 6).join(', ')}${bulkSuggestion.existingNumbersOnFloor.length > 6 ? '…' : ''}).`}
                </span>
                {bulkSuggestion.firstGapNumber !== null && bulkSuggestion.firstGapRoomNumber && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkStartTouched(true);
                      setBulkForm((prev) => ({
                        ...prev,
                        startNumber: String(bulkSuggestion.firstGapNumber),
                      }));
                    }}
                    className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono hover:bg-amber-500/25 transition-colors"
                  >
                    Hueco libre: {bulkSuggestion.firstGapRoomNumber} (usar)
                  </button>
                )}
              </div>
            )}

            {manualBulkCollisions.length > 0 && (
              <div className="pl-6 text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                Colisión en rango ({manualBulkCollisions.slice(0, 6).join(', ')}
                {manualBulkCollisions.length > 6 ? '…' : ''}): se omitirán automáticamente al generar.
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setBulkModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {saving ? 'Generando...' : 'Generar Lote'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Season Create/Edit */}
      <Modal
        isOpen={seasonModalOpen}
        onClose={() => setSeasonModalOpen(false)}
        title={editingSeason ? `Editar Temporada · ${editingSeason.name}` : 'Nueva Temporada Tarifaria'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveSeason} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Nombre *</label>
            <Input
              required
              placeholder="ej. Temporada Alta Fiestas Patrias"
              value={seasonForm.name}
              onChange={(e) => setSeasonForm({ ...seasonForm, name: e.target.value })}
              className="h-9 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Fecha Inicio *</label>
              <Input
                type="date"
                required
                value={seasonForm.start_date}
                onChange={(e) => setSeasonForm({ ...seasonForm, start_date: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Fecha Fin *</label>
              <Input
                type="date"
                required
                value={seasonForm.end_date}
                onChange={(e) => setSeasonForm({ ...seasonForm, end_date: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Multiplicador de Tarifa (ej. 1.25 = +25%, 0.85 = -15%) *
            </label>
            <Input
              type="number"
              min={0.1}
              max={10}
              step="0.05"
              required
              value={seasonForm.price_multiplier}
              onChange={(e) => setSeasonForm({ ...seasonForm, price_multiplier: e.target.value })}
              className="h-9 text-xs font-mono"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={seasonForm.is_active}
              onChange={(e) => setSeasonForm({ ...seasonForm, is_active: e.target.checked })}
            />
            <span>Temporada activa</span>
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setSeasonModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {saving ? 'Guardando...' : editingSeason ? 'Guardar Cambios' : 'Crear Temporada'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Cancellation Policy Create/Edit */}
      <Modal
        isOpen={policyModalOpen}
        onClose={() => setPolicyModalOpen(false)}
        title={editingPolicy ? `Editar Política · ${editingPolicy.name}` : 'Nueva Política de Cancelación'}
        maxWidth="md"
      >
        <form onSubmit={handleSavePolicy} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Nombre *</label>
            <Input
              required
              placeholder="ej. Flexible 48h / No Reembolsable"
              value={policyForm.name}
              onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })}
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Descripción</label>
            <Input
              placeholder="Cancelación gratuita hasta 48h antes del check-in..."
              value={policyForm.description}
              onChange={(e) => setPolicyForm({ ...policyForm, description: e.target.value })}
              className="h-9 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Penalidad (%) *</label>
              <Input
                type="number"
                min={0}
                max={100}
                required
                value={policyForm.penalty_percentage}
                onChange={(e) => setPolicyForm({ ...policyForm, penalty_percentage: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Días antes Check-In *</label>
              <Input
                type="number"
                min={0}
                required
                value={policyForm.days_before_checkin}
                onChange={(e) => setPolicyForm({ ...policyForm, days_before_checkin: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={policyForm.is_active}
              onChange={(e) => setPolicyForm({ ...policyForm, is_active: e.target.checked })}
            />
            <span>Política activa</span>
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setPolicyModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {saving ? 'Guardando...' : editingPolicy ? 'Guardar Cambios' : 'Crear Política'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
