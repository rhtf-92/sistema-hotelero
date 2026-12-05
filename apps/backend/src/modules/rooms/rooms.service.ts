import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ITenantContext } from '../../core/interfaces';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { PricingService, StayQuoteResponse } from './pricing.service';
import {
  AvailableRoomsQueryDto,
  BulkCreateRoomsDto,
  CreateCancellationPolicyDto,
  CreateRoomDto,
  CreateRoomTypeDto,
  CreateSeasonDto,
  NextRoomNumberQueryDto,
  QuoteStayRequestDto,
  UpdateCancellationPolicyDto,
  UpdateRoomDto,
  UpdateRoomStatusDto,
  UpdateRoomTypeDto,
  UpdateSeasonDto,
} from './dto';

export interface RoomFilter {
  status?: string;
  roomTypeId?: string;
  floor?: number;
  isOccupied?: boolean;
}

@Injectable()
export class RoomsService {
  private readonly logger = new Logger(RoomsService.name);

  constructor(
    private readonly connectionManager: ConnectionManagerService,
    private readonly pricingService: PricingService,
  ) {}

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------

  private normalizeAmenities(raw: unknown): string[] {
    if (Array.isArray(raw)) {
      return Array.from(
        new Set(
          raw
            .filter((a): a is string => typeof a === 'string')
            .map((a) => a.trim())
            .filter(Boolean),
        ),
      );
    }
    if (typeof raw === 'string') {
      return Array.from(
        new Set(
          raw
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        ),
      );
    }
    return [];
  }

