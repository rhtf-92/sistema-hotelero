import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export const RESERVATION_SOURCES = [
  'DIRECT',
  'WEB',
  'BOOKING_COM',
  'AIRBNB',
  'EXPEDIA',
  'WALK_IN',
] as const;
export type ReservationSourceValue = (typeof RESERVATION_SOURCES)[number];

export const PAYMENT_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER', 'GATEWAY'] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

export class CreateBookingGuestNestedDto {
  @ApiProperty({ example: 'DNI', enum: ['DNI', 'RUC', 'PASSPORT', 'CE'] })
  @IsEnum(['DNI', 'RUC', 'PASSPORT', 'CE'])
  documentType!: 'DNI' | 'RUC' | 'PASSPORT' | 'CE';

  @ApiProperty({ example: '45678912' })
  @IsString()
  @IsNotEmpty()
  documentNumber!: string;

  @ApiPropertyOptional({ example: 'Carlos' })
  @IsOptional()
  @IsString()
  firstName?: string;

  @ApiPropertyOptional({ example: 'Rodriguez Mendoza' })
  @IsOptional()
  @IsString()
  lastName?: string;

  @ApiPropertyOptional({ example: 'Rodriguez' })
  @IsOptional()
  @IsString()
  paternalLastName?: string;

  @ApiPropertyOptional({ example: 'Mendoza' })
  @IsOptional()
  @IsString()
  maternalLastName?: string;

  @ApiPropertyOptional({ example: 'HOTELES DEL SUR S.A.C.' })
  @IsOptional()
  @IsString()
  companyName?: string;

  @ApiPropertyOptional({ example: 'Hotel Selva' })
  @IsOptional()
  @IsString()
  tradeName?: string;

  @ApiPropertyOptional({ example: 'Av. El Sol 123, Cusco' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'carlos.rodriguez@email.pe' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ example: '+51 987 654 321' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'PE' })
  @IsOptional()
  @IsString()
  nationality?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isForeignExempt?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isForeigner?: boolean;
}

export class CreateBookingDto {
  @ApiPropertyOptional({ example: 'room-uuid-101', description: 'Physical room ID (optional if roomTypeId is specified)' })
  @IsOptional()
  @IsString()
  roomId?: string;

  @ApiPropertyOptional({ example: 'rt-uuid-sgl', description: 'Room category ID (auto-assigns an available physical room if roomId omitted)' })
  @IsOptional()
  @IsString()
  roomTypeId?: string;

  @ApiPropertyOptional({ type: () => CreateBookingGuestNestedDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateBookingGuestNestedDto)
  guest?: CreateBookingGuestNestedDto;

  @ApiPropertyOptional({ example: 'Carlos' })
  @IsOptional()
  @IsString()
  firstName?: string;

  @ApiPropertyOptional({ example: 'Rodriguez Mendoza' })
  @IsOptional()
  @IsString()
  lastName?: string;

  @ApiPropertyOptional({ example: 'Rodriguez' })
  @IsOptional()
  @IsString()
  paternalLastName?: string;

  @ApiPropertyOptional({ example: 'Mendoza' })
  @IsOptional()
  @IsString()
  maternalLastName?: string;

  @ApiPropertyOptional({ example: 'HOTELES DEL SUR S.A.C.' })
  @IsOptional()
  @IsString()
  companyName?: string;

  @ApiPropertyOptional({ example: 'Hotel Selva' })
  @IsOptional()
  @IsString()
  tradeName?: string;

  @ApiPropertyOptional({ example: 'Av. El Sol 123, Cusco' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'carlos.rodriguez@email.pe' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ example: '+51 987 654 321' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'DNI', enum: ['DNI', 'RUC', 'PASSPORT', 'CE'] })
  @IsOptional()
  @IsEnum(['DNI', 'RUC', 'PASSPORT', 'CE'])
  documentType?: 'DNI' | 'RUC' | 'PASSPORT' | 'CE';

  @ApiPropertyOptional({ example: '45678912' })
  @IsOptional()
  @IsString()
  documentNumber?: string;

  @ApiPropertyOptional({ example: 'PER' })
  @IsOptional()
  @IsString()
  nationality?: string;

  @ApiPropertyOptional({ example: false, description: 'True if non-domiciled foreign guest' })
  @IsOptional()
  @IsBoolean()
  isForeigner?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isForeignExempt?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isIgvExempt?: boolean;

  @ApiPropertyOptional({ example: 'GRAVADA', enum: ['GRAVADA', 'EXEMPT'] })
  @IsOptional()
  @IsEnum(['GRAVADA', 'EXEMPT'])
  taxMode?: 'GRAVADA' | 'EXEMPT';

  @ApiProperty({ example: '2026-11-20' })
  @IsString()
  @IsNotEmpty()
  checkInDate!: string;

  @ApiProperty({ example: '2026-11-23' })
  @IsString()
  @IsNotEmpty()
  checkOutDate!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  adultCount?: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  childCount?: number;

  @ApiPropertyOptional({ example: 'WALK_IN', enum: RESERVATION_SOURCES })
  @IsOptional()
  @IsEnum(RESERVATION_SOURCES)
  source?: ReservationSourceValue;

  @ApiPropertyOptional({ example: 'CONFIRMED', enum: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] })
  @IsOptional()
  @IsEnum(['PENDING', 'CONFIRMED', 'CHECKED_IN'])
  status?: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  specialRequests?: string;

