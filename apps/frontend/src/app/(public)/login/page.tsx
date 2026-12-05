'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';
import { useAuthStore, isValidHqUser, UserSession } from '../../../stores/auth-store';
import { usePlatformSettingsStore } from '../../../stores/platform-settings-store';
import { PlatformBrandLogo } from '../../../components/common/platform-brand-logo';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../../components/ui/card';
import { useToast } from '../../../components/ui/toast';
import { ThemeToggle } from '../../../components/ui/theme-toggle';

export default function CentralLoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { login, logout, isAuthenticated, token, user: currentUser } = useAuthStore();
  const platformSettings = usePlatformSettingsStore((s) => s.settings);

  const [email, setEmail] = useState('admin@hotel-pms.com');
  const [password, setPassword] = useState('SuperAdmin2026!');
  const [loading, setLoading] = useState(false);

  // If user already has a valid HQ session, redirect directly to /admin/dashboard.
  // If localStorage contains a contaminated hotel/company session, purge it and stay on /login.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storedToken = localStorage.getItem('auth_token');
    const storedUserRaw = localStorage.getItem('auth_user');
    let parsedUser: UserSession | null = currentUser;
    if (!parsedUser && storedUserRaw) {
      try {
        parsedUser = JSON.parse(storedUserRaw) as UserSession;
      } catch {
        parsedUser = null;
      }
    }

    if (storedToken || (isAuthenticated && token)) {
      if (isValidHqUser(parsedUser)) {
        router.replace('/admin/dashboard');
      } else {
        logout();
        try {
          localStorage.removeItem('pms_active_hotel_code');
        } catch {}
      }
    }
  }, [isAuthenticated, token, currentUser, logout, router]);

  const demoAccounts = [
    {
      role: 'SuperAdmin Global (Control Plane)',
      email: 'admin@hotel-pms.com',
      password: 'SuperAdmin2026!',
      badge: 'Acceso Total',
      desc: 'Gestión central de holdings corporativos, aprovisionamiento y seguridad IAM',
    },
  ];

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const res = await fetch(`${apiUrl}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          authScope: 'HQ',
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || 'Credenciales de acceso no válidas.');
      }

      const json = await res.json();
      const accessToken = json.data?.accessToken || json.accessToken;
      const rawUser = json.data?.user || json.user;

      if (!accessToken || !rawUser) {
        throw new Error('El servidor no retornó una sesión de autenticación válida.');
      }

      // Defense in depth: strictly reject CompanyUser or TenantUser in Central HQ login
      const candidateUser: UserSession = {
        id: rawUser.id || rawUser.userId,
        email: rawUser.email,
        fullName: rawUser.fullName || rawUser.name || 'Usuario',
        role: rawUser.role || 'GUEST',
        isGlobal: rawUser.isGlobal === true,
        isCompanyAdmin: Boolean(rawUser.isCompanyAdmin),
        tokenScope: rawUser.tokenScope,
        hotelId: rawUser.hotel_id || rawUser.hotelId,
        assignedHotelIds: Array.isArray(rawUser.assignedHotelIds) ? rawUser.assignedHotelIds : [],
        roleId: rawUser.roleId,
        roleName: rawUser.roleName,
        profileId: rawUser.profileId,
        profileName: rawUser.profileName,
        profileScope: rawUser.profileScope || 'GLOBAL',
        allowedModules: Array.isArray(rawUser.allowedModules) ? rawUser.allowedModules : ['dashboard'],
        permissions: Array.isArray(rawUser.permissions) ? rawUser.permissions : [],
      };

      if (!isValidHqUser(candidateUser)) {
        const targetCode = rawUser.hotelCode || '<código>';
        throw new Error(
          `Acceso restringido: los usuarios de empresas y sedes hoteleras no pueden iniciar sesión en la Plataforma Central. Ingrese desde el portal independiente de su sede (/h/${targetCode}/login).`,
        );
      }

      const accepted = login(accessToken, candidateUser);
      if (!accepted) {
        throw new Error(`Sesión rechazada por política de aislamiento de ${platformSettings.platformName || 'Consola Central'}.`);
      }

      toast.success(
        'Autenticación Exitosa',
        `Bienvenido a tu Dashboard Ejecutivo, ${candidateUser.fullName}.`,
      );

      router.push('/admin/dashboard');
    } catch (err: any) {
      toast.error('Error de Acceso', err.message || 'No fue posible iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const selectDemoAccount = (acc: (typeof demoAccounts)[0]) => {
    setEmail(acc.email);
    setPassword(acc.password);
  };

  return (
    <div className="min-h-screen hospitality-canvas bg-background text-foreground flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden selection:bg-amber-500/25 selection:text-foreground transition-colors duration-200">
      {/* Background glow effects (Travertine Warm Gold + Obsidian Sapphire) */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[320px] bg-amber-500/12 dark:bg-amber-400/10 blur-[130px] rounded-full pointer-events-none" />
      <div className="absolute bottom-8 right-10 w-[360px] h-[260px] bg-sky-700/10 dark:bg-indigo-500/12 blur-[120px] rounded-full pointer-events-none" />

      {/* Return to homepage link + Theme Toggle */}
      <div className="w-full max-w-md mb-6 flex items-center justify-between relative z-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-amber-700 dark:hover:text-amber-300 transition-colors font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a la portada corporativa</span>
        </Link>
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md space-y-6 relative z-10">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="flex justify-center">
            <PlatformBrandLogo size="lg" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
            {platformSettings.platformName || 'Consola Central'}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {platformSettings.platformTagline || 'Control Plane Corporativo · Consola Central SaaS'}
          </p>
        </div>

        {/* Login Card */}
        <Card className="rounded-3xl bg-card/95 backdrop-blur-xl border-border/85 shadow-2xl overflow-hidden relative">
          <div className="h-1 w-full bg-gradient-to-r from-amber-400/30 via-amber-500 to-amber-400/30" />
          <CardHeader className="pb-4 pt-6 px-6 sm:px-8">
            <CardTitle className="text-lg font-bold text-foreground flex items-center justify-between">
              <span>Iniciar Sesión</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 bg-amber-500/12 px-2.5 py-1 rounded-full border border-amber-500/30">
                SuperAdmin
              </span>
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Ingrese sus credenciales corporativas para gestionar holdings y bases de datos.
            </CardDescription>
            <p className="text-[11px] text-amber-800 dark:text-amber-300/95 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2.5 mt-2 leading-relaxed">
              Acceso exclusivo para {platformSettings.platformName || 'Consola Central'}. El personal y administradores de hoteles deben ingresar desde el portal independiente de su sede.
            </p>
          </CardHeader>

          <CardContent className="px-6 sm:px-8 pb-8 space-y-5">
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
                    placeholder="admin@hotel-pms.com"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-foreground/85 uppercase tracking-wider block mb-1.5">
                  Contraseña de Seguridad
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

              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-bold text-xs sm:text-sm h-11 rounded-xl shadow-lg shadow-amber-500/25 border border-amber-400/45 gap-2 transition-all"
              >
                {loading ? 'Validando Acceso en Control Plane...' : 'Ingresar a la Consola Administrativa'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            {/* Quick Demo Switcher */}
            <div className="pt-4 border-t border-border/80">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-2.5 text-center">
                Credencial de Acceso Inicial Sembrada
              </span>
              <div className="grid grid-cols-1 gap-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => selectDemoAccount(acc)}
                    className="p-3 rounded-2xl border border-border/85 bg-muted/45 hover:bg-muted/85 hover:border-amber-500/45 transition-all text-left flex items-start justify-between group"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span className="text-xs font-bold text-foreground group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                          {acc.role}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground block font-mono">{acc.email}</span>
                      <p className="text-[10px] text-muted-foreground pt-0.5">{acc.desc}</p>
                    </div>
                    <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/12 border border-amber-500/25 px-2 py-0.5 rounded-full shrink-0">
                      {acc.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Security Badge */}
        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground font-medium">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>Acceso cifrado y autenticado vía JWT Bearer Token</span>
        </div>
      </div>
    </div>
  );
}