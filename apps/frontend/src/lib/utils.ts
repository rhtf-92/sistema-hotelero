import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface CurrencyCatalogItem {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces?: number;
  exchangeRateToPen: number;
  buyRateToPen?: number | null;
  sellRateToPen?: number | null;
  rateSource?: string;
  lastSyncedAt?: string | null;
  isActive?: boolean;
  isSystem?: boolean;
}

export const CURRENCY_META: Record<string, { symbol: string; name: string; locale: string; decimalPlaces: number }> = {
  PEN: { symbol: 'S/', name: 'Sol Peruano', locale: 'es-PE', decimalPlaces: 2 },
  USD: { symbol: '$', name: 'Dólar Estadounidense', locale: 'en-US', decimalPlaces: 2 },
  EUR: { symbol: '€', name: 'Euro', locale: 'es-ES', decimalPlaces: 2 },
  CLP: { symbol: 'CLP$', name: 'Peso Chileno', locale: 'es-CL', decimalPlaces: 0 },
  COP: { symbol: 'COP$', name: 'Peso Colombiano', locale: 'es-CO', decimalPlaces: 0 },
  BRL: { symbol: 'R$', name: 'Real Brasileño', locale: 'pt-BR', decimalPlaces: 2 },
  MXN: { symbol: 'MX$', name: 'Peso Mexicano', locale: 'es-MX', decimalPlaces: 2 },
};

export const FALLBACK_CURRENCY_CATALOG: CurrencyCatalogItem[] = [
  { code: 'PEN', name: 'Sol Peruano', symbol: 'S/', decimalPlaces: 2, exchangeRateToPen: 1.0, isActive: true, isSystem: true },
  { code: 'USD', name: 'Dólar Estadounidense', symbol: '$', decimalPlaces: 2, exchangeRateToPen: 3.75, isActive: true, isSystem: true },
  { code: 'EUR', name: 'Euro', symbol: '€', decimalPlaces: 2, exchangeRateToPen: 4.05, isActive: true, isSystem: true },
  { code: 'CLP', name: 'Peso Chileno', symbol: 'CLP$', decimalPlaces: 0, exchangeRateToPen: 0.004, isActive: true, isSystem: true },
  { code: 'COP', name: 'Peso Colombiano', symbol: 'COP$', decimalPlaces: 0, exchangeRateToPen: 0.0009, isActive: true, isSystem: true },
  { code: 'BRL', name: 'Real Brasileño', symbol: 'R$', decimalPlaces: 2, exchangeRateToPen: 0.65, isActive: true, isSystem: true },
  { code: 'MXN', name: 'Peso Mexicano', symbol: 'MX$', decimalPlaces: 2, exchangeRateToPen: 0.19, isActive: true, isSystem: true },
];

export function getCurrencySymbol(code: string): string {
  const upper = (code || 'PEN').toUpperCase();
  return CURRENCY_META[upper]?.symbol || upper;
}

export function formatCurrency(amount: number, currency: string = 'PEN'): string {
  const code = (currency || 'PEN').toUpperCase();
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCY_META[code];

  if (meta) {
    const formattedNumber = new Intl.NumberFormat('es-PE', {
      minimumFractionDigits: meta.decimalPlaces,
      maximumFractionDigits: meta.decimalPlaces,
    }).format(safeAmount);
    return `${meta.symbol} ${formattedNumber}`;
  }

  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: code,
    }).format(safeAmount);
  } catch {
    return `${code} ${safeAmount.toFixed(2)}`;
  }
}

export function formatDate(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('es-PE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
