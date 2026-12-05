import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as bcrypt from 'bcryptjs';
import { IamService } from './iam.service';
import { computeEffectivePermissions } from './iam.utils';
import { PermissionsGuard } from '../../core/guards';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { IUserPayload } from '../../core/interfaces';
import { PermissionEffectDto, ProfileScopeDto } from './dto/iam.dto';

describe('IamService & PermissionsGuard (Enterprise IAM)', () => {
  let service: IamService;

  const actorSuperAdmin: IUserPayload = {
    userId: 'usr-superadmin-1',
    email: 'admin@hotel-pms.com',
    role: 'SUPERADMIN',
    fullName: 'Super Administrador Central',
    isGlobal: true,
    assignedHotelIds: ['*'],
    permissions: ['users.read', 'users.create', 'users.update', 'users.delete'],
  };

  const mockSuperAdminUser = {
    id: 'usr-superadmin-1',
    email: 'admin@hotel-pms.com',
    password_hash: bcrypt.hashSync('SuperAdmin2026!', 10),
    full_name: 'Super Administrador Central',
    phone: null,
    job_title: 'CTO',
    department: 'TI',
    document_type: null,
    document_number: null,
    avatar_url: null,
    role: 'SUPERADMIN',
    is_active: true,
    mfa_enabled: true,
    last_login_at: null,
    last_login_ip: null,
    role_id: 'role-sa',
    profile_id: 'prof-sa',
    createdAt: new Date(),
    updatedAt: new Date(),
    rbac_role: {
      id: 'role-sa',
      code: 'SUPERADMIN',
      name: 'Super Administrador',
      color: '#f59e0b',
      hierarchy_level: 100,
      is_system: true,
      is_active: true,
      permissions: [
        { permission: { id: 'p1', code: 'users.read', name: 'Ver Usuarios', module: 'users', action: 'read' } },
        { permission: { id: 'p2', code: 'users.create', name: 'Crear Usuarios', module: 'users', action: 'create' } },
      ],
    },
    profile: {
      id: 'prof-sa',
      code: 'SUPERADMIN_GLOBAL',
      name: 'Perfil Global',
      scope: 'GLOBAL',
      is_system: true,
      is_active: true,
      roles: [
        {
          role: {
            is_active: true,
            permissions: [
              { permission: { id: 'p3', code: 'audit.read', name: 'Ver Auditoría', module: 'audit', action: 'read' } },
            ],
          },
        },
      ],
    },
    direct_permissions: [
      {
        permission_id: 'p4',
        effect: 'ALLOW',
        permission: { id: 'p4', code: 'system.settings', name: 'Configuración', module: 'system', action: 'settings' },
      },
      {
        permission_id: 'p2',
        effect: 'DENY',
        permission: { id: 'p2', code: 'users.create', name: 'Crear Usuarios', module: 'users', action: 'create' },
      },
    ],
  };

  const mockRegularUser = {
    ...mockSuperAdminUser,
    id: 'usr-op-2',
    email: 'operador@hotel-pms.com',
    full_name: 'Operador Central',
    role: 'GLOBAL_ADMIN',
    role_id: 'role-op',
    rbac_role: {
      id: 'role-op',
      code: 'OPERATOR',
      name: 'Operador',
      color: '#3b82f6',
      hierarchy_level: 40,
      is_system: false,
      is_active: true,
      permissions: [
        { permission: { id: 'p1', code: 'users.read', name: 'Ver Usuarios', module: 'users', action: 'read' } },
      ],
    },
    direct_permissions: [],
  };

  const mockPrisma = {
    globalUser: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    userProfile: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    role: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    permission: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    globalAuditLog: {
      count: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
  };

  const mockConnectionManager = {
    getControlClient: jest.fn().mockReturnValue(mockPrisma),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IamService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
      ],
    }).compile();

    service = module.get<IamService>(IamService);
  });

  // --------------------------------------------------------------------------
  // Effective Permissions Resolution
  // --------------------------------------------------------------------------
  describe('computeEffectivePermissions', () => {
    it('should combine role + profile + directAllow and subtract directDeny', () => {
      const result = computeEffectivePermissions(mockSuperAdminUser);

      expect(result.fromRole).toEqual(['users.create', 'users.read']);
      expect(result.fromProfile).toEqual(['audit.read']);
      expect(result.directAllow).toEqual(['system.settings']);
      expect(result.directDeny).toEqual(['users.create']);
      // users.create is denied directly, so it is excluded from effective
      expect(result.effective).toEqual(['audit.read', 'system.settings', 'users.read']);
      expect(result.isSuperAdmin).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  describe('getSummary', () => {
    it('should return IAM KPIs and recent audit logs', async () => {
      mockPrisma.globalUser.count
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(4);
      mockPrisma.userProfile.count.mockResolvedValueOnce(2);
      mockPrisma.role.count.mockResolvedValueOnce(3);
      mockPrisma.permission.count.mockResolvedValueOnce(18);
      mockPrisma.globalAuditLog.count.mockResolvedValueOnce(12);
      mockPrisma.globalAuditLog.findMany.mockResolvedValueOnce([
        {
          id: 'log-1',
          user_id: 'usr-superadmin-1',
          action: 'USER_CREATED',
          entity: 'GlobalUser',
          entity_id: 'usr-op-2',
          ip_address: '127.0.0.1',
          details: { email: 'operador@hotel-pms.com' },
          createdAt: new Date(),
          user: { id: 'usr-superadmin-1', email: 'admin@hotel-pms.com', full_name: 'SuperAdmin' },
        },
      ]);

      const summary = await service.getSummary();

      expect(summary.users).toBe(5);
      expect(summary.activeUsers).toBe(4);
      expect(summary.inactiveUsers).toBe(1);
      expect(summary.profiles).toBe(2);
      expect(summary.roles).toBe(3);
      expect(summary.permissions).toBe(18);
      expect(summary.auditLogsTotal).toBe(12);
      expect(summary.recentAuditLogs).toHaveLength(1);
      expect(summary.recentAuditLogs[0].userEmail).toBe('admin@hotel-pms.com');
    });
  });

  // --------------------------------------------------------------------------
  // Users CRUD & Safeguards
  // --------------------------------------------------------------------------
  describe('Users CRUD & Safeguards', () => {
    it('should create user with bcrypt hash and write audit log', async () => {
      mockPrisma.globalUser.findUnique
        .mockResolvedValueOnce(null) // email uniqueness check
        .mockResolvedValueOnce({ id: actorSuperAdmin.userId }); // audit actor lookup
      mockPrisma.role.findUnique.mockResolvedValueOnce({ id: 'role-op', code: 'OPERATOR' });
      mockPrisma.userProfile.findUnique.mockResolvedValueOnce({ id: 'prof-1', code: 'OPS' });
      mockPrisma.globalUser.create.mockResolvedValueOnce(mockRegularUser);

      const created = await service.createUser(
        {
          email: 'operador@hotel-pms.com',
          password: 'OperatorPass2026!',
          fullName: 'Operador Central',
          roleId: 'role-op',
          profileId: 'prof-1',
          directPermissions: [{ permissionId: 'p1', effect: PermissionEffectDto.ALLOW }],
        },
        actorSuperAdmin,
        '127.0.0.1',
      );

      expect(created.email).toBe('operador@hotel-pms.com');
      const createCall = mockPrisma.globalUser.create.mock.calls[0][0];
      expect(createCall.data.password_hash).not.toBe('OperatorPass2026!');
      expect(bcrypt.compareSync('OperatorPass2026!', createCall.data.password_hash)).toBe(true);
      expect(mockPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'USER_CREATED', entity: 'GlobalUser' }),
        }),
      );
    });

    it('should reject duplicate user email with ConflictException', async () => {
      mockPrisma.globalUser.findUnique.mockResolvedValueOnce(mockSuperAdminUser);

      await expect(
        service.createUser(
          {
            email: 'admin@hotel-pms.com',
            password: 'Password2026!',
            fullName: 'Duplicado',
          },
          actorSuperAdmin,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should forbid self-delete with ForbiddenException', async () => {
      await expect(
        service.deleteUser(actorSuperAdmin.userId, actorSuperAdmin),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should forbid deleting the last active SUPERADMIN', async () => {
      const otherActor: IUserPayload = { ...actorSuperAdmin, userId: 'usr-other-admin' };
      mockPrisma.globalUser.findUnique.mockResolvedValueOnce(mockSuperAdminUser);
      mockPrisma.globalUser.count.mockResolvedValueOnce(1);

      await expect(
        service.deleteUser(mockSuperAdminUser.id, otherActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should forbid deactivating the last active SUPERADMIN', async () => {
      const otherActor: IUserPayload = { ...actorSuperAdmin, userId: 'usr-other-admin' };
      mockPrisma.globalUser.findUnique.mockResolvedValueOnce(mockSuperAdminUser);
      mockPrisma.globalUser.count.mockResolvedValueOnce(1);

      await expect(
        service.updateUserStatus(mockSuperAdminUser.id, { isActive: false }, otherActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow deleting a non-superadmin user and record audit log', async () => {
      mockPrisma.globalUser.findUnique
        .mockResolvedValueOnce(mockRegularUser)
        .mockResolvedValueOnce({ id: actorSuperAdmin.userId });
      mockPrisma.globalUser.delete.mockResolvedValueOnce(mockRegularUser);

      const res = await service.deleteUser(mockRegularUser.id, actorSuperAdmin);
      expect(res).toEqual({ deleted: true, id: mockRegularUser.id });
      expect(mockPrisma.globalAuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'USER_DELETED' }),
        }),
      );
    });

    it('should change user password with bcrypt hash and record audit log', async () => {
      mockPrisma.globalUser.findUnique
        .mockResolvedValueOnce(mockRegularUser)
        .mockResolvedValueOnce({ id: actorSuperAdmin.userId });
      mockPrisma.globalUser.update.mockResolvedValueOnce({
        id: mockRegularUser.id,
        email: mockRegularUser.email,
        updatedAt: new Date(),
      });

      const res = await service.changeUserPassword(
        mockRegularUser.id,
        { newPassword: 'NewPassword2026!' },
        actorSuperAdmin,
      );

      expect(res.id).toBe(mockRegularUser.id);
      const updateCall = mockPrisma.globalUser.update.mock.calls[0][0];
      expect(bcrypt.compareSync('NewPassword2026!', updateCall.data.password_hash)).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // Profiles, Roles & Permissions Guards
  // --------------------------------------------------------------------------
  describe('Profiles, Roles & Permissions CRUD & Safeguards', () => {
    it('should create custom profile with snake_case or camelCase fields', async () => {
      mockPrisma.userProfile.findUnique.mockResolvedValueOnce(null);
      mockPrisma.globalUser.findUnique.mockResolvedValueOnce({ id: actorSuperAdmin.userId });
      mockPrisma.userProfile.create.mockResolvedValueOnce({
        id: 'prof-custom',
        code: 'HOTEL_OPS',
        name: 'Operaciones Hotel',
        description: 'Perfil de hotel',
        scope: 'HOTEL',
        session_timeout_minutes: 240,
        max_concurrent_sessions: 2,
        require_mfa: true,
        allowed_modules: ['dashboard', 'hotels'],
        is_system: false,
        is_active: true,
        roles: [],
        _count: { users: 0 },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const profile = await service.createProfile(
        {
          code: 'hotel_ops',
          name: 'Operaciones Hotel',
          scope: ProfileScopeDto.HOTEL,
          session_timeout_minutes: 240,
          max_concurrent_sessions: 2,
          require_mfa: true,
          allowed_modules: ['dashboard', 'hotels'],
        },
        actorSuperAdmin,
      );

      expect(profile.code).toBe('HOTEL_OPS');
      expect(profile.sessionTimeoutMinutes).toBe(240);
      expect(profile.requireMfa).toBe(true);
    });

    it('should forbid deleting system profile or profile with assigned users', async () => {
      mockPrisma.userProfile.findUnique.mockResolvedValueOnce({
        id: 'prof-sa',
        code: 'SUPERADMIN_GLOBAL',
        name: 'Perfil Global',
        is_system: true,
        _count: { users: 1 },
      });

      await expect(service.deleteProfile('prof-sa', actorSuperAdmin)).rejects.toThrow(
        ForbiddenException,
      );

      mockPrisma.userProfile.findUnique.mockResolvedValueOnce({
        id: 'prof-busy',
        code: 'BUSY',
        name: 'Busy Profile',
        is_system: false,
        _count: { users: 2 },
      });

      await expect(service.deleteProfile('prof-busy', actorSuperAdmin)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should forbid deleting system role or role with assigned users', async () => {
      mockPrisma.role.findUnique.mockResolvedValueOnce({
        id: 'role-sa',
        code: 'SUPERADMIN',
        name: 'Super Administrador',
        is_system: true,
        _count: { users: 1 },
      });

      await expect(service.deleteRole('role-sa', actorSuperAdmin)).rejects.toThrow(
        ForbiddenException,
      );

      mockPrisma.role.findUnique.mockResolvedValueOnce({
        id: 'role-busy',
        code: 'OPS',
        name: 'Operador',
        is_system: false,
        _count: { users: 3 },
      });

      await expect(service.deleteRole('role-busy', actorSuperAdmin)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should return flat permissions array and groupedByModule map', async () => {
      mockPrisma.permission.findMany.mockResolvedValueOnce([
        { id: '1', code: 'users.read', name: 'Ver Usuarios', description: null, module: 'users', action: 'read', is_system: true, createdAt: new Date(), updatedAt: new Date() },
        { id: '2', code: 'roles.read', name: 'Ver Roles', description: null, module: 'roles', action: 'read', is_system: true, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await service.listPermissions();
      expect(result.total).toBe(2);
      expect(result.permissions).toHaveLength(2);
      expect(result.groupedByModule.users).toHaveLength(1);
      expect(result.groupedByModule.roles).toHaveLength(1);
    });

    it('should forbid deleting a system permission', async () => {
      mockPrisma.permission.findUnique.mockResolvedValueOnce({
        id: 'p1',
        code: 'users.read',
        name: 'Ver Usuarios',
        is_system: true,
      });

      await expect(service.deletePermission('p1', actorSuperAdmin)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw NotFoundException when getting non-existent user', async () => {
      mockPrisma.globalUser.findUnique.mockResolvedValueOnce(null);
      await expect(service.getUserById('missing-id')).rejects.toThrow(NotFoundException);
    });
  });

  // --------------------------------------------------------------------------
  // PermissionsGuard
  // --------------------------------------------------------------------------
  describe('PermissionsGuard', () => {
    const createMockContext = (user: any): ExecutionContext =>
      ({
        getHandler: jest.fn(),
        getClass: jest.fn(),
        switchToHttp: () => ({
          getRequest: () => ({ user }),
        }),
      }) as unknown as ExecutionContext;

    it('should always allow SUPERADMIN regardless of permissions array', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockImplementation((key: string) => {
          if (key === 'isPublic') return false;
          if (key === 'permissions') return ['roles.manage', 'system.settings'];
          return undefined;
        }),
      } as unknown as Reflector;

      const guard = new PermissionsGuard(reflector);
      const allowed = guard.canActivate(
        createMockContext({ userId: 'sa', role: 'SUPERADMIN', permissions: [] }),
      );
      expect(allowed).toBe(true);
    });

    it('should allow non-superadmin when all required permissions are present', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockImplementation((key: string) => {
          if (key === 'isPublic') return false;
          if (key === 'permissions') return ['users.read'];
          return undefined;
        }),
      } as unknown as Reflector;

      const guard = new PermissionsGuard(reflector);
      const allowed = guard.canActivate(
        createMockContext({ userId: 'op', role: 'GLOBAL_ADMIN', permissions: ['users.read'] }),
      );
      expect(allowed).toBe(true);
    });

    it('should throw ForbiddenException when non-superadmin lacks required permissions', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockImplementation((key: string) => {
          if (key === 'isPublic') return false;
          if (key === 'permissions') return ['users.delete'];
          return undefined;
        }),
      } as unknown as Reflector;

      const guard = new PermissionsGuard(reflector);
      expect(() =>
        guard.canActivate(
          createMockContext({ userId: 'op', role: 'GLOBAL_ADMIN', permissions: ['users.read'] }),
        ),
      ).toThrow(ForbiddenException);
    });
  });
});
