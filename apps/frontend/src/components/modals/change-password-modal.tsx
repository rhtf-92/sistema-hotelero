'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '../ui/modal';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { useToast } from '../ui/toast';
import { apiClient, ApiError } from '../../lib/api-client';
import { cn } from '../../lib/utils';

export interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (passwordChangedAt?: string | null) => void;
}

interface PasswordRequirement {
  id: string;
  label: string;
  met: boolean;
}

export function ChangePasswordModal({
  isOpen,
  onClose,
  onSuccess,
}: ChangePasswordModalProps) {
  const { toast } = useToast();
  const [mounted, setMounted] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setSubmitting(false);
      setErrorMessage(null);
    }
  }, [isOpen]);

  const requirements: PasswordRequirement[] = useMemo(() => {
    const hasMinLength = newPassword.length >= 8;
    const hasUppercase = /[A-Z]/.test(newPassword);
    const hasLowercase = /[a-z]/.test(newPassword);
    const hasNumber = /\d/.test(newPassword);
    const matchesConfirm = confirmPassword.length > 0 && newPassword === confirmPassword;
    const differsFromCurrent =
      newPassword.length > 0 && currentPassword.length > 0 && newPassword !== currentPassword;

    return [
      { id: 'length', label: 'Mínimo 8 caracteres', met: hasMinLength },
      { id: 'upper', label: 'Al menos una letra mayúscula (A-Z)', met: hasUppercase },
      { id: 'lower', label: 'Al menos una letra minúscula (a-z)', met: hasLowercase },
      { id: 'number', label: 'Al menos un número (0-9)', met: hasNumber },
      { id: 'match', label: 'Confirmación igual a la nueva contraseña', met: matchesConfirm },
      { id: 'distinct', label: 'Distinta de la contraseña actual', met: differsFromCurrent },
    ];
  }, [currentPassword, newPassword, confirmPassword]);

  const strength = useMemo(() => {
    if (!newPassword) {
      return { score: 0, label: 'Sin evaluar', barClass: 'bg-muted', textClass: 'text-muted-foreground' };
    }
    const coreMet = requirements
      .slice(0, 4)
      .filter((r) => r.met).length;

    if (coreMet <= 1) {
      return {
        score: 1,
        label: 'Débil',
        barClass: 'bg-rose-500',
        textClass: 'text-rose-600 dark:text-rose-400',
      };
    }
    if (coreMet === 2) {
      return {
        score: 2,
        label: 'Regular',
        barClass: 'bg-amber-500',
        textClass: 'text-amber-600 dark:text-amber-400',
      };
    }
    if (coreMet === 3) {
      return {
        score: 3,
        label: 'Buena',
        barClass: 'bg-sky-500',
        textClass: 'text-sky-600 dark:text-sky-400',
      };
    }
    return {
      score: 4,
      label: 'Fuerte',
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
    };
  }, [newPassword, requirements]);

  const allRequirementsMet = requirements.every((r) => r.met) && currentPassword.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!currentPassword) {
      setErrorMessage('Ingresa tu contraseña actual.');
      return;
    }

    const failed = requirements.find((r) => !r.met);
    if (failed) {
      setErrorMessage(`Requisito pendiente: ${failed.label}.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post<{ changed?: boolean; passwordChangedAt?: string | null }>(
        '/auth/change-password',
        {
          currentPassword,
          newPassword,
          confirmPassword,
        },
      );
      toast.success('Contraseña actualizada', 'Tu clave de acceso fue cambiada correctamente.');
      onSuccess?.(res?.passwordChangedAt ?? null);
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'No se pudo actualizar la contraseña. Verifica tu clave actual.';
      setErrorMessage(msg);
      toast.error('Error al cambiar contraseña', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted || !isOpen) return null;

  return createPortal(
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Cambiar contraseña"
      description="Actualiza tu clave de acceso sin cerrar tu sesión activa."
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
            <span className="font-medium leading-relaxed">{errorMessage}</span>
          </div>
        )}

        {/* Current password */}
        <div className="space-y-1.5">
          <label
            htmlFor="change-pw-current"
            className="block text-xs font-semibold text-foreground"
          >
            Contraseña actual
          </label>
          <div className="relative">
            <Input
              id="change-pw-current"
              type={showCurrent ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Ingresa tu contraseña actual"
              autoComplete="current-password"
              className="pr-10"
              disabled={submitting}
            />
            <button
              type="button"
              onClick={() => setShowCurrent((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label={showCurrent ? 'Ocultar contraseña actual' : 'Ver contraseña actual'}
              tabIndex={-1}
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* New password */}
        <div className="space-y-1.5">
          <label
            htmlFor="change-pw-new"
            className="block text-xs font-semibold text-foreground"
          >
            Nueva contraseña
          </label>
          <div className="relative">
            <Input
              id="change-pw-new"
              type={showNew ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Mínimo 8 caracteres seguros"
              autoComplete="new-password"
              className="pr-10"
              disabled={submitting}
            />
            <button
              type="button"
              onClick={() => setShowNew((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label={showNew ? 'Ocultar nueva contraseña' : 'Ver nueva contraseña'}
              tabIndex={-1}
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {/* Strength indicator */}
          <div className="pt-1 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground font-medium">Fortaleza de la contraseña</span>
              <span className={cn('font-bold', strength.textClass)}>{strength.label}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((step) => (
                <div
                  key={step}
                  className={cn(
                    'h-1.5 rounded-full transition-colors duration-200',
                    strength.score >= step ? strength.barClass : 'bg-muted',
                  )}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Confirm password */}
        <div className="space-y-1.5">
          <label
            htmlFor="change-pw-confirm"
            className="block text-xs font-semibold text-foreground"
          >
            Confirmar nueva contraseña
          </label>
          <div className="relative">
            <Input
              id="change-pw-confirm"
              type={showConfirm ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Repite la nueva contraseña"
              autoComplete="new-password"
              className="pr-10"
              disabled={submitting}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label={showConfirm ? 'Ocultar confirmación' : 'Ver confirmación'}
              tabIndex={-1}
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Requirements checklist */}
        <div className="rounded-xl border border-border bg-muted/35 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />
            <span>Requisitos de seguridad</span>
          </div>
          <ul className="grid grid-cols-1 gap-1.5">
            {requirements.map((req) => (
              <li
                key={req.id}
                className={cn(
                  'flex items-center gap-2 text-xs transition-colors',
                  req.met
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-muted-foreground',
                )}
              >
                {req.met ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />
                )}
                <span>{req.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="gold"
            size="sm"
            disabled={submitting || !allRequirementsMet}
            className="min-w-[150px]"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Actualizando...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-3.5 w-3.5" />
                <span>Actualizar contraseña</span>
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>,
    document.body,
  );
}