  @ApiPropertyOptional({ example: 'policy-uuid-1' })
  @IsOptional()
  @IsString()
  cancellationPolicyId?: string;

  @ApiPropertyOptional({ example: 'lock-tok-123', description: 'Atomic Redis lock token if pre-acquired' })
  @IsOptional()
  @IsString()
  lockToken?: string;

  @ApiPropertyOptional({ example: 'USD', description: 'Selected display/payment currency' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 3.75, description: 'Exchange rate applied at checkout' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  exchangeRate?: number;

  @ApiPropertyOptional({ example: 'PEN', description: 'Hotel base accounting currency' })
  @IsOptional()
  @IsString()
  baseCurrency?: string;

  @ApiPropertyOptional({ example: 375.0, description: 'Total amount in hotel base currency' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  baseAmount?: number;
}

export class ConfirmBookingDto {
  @ApiPropertyOptional({ example: 'CARD', enum: PAYMENT_METHODS })
  @IsOptional()
  @IsEnum(PAYMENT_METHODS)
  paymentMethod?: PaymentMethodValue;

  @ApiPropertyOptional({ example: 'MERCADO_PAGO', enum: ['MERCADO_PAGO', 'CULQI', 'NIUBIZ', 'NONE'] })
  @IsOptional()
  @IsEnum(['MERCADO_PAGO', 'CULQI', 'NIUBIZ', 'NONE'])
  gateway?: 'MERCADO_PAGO' | 'CULQI' | 'NIUBIZ' | 'NONE';

  @ApiPropertyOptional({ example: 'txn_mp_123456' })
  @IsOptional()
  @IsString()
  transactionId?: string;

  @ApiPropertyOptional({ example: 450.0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @ApiPropertyOptional({ example: 'USD', description: 'Payment currency code (must be enabled for hotel)' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 3.75, description: 'Optional exchange rate override from payment currency to base currency' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  exchangeRate?: number;

  @ApiPropertyOptional({ example: 'PEN', description: 'Folio base currency' })
  @IsOptional()
  @IsString()
  baseCurrency?: string;

  @ApiPropertyOptional({ example: 450.0, description: 'Equivalent amount in folio base currency' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  baseAmount?: number;
}

export class CancelBookingDto {
  @ApiPropertyOptional({ example: 'Cliente canceló por reprogramación de vuelo' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Exonerar penalidad de cancelación (solo Gerencia)',
  })
  @IsOptional()
  @IsBoolean()
  waivePenalty?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Aplicar política de cancelación asociada a la reserva',
  })
  @IsOptional()
  @IsBoolean()
  applyPolicy?: boolean;
}

export class AddFolioChargeDto {
  @ApiProperty({ example: 'MINIBAR', enum: ['ROOM', 'MINIBAR', 'RESTAURANT', 'LAUNDRY', 'SPA', 'OTHER'] })
  @IsEnum(['ROOM', 'MINIBAR', 'RESTAURANT', 'LAUNDRY', 'SPA', 'OTHER'])
  category!: 'ROOM' | 'MINIBAR' | 'RESTAURANT' | 'LAUNDRY' | 'SPA' | 'OTHER';

  @ApiProperty({ example: 'Consumo Minibar: 2x Agua Mineral San Mateo, 1x Chocolates La Ibérica' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  quantity!: number;

  @ApiProperty({ example: 45.0 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  unitPrice!: number;
}

export class RecordFolioPaymentDto {
  @ApiProperty({ example: 150.0, description: 'Payment amount (> 0)' })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: 'CASH', enum: PAYMENT_METHODS })
  @IsEnum(PAYMENT_METHODS)
  method!: PaymentMethodValue;

  @ApiPropertyOptional({ example: 'PEN', description: 'Payment currency code (defaults to folio currency)' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 3.75, description: 'Exchange rate from payment currency to folio base currency' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  exchangeRate?: number;

  @ApiPropertyOptional({ example: 'OP-998877 / Voucher POS' })
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiPropertyOptional({ example: 'cr-uuid-1', description: 'Optional cash register ID for CASH shift reconciliation' })
  @IsOptional()
  @IsString()
  cashRegisterId?: string;
}
