import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export enum CompanyRoleDto {
  COMPANY_SUPERADMIN = 'COMPANY_SUPERADMIN',
  COMPANY_ADMIN = 'COMPANY_ADMIN',
}

export class CreateCompanyAdminDto {
  @ApiProperty({ example: 'superadmin@empresa.pe' })
  @IsEmail({}, { message: 'Debe ingresar un correo electrónico válido' })
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'Empresa2026!' })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  password!: string;

  @ApiProperty({ example: 'Carlos Ramírez' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es obligatorio' })
  fullName!: string;

  @ApiPropertyOptional({ example: '+51 987654321' })
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional({ enum: CompanyRoleDto, default: CompanyRoleDto.COMPANY_SUPERADMIN })
  @IsOptional()
  @IsEnum(CompanyRoleDto)
  role?: CompanyRoleDto;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCompanyAdminDto {
  @ApiPropertyOptional({ example: 'Carlos Ramírez' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ example: 'superadmin@empresa.pe' })
  @IsOptional()
  @IsEmail({}, { message: 'Debe ingresar un correo electrónico válido' })
  email?: string;

  @ApiPropertyOptional({ example: '+51 987654321' })
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional({ enum: CompanyRoleDto })
  @IsOptional()
  @IsEnum(CompanyRoleDto)
  role?: CompanyRoleDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: 'NuevaClave2026!' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La nueva contraseña debe tener al menos 8 caracteres' })
  newPassword?: string;
}

export class CreateCompanyDto {
  @ApiProperty({ example: 'Corporación Hotelera Andina S.A.C.' })
  @IsString()
  @IsNotEmpty({ message: 'La razón social es obligatoria' })
  razonSocial!: string;

  @ApiPropertyOptional({ example: 'Andina Hotels' })
  @IsOptional()
  @IsString()
  tradeName?: string | null;

  @ApiPropertyOptional({ example: 'Corporación Hotelera Andina S.A.C.' })
  @IsOptional()
  @IsString()
  legalName?: string;

  @ApiProperty({ example: '20601234567' })
  @IsString()
  @Length(11, 11, { message: 'El RUC debe tener exactamente 11 dígitos' })
  ruc!: string;

  @ApiPropertyOptional({ example: 'Perú', default: 'Perú' })
  @IsOptional()
  @IsString()
  country?: string | null;

  @ApiPropertyOptional({ example: 'San Martín' })
  @IsOptional()
  @IsString()
  department?: string | null;

  @ApiPropertyOptional({ example: 'San Martín' })
  @IsOptional()
  @IsString()
  province?: string | null;

  @ApiPropertyOptional({ example: 'Tarapoto' })
  @IsOptional()
  @IsString()
  district?: string | null;

  @ApiPropertyOptional({ example: 'Av. El Sol 450' })
  @IsOptional()
  @IsString()
  address?: string | null;

  @ApiPropertyOptional({ example: '22201' })
  @IsOptional()
  @IsString()
  postalCode?: string | null;

  @ApiPropertyOptional({ example: '+51 84 223456' })
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional({ example: 'gerencia@holding.pe' })
  @IsOptional()
  @IsString()
  email?: string | null;

  @ApiPropertyOptional({ example: 'https://holding.pe' })
  @IsOptional()
  @IsString()
  website?: string | null;

  @ApiPropertyOptional({ example: 'Carlos Mendoza' })
  @IsOptional()
  @IsString()
  contactName?: string | null;

  @ApiPropertyOptional({ example: '+51 987654321' })
  @IsOptional()
  @IsString()
  contactPhone?: string | null;

  @ApiPropertyOptional({ example: '250101' })
  @IsOptional()
  @IsString()
  ubigeo?: string | null;

  @ApiPropertyOptional({ example: 'ACTIVO' })
  @IsOptional()
  @IsString()
  sunatStatus?: string | null;

  @ApiPropertyOptional({ example: 'HABIDO' })
  @IsOptional()
  @IsString()
  sunatCondition?: string | null;

  @ApiPropertyOptional({ example: -8.3791 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: -74.5539 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sunatVerifiedAt?: string | null;

  @ApiPropertyOptional({ example: 'superadmin@empresa.pe', description: 'Optional initial COMPANY_SUPERADMIN email' })
  @IsOptional()
  @IsString()
  companyAdminEmail?: string | null;

  @ApiPropertyOptional({ example: 'Empresa2026!', description: 'Optional initial COMPANY_SUPERADMIN password (min 8 chars)' })
  @IsOptional()
  @IsString()
  companyAdminPassword?: string | null;

  @ApiPropertyOptional({ example: 'Carlos Ramírez', description: 'Optional initial COMPANY_SUPERADMIN full name' })
  @IsOptional()
  @IsString()
  companyAdminName?: string | null;

  @ApiPropertyOptional({ example: '+51 987654321', description: 'Optional initial COMPANY_SUPERADMIN phone' })
  @IsOptional()
  @IsString()
  companyAdminPhone?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCompanyDto {
  @ApiPropertyOptional({ example: 'Corporación Hotelera Andina S.A.C.' })
  @IsOptional()
  @IsString()
  razonSocial?: string;

  @ApiPropertyOptional({ example: 'Andina Hotels' })
  @IsOptional()
  @IsString()
  tradeName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  legalName?: string;

  @ApiPropertyOptional({ example: '20601234567' })
  @IsOptional()
  @IsString()
  @Length(11, 11, { message: 'El RUC debe tener exactamente 11 dígitos' })
  ruc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  country?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  province?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  district?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  postalCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  website?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ubigeo?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sunatStatus?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sunatCondition?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sunatVerifiedAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export enum HotelStatusDto {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export class UpdateHotelDto {
  @ApiPropertyOptional({ example: 'Hotel Boutique Selva Real' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tradeName?: string | null;

  @ApiPropertyOptional({ example: 'HSH-01' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ example: 'Tarapoto' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 'San Martín' })
  @IsOptional()
  @IsString()
  department?: string | null;

  @ApiPropertyOptional({ example: 'San Martín' })
  @IsOptional()
  @IsString()
  province?: string | null;

  @ApiPropertyOptional({ example: 'Tarapoto' })
  @IsOptional()
  @IsString()
  district?: string | null;

  @ApiPropertyOptional({ example: '220901' })
  @IsOptional()
  @IsString()
  ubigeo?: string | null;

  @ApiPropertyOptional({ example: '22201' })
  @IsOptional()
  @IsString()
  postalCode?: string | null;

  @ApiPropertyOptional({ example: -6.4825 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: -76.3728 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: '20612548754' })
  @IsOptional()
  @IsString()
  ruc?: string | null;

  @ApiPropertyOptional({ example: '+51 42 522345' })
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional({ example: 'reservas@hotsuite.pe' })
  @IsOptional()
  @IsString()
  email?: string | null;

  @ApiPropertyOptional({ example: 'https://hotsuite.pe' })
  @IsOptional()
  @IsString()
  website?: string | null;

  @ApiPropertyOptional({ example: 'America/Lima' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ enum: HotelStatusDto })
  @IsOptional()
  @IsEnum(HotelStatusDto)
  status?: HotelStatusDto;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  roomsCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tagline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  theme?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accentColor?: string;
}
