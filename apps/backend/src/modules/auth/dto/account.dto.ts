import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: 'Contraseña actual del usuario' })
  @IsString()
  @IsNotEmpty({ message: 'La contraseña actual es requerida' })
  currentPassword!: string;

  @ApiProperty({
    description:
      'Nueva contraseña (mínimo 8 caracteres, al menos una mayúscula, una minúscula y un número)',
  })
  @IsString()
  @IsNotEmpty({ message: 'La nueva contraseña es requerida' })
  @MinLength(8, { message: 'La nueva contraseña debe tener al menos 8 caracteres' })
  @MaxLength(128, { message: 'La nueva contraseña no puede exceder los 128 caracteres' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message:
      'La nueva contraseña debe incluir al menos una letra minúscula, una mayúscula y un número',
  })
  newPassword!: string;

  @ApiPropertyOptional({ description: 'Confirmación de la nueva contraseña' })
  @IsOptional()
  @IsString()
  confirmPassword?: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'María Fernanda López', minLength: 2, maxLength: 150 })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'El nombre completo debe tener al menos 2 caracteres' })
  @MaxLength(150, { message: 'El nombre completo no puede exceder los 150 caracteres' })
  fullName?: string;

  @ApiPropertyOptional({ example: '+51 999 888 777', maxLength: 30, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30, { message: 'El teléfono no puede exceder los 30 caracteres' })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'Gerente de Operaciones', maxLength: 120, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'El cargo no puede exceder los 120 caracteres' })
  jobTitle?: string | null;

  @ApiPropertyOptional({ example: 'Recepción & Front Desk', maxLength: 80, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'El departamento no puede exceder los 80 caracteres' })
  department?: string | null;

  @ApiPropertyOptional({ enum: ['auto', 'light', 'dark'], example: 'auto' })
  @IsOptional()
  @IsIn(['auto', 'light', 'dark'], {
    message: 'La preferencia de tema debe ser auto, light o dark',
  })
  themePreference?: 'auto' | 'light' | 'dark';
}
