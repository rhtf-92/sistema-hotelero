'use client';

import React, { useEffect, useState } from 'react';
import { Timer, AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';

interface HoldTimerProps {
  initialSeconds?: number; // Default 900 seconds (15 minutes)
  onExpire?: () => void;
  className?: string;
}

export function HoldTimer({
  initialSeconds = 900,
  onExpire,
  className,
}: HoldTimerProps) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    if (secondsLeft <= 0) {
      onExpire?.();
      return;
    }

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onExpire?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [secondsLeft, onExpire]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const isUrgent = secondsLeft < 120; // < 2 minutes
  const isWarning = secondsLeft < 300 && !isUrgent; // < 5 minutes

  return (
    <div
      className={cn(
        'flex items-center justify-between p-3.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors',
        isUrgent
          ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 animate-pulse'
          : isWarning
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400',
        className,
      )}
    >
      <div className="flex items-center gap-2.5">
        {isUrgent ? (
          <AlertTriangle className="h-5 w-5 text-rose-500 shrink-0" />
        ) : (
          <Timer className="h-5 w-5 text-amber-500 shrink-0" />
        )}
        <div>
          <span className="font-semibold block text-foreground">
            Habitación Bloqueada en Exclusividad (Redis 7)
          </span>
          <span className="text-xs text-muted-foreground">
            {isUrgent
              ? '¡Tu bloqueo expirará pronto! Completa tu pago para no perder la tarifa.'
              : 'Garantizada contra sobreventa durante el proceso de pago.'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 pl-3 border-l border-border/60">
        <div className="text-right">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
            Tiempo Restante
          </span>
          <span className="font-mono text-base sm:text-lg font-bold tracking-tight">
            {formattedTime}
          </span>
        </div>
      </div>
    </div>
  );
}
