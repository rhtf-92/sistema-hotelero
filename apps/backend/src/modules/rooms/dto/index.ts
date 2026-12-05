import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const ROOM_STATUSES = ['CLEAN', 'DIRTY', 'INSPECTED', 'MAINTENANCE'] as const;
export type RoomStatusValue = (typeof ROOM_STATUSES)[number];

export const TAX_MODES = ['GRAVADA', 'EXEMPT'] as const;
export type TaxModeValue = (typeof TAX_MODES)[number];

// ----------------------------------------------------------------------------
// Room Types (Categorías)
// ----------------------------------------------------------------------------

export class CreateRoomTypeDto {
  @ApiProperty({ example: 'SGL' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code!: string;

  @ApiProperty({ example: 'Habitación Simple Standard' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'Confortable habitación individual con escritorio y baño privado.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  base_capacity!: number;

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  max_capacity!: number;

  @ApiProperty({ example: 120.0 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  base_price!: number;

  @ApiPropertyOptional({ example: ['Wi-Fi 6', 'Smart TV 55"', 'Caja Fuerte'] })
  @IsOptional()
  default_amenities?: any;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateRoomTypeDto {
  @ApiPropertyOptional({ example: 'DBL' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code?: string;

  @ApiPropertyOptional({ example: 'Habitación Doble Superior' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  base_capacity?: number;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  max_capacity?: number;

  @ApiPropertyOptional({ example: 180.0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  base_price?: number;

  @ApiPropertyOptional({ example: ['Wi-Fi 6', 'Jacuzzi'] })
  @IsOptional()
  default_amenities?: any;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

// ----------------------------------------------------------------------------
// Physical Rooms
// ----------------------------------------------------------------------------

export class CreateRoomDto {
  @ApiProperty({ example: '101' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  room_number!: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  floor!: number;

  @ApiProperty({ example: 'rt-uuid-sgl' })
  @IsString()
  @IsNotEmpty()
  room_type_id!: string;

  @ApiPropertyOptional({ enum: ROOM_STATUSES, default: 'CLEAN' })
  @IsOptional()
  @IsEnum(ROOM_STATUSES)
  status?: RoomStatusValue;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateRoomDto {
  @ApiPropertyOptional({ example: '102' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  room_number?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  floor?: number;

  @ApiPropertyOptional({ example: 'rt-uuid-dbl' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  room_type_id?: string;

  @ApiPropertyOptional({ enum: ROOM_STATUSES })
  @IsOptional()
  @IsEnum(ROOM_STATUSES)
  status?: RoomStatusValue;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class BulkCreateRoomsDto {
  @ApiProperty({ example: 'rt-uuid-sgl' })
  @IsString()
  @IsNotEmpty()
  room_type_id!: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  floor!: number;

  @ApiPropertyOptional({ example: '', description: 'Optional prefix (e.g. "A-" -> A-101)' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  prefix?: string;

  @ApiProperty({ example: 101 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  startNumber!: number;

  @ApiProperty({ example: 10, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  count!: number;
}

export class UpdateRoomStatusDto {
  @ApiProperty({ example: 'CLEAN', enum: ROOM_STATUSES })
  @IsString()
  @IsEnum(ROOM_STATUSES)
  status!: RoomStatusValue;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  is_occupied?: boolean;

  @ApiPropertyOptional({ example: 'Limpieza profunda completada tras check-out' })
  @IsOptional()
  @IsString()
  notes?: string;
}

// ----------------------------------------------------------------------------
// Seasons (Temporadas & Tarifas Dinámicas)
// ----------------------------------------------------------------------------

export class CreateSeasonDto {
  @ApiProperty({ example: 'Temporada Alta Inti Raymi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: '2026-06-15' })
  @IsDateString()
  start_date!: string;

  @ApiProperty({ example: '2026-06-30' })
  @IsDateString()
  end_date!: string;

  @ApiProperty({ example: 1.25, minimum: 0.1, maximum: 10 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  @Max(10)
  price_multiplier!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateSeasonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: '2026-06-15' })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({ example: '2026-06-30' })
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional({ example: 1.3 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  @Max(10)
  price_multiplier?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

// ----------------------------------------------------------------------------
// Cancellation Policies
// ----------------------------------------------------------------------------

export class CreateCancellationPolicyDto {
  @ApiProperty({ example: 'Flexible 48h' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'Cancelación sin penalidad hasta 48 horas antes del check-in.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 50, minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  penalty_percentage!: number;

  @ApiProperty({ example: 2, minimum: 0, maximum: 365 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  days_before_checkin!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateCancellationPolicyDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  penalty_percentage?: number;

  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  days_before_checkin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

// ----------------------------------------------------------------------------
// Quote
// ----------------------------------------------------------------------------

export class QuoteStayRequestDto {
  @ApiProperty({ example: 'rt-uuid-sgl' })
  @IsString()
  @IsNotEmpty()
  roomTypeId!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsString()
  @IsNotEmpty()
  checkInDate!: string;

  @ApiProperty({ example: '2026-11-23' })
  @IsString()
  @IsNotEmpty()
  checkOutDate!: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsNumber()
  adultCount?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isForeigner?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isForeign?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isForeignGuest?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isIgvExempt?: boolean;

  @ApiPropertyOptional({ enum: TAX_MODES, example: 'GRAVADA' })
  @IsOptional()
  @IsEnum(TAX_MODES)
  taxMode?: TaxModeValue;
}

export class AvailableRoomsQueryDto {
  @ApiPropertyOptional({ example: 'rt-uuid-dbl' })
  @IsOptional()
  @IsString()
  roomTypeId?: string;

  @ApiPropertyOptional({ example: '2026-12-05' })
  @IsOptional()
  @IsString()
  checkInDate?: string;

  @ApiPropertyOptional({ example: '2026-12-06' })
  @IsOptional()
  @IsString()
  checkOutDate?: string;
}

export class NextRoomNumberQueryDto {
  @ApiPropertyOptional({ example: 2, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  floor?: number = 1;

  @ApiPropertyOptional({ example: 'A-' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  prefix?: string;

  @ApiPropertyOptional({ example: 10, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  count?: number = 1;
}
