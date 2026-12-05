import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { HotelsService } from '../hotels/hotels.service';
import { TenantResolverMiddleware } from '../tenancy/tenant-resolver.middleware';
import { TenantContextService } from '../tenancy/tenant-context.service';
import { PermissionsGuard, TenantGuard } from '../../core/guards';
import { PERMISSIONS_KEY, ANY_PERMISSIONS_KEY } from '../../core/decorators';

describe('Independent Company SuperAdmin & Multi-Tenant Strict Isolation', () => {
  const passwordPlain = 'Empresa2026!';
  const passwordHash = bcrypt.hashSync(passwordPlain, 4);

  const companyA = {
    id: 'comp-a',
    ruc: '20534672536',
    razon_social: 'HOSTAL XAMA S.A.C.',
    hotels: [
      { id: 'hotel-a1', code: 'HSH-01', name: 'HotSuite Hotel', city: 'Pucallpa', company_id: 'comp-a' },
      { id: 'hotel-a2', code: 'HSH-02', name: 'HotSuite Yarinacocha', city: 'Yarinacocha', company_id: 'comp-a' },
    ],
  };

  const hotelA1 = {
    id: 'hotel-a1',
    code: 'HSH-01',
    name: 'HotSuite Hotel',
    city: 'Pucallpa',
    company_id: 'comp-a',
    company: companyA,
    tenant_mapping: { status: 'ACTIVE' },
  };

  const companyAdminA = {
    id: 'cu-a1',
    company_id: 'comp-a',
    email: 'superadmin@xama.pe',
    password_hash: passwordHash,
    full_name: 'Carlos Xama',
    phone: '+51 999888777',
    role: 'COMPANY_SUPERADMIN',
    is_active: true,
    last_login_at: null,
    createdAt: new Date(),
    company: companyA,
  };

  const companyAdminOther = {
    id: 'cu-b1',
    company_id: 'comp-b',
    email: 'superadmin@otra.pe',
    password_hash: passwordHash,
    full_name: 'Ana Otra',
    phone: null,
    role: 'COMPANY_SUPERADMIN',
    is_active: true,
    company: { id: 'comp-b', razon_social: 'OTRA EMPRESA S.A.C.' },
  };

  describe('AuthService (authScope: HOTEL strict isolation & COMPANY_SUPERADMIN)', () => {
    let authService: AuthService;
    let mockControlPrisma: any;
    let mockTenantPrisma: any;

    beforeEach(() => {
      mockControlPrisma = {
        hotel: {
          findFirst: jest.fn().mockResolvedValue(hotelA1),
          findMany: jest.fn().mockResolvedValue([hotelA1]),
        },
        companyUser: {
          findUnique: jest.fn(({ where }) => {
            if (where.email === companyAdminA.email || where.id === companyAdminA.id) {
              return Promise.resolve(companyAdminA);
            }
            if (where.email === companyAdminOther.email) {
              return Promise.resolve(companyAdminOther);
            }
            return Promise.resolve(null);
          }),
          update: jest.fn().mockResolvedValue(companyAdminA),
        },
        globalUser: {
          findUnique: jest.fn(({ where }) => {
            if (where.email === 'admin@hotel-pms.com') {
              return Promise.resolve({
                id: 'global-1',
                email: 'admin@hotel-pms.com',
                password_hash: passwordHash,
                full_name: 'SuperAdmin Central',
                role: 'SUPERADMIN',
                is_active: true,
              });
            }
            return Promise.resolve(null);
          }),
        },
      };

      mockTenantPrisma = {
        tenantUser: {
          findUnique: jest.fn(({ where }) => {
            if (where.email === 'recepcion@hsh01.pe') {
              return Promise.resolve({
                id: 'tu-1',
                email: 'recepcion@hsh01.pe',
                password_hash: passwordHash,
                full_name: 'Lucía FrontDesk',
                role: 'RECEPCIONISTA',
                is_active: true,
              });
            }
            return Promise.resolve(null);
          }),
        },
      };

      const mockConnectionManager: any = {
        getControlClient: () => mockControlPrisma,
        getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
        resolveTenantContext: jest.fn().mockResolvedValue({
          hotelId: 'hotel-a1',
          hotelCode: 'HSH-01',
          hotelName: 'HotSuite Hotel',
          companyId: 'comp-a',
          companyName: 'HOSTAL XAMA S.A.C.',
        }),
      };

      const jwtService = new JwtService({ secret: 'test-secret-key' });
      authService = new AuthService(jwtService, mockConnectionManager);
    });

    it('authenticates COMPANY_SUPERADMIN in authScope HOTEL with all company hotels and HOLDING scope', async () => {
      const res = await authService.login({
        email: 'superadmin@xama.pe',
        password: passwordPlain,
        authScope: 'HOTEL',
        hotelCode: 'HSH-01',
      });

      expect(res.accessToken).toBeTruthy();
      expect(res.user.isGlobal).toBe(false);
      expect(res.user.isCompanyAdmin).toBe(true);
      expect(res.user.tokenScope).toBe('HOTEL');
      expect(res.user.role).toBe('COMPANY_SUPERADMIN');
      expect(res.user.roleName).toBe('SuperAdmin de Empresa');
      expect(res.user.companyId).toBe('comp-a');
      expect(res.user.hotelCode).toBe('HSH-01');
      expect(res.user.profileScope).toBe('HOLDING');
      expect(res.user.assignedHotelIds).toEqual(['hotel-a1', 'hotel-a2']);
      expect(res.user.companyHotels).toHaveLength(2);
      expect(res.user.allowedModules).toContain('staff');
      expect(res.user.permissions).toEqual(
        expect.arrayContaining([
          'reservations.read',
          'reservations.manage',
          'gantt.read',
          'gantt.manage',
          'frontdesk.read',
          'frontdesk.manage',
          'sunat.read',
          'sunat.emit',
          'staff.read',
          'staff.manage',
          'users.manage',
        ]),
      );
      expect(res.user.permissions).not.toContain('companies.manage');
    });

    it('authenticates local TenantUser in authScope HOTEL with isCompanyAdmin=false and tokenScope=HOTEL', async () => {
      const res = await authService.login({
        email: 'recepcion@hsh01.pe',
        password: passwordPlain,
        authScope: 'HOTEL',
        hotelCode: 'HSH-01',
      });

      expect(res.user.isGlobal).toBe(false);
      expect(res.user.isCompanyAdmin).toBe(false);
      expect(res.user.tokenScope).toBe('HOTEL');
      expect(res.user.role).toBe('RECEPCIONISTA');
      expect(res.user.hotelCode).toBe('HSH-01');
      expect(res.user.permissions).toEqual(
        expect.arrayContaining(['reservations.read', 'reservations.manage']),
      );
    });

    it('strictly blocks COMPANY_SUPERADMIN from logging into HQ (authScope=HQ or omitted hotelCode/hotelId)', async () => {
      await expect(
        authService.login({
          email: 'superadmin@xama.pe',
          password: passwordPlain,
          authScope: 'HQ',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        authService.login({
          email: 'superadmin@xama.pe',
          password: passwordPlain,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('strictly blocks local TenantUser from logging into HQ (authScope=HQ or omitted hotelCode/hotelId)', async () => {
      await expect(
        authService.login({
          email: 'recepcion@hsh01.pe',
          password: passwordPlain,
          authScope: 'HQ',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        authService.login({
          email: 'recepcion@hsh01.pe',
          password: passwordPlain,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('issues tokenScope=HQ for GlobalUser logging into HQ', async () => {
      const res = await authService.login({
        email: 'admin@hotel-pms.com',
        password: passwordPlain,
        authScope: 'HQ',
      });

      expect(res.user.isGlobal).toBe(true);
      expect(res.user.tokenScope).toBe('HQ');
    });

    it('rejects COMPANY_SUPERADMIN from ANOTHER company with ForbiddenException', async () => {
      await expect(
        authService.login({
          email: 'superadmin@otra.pe',
          password: passwordPlain,
          authScope: 'HOTEL',
          hotelCode: 'HSH-01',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('strictly rejects GlobalUser (Central HQ SuperAdmin) on authScope HOTEL', async () => {
      await expect(
        authService.login({
          email: 'admin@hotel-pms.com',
          password: passwordPlain,
          authScope: 'HOTEL',
          hotelCode: 'HSH-01',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('refreshes CompanyUser live profile in getCurrentProfile (/auth/me) with fresh companyHotels', async () => {
      const profile = await authService.getCurrentProfile({
        userId: 'cu-a1',
        email: 'superadmin@xama.pe',
        role: 'COMPANY_SUPERADMIN',
        isGlobal: false,
        isCompanyAdmin: true,
        companyId: 'comp-a',
        hotel_id: 'hotel-a1',
        hotelCode: 'HSH-01',
        assignedHotelIds: ['hotel-a1'],
      });

      expect(profile.isCompanyAdmin).toBe(true);
      expect(profile.companyId).toBe('comp-a');
      expect(profile.assignedHotelIds).toEqual(['hotel-a1', 'hotel-a2']);
      expect(profile.companyHotels).toHaveLength(2);
    });
  });

  describe('HotelsService (CompanyUser CRUD)', () => {
    let hotelsService: HotelsService;
    let mockControlPrisma: any;
    const actor: any = { userId: 'global-1', email: 'admin@hotel-pms.com', role: 'SUPERADMIN', isGlobal: true };

    beforeEach(() => {
      mockControlPrisma = {
        company: {
          findUnique: jest.fn(({ where }) =>
            Promise.resolve(where.id === 'comp-a' ? companyA : null),
          ),
        },
        companyUser: {
          findMany: jest.fn().mockResolvedValue([companyAdminA]),
          findUnique: jest.fn(({ where }) =>
            Promise.resolve(where.email === companyAdminA.email ? companyAdminA : null),
          ),
          findFirst: jest.fn(({ where }) =>
            Promise.resolve(
              where.id === companyAdminA.id && where.company_id === 'comp-a'
                ? companyAdminA
                : null,
            ),
          ),
          create: jest.fn(({ data }) =>
            Promise.resolve({
              id: 'cu-new',
              ...data,
              last_login_at: null,
              createdAt: new Date(),
            }),
          ),
          update: jest.fn(({ data }) =>
            Promise.resolve({
              ...companyAdminA,
              ...data,
            }),
          ),
          delete: jest.fn().mockResolvedValue(companyAdminA),
        },
        globalAuditLog: { create: jest.fn().mockResolvedValue({}) },
        globalUser: { findUnique: jest.fn().mockResolvedValue({ id: 'global-1' }) },
      };

      const mockConnectionManager: any = { getControlClient: () => mockControlPrisma };
      const mockCrypto: any = { encrypt: (s: string) => s, decrypt: (s: string) => s };
      const mockDocker: any = {};

      hotelsService = new HotelsService(mockConnectionManager, mockCrypto, mockDocker);
    });

    it('creates a CompanyUser with bcrypt hash, strips password_hash, and rejects duplicate emails', async () => {
      const created = await hotelsService.createCompanyAdmin(
        'comp-a',
        {
          email: 'nuevo@xama.pe',
          password: 'Password2026!',
          fullName: 'Pedro Gerencia',
        },
        actor,
      );

      expect(created.email).toBe('nuevo@xama.pe');
      expect(created.role).toBe('COMPANY_SUPERADMIN');
      expect((created as any).password_hash).toBeUndefined();

      await expect(
        hotelsService.createCompanyAdmin(
          'comp-a',
          {
            email: 'superadmin@xama.pe',
            password: 'Password2026!',
            fullName: 'Duplicado',
          },
          actor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('lists, updates, and deletes CompanyUser cleanly', async () => {
      const list = await hotelsService.listCompanyAdmins('comp-a');
      expect(list).toHaveLength(1);
      expect((list[0] as any).password_hash).toBeUndefined();

      const updated = await hotelsService.updateCompanyAdmin(
        'comp-a',
        'cu-a1',
        { fullName: 'Carlos Actualizado', isActive: false },
        actor,
      );
      expect(updated.fullName).toBe('Carlos Actualizado');
      expect(updated.isActive).toBe(false);

      const deleted = await hotelsService.deleteCompanyAdmin('comp-a', 'cu-a1', actor);
      expect(deleted.deleted).toBe(true);
    });
  });

  describe('TenantGuard & PermissionsGuard (Strict Cross-Company & Control Plane Isolation)', () => {
    const createMockCtx = (req: any, perms?: string[], anyPerms?: string[]) => {
      const reflector = new Reflector();
      jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
        if (key === PERMISSIONS_KEY) return perms;
        if (key === ANY_PERMISSIONS_KEY) return anyPerms;
        return false;
      });
      const ctx: any = {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({ getRequest: () => req }),
      };
      return { reflector, ctx };
    };

    const companyAdminUser = {
      userId: 'cu-a1',
      email: 'superadmin@xama.pe',
      role: 'COMPANY_SUPERADMIN',
      isGlobal: false,
      isCompanyAdmin: true,
      companyId: 'comp-a',
      assignedHotelIds: ['hotel-a1', 'hotel-a2'],
      permissions: ['dashboard.read', 'users.manage', 'hotels.read'],
    };

    it('TenantGuard allows COMPANY_SUPERADMIN on any hotel of its own company and blocks other companies', () => {
      const sameCompany = createMockCtx({
        user: companyAdminUser,
        tenant: { hotelId: 'hotel-a2', hotelCode: 'HSH-02', companyId: 'comp-a' },
      });
      const guard1 = new TenantGuard(sameCompany.reflector);
      expect(guard1.canActivate(sameCompany.ctx)).toBe(true);

      const otherCompany = createMockCtx({
        user: companyAdminUser,
        tenant: { hotelId: 'hotel-b1', hotelCode: 'OTRO-01', companyId: 'comp-b' },
      });
      const guard2 = new TenantGuard(otherCompany.reflector);
      expect(() => guard2.canActivate(otherCompany.ctx)).toThrow(ForbiddenException);
    });

    it('PermissionsGuard blocks both COMPANY_SUPERADMIN and local TenantUser on /iam/*, /hotels/central/*, and /platform-settings while allowing /tenant-users', () => {
      const localTenantUser = {
        userId: 'tu-1',
        email: 'gerente@hsh01.pe',
        role: 'GERENTE',
        isGlobal: false,
        isCompanyAdmin: false,
        tokenScope: 'HOTEL',
        hotel_id: 'hotel-a1',
        assignedHotelIds: ['hotel-a1'],
        permissions: ['dashboard.read', 'users.manage', 'system.settings', 'companies.manage'],
      };

      const controlPlaneUrls = [
        { url: '/api/v1/iam/users', method: 'GET', perms: ['users.read'] },
        { url: '/api/v1/hotels/central/companies', method: 'GET', perms: ['companies.manage'] },
        { url: '/api/v1/platform-settings', method: 'PATCH', perms: ['system.settings'] },
        { url: '/api/v1/hotels', method: 'POST', perms: ['hotels.provision'] },
      ];

      for (const target of controlPlaneUrls) {
        const companyReq = createMockCtx(
          {
            user: { ...companyAdminUser, tokenScope: 'HOTEL' },
            method: target.method,
            originalUrl: target.url,
          },
          target.perms,
        );
        expect(() => new PermissionsGuard(companyReq.reflector).canActivate(companyReq.ctx)).toThrow(
          ForbiddenException,
        );

        const tenantReq = createMockCtx(
          {
            user: localTenantUser,
            method: target.method,
            originalUrl: target.url,
          },
          target.perms,
        );
        expect(() => new PermissionsGuard(tenantReq.reflector).canActivate(tenantReq.ctx)).toThrow(
          ForbiddenException,
        );
      }

      const tenantUsersReq = createMockCtx(
        {
          user: { ...companyAdminUser, tokenScope: 'HOTEL' },
          originalUrl: '/api/v1/tenant-users',
        },
        undefined,
        ['users.manage', 'hotels.manage'],
      );
      const staffGuard = new PermissionsGuard(tenantUsersReq.reflector);
      expect(staffGuard.canActivate(tenantUsersReq.ctx)).toBe(true);
    });
  });

  describe('TenantResolverMiddleware (Multi-Hotel Switching for COMPANY_SUPERADMIN vs Local Pinning)', () => {
    const jwtService = new JwtService({ secret: 'test-secret-key' });
    const tenantContextService = new TenantContextService();

    const hotelContexts: Record<string, any> = {
      'hotel-hsh': {
        tenantId: 'hotel-hsh',
        hotelId: 'hotel-hsh',
        hotelCode: 'HSH',
        hotelName: 'Hotel Selva HSH',
        companyId: 'comp-a',
        databaseUrl: 'postgresql://localhost:5440/pms_tenant_hsh',
      },
      HSH: {
        tenantId: 'hotel-hsh',
        hotelId: 'hotel-hsh',
        hotelCode: 'HSH',
        hotelName: 'Hotel Selva HSH',
        companyId: 'comp-a',
        databaseUrl: 'postgresql://localhost:5440/pms_tenant_hsh',
      },
      UR: {
        tenantId: 'hotel-ur',
        hotelId: 'hotel-ur',
        hotelCode: 'UR',
        hotelName: 'Hotel Urubamba UR',
        companyId: 'comp-a',
        databaseUrl: 'postgresql://localhost:5440/pms_tenant_ur',
      },
      OTHER: {
        tenantId: 'hotel-other',
        hotelId: 'hotel-other',
        hotelCode: 'OTHER',
        hotelName: 'Otro Hotel',
        companyId: 'comp-b',
        databaseUrl: 'postgresql://localhost:5441/pms_tenant_other',
      },
    };

    const createMiddleware = () => {
      const resolveTenantContext = jest.fn(async (id: string) => hotelContexts[id]);
      const middleware = new TenantResolverMiddleware(
        { resolveTenantContext } as any,
        tenantContextService,
        jwtService,
      );
      return { middleware, resolveTenantContext };
    };

    it('prioritizes X-Hotel-ID (UR) over decoded.hotel_id (HSH) for COMPANY_SUPERADMIN while TenantGuard blocks other companies', async () => {
      const { middleware, resolveTenantContext } = createMiddleware();
      const companyAdminPayload = {
        sub: 'cu-a1',
        email: 'superadmin@xama.pe',
        role: 'COMPANY_SUPERADMIN',
        isGlobal: false,
        isCompanyAdmin: true,
        companyId: 'comp-a',
        hotel_id: 'hotel-hsh',
        assignedHotelIds: ['hotel-hsh', 'hotel-ur'],
      };
      const token = jwtService.sign(companyAdminPayload);

      // 1. Switch from HSH -> UR via X-Hotel-ID: UR
      const reqUr: any = {
        originalUrl: '/api/v1/tenant-users/summary',
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
          'x-hotel-id': 'UR',
        },
        query: {},
      };
      const next = jest.fn();
      await middleware.use(reqUr, {} as any, next);

      expect(resolveTenantContext).toHaveBeenCalledWith('UR');
      expect(reqUr.tenant.hotelCode).toBe('UR');
      expect(next).toHaveBeenCalledTimes(1);

      // 2. TenantGuard allows UR (same company comp-a) and blocks OTHER (comp-b)
      const reflector = new Reflector();
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const guard = new TenantGuard(reflector);

      expect(
        guard.canActivate({
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({ user: companyAdminPayload, tenant: reqUr.tenant }),
          }),
        } as any),
      ).toBe(true);

      const reqOther: any = {
        originalUrl: '/api/v1/tenant-users/summary',
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
          'x-hotel-id': 'OTHER',
        },
        query: {},
      };
      await middleware.use(reqOther, {} as any, jest.fn());
      expect(reqOther.tenant.hotelCode).toBe('OTHER');

      expect(() =>
        guard.canActivate({
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({ user: companyAdminPayload, tenant: reqOther.tenant }),
          }),
        } as any),
      ).toThrow(ForbiddenException);
    });

    it('keeps local TenantUser pinned to decoded.hotel_id even if X-Hotel-ID tries to point to another hotel', async () => {
      const { middleware, resolveTenantContext } = createMiddleware();
      const localToken = jwtService.sign({
        sub: 'tu-1',
        email: 'recepcion@hsh.pe',
        role: 'RECEPCIONISTA',
        isGlobal: false,
        isCompanyAdmin: false,
        hotel_id: 'hotel-hsh',
        assignedHotelIds: ['hotel-hsh'],
      });

      const req: any = {
        originalUrl: '/api/v1/rooms',
        method: 'GET',
        headers: {
          authorization: `Bearer ${localToken}`,
          'x-hotel-id': 'UR',
        },
        query: {},
      };
      await middleware.use(req, {} as any, jest.fn());

      expect(resolveTenantContext).toHaveBeenCalledWith('hotel-hsh');
      expect(req.tenant.hotelCode).toBe('HSH');
    });
  });
});
