import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class ConvertCurrencyDto {
  @ApiProperty({ example: 100, description: 'Amount in source currency' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiProperty({ example: 'USD', description: 'Source ISO 4217 currency code' })
  @IsString()
  @IsNotEmpty()
  fromCurrency!: string;

  @ApiProperty({ example: 'PEN', description: 'Target ISO 4217 currency code' })
  @IsString()
  @IsNotEmpty()
  toCurrency!: string;

  @ApiPropertyOptional({
    example: 'hotel-uuid-or-code',
    description: 'Optional hotel ID or code to apply hotel-specific exchange rates',
  })
  @IsOptional()
  @IsString()
  hotelId?: string;
}

export class UpdateCurrencyDto {
  @ApiPropertyOptional({ example: 3.78, description: 'Exchange rate to PEN (1 unit = X PEN)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  exchangeRateToPen?: number;

  @ApiPropertyOptional({ description: 'Snake-case alias for exchangeRateToPen' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  exchange_rate_to_pen?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Snake-case alias for isActive' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ example: 'Dólar Estadounidense' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: '$' })
  @IsOptional()
  @IsString()
  symbol?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  decimalPlaces?: number;
}
