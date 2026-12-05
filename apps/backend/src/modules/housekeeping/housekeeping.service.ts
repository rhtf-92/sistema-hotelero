import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ITenantContext } from '../../core/interfaces';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';

export const CLEANING_STATUSES = ['CLEAN', 'DIRTY', 'INSPECTED', 'MAINTENANCE'] as const;
export type CleaningStatus = (typeof CLEANING_STATUSES)[number];

export const MAINTENANCE_TYPES = [
  'PREVENTIVE',
  'CORRECTIVE',
  'DEEP_CLEANING',
  'PLUMBING',
  'ELECTRICAL',
  'OTHER',
] as const;
export type MaintenanceTypeValue = (typeof MAINTENANCE_TYPES)[number];

export class UpdateCleaningStatusDto {
  @ApiProperty({ example: 'room-uuid-101' })
  @IsString()
  @IsNotEmpty()
  roomId!: string;

  @ApiPropertyOptional({ enum: CLEANING_STATUSES })
  @IsOptional()
  @IsEnum(CLEANING_STATUSES)
  cleaningStatus?: CleaningStatus;

  @ApiPropertyOptional({ enum: CLEANING_STATUSES, description: 'Alias for cleaningStatus used by UI' })
  @IsOptional()
  @IsEnum(CLEANING_STATUSES)
  status?: CleaningStatus;

  @ApiPropertyOptional({ enum: MAINTENANCE_TYPES })
  @IsOptional()
  @IsEnum(MAINTENANCE_TYPES)
  maintenanceType?: MaintenanceTypeValue;

  @ApiPropertyOptional({ example: 'María López' })
  @IsOptional()
  @IsString()
  housekeeperName?: string;

