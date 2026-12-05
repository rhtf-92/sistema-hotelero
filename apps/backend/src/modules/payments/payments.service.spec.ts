import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { RoomLockService } from '../bookings/room-lock.service';
import { MercadoPagoAdapter, CulqiAdapter, NiubizAdapter } from './adapters';
import { ITenantContext } from '../../core/interfaces';

describe('PaymentsService & LatAm Gateway Webhook Reconciliation', () => {
  let service: PaymentsService;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-cusco',
    hotelId: 'hotel-cusco',
    hotelCode: 'CUSCO-01',
    hotelName: 'Hotel Boutique Palacio del Inca',
    databaseUrl: 'postgresql://localhost:5432/pms_tenant_hotel_cusco',
    currency: 'PEN',
  };

  const mockReservation = {
    id: 'res-uuid-1',
    code: 'RES-CUSCO-1234',
    status: 'PENDING_PAYMENT',
    currency: 'PEN',
    check_in_date: new Date('2026-11-20'),
    check_out_date: new Date('2026-11-22'),
    reservation_rooms: [
      { id: 'rr-1', room_id: 'room-101' },
    ],
    folios: [
      {
        id: 'folio-uuid-1',
        total_charges: 250.0,
        total_payments: 0.0,
        balance: 250.0,
      },
    ],
  };

  const mockTenantPrisma: any = {
    payment: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    reservation: {
      findFirst: jest.fn().mockResolvedValue(mockReservation),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...mockReservation, ...data })),
    },
    $transaction: jest.fn().mockImplementation(async (callback) => {
      return callback({
        payment: {
          create: jest.fn().mockResolvedValue({
            id: 'pay-uuid-1',
            folio_id: 'folio-uuid-1',
            gateway: 'MERCADO_PAGO',
            gateway_transaction_id: 'mp-pay-999',
            amount: 250.0,
            currency: 'PEN',
            status: 'COMPLETED',
          }),
        },
        folio: {
          update: jest.fn().mockResolvedValue({
            id: 'folio-uuid-1',
            total_charges: 250.0,
            total_payments: 250.0,
            balance: 0.0,
          }),
        },
        reservation: {
          update: jest.fn().mockResolvedValue({
            ...mockReservation,
            status: 'CONFIRMED',
          }),
        },
      });
    }),
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  const mockRoomLockService = {
    releaseLock: jest.fn().mockResolvedValue(true),
  };

  const mockMpAdapter = {
    provider: 'MERCADO_PAGO',
    createPaymentIntent: jest.fn().mockResolvedValue({
      transactionId: 'pref-mock-mp-123',
      provider: 'MERCADO_PAGO',
      paymentUrl: 'https://www.mercadopago.com.pe/checkout/v1/redirect?pref_id=pref-mock-mp-123',
      status: 'PENDING',
      amount: 250.0,
      currency: 'PEN',
    }),
    verifyWebhook: jest.fn().mockResolvedValue(true),
    processWebhookEvent: jest.fn().mockResolvedValue({
      provider: 'MERCADO_PAGO',
      transactionId: 'mp-pay-999',
      bookingId: 'res-uuid-1',
      amount: 250.0,
      currency: 'PEN',
      status: 'PAID',
    }),
  };

  const mockCulqiAdapter = {
    provider: 'CULQI',
    createPaymentIntent: jest.fn().mockResolvedValue({
      transactionId: 'ord_live_culqi_123',
      provider: 'CULQI',
      paymentUrl: 'https://checkout.culqi.com/order/ord_live_culqi_123',
      status: 'PENDING',
      amount: 250.0,
      currency: 'PEN',
    }),
    verifyWebhook: jest.fn().mockResolvedValue(true),
    processWebhookEvent: jest.fn().mockResolvedValue({
      provider: 'CULQI',
      transactionId: 'culqi-charge-888',
      bookingId: 'res-uuid-1',
      amount: 250.0,
      currency: 'PEN',
      status: 'PAID',
    }),
  };

  const mockNiubizAdapter = {
    provider: 'NIUBIZ',
    createPaymentIntent: jest.fn().mockResolvedValue({
      transactionId: 'niubiz-token-777',
      provider: 'NIUBIZ',
      paymentUrl: 'https://static-content.vnforapps.com/v1/checkout/form?token=niubiz-token-777',
      status: 'PENDING',
      amount: 250.0,
      currency: 'PEN',
    }),
    verifyWebhook: jest.fn().mockResolvedValue(true),
    processWebhookEvent: jest.fn().mockResolvedValue({
      provider: 'NIUBIZ',
      transactionId: 'niubiz-txn-777',
      bookingId: 'res-uuid-1',
      amount: 250.0,
      currency: 'PEN',
      status: 'PAID',
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
        { provide: RoomLockService, useValue: mockRoomLockService },
        { provide: MercadoPagoAdapter, useValue: mockMpAdapter },
        { provide: CulqiAdapter, useValue: mockCulqiAdapter },
        { provide: NiubizAdapter, useValue: mockNiubizAdapter },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createCheckoutSession', () => {
    it('should generate Mercado Pago checkout session', async () => {
      const session = await service.createCheckoutSession(mockTenant, 'MERCADO_PAGO', {
        bookingId: 'res-uuid-1',
        amount: 250.0,
        currency: 'PEN',
        description: 'Reserva Hotelera Hab. 101',
        customerEmail: 'guest@traveler.com',
        customerName: 'Carlos Rodriguez',
      });

      expect(session).toBeDefined();
      expect(session.provider).toBe('MERCADO_PAGO');
      expect(session.paymentUrl).toContain('mercadopago.com.pe');
    });

    it('should generate Culqi checkout session', async () => {
      const session = await service.createCheckoutSession(mockTenant, 'CULQI', {
        bookingId: 'res-uuid-1',
        amount: 250.0,
        currency: 'PEN',
        description: 'Reserva Hotelera Hab. 101',
        customerEmail: 'guest@traveler.com',
        customerName: 'Carlos Rodriguez',
      });

      expect(session).toBeDefined();
      expect(session.provider).toBe('CULQI');
      expect(session.transactionId).toContain('culqi');
    });

    it('should throw BadRequestException on unsupported provider', async () => {
      await expect(
        service.createCheckoutSession(mockTenant, 'UNKNOWN_PROVIDER' as any, {
          bookingId: 'res-uuid-1',
          amount: 250.0,
          currency: 'PEN',
          description: 'Reserva Hotelera Hab. 101',
          customerEmail: 'guest@traveler.com',
          customerName: 'Carlos Rodriguez',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('handleWebhook', () => {
    it('should reconcile Mercado Pago payment, update folio, confirm reservation, and release Redis lock', async () => {
      const webhookPayload = { action: 'payment.created', data: { id: 'mp-pay-999' } };
      const signature = 'ts=1700000000,v1=mockhash123';

      const result = await service.handleWebhook(
        'MERCADO_PAGO',
        webhookPayload,
        signature,
        'hotel-cusco',
      );

      expect(result.success).toBe(true);
      expect(result.reconciled).toBe(true);
      expect(result.balance).toBe(0);
      expect(mockTenantPrisma.$transaction).toHaveBeenCalled();
      expect(mockRoomLockService.releaseLock).toHaveBeenCalledWith(
        'hotel-cusco',
        'room-101',
        '2026-11-20',
        '2026-11-22',
        'any',
      );
    });

    it('should reject webhook with invalid signature', async () => {
      mockMpAdapter.verifyWebhook.mockResolvedValueOnce(false);

      await expect(
        service.handleWebhook('MERCADO_PAGO', {}, 'invalid-signature', 'hotel-cusco'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle webhook when payment status is not PAID', async () => {
      mockMpAdapter.processWebhookEvent.mockResolvedValueOnce({
        provider: 'MERCADO_PAGO',
        transactionId: 'mp-rejected-000',
        bookingId: 'res-uuid-1',
        amount: 250.0,
        currency: 'PEN',
        status: 'FAILED',
      });

      const result = await service.handleWebhook('MERCADO_PAGO', {}, 'valid-sig', 'hotel-cusco');
      expect(result.success).toBe(false);
      expect(result.status).toBe('FAILED');
    });

    it('should reject checkout when currency is not enabled in hotel supportedCurrencies', async () => {
      const restrictedTenant: ITenantContext = {
        ...mockTenant,
        supportedCurrencies: ['PEN', 'USD'],
      };

      await expect(
        service.createCheckoutSession(restrictedTenant, 'MERCADO_PAGO', {
          bookingId: 'res-uuid-1',
          amount: 100,
          currency: 'EUR',
          description: 'Reserva Hotelera Hab. 101',
          customerEmail: 'guest@traveler.com',
          customerName: 'Carlos Rodriguez',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reconcile a USD payment against a PEN folio using exchange_rate and base_amount', async () => {
      let capturedPaymentData: any = null;
      let capturedFolioUpdate: any = null;

      (mockConnectionManager as any).resolveTenantContext = jest.fn().mockResolvedValueOnce({
        ...mockTenant,
        currency: 'PEN',
        defaultCurrency: 'PEN',
        supportedCurrencies: ['PEN', 'USD'],
        currencies: [
          { code: 'PEN', name: 'Sol Peruano', symbol: 'S/', isDefault: true, exchangeRate: 1.0, isActive: true },
          { code: 'USD', name: 'Dólar Estadounidense', symbol: '$', isDefault: false, exchangeRate: 3.75, isActive: true },
        ],
      });

      mockTenantPrisma.reservation.findFirst.mockResolvedValueOnce({
        ...mockReservation,
        currency: 'PEN',
        folios: [
          {
            id: 'folio-uuid-1',
            currency: 'PEN',
            total_charges: 375.0,
            total_payments: 0.0,
            balance: 375.0,
          },
        ],
      });

      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          payment: {
            create: jest.fn().mockImplementation(({ data }) => {
              capturedPaymentData = data;
              return Promise.resolve({ id: 'pay-usd-1', ...data });
            }),
          },
          folio: {
            update: jest.fn().mockImplementation(({ data }) => {
              capturedFolioUpdate = data;
              return Promise.resolve({
                id: 'folio-uuid-1',
                total_charges: 375.0,
                ...data,
              });
            }),
          },
          reservation: {
            update: jest.fn().mockResolvedValue({ ...mockReservation, status: 'CONFIRMED' }),
          },
        }),
      );

      mockMpAdapter.processWebhookEvent.mockResolvedValueOnce({
        provider: 'MERCADO_PAGO',
        transactionId: 'mp-usd-100',
        bookingId: 'res-uuid-1',
        amount: 100.0,
        currency: 'USD',
        status: 'PAID',
      });

      const result = await service.handleWebhook('MERCADO_PAGO', {}, 'valid-sig', 'hotel-cusco');

      expect(result.reconciled).toBe(true);
      expect(result.currency).toBe('USD');
      expect(result.baseCurrency).toBe('PEN');
      expect(result.exchangeRate).toBe(3.75);
      expect(result.baseAmount).toBe(375.0);
      expect(result.balance).toBe(0);
      expect(capturedPaymentData).toMatchObject({
        amount: 100.0,
        currency: 'USD',
        exchange_rate: 3.75,
        base_currency: 'PEN',
        base_amount: 375.0,
      });
      expect(capturedFolioUpdate).toEqual({
        total_payments: 375.0,
        balance: 0,
      });
    });
  });
});
