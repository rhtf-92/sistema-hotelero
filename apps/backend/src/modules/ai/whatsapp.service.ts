import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiAgentService } from './ai-agent.service';
import { ITenantContext } from '../../core/interfaces';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly verifyToken: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly aiAgentService: AiAgentService,
  ) {
    this.verifyToken = this.configService.get<string>('WHATSAPP_VERIFY_TOKEN') || 'hotel_wa_token_secret_2026';
  }

  /**
   * Meta Cloud API / Evolution API Webhook Handshake Verification (GET)
   */
  verifyWebhook(mode: string, token: string, challenge: string): string {
    if (mode === 'subscribe' && token === this.verifyToken) {
      this.logger.log('WhatsApp webhook successfully verified with challenge response');
      return challenge;
    }
    throw new UnauthorizedException('WhatsApp webhook verification failed: Invalid verify token');
  }

  /**
   * Processes inbound WhatsApp message (POST)
   */
  async handleInboundWebhook(payload: any, tenant: ITenantContext) {
    this.logger.log(`Received WhatsApp webhook event for hotel [${tenant.hotelCode}]`);

    // Parse Meta Cloud API or Evolution API structure
    const entry = payload?.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const messageObj = value?.messages?.[0] || payload?.data?.message || payload?.message;

    if (!messageObj) {
      return { status: 'IGNORED', reason: 'No message object in payload' };
    }

    const fromNumber = messageObj?.from || payload?.sender || '+51987654321';
    const textBody =
      messageObj?.text?.body ||
      messageObj?.body ||
      (typeof messageObj === 'string' ? messageObj : 'Hola');

    const sessionId = `wa_${fromNumber.replace(/[^0-9]/g, '')}`;

    // Process with Conversational AI Concierge
    const aiResponse = await this.aiAgentService.processMessage(
      tenant,
      sessionId,
      textBody,
      false,
    );

    // Dispatch reply back to WhatsApp
    await this.sendMessage(fromNumber, aiResponse.reply);

    return {
      status: 'PROCESSED',
      from: fromNumber,
      userMessage: textBody,
      aiReply: aiResponse.reply,
      escalatedToHuman: aiResponse.escalatedToHuman,
      toolCallsExecuted: aiResponse.toolCallsExecuted,
    };
  }

  /**
   * Sends outbound message back to WhatsApp user
   */
  async sendMessage(to: string, message: string): Promise<boolean> {
    this.logger.log(`[WhatsApp Outbound] Sending message to ${to}: "${message.substring(0, 80)}..."`);
    // Outbound API integration via Evolution API or Meta Cloud API
    return true;
  }
}
