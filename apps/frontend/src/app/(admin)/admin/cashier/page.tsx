'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { Input } from '../../../../components/ui/input';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { apiClient } from '../../../../lib/api-client';
import {
  Wallet,
  RefreshCw,
  Loader2,
  Lock,
  Unlock,
  Plus,
  History,
  Calculator,
  Settings2,
  ArrowDownCircle,
  ArrowUpCircle,
  Vault,
  Trash2,
  Pencil,
  Check,
  X,
  Coins,
  Power,
  Receipt,
} from 'lucide-react';

type CashMovementType = 'INCOME' | 'EXPENSE' | 'WITHDRAWAL';

interface CashRegisterSessionSummary {
  id: string;
  status: string;
  openedAt?: string;
  operatorName?: string;
}

interface CashRegisterItem {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  sessionsCount: number;
  openSession: CashRegisterSessionSummary | null;
}

interface CurrencyBreakdownItem {
  currency: string;
  opening: number;
  cashPayments: number;
  manualIncomes: number;
  manualExpenses: number;
  withdrawals: number;
  expected: number;
  exchangeRateToBase: number;
  expectedInBase: number;
}

interface ShiftTransactionItem {
  id: string;
  source: 'FOLIO_PAYMENT' | 'MANUAL_MOVEMENT';
  type: 'INCOME' | 'EXPENSE' | 'WITHDRAWAL' | 'FOLIO_PAYMENT';
  category: string;
  description: string;
  reference: string | null;
  method: string;
  amount: number;
  currency: string;
  baseAmount?: number;
  baseCurrency: string;
  operatorName?: string | null;
  deletable: boolean;
  createdAt: string;
}

interface CashierShiftDto {
  id: string;
  cashRegisterId?: string;
  cashRegister?: string;
  cashRegisterCode?: string;
  operatorName?: string;
  status: 'OPEN' | 'CLOSED' | string;
  currency: string;
  openingAmount: number;
  totalCashCollected: number;
  totalManualIncome: number;
  totalManualExpense: number;
  totalWithdrawals: number;
  expectedClosingAmount: number;
  openedAt?: string;
  currencyBreakdown: CurrencyBreakdownItem[];
  transactions: ShiftTransactionItem[];
}

interface HistoryCurrencySummary {
  currency: string;
  opening?: number;
  expected: number;
  counted?: number;
  difference?: number;
  expectedInBase?: number;
}

interface ClosedShiftItem {
  id: string;
  cashRegisterId?: string;
  cashRegister: string;
  cashRegisterCode?: string;
  operatorName: string;
  currency: string;
  openingAmount: number;
  expectedClosingAmount: number;
  closingAmount: number;
  difference: number;
  isBalanced: boolean;
  closingNotes?: string | null;
  currencySummary: HistoryCurrencySummary[];
  openedAt: string;
  closedAt: string;
}

const MOVEMENT_CATEGORIES: Record<CashMovementType, string[]> = {
  INCOME: [
    'Reposición de Caja',
    'Cambio / Sencillo',
    'Ingreso Extraordinario',
    'Otro Ingreso',
  ],
  EXPENSE: [
    'Gasto Menor',
    'Movilidad / Taxi',
    'Insumos / Compras',
    'Mantenimiento Urgente',
    'Otro Egreso',
  ],
  WITHDRAWAL: [
    'Retiro a Bóveda',
    'Depósito Bancario',
    'Entrega a Gerencia',
    'Otro Retiro',
  ],
};

function formatDateTime(value: unknown): string {
  if (!value) return '—';
  return String(value).slice(0, 16).replace('T', ' ');
}

function normalizeRegister(r: any): CashRegisterItem {
  const openRaw =
    Array.isArray(r.sessions) && r.sessions.length > 0
      ? r.sessions.find((s: any) => !s.status || s.status === 'OPEN') || r.sessions[0]
      : null;

  return {
    id: r.id,
    name: r.name || 'Caja',
    code: r.code || 'CAJA',
    isActive: r.is_active !== false,
    sessionsCount: Number(r._count?.sessions ?? (openRaw ? 1 : 0)),
    openSession: openRaw
      ? {
          id: openRaw.id,
          status: openRaw.status || 'OPEN',
          openedAt: openRaw.opened_at || openRaw.openedAt,
          operatorName:
            openRaw.user?.full_name ||
            openRaw.operator_name ||
            openRaw.operator_email ||
            'Operador',
        }
      : null,
  };
}

