import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { IUserPayload } from '../../core/interfaces';
import {
  AuditQueryDto,
  ChangeUserPasswordDto,
  CreateIamUserDto,
  CreatePermissionDto,
  CreateProfileDto,
  CreateRoleDto,
  ListUsersQueryDto,
  UpdateIamUserDto,
  UpdatePermissionDto,
  UpdateProfileDto,
  UpdateRoleDto,
  UpdateUserStatusDto,
} from './dto/iam.dto';
import { computeEffectivePermissions } from './iam.utils';

const USER_FULL_INCLUDE = {
  rbac_role: {
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  },
  profile: {
    include: {
      roles: {
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      },
    },
  },
  direct_permissions: {
    include: { permission: true },
  },
} as const;

@Injectable()
export class IamService {
  private readonly logger = new Logger(IamService.name);

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  private get prisma() {
    return this.connectionManager.getControlClient();
  }

  private async recordAudit(
    actor: IUserPayload | undefined,
    action: string,
    entity: string,
    entityId?: string | null,
    details?: Record<string, any>,
    ipAddress?: string,
  ) {
    try {
      let validUserId: string | null = null;
      if (actor?.userId) {
        const exists = await this.prisma.globalUser.findUnique({
          where: { id: actor.userId },
          select: { id: true },
        });
        if (exists) {
          validUserId = exists.id;
        }
      }

      await this.prisma.globalAuditLog.create({
        data: {
          user_id: validUserId,
          action,
          entity,
          entity_id: entityId ?? null,
          ip_address: ipAddress ?? null,
          details: details ?? undefined,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write GlobalAuditLog (${action}): ${err.message}`);
    }
  }

  private isSuperAdminUser(user: any): boolean {
    return user?.role === 'SUPERADMIN' || user?.rbac_role?.code === 'SUPERADMIN';
  }

  private async countActiveSuperAdmins(): Promise<number> {
    return this.prisma.globalUser.count({
      where: {
        is_active: true,
        OR: [
          { role: 'SUPERADMIN' },
          { rbac_role: { code: 'SUPERADMIN' } },
        ],
      },
    });
  }

  private mapAuditLog(log: any) {
    return {
      id: log.id,
      userId: log.user_id ?? null,
      userEmail: log.user?.email ?? null,
      userName: log.user?.full_name ?? null,
      action: log.action,
      entity: log.entity,
      entityId: log.entity_id ?? null,
      ipAddress: log.ip_address ?? null,
      details: log.details ?? null,
      createdAt: log.createdAt,
    };
  }

  private mapUser(user: any, includeBreakdown = false) {
    const breakdown = computeEffectivePermissions(user);

    const base = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone ?? null,
      jobTitle: user.job_title ?? null,
      department: user.department ?? null,
      documentType: user.document_type ?? null,
      documentNumber: user.document_number ?? null,
      avatarUrl: user.avatar_url ?? null,
      role: user.role,
      isActive: user.is_active,
      mfaEnabled: user.mfa_enabled ?? false,
      lastLoginAt: user.last_login_at ?? null,
      lastLoginIp: user.last_login_ip ?? null,
      roleId: user.role_id ?? null,
      profileId: user.profile_id ?? null,
      rbacRole: user.rbac_role
        ? {
            id: user.rbac_role.id,
            code: user.rbac_role.code,
            name: user.rbac_role.name,
            color: user.rbac_role.color,
            hierarchyLevel: user.rbac_role.hierarchy_level,
            isSystem: user.rbac_role.is_system,
          }
        : null,
      profile: user.profile
        ? {
            id: user.profile.id,
            code: user.profile.code,
            name: user.profile.name,
            scope: user.profile.scope,
            isSystem: user.profile.is_system,
          }
        : null,
      directPermissions: (user.direct_permissions || []).map((dp: any) => ({
        permissionId: dp.permission_id,
        code: dp.permission?.code ?? '',
        name: dp.permission?.name ?? '',
        module: dp.permission?.module ?? '',
        effect: dp.effect,
      })),
      effectivePermissionsCount: breakdown.effective.length,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    if (includeBreakdown) {
      return {
        ...base,
        effectivePermissions: breakdown,
      };
    }

    return base;
  }

  private mapProfile(profile: any, includeUsers = false) {
    const allowedModules = Array.isArray(profile.allowed_modules)
      ? profile.allowed_modules
      : [];
    const roles = (profile.roles || [])
      .map((pr: any) => pr.role)
      .filter(Boolean)
      .map((r: any) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        color: r.color,
        hierarchyLevel: r.hierarchy_level,
      }));

    const base = {
      id: profile.id,
      code: profile.code,
      name: profile.name,
      description: profile.description ?? null,
      scope: profile.scope,
      sessionTimeoutMinutes: profile.session_timeout_minutes,
      maxConcurrentSessions: profile.max_concurrent_sessions,
      requireMfa: profile.require_mfa,
      allowedModules,
      isSystem: profile.is_system,
      isActive: profile.is_active,
      roles,
      roleIds: roles.map((r: any) => r.id),
      usersCount: profile._count?.users ?? (profile.users ? profile.users.length : 0),
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };

    if (includeUsers) {
      return {
        ...base,
        users: (profile.users || []).map((u: any) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          isActive: u.is_active,
        })),
      };
    }

    return base;
  }

  private mapRole(role: any, includeUsers = false) {
    const permissions = (role.permissions || [])
      .map((rp: any) => rp.permission)
      .filter(Boolean)
      .map((p: any) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        module: p.module,
        action: p.action,
      }));

    const base = {
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description ?? null,
      color: role.color,
      hierarchyLevel: role.hierarchy_level,
      isSystem: role.is_system,
      isActive: role.is_active,
      permissionIds: permissions.map((p: any) => p.id),
      permissions,
      permissionsCount: permissions.length,
      usersCount: role._count?.users ?? (role.users ? role.users.length : 0),
      profilesCount: role._count?.profiles ?? 0,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };

    if (includeUsers) {
      return {
        ...base,
        users: (role.users || []).map((u: any) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          isActive: u.is_active,
        })),
      };
    }

    return base;
  }

  private mapPermission(p: any) {
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description ?? null,
      module: p.module,
      action: p.action,
      isSystem: p.is_system,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  // ==========================================================================
  // SUMMARY
  // ==========================================================================

  async getSummary() {
    const [
      users,
      activeUsers,
      profiles,
      roles,
      permissions,
      auditLogsTotal,
      recentAuditLogs,
    ] = await Promise.all([
      this.prisma.globalUser.count(),
      this.prisma.globalUser.count({ where: { is_active: true } }),
      this.prisma.userProfile.count(),
      this.prisma.role.count(),
      this.prisma.permission.count(),
      this.prisma.globalAuditLog.count(),
      this.prisma.globalAuditLog.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, full_name: true } },
        },
      }),
    ]);

    return {
      users,
      activeUsers,
      inactiveUsers: users - activeUsers,
      profiles,
      roles,
      permissions,
      auditLogsTotal,
      recentAuditLogs: recentAuditLogs.map((log) => this.mapAuditLog(log)),
    };
  }

  // ==========================================================================
  // USERS CRUD
  // ==========================================================================

  async listUsers(query: ListUsersQueryDto = {}) {
    const where: any = {};

    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.OR = [
        { full_name: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { department: { contains: term, mode: 'insensitive' } },
        { job_title: { contains: term, mode: 'insensitive' } },
      ];
    }

    if (query.roleId) {
      where.role_id = query.roleId;
    }

    if (query.profileId) {
      where.profile_id = query.profileId;
    }

    if (query.isActive === 'true') {
      where.is_active = true;
    } else if (query.isActive === 'false') {
      where.is_active = false;
    }

    const users = await this.prisma.globalUser.findMany({
      where,
      include: USER_FULL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });

    return users.map((u) => this.mapUser(u, false));
  }

  async getUserById(id: string) {
    const user = await this.prisma.globalUser.findUnique({
      where: { id },
      include: USER_FULL_INCLUDE,
    });

    if (!user) {
      throw new NotFoundException(`Usuario con ID '${id}' no encontrado`);
    }

    return this.mapUser(user, true);
  }

  async createUser(dto: CreateIamUserDto, actor: IUserPayload, ipAddress?: string) {
    const email = dto.email.toLowerCase().trim();
    const fullName = (dto.fullName || dto.full_name || '').trim();
    if (!fullName) {
      throw new BadRequestException('El nombre completo (fullName) es obligatorio');
    }

    const existing = await this.prisma.globalUser.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException(`Ya existe un usuario registrado con el correo '${email}'`);
    }

    const roleId = dto.roleId !== undefined ? dto.roleId : dto.role_id;
    const profileId = dto.profileId !== undefined ? dto.profileId : dto.profile_id;

    let resolvedRoleCode: string | null = null;
    if (roleId) {
      const roleObj = await this.prisma.role.findUnique({ where: { id: roleId } });
      if (!roleObj) {
        throw new BadRequestException(`El rol especificado ('${roleId}') no existe`);
      }
      resolvedRoleCode = roleObj.code;
    }

    if (profileId) {
      const profileObj = await this.prisma.userProfile.findUnique({ where: { id: profileId } });
      if (!profileObj) {
        throw new BadRequestException(`El perfil especificado ('${profileId}') no existe`);
      }
    }

    const legacyRole: 'SUPERADMIN' | 'GLOBAL_ADMIN' =
      dto.role === 'SUPERADMIN' || resolvedRoleCode === 'SUPERADMIN'
        ? 'SUPERADMIN'
        : 'GLOBAL_ADMIN';

    const passwordHash = bcrypt.hashSync(dto.password, 10);

    const directPermsData =
      dto.directPermissions && dto.directPermissions.length > 0
        ? {
            create: dto.directPermissions.map((dp) => ({
              permission_id: dp.permissionId,
              effect: dp.effect,
            })),
          }
        : undefined;

    const created = await this.prisma.globalUser.create({
      data: {
        email,
        password_hash: passwordHash,
        full_name: fullName,
        phone: dto.phone ?? null,
        job_title: dto.jobTitle ?? dto.job_title ?? null,
        department: dto.department ?? null,
        document_type: dto.documentType ?? dto.document_type ?? null,
        document_number: dto.documentNumber ?? dto.document_number ?? null,
        avatar_url: dto.avatarUrl ?? dto.avatar_url ?? null,
        mfa_enabled: dto.mfaEnabled ?? dto.mfa_enabled ?? false,
        is_active: dto.isActive ?? dto.is_active ?? true,
        role: legacyRole,
        role_id: roleId || null,
        profile_id: profileId || null,
        direct_permissions: directPermsData,
      },
      include: USER_FULL_INCLUDE,
    });

    await this.recordAudit(
      actor,
      'USER_CREATED',
      'GlobalUser',
      created.id,
      {
        email: created.email,
        fullName: created.full_name,
        role: created.role,
        roleId: created.role_id,
        profileId: created.profile_id,
      },
      ipAddress,
    );

    return this.mapUser(created, true);
  }

  async updateUser(id: string, dto: UpdateIamUserDto, actor: IUserPayload, ipAddress?: string) {
    const existing = await this.prisma.globalUser.findUnique({
      where: { id },
      include: USER_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException(`Usuario con ID '${id}' no encontrado`);
    }

    const updateData: any = {};

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.toLowerCase().trim();
      if (normalizedEmail !== existing.email) {
        const conflict = await this.prisma.globalUser.findUnique({
          where: { email: normalizedEmail },
        });
        if (conflict) {
          throw new ConflictException(`El correo '${normalizedEmail}' ya está en uso`);
        }
        updateData.email = normalizedEmail;
      }
    }

    const fullName = dto.fullName ?? dto.full_name;
    if (fullName !== undefined) updateData.full_name = fullName.trim();
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    const jobTitle = dto.jobTitle !== undefined ? dto.jobTitle : dto.job_title;
    if (jobTitle !== undefined) updateData.job_title = jobTitle;
    if (dto.department !== undefined) updateData.department = dto.department;
    const docType = dto.documentType !== undefined ? dto.documentType : dto.document_type;
    if (docType !== undefined) updateData.document_type = docType;
    const docNum = dto.documentNumber !== undefined ? dto.documentNumber : dto.document_number;
    if (docNum !== undefined) updateData.document_number = docNum;
    const avatarUrl = dto.avatarUrl !== undefined ? dto.avatarUrl : dto.avatar_url;
    if (avatarUrl !== undefined) updateData.avatar_url = avatarUrl;
    const mfaEnabled = dto.mfaEnabled !== undefined ? dto.mfaEnabled : dto.mfa_enabled;
    if (mfaEnabled !== undefined) updateData.mfa_enabled = mfaEnabled;

    const requestedIsActive = dto.isActive !== undefined ? dto.isActive : dto.is_active;
    const requestedRoleId = dto.roleId !== undefined ? dto.roleId : dto.role_id;
    const requestedProfileId = dto.profileId !== undefined ? dto.profileId : dto.profile_id;

    let newRoleCode: string | null = existing.rbac_role?.code ?? null;
    if (requestedRoleId !== undefined) {
      if (requestedRoleId === null || requestedRoleId === '') {
        updateData.role_id = null;
        newRoleCode = null;
      } else {
        const roleObj = await this.prisma.role.findUnique({ where: { id: requestedRoleId } });
        if (!roleObj) {
          throw new BadRequestException(`El rol especificado ('${requestedRoleId}') no existe`);
        }
        updateData.role_id = roleObj.id;
        newRoleCode = roleObj.code;
      }
    }

    if (requestedProfileId !== undefined) {
      if (requestedProfileId === null || requestedProfileId === '') {
        updateData.profile_id = null;
      } else {
        const profileObj = await this.prisma.userProfile.findUnique({
          where: { id: requestedProfileId },
        });
        if (!profileObj) {
          throw new BadRequestException(`El perfil especificado ('${requestedProfileId}') no existe`);
        }
        updateData.profile_id = profileObj.id;
      }
    }

    const nextLegacyRole: 'SUPERADMIN' | 'GLOBAL_ADMIN' =
      dto.role !== undefined
        ? dto.role
        : requestedRoleId !== undefined
          ? newRoleCode === 'SUPERADMIN'
            ? 'SUPERADMIN'
            : 'GLOBAL_ADMIN'
          : existing.role;

    if (dto.role !== undefined || requestedRoleId !== undefined) {
      updateData.role = nextLegacyRole;
    }

    const nextIsActive = requestedIsActive !== undefined ? requestedIsActive : existing.is_active;
    if (requestedIsActive !== undefined) {
      if (!requestedIsActive && id === actor.userId) {
        throw new ForbiddenException('No puedes desactivar tu propia cuenta');
      }
      updateData.is_active = requestedIsActive;
    }

    // Protect last active SUPERADMIN against deactivation or role downgrade
    const wasActiveSuperAdmin = this.isSuperAdminUser(existing) && existing.is_active;
    const willBeActiveSuperAdmin =
      nextIsActive && (nextLegacyRole === 'SUPERADMIN' || newRoleCode === 'SUPERADMIN');

    if (wasActiveSuperAdmin && !willBeActiveSuperAdmin) {
      const activeSuperAdmins = await this.countActiveSuperAdmins();
      if (activeSuperAdmins <= 1) {
        throw new BadRequestException(
          'No se puede desactivar ni degradar al último Super Administrador activo del sistema',
        );
      }
    }

    if (dto.directPermissions !== undefined) {
      updateData.direct_permissions = {
        deleteMany: {},
        create: dto.directPermissions.map((dp) => ({
          permission_id: dp.permissionId,
          effect: dp.effect,
        })),
      };
    }

    const updated = await this.prisma.globalUser.update({
      where: { id },
      data: updateData,
      include: USER_FULL_INCLUDE,
    });

    await this.recordAudit(
      actor,
      'USER_UPDATED',
      'GlobalUser',
      updated.id,
      {
        email: updated.email,
        updatedFields: Object.keys(updateData),
      },
      ipAddress,
    );

    return this.mapUser(updated, true);
  }

  async updateUserStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const isActive = dto.isActive !== undefined ? dto.isActive : dto.is_active;
    if (typeof isActive !== 'boolean') {
      throw new BadRequestException('Debe especificar isActive (boolean)');
    }

    const existing = await this.prisma.globalUser.findUnique({
      where: { id },
      include: USER_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException(`Usuario con ID '${id}' no encontrado`);
    }

    if (!isActive && id === actor.userId) {
      throw new ForbiddenException('No puedes desactivar tu propia cuenta');
    }

    if (!isActive && this.isSuperAdminUser(existing) && existing.is_active) {
      const activeSuperAdmins = await this.countActiveSuperAdmins();
      if (activeSuperAdmins <= 1) {
        throw new BadRequestException(
          'No se puede desactivar al último Super Administrador activo del sistema',
        );
      }
    }

    const updated = await this.prisma.globalUser.update({
      where: { id },
      data: { is_active: isActive },
      include: USER_FULL_INCLUDE,
    });

    await this.recordAudit(
      actor,
      'USER_STATUS_CHANGED',
      'GlobalUser',
      updated.id,
      { email: updated.email, isActive },
      ipAddress,
    );

    return this.mapUser(updated, true);
  }

  async changeUserPassword(
    id: string,
    dto: ChangeUserPasswordDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const newPassword = dto.newPassword || dto.password;
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException('La nueva contraseña debe tener al menos 8 caracteres');
    }

    const existing = await this.prisma.globalUser.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Usuario con ID '${id}' no encontrado`);
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    const updated = await this.prisma.globalUser.update({
      where: { id },
      data: { password_hash: passwordHash },
    });

    await this.recordAudit(
      actor,
      'USER_PASSWORD_CHANGED',
      'GlobalUser',
      updated.id,
      { email: updated.email },
      ipAddress,
    );

    return {
      id: updated.id,
      email: updated.email,
      updatedAt: updated.updatedAt,
    };
  }

  async deleteUser(id: string, actor: IUserPayload, ipAddress?: string) {
    if (id === actor.userId) {
      throw new ForbiddenException('No puedes eliminar tu propio usuario');
    }

    const existing = await this.prisma.globalUser.findUnique({
      where: { id },
      include: { rbac_role: true },
    });

    if (!existing) {
      throw new NotFoundException(`Usuario con ID '${id}' no encontrado`);
    }

    if (this.isSuperAdminUser(existing) && existing.is_active) {
      const activeSuperAdmins = await this.countActiveSuperAdmins();
      if (activeSuperAdmins <= 1) {
        throw new BadRequestException(
          'No se puede eliminar al último Super Administrador activo del sistema',
        );
      }
    }

    await this.prisma.globalUser.delete({ where: { id } });

    await this.recordAudit(
      actor,
      'USER_DELETED',
      'GlobalUser',
      id,
      { email: existing.email, fullName: existing.full_name },
      ipAddress,
    );

    return { deleted: true, id };
  }

  // ==========================================================================
  // PROFILES CRUD
  // ==========================================================================

  async listProfiles() {
    const profiles = await this.prisma.userProfile.findMany({
      include: {
        roles: { include: { role: true } },
        _count: { select: { users: true } },
      },
      orderBy: [{ is_system: 'desc' }, { createdAt: 'asc' }],
    });

    return profiles.map((p) => this.mapProfile(p, false));
  }

  async getProfileById(id: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { id },
      include: {
        roles: { include: { role: true } },
        users: {
          select: { id: true, email: true, full_name: true, is_active: true },
        },
        _count: { select: { users: true } },
      },
    });

    if (!profile) {
      throw new NotFoundException(`Perfil con ID '${id}' no encontrado`);
    }

    return this.mapProfile(profile, true);
  }

  async createProfile(dto: CreateProfileDto, actor: IUserPayload, ipAddress?: string) {
    const code = dto.code.trim().toUpperCase();
    const conflict = await this.prisma.userProfile.findUnique({ where: { code } });
    if (conflict) {
      throw new ConflictException(`Ya existe un perfil con el código '${code}'`);
    }

    const sessionTimeout =
      dto.sessionTimeoutMinutes ?? dto.session_timeout_minutes ?? 480;
    const maxSessions =
      dto.maxConcurrentSessions ?? dto.max_concurrent_sessions ?? 3;
    const requireMfa = dto.requireMfa ?? dto.require_mfa ?? false;
    const allowedModules = dto.allowedModules ?? dto.allowed_modules ?? [];
    const isActive = dto.isActive ?? dto.is_active ?? true;

    const created = await this.prisma.userProfile.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description ?? null,
        scope: dto.scope ?? 'GLOBAL',
        session_timeout_minutes: sessionTimeout,
        max_concurrent_sessions: maxSessions,
        require_mfa: requireMfa,
        allowed_modules: allowedModules,
        is_system: false,
        is_active: isActive,
        roles:
          dto.roleIds && dto.roleIds.length > 0
            ? {
                create: dto.roleIds.map((roleId) => ({ role_id: roleId })),
              }
            : undefined,
      },
      include: {
        roles: { include: { role: true } },
        _count: { select: { users: true } },
      },
    });

    await this.recordAudit(
      actor,
      'PROFILE_CREATED',
      'UserProfile',
      created.id,
      { code: created.code, name: created.name, scope: created.scope },
      ipAddress,
    );

    return this.mapProfile(created, false);
  }

  async updateProfile(id: string, dto: UpdateProfileDto, actor: IUserPayload, ipAddress?: string) {
    const existing = await this.prisma.userProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Perfil con ID '${id}' no encontrado`);
    }

    const updateData: any = {};

    if (dto.code !== undefined) {
      const normalizedCode = dto.code.trim().toUpperCase();
      if (existing.is_system && normalizedCode !== existing.code) {
        throw new ForbiddenException('No se puede cambiar el código de un perfil del sistema');
      }
      if (normalizedCode !== existing.code) {
        const conflict = await this.prisma.userProfile.findUnique({
          where: { code: normalizedCode },
        });
        if (conflict) {
          throw new ConflictException(`Ya existe un perfil con el código '${normalizedCode}'`);
        }
        updateData.code = normalizedCode;
      }
    }

    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.scope !== undefined) updateData.scope = dto.scope;

    const sessionTimeout = dto.sessionTimeoutMinutes ?? dto.session_timeout_minutes;
    if (sessionTimeout !== undefined) updateData.session_timeout_minutes = sessionTimeout;

    const maxSessions = dto.maxConcurrentSessions ?? dto.max_concurrent_sessions;
    if (maxSessions !== undefined) updateData.max_concurrent_sessions = maxSessions;

    const requireMfa = dto.requireMfa ?? dto.require_mfa;
    if (requireMfa !== undefined) updateData.require_mfa = requireMfa;

    const allowedModules = dto.allowedModules ?? dto.allowed_modules;
    if (allowedModules !== undefined) updateData.allowed_modules = allowedModules;

    const isActive = dto.isActive ?? dto.is_active;
    if (isActive !== undefined) {
      if (existing.is_system && !isActive) {
        throw new ForbiddenException('No se puede desactivar un perfil del sistema');
      }
      updateData.is_active = isActive;
    }

    if (dto.roleIds !== undefined) {
      updateData.roles = {
        deleteMany: {},
        create: dto.roleIds.map((roleId) => ({ role_id: roleId })),
      };
    }

    const updated = await this.prisma.userProfile.update({
      where: { id },
      data: updateData,
      include: {
        roles: { include: { role: true } },
        _count: { select: { users: true } },
      },
    });

    await this.recordAudit(
      actor,
      'PROFILE_UPDATED',
      'UserProfile',
      updated.id,
      { code: updated.code, updatedFields: Object.keys(updateData) },
      ipAddress,
    );

    return this.mapProfile(updated, false);
  }

  async deleteProfile(id: string, actor: IUserPayload, ipAddress?: string) {
    const existing = await this.prisma.userProfile.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });

    if (!existing) {
      throw new NotFoundException(`Perfil con ID '${id}' no encontrado`);
    }

    if (existing.is_system) {
      throw new ForbiddenException('No se puede eliminar un perfil protegido del sistema');
    }

    if (existing._count.users > 0) {
      throw new BadRequestException(
        `No se puede eliminar el perfil '${existing.name}' porque tiene ${existing._count.users} usuario(s) asignado(s)`,
      );
    }

    await this.prisma.userProfile.delete({ where: { id } });

    await this.recordAudit(
      actor,
      'PROFILE_DELETED',
      'UserProfile',
      id,
      { code: existing.code, name: existing.name },
      ipAddress,
    );

    return { deleted: true, id };
  }

  // ==========================================================================
  // ROLES CRUD
  // ==========================================================================

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true, profiles: true } },
      },
      orderBy: [{ hierarchy_level: 'desc' }, { createdAt: 'asc' }],
    });

    return roles.map((r) => this.mapRole(r, false));
  }

  async getRoleById(id: string) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        permissions: { include: { permission: true } },
        users: {
          select: { id: true, email: true, full_name: true, is_active: true },
        },
        _count: { select: { users: true, profiles: true } },
      },
    });

    if (!role) {
      throw new NotFoundException(`Rol con ID '${id}' no encontrado`);
    }

    return this.mapRole(role, true);
  }

  async createRole(dto: CreateRoleDto, actor: IUserPayload, ipAddress?: string) {
    const code = dto.code.trim().toUpperCase();
    const conflict = await this.prisma.role.findUnique({ where: { code } });
    if (conflict) {
      throw new ConflictException(`Ya existe un rol con el código '${code}'`);
    }

    const hierarchyLevel = dto.hierarchyLevel ?? dto.hierarchy_level ?? 10;
    const isActive = dto.isActive ?? dto.is_active ?? true;

    const created = await this.prisma.role.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description ?? null,
        color: dto.color ?? '#f59e0b',
        hierarchy_level: hierarchyLevel,
        is_system: false,
        is_active: isActive,
        permissions:
          dto.permissionIds && dto.permissionIds.length > 0
            ? {
                create: dto.permissionIds.map((permissionId) => ({
                  permission_id: permissionId,
                })),
              }
            : undefined,
      },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true, profiles: true } },
      },
    });

    await this.recordAudit(
      actor,
      'ROLE_CREATED',
      'Role',
      created.id,
      {
        code: created.code,
        name: created.name,
        permissionsCount: dto.permissionIds?.length ?? 0,
      },
      ipAddress,
    );

    return this.mapRole(created, false);
  }

  async updateRole(id: string, dto: UpdateRoleDto, actor: IUserPayload, ipAddress?: string) {
    const existing = await this.prisma.role.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Rol con ID '${id}' no encontrado`);
    }

    const updateData: any = {};

    if (dto.code !== undefined) {
      const normalizedCode = dto.code.trim().toUpperCase();
      if (existing.is_system && normalizedCode !== existing.code) {
        throw new ForbiddenException('No se puede cambiar el código de un rol del sistema');
      }
      if (normalizedCode !== existing.code) {
        const conflict = await this.prisma.role.findUnique({
          where: { code: normalizedCode },
        });
        if (conflict) {
          throw new ConflictException(`Ya existe un rol con el código '${normalizedCode}'`);
        }
        updateData.code = normalizedCode;
      }
    }

    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.color !== undefined) updateData.color = dto.color;

    const hierarchyLevel = dto.hierarchyLevel ?? dto.hierarchy_level;
    if (hierarchyLevel !== undefined) updateData.hierarchy_level = hierarchyLevel;

    const isActive = dto.isActive ?? dto.is_active;
    if (isActive !== undefined) {
      if (existing.is_system && !isActive) {
        throw new ForbiddenException('No se puede desactivar un rol del sistema');
      }
      updateData.is_active = isActive;
    }

    if (dto.permissionIds !== undefined) {
      updateData.permissions = {
        deleteMany: {},
        create: dto.permissionIds.map((permissionId) => ({
          permission_id: permissionId,
        })),
      };
    }

    const updated = await this.prisma.role.update({
      where: { id },
      data: updateData,
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true, profiles: true } },
      },
    });

    await this.recordAudit(
      actor,
      'ROLE_UPDATED',
      'Role',
      updated.id,
      { code: updated.code, updatedFields: Object.keys(updateData) },
      ipAddress,
    );

    return this.mapRole(updated, false);
  }

  async deleteRole(id: string, actor: IUserPayload, ipAddress?: string) {
    const existing = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });

    if (!existing) {
      throw new NotFoundException(`Rol con ID '${id}' no encontrado`);
    }

    if (existing.is_system) {
      throw new ForbiddenException('No se puede eliminar un rol protegido del sistema');
    }

    if (existing._count.users > 0) {
      throw new BadRequestException(
        `No se puede eliminar el rol '${existing.name}' porque tiene ${existing._count.users} usuario(s) asignado(s)`,
      );
    }

    await this.prisma.role.delete({ where: { id } });

    await this.recordAudit(
      actor,
      'ROLE_DELETED',
      'Role',
      id,
      { code: existing.code, name: existing.name },
      ipAddress,
    );

    return { deleted: true, id };
  }

  // ==========================================================================
  // PERMISSIONS CRUD
  // ==========================================================================

  async listPermissions() {
    const raw = await this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });

    const permissions = raw.map((p) => this.mapPermission(p));
    const groupedByModule: Record<string, ReturnType<IamService['mapPermission']>[]> = {};

    for (const perm of permissions) {
      if (!groupedByModule[perm.module]) {
        groupedByModule[perm.module] = [];
      }
      groupedByModule[perm.module].push(perm);
    }

    return {
      permissions,
      groupedByModule,
      total: permissions.length,
    };
  }

  async createPermission(dto: CreatePermissionDto, actor: IUserPayload, ipAddress?: string) {
    const code = dto.code.trim().toLowerCase();
    const conflict = await this.prisma.permission.findUnique({ where: { code } });
    if (conflict) {
      throw new ConflictException(`Ya existe un permiso con el código '${code}'`);
    }

    const created = await this.prisma.permission.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description ?? null,
        module: dto.module.trim().toLowerCase(),
        action: dto.action.trim().toLowerCase(),
        is_system: false,
      },
    });

    await this.recordAudit(
      actor,
      'PERMISSION_CREATED',
      'Permission',
      created.id,
      { code: created.code, module: created.module, action: created.action },
      ipAddress,
    );

    return this.mapPermission(created);
  }

  async updatePermission(
    id: string,
    dto: UpdatePermissionDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.permission.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Permiso con ID '${id}' no encontrado`);
    }

    const updateData: any = {};

    if (dto.code !== undefined) {
      const normalizedCode = dto.code.trim().toLowerCase();
      if (existing.is_system && normalizedCode !== existing.code) {
        throw new ForbiddenException('No se puede modificar el código de un permiso del sistema');
      }
      if (normalizedCode !== existing.code) {
        const conflict = await this.prisma.permission.findUnique({
          where: { code: normalizedCode },
        });
        if (conflict) {
          throw new ConflictException(`Ya existe un permiso con el código '${normalizedCode}'`);
        }
        updateData.code = normalizedCode;
      }
    }

    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.module !== undefined) updateData.module = dto.module.trim().toLowerCase();
    if (dto.action !== undefined) updateData.action = dto.action.trim().toLowerCase();

    const updated = await this.prisma.permission.update({
      where: { id },
      data: updateData,
    });

    await this.recordAudit(
      actor,
      'PERMISSION_UPDATED',
      'Permission',
      updated.id,
      { code: updated.code, updatedFields: Object.keys(updateData) },
      ipAddress,
    );

    return this.mapPermission(updated);
  }

  async deletePermission(id: string, actor: IUserPayload, ipAddress?: string) {
    const existing = await this.prisma.permission.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Permiso con ID '${id}' no encontrado`);
    }

    if (existing.is_system) {
      throw new ForbiddenException('No se puede eliminar un permiso protegido del sistema');
    }

    await this.prisma.permission.delete({ where: { id } });

    await this.recordAudit(
      actor,
      'PERMISSION_DELETED',
      'Permission',
      id,
      { code: existing.code, name: existing.name },
      ipAddress,
    );

    return { deleted: true, id };
  }

  // ==========================================================================
  // AUDIT LOGS
  // ==========================================================================

  async listAuditLogs(query: AuditQueryDto = {}) {
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const page = Math.max(Number(query.page) || 1, 1);
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.entity) {
      where.entity = { equals: query.entity, mode: 'insensitive' };
    }
    if (query.action) {
      where.action = { contains: query.action, mode: 'insensitive' };
    }

    const [total, items] = await Promise.all([
      this.prisma.globalAuditLog.count({ where }),
      this.prisma.globalAuditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, full_name: true } },
        },
      }),
    ]);

    return {
      items: items.map((log) => this.mapAuditLog(log)),
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    };
  }
}
