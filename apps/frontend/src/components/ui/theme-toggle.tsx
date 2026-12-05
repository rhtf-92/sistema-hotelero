'use client';

import * as React from 'react';
import { Sun, Moon, Clock } from 'lucide-react';
import { Button } from './button';
import { useThemeSync } from '../../hooks/use-theme-sync';

export function ThemeToggle({
  showLabel = false,
  className = '',
}: {
  showLabel?: boolean;
  className?: string;
}) {
  const { preference, isDark, isMounted, nextTransitionLabel, scopeLabel, cyclePreference } =
    useThemeSync();

  // Avoid hydration mismatch by rendering a neutral placeholder before mount
  if (!isMounted) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className={`h-9 w-9 rounded-full p-0 text-muted-foreground ${className}`}
        aria-label="Cargando tema"
        disabled
      >
        <span className="h-4 w-4 rounded-full bg-muted animate-pulse" />
      </Button>
    );
  }

  const getLabel = () => {
    if (preference === 'auto') {
      return `Solar Auto (${isDark ? 'Noche / Oscuro' : 'Día / Claro'})`;
    }
    return preference === 'dark' ? 'Oscuro Forzado' : 'Claro Forzado';
  };

  const getTitle = () => {
    if (preference === 'auto') {
      const period = isDark ? 'Noche (Oscuro)' : 'Día (Claro)';
      return `Tema independiente · ${scopeLabel} · Modo Solar Activo (${period}) · Próximo cambio automático a las ${nextTransitionLabel}. Clic para forzar Modo Claro.`;
    }
    if (preference === 'light') {
      return `Tema independiente · ${scopeLabel} · Modo Claro Forzado. Clic para cambiar a Modo Oscuro.`;
    }
    return `Tema independiente · ${scopeLabel} · Modo Oscuro Forzado. Clic para volver a Automático Solar (próximo cambio ${nextTransitionLabel}).`;
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={cyclePreference}
      className={`h-9 rounded-full px-2.5 flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-all duration-200 border border-transparent hover:border-border/60 hover:bg-muted/60 ${className}`}
      title={getTitle()}
      aria-label={getLabel()}
    >
      <div className="relative flex items-center justify-center">
        {preference === 'auto' ? (
          <div className="flex items-center gap-0.5">
            {isDark ? (
              <Moon className="h-4 w-4 text-indigo-400 transition-transform duration-300" />
            ) : (
              <Sun className="h-4 w-4 text-amber-500 transition-transform duration-300" />
            )}
            <Clock className="h-2.5 w-2.5 text-primary -ml-1 mt-1 opacity-85" />
          </div>
        ) : preference === 'dark' ? (
          <Moon className="h-4 w-4 text-indigo-400 transition-transform duration-300" />
        ) : (
          <Sun className="h-4 w-4 text-amber-500 transition-transform duration-300" />
        )}
      </div>

      {showLabel ? (
        <span className="text-xs font-medium select-none">{getLabel()}</span>
      ) : (
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/90 select-none hidden sm:inline">
          {preference === 'auto' ? 'Solar' : preference === 'dark' ? 'Dark' : 'Light'}
        </span>
      )}
    </Button>
  );
}
