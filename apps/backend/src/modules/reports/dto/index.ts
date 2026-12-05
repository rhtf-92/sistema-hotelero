import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const CASH_MOVEMENT_TYPES = ['INCOME', 'EXPENSE', 'WITHDRAWAL'] as const;
export type CashMovementTypeValue = (typeof CASH_MOVEMENT_TYPES)[number];

export class CreateCashRegisterDto {
  @ApiProperty({ example: 'Caja Principal Recepción' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'CAJA-01' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateCashRegisterDto {
  @ApiPropertyOptional({ example: 'Caja Recepción Turno Noche' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: 'CAJA-02' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class OpenShiftDto {
  @ApiPropertyOptional({
    example: 'cr-uuid-1',
    description: 'Cash register ID (optional — auto-selects or auto-creates CAJA-01 if omitted)',
  })
  @IsOptional()
  @IsString()
  cashRegisterId?: string;

  @ApiPropertyOptional({ example: 500.0, description: 'Monto de apertura en efectivo' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  openingAmount?: number;

  @ApiPropertyOptional({ example: 'PEN', description: 'Moneda del monto de apertura (opcional)' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  currency?: string;

  @ApiPropertyOptional({
    example: { PEN: 200, USD: 50 },
    description: 'Saldos iniciales desglosados por divisa',
  })
  @IsOptional()
  @IsObject()
  openingBalances?: Record<string, number>;
}

export class CloseShiftDto {
  @ApiPropertyOptional({ example: 1250.0, description: 'Monto real contado en efectivo al cierre' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  closingAmount?: number;

  @ApiPropertyOptional({ example: 'Cuadre conforme al turno tarde' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({
    example: { PEN: 500, USD: 100 },
    description: 'Montos reales contados por divisa al cierre',
  })
  @IsOptional()
  @IsObject()
  countedByCurrency?: Record<string, number>;
}

export class CreateCashMovementDto {
  @ApiProperty({ example: 'EXPENSE', enum: CASH_MOVEMENT_TYPES })
  @IsIn(CASH_MOVEMENT_TYPES)
  type!: CashMovementTypeValue;

  @ApiProperty({ example: 'CAJA_CHICA', description: 'Categoría del movimiento (1..60 caracteres)' })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(60)
  category!: string;

  @ApiProperty({ example: 'Compra de botellones de agua para recepción' })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(300)
  description!: string;

  @ApiPropertyOptional({ example: 'BOL-001-0234' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;

  @ApiProperty({ example: 45.5, description: 'Monto del movimiento (> 0)' })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ example: 'PEN', description: 'Moneda del movimiento' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  currency?: string;

  @ApiPropertyOptional({ example: 3.75, description: 'Tipo de cambio manual a moneda base' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  exchangeRate?: number;
}
