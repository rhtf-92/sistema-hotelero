import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CurrenciesService } from './currencies.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';

describe('CurrenciesService (Multi-Currency Catalog, FX Conversion & Official Rate Sync)', () => {
  let service: CurrenciesService;
  const originalFetch = global.fetch;

  const mockCurrencies = [
    { id: 'c-eur', code: 'EUR', name: 'Euro', symbol: '€', decimal_places: 2, exchange_rate_to_pen: 4.05, buy_rate_to_pen: null, sell_rate_to_pen: null, rate_source: 'SYSTEM_DEFAULT', last_synced_at: null, is_active: true, is_system: true },
    { id: 'c-usd', code: 'USD', name: 'Dólar Estadounidense', symbol: '$', decimal_places: 2, exchange_rate_to_pen: 3.75, buy_rate_to_pen: null, sell_rate_to_pen: null, rate_source: 'SYSTEM_DEFAULT', last_synced_at: null, is_active: true, is_system: true },
    { id: 'c-pen', code: 'PEN', name: 'Sol Peruano', symbol: 'S/', decimal_places: 2, exchange_rate_to_pen: 1.0, buy_rate_to_pen: 1.0, sell_rate_to_pen: 1.0, rate_source: 'SYSTEM_DEFAULT', last_synced_at: null, is_active: true, is_system: true },
    { id: 'c-clp', code: 'CLP', name: 'Peso Chileno', symbol: 'CLP$', decimal_places: 2, exchange_rate_to_pen: 0.004, buy_rate_to_pen: null, sell_rate_to_pen: null, rate_source: 'SYSTEM_DEFAULT', last_synced_at: null, is_active: true, is_system: true },
  ];

  const mockControlPrisma: any = {
    currency: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    hotel: {
      findFirst: jest.fn(),
    },
    hotelCurrency: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockConnectionManager = {
    getControlClient: jest.fn().mockReturnValue(mockControlPrisma),
    invalidateTenantCache: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockControlPrisma.currency.findMany.mockResolvedValue(mockCurrencies);
    mockControlPrisma.currency.update.mockImplementation(({ where, data }: any) => {
      const base = mockCurrencies.find((c) => c.code === where.code) || mockCurrencies[0];
      return Promise.resolve({ ...base, ...data });
    });
    mockControlPrisma.hotelCurrency.findMany.mockResolvedValue([]);
    mockControlPrisma.hotelCurrency.update.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CurrenciesService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
      ],
    }).compile();

    service = module.get<CurrenciesService>(CurrenciesService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should list currencies sorted by priority order (PEN, USD, EUR, CLP)', async () => {
    const result = await service.listCurrencies();
    expect(result.map((c) => c.code)).toEqual(['PEN', 'USD', 'EUR', 'CLP']);
    expect(result[0].symbol).toBe('S/');
    expect(result[1].exchangeRateToPen).toBe(3.75);
    expect(result[1].rateSource).toBe('SYSTEM_DEFAULT');
  });

  it('should convert 100 USD to PEN using global catalog rate (3.75 -> 375.00)', async () => {
    const res = await service.convert({
      amount: 100,
      fromCurrency: 'USD',
      toCurrency: 'PEN',
    });

    expect(res.exchangeRate).toBe(3.75);
    expect(res.convertedAmount).toBe(375);
    expect(res.roundedAmount).toBe(375);
  });

  it('should convert 375 PEN to USD accurately (100.00)', async () => {
    const res = await service.convert({
      amount: 375,
      fromCurrency: 'PEN',
      toCurrency: 'USD',
    });

    expect(res.roundedAmount).toBe(100);
  });

  it('should apply hotel-specific exchange rates when hotelId is provided', async () => {
    mockControlPrisma.hotel.findFirst.mockResolvedValueOnce({
      id: 'hotel-1',
      code: 'HTL-01',
      default_currency: 'PEN',
      currencies: [
        { currency_code: 'PEN', is_default: true, exchange_rate: 1.0, is_active: true },
        { currency_code: 'USD', is_default: false, exchange_rate: 3.82, is_active: true },
      ],
    });

    const res = await service.convert({
      amount: 100,
      fromCurrency: 'USD',
      toCurrency: 'PEN',
      hotelId: 'hotel-1',
    });

    expect(res.exchangeRate).toBe(3.82);
    expect(res.roundedAmount).toBe(382);
  });

  it('should reject unsupported currencies during conversion', async () => {
    await expect(
      service.convert({ amount: 50, fromCurrency: 'XYZ', toCurrency: 'PEN' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should update exchange_rate_to_pen and forbid deactivating PEN', async () => {
    mockControlPrisma.currency.findUnique.mockResolvedValueOnce(mockCurrencies[1]);
    mockControlPrisma.currency.update.mockResolvedValueOnce({
      ...mockCurrencies[1],
      exchange_rate_to_pen: 3.8,
      rate_source: 'MANUAL',
    });

    const updated = await service.updateCurrency('usd', { exchangeRateToPen: 3.8 });
    expect(updated.exchangeRateToPen).toBe(3.8);
    expect(updated.rateSource).toBe('MANUAL');

    mockControlPrisma.currency.findUnique.mockResolvedValueOnce(mockCurrencies[2]);
    await expect(service.updateCurrency('PEN', { isActive: false })).rejects.toThrow(
      BadRequestException,
    );

    mockControlPrisma.currency.findUnique.mockResolvedValueOnce(null);
    await expect(service.updateCurrency('NOPE', { exchangeRateToPen: 2 })).rejects.toThrow(
      NotFoundException,
    );
  });

  // --------------------------------------------------------------------------
  // Official Exchange Rate Sync (SUNAT + Open ER API)
  // --------------------------------------------------------------------------
  describe('syncOfficialRates', () => {
    it('should sync SUNAT USD + Open ER API rates and propagate ONLY to hotel_currencies with use_official_rate = true', async () => {
      global.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('tipo-cambio-sunat')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ compra: 3.72, venta: 3.76, fecha: '2026-11-26' }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              result: 'success',
              rates: {
                USD: 0.266,
                EUR: 0.25, // 1 / 0.25 = 4.00 PEN
                CLP: 250,  // 1 / 250 = 0.004 PEN
              },
            }),
        });
      }) as any;

      // Only rows with use_official_rate: true are returned by the filtered Prisma query
      mockControlPrisma.hotelCurrency.findMany.mockResolvedValueOnce([
        {
          id: 'hc-official-usd',
          hotel_id: 'hotel-1',
          currency_code: 'USD',
          is_default: false,
          use_official_rate: true,
          hotel: { id: 'hotel-1', code: 'HTL-01', default_currency: 'PEN' },
        },
      ]);

      const result = await service.syncOfficialRates();

      expect(result.sources).toEqual(['SUNAT', 'OPEN_ER_API']);
      expect(result.errors).toEqual([]);
      expect(result.updatedCount).toBe(3); // USD (SUNAT), EUR (OPEN_ER_API), CLP (OPEN_ER_API)

      // Verify USD updated with SUNAT compra/venta
      expect(mockControlPrisma.currency.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'USD' },
          data: expect.objectContaining({
            exchange_rate_to_pen: 3.76,
            buy_rate_to_pen: 3.72,
            sell_rate_to_pen: 3.76,
            rate_source: 'SUNAT',
            last_synced_at: expect.any(Date),
          }),
        }),
      );

      // Verify EUR updated from Open ER API (1 / 0.25 = 4.0)
      expect(mockControlPrisma.currency.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'EUR' },
          data: expect.objectContaining({
            exchange_rate_to_pen: 4,
            rate_source: 'OPEN_ER_API',
          }),
        }),
      );

      // Verify hotelCurrency query filters strictly by use_official_rate: true (manual rows untouched!)
      expect(mockControlPrisma.hotelCurrency.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { is_active: true, use_official_rate: true },
        }),
      );

      // Verify propagated rate to hotel_currencies & Redis cache invalidation
      expect(mockControlPrisma.hotelCurrency.update).toHaveBeenCalledWith({
        where: { id: 'hc-official-usd' },
        data: { exchange_rate: 3.76 },
      });
      expect(mockConnectionManager.invalidateTenantCache).toHaveBeenCalledWith(['hotel-1', 'HTL-01']);
    });

    it('should fallback USD to Open ER API when SUNAT fails and record error without throwing', async () => {
      global.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('tipo-cambio-sunat')) {
          return Promise.reject(new Error('SUNAT timeout'));
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              result: 'success',
              rates: {
                USD: 0.266667, // ~3.75 PEN
                EUR: 0.246914, // ~4.05 PEN
              },
            }),
        });
      }) as any;

      const result = await service.syncOfficialRates();

      expect(result.sources).toEqual(['OPEN_ER_API']);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('SUNAT');
      expect(result.updatedCount).toBe(2);
      expect(mockControlPrisma.currency.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'USD' },
          data: expect.objectContaining({
            rate_source: 'OPEN_ER_API',
          }),
        }),
      );
    });

    it('should stay resilient when both external sources are offline (no 500 error, preserves DB rates)', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('Network offline')) as any;

      const result = await service.syncOfficialRates();

      expect(result.sources).toEqual([]);
      expect(result.updatedCount).toBe(0);
      expect(result.errors).toHaveLength(2);
      expect(result.currencies.length).toBeGreaterThan(0);
      expect(mockControlPrisma.currency.update).not.toHaveBeenCalled();
    });
  });
});
