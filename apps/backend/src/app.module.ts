import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configuration } from './core/config';
import { SecurityModule } from './core/security/security.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';
import { AuthModule } from './modules/auth/auth.module';
import { IamModule } from './modules/iam/iam.module';
import { CurrenciesModule } from './modules/currencies/currencies.module';
import { HotelsModule } from './modules/hotels/hotels.module';
import { TenantUsersModule } from './modules/tenant-users/tenant-users.module';
import { RoomsModule } from './modules/rooms/rooms.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { HousekeepingModule } from './modules/housekeeping/housekeeping.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { SunatModule } from './modules/sunat/sunat.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AiModule } from './modules/ai/ai.module';
import { PlatformSettingsModule } from './modules/platform-settings/platform-settings.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    SecurityModule,
    TenancyModule,
    AuthModule,
    IamModule,
    PlatformSettingsModule,
    CurrenciesModule,
    HotelsModule,
    TenantUsersModule,
    RoomsModule,
    BookingsModule,
    HousekeepingModule,
    PaymentsModule,
    SunatModule,
    ReportsModule,
    AiModule,
  ],
})
export class AppModule {}
