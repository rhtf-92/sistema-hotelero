'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Settings,
  Palette,
  Building2,
  ShieldCheck,
  Activity,
  Upload,
  RotateCcw,
  Save,
  Search,
  Loader2,
  Sun,
  Moon,
  Database,
  Server,
  Coins,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  CreditCard,
  Clock,
  Image as ImageIcon,
  Sparkles,
  Lock,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Badge } from '../../../../components/ui/badge';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { apiClient } from '../../../../lib/api-client';
import { lookupSunatRuc, isValidPeruvianRuc } from '../../../../lib/sunat-geo';
import {
  usePlatformSettingsStore,
  PlatformSettingsDto,
  DEFAULT_PLATFORM_SETTINGS,
} from '../../../../stores/platform-settings-store';

type SettingsTab = 'identity' | 'legal' | 'security' | 'plans';
type LogoVariant = 'light' | 'dark' | 'favicon';

interface SubscriptionPlanItem {
  id: string;
  name: string;
  maxHotels: number;
  maxRoomsPerHotel: number;
  price: number;
  features: string[];
  isActive: boolean;
  activeSubscriptionsCount?: number;
}

interface DiagnosticsDto {
  controlDb: { status: string; latencyMs: number };
  redis: { status: string };
  counts: {
    companies: number;
    hotels: number;
    globalUsers: number;
    companyUsers: number;
    roles: number;
    profiles: number;
    permissions: number;
    auditLogs: number;
    plans: number;
  };
  latestCurrencySync: {
    rateSource?: string | null;
    lastSyncedAt?: string | null;
    usdSellRate?: number | null;
  } | null;
  serverTime: string;
  uptimeSeconds: number;
  nodeVersion: string;
}

const COLOR_PRESETS = [
  { name: 'Ámbar Gold', hex: '#F59E0B' },
  { name: 'Esmeralda', hex: '#10B981' },
  { name: 'Zafiro', hex: '#0EA5E9' },
  { name: 'Índigo', hex: '#6366F1' },
  { name: 'Rubí', hex: '#F43F5E' },
  { name: 'Pizarra', hex: '#475569' },
];

const MAX_LOGO_BYTES = Math.floor(1.5 * 1024 * 1024);

