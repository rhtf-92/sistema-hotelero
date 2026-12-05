import {
  BadRequestException,
  Controller,
  Post,
  Get,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiHeader, ApiResponse } from '@nestjs/swagger';
import { AiAgentService } from './ai-agent.service';
import { WhatsAppService } from './whatsapp.service';
import { KnowledgeBaseService } from './knowledge-base.service';
import { CurrentTenant, Public, Roles } from '../../core/decorators';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../core/guards';
import { ITenantContext } from '../../core/interfaces';
import { ChatRequestDto, ChatResponseDto } from './dto';

@ApiTags('AI Concierge & WhatsApp Automation')
@ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
@Controller('ai')
export class AiController {
  constructor(
    private readonly aiAgentService: AiAgentService,
    private readonly whatsappService: WhatsAppService,
    private readonly knowledgeBase: KnowledgeBaseService,
  ) {}

  @Public()
  @Post('chat')
  @ApiOperation({
    summary: 'Interact with AI Concierge (Web Portal / Guest Chat)',
    description: 'Executes Function Calling for real availability, quotation with DL 919 tax rules, RAG knowledge lookup, and human escalation detection.',
  })
  @ApiResponse({ status: 200, type: ChatResponseDto })
  async chat(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: ChatRequestDto,
  ): Promise<ChatResponseDto> {
    const sessionId = dto.sessionId || (dto.senderId ? `web_${dto.senderId}` : undefined);
    return this.aiAgentService.processMessage(
      tenant,
      sessionId || '',
      dto.message,
      dto.isForeigner || false,
    );
  }

  @Public()
  @Get('whatsapp/webhook')
  @ApiOperation({ summary: 'Meta Cloud API / Evolution API Webhook Handshake Verification' })
  verifyWhatsAppWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    return this.whatsappService.verifyWebhook(mode, token, challenge);
  }

  @Public()
  @Post('whatsapp/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Inbound WhatsApp webhook event receiver' })
  async receiveWhatsAppWebhook(
    @CurrentTenant() tenant: ITenantContext,
    @Body() payload: any,
  ) {
    if (!tenant?.hotelId) {
      throw new BadRequestException(
        'Se requiere identificación de sede hotelera (X-Hotel-ID) para procesar el webhook de WhatsApp',
      );
    }

    return this.whatsappService.handleInboundWebhook(payload, tenant);
  }

  @Get('knowledge-base')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'RECEPCIONISTA', 'HOUSEKEEPING', 'AUDITOR', 'SUPERADMIN')
  @ApiOperation({ summary: 'Semantic search on hotel RAG knowledge base' })
  async searchKnowledge(
    @CurrentTenant() tenant: ITenantContext,
    @Query('q') query: string,
    @Query('topK') topK?: number,
  ) {
    return this.knowledgeBase.searchKnowledgeBase(tenant.hotelId, query || '', topK ? Number(topK) : 3);
  }
}
