import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PlatformSettingsService } from './platform-settings.service';
import { IUserPayload } from '../../core/interfaces';

describe('PlatformSettingsService (White-Label Branding, Logo Security, Diagnostics & SaaS Plans)', () => {
  let service: PlatformSettingsService;
  let mockControlPrisma: any;

  const actorSuperAdmin: IUserPayload = {
    userId: 'sa-1',
    email: 'admin@hotel-pms.com',
    role: 'SUPERADMIN',
    fullName: 'Super Administrador Central',
    isGlobal: true,
    assignedHotelIds: ['*'],
  };

  // Valid 1x1 transparent PNG in base64
  const VALID_1X1_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const baseRow = {
    id: 'ps-global-1',
    code: 'GLOBAL',
    platform_name: 'Plataforma PMS',
    platform_short_name: 'PMS',
    platform_tagline: 'Consola Central',
    platform_description: null,
    logo_url: null,
    logo_dark_url: null,
    favicon_url: null,
    primary_color: '#F59E0B',
    company_legal_name: null,
    company_ruc: null,
    support_email: null,
    support_phone: null,
    website_url: null,
    address: null,
    footer_text: `© ${new Date().getFullYear()} Plataforma PMS`,
    terms_url: null,
    privacy_url: null,
    default_timezone: 'America/Lima',
    default_currency: 'PEN',
    solar_day_start_hour: 6,
    solar_night_start_hour: 18,
    session_timeout_minutes: 480,
    enforce_strong_passwords: true,
    maintenance_mode: false,
    maintenance_message: null,
    updatedAt: new Date('2026-11-27T12:00:00Z'),
  };

  beforeEach(() => {
    mockControlPrisma = {
      platformSetting: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation(({ update, create }) =>
          Promise.resolve({
            ...baseRow,
            ...(create || {}),
            ...(update || {}),
            updatedAt: new Date(),
          }),
        ),
        count: jest.fn().mockResolvedValue(1),
      },
      subscriptionPlan: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'plan-1',
            name: 'Enterprise Multi-Property',
            max_hotels: 10,
            max_rooms_per_hotel: 150,
            price: 499,
            features: ['Contenedor dedicado', 'SUNAT UBL 2.1'],
            is_active: true,
            subscriptions: [{ id: 'sub-1', status: 'ACTIVE' }],
            _count: { subscriptions: 1 },
            createdAt: new Date(),
          },
        ]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'plan-new', ...data, createdAt: new Date() }),
        ),
        update: jest.fn().mockImplementation(({ where, data }) =>
          Promise.resolve({
            id: where.id,
            name: data.name ?? 'Enterprise',
            max_hotels: data.max_hotels ?? 10,
            max_rooms_per_hotel: data.max_rooms_per_hotel ?? 100,
            price: data.price ?? 299,
            features: data.features ?? [],
            is_active: data.is_active ?? true,
            subscriptions: [],
            _count: { subscriptions: 0 },
            createdAt: new Date(),
          }),
        ),
        delete: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(2),
      },
      company: { count: jest.fn().mockResolvedValue(1) },
      hotel: { count: jest.fn().mockResolvedValue(1) },
      globalUser: {
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue({ id: 'sa-1' }),
      },
      companyUser: { count: jest.fn().mockResolvedValue(2) },
      role: { count: jest.fn().mockResolvedValue(5) },
      userProfile: { count: jest.fn().mockResolvedValue(4) },
      permission: { count: jest.fn().mockResolvedValue(28) },
      globalAuditLog: {
        count: jest.fn().mockResolvedValue(42),
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      currency: {
        findUnique: jest.fn().mockResolvedValue({
          code: 'USD',
          rate_source: 'SUNAT_OFICIAL',
          last_synced_at: new Date('2026-11-27T10:00:00Z'),
          sell_rate: 3.755,
          exchange_rate_to_pen: 3.755,
        }),
      },
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };

    const mockConnectionManager: any = {
      getControlClient: () => mockControlPrisma,
    };

    service = new PlatformSettingsService(mockConnectionManager);
  });

  describe('getSettings & auto-initialization', () => {
    it('auto-creates GLOBAL singleton when missing and caches subsequent reads', async () => {
      const first = await service.getSettings();
      expect(first.code).toBe('GLOBAL');
      expect(first.platformName).toBe('Plataforma PMS');
      expect(first.platformShortName).toBe('PMS');
      expect(first.platformTagline).toBe('Consola Central');
      expect(first.footerText).toBe(`© ${new Date().getFullYear()} Plataforma PMS`);
      expect(first.primaryColor).toBe('#F59E0B');
      expect(mockControlPrisma.platformSetting.upsert).toHaveBeenCalledTimes(1);

      const second = await service.getSettings();
      expect(second.platformName).toBe('Plataforma PMS');
      expect(mockControlPrisma.platformSetting.findUnique).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateSettings', () => {
    it('updates branding fields, invalidates cache, and writes GlobalAuditLog', async () => {
      mockControlPrisma.platformSetting.findUnique.mockResolvedValueOnce(baseRow);

      const updated = await service.updateSettings(
        {
          platformName: 'AndesCloud PMS',
          supportEmail: 'soporte@andescloud.pe',
          footerText: '© 2026 AndesCloud',
          solarDayStartHour: 7,
          solarNightStartHour: 19,
        },
        actorSuperAdmin,
        '127.0.0.1',
      );

      expect(updated.platformName).toBe('AndesCloud PMS');
      expect(updated.supportEmail).toBe('soporte@andescloud.pe');
      expect(updated.footerText).toBe('© 2026 AndesCloud');
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'PLATFORM_SETTINGS_UPDATED',
            entity: 'PlatformSetting',
          }),
        }),
      );
    });

    it('rejects invalid solar hours (day >= night)', async () => {
      mockControlPrisma.platformSetting.findUnique.mockResolvedValueOnce(baseRow);

      await expect(
        service.updateSettings({ solarDayStartHour: 20, solarNightStartHour: 18 }, actorSuperAdmin),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('uploadLogo (security & size validation)', () => {
    it('accepts valid 1x1 PNG base64 Data URL and records audit log', async () => {
      const res = await service.uploadLogo(
        { variant: 'light', dataUrl: VALID_1X1_PNG_DATA_URL },
        actorSuperAdmin,
      );

      expect(res.logoUrl).toBe(VALID_1X1_PNG_DATA_URL);
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'PLATFORM_LOGO_UPDATED' }),
        }),
      );
    });

    it('resets logo to null when dataUrl is null', async () => {
      const res = await service.uploadLogo({ variant: 'dark', dataUrl: null }, actorSuperAdmin);
      expect(res.logoDarkUrl).toBeNull();
    });

    it('strictly rejects SVG / XSS payloads with BadRequestException (HTTP 400)', async () => {
      const svgPayload =
        'data:image/svg+xml;base64,' +
        Buffer.from('<svg onload="alert(1)"><script>evil()</script></svg>').toString('base64');

      await expect(
        service.uploadLogo({ variant: 'light', dataUrl: svgPayload }, actorSuperAdmin),
      ).rejects.toThrow(BadRequestException);

      // Spoofed SVG disguised as PNG data URL
      const spoofedPng =
        'data:image/png;base64,' +
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');

      await expect(
        service.uploadLogo({ variant: 'light', dataUrl: spoofedPng }, actorSuperAdmin),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects images larger than 1.5MB with BadRequestException', async () => {
      const oversized = 'data:image/png;base64,' + Buffer.alloc(1.6 * 1024 * 1024, 1).toString('base64');

      await expect(
        service.uploadLogo({ variant: 'light', dataUrl: oversized }, actorSuperAdmin),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getDiagnostics', () => {
    it('returns live controlDb latency, entity counts, SUNAT FX sync metadata, and uptime', async () => {
      const diag = await service.getDiagnostics();

      expect(diag.controlDb.status).toBe('HEALTHY');
      expect(typeof diag.controlDb.latencyMs).toBe('number');
      expect(['CONNECTED', 'UNAVAILABLE']).toContain(diag.redis.status);
      expect(diag.counts.companies).toBe(1);
      expect(diag.counts.permissions).toBe(28);
      expect(diag.counts.plans).toBe(2);
      expect(diag.latestCurrencySync?.rateSource).toBe('SUNAT_OFICIAL');
      expect(diag.latestCurrencySync?.usdSellRate).toBe(3.755);
      expect(diag.nodeVersion).toBe(process.version);
    });
  });

  describe('SaaS Subscription Plans CRUD', () => {
    it('lists, creates, updates, and deletes plans while blocking deletion of plans with active subscriptions', async () => {
      const plans = await service.listPlans();
      expect(plans).toHaveLength(1);
      expect(plans[0].activeSubscriptionsCount).toBe(1);

      const created = await service.createPlan(
        {
          name: 'Starter Boutique',
          maxHotels: 2,
          maxRoomsPerHotel: 40,
          price: 149,
          features: ['Soporte laboral'],
        },
        actorSuperAdmin,
      );
      expect(created.name).toBe('Starter Boutique');
      expect(created.price).toBe(149);

      // Blocked delete if plan has active subscriptions
      mockControlPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce({
        id: 'plan-1',
        name: 'Enterprise Multi-Property',
        subscriptions: [{ id: 'sub-1' }],
        _count: { subscriptions: 1 },
      });
      await expect(service.deletePlan('plan-1', actorSuperAdmin)).rejects.toThrow(ConflictException);

      // Blocked delete if plan has historical (non-active) subscriptions (prevents FK P2003 500)
      mockControlPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce({
        id: 'plan-hist',
        name: 'Legacy Plan',
        subscriptions: [],
        _count: { subscriptions: 3 },
      });
      await expect(service.deletePlan('plan-hist', actorSuperAdmin)).rejects.toThrow(ConflictException);

      // Clean delete when no active or historical subscriptions
      mockControlPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce({
        id: 'plan-new',
        name: 'Starter Boutique',
        subscriptions: [],
        _count: { subscriptions: 0 },
      });
      const deleted = await service.deletePlan('plan-new', actorSuperAdmin);
      expect(deleted.deleted).toBe(true);

      // 404 when missing
      mockControlPrisma.subscriptionPlan.findUnique.mockResolvedValueOnce(null);
      await expect(service.deletePlan('missing', actorSuperAdmin)).rejects.toThrow(NotFoundException);
    });
  });
});
