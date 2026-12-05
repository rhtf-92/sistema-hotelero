import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';

describe('AuthService (Strict DB-Only Multi-Tenant IAM + Profile/Role/Modules)', () => {
  let service: AuthService;
  let jwtService: JwtService;

  const superAdminHash = bcrypt.hashSync('SuperAdmin2026!', 10);
  const auditorHash = bcrypt.hashSync('Auditor2026!', 10);
  const companyAdminHash = bcrypt.hashSync('Company2026!', 10);
  const gerenteHash = bcrypt.hashSync('GerenteReal2026!', 10);
  const housekeepingHash = bcrypt.hashSync('House2026!', 10);

  const mockSuperAdminRecord = {
    id: 'usr-global-1',
    email: 'admin@hotel-pms.com',
    password_hash: superAdminHash,
    full_name: 'Super Administrador Central',
    role: 'SUPERADMIN',
    is_active: true,
    role_id: 'role-superadmin',
    profile_id: 'profile-global',
    rbac_role: {
      id: 'role-superadmin',
      code: 'SUPERADMIN',
      name: 'Super Administrador',
      is_active: true,
      permissions: [
        { permission: { code: 'users.read' } },
        { permission: { code: 'users.create' } },
      ],
    },
    profile: {
      id: 'profile-global',
      code: 'SUPERADMIN_GLOBAL',
      name: 'Perfil Super Administrador Global',
      scope: 'GLOBAL',
      allowed_modules: ['dashboard', 'companies', 'hotels', 'iam', 'audit', 'settings'],
      is_active: true,
      roles: [
        {
          role: {
            is_active: true,
            permissions: [{ permission: { code: 'audit.read' } }],
          },
        },
      ],
    },
    direct_permissions: [
      { effect: 'ALLOW', permission: { code: 'system.settings' } },
    ],
  };

  const mockRestrictedAuditorRecord = {
    id: 'usr-auditor-1',
    email: 'auditor@hotel-pms.com',
    password_hash: auditorHash,
    full_name: 'Auditor Restringido',
    role: 'GLOBAL_ADMIN',
    is_active: true,
    role_id: 'role-auditor',
    profile_id: 'profile-auditor',
    rbac_role: {
      id: 'role-auditor',
      code: 'AUDIT_VIEWER',
      name: 'Auditor de Plataforma',
      is_active: true,
      permissions: [{ permission: { code: 'audit.read' } }],
    },
    profile: {
      id: 'profile-auditor',
      code: 'PROFILE_AUDIT',
      name: 'Perfil Auditoría',
      scope: 'HOLDING',
      allowed_modules: ['dashboard', 'audit'],
      is_active: true,
      roles: [],
    },
    direct_permissions: [],
  };

  const mockControlPrisma = {
    globalUser: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    companyUser: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    globalAuditLog: {
      create: jest.fn().mockResolvedValue({}),
    },
    hotel: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const mockTenantPrisma = {
    tenantUser: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    tenantAuditLog: {
      create: jest.fn().mockResolvedValue({}),
    },
  };

  const mockConnectionManager = {
    getControlClient: jest.fn().mockReturnValue(mockControlPrisma),
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
    resolveTenantContext: jest.fn().mockImplementation((hotelId: string) => ({
      tenantId: hotelId,
      hotelId,
      hotelCode: hotelId.toUpperCase(),
      hotelName: `Hotel ${hotelId}`,
      companyId: 'comp-1',
      companyName: 'Corporación Demo SAC',
      databaseUrl: `postgresql://postgres:postgres@localhost:5440/${hotelId}`,
    })),
  };

  const mockJwtService = {
    sign: jest.fn().mockReturnValue('mock-jwt-token-xyz'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    mockControlPrisma.globalUser.findUnique.mockImplementation(({ where }) => {
      if (where.email === 'admin@hotel-pms.com' || where.id === 'usr-global-1') {
        return Promise.resolve(mockSuperAdminRecord);
      }
      if (where.email === 'auditor@hotel-pms.com' || where.id === 'usr-auditor-1') {
        return Promise.resolve(mockRestrictedAuditorRecord);
      }
      return Promise.resolve(null);
    });

    mockControlPrisma.hotel.findFirst.mockResolvedValue({ id: 'hotel-cusco' });
    mockControlPrisma.hotel.findMany.mockResolvedValue([{ id: 'hotel-cusco' }]);
    mockControlPrisma.companyUser.findUnique.mockImplementation(({ where }) => {
      if (where.email === 'corp@nessus.com' || where.id === 'usr-company-1') {
        return Promise.resolve({
          id: 'usr-company-1',
          company_id: 'comp-1',
          email: 'corp@nessus.com',
          password_hash: companyAdminHash,
          full_name: 'SuperAdmin Empresa',
          phone: '+51 999111222',
          role: 'COMPANY_SUPERADMIN',
          is_active: true,
          theme_preference: 'light',
          password_changed_at: null,
          last_login_at: new Date('2026-12-01T10:00:00Z'),
          company: {
            razon_social: 'Corporación Demo SAC',
            hotels: [
              { id: 'hotel-cusco', code: 'HSH', name: 'Hotel Cusco', city: 'Cusco' },
            ],
          },
        });
      }
      return Promise.resolve(null);
    });

    mockTenantPrisma.tenantUser.findUnique.mockImplementation(({ where }) => {
      if (where.email === 'gerente@hotel-cusco.com' || where.id === 'usr-tenant-cusco-1') {
        return Promise.resolve({
          id: 'usr-tenant-cusco-1',
          email: 'gerente@hotel-cusco.com',
          password_hash: gerenteHash,
          full_name: 'Gerente Cusco',
          role: 'GERENTE',
          is_active: true,
        });
      }
      if (where.email === 'hk@hotel-cusco.com' || where.id === 'usr-tenant-hk-1') {
        return Promise.resolve({
          id: 'usr-tenant-hk-1',
          email: 'hk@hotel-cusco.com',
          password_hash: housekeepingHash,
          full_name: 'Ana Housekeeping',
          role: 'HOUSEKEEPING',
          is_active: true,
        });
      }
      return Promise.resolve(null);
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
        { provide: JwtService, useValue: mockJwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should authenticate Global SuperAdmin with profileScope, allowedModules, and effective permissions', async () => {
    const result = await service.login(
      {
        email: 'admin@hotel-pms.com',
        password: 'SuperAdmin2026!',
      },
      '127.0.0.1',
    );

    expect(result.accessToken).toEqual('mock-jwt-token-xyz');
    expect(result.user.role).toEqual('SUPERADMIN');
    expect(result.user.isGlobal).toBe(true);
    expect(result.user.tokenScope).toEqual('HQ');
    expect(result.user.isActive).toBe(true);
    expect(result.user.roleId).toEqual('role-superadmin');
    expect(result.user.roleName).toEqual('Super Administrador');
    expect(result.user.profileId).toEqual('profile-global');
    expect(result.user.profileName).toEqual('Perfil Super Administrador Global');
    expect(result.user.profileScope).toEqual('GLOBAL');
    expect(result.user.allowedModules).toEqual([
      'dashboard',
      'companies',
      'hotels',
      'iam',
      'audit',
      'settings',
    ]);
    expect(result.user.permissions).toEqual([
      'audit.read',
      'system.settings',
      'users.create',
      'users.read',
    ]);
    expect(mockControlPrisma.globalUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'usr-global-1' },
        data: expect.objectContaining({
          last_login_at: expect.any(Date),
          last_login_ip: '127.0.0.1',
        }),
      }),
    );
    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'usr-global-1',
        tokenScope: 'HQ',
        profileScope: 'GLOBAL',
        allowedModules: ['dashboard', 'companies', 'hotels', 'iam', 'audit', 'settings'],
        permissions: ['audit.read', 'system.settings', 'users.create', 'users.read'],
      }),
    );
  });

  it('should return exact restricted profileScope, allowedModules, and permissions for custom global user', async () => {
    const result = await service.login({
      email: 'auditor@hotel-pms.com',
      password: 'Auditor2026!',
    });

    expect(result.user.role).toEqual('AUDIT_VIEWER');
    expect(result.user.roleName).toEqual('Auditor de Plataforma');
    expect(result.user.profileName).toEqual('Perfil Auditoría');
    expect(result.user.profileScope).toEqual('HOLDING');
    expect(result.user.allowedModules).toEqual(['dashboard', 'audit']);
    expect(result.user.permissions).toEqual(['audit.read']);

    const me = await service.getCurrentProfile({
      userId: 'usr-auditor-1',
      email: 'auditor@hotel-pms.com',
      role: 'AUDIT_VIEWER',
      isGlobal: true,
      assignedHotelIds: ['*'],
    });
    expect(me.profileScope).toEqual('HOLDING');
    expect(me.allowedModules).toEqual(['dashboard', 'audit']);
    expect(me.permissions).toEqual(['audit.read']);
    expect(me.isActive).toBe(true);
  });

  it('should reject legacy hardcoded demo credentials (Admin123!, Gerente123!, Recepcion123!) and block TenantUsers from HQ login', async () => {
    await expect(
      service.login({
        email: 'admin@hotel-pms.com',
        password: 'Admin123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    // TenantUser attempting HQ login without hotelId/hotelCode is strictly forbidden (403)
    await expect(
      service.login({
        email: 'gerente@hotel-cusco.com',
        password: 'GerenteReal2026!',
      }),
    ).rejects.toThrow(ForbiddenException);

    // TenantUser with explicit authScope: 'HQ' is strictly forbidden (403)
    await expect(
      service.login({
        email: 'gerente@hotel-cusco.com',
        password: 'GerenteReal2026!',
        authScope: 'HQ',
      }),
    ).rejects.toThrow(ForbiddenException);

    // TenantUser with wrong demo password on HOTEL scope is rejected (401)
    await expect(
      service.login({
        email: 'gerente@hotel-cusco.com',
        password: 'Gerente123!',
        hotelId: 'hotel-cusco',
      }),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      service.login({
        email: 'recepcion@hotel-cusco.com',
        password: 'Recepcion123!',
        hotelId: 'hotel-cusco',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should reject deactivated Global User on login and on /auth/me', async () => {
    mockControlPrisma.globalUser.findUnique.mockResolvedValueOnce({
      ...mockSuperAdminRecord,
      is_active: false,
    });

    await expect(
      service.login({
        email: 'admin@hotel-pms.com',
        password: 'SuperAdmin2026!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    mockControlPrisma.globalUser.findUnique.mockResolvedValueOnce({
      ...mockSuperAdminRecord,
      is_active: false,
    });

    await expect(
      service.getCurrentProfile({
        userId: 'usr-global-1',
        email: 'admin@hotel-pms.com',
        role: 'SUPERADMIN',
        isGlobal: true,
        assignedHotelIds: ['*'],
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should authenticate real Tenant Users with standardized HOTEL profileScope, allowedModules, and permissions', async () => {
    const gerenteRes = await service.login({
      email: 'gerente@hotel-cusco.com',
      password: 'GerenteReal2026!',
      hotelId: 'hotel-cusco',
    });

    expect(gerenteRes.user.role).toEqual('GERENTE');
    expect(gerenteRes.user.isGlobal).toBe(false);
    expect(gerenteRes.user.hotel_id).toEqual('hotel-cusco');
    expect(gerenteRes.user.hotelCode).toEqual('HOTEL-CUSCO');
    expect(gerenteRes.user.companyName).toEqual('Corporación Demo SAC');
    expect(gerenteRes.user.profileScope).toEqual('HOTEL');
    expect(gerenteRes.user.roleName).toEqual('Gerente General de Hotel');
    expect(gerenteRes.user.profileName).toEqual('Perfil Gerencia de Hotel');
    expect(gerenteRes.user.allowedModules).toContain('sunat');
    expect(gerenteRes.user.allowedModules).toContain('reports');
    expect(gerenteRes.user.allowedModules).toContain('staff');
    expect(gerenteRes.user.permissions).toContain('sunat.emit');
    expect(gerenteRes.user.permissions).toContain('users.manage');

    const hkRes = await service.login({
      email: 'hk@hotel-cusco.com',
      password: 'House2026!',
      hotelId: 'hotel-cusco',
    });

    expect(hkRes.user.role).toEqual('HOUSEKEEPING');
    expect(hkRes.user.profileScope).toEqual('HOTEL');
    expect(hkRes.user.allowedModules).toEqual(['dashboard', 'housekeeping', 'rooms']);
    expect(hkRes.user.permissions).not.toContain('sunat.emit');
  });

  it('should live-refresh Tenant User on /auth/me and reject if deactivated in tenant DB', async () => {
    const me = await service.getCurrentProfile({
      userId: 'usr-tenant-hk-1',
      email: 'hk@hotel-cusco.com',
      role: 'HOUSEKEEPING',
      isGlobal: false,
      hotel_id: 'hotel-cusco',
      assignedHotelIds: ['hotel-cusco'],
    });
    expect(me.profileScope).toEqual('HOTEL');
    expect(me.allowedModules).toEqual(['dashboard', 'housekeeping', 'rooms']);
    expect(me.isActive).toBe(true);

    mockTenantPrisma.tenantUser.findUnique.mockResolvedValueOnce({
      id: 'usr-tenant-hk-1',
      email: 'hk@hotel-cusco.com',
      full_name: 'Ana Housekeeping',
      role: 'HOUSEKEEPING',
      is_active: false,
    });

    await expect(
      service.getCurrentProfile({
        userId: 'usr-tenant-hk-1',
        email: 'hk@hotel-cusco.com',
        role: 'HOUSEKEEPING',
        isGlobal: false,
        hotel_id: 'hotel-cusco',
        assignedHotelIds: ['hotel-cusco'],
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should reject login gracefully when 0 hotels exist in Control DB and user is not global', async () => {
    mockControlPrisma.hotel.findMany.mockResolvedValueOnce([]);

    await expect(
      service.login({
        email: 'nonexistent@hotel-pms.com',
        password: 'SomePassword123!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  describe('Account Settings & Password Management', () => {
    it('should return account settings across GLOBAL, COMPANY, and TENANT scopes', async () => {
      const changedAt = new Date('2026-12-02T12:00:00Z');
      mockControlPrisma.globalUser.findUnique.mockResolvedValueOnce({
        ...mockSuperAdminRecord,
        phone: '+51 987654321',
        job_title: 'Director Central',
        department: 'Dirección General',
        theme_preference: 'dark',
        password_changed_at: changedAt,
        last_login_at: changedAt,
      });

      const globalAccount = await service.getAccountSettings({
        userId: 'usr-global-1',
        email: 'admin@hotel-pms.com',
        role: 'SUPERADMIN',
        isGlobal: true,
        assignedHotelIds: ['*'],
      });

      expect(globalAccount).toMatchObject({
        id: 'usr-global-1',
        email: 'admin@hotel-pms.com',
        fullName: 'Super Administrador Central',
        phone: '+51 987654321',
        jobTitle: 'Director Central',
        department: 'Dirección General',
        userScope: 'GLOBAL',
        themePreference: 'dark',
        passwordChangedAt: changedAt,
        hotelCode: null,
        hotelName: null,
        companyName: null,
        canEditJobMeta: true,
      });

      const companyAccount = await service.getAccountSettings({
        userId: 'usr-company-1',
        email: 'corp@nessus.com',
        role: 'COMPANY_SUPERADMIN',
        isGlobal: false,
        isCompanyAdmin: true,
        hotel_id: 'hotel-cusco',
        assignedHotelIds: ['hotel-cusco'],
      });

      expect(companyAccount).toMatchObject({
        id: 'usr-company-1',
        userScope: 'COMPANY',
        role: 'COMPANY_SUPERADMIN',
        roleName: 'SuperAdmin de Empresa',
        themePreference: 'light',
        hotelCode: 'HSH',
        hotelName: 'Hotel Cusco',
        companyName: 'Corporación Demo SAC',
        jobTitle: null,
        department: null,
        canEditJobMeta: false,
      });

      mockTenantPrisma.tenantUser.findUnique.mockResolvedValueOnce({
        id: 'usr-tenant-cusco-1',
        email: 'gerente@hotel-cusco.com',
        password_hash: gerenteHash,
        full_name: 'Gerente Cusco',
        phone: '+51 912345678',
        job_title: 'Gerente de Sede',
        department: 'Gerencia',
        role: 'GERENTE',
        is_active: true,
        theme_preference: null,
      });

      const tenantAccount = await service.getAccountSettings({
        userId: 'usr-tenant-cusco-1',
        email: 'gerente@hotel-cusco.com',
        role: 'GERENTE',
        isGlobal: false,
        hotel_id: 'hotel-cusco',
        assignedHotelIds: ['hotel-cusco'],
      });

      expect(tenantAccount).toMatchObject({
        id: 'usr-tenant-cusco-1',
        userScope: 'TENANT',
        themePreference: 'auto',
        jobTitle: 'Gerente de Sede',
        department: 'Gerencia',
        hotelCode: 'HOTEL-CUSCO',
        companyName: 'Corporación Demo SAC',
        canEditJobMeta: true,
      });
    });

    it('should update profile fields and themePreference for GLOBAL, COMPANY, and TENANT users', async () => {
      mockControlPrisma.globalUser.findUnique
        .mockResolvedValueOnce({ ...mockSuperAdminRecord })
        .mockResolvedValueOnce({
          ...mockSuperAdminRecord,
          full_name: 'Nombre Global Actualizado',
          phone: '+51 900111222',
          job_title: 'VP Operaciones',
          department: 'HQ',
          theme_preference: 'light',
        });

      const globalResult = await service.updateAccountSettings(
        {
          userId: 'usr-global-1',
          email: 'admin@hotel-pms.com',
          role: 'SUPERADMIN',
          isGlobal: true,
          assignedHotelIds: ['*'],
        },
        {
          fullName: 'Nombre Global Actualizado',
          phone: '+51 900111222',
          jobTitle: 'VP Operaciones',
          department: 'HQ',
          themePreference: 'light',
        },
      );

      expect(mockControlPrisma.globalUser.update).toHaveBeenCalledWith({
        where: { id: 'usr-global-1' },
        data: {
          full_name: 'Nombre Global Actualizado',
          phone: '+51 900111222',
          job_title: 'VP Operaciones',
          department: 'HQ',
          theme_preference: 'light',
        },
      });
      expect(globalResult.account.fullName).toBe('Nombre Global Actualizado');
      expect(globalResult.account.themePreference).toBe('light');
      expect(globalResult.profile.fullName).toBe('Nombre Global Actualizado');

      await service.updateAccountSettings(
        {
          userId: 'usr-company-1',
          email: 'corp@nessus.com',
          role: 'COMPANY_SUPERADMIN',
          isGlobal: false,
          isCompanyAdmin: true,
          hotel_id: 'hotel-cusco',
          assignedHotelIds: ['hotel-cusco'],
        },
        {
          fullName: 'Admin Holding',
          jobTitle: 'Ignored',
          department: 'Ignored',
          themePreference: 'dark',
        },
      );

      expect(mockControlPrisma.companyUser.update).toHaveBeenCalledWith({
        where: { id: 'usr-company-1' },
        data: {
          full_name: 'Admin Holding',
          theme_preference: 'dark',
        },
      });

      mockTenantPrisma.tenantUser.findUnique
        .mockResolvedValueOnce({
          id: 'usr-tenant-hk-1',
          email: 'hk@hotel-cusco.com',
          password_hash: housekeepingHash,
          full_name: 'Ana Housekeeping',
          role: 'HOUSEKEEPING',
          is_active: true,
        })
        .mockResolvedValueOnce({
          id: 'usr-tenant-hk-1',
          email: 'hk@hotel-cusco.com',
          password_hash: housekeepingHash,
          full_name: 'Ana Updated',
          phone: '+51 999000111',
          job_title: 'Supervisora Pisos',
          department: 'Housekeeping',
          role: 'HOUSEKEEPING',
          is_active: true,
          theme_preference: 'dark',
        });

      const tenantResult = await service.updateAccountSettings(
        {
          userId: 'usr-tenant-hk-1',
          email: 'hk@hotel-cusco.com',
          role: 'HOUSEKEEPING',
          isGlobal: false,
          hotel_id: 'hotel-cusco',
          assignedHotelIds: ['hotel-cusco'],
        },
        {
          fullName: 'Ana Updated',
          phone: '+51 999000111',
          jobTitle: 'Supervisora Pisos',
          department: 'Housekeeping',
          themePreference: 'dark',
        },
      );

      expect(mockTenantPrisma.tenantUser.update).toHaveBeenCalledWith({
        where: { id: 'usr-tenant-hk-1' },
        data: {
          full_name: 'Ana Updated',
          phone: '+51 999000111',
          job_title: 'Supervisora Pisos',
          department: 'Housekeeping',
          theme_preference: 'dark',
        },
      });
      expect(tenantResult.account.fullName).toBe('Ana Updated');
      expect(tenantResult.profile.fullName).toBe('Ana Updated');
    });

    it('should change password successfully in GLOBAL, COMPANY, and TENANT scopes and write audit logs', async () => {
      const globalRes = await service.changePassword(
        {
          userId: 'usr-global-1',
          email: 'admin@hotel-pms.com',
          role: 'SUPERADMIN',
          isGlobal: true,
          assignedHotelIds: ['*'],
        },
        {
          currentPassword: 'SuperAdmin2026!',
          newPassword: 'NewSuperAdmin2027!',
          confirmPassword: 'NewSuperAdmin2027!',
        },
        '10.0.0.1',
      );

      expect(globalRes.changed).toBe(true);
      expect(globalRes.passwordChangedAt).toBeInstanceOf(Date);
      const globalUpdateArgs = mockControlPrisma.globalUser.update.mock.calls[0][0];
      expect(globalUpdateArgs.where).toEqual({ id: 'usr-global-1' });
      expect(bcrypt.compareSync('NewSuperAdmin2027!', globalUpdateArgs.data.password_hash)).toBe(
        true,
      );
      expect(globalUpdateArgs.data.password_changed_at).toBeInstanceOf(Date);
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'usr-global-1',
            action: 'PASSWORD_CHANGED',
            entity: 'GlobalUser',
            ip_address: '10.0.0.1',
          }),
        }),
      );

      const companyRes = await service.changePassword(
        {
          userId: 'usr-company-1',
          email: 'corp@nessus.com',
          role: 'COMPANY_SUPERADMIN',
          isGlobal: false,
          isCompanyAdmin: true,
          hotel_id: 'hotel-cusco',
          assignedHotelIds: ['hotel-cusco'],
        },
        {
          currentPassword: 'Company2026!',
          newPassword: 'CompanyNew2027!',
          confirmPassword: 'CompanyNew2027!',
        },
        '10.0.0.2',
      );

      expect(companyRes.changed).toBe(true);
      expect(mockControlPrisma.companyUser.update).toHaveBeenCalled();
      expect(mockControlPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: null,
            action: 'PASSWORD_CHANGED',
            entity: 'CompanyUser',
            entity_id: 'usr-company-1',
          }),
        }),
      );

      const tenantRes = await service.changePassword(
        {
          userId: 'usr-tenant-cusco-1',
          email: 'gerente@hotel-cusco.com',
          role: 'GERENTE',
          isGlobal: false,
          hotel_id: 'hotel-cusco',
          assignedHotelIds: ['hotel-cusco'],
        },
        {
          currentPassword: 'GerenteReal2026!',
          newPassword: 'GerenteNew2027!',
          confirmPassword: 'GerenteNew2027!',
        },
        '10.0.0.3',
      );

      expect(tenantRes.changed).toBe(true);
      expect(mockTenantPrisma.tenantUser.update).toHaveBeenCalled();
      expect(mockTenantPrisma.tenantAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'usr-tenant-cusco-1',
            action: 'PASSWORD_CHANGED',
            entity: 'TenantUser',
            ip_address: '10.0.0.3',
          }),
        }),
      );
    });

    it('should throw BadRequestException (never 401) for wrong current password, mismatched confirmation, or same password', async () => {
      const globalActor = {
        userId: 'usr-global-1',
        email: 'admin@hotel-pms.com',
        role: 'SUPERADMIN',
        isGlobal: true,
        assignedHotelIds: ['*'],
      };

      await expect(
        service.changePassword(globalActor, {
          currentPassword: 'WrongCurrentPassword!',
          newPassword: 'ValidNewPassword123',
          confirmPassword: 'ValidNewPassword123',
        }),
      ).rejects.toThrow(BadRequestException);

      // Explicitly ensure wrong current password never throws UnauthorizedException (401)
      let caught: unknown;
      try {
        await service.changePassword(globalActor, {
          currentPassword: 'WrongCurrentPassword!',
          newPassword: 'ValidNewPassword123',
          confirmPassword: 'ValidNewPassword123',
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(BadRequestException);
      expect(caught).not.toBeInstanceOf(UnauthorizedException);

      await expect(
        service.changePassword(globalActor, {
          currentPassword: 'SuperAdmin2026!',
          newPassword: 'ValidNewPassword123',
          confirmPassword: 'DifferentPassword123',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.changePassword(globalActor, {
          currentPassword: 'SuperAdmin2026!',
          newPassword: 'SuperAdmin2026!',
          confirmPassword: 'SuperAdmin2026!',
        }),
      ).rejects.toThrow(BadRequestException);

      // Defensive audit log handling: password update succeeds even if audit log fails
      mockTenantPrisma.tenantAuditLog.create.mockRejectedValueOnce(new Error('DB audit error'));
      const res = await service.changePassword(
        {
          userId: 'usr-tenant-hk-1',
          email: 'hk@hotel-cusco.com',
          role: 'HOUSEKEEPING',
          isGlobal: false,
          hotel_id: 'hotel-cusco',
          assignedHotelIds: ['hotel-cusco'],
        },
        {
          currentPassword: 'House2026!',
          newPassword: 'HouseNew2027!',
          confirmPassword: 'HouseNew2027!',
        },
      );
      expect(res.changed).toBe(true);
    });
  });
});
