import { Test, TestingModule } from '@nestjs/testing';
import { BookingsService, evaluateCancellationPolicy } from './bookings.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { RoomLockService } from './room-lock.service';
import { PricingService } from '../rooms/pricing.service';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { BadRequestException, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { CreateBookingDto } from './dto';

describe('BookingsService & Front Desk Folios', () => {
  let service: BookingsService;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-cusco',
    hotelId: 'hotel-cusco',
    hotelCode: 'CUSCO-01',
    hotelName: 'Hotel Boutique Palacio del Inca',
    databaseUrl: 'postgresql://localhost:5432/pms_tenant_hotel_cusco',
    currency: 'PEN',
  };

  const mockRoom = {
    id: 'room-101',
    room_number: '101',
    floor: 1,
    status: 'CLEAN',
    is_occupied: false,
    room_type_id: 'rt-sgl-01',
    room_type: {
      id: 'rt-sgl-01',
      name: 'Habitación Simple Standard',
      base_price: 100.0,
    },
  };

  const mockReservation = {
    id: 'res-uuid-1',
    code: 'RES-2026-CUSCO-1234',
    guest_id: 'guest-uuid-1',
    status: 'CONFIRMED',
    currency: 'PEN',
    check_in_date: new Date('2026-11-20'),
    check_out_date: new Date('2026-11-22'),
    reservation_rooms: [
      { id: 'rr-1', room_id: 'room-101' },
    ],
    folios: [
      {
        id: 'folio-uuid-1',
        status: 'OPEN',
        balance: 236.0,
        total_charges: 236.0,
        total_payments: 0.0,
      },
    ],
  };

  const mockTenantPrisma: any = {
    room: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'room-101') return Promise.resolve(mockRoom);
        return Promise.resolve(null);
      }),
      update: jest.fn().mockResolvedValue({ ...mockRoom, is_occupied: true }),
    },
    reservationRoom: {
      findFirst: jest.fn().mockResolvedValue(null), // No overlapping reservations
      findMany: jest.fn().mockResolvedValue([]),
    },
    reservation: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'res-uuid-1') return Promise.resolve(mockReservation);
        return Promise.resolve(null);
      }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...mockReservation, ...data })),
    },
    folio: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'folio-uuid-1') {
          return Promise.resolve({ ...mockReservation.folios[0], reservation: mockReservation });
        }
        return Promise.resolve(null);
      }),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...mockReservation.folios[0], ...data })),
    },
    $transaction: jest.fn().mockImplementation(async (callback) => {
      return callback({
        guest: {
          upsert: jest.fn().mockResolvedValue({
            id: 'guest-uuid-1',
            first_name: 'John',
            last_name: 'Doe',
            document_type: 'PASSPORT',
            document_number: '12345678',
            is_foreign: true,
            igv_exemption_status: true,
          }),
        },
        reservation: {
          create: jest.fn().mockResolvedValue(mockReservation),
          update: jest.fn().mockResolvedValue(mockReservation),
        },
        reservationRoom: {
          create: jest.fn().mockResolvedValue({ id: 'rr-1' }),
          update: jest.fn().mockResolvedValue({ id: 'rr-1' }),
        },
        folio: {
          create: jest.fn().mockResolvedValue(mockReservation.folios[0]),
          update: jest.fn().mockResolvedValue(mockReservation.folios[0]),
        },
        folioCharge: {
          create: jest.fn().mockResolvedValue({ id: 'fc-1' }),
        },
        payment: {
          create: jest.fn().mockResolvedValue({ id: 'pay-1' }),
        },
        room: {
          update: jest.fn().mockResolvedValue({ ...mockRoom, is_occupied: true }),
        },
      });
    }),
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  const mockRoomLockService = {
    acquireLock: jest.fn().mockResolvedValue(true),
    releaseLock: jest.fn().mockResolvedValue(true),
    isRoomLocked: jest.fn().mockResolvedValue(false),
  };

  const mockPricingService = {
    calculateQuote: jest.fn().mockResolvedValue({
      roomTypeId: 'rt-sgl-01',
      roomTypeName: 'Habitación Simple Standard',
      checkInDate: '2026-11-20',
      checkOutDate: '2026-11-22',
      totalNights: 2,
      currency: 'PEN',
      subtotal: 200.0,
      igvRate: 0.0,
      igvAmount: 0.0,
      totalAmount: 200.0,
      isIgvExempt: true,
      nightlyRates: [],
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
        { provide: RoomLockService, useValue: mockRoomLockService },
        { provide: PricingService, useValue: mockPricingService },
      ],
    }).compile();

    service = module.get<BookingsService>(BookingsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should create booking and acquire atomic Redis lock', async () => {
    const result = await service.createBooking(mockTenant, {
      roomId: 'room-101',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@traveler.com',
      phone: '+1 555 123 4567',
      documentType: 'PASSPORT',
      documentNumber: '12345678',
      isForeigner: true,
      checkInDate: '2026-11-20',
      checkOutDate: '2026-11-22',
    });

    expect(result).toBeDefined();
    expect(mockRoomLockService.acquireLock).toHaveBeenCalled();
    expect(result.isIgvExempt).toBe(true);
    expect(result.subtotal).toEqual(200);
  });

  it('should perform Check-in successfully', async () => {
    const checkInResult = await service.checkIn(mockTenant, 'res-uuid-1');
    expect(checkInResult).toBeDefined();
    expect(mockTenantPrisma.$transaction).toHaveBeenCalled();
  });

  it('should refuse Check-out if folio balance is greater than zero', async () => {
    // Current balance is 236.0 > 0
    await expect(service.checkOut(mockTenant, 'res-uuid-1')).rejects.toThrow(BadRequestException);
  });

  it('should record a Folio payment atomically and reduce balance to zero', async () => {
    mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
      cb({
        payment: {
          create: jest.fn().mockImplementation(({ data }) =>
            Promise.resolve({ id: 'pay-new-1', ...data }),
          ),
        },
        folio: {
          update: jest.fn().mockImplementation(({ data }) =>
            Promise.resolve({
              id: 'folio-uuid-1',
              status: 'OPEN',
              total_charges: 236.0,
              ...data,
            }),
          ),
        },
      }),
    );

    const result = await service.recordFolioPayment(
      mockTenant,
      'folio-uuid-1',
      {
        amount: 236.0,
        method: 'CASH',
        currency: 'PEN',
        reference: 'REC-001',
      },
      'tu-recep-1',
    );

    expect(result.payment.status).toBe('COMPLETED');
    expect(result.payment.reference).toBe('REC-001');
    expect(result.folio.total_payments).toBe(236.0);
    expect(result.folio.balance).toBe(0);
  });

  describe('Cancellation Policies & Folio Adjustments', () => {
    const buildFutureUtcDate = (offsetDays: number) => {
      const now = new Date();
      return new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays),
      );
    };

    const gerenteActor: IUserPayload = {
      userId: 'user-gerente-1',
      email: 'gerente@hotel.pe',
      role: 'GERENTE',
      assignedHotelIds: ['hotel-cusco'],
    };

    const recepActor: IUserPayload = {
      userId: 'user-recep-1',
      email: 'recep@hotel.pe',
      role: 'RECEPCIONISTA',
      assignedHotelIds: ['hotel-cusco'],
    };

    afterEach(() => {
      delete mockTenantPrisma.folioCharge;
      mockTenantPrisma.reservation.update.mockClear();
      mockTenantPrisma.folio.update.mockClear();
      mockRoomLockService.releaseLock.mockClear();
    });

    it('evaluateCancellationPolicy should compute UTC calendar daysUntilCheckIn (tomorrow=1, today=0)', () => {
      const fixedNow = new Date('2026-12-03T18:30:00Z');
      const resTomorrow = {
        id: 'res-1',
        code: 'RES-1',
        status: 'CONFIRMED',
        check_in_date: new Date('2026-12-04T00:00:00Z'),
        currency: 'PEN',
        total_amount: 400,
        cancellation_policy: {
          id: 'pol-1',
          name: 'Flexible 48h',
          penalty_percentage: 50,
          days_before_checkin: 2,
        },
      };
      const folio = {
        total_payments: 100,
        charges: [
          { category: 'ROOM', total_price: 400 },
          { category: 'MINIBAR', total_price: 30 },
        ],
      };

      const evalTomorrow = evaluateCancellationPolicy(resTomorrow, folio, fixedNow);
      expect(evalTomorrow.daysUntilCheckIn).toBe(1);
      expect(evalTomorrow.isFreeCancellation).toBe(false);
      expect(evalTomorrow.appliedPenaltyPercentage).toBe(50);
      expect(evalTomorrow.penaltyAmount).toBe(200);
      expect(evalTomorrow.nonRoomCharges).toBe(30);
      expect(evalTomorrow.balanceDue).toBe(130);
      expect(evalTomorrow.refundDue).toBe(0);
      expect(evalTomorrow.canWaivePenalty).toBe(true);

      const evalToday = evaluateCancellationPolicy(
        { ...resTomorrow, check_in_date: new Date('2026-12-03T05:00:00Z') },
        folio,
        fixedNow,
      );
      expect(evalToday.daysUntilCheckIn).toBe(0);
    });

    it('should return getCancellationPreview for reservation with policy and folio charges', async () => {
      const checkInTomorrow = buildFutureUtcDate(1);
      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce({
        id: 'res-preview-1',
        code: 'RES-2026-CUSCO-9001',
        status: 'CONFIRMED',
        currency: 'PEN',
        total_amount: 300,
        check_in_date: checkInTomorrow,
        check_out_date: buildFutureUtcDate(3),
        cancellation_policy: {
          id: 'pol-strict',
          name: 'Estricta 72h',
          penalty_percentage: 40,
          days_before_checkin: 3,
        },
        folios: [
          {
            id: 'folio-prev-1',
            status: 'OPEN',
            currency: 'PEN',
            total_charges: 320,
            total_payments: 200,
            balance: 120,
            charges: [
              { category: 'ROOM', total_price: 300 },
              { category: 'RESTAURANT', total_price: 20 },
            ],
          },
        ],
      });

      const preview = await service.getCancellationPreview(mockTenant, 'res-preview-1');

      expect(preview.reservationId).toBe('res-preview-1');
      expect(preview.daysUntilCheckIn).toBe(1);
      expect(preview.hasPolicy).toBe(true);
      expect(preview.isFreeCancellation).toBe(false);
      expect(preview.appliedPenaltyPercentage).toBe(40);
      expect(preview.penaltyAmount).toBe(120);
      expect(preview.nonRoomCharges).toBe(20);
      expect(preview.totalPaid).toBe(200);
      expect(preview.refundDue).toBe(60);
      expect(preview.balanceDue).toBe(0);
      expect(preview.canWaivePenalty).toBe(true);
    });

    it('should throw NotFoundException in getCancellationPreview when booking does not exist', async () => {
      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce(null);
      await expect(service.getCancellationPreview(mockTenant, 'missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should cancel within free cancellation window without penalty and extorno room charges', async () => {
      const folioChargeCreate = jest.fn().mockResolvedValue({ id: 'fc-extorno' });
      mockTenantPrisma.folioCharge = { create: folioChargeCreate };

      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce({
        id: 'res-free-1',
        code: 'RES-2026-CUSCO-9002',
        status: 'CONFIRMED',
        currency: 'PEN',
        total_amount: 500,
        is_igv_exempt: false,
        check_in_date: buildFutureUtcDate(10),
        check_out_date: buildFutureUtcDate(12),
        reservation_rooms: [{ id: 'rr-free-1', room_id: 'room-101' }],
        cancellation_policy: {
          id: 'pol-flex',
          name: 'Flexible 48h',
          penalty_percentage: 50,
          days_before_checkin: 2,
        },
        folios: [
          {
            id: 'folio-free-1',
            status: 'OPEN',
            currency: 'PEN',
            total_charges: 500,
            total_payments: 150,
            balance: 350,
            charges: [{ category: 'ROOM', total_price: 500 }],
            sunat_documents: [],
          },
        ],
      });

      const result = await service.cancelBooking(
        mockTenant,
        'res-free-1',
        { reason: 'Cambio de itinerario' },
        recepActor,
      );

      expect(result.status).toBe('CANCELLED');
      expect(mockRoomLockService.releaseLock).toHaveBeenCalledTimes(1);
      expect(result.cancellationSummary.isFreeCancellation).toBe(true);
      expect(result.cancellationSummary.finalPenaltyAmount).toBe(0);
      expect(result.cancellationSummary.finalPenaltyPercentage).toBe(0);
      expect(result.cancellationSummary.refundDue).toBe(150);
      expect(result.cancellationSummary.balanceDue).toBe(0);
      expect(folioChargeCreate).toHaveBeenCalledTimes(1);
      expect(folioChargeCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          folio_id: 'folio-free-1',
          category: 'OTHER',
          description: 'Anulación de alojamiento por cancelación de reserva',
          unit_price: -500,
          total_price: -500,
        }),
      });
      expect(mockTenantPrisma.folio.update).toHaveBeenCalledWith({
        where: { id: 'folio-free-1' },
        data: expect.objectContaining({
          total_charges: 0,
          balance: 0,
          status: 'CLOSED',
        }),
      });
    });

    it('should apply penalty and adjust open folio when cancelled outside free window', async () => {
      const folioChargeCreate = jest.fn().mockResolvedValue({ id: 'fc-adj' });
      mockTenantPrisma.folioCharge = { create: folioChargeCreate };

      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce({
        id: 'res-late-1',
        code: 'RES-2026-CUSCO-9003',
        status: 'CONFIRMED',
        currency: 'PEN',
        total_amount: 400,
        is_igv_exempt: false,
        check_in_date: buildFutureUtcDate(1),
        check_out_date: buildFutureUtcDate(3),
        reservation_rooms: [{ id: 'rr-late-1', room_id: 'room-101' }],
        cancellation_policy: {
          id: 'pol-50',
          name: 'Moderada 50%',
          penalty_percentage: 50,
          days_before_checkin: 3,
        },
        folios: [
          {
            id: 'folio-late-1',
            status: 'OPEN',
            currency: 'PEN',
            total_charges: 440,
            total_payments: 100,
            balance: 340,
            charges: [
              { category: 'ROOM', total_price: 400 },
              { category: 'MINIBAR', total_price: 40 },
            ],
            sunat_documents: [],
          },
        ],
      });

      const result = await service.cancelBooking(
        mockTenant,
        'res-late-1',
        { reason: 'Cancelación tardía' },
        recepActor,
      );

      expect(result.status).toBe('CANCELLED');
      expect(result.cancellationSummary.isFreeCancellation).toBe(false);
      expect(result.cancellationSummary.waived).toBe(false);
      expect(result.cancellationSummary.finalPenaltyPercentage).toBe(50);
      expect(result.cancellationSummary.finalPenaltyAmount).toBe(200);
      expect(result.cancellationSummary.nonRoomCharges).toBe(40);
      expect(result.cancellationSummary.balanceDue).toBe(140);
      expect(result.cancellationSummary.refundDue).toBe(0);

      expect(folioChargeCreate).toHaveBeenCalledTimes(2);
      expect(folioChargeCreate).toHaveBeenNthCalledWith(1, {
        data: expect.objectContaining({
          category: 'OTHER',
          description: 'Anulación de alojamiento por cancelación de reserva',
          total_price: -400,
        }),
      });
      expect(folioChargeCreate).toHaveBeenNthCalledWith(2, {
        data: expect.objectContaining({
          category: 'OTHER',
          description: 'Penalidad por cancelación (Moderada 50% - 50%)',
          total_price: 200,
        }),
      });
      expect(mockTenantPrisma.folio.update).toHaveBeenCalledWith({
        where: { id: 'folio-late-1' },
        data: expect.objectContaining({
          total_charges: 240,
          balance: 140,
          status: 'OPEN',
        }),
      });
    });

    it('should allow GERENTE to waive cancellation penalty and zero out penalty in folio', async () => {
      const folioChargeCreate = jest.fn().mockResolvedValue({ id: 'fc-waived' });
      mockTenantPrisma.folioCharge = { create: folioChargeCreate };

      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce({
        id: 'res-waive-1',
        code: 'RES-2026-CUSCO-9004',
        status: 'CONFIRMED',
        currency: 'PEN',
        total_amount: 400,
        is_igv_exempt: false,
        check_in_date: buildFutureUtcDate(0),
        check_out_date: buildFutureUtcDate(2),
        reservation_rooms: [{ id: 'rr-w-1', room_id: 'room-101' }],
        cancellation_policy: {
          id: 'pol-100',
          name: 'No Reembolsable',
          penalty_percentage: 100,
          days_before_checkin: 5,
        },
        folios: [
          {
            id: 'folio-waive-1',
            status: 'OPEN',
            currency: 'PEN',
            total_charges: 400,
            total_payments: 400,
            balance: 0,
            charges: [{ category: 'ROOM', total_price: 400 }],
            sunat_documents: [],
          },
        ],
      });

      const result = await service.cancelBooking(
        mockTenant,
        'res-waive-1',
        { reason: 'Cortesía gerencial por emergencia médica', waivePenalty: true },
        gerenteActor,
      );

      expect(result.status).toBe('CANCELLED');
      expect(result.cancellationSummary.waived).toBe(true);
      expect(result.cancellationSummary.finalPenaltyAmount).toBe(0);
      expect(result.cancellationSummary.finalPenaltyPercentage).toBe(0);
      expect(result.cancellationSummary.refundDue).toBe(400);
      expect(result.cancellationSummary.balanceDue).toBe(0);
      expect(folioChargeCreate).toHaveBeenCalledTimes(1);
      expect(mockTenantPrisma.folio.update).toHaveBeenCalledWith({
        where: { id: 'folio-waive-1' },
        data: expect.objectContaining({
          total_charges: 0,
          balance: 0,
          status: 'CLOSED',
        }),
      });
    });

    it('should forbid RECEPCIONISTA from waiving cancellation penalty (403 Forbidden)', async () => {
      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce({
        id: 'res-forbid-1',
        code: 'RES-2026-CUSCO-9005',
        status: 'CONFIRMED',
        currency: 'PEN',
        total_amount: 400,
        check_in_date: buildFutureUtcDate(0),
        check_out_date: buildFutureUtcDate(2),
        reservation_rooms: [{ id: 'rr-f-1', room_id: 'room-101' }],
        cancellation_policy: {
          id: 'pol-100',
          name: 'No Reembolsable',
          penalty_percentage: 100,
          days_before_checkin: 5,
        },
        folios: [],
      });

      await expect(
        service.cancelBooking(
          mockTenant,
          'res-forbid-1',
          { reason: 'Intento sin permiso', waivePenalty: true },
          recepActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject cancellation if reservation is already CANCELLED or CHECKED_OUT', async () => {
      mockTenantPrisma.reservation.findUnique.mockResolvedValueOnce({
        id: 'res-already-cancelled',
        code: 'RES-CANC',
        status: 'CANCELLED',
        reservation_rooms: [],
        folios: [],
      });

      await expect(
        service.cancelBooking(mockTenant, 'res-already-cancelled', {}, gerenteActor),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Guest Split Names, RUC & Tax-Included Folio Charges', () => {
    it('should validate DNI booking with paternal/maternal last names without lastName via ValidationPipe and persist split fields', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      const validatedDto = await pipe.transform(
        {
          roomId: 'room-101',
          checkInDate: '2026-11-20',
          checkOutDate: '2026-11-22',
          guest: {
            documentType: 'DNI',
            documentNumber: '72107732',
            firstName: 'Juan Carlos',
            paternalLastName: 'Perez',
            maternalLastName: 'Lopez',
            address: 'Av. Pardo 100',
          },
        },
        { type: 'body', metatype: CreateBookingDto },
      );

      mockPricingService.calculateQuote.mockResolvedValueOnce({
        roomTypeId: 'rt-sgl-01',
        roomTypeName: 'Habitación Simple Standard',
        checkInDate: '2026-11-20',
        checkOutDate: '2026-11-22',
        totalNights: 2,
        currency: 'PEN',
        grossTotal: 80.0,
        taxIncluded: true,
        subtotal: 67.8,
        igvRate: 0.18,
        igvAmount: 12.2,
        totalAmount: 80.0,
        isIgvExempt: false,
        nightlyRates: [],
      });

      const guestUpsert = jest.fn().mockImplementation(({ create }) =>
        Promise.resolve({ id: 'guest-dni-1', ...create }),
      );
      const reservationRoomCreate = jest.fn().mockResolvedValue({ id: 'rr-dni-1' });

      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          guest: { upsert: guestUpsert },
          reservation: {
            create: jest.fn().mockResolvedValue({
              ...mockReservation,
              total_amount: 80.0,
              igv_amount: 12.2,
              is_igv_exempt: false,
            }),
          },
          reservationRoom: { create: reservationRoomCreate },
          folio: { create: jest.fn().mockResolvedValue({ id: 'folio-dni-1' }) },
          folioCharge: { create: jest.fn().mockResolvedValue({ id: 'fc-dni-1' }) },
        }),
      );

      const res = await service.createBooking(mockTenant, validatedDto);

      expect(guestUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            first_name: 'Juan Carlos',
            last_name: 'Perez Lopez',
            paternal_last_name: 'Perez',
            maternal_last_name: 'Lopez',
            address: 'Av. Pardo 100',
          }),
        }),
      );
      expect(reservationRoomCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            nightly_rate: 40.0,
            guest_names: ['Juan Carlos Perez Lopez'],
          }),
        }),
      );
      expect(res.totalAmount).toBe(80.0);
      expect(res.igvAmount).toBe(12.2);
      expect(res.guest.paternalLastName).toBe('Perez');
      expect(res.guest.maternalLastName).toBe('Lopez');
    });

    it('should create RUC booking using companyName, tradeName and address', async () => {
      const guestUpsert = jest.fn().mockImplementation(({ create }) =>
        Promise.resolve({ id: 'guest-ruc-1', ...create }),
      );
      const reservationRoomCreate = jest.fn().mockResolvedValue({ id: 'rr-ruc-1' });

      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          guest: { upsert: guestUpsert },
          reservation: { create: jest.fn().mockResolvedValue(mockReservation) },
          reservationRoom: { create: reservationRoomCreate },
          folio: { create: jest.fn().mockResolvedValue({ id: 'folio-ruc-1' }) },
          folioCharge: { create: jest.fn().mockResolvedValue({ id: 'fc-ruc-1' }) },
        }),
      );

      const res = await service.createBooking(mockTenant, {
        roomId: 'room-101',
        checkInDate: '2026-11-20',
        checkOutDate: '2026-11-22',
        guest: {
          documentType: 'RUC',
          documentNumber: '20505670443',
          companyName: 'CORPORACION HOTELERA S.A.C.',
          tradeName: 'HOTEL SELVA',
          address: 'AV. PRINCIPAL 456',
        },
      });

      expect(guestUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            document_type: 'RUC',
            first_name: 'CORPORACION HOTELERA S.A.C.',
            last_name: 'HOTEL SELVA',
            company_name: 'CORPORACION HOTELERA S.A.C.',
            trade_name: 'HOTEL SELVA',
            address: 'AV. PRINCIPAL 456',
          }),
        }),
      );
      expect(reservationRoomCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            guest_names: ['CORPORACION HOTELERA S.A.C.'],
          }),
        }),
      );
      expect(res.guest.fullName).toBe('CORPORACION HOTELERA S.A.C.');
    });

    it('should not duplicate RUC name when tradeName equals companyName', async () => {
      const guestUpsert = jest.fn().mockImplementation(({ create }) =>
        Promise.resolve({ id: 'guest-ruc-dup', ...create }),
      );
      const reservationRoomCreate = jest.fn().mockResolvedValue({ id: 'rr-ruc-dup' });

      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          guest: { upsert: guestUpsert },
          reservation: { create: jest.fn().mockResolvedValue(mockReservation) },
          reservationRoom: { create: reservationRoomCreate },
          folio: { create: jest.fn().mockResolvedValue({ id: 'folio-ruc-dup' }) },
          folioCharge: { create: jest.fn().mockResolvedValue({ id: 'fc-ruc-dup' }) },
        }),
      );

      const res = await service.createBooking(mockTenant, {
        roomId: 'room-101',
        checkInDate: '2026-11-20',
        checkOutDate: '2026-11-22',
        guest: {
          documentType: 'RUC',
          documentNumber: '10451234567',
          companyName: 'TARAZONA FLORES RENATO HENYER',
          tradeName: 'tarazona flores renato henyer',
          lastName: 'TARAZONA FLORES RENATO HENYER',
          address: 'JR. LIMA 123',
        },
      });

      expect(guestUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            document_type: 'RUC',
            first_name: 'TARAZONA FLORES RENATO HENYER',
            last_name: '',
            company_name: 'TARAZONA FLORES RENATO HENYER',
            trade_name: 'tarazona flores renato henyer',
          }),
        }),
      );
      expect(reservationRoomCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            guest_names: ['TARAZONA FLORES RENATO HENYER'],
          }),
        }),
      );
      expect(res.guest.lastName).toBe('');
      expect(res.guest.fullName).toBe('TARAZONA FLORES RENATO HENYER');
    });

    it('should compute tax-included IGV breakdown in addFolioCharge (40.00 -> 6.10 IGV gravado, 40.00 + 0 exempt ROOM)', async () => {
      mockTenantPrisma.folio.findUnique.mockResolvedValueOnce({
        id: 'folio-uuid-1',
        status: 'OPEN',
        total_charges: 0,
        balance: 0,
        reservation: { is_igv_exempt: false },
      });

      const chargeCreate = jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'fc-1', ...data }));
      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          folioCharge: { create: chargeCreate },
          folio: { update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'folio-uuid-1', ...data })) },
        }),
      );

      const gravadoRes = await service.addFolioCharge(mockTenant, 'folio-uuid-1', {
        category: 'MINIBAR',
        description: 'Agua y snacks',
        quantity: 1,
        unitPrice: 40.0,
      });
      expect(gravadoRes.charge.total_price).toBe(40.0);
      expect(gravadoRes.charge.igv_amount).toBe(6.1);

      mockTenantPrisma.folio.findUnique.mockResolvedValueOnce({
        id: 'folio-uuid-1',
        status: 'OPEN',
        total_charges: 0,
        balance: 0,
        reservation: { is_igv_exempt: true },
      });
      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          folioCharge: { create: chargeCreate },
          folio: { update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'folio-uuid-1', ...data })) },
        }),
      );

      const exemptRes = await service.addFolioCharge(mockTenant, 'folio-uuid-1', {
        category: 'ROOM',
        description: 'Noche adicional',
        quantity: 1,
        unitPrice: 40.0,
      });
      expect(exemptRes.charge.total_price).toBe(40.0);
      expect(exemptRes.charge.igv_amount).toBe(0.0);
    });

    it('should create DNI booking without email/phone, with nationality Peruana and taxMode EXEMPT / GRAVADA', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      const validatedDto = await pipe.transform(
        {
          roomId: 'room-101',
          checkInDate: '2026-12-12',
          checkOutDate: '2026-12-13',
          taxMode: 'EXEMPT',
          guest: {
            documentType: 'DNI',
            documentNumber: '44556677',
            firstName: 'Ana',
            lastName: 'Quispe',
            email: '',
            phone: '',
            nationality: 'Peruana',
          },
        },
        { type: 'body', metatype: CreateBookingDto },
      );

      mockPricingService.calculateQuote.mockResolvedValueOnce({
        roomTypeId: 'rt-sgl-01',
        roomTypeName: 'Habitación Doble',
        checkInDate: '2026-12-12',
        checkOutDate: '2026-12-13',
        totalNights: 1,
        currency: 'PEN',
        grossTotal: 70.0,
        taxMode: 'EXEMPT',
        taxIncluded: false,
        subtotal: 70.0,
        igvRate: 0.0,
        igvAmount: 0.0,
        totalAmount: 70.0,
        isIgvExempt: true,
        appliedSeasons: [],
        nightlyRates: [],
      });

      const guestUpsert = jest.fn().mockImplementation(({ create }) =>
        Promise.resolve({ id: 'guest-dni-exempt', ...create }),
      );
      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          guest: { upsert: guestUpsert },
          reservation: {
            create: jest.fn().mockResolvedValue({
              ...mockReservation,
              total_amount: 70.0,
              igv_amount: 0.0,
              is_igv_exempt: true,
            }),
          },
          reservationRoom: { create: jest.fn().mockResolvedValue({ id: 'rr-ex-1' }) },
          folio: { create: jest.fn().mockResolvedValue({ id: 'folio-ex-1' }) },
          folioCharge: { create: jest.fn().mockResolvedValue({ id: 'fc-ex-1' }) },
        }),
      );

      const res = await service.createBooking(mockTenant, validatedDto);

      expect(mockPricingService.calculateQuote).toHaveBeenCalledWith(
        mockTenant,
        expect.objectContaining({
          isIgvExempt: true,
          taxMode: 'EXEMPT',
        }),
      );
      expect(guestUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            email: null,
            phone: null,
            nationality: 'Peruana',
            igv_exemption_status: true,
          }),
          update: expect.objectContaining({
            nationality: 'Peruana',
            igv_exemption_status: true,
          }),
        }),
      );
      expect(res.isIgvExempt).toBe(true);
      expect(res.igvAmount).toBe(0);
      expect(res.totalAmount).toBe(70);

      // Explicit GRAVADA overrides PASSPORT foreigner default
      mockPricingService.calculateQuote.mockResolvedValueOnce({
        roomTypeId: 'rt-sgl-01',
        roomTypeName: 'Habitación Doble',
        checkInDate: '2026-12-12',
        checkOutDate: '2026-12-13',
        totalNights: 1,
        currency: 'PEN',
        grossTotal: 70.0,
        taxMode: 'GRAVADA',
        taxIncluded: true,
        subtotal: 59.32,
        igvRate: 0.18,
        igvAmount: 10.68,
        totalAmount: 70.0,
        isIgvExempt: false,
        appliedSeasons: [],
        nightlyRates: [],
      });
      mockTenantPrisma.$transaction.mockImplementationOnce(async (cb: any) =>
        cb({
          guest: { upsert: guestUpsert },
          reservation: {
            create: jest.fn().mockResolvedValue({
              ...mockReservation,
              total_amount: 70.0,
              igv_amount: 10.68,
              is_igv_exempt: false,
            }),
          },
          reservationRoom: { create: jest.fn().mockResolvedValue({ id: 'rr-gr-1' }) },
          folio: { create: jest.fn().mockResolvedValue({ id: 'folio-gr-1' }) },
          folioCharge: { create: jest.fn().mockResolvedValue({ id: 'fc-gr-1' }) },
        }),
      );

      const gravRes = await service.createBooking(mockTenant, {
        roomId: 'room-101',
        checkInDate: '2026-12-12',
        checkOutDate: '2026-12-13',
        taxMode: 'GRAVADA',
        guest: {
          documentType: 'PASSPORT',
          documentNumber: 'P998877',
          firstName: 'Jean',
          lastName: 'Dupont',
          nationality: 'Francesa',
        },
      });
      expect(gravRes.isIgvExempt).toBe(false);
      expect(gravRes.igvAmount).toBe(10.68);
      expect(gravRes.subtotal).toBe(59.32);
    });

    it('should reject explicit roomId when room is MAINTENANCE, inactive, or occupied today', async () => {
      mockTenantPrisma.room.findUnique.mockResolvedValueOnce({
        ...mockRoom,
        status: 'MAINTENANCE',
      });
      await expect(
        service.createBooking(mockTenant, {
          roomId: 'room-101',
          checkInDate: '2026-12-12',
          checkOutDate: '2026-12-13',
          documentType: 'DNI',
          documentNumber: '12345678',
          firstName: 'Test',
          lastName: 'User',
        }),
      ).rejects.toThrow(/mantenimiento|inactiva/i);

      mockTenantPrisma.room.findUnique.mockResolvedValueOnce({
        ...mockRoom,
        is_occupied: true,
      });
      const todayIso = new Date().toISOString().split('T')[0];
      const tomorrowIso = new Date(Date.now() + 86400000).toISOString().split('T')[0];
      await expect(
        service.createBooking(mockTenant, {
          roomId: 'room-101',
          checkInDate: todayIso,
          checkOutDate: tomorrowIso,
          documentType: 'DNI',
          documentNumber: '12345678',
          firstName: 'Test',
          lastName: 'User',
        }),
      ).rejects.toThrow(/ocupada/i);
    });

    it('should return split guest fields and RUC company_name as fullName in getGuests', async () => {
      mockTenantPrisma.guest = {
        findMany: jest.fn().mockResolvedValueOnce([
          {
            id: 'g-1',
            document_type: 'DNI',
            document_number: '72107732',
            first_name: 'Maria',
            last_name: 'Gomez Ruiz',
            paternal_last_name: 'Gomez',
            maternal_last_name: 'Ruiz',
            company_name: null,
            trade_name: null,
            address: 'Calle Lima 10',
            email: 'maria@test.pe',
            phone: '999888777',
            nationality: 'PER',
            is_foreign: false,
            igv_exemption_status: false,
            _count: { reservations: 2 },
            created_at: new Date('2026-12-01T00:00:00Z'),
          },
          {
            id: 'g-2',
            document_type: 'RUC',
            document_number: '20505670443',
            first_name: 'EMPRESA DEMO S.A.C.',
            last_name: '-',
            paternal_last_name: null,
            maternal_last_name: null,
            company_name: 'EMPRESA DEMO S.A.C.',
            trade_name: 'DEMO HOTEL',
            address: 'Av. Sol 200',
            email: null,
            phone: null,
            nationality: 'PER',
            is_foreign: false,
            igv_exemption_status: false,
            _count: { reservations: 1 },
            created_at: new Date('2026-12-02T00:00:00Z'),
          },
        ]),
      };

      const guests = await service.getGuests(mockTenant);
      expect(guests[0].paternalLastName).toBe('Gomez');
      expect(guests[0].maternalLastName).toBe('Ruiz');
      expect(guests[0].address).toBe('Calle Lima 10');
      expect(guests[0].fullName).toBe('Maria Gomez Ruiz');

      expect(guests[1].companyName).toBe('EMPRESA DEMO S.A.C.');
      expect(guests[1].tradeName).toBe('DEMO HOTEL');
      expect(guests[1].fullName).toBe('EMPRESA DEMO S.A.C.');
    });
  });
});
