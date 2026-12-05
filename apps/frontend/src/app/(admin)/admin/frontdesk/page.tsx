'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { Input } from '../../../../components/ui/input';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { apiClient } from '../../../../lib/api-client';
import { CreateReservationModal } from '../../../../components/modals/create-reservation-modal';
import { CancelBookingModal } from '../../../../components/modals/cancel-booking-modal';
import {
  UserCheck,
  LogIn,
  LogOut,
  Users,
  RefreshCw,
  Loader2,
  CalendarDays,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Receipt,
  AlertTriangle,
} from 'lucide-react';

interface FrontDeskBooking {
  id: string;
  code: string;
  guestName: string;
  guestDoc: string;
  roomNumber: string;
  roomType: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  folioId: string | null;
  balance: number;
  totalAmount: number;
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

type FrontDeskTab = 'ALL' | 'ARRIVALS' | 'IN_HOUSE' | 'DEPARTURES' | 'CLOSED';

const WAIVE_PENALTY_ROLES = new Set([
  'GERENTE',
  'SUBGERENTE',
  'COMPANY_SUPERADMIN',
  'COMPANY_ADMIN',
  'SUPERADMIN',
  'GLOBAL_ADMIN',
]);

export default function FrontDeskPage() {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();
  const { user, basePath } = useActiveSession();

  const canWaivePenalty = Boolean(user?.role && WAIVE_PENALTY_ROLES.has(user.role.toUpperCase()));

  const [bookings, setBookings] = useState<FrontDeskBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FrontDeskTab>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [cancelBooking, setCancelBooking] = useState<FrontDeskBooking | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checkoutBalanceAlert, setCheckoutBalanceAlert] = useState<{
    bookingCode: string;
    guestName: string;
    balance: number;
    folioId: string | null;
  } | null>(null);