  private parseDateOrThrow(value: string, field: string): Date {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Fecha inválida para '${field}': ${value}`);
    }
    return parsed;
  }

  private mapRoomType(rt: any) {
    const amenities = Array.isArray(rt.default_amenities) ? rt.default_amenities : [];
    const totalRoomsCount = Number(rt._count?.rooms ?? 0);
    return {
      id: rt.id,
      code: rt.code,
      name: rt.name,
      description: rt.description ?? null,
      baseCapacity: rt.base_capacity,
      base_capacity: rt.base_capacity,
      maxCapacity: rt.max_capacity,
      max_capacity: rt.max_capacity,
      basePrice: Number(rt.base_price),
      base_price: Number(rt.base_price),
      amenities,
      default_amenities: amenities,
      totalRoomsCount,
      _count: { rooms: totalRoomsCount },
      isActive: rt.is_active !== false,
      is_active: rt.is_active !== false,
      createdAt: rt.createdAt instanceof Date ? rt.createdAt.toISOString() : rt.createdAt ?? null,
      updatedAt: rt.updatedAt instanceof Date ? rt.updatedAt.toISOString() : rt.updatedAt ?? null,
    };
  }

  private mapRoom(r: any) {
    const mappedType = r.room_type
      ? {
          id: r.room_type.id,
          code: r.room_type.code,
          name: r.room_type.name,
          basePrice: Number(r.room_type.base_price),
          base_price: Number(r.room_type.base_price),
          baseCapacity: r.room_type.base_capacity,
          base_capacity: r.room_type.base_capacity,
          maxCapacity: r.room_type.max_capacity,
          max_capacity: r.room_type.max_capacity,
          amenities: r.room_type.default_amenities,
          default_amenities: r.room_type.default_amenities,
        }
      : null;

    return {
      id: r.id,
      number: r.room_number,
      roomNumber: r.room_number,
      room_number: r.room_number,
      floor: r.floor,
      status: r.status,
      cleaningStatus: r.status,
      isOccupied: Boolean(r.is_occupied),
      is_occupied: Boolean(r.is_occupied),
      isActive: r.is_active !== false,
      is_active: r.is_active !== false,
      roomTypeId: r.room_type_id,
      room_type_id: r.room_type_id,
      roomType: mappedType,
      room_type: mappedType,
      pricePerNight: r.room_type ? Number(r.room_type.base_price) : 0,
    };
  }

  private mapSeason(s: any) {
    const startIso =
      s.start_date instanceof Date ? s.start_date.toISOString().split('T')[0] : s.start_date;
    const endIso =
      s.end_date instanceof Date ? s.end_date.toISOString().split('T')[0] : s.end_date;
    return {
      id: s.id,
      name: s.name,
      startDate: startIso,
      start_date: startIso,
      endDate: endIso,
      end_date: endIso,
      priceMultiplier: Number(s.price_multiplier),
      price_multiplier: Number(s.price_multiplier),
      isActive: s.is_active !== false,
      is_active: s.is_active !== false,
      createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : s.createdAt ?? null,
    };
  }

  private mapPolicy(p: any) {
    const reservationsCount = Number(p._count?.reservations ?? 0);
    return {
      id: p.id,
      name: p.name,
      description: p.description ?? null,
      penaltyPercentage: Number(p.penalty_percentage),
      penalty_percentage: Number(p.penalty_percentage),
      daysBeforeCheckin: p.days_before_checkin,
      days_before_checkin: p.days_before_checkin,
      isActive: p.is_active !== false,
      is_active: p.is_active !== false,
      reservationsCount,
      _count: { reservations: reservationsCount },
      createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt ?? null,
    };
  }

  // --------------------------------------------------------------------------
  // Physical Rooms
  // --------------------------------------------------------------------------

  /**
   * Retrieves all physical rooms with their RoomType from the tenant's isolated database
   */
  async getRooms(tenant: ITenantContext, filters?: RoomFilter) {
    this.logger.log(`Fetching rooms from PostgreSQL for tenant [${tenant.hotelCode}]`);
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const whereClause: any = {};
    if (filters?.status) whereClause.status = filters.status;
    if (filters?.roomTypeId) whereClause.room_type_id = filters.roomTypeId;
    if (
      filters?.floor !== undefined &&
      filters?.floor !== null &&
      String(filters.floor).trim() !== '' &&
      !isNaN(Number(filters.floor))
    ) {
      whereClause.floor = Number(filters.floor);
    }
    if (filters?.isOccupied !== undefined && filters?.isOccupied !== null && String(filters.isOccupied).trim() !== '') {
      whereClause.is_occupied = filters.isOccupied === true || String(filters.isOccupied) === 'true';
    }

    const rooms = await client.room.findMany({
      where: whereClause,
      include: {
        room_type: true,
      },
      orderBy: [{ floor: 'asc' }, { room_number: 'asc' }],
    });

    return rooms.map((r) => this.mapRoom(r));
  }

  /**
   * Retrieves available physical rooms (active, not in maintenance, not overlapping or occupied)
   */
  async getAvailableRooms(tenant: ITenantContext, query: AvailableRoomsQueryDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const whereClause: any = {
      is_active: true,
      status: { not: 'MAINTENANCE' },
    };

    const roomTypeId = query.roomTypeId?.trim();
    if (roomTypeId) {
      whereClause.room_type_id = roomTypeId;
    }

    const rawStart = query.checkInDate?.trim();
    const rawEnd = query.checkOutDate?.trim();
    const startDate = rawStart ? new Date(rawStart) : null;
    const endDate = rawEnd ? new Date(rawEnd) : null;
    const hasValidDates = Boolean(
      startDate &&
        endDate &&
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime()) &&
        startDate < endDate,
    );

    if (hasValidDates && startDate && endDate) {
      const overlapping: Array<{ room_id: string | null }> =
        await client.reservationRoom.findMany({
          where: {
            room_id: { not: null },
            reservation: {
              status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
              check_in_date: { lt: endDate },
              check_out_date: { gt: startDate },
            },
          },
          select: { room_id: true },
        });

      const excludedIds = Array.from(
        new Set(overlapping.map((rr) => rr.room_id).filter((id): id is string => Boolean(id))),
      );
      if (excludedIds.length > 0) {
        whereClause.id = { notIn: excludedIds };
      }

      const now = new Date();
      const todayUtcEnd = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999),
      );
      if (startDate <= todayUtcEnd) {
        whereClause.is_occupied = false;
      }
    } else {
      whereClause.is_occupied = false;
    }

    const rooms = await client.room.findMany({
      where: whereClause,
      include: {
        room_type: true,
      },
      orderBy: [{ floor: 'asc' }, { room_number: 'asc' }],
    });

    return rooms.map((r: any) => this.mapRoom(r));
  }

  /**
   * Creates a new physical room in the tenant database
   */
  async createRoom(tenant: ITenantContext, dto: CreateRoomDto) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const roomNumber = dto.room_number.trim();

    const existing = await client.room.findUnique({
      where: { room_number: roomNumber },
    });
    if (existing) {
      throw new ConflictException(`La habitación N° [${roomNumber}] ya existe en esta sede`);
    }

    const roomType = await client.roomType.findUnique({
      where: { id: dto.room_type_id },
    });
    if (!roomType) {
      throw new NotFoundException(`Categoría de habitación [${dto.room_type_id}] no encontrada`);
    }

    const created = await client.room.create({
      data: {
        room_number: roomNumber,
        floor: Number(dto.floor),
        room_type_id: dto.room_type_id,
        status: dto.status ?? 'CLEAN',
        is_occupied: false,
        is_active: dto.is_active ?? true,
      },
      include: {
        room_type: true,
      },
    });

    return this.mapRoom(created);
  }

  /**
   * Creates consecutive rooms on a floor in a single batch (e.g. 101..110), skipping existing numbers
   */
  async bulkCreateRooms(tenant: ITenantContext, dto: BulkCreateRoomsDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const count = Number(dto.count);
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      throw new BadRequestException('La cantidad de habitaciones debe estar entre 1 y 100');
    }

    const roomType = await client.roomType.findUnique({ where: { id: dto.room_type_id } });
    if (!roomType) {
      throw new NotFoundException(`Categoría de habitación [${dto.room_type_id}] no encontrada`);
    }

    const prefix = (dto.prefix || '').trim();
    const start = Number(dto.startNumber);
    const candidates = Array.from({ length: count }, (_, i) => `${prefix}${start + i}`);

    const existingRows: Array<{ room_number: string }> = await client.room.findMany({
      where: { room_number: { in: candidates } },
      select: { room_number: true },
    });
    const existingSet = new Set(existingRows.map((r) => r.room_number));

    const toCreate = candidates.filter((num) => !existingSet.has(num));
    const skipped = candidates.filter((num) => existingSet.has(num));

    if (toCreate.length > 0) {
      await client.room.createMany({
        data: toCreate.map((num) => ({
          room_number: num,
          floor: Number(dto.floor),
          room_type_id: dto.room_type_id,
          status: 'CLEAN',
          is_occupied: false,
          is_active: true,
        })),
        skipDuplicates: true,
      });
    }

    const items =
      toCreate.length > 0
        ? await client.room.findMany({
            where: { room_number: { in: toCreate } },
            include: { room_type: true },
            orderBy: { room_number: 'asc' },
          })
        : [];

    this.logger.log(
      `Bulk-created ${toCreate.length} room(s) on floor ${dto.floor} (${skipped.length} skipped) in [${tenant.hotelCode}]`,
    );

    return {
      created: toCreate.length,
      skipped: skipped.length,
      skippedNumbers: skipped,
      items: items.map((r: any) => this.mapRoom(r)),
    };
  }

  /**
   * Computes the next collision-free room number (and available floor gaps)
   * for a target floor and optional prefix from the tenant's isolated DB.
   */
  async getNextAvailableRoomNumber(
    tenant: ITenantContext,
    query: NextRoomNumberQueryDto,
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const floor =
      Number.isInteger(query.floor) && (query.floor as number) >= 0
        ? (query.floor as number)
        : 1;
    const prefix = (query.prefix ?? '').trim();
    const count =
      Number.isInteger(query.count) && (query.count as number) >= 1
        ? Math.min(query.count as number, 100)
        : 1;
    const baseStart = floor > 0 ? floor * 100 + 1 : 1;

    const allRooms: Array<{ room_number: string; floor: number }> =
      await client.room.findMany({
        select: { room_number: true, floor: true },
      });

    const allUsedWithPrefix = new Set<number>();
    const existingOnFloorNums: number[] = [];
    const existingNumbersOnFloor: string[] = [];

    for (const room of allRooms) {
      if (room.floor === floor) {
        existingNumbersOnFloor.push(room.room_number);
      }
      if (!room.room_number.startsWith(prefix)) continue;
      const suffix = room.room_number.slice(prefix.length);
      if (!/^\d+$/.test(suffix)) continue;
      const parsed = Number(suffix);
      if (!Number.isSafeInteger(parsed) || parsed < 0) continue;

      allUsedWithPrefix.add(parsed);
      if (room.floor === floor) {
        existingOnFloorNums.push(parsed);
      }
    }

    let nextStartNumber =
      existingOnFloorNums.length > 0
        ? Math.max(baseStart, Math.max(...existingOnFloorNums) + 1)
        : baseStart;

    while (allUsedWithPrefix.has(nextStartNumber)) {
      nextStartNumber += 1;
    }

    let gapCandidate = baseStart;
    while (allUsedWithPrefix.has(gapCandidate)) {
      gapCandidate += 1;
    }
    const firstGapNumber = gapCandidate !== nextStartNumber ? gapCandidate : null;

    const collisionsInRange: string[] = [];
    for (let i = 0; i < count; i++) {
      const candidate = nextStartNumber + i;
      if (allUsedWithPrefix.has(candidate)) {
        collisionsInRange.push(`${prefix}${candidate}`);
      }
    }

    existingNumbersOnFloor.sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );

    return {
      floor,
      prefix,
      baseStart,
      nextStartNumber,
      nextRoomNumber: `${prefix}${nextStartNumber}`,
      firstGapNumber,
      firstGapRoomNumber:
        firstGapNumber !== null ? `${prefix}${firstGapNumber}` : null,
      existingCountOnFloor: existingNumbersOnFloor.length,
      existingNumbersOnFloor,
      previewFrom: `${prefix}${nextStartNumber}`,
      previewTo: `${prefix}${nextStartNumber + count - 1}`,
      collisionsInRange,
    };
  }

  /**
   * Updates a physical room (number, floor, category, status, active flag)
   */
  async updateRoom(tenant: ITenantContext, id: string, dto: UpdateRoomDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const existing = await client.room.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Habitación [${id}] no encontrada`);
    }

    const data: any = {};

    if (dto.room_number !== undefined) {
      const nextNumber = dto.room_number.trim();
      if (nextNumber !== existing.room_number) {
        const conflict = await client.room.findUnique({ where: { room_number: nextNumber } });
        if (conflict) {
          throw new ConflictException(`La habitación N° [${nextNumber}] ya existe en esta sede`);
        }
        data.room_number = nextNumber;
      }
    }

    if (dto.room_type_id !== undefined && dto.room_type_id !== existing.room_type_id) {
      const roomType = await client.roomType.findUnique({ where: { id: dto.room_type_id } });
      if (!roomType) {
        throw new NotFoundException(`Categoría de habitación [${dto.room_type_id}] no encontrada`);
      }
      data.room_type_id = dto.room_type_id;
    }

    if (dto.floor !== undefined) data.floor = Number(dto.floor);
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.is_active !== undefined) {
      if (dto.is_active === false && existing.is_occupied) {
        throw new ConflictException('No se puede desactivar una habitación actualmente ocupada');
      }
      data.is_active = dto.is_active;
    }

    const updated = await client.room.update({
      where: { id },
      data,
      include: { room_type: true },
    });

    return this.mapRoom(updated);
  }

  /**
   * Deletes a physical room (409 if occupied or linked to any reservation)
   */
  async deleteRoom(tenant: ITenantContext, id: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const existing = await client.room.findUnique({
      where: { id },
      include: { _count: { select: { reservation_rooms: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Habitación [${id}] no encontrada`);
    }

    if (existing.is_occupied) {
      throw new ConflictException(
        `No se puede eliminar la habitación ${existing.room_number}: actualmente se encuentra ocupada`,
      );
    }

    const reservationsCount = Number(existing._count?.reservation_rooms ?? 0);
    if (reservationsCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la habitación ${existing.room_number}: tiene ${reservationsCount} reserva(s) asociada(s). Desactívela en su lugar.`,
      );
    }

    await client.room.delete({ where: { id } });
    this.logger.log(`Deleted room [${existing.room_number}] in [${tenant.hotelCode}]`);
    return { deleted: true, id, roomNumber: existing.room_number };
  }

  /**
   * Updates room cleaning status or occupancy
   */
  async updateRoomStatus(
    tenant: ITenantContext,
    roomId: string,
    dto: UpdateRoomStatusDto,
    userId?: string,
  ) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const room = await client.room.findUnique({ where: { id: roomId } });
    if (!room) {
      throw new NotFoundException(`Room [${roomId}] not found`);
    }

    const updateData: any = {
      status: dto.status,
    };
    if (dto.is_occupied !== undefined) {
      updateData.is_occupied = dto.is_occupied;
    }

    const updated = await client.room.update({
      where: { id: roomId },
      data: updateData,
    });

    // If placed under maintenance, log entry into RoomMaintenanceLog
    if (dto.status === 'MAINTENANCE') {
      let validTenantUserId: string | null = null;
      if (userId && (client as any).tenantUser?.findUnique) {
        try {
          const exists = await (client as any).tenantUser.findUnique({
            where: { id: userId },
            select: { id: true },
          });
          if (exists) validTenantUserId = exists.id;
        } catch {}
      }
      await client.roomMaintenanceLog.create({
        data: {
          room_id: roomId,
          user_id: validTenantUserId,
          type: 'CORRECTIVE',
          notes: dto.notes || 'Puesta en mantenimiento por Front Desk / Ama de Llaves',
          started_at: new Date(),
        },
      });
    }

    return updated;
  }

  /**
   * Returns a specific room by ID
   */
  async getRoomById(tenant: ITenantContext, id: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const room = await client.room.findUnique({
      where: { id },
      include: { room_type: true },
    });
    if (!room) {
      throw new NotFoundException(`Room [${id}] not found`);
    }
    return room;
  }

  // --------------------------------------------------------------------------
  // Room Types (Categorías)
  // --------------------------------------------------------------------------

  /**
   * Retrieves Room Types configured for the hotel property (active only by default)
   */
  async getRoomTypes(tenant: ITenantContext, includeInactive = false) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const roomTypes = await client.roomType.findMany({
      where: includeInactive ? {} : { is_active: true },
      include: {
        _count: {
          select: { rooms: true },
        },
      },
      orderBy: { base_price: 'asc' },
    });

    return roomTypes.map((rt) => this.mapRoomType(rt));
  }

  /**
   * Creates a new Room Type in the tenant database
   */
  async createRoomType(tenant: ITenantContext, dto: CreateRoomTypeDto) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const code = dto.code.trim().toUpperCase();

    if (Number(dto.max_capacity) < Number(dto.base_capacity)) {
      throw new BadRequestException('La capacidad máxima no puede ser menor que la capacidad base');
    }

    const existing = await client.roomType.findUnique({
      where: { code },
    });
    if (existing) {
      throw new ConflictException(`Ya existe una categoría con el código [${code}]`);
    }

    const created = await client.roomType.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        base_capacity: Number(dto.base_capacity),
        max_capacity: Number(dto.max_capacity),
        base_price: Number(dto.base_price),
        default_amenities: this.normalizeAmenities(dto.default_amenities),
        is_active: dto.is_active ?? true,
      },
    });

    return created;
  }

  /**
   * Updates a Room Type (code, name, description, capacities, base price, amenities, active flag)
   */
  async updateRoomType(tenant: ITenantContext, id: string, dto: UpdateRoomTypeDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const existing = await client.roomType.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Categoría de habitación [${id}] no encontrada`);
    }

    const data: any = {};

    if (dto.code !== undefined) {
      const nextCode = dto.code.trim().toUpperCase();
      if (nextCode !== existing.code) {
        const conflict = await client.roomType.findUnique({ where: { code: nextCode } });
        if (conflict) {
          throw new ConflictException(`Ya existe una categoría con el código [${nextCode}]`);
        }
        data.code = nextCode;
      }
    }

    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description?.trim() || null;
    if (dto.base_capacity !== undefined) data.base_capacity = Number(dto.base_capacity);
    if (dto.max_capacity !== undefined) data.max_capacity = Number(dto.max_capacity);
    if (dto.base_price !== undefined) data.base_price = Number(dto.base_price);
    if (dto.default_amenities !== undefined) {
      data.default_amenities = this.normalizeAmenities(dto.default_amenities);
    }
    if (dto.is_active !== undefined) data.is_active = dto.is_active;

    const nextBase = data.base_capacity ?? existing.base_capacity;
    const nextMax = data.max_capacity ?? existing.max_capacity;
    if (Number(nextMax) < Number(nextBase)) {
      throw new BadRequestException('La capacidad máxima no puede ser menor que la capacidad base');
    }

    const updated = await client.roomType.update({
      where: { id },
      data,
      include: { _count: { select: { rooms: true } } },
    });

    return this.mapRoomType(updated);
  }

  /**
   * Deletes a Room Type (409 if it has physical rooms or reservations)
   */
  async deleteRoomType(tenant: ITenantContext, id: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const existing = await client.roomType.findUnique({
      where: { id },
      include: { _count: { select: { rooms: true, reservation_rooms: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Categoría de habitación [${id}] no encontrada`);
    }

    const roomsCount = Number(existing._count?.rooms ?? 0);
    if (roomsCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la categoría '${existing.name}': tiene ${roomsCount} habitación(es) física(s) asociada(s)`,
      );
    }

    const reservationsCount = Number(existing._count?.reservation_rooms ?? 0);
    if (reservationsCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la categoría '${existing.name}': tiene ${reservationsCount} reserva(s) asociada(s). Desactívela en su lugar.`,
      );
    }

    await client.roomType.delete({ where: { id } });
    this.logger.log(`Deleted room type [${existing.code}] in [${tenant.hotelCode}]`);
    return { deleted: true, id, code: existing.code };
  }

  // --------------------------------------------------------------------------
  // Seasons (Temporadas)
  // --------------------------------------------------------------------------

  async getSeasons(tenant: ITenantContext) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const seasons = await client.season.findMany({ orderBy: { start_date: 'asc' } });
    return seasons.map((s: any) => this.mapSeason(s));
  }

  async createSeason(tenant: ITenantContext, dto: CreateSeasonDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const start = this.parseDateOrThrow(dto.start_date, 'start_date');
    const end = this.parseDateOrThrow(dto.end_date, 'end_date');
    if (end < start) {
      throw new BadRequestException('La fecha de fin de temporada debe ser posterior o igual a la fecha de inicio');
    }

    const created = await client.season.create({
      data: {
        name: dto.name.trim(),
        start_date: start,
        end_date: end,
        price_multiplier: Number(dto.price_multiplier),
        is_active: dto.is_active ?? true,
      },
    });
    return this.mapSeason(created);
  }

  async updateSeason(tenant: ITenantContext, id: string, dto: UpdateSeasonDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.season.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Temporada [${id}] no encontrada`);
    }

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.start_date !== undefined) data.start_date = this.parseDateOrThrow(dto.start_date, 'start_date');
    if (dto.end_date !== undefined) data.end_date = this.parseDateOrThrow(dto.end_date, 'end_date');
    if (dto.price_multiplier !== undefined) data.price_multiplier = Number(dto.price_multiplier);
    if (dto.is_active !== undefined) data.is_active = dto.is_active;

    const nextStart: Date = data.start_date ?? existing.start_date;
    const nextEnd: Date = data.end_date ?? existing.end_date;
    if (new Date(nextEnd) < new Date(nextStart)) {
      throw new BadRequestException('La fecha de fin de temporada debe ser posterior o igual a la fecha de inicio');
    }

    const updated = await client.season.update({ where: { id }, data });
    return this.mapSeason(updated);
  }

  async deleteSeason(tenant: ITenantContext, id: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.season.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Temporada [${id}] no encontrada`);
    }
    // DynamicRate.season_id is onDelete: SetNull, so deleting a season is always safe
    await client.season.delete({ where: { id } });
    return { deleted: true, id, name: existing.name };
  }

  // --------------------------------------------------------------------------
  // Cancellation Policies
  // --------------------------------------------------------------------------

  async getPolicies(tenant: ITenantContext) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const policies = await client.cancellationPolicy.findMany({
      include: { _count: { select: { reservations: true } } },
      orderBy: { days_before_checkin: 'desc' },
    });
    return policies.map((p: any) => this.mapPolicy(p));
  }

  async createPolicy(tenant: ITenantContext, dto: CreateCancellationPolicyDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const created = await client.cancellationPolicy.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        penalty_percentage: Number(dto.penalty_percentage),
        days_before_checkin: Number(dto.days_before_checkin),
        is_active: dto.is_active ?? true,
      },
    });
    return this.mapPolicy(created);
  }

  async updatePolicy(tenant: ITenantContext, id: string, dto: UpdateCancellationPolicyDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.cancellationPolicy.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Política de cancelación [${id}] no encontrada`);
    }

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description?.trim() || null;
    if (dto.penalty_percentage !== undefined) data.penalty_percentage = Number(dto.penalty_percentage);
    if (dto.days_before_checkin !== undefined) data.days_before_checkin = Number(dto.days_before_checkin);
    if (dto.is_active !== undefined) data.is_active = dto.is_active;

    const updated = await client.cancellationPolicy.update({
      where: { id },
      data,
      include: { _count: { select: { reservations: true } } },
    });
    return this.mapPolicy(updated);
  }

  async deletePolicy(tenant: ITenantContext, id: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.cancellationPolicy.findUnique({
      where: { id },
      include: { _count: { select: { reservations: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Política de cancelación [${id}] no encontrada`);
    }

    const reservationsCount = Number(existing._count?.reservations ?? 0);
    if (reservationsCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la política '${existing.name}': tiene ${reservationsCount} reserva(s) asociada(s). Desactívela en su lugar.`,
      );
    }

    await client.cancellationPolicy.delete({ where: { id } });
    return { deleted: true, id, name: existing.name };
  }

  // --------------------------------------------------------------------------
  // Quote
  // --------------------------------------------------------------------------

  /**
   * Calculates dynamic pricing quote for a stay
   */
  async quoteStay(tenant: ITenantContext, dto: QuoteStayRequestDto): Promise<StayQuoteResponse> {
    const quote = await this.pricingService.calculateQuote(tenant, {
      ...dto,
      isForeigner: Boolean(dto.isForeigner ?? dto.isForeign ?? dto.isForeignGuest),
      isIgvExempt: dto.isIgvExempt,
      taxMode: dto.taxMode,
    });
    return {
      ...quote,
      // Provide convenient aliases used by CreateReservationModal & public booking UI
      igv: quote.igvAmount,
      total: quote.totalAmount,
    } as any;
  }
}
