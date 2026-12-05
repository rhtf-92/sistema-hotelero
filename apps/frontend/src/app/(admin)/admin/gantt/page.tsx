'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { apiClient } from '../../../../lib/api-client';
import { CreateReservationModal } from '../../../../components/modals/create-reservation-modal';
import { CancelBookingModal } from '../../../../components/modals/cancel-booking-modal';
import {
  ChevronLeft,
  ChevronRight,
  BedDouble,
  User,
  Calendar,
  Receipt,
  RefreshCw,
  Loader2,
  ShieldCheck,
  Sparkles,
  Plus,
  CheckCircle2,
  LogIn,
  LogOut,
  XCircle,
} from 'lucide-react';

interface GanttBookingItem {
  id: string;
  code: string;
  guestName: string;
  docNumber: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  totalAmount: number;
  balance: number;
  folioId: string | null;
}

function formatGuestName(guest: any, fallback = 'Huésped'): string {
  if (!guest) return fallback;
  const company = String(guest.company_name || guest.companyName || '').trim();
  const docType = String(guest.document_type || guest.documentType || '').toUpperCase();
  if (docType === 'RUC' && company) {
    return company;
  }
  const first = String(guest.first_name || guest.firstName || '').trim();
  const last = String(guest.last_name || guest.lastName || '').trim();
  if (!last || last === '-' || last.toLowerCase() === first.toLowerCase()) {
    return first || fallback;
  }
  return `${first} ${last}`.trim() || fallback;
}

interface GanttRoomRow {
  id: string;
  number: string;
  floor: number;
  type: string;
  roomTypeId: string;
  status: string;
  bookings: GanttBookingItem[];
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function bookingColorClasses(status: string): string {
  const st = status.toUpperCase();
  if (st === 'CHECKED_IN') {
    return 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/30';
  }
  if (st === 'CONFIRMED') {
    return 'bg-amber-500/20 border-amber-500/50 text-amber-700 dark:text-amber-300 hover:bg-amber-500/30';
  }
  if (st === 'PENDING') {
    return 'bg-sky-500/20 border-sky-500/50 text-sky-700 dark:text-sky-300 hover:bg-sky-500/30';
  }
  if (st === 'CHECKED_OUT') {
    return 'bg-muted border-border text-muted-foreground hover:bg-muted/80';
  }
  return 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300';
}

const WAIVE_PENALTY_ROLES = new Set([
  'GERENTE',
  'SUBGERENTE',
  'COMPANY_SUPERADMIN',
  'COMPANY_ADMIN',
  'SUPERADMIN',
  'GLOBAL_ADMIN',
]);

export default function GanttMatrixPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();
  const { user, basePath } = useActiveSession();

  const canWaivePenalty = Boolean(user?.role && WAIVE_PENALTY_ROLES.has(user.role.toUpperCase()));

