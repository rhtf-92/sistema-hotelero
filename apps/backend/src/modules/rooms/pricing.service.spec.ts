import { Test, TestingModule } from '@nestjs/testing';
import { PricingService } from './pricing.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext } from '../../core/interfaces';

describe('PricingService & Dynamic Rates (RF-01.2 & RF-01.3)', () => {
  let service: PricingService;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-cusco',
    hotelId: 'hotel-cusco',
    hotelCode: 'CUSCO-01',
    hotelName: 'Hotel Boutique Palacio del Inca',
    databaseUrl: 'postgresql://localhost:5432/pms_tenant_hotel_cusco',
    currency: 'PEN',
  };

  const mockRoomType = {
    id: 'rt-sgl-01',
    code: 'SGL',
    name: 'Habitación Simple Standard',
    base_price: 100.0,
    base_capacity: 1,
    max_capacity: 2,
  };

  const mockRoomType40 = {
    id: 'rt-eco-40',
    code: 'ECO',
    name: 'Habitación Económica',
    base_price: 40.0,
    base_capacity: 1,
    max_capacity: 1,
  };

  const mockRoomType70 = {
    id: 'rt-dbl-70',
    code: 'DBL',
    name: 'Habitación Doble',
    base_price: 70.0,
    base_capacity: 2,
    max_capacity: 2,
  };

  const mockSeasons = [
    {
      id: 'season-high-01',
      name: 'Temporada Alta - Fiestas del Cusco / Inti Raymi',
      start_date: new Date('2026-06-01T00:00:00Z'),
      end_date: new Date('2026-06-30T23:59:59Z'),
      price_multiplier: 1.35,
      is_active: true,
    },
    {
      id: 'season-low-01',
      name: 'Temporada Baja',
      start_date: new Date('2026-01-01T00:00:00Z'),
      end_date: new Date('2026-04-30T23:59:59Z'),
      price_multiplier: 1.0,
      is_active: true,
    },
    {
      id: 'season-mid-01',
      name: 'Temporada Media Mayo',
      start_date: new Date('2026-05-15T00:00:00Z'),
      end_date: new Date('2026-05-20T23:59:59Z'),
      price_multiplier: 1.25,
      is_active: true,
    },
  ];

  const mockDynamicRates = [
    {
      id: 'dr-01',
      room_type_id: 'rt-sgl-01',
      price: 200.0,
      start_date: new Date('2026-12-31T00:00:00Z'),
      end_date: new Date('2026-12-31T23:59:59Z'),
      min_stay_days: 1,
    },
  ];

  const mockTenantPrisma = {
    roomType: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'rt-sgl-01') return Promise.resolve(mockRoomType);
        if (where.id === 'rt-eco-40') return Promise.resolve(mockRoomType40);
        if (where.id === 'rt-dbl-70') return Promise.resolve(mockRoomType70);
        return Promise.resolve(null);
      }),
    },
    season: {
      findMany: jest.fn().mockResolvedValue(mockSeasons),
    },
    dynamicRate: {
      findMany: jest.fn().mockResolvedValue(mockDynamicRates),
    },
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PricingService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
      ],
    }).compile();

    service = module.get<PricingService>(PricingService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should apply 1.35x multiplier during High Season (Inti Raymi) with IGV included', async () => {
    const quote = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-sgl-01',
      checkInDate: '2026-06-15',
      checkOutDate: '2026-06-17', // 2 nights in June
      isForeigner: false,
    });

    expect(quote.totalNights).toEqual(2);
    // Base price = 100 * 1.35 = 135 per night => Gross Total = 270 (IGV included)
    expect(quote.grossTotal).toEqual(270);
    expect(quote.taxIncluded).toBe(true);
    expect(quote.totalAmount).toEqual(270);
    expect(quote.subtotal).toEqual(228.81);
    expect(quote.igvAmount).toEqual(41.19);
    expect(Number((quote.subtotal + quote.igvAmount).toFixed(2))).toEqual(quote.totalAmount);
    expect(quote.nightlyRates[0].multiplier).toEqual(1.35);
    expect(quote.nightlyRates[0].appliedSeason).toContain('Inti Raymi');
  });

  it('should decompose 40.00 tax-included rate into 33.90 subtotal + 6.10 IGV = 40.00', async () => {
    const quote = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-eco-40',
      checkInDate: '2026-03-10', // Tuesday
      checkOutDate: '2026-03-11', // 1 night
      isForeigner: false,
    });

    expect(quote.totalNights).toEqual(1);
    expect(quote.grossTotal).toEqual(40);
    expect(quote.taxIncluded).toBe(true);
    expect(quote.isIgvExempt).toBe(false);
    expect(quote.igvRate).toEqual(0.18);
    expect(quote.subtotal).toEqual(33.9);
    expect(quote.igvAmount).toEqual(6.1);
    expect(quote.totalAmount).toEqual(40);
    expect(Number((quote.subtotal + quote.igvAmount).toFixed(2))).toEqual(40);
  });

  it('should decompose 200.00 tax-included rate into 169.49 subtotal + 30.51 IGV for national guests', async () => {
    const quote = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-sgl-01',
      checkInDate: '2026-03-10',
      checkOutDate: '2026-03-12', // 2 midweek nights in March (Low season, multiplier 1.0)
      isForeigner: false,
    });

    expect(quote.totalNights).toEqual(2);
    expect(quote.grossTotal).toEqual(200);
    expect(quote.taxIncluded).toBe(true);
    expect(quote.subtotal).toEqual(169.49); // 200 / 1.18
    expect(quote.isIgvExempt).toBe(false);
    expect(quote.igvRate).toEqual(0.18);
    expect(quote.igvAmount).toEqual(30.51); // 200 - 169.49
    expect(quote.totalAmount).toEqual(200);
    expect(Number((quote.subtotal + quote.igvAmount).toFixed(2))).toEqual(200);
  });

  it('should compute EXEMPT mode on 500.00 gross rate for foreign guests < 60 days (500.00 + 0)', async () => {
    const quote = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-sgl-01',
      checkInDate: '2026-03-10',
      checkOutDate: '2026-03-15', // 5 nights (base 100 * 5 = 500 gross)
      isForeigner: true,
    });

    expect(quote.grossTotal).toEqual(500);
    expect(quote.taxMode).toBe('EXEMPT');
    expect(quote.taxIncluded).toBe(false);
    expect(quote.isIgvExempt).toBe(true);
    expect(quote.igvRate).toEqual(0.0);
    expect(quote.igvAmount).toEqual(0.0);
    expect(quote.subtotal).toEqual(500);
    expect(quote.totalAmount).toEqual(500);
  });

  it('should compute EXEMPT mode on 40.00 gross rate for foreign guests < 60 days (40.00 + 0)', async () => {
    const quote = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-eco-40',
      checkInDate: '2026-03-10',
      checkOutDate: '2026-03-11',
      isForeigner: true,
    });

    expect(quote.taxMode).toBe('EXEMPT');
    expect(quote.taxIncluded).toBe(false);
    expect(quote.isIgvExempt).toBe(true);
    expect(quote.subtotal).toEqual(40);
    expect(quote.igvAmount).toEqual(0.0);
    expect(quote.totalAmount).toEqual(40);
  });

  it('should NOT apply +15% weekend surcharge on Saturday without season (70.00 GRAVADA vs EXEMPT)', async () => {
    // 2026-05-02 is Saturday, no active season covers this date
    const gravada = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-dbl-70',
      checkInDate: '2026-05-02',
      checkOutDate: '2026-05-03',
      taxMode: 'GRAVADA',
    });

    expect(gravada.nightlyRates[0].isWeekend).toBe(true);
    expect(gravada.nightlyRates[0].multiplier).toEqual(1.0);
    expect(gravada.nightlyRates[0].finalRate).toEqual(70);
    expect(gravada.appliedSeasons).toEqual([]);
    expect(gravada.taxMode).toBe('GRAVADA');
    expect(gravada.taxIncluded).toBe(true);
    expect(gravada.isIgvExempt).toBe(false);
    expect(gravada.grossTotal).toEqual(70);
    expect(gravada.subtotal).toEqual(59.32);
    expect(gravada.igvAmount).toEqual(10.68);
    expect(gravada.totalAmount).toEqual(70);
    expect(Number((gravada.subtotal + gravada.igvAmount).toFixed(2))).toEqual(70);

    const exempt = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-dbl-70',
      checkInDate: '2026-05-02',
      checkOutDate: '2026-05-03',
      taxMode: 'EXEMPT',
    });

    expect(exempt.nightlyRates[0].multiplier).toEqual(1.0);
    expect(exempt.appliedSeasons).toEqual([]);
    expect(exempt.taxMode).toBe('EXEMPT');
    expect(exempt.taxIncluded).toBe(false);
    expect(exempt.isIgvExempt).toBe(true);
    expect(exempt.grossTotal).toEqual(70);
    expect(exempt.subtotal).toEqual(70);
    expect(exempt.igvAmount).toEqual(0);
    expect(exempt.totalAmount).toEqual(70);
  });

  it('should apply configured 1.25x season from DB and collect unique appliedSeasons', async () => {
    const quote = await service.calculateQuote(mockTenant, {
      roomTypeId: 'rt-dbl-70',
      checkInDate: '2026-05-16', // Saturday within Temporada Media Mayo (1.25x)
      checkOutDate: '2026-05-18', // 2 nights
      taxMode: 'GRAVADA',
    });

    expect(quote.nightlyRates[0].multiplier).toEqual(1.25);
    expect(quote.nightlyRates[0].finalRate).toEqual(87.5);
    expect(quote.grossTotal).toEqual(175);
    expect(quote.appliedSeasons).toEqual(['Temporada Media Mayo']);
  });
});
