'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Database,
  FileCheck2,
  Lock,
  Server,
  ExternalLink,
  Mail,
  Phone,
  Globe2,
} from 'lucide-react';
import { PlatformBrandLogo } from '../common/platform-brand-logo';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';

export function PublicFooter() {
  const settings = usePlatformSettingsStore((s) => s.settings);

  return (
    <footer className="mt-auto border-t border-border/80 bg-header/85 backdrop-blur-xl text-muted-foreground transition-colors duration-200">
      <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-amber-500/40 to-transparent" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 pb-10 border-b border-border/80">
          {/* Column 1: Brand */}
          <div className="space-y-3 lg:col-span-2">
            <div className="flex items-center gap-3">
              <PlatformBrandLogo size="sm" />
              <div>
                <span className="font-display font-bold text-lg text-foreground block leading-tight tracking-tight">
                  {settings.platformName || 'Plataforma PMS'}
                </span>
                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                  {settings.platformTagline || 'SaaS PMS Multi-Propiedad · Consola Central'}
                </span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-md">
              {settings.platformDescription ||
                'Plataforma cloud de grado empresarial diseñada para holdings y cadenas hoteleras en Perú y LatAm, con aislamiento estricto Database-per-Tenant, control de acceso RBAC granular y facturación electrónica SUNAT UBL 2.1.'}
            </p>
            {(settings.supportEmail || settings.supportPhone || settings.websiteUrl) && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                {settings.supportEmail && (
                  <a
                    href={`mailto:${settings.supportEmail}`}
                    className="inline-flex items-center gap-1 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                  >
                    <Mail className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>{settings.supportEmail}</span>
                  </a>
                )}
                {settings.supportPhone && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>{settings.supportPhone}</span>
                  </span>
                )}
                {settings.websiteUrl && (
                  <a
                    href={settings.websiteUrl.startsWith('http') ? settings.websiteUrl : `https://${settings.websiteUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                  >
                    <Globe2 className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>{settings.websiteUrl}</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Column 2: Platform Links */}
          <div className="space-y-3">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-foreground">
              Plataforma
            </h4>
            <ul className="space-y-2.5 text-xs">
              <li>
                <a href="/#solucion" className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors">
                  Solución SaaS Multi-Empresa
                </a>
              </li>
              <li>
                <a href="/#hoteles" className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors">
                  Sedes Hoteleras Activas
                </a>
              </li>
              <li>
                <a href="/#arquitectura" className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors">
                  Arquitectura Cloud
                </a>
              </li>
              <li>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Consola Administrativa Central
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Security & Architecture */}
          <div className="space-y-3">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-foreground">
              Seguridad & Cumplimiento
            </h4>
            <ul className="space-y-2.5 text-xs">
              <li className="flex items-center gap-2">
                <Database className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>PostgreSQL 16 Database-per-Tenant</span>
              </li>
              <li className="flex items-center gap-2">
                <Server className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>Redis 7 Anti-Overbooking Lua</span>
              </li>
              <li className="flex items-center gap-2">
                <FileCheck2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>SUNAT UBL 2.1 · D.L. 919 (0% IGV)</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>IAM & Control de Acceso RBAC</span>
              </li>
              <li className="pt-1">
                <a
                  href="http://localhost:3001/docs"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-muted-foreground hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                >
                  <span>Documentación Swagger API</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px]">
          <p className="text-muted-foreground">
            {settings.footerText || `© 2026 ${settings.platformName || 'Plataforma PMS'}`}. Todos los derechos reservados.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {settings.companyRuc && (
              <>
                <span className="font-mono text-muted-foreground">RUC: {settings.companyRuc}</span>
                <span className="text-border">·</span>
              </>
            )}
            {settings.termsUrl && (
              <a
                href={settings.termsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
              >
                Términos
              </a>
            )}
            {settings.privacyUrl && (
              <a
                href={settings.privacyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
              >
                Privacidad
              </a>
            )}
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/12 border border-amber-500/30 font-mono font-bold text-amber-700 dark:text-amber-300">
              {settings.platformShortName || 'PMS'} · v2.5
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