  const fetchFrontDesk = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiClient.get<any[]>('/bookings');
      const raw: any[] = Array.isArray(list) ? list : [];
      setBookings(
        raw.map((b: any) => {
          const folio = Array.isArray(b.folios) && b.folios.length > 0 ? b.folios[0] : null;
          const roomObj = b.reservation_rooms?.[0]?.room || b.room;
          const roomTypeObj = b.reservation_rooms?.[0]?.room_type || roomObj?.room_type;
          return {
            id: b.id,
            code: b.code || b.id.slice(0, 8),
            guestName: formatGuestName(b.guest, b.guestName || 'Huésped'),
            guestDoc: b.guest?.document_number
              ? `${b.guest.document_type || 'DOC'} ${b.guest.document_number}`
              : '—',
            roomNumber: roomObj?.room_number || b.roomNumber || 'Sin asignar',
            roomType: roomTypeObj?.name || 'Estándar',
            checkInDate: String(b.check_in_date || b.checkInDate || '').slice(0, 10),
            checkOutDate: String(b.check_out_date || b.checkOutDate || '').slice(0, 10),
            status: (b.status || 'PENDING').toUpperCase(),
            folioId: folio?.id || b.folioId || null,
            balance: Number(folio?.balance ?? b.balance ?? 0),
            totalAmount: Number(b.total_amount ?? folio?.total_charges ?? 0),
          };
        }),
      );
    } catch {
      setBookings([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFrontDesk();
  }, [fetchFrontDesk]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const arrivalsCount = bookings.filter(
    (b) => b.status === 'PENDING' || b.status === 'CONFIRMED',
  ).length;
  const inHouseCount = bookings.filter((b) => b.status === 'CHECKED_IN').length;
  const departuresCount = bookings.filter(
    (b) => b.checkOutDate <= todayIso && b.status === 'CHECKED_IN',
  ).length;

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (activeTab === 'ARRIVALS' && b.status !== 'PENDING' && b.status !== 'CONFIRMED') return false;
      if (activeTab === 'IN_HOUSE' && b.status !== 'CHECKED_IN') return false;
      if (activeTab === 'DEPARTURES' && !(b.status === 'CHECKED_IN' && b.checkOutDate <= todayIso))
        return false;
      if (activeTab === 'CLOSED' && b.status !== 'CHECKED_OUT' && b.status !== 'CANCELLED') return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          b.guestName.toLowerCase().includes(q) ||
          b.code.toLowerCase().includes(q) ||
          b.roomNumber.toLowerCase().includes(q) ||
          b.guestDoc.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bookings, activeTab, searchTerm, todayIso]);

  const handleAction = async (
    booking: FrontDeskBooking,
    action: 'confirm' | 'check-in' | 'check-out' | 'cancel',
  ) => {
    if (action === 'cancel') {
      setCancelBooking(booking);
      return;
    }
    setCheckoutBalanceAlert(null);
    setBusyId(booking.id);
    try {
      await apiClient.post(`/bookings/${encodeURIComponent(booking.id)}/${action}`, {});
      const labels: Record<string, string> = {
        confirm: 'Reserva confirmada correctamente.',
        'check-in': `Check-In completado para ${booking.guestName}.`,
        'check-out': `Check-Out completado para ${booking.guestName}.`,
      };
      toast.success('Operación completada', labels[action]);
      await fetchFrontDesk();
    } catch (err: any) {
      const msg = err?.message || 'No se pudo completar la acción.';
      if (action === 'check-out' && (booking.balance > 0.01 || /saldo|balance|pag/i.test(msg))) {
        setCheckoutBalanceAlert({
          bookingCode: booking.code,
          guestName: booking.guestName,
          balance: booking.balance,
          folioId: booking.folioId,
        });
      }
      toast.error('No se pudo ejecutar', msg);
    } finally {
      setBusyId(null);
    }
  };

  const hotelName = activeHotel?.name || currentTenant.name;
  const currency = activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  const statusBadgeVariant = (status: string): 'success' | 'warning' | 'destructive' | 'outline' | 'gold' => {
    if (status === 'CHECKED_IN') return 'success';
    if (status === 'CONFIRMED') return 'gold';
    if (status === 'PENDING') return 'warning';
    if (status === 'CANCELLED') return 'destructive';
    return 'outline';
  };

  const tabItems: Array<{ id: FrontDeskTab; label: string }> = [
    { id: 'ALL', label: `Todas (${bookings.length})` },
    { id: 'ARRIVALS', label: `Arribos / Pendientes (${arrivalsCount})` },
    { id: 'IN_HOUSE', label: `Alojados (${inHouseCount})` },
    { id: 'DEPARTURES', label: `Salidas Hoy (${departuresCount})` },
    { id: 'CLOSED', label: 'Canceladas / Check-Out' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Mostrador Express (Front Desk)
            </h1>
            <Badge variant="gold">Recepción</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Control de arribos, huéspedes alojados, check-in y check-out para {hotelName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-9 text-xs gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>+ Nueva Reserva / Walk-In</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchFrontDesk()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
          <Link href={`${basePath}/gantt`}>
            <Button size="sm" variant="outline" className="h-9 text-xs gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-amber-500" />
              <span>Ver Gantt</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Pending balance checkout alert */}
      {checkoutBalanceAlert && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-foreground">
                Check-Out bloqueado por saldo pendiente · {checkoutBalanceAlert.guestName} ({checkoutBalanceAlert.bookingCode})
              </p>
              <p className="text-muted-foreground mt-0.5">
                El folio mantiene un saldo de{' '}
                <strong className="font-mono text-foreground">
                  {currency} {checkoutBalanceAlert.balance.toFixed(2)}
                </strong>
                . Registra el pago antes de completar el check-out.
              </p>
            </div>
          </div>
          {checkoutBalanceAlert.folioId && (
            <Link href={`${basePath}/billing/${checkoutBalanceAlert.folioId}`}>
              <Button size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 shrink-0">
                <Receipt className="w-3.5 h-3.5" />
                <span>Ir al Folio y Cobrar</span>
              </Button>
            </Link>
          )}
        </div>
      )}

      {/* Live KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">Arribos / Pendientes</span>
              <span className="text-2xl font-black font-mono text-foreground block mt-1">{arrivalsCount}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <LogIn className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">Huéspedes Alojados</span>
              <span className="text-2xl font-black font-mono text-foreground block mt-1">{inHouseCount}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">Salidas Hoy</span>
              <span className="text-2xl font-black font-mono text-foreground block mt-1">{departuresCount}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <LogOut className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tabItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
          <Input
            placeholder="Buscar huésped, código o hab..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Bookings Table */}
      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Consultando movimientos de recepción...</span>
          </CardContent>
        </Card>
      ) : filteredBookings.length === 0 ? (
        <Card className="border border-dashed border-border bg-card rounded-2xl">
          <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
              <UserCheck className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-foreground">Sin reservas en esta vista</h2>
            <p className="text-xs text-muted-foreground">
              Registra una nueva reserva o walk-in para gestionar confirmaciones, check-in, folios y check-out.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear Primera Reserva</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border bg-card overflow-hidden">
          <CardHeader className="p-4 border-b border-border">
            <CardTitle className="text-sm font-bold">
              Reservas y Movimientos ({filteredBookings.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                <tr>
                  <th className="p-3">Código</th>
                  <th className="p-3">Huésped</th>
                  <th className="p-3">Habitación</th>
                  <th className="p-3">Estadía</th>
                  <th className="p-3 text-right">Saldo</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3 text-right">Acciones Operativas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredBookings.map((b) => {
                  const isBusy = busyId === b.id;
                  return (
                    <tr key={b.id} className="hover:bg-muted/20">
                      <td className="p-3 font-mono font-bold text-foreground">{b.code}</td>
                      <td className="p-3">
                        <div className="font-semibold text-foreground">{b.guestName}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">{b.guestDoc}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-foreground">Hab. {b.roomNumber}</div>
                        <div className="text-[10px] text-muted-foreground">{b.roomType}</div>
                      </td>
                      <td className="p-3 font-mono text-muted-foreground">
                        {b.checkInDate} → {b.checkOutDate}
                      </td>
                      <td
                        className={`p-3 text-right font-mono font-bold ${
                          b.balance > 0.01 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {currency} {b.balance.toFixed(2)}
                      </td>
                      <td className="p-3">
                        <Badge variant={statusBadgeVariant(b.status)} className="text-[10px]">
                          {b.status}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {b.status === 'PENDING' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleAction(b, 'confirm')}
                                className="h-7 px-2.5 text-[11px] bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Confirmar</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void handleAction(b, 'cancel')}
                                className="h-7 px-2 text-[11px] text-rose-600 dark:text-rose-400 gap-1"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Cancelar</span>
                              </Button>
                            </>
                          )}

                          {b.status === 'CONFIRMED' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleAction(b, 'check-in')}
                                className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1"
                              >
                                <LogIn className="w-3 h-3" />
                                <span>Check-In</span>
                              </Button>
                              {b.folioId && (
                                <Link href={`${basePath}/billing/${b.folioId}`}>
                                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px] gap-1">
                                    <Receipt className="w-3 h-3" />
                                    <span>Folio</span>
                                  </Button>
                                </Link>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void handleAction(b, 'cancel')}
                                className="h-7 px-2 text-[11px] text-rose-600 dark:text-rose-400"
                              >
                                <XCircle className="w-3 h-3" />
                              </Button>
                            </>
                          )}

                          {b.status === 'CHECKED_IN' && (
                            <>
                              {b.folioId && (
                                <Link href={`${basePath}/billing/${b.folioId}`}>
                                  <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[11px] gap-1">
                                    <Receipt className="w-3 h-3 text-amber-500" />
                                    <span>Ver Folio</span>
                                  </Button>
                                </Link>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleAction(b, 'check-out')}
                                className="h-7 px-2.5 text-[11px] bg-sky-600 hover:bg-sky-700 text-white font-bold gap-1"
                              >
                                <LogOut className="w-3 h-3" />
                                <span>Check-Out</span>
                              </Button>
                            </>
                          )}

                          {(b.status === 'CHECKED_OUT' || b.status === 'CANCELLED') && b.folioId && (
                            <Link href={`${basePath}/billing/${b.folioId}`}>
                              <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[11px] gap-1">
                                <Receipt className="w-3 h-3" />
                                <span>Ver Folio</span>
                              </Button>
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <CreateReservationModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onSuccess={() => void fetchFrontDesk()}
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
          void fetchFrontDesk();
        }}
      />
    </div>
  );
}
