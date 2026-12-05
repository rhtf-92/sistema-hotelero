import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePlatformSettingsDto {
  @ApiPropertyOptional({ example: 'Plataforma PMS' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  platformName?: string;

  @ApiPropertyOptional({ example: 'PMS' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  platformShortName?: string;

  @ApiPropertyOptional({ example: 'Consola Central' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  platformTagline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  platformDescription?: string | null;

  @ApiPropertyOptional({ description: 'Base64 PNG/JPG/WEBP data URL (<= 1.5MB), https:// URL, or null' })
  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  @ApiPropertyOptional({ description: 'Optional dark-mode logo Base64 data URL (<= 1.5MB), https:// URL, or null' })
  @IsOptional()
  @IsString()
  logoDarkUrl?: string | null;

  @ApiPropertyOptional({ description: 'Optional favicon Base64 data URL (<= 1.5MB), https:// URL, or null' })
  @IsOptional()
  @IsString()
  faviconUrl?: string | null;

  @ApiPropertyOptional({ example: '#F59E0B' })
  @IsOptional()
  @IsString()
  @Matches(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/, {
    message: 'El color primario debe ser un código hexadecimal válido (ej. #F59E0B)',
  })
  primaryColor?: string;

  @ApiPropertyOptional({ example: 'Operadora Hotelera S.A.C.' })
  @IsOptional()
  @IsString()
  companyLegalName?: string | null;

  @ApiPropertyOptional({ example: '20601234567' })
  @IsOptional()
  @IsString()
  @MaxLength(11)
  companyRuc?: string | null;

  @ApiPropertyOptional({ example: 'soporte@hotel-pms.com' })
  @IsOptional()
  @IsString()
  supportEmail?: string | null;

  @ApiPropertyOptional({ example: '+51 1 640-9000' })
  @IsOptional()
  @IsString()
  supportPhone?: string | null;

  @ApiPropertyOptional({ example: 'https://hotel-pms.com' })
  @IsOptional()
  @IsString()
  websiteUrl?: string | null;

  @ApiPropertyOptional({ example: 'Av. Javier Prado Este 1234, San Isidro, Lima' })
  @IsOptional()
  @IsString()
  address?: string | null;

  @ApiPropertyOptional({ example: '© 2026 Plataforma PMS' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  footerText?: string;

  @ApiPropertyOptional({ example: 'https://hotel-pms.com/terminos' })
  @IsOptional()
  @IsString()
  termsUrl?: string | null;

  @ApiPropertyOptional({ example: 'https://hotel-pms.com/privacidad' })
  @IsOptional()
  @IsString()
  privacyUrl?: string | null;

  @ApiPropertyOptional({ example: 'America/Lima' })
  @IsOptional()
  @IsString()
  defaultTimezone?: string;

  @ApiPropertyOptional({ example: 'PEN' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  defaultCurrency?: string;

  @ApiPropertyOptional({ example: 6, minimum: 0, maximum: 23 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(23)
  solarDayStartHour?: number;

  @ApiPropertyOptional({ example: 18, minimum: 0, maximum: 23 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(23)
  solarNightStartHour?: number;

  @ApiPropertyOptional({ example: 480, minimum: 15, maximum: 10080 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(10080)
  sessionTimeoutMinutes?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enforceStrongPasswords?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  maintenanceMode?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  maintenanceMessage?: string | null;
}

export class UploadPlatformLogoDto {
  @ApiProperty({ enum: ['light', 'dark', 'favicon'], example: 'light' })
  @IsIn(['light', 'dark', 'favicon'], {
    message: 'variant debe ser light, dark o favicon',
  })
  variant!: 'light' | 'dark' | 'favicon';

  @ApiPropertyOptional({
    nullable: true,
    description: 'Data URL base64 (image/png, image/jpeg, image/webp; <= 1.5MB), https:// URL, or null to reset',
  })
  @IsOptional()
  @IsString()
  dataUrl?: string | null;
}

export class CreateSaasPlanDto {
  @ApiProperty({ example: 'Enterprise Multi-Property' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del plan es obligatorio' })
  name!: string;

  @ApiProperty({ example: 10, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxHotels!: number;

  @ApiProperty({ example: 150, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxRoomsPerHotel!: number;

  @ApiProperty({ example: 499.0, minimum: 0 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price!: number;

  @ApiPropertyOptional({ example: ['Contenedor PostgreSQL dedicado', 'Facturación SUNAT UBL 2.1'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  features?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSaasPlanDto {
  @ApiPropertyOptional({ example: 'Enterprise Multi-Property Plus' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 20, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxHotels?: number;

  @ApiPropertyOptional({ example: 200, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxRoomsPerHotel?: number;

  @ApiPropertyOptional({ example: 599.0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiPropertyOptional({ example: ['Contenedor dedicado', 'Soporte 24/7'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  features?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
