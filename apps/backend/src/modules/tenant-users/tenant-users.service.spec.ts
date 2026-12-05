import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { TenantUsersService } from './tenant-users.service';
import { computeTenantEffectivePermissions } from './tenant-rbac.utils';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { TenantRoleDto } from './dto/tenant-users.dto';

jest.mock('@hotel-pms/database', () => ({
  seedHotelRbacFoundation: jest.fn().mockResolvedValue({ permissionsCount: 37, rolesCount: 8 }),
}));

import { seedHotelRbacFoundation } from '@hotel-pms/database';

describe('TenantUsersService (Per-Hotel Isolated Staff & RBAC)', () => {
  let service: TenantUsersService;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-hsh-1',
    hotelId: 'hotel-hsh-1',
    hotelCode: 'HSH-01',
    hotelName: 'HotSuite Hotel',
    companyId: 'comp-selva',
    companyName: 'Selva Resort SAC',
    databaseUrl: 'postgresql://pms_admin:pass@localhost:5440/pms_tenant_hsh_01',
    currency: 'PEN',
  };

  const actorSuperAdmin: IUserPayload = {
    userId: 'usr-global-sa',
    email: 'admin@hotel-pms.com',
    role: 'SUPERADMIN',
    isGlobal: true,
    assignedHotelIds: ['*'],
  };

  const actorLocalGerente: IUserPayload = {
    userId: 'tu-gerente-1',
    email: 'gerente@hotsuite.pe',
    role: 'GERENTE',
    isGlobal: false,
    hotel_id: 'hotel-hsh-1',
    hotelCode: 'HSH-01',
    assignedHotelIds: ['hotel-hsh-1'],
  };

  const mockGerenteRecord = {
    id: 'tu-gerente-1',
    email: 'gerente@hotsuite.pe',
    password_hash: bcrypt.hashSync('Gerente2026!', 10),
    full_name: 'Carlos Gerente',
    role: 'GERENTE',
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  };

  const mockRecepRecord = {
    id: 'tu-recep-2',
    email: 'recepcion@hotsuite.pe',
    password_hash: bcrypt.hashSync('Recep2026!', 10),
    full_name: 'Ana Recepción',
    role: 'RECEPCIONISTA',
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  };

  const mockTenantPrisma: any = {
    tenantUser: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    tenantAuditLog: {
      create: jest.fn().mockResolvedValue({ id: 'taudit-1' }),
    },
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TenantUsersService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
      ],
    }).compile();

    service = module.get<TenantUsersService>(TenantUsersService);
  });

  it('should list tenant users with summary breakdown by role', async () => {
    mockTenantPrisma.tenantUser.findMany
      .mockResolvedValueOnce([mockGerenteRecord, mockRecepRecord])
      .mockResolvedValueOnce([
        { role: 'GERENTE', is_active: true },
        { role: 'RECEPCIONISTA', is_active: true },
      ]);

    const res = await service.listUsers(mockTenant, {});

    expect(res.items).toHaveLength(2);
    expect(res.summary.total).toBe(2);
    expect(res.summary.active).toBe(2);
    expect(res.summary.inactive).toBe(0);
    expect(res.summary.byRole).toEqual({
      GERENTE: 1,
      RECEPCIONISTA: 1,
      HOUSEKEEPING: 0,
      AUDITOR: 0,
    });
  });

  it('should create a local hotel staff user with bcrypt hash and record tenant audit log', async () => {
    mockTenantPrisma.tenantUser.findUnique.mockResolvedValueOnce(null);
    mockTenantPrisma.tenantUser.create.mockResolvedValueOnce(mockGerenteRecord);

    const created = await service.createUser(
      mockTenant,
      {
        email: 'GERENTE@HotSuite.pe',
        password: 'Gerente2026!',
        fullName: 'Carlos Gerente',
        role: TenantRoleDto.GERENTE,
      },
      actorSuperAdmin,
    );

    expect(created.email).toBe('gerente@hotsuite.pe');
    expect(created.role).toBe('GERENTE');
    const createCall = mockTenantPrisma.tenantUser.create.mock.calls[0][0];
    expect(bcrypt.compareSync('Gerente2026!', createCall.data.password_hash)).toBe(true);
    expect(mockTenantPrisma.tenantAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          user_id: null, // SuperAdmin is global, not in tenant_users FK
          action: 'TENANT_USER_CREATED',
          entity: 'TenantUser',
        }),
      }),
    );
  });

  it('should reject duplicate email within the same hotel with ConflictException', async () => {
    mockTenantPrisma.tenantUser.findUnique.mockResolvedValueOnce(mockGerenteRecord);

    await expect(
      service.createUser(
        mockTenant,
        {
          email: 'gerente@hotsuite.pe',
          password: 'Password2026!',
          fullName: 'Duplicate',
          role: TenantRoleDto.GERENTE,
        },
        actorSuperAdmin,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('should forbid a local user from deactivating or deleting their own account', async () => {
    mockTenantPrisma.tenantUser.findUnique.mockResolvedValueOnce(mockGerenteRecord);

    await expect(
      service.updateUser(
        mockTenant,
        actorLocalGerente.userId,
        { isActive: false },
        actorLocalGerente,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.deleteUser(mockTenant, actorLocalGerente.userId, actorLocalGerente),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should change password with bcrypt hash and reject short passwords', async () => {
    await expect(
      service.changePassword(mockTenant, mockRecepRecord.id, { newPassword: '123' }, actorLocalGerente),
    ).rejects.toThrow(BadRequestException);

    mockTenantPrisma.tenantUser.findUnique
      .mockResolvedValueOnce(mockRecepRecord)
      .mockResolvedValueOnce({ id: actorLocalGerente.userId });
    mockTenantPrisma.tenantUser.update.mockResolvedValueOnce(mockRecepRecord);

    const res = await service.changePassword(
      mockTenant,
      mockRecepRecord.id,
      { newPassword: 'NewSecurePassword2026!' },
      actorLocalGerente,
    );

    expect(res.id).toBe(mockRecepRecord.id);
    const updateCall = mockTenantPrisma.tenantUser.update.mock.calls[0][0];
    expect(bcrypt.compareSync('NewSecurePassword2026!', updateCall.data.password_hash)).toBe(true);
  });

  it('should delete another tenant user and record TENANT_USER_DELETED audit log', async () => {
    mockTenantPrisma.tenantUser.findUnique
      .mockResolvedValueOnce(mockRecepRecord)
      .mockResolvedValueOnce({ id: actorLocalGerente.userId });
    mockTenantPrisma.tenantUser.delete.mockResolvedValueOnce(mockRecepRecord);

    const res = await service.deleteUser(mockTenant, mockRecepRecord.id, actorLocalGerente);

    expect(res).toEqual({ deleted: true, id: mockRecepRecord.id });
    expect(mockTenantPrisma.tenantAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          user_id: actorLocalGerente.userId,
          action: 'TENANT_USER_DELETED',
        }),
      }),
    );
  });

  it('should throw NotFoundException when deleting a non-existent tenant user', async () => {
    mockTenantPrisma.tenantUser.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.deleteUser(mockTenant, 'missing-id', actorSuperAdmin),
    ).rejects.toThrow(NotFoundException);
  });

  // ==========================================================================
  // Per-Hotel Dynamic RBAC Matrix (Roles, Permissions, Overrides, Local Audit)
  // ==========================================================================

  describe('Per-Hotel RBAC Matrix & Auto-Seeding', () => {
    const permDashboard = {
      id: 'hp-dashboard-read',
      code: 'dashboard.read',
      module: 'dashboard',
      action: 'read',
      name: 'Ver Dashboard',
      description: null,
      is_system: true,
    };
    const permBillingRead = {
      id: 'hp-billing-read',
      code: 'billing.read',
      module: 'billing',
      action: 'read',
      name: 'Ver Facturación',
      description: null,
      is_system: true,
    };
    const permRoomsRead = {
      id: 'hp-rooms-read',
      code: 'rooms.read',
      module: 'rooms',
      action: 'read',
      name: 'Ver Habitaciones',
      description: null,
      is_system: true,
    };
    const permSunatEmit = {
      id: 'hp-sunat-emit',
      code: 'sunat.emit',
      module: 'sunat',
      action: 'emit',
      name: 'Emitir Comprobantes SUNAT',
      description: null,
      is_system: true,
    };

    const buildRbacPrismaMock = () => {
      const txMock: any = {
        hotelRolePermission: {
          deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
          createMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
        hotelRole: {
          findUnique: jest.fn(),
        },
      };
      const prismaMock: any = {
        ...mockTenantPrisma,
        hotelRole: {
          count: jest.fn().mockResolvedValue(8),
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
          delete: jest.fn(),
        },
        hotelPermission: {
          count: jest.fn().mockResolvedValue(37),
          upsert: jest.fn(),
          findMany: jest.fn().mockResolvedValue([permDashboard, permBillingRead, permRoomsRead, permSunatEmit]),
          findUnique: jest.fn().mockResolvedValue(permDashboard),
        },
        hotelRolePermission: txMock.hotelRolePermission,
        tenantAuditLog: {
          create: jest.fn().mockResolvedValue({ id: 'taudit-rbac-1' }),
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(0),
        },
        $transaction: jest.fn().mockImplementation(async (cb: any) => cb(txMock)),
        __txMock: txMock,
      };
      return prismaMock;
    };

    it('should idempotently seed hotel RBAC foundation once per hotelId when hotel_roles is empty', async () => {
      const rbacPrisma = buildRbacPrismaMock();
      rbacPrisma.hotelRole.count.mockResolvedValueOnce(0);

      await service.ensureHotelRbacSeeded('hotel-fresh-seed', rbacPrisma);
      await service.ensureHotelRbacSeeded('hotel-fresh-seed', rbacPrisma);

      expect(seedHotelRbacFoundation).toHaveBeenCalledTimes(1);
      expect(seedHotelRbacFoundation).toHaveBeenCalledWith(rbacPrisma);
      expect(rbacPrisma.hotelRole.count).toHaveBeenCalledTimes(1);
    });

    it('should create a custom hotel role with permissions and record HOTEL_ROLE_CREATED audit', async () => {
      const rbacPrisma = buildRbacPrismaMock();
      mockConnectionManager.getTenantClient.mockResolvedValueOnce(rbacPrisma);

      rbacPrisma.hotelRole.findUnique.mockResolvedValueOnce(null);
      rbacPrisma.hotelPermission.findMany.mockResolvedValueOnce([
        { id: permRoomsRead.id },
        { id: permDashboard.id },
      ]);
      rbacPrisma.hotelRole.create.mockResolvedValueOnce({
        id: 'role-concierge-1',
        code: 'CONCIERGE_NOCTURNO',
        name: 'Concierge Nocturno',
        description: 'Atención de turnos nocturnos',
        base_role: 'RECEPCIONISTA',
        hierarchy_level: 45,
        color: 'violet',
        is_system: false,
        is_active: true,
        permissions: [
          { permission_id: permDashboard.id, permission: permDashboard },
          { permission_id: permRoomsRead.id, permission: permRoomsRead },
        ],
        _count: { users: 0 },
        created_at: new Date(),
        updated_at: new Date(),
      });

      const created = await service.createRole(
        mockTenant,
        {
          code: 'concierge nocturno',
          name: 'Concierge Nocturno',
          description: 'Atención de turnos nocturnos',
          baseRole: TenantRoleDto.RECEPCIONISTA,
          hierarchyLevel: 45,
          color: 'violet',
          permissionIds: [permRoomsRead.id],
        },
        actorSuperAdmin,
        '127.0.0.1',
      );

      expect(created.code).toBe('CONCIERGE_NOCTURNO');
      expect(created.isSystem).toBe(false);
      expect(created.permissionCodes).toEqual(['dashboard.read', 'rooms.read']);
      expect(created.allowedModules).toEqual(expect.arrayContaining(['dashboard', 'rooms']));
      expect(rbacPrisma.tenantAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'HOTEL_ROLE_CREATED',
            entity: 'HotelRole',
            entity_id: 'role-concierge-1',
            actor_email: actorSuperAdmin.email,
            ip_address: '127.0.0.1',
          }),
        }),
      );
    });

    it('should atomically replace role permissions while preserving dashboard.read', async () => {
      const rbacPrisma = buildRbacPrismaMock();
      mockConnectionManager.getTenantClient.mockResolvedValueOnce(rbacPrisma);

      const existingRole = {
        id: 'role-custom-2',
        code: 'ASISTENTE_CAJA',
        name: 'Asistente de Caja',
        base_role: 'RECEPCIONISTA',
        hierarchy_level: 40,
        color: 'emerald',
        is_system: false,
        is_active: true,
      };
      rbacPrisma.hotelRole.findUnique.mockResolvedValueOnce(existingRole);
      rbacPrisma.hotelPermission.findMany.mockResolvedValueOnce([{ id: permBillingRead.id }]);
      rbacPrisma.hotelPermission.findUnique.mockResolvedValueOnce({ id: permDashboard.id });
      rbacPrisma.__txMock.hotelRole.findUnique.mockResolvedValueOnce({
        ...existingRole,
        permissions: [
          { permission_id: permDashboard.id, permission: permDashboard },
          { permission_id: permBillingRead.id, permission: permBillingRead },
        ],
        _count: { users: 1 },
        created_at: new Date(),
        updated_at: new Date(),
      });

      const updated = await service.updateRolePermissions(
        mockTenant,
        existingRole.id,
        { permissionIds: [permBillingRead.id] }, // intentionally omitting dashboard.read
        actorSuperAdmin,
      );

      expect(rbacPrisma.__txMock.hotelRolePermission.deleteMany).toHaveBeenCalledWith({
        where: { role_id: existingRole.id },
      });
      expect(rbacPrisma.__txMock.hotelRolePermission.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          { role_id: existingRole.id, permission_id: permBillingRead.id },
          { role_id: existingRole.id, permission_id: permDashboard.id },
        ]),
        skipDuplicates: true,
      });
      expect(updated.permissionCodes).toEqual(['billing.read', 'dashboard.read']);
      expect(rbacPrisma.tenantAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'HOTEL_ROLE_MATRIX_UPDATED',
            entity: 'HotelRole',
          }),
        }),
      );
    });

    it('should forbid deleting a system role (400) or a role with assigned users (409)', async () => {
      const rbacPrisma = buildRbacPrismaMock();
      mockConnectionManager.getTenantClient
        .mockResolvedValueOnce(rbacPrisma)
        .mockResolvedValueOnce(rbacPrisma)
        .mockResolvedValueOnce(rbacPrisma);

      // 1. System role -> 400 BadRequestException
      rbacPrisma.hotelRole.findUnique.mockResolvedValueOnce({
        id: 'role-gerente',
        code: 'GERENTE',
        name: 'Gerente General',
        is_system: true,
        _count: { users: 0 },
      });
      await expect(
        service.deleteRole(mockTenant, 'role-gerente', actorSuperAdmin),
      ).rejects.toThrow(BadRequestException);

      // 2. Custom role with assigned users -> 409 ConflictException
      rbacPrisma.hotelRole.findUnique.mockResolvedValueOnce({
        id: 'role-custom-in-use',
        code: 'SUPERVISOR_PISO',
        name: 'Supervisor de Piso',
        is_system: false,
        _count: { users: 2 },
      });
      await expect(
        service.deleteRole(mockTenant, 'role-custom-in-use', actorSuperAdmin),
      ).rejects.toThrow(ConflictException);

      // 3. Unused custom role -> deletes cleanly
      rbacPrisma.hotelRole.findUnique.mockResolvedValueOnce({
        id: 'role-custom-empty',
        code: 'PASANTE',
        name: 'Pasante',
        is_system: false,
        _count: { users: 0 },
      });
      rbacPrisma.hotelRole.delete.mockResolvedValueOnce({ id: 'role-custom-empty' });
      const deleted = await service.deleteRole(mockTenant, 'role-custom-empty', actorSuperAdmin);
      expect(deleted).toEqual({ deleted: true, id: 'role-custom-empty', code: 'PASANTE' });
      expect(rbacPrisma.tenantAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'HOTEL_ROLE_DELETED' }),
        }),
      );
    });

    it('should compute effective permissions as (role ∪ direct ALLOW) \\ direct DENY and derive allowedModules', () => {
      const result = computeTenantEffectivePermissions({
        is_active: true,
        rbac_role: {
          permissions: [
            { permission: { code: 'dashboard.read' } },
            { permission: { code: 'rooms.read' } },
            { permission: { code: 'billing.read' } },
            { permission: { code: 'billing.discount' } },
          ],
        },
        direct_permissions: [
          { effect: 'ALLOW', permission: { code: 'sunat.emit' } },
          { effect: 'DENY', permission: { code: 'billing.discount' } },
        ],
      });

      expect(result.fromRole).toEqual(['billing.discount', 'billing.read', 'dashboard.read', 'rooms.read']);
      expect(result.directAllow).toEqual(['sunat.emit']);
      expect(result.directDeny).toEqual(['billing.discount']);
      expect(result.effective).toEqual(['billing.read', 'dashboard.read', 'rooms.read', 'sunat.emit']);
      expect(result.allowedModules).toEqual(
        expect.arrayContaining(['dashboard', 'rooms', 'billing', 'sunat']),
      );
      expect(result.effective).not.toContain('billing.discount');
    });

    it('should list paginated local TenantAuditLog entries with actor metadata', async () => {
      const rbacPrisma = buildRbacPrismaMock();
      mockConnectionManager.getTenantClient.mockResolvedValueOnce(rbacPrisma);

      const now = new Date();
      rbacPrisma.tenantAuditLog.findMany.mockResolvedValueOnce([
        {
          id: 'audit-local-1',
          user_id: null,
          actor_email: 'admin@nessus.com',
          actor_name: 'SuperAdmin Nessus',
          action: 'HOTEL_ROLE_CREATED',
          entity: 'HotelRole',
          entity_id: 'role-1',
          details: { code: 'CONCIERGE' },
          ip_address: '127.0.0.1',
          created_at: now,
          user: null,
        },
      ]);
      rbacPrisma.tenantAuditLog.count.mockResolvedValueOnce(1);

      const res = await service.listAuditLogs(mockTenant, { limit: 25 });
      expect(res.total).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(res.items[0]).toMatchObject({
        id: 'audit-local-1',
        actorEmail: 'admin@nessus.com',
        actorName: 'SuperAdmin Nessus',
        action: 'HOTEL_ROLE_CREATED',
        entity: 'HotelRole',
        ipAddress: '127.0.0.1',
      });
    });
  });
});
