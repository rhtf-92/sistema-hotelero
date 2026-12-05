export interface DefaultCurrencyDef {
  code: string;
  name: string;
  symbol: string;
  decimal_places: number;
  exchange_rate_to_pen: number;
  is_active: boolean;
  is_system: boolean;
}

export const DEFAULT_CURRENCIES: DefaultCurrencyDef[] = [
  {
    code: 'PEN',
    name: 'Sol Peruano',
    symbol: 'S/',
    decimal_places: 2,
    exchange_rate_to_pen: 1.0,
    is_active: true,
    is_system: true,
  },
  {
    code: 'USD',
    name: 'Dólar Estadounidense',
    symbol: '$',
    decimal_places: 2,
    exchange_rate_to_pen: 3.75,
    is_active: true,
    is_system: true,
  },
  {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    decimal_places: 2,
    exchange_rate_to_pen: 4.05,
    is_active: true,
    is_system: true,
  },
  {
    code: 'CLP',
    name: 'Peso Chileno',
    symbol: 'CLP$',
    decimal_places: 2,
    exchange_rate_to_pen: 0.004,
    is_active: true,
    is_system: true,
  },
  {
    code: 'COP',
    name: 'Peso Colombiano',
    symbol: 'COP$',
    decimal_places: 2,
    exchange_rate_to_pen: 0.0009,
    is_active: true,
    is_system: true,
  },
  {
    code: 'BRL',
    name: 'Real Brasileño',
    symbol: 'R$',
    decimal_places: 2,
    exchange_rate_to_pen: 0.65,
    is_active: true,
    is_system: true,
  },
  {
    code: 'MXN',
    name: 'Peso Mexicano',
    symbol: 'MX$',
    decimal_places: 2,
    exchange_rate_to_pen: 0.19,
    is_active: true,
    is_system: true,
  },
];
