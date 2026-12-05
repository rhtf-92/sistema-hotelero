import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@hotel-pms.com', description: 'User email (Global SuperAdmin, Company SuperAdmin, or Tenant Staff)' })
  @IsEmail({}, { message: 'Must be a valid email address' })
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'Admin123!', description: 'User password' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters long' })
  password!: string;

  @ApiPropertyOptional({ example: 'HSH-01', description: 'Target hotel ID or code for tenant staff or company admin login' })
  @IsOptional()
  @IsString()
  hotelId?: string;

  @ApiPropertyOptional({ example: 'HSH-01', description: 'Alias for hotelId (hotel code)' })
  @IsOptional()
  @IsString()
  hotelCode?: string;

  @ApiPropertyOptional({
    example: 'HOTEL',
    enum: ['HQ', 'HOTEL'],
    description: 'Strict authentication scope: HQ (Control Plane) or HOTEL (Company SuperAdmin / Hotel Staff only)',
  })
  @IsOptional()
  @IsIn(['HQ', 'HOTEL'])
  authScope?: 'HQ' | 'HOTEL';
}
