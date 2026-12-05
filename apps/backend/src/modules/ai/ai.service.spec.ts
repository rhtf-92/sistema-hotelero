import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiAgentService } from './ai-agent.service';
import { KnowledgeBaseService } from './knowledge-base.service';
import { WhatsAppService } from './whatsapp.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { PricingService } from '../rooms/pricing.service';
import { ITenantContext } from '../../core/interfaces';

describe('AI Concierge, RAG Knowledge Base & WhatsApp Webhooks', () => {
  let aiAgentService: AiAgentService;
  let knowledgeBase: KnowledgeBaseService;
  let whatsappService: WhatsAppService;

  const mockTenantA: ITenantContext = {
    tenantId: 'hotel-alpha',
    hotelId: 'hotel-alpha',
    hotelCode: 'ALPHA-01',
    hotelName: 'Hotel Alpha Selva',
    databaseUrl: 'postgresql://localhost:5440/pms_tenant_alpha_01',
    currency: 'PEN',
  };

  const mockTenantB: ITenantContext = {
    tenantId: 'hotel-beta',
    hotelId: 'hotel-beta',
    hotelCode: 'BETA-01',
    hotelName: 'Hotel Beta Costa',
    databaseUrl: 'postgresql://localhost:5441/pms_tenant_beta_01',
    currency: 'USD',
  };

  const mockTenantPrisma: any = {
    room: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'room-101', room_number: '101', is_occupied: false, room_type: { name: 'Simple Standard' } },
        { id: 'room-102', room_number: '102', is_occupied: false, room_type: { name: 'Matrimonial King' } },
      ]),
    },
    roomType: {
      findFirst: jest.fn().mockResolvedValue({ id: 'rt-mat-01', name: 'Matrimonial King' }),
    },
    reservationRoom: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    reservation: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'res-uuid-1',
        code: 'RES-2026-ALPHA-1234',
        status: 'CONFIRMED',
        currency: 'PEN',
        check_in_date: new Date('2026-11-20'),
        check_out_date: new Date('2026-11-23'),
        guest: { first_name: 'Carlos', last_name: 'Rodriguez' },
        folios: [{ balance: 0.0, total_charges: 350.0 }],
        reservation_rooms: [{ room_type: { name: 'Matrimonial King' } }],
      }),
    },
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  const mockPricingService = {
    calculateQuote: jest.fn().mockResolvedValue({
      roomTypeId: 'rt-mat-01',
      roomTypeName: 'Matrimonial King',
      checkInDate: '2026-11-20',
      checkOutDate: '2026-11-23',
      totalNights: 3,
      currency: 'PEN',
      subtotal: 300.0,
      igvRate: 0.0,
      igvAmount: 0.0,
      totalAmount: 300.0,
      isIgvExempt: true,
      nightlyRates: [],
    }),
  };

  const mockConfigService = {
    get: jest.fn().mockImplementation((key: string) => {
      if (key === 'WHATSAPP_VERIFY_TOKEN') return 'hotel_wa_token_secret_2026';
      if (key === 'REDIS_HOST') return 'localhost';
      if (key === 'REDIS_PORT') return '6379';
      return null;
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiAgentService,
        KnowledgeBaseService,
        WhatsAppService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
        { provide: PricingService, useValue: mockPricingService },
      ],
    }).compile();

    aiAgentService = module.get<AiAgentService>(AiAgentService);
    knowledgeBase = module.get<KnowledgeBaseService>(KnowledgeBaseService);
    whatsappService = module.get<WhatsAppService>(WhatsAppService);

    knowledgeBase.registerHotelKnowledge(mockTenantA.hotelId, [
      {
        id: 'alpha-pool-01',
        category: 'AMENITIES',
        question: '¿Tienen piscina temperada amazónica?',
        answer: 'Sí, contamos con piscina panorámica rodeada de jardines amazónicos abierta de 07:00 a 22:00 hrs.',
        keywords: ['piscina', 'amazonica', 'alberca', 'nadar'],
      },
    ]);

    knowledgeBase.registerHotelKnowledge(mockTenantB.hotelId, [
      {
        id: 'beta-surf-01',
        category: 'SERVICES',
        question: '¿Ofrecen alquiler de tablas de surf frente al malecón?',
        answer: 'Sí, disponemos de lockers y alquiler de tablas de surf con instructores certificados en la costa.',
        keywords: ['surf', 'tablas', 'malecon', 'playa'],
      },
    ]);
  });

  it('should be defined', () => {
    expect(aiAgentService).toBeDefined();
    expect(knowledgeBase).toBeDefined();
    expect(whatsappService).toBeDefined();
  });

  describe('KnowledgeBaseService (RAG Strict Multi-Tenant Isolation)', () => {
    it('should return hotel-specific RAG knowledge for tenant A', async () => {
      const results = await knowledgeBase.searchKnowledgeBase(
        mockTenantA.hotelId,
        'tienen piscina amazonica para nadar',
      );
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].hotelId).toBe(mockTenantA.hotelId);
      expect(results[0].answer).toContain('piscina panorámica');
    });

    it('should strictly isolate tenant A knowledge from tenant B', async () => {
      const results = await knowledgeBase.searchKnowledgeBase(
        mockTenantB.hotelId,
        'tienen piscina amazonica para nadar',
      );
      expect(results.some((r) => r.hotelId === mockTenantA.hotelId)).toBe(false);
    });

    it('should provide universal hospitality policies (Check-in/IGV) for any newly provisioned hotel', async () => {
      const results = await knowledgeBase.searchKnowledgeBase(
        'any-new-hotel-id',
        'cual es el horario de check-in y check-out',
      );
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].answer).toContain('14:00');
    });
  });

  describe('AiAgentService Function Calling & Escalation', () => {
    it('should detect complaint/human escalation and set escalatedToHuman: true', async () => {
      const res = await aiAgentService.processMessage(
        mockTenantA,
        'sess-esc-1',
        'Tengo un reclamo grave sobre mi habitación y exijo hablar con un operador humano o gerente',
      );

      expect(res.escalatedToHuman).toBe(true);
      expect(res.reply).toContain('recepción y gerencia');
    });

    it('should execute lookupReservation tool when guest provides reservation code', async () => {
      const res = await aiAgentService.processMessage(
        mockTenantA,
        'sess-look-1',
        'Hola, deseo saber el estado de mi reserva RES-2026-ALPHA-1234',
      );

      expect(res.toolCallsExecuted).toContain('lookupReservation');
      expect(res.reply).toContain('RES-2026-ALPHA-1234');
      expect(res.reply).toContain('Carlos Rodriguez');
      expect(res.escalatedToHuman).toBe(false);
    });

    it('should execute checkAvailability tool on room availability query', async () => {
      const res = await aiAgentService.processMessage(
        mockTenantA,
        'sess-avail-1',
        '¿Tienen habitaciones libres disponibles para este mes?',
      );

      expect(res.toolCallsExecuted).toContain('checkAvailability');
      expect(res.reply).toContain('disponibles');
    });

    it('should execute calculateQuote tool on pricing question', async () => {
      const res = await aiAgentService.processMessage(
        mockTenantA,
        'sess-quote-1',
        '¿Cuanto cuesta la noche para un huésped extranjero?',
        true,
      );

      expect(res.toolCallsExecuted).toContain('calculateQuote');
      expect(mockPricingService.calculateQuote).toHaveBeenCalled();
      expect(res.reply).toContain('Cotización');
    });

    it('should maintain multi-turn conversational session history', async () => {
      const sessionId = 'sess-history-test';
      await aiAgentService.processMessage(mockTenantA, sessionId, 'Hola, ¿a qué hora es el check-in?');
      await aiAgentService.processMessage(mockTenantA, sessionId, '¿Y el desayuno buffet?');

      const history = await aiAgentService.getSessionHistory(mockTenantA.hotelId, sessionId);
      expect(history.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('WhatsAppService Webhook Integration', () => {
    it('should pass handshake verification with valid verify_token', () => {
      const challenge = whatsappService.verifyWebhook(
        'subscribe',
        'hotel_wa_token_secret_2026',
        'challenge_code_12345',
      );
      expect(challenge).toBe('challenge_code_12345');
    });

    it('should throw UnauthorizedException on invalid verify_token', () => {
      expect(() =>
        whatsappService.verifyWebhook('subscribe', 'wrong_token', 'challenge_code_12345'),
      ).toThrow(UnauthorizedException);
    });

    it('should process inbound WhatsApp message payload and return dispatched reply', async () => {
      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [
                    {
                      from: '+51987654321',
                      text: { body: 'Hola, ¿a qué hora es el desayuno?' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const result = await whatsappService.handleInboundWebhook(payload, mockTenantA);
      expect(result.status).toBe('PROCESSED');
      expect(result.from).toBe('+51987654321');
      expect(result.aiReply).toBeDefined();
    });
  });
});