  const [startDate, setStartDate] = useState<Date>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const [rooms, setRooms] = useState<GanttRoomRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBooking, setSelectedBooking] = useState<GanttBookingItem | null>(null);
  const [cancelBooking, setCancelBooking] = useState<GanttBookingItem | null>(null);
  const [acting, setActing] = useState(false);

  // Create reservation modal pre-fill
  const [createOpen, setCreateOpen] = useState(false);
  const [prefillRoomId, setPrefillRoomId] = useState<string | undefined>(undefined);
  const [prefillRoomTypeId, setPrefillRoomTypeId] = useState<string | undefined>(undefined);
  const [prefillCheckIn, setPrefillCheckIn] = useState<string | undefined>(undefined);

  const daysWindow = 14;
  const dates = useMemo(
    () => Array.from({ length: daysWindow }, (_, i) => addDays(startDate, i)),
    [startDate],
  );

  const fetchGantt = useCallback(async () => {
    setLoading(true);
    try {
      const from = toIsoDate(startDate);
      const to = toIsoDate(addDays(startDate, daysWindow));
      const [ganttRes, roomsRes] = await Promise.all([
        apiClient.get<any>(`/bookings/gantt?startDate=${from}&endDate=${to}`).catch(() => null),
        apiClient.get<any[]>('/rooms').catch(() => []),
      ]);

      const rawRooms: any[] = Array.isArray(ganttRes?.rooms)
        ? ganttRes.rooms
        : Array.isArray(ganttRes)
        ? ganttRes
        : Array.isArray(roomsRes)
        ? roomsRes
        : [];

      const rawBookings: any[] = Array.isArray(ganttRes?.bookings)
        ? ganttRes.bookings
        : Array.isArray(ganttRes?.reservations)
        ? ganttRes.reservations
        : [];

      const rows: GanttRoomRow[] = rawRooms.map((r: any) => {
        const roomBookings = (
          Array.isArray(r.bookings)
            ? r.bookings
            : rawBookings.filter((b: any) => b.room_id === r.id || b.roomId === r.id)
        )
          .filter((b: any) => (b.status || '').toUpperCase() !== 'CANCELLED')
          .map((b: any) => ({
            id: b.id,
            code: b.code || b.id,
            guestName: formatGuestName(b.guest, b.guestName || 'Huésped'),
            docNumber: b.guest?.document_number || b.docNumber || '—',
            checkInDate: String(b.check_in_date || b.checkInDate || '').slice(0, 10),
            checkOutDate: String(b.check_out_date || b.checkOutDate || '').slice(0, 10),
            status: (b.status || 'CONFIRMED').toUpperCase(),
            totalAmount: Number(b.total_amount ?? b.totalAmount ?? 0),
            balance: Number(b.balance ?? b.folios?.[0]?.balance ?? 0),
            folioId: b.folioId || b.folios?.[0]?.id || null,
          }));

        return {
          id: r.id,
          number: r.room_number || r.number || '—',
          floor: Number(r.floor ?? 1),
          type: r.room_type?.name || r.type || 'Estándar',
          roomTypeId: r.room_type_id || r.room_type?.id || '',
          status: r.status || 'CLEAN',
          bookings: roomBookings,
        };
      });

      setRooms(rows);
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, [startDate]);

  useEffect(() => {
    void fetchGantt();
  }, [fetchGantt]);

  const openNewReservation = (room?: GanttRoomRow, checkInIso?: string) => {
    setPrefillRoomId(room?.id);
    setPrefillRoomTypeId(room?.roomTypeId || undefined);
    setPrefillCheckIn(checkInIso);
    setCreateOpen(true);
  };

  const handleBookingAction = async (action: 'confirm' | 'check-in' | 'check-out' | 'cancel') => {
    if (!selectedBooking) return;
    if (action === 'cancel') {
      setCancelBooking(selectedBooking);
      setSelectedBooking(null);
      return;
    }
    setActing(true);
    try {
      await apiClient.post(`/bookings/${encodeURIComponent(selectedBooking.id)}/${action}`, {});
      toast.success('Reserva actualizada', `Acción "${action}" aplicada a ${selectedBooking.code}.`);
      setSelectedBooking(null);
      await fetchGantt();
    } catch (err: any) {
      toast.error('No se pudo completar', err?.message || 'Verifica el estado o saldo del folio.');
    } finally {
      setActing(false);
    }
  };

  const hotelName = activeHotel?.name || currentTenant.name;
  const currency = activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Matriz Gantt de Ocupación
            </h1>
            <Badge variant="gold">En Vivo</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Calendario cronológico de reservas para {hotelName} · Haz clic en cualquier celda libre para reservar
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => openNewReservation()}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-8 text-xs gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Nueva Reserva</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setStartDate((d) => addDays(d, -7))}
            className="h-8 text-xs gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>-7d</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const t = new Date();
              t.setHours(0, 0, 0, 0);
              setStartDate(t);
            }}
            className="h-8 text-xs"
          >
            Hoy
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setStartDate((d) => addDays(d, 7))}
            className="h-8 text-xs gap-1"
          >
            <span>+7d</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchGantt()}
            disabled={loading}
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-sky-500/30 border border-sky-500/60" /> Pendiente
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-amber-500/30 border border-amber-500/60" /> Confirmada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-emerald-500/30 border border-emerald-500/60" /> Alojado (Check-In)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-muted border border-border" /> Check-Out
        </span>
      </div>

      {/* Content */}
      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Cargando matriz Gantt desde la base de datos de la sede...</span>
          </CardContent>
        </Card>
      ) : rooms.length === 0 ? (
        <Card className="border border-dashed border-border bg-card rounded-2xl">
          <CardContent className="p-12 text-center space-y-4 max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <BedDouble className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-foreground">
                Sin habitaciones configuradas en esta sede
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Tu sede inicia completamente limpia sin habitaciones ni reservas de prueba. Configura tu equipo y registra tus habitaciones para comenzar a operar la matriz Gantt.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Link href={`${basePath}/staff`}>
                <Button
                  size="sm"
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>1. Definir Roles y Permisos</span>
                </Button>
              </Link>
              <Link href={`${basePath}/rooms`}>
                <Button size="sm" variant="outline" className="text-xs font-semibold gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>2. Configurar Habitaciones</span>
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-left font-bold min-w-[180px] sticky left-0 bg-card z-10 border-r border-border">
                    Habitación
                  </th>
                  {dates.map((d) => (
                    <th key={toIsoDate(d)} className="p-2 text-center font-mono min-w-[78px] border-r border-border/50">
                      <div className="text-[10px] uppercase">
                        {d.toLocaleDateString('es-PE', { weekday: 'short' })}
                      </div>
                      <div className="font-bold text-foreground">
                        {d.getDate()}/{d.getMonth() + 1}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rooms.map((room) => (
                  <tr key={room.id} className="hover:bg-muted/20">
                    <td className="p-3 sticky left-0 bg-card z-10 border-r border-border">
                      <div className="font-bold text-foreground">Hab. {room.number}</div>
                      <div className="text-[10px] text-muted-foreground">
                        Piso {room.floor} · {room.type}
                      </div>
                    </td>
                    {dates.map((d) => {
                      const iso = toIsoDate(d);
                      const activeBooking = room.bookings.find(
                        (b) => b.checkInDate <= iso && b.checkOutDate > iso,
                      );
                      return (
                        <td key={iso} className="p-1 border-r border-border/40 text-center">
                          {activeBooking ? (
                            <button
                              type="button"
                              onClick={() => setSelectedBooking(activeBooking)}
                              className={`w-full px-1.5 py-1 rounded-md border font-semibold text-[10px] truncate transition-colors ${bookingColorClasses(
                                activeBooking.status,
                              )}`}
                              title={`${activeBooking.guestName} (${activeBooking.code}) · ${activeBooking.status}`}
                            >
                              {activeBooking.guestName.split(' ')[0]}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openNewReservation(room, iso)}
                              title={`Reservar Hab. ${room.number} desde ${iso}`}
                              className="w-full h-6 rounded-md text-[10px] text-muted-foreground/30 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                            >
                              +
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Booking Detail Modal */}
      <Modal
        isOpen={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={selectedBooking ? `Reserva ${selectedBooking.code}` : 'Detalle de Reserva'}
        maxWidth="md"
      >
        {selectedBooking && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-muted/30 border border-border/60">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <span className="text-[10px] text-muted-foreground block">Huésped</span>
                  <span className="font-bold text-foreground">{selectedBooking.guestName}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <span className="text-[10px] text-muted-foreground block">Estadía</span>
                  <span className="font-mono font-semibold text-foreground">
                    {selectedBooking.checkInDate} → {selectedBooking.checkOutDate}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground block">Estado</span>
                <Badge variant="gold" className="mt-0.5 text-[10px]">
                  {selectedBooking.status}
                </Badge>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground block">Total / Saldo</span>
                <span className="font-mono font-bold text-foreground">
                  {currency} {selectedBooking.totalAmount.toFixed(2)} · Saldo {currency}{' '}
                  {selectedBooking.balance.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div className="flex flex-wrap gap-1.5">
                {selectedBooking.status === 'PENDING' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={acting}
                    onClick={() => void handleBookingAction('confirm')}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar</span>
                  </Button>
                )}
                {selectedBooking.status === 'CONFIRMED' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={acting}
                    onClick={() => void handleBookingAction('check-in')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Check-In</span>
                  </Button>
                )}
                {selectedBooking.status === 'CHECKED_IN' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={acting}
                    onClick={() => void handleBookingAction('check-out')}
                    className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Check-Out</span>
                  </Button>
                )}
                {(selectedBooking.status === 'PENDING' || selectedBooking.status === 'CONFIRMED') && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={acting}
                    onClick={() => void handleBookingAction('cancel')}
                    className="text-xs text-rose-600 dark:text-rose-400 gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancelar</span>
                  </Button>
                )}
              </div>

              {selectedBooking.folioId && (
                <Button
                  type="button"
                  size="sm"
                  variant="gold"
                  onClick={() => router.push(`${basePath}/billing/${selectedBooking.folioId}`)}
                  className="text-xs gap-1.5"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Ver Folio Exacto</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <CreateReservationModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onSuccess={() => void fetchGantt()}
        initialRoomId={prefillRoomId}
        initialRoomTypeId={prefillRoomTypeId}
        initialCheckInDate={prefillCheckIn}
      />

      <CancelBookingModal
        isOpen={Boolean(cancelBooking)}
        bookingId={cancelBooking?.id || ''}
        bookingCode={cancelBooking?.code || ''}
        guestName={cancelBooking?.guestName}
        canWaivePenalty={canWaivePenalty}
        onClose={() => setCancelBooking(null)}
        onCancelled={() => {
          setCancelBooking(null);
          setSelectedBooking(null);
          void fetchGantt();
        }}
      />
    </div>
  );
}
