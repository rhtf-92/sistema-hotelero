import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export class UpdateHotelCurrenciesDto {
  @ApiPropertyOptional({
    example: 'PEN',
    description: 'Base accounting currency code for the hotel (auto-added if not in supportedCurrencies)',
  })
  @IsOptional()
  @IsString()
  defaultCurrency?: string;

  @ApiProperty({
    type: [String],
    example: ['PEN', 'USD', 'EUR'],
    description: 'Enabled ISO 4217 currency codes for this hotel (at least 1 required)',
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'Debe habilitar al menos una moneda operativa' })
  @IsString({ each: true })
  supportedCurrencies!: string[];

  @ApiPropertyOptional({
    example: { USD: 3.75, EUR: 4.05 },
    description: 'Optional custom exchange rates from each secondary currency to defaultCurrency',
  })
  @IsOptional()
  @IsObject()
  exchangeRates?: Record<string, number>;

  @ApiPropertyOptional({
    example: { USD: true, EUR: false },
    description: 'Whether each secondary currency auto-syncs with official SUNAT/Open ER API rates (default true)',
  })
  @IsOptional()
  @IsObject()
  useOfficialRates?: Record<string, boolean>;
}
