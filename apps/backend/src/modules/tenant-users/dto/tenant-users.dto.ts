import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum TenantRoleDto {
  GERENTE = 'GERENTE',
  RECEPCIONISTA = 'RECEPCIONISTA',
  HOUSEKEEPING = 'HOUSEKEEPING',
  AUDITOR = 'AUDITOR',
}

export enum PermissionEffectDto {
  ALLOW = 'ALLOW',
  DENY = 'DENY',
}

export class DirectPermissionInputDto {
  @ApiProperty({ example: 'perm-uuid-1' })
  @IsString()
  @IsNotEmpty()
  permissionId!: string;

  @ApiProperty({ enum: PermissionEffectDto, example: PermissionEffectDto.ALLOW })
  @IsEnum(PermissionEffectDto)
  effect!: PermissionEffectDto;
}

export class ListTenantUsersQueryDto {
  @ApiPropertyOptional({ description: 'Search by fullName, email, jobTitle, or documentNumber' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by role code (legacy enum or custom HotelRole code)' })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ description: 'Filter by HotelRole ID' })
  @IsOptional()
  @IsString()
  roleId?: string;

  @ApiPropertyOptional({ description: 'Filter by department name' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ description: 'Filter by active status (true/false)' })
  @IsOptional()
  @IsString()
  isActive?: string;
}

export class CreateTenantUserDto {
  @ApiProperty({ example: 'gerente@hotsuite.pe' })
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido' })
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'Gerente2026!' })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  password!: string;

  @ApiPropertyOptional({ example: 'Luis Fernando Rojas' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ description: 'Snake-case alias for fullName' })
  @IsOptional()
  @IsString()
  full_name?: string;

  @ApiPropertyOptional({ description: 'Dynamic HotelRole ID from /tenant-users/roles' })
  @IsOptional()
  @IsString()
  roleId?: string;

  @ApiPropertyOptional({ enum: TenantRoleDto, example: TenantRoleDto.GERENTE })
  @IsOptional()
  @IsEnum(TenantRoleDto, { message: 'Rol de sede inválido (GERENTE, RECEPCIONISTA, HOUSEKEEPING, AUDITOR)' })
  role?: TenantRoleDto;

  @ApiPropertyOptional({ example: '+51 987 654 321' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional({ example: '45678912' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  documentNumber?: string | null;

  @ApiPropertyOptional({ example: 'Jefe de Recepción' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  jobTitle?: string | null;

  @ApiPropertyOptional({ example: 'Front Desk' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string | null;

  @ApiPropertyOptional({ example: 'Turno Mañana (07:00 - 15:00)' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  shiftSchedule?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Snake-case alias for isActive' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: [DirectPermissionInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectPermissionInputDto)
  directPermissions?: DirectPermissionInputDto[];
}

export class UpdateTenantUserDto {
  @ApiPropertyOptional({ example: 'gerente@hotsuite.pe' })
  @IsOptional()
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido' })
  email?: string;

  @ApiPropertyOptional({ example: 'Luis Fernando Rojas' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  full_name?: string;

  @ApiPropertyOptional({ description: 'Dynamic HotelRole ID' })
  @IsOptional()
  @IsString()
  roleId?: string | null;

  @ApiPropertyOptional({ enum: TenantRoleDto })
  @IsOptional()
  @IsEnum(TenantRoleDto, { message: 'Rol de sede inválido (GERENTE, RECEPCIONISTA, HOUSEKEEPING, AUDITOR)' })
  role?: TenantRoleDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  documentNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  jobTitle?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  shiftSchedule?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: [DirectPermissionInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectPermissionInputDto)
  directPermissions?: DirectPermissionInputDto[];
}

export class ChangeTenantPasswordDto {
  @ApiPropertyOptional({ example: 'NewPass2026!' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  newPassword?: string;

  @ApiPropertyOptional({ description: 'Alias for newPassword' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  password?: string;
}

export class CreateHotelRoleDto {
  @ApiProperty({ example: 'SUPERVISOR_NOCHE' })
  @IsString()
  @IsNotEmpty({ message: 'El código del rol es obligatorio' })
  @MaxLength(60)
  code!: string;

  @ApiProperty({ example: 'Supervisor de Turno Noche' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del rol es obligatorio' })
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'Supervisa recepción nocturna, auditoría de cierre y caja' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ enum: TenantRoleDto, default: TenantRoleDto.RECEPCIONISTA })
  @IsOptional()
  @IsEnum(TenantRoleDto)
  baseRole?: TenantRoleDto;

  @ApiPropertyOptional({ example: 60, minimum: 10, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(100)
  hierarchyLevel?: number;

  @ApiPropertyOptional({ example: 'amber' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  color?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionCodes?: string[];
}

export class UpdateHotelRoleDto {
  @ApiPropertyOptional({ example: 'Supervisor Nocturno Senior' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ enum: TenantRoleDto })
  @IsOptional()
  @IsEnum(TenantRoleDto)
  baseRole?: TenantRoleDto;

  @ApiPropertyOptional({ minimum: 10, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(100)
  hierarchyLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateHotelRolePermissionsDto {
  @ApiPropertyOptional({ type: [String], description: 'List of HotelPermission IDs' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'List of HotelPermission codes (e.g. gantt.read)' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionCodes?: string[];
}

export class ListTenantAuditQueryDto {
  @ApiPropertyOptional({ example: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ example: 'HOTEL_ROLE_MATRIX_UPDATED' })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ description: 'Search by actor email, actor name, action, or entity' })
  @IsOptional()
  @IsString()
  search?: string;
}
