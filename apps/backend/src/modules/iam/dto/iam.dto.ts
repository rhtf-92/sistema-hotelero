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
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum ProfileScopeDto {
  GLOBAL = 'GLOBAL',
  HOLDING = 'HOLDING',
  HOTEL = 'HOTEL',
}

export enum PermissionEffectDto {
  ALLOW = 'ALLOW',
  DENY = 'DENY',
}

export enum GlobalRoleDto {
  SUPERADMIN = 'SUPERADMIN',
  GLOBAL_ADMIN = 'GLOBAL_ADMIN',
}

export class DirectPermissionInputDto {
  @ApiProperty({ example: 'perm-uuid' })
  @IsString()
  @IsNotEmpty()
  permissionId!: string;

  @ApiProperty({ enum: PermissionEffectDto, example: 'ALLOW' })
  @IsEnum(PermissionEffectDto)
  effect!: PermissionEffectDto;
}

// ============================================================================
// USERS DTOs
// ============================================================================

export class ListUsersQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, email, department, or job title' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by RBAC Role ID' })
  @IsOptional()
  @IsString()
  roleId?: string;

  @ApiPropertyOptional({ description: 'Filter by User Profile ID' })
  @IsOptional()
  @IsString()
  profileId?: string;

  @ApiPropertyOptional({ description: 'Filter by active state (true/false)' })
  @IsOptional()
  @IsString()
  isActive?: string;
}

export class CreateIamUserDto {
  @ApiProperty({ example: 'operador@hotel-pms.com' })
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido' })
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'SecurePass2026!' })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  password!: string;

  @ApiPropertyOptional({ example: 'María Elena Torres' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ description: 'Snake-case alias for fullName' })
  @IsOptional()
  @IsString()
  full_name?: string;

  @ApiPropertyOptional({ example: '+51 987654321' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'Directora de Operaciones' })
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional({ description: 'Snake-case alias for jobTitle' })
  @IsOptional()
  @IsString()
  job_title?: string;

  @ApiPropertyOptional({ example: 'Operaciones Hoteleras' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ example: 'DNI' })
  @IsOptional()
  @IsString()
  documentType?: string;

  @ApiPropertyOptional({ description: 'Snake-case alias for documentType' })
  @IsOptional()
  @IsString()
  document_type?: string;

  @ApiPropertyOptional({ example: '45678912' })
  @IsOptional()
  @IsString()
  documentNumber?: string;

  @ApiPropertyOptional({ description: 'Snake-case alias for documentNumber' })
  @IsOptional()
  @IsString()
  document_number?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatar_url?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  mfaEnabled?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  mfa_enabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ enum: GlobalRoleDto })
  @IsOptional()
  @IsEnum(GlobalRoleDto)
  role?: GlobalRoleDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  roleId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  role_id?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  profileId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  profile_id?: string | null;

  @ApiPropertyOptional({ type: [DirectPermissionInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectPermissionInputDto)
  directPermissions?: DirectPermissionInputDto[];
}

export class UpdateIamUserDto {
  @ApiPropertyOptional({ example: 'operador@hotel-pms.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido' })
  email?: string;

  @ApiPropertyOptional({ example: 'María Elena Torres' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  full_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  jobTitle?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  job_title?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  documentType?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  document_type?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  documentNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  document_number?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatar_url?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  mfaEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  mfa_enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ enum: GlobalRoleDto })
  @IsOptional()
  @IsEnum(GlobalRoleDto)
  role?: GlobalRoleDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  roleId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  role_id?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  profileId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  profile_id?: string | null;

  @ApiPropertyOptional({ type: [DirectPermissionInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectPermissionInputDto)
  directPermissions?: DirectPermissionInputDto[];
}

export class UpdateUserStatusDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Snake-case alias for isActive' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class ChangeUserPasswordDto {
  @ApiPropertyOptional({ example: 'NewSecurePass2026!' })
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

// ============================================================================
// PROFILES DTOs
// ============================================================================

export class CreateProfileDto {
  @ApiProperty({ example: 'OPS_HOLDING' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Perfil Operaciones Holding' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Acceso corporativo a múltiples hoteles del holding' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: ProfileScopeDto, default: ProfileScopeDto.GLOBAL })
  @IsOptional()
  @IsEnum(ProfileScopeDto)
  scope?: ProfileScopeDto;

  @ApiPropertyOptional({ example: 480, default: 480 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  sessionTimeoutMinutes?: number;

  @ApiPropertyOptional({ description: 'Snake-case alias for sessionTimeoutMinutes' })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  session_timeout_minutes?: number;

  @ApiPropertyOptional({ example: 3, default: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxConcurrentSessions?: number;

  @ApiPropertyOptional({ description: 'Snake-case alias for maxConcurrentSessions' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  max_concurrent_sessions?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requireMfa?: boolean;

  @ApiPropertyOptional({ description: 'Snake-case alias for requireMfa' })
  @IsOptional()
  @IsBoolean()
  require_mfa?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['dashboard', 'companies', 'hotels'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedModules?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Snake-case alias for allowedModules' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowed_modules?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  roleIds?: string[];
}

export class UpdateProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ enum: ProfileScopeDto })
  @IsOptional()
  @IsEnum(ProfileScopeDto)
  scope?: ProfileScopeDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  sessionTimeoutMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  session_timeout_minutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxConcurrentSessions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  max_concurrent_sessions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireMfa?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  require_mfa?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedModules?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowed_modules?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  roleIds?: string[];
}

// ============================================================================
// ROLES DTOs
// ============================================================================

export class CreateRoleDto {
  @ApiProperty({ example: 'AUDIT_READER' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Auditor de Plataforma' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Acceso de solo lectura a auditoría y reportes' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: '#3b82f6', default: '#f59e0b' })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiPropertyOptional({ example: 40, default: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  hierarchyLevel?: number;

  @ApiPropertyOptional({ description: 'Snake-case alias for hierarchyLevel' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  hierarchy_level?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionIds?: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  hierarchyLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  hierarchy_level?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionIds?: string[];
}

// ============================================================================
// PERMISSIONS DTOs
// ============================================================================

export class CreatePermissionDto {
  @ApiProperty({ example: 'reports.export' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Exportar Reportes Financieros' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Permite descargar reportes en Excel/PDF' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 'reports' })
  @IsString()
  @IsNotEmpty()
  module!: string;

  @ApiProperty({ example: 'export' })
  @IsString()
  @IsNotEmpty()
  action!: string;
}

export class UpdatePermissionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  module?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  action?: string;
}

// ============================================================================
// AUDIT DTOs
// ============================================================================

export class AuditQueryDto {
  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  entity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  action?: string;
}
