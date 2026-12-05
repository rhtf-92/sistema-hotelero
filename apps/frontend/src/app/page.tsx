'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Database,
  Server,
  ShieldCheck,
  ExternalLink,
  Sparkles,
  Lock,
  ArrowRight,
  Globe2,
  Hotel,
  CreditCard,
  FileText,
  Zap,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { PublicHeader } from '../components/layouts/public-header';
import { PublicFooter } from '../components/layouts/public-footer';
import { usePlatformSettingsStore } from '../stores/platform-settings-store';
import { apiClient } from '../lib/api-client';

interface DynamicHotel {
  id: string;
  code: string;
  name: string;
  chain?: string;
  holding: string;
  city: string;
  ruc?: string;
  currency: string;
  port: number;
  publicUrl: string;
  dbName: string;
  sunatSeries?: string;
  specialty?: string;
  badgeColor: string;
}

export default function CentralPlatformLandingPage() {
  const platformSettings = usePlatformSettingsStore((s) => s.settings);
  const [hotels, setHotels] = useState<DynamicHotel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any[]>('/hotels/directory')
      .then((directory) => {
        if (!isMounted) return;
        if (Array.isArray(directory)) {
          const extracted: DynamicHotel[] = directory.map((h) => ({
            id: h.id,
            code: h.code || 'HOTEL',
            name: h.name,
            chain: h.companyName || h.holdingName || 'Holding Corporativo',
            holding: h.companyName || h.holdingName || 'Holding Corporativo',
            city: h.city || 'Perú',
            ruc: h.ruc || undefined,
            currency: h.defaultCurrency || h.currency || 'PEN',
            port: 3000,
            publicUrl: h.portalUrl || `/h/${encodeURIComponent(h.code || 'HOTEL')}`,
            dbName: `pms_tenant_${(h.code || 'hotel').toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
            sunatSeries: 'F001 / B001',
            specialty: h.address || 'Propiedad hotelera con portal independiente y base de datos aislada.',
            badgeColor: 'border-amber-500/35 text-amber-700 dark:text-amber-300 bg-amber-500/12',
          }));
          setHotels(extracted);
        } else {
          setHotels([]);
        }
      })
      .catch(() => {
        if (isMounted) setHotels([]);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const architecturalPillars = [
    {
      icon: Database,
      title: 'Aislamiento Database-per-Tenant',
      description:
        'Cada propiedad hotelera opera sobre su propia base de datos PostgreSQL 16 dedicada con cifrado AES-256-GCM. Garantiza blindaje estricto contra fuga de información o contaminación cruzada entre sedes.',
      accent: 'from-amber-500/20 to-amber-700/5 text-amber-700 dark:text-amber-300',
    },
    {
      icon: Zap,
      title: 'Motor Anti-Overbooking en Redis 7',
      description:
        'Bloqueos distribuidos atómicos por noche individual implementados en scripts Lua de alta velocidad. Impide reservaciones duplicadas concurrentes con TTL de seguridad de 15 minutos.',
      accent: 'from-rose-500/20 to-rose-700/5 text-rose-700 dark:text-rose-400',
    },
    {
      icon: FileText,
      title: 'Facturación SUNAT UBL 2.1 Nativa',
      description:
        'Emisión automática de Facturas (01), Boletas (03), Notas de Crédito (07) y Débito (08) con firma digital XAdES-BES, códigos QR y correlativos atómicos libres de colisión.',
      accent: 'from-indigo-500/20 to-indigo-700/5 text-indigo-700 dark:text-indigo-400',
    },
    {
      icon: Globe2,
      title: 'Exoneración Turística D.L. 919',
      description:
        'Cálculo fiscal dinámico: 0% IGV para turistas extranjeros no domiciliados en servicios de alojamiento y alimentación. 18% IGV estándar para huéspedes residentes peruanos.',
      accent: 'from-emerald-500/20 to-emerald-700/5 text-emerald-700 dark:text-emerald-400',
    },
    {
      icon: CreditCard,
      title: 'Pasarelas de Pago LatAm Blindadas',
      description:
        'Integración con Mercado Pago, Culqi y Niubiz validada criptográficamente con HMAC-SHA256 y comparación segura de tiempo constante (timingSafeEqual) ante webhooks.',
      accent: 'from-sky-500/20 to-sky-700/5 text-sky-700 dark:text-sky-400',
    },
    {
      icon: Server,
      title: 'Control Plane Multi-Empresa',
      description:
        'Consola centralizada para gestionar holdings corporativos, grupos hoteleros y sedes independientes con aprovisionamiento automático y monitoreo continuo de pools de conexión.',
      accent: 'from-purple-500/20 to-purple-700/5 text-purple-700 dark:text-purple-400',
    },
  ];

  return (
    <div className="min-h-screen hospitality-canvas bg-background text-foreground flex flex-col selection:bg-amber-500/25 selection:text-foreground transition-colors duration-200">
      {/* Top Header / Navigation Bar */}
      <PublicHeader />

      {/* Hero Section */}
      <section id="solucion" className="relative pt-20 pb-28 px-4 sm:px-6 lg:px-8 overflow-hidden">
        {/* Ambient Gradient Glows (Warm Champagne + Deep Sapphire, Light & Dark Safe) */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[760px] h-[380px] bg-amber-500/12 dark:bg-amber-400/10 blur-[135px] rounded-full pointer-events-none" />
        <div className="absolute top-1/3 right-10 w-[420px] h-[320px] bg-sky-700/10 dark:bg-sky-500/12 blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute bottom-0 left-10 w-[340px] h-[240px] bg-amber-600/8 dark:bg-amber-500/8 blur-[110px] rounded-full pointer-events-none" />

        <div className="max-w-5xl mx-auto text-center space-y-8 relative z-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold backdrop-blur-md shadow-2xs">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>{platformSettings.platformTagline || 'Arquitectura Database-per-Tenant de Alto Rendimiento'}</span>
          </div>

          <h1 className="font-display text-4xl sm:text-6xl lg:text-[4.25rem] font-bold tracking-tight text-foreground leading-[1.08]">
            {platformSettings.platformName || 'Plataforma PMS'}:{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-700 via-amber-500 to-amber-700 dark:from-amber-300 dark:via-amber-400 dark:to-amber-200">
              Holdings y Cadenas Multi-Sede
            </span>
          </h1>

          <p className="text-base sm:text-xl text-muted-foreground max-w-3xl mx-auto font-normal leading-relaxed">
            {platformSettings.platformDescription ||
              'Centralice la gobernanza de todas sus empresas matrices y sedes hoteleras independientes con aislamiento estricto por base de datos en PostgreSQL 16, cerrojos atómicos anti-overbooking en Redis 7 y cumplimiento tributario SUNAT UBL 2.1 automatizado.'}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link href="/login" className="w-full sm:w-auto">
              <Button
                size="lg"
                className="w-full sm:w-auto bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-bold text-sm sm:text-base px-8 py-6 rounded-2xl shadow-xl shadow-amber-500/25 border border-amber-400/45 gap-3 transition-all"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>Ingresar a la Consola Administrativa</span>
                <ArrowRight className="w-5 h-5" />
              </Button>
            </Link>

            <a href="#hoteles" className="w-full sm:w-auto">
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:w-auto border-border/85 bg-card/85 hover:bg-accent text-foreground text-sm sm:text-base px-8 py-6 rounded-2xl gap-2 backdrop-blur-md shadow-xs"
              >
                <Hotel className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <span>Ver Sedes en Operación</span>
              </Button>
            </a>
          </div>

          {/* Trust Highlights Badges */}
          <div className="pt-12 grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mx-auto">
            <div className="card-elevated p-4 rounded-2xl border border-border/85 bg-card/85 backdrop-blur-md text-center">
              <div className="text-2xl font-black text-amber-700 dark:text-amber-300 tabular-nums">100%</div>
              <div className="text-xs text-muted-foreground mt-1 font-medium">Aislamiento de Datos</div>
            </div>
            <div className="card-elevated p-4 rounded-2xl border border-border/85 bg-card/85 backdrop-blur-md text-center">
              <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">0% IGV</div>
              <div className="text-xs text-muted-foreground mt-1 font-medium">Turistas D.L. 919</div>
            </div>
            <div className="card-elevated p-4 rounded-2xl border border-border/85 bg-card/85 backdrop-blur-md text-center">
              <div className="text-2xl font-black text-sky-700 dark:text-sky-400 tabular-nums">UBL 2.1</div>
              <div className="text-xs text-muted-foreground mt-1 font-medium">SUNAT Certificado</div>
            </div>
            <div className="card-elevated p-4 rounded-2xl border border-border/85 bg-card/85 backdrop-blur-md text-center">
              <div className="text-2xl font-black text-indigo-700 dark:text-indigo-300 tabular-nums">Redis 7</div>
              <div className="text-xs text-muted-foreground mt-1 font-medium">Cero Overbooking</div>
            </div>
          </div>
        </div>
      </section>

      {/* Properties in Operation Section */}
      <section id="hoteles" className="py-24 border-t border-border/80 bg-muted/35">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center space-y-3 mb-16">
            <Badge variant="outline" className="text-xs text-amber-700 dark:text-amber-300 border-amber-500/35 bg-amber-500/10">
              Ecosistema Multi-Sede en Producción
            </Badge>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
              Sedes Hoteleras Activas en la Red
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
              Cada hotel cuenta con su propio portal web público para reservas y su respectivo panel operativo PMS
              con base de datos dedicada.
            </p>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center p-12 text-muted-foreground space-y-3">
              <RefreshCw className="w-8 h-8 animate-spin text-amber-600 dark:text-amber-400" />
              <p className="text-sm font-medium">Consultando sedes hoteleras activas...</p>
            </div>
          ) : hotels.length === 0 ? (
            <div className="card-elevated max-w-2xl mx-auto p-10 rounded-3xl border border-dashed border-amber-500/35 bg-card/85 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25 flex items-center justify-center mx-auto">
                <Hotel className="w-8 h-8" />
              </div>
              <h3 className="font-display text-2xl font-bold text-foreground tracking-tight">
                No hay sedes hoteleras activas en la red
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                El Control Plane está activo y libre de datos demo. Acceda a la Consola Central con credenciales de
                Super Administrador para registrar la primera empresa matriz y aprovisionar su sede hotelera independiente.
              </p>
              <div className="pt-2">
                <Link href="/login">
                  <Button className="bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-semibold text-xs h-10 px-5 rounded-xl gap-2 shadow-lg shadow-amber-500/20">
                    <Lock className="w-4 h-4" />
                    <span>Iniciar Sesión en Consola Central</span>
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {hotels.map((h) => (
                <Card
                  key={h.id}
                  className="card-elevated border-border/85 bg-card/90 backdrop-blur-md hover:border-amber-500/45 transition-all rounded-3xl overflow-hidden"
                >
                  <div className="h-1 w-full bg-gradient-to-r from-transparent via-amber-500/65 to-transparent" />
                  <CardContent className="p-6 sm:p-8 space-y-6">
                    {/* Top Header of Hotel Card */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${h.badgeColor}`}
                        >
                          Sede {h.code} · {h.city}
                        </span>
                        <h3 className="font-display text-2xl sm:text-[1.7rem] font-bold tracking-tight text-foreground mt-2.5">
                          {h.name}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">{h.chain}</p>
                      </div>
                      <div className="flex items-center gap-2 self-start sm:self-center px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 font-mono">EN VIVO</span>
                      </div>
                    </div>

                    {/* Technical Metadata */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-muted/55 border border-border/80 text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-semibold">Holding Matriz</span>
                        <strong className="text-foreground text-[11px] truncate block mt-0.5" title={h.holding}>
                          {h.holding.split(' ')[0]} {h.holding.split(' ')[1] || ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-semibold">Moneda Sede</span>
                        <strong className="text-foreground font-mono mt-0.5 block">{h.currency}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-semibold">Serie SUNAT</span>
                        <strong className="text-foreground font-mono mt-0.5 block">{h.sunatSeries}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-semibold">Ruta Unificada</span>
                        <strong className="text-amber-700 dark:text-amber-300 font-mono mt-0.5 block">/h/{h.code}</strong>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground italic border-l-2 border-amber-500/60 pl-3 leading-relaxed">
                      &quot;{h.specialty}&quot;
                    </p>

                    {/* Action Links to Unified Hotel Portal & Staff Login */}
                    <div className="pt-2 flex flex-col sm:flex-row gap-3">
                      <Link href={h.publicUrl} className="flex-1">
                        <Button
                          variant="outline"
                          className="w-full bg-background/70 hover:bg-accent text-foreground font-semibold text-xs h-11 rounded-xl border border-border/85 flex items-center justify-center gap-2 group"
                        >
                          <Globe2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <span>Abrir Portal Público ({h.code})</span>
                          <ExternalLink className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
                        </Button>
                      </Link>
                      <Link href={`${h.publicUrl}/login`} className="sm:w-auto">
                        <Button
                          className="w-full bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-semibold text-xs h-11 px-5 rounded-xl shadow-sm shadow-amber-500/20 flex items-center justify-center gap-2"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Acceso Staff</span>
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Architectural Pillars Section */}
      <section id="arquitectura" className="py-24 border-t border-border/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center space-y-3 mb-20">
            <Badge variant="outline" className="text-xs text-amber-700 dark:text-amber-300 border-amber-500/35 bg-amber-500/10">
              Arquitectura de Clase Empresarial
            </Badge>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
              Ingeniería Robusta Diseñada para Escalar
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
              Cada componente de la plataforma ha sido diseñado bajo principios de Domain-Driven Design (DDD),
              Clean Architecture y estrictos estándares de seguridad financiera.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {architecturalPillars.map((p, idx) => {
              const Icon = p.icon;
              return (
                <div
                  key={idx}
                  className="card-elevated p-8 rounded-3xl border border-border/85 bg-card/85 backdrop-blur-md hover:border-amber-500/45 transition-all space-y-4 group"
                >
                  <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${p.accent} flex items-center justify-center border border-border/60`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-foreground group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                    {p.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {p.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Compliance & Security Banner */}
      <section id="cumplimiento" className="py-20 border-t border-border/80 bg-muted/35">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="card-elevated relative overflow-hidden p-8 sm:p-12 rounded-3xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-card to-card flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-amber-500/75 to-transparent" />
            <div className="space-y-3 text-center md:text-left relative z-10">
              <div className="flex items-center justify-center md:justify-start gap-2 text-amber-700 dark:text-amber-300 text-xs font-bold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                <span>Seguridad & Fiscalidad Certificada</span>
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                ¿Listo para gobernar su cadena hotelera con control absoluto?
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-xl leading-relaxed">
                Inicie sesión en la Consola Central para gestionar holdings, consultar el estado de salud de las bases
                de datos y dar de alta nuevas propiedades.
              </p>
            </div>

            <div className="relative z-10">
              <Link href="/login">
                <Button
                  size="lg"
                  className="bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-bold text-sm px-8 py-6 rounded-2xl shadow-xl shadow-amber-500/25 border border-amber-400/50 flex items-center gap-2 group whitespace-nowrap transition-all"
                >
                  <Lock className="w-4 h-4" />
                  <span>Acceder a la Consola Central</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Corporate Footer */}
      <PublicFooter />
    </div>
  );
}