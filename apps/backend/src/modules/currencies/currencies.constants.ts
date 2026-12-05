export interface CurrencySeedEntry {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  exchangeRateToPen: number;
  isActive: boolean;
  isSystem: boolean;
}

export const CURRENCY_PRIORITY_ORDER: string[] = [
  'PEN',
  'USD',
  'EUR',
  'CLP',
  'COP',
  'BRL',
  'MXN',
];

export const DEFAULT_CURRENCY_CATALOG: CurrencySeedEntry[] = [
  {
    code: 'PEN',
    name: 'Sol Peruano',
    symbol: 'S/',
    decimalPlaces: 2,
    exchangeRateToPen: 1.0,
    isActive: true,
    isSystem: true,
  },
  {
    code: 'USD',
    name: 'Dólar Estadounidense',
    symbol: '$',
    decimalPlaces: 2,
    exchangeRateToPen: 3.75,
    isActive: true,
    isSystem: true,
  },
  {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    decimalPlaces: 2,
    exchangeRateToPen: 4.05,
    isActive: true,
    isSystem: true,
  },
  {
    code: 'CLP',
    name: 'Peso Chileno',
    symbol: 'CLP$',
    decimalPlaces: 2,
    exchangeRateToPen: 0.004,
    isActive: true,
    isSystem: true,
  },
  {
    code: 'COP',
    name: 'Peso Colombiano',
    symbol: 'COP$',
    decimalPlaces: 2,
    exchangeRateToPen: 0.0009,
    isActive: true,
    isSystem: true,
  },
  {
    code: 'BRL',
    name: 'Real Brasileño',
    symbol: 'R$',
    decimalPlaces: 2,
    exchangeRateToPen: 0.65,
    isActive: true,
    isSystem: true,
  },
  {
    code: 'MXN',
    name: 'Peso Mexicano',
    symbol: 'MX$',
    decimalPlaces: 2,
    exchangeRateToPen: 0.19,
    isActive: true,
    isSystem: true,
  },
];

export function sortCurrenciesByPriority<T extends { code: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const idxA = CURRENCY_PRIORITY_ORDER.indexOf(a.code.toUpperCase());
    const idxB = CURRENCY_PRIORITY_ORDER.indexOf(b.code.toUpperCase());
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.code.localeCompare(b.code);
  });
}

export function getDefaultCurrencyMeta(code: string): CurrencySeedEntry {
  const normalized = (code || 'PEN').toUpperCase().trim();
  const found = DEFAULT_CURRENCY_CATALOG.find((c) => c.code === normalized);
  if (found) return found;
  return {
    code: normalized,
    name: normalized,
    symbol: normalized,
    decimalPlaces: 2,
    exchangeRateToPen: 1.0,
    isActive: true,
    isSystem: false,
  };
}
