import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { PricingService } from '../rooms/pricing.service';
import { KnowledgeBaseService } from './knowledge-base.service';
import { ITenantContext } from '../../core/interfaces';
import { ChatResponseDto } from './dto';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
}

@Injectable()
export class AiAgentService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiAgentService.name);
  private redisClient: Redis | null = null;
  private readonly inMemorySessions = new Map<string, { messages: ChatMessage[]; expiresAt: number }>();
  private readonly sessionTtlSeconds = 1800; // 30 minutes TTL

  private readonly escalationKeywords = [
    'queja',
    'reclamo',
    'estafa',
    'abuso',
    'indecopi',
    'denuncia',
    'humano',
    'operador',
    'persona real',
    'hablar con alguien',
    'gerente',
    'supervisor',
    'atencion personal',
  ];

  constructor(
    private readonly configService: ConfigService,
    private readonly connectionManager: ConnectionManagerService,
    private readonly pricingService: PricingService,
    private readonly knowledgeBase: KnowledgeBaseService,
  ) {}

  async onModuleInit() {
    try {
      const host = this.configService.get<string>('REDIS_HOST') || 'localhost';
      const port = parseInt(this.configService.get<string>('REDIS_PORT') || '6379', 10);
      const password = this.configService.get<string>('REDIS_PASSWORD') || 'redis_secure_pass123';

      this.redisClient = new Redis({
        host,
        port,
        password,
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
      });

      await this.redisClient.connect();
      this.logger.log(`Connected to Redis 7 (${host}:${port}) for conversational AI session memory.`);
    } catch (err: any) {
      this.logger.warn(`Redis memory connection failed (${err.message}). Using in-memory session cache.`);
      this.redisClient = null;
    }
  }

  async onModuleDestroy() {
    if (this.redisClient) {
      try {
        await this.redisClient.quit();
      } catch (e) {
        // ignore
      }
    }
  }

  /**
   * Main conversational processing loop:
   * 1. Retrieve session history from Redis
   * 2. Check for human escalation
   * 3. Identify and execute function calling tools (availability, quote, reservation)
   * 4. Retrieve RAG domain context
   * 5. Generate concierge response and persist session in Redis
   */
  async processMessage(
    tenant: ITenantContext,
    sessionId: string,
    userMessage: string,
    isForeigner = false,
  ): Promise<ChatResponseDto> {
    const effectiveSessionId = sessionId || `sess_${Date.now()}_${Math.random().toString(36).substring(7)}`;

    // Save user message
    await this.appendSessionMessage(tenant.hotelId, effectiveSessionId, {
      role: 'user',
      content: userMessage,
      timestamp: new Date().toISOString(),
    });

    const toolCallsExecuted: string[] = [];
    const normalizedText = userMessage.toLowerCase();

    // 1. Escalation check
    const isEscalation = this.detectEscalation(normalizedText);

    // 2. Function Calling / Tools execution
    let toolResultContext = '';

    // Tool A: Lookup Reservation (e.g. "mi reserva RES-2026-CUSCO-1234" or code match)
    const codeMatch = userMessage.match(/RES-[A-Z0-9-]+/i) || userMessage.match(/\b([A-Z0-9]{8,16})\b/);
    if (codeMatch && (normalizedText.includes('reserva') || normalizedText.includes('estado') || normalizedText.includes('confirmacion'))) {
      const reservationCode = codeMatch[0].toUpperCase();
      toolCallsExecuted.push('lookupReservation');
      const resInfo = await this.toolLookupReservation(tenant, reservationCode);
      if (resInfo) {
        toolResultContext += `\n[Tool Result - lookupReservation]: Código ${resInfo.code}, Estado: ${resInfo.status}, Huésped: ${resInfo.guestName}, Check-in: ${resInfo.checkIn}, Check-out: ${resInfo.checkOut}, Saldo pendiente: ${resInfo.currency} ${resInfo.balance}.`;
      } else {
        toolResultContext += `\n[Tool Result - lookupReservation]: No se encontró reserva activa con el código ${reservationCode} en ${tenant.hotelName}.`;
      }
    }

    // Tool B: Check Availability (e.g. "disponibilidad", "habitaciones libres", "tienen cuartos")
    const hasDates = this.extractDates(userMessage);
    if (
      normalizedText.includes('disponib') ||
      normalizedText.includes('habitacion') ||
      normalizedText.includes('cuarto') ||
      normalizedText.includes('libre')
    ) {
      toolCallsExecuted.push('checkAvailability');
      const checkIn = hasDates.checkIn || new Date(Date.now() + 86400000).toISOString().split('T')[0];
      const checkOut = hasDates.checkOut || new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];
      const availResult = await this.toolCheckAvailability(tenant, checkIn, checkOut);
      toolResultContext += `\n[Tool Result - checkAvailability]: Para las fechas ${checkIn} a ${checkOut}, hay ${availResult.availableCount} habitaciones disponibles. Tipos disponibles: ${availResult.types.join(', ')}.`;
    }

    // Tool C: Calculate Quote (e.g. "cuanto cuesta", "precio", "cotizar", "tarifa")
    if (
      normalizedText.includes('cuanto') ||
      normalizedText.includes('precio') ||
      normalizedText.includes('tarifa') ||
      normalizedText.includes('cotiz') ||
      normalizedText.includes('costo')
    ) {
      toolCallsExecuted.push('calculateQuote');
      const checkIn = hasDates.checkIn || new Date(Date.now() + 86400000).toISOString().split('T')[0];
      const checkOut = hasDates.checkOut || new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];
      const quoteResult = await this.toolCalculateQuote(tenant, checkIn, checkOut, isForeigner);
      toolResultContext += `\n[Tool Result - calculateQuote]: Cotización estimada: ${quoteResult.currency} ${quoteResult.totalAmount} (Tarifa base: ${quoteResult.subtotal}, IGV: ${quoteResult.igvAmount} ${quoteResult.isIgvExempt ? '[Exonerado DL 919 Huésped Extranjero]' : '[Incluye 18% IGV]'}).`;
    }

    // 3. RAG Knowledge Search
    const ragMatches = await this.knowledgeBase.searchKnowledgeBase(tenant.hotelId, userMessage, 2);
    let ragContext = '';
    if (ragMatches.length > 0) {
      ragContext = ragMatches.map((m) => `Pregunta similar: "${m.question}" -> Información oficial: "${m.answer}"`).join('\n');
    }

    // 4. Synthesize AI Response
    let reply = '';

    if (isEscalation) {
      reply = `Entiendo perfectamente su inquietud y le pido sinceras disculpas por cualquier inconveniente. He derivado de inmediato esta conversación a nuestro equipo de recepción y gerencia de **${tenant.hotelName}**. Un operador humano lo atenderá prioritariamente por este mismo canal en breves minutos.`;
    } else if (toolResultContext.length > 0) {
      reply = `¡Con mucho gusto le brindo la información solicitada en **${tenant.hotelName}**!\n`;
      if (toolCallsExecuted.includes('lookupReservation')) {
        reply += `\n📌 **Detalle de su Reserva:**\n${toolResultContext.replace(/\n\[Tool Result[^\]]+\]:\s*/g, '')}\n`;
      }
      if (toolCallsExecuted.includes('checkAvailability')) {
        reply += `\n🏨 **Disponibilidad:**\nContamos con habitaciones disponibles para sus fechas. ${toolResultContext.replace(/\n\[Tool Result[^\]]+\]:\s*/g, '')}\n`;
      }
      if (toolCallsExecuted.includes('calculateQuote')) {
        reply += `\n💳 **Cotización:**\n${toolResultContext.replace(/\n\[Tool Result[^\]]+\]:\s*/g, '')}\n`;
      }
      if (ragContext) {
        reply += `\nℹ️ **Información adicional del hotel:**\n${ragMatches[0]?.answer}\n`;
      }
      reply += `\n¿Desea que le ayude a confirmar su reserva o tiene alguna consulta adicional?`;
    } else if (ragMatches.length > 0) {
      reply = `${ragMatches[0].answer}\n\nSi requiere mayor información sobre nuestros servicios o desea realizar una reserva en ${tenant.hotelName}, quedo atento para asistirle.`;
    } else {
      reply = `¡Hola! Bienvenido a **${tenant.hotelName}**. Soy su Asistente Virtual Concierge. Puedo ayudarle a consultar disponibilidad en tiempo real, cotizar tarifas con exoneración de impuestos para extranjeros, revisar el estado de su reserva o brindarle información sobre nuestras instalaciones y servicios turísticos. ¿En qué le puedo servir hoy?`;
    }

    // Append assistant response to session
    await this.appendSessionMessage(tenant.hotelId, effectiveSessionId, {
      role: 'assistant',
      content: reply,
      timestamp: new Date().toISOString(),
    });

    return {
      reply,
      sessionId: effectiveSessionId,
      escalatedToHuman: isEscalation,
      toolCallsExecuted,
      hotelCode: tenant.hotelCode,
      timestamp: new Date().toISOString(),
    };
  }

  // --------------------------------------------------------------------------
  // Tools / Function Calling implementations
  // --------------------------------------------------------------------------

  async toolCheckAvailability(tenant: ITenantContext, checkIn: string, checkOut: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    // Find all active rooms
    const allRooms = await client.room.findMany({
      where: { is_active: true },
      include: { room_type: true },
    });

    // Find overlapping reservations
    const overlapping = await client.reservationRoom.findMany({
      where: {
        reservation: {
          status: { in: ['CONFIRMED', 'CHECKED_IN', 'PENDING'] },
          OR: [
            {
              check_in_date: { lt: checkOutDate },
              check_out_date: { gt: checkInDate },
            },
          ],
        },
      },
      select: { room_id: true },
    });

    const occupiedRoomIds = new Set(overlapping.map((o) => o.room_id).filter(Boolean));
    const availableRooms = allRooms.filter((r) => !occupiedRoomIds.has(r.id) && !r.is_occupied);

    const typesSet = new Set(availableRooms.map((r) => r.room_type.name));

    return {
      totalRooms: allRooms.length,
      availableCount: availableRooms.length,
      types: Array.from(typesSet),
    };
  }

  async toolCalculateQuote(
    tenant: ITenantContext,
    checkIn: string,
    checkOut: string,
    isForeigner = false,
  ) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const firstRoomType = await client.roomType.findFirst({
      where: { is_active: true },
    });

    const roomTypeId = firstRoomType?.id || 'rt-default';

    return this.pricingService.calculateQuote(tenant, {
      roomTypeId,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      isForeigner,
    });
  }

  async toolLookupReservation(tenant: ITenantContext, code: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservation = await client.reservation.findFirst({
      where: {
        OR: [
          { code: { contains: code, mode: 'insensitive' } },
          { id: code },
        ],
      },
      include: {
        guest: true,
        folios: true,
        reservation_rooms: { include: { room_type: true } },
      },
    });

    if (!reservation) {
      return null;
    }

    const folio = reservation.folios[0];
    const roomType = reservation.reservation_rooms[0]?.room_type?.name || 'Habitación Hotel';

    return {
      code: reservation.code,
      status: reservation.status,
      guestName: `${reservation.guest.first_name} ${reservation.guest.last_name}`,
      roomType,
      checkIn: reservation.check_in_date.toISOString().split('T')[0],
      checkOut: reservation.check_out_date.toISOString().split('T')[0],
      currency: reservation.currency,
      balance: folio ? Number(folio.balance) : 0.0,
      totalCharges: folio ? Number(folio.total_charges) : 0.0,
    };
  }

  // --------------------------------------------------------------------------
  // Helpers & Redis Memory
  // --------------------------------------------------------------------------

  private detectEscalation(text: string): boolean {
    return this.escalationKeywords.some((keyword) => text.includes(keyword));
  }

  private extractDates(text: string): { checkIn?: string; checkOut?: string } {
    // Regex for YYYY-MM-DD or DD/MM/YYYY
    const dateMatches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    if (dateMatches && dateMatches.length >= 2) {
      return { checkIn: dateMatches[0], checkOut: dateMatches[1] };
    }
    return {};
  }

  private getSessionKey(hotelId: string, sessionId: string): string {
    return `ai:session:${hotelId}:${sessionId}`;
  }

  async getSessionHistory(hotelId: string, sessionId: string): Promise<ChatMessage[]> {
    const key = this.getSessionKey(hotelId, sessionId);
    if (this.redisClient) {
      try {
        const raw = await this.redisClient.get(key);
        if (raw) return JSON.parse(raw);
      } catch (err: any) {
        this.logger.debug(`Could not read Redis session: ${err.message}`);
      }
    }

    const mem = this.inMemorySessions.get(key);
    if (mem && mem.expiresAt > Date.now()) {
      return mem.messages;
    }
    return [];
  }

  async appendSessionMessage(hotelId: string, sessionId: string, message: ChatMessage) {
    const key = this.getSessionKey(hotelId, sessionId);
    const history = await this.getSessionHistory(hotelId, sessionId);
    history.push(message);

    if (this.redisClient) {
      try {
        await this.redisClient.set(key, JSON.stringify(history), 'EX', this.sessionTtlSeconds);
        return;
      } catch (err: any) {
        this.logger.debug(`Could not save Redis session: ${err.message}`);
      }
    }

    this.inMemorySessions.set(key, {
      messages: history,
      expiresAt: Date.now() + this.sessionTtlSeconds * 1000,
    });
  }
}
