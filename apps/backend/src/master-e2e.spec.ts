import * as fs from 'fs';
import * as path from 'path';

// Load environment files without requiring phantom 'dotenv' dependency in strict pnpm
function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(__dirname, '../../.env'));
loadEnvFile(path.resolve(__dirname, '../../../packages/database/.env'));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoService } from './core/security/crypto.service';
import { PricingService } from './modules/rooms/pricing.service';
import { RoomLockService } from './modules/bookings/room-lock.service';
import { ConnectionManagerService } from './modules/tenancy/connection-manager.service';
import { SunatService } from './modules/sunat/sunat.service';
import { UblBuilderService } from './modules/sunat/ubl-builder.service';
import { KnowledgeBaseService } from './modules/ai/knowledge-base.service';
import { AiAgentService } from './modules/ai/ai-agent.service';

const mockConfigService = {
  get: (key: string) => process.env[key] || null,
} as any as ConfigService;

describe('MASTER PMS ENTERPRISE - CONTROL PLANE & CORE SERVICES INTEGRATION SUITE', () => {
  let cryptoService: CryptoService;
  let connectionManager: ConnectionManagerService;
  let pricingService: PricingService;
  let roomLockService: RoomLockService;
  let ublBuilder: UblBuilderService;
  let sunatService: SunatService;
  let knowledgeBaseService: KnowledgeBaseService;
  let aiAgentService: AiAgentService;

  beforeAll(async () => {
    cryptoService = new CryptoService(mockConfigService);
    connectionManager = new ConnectionManagerService(mockConfigService, cryptoService);
    pricingService = new PricingService(connectionManager);
    roomLockService = new RoomLockService(mockConfigService);
    await roomLockService.onModuleInit();

    ublBuilder = new UblBuilderService();
    sunatService = new SunatService(connectionManager, ublBuilder);

    knowledgeBaseService = new KnowledgeBaseService();
    aiAgentService = new AiAgentService(
      mockConfigService,
      connectionManager,
      pricingService,
      knowledgeBaseService,
    );
    await aiAgentService.onModuleInit();
  });

  afterAll(async () => {
    await aiAgentService.onModuleDestroy();
    await roomLockService.onModuleDestroy();
    await connectionManager.onModuleDestroy();
  });

  describe('1. Cryptography & Control Plane Integrity', () => {
    it('should encrypt and decrypt tenant credentials using AES-256-GCM authenticated cipher', () => {
      const secret = 'pms_secure_pass123_tenant_db';
      const encrypted = cryptoService.encrypt(secret);
      expect(encrypted).toContain(':');
      expect(cryptoService.decrypt(encrypted)).toBe(secret);
    });

    it('should verify Control Plane IAM SuperAdmin, Currencies, and INEI Ubigeo catalogs', async () => {
      const controlClient = connectionManager.getControlClient();

      const superAdmin = await controlClient.globalUser.findUnique({
        where: { email: 'admin@hotel-pms.com' },
        include: { rbac_role: true, profile: true },
      });
      expect(superAdmin).toBeDefined();
      expect(superAdmin?.is_active).toBe(true);
      expect(superAdmin?.role).toBe('SUPERADMIN');

      const [permissionsCount, currenciesCount, departmentsCount, districtsCount] =
        await Promise.all([
          controlClient.permission.count(),
          controlClient.currency.count(),
          controlClient.ubigeoDepartment.count(),
          controlClient.ubigeoDistrict.count(),
        ]);

      expect(permissionsCount).toBeGreaterThanOrEqual(15);
      expect(currenciesCount).toBeGreaterThanOrEqual(7);
      expect(departmentsCount).toBe(25);
      expect(districtsCount).toBeGreaterThanOrEqual(1874);
    });

    it('should strictly reject unknown tenant identifiers without hardcoded demo fallbacks', async () => {
      await expect(
        connectionManager.resolveTenantContext('non-existent-demo-hotel'),
      ).rejects.toThrow();
    });
  });

  describe('2. Redis 7 Distributed Atomic Anti-Overbooking Lock', () => {
    const uniqueDay = Math.floor(10 + Math.random() * 10);
    const checkIn = `2027-05-${uniqueDay}`;
    const checkOut = `2027-05-${uniqueDay + 3}`;

    it('should acquire atomic Redis lock, reject concurrent collision, and release cleanly', async () => {
      const testHotelId = 'e2e-lock-hotel';
      const testRoomId = 'synthetic-room-lock-test';
      await roomLockService.forceReleaseLock(testHotelId, testRoomId, checkIn, checkOut);

      const token1 = `tok-1-${Date.now()}`;
      const acquired = await roomLockService.acquireLock(
        testHotelId,
        testRoomId,
        checkIn,
        checkOut,
        token1,
        900,
      );
      expect(acquired).toBe(true);

      await expect(
        roomLockService.acquireLock(
          testHotelId,
          testRoomId,
          checkIn,
          checkOut,
          'tok-2-collision',
          900,
        ),
      ).rejects.toThrow();

      await roomLockService.releaseLock(testHotelId, testRoomId, checkIn, checkOut, token1);
    });
  });

  describe('3. SUNAT Validation & Multi-Tenant AI RAG Isolation', () => {
    it('should validate RUC & DNI syntax formats via SunatService', async () => {
      const ruc = await sunatService.validateRuc('20601234567');
      expect(ruc.estado).toBe('ACTIVO');
      expect(ruc.condicion).toBe('HABIDO');

      await expect(sunatService.validateRuc('123')).rejects.toThrow(BadRequestException);
      await expect(sunatService.validateDni('123')).rejects.toThrow(BadRequestException);
      await expect(sunatService.validateDni('45678912')).rejects.toThrow(NotFoundException);
    });

    it('should isolate dynamic RAG knowledge across hotels and detect human escalation', async () => {
      knowledgeBaseService.registerHotelKnowledge('tenant-a', [
        {
          id: 'a-spa',
          category: 'AMENITIES',
          question: '¿Cuentan con sauna privado?',
          answer: 'Sí, sauna seco y vapor disponible en el piso 5.',
          keywords: ['sauna', 'spa', 'vapor'],
        },
      ]);
      knowledgeBaseService.registerHotelKnowledge('tenant-b', [
        {
          id: 'b-heli',
          category: 'SERVICES',
          question: '¿Tienen helipuerto corporativo?',
          answer: 'Sí, contamos con helipuerto autorizado en la azotea.',
          keywords: ['helipuerto', 'helicoptero', 'azotea'],
        },
      ]);

      const aResults = await knowledgeBaseService.search('tenant-a', 'sauna vapor');
      expect(aResults.length).toBeGreaterThan(0);
      expect(aResults[0].content).toContain('sauna');

      const crossCheck = await knowledgeBaseService.search('tenant-a', 'helipuerto');
      expect(crossCheck.length).toBe(0);

      const escalation = await aiAgentService.processMessage(
        {
          tenantId: 'tenant-a',
          hotelId: 'tenant-a',
          hotelCode: 'TENANT-A',
          hotelName: 'Hotel Tenant A',
          databaseUrl: '',
          currency: 'PEN',
        },
        'user-e2e-esc',
        'Tengo un reclamo urgente, por favor comuníquenme con un recepcionista humano',
      );
      expect(escalation.escalatedToHuman).toBe(true);
    });
  });
});
