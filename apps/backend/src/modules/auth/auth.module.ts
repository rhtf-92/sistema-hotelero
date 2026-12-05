import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TenancyModule } from '../tenancy/tenancy.module';
import { SecurityModule } from '../../core/security/security.module';

@Module({
  imports: [
    SecurityModule,
    TenancyModule,
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.secret') || 'super-secret-enterprise-jwt-key-change-in-prod',
        signOptions: {
          expiresIn: configService.get<string>('jwt.expiresIn') || '8h',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
