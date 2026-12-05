import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { RoomsService } from './rooms.service';
import { PricingService } from './pricing.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext } from '../../core/interfaces';
import { CreateRoomDto } from './dto';

describe('RoomsService (Categories, Rooms, Bulk Generator, Seasons & Cancellation Policies)', () => {
  let service: RoomsService;
  let mockPrisma: any;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-hsh',
    hotelId: 'hotel-hsh',
    hotelCode: 'HSH',
    hotelName: 'Hotel Selva HSH',
    databaseUrl: 'postgresql://localhost:5440/pms_tenant_hsh',
    currency: 'PEN',
  };

  beforeEach(async () => {
    mockPrisma = {
      roomType: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      room: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        createMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      season: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      cancellationPolicy: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      roomMaintenanceLog: {
        create: jest.fn(),
      },
      reservationRoom: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomsService,
        {
          provide: ConnectionManagerService,
          useValue: { getTenantClient: jest.fn().mockResolvedValue(mockPrisma) },
        },
        {
          provide: PricingService,
          useValue: {
            calculateQuote: jest.fn().mockResolvedValue({
              roomTypeId: 'rt-1',
              roomTypeName: 'Suite',
              checkInDate: '2026-12-10',
              checkOutDate: '2026-12-12',
              totalNights: 2,
              currency: 'PEN',
              subtotal: 300,
              igvRate: 0.18,
              igvAmount: 54,
              totalAmount: 354,
              isIgvExempt: false,
              nightlyRates: [],
            }),
          },
        },
      ],
    }).compile();

    service = module.get<RoomsService>(RoomsService);
  });

  describe('RoomType CRUD & Delete Guards', () => {
    it('creates, updates and prevents deleting RoomType with rooms or reservations (409)', async () => {
      mockPrisma.roomType.findUnique.mockResolvedValueOnce(null);
      mockPrisma.roomType.create.mockResolvedValueOnce({
        id: 'rt-1',
        code: 'DBL',
        name: 'Doble Superior',
        base_capacity: 2,
        max_capacity: 3,
        base_price: 180,
        default_amenities: ['Wi-Fi', 'TV'],
        is_active: true,
      });

      const created = await service.createRoomType(mockTenant, {
        code: 'dbl',
        name: 'Doble Superior',
        base_capacity: 2,
        max_capacity: 3,
        base_price: 180,
        default_amenities: 'Wi-Fi, TV',
      });
      expect(created.code).toBe('DBL');

      // Update RoomType
      mockPrisma.roomType.findUnique.mockResolvedValueOnce({
        id: 'rt-1',
        code: 'DBL',
        base_capacity: 2,
        max_capacity: 3,
      });
      mockPrisma.roomType.update.mockResolvedValueOnce({
        id: 'rt-1',
        code: 'DBL',
        name: 'Doble Deluxe',
        base_capacity: 2,
        max_capacity: 4,
        base_price: 220,
        default_amenities: ['Wi-Fi', 'Jacuzzi'],
        is_active: true,
        _count: { rooms: 2 },
      });

      const updated = await service.updateRoomType(mockTenant, 'rt-1', {
        name: 'Doble Deluxe',
        max_capacity: 4,
        base_price: 220,
      });
      expect(updated.base_price).toBe(220);
      expect(updated.totalRoomsCount).toBe(2);

      // Block delete when physical rooms exist -> 409
      mockPrisma.roomType.findUnique.mockResolvedValueOnce({
        id: 'rt-1',
        code: 'DBL',
        name: 'Doble Deluxe',
        _count: { rooms: 2, reservation_rooms: 0 },
      });
      await expect(service.deleteRoomType(mockTenant, 'rt-1')).rejects.toThrow(ConflictException);

      // Allow delete when 0 rooms & 0 reservations
      mockPrisma.roomType.findUnique.mockResolvedValueOnce({
        id: 'rt-empty',
        code: 'TMP',
        name: 'Temp',
        _count: { rooms: 0, reservation_rooms: 0 },
      });
      mockPrisma.roomType.delete.mockResolvedValueOnce({ id: 'rt-empty' });
      const del = await service.deleteRoomType(mockTenant, 'rt-empty');
      expect(del.deleted).toBe(true);
    });
  });

  describe('Physical Rooms & Bulk Floor Generator', () => {
    it('accepts optional status and is_active under strict ValidationPipe and returns mapped room in createRoom', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      const validated = await pipe.transform(
        {
          room_number: '001',
          floor: 0,
          room_type_id: 'rt-1',
          status: 'MAINTENANCE',
          is_active: false,
        },
        { type: 'body', metatype: CreateRoomDto },
      );

      expect(validated).toEqual(
        expect.objectContaining({
          room_number: '001',
          floor: 0,
          room_type_id: 'rt-1',
          status: 'MAINTENANCE',
          is_active: false,
        }),
      );

      mockPrisma.room.findUnique.mockResolvedValueOnce(null);
      mockPrisma.roomType.findUnique.mockResolvedValueOnce({ id: 'rt-1', name: 'Simple' });
      mockPrisma.room.create.mockResolvedValueOnce({
        id: 'r-001',
        room_number: '001',
        floor: 0,
        room_type_id: 'rt-1',
        status: 'MAINTENANCE',
        is_occupied: false,
        is_active: false,
        room_type: {
          id: 'rt-1',
          code: 'SGL',
          name: 'Simple',
          base_price: 120,
          base_capacity: 1,
          max_capacity: 2,
          default_amenities: [],
        },
      });

      const created = await service.createRoom(mockTenant, validated);
      expect(mockPrisma.room.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            room_number: '001',
            floor: 0,
            room_type_id: 'rt-1',
            status: 'MAINTENANCE',
            is_active: false,
          }),
        }),
      );
      expect(created.roomNumber).toBe('001');
      expect(created.floor).toBe(0);
      expect(created.status).toBe('MAINTENANCE');
      expect(created.isActive).toBe(false);
    });

    it('bulk-creates consecutive rooms skipping existing numbers and guards deleteRoom on occupied rooms', async () => {
      mockPrisma.roomType.findUnique.mockResolvedValueOnce({ id: 'rt-1', name: 'Simple' });
      // Existing room 102 already present -> should create 101, 103, 104, 105 (4 created, 1 skipped)
      mockPrisma.room.findMany
        .mockResolvedValueOnce([{ room_number: '102' }])
        .mockResolvedValueOnce([
          { id: 'r-101', room_number: '101', floor: 1, status: 'CLEAN', is_occupied: false, is_active: true, room_type_id: 'rt-1', room_type: { id: 'rt-1', code: 'SGL', name: 'Simple', base_price: 120, base_capacity: 1, max_capacity: 2, default_amenities: [] } },
          { id: 'r-103', room_number: '103', floor: 1, status: 'CLEAN', is_occupied: false, is_active: true, room_type_id: 'rt-1', room_type: { id: 'rt-1', code: 'SGL', name: 'Simple', base_price: 120, base_capacity: 1, max_capacity: 2, default_amenities: [] } },
          { id: 'r-104', room_number: '104', floor: 1, status: 'CLEAN', is_occupied: false, is_active: true, room_type_id: 'rt-1', room_type: { id: 'rt-1', code: 'SGL', name: 'Simple', base_price: 120, base_capacity: 1, max_capacity: 2, default_amenities: [] } },
          { id: 'r-105', room_number: '105', floor: 1, status: 'CLEAN', is_occupied: false, is_active: true, room_type_id: 'rt-1', room_type: { id: 'rt-1', code: 'SGL', name: 'Simple', base_price: 120, base_capacity: 1, max_capacity: 2, default_amenities: [] } },
        ]);
      mockPrisma.room.createMany.mockResolvedValueOnce({ count: 4 });

      const bulk = await service.bulkCreateRooms(mockTenant, {
        room_type_id: 'rt-1',
        floor: 1,
        startNumber: 101,
        count: 5,
      });

      expect(bulk.created).toBe(4);
      expect(bulk.skipped).toBe(1);
      expect(bulk.skippedNumbers).toEqual(['102']);
      expect(bulk.items).toHaveLength(4);

      // Block deleting an occupied room -> 409
      mockPrisma.room.findUnique.mockResolvedValueOnce({
        id: 'r-101',
        room_number: '101',
        is_occupied: true,
        _count: { reservation_rooms: 0 },
      });
      await expect(service.deleteRoom(mockTenant, 'r-101')).rejects.toThrow(ConflictException);
    });
  });

  describe('Seasons & Cancellation Policies CRUD', () => {
    it('manages Seasons and rejects invalid date ranges', async () => {
      await expect(
        service.createSeason(mockTenant, {
          name: 'Inválida',
          start_date: '2026-08-10',
          end_date: '2026-08-01',
          price_multiplier: 1.2,
        }),
      ).rejects.toThrow(BadRequestException);

      mockPrisma.season.create.mockResolvedValueOnce({
        id: 'sec-1',
        name: 'Fiestas Patrias',
        start_date: new Date('2026-07-25'),
        end_date: new Date('2026-07-31'),
        price_multiplier: 1.35,
        is_active: true,
      });

      const season = await service.createSeason(mockTenant, {
        name: 'Fiestas Patrias',
        start_date: '2026-07-25',
        end_date: '2026-07-31',
        price_multiplier: 1.35,
      });
      expect(season.price_multiplier).toBe(1.35);
      expect(season.start_date).toBe('2026-07-25');
    });

    it('manages Cancellation Policies and blocks deleting policies linked to reservations (409)', async () => {
      mockPrisma.cancellationPolicy.create.mockResolvedValueOnce({
        id: 'pol-1',
        name: 'No Reembolsable',
        description: '100% penalidad',
        penalty_percentage: 100,
        days_before_checkin: 7,
        is_active: true,
      });

      const policy = await service.createPolicy(mockTenant, {
        name: 'No Reembolsable',
        description: '100% penalidad',
        penalty_percentage: 100,
        days_before_checkin: 7,
      });
      expect(policy.penalty_percentage).toBe(100);

      mockPrisma.cancellationPolicy.findUnique.mockResolvedValueOnce({
        id: 'pol-1',
        name: 'No Reembolsable',
        _count: { reservations: 3 },
      });
      await expect(service.deletePolicy(mockTenant, 'pol-1')).rejects.toThrow(ConflictException);

      mockPrisma.cancellationPolicy.findUnique.mockResolvedValueOnce(null);
      await expect(service.deletePolicy(mockTenant, 'missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('Floor Next Available Room Number', () => {
    it('suggests floor*100+1 when floor is empty (floor 1 -> 101, floor 2 -> 201, floor 0 -> 1)', async () => {
      mockPrisma.room.findMany.mockResolvedValueOnce([]);
      const f1 = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 1,
        count: 10,
      });
      expect(f1.nextStartNumber).toBe(101);
      expect(f1.nextRoomNumber).toBe('101');
      expect(f1.firstGapNumber).toBeNull();
      expect(f1.previewFrom).toBe('101');
      expect(f1.previewTo).toBe('110');

      mockPrisma.room.findMany.mockResolvedValueOnce([]);
      const f2 = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 2,
        count: 10,
      });
      expect(f2.nextStartNumber).toBe(201);
      expect(f2.nextRoomNumber).toBe('201');
      expect(f2.previewFrom).toBe('201');
      expect(f2.previewTo).toBe('210');

      mockPrisma.room.findMany.mockResolvedValueOnce([]);
      const f0 = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 0,
        count: 5,
      });
      expect(f0.nextStartNumber).toBe(1);
      expect(f0.nextRoomNumber).toBe('1');
      expect(f0.previewFrom).toBe('1');
      expect(f0.previewTo).toBe('5');
    });

    it('detects populated floor continuation, deleted gap, cross-floor collision, and prefix scope', async () => {
      // Populated floor 2: 201..203 -> next is 204
      mockPrisma.room.findMany.mockResolvedValueOnce([
        { room_number: '101', floor: 1 },
        { room_number: '201', floor: 2 },
        { room_number: '202', floor: 2 },
        { room_number: '203', floor: 2 },
      ]);
      const populated = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 2,
        count: 5,
      });
      expect(populated.nextStartNumber).toBe(204);
      expect(populated.firstGapNumber).toBeNull();
      expect(populated.existingCountOnFloor).toBe(3);
      expect(populated.existingNumbersOnFloor).toEqual(['201', '202', '203']);

      // Floor 2 with gap (201, 203; 202 deleted) -> next 204, firstGapNumber 202
      mockPrisma.room.findMany.mockResolvedValueOnce([
        { room_number: '201', floor: 2 },
        { room_number: '203', floor: 2 },
      ]);
      const gapped = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 2,
        count: 3,
      });
      expect(gapped.nextStartNumber).toBe(204);
      expect(gapped.firstGapNumber).toBe(202);
      expect(gapped.firstGapRoomNumber).toBe('202');

      // Cross-floor collision: room 204 assigned to floor 1 skips 204 for floor 2 -> 205
      mockPrisma.room.findMany.mockResolvedValueOnce([
        { room_number: '201', floor: 2 },
        { room_number: '203', floor: 2 },
        { room_number: '204', floor: 1 },
        { room_number: '206', floor: 3 },
      ]);
      const crossFloor = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 2,
        count: 4,
      });
      expect(crossFloor.nextStartNumber).toBe(205);
      expect(crossFloor.firstGapNumber).toBe(202);
      expect(crossFloor.collisionsInRange).toEqual(['206']);

      // Prefix scope: 201..203 exist without prefix, but prefix="A-" on floor 2 starts at A-201
      mockPrisma.room.findMany.mockResolvedValueOnce([
        { room_number: '201', floor: 2 },
        { room_number: '202', floor: 2 },
        { room_number: '203', floor: 2 },
      ]);
      const prefixed = await service.getNextAvailableRoomNumber(mockTenant, {
        floor: 2,
        prefix: 'A-',
        count: 5,
      });
      expect(prefixed.nextStartNumber).toBe(201);
      expect(prefixed.nextRoomNumber).toBe('A-201');
      expect(prefixed.previewFrom).toBe('A-201');
      expect(prefixed.previewTo).toBe('A-205');
      expect(prefixed.existingCountOnFloor).toBe(3);
    });
  });

  describe('Available Rooms Filtering & Quote Forwarding', () => {
    it('excludes maintenance, inactive, occupied today, and overlapping reservations in getAvailableRooms', async () => {
      mockPrisma.reservationRoom.findMany.mockResolvedValueOnce([
        { room_id: 'r-202' },
      ]);
      mockPrisma.room.findMany.mockResolvedValueOnce([
        {
          id: 'r-201',
          room_number: '201',
          floor: 2,
          room_type_id: 'rt-dbl',
          status: 'CLEAN',
          is_occupied: false,
          is_active: true,
          room_type: {
            id: 'rt-dbl',
            code: 'DBL',
            name: 'Doble',
            base_price: 70,
            base_capacity: 2,
            max_capacity: 2,
            default_amenities: [],
          },
        },
      ]);

      const todayIso = new Date().toISOString().split('T')[0];
      const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

      const result = await service.getAvailableRooms(mockTenant, {
        roomTypeId: 'rt-dbl',
        checkInDate: todayIso,
        checkOutDate: tomorrow,
      });

      expect(mockPrisma.reservationRoom.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            reservation: expect.objectContaining({
              status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
            }),
          }),
        }),
      );
      expect(mockPrisma.room.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            is_active: true,
            status: { not: 'MAINTENANCE' },
            room_type_id: 'rt-dbl',
            id: { notIn: ['r-202'] },
            is_occupied: false,
          }),
          orderBy: [{ floor: 'asc' }, { room_number: 'asc' }],
        }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].room_number).toBe('201');
      expect(result[0].room_type?.code).toBe('DBL');
    });

    it('excludes is_occupied=true when dates are omitted, and allows occupied-today rooms for future non-overlapping dates', async () => {
      mockPrisma.room.findMany.mockResolvedValueOnce([]);
      await service.getAvailableRooms(mockTenant, {});
      expect(mockPrisma.room.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            is_active: true,
            status: { not: 'MAINTENANCE' },
            is_occupied: false,
          }),
        }),
      );

      mockPrisma.reservationRoom.findMany.mockResolvedValueOnce([]);
      mockPrisma.room.findMany.mockResolvedValueOnce([]);
      await service.getAvailableRooms(mockTenant, {
        checkInDate: '2027-06-10',
        checkOutDate: '2027-06-12',
      });
      const lastCallArgs = mockPrisma.room.findMany.mock.calls[mockPrisma.room.findMany.mock.calls.length - 1][0];
      expect(lastCallArgs.where.is_occupied).toBeUndefined();
    });

    it('forwards taxMode and isIgvExempt in quoteStay', async () => {
      await service.quoteStay(mockTenant, {
        roomTypeId: 'rt-1',
        checkInDate: '2026-12-10',
        checkOutDate: '2026-12-12',
        isIgvExempt: true,
        taxMode: 'EXEMPT',
      });

      const pricingMock = (service as any).pricingService;
      expect(pricingMock.calculateQuote).toHaveBeenCalledWith(
        mockTenant,
        expect.objectContaining({
          isIgvExempt: true,
          taxMode: 'EXEMPT',
        }),
      );
    });
  });
});
