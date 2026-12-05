'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { Loader2, ShieldAlert, ArrowLeft } from 'lucide-react';
import { useTenantStore } from '../../../../stores/tenant-store';
import type { UserSession } from '../../../../stores/auth-store';
import {
  getHotelAdminBasePath,
  getHotelSessionToken,
  getHotelSessionUser,
  verifyHotelSessionLive,
} from '../../../../lib/hotel-session';
import { canAccessRoute } from '../../../../lib/rbac';
import { AdminSidebar } from '../../../../components/layouts/admin-sidebar';
import { AdminHeader } from '../../../../components/layouts/admin-header';
import { AdminFooter } from '../../../../components/layouts/admin-footer';
import { MobileNav } from '../../../../components/layouts/mobile-nav';
import { Card, CardContent } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';
import { Button } from '../../../../components/ui/button';

export default function HotelAdminIsolatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { enterHotelWorkspace } = useTenantStore();

  const hotelCode = decodeURIComponent(String(params?.hotelCode || ''));
  const basePath = getHotelAdminBasePath(hotelCode);
  const loginPath = `/h/${encodeURIComponent(hotelCode)}/login`;

  const [checking, setChecking] = useState(true);
  const [authorizedUser, setAuthorizedUser] = useState<UserSession | null>(null);

  useEffect(() => {
    let active = true;
    if (!hotelCode) {
      router.replace('/');
      return;
    }

    const token = getHotelSessionToken(hotelCode);
    if (!token) {
      setChecking(false);
      setAuthorizedUser(null);
      router.replace(loginPath);
      return;
    }

    // Show cached user immediately only if it is NOT an HQ GlobalUser
    const cached = getHotelSessionUser(hotelCode);
    if (cached && !((cached.isGlobal === true && !cached.isCompanyAdmin) || cached.tokenScope === 'HQ')) {
      setAuthorizedUser(cached);
    }

    Promise.all([verifyHotelSessionLive(hotelCode), enterHotelWorkspace(hotelCode)]).then(
      ([verification]) => {
        if (!active) return;
        const verifiedUser = verification.user;
        const isInvalidHqLeak =
          verifiedUser &&
          ((verifiedUser.isGlobal === true && !verifiedUser.isCompanyAdmin) ||
            verifiedUser.tokenScope === 'HQ');
        if (!verification.valid || !verifiedUser || isInvalidHqLeak) {
          setAuthorizedUser(null);
          setChecking(false);
          router.replace(loginPath);
          return;
        }
        setAuthorizedUser(verifiedUser);
        setChecking(false);
      },
    );

    return () => {
      active = false;
    };
  }, [hotelCode, loginPath, router, enterHotelWorkspace]);

  if (checking || !authorizedUser) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-muted-foreground gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
        <span className="text-xs font-semibold tracking-wider uppercase">
          Verificando sesión aislada de la sede {hotelCode}...
        </span>
      </div>
    );
  }

  const isRouteAllowed = canAccessRoute(authorizedUser, pathname);

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <AdminSidebar />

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
                        Política de Seguridad RBAC · Sede {hotelCode}
                      </Badge>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                        Acceso Restringido por Política RBAC
                      </h2>
                      <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        Tu rol actual ({authorizedUser.roleName || authorizedUser.role}) no cuenta con autorización para acceder a{' '}
                        <code className="px-1.5 py-0.5 rounded bg-muted font-mono text-foreground text-xs">
                          {pathname}
                        </code>
                        .
                      </p>
                    </div>

                    <div className="pt-2">
                      <Link href={`${basePath}/dashboard`}>
                        <Button className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-10 px-5 rounded-xl gap-2 shadow-md shadow-amber-500/20">
                          <ArrowLeft className="w-4 h-4" />
                          <span>Volver al Dashboard de Sede</span>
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

      <MobileNav />
    </div>
  );
}
