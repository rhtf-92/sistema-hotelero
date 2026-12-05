'use client';

import React from 'react';
import { Building2 } from 'lucide-react';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useThemeSync } from '../../hooks/use-theme-sync';
import { cn } from '../../lib/utils';

interface PlatformBrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  overrideUrl?: string | null;
  alt?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  sm: { box: 'w-9 h-9 rounded-xl', icon: 'w-5 h-5' },
  md: { box: 'w-11 h-11 rounded-2xl', icon: 'w-6 h-6' },
  lg: { box: 'w-14 h-14 rounded-2xl', icon: 'w-7 h-7' },
};

export function PlatformBrandLogo({
  size = 'md',
  className,
  overrideUrl,
  alt,
}: PlatformBrandLogoProps) {
  const settings = usePlatformSettingsStore((s) => s.settings);
  const { isDark } = useThemeSync();

  const resolvedUrl =
    overrideUrl !== undefined
      ? overrideUrl
      : isDark && settings.logoDarkUrl
      ? settings.logoDarkUrl
      : settings.logoUrl;

  const dims = SIZE_CLASSES[size];

  if (resolvedUrl) {
    return (
      <div
        className={cn(
          'flex items-center justify-center overflow-hidden bg-card/80 border border-border/80 shadow-md shrink-0 p-1',
          dims.box,
          className,
        )}
      >
        <img
          src={resolvedUrl}
          alt={alt || settings.platformName || 'Logo Plataforma'}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'bg-gradient-to-br from-amber-500 via-amber-600 to-amber-700 flex items-center justify-center font-bold text-slate-950 shadow-md shadow-amber-500/20 ring-1 ring-amber-400/30 shrink-0',
        dims.box,
        className,
      )}
    >
      <Building2 className={cn(dims.icon, 'text-slate-950')} />
    </div>
  );
}
