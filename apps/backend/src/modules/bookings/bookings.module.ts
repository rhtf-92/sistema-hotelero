import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { RoomLockService } from './room-lock.service';
import { TenancyModule } from '../tenancy/tenancy.module';
import { RoomsModule } from '../rooms/rooms.module';

@Module({
  imports: [TenancyModule, RoomsModule],
  controllers: [BookingsController],
  providers: [BookingsService, RoomLockService],
  exports: [BookingsService, RoomLockService],
})
export class BookingsModule {}
