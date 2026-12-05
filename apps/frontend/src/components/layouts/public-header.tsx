'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldCheck,
  Menu,
  X,
  Lock,
  ArrowRight,
  Layers,
  Hotel,
  FileCheck2,
  Sparkles,
} from 'lucide-react';
import { Button } from '../ui/button';
import { ThemeToggle } from '../ui/theme-toggle';
import { PlatformBrandLogo } from '../common/platform-brand-logo';
import { usePlatformSettingsStore } from '../../stores/platform-settings-store';
import { cn } from '../../lib/utils';

const NAV_LINKS = [
  { label: 'Solución SaaS', href: '/#solucion', icon: Sparkles },
  { label: 'Sedes Activas', href: '/#hoteles', icon: Hotel },
  { label: 'Arquitectura', href: '/#arquitectura', icon: Layers },
  { label: 'Cumplimiento Fiscal', href: '/#cumplimiento', icon: FileCheck2 },
];

export function PublicHeader() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const settings = usePlatformSettingsStore((s) => s.settings);

  return (
    <header className="sticky top-0 z-50 border-b border-border/80 bg-header/85 backdrop-blur-xl text-foreground transition-colors duration-200 shadow-2xs">
      <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <Link href="/" className="flex items-center gap-3 group shrink-0">
          <PlatformBrandLogo size="md" className="group-hover:scale-105 transition-transform" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-xl sm:text-2xl tracking-tight text-foreground">
                {settings.platformName || 'Plataforma PMS'}
              </span>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                {settings.platformShortName || 'PMS'}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground hidden sm:block font-medium">
              {settings.platformTagline || 'Plataforma Cloud Multi-Propiedad & Facturación SUNAT'}
            </p>
          </div>
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-1 text-sm font-medium">
          {NAV_LINKS.map((link) => {
            const isActive = pathname === link.href;
            return (
              <a
                key={link.label}
                href={link.href}
                className={cn(
                  'px-3.5 py-2 rounded-xl transition-colors',
                  isActive
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/70',
                )}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Desktop Actions */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <ThemeToggle />
          <div className="h-5 w-px bg-border/80 mx-0.5" />
          <Link href="/login">
            <Button
              variant="default"
              className="bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-semibold text-xs sm:text-sm px-4 sm:px-5 h-10 rounded-xl shadow-md shadow-amber-500/20 border border-amber-400/40 flex items-center gap-2 group transition-all"
            >
              <Lock className="w-4 h-4 text-slate-950 group-hover:scale-110 transition-transform" />
              <span>Acceso a Consola Central</span>
              <ArrowRight className="w-4 h-4 text-slate-950 group-hover:translate-x-0.5 transition-transform" />
            </Button>
          </Link>
        </div>

        {/* Mobile Actions */}
        <div className="flex md:hidden items-center gap-2">
          <ThemeToggle />
          <Link href="/login">
            <Button
              size="sm"
              className="bg-gradient-to-r from-amber-400 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-semibold text-xs h-9 px-3 rounded-xl gap-1.5 shadow-sm shadow-amber-500/20"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Consola</span>
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="h-9 w-9 text-muted-foreground hover:text-foreground"
            aria-label="Abrir menú de navegación"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </Button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-header/95 backdrop-blur-xl border-b border-border/80 px-4 pt-3 pb-5 space-y-3 animate-in slide-in-from-top duration-200">
          <div className="p-3 rounded-xl bg-muted/60 border border-border/80 text-xs text-muted-foreground">
            <div className="font-bold text-foreground">
              {settings.platformName || 'Plataforma PMS'}
              {settings.platformShortName ? ` · ${settings.platformShortName}` : ''}
            </div>
            <div>{settings.platformTagline || 'Consola Central · Multi-Empresa'}</div>
          </div>

          <div className="flex flex-col space-y-1">
            {NAV_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 py-2.5 px-3 rounded-xl text-sm font-medium text-foreground/85 hover:bg-accent/70 hover:text-foreground transition-colors"
                >
                  <Icon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>{link.label}</span>
                </a>
              );
            })}
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="mt-2 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 text-slate-950 hover:from-amber-500 hover:to-amber-700 shadow-sm shadow-amber-500/20 transition-all"
            >
              <Lock className="w-4 h-4" />
              <span>Iniciar Sesión en Consola Central</span>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
