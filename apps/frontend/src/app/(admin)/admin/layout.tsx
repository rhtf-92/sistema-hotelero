'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore, isValidHqUser } from '../../../stores/auth-store';
import { useTenantStore } from '../../../stores/tenant-store';
import { AdminSidebar } from '../../../components/layouts/admin-sidebar';
import { AdminHeader } from '../../../components/layouts/admin-header';
import { AdminFooter } from '../../../components/layouts/admin-footer';
import { MobileNav } from '../../../components/layouts/mobile-nav';
import { canAccessRoute } from '../../../lib/rbac';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import { Card, CardContent } from '../../../components/ui/card';
import { Loader2, ShieldAlert, ArrowLeft } from 'lucide-react';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { token, user, logout, refreshSession } = useAuthStore();
  const { workspaceMode, exitToControlPlane } = useTenantStore();
  const [mounted, setMounted] = useState(false);
  const refreshedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    const storedToken = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
    if (!storedToken && !token) {
      router.replace('/login');
      return;
    }

    if (user && !isValidHqUser(user)) {
      logout();
      exitToControlPlane();
      router.replace('/login');
      return;
    }

    if (!refreshedRef.current) {
      refreshedRef.current = true;
      refreshSession().then((valid) => {
        if (!valid) {
          exitToControlPlane();
          router.replace('/login');
        }
      });
    }
  }, [token, user, logout, exitToControlPlane, router, refreshSession]);

  // /admin/* is 100% EXCLUSIVE to Central Platform HQ — always keep workspaceMode === 'HQ'
  useEffect(() => {
    if (!mounted) return;
    if (workspaceMode !== 'HQ') {
      exitToControlPlane();
    }
  }, [mounted, workspaceMode, exitToControlPlane]);

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-muted-foreground gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
        <span className="text-xs font-semibold tracking-wider uppercase">Verificando sesión corporativa...</span>
      </div>
    );
  }

  const effectiveToken = token || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null);
  if (!effectiveToken || (user && !isValidHqUser(user))) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-muted-foreground gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
        <span className="text-xs font-semibold tracking-wider uppercase">Redirigiendo a inicio de sesión...</span>
      </div>
    );
  }

  const isRouteAllowed = !user || canAccessRoute(user, pathname);

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop & Tablet Sidebar */}
      <AdminSidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <AdminHeader />
        <main className="flex-1 hospitality-canvas p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 overflow-y-auto">
          <div className="max-w-[1600px] mx-auto w-full">
            {isRouteAllowed ? (
              children
            ) : (
              <div className="max-w-xl mx-auto mt-12">
                <Card className="border-rose-500/30 bg-card shadow-lg rounded-2xl overflow-hidden">
                  <CardContent className="p-8 text-center space-y-5">
                    <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-500 flex items-center justify-center mx-auto">
                      <ShieldAlert className="w-8 h-8" />
                    </div>

                    <div className="space-y-2">
                      <Badge variant="destructive" className="text-[10px] uppercase tracking-wider font-bold">
                        Política de Seguridad RBAC
                      </Badge>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                        Acceso Restringido por Política RBAC
                      </h2>
                      <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        Tu perfil actual no cuenta con autorización para acceder a la ruta{' '}
                        <code className="px-1.5 py-0.5 rounded bg-muted font-mono text-foreground text-xs">
                          {pathname}
                        </code>
                        .
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-muted/40 border border-border text-xs flex flex-wrap items-center justify-center gap-3">
                      <span>
                        <strong className="text-muted-foreground">Rol:</strong>{' '}
                        <span className="font-bold text-foreground">{user?.roleName || user?.role}</span>
                      </span>
                      <span className="text-border">|</span>
                      <span>
                        <strong className="text-muted-foreground">Perfil:</strong>{' '}
                        <span className="font-bold text-foreground">{user?.profileName || 'Estándar'}</span>
                      </span>
                      <span className="text-border">|</span>
                      <span>
                        <strong className="text-muted-foreground">Scope:</strong>{' '}
                        <span className="font-mono font-bold text-foreground">{user?.profileScope || 'GLOBAL'}</span>
                      </span>
                    </div>

                    <div className="pt-2">
                      <Link href="/admin/dashboard">
                        <Button className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-10 px-5 rounded-xl gap-2 shadow-md shadow-amber-500/20">
                          <ArrowLeft className="w-4 h-4" />
                          <span>Volver al Dashboard Ejecutivo</span>
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </main>
        <AdminFooter />
      </div>

      {/* Mobile Bottom Navigation (<768px) */}
      <MobileNav />
    </div>
  );
}