function normalizeShift(shiftData: any, baseCurrency: string): CashierShiftDto | null {
  if (!shiftData || !shiftData.id) return null;

  const shiftCurrency = shiftData.currency || baseCurrency;
  const openingAmount = Number(shiftData.openingAmount ?? shiftData.opening_amount ?? 0);
  const totalCashCollected = Number(shiftData.totalCashCollected ?? 0);
  const totalManualIncome = Number(shiftData.totalManualIncome ?? 0);
  const totalManualExpense = Number(shiftData.totalManualExpense ?? 0);
  const totalWithdrawals = Number(shiftData.totalWithdrawals ?? 0);
  const expectedClosingAmount = Number(
    shiftData.expectedClosingAmount ??
      shiftData.expected_closing_amount ??
      shiftData.currentBalance ??
      openingAmount,
  );

  let breakdown: CurrencyBreakdownItem[] = [];
  if (Array.isArray(shiftData.currencyBreakdown) && shiftData.currencyBreakdown.length > 0) {
    breakdown = shiftData.currencyBreakdown.map((b: any) => ({
      currency: b.currency || shiftCurrency,
      opening: Number(b.opening ?? 0),
      cashPayments: Number(b.cashPayments ?? 0),
      manualIncomes: Number(b.manualIncomes ?? 0),
      manualExpenses: Number(b.manualExpenses ?? 0),
      withdrawals: Number(b.withdrawals ?? 0),
      expected: Number(b.expected ?? 0),
      exchangeRateToBase: Number(b.exchangeRateToBase ?? 1) || 1,
      expectedInBase: Number(b.expectedInBase ?? b.expected ?? 0),
    }));
  } else if (shiftData.currencyBreakdown && typeof shiftData.currencyBreakdown === 'object') {
    breakdown = Object.entries(shiftData.currencyBreakdown).map(([cur, b]: [string, any]) => ({
      currency: cur,
      opening: Number(b?.opening ?? 0),
      cashPayments: Number(b?.cashPayments ?? 0),
      manualIncomes: Number(b?.manualIncomes ?? 0),
      manualExpenses: Number(b?.manualExpenses ?? 0),
      withdrawals: Number(b?.withdrawals ?? 0),
      expected: Number(b?.expected ?? 0),
      exchangeRateToBase: Number(b?.exchangeRateToBase ?? 1) || 1,
      expectedInBase: Number(b?.expectedInBase ?? b?.expected ?? 0),
    }));
  } else {
    breakdown = [
      {
        currency: shiftCurrency,
        opening: openingAmount,
        cashPayments: totalCashCollected,
        manualIncomes: totalManualIncome,
        manualExpenses: totalManualExpense,
        withdrawals: totalWithdrawals,
        expected: expectedClosingAmount,
        exchangeRateToBase: 1,
        expectedInBase: expectedClosingAmount,
      },
    ];
  }

  const transactions: ShiftTransactionItem[] = Array.isArray(shiftData.transactions)
    ? shiftData.transactions.map((t: any) => {
        const rawType = String(t.type || t.movementType || '').toUpperCase();
        const isManualType =
          rawType === 'INCOME' || rawType === 'EXPENSE' || rawType === 'WITHDRAWAL';
        const source: 'FOLIO_PAYMENT' | 'MANUAL_MOVEMENT' =
          t.source === 'MANUAL_MOVEMENT' || isManualType ? 'MANUAL_MOVEMENT' : 'FOLIO_PAYMENT';
        const txType: ShiftTransactionItem['type'] = isManualType
          ? (rawType as CashMovementType)
          : 'FOLIO_PAYMENT';

        return {
          id: t.id,
          source,
          type: txType,
          category:
            t.category || (source === 'FOLIO_PAYMENT' ? 'Cobro Folio / POS' : 'Movimiento'),
          description: t.description || t.reference || 'Pago en efectivo',
          reference: t.reference || null,
          method: t.method || (source === 'MANUAL_MOVEMENT' ? txType : 'CASH'),
          amount: Math.abs(Number(t.amount ?? 0)),
          currency: t.currency || shiftCurrency,
          baseAmount:
            t.baseAmount !== undefined
              ? Math.abs(Number(t.baseAmount))
              : t.base_amount !== undefined
              ? Math.abs(Number(t.base_amount))
              : undefined,
          baseCurrency: t.baseCurrency || t.base_currency || shiftCurrency,
          operatorName: t.operatorName || t.operator_name || null,
          deletable: Boolean(t.deletable),
          createdAt: formatDateTime(t.createdAt || t.created_at),
        };
      })
    : [];

  return {
    id: shiftData.id,
    cashRegisterId: shiftData.cashRegisterId || shiftData.cash_register_id,
    cashRegister: shiftData.cashRegister || shiftData.cash_register?.name || 'Caja Principal',
    cashRegisterCode: shiftData.cashRegisterCode || shiftData.cash_register?.code,
    operatorName:
      shiftData.operatorName || shiftData.operator_name || shiftData.user?.full_name || 'Operador',
    status: shiftData.status || 'OPEN',
    currency: shiftCurrency,
    openingAmount,
    totalCashCollected,
    totalManualIncome,
    totalManualExpense,
    totalWithdrawals,
    expectedClosingAmount,
    openedAt: shiftData.openedAt || shiftData.opened_at,
    currencyBreakdown: breakdown,
    transactions,
  };
}

function normalizeHistory(histData: any[], baseCurrency: string): ClosedShiftItem[] {
  if (!Array.isArray(histData)) return [];

  return histData.map((h: any) => {
    const openingAmount = Number(h.openingAmount ?? h.opening_amount ?? 0);
    const expectedClosingAmount = Number(
      h.expectedClosingAmount ?? h.expected_closing_amount ?? openingAmount,
    );
    const closingAmount = Number(h.closingAmount ?? h.closing_amount ?? 0);
    const difference = Number(h.difference ?? closingAmount - expectedClosingAmount);

    const rawByCurrency = h.currencyTotals?.byCurrency ?? h.currency_totals?.byCurrency;
    let currencySummary: HistoryCurrencySummary[] = [];

    if (Array.isArray(rawByCurrency)) {
      currencySummary = rawByCurrency.map((item: any) => ({
        currency: item.currency || h.currency || baseCurrency,
        opening: item.opening !== undefined ? Number(item.opening) : undefined,
        expected: Number(item.expected ?? 0),
        counted: item.counted !== undefined ? Number(item.counted) : undefined,
        difference: item.difference !== undefined ? Number(item.difference) : undefined,
        expectedInBase:
          item.expectedInBase !== undefined ? Number(item.expectedInBase) : undefined,
      }));
    } else if (rawByCurrency && typeof rawByCurrency === 'object') {
      currencySummary = Object.entries(rawByCurrency).map(([cur, val]: [string, any]) => ({
        currency: cur,
        opening: val?.opening !== undefined ? Number(val.opening) : undefined,
        expected: Number(val?.expected ?? 0),
        counted: val?.counted !== undefined ? Number(val.counted) : undefined,
        difference: val?.difference !== undefined ? Number(val.difference) : undefined,
        expectedInBase:
          val?.expectedInBase !== undefined ? Number(val.expectedInBase) : undefined,
      }));
    }

    return {
      id: h.id,
      cashRegisterId: h.cashRegisterId || h.cash_register_id,
      cashRegister: h.cashRegister || h.cash_register?.name || 'Caja',
      cashRegisterCode: h.cashRegisterCode || h.cash_register?.code,
      operatorName: h.operatorName || h.user?.full_name || 'Operador',
      currency: h.currency || baseCurrency,
      openingAmount,
      expectedClosingAmount,
      closingAmount,
      difference,
      isBalanced: h.isBalanced !== undefined ? Boolean(h.isBalanced) : Math.abs(difference) < 0.01,
      closingNotes: h.closingNotes ?? h.closing_notes ?? null,
      currencySummary,
      openedAt: formatDateTime(h.openedAt || h.opened_at),
      closedAt: formatDateTime(h.closedAt || h.closed_at),
    };
  });
}

