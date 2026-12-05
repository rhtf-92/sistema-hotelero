import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { MercadoPagoAdapter, CulqiAdapter, NiubizAdapter } from './adapters';
import { TenancyModule } from '../tenancy/tenancy.module';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [TenancyModule, BookingsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, MercadoPagoAdapter, CulqiAdapter, NiubizAdapter],
  exports: [PaymentsService],
})
export class PaymentsModule {}
