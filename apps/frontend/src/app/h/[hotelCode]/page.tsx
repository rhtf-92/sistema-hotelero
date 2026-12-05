'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Building2,
  MapPin,
  Phone,
  Mail,
  Globe2,
  Clock,
  BedDouble,
  Lock,
  ArrowLeft,
  Coins,
  ShieldCheck,
  Loader2,
  AlertCircle,
  Users,
} from 'lucide-react';
import { Card, CardContent } from '../../../components/ui/card';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import { ThemeToggle } from '../../../components/ui/theme-toggle';
import { HotelConfig } from '../../../stores/tenant-store';
import { usePlatformSettingsStore } from '../../../stores/platform-settings-store';
import { formatCurrency } from '../../../lib/utils';

export default function DynamicHotelPublicPortalPage() {
  const params = useParams();
  const hotelCode = decodeURIComponent(String(params?.hotelCode || ''));
  const platformName = usePlatformSettingsStore((s) => s.settings.platformName);

  const [hotel, setHotel] = useState<HotelConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hotelCode) return;
    let active = true;
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

    setLoading(true);
    setError(null);

    fetch(`${apiUrl}/hotels/config/${encodeURIComponent(hotelCode)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || `No se encontró la sede ${hotelCode}`);
        }
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        const data = json?.data ?? json;
        setHotel(data);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'No se pudo cargar la información de esta sede hotelera.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hotelCode]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Cargando portal de sede {hotelCode}...
        </span>
      </div>
    );
  }

  if (error || !hotel) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6">
        <Card className="max-w-md w-full border-border bg-card shadow-lg rounded-2xl">
          <CardContent className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-extrabold text-foreground">Sede no encontrada</h1>
            <p className="text-xs text-muted-foreground">
              {error || `La sede "${hotelCode}" no está registrada o no se encuentra activa.`}
            </p>
            <Link href="/">
              <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                <ArrowLeft className="w-3.5 h-3.5" />
                Volver a la plataforma central
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const locationParts = [hotel.district, hotel.province, hotel.department, hotel.city, hotel.country].filter(
    (v, i, arr) => Boolean(v) && arr.indexOf(v) === i,
  );
  const fullLocation = locationParts.join(', ') || 'Perú';
  const currencies = Array.isArray(hotel.currencies) ? hotel.currencies.filter((c) => c.isActive !== false) : [];
  const roomTypes = Array.isArray(hotel.roomTypes) ? hotel.roomTypes : [];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col transition-colors duration-200">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-18 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-slate-950 flex items-center justify-center font-bold shadow-md shadow-amber-500/20 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base sm:text-lg text-foreground truncate">{hotel.name}</span>
                <Badge variant="gold" className="text-[10px] font-mono shrink-0">
                  {hotel.code}
                </Badge>
              </div>
              <span className="text-[11px] text-muted-foreground truncate block">{fullLocation}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <Link href={`/h/${encodeURIComponent(hotel.code)}/login`}>
              <Button
                size="sm"
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 px-3.5 rounded-xl gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Acceso Staff PMS</span>
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative py-14 px-4 sm:px-6 border-b border-border/70 bg-gradient-to-br from-amber-500/8 via-background to-background">
        <div className="max-w-6xl mx-auto space-y-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{platformName || 'Plataforma Central'}</span>
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            <div className="lg:col-span-2 space-y-3">
              {hotel.companyName && (
                <Badge variant="outline" className="text-[11px] font-semibold">
                  {hotel.companyName}
                </Badge>
              )}
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground">{hotel.name}</h1>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                {hotel.description || hotel.tagline || 'Propiedad hotelera gestionada con aislamiento Database-per-Tenant y facturación electrónica SUNAT UBL 2.1.'}
              </p>

              {/* Contact & Location Chips */}
              <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-muted-foreground">
                {hotel.address && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-amber-500" />
                    {hotel.address} · {fullLocation}
                  </span>
                )}
                {hotel.phone && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Phone className="w-3.5 h-3.5 text-amber-500" />
                    {hotel.phone}
                  </span>
                )}
                {hotel.email && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Mail className="w-3.5 h-3.5 text-amber-500" />
                    {hotel.email}
                  </span>
                )}
                {hotel.website && (
                  <a
                    href={hotel.website.startsWith('http') ? hotel.website : `https://${hotel.website}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    <Globe2 className="w-3.5 h-3.5" />
                    {hotel.website}
                  </a>
                )}
              </div>
            </div>

            {/* Hotel Quick Info Card */}
            <Card className="border-border bg-card/85 shadow-sm rounded-2xl">
              <CardContent className="p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground uppercase tracking-wider text-[11px]">
                    Información de la Sede
                  </span>
                  <Badge variant="success" className="text-[10px]">
                    Operativo
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-muted/40 border border-border/60">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Check-in</span>
                    <strong className="font-mono text-foreground flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3 text-amber-500" />
                      {hotel.checkInTime || '14:00'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Check-out</span>
                    <strong className="font-mono text-foreground flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3 text-amber-500" />
                      {hotel.checkOutTime || '11:00'}
                    </strong>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Coins className="w-3 h-3 text-amber-500" />
                    Monedas Aceptadas
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {currencies.length > 0 ? (
                      currencies.map((c) => (
                        <Badge key={c.code} variant={c.isDefault ? 'gold' : 'outline'} className="text-[10px] font-mono">
                          {c.symbol} {c.code} {c.isDefault ? '★' : ''}
                        </Badge>
                      ))
                    ) : (
                      <Badge variant="gold" className="text-[10px] font-mono">
                        {hotel.defaultCurrency || hotel.currency || 'PEN'} ★
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-border/60 flex flex-col gap-2">
                  <Link href={`/h/${encodeURIComponent(hotel.code)}/admin`}>
                    <Button className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 rounded-xl gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Ingresar al Panel Administrativo</span>
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Room Types Catalog */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-foreground tracking-tight">
              Habitaciones & Tarifas Disponibles
            </h2>
            <p className="text-xs text-muted-foreground">
              Inventario cargado en tiempo real desde la base de datos aislada de {hotel.name}.
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {roomTypes.length} categorías
          </Badge>
        </div>

        {roomTypes.length === 0 ? (
          <Card className="border-dashed border-border bg-card/50 rounded-2xl">
            <CardContent className="p-12 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                <BedDouble className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-foreground">
                Aún no hay categorías de habitaciones publicadas
              </h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Esta sede ha sido aprovisionada recientemente con su base de datos dedicada limpia. El gerente o
                administrador puede configurar tipos de habitación y tarifas desde el panel administrativo.
              </p>
              <div className="pt-2">
                <Link href={`/h/${encodeURIComponent(hotel.code)}/login`}>
                  <Button variant="outline" size="sm" className="text-xs gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                    <span>Configurar desde Panel de Sede</span>
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {roomTypes.map((rt) => (
              <Card key={rt.id} className="border-border bg-card hover:border-amber-500/40 transition-all rounded-2xl overflow-hidden shadow-xs">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge variant="outline" className="text-[10px] font-mono mb-1.5">
                        {rt.code}
                      </Badge>
                      <h3 className="font-bold text-base text-foreground">{rt.name}</h3>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono">
                        {formatCurrency(Number(rt.basePrice || 0), hotel.defaultCurrency || hotel.currency || 'PEN')}
                      </span>
                      <span className="text-[10px] text-muted-foreground block">por noche</span>
                    </div>
                  </div>
                  {rt.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2">{rt.description}</p>
                  )}
                  <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-amber-500" />
                      Hasta {rt.capacity} huéspedes
                    </span>
                    <Link href="/booking">
                      <Button size="sm" className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
                        Reservar
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