export default function CashierPage() {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();

  const hotelName = activeHotel?.name || currentTenant.name;
  const baseCurrency =
    activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  const supportedCurrencies = useMemo(() => {
    const raw = Array.isArray(activeHotel?.supportedCurrencies)
      ? activeHotel.supportedCurrencies
      : [baseCurrency];
    return Array.from(new Set([baseCurrency, ...raw.filter(Boolean)]));
  }, [activeHotel?.supportedCurrencies, baseCurrency]);

  const exchangeRateByCurrency = useMemo(() => {
    const map: Record<string, number> = { [baseCurrency]: 1 };
    if (Array.isArray(activeHotel?.currencies)) {
      for (const cur of activeHotel.currencies) {
        if (cur?.code) {
          map[cur.code] = cur.isDefault ? 1 : Number(cur.exchangeRate) || 1;
        }
      }
    }
    return map;
  }, [activeHotel?.currencies, baseCurrency]);

  const [activeTab, setActiveTab] = useState<'current' | 'history'>('current');
  const [registers, setRegisters] = useState<CashRegisterItem[]>([]);
  const [selectedRegisterId, setSelectedRegisterId] = useState('');
  const [shift, setShift] = useState<CashierShiftDto | null>(null);
  const [history, setHistory] = useState<ClosedShiftItem[]>([]);
  const [historyRegisterFilter, setHistoryRegisterFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [shiftLoading, setShiftLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Open Shift (multicurrency)
  const [openingBalancesInput, setOpeningBalancesInput] = useState<Record<string, string>>({
    [baseCurrency]: '0',
  });

  // Create Register Modal
  const [newRegOpen, setNewRegOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regCode, setRegCode] = useState('');

  // Manage Registers Modal
  const [manageRegsOpen, setManageRegsOpen] = useState(false);
  const [editingRegId, setEditingRegId] = useState<string | null>(null);
  const [editRegName, setEditRegName] = useState('');
  const [editRegCode, setEditRegCode] = useState('');
  const [confirmDeleteRegId, setConfirmDeleteRegId] = useState<string | null>(null);

  // Manual Movement Modal
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [movType, setMovType] = useState<CashMovementType>('INCOME');
  const [movCategory, setMovCategory] = useState(MOVEMENT_CATEGORIES.INCOME[0]);
  const [movCurrency, setMovCurrency] = useState(baseCurrency);
  const [movAmount, setMovAmount] = useState('');
  const [movDescription, setMovDescription] = useState('');
  const [movReference, setMovReference] = useState('');
  const [deletingMovementId, setDeletingMovementId] = useState<string | null>(null);

  // Close Shift / Arqueo Modal (multicurrency)
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [countedByCurrency, setCountedByCurrency] = useState<Record<string, string>>({});
  const [closingNotes, setClosingNotes] = useState('');

  // Ensure openingBalancesInput keeps keys for supportedCurrencies
  useEffect(() => {
    setOpeningBalancesInput((prev) => {
      const next: Record<string, string> = {};
      for (const cur of supportedCurrencies) {
        next[cur] = prev[cur] ?? '0';
      }
      return next;
    });
    setMovCurrency((prev) => (supportedCurrencies.includes(prev) ? prev : baseCurrency));
  }, [supportedCurrencies, baseCurrency]);

  const fetchShiftForRegister = useCallback(
    async (registerId: string) => {
      setShiftLoading(true);
      try {
        const endpoint = registerId
          ? `/reports/cash-registers/current-shift?cashRegisterId=${encodeURIComponent(registerId)}`
          : '/reports/cash-registers/current-shift';
        const shiftData = await apiClient.get<any>(endpoint).catch(() => null);
        setShift(normalizeShift(shiftData, baseCurrency));
      } finally {
        setShiftLoading(false);
      }
    },
    [baseCurrency],
  );

  const fetchHistoryList = useCallback(
    async (filterRegisterId: string) => {
      const endpoint = filterRegisterId
        ? `/reports/cash-registers/history?cashRegisterId=${encodeURIComponent(filterRegisterId)}`
        : '/reports/cash-registers/history';
      const histData = await apiClient.get<any[]>(endpoint).catch(() => []);
      setHistory(normalizeHistory(histData, baseCurrency));
    },
    [baseCurrency],
  );

  const fetchAll = useCallback(
    async (preferredRegisterId?: string) => {
      setLoading(true);
      try {
        const [regsData, histData] = await Promise.all([
          apiClient.get<any[]>('/reports/cash-registers?includeInactive=true').catch(() => []),
          apiClient
            .get<any[]>(
              historyRegisterFilter
                ? `/reports/cash-registers/history?cashRegisterId=${encodeURIComponent(historyRegisterFilter)}`
                : '/reports/cash-registers/history',
            )
            .catch(() => []),
        ]);

        const normalizedRegs = Array.isArray(regsData) ? regsData.map(normalizeRegister) : [];
        setRegisters(normalizedRegs);
        setHistory(normalizeHistory(histData, baseCurrency));

        const activeRegs = normalizedRegs.filter((r) => r.isActive);
        const candidateId = preferredRegisterId || selectedRegisterId;
        const resolvedId =
          activeRegs.find((r) => r.id === candidateId)?.id || activeRegs[0]?.id || '';

        if (resolvedId !== selectedRegisterId) {
          setSelectedRegisterId(resolvedId);
        }

        const shiftEndpoint = resolvedId
          ? `/reports/cash-registers/current-shift?cashRegisterId=${encodeURIComponent(resolvedId)}`
          : '/reports/cash-registers/current-shift';
        const shiftData = await apiClient.get<any>(shiftEndpoint).catch(() => null);
        setShift(normalizeShift(shiftData, baseCurrency));
      } finally {
        setLoading(false);
      }
    },
    [baseCurrency, historyRegisterFilter, selectedRegisterId],
  );

  useEffect(() => {
    void fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectRegister = async (registerId: string) => {
    if (registerId === selectedRegisterId) return;
    setSelectedRegisterId(registerId);
    await fetchShiftForRegister(registerId);
  };

  const handleHistoryFilterChange = async (nextFilterId: string) => {
    setHistoryRegisterFilter(nextFilterId);
    await fetchHistoryList(nextFilterId);
  };

  const handleCreateRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiClient.post<any>('/reports/cash-registers', {
        name: regName.trim(),
        code: regCode.trim().toUpperCase(),
      });
      toast.success('Caja Registradora Creada', `${regName} (${regCode.toUpperCase()}) registrada.`);
      setRegName('');
      setRegCode('');
      setNewRegOpen(false);
      await fetchAll(created?.id);
    } catch (err: any) {
      toast.error('Error al crear caja', err?.message || 'Código duplicado o inválido.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditRegister = (reg: CashRegisterItem) => {
    setEditingRegId(reg.id);
    setEditRegName(reg.name);
    setEditRegCode(reg.code);
    setConfirmDeleteRegId(null);
  };

  const handleSaveRegisterEdit = async (regId: string) => {
    if (!editRegName.trim() || !editRegCode.trim()) {
      toast.error('Campos requeridos', 'Nombre y código de caja son obligatorios.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.patch(`/reports/cash-registers/${encodeURIComponent(regId)}`, {
        name: editRegName.trim(),
        code: editRegCode.trim().toUpperCase(),
      });
      toast.success('Caja Actualizada', 'Los datos de la caja fueron actualizados.');
      setEditingRegId(null);
      await fetchAll(selectedRegisterId);
    } catch (err: any) {
      toast.error('Error al actualizar caja', err?.message || 'No se pudo editar la caja.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRegisterActive = async (reg: CashRegisterItem) => {
    setSubmitting(true);
    try {
      await apiClient.patch(`/reports/cash-registers/${encodeURIComponent(reg.id)}`, {
        is_active: !reg.isActive,
      });
      toast.success(
        reg.isActive ? 'Caja Desactivada' : 'Caja Activada',
        `${reg.name} (${reg.code}) ahora está ${reg.isActive ? 'inactiva' : 'activa'}.`,
      );
      await fetchAll();
    } catch (err: any) {
      toast.error('Error al cambiar estado', err?.message || 'No se pudo actualizar la caja.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRegister = async (reg: CashRegisterItem) => {
    setSubmitting(true);
    try {
      await apiClient.delete(`/reports/cash-registers/${encodeURIComponent(reg.id)}`);
      toast.success('Caja Eliminada', `${reg.name} (${reg.code}) fue eliminada.`);
      setConfirmDeleteRegId(null);
      await fetchAll(selectedRegisterId === reg.id ? '' : selectedRegisterId);
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'La caja tiene sesiones asociadas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const openingBalances: Record<string, number> = {};
      for (const cur of supportedCurrencies) {
        const val = Number(openingBalancesInput[cur] || 0);
        if (Number.isNaN(val) || val < 0) {
          toast.error('Monto inválido', `El saldo inicial en ${cur} debe ser mayor o igual a 0.`);
          setSubmitting(false);
          return;
        }
        openingBalances[cur] = Number(val.toFixed(2));
      }

      const baseOpeningAmount = Number(openingBalances[baseCurrency] ?? 0);
      const opened = await apiClient.post<any>('/reports/cash-registers/open-shift', {
        cashRegisterId: selectedRegisterId || undefined,
        openingAmount: baseOpeningAmount,
        currency: baseCurrency,
        openingBalances,
      });

      toast.success('Turno de Caja Abierto', 'La caja registradora quedó operativa.');
      const nextRegId = opened?.cash_register_id || opened?.cashRegisterId || selectedRegisterId;
      await fetchAll(nextRegId);
    } catch (err: any) {
      toast.error('No se pudo abrir caja', err?.message || 'Error al abrir el turno.');
    } finally {
      setSubmitting(false);
    }
  };

  const openMovementModal = (presetType: CashMovementType = 'INCOME') => {
    setMovType(presetType);
    setMovCategory(MOVEMENT_CATEGORIES[presetType][0]);
    setMovCurrency(baseCurrency);
    setMovAmount('');
    setMovDescription('');
    setMovReference('');
    setMovementModalOpen(true);
  };

  const handleMovementTypeChange = (nextType: CashMovementType) => {
    setMovType(nextType);
    setMovCategory(MOVEMENT_CATEGORIES[nextType][0]);
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shift) return;
    const numericAmount = Number(movAmount);
    if (!numericAmount || numericAmount <= 0) {
      toast.error('Monto inválido', 'El monto del movimiento debe ser mayor a 0.');
      return;
    }
    if (!movDescription.trim()) {
      toast.error('Descripción requerida', 'Ingresa una descripción para el movimiento.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post(
        `/reports/cash-registers/sessions/${encodeURIComponent(shift.id)}/movements`,
        {
          type: movType,
          category: movCategory,
          description: movDescription.trim(),
          reference: movReference.trim() || undefined,
          amount: numericAmount,
          currency: movCurrency || baseCurrency,
        },
      );
      toast.success(
        'Movimiento Registrado',
        `${movType === 'INCOME' ? 'Ingreso' : movType === 'EXPENSE' ? 'Egreso' : 'Retiro'} de ${movCurrency} ${numericAmount.toFixed(2)} guardado.`,
      );
      setMovementModalOpen(false);
      await fetchShiftForRegister(shift.cashRegisterId || selectedRegisterId);
    } catch (err: any) {
      toast.error('Error al registrar movimiento', err?.message || 'No se pudo guardar el movimiento.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMovement = async (movementId: string) => {
    if (!shift) return;
    setDeletingMovementId(movementId);
    try {
      await apiClient.delete(
        `/reports/cash-registers/sessions/${encodeURIComponent(shift.id)}/movements/${encodeURIComponent(movementId)}`,
      );
      toast.success('Movimiento Eliminado', 'El movimiento manual fue anulado del turno.');
      await fetchShiftForRegister(shift.cashRegisterId || selectedRegisterId);
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'Solo Gerencia o Subgerencia puede eliminar.');
    } finally {
      setDeletingMovementId(null);
    }
  };

  const openCloseShiftModal = () => {
    if (!shift) return;
    const initialCounted: Record<string, string> = {};
    for (const row of shift.currencyBreakdown) {
      initialCounted[row.currency] = row.expected.toFixed(2);
    }
    setCountedByCurrency(initialCounted);
    setClosingNotes('');
    setCloseModalOpen(true);
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shift) return;
    setSubmitting(true);
    try {
      const countedMap: Record<string, number> = {};
      let consolidatedBase = 0;

      for (const row of shift.currencyBreakdown) {
        const val = Number(countedByCurrency[row.currency] || 0);
        if (Number.isNaN(val) || val < 0) {
          toast.error('Monto inválido', `El monto contado en ${row.currency} debe ser >= 0.`);
          setSubmitting(false);
          return;
        }
        countedMap[row.currency] = Number(val.toFixed(2));
        consolidatedBase += val * (row.exchangeRateToBase || 1);
      }

      await apiClient.post(`/reports/cash-registers/close-shift/${encodeURIComponent(shift.id)}`, {
        closingAmount: Number(consolidatedBase.toFixed(2)),
        countedByCurrency: countedMap,
        notes: closingNotes.trim() || undefined,
      });

      toast.success('Turno Cerrado', 'El arqueo multimoneda y cierre de caja fue registrado.');
      setCloseModalOpen(false);
      setClosingNotes('');
      await fetchAll(selectedRegisterId);
    } catch (err: any) {
      toast.error('Error al cerrar caja', err?.message || 'No fue posible cerrar el turno.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeRegisters = registers.filter((r) => r.isActive);
  const selectedRegister =
    activeRegisters.find((r) => r.id === selectedRegisterId) || activeRegisters[0] || null;

  const estimatedBaseOpening = useMemo(() => {
    return supportedCurrencies.reduce((sum, cur) => {
      const amount = Number(openingBalancesInput[cur] || 0) || 0;
      const rate = exchangeRateByCurrency[cur] ?? 1;
      return sum + amount * rate;
    }, 0);
  }, [openingBalancesInput, supportedCurrencies, exchangeRateByCurrency]);

  const movements = shift?.transactions || [];
  const totalInflowsBase =
    (shift?.totalCashCollected ?? 0) + (shift?.totalManualIncome ?? 0);
  const totalOutflowsBase =
    (shift?.totalManualExpense ?? 0) + (shift?.totalWithdrawals ?? 0);
  const expectedBase = shift?.expectedClosingAmount ?? shift?.openingAmount ?? 0;

  const breakdownRows = useMemo(() => {
    if (!shift) return [];
    return shift.currencyBreakdown.length > 0
      ? shift.currencyBreakdown
      : [
          {
            currency: baseCurrency,
            opening: shift.openingAmount,
            cashPayments: shift.totalCashCollected,
            manualIncomes: shift.totalManualIncome,
            manualExpenses: shift.totalManualExpense,
            withdrawals: shift.totalWithdrawals,
            expected: expectedBase,
            exchangeRateToBase: 1,
            expectedInBase: expectedBase,
          },
        ];
  }, [shift, baseCurrency, expectedBase]);

  const consolidatedCountedBase = useMemo(() => {
    return breakdownRows.reduce((sum, row) => {
      const val = Number(countedByCurrency[row.currency] || 0) || 0;
      return sum + val * (row.exchangeRateToBase || 1);
    }, 0);
  }, [breakdownRows, countedByCurrency]);

  const consolidatedDiffBase = consolidatedCountedBase - expectedBase;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Caja Chica & Turnos
            </h1>
            <Badge variant={shift?.status === 'OPEN' ? 'success' : 'outline'}>
              {shift?.status === 'OPEN'
                ? `Turno Abierto · ${shift.cashRegisterCode || shift.cashRegister || 'Caja'}`
                : selectedRegister
                ? `${selectedRegister.code} · Cerrada`
                : 'Caja Cerrada'}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Operación multicaja, movimientos de efectivo y arqueo multimoneda para {hotelName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {shift?.status === 'OPEN' && activeTab === 'current' && (
            <Button
              type="button"
              size="sm"
              onClick={() => openMovementModal('INCOME')}
              className="h-9 text-xs gap-1.5 font-bold bg-amber-500 hover:bg-amber-600 text-slate-950"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Movimiento</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setManageRegsOpen(true)}
            className="h-9 text-xs gap-1.5 font-semibold"
          >
            <Settings2 className="w-3.5 h-3.5 text-muted-foreground" />
            <span>Administrar Cajas</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setNewRegOpen(true)}
            className="h-9 text-xs gap-1.5 font-semibold"
          >
            <Plus className="w-3.5 h-3.5 text-amber-500" />
            <span>+ Nueva Caja</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchAll(selectedRegisterId)}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </div>

      {/* Multicaja Selector Strip */}
      {activeRegisters.length > 0 && (
        <div className="flex flex-wrap gap-2.5">
          {activeRegisters.map((reg) => {
            const isSelected = reg.id === (selectedRegister?.id || selectedRegisterId);
            const isOpen = Boolean(reg.openSession);
            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => void handleSelectRegister(reg.id)}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-all min-w-[190px] flex-1 sm:flex-initial ${
                  isSelected
                    ? 'border-amber-500 bg-amber-500/10 shadow-sm ring-1 ring-amber-500/40'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-foreground font-mono">
                    {reg.code}
                  </span>
                  <Badge variant={isOpen ? 'success' : 'outline'} className="text-[10px] px-2 py-0">
                    {isOpen ? 'Abierta' : 'Cerrada'}
                  </Badge>
                </div>
                <div className="text-xs font-semibold text-foreground truncate mt-0.5">
                  {reg.name}
                </div>
                <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {isOpen
                    ? `Operador: ${reg.openSession?.operatorName || 'Operador'}`
                    : 'Sin turno activo'}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('current')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
            activeTab === 'current'
              ? 'bg-amber-500 text-slate-950 border-amber-500'
              : 'bg-card text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>Turno Actual</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
            activeTab === 'history'
              ? 'bg-amber-500 text-slate-950 border-amber-500'
              : 'bg-card text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Historial de Turnos Cerrados ({history.length})</span>
        </button>
      </div>

      {loading || shiftLoading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Consultando cajas y turnos...</span>
          </CardContent>
        </Card>
      ) : activeTab === 'current' ? (
        !shift ? (
          <Card className="border border-dashed border-border bg-card rounded-2xl max-w-2xl mx-auto">
            <CardContent className="p-6 sm:p-8 space-y-5">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-base font-bold text-foreground">
                  {selectedRegister
                    ? `${selectedRegister.name} (${selectedRegister.code}) · Turno Cerrado`
                    : 'Caja Cerrada · Sin Turno Activo'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {activeRegisters.length > 0
                    ? 'Ingresa el fondo inicial por cada moneda habilitada para iniciar operaciones en esta caja.'
                    : 'Ingresa el fondo inicial por moneda (se creará Caja Principal CAJA-01 automáticamente).'}
                </p>
              </div>

              <form onSubmit={handleOpenShift} className="space-y-4">
                {activeRegisters.length > 0 && (
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Caja Registradora
                    </label>
                    <select
                      value={selectedRegisterId}
                      onChange={(e) => void handleSelectRegister(e.target.value)}
                      className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
                    >
                      {activeRegisters.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.code}) {r.openSession ? '— Abierta' : '— Cerrada'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Fondos Iniciales por Divisa
                    </label>
                    {supportedCurrencies.length > 1 && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        Total equiv.: {baseCurrency} {estimatedBaseOpening.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div
                    className={`grid gap-3 ${
                      supportedCurrencies.length === 1
                        ? 'grid-cols-1'
                        : supportedCurrencies.length === 2
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-1 sm:grid-cols-3'
                    }`}
                  >
                    {supportedCurrencies.map((cur) => {
                      const isBase = cur === baseCurrency;
                      return (
                        <div
                          key={cur}
                          className="p-3 rounded-xl border border-border bg-muted/20 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold font-mono text-foreground">{cur}</span>
                            {isBase && (
                              <Badge variant="gold" className="text-[10px] px-1.5 py-0">
                                Moneda Base
                              </Badge>
                            )}
                          </div>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={openingBalancesInput[cur] ?? '0'}
                            onChange={(e) =>
                              setOpeningBalancesInput((prev) => ({
                                ...prev,
                                [cur]: e.target.value,
                              }))
                            }
                            placeholder={`0.00 (${cur})`}
                            className="h-9 text-xs font-mono font-bold"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-10 gap-1.5"
                >
                  <Unlock className="w-4 h-4" />
                  <span>{submitting ? 'Abriendo Turno...' : 'Abrir Turno de Caja'}</span>
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Shift Operator & Action Strip */}
            <Card className="border-border bg-card">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground">Caja Activa: </span>
                    <span className="font-bold text-foreground">
                      {shift.cashRegister}
                      {shift.cashRegisterCode ? ` (${shift.cashRegisterCode})` : ''}
                    </span>
                  </div>
                  <span className="text-border hidden sm:inline">|</span>
                  <div>
                    <span className="text-muted-foreground">Operador: </span>
                    <span className="font-bold text-foreground">{shift.operatorName}</span>
                  </div>
                  {shift.openedAt && (
                    <>
                      <span className="text-border hidden sm:inline">|</span>
                      <div>
                        <span className="text-muted-foreground">Apertura: </span>
                        <span className="font-mono text-foreground">
                          {formatDateTime(shift.openedAt)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openMovementModal('INCOME')}
                    className="text-xs font-bold gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-500" />
                    <span>+ Movimiento</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={submitting}
                    onClick={openCloseShiftModal}
                    className="text-xs font-bold gap-1.5"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>Arqueo y Cierre</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* 4 KPIs in Base Currency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">
                    Apertura Base
                  </span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-foreground mt-1">
                    {baseCurrency} {shift.openingAmount.toFixed(2)}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Fondo inicial consolidado
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">
                    Ingresos ({baseCurrency})
                  </span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                    +{baseCurrency} {totalInflowsBase.toFixed(2)}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                    Folios: {shift.totalCashCollected.toFixed(2)} · Manual: {shift.totalManualIncome.toFixed(2)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">
                    Egresos y Retiros ({baseCurrency})
                  </span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1">
                    -{baseCurrency} {totalOutflowsBase.toFixed(2)}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                    Gastos: {shift.totalManualExpense.toFixed(2)} · Retiros: {shift.totalWithdrawals.toFixed(2)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">
                    Saldo Esperado Base
                  </span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
                    {baseCurrency} {expectedBase.toFixed(2)}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Consolidado a moneda sede
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Live Multicurrency Breakdown Card */}
            <Card className="border-border bg-card overflow-hidden">
              <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-500" />
                  <span>Desglose por Divisa en Vivo</span>
                </CardTitle>
                <span className="text-[11px] text-muted-foreground">
                  Moneda base: <strong className="font-mono text-foreground">{baseCurrency}</strong>
                </span>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                    <tr>
                      <th className="p-3">Divisa</th>
                      <th className="p-3 text-right">Apertura</th>
                      <th className="p-3 text-right">Cobros Folio</th>
                      <th className="p-3 text-right">Ingresos Man.</th>
                      <th className="p-3 text-right">Egresos</th>
                      <th className="p-3 text-right">Retiros</th>
                      <th className="p-3 text-right">Esperado en Divisa</th>
                      <th className="p-3 text-right">Equiv. {baseCurrency}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {breakdownRows.map((row) => (
                      <tr key={row.currency} className="hover:bg-muted/20">
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <Badge variant={row.currency === baseCurrency ? 'gold' : 'outline'} className="font-mono text-[10px]">
                              {row.currency}
                            </Badge>
                            {row.currency !== baseCurrency && (
                              <span className="text-[10px] font-mono text-muted-foreground">
                                TC {row.exchangeRateToBase.toFixed(3)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono">{row.opening.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          +{row.cashPayments.toFixed(2)}
                        </td>
                        <td className="p-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          +{row.manualIncomes.toFixed(2)}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-600 dark:text-rose-400">
                          -{row.manualExpenses.toFixed(2)}
                        </td>
                        <td className="p-3 text-right font-mono text-amber-600 dark:text-amber-400">
                          -{row.withdrawals.toFixed(2)}
                        </td>
                        <td className="p-3 text-right font-mono font-extrabold text-foreground">
                          {row.currency} {row.expected.toFixed(2)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {baseCurrency} {row.expectedInBase.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Unified Movements & Cash Payments Table */}
            <Card className="border-border bg-card overflow-hidden">
              <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-amber-500" />
                  <span>Movimientos de Caja del Turno ({movements.length})</span>
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openMovementModal('INCOME')}
                  className="h-8 text-xs gap-1 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-500" />
                  <span>Registrar Movimiento</span>
                </Button>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {movements.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    Aún no se registran movimientos en el turno actual. Los pagos en efectivo de Folios y movimientos manuales aparecerán aquí.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="p-3">Fecha / Hora</th>
                        <th className="p-3">Origen / Tipo</th>
                        <th className="p-3">Categoría</th>
                        <th className="p-3">Descripción / Referencia</th>
                        <th className="p-3 text-right">Monto</th>
                        <th className="p-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {movements.map((m) => {
                        const isOutflow = m.type === 'EXPENSE' || m.type === 'WITHDRAWAL';
                        const isWithdrawal = m.type === 'WITHDRAWAL';
                        const sign = isOutflow ? '-' : '+';
                        const amountColor = !isOutflow
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isWithdrawal
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400';

                        const badgeInfo =
                          m.source === 'FOLIO_PAYMENT'
                            ? { label: 'Folio/POS', variant: 'info' as const }
                            : m.type === 'INCOME'
                            ? { label: 'Ingreso', variant: 'success' as const }
                            : m.type === 'WITHDRAWAL'
                            ? { label: 'Retiro', variant: 'warning' as const }
                            : { label: 'Egreso', variant: 'destructive' as const };

                        const showBaseDiffers =
                          m.currency !== m.baseCurrency &&
                          m.baseAmount !== undefined &&
                          !Number.isNaN(m.baseAmount);

                        return (
                          <tr key={m.id} className="hover:bg-muted/20">
                            <td className="p-3 font-mono text-muted-foreground whitespace-nowrap">
                              {m.createdAt}
                            </td>
                            <td className="p-3">
                              <Badge variant={badgeInfo.variant} className="text-[10px] font-semibold">
                                {m.source === 'FOLIO_PAYMENT' ? (
                                  <Receipt className="w-3 h-3" />
                                ) : m.type === 'INCOME' ? (
                                  <ArrowDownCircle className="w-3 h-3" />
                                ) : m.type === 'WITHDRAWAL' ? (
                                  <Vault className="w-3 h-3" />
                                ) : (
                                  <ArrowUpCircle className="w-3 h-3" />
                                )}
                                <span>{badgeInfo.label}</span>
                              </Badge>
                            </td>
                            <td className="p-3 text-muted-foreground font-medium">
                              {m.category}
                            </td>
                            <td className="p-3">
                              <div className="font-semibold text-foreground">{m.description}</div>
                              {m.reference && (
                                <div className="text-[11px] font-mono text-muted-foreground">
                                  Ref: {m.reference}
                                </div>
                              )}
                            </td>
                            <td className={`p-3 text-right font-mono font-bold whitespace-nowrap ${amountColor}`}>
                              <div>
                                {sign}
                                {m.currency} {m.amount.toFixed(2)}
                              </div>
                              {showBaseDiffers && (
                                <div className="text-[10px] font-normal text-muted-foreground">
                                  ≈ {sign}
                                  {m.baseCurrency} {m.baseAmount!.toFixed(2)}
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-right">
                              {m.deletable ? (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  disabled={deletingMovementId === m.id}
                                  onClick={() => void handleDeleteMovement(m.id)}
                                  title="Eliminar movimiento manual"
                                  className="h-7 w-7 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400"
                                >
                                  {deletingMovementId === m.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </Button>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>
        )
      ) : (
        /* History Tab */
        <Card className="border-border bg-card overflow-hidden">
          <CardHeader className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <History className="w-4 h-4 text-amber-500" />
              <span>Historial de Turnos Cerrados ({history.length})</span>
            </CardTitle>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
                Filtrar por caja:
              </label>
              <select
                value={historyRegisterFilter}
                onChange={(e) => void handleHistoryFilterChange(e.target.value)}
                className="h-8 rounded-md border border-input bg-background text-foreground px-2.5 text-xs min-w-[180px]"
              >
                <option value="">Todas las cajas</option>
                {registers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code}){!r.isActive ? ' · Inactiva' : ''}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {history.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">
                Aún no hay turnos cerrados para el filtro seleccionado.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr>
                    <th className="p-3">Caja</th>
                    <th className="p-3">Operador</th>
                    <th className="p-3">Apertura / Cierre</th>
                    <th className="p-3 text-right">Inicial</th>
                    <th className="p-3 text-right">Esperado</th>
                    <th className="p-3 text-right">Contado</th>
                    <th className="p-3 text-right">Diferencia</th>
                    <th className="p-3">Resumen Divisas & Notas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {history.map((h) => (
                    <tr key={h.id} className="hover:bg-muted/20 align-top">
                      <td className="p-3">
                        <div className="font-bold text-foreground">{h.cashRegister}</div>
                        {h.cashRegisterCode && (
                          <div className="text-[10px] font-mono text-muted-foreground">
                            {h.cashRegisterCode}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-foreground">{h.operatorName}</td>
                      <td className="p-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {h.openedAt} → {h.closedAt}
                      </td>
                      <td className="p-3 text-right font-mono whitespace-nowrap">
                        {h.currency} {h.openingAmount.toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-mono whitespace-nowrap">
                        {h.currency} {h.expectedClosingAmount.toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-foreground whitespace-nowrap">
                        {h.currency} {h.closingAmount.toFixed(2)}
                      </td>
                      <td
                        className={`p-3 text-right font-mono font-bold whitespace-nowrap ${
                          Math.abs(h.difference) < 0.01
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : h.difference > 0
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {h.difference >= 0 ? '+' : ''}
                        {h.currency} {h.difference.toFixed(2)}
                      </td>
                      <td className="p-3 min-w-[210px] space-y-1.5">
                        {h.currencySummary.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {h.currencySummary.map((cs) => (
                              <Badge
                                key={cs.currency}
                                variant="outline"
                                className="text-[10px] font-mono px-2 py-0.5"
                              >
                                {cs.currency}:{' '}
                                {cs.counted !== undefined
                                  ? cs.counted.toFixed(2)
                                  : cs.expected.toFixed(2)}
                                {cs.difference !== undefined && Math.abs(cs.difference) >= 0.01
                                  ? ` (${cs.difference > 0 ? '+' : ''}${cs.difference.toFixed(2)})`
                                  : ''}
                              </Badge>
                            ))}
                          </div>
                        )}
                        {h.closingNotes ? (
                          <p className="text-[11px] text-muted-foreground italic">
                            “{h.closingNotes}”
                          </p>
                        ) : (
                          h.currencySummary.length === 0 && (
                            <span className="text-[11px] text-muted-foreground">—</span>
                          )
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

      {/* Modal: New Cash Register */}
      <Modal
        isOpen={newRegOpen}
        onClose={() => setNewRegOpen(false)}
        title="Nueva Caja Registradora"
        description="Registra un punto de cobro físico (ej. Caja Principal Recepción, Caja Bar)."
        maxWidth="md"
      >
        <form onSubmit={handleCreateRegister} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Nombre *</label>
            <Input
              required
              placeholder="ej. Caja Principal Recepción"
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Código *</label>
            <Input
              required
              placeholder="ej. CAJA-01"
              value={regCode}
              onChange={(e) => setRegCode(e.target.value.toUpperCase())}
              className="h-9 text-xs font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setNewRegOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {submitting ? 'Guardando...' : 'Crear Caja'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Manage Cash Registers */}
      <Modal
        isOpen={manageRegsOpen}
        onClose={() => {
          setManageRegsOpen(false);
          setEditingRegId(null);
          setConfirmDeleteRegId(null);
        }}
        title="Administrar Cajas Registradoras"
        description="Edita nombre o código, activa/desactiva cajas o elimina cajas sin historial de sesiones."
        maxWidth="2xl"
      >
        <div className="space-y-3 text-xs">
          {registers.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground border border-dashed border-border rounded-xl">
              No hay cajas registradoras creadas todavía.
            </div>
          ) : (
            <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
              {registers.map((reg) => {
                const isEditing = editingRegId === reg.id;
                const isConfirmingDelete = confirmDeleteRegId === reg.id;
                const canDelete = reg.sessionsCount === 0 && !reg.openSession;

                return (
                  <div
                    key={reg.id}
                    className="p-3 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    {isEditing ? (
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={editRegName}
                          onChange={(e) => setEditRegName(e.target.value)}
                          placeholder="Nombre de caja"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={editRegCode}
                          onChange={(e) => setEditRegCode(e.target.value.toUpperCase())}
                          placeholder="Código"
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-foreground">{reg.name}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {reg.code}
                          </Badge>
                          <Badge variant={reg.isActive ? 'success' : 'outline'} className="text-[10px]">
                            {reg.isActive ? 'Activa' : 'Inactiva'}
                          </Badge>
                          {reg.openSession && (
                            <Badge variant="warning" className="text-[10px]">
                              Turno Abierto
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {reg.sessionsCount} sesión(es) registrada(s)
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isEditing ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={submitting}
                            onClick={() => void handleSaveRegisterEdit(reg.id)}
                            className="h-8 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Guardar</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingRegId(null)}
                            className="h-8 px-2.5 text-xs"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      ) : isConfirmingDelete ? (
                        <>
                          <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold mr-1">
                            ¿Eliminar?
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={submitting}
                            onClick={() => void handleDeleteRegister(reg)}
                            className="h-7 px-2.5 text-[11px] font-bold"
                          >
                            Sí
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmDeleteRegId(null)}
                            className="h-7 px-2.5 text-[11px]"
                          >
                            No
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startEditRegister(reg)}
                            className="h-8 px-2.5 text-xs gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Editar</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={submitting || Boolean(reg.openSession && reg.isActive)}
                            title={
                              reg.openSession && reg.isActive
                                ? 'Cierra el turno activo antes de desactivar esta caja'
                                : reg.isActive
                                ? 'Desactivar caja'
                                : 'Activar caja'
                            }
                            onClick={() => void handleToggleRegisterActive(reg)}
                            className="h-8 px-2.5 text-xs gap-1"
                          >
                            <Power className="w-3 h-3" />
                            <span>{reg.isActive ? 'Desactivar' : 'Activar'}</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={!canDelete || submitting}
                            title={
                              canDelete
                                ? 'Eliminar caja sin sesiones'
                                : 'No se puede eliminar porque tiene sesiones registradas'
                            }
                            onClick={() => setConfirmDeleteRegId(reg.id)}
                            className="h-8 w-8 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setManageRegsOpen(false)}
            >
              Cerrar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Register Manual Movement */}
      <Modal
        isOpen={movementModalOpen}
        onClose={() => setMovementModalOpen(false)}
        title="Registrar Movimiento de Caja"
        description={`Turno activo en ${shift?.cashRegister || 'Caja'} · Registra ingresos, egresos o retiros a bóveda.`}
        maxWidth="md"
      >
        <form onSubmit={handleCreateMovement} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1.5">
              Tipo de Movimiento *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleMovementTypeChange('INCOME')}
                className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                  movType === 'INCOME'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                <ArrowDownCircle className="w-4 h-4" />
                <span>Ingreso</span>
              </button>
              <button
                type="button"
                onClick={() => handleMovementTypeChange('EXPENSE')}
                className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                  movType === 'EXPENSE'
                    ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-bold'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4" />
                <span>Egreso</span>
              </button>
              <button
                type="button"
                onClick={() => handleMovementTypeChange('WITHDRAWAL')}
                className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                  movType === 'WITHDRAWAL'
                    ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                <Vault className="w-4 h-4" />
                <span>Retiro Bóveda</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Categoría *</label>
              <select
                value={movCategory}
                onChange={(e) => setMovCategory(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
              >
                {MOVEMENT_CATEGORIES[movType].map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Moneda *</label>
              <select
                value={movCurrency}
                onChange={(e) => setMovCurrency(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs font-mono"
              >
                {supportedCurrencies.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Monto ({movCurrency}) *
            </label>
            <Input
              type="number"
              min={0.01}
              step="0.01"
              required
              placeholder="0.00"
              value={movAmount}
              onChange={(e) => setMovAmount(e.target.value)}
              className="h-9 text-xs font-mono font-bold"
            />
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Descripción *
            </label>
            <Input
              required
              maxLength={300}
              placeholder={
                movType === 'INCOME'
                  ? 'ej. Reposición de sencillo por Gerencia'
                  : movType === 'WITHDRAWAL'
                  ? 'ej. Retiro de exceso de efectivo a bóveda'
                  : 'ej. Compra de agua mineral para recepción'
              }
              value={movDescription}
              onChange={(e) => setMovDescription(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Referencia / Comprobante (opcional)
            </label>
            <Input
              maxLength={100}
              placeholder="ej. REC-0041 / VALE-12"
              value={movReference}
              onChange={(e) => setMovReference(e.target.value)}
              className="h-9 text-xs font-mono"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMovementModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {submitting ? 'Guardando...' : 'Registrar Movimiento'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Multicurrency Arqueo & Close Shift */}
      <Modal
        isOpen={closeModalOpen}
        onClose={() => setCloseModalOpen(false)}
        title="Arqueo y Cierre de Turno de Caja"
        description="Ingresa el efectivo físico contado por cada moneda para calcular las diferencias y cerrar el turno."
        maxWidth="lg"
      >
        <form onSubmit={handleCloseShift} className="space-y-4 text-xs">
          <div className="space-y-3">
            {breakdownRows.map((row) => {
              const countedVal = Number(countedByCurrency[row.currency] || 0) || 0;
              const diffVal = countedVal - row.expected;
              const isExact = Math.abs(diffVal) < 0.01;

              return (
                <div
                  key={row.currency}
                  className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={row.currency === baseCurrency ? 'gold' : 'outline'}
                        className="font-mono text-[11px]"
                      >
                        {row.currency}
                      </Badge>
                      <span className="text-muted-foreground">
                        Esperado:{' '}
                        <strong className="font-mono text-foreground">
                          {row.currency} {row.expected.toFixed(2)}
                        </strong>
                      </span>
                    </div>
                    <Badge
                      variant={isExact ? 'success' : diffVal > 0 ? 'info' : 'destructive'}
                      className="font-mono text-[10px]"
                    >
                      {isExact
                        ? 'Cuadre Exacto'
                        : `${diffVal > 0 ? 'Sobrante +' : 'Faltante '}${row.currency} ${diffVal.toFixed(2)}`}
                    </Badge>
                  </div>

                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">
                      Contado Real ({row.currency}) *
                    </label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={countedByCurrency[row.currency] ?? ''}
                      onChange={(e) =>
                        setCountedByCurrency((prev) => ({
                          ...prev,
                          [row.currency]: e.target.value,
                        }))
                      }
                      className="h-9 text-sm font-mono font-bold"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Consolidated Base Summary */}
          <div
            className={`p-3.5 rounded-xl border space-y-1.5 ${
              Math.abs(consolidatedDiffBase) < 0.01
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : consolidatedDiffBase > 0
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div className="flex justify-between text-[11px]">
              <span>Esperado Consolidado ({baseCurrency}):</span>
              <span className="font-mono font-bold">
                {baseCurrency} {expectedBase.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span>Contado Consolidado ({baseCurrency}):</span>
              <span className="font-mono font-bold">
                {baseCurrency} {consolidatedCountedBase.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-1 border-t border-current/20">
              <span className="font-bold">
                {Math.abs(consolidatedDiffBase) < 0.01
                  ? 'Cuadre Consolidado Exacto'
                  : consolidatedDiffBase > 0
                  ? 'Sobrante Consolidado'
                  : 'Faltante Consolidado'}
              </span>
              <span className="font-mono font-extrabold text-sm">
                {consolidatedDiffBase >= 0 ? '+' : ''}
                {baseCurrency} {consolidatedDiffBase.toFixed(2)}
              </span>
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Observaciones de cierre (opcional)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="ej. Cuadre conforme del turno tarde; billetes verificados."
              className="w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setCloseModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" variant="destructive" disabled={submitting} className="font-bold">
              {submitting ? 'Cerrando Turno...' : 'Confirmar Cierre de Turno'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
