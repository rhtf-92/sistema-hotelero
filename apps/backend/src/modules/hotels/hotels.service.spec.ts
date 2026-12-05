import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { HotelsService } from './hotels.service';
import { DockerProvisionerService } from './docker-provisioner.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { CryptoService } from '../../core/security/crypto.service';
import { IUserPayload } from '../../core/interfaces';
import { HotelStatusDto } from './dto/company-hotel.dto';

describe('HotelsService (Empty DB, Multi-Currency, Container-per-Company & Full CRUD)', () => {
  let service: HotelsService;

  const actorSuperAdmin: IUserPayload = {
    userId: 'usr-sa-1',
    email: 'admin@hotel-pms.com',
    role: 'SUPERADMIN',
    fullName: 'Super Administrador Central',
    isGlobal: true,
    assignedHotelIds: ['*'],
  };

  const mockCatalogCurrencies = [
    { id: 'c-pen', code: 'PEN', name: 'Sol Peruano', symbol: 'S/', decimal_places: 2, exchange_rate_to_pen: 1.0, is_active: true },
    { id: 'c-usd', code: 'USD', name: 'Dólar Estadounidense', symbol: '$', decimal_places: 2, exchange_rate_to_pen: 3.75, is_active: true },
    { id: 'c-eur', code: 'EUR', name: 'Euro', symbol: '€', decimal_places: 2, exchange_rate_to_pen: 4.05, is_active: true },
  ];

  const mockControlPrisma: any = {
    company: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    hotel: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    currency: {
      findMany: jest.fn(),
    },
    hotelCurrency: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    tenantDatabaseMapping: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
    },
    subscriptionPlan: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    globalUser: {
      findUnique: jest.fn().mockResolvedValue({ id: 'usr-sa-1' }),
    },
    globalAuditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    $queryRawUnsafe: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn().mockImplementation(async (cb) => cb(mockControlPrisma)),
  };

  const mockConnectionManager = {
    getControlClient: jest.fn().mockReturnValue(mockControlPrisma),
    invalidateTenantCache: jest.fn().mockResolvedValue(undefined),
    evictHotelConnection: jest.fn().mockResolvedValue(undefined),
  };

  const mockCryptoService = {
    encrypt: jest.fn().mockReturnValue('encrypted_pass'),
    decrypt: jest.fn().mockReturnValue('pms_secure_pass123'),
  };

  const mockDockerProvisioner = {
    allocateAvailablePort: jest.fn().mockResolvedValue(5440),
    ensureCompanyContainer: jest.fn().mockImplementation(({ ruc, preferredPort }) =>
      Promise.resolve({
        containerName: `pms_company_pg_${ruc}`,
        containerId: `cid_${ruc}`,
        volumeName: `pms_company_vol_${ruc}`,
        host: 'localhost',
        port: preferredPort || 5440,
        status: 'RUNNING',
      }),
    ),
    createDatabaseInContainer: jest.fn().mockResolvedValue(undefined),
    pushTenantSchema: jest.fn().mockResolvedValue(undefined),
    dropDatabaseInContainer: jest.fn().mockResolvedValue(undefined),
    removeCompanyContainer: jest.fn().mockResolvedValue({
      containerRemoved: true,
      volumeRemoved: true,
    }),
    inspectContainerState: jest.fn().mockResolvedValue('running'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockControlPrisma.company.findMany.mockResolvedValue([]);
    mockControlPrisma.company.findFirst.mockResolvedValue(null);
    mockControlPrisma.company.findUnique.mockResolvedValue(null);
    mockControlPrisma.company.update.mockImplementation(({ where, data }: any) =>
      Promise.resolve({ id: where.id, ruc: '20601111222', razon_social: 'Inca Holding S.A.C.', ...data }),
    );
    mockControlPrisma.hotel.findMany.mockResolvedValue([]);
    mockControlPrisma.hotel.findFirst.mockResolvedValue(null);
    mockControlPrisma.hotel.findUnique.mockResolvedValue(null);
    mockControlPrisma.tenantDatabaseMapping.findMany.mockResolvedValue([]);
    mockControlPrisma.currency.findMany.mockImplementation(({ where }: any) => {
      const codes: string[] = where?.code?.in || [];
      return Promise.resolve(mockCatalogCurrencies.filter((c) => codes.includes(c.code)));
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HotelsService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
        { provide: CryptoService, useValue: mockCryptoService },
        { provide: DockerProvisionerService, useValue: mockDockerProvisioner },
      ],
    }).compile();

    service = module.get<HotelsService>(HotelsService);
  });

  // --------------------------------------------------------------------------
  // Empty DB Handling
  // --------------------------------------------------------------------------
  it('should return empty array for getDirectory when 0 hotels exist (no fake fallbacks)', async () => {
    const dir = await service.getDirectory();
    expect(dir).toEqual([]);
  });

  it('should return zero counts and empty arrays for getCentralMetrics when DB is empty', async () => {
    const metrics = await service.getCentralMetrics();
    expect(metrics.companiesCount).toBe(0);
    expect(metrics.hotelsCount).toBe(0);
    expect(metrics.mappingsCount).toBe(0);
    expect(metrics.activeDatabases).toBe(0);
    expect(metrics.hotels).toEqual([]);
    expect(metrics.plans).toEqual([]);
  });

  it('should return empty array for getCompaniesWithHotels when 0 companies exist (no fake fallbacks)', async () => {
    const companies = await service.getCompaniesWithHotels();
    expect(companies).toEqual([]);
  });

  it('should throw NotFoundException in getHotelDetails when DB has 0 hotels', async () => {
    await expect(service.getHotelDetails('hotel-cusco')).rejects.toThrow(NotFoundException);
  });

  it('should throw BadRequestException in provisionHotel when 0 companies exist and no company info provided', async () => {
    await expect(service.provisionHotel({ code: 'NEW-01', name: 'New Hotel' })).rejects.toThrow(
      BadRequestException,
    );
  });

  // --------------------------------------------------------------------------
  // Container-per-Company Provisioning & Multi-Currency
  // --------------------------------------------------------------------------
  it('should provision a new company with a dedicated Docker container + multi-currency hotel (PEN + USD @ 3.75)', async () => {
    mockControlPrisma.company.create.mockResolvedValueOnce({
      id: 'comp-1',
      ruc: '20601111222',
      razon_social: 'Inca Holding S.A.C.',
      db_container_status: 'PROVISIONING',
    });
    mockControlPrisma.hotel.create.mockResolvedValueOnce({
      id: 'hotel-aqp-1',
      company_id: 'comp-1',
      code: 'AQP-01',
      name: 'Hotel Arequipa Colonial',
      city: 'Arequipa',
      default_currency: 'PEN',
      settings: { supportedCurrencies: ['PEN', 'USD'], frontendPort: 3004 },
    });

    const result = await service.provisionHotel(
      {
        companyName: 'Inca Holding S.A.C.',
        companyRuc: '20601111222',
        code: 'AQP-01',
        name: 'Hotel Arequipa Colonial',
        city: 'Arequipa',
        defaultCurrency: 'PEN',
        supportedCurrencies: ['PEN', 'USD'],
        exchangeRates: { USD: 3.75 },
      },
      actorSuperAdmin,
    );

    expect(result.status).toBe('PROVISIONED');
    expect(result.dbContainerName).toBe('pms_company_pg_20601111222');
    expect(result.dbPort).toBe(5440);
    expect(result.container.isDedicated).toBe(true);
    expect(result.defaultCurrency).toBe('PEN');
    expect(result.supportedCurrencies).toEqual(['PEN', 'USD']);
    expect(result.currencies[1]).toMatchObject({ code: 'USD', isDefault: false, exchangeRate: 3.75 });

    expect(mockDockerProvisioner.allocateAvailablePort).toHaveBeenCalled();
    expect(mockDockerProvisioner.ensureCompanyContainer).toHaveBeenCalledWith(
      expect.objectContaining({ ruc: '20601111222', preferredPort: 5440 }),
    );
    expect(mockDockerProvisioner.createDatabaseInContainer).toHaveBeenCalledWith(
      'pms_company_pg_20601111222',
      'pms_admin',
      'pms_tenant_aqp_01',
    );
    expect(mockDockerProvisioner.pushTenantSchema).toHaveBeenCalledWith(
      expect.stringContaining('localhost:5440/pms_tenant_aqp_01'),
    );
    expect(mockControlPrisma.hotelCurrency.upsert).toHaveBeenCalledTimes(2);
    expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'HOTEL_PROVISIONED', entity: 'Hotel' }),
      }),
    );
  });

  it('should provision a 2nd hotel INSIDE the SAME company Docker container and port (no 2nd container)', async () => {
    mockControlPrisma.company.findUnique.mockResolvedValueOnce({
      id: 'comp-1',
      ruc: '20601111222',
      razon_social: 'Inca Holding S.A.C.',
      db_container_name: 'pms_company_pg_20601111222',
      db_container_id: 'cid_20601111222',
      db_volume_name: 'pms_company_vol_20601111222',
      db_host: 'localhost',
      db_port: 5440,
      db_user: 'pms_admin',
      db_password_encrypted: 'encrypted_pass',
      db_container_status: 'RUNNING',
    });
    mockControlPrisma.hotel.create.mockResolvedValueOnce({
      id: 'hotel-aqp-2',
      company_id: 'comp-1',
      code: 'AQP-02',
      name: 'Hotel Arequipa Yanahuara',
      city: 'Arequipa',
      default_currency: 'PEN',
      settings: { supportedCurrencies: ['PEN'], frontendPort: 3005 },
    });

    const result = await service.provisionHotel(
      {
        companyId: 'comp-1',
        code: 'AQP-02',
        name: 'Hotel Arequipa Yanahuara',
        city: 'Arequipa',
        defaultCurrency: 'PEN',
      },
      actorSuperAdmin,
    );

    expect(mockDockerProvisioner.allocateAvailablePort).not.toHaveBeenCalled();
    expect(mockDockerProvisioner.ensureCompanyContainer).toHaveBeenCalledWith(
      expect.objectContaining({ ruc: '20601111222', preferredPort: 5440 }),
    );
    expect(mockDockerProvisioner.createDatabaseInContainer).toHaveBeenCalledWith(
      'pms_company_pg_20601111222',
      'pms_admin',
      'pms_tenant_aqp_02',
    );
    expect(result.dbContainerName).toBe('pms_company_pg_20601111222');
    expect(result.dbPort).toBe(5440);
  });

  it('should reject invalid currency codes during hotel provisioning', async () => {
    mockControlPrisma.company.create.mockResolvedValueOnce({
      id: 'comp-1',
      ruc: '20601111222',
      razon_social: 'Inca Holding S.A.C.',
    });

    await expect(
      service.provisionHotel({
        companyName: 'Inca Holding S.A.C.',
        code: 'BAD-01',
        name: 'Hotel Bad Currency',
        defaultCurrency: 'PEN',
        supportedCurrencies: ['PEN', 'FAKE'],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(mockDockerProvisioner.ensureCompanyContainer).not.toHaveBeenCalled();
  });

  it('should update hotel currencies atomically (adding EUR and updating exchange rates)', async () => {
    mockControlPrisma.hotel.findFirst.mockResolvedValueOnce({
      id: 'hotel-aqp-1',
      code: 'AQP-01',
      name: 'Hotel Arequipa Colonial',
      default_currency: 'PEN',
      settings: { supportedCurrencies: ['PEN', 'USD'] },
      currencies: [],
    });
    mockControlPrisma.hotel.update.mockResolvedValueOnce({
      id: 'hotel-aqp-1',
      code: 'AQP-01',
      default_currency: 'PEN',
    });

    const updated = await service.updateHotelCurrencies('hotel-aqp-1', {
      defaultCurrency: 'PEN',
      supportedCurrencies: ['PEN', 'USD', 'EUR'],
      exchangeRates: { USD: 3.78, EUR: 4.1 },
    });

    expect(updated.defaultCurrency).toBe('PEN');
    expect(updated.supportedCurrencies).toEqual(['PEN', 'USD', 'EUR']);
    expect(updated.currencies.find((c) => c.code === 'EUR')).toMatchObject({
      code: 'EUR',
      symbol: '€',
      exchangeRate: 4.1,
      isDefault: false,
    });
    expect(mockControlPrisma.$transaction).toHaveBeenCalled();
    expect(mockControlPrisma.hotelCurrency.upsert).toHaveBeenCalledTimes(3);
  });

  // --------------------------------------------------------------------------
  // Full CRUD: Companies (Create, Edit, Delete, Provision Container)
  // --------------------------------------------------------------------------
  describe('Companies CRUD & Container Lifecycle', () => {
    it('should update company details and write COMPANY_UPDATED audit log', async () => {
      mockControlPrisma.company.findUnique.mockResolvedValueOnce({
        id: 'comp-1',
        ruc: '20601111222',
        razon_social: 'Old Name',
        legal_name: 'Old Name',
        is_active: true,
      });
      mockControlPrisma.company.update.mockResolvedValueOnce({
        id: 'comp-1',
        ruc: '20601111222',
        razon_social: 'Inca Luxury Holding S.A.C.',
        legal_name: 'Inca Luxury Holding S.A.C.',
        email: 'ceo@incaluxury.pe',
        is_active: true,
        updatedAt: new Date(),
      });

      const updated = await service.updateCompany(
        'comp-1',
        { razonSocial: 'Inca Luxury Holding S.A.C.', email: 'ceo@incaluxury.pe' },
        actorSuperAdmin,
      );

      expect(updated.razonSocial).toBe('Inca Luxury Holding S.A.C.');
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'COMPANY_UPDATED', entity: 'Company' }),
        }),
      );
    });

    it('should delete dedicated company: evict hotel pools, remove Docker container & volume, and audit', async () => {
      mockControlPrisma.company.findUnique.mockResolvedValueOnce({
        id: 'comp-1',
        ruc: '20601111222',
        razon_social: 'Inca Holding S.A.C.',
        db_container_name: 'pms_company_pg_20601111222',
        db_volume_name: 'pms_company_vol_20601111222',
        hotels: [
          { id: 'h-1', code: 'AQP-01', tenant_mapping: { db_name: 'pms_tenant_aqp_01', db_container_name: 'pms_company_pg_20601111222' } },
          { id: 'h-2', code: 'AQP-02', tenant_mapping: { db_name: 'pms_tenant_aqp_02', db_container_name: 'pms_company_pg_20601111222' } },
        ],
      });
      mockControlPrisma.company.delete.mockResolvedValueOnce({ id: 'comp-1' });

      const res = await service.deleteCompany('comp-1', actorSuperAdmin);

      expect(res).toEqual({
        deleted: true,
        id: 'comp-1',
        razonSocial: 'Inca Holding S.A.C.',
        hotelsRemoved: 2,
        containerRemoved: true,
        volumeRemoved: true,
      });
      expect(mockConnectionManager.evictHotelConnection).toHaveBeenCalledTimes(2);
      expect(mockDockerProvisioner.removeCompanyContainer).toHaveBeenCalledWith(
        'pms_company_pg_20601111222',
        'pms_company_vol_20601111222',
      );
      expect(mockControlPrisma.company.delete).toHaveBeenCalledWith({ where: { id: 'comp-1' } });
    });

    it('should delete legacy shared company by dropping only its pms_tenant_* DBs (NEVER removing pms_postgres)', async () => {
      mockControlPrisma.company.findUnique.mockResolvedValueOnce({
        id: 'comp-legacy',
        ruc: '20609999999',
        razon_social: 'Legacy Hotel SAC',
        db_container_name: null,
        db_volume_name: null,
        hotels: [
          { id: 'h-leg', code: 'LEG-01', tenant_mapping: { db_name: 'pms_tenant_leg_01', db_user: 'pms_admin', db_container_name: null } },
        ],
      });
      mockControlPrisma.company.delete.mockResolvedValueOnce({ id: 'comp-legacy' });

      const res = await service.deleteCompany('comp-legacy', actorSuperAdmin);

      expect(res.containerRemoved).toBe(false);
      expect(mockDockerProvisioner.removeCompanyContainer).not.toHaveBeenCalled();
      expect(mockDockerProvisioner.dropDatabaseInContainer).toHaveBeenCalledWith(
        'pms_postgres',
        'pms_admin',
        'pms_tenant_leg_01',
      );
    });

    it('should provision a dedicated container for an existing legacy company and migrate its hotel DBs', async () => {
      mockControlPrisma.company.findUnique.mockResolvedValueOnce({
        id: 'comp-selva',
        ruc: '20612548754',
        razon_social: 'Resort Selva EIRL',
        db_container_name: null,
        db_port: null,
        hotels: [
          { id: 'h-hsh', code: 'HSH-01', tenant_mapping: { db_name: 'pms_tenant_hsh_01' } },
        ],
      });
      mockControlPrisma.company.update.mockResolvedValueOnce({
        id: 'comp-selva',
        ruc: '20612548754',
        razon_social: 'Resort Selva EIRL',
        db_container_name: 'pms_company_pg_20612548754',
        db_port: 5440,
      });

      const res = await service.provisionCompanyContainer('comp-selva', actorSuperAdmin);

      expect(res.hotelsMigrated).toBe(1);
      expect(res.container.name).toBe('pms_company_pg_20612548754');
      expect(mockDockerProvisioner.createDatabaseInContainer).toHaveBeenCalledWith(
        'pms_company_pg_20612548754',
        'pms_admin',
        'pms_tenant_hsh_01',
      );
      expect(mockDockerProvisioner.pushTenantSchema).toHaveBeenCalled();
      expect(mockConnectionManager.evictHotelConnection).toHaveBeenCalledWith('h-hsh', 'HSH-01');
    });
  });

  // --------------------------------------------------------------------------
  // Full CRUD: Hotels (Edit & Delete)
  // --------------------------------------------------------------------------
  describe('Hotels CRUD (Edit & Delete)', () => {
    it('should update hotel metadata/settings, invalidate cache, and record HOTEL_UPDATED audit', async () => {
      mockControlPrisma.hotel.findFirst.mockResolvedValueOnce({
        id: 'h-1',
        company_id: 'comp-1',
        code: 'AQP-01',
        name: 'Old Hotel',
        city: 'Arequipa',
        address: 'Av. 1',
        default_currency: 'PEN',
        status: 'ACTIVE',
        settings: { roomsCount: 20, frontendPort: 3004 },
        currencies: [],
      });
      mockControlPrisma.hotel.update.mockResolvedValueOnce({
        id: 'h-1',
        company_id: 'comp-1',
        code: 'AQP-01',
        name: 'Hotel Arequipa Premium',
        trade_name: 'Hotel Arequipa Premium',
        city: 'Arequipa',
        address: 'Plaza de Armas 101',
        ruc: '20601111222',
        timezone: 'America/Lima',
        default_currency: 'PEN',
        status: 'SUSPENDED',
        settings: { roomsCount: 35, frontendPort: 3004 },
        currencies: [],
        updatedAt: new Date(),
      });

      const updated = await service.updateHotel(
        'h-1',
        { name: 'Hotel Arequipa Premium', roomsCount: 35, status: HotelStatusDto.SUSPENDED },
        actorSuperAdmin,
      );

      expect(updated.name).toBe('Hotel Arequipa Premium');
      expect(updated.status).toBe('SUSPENDED');
      expect(updated.roomsCount).toBe(35);
      expect(mockConnectionManager.evictHotelConnection).toHaveBeenCalledWith('h-1', 'AQP-01');
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'HOTEL_UPDATED', entity: 'Hotel' }),
        }),
      );
    });

    it('should reject hotel update when new code conflicts with another hotel', async () => {
      mockControlPrisma.hotel.findFirst.mockResolvedValueOnce({
        id: 'h-1',
        code: 'AQP-01',
        settings: {},
        currencies: [],
      });
      mockControlPrisma.hotel.findUnique.mockResolvedValueOnce({ id: 'h-other', code: 'AQP-02' });

      await expect(
        service.updateHotel('h-1', { code: 'AQP-02' }, actorSuperAdmin),
      ).rejects.toThrow(ConflictException);
    });

    it('should delete hotel: evict pool, drop pms_tenant_* DB in company container, delete Control Plane record & audit', async () => {
      mockControlPrisma.hotel.findFirst.mockResolvedValueOnce({
        id: 'h-2',
        company_id: 'comp-1',
        code: 'AQP-02',
        name: 'Hotel Arequipa Yanahuara',
        company: {
          db_container_name: 'pms_company_pg_20601111222',
          db_user: 'pms_admin',
        },
        tenant_mapping: {
          db_name: 'pms_tenant_aqp_02',
          db_user: 'pms_admin',
          db_container_name: 'pms_company_pg_20601111222',
        },
      });
      mockControlPrisma.hotel.delete.mockResolvedValueOnce({ id: 'h-2' });

      const res = await service.deleteHotel('h-2', actorSuperAdmin);

      expect(res).toEqual({
        deleted: true,
        id: 'h-2',
        code: 'AQP-02',
        name: 'Hotel Arequipa Yanahuara',
        droppedDatabase: 'pms_tenant_aqp_02',
        containerName: 'pms_company_pg_20601111222',
      });
      expect(mockConnectionManager.evictHotelConnection).toHaveBeenCalledWith('h-2', 'AQP-02');
      expect(mockDockerProvisioner.dropDatabaseInContainer).toHaveBeenCalledWith(
        'pms_company_pg_20601111222',
        'pms_admin',
        'pms_tenant_aqp_02',
      );
      expect(mockControlPrisma.hotel.delete).toHaveBeenCalledWith({ where: { id: 'h-2' } });
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'HOTEL_DELETED', entity: 'Hotel' }),
        }),
      );
    });
  });
});
