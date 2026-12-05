'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Building2,
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  ArrowLeft,
  MapPin,
  KeyRound,
} from 'lucide-react';
import { useTenantStore, HotelConfig } from '../../../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../../../stores/platform-settings-store';
import type { UserSession } from '../../../../stores/auth-store';
import { saveHotelSession, getHotelAdminBasePath } from '../../../../lib/hotel-session';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';
import { useToast } from '../../../../components/ui/toast';
import { ThemeToggle } from '../../../../components/ui/theme-toggle';

export default function DynamicHotelLoginPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const { enterHotelWorkspace } = useTenantStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);

  const hotelCode = decodeURIComponent(String(params?.hotelCode || ''));

  const [hotelInfo, setHotelInfo] = useState<HotelConfig | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!hotelCode) return;
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
    fetch(`${apiUrl}/hotels/config/${encodeURIComponent(hotelCode)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json) setHotelInfo(json?.data ?? json);
      })
      .catch(() => {});
  }, [hotelCode]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast.error('Campos Requeridos', 'Ingrese su correo electrónico y contraseña.');
      return;
    }

    setLoading(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const res = await fetch(`${apiUrl}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Hotel-ID': hotelCode,
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          hotelId: hotelCode,
          hotelCode,
          authScope: 'HOTEL',
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || 'Credenciales de acceso no válidas para esta sede.');
      }

      const json = await res.json();
      const accessToken = json.data?.accessToken || json.accessToken;
      const rawUser = json.data?.user || json.user;

      if (!accessToken || !rawUser) {
        throw new Error('El servidor no retornó una sesión de autenticación válida.');
      }

      // Defense in depth: strictly reject HQ GlobalUser tokens in isolated hotel portal
      if ((rawUser.isGlobal === true && !rawUser.isCompanyAdmin) || rawUser.tokenScope === 'HQ') {
        throw new Error(
          `Las cuentas de ${platformSettings.platformName || 'Consola Central'} no pueden iniciar sesión en el panel de una sede. Usa las credenciales del SuperAdmin de esta empresa o del personal de esta sede.`,
        );
      }

      const user: UserSession = {
        id: rawUser.id || rawUser.userId,
        email: rawUser.email,
        fullName: rawUser.fullName || rawUser.name || 'Personal de Sede',
        role: rawUser.role || 'RECEPCIONISTA',
        isGlobal: false,
        isCompanyAdmin: Boolean(rawUser.isCompanyAdmin),
        tokenScope: 'HOTEL',
        hotelId: rawUser.hotel_id || rawUser.hotelId || hotelInfo?.id,
        hotelCode: rawUser.hotelCode || hotelCode,
        hotelName: rawUser.hotelName || hotelInfo?.name || hotelCode,
        companyId: rawUser.companyId || hotelInfo?.companyId,
        companyName: rawUser.companyName || hotelInfo?.companyName,
        companyHotels: Array.isArray(rawUser.companyHotels) ? rawUser.companyHotels : [],
        assignedHotelIds: Array.isArray(rawUser.assignedHotelIds) ? rawUser.assignedHotelIds : [hotelCode],
        roleId: rawUser.roleId,
        roleName: rawUser.roleName,
        profileId: rawUser.profileId,
        profileName: rawUser.profileName,
        profileScope: rawUser.profileScope || (rawUser.isCompanyAdmin ? 'HOLDING' : 'HOTEL'),
        allowedModules: Array.isArray(rawUser.allowedModules) ? rawUser.allowedModules : ['dashboard'],
        permissions: Array.isArray(rawUser.permissions) ? rawUser.permissions : [],
      };

      // Strict per-tab isolation: save ONLY in sessionStorage (never touch HQ localStorage)
      saveHotelSession(hotelCode, accessToken, user);
      await enterHotelWorkspace(hotelCode);

      toast.success(
        'Acceso Concedido',
        `Bienvenido al panel operativo de ${hotelInfo?.name || hotelCode}, ${user.fullName}.`,
      );
      router.push(`${getHotelAdminBasePath(hotelCode)}/dashboard`);
    } catch (err: any) {
      toast.error('Error de Autenticación', err?.message || 'No fue posible iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen hospitality-canvas bg-background text-foreground flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden selection:bg-amber-500/25 selection:text-foreground transition-colors duration-200">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[580px] h-[300px] bg-amber-500/12 dark:bg-amber-400/10 blur-[130px] rounded-full pointer-events-none" />
      <div className="absolute bottom-8 right-10 w-[340px] h-[240px] bg-sky-700/10 dark:bg-indigo-500/12 blur-[120px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md mb-6 flex items-center justify-between relative z-10">
        <Link
          href={`/h/${encodeURIComponent(hotelCode)}`}
          className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-amber-700 dark:hover:text-amber-300 transition-colors font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al portal de la sede</span>
        </Link>
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md space-y-6 relative z-10">
        <div className="text-center space-y-2.5">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-700 text-slate-950 shadow-xl shadow-amber-500/20 ring-1 ring-amber-400/40">
            <Building2 className="h-7 w-7 text-slate-950" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <Badge variant="gold" className="text-[10px] font-mono">
              Sede {hotelCode}
            </Badge>
            {hotelInfo?.city && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground font-medium">
                <MapPin className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                {hotelInfo.city}
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {hotelInfo?.name || `Panel Operativo · ${hotelCode}`}
          </h1>
          <p className="text-xs text-muted-foreground">
            {hotelInfo?.companyName
              ? `${hotelInfo.companyName} · Sesión independiente y aislada por pestaña`
              : 'Acceso exclusivo para SuperAdmin de Empresa y Personal de Sede'}
          </p>
        </div>

        <Card className="rounded-3xl bg-card/95 backdrop-blur-xl border-border/85 shadow-2xl overflow-hidden relative">
          <div className="h-1 w-full bg-gradient-to-r from-amber-400/30 via-amber-500 to-amber-400/30" />
          <CardHeader className="pb-4 pt-6 px-6 sm:px-8">
            <CardTitle className="text-lg font-bold text-foreground flex items-center justify-between">
              <span>Iniciar Sesión de Sede</span>
              <Badge variant="outline" className="text-[10px] font-mono border-border/85">
                Sesión Aislada
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground leading-relaxed">
              Ingresa con las credenciales del <strong>SuperAdmin de la Empresa</strong> (para gestionar todas sus sedes) o del{' '}
              <strong>Personal de la Sede</strong> (Gerente, Recepcionista, Housekeeping, Auditor).
            </CardDescription>
          </CardHeader>

          <CardContent className="px-6 sm:px-8 pb-8">
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold text-foreground/85 uppercase tracking-wider block mb-1.5">
                  Correo Electrónico
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 bg-background/80 border-input text-foreground placeholder:text-muted-foreground rounded-xl h-11 text-xs"
                    placeholder="admin@tuempresa.com o gerente@sede.com"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-foreground/85 uppercase tracking-wider block mb-1.5">
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10 bg-background/80 border-input text-foreground placeholder:text-muted-foreground rounded-xl h-11 text-xs"
                    placeholder="••••••••••••"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-muted/50 border border-border/80 text-[11px] text-muted-foreground flex items-start gap-2 leading-relaxed">
                <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Esta sesión es independiente por pestaña (<code>sessionStorage</code>) y está estrictamente aislada de {platformSettings.platformName || 'Consola Central'}.
                </span>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-bold text-xs sm:text-sm h-11 rounded-xl shadow-lg shadow-amber-500/25 border border-amber-400/45 gap-2 transition-all"
              >
                {loading ? 'Autenticando en Sede...' : 'Ingresar al Panel del Hotel'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground font-medium">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>Aislamiento estricto Empresa / Sede · RBAC activo</span>
        </div>
      </div>
    </div>
  );
}
