'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Phone,
  Save,
  Shield,
  Sun,
  SunMoon,
  User as UserIcon,
} from 'lucide-react';
import { Modal } from '../ui/modal';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { useToast } from '../ui/toast';
import { apiClient, ApiError } from '../../lib/api-client';
import { useActiveSession } from '../../hooks/use-active-session';
import { useAuthStore } from '../../stores/auth-store';
import { useTenantStore } from '../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import {
  getHotelSessionToken,
  getHotelSessionUser,
  saveHotelSession,
} from '../../lib/hotel-session';
import { ThemePreference, useThemeSync } from '../../hooks/use-theme-sync';
import { canAccessRoute } from '../../lib/rbac';
import { cn } from '../../lib/utils';

export interface AccountProfileDto {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  role: string;
  roleName?: string | null;
  userScope: 'GLOBAL' | 'COMPANY' | 'TENANT' | string;
  themePreference?: ThemePreference | null;
  passwordChangedAt?: string | null;
  lastLoginAt?: string | null;
  hotelCode?: string | null;
  hotelName?: string | null;
  companyName?: string | null;
  canEditJobMeta?: boolean;
}

export interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenChangePassword?: () => void;
}

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'U').toUpperCase();
}

function formatDateTime(value?: string | null): string {
  if (!value) return 'Sin cambios registrados';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Sin cambios registrados';
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    value: 'light',
    label: 'Claro',
    description: 'Luminoso constante',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Oscuro',
    description: 'Descanso visual',
    icon: Moon,
  },
  {
    value: 'auto',
    label: 'Solar',
    description: 'Día / Noche automático',
    icon: SunMoon,
  },
];

