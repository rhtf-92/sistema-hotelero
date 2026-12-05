'use client';

import React, { useState, useMemo } from 'react';
import {
  Check,
  Star,
  Coins,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Globe,
  Lock,
  Pencil,
} from 'lucide-react';
import { CurrencyCatalogItem, FALLBACK_CURRENCY_CATALOG, getCurrencySymbol } from '../../lib/utils';

const PRIMARY_CODES = ['PEN', 'USD', 'EUR'];

export interface MultiCurrencySelectorProps {
  catalog: CurrencyCatalogItem[];
  defaultCurrency: string;
  supportedCurrencies: string[];
  exchangeRates: Record<string, number>;
  useOfficialRates?: Record<string, boolean>;
  onSyncRates?: () => Promise<void> | void;
  isSyncingRates?: boolean;
  onChange: (next: {
    defaultCurrency: string;
    supportedCurrencies: string[];
    exchangeRates: Record<string, number>;
    useOfficialRates: Record<string, boolean>;
  }) => void;
}

export function computeSuggestedRate(
  catalog: CurrencyCatalogItem[],
  currencyCode: string,
  baseCode: string,
): number {
  if (currencyCode === baseCode) return 1;
  const cur = catalog.find((c) => c.code === currencyCode);
  const base = catalog.find((c) => c.code === baseCode);
  const curToPen = Number(cur?.exchangeRateToPen) || 1;
  const baseToPen = Number(base?.exchangeRateToPen) || 1;
  const raw = curToPen / baseToPen;
  return Number(raw.toFixed(4));
}

