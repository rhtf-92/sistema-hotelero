import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext } from '../../core/interfaces';

describe('ReportsService & Hospitality KPIs, SUNAT SIRE RVIE & Cash Shifts', () => {
  let service: ReportsService;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-cusco',
    hotelId: 'hotel-cusco',
    hotelCode: 'CUSCO-01',
    hotelName: 'Hotel Boutique Palacio del Inca',
    databaseUrl: 'postgresql://localhost:5432/pms_tenant_hotel_cusco',
    currency: 'PEN',
  };

  const mockCashRegister = {
    id: 'cr-uuid-1',
    name: 'Caja Principal Recepción',
    code: 'CAJA-01',
    is_active: true,
  };

  const mockOpenSession = {
    id: 'session-uuid-1',
    cash_register_id: 'cr-uuid-1',
    user_id: 'usr-receptionist-1',
    opening_amount: 500.0,
    status: 'OPEN',
    opened_at: new Date(Date.now() - 8 * 3600 * 1000), // 8 hours ago
  };

  const mockSunatDocuments = [
    {
      id: 'doc-1',
      serie: 'B001',
      correlativo: 10,
      fecha_emision: new Date('2026-11-15T10:00:00Z'),
      cliente_num_doc: '71234567',
      cliente_denominacion: 'CARLOS RODRIGUEZ',
      moneda: 'PEN',
      total_gravada: 100.0,
      total_igv: 18.0,
      total_exonerada: 0.0,
      total_venta: 118.0,
      cdr_status: 'ACCEPTED',
    },
    {
      id: 'doc-2',
      serie: 'F001',
      correlativo: 5,
      fecha_emision: new Date('2026-11-16T15:30:00Z'),
      cliente_num_doc: '20601234567',
      cliente_denominacion: 'EMPRESA TURISMO SAC',
      moneda: 'PEN',
      total_gravada: 200.0,
      total_igv: 36.0,
      total_exonerada: 0.0,
      total_venta: 236.0,
      cdr_status: 'ACCEPTED',
    },
  ];

  const mockTenantPrisma: any = {
    room: {
      count: jest.fn().mockImplementation(({ where }) => {
        if (where.is_occupied) return Promise.resolve(15);
        if (where.is_active) return Promise.resolve(20);
        return Promise.resolve(0);
      }),
    },
    folioCharge: {
      findMany: jest.fn().mockResolvedValue([
        { total_price: 1500.0 },
        { total_price: 1500.0 },
      ]),
    },
    sunatDocument: {
      findMany: jest.fn().mockResolvedValue(mockSunatDocuments),
    },
    cashRegister: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'cr-uuid-1') return Promise.resolve(mockCashRegister);
        return Promise.resolve(null);
      }),
      findMany: jest.fn().mockResolvedValue([mockCashRegister]),
    },
    cashRegisterSession: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(mockOpenSession),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({
        id: 'session-new-1',
        ...data,
        cash_register: mockCashRegister,
      })),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({
        ...mockOpenSession,
        ...data,
      })),
    },
    payment: {
      findMany: jest.fn().mockResolvedValue([
        { amount: 350.0, method: 'CASH', status: 'COMPLETED' },
        { amount: 150.0, method: 'CASH', status: 'COMPLETED' },
      ]),
    },
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('KPIs (ADR, RevPAR, Occupancy)', () => {
    it('should calculate accurate hotel metrics from real database aggregations', async () => {
      const kpis = await service.getKpis(mockTenant);

      expect(kpis.totalRooms).toBe(20);
      expect(kpis.occupiedRooms).toBe(15);
      expect(kpis.availableRooms).toBe(5);
      expect(kpis.occupancyRate).toBe(75.0); // 15 / 20 * 100
      expect(kpis.totalRevenue).toBe(3000.0); // 1500 + 1500
      expect(kpis.adr).toBe(200.0); // 3000 / 15
      expect(kpis.revpar).toBe(150.0); // 3000 / 20
      expect(kpis.currency).toBe('PEN');
    });

    it('should return honest zeros (totalRooms=0, occupancy=0, revpar=0) for a freshly provisioned empty hotel', async () => {
      mockTenantPrisma.room.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      mockTenantPrisma.folioCharge.findMany.mockResolvedValueOnce([]);
      mockTenantPrisma.sunatDocument.findMany.mockResolvedValueOnce([]);

      const kpis = await service.getKpis(mockTenant);

      expect(kpis.totalRooms).toBe(0);
      expect(kpis.occupiedRooms).toBe(0);
      expect(kpis.availableRooms).toBe(0);
      expect(kpis.occupancyRate).toBe(0);
      expect(kpis.adr).toBe(0);
      expect(kpis.revpar).toBe(0);
      expect(kpis.totalRevenue).toBe(0);
      expect(kpis.totalInvoiced).toBe(0);
    });
  });

  describe('Monthly Occupancy & RevPAR Trend (Real PostgreSQL aggregation)', () => {
    it('should return 6 calendar months with occupancy=0 and revpar=0 when hotel has 28 active rooms and 0 reservations/charges', async () => {
      mockTenantPrisma.room.count.mockResolvedValueOnce(28);
      mockTenantPrisma.reservation = {
        ...mockTenantPrisma.reservation,
        findMany: jest.fn().mockResolvedValueOnce([]),
      };
      mockTenantPrisma.folioCharge.findMany.mockResolvedValueOnce([]);

      const trend = await service.getMonthlyOccupancyTrend(mockTenant);

      expect(trend).toHaveLength(6);
      const validLabels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      const now = new Date();
      const expectedLastLabel = validLabels[now.getUTCMonth()];
      expect(trend[5].month).toBe(expectedLastLabel);

      for (const item of trend) {
        expect(validLabels).toContain(item.month);
        expect(item.occupancy).toBe(0);
        expect(item.revpar).toBe(0);
      }
    });

    it('should calculate real occupied room nights (including cross-month split) and real RevPAR from reservations and ROOM folio charges', async () => {
      const now = new Date();
      const curY = now.getUTCFullYear();
      const curM = now.getUTCMonth();

      const prevMonthStart = new Date(Date.UTC(curY, curM - 1, 1));
      const curMonthStart = new Date(Date.UTC(curY, curM, 1));
      const nextMonthStart = new Date(Date.UTC(curY, curM + 1, 1));
      const daysInPrevMonth = Math.round(
        (curMonthStart.getTime() - prevMonthStart.getTime()) / (24 * 60 * 60 * 1000),
      );
      const daysInCurMonth = Math.round(
        (nextMonthStart.getTime() - curMonthStart.getTime()) / (24 * 60 * 60 * 1000),
      );

      // 10 active rooms
      mockTenantPrisma.room.count.mockResolvedValueOnce(10);

      // Reservation 1: 2 rooms from last 2 days of previous month through day 4 of current month
      // -> 2 nights * 2 rooms = 4 room-nights in prevMonth
      // -> 3 nights * 2 rooms = 6 room-nights in curMonth
      const res1CheckIn = new Date(Date.UTC(curY, curM - 1, daysInPrevMonth - 1));
      const res1CheckOut = new Date(Date.UTC(curY, curM, 4));

      // Reservation 2: 1 room inside current month for 4 nights (day 5 to day 9) -> 4 room-nights in curMonth
      const res2CheckIn = new Date(Date.UTC(curY, curM, 5));
      const res2CheckOut = new Date(Date.UTC(curY, curM, 9));

      mockTenantPrisma.reservation = {
        ...mockTenantPrisma.reservation,
        findMany: jest.fn().mockResolvedValueOnce([
          {
            check_in_date: res1CheckIn,
            check_out_date: res1CheckOut,
            reservation_rooms: [{ id: 'rr-1' }, { id: 'rr-2' }],
          },
          {
            check_in_date: res2CheckIn,
            check_out_date: res2CheckOut,
            reservation_rooms: [{ id: 'rr-3' }],
          },
        ]),
      };

      mockTenantPrisma.folioCharge.findMany.mockResolvedValueOnce([
        {
          total_price: 800,
          base_amount: 800,
          created_at: new Date(Date.UTC(curY, curM - 1, 15)),
        },
        {
          total_price: 1500,
          base_amount: 1500,
          created_at: new Date(Date.UTC(curY, curM, 6)),
        },
        {
          total_price: 500,
          base_amount: null,
          created_at: new Date(Date.UTC(curY, curM, 8)),
        },
      ]);

      const trend = await service.getMonthlyOccupancyTrend(mockTenant);

      expect(trend).toHaveLength(6);
      // First 4 months have 0 occupancy & 0 revpar
      for (let i = 0; i < 4; i++) {
        expect(trend[i].occupancy).toBe(0);
        expect(trend[i].revpar).toBe(0);
      }

      // Month 4 (previous month): 4 / (10 * daysInPrevMonth) * 100; revpar = 800 / 10 = 80
      const expectedPrevOcc = Number(((4 / (10 * daysInPrevMonth)) * 100).toFixed(2));
      expect(trend[4].occupancy).toBe(expectedPrevOcc);
      expect(trend[4].revpar).toBe(80);

      // Month 5 (current month): (6 + 4) = 10 / (10 * daysInCurMonth) * 100; revpar = (1500 + 500) / 10 = 200
      const expectedCurOcc = Number(((10 / (10 * daysInCurMonth)) * 100).toFixed(2));
      expect(trend[5].occupancy).toBe(expectedCurOcc);
      expect(trend[5].revpar).toBe(200);
    });
  });

  describe('SUNAT SIRE RVIE Generation (Res. N° 000112-2021/SUNAT)', () => {
    it('should generate official 35-field pipe-delimited SIRE text file', async () => {
      const { filename, content } = await service.generateSireRvie(mockTenant, 2026, 11);

      expect(filename).toBe('LE2060123456720261100140400021111.txt');
      expect(content).toContain('## SUNAT SIRE RVIE');

      const lines = content.split('\n');
      expect(lines.length).toBe(3); // 1 header + 2 invoice rows

      // Verify row 1 fields
      const row1 = lines[1];
      const fields1 = row1.split('|');
      expect(fields1.length).toBe(36); // 35 fields + trailing pipe -> 36 split tokens

      // Check CAR SUNAT: RUC (20601234567) + Tipo (03) + Serie (B001) + Correlativo (00000010)
      expect(fields1[3]).toBe('2060123456703B00100000010');
      expect(fields1[6]).toBe('03'); // Boleta
      expect(fields1[7]).toBe('B001'); // Serie
      expect(fields1[8]).toBe('00000010'); // Correlativo 8 digits
      expect(fields1[10]).toBe('1'); // DNI
      expect(fields1[11]).toBe('71234567');
      expect(fields1[14]).toBe('100.00'); // Base gravada
      expect(fields1[16]).toBe('18.00'); // IGV
      expect(fields1[25]).toBe('118.00'); // Total
      expect(fields1[26]).toBe('PEN'); // Moneda
    });
  });

  describe('Cash Register Shifts (Caja Chica y Turnos)', () => {
    it('should open a shift when no active shift exists', async () => {
      const session = await service.openShift(mockTenant, 'cr-uuid-1', 400.0, 'usr-test-1');

      expect(session).toBeDefined();
      expect(session.opening_amount).toBe(400.0);
      expect(session.status).toBe('OPEN');
    });

    it('should allow COMPANY_SUPERADMIN to open shift cleanly with user_id=null and operator metadata (zero FK P2003 crash)', async () => {
      mockTenantPrisma.tenantUser = {
        findUnique: jest.fn().mockResolvedValue(null),
      };
      const session = await service.openShift(mockTenant, 'cr-uuid-1', 350.0, {
        userId: 'company-admin-uuid-99',
        email: 'admin@nessus.com',
        fullName: 'SuperAdmin Nessus',
        role: 'COMPANY_SUPERADMIN',
        isGlobal: false,
        isCompanyAdmin: true,
        assignedHotelIds: ['hotel-1'],
      });

      expect(session).toBeDefined();
      expect(mockTenantPrisma.cashRegisterSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: null,
            operator_name: 'SuperAdmin Nessus',
            operator_email: 'admin@nessus.com',
            opening_amount: 350.0,
          }),
        }),
      );
    });

    it('should reject opening a shift if one is already OPEN', async () => {
      mockTenantPrisma.cashRegisterSession.findFirst.mockResolvedValueOnce(mockOpenSession);

      await expect(
        service.openShift(mockTenant, 'cr-uuid-1', 400.0, 'usr-test-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('should close shift and balance cash correctly', async () => {
      // Opening amount is 500.0, cash payments during shift are 350 + 150 = 500.0
      // Total expected = 500 + 500 = 1000.0
      // If closing amount counted is 1000.0 -> isBalanced = true, diff = 0
      const closeResult = await service.closeShift(mockTenant, 'session-uuid-1', 1000.0, 'usr-test-1');

      expect(closeResult.openingAmount).toBe(500.0);
      expect(closeResult.totalCashCollected).toBe(500.0);
      expect(closeResult.expectedClosingAmount).toBe(1000.0);
      expect(closeResult.closingAmount).toBe(1000.0);
      expect(closeResult.difference).toBe(0.0);
      expect(closeResult.isBalanced).toBe(true);
    });

    it('should detect cash discrepancy when closing shift does not match', async () => {
      // Expected is 1000.0, but actual closing cash is 980.0 -> discrepancy -20.0
      const closeResult = await service.closeShift(mockTenant, 'session-uuid-1', 980.0, 'usr-test-1');

      expect(closeResult.expectedClosingAmount).toBe(1000.0);
      expect(closeResult.closingAmount).toBe(980.0);
      expect(closeResult.difference).toBe(-20.0);
      expect(closeResult.isBalanced).toBe(false);
    });

    it('should return live Manager Setup Status counters in parallel', async () => {
      mockTenantPrisma.tenantUser = { count: jest.fn().mockResolvedValue(2) };
      mockTenantPrisma.hotelRole = { count: jest.fn().mockResolvedValue(8) };
      mockTenantPrisma.roomType = { count: jest.fn().mockResolvedValue(3) };
      mockTenantPrisma.season = { count: jest.fn().mockResolvedValue(1) };
      mockTenantPrisma.cancellationPolicy = { count: jest.fn().mockResolvedValue(2) };
      mockTenantPrisma.cashRegister.count = jest.fn().mockResolvedValue(1);
      mockTenantPrisma.cashRegisterSession.count = jest.fn().mockResolvedValue(1);
      mockTenantPrisma.reservation = { count: jest.fn().mockResolvedValue(4) };
      mockTenantPrisma.sunatDocument.count = jest.fn().mockResolvedValue(2);

      const status = await service.getSetupStatus(mockTenant);
      expect(status).toEqual({
        staffCount: 2,
        rolesCount: 8,
        roomTypesCount: 3,
        roomsCount: 20,
        seasonsCount: 1,
        policiesCount: 2,
        cashRegistersCount: 1,
        openShiftsCount: 1,
        bookingsCount: 4,
        invoicesCount: 2,
      });
    });

    it('should manage Cash Registers CRUD, forbid deleting registers with sessions (409), and auto-create CAJA-01 on openShift', async () => {
      mockTenantPrisma.cashRegister.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'cr-uuid-1',
          name: 'Caja Principal',
          code: 'CAJA-01',
          _count: { sessions: 2 },
        });
      mockTenantPrisma.cashRegister.create = jest.fn().mockResolvedValue({
        id: 'cr-uuid-2',
        name: 'Caja Bar',
        code: 'CAJA-02',
        is_active: true,
      });

      const created = await service.createCashRegister(mockTenant, {
        name: 'Caja Bar',
        code: 'caja-02',
      });
      expect(created.code).toBe('CAJA-02');

      await expect(service.deleteCashRegister(mockTenant, 'cr-uuid-1')).rejects.toThrow(
        ConflictException,
      );

      // Auto-create CAJA-01 when cashRegisterId omitted and 0 registers exist
      mockTenantPrisma.cashRegister.findMany.mockResolvedValueOnce([]);
      mockTenantPrisma.cashRegister.upsert = jest.fn().mockResolvedValue(mockCashRegister);
      mockTenantPrisma.cashRegisterSession.findFirst.mockResolvedValueOnce(null);

      const autoOpened = await service.openShift(mockTenant, undefined, 250.0, 'usr-test-1');
      expect(mockTenantPrisma.cashRegister.upsert).toHaveBeenCalled();
      expect(autoOpened.opening_amount).toBe(250.0);
    });

    it('should list cash registers with includeInactive flag and open session/count relations', async () => {
      await service.getCashRegisters(mockTenant, false);
      expect(mockTenantPrisma.cashRegister.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { is_active: true },
          include: expect.objectContaining({
            sessions: expect.objectContaining({ where: { status: 'OPEN' }, take: 1 }),
            _count: { select: { sessions: true } },
          }),
        }),
      );

      await service.getCashRegisters(mockTenant, true);
      const lastArg =
        mockTenantPrisma.cashRegister.findMany.mock.calls[
          mockTenantPrisma.cashRegister.findMany.mock.calls.length - 1
        ][0];
      expect(lastArg.where).toBeUndefined();
    });

    it('should create and delete manual cash movements (INCOME/EXPENSE/WITHDRAWAL) only on OPEN sessions', async () => {
      mockTenantPrisma.cashMovement = {
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'mov-1',
            ...data,
            created_at: new Date('2026-12-03T12:00:00Z'),
            user: null,
          }),
        ),
        findUnique: jest.fn().mockResolvedValue({
          id: 'mov-1',
          session_id: 'session-uuid-1',
        }),
        findMany: jest.fn().mockResolvedValue([]),
        delete: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      };

      const income = await service.createCashMovement(
        mockTenant,
        'session-uuid-1',
        {
          type: 'INCOME',
          category: 'REPOSICION',
          description: 'Reposición de sencillo',
          amount: 50,
          currency: 'PEN',
        },
        'usr-test-1',
      );
      expect(income.type).toBe('INCOME');
      expect(income.baseAmount).toBe(50);

      const withdrawalUsd = await service.createCashMovement(
        mockTenant,
        'session-uuid-1',
        {
          type: 'WITHDRAWAL',
          category: 'BOVEDA',
          description: 'Retiro USD a bóveda',
          amount: 10,
          currency: 'USD',
        },
        'usr-test-1',
      );
      expect(withdrawalUsd.type).toBe('WITHDRAWAL');
      expect(withdrawalUsd.exchangeRate).toBe(3.75);
      expect(withdrawalUsd.baseAmount).toBe(37.5);

      const deleted = await service.deleteCashMovement(mockTenant, 'session-uuid-1', 'mov-1');
      expect(deleted).toEqual({ deleted: true, id: 'mov-1', sessionId: 'session-uuid-1' });

      // Reject creation & deletion when session is CLOSED
      mockTenantPrisma.cashRegisterSession.findUnique.mockResolvedValueOnce({
        ...mockOpenSession,
        status: 'CLOSED',
      });
      await expect(
        service.createCashMovement(mockTenant, 'session-uuid-1', {
          type: 'EXPENSE',
          category: 'COMPRA',
          description: 'Agua mineral',
          amount: 15,
        }),
      ).rejects.toThrow(BadRequestException);

      mockTenantPrisma.cashRegisterSession.findUnique.mockResolvedValueOnce({
        ...mockOpenSession,
        status: 'CLOSED',
      });
      await expect(
        service.deleteCashMovement(mockTenant, 'session-uuid-1', 'mov-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should compute multicurrency PEN+USD shift breakdown, unified transactions, and closeShift with countedByCurrency and notes', async () => {
      const multiTenant: ITenantContext = {
        ...mockTenant,
        defaultCurrency: 'PEN',
        supportedCurrencies: ['PEN', 'USD'],
        currencies: [
          { code: 'PEN', name: 'Sol', symbol: 'S/', isDefault: true, exchangeRate: 1.0, isActive: true },
          { code: 'USD', name: 'Dollar', symbol: '$', isDefault: false, exchangeRate: 3.75, isActive: true },
        ],
      };

      mockTenantPrisma.cashRegisterSession.findFirst.mockResolvedValueOnce(null);
      const openedMulti = await service.openShift(
        multiTenant,
        {
          cashRegisterId: 'cr-uuid-1',
          openingAmount: 0,
          openingBalances: { PEN: 100, USD: 20 },
        },
        undefined,
        'usr-test-1',
      );
      expect(openedMulti.opening_amount).toBe(175);
      expect(openedMulti.currency_totals).toEqual({ openingByCurrency: { PEN: 100, USD: 20 } });

      const multiSession = {
        id: 'session-multi-1',
        cash_register_id: 'cr-uuid-1',
        currency: 'PEN',
        opening_amount: 175,
        currency_totals: { openingByCurrency: { PEN: 100, USD: 20 } },
        status: 'OPEN',
        opened_at: new Date('2026-12-03T08:00:00Z'),
        cash_register: mockCashRegister,
        user: { full_name: 'Cajero Principal' },
      };

      const multiPayments = [
        {
          id: 'pay-pen-1',
          amount: 50,
          currency: 'PEN',
          exchange_rate: 1,
          base_currency: 'PEN',
          base_amount: 50,
          method: 'CASH',
          status: 'COMPLETED',
          created_at: new Date('2026-12-03T09:00:00Z'),
          metadata: { cashRegisterId: 'cr-uuid-1', reference: 'FOL-101' },
        },
        {
          id: 'pay-usd-1',
          amount: 10,
          currency: 'USD',
          exchange_rate: 3.75,
          base_currency: 'PEN',
          base_amount: 37.5,
          method: 'CASH',
          status: 'COMPLETED',
          created_at: new Date('2026-12-03T10:00:00Z'),
          metadata: { cashRegisterId: 'cr-uuid-1' },
        },
      ];

      const multiMovements = [
        {
          id: 'mov-inc-1',
          session_id: 'session-multi-1',
          type: 'INCOME',
          category: 'REPOSICION',
          description: 'Ingreso sencillo PEN',
          amount: 50,
          currency: 'PEN',
          exchange_rate: 1,
          base_currency: 'PEN',
          base_amount: 50,
          created_at: new Date('2026-12-03T10:30:00Z'),
        },
        {
          id: 'mov-exp-1',
          session_id: 'session-multi-1',
          type: 'EXPENSE',
          category: 'MOVILIDAD',
          description: 'Taxi mensajería',
          amount: 30,
          currency: 'PEN',
          exchange_rate: 1,
          base_currency: 'PEN',
          base_amount: 30,
          created_at: new Date('2026-12-03T11:00:00Z'),
        },
        {
          id: 'mov-wd-1',
          session_id: 'session-multi-1',
          type: 'WITHDRAWAL',
          category: 'BOVEDA',
          description: 'Retiro USD a bóveda',
          amount: 5,
          currency: 'USD',
          exchange_rate: 3.75,
          base_currency: 'PEN',
          base_amount: 18.75,
          created_at: new Date('2026-12-03T11:30:00Z'),
        },
      ];

      mockTenantPrisma.cashRegisterSession.findFirst.mockResolvedValueOnce(multiSession);
      mockTenantPrisma.payment.findMany.mockResolvedValueOnce(multiPayments);
      mockTenantPrisma.cashMovement = {
        findMany: jest.fn().mockResolvedValueOnce(multiMovements),
      };

      const current = await service.getCurrentShift(multiTenant, 'cr-uuid-1');
      expect(current).not.toBeNull();
      // PEN: 100 + 50 + 50 - 30 = 170; USD: 20 + 10 - 5 = 25 (25 * 3.75 = 93.75) => total = 263.75
      expect(current!.openingAmount).toBe(175);
      expect(current!.totalCashCollected).toBe(87.5);
      expect(current!.totalManualIncome).toBe(50);
      expect(current!.totalManualExpense).toBe(30);
      expect(current!.totalWithdrawals).toBe(18.75);
      expect(current!.expectedClosingAmount).toBe(263.75);

      const penBreakdown = current!.currencyBreakdown.find((b) => b.currency === 'PEN');
      const usdBreakdown = current!.currencyBreakdown.find((b) => b.currency === 'USD');
      expect(penBreakdown).toMatchObject({
        currency: 'PEN',
        opening: 100,
        cashPayments: 50,
        manualIncomes: 50,
        manualExpenses: 30,
        withdrawals: 0,
        expected: 170,
        expectedInBase: 170,
      });
      expect(usdBreakdown).toMatchObject({
        currency: 'USD',
        opening: 20,
        cashPayments: 10,
        manualIncomes: 0,
        manualExpenses: 0,
        withdrawals: 5,
        expected: 25,
        exchangeRateToBase: 3.75,
        expectedInBase: 93.75,
      });

      expect(current!.transactions.length).toBe(5);
      expect(current!.transactions[0].id).toBe('mov-wd-1');
      expect(current!.transactions[0].deletable).toBe(true);
      expect(current!.transactions[4].id).toBe('pay-pen-1');
      expect(current!.transactions[4].deletable).toBe(false);

      // Now closeShift with countedByCurrency + notes
      mockTenantPrisma.cashRegisterSession.findUnique.mockResolvedValueOnce(multiSession);
      mockTenantPrisma.payment.findMany.mockResolvedValueOnce(multiPayments);
      mockTenantPrisma.cashMovement.findMany.mockResolvedValueOnce(multiMovements);

      const closed = await service.closeShift(
        multiTenant,
        'session-multi-1',
        undefined,
        'usr-test-1',
        { PEN: 170, USD: 25 },
        'Cuadre multimoneda conforme',
      );

      expect(closed.expectedClosingAmount).toBe(263.75);
      expect(closed.closingAmount).toBe(263.75);
      expect(closed.difference).toBe(0);
      expect(closed.isBalanced).toBe(true);
      expect(closed.closingNotes).toBe('Cuadre multimoneda conforme');
      expect(closed.currencyTotals.byCurrency.PEN.difference).toBe(0);
      expect(closed.currencyTotals.byCurrency.USD.counted).toBe(25);
      expect(closed.currencyTotals.byCurrency.USD.difference).toBe(0);

      // Verify getShiftHistory filters by cashRegisterId and maps closingNotes & currencyTotals
      mockTenantPrisma.cashRegisterSession.findMany = jest.fn().mockResolvedValueOnce([
        {
          ...multiSession,
          status: 'CLOSED',
          expected_closing_amount: 263.75,
          closing_amount: 263.75,
          closing_notes: 'Cuadre multimoneda conforme',
          currency_totals: closed.currencyTotals,
          closed_at: new Date('2026-12-03T16:00:00Z'),
        },
      ]);

      const history = await service.getShiftHistory(multiTenant, 'cr-uuid-1');
      expect(mockTenantPrisma.cashRegisterSession.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'CLOSED', cash_register_id: 'cr-uuid-1' },
        }),
      );
      expect(history[0].closingNotes).toBe('Cuadre multimoneda conforme');
      expect(history[0].currencyTotals.byCurrency.USD.counted).toBe(25);
    });
  });
});