function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export default function PlatformSettingsPage() {
  const { toast } = useToast();
  const { settings: storeSettings, setSettings: updateGlobalSettings } = usePlatformSettingsStore();

  const [activeTab, setActiveTab] = useState<SettingsTab>('identity');
  const [form, setForm] = useState<PlatformSettingsDto>(storeSettings || DEFAULT_PLATFORM_SETTINGS);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingVariant, setUploadingVariant] = useState<LogoVariant | null>(null);
  const [draggingVariant, setDraggingVariant] = useState<LogoVariant | null>(null);
  const [lookingUpRuc, setLookingUpRuc] = useState(false);

  // Plans & Diagnostics State
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsDto | null>(null);
  const [loadingDiagnostics, setLoadingDiagnostics] = useState(false);

  // Plan Modal State
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlanItem | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    maxHotels: 5,
    maxRoomsPerHotel: 100,
    price: 299,
    featuresText: 'Base de datos aislada\nFacturación electrónica SUNAT\nSoporte multi-moneda',
    isActive: true,
  });
  const [savingPlan, setSavingPlan] = useState(false);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);

  const fileInputRefs: Record<LogoVariant, React.RefObject<HTMLInputElement | null>> = {
    light: useRef<HTMLInputElement | null>(null),
    dark: useRef<HTMLInputElement | null>(null),
    favicon: useRef<HTMLInputElement | null>(null),
  };

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const data = await apiClient.get<PlatformSettingsDto>('/platform-settings');
      if (data && typeof data === 'object') {
        const merged = { ...DEFAULT_PLATFORM_SETTINGS, ...data };
        setForm(merged);
        updateGlobalSettings(merged);
      }
    } catch (err: any) {
      toast.error('Error al cargar configuración', err?.message || 'No se pudo consultar la plataforma.');
    } finally {
      setLoadingSettings(false);
    }
  }, [toast, updateGlobalSettings]);

  const loadPlans = useCallback(async () => {
    setLoadingPlans(true);
    try {
      const list = await apiClient.get<SubscriptionPlanItem[]>('/platform-settings/plans');
      setPlans(Array.isArray(list) ? list : []);
    } catch {
      setPlans([]);
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  const loadDiagnostics = useCallback(async () => {
    setLoadingDiagnostics(true);
    try {
      const data = await apiClient.get<DiagnosticsDto>('/platform-settings/diagnostics');
      if (data && typeof data === 'object') {
        setDiagnostics(data);
      }
    } catch {
      setDiagnostics(null);
    } finally {
      setLoadingDiagnostics(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (activeTab === 'plans') {
      void Promise.all([loadPlans(), loadDiagnostics()]);
    }
  }, [activeTab, loadPlans, loadDiagnostics]);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!form.platformName.trim()) {
      toast.error('Nombre Requerido', 'El nombre de la plataforma no puede estar vacío.');
      return;
    }

    setSavingSettings(true);
    try {
      const updated = await apiClient.patch<PlatformSettingsDto>('/platform-settings', {
        platformName: form.platformName.trim(),
        platformShortName: form.platformShortName.trim() || 'PMS',
        platformTagline: form.platformTagline.trim() || 'Consola Central',
        platformDescription: form.platformDescription?.trim() || null,
        primaryColor: form.primaryColor.trim() || '#F59E0B',
        companyLegalName: form.companyLegalName?.trim() || null,
        companyRuc: form.companyRuc?.trim() || null,
        supportEmail: form.supportEmail?.trim() || null,
        supportPhone: form.supportPhone?.trim() || null,
        websiteUrl: form.websiteUrl?.trim() || null,
        address: form.address?.trim() || null,
        footerText: form.footerText.trim() || `© ${new Date().getFullYear()} ${form.platformName.trim() || 'Plataforma PMS'}`,
        termsUrl: form.termsUrl?.trim() || null,
        privacyUrl: form.privacyUrl?.trim() || null,
        defaultTimezone: form.defaultTimezone.trim() || 'America/Lima',
        defaultCurrency: form.defaultCurrency.trim().toUpperCase() || 'PEN',
        solarDayStartHour: Number(form.solarDayStartHour),
        solarNightStartHour: Number(form.solarNightStartHour),
        sessionTimeoutMinutes: Number(form.sessionTimeoutMinutes),
        enforceStrongPasswords: Boolean(form.enforceStrongPasswords),
        maintenanceMode: Boolean(form.maintenanceMode),
        maintenanceMessage: form.maintenanceMessage?.trim() || null,
      });

      const merged = { ...DEFAULT_PLATFORM_SETTINGS, ...updated };
      setForm(merged);
      updateGlobalSettings(merged);
      toast.success(
        'Configuración Guardada',
        'Los cambios globales de marca y operación se aplicaron en tiempo real.',
      );
    } catch (err: any) {
      toast.error('Error al Guardar', err?.message || 'No fue posible actualizar la configuración.');
    } finally {
      setSavingSettings(false);
    }
  };

  const processLogoFile = async (variant: LogoVariant, file: File) => {
    const allowedMimes =
      variant === 'favicon'
        ? ['image/png', 'image/jpeg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon']
        : ['image/png', 'image/jpeg', 'image/webp'];

    if (!allowedMimes.includes(file.type)) {
      toast.error(
        'Formato No Permitido',
        variant === 'favicon'
          ? 'Usa PNG, JPG, WEBP o ICO (SVG no permitido por seguridad).'
          : 'Usa únicamente PNG, JPG o WEBP (SVG no permitido por seguridad).',
      );
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      toast.error('Archivo Muy Grande', 'El tamaño máximo permitido para el logo es 1.5 MB.');
      return;
    }

    setUploadingVariant(variant);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
        reader.readAsDataURL(file);
      });

      const updated = await apiClient.post<PlatformSettingsDto>('/platform-settings/logo', {
        variant,
        dataUrl,
      });

      const merged = { ...DEFAULT_PLATFORM_SETTINGS, ...updated };
      setForm(merged);
      updateGlobalSettings(merged);
      toast.success(
        'Logo Actualizado',
        variant === 'light'
          ? 'Logo principal guardado y aplicado en toda la plataforma.'
          : variant === 'dark'
          ? 'Logo para Modo Oscuro guardado correctamente.'
          : 'Favicon actualizado en tiempo real.',
      );
    } catch (err: any) {
      toast.error('Error al Subir Logo', err?.message || 'No fue posible guardar la imagen.');
    } finally {
      setUploadingVariant(null);
      const inputEl = fileInputRefs[variant].current;
      if (inputEl) inputEl.value = '';
    }
  };

  const handleRestoreLogo = async (variant: LogoVariant) => {
    setUploadingVariant(variant);
    try {
      const updated = await apiClient.post<PlatformSettingsDto>('/platform-settings/logo', {
        variant,
        dataUrl: null,
      });
      const merged = { ...DEFAULT_PLATFORM_SETTINGS, ...updated };
      setForm(merged);
      updateGlobalSettings(merged);
      toast.success('Emblema Restaurado', 'Se restauró el emblema predeterminado.');
    } catch (err: any) {
      toast.error('Error al Restaurar', err?.message || 'No se pudo restaurar el logo.');
    } finally {
      setUploadingVariant(null);
    }
  };

  const handleLookupOperatorRuc = async () => {
    const clean = (form.companyRuc || '').replace(/\D/g, '');
    if (clean.length !== 11 || !isValidPeruvianRuc(clean)) {
      toast.error('RUC Inválido', 'Ingresa un RUC peruano válido de 11 dígitos para consultar SUNAT.');
      return;
    }
    setLookingUpRuc(true);
    try {
      const data = await lookupSunatRuc(clean);
      setForm((prev) => ({
        ...prev,
        companyRuc: clean,
        companyLegalName: data.razonSocial || prev.companyLegalName,
        address: data.address
          ? [data.address, data.district, data.province, data.department].filter(Boolean).join(', ')
          : prev.address,
      }));
      toast.success('RUC Verificado en SUNAT', `${data.razonSocial} · ${data.estado || 'ACTIVO'}`);
    } catch (err: any) {
      toast.error('Consulta SUNAT', err?.message || 'No se encontraron datos para ese RUC.');
    } finally {
      setLookingUpRuc(false);
    }
  };

  // SaaS Plans CRUD handlers
  const openCreatePlanModal = () => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      maxHotels: 5,
      maxRoomsPerHotel: 100,
      price: 299,
      featuresText: 'Base de datos PostgreSQL dedicada\nFacturación electrónica SUNAT UBL 2.1\nSoporte multi-moneda',
      isActive: true,
    });
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (plan: SubscriptionPlanItem) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      maxHotels: plan.maxHotels,
      maxRoomsPerHotel: plan.maxRoomsPerHotel,
      price: Number(plan.price) || 0,
      featuresText: Array.isArray(plan.features) ? plan.features.join('\n') : '',
      isActive: plan.isActive !== false,
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planForm.name.trim()) {
      toast.error('Nombre Requerido', 'Ingresa el nombre del plan SaaS.');
      return;
    }
    setSavingPlan(true);
    try {
      const features = planForm.featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const body = {
        name: planForm.name.trim(),
        maxHotels: Number(planForm.maxHotels) || 1,
        maxRoomsPerHotel: Number(planForm.maxRoomsPerHotel) || 10,
        price: Number(planForm.price) || 0,
        features,
        isActive: planForm.isActive,
      };

      if (editingPlan) {
        await apiClient.patch(`/platform-settings/plans/${editingPlan.id}`, body);
        toast.success('Plan Actualizado', `El plan "${body.name}" fue actualizado.`);
      } else {
        await apiClient.post('/platform-settings/plans', body);
        toast.success('Plan Creado', `El plan SaaS "${body.name}" fue creado.`);
      }
      setPlanModalOpen(false);
      await Promise.all([loadPlans(), loadDiagnostics()]);
    } catch (err: any) {
      toast.error('Error al Guardar Plan', err?.message || 'No fue posible guardar el plan SaaS.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (plan: SubscriptionPlanItem) => {
    setDeletingPlanId(plan.id);
    try {
      await apiClient.delete(`/platform-settings/plans/${plan.id}`);
      toast.success('Plan Eliminado', `El plan "${plan.name}" fue eliminado.`);
      await Promise.all([loadPlans(), loadDiagnostics()]);
    } catch (err: any) {
      toast.error('No se pudo eliminar', err?.message || 'El plan podría tener suscripciones activas.');
    } finally {
      setDeletingPlanId(null);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'identity', label: 'Identidad y Logo', icon: Palette },
    { id: 'legal', label: 'Legal y Contacto', icon: Building2 },
    { id: 'security', label: 'Seguridad y Solar', icon: ShieldCheck },
    { id: 'plans', label: 'Planes SaaS y Diagnóstico', icon: Activity },
  ];

  const renderLogoUploaderCard = (
    variant: LogoVariant,
    title: string,
    subtitle: string,
    currentUrl: string | null | undefined,
  ) => {
    const isUploading = uploadingVariant === variant;
    const isDragging = draggingVariant === variant;

    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingVariant(variant);
        }}
        onDragLeave={() => setDraggingVariant(null)}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingVariant(null);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void processLogoFile(variant, dropped);
        }}
        className={`p-4 rounded-2xl border-2 border-dashed transition-all space-y-3 ${
          isDragging
            ? 'border-amber-500 bg-amber-500/10'
            : 'border-border/80 bg-muted/20 hover:border-amber-500/40'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-foreground">{title}</h4>
            <p className="text-[11px] text-muted-foreground mt-0.5">{subtitle}</p>
          </div>
          {currentUrl ? (
            <Badge variant="success" className="text-[9px] shrink-0">
              Personalizado
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[9px] shrink-0">
              Default
            </Badge>
          )}
        </div>

        <div className="h-24 rounded-xl border border-border bg-background/80 flex items-center justify-center p-3 overflow-hidden">
          {isUploading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
              <span>Guardando imagen...</span>
            </div>
          ) : currentUrl ? (
            <img src={currentUrl} alt={title} className="max-h-16 max-w-full object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-1 text-muted-foreground/75">
              <ImageIcon className="w-6 h-6" />
              <span className="text-[10px]">Arrastra PNG, JPG o WEBP (máx. 1.5 MB)</span>
            </div>
          )}
        </div>

        <input
          ref={fileInputRefs[variant]}
          type="file"
          accept={variant === 'favicon' ? 'image/png,image/jpeg,image/webp,image/x-icon' : 'image/png,image/jpeg,image/webp'}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void processLogoFile(variant, file);
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isUploading}
            onClick={() => fileInputRefs[variant].current?.click()}
            className="h-8 text-xs font-semibold gap-1.5 border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 flex-1"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{currentUrl ? 'Cambiar Imagen' : 'Subir Imagen'}</span>
          </Button>
          {currentUrl && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isUploading}
              onClick={() => handleRestoreLogo(variant)}
              title="Restaurar emblema por defecto"
              className="h-8 px-2.5 text-xs gap-1 text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar</span>
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Configuración General de la Plataforma
            </h1>
            <Badge variant="gold" className="text-xs gap-1">
              <Settings className="w-3 h-3" />
              Marca Blanca
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Personaliza el logo corporativo, identidad visual, datos legales, política solar, planes SaaS y telemetría global.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void loadSettings();
              if (activeTab === 'plans') void Promise.all([loadPlans(), loadDiagnostics()]);
            }}
            disabled={loadingSettings}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSettings ? 'animate-spin' : ''}`} />
            <span>Recargar</span>
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-muted/50 border border-border">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-background text-foreground shadow-sm border border-border/80'
                  : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-amber-500' : ''}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: IDENTIDAD Y LOGO (MARCA BLANCA) */}
      {activeTab === 'identity' && (
        <div className="space-y-6">
          {/* Logo Uploaders */}
          <Card className="border-border/80 shadow-sm rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Logotipos y Favicon Corporativos</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Sube imágenes PNG, JPG o WEBP (máx. 1.5 MB). Los cambios se aplican inmediatamente en toda la plataforma.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {renderLogoUploaderCard(
                'light',
                'Logo Principal (Modo Claro)',
                'Se muestra en la barra lateral, cabecera pública y login.',
                form.logoUrl,
              )}
              {renderLogoUploaderCard(
                'dark',
                'Logo Modo Oscuro (Opcional)',
                'Si está vacío, se reutiliza el Logo Principal en modo noche.',
                form.logoDarkUrl,
              )}
              {renderLogoUploaderCard(
                'favicon',
                'Favicon del Navegador',
                'Ícono de pestaña (PNG, WEBP o ICO 32x32 / 64x64).',
                form.faviconUrl,
              )}
            </CardContent>
          </Card>

          {/* Dual Live Light/Dark Preview */}
          <Card className="border-border/80 shadow-sm rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">Vista Previa en Vivo (Modo Claro vs. Modo Oscuro)</CardTitle>
              <CardDescription className="text-xs">
                Previsualización simultánea de cómo luce tu marca blanca en ambos temas solares.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Light Surface Preview */}
              <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    Modo Claro Solar
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold text-slate-950"
                    style={{ backgroundColor: form.primaryColor || '#F59E0B' }}
                  >
                    {form.platformShortName || 'PMS'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center p-1.5 overflow-hidden shrink-0">
                    {form.logoUrl ? (
                      <img src={form.logoUrl} alt="Preview Claro" className="w-full h-full object-contain" />
                    ) : (
                      <Building2 className="w-6 h-6" style={{ color: form.primaryColor || '#F59E0B' }} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-base truncate">{form.platformName || 'Plataforma PMS'}</div>
                    <div className="text-xs text-slate-500 truncate">{form.platformTagline || 'Consola Central'}</div>
                  </div>
                </div>
              </div>

              {/* Dark Surface Preview */}
              <div className="rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                    Modo Oscuro Solar
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold text-slate-950"
                    style={{ backgroundColor: form.primaryColor || '#F59E0B' }}
                  >
                    {form.platformShortName || 'PMS'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center p-1.5 overflow-hidden shrink-0">
                    {form.logoDarkUrl || form.logoUrl ? (
                      <img
                        src={form.logoDarkUrl || form.logoUrl || ''}
                        alt="Preview Oscuro"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Building2 className="w-6 h-6" style={{ color: form.primaryColor || '#F59E0B' }} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-base truncate">{form.platformName || 'Plataforma PMS'}</div>
                    <div className="text-xs text-slate-400 truncate">{form.platformTagline || 'Consola Central'}</div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Identity Fields Form */}
          <form onSubmit={handleSaveSettings}>
            <Card className="border-border/80 shadow-sm rounded-2xl">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold">Textos y Color de Marca</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Nombre de la Plataforma *</label>
                    <Input
                      required
                      value={form.platformName}
                      onChange={(e) => setForm({ ...form, platformName: e.target.value })}
                      placeholder="ej. Plataforma PMS"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Sigla / Badge</label>
                    <Input
                      maxLength={16}
                      value={form.platformShortName}
                      onChange={(e) => setForm({ ...form, platformShortName: e.target.value })}
                      placeholder="ej. PMS"
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Eslogan / Tagline</label>
                    <Input
                      value={form.platformTagline}
                      onChange={(e) => setForm({ ...form, platformTagline: e.target.value })}
                      placeholder="ej. Consola Central"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Descripción Corporativa</label>
                  <textarea
                    rows={3}
                    value={form.platformDescription || ''}
                    onChange={(e) => setForm({ ...form, platformDescription: e.target.value })}
                    placeholder="Descripción mostrada en la portada pública y pie de página..."
                    className="w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-2">
                  <label className="font-semibold text-muted-foreground block">Color Primario Corporativo</label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="color"
                      value={form.primaryColor || '#F59E0B'}
                      onChange={(e) => setForm({ ...form, primaryColor: e.target.value.toUpperCase() })}
                      className="h-9 w-12 rounded-lg border border-input bg-background cursor-pointer p-0.5"
                    />
                    <Input
                      maxLength={20}
                      value={form.primaryColor}
                      onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                      className="h-9 w-32 text-xs font-mono"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => setForm({ ...form, primaryColor: preset.hex })}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                            form.primaryColor?.toUpperCase() === preset.hex
                              ? 'border-foreground bg-muted text-foreground font-bold'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: preset.hex }} />
                          <span>{preset.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-3 border-t border-border">
                  <Button
                    type="submit"
                    disabled={savingSettings}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 px-5 gap-1.5"
                  >
                    {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{savingSettings ? 'Guardando...' : 'Guardar Identidad'}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </div>
      )}

      {/* TAB 2: INFORMACIÓN LEGAL Y CONTACTO */}
      {activeTab === 'legal' && (
        <form onSubmit={handleSaveSettings}>
          <Card className="border-border/80 shadow-sm rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">Información Legal, Soporte y Pie de Página</CardTitle>
              <CardDescription className="text-xs">
                Datos de la empresa operadora SaaS mostrados en portales, correos y pie de página.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="font-semibold text-muted-foreground block mb-1">RUC Empresa Operadora (11 dígitos)</label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      maxLength={11}
                      inputMode="numeric"
                      placeholder="ej. 20601234567"
                      value={form.companyRuc || ''}
                      onChange={(e) => setForm({ ...form, companyRuc: e.target.value.replace(/\D/g, '').slice(0, 11) })}
                      className="h-9 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={lookingUpRuc || (form.companyRuc || '').length !== 11}
                      onClick={handleLookupOperatorRuc}
                      className="h-9 px-3 text-xs font-bold border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1.5 shrink-0"
                    >
                      {lookingUpRuc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      <span>SUNAT</span>
                    </Button>
                  </div>
                </div>
                <div className="sm:col-span-7">
                  <label className="font-semibold text-muted-foreground block mb-1">Razón Social Operadora</label>
                  <Input
                    placeholder="ej. Operadora Hotelera S.A.C."
                    value={form.companyLegalName || ''}
                    onChange={(e) => setForm({ ...form, companyLegalName: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Correo de Soporte</label>
                  <Input
                    type="email"
                    placeholder="soporte@miplataforma.com"
                    value={form.supportEmail || ''}
                    onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Teléfono de Soporte</label>
                  <Input
                    placeholder="+51 1 555 0100"
                    value={form.supportPhone || ''}
                    onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Sitio Web Corporativo</label>
                  <Input
                    placeholder="https://miplataforma.com"
                    value={form.websiteUrl || ''}
                    onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Dirección Fiscal</label>
                  <Input
                    placeholder="Av. Pardo y Aliaga 640, San Isidro, Lima"
                    value={form.address || ''}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Texto Copyright del Footer</label>
                  <Input
                    placeholder={`© ${new Date().getFullYear()} ${form.platformName.trim() || 'Plataforma PMS'}`}
                    value={form.footerText}
                    onChange={(e) => setForm({ ...form, footerText: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">URL Términos y Condiciones</label>
                  <Input
                    placeholder="https://miplataforma.com/terminos"
                    value={form.termsUrl || ''}
                    onChange={(e) => setForm({ ...form, termsUrl: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">URL Política de Privacidad</label>
                  <Input
                    placeholder="https://miplataforma.com/privacidad"
                    value={form.privacyUrl || ''}
                    onChange={(e) => setForm({ ...form, privacyUrl: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-border">
                <Button
                  type="submit"
                  disabled={savingSettings}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 px-5 gap-1.5"
                >
                  {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savingSettings ? 'Guardando...' : 'Guardar Datos Legales'}</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}

      {/* TAB 3: SEGURIDAD, HORARIO SOLAR Y OPERACIÓN */}
      {activeTab === 'security' && (
        <form onSubmit={handleSaveSettings}>
          <Card className="border-border/80 shadow-sm rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">Parámetros Operativos, Horario Solar y Seguridad</CardTitle>
              <CardDescription className="text-xs">
                Define la configuración regional predeterminada, política de sesiones y modo mantenimiento.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Inicio Modo Día Solar (0–23h)</label>
                  <Input
                    type="number"
                    min={0}
                    max={23}
                    value={form.solarDayStartHour}
                    onChange={(e) => setForm({ ...form, solarDayStartHour: Number(e.target.value) })}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Inicio Modo Noche Solar (0–23h)</label>
                  <Input
                    type="number"
                    min={0}
                    max={23}
                    value={form.solarNightStartHour}
                    onChange={(e) => setForm({ ...form, solarNightStartHour: Number(e.target.value) })}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Zona Horaria Base</label>
                  <select
                    value={form.defaultTimezone}
                    onChange={(e) => setForm({ ...form, defaultTimezone: e.target.value })}
                    className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-mono focus:outline-none"
                  >
                    <option value="America/Lima">America/Lima (UTC-5)</option>
                    <option value="America/Bogota">America/Bogota (UTC-5)</option>
                    <option value="America/Santiago">America/Santiago (UTC-4)</option>
                    <option value="America/Mexico_City">America/Mexico_City (UTC-6)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Moneda Base por Defecto</label>
                  <select
                    value={form.defaultCurrency}
                    onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
                    className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-mono font-bold focus:outline-none"
                  >
                    <option value="PEN">PEN (S/ Sol Peruano)</option>
                    <option value="USD">USD ($ Dólar Americano)</option>
                    <option value="EUR">EUR (€ Euro)</option>
                    <option value="CLP">CLP (Peso Chileno)</option>
                    <option value="COP">COP (Peso Colombiano)</option>
                    <option value="BRL">BRL (Real Brasileño)</option>
                    <option value="MXN">MXN (Peso Mexicano)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/60">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">
                    Timeout de Sesión Global (minutos · 15–10080)
                  </label>
                  <Input
                    type="number"
                    min={15}
                    max={10080}
                    value={form.sessionTimeoutMinutes}
                    onChange={(e) => setForm({ ...form, sessionTimeoutMinutes: Number(e.target.value) })}
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/25">
                  <div className="space-y-0.5 pr-3">
                    <div className="font-bold text-foreground flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Política de Contraseñas Fuertes</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Exige mínimo 8 caracteres en la creación de administradores y personal.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.enforceStrongPasswords}
                    onChange={(e) => setForm({ ...form, enforceStrongPasswords: e.target.checked })}
                    className="h-4 w-4 rounded border-border accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Maintenance Mode */}
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-bold text-foreground flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      <span>Modo Mantenimiento Programado</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Activa un aviso global de mantenimiento para los portales públicos mientras realizas actualizaciones.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.maintenanceMode}
                    onChange={(e) => setForm({ ...form, maintenanceMode: e.target.checked })}
                    className="h-4 w-4 rounded border-border accent-amber-500 cursor-pointer"
                  />
                </div>
                {form.maintenanceMode && (
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Mensaje de Mantenimiento</label>
                    <Input
                      placeholder="Estamos realizando mejoras programadas. Volveremos en breve."
                      value={form.maintenanceMessage || ''}
                      onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-3 border-t border-border">
                <Button
                  type="submit"
                  disabled={savingSettings}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 px-5 gap-1.5"
                >
                  {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savingSettings ? 'Guardando...' : 'Guardar Seguridad y Operación'}</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}

      {/* TAB 4: PLANES SAAS Y DIAGNÓSTICO DE INFRAESTRUCTURA */}
      {activeTab === 'plans' && (
        <div className="space-y-6">
          {/* Live Diagnostics Panel */}
          <Card className="border-border/80 shadow-sm rounded-2xl">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-500" />
                  <span>Diagnóstico de Infraestructura en Vivo</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Telemetría real de PostgreSQL Control Plane, Redis 7, sincronización SUNAT TC y proceso NestJS.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loadingDiagnostics}
                onClick={() => void loadDiagnostics()}
                className="h-8 text-xs gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDiagnostics ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {loadingDiagnostics && !diagnostics ? (
                <div className="p-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                  <span>Consultando telemetría del clúster...</span>
                </div>
              ) : diagnostics ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl border border-border bg-muted/25 space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
                        <span>PostgreSQL Control</span>
                        <Database className="w-3.5 h-3.5 text-emerald-500" />
                      </div>
                      <div className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                        {diagnostics.controlDb?.status || 'HEALTHY'} · {diagnostics.controlDb?.latencyMs ?? 0}ms
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-border bg-muted/25 space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
                        <span>Redis 7 Cluster</span>
                        <Server className="w-3.5 h-3.5 text-purple-500" />
                      </div>
                      <div className="text-lg font-black font-mono text-foreground">
                        {diagnostics.redis?.status || 'UNKNOWN'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-border bg-muted/25 space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
                        <span>Último Sync TC SUNAT</span>
                        <Coins className="w-3.5 h-3.5 text-amber-500" />
                      </div>
                      <div className="text-sm font-black font-mono text-foreground">
                        {diagnostics.latestCurrencySync?.usdSellRate
                          ? `1 USD = S/ ${Number(diagnostics.latestCurrencySync.usdSellRate).toFixed(3)}`
                          : 'Sin sincronizar'}
                      </div>
                      <div className="text-[10px] text-muted-foreground truncate">
                        {diagnostics.latestCurrencySync?.rateSource || 'Catálogo local'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-border bg-muted/25 space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
                        <span>Uptime Servidor</span>
                        <Clock className="w-3.5 h-3.5 text-sky-500" />
                      </div>
                      <div className="text-lg font-black font-mono text-foreground">
                        {formatUptime(diagnostics.uptimeSeconds)}
                      </div>
                      <div className="text-[10px] text-muted-foreground font-mono">{diagnostics.nodeVersion}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {[
                      ['Empresas', diagnostics.counts?.companies],
                      ['Sedes', diagnostics.counts?.hotels],
                      ['Usuarios Globales', diagnostics.counts?.globalUsers],
                      ['SuperAdmins Empresa', diagnostics.counts?.companyUsers],
                      ['Roles', diagnostics.counts?.roles],
                      ['Perfiles', diagnostics.counts?.profiles],
                      ['Permisos', diagnostics.counts?.permissions],
                      ['Planes SaaS', diagnostics.counts?.plans],
                      ['Audit Logs', diagnostics.counts?.auditLogs],
                    ].map(([label, val]) => (
                      <span
                        key={String(label)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/50 border border-border font-mono"
                      >
                        <span className="text-muted-foreground">{label}:</span>
                        <strong className="text-foreground">{val ?? 0}</strong>
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                  No se pudo obtener la telemetría del servidor.
                </div>
              )}
            </CardContent>
          </Card>

          {/* SaaS Subscription Plans CRUD */}
          <Card className="border-border/80 shadow-sm rounded-2xl">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-amber-500" />
                  <span>Catálogo de Planes SaaS ({plans.length})</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Define los límites de hoteles, habitaciones y tarifa mensual para los holdings corporativos.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={openCreatePlanModal}
                className="h-8 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nuevo Plan SaaS</span>
              </Button>
            </CardHeader>
            <CardContent>
              {loadingPlans ? (
                <div className="p-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                  <span>Cargando planes SaaS...</span>
                </div>
              ) : plans.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                  No hay planes SaaS registrados aún. Crea el primer plan corporativo.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {plans.map((plan) => (
                    <div
                      key={plan.id}
                      className="p-4 rounded-2xl border border-border bg-muted/20 hover:border-amber-500/40 transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-extrabold text-sm text-foreground">{plan.name}</h4>
                            <div className="text-xl font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                              S/ {Number(plan.price).toFixed(2)}
                              <span className="text-[10px] font-normal text-muted-foreground"> / mes</span>
                            </div>
                          </div>
                          <Badge variant={plan.isActive ? 'success' : 'destructive'} className="text-[9px]">
                            {plan.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="p-2 rounded-lg bg-background/80 border border-border/70">
                            <span className="text-muted-foreground block text-[10px]">Máx. Sedes</span>
                            <strong className="font-mono text-foreground">{plan.maxHotels}</strong>
                          </div>
                          <div className="p-2 rounded-lg bg-background/80 border border-border/70">
                            <span className="text-muted-foreground block text-[10px]">Habs / Sede</span>
                            <strong className="font-mono text-foreground">{plan.maxRoomsPerHotel}</strong>
                          </div>
                        </div>

                        {Array.isArray(plan.features) && plan.features.length > 0 && (
                          <ul className="space-y-1 text-[11px] text-muted-foreground">
                            {plan.features.map((feat, idx) => (
                              <li key={idx} className="flex items-start gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {plan.activeSubscriptionsCount ?? 0} suscripciones
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditPlanModal(plan)}
                            className="h-7 px-2 text-[11px] gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Editar</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={deletingPlanId === plan.id}
                            onClick={() => handleDeletePlan(plan)}
                            className="h-7 px-2 text-[11px] border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modal: Create / Edit SaaS Plan */}
      <Modal
        isOpen={planModalOpen}
        onClose={() => !savingPlan && setPlanModalOpen(false)}
        title={editingPlan ? `Editar Plan SaaS · ${editingPlan.name}` : 'Nuevo Plan SaaS'}
        description="Configura los límites de aprovisionamiento y características incluidas."
        maxWidth="lg"
      >
        <form onSubmit={handleSavePlan} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Nombre del Plan *</label>
            <Input
              required
              placeholder="ej. Enterprise Multi-Sede"
              value={planForm.name}
              onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
              className="h-9 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Máx. Hoteles</label>
              <Input
                type="number"
                min={1}
                required
                value={planForm.maxHotels}
                onChange={(e) => setPlanForm({ ...planForm, maxHotels: Number(e.target.value) || 1 })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Máx. Habs / Hotel</label>
              <Input
                type="number"
                min={1}
                required
                value={planForm.maxRoomsPerHotel}
                onChange={(e) => setPlanForm({ ...planForm, maxRoomsPerHotel: Number(e.target.value) || 1 })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Precio Mensual (S/)</label>
              <Input
                type="number"
                min={0}
                step="0.01"
                required
                value={planForm.price}
                onChange={(e) => setPlanForm({ ...planForm, price: Number(e.target.value) || 0 })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Características Incluidas (una por línea)
            </label>
            <textarea
              rows={4}
              value={planForm.featuresText}
              onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })}
              className="w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={planForm.isActive}
              onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })}
              className="rounded border-border accent-amber-500"
            />
            <span className="font-semibold text-foreground">Plan Activo para Nuevas Empresas</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPlanModalOpen(false)}
              disabled={savingPlan}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={savingPlan}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingPlan ? 'Guardando...' : editingPlan ? 'Guardar Cambios' : 'Crear Plan'}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
