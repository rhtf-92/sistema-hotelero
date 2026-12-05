import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiController } from './ai.controller';
import { AiAgentService } from './ai-agent.service';
import { WhatsAppService } from './whatsapp.service';
import { KnowledgeBaseService } from './knowledge-base.service';
import { TenancyModule } from '../tenancy/tenancy.module';
import { RoomsModule } from '../rooms/rooms.module';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [
    ConfigModule,
    TenancyModule,
    RoomsModule,
    BookingsModule,
  ],
  controllers: [AiController],
  providers: [
    KnowledgeBaseService,
    AiAgentService,
    WhatsAppService,
  ],
  exports: [
    KnowledgeBaseService,
    AiAgentService,
    WhatsAppService,
  ],
})
export class AiModule {}