  @ApiPropertyOptional({ example: 'Limpieza profunda completada' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ResolveMaintenanceDto {
  @ApiPropertyOptional({ enum: ['CLEAN', 'DIRTY', 'INSPECTED'], default: 'CLEAN' })
  @IsOptional()
  @IsEnum(['CLEAN', 'DIRTY', 'INSPECTED'])
  roomStatus?: 'CLEAN' | 'DIRTY' | 'INSPECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

@Injectable()
export class HousekeepingService {
  private readonly logger = new Logger(HousekeepingService.name);

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  private async resolveLocalTenantUserId(client: any, userId?: string): Promise<string | null> {
    if (!userId || !client?.tenantUser?.findUnique) return null;
    try {
      const exists = await client.tenantUser.findUnique({
        where: { id: userId },
        select: { id: true },
      });
      return exists ? exists.id : null;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves live housekeeping board + summary breakdown directly from PostgreSQL tenant database
   */
  async getBoard(tenant: ITenantContext) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const rawRooms = await client.room.findMany({
      include: {
        room_type: true,
        maintenance_logs: {
          orderBy: { started_at: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ floor: 'asc' }, { room_number: 'asc' }],
    });

    const summary = {
      total: rawRooms.length,
      clean: 0,
      dirty: 0,
      inspected: 0,
      maintenance: 0,
    };

    const rooms = rawRooms.map((r) => {
      const st = String(r.status || 'CLEAN').toUpperCase();
      if (st === 'CLEAN') summary.clean++;
      else if (st === 'DIRTY') summary.dirty++;
      else if (st === 'INSPECTED') summary.inspected++;
      else if (st === 'MAINTENANCE') summary.maintenance++;

      return {
        id: r.id,
        roomId: r.id,
        roomNumber: r.room_number,
        room_number: r.room_number,
        floor: r.floor,
        roomType: r.room_type.name,
        room_type: r.room_type,
        status: r.status,
        cleaningStatus: r.status,
        isOccupied: r.is_occupied,
        is_occupied: r.is_occupied,
        lastCleanedAt:
          r.updatedAt instanceof Date ? r.updatedAt.toISOString() : new Date().toISOString(),
        latestNote: r.maintenance_logs[0]?.notes || null,
        assignedTo: 'Personal de Turno',
      };
    });

    return {
      rooms,
      summary,
    };
  }

  /**
   * Lists maintenance orders (RoomMaintenanceLog) with room and reporter info
   */
  async getMaintenanceLogs(tenant: ITenantContext) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const logs = await client.roomMaintenanceLog.findMany({
      include: {
        room: { include: { room_type: true } },
        user: { select: { id: true, full_name: true, email: true, role: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 100,
    });

    return logs.map((m: any) => ({
      id: m.id,
      room_id: m.room_id,
      roomId: m.room_id,
      roomNumber: m.room?.room_number || '—',
      room: m.room,
      type: m.type,
      maintenance_type: m.type,
      notes: m.notes,
      user: m.user ?? null,
      reportedBy: m.user?.full_name || m.user?.email || 'Staff de Sede',
      started_at: m.started_at instanceof Date ? m.started_at.toISOString() : m.started_at,
      resolved_at: m.resolved_at instanceof Date ? m.resolved_at.toISOString() : m.resolved_at ?? null,
      resolvedAt: m.resolved_at instanceof Date ? m.resolved_at.toISOString() : m.resolved_at ?? null,
      created_at: m.created_at instanceof Date ? m.created_at.toISOString() : m.created_at,
      createdAt: m.created_at instanceof Date ? m.created_at.toISOString() : m.created_at,
    }));
  }

  /**
   * Marks a maintenance order as resolved and optionally restores the room to CLEAN / DIRTY / INSPECTED
   */
  async resolveMaintenance(
    tenant: ITenantContext,
    id: string,
    dto: ResolveMaintenanceDto = {},
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.roomMaintenanceLog.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!existing) {
      throw new NotFoundException(`Orden de mantenimiento [${id}] no encontrada`);
    }

    const now = new Date();
    const updatedNotes = dto.notes?.trim()
      ? `${existing.notes} · [Resuelto: ${dto.notes.trim()}]`
      : existing.notes;

    const resolved = await client.roomMaintenanceLog.update({
      where: { id },
      data: {
        resolved_at: now,
        notes: updatedNotes,
      },
    });

    const targetStatus = dto.roomStatus || (existing.room?.status === 'MAINTENANCE' ? 'CLEAN' : undefined);
    if (targetStatus && existing.room_id) {
      await client.room.update({
        where: { id: existing.room_id },
        data: { status: targetStatus },
      });
    }

    return {
      ...resolved,
      resolvedAt: now.toISOString(),
      roomStatus: targetStatus ?? existing.room?.status,
    };
  }

  /**
   * Updates room status (DIRTY -> CLEAN -> INSPECTED / MAINTENANCE)
   * Records audit in RoomMaintenanceLog when placed under maintenance or noted
   */
  async updateStatus(tenant: ITenantContext, dto: UpdateCleaningStatusDto, userId?: string) {
    const effectiveStatus = dto.cleaningStatus || dto.status;
    if (!effectiveStatus) {
      throw new BadRequestException('Debe especificar status o cleaningStatus');
    }

    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const room = await client.room.findUnique({ where: { id: dto.roomId } });
    if (!room) {
      throw new NotFoundException(`Habitación [${dto.roomId}] no encontrada`);
    }

    const updated = await client.room.update({
      where: { id: dto.roomId },
      data: { status: effectiveStatus as any },
    });

    if (effectiveStatus === 'MAINTENANCE' || dto.notes) {
      const validTenantUserId = await this.resolveLocalTenantUserId(client, userId);
      const maintType: MaintenanceTypeValue =
        dto.maintenanceType || (effectiveStatus === 'MAINTENANCE' ? 'CORRECTIVE' : 'PREVENTIVE');

      await client.roomMaintenanceLog.create({
        data: {
          room_id: dto.roomId,
          user_id: validTenantUserId,
          type: maintType as any,
          notes: dto.notes || `Estado actualizado a ${effectiveStatus}`,
          started_at: new Date(),
        },
      });
    }

    this.logger.log(
      `Room [${dto.roomId}] cleaning status updated to [${effectiveStatus}] in [${tenant.hotelCode}]`,
    );
    return updated;
  }

  async updateRoomStatus(
    tenant: ITenantContext,
    roomId: string,
    cleaningStatus: CleaningStatus,
    notes?: string,
    userId?: string,
  ) {
    return this.updateStatus(tenant, { roomId, cleaningStatus, notes }, userId);
  }
}