export function AccountSettingsModal({
  isOpen,
  onClose,
  onOpenChangePassword,
}: AccountSettingsModalProps) {
  const { toast } = useToast();
  const { user, isHotelTab, hotelCode: routeHotelCode } = useActiveSession();
  const { activeHotel, activeHotelCode } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);
  const { preference, setPreference, isDark, nextTransitionLabel } = useThemeSync();

  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [profile, setProfile] = useState<AccountProfileDto | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [selectedTheme, setSelectedTheme] = useState<ThemePreference>(preference);

  const preferenceRef = useRef(preference);
  preferenceRef.current = preference;
  const userFullNameRef = useRef(user?.fullName);
  userFullNameRef.current = user?.fullName;

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    try {
      const data = await apiClient.get<AccountProfileDto>('/auth/profile');
      setProfile(data);
      setFullName(data.fullName || userFullNameRef.current || '');
      setPhone(data.phone || '');
      setJobTitle(data.jobTitle || '');
      setDepartment(data.department || '');
      setSelectedTheme(preferenceRef.current);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar la información de tu cuenta.';
      setLoadError(msg);
      // Fallback visual values from active session
      setFullName(userFullNameRef.current || '');
      setSelectedTheme(preferenceRef.current);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadProfile();
    }
  }, [isOpen, loadProfile]);

  const effectiveHotelCode =
    routeHotelCode || profile?.hotelCode || activeHotel?.code || user?.hotelCode || activeHotelCode;

  const canOpenPlatformSettings =
    !isHotelTab && (!user || canAccessRoute(user, '/admin/settings'));

  const centralLabel = `${platformSettings.platformShortName ? `${platformSettings.platformShortName} · ` : ''}${platformSettings.platformName || 'Consola Central'}`;
  const scopeBadgeLabel = isHotelTab
    ? `Sede ${effectiveHotelCode || 'PMS'}`
    : profile?.userScope === 'COMPANY'
      ? profile?.companyName || 'Holding'
      : centralLabel;

  const displayName = fullName.trim() || profile?.fullName || user?.fullName || 'Usuario';
  const displayEmail = profile?.email || user?.email || '';
  const displayRole = profile?.roleName || profile?.role || user?.roleName || user?.role || 'USUARIO';
  const canEditJobMeta = Boolean(profile?.canEditJobMeta);

  const handleThemeSelect = (nextTheme: ThemePreference) => {
    setSelectedTheme(nextTheme);
    setPreference(nextTheme);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setSaveError('El nombre completo debe tener al menos 2 caracteres.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, string | null> = {
        fullName: trimmedName,
        phone: phone.trim() ? phone.trim() : null,
        themePreference: selectedTheme,
      };

      if (canEditJobMeta) {
        payload.jobTitle = jobTitle.trim() ? jobTitle.trim() : null;
        payload.department = department.trim() ? department.trim() : null;
      }

      const res = await apiClient.patch<{
        account?: AccountProfileDto;
        profile?: AccountProfileDto;
      } & Partial<AccountProfileDto>>('/auth/profile', payload);

      const updatedProfile = res?.account || res?.profile || (res?.id ? (res as AccountProfileDto) : null);
      if (updatedProfile) {
        setProfile((prev) => ({ ...(prev || ({} as AccountProfileDto)), ...updatedProfile }));
      }

      if (selectedTheme !== preference) {
        setPreference(selectedTheme);
      }

      // Refresh in-memory session immediately so sidebar & header reflect updated name
      if (isHotelTab && effectiveHotelCode) {
        const token = getHotelSessionToken(effectiveHotelCode);
        const currentHotelUser = getHotelSessionUser(effectiveHotelCode);
        if (token && currentHotelUser) {
          saveHotelSession(effectiveHotelCode, token, {
            ...currentHotelUser,
            fullName: trimmedName,
          });
        }
      } else {
        useAuthStore.setState((state) => {
          if (!state.user) return state;
          const nextUser = { ...state.user, fullName: trimmedName };
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('auth_user', JSON.stringify(nextUser));
            } catch {}
          }
          return { user: nextUser };
        });
      }

      toast.success('Configuración guardada', 'Tus preferencias y datos de cuenta se actualizaron.');
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'No se pudieron guardar los cambios del perfil.';
      setSaveError(msg);
      toast.error('Error al guardar cuenta', msg);
    } finally {
      setSaving(false);
    }
  };

  if (!mounted || !isOpen) return null;

  return createPortal(
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Configuración de cuenta"
      description="Administra tu perfil, apariencia de interfaz y credenciales de acceso."
      maxWidth="xl"
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3 text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-amber-500" />
          <span className="text-xs font-medium">Cargando perfil de cuenta...</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {loadError && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                <span className="truncate">{loadError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadProfile}
                className="h-7 px-2.5 text-[11px] shrink-0"
              >
                Reintentar
              </Button>
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
              <span className="font-medium">{saveError}</span>
            </div>
          )}

          {/* Account Summary Banner */}
          <div className="rounded-2xl border border-border bg-muted/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/25 to-amber-600/35 text-amber-700 dark:text-amber-300 font-extrabold text-base ring-1 ring-amber-500/30">
                {getInitials(displayName)}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-foreground truncate">{displayName}</span>
                  <Badge variant="gold" className="text-[10px] px-2 py-0 font-bold">
                    {displayRole}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {displayEmail && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{displayEmail}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span className="font-medium text-foreground/85">{scopeBadgeLabel}</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-1 text-[11px] text-muted-foreground shrink-0 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-border/70">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Clock className="h-3.5 w-3.5 text-muted-foreground/80" />
                Último cambio de clave:
              </span>
              <span className="font-semibold text-foreground/90">
                {formatDateTime(profile?.passwordChangedAt)}
              </span>
            </div>
          </div>

          {/* Editable Profile Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="account-fullname"
                className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
              >
                <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Nombre completo</span>
              </label>
              <Input
                id="account-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. María González"
                maxLength={150}
                required
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="account-phone"
                className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
              >
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Teléfono de contacto</span>
              </label>
              <Input
                id="account-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. +51 999 000 111"
                maxLength={30}
                disabled={saving}
              />
            </div>

            {canEditJobMeta && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="account-jobtitle"
                    className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                  >
                    <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Cargo / Puesto</span>
                  </label>
                  <Input
                    id="account-jobtitle"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Ej. Gerente de Operaciones"
                    maxLength={120}
                    disabled={saving}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="account-department"
                    className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                  >
                    <Shield className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Departamento / Área</span>
                  </label>
                  <Input
                    id="account-department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Ej. Recepción / Administración"
                    maxLength={80}
                    disabled={saving}
                  />
                </div>
              </>
            )}
          </div>

          {/* Visual Appearance Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">Apariencia del panel</span>
              {selectedTheme === 'auto' && (
                <span className="text-[11px] text-muted-foreground">
                  Solar ({isDark ? 'Noche' : 'Día'}) · próximo cambio {nextTransitionLabel}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = selectedTheme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleThemeSelect(opt.value)}
                    className={cn(
                      'relative flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all',
                      active
                        ? 'border-amber-500/60 bg-amber-500/10 text-foreground shadow-2xs ring-1 ring-amber-500/30'
                        : 'border-border bg-background/60 text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Icon
                        className={cn(
                          'h-4 w-4',
                          opt.value === 'light'
                            ? 'text-amber-500'
                            : opt.value === 'dark'
                              ? 'text-indigo-400'
                              : 'text-amber-500',
                        )}
                      />
                      {active && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-slate-950">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-foreground mt-1">{opt.label}</span>
                    <span className="text-[10px] text-muted-foreground leading-tight">
                      {opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Security & Platform Settings Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/25 px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenChangePassword?.();
                }}
                className="h-8 text-xs font-semibold gap-1.5"
              >
                <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                <span>Cambiar contraseña</span>
              </Button>

              {canOpenPlatformSettings && (
                <Link
                  href="/admin/settings"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 h-8 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  <span>Configuración de plataforma</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              )}
            </div>

            <span className="text-[11px] text-muted-foreground">
              {isHotelTab
                ? 'Sesión aislada de sede'
                : `Sesión corporativa · ${platformSettings.platformShortName || platformSettings.platformName || 'Central'}`}
            </span>
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="gold"
              size="sm"
              disabled={saving}
              className="min-w-[140px]"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  <span>Guardar cambios</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </Modal>,
    document.body,
  );
}
