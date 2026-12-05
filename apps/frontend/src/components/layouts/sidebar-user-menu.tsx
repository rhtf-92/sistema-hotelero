'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronsUpDown,
  Clock,
  KeyRound,
  LogOut,
  Moon,
  Settings,
  Sun,
  SunMoon,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuthStore } from '../../stores/auth-store';
import { useTenantStore } from '../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { useActiveSession } from '../../hooks/use-active-session';
import { clearHotelSession } from '../../lib/hotel-session';
import { ThemePreference, useThemeSync } from '../../hooks/use-theme-sync';
import { apiClient } from '../../lib/api-client';
import { useToast } from '../ui/toast';
import { Badge } from '../ui/badge';
import { AccountSettingsModal } from '../modals/account-settings-modal';
import { ChangePasswordModal } from '../modals/change-password-modal';

export interface SidebarUserMenuProps {
  variant?: 'sidebar' | 'sidebar-collapsed' | 'header-mobile';
}

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'U').toUpperCase();
}

const APPEARANCE_OPTIONS: {
  value: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'auto', label: 'Solar', icon: SunMoon },
];

export function SidebarUserMenu({ variant = 'sidebar' }: SidebarUserMenuProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { logout } = useAuthStore();
  const { activeHotel, activeHotelCode, exitToControlPlane } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);
  const { user, isHotelTab, hotelCode: routeHotelCode } = useActiveSession();
  const { preference, setPreference, isMounted, nextTransitionLabel } = useThemeSync();

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const effectiveHotelCode =
    routeHotelCode || activeHotel?.code || user?.hotelCode || activeHotelCode;

  const userName = isMounted ? user?.fullName || 'Usuario Corporativo' : 'Usuario Corporativo';
  const userEmail = isMounted ? user?.email || '' : '';
  const userRole = isMounted ? user?.roleName || user?.role || 'USUARIO' : 'USUARIO';
  const scopeLabel = isHotelTab
    ? `Sede ${effectiveHotelCode || 'PMS'}`
    : platformSettings.platformShortName || platformSettings.platformName || 'Central';

  const handleLogout = useCallback(() => {
    setMenuOpen(false);
    if (isHotelTab && effectiveHotelCode) {
      // Strict per-tab isolation: clear ONLY this tab's sessionStorage, NEVER touch HQ localStorage
      clearHotelSession(effectiveHotelCode);
      toast.info('Sesión de Sede Finalizada', `Has salido del panel de ${effectiveHotelCode}.`);
      router.push(`/h/${encodeURIComponent(effectiveHotelCode)}/login`);
      return;
    }

    exitToControlPlane();
    logout();
    toast.info('Sesión Finalizada', 'Ha salido de la consola administrativa central.');
    router.push('/login');
  }, [isHotelTab, effectiveHotelCode, toast, router, exitToControlPlane, logout]);

  const handleThemeSelect = (nextPref: ThemePreference) => {
    setPreference(nextPref);
    apiClient.patch('/auth/profile', { themePreference: nextPref }).catch(() => {});
  };

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const popoverPositionClass =
    variant === 'sidebar-collapsed'
      ? 'left-full bottom-0 ml-2 w-72'
      : variant === 'header-mobile'
        ? 'right-0 top-full mt-2 w-72 max-w-[calc(100vw-1.5rem)]'
        : 'left-0 bottom-full mb-2 w-72';

  return (
    <>
      <div ref={containerRef} className="relative">
        {variant === 'sidebar' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title={`${userName} · ${userRole}`}
              className={cn(
                'flex-1 min-w-0 flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors border text-sidebar-foreground',
                menuOpen
                  ? 'bg-white/[0.08] border-white/15'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10',
              )}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/25 to-amber-500/35 text-amber-300 font-extrabold text-xs ring-1 ring-amber-400/35">
                {getInitials(userName)}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <span className="block text-xs font-bold text-sidebar-foreground truncate">
                  {userName}
                </span>
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-amber-300/90 truncate mt-0.5">
                  {userRole}
                </span>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-sidebar-muted" />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-rose-400/25 bg-rose-500/12 hover:bg-rose-500/22 px-2.5 h-9 text-xs font-semibold text-rose-300 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span>Salir</span>
            </button>
          </div>
        )}

        {variant === 'sidebar-collapsed' && (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title={`${userName} · ${userRole}`}
              aria-label="Menú de usuario"
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-xl border bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-sidebar-foreground font-extrabold text-xs ring-1 transition-all',
                menuOpen
                  ? 'ring-amber-400/70 text-amber-300 shadow-sm'
                  : 'ring-amber-400/30 hover:ring-amber-400/55',
              )}
            >
              {getInitials(userName)}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="flex h-8 w-9 items-center justify-center rounded-xl border border-rose-400/25 bg-rose-500/12 hover:bg-rose-500/22 text-rose-300 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {variant === 'header-mobile' && (
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            title={`${userName} · ${userRole}`}
            aria-label="Menú de cuenta"
            className={cn(
              'flex items-center gap-1.5 rounded-xl p-1 pr-2 border transition-colors shadow-2xs',
              menuOpen
                ? 'border-amber-500/45 bg-accent/85'
                : 'border-border/80 bg-card/85 hover:bg-accent/70',
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500/20 to-amber-600/30 text-amber-700 dark:text-amber-300 font-extrabold text-xs ring-1 ring-amber-500/30">
              {getInitials(userName)}
            </div>
            <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}

        {/* Popover Menu */}
        {menuOpen && (
          <div
            role="menu"
            className={cn(
              'absolute z-50 rounded-2xl border border-border/90 bg-popover text-popover-foreground shadow-2xl ring-1 ring-black/5 dark:ring-white/10 p-2',
              popoverPositionClass,
            )}
          >
            {/* User Header */}
            <div className="flex items-start gap-2.5 rounded-xl bg-muted/35 p-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/25 to-amber-600/35 text-amber-700 dark:text-amber-300 font-extrabold text-xs ring-1 ring-amber-500/30">
                {getInitials(userName)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-foreground truncate">{userName}</p>
                {userEmail && (
                  <p className="text-[11px] text-muted-foreground truncate">{userEmail}</p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant="gold" className="text-[9px] px-1.5 py-0 font-bold">
                    {userRole}
                  </Badge>
                  <Badge
                    variant={isHotelTab ? 'info' : 'outline'}
                    className="text-[9px] px-1.5 py-0 font-semibold"
                  >
                    {scopeLabel}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="my-2 border-t border-border/80" />

            {/* Single Appearance Block */}
            <div className="px-1 py-0.5">
              <p className="px-1 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Apariencia
              </p>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/60 p-1 border border-border/60">
                {APPEARANCE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = isMounted && preference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleThemeSelect(opt.value)}
                      className={cn(
                        'flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[11px] transition-all border',
                        active
                          ? 'bg-card text-foreground border-border/80 font-semibold shadow-2xs'
                          : 'border-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          opt.value === 'light'
                            ? 'text-amber-500'
                            : opt.value === 'dark'
                              ? 'text-indigo-400'
                              : 'text-amber-500',
                        )}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              {isMounted && preference === 'auto' && (
                <p className="mt-1.5 px-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Clock className="h-3 w-3 shrink-0 text-amber-500" />
                  <span>Modo Solar · próximo cambio {nextTransitionLabel}</span>
                </p>
              )}
            </div>

            <div className="my-2 border-t border-border/80" />

            {/* Account Actions */}
            <div className="space-y-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setSettingsOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted/80 transition-colors"
              >
                <Settings className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>Configuración</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setPasswordOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted/80 transition-colors"
              >
                <KeyRound className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>Cambiar contraseña</span>
              </button>
            </div>

            {variant === 'header-mobile' && (
              <>
                <div className="my-2 border-t border-border/80" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Cerrar sesión</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <AccountSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenChangePassword={() => {
          setSettingsOpen(false);
          setPasswordOpen(true);
        }}
      />

      <ChangePasswordModal
        isOpen={passwordOpen}
        onClose={() => setPasswordOpen(false)}
      />
    </>
  );
}