function formatSyncTime(iso?: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString('es-PE', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export function MultiCurrencySelector({
  catalog,
  defaultCurrency,
  supportedCurrencies,
  exchangeRates,
  useOfficialRates = {},
  onSyncRates,
  isSyncingRates = false,
  onChange,
}: MultiCurrencySelectorProps) {
  const [showLatam, setShowLatam] = useState(false);

  const effectiveCatalog = useMemo(
    () => (catalog && catalog.length > 0 ? catalog : FALLBACK_CURRENCY_CATALOG),
    [catalog],
  );

  const { primaryItems, latamItems } = useMemo(() => {
    const primary: CurrencyCatalogItem[] = [];
    const latam: CurrencyCatalogItem[] = [];
    for (const item of effectiveCatalog) {
      if (PRIMARY_CODES.includes(item.code)) {
        primary.push(item);
      } else {
        latam.push(item);
      }
    }
    return { primaryItems: primary, latamItems: latam };
  }, [effectiveCatalog]);

  const hasLatamSelected = useMemo(
    () => supportedCurrencies.some((code) => !PRIMARY_CODES.includes(code)),
    [supportedCurrencies],
  );

  // Extract latest official sync metadata (prefer USD/SUNAT info)
  const officialMeta = useMemo(() => {
    const usd = effectiveCatalog.find((c) => c.code === 'USD');
    const latestSynced = effectiveCatalog.find((c) => c.lastSyncedAt)?.lastSyncedAt || null;
    return {
      usdSource: usd?.rateSource || 'SYSTEM_DEFAULT',
      usdBuy: usd?.buyRateToPen ? Number(usd.buyRateToPen) : null,
      usdSell: usd?.sellRateToPen ? Number(usd.sellRateToPen) : null,
      lastSyncedFormatted: formatSyncTime(usd?.lastSyncedAt || latestSynced),
    };
  }, [effectiveCatalog]);

  const isOfficialFor = (code: string): boolean => {
    if (code === defaultCurrency) return true;
    return useOfficialRates[code] !== false;
  };

  const handleToggleCurrency = (code: string) => {
    const isSelected = supportedCurrencies.includes(code);

    if (isSelected) {
      if (supportedCurrencies.length <= 1) return;
      const nextSupported = supportedCurrencies.filter((c) => c !== code);
      const nextDefault = defaultCurrency === code ? nextSupported[0] : defaultCurrency;
      const nextRates: Record<string, number> = {};
      const nextOfficial: Record<string, boolean> = {};
      for (const c of nextSupported) {
        if (c !== nextDefault) {
          const officialFlag = defaultCurrency === nextDefault ? isOfficialFor(c) : true;
          nextOfficial[c] = officialFlag;
          nextRates[c] =
            !officialFlag && defaultCurrency === nextDefault && exchangeRates[c]
              ? exchangeRates[c]
              : computeSuggestedRate(effectiveCatalog, c, nextDefault);
        }
      }
      onChange({
        defaultCurrency: nextDefault,
        supportedCurrencies: nextSupported,
        exchangeRates: nextRates,
        useOfficialRates: nextOfficial,
      });
    } else {
      const nextSupported = [...supportedCurrencies, code];
      const nextRates = {
        ...exchangeRates,
        [code]: computeSuggestedRate(effectiveCatalog, code, defaultCurrency),
      };
      const nextOfficial = {
        ...useOfficialRates,
        [code]: true,
      };
      onChange({
        defaultCurrency,
        supportedCurrencies: nextSupported,
        exchangeRates: nextRates,
        useOfficialRates: nextOfficial,
      });
    }
  };

  const handleSetBase = (code: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextSupported = supportedCurrencies.includes(code)
      ? supportedCurrencies
      : [code, ...supportedCurrencies];
    const nextRates: Record<string, number> = {};
    const nextOfficial: Record<string, boolean> = {};
    for (const c of nextSupported) {
      if (c !== code) {
        nextOfficial[c] = true;
        nextRates[c] = computeSuggestedRate(effectiveCatalog, c, code);
      }
    }
    onChange({
      defaultCurrency: code,
      supportedCurrencies: nextSupported,
      exchangeRates: nextRates,
      useOfficialRates: nextOfficial,
    });
  };

  const handleToggleOfficial = (code: string, useOfficial: boolean) => {
    const nextOfficial = {
      ...useOfficialRates,
      [code]: useOfficial,
    };
    const nextRates = {
      ...exchangeRates,
      [code]: useOfficial
        ? computeSuggestedRate(effectiveCatalog, code, defaultCurrency)
        : exchangeRates[code] || computeSuggestedRate(effectiveCatalog, code, defaultCurrency),
    };
    onChange({
      defaultCurrency,
      supportedCurrencies,
      exchangeRates: nextRates,
      useOfficialRates: nextOfficial,
    });
  };

  const handleRateChange = (code: string, rawValue: string) => {
    const num = parseFloat(rawValue);
    onChange({
      defaultCurrency,
      supportedCurrencies,
      exchangeRates: {
        ...exchangeRates,
        [code]: Number.isFinite(num) && num > 0 ? num : 1,
      },
      useOfficialRates: {
        ...useOfficialRates,
        [code]: false,
      },
    });
  };

  const secondaryCurrencies = supportedCurrencies.filter((c) => c !== defaultCurrency);

  const renderCurrencyCard = (item: CurrencyCatalogItem) => {
    const isSelected = supportedCurrencies.includes(item.code);
    const isBase = defaultCurrency === item.code;

    return (
      <div
        key={item.code}
        role="button"
        tabIndex={0}
        onClick={() => handleToggleCurrency(item.code)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggleCurrency(item.code);
          }
        }}
        className={`relative p-3 rounded-xl border text-left transition-all cursor-pointer ${
          isSelected
            ? isBase
              ? 'border-amber-500 bg-amber-500/12 shadow-xs ring-1 ring-amber-500/30'
              : 'border-emerald-500/60 bg-emerald-500/8 shadow-2xs'
            : 'border-border bg-card hover:border-border/80 hover:bg-muted/40 opacity-80 hover:opacity-100'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-7 h-7 rounded-lg font-mono font-extrabold text-xs flex items-center justify-center shrink-0 ${
                isSelected
                  ? isBase
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {item.symbol}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-xs text-foreground">{item.code}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              </div>
              <span className="text-[10px] text-muted-foreground truncate block">{item.name}</span>
            </div>
          </div>

          {isSelected && (
            <button
              type="button"
              onClick={(e) => handleSetBase(item.code, e)}
              title={isBase ? 'Moneda base contable del hotel' : 'Establecer como moneda base'}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold transition-colors shrink-0 ${
                isBase
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-muted text-muted-foreground hover:bg-amber-500/20 hover:text-amber-600 dark:hover:text-amber-400'
              }`}
            >
              <Star className={`w-2.5 h-2.5 ${isBase ? 'fill-slate-950' : ''}`} />
              <span>{isBase ? 'Base' : 'Usar Base'}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header & Summary Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="font-semibold text-muted-foreground flex items-center gap-1.5 text-xs">
          <Coins className="w-3.5 h-3.5 text-amber-500" />
          <span>Monedas Operativas (Selección Múltiple)</span>
        </label>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
          {supportedCurrencies.length > 1 ? 'Cobro Multi-Moneda Habilitado:' : 'Moneda Única:'}{' '}
          {supportedCurrencies.map((c) => `${getCurrencySymbol(c)} ${c}`).join(' · ')}
        </span>
      </div>

      {/* Primary Currencies Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{primaryItems.map(renderCurrencyCard)}</div>

      {/* Expandable LATAM Currencies */}
      {latamItems.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowLatam((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            {showLatam || hasLatamSelected ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>Otras monedas LATAM ({latamItems.map((i) => i.code).join(', ')})</span>
          </button>

          {(showLatam || hasLatamSelected) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
              {latamItems.map(renderCurrencyCard)}
            </div>
          )}
        </div>
      )}

      {/* Inline Operational Exchange Rates Panel with Official Sync & Auto/Manual toggle */}
      {secondaryCurrencies.length > 0 && (
        <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Tipos de Cambio Operativos (Base: ★ {defaultCurrency})
              </span>
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Globe className="w-3 h-3 text-emerald-500" />
                  {officialMeta.usdSource === 'SUNAT' && officialMeta.usdBuy && officialMeta.usdSell
                    ? `TC Oficial SUNAT · Compra S/ ${officialMeta.usdBuy.toFixed(3)} / Venta S/ ${officialMeta.usdSell.toFixed(3)}`
                    : officialMeta.usdSource === 'OPEN_ER_API'
                    ? 'TC Oficial Open ER API'
                    : 'Catálogo Oficial del Sistema'}
                </span>
                {officialMeta.lastSyncedFormatted && (
                  <span className="font-mono opacity-80">· Sync: {officialMeta.lastSyncedFormatted}</span>
                )}
              </div>
            </div>

            {onSyncRates && (
              <button
                type="button"
                onClick={onSyncRates}
                disabled={isSyncingRates}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-500/40 bg-card hover:bg-amber-500/10 text-[11px] font-bold text-amber-600 dark:text-amber-400 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncingRates ? 'animate-spin' : ''}`} />
                <span>{isSyncingRates ? 'Sincronizando...' : 'Sincronizar TC Oficial'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2">
            {secondaryCurrencies.map((code) => {
              const officialMode = isOfficialFor(code);
              const catalogItem = effectiveCatalog.find((c) => c.code === code);
              const officialRate = computeSuggestedRate(effectiveCatalog, code, defaultCurrency);
              const rateVal = officialMode ? officialRate : (exchangeRates[code] ?? officialRate);

              return (
                <div
                  key={code}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-card border border-border"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-foreground whitespace-nowrap">
                      1 {code} =
                    </span>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      disabled={officialMode}
                      value={rateVal}
                      onChange={(e) => handleRateChange(code, e.target.value)}
                      className={`w-24 h-7 px-2 rounded-md border font-mono text-xs font-bold text-right focus:outline-none focus:ring-2 focus:ring-amber-500/40 ${
                        officialMode
                          ? 'border-border bg-muted/60 text-muted-foreground cursor-not-allowed'
                          : 'border-input bg-background text-foreground'
                      }`}
                    />
                    <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
                      {defaultCurrency}
                    </span>
                    {catalogItem?.rateSource && catalogItem.rateSource !== 'SYSTEM_DEFAULT' && officialMode && (
                      <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold uppercase">
                        {catalogItem.rateSource}
                      </span>
                    )}
                  </div>

                  {/* Auto (TC Oficial) vs Manual Toggle */}
                  <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => handleToggleOfficial(code, true)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md transition-colors ${
                        officialMode
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span>Auto (TC Oficial)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleOfficial(code, false)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md transition-colors ${
                        !officialMode
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Pencil className="w-2.5 h-2.5" />
                      <span>Manual</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
