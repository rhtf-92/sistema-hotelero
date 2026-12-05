'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Modal } from '../ui/modal';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { useToast } from '../ui/toast';
import { apiClient } from '../../lib/api-client';
import {
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  CalendarClock,
  Receipt,
  XCircle,
} from 'lucide-react';

export interface CancelBookingModalProps {
  isOpen: boolean;
  bookingId: string;
  bookingCode: string;
  guestName?: string;
  canWaivePenalty?: boolean;
  onClose: () => void;
  onCancelled: () => void;
}

interface CancellationPreview {
  reservationId: string;
  reservationCode: string;
  status: string;
  checkInDate: string;
  currency: string;
  reservationTotal: number;
  daysUntilCheckIn: number;
  hasPolicy: boolean;
  policy: {
    id: string;
    name: string;
    description?: string | null;
    penalty_percentage?: number;
    penaltyPercentage?: number;
    days_before_checkin?: number;
    daysBeforeCheckin?: number;
  } | null;
  isFreeCancellation: boolean;
  appliedPenaltyPercentage: number;
  penaltyAmount: number;
  nonRoomCharges: number;
  totalPaid: number;
  refundDue: number;
  balanceDue: number;
  canWaivePenalty?: boolean;
}

export function CancelBookingModal({
  isOpen,
  bookingId,
  bookingCode,
  guestName,
  canWaivePenalty = false,
  onClose,
  onCancelled,
}: CancelBookingModalProps) {
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CancellationPreview | null>(null);
  const [reason, setReason] = useState('');
  const [waivePenalty, setWaivePenalty] = useState(false);

  const loadPreview = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<CancellationPreview>(
        `/bookings/${encodeURIComponent(bookingId)}/cancellation-preview`,
      );
      setPreview(data);
    } catch (err: any) {
      setPreview(null);
      setError(err?.message || 'No se pudo obtener la vista previa de cancelación.');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (!isOpen || !bookingId) {
      setPreview(null);
      setError(null);
      setReason('');
      setWaivePenalty(false);
      return;
    }
    setReason('');
    setWaivePenalty(false);
    void loadPreview();
  }, [isOpen, bookingId, loadPreview]);

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingId) return;
    setSubmitting(true);
    try {
      const res = await apiClient.post<any>(
        `/bookings/${encodeURIComponent(bookingId)}/cancel`,
        {
          reason: reason.trim() || undefined,
          waivePenalty: Boolean(waivePenalty && canWaivePenalty),
        },
      );
      const summary = res?.cancellationSummary;
      const cur = summary?.currency || preview?.currency || 'PEN';
      const finalPenalty = Number(summary?.finalPenaltyAmount ?? 0);
      const refundDue = Number(summary?.refundDue ?? 0);
      const balanceDue = Number(summary?.balanceDue ?? 0);

      let detailMsg = `Reserva ${bookingCode} cancelada.`;
      if (summary?.waived) {
        detailMsg += ' Penalidad exonerada por Gerencia.';
      } else if (finalPenalty > 0) {
        detailMsg += ` Penalidad aplicada: ${cur} ${finalPenalty.toFixed(2)}.`;
      } else {
        detailMsg += ' Cancelación gratuita sin penalidad.';
      }
      if (refundDue > 0) {
        detailMsg += ` Saldo a devolver: ${cur} ${refundDue.toFixed(2)}.`;
      } else if (balanceDue > 0) {
        detailMsg += ` Saldo pendiente: ${cur} ${balanceDue.toFixed(2)}.`;
      }

      toast.success('Reserva cancelada', detailMsg);
      onCancelled();
      onClose();
    } catch (err: any) {
      toast.error('No se pudo cancelar la reserva', err?.message || 'Ocurrió un error al cancelar.');
    } finally {
      setSubmitting(false);
    }
  };

  const currency = preview?.currency || 'PEN';
  const rawPenalty = Number(preview?.penaltyAmount ?? 0);
  const effectiveWaived = Boolean(waivePenalty && canWaivePenalty && rawPenalty > 0);
  const effectivePenalty = effectiveWaived ? 0 : rawPenalty;
  const nonRoomCharges = Number(preview?.nonRoomCharges ?? 0);
  const totalPaid = Number(preview?.totalPaid ?? 0);
  const effectiveTotalAfterCancel = Number((nonRoomCharges + effectivePenalty).toFixed(2));
  const effectiveRefundDue = Number(Math.max(0, totalPaid - effectiveTotalAfterCancel).toFixed(2));
  const effectiveBalanceDue = Number(Math.max(0, effectiveTotalAfterCancel - totalPaid).toFixed(2));

  const daysUntilCheckIn = preview?.daysUntilCheckIn ?? 0;
  const daysLabel =
    daysUntilCheckIn > 1
      ? `Faltan ${daysUntilCheckIn} días para el check-in`
      : daysUntilCheckIn === 1
        ? 'Falta 1 día para el check-in'
        : daysUntilCheckIn === 0
          ? 'Check-in es hoy'
          : `Check-in vencido (${Math.abs(daysUntilCheckIn)} día(s))`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Cancelar Reserva ${bookingCode}`}
      description={
        guestName
          ? `Revisa el impacto financiero y política de cancelación para ${guestName}.`
          : 'Revisa el impacto financiero y política de cancelación antes de confirmar.'
      }
      maxWidth="lg"
    >
      {loading ? (
        <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
          <span>Calculando política de cancelación y estado del folio...</span>
        </div>
      ) : error ? (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">No se pudo cargar la evaluación de cancelación</p>
              <p className="mt-0.5 opacity-90">{error}</p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cerrar
            </Button>
            <Button type="button" size="sm" onClick={() => void loadPreview()}>
              Reintentar
            </Button>
          </div>
        </div>
      ) : preview ? (
        <form onSubmit={handleConfirmCancel} className="space-y-4 text-xs">
          {/* Policy & Status Summary */}
          <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                  Política Aplicada
                </span>
                <p className="text-sm font-bold text-foreground">
                  {preview.hasPolicy && preview.policy
                    ? preview.policy.name
                    : 'Sin política de cancelación asignada'}
                </p>
                {preview.policy?.description && (
                  <p className="text-[11px] text-muted-foreground">{preview.policy.description}</p>
                )}
              </div>

              {preview.isFreeCancellation || effectiveWaived ? (
                <Badge variant="success" className="text-[11px] font-bold px-2.5 py-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{effectiveWaived ? 'Penalidad Exonerada' : 'Cancelación Gratuita'}</span>
                </Badge>
              ) : (
                <Badge
                  variant={preview.appliedPenaltyPercentage >= 50 ? 'destructive' : 'warning'}
                  className="text-[11px] font-bold px-2.5 py-1"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Penalidad {preview.appliedPenaltyPercentage}%</span>
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-border/60 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <CalendarClock className="w-3.5 h-3.5 text-amber-500" />
                {daysLabel} ({preview.checkInDate})
              </span>
              {preview.hasPolicy && preview.policy && (
                <span>
                  Ventana gratuita:{' '}
                  <strong className="text-foreground">
                    {preview.policy.days_before_checkin ?? preview.policy.daysBeforeCheckin ?? 0} día(s) antes
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Financial Breakdown */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border bg-muted/20 flex items-center gap-1.5 font-bold text-foreground">
              <Receipt className="w-3.5 h-3.5 text-amber-500" />
              <span>Desglose Financiero de Cancelación</span>
            </div>
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Total Reserva</span>
                <span className="font-mono font-semibold text-foreground">
                  {currency} {Number(preview.reservationTotal).toFixed(2)}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  Penalidad Calculada
                  {preview.appliedPenaltyPercentage > 0 ? ` (${preview.appliedPenaltyPercentage}%)` : ''}
                </span>
                <div className="font-mono font-bold flex items-center gap-2">
                  {effectiveWaived && rawPenalty > 0 && (
                    <span className="line-through text-muted-foreground font-normal">
                      {currency} {rawPenalty.toFixed(2)}
                    </span>
                  )}
                  <span
                    className={
                      effectivePenalty > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    {currency} {effectivePenalty.toFixed(2)}
                  </span>
                </div>
              </div>

              {nonRoomCharges > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Otros Consumos en Folio</span>
                  <span className="font-mono font-semibold text-foreground">
                    {currency} {nonRoomCharges.toFixed(2)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Pagado en Folio</span>
                <span className="font-mono font-semibold text-foreground">
                  {currency} {totalPaid.toFixed(2)}
                </span>
              </div>

              <div className="pt-2.5 border-t border-border flex items-center justify-between">
                {effectiveBalanceDue > 0 ? (
                  <>
                    <span className="font-bold text-amber-700 dark:text-amber-300">
                      Saldo Pendiente por Penalidad
                    </span>
                    <span className="font-mono text-sm font-black text-amber-600 dark:text-amber-400">
                      {currency} {effectiveBalanceDue.toFixed(2)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      Saldo a Devolver
                    </span>
                    <span className="font-mono text-sm font-black text-emerald-600 dark:text-emerald-400">
                      {currency} {effectiveRefundDue.toFixed(2)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Management Waiver Option */}
          {rawPenalty > 0 && canWaivePenalty && (
            <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 cursor-pointer">
              <input
                type="checkbox"
                checked={waivePenalty}
                onChange={(e) => setWaivePenalty(e.target.checked)}
                className="mt-0.5 rounded border-border"
              />
              <div className="space-y-0.5">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Exonerar penalidad (Gerencia)</span>
                </span>
                <span className="text-[11px] text-muted-foreground block">
                  Anula el cargo de penalidad de {currency} {rawPenalty.toFixed(2)} al cancelar la reserva.
                </span>
              </div>
            </label>
          )}

          {/* Cancellation Reason */}
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Motivo de cancelación
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Huésped reprogramó su vuelo o solicitó anulación dentro del plazo..."
              className="w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
              Volver
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold gap-1.5"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
              <span>{submitting ? 'Cancelando...' : 'Confirmar Cancelación'}</span>
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
