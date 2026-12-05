'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../../components/ui/card';
import { Button } from '../../../../../components/ui/button';
import { Badge } from '../../../../../components/ui/badge';
import { Input } from '../../../../../components/ui/input';
import { useToast } from '../../../../../components/ui/toast';
import { useTenantStore } from '../../../../../stores/tenant-store';
import { useActiveSession } from '../../../../../hooks/use-active-session';
import { apiClient } from '../../../../../lib/api-client';
import {
  Receipt,
  ArrowLeft,
  Plus,
  FileText,
  Loader2,
  RefreshCw,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface CashRegisterOption {
  id: string;
  name: string;
  code: string;
  isOpen: boolean;
  operatorName?: string;
}

interface FolioChargeItem {
  id: string;
  category: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface FolioPaymentItem {
  id: string;
  amount: number;
  method: string;
  currency: string;
  reference: string;
  status: string;
  createdAt: string;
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

export default function FolioDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { currentTenant, activeHotel } = useTenantStore();
  const { basePath } = useActiveSession();
  const { toast } = useToast();

  const folioId = decodeURIComponent(String(params?.folioId || ''));
  const hotelName = activeHotel?.name || currentTenant.name;
  const defaultCurrency =
    activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';
  const supportedCurrencies =
    Array.isArray(activeHotel?.supportedCurrencies) && activeHotel.supportedCurrencies.length > 0
      ? activeHotel.supportedCurrencies
      : [defaultCurrency];

  const [loading, setLoading] = useState(true);
  const [guestName, setGuestName] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [charges, setCharges] = useState<FolioChargeItem[]>([]);
  const [payments, setPayments] = useState<FolioPaymentItem[]>([]);
  const [totalPaid, setTotalPaid] = useState(0);

  // Add charge form
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'MINIBAR' | 'RESTAURANT' | 'LAUNDRY' | 'SPA' | 'OTHER'>('MINIBAR');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [addingCharge, setAddingCharge] = useState(false);

  // Add payment form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'BANK_TRANSFER' | 'GATEWAY'>('CASH');
  const [payCurrency, setPayCurrency] = useState(defaultCurrency);
  const [payReference, setPayReference] = useState('');
  const [addingPayment, setAddingPayment] = useState(false);
  const [cashRegisters, setCashRegisters] = useState<CashRegisterOption[]>([]);
  const [selectedCashRegisterId, setSelectedCashRegisterId] = useState('');

  const hydrateFromFolioObject = useCallback(
    (f: any, fallbackGuest?: any, fallbackRoom?: string) => {
      const guestObj = f.reservation?.guest || f.guest || fallbackGuest;
      setGuestName(formatGuestName(guestObj, f.guestName || 'Huésped'));
      setRoomNumber(
        f.room?.room_number ||
          f.reservation?.reservation_rooms?.[0]?.room?.room_number ||
          fallbackRoom ||
          '—',
      );
      setTotalPaid(Number(f.total_payments ?? 0));
      setCharges(
        Array.isArray(f.charges)
          ? f.charges.map((c: any) => ({
              id: c.id,
              category: c.category || 'OTHER',
              description: c.description || 'Cargo',
              quantity: Number(c.quantity ?? 1),
              unitPrice: Number(c.unit_price ?? 0),
              total: Number(c.total_price ?? 0),
            }))
          : [],
      );
      setPayments(
        Array.isArray(f.payments)
          ? f.payments.map((p: any) => ({
              id: p.id,
              amount: Number(p.amount ?? 0),
              method: p.method || 'CASH',
              currency: p.currency || defaultCurrency,
              reference: p.reference || p.transaction_ref || '—',
              status: p.status || 'COMPLETED',
              createdAt: String(p.created_at || p.createdAt || '').slice(0, 16).replace('T', ' '),
            }))
          : [],
      );
    },
    [defaultCurrency],
  );

  const fetchFolio = useCallback(async () => {
    setLoading(true);
    try {
      // Primary: dedicated GET /bookings/folios/:folioId endpoint
      const direct = await apiClient
        .get<any>(`/bookings/folios/${encodeURIComponent(folioId)}`)
        .catch(() => null);
      if (direct && direct.id) {
        hydrateFromFolioObject(direct);
        return;
      }

      // Fallback: search inside /bookings
      const bookings = await apiClient.get<any[]>('/bookings');
      if (Array.isArray(bookings)) {
        for (const b of bookings) {
          const match = (b.folios || []).find((f: any) => f.id === folioId);
          if (match) {
            hydrateFromFolioObject(
              match,
              b.guest,
              b.reservation_rooms?.[0]?.room?.room_number || '—',
            );
            return;
          }
        }
      }
      setCharges([]);
      setPayments([]);
    } catch {
      setCharges([]);
      setPayments([]);
    } finally {
      setLoading(false);
    }
  }, [folioId, hydrateFromFolioObject]);

  const fetchCashRegisters = useCallback(async () => {
    const regs = await apiClient.get<any[]>('/reports/cash-registers').catch(() => []);
    if (!Array.isArray(regs)) {
      setCashRegisters([]);
      return;
    }
    const normalized: CashRegisterOption[] = regs.map((r: any) => {
      const openSession = Array.isArray(r.sessions)
        ? r.sessions.find((s: any) => !s.status || s.status === 'OPEN') || r.sessions[0]
        : null;
      return {
        id: r.id,
        name: r.name || 'Caja',
        code: r.code || 'CAJA',
        isOpen: Boolean(openSession),
        operatorName:
          openSession?.user?.full_name ||
          openSession?.operator_name ||
          openSession?.operator_email ||
          undefined,
      };
    });
    setCashRegisters(normalized);
    const firstOpen = normalized.find((r) => r.isOpen);
    setSelectedCashRegisterId((prev) => {
      if (prev && normalized.some((r) => r.id === prev)) return prev;
      return firstOpen?.id || normalized[0]?.id || '';
    });
  }, []);

  useEffect(() => {
    if (folioId) {
      void fetchFolio();
      void fetchCashRegisters();
    }
  }, [folioId, fetchFolio, fetchCashRegisters]);

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || unitPrice <= 0) {
      toast.error('Datos inválidos', 'Ingresa descripción y precio unitario mayor a 0.');
      return;
    }
    setAddingCharge(true);
    try {
      await apiClient.post(`/bookings/folios/${encodeURIComponent(folioId)}/charges`, {
        category,
        description: description.trim(),
        quantity: Number(quantity) || 1,
        unitPrice: Number(unitPrice),
      });
      toast.success('Cargo Registrado', 'El consumo fue agregado al folio del huésped.');
      setDescription('');
      setQuantity(1);
      setUnitPrice(0);
      await fetchFolio();
    } catch (err: any) {
      toast.error('Error al registrar cargo', err?.message || 'No se pudo agregar el consumo.');
    } finally {
      setAddingCharge(false);
    }
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(payAmount);
    if (!numericAmount || numericAmount <= 0) {
      toast.error('Monto inválido', 'Ingresa un monto de pago mayor a 0.');
      return;
    }
    setAddingPayment(true);
    try {
      await apiClient.post(`/bookings/folios/${encodeURIComponent(folioId)}/payments`, {
        amount: numericAmount,
        method: payMethod,
        currency: payCurrency || defaultCurrency,
        reference: payReference.trim() || undefined,
        ...(payMethod === 'CASH' && selectedCashRegisterId
          ? { cashRegisterId: selectedCashRegisterId }
          : {}),
      });
      toast.success('Pago Registrado', `Abono de ${payCurrency} ${numericAmount.toFixed(2)} registrado.`);
      setPayAmount('');
      setPayReference('');
      await fetchFolio();
    } catch (err: any) {
      toast.error('Error al registrar pago', err?.message || 'No se pudo registrar el abono.');
    } finally {
      setAddingPayment(false);
    }
  };

  const totalCharges = charges.reduce((acc, c) => acc + c.total, 0);
  const effectivePaid =
    payments.length > 0 ? payments.reduce((acc, p) => acc + p.amount, 0) : totalPaid;
  const balance = Math.max(0, totalCharges - effectivePaid);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => router.push(`${basePath}/billing`)}
            className="h-9 w-9"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                Folio: {folioId.slice(0, 16)}
              </h1>
              <Badge variant={balance <= 0.01 ? 'success' : 'warning'}>
                {balance <= 0.01 ? 'Saldado' : 'Saldo Pendiente'}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              {guestName ? `Huésped: ${guestName} · Hab. ${roomNumber} · ` : ''}
              {hotelName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchFolio();
              void fetchCashRegisters();
            }}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
          <Button
            type="button"
            variant="gold"
            size="sm"
            onClick={() => router.push(`${basePath}/sunat?folioId=${encodeURIComponent(folioId)}`)}
            className="h-9 text-xs flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" /> Emitir Comprobante SUNAT
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-border bg-card">
          <CardContent className="p-4">
            <span className="text-[11px] font-bold uppercase text-muted-foreground">Total Cargos</span>
            <div className="text-xl font-black font-mono text-foreground mt-0.5">
              {defaultCurrency} {totalCharges.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4">
            <span className="text-[11px] font-bold uppercase text-muted-foreground">Total Abonos</span>
            <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
              {defaultCurrency} {effectivePaid.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4">
            <span className="text-[11px] font-bold uppercase text-muted-foreground">Saldo por Cobrar</span>
            <div
              className={`text-xl font-black font-mono mt-0.5 ${
                balance > 0.01 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {defaultCurrency} {balance.toFixed(2)}
            </div>
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Cargando detalle del folio...</span>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 cols: Charges + Payments tables */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="border-border bg-card">
              <CardHeader className="p-5 border-b border-border flex flex-row items-center justify-between">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-amber-500" />
                  <span>Cargos y Consumos ({charges.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {charges.length === 0 ? (
                  <div className="p-10 text-center text-xs text-muted-foreground">
                    Sin consumos registrados en este folio.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="p-3">Categoría</th>
                        <th className="p-3">Descripción</th>
                        <th className="p-3 text-right">Cant.</th>
                        <th className="p-3 text-right">P. Unit.</th>
                        <th className="p-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {charges.map((c) => (
                        <tr key={c.id}>
                          <td className="p-3">
                            <Badge variant="outline" className="text-[10px]">
                              {c.category}
                            </Badge>
                          </td>
                          <td className="p-3 font-medium text-foreground">{c.description}</td>
                          <td className="p-3 text-right font-mono">{c.quantity}</td>
                          <td className="p-3 text-right font-mono">
                            {defaultCurrency} {c.unitPrice.toFixed(2)}
                          </td>
                          <td className="p-3 text-right font-mono font-bold text-foreground">
                            {defaultCurrency} {c.total.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            {/* Received Payments Table */}
            <Card className="border-border bg-card">
              <CardHeader className="p-5 border-b border-border">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>Pagos Recibidos ({payments.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {payments.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    Aún no se han registrado pagos o abonos en este folio.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="p-3">Fecha</th>
                        <th className="p-3">Método</th>
                        <th className="p-3">Referencia</th>
                        <th className="p-3">Estado</th>
                        <th className="p-3 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="p-3 font-mono text-muted-foreground">{p.createdAt || '—'}</td>
                          <td className="p-3">
                            <Badge variant="outline" className="text-[10px]">
                              {p.method}
                            </Badge>
                          </td>
                          <td className="p-3 font-mono text-muted-foreground">{p.reference}</td>
                          <td className="p-3">
                            <Badge variant="success" className="text-[10px]">
                              {p.status}
                            </Badge>
                          </td>
                          <td className="p-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {p.currency} {p.amount.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right col: Register Payment + Register Charge forms */}
          <div className="space-y-6">
            {/* Payment Form */}
            <Card className="border-emerald-500/35 bg-card h-fit">
              <CardHeader className="p-5 border-b border-border">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-emerald-500" />
                  <span>Registrar Pago / Abono</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5">
                <form onSubmit={handleAddPayment} className="space-y-3 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-muted-foreground">Monto *</label>
                      {balance > 0.01 && (
                        <button
                          type="button"
                          onClick={() => setPayAmount(balance.toFixed(2))}
                          className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                        >
                          Saldo Total ({balance.toFixed(2)})
                        </button>
                      )}
                    </div>
                    <Input
                      type="number"
                      min={0.01}
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-semibold text-muted-foreground block mb-1">Método</label>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as any)}
                        className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
                      >
                        <option value="CASH">Efectivo (CASH)</option>
                        <option value="CARD">Tarjeta (CARD)</option>
                        <option value="BANK_TRANSFER">Transferencia</option>
                        <option value="GATEWAY">Pasarela / Yape / Plin</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-muted-foreground block mb-1">Moneda</label>
                      <select
                        value={payCurrency}
                        onChange={(e) => setPayCurrency(e.target.value)}
                        className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs font-mono"
                      >
                        {supportedCurrencies.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {payMethod === 'CASH' && (
                    <div className="space-y-2">
                      <div>
                        <label className="font-semibold text-muted-foreground block mb-1">
                          Caja Registradora
                        </label>
                        <select
                          value={selectedCashRegisterId}
                          onChange={(e) => setSelectedCashRegisterId(e.target.value)}
                          disabled={cashRegisters.length === 0}
                          className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
                        >
                          {cashRegisters.length === 0 ? (
                            <option value="">Sin cajas registradas en la sede</option>
                          ) : (
                            cashRegisters.map((reg) => (
                              <option key={reg.id} value={reg.id}>
                                {reg.name} ({reg.code}) — {reg.isOpen ? 'Abierta' : 'Cerrada'}
                                {reg.isOpen && reg.operatorName ? ` (${reg.operatorName})` : ''}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                      {!cashRegisters.some((r) => r.isOpen) ? (
                        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            No hay ninguna caja registradora con turno abierto. Puedes registrar el pago, pero abre un turno en Caja Chica para incluirlo en el arqueo.
                          </span>
                        </div>
                      ) : (
                        (() => {
                          const currentReg = cashRegisters.find((r) => r.id === selectedCashRegisterId);
                          if (currentReg && !currentReg.isOpen) {
                            return (
                              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>
                                  La caja seleccionada está cerrada; elige una caja Abierta para asociar el cobro a su turno activo.
                                </span>
                              </div>
                            );
                          }
                          return null;
                        })()
                      )}
                    </div>
                  )}
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Referencia / N° Operación</label>
                    <Input
                      placeholder="ej. POS-9921 / Yape 00412"
                      value={payReference}
                      onChange={(e) => setPayReference(e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={addingPayment}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9"
                  >
                    {addingPayment ? 'Registrando Pago...' : 'Registrar Pago'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Charge Form */}
            <Card className="border-border bg-card h-fit">
              <CardHeader className="p-5 border-b border-border">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-amber-500" />
                  <span>Registrar Cargo / Consumo</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5">
                <form onSubmit={handleAddCharge} className="space-y-3 text-xs">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Categoría</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                      className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
                    >
                      <option value="MINIBAR">Minibar</option>
                      <option value="RESTAURANT">Restaurante</option>
                      <option value="LAUNDRY">Lavandería</option>
                      <option value="SPA">Spa</option>
                      <option value="OTHER">Otro</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Descripción *</label>
                    <Input
                      required
                      placeholder="ej. Desayuno buffet adicional"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-semibold text-muted-foreground block mb-1">Cantidad</label>
                      <Input
                        type="number"
                        min={1}
                        value={quantity}
                        onChange={(e) => setQuantity(Number(e.target.value) || 1)}
                        className="h-9 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-muted-foreground block mb-1">
                        Precio ({defaultCurrency})
                      </label>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={unitPrice}
                        onChange={(e) => setUnitPrice(Number(e.target.value) || 0)}
                        className="h-9 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={addingCharge}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9"
                  >
                    {addingCharge ? 'Registrando...' : 'Agregar al Folio'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
