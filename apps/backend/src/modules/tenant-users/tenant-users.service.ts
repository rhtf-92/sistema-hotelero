import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { seedHotelRbacFoundation } from '@hotel-pms/database';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import {
  ChangeTenantPasswordDto,
  CreateHotelRoleDto,
  CreateTenantUserDto,
  ListTenantAuditQueryDto,
  ListTenantUsersQueryDto,
  TenantRoleDto,
  UpdateHotelRoleDto,
  UpdateHotelRolePermissionsDto,
  UpdateTenantUserDto,
} from './dto/tenant-users.dto';
import {
  computeTenantEffectivePermissions,
  deriveAllowedModulesFromPermissions,
} from './tenant-rbac.utils';

export interface HotelPermissionDto {
  id: string;
  code: string;
  module: string;
  action: string;
  name: string;
  description: string | null;
  isSystem: boolean;
}

export interface HotelRoleDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  baseRole: 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR';
  hierarchyLevel: number;
  color: string;
  isSystem: boolean;
  isActive: boolean;
  permissionIds: string[];
  permissionCodes: string[];
  allowedModules: string[];
  usersCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantUserDirectPermissionDto {
  permissionId: string;
  code: string;
  name: string;
  module: string;
  effect: 'ALLOW' | 'DENY';
}

export interface TenantUserDto {
  id: string;
  email: string;
  fullName: string;
  role: 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR';
  roleId: string | null;
  roleCode: string;
  roleName: string;
  roleColor: string;
  hierarchyLevel: number;
  phone: string | null;
  documentNumber: string | null;
  jobTitle: string | null;
  department: string | null;
  shiftSchedule: string | null;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  isActive: boolean;
  effectivePermissions: string[];
  allowedModules: string[];
  directPermissions: TenantUserDirectPermissionDto[];
  createdAt: string;
  updatedAt: string;
}

const TENANT_USER_RBAC_INCLUDE = {
  rbac_role: {
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  },
  direct_permissions: {
    include: { permission: true },
  },
} as const;

const HOTEL_ROLE_INCLUDE = {
  permissions: {
    include: { permission: true },
  },
  _count: {
    select: { users: true },
  },
} as const;

@Injectable()
export class TenantUsersService {
  private readonly logger = new Logger(TenantUsersService.name);
  private readonly seededHotels = new Set<string>();

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  private cleanOptionalStr(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private toIso(val: unknown): string {
    if (val instanceof Date) return val.toISOString();
    return val ? String(val) : new Date().toISOString();
  }

  /**
   * Ensures a hotel's isolated tenant DB has the 8 default HotelRoles and 37 HotelPermissions seeded
   * (cached once per hotelId in memory, 100% tolerant to minimal unit-test mocks).
   */
  async ensureHotelRbacSeeded(hotelId: string, client: any): Promise<void> {
    if (!hotelId || this.seededHotels.has(hotelId)) return;
    if (!client?.hotelRole?.count || !client?.hotelPermission?.upsert) return;

    try {
      const rolesCount = await client.hotelRole.count();
      if (rolesCount === 0) {
        await seedHotelRbacFoundation(client);
      }
      this.seededHotels.add(hotelId);
    } catch (err: any) {
      this.logger.warn(`Could not auto-seed hotel RBAC for [${hotelId}]: ${err?.message}`);
    }
  }

  private mapPermission(p: any): HotelPermissionDto {
    return {
      id: p.id,
      code: p.code,
      module: p.module,
      action: p.action,
      name: p.name,
      description: p.description ?? null,
      isSystem: Boolean(p.is_system),
    };
  }

  private mapRole(r: any): HotelRoleDto {
    const perms = Array.isArray(r.permissions) ? r.permissions : [];
    const permissionIds: string[] = [];
    const permissionCodes: string[] = [];

    for (const rp of perms) {
      if (rp?.permission?.id) permissionIds.push(rp.permission.id);
      else if (rp?.permission_id) permissionIds.push(rp.permission_id);
      if (rp?.permission?.code) permissionCodes.push(rp.permission.code);
    }

    permissionCodes.sort();

    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description ?? null,
      baseRole: r.base_role || 'RECEPCIONISTA',
      hierarchyLevel: Number(r.hierarchy_level ?? 50),
      color: r.color || 'amber',
      isSystem: Boolean(r.is_system),
      isActive: r.is_active !== false,
      permissionIds,
      permissionCodes,
      allowedModules: deriveAllowedModulesFromPermissions(permissionCodes),
      usersCount: Number(r._count?.users ?? 0),
      createdAt: this.toIso(r.created_at ?? r.createdAt),
      updatedAt: this.toIso(r.updated_at ?? r.updatedAt),
    };
  }

  private mapTenantUser(u: any): TenantUserDto {
    const computed = computeTenantEffectivePermissions(u);
    const directPermissions: TenantUserDirectPermissionDto[] = Array.isArray(u.direct_permissions)
      ? u.direct_permissions
          .filter((dp: any) => Boolean(dp?.permission))
          .map((dp: any) => ({
            permissionId: dp.permission_id ?? dp.permission.id,
            code: dp.permission.code,
            name: dp.permission.name,
            module: dp.permission.module,
            effect: String(dp.effect || 'ALLOW').toUpperCase() === 'DENY' ? 'DENY' : 'ALLOW',
          }))
      : [];

    return {
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
      roleId: u.role_id ?? u.rbac_role?.id ?? null,
      roleCode: u.rbac_role?.code ?? u.role,
      roleName: u.rbac_role?.name ?? u.role,
      roleColor: u.rbac_role?.color ?? 'amber',
      hierarchyLevel: Number(u.rbac_role?.hierarchy_level ?? 50),
      phone: u.phone ?? null,
      documentNumber: u.document_number ?? null,
      jobTitle: u.job_title ?? null,
      department: u.department ?? null,
      shiftSchedule: u.shift_schedule ?? null,
      lastLoginAt: u.last_login_at ? this.toIso(u.last_login_at) : null,
      lastLoginIp: u.last_login_ip ?? null,
      isActive: Boolean(u.is_active),
      effectivePermissions: computed.effective,
      allowedModules: computed.allowedModules,
      directPermissions,
      createdAt: this.toIso(u.created_at),
      updatedAt: this.toIso(u.updated_at),
    };
  }

  private async recordTenantAudit(
    client: any,
    actor: IUserPayload | undefined,
    action: string,
    entity: string,
    entityId: string | null,
    details: Record<string, any>,
    ipAddress?: string,
  ): Promise<void> {
    try {
      if (!client?.tenantAuditLog?.create) return;

      let localActorId: string | null = null;
      if (actor?.userId && !actor.isGlobal && !actor.isCompanyAdmin && client.tenantUser?.findUnique) {
        const localUser = await client.tenantUser.findUnique({
          where: { id: actor.userId },
          select: { id: true },
        });
        if (localUser) {
          localActorId = localUser.id;
        }
      }

      await client.tenantAuditLog.create({
        data: {
          user_id: localActorId,
          actor_email: actor?.email ?? null,
          actor_name: actor?.fullName ?? actor?.email ?? null,
          ip_address: ipAddress ?? null,
          action,
          entity,
          entity_id: entityId,
          details: {
            ...details,
            actorId: actor?.userId ?? null,
            actorEmail: actor?.email ?? null,
            actorRole: actor?.role ?? null,
            actorIsGlobal: Boolean(actor?.isGlobal),
            actorIsCompanyAdmin: Boolean(actor?.isCompanyAdmin),
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write TenantAuditLog (${action}): ${err.message}`);
    }
  }

  private async resolvePermissionIds(
    client: any,
    permissionIds?: string[],
    permissionCodes?: string[],
    ensureDashboardRead = false,
  ): Promise<string[]> {
    if (!client?.hotelPermission?.findMany) return [];

    const resolvedIds = new Set<string>();

    if (Array.isArray(permissionIds) && permissionIds.length > 0) {
      const foundById = await client.hotelPermission.findMany({
        where: { id: { in: permissionIds } },
        select: { id: true },
      });
      for (const p of foundById) resolvedIds.add(p.id);
    }

    if (Array.isArray(permissionCodes) && permissionCodes.length > 0) {
      const foundByCode = await client.hotelPermission.findMany({
        where: { code: { in: permissionCodes } },
        select: { id: true },
      });
      for (const p of foundByCode) resolvedIds.add(p.id);
    }

    if (ensureDashboardRead) {
      const dash = client.hotelPermission.findUnique
        ? await client.hotelPermission.findUnique({
            where: { code: 'dashboard.read' },
            select: { id: true },
          })
        : null;
      if (dash?.id) resolvedIds.add(dash.id);
    }

    return Array.from(resolvedIds);
  }

  // ==========================================================================
  // SUMMARY, PERMISSIONS CATALOG, ROLES CRUD & MATRIX, LOCAL AUDIT
  // ==========================================================================

  async getSummary(tenant: ITenantContext) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const [users, roles, totalPermissions, auditEventsCount] = await Promise.all([
      client.tenantUser.findMany({
        select: {
          role: true,
          department: true,
          is_active: true,
          rbac_role: { select: { code: true } },
        },
      }),
      client.hotelRole?.findMany
        ? client.hotelRole.findMany({ select: { is_active: true } })
        : Promise.resolve([]),
      client.hotelPermission?.count ? client.hotelPermission.count() : Promise.resolve(0),
      client.tenantAuditLog?.count ? client.tenantAuditLog.count() : Promise.resolve(0),
    ]);

    const byRole: Record<string, number> = {};
    const byDepartment: Record<string, number> = {};
    let activeUsers = 0;

    for (const u of users) {
      if (u.is_active) activeUsers++;
      const roleKey = u.rbac_role?.code || u.role || 'SIN_ROL';
      byRole[roleKey] = (byRole[roleKey] || 0) + 1;

      const deptKey = u.department?.trim() || 'Sin departamento';
      byDepartment[deptKey] = (byDepartment[deptKey] || 0) + 1;
    }

    const activeRoles = roles.filter((r: any) => r.is_active !== false).length;

    return {
      totalUsers: users.length,
      activeUsers,
      inactiveUsers: users.length - activeUsers,
      totalRoles: roles.length,
      activeRoles,
      totalPermissions,
      auditEventsCount,
      byRole,
      byDepartment,
    };
  }

  async listPermissions(tenant: ITenantContext) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const rows = client.hotelPermission?.findMany
      ? await client.hotelPermission.findMany({
          orderBy: [{ module: 'asc' }, { code: 'asc' }],
        })
      : [];

    const items = rows.map((p: any) => this.mapPermission(p));
    const byModule: Record<string, HotelPermissionDto[]> = {};
    for (const item of items) {
      if (!byModule[item.module]) byModule[item.module] = [];
      byModule[item.module].push(item);
    }

    return { items, byModule };
  }

  async listRoles(tenant: ITenantContext): Promise<HotelRoleDto[]> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const rows = client.hotelRole?.findMany
      ? await client.hotelRole.findMany({
          include: HOTEL_ROLE_INCLUDE,
          orderBy: [{ hierarchy_level: 'desc' }, { name: 'asc' }],
        })
      : [];

    return rows.map((r: any) => this.mapRole(r));
  }

  async createRole(
    tenant: ITenantContext,
    dto: CreateHotelRoleDto,
    actor: IUserPayload,
    ipAddress?: string,
  ): Promise<HotelRoleDto> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const sanitizedCode = dto.code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!sanitizedCode) {
      throw new BadRequestException('Código de rol inválido (use letras, números o guión bajo)');
    }

    const existing = await client.hotelRole.findUnique({ where: { code: sanitizedCode } });
    if (existing) {
      throw new ConflictException(`Ya existe un rol con el código '${sanitizedCode}' en esta sede`);
    }

    const resolvedPermissionIds = await this.resolvePermissionIds(
      client,
      dto.permissionIds,
      dto.permissionCodes,
      true,
    );

    const created = await client.hotelRole.create({
      data: {
        code: sanitizedCode,
        name: dto.name.trim(),
        description: this.cleanOptionalStr(dto.description),
        base_role: dto.baseRole || TenantRoleDto.RECEPCIONISTA,
        hierarchy_level: dto.hierarchyLevel ?? 50,
        color: this.cleanOptionalStr(dto.color) || 'amber',
        is_system: false,
        is_active: dto.isActive ?? true,
        permissions:
          resolvedPermissionIds.length > 0
            ? {
                create: resolvedPermissionIds.map((pid) => ({ permission_id: pid })),
              }
            : undefined,
      },
      include: HOTEL_ROLE_INCLUDE,
    });

    await this.recordTenantAudit(
      client,
      actor,
      'HOTEL_ROLE_CREATED',
      'HotelRole',
      created.id,
      {
        code: created.code,
        name: created.name,
        baseRole: created.base_role,
        permissionsCount: resolvedPermissionIds.length,
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return this.mapRole(created);
  }

  async updateRole(
    tenant: ITenantContext,
    id: string,
    dto: UpdateHotelRoleDto,
    actor: IUserPayload,
    ipAddress?: string,
  ): Promise<HotelRoleDto> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const existing = await client.hotelRole.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Rol hotelero '${id}' no encontrado`);
    }

    if (existing.is_system && existing.code === 'GERENTE' && dto.isActive === false) {
      throw new BadRequestException('No se puede desactivar el rol de sistema GERENTE');
    }

    const updateData: Record<string, any> = {};
    if (dto.name !== undefined) {
      const cleanName = dto.name.trim();
      if (!cleanName) throw new BadRequestException('El nombre del rol no puede estar vacío');
      updateData.name = cleanName;
    }
    if (dto.description !== undefined) updateData.description = this.cleanOptionalStr(dto.description);
    if (dto.baseRole !== undefined) updateData.base_role = dto.baseRole;
    if (dto.hierarchyLevel !== undefined) updateData.hierarchy_level = dto.hierarchyLevel;
    if (dto.color !== undefined) updateData.color = this.cleanOptionalStr(dto.color) || existing.color;
    if (dto.isActive !== undefined) updateData.is_active = dto.isActive;

    const updated = await client.hotelRole.update({
      where: { id },
      data: updateData,
      include: HOTEL_ROLE_INCLUDE,
    });

    await this.recordTenantAudit(
      client,
      actor,
      'HOTEL_ROLE_UPDATED',
      'HotelRole',
      updated.id,
      {
        code: updated.code,
        updatedFields: Object.keys(updateData),
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return this.mapRole(updated);
  }

  async updateRolePermissions(
    tenant: ITenantContext,
    id: string,
    dto: UpdateHotelRolePermissionsDto,
    actor: IUserPayload,
    ipAddress?: string,
  ): Promise<HotelRoleDto> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const existing = await client.hotelRole.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Rol hotelero '${id}' no encontrado`);
    }

    // Always preserve dashboard.read so users assigned this role can access the hotel dashboard
    const permissionIds = await this.resolvePermissionIds(
      client,
      dto.permissionIds,
      dto.permissionCodes,
      true,
    );

    const executeSync = async (tx: any) => {
      await tx.hotelRolePermission.deleteMany({ where: { role_id: id } });
      if (permissionIds.length > 0) {
        await tx.hotelRolePermission.createMany({
          data: permissionIds.map((pid) => ({ role_id: id, permission_id: pid })),
          skipDuplicates: true,
        });
      }
      return tx.hotelRole.findUnique({
        where: { id },
        include: HOTEL_ROLE_INCLUDE,
      });
    };

    const updated =
      typeof client.$transaction === 'function'
        ? await client.$transaction(async (tx: any) => executeSync(tx))
        : await executeSync(client);

    await this.recordTenantAudit(
      client,
      actor,
      'HOTEL_ROLE_MATRIX_UPDATED',
      'HotelRole',
      id,
      {
        code: existing.code,
        name: existing.name,
        permissionsCount: permissionIds.length,
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return this.mapRole(updated);
  }

  async deleteRole(
    tenant: ITenantContext,
    id: string,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const existing = await client.hotelRole.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });

    if (!existing) {
      throw new NotFoundException(`Rol hotelero '${id}' no encontrado`);
    }

    if (existing.is_system) {
      throw new BadRequestException(
        `No se puede eliminar el rol predefinido del sistema '${existing.name}'`,
      );
    }

    const usersCount = Number(existing._count?.users ?? 0);
    if (usersCount > 0) {
      throw new ConflictException(
        `No se puede eliminar el rol '${existing.name}' porque tiene ${usersCount} usuario(s) asignado(s). Reasígnelos primero.`,
      );
    }

    await client.hotelRole.delete({ where: { id } });

    await this.recordTenantAudit(
      client,
      actor,
      'HOTEL_ROLE_DELETED',
      'HotelRole',
      existing.id,
      {
        code: existing.code,
        name: existing.name,
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return { deleted: true, id: existing.id, code: existing.code };
  }

  async listAuditLogs(tenant: ITenantContext, query: ListTenantAuditQueryDto = {}) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
    const where: any = {};

    if (query.action && query.action.trim() && query.action !== 'ALL') {
      where.action = query.action.trim();
    }

    if (query.search && query.search.trim()) {
      const term = query.search.trim();
      where.OR = [
        { action: { contains: term, mode: 'insensitive' } },
        { entity: { contains: term, mode: 'insensitive' } },
        { actor_email: { contains: term, mode: 'insensitive' } },
        { actor_name: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      client.tenantAuditLog.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, full_name: true, role: true } },
        },
        orderBy: { created_at: 'desc' },
        take: limit,
      }),
      client.tenantAuditLog.count({ where }),
    ]);

    const items = rows.map((row: any) => ({
      id: row.id,
      userId: row.user_id ?? null,
      actorEmail: row.actor_email ?? row.user?.email ?? row.details?.actorEmail ?? null,
      actorName: row.actor_name ?? row.user?.full_name ?? row.details?.actorEmail ?? 'Sistema',
      ipAddress: row.ip_address ?? null,
      action: row.action,
      entity: row.entity,
      entityId: row.entity_id ?? null,
      details: row.details ?? null,
      createdAt: this.toIso(row.created_at),
    }));

    return { items, total };
  }

  // ==========================================================================
  // TENANT USERS (STAFF) CRUD WITH DYNAMIC RBAC & DIRECT OVERRIDES
  // ==========================================================================

  async listUsers(tenant: ITenantContext, query: ListTenantUsersQueryDto = {}) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const where: any = {};
    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.OR = [
        { full_name: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { job_title: { contains: term, mode: 'insensitive' } },
        { document_number: { contains: term, mode: 'insensitive' } },
      ];
    }

    if (query.roleId && query.roleId.trim().length > 0 && query.roleId !== 'ALL') {
      where.role_id = query.roleId.trim();
    } else if (query.role && query.role.trim().length > 0 && query.role !== 'ALL') {
      const roleVal = query.role.trim().toUpperCase();
      if (['GERENTE', 'RECEPCIONISTA', 'HOUSEKEEPING', 'AUDITOR'].includes(roleVal)) {
        where.OR = where.OR
          ? undefined
          : [{ role: roleVal }, { rbac_role: { code: roleVal } }];
        if (!where.OR) {
          where.AND = [{ OR: [{ role: roleVal }, { rbac_role: { code: roleVal } }] }];
        }
      } else {
        where.rbac_role = { code: roleVal };
      }
    }

    if (query.department && query.department.trim().length > 0 && query.department !== 'ALL') {
      where.department = { equals: query.department.trim(), mode: 'insensitive' };
    }

    if (query.isActive === 'true') {
      where.is_active = true;
    } else if (query.isActive === 'false') {
      where.is_active = false;
    }

    const [filtered, allUsers] = await Promise.all([
      client.tenantUser.findMany({
        where,
        include: TENANT_USER_RBAC_INCLUDE,
        orderBy: { created_at: 'desc' },
      }),
      client.tenantUser.findMany({
        select: { role: true, is_active: true },
      }),
    ]);

    const byRole = {
      GERENTE: 0,
      RECEPCIONISTA: 0,
      HOUSEKEEPING: 0,
      AUDITOR: 0,
    };

    let active = 0;
    for (const u of allUsers) {
      if (u.is_active) active++;
      if (u.role in byRole) {
        (byRole as any)[u.role]++;
      }
    }

    return {
      items: filtered.map((u: any) => this.mapTenantUser(u)),
      summary: {
        total: allUsers.length,
        active,
        inactive: allUsers.length - active,
        byRole,
      },
    };
  }

  private async resolveTargetHotelRole(
    client: any,
    roleId?: string | null,
    legacyRole?: TenantRoleDto,
  ): Promise<{ roleId: string | null; legacyRole: TenantRoleDto }> {
    if (roleId && client?.hotelRole?.findUnique) {
      const found = await client.hotelRole.findUnique({ where: { id: roleId } });
      if (!found) {
        throw new NotFoundException(`Rol hotelero '${roleId}' no encontrado`);
      }
      return {
        roleId: found.id,
        legacyRole: (found.base_role as TenantRoleDto) || legacyRole || TenantRoleDto.RECEPCIONISTA,
      };
    }

    const fallbackEnum = legacyRole || TenantRoleDto.RECEPCIONISTA;
    if (client?.hotelRole?.findUnique) {
      const byCode = await client.hotelRole.findUnique({ where: { code: fallbackEnum } });
      if (byCode) {
        return {
          roleId: byCode.id,
          legacyRole: (byCode.base_role as TenantRoleDto) || fallbackEnum,
        };
      }
    }

    return { roleId: null, legacyRole: fallbackEnum };
  }

  async createUser(
    tenant: ITenantContext,
    dto: CreateTenantUserDto,
    actor: IUserPayload,
    ipAddress?: string,
  ): Promise<TenantUserDto> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const email = dto.email.toLowerCase().trim();
    const fullName = (dto.fullName || dto.full_name || '').trim();
    if (!fullName) {
      throw new BadRequestException('El nombre completo (fullName) es obligatorio');
    }

    const existing = await client.tenantUser.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException(
        `Ya existe un miembro del personal registrado con el correo '${email}' en esta sede`,
      );
    }

    const { roleId, legacyRole } = await this.resolveTargetHotelRole(client, dto.roleId, dto.role);
    const passwordHash = bcrypt.hashSync(dto.password, 10);
    const isActive = dto.isActive ?? dto.is_active ?? true;

    const createData: Record<string, any> = {
      email,
      password_hash: passwordHash,
      full_name: fullName,
      role: legacyRole,
      is_active: isActive,
    };

    if (roleId) createData.role_id = roleId;
    if (dto.phone !== undefined) createData.phone = this.cleanOptionalStr(dto.phone);
    if (dto.documentNumber !== undefined) createData.document_number = this.cleanOptionalStr(dto.documentNumber);
    if (dto.jobTitle !== undefined) createData.job_title = this.cleanOptionalStr(dto.jobTitle);
    if (dto.department !== undefined) createData.department = this.cleanOptionalStr(dto.department);
    if (dto.shiftSchedule !== undefined) createData.shift_schedule = this.cleanOptionalStr(dto.shiftSchedule);

    if (Array.isArray(dto.directPermissions) && dto.directPermissions.length > 0) {
      createData.direct_permissions = {
        create: dto.directPermissions.map((dp) => ({
          permission_id: dp.permissionId,
          effect: dp.effect,
        })),
      };
    }

    const created = await client.tenantUser.create({
      data: createData,
      include: TENANT_USER_RBAC_INCLUDE,
    });

    await this.recordTenantAudit(
      client,
      actor,
      'TENANT_USER_CREATED',
      'TenantUser',
      created.id,
      {
        email: created.email,
        fullName: created.full_name,
        role: created.role,
        roleId: created.role_id ?? null,
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return this.mapTenantUser(created);
  }

  async updateUser(
    tenant: ITenantContext,
    id: string,
    dto: UpdateTenantUserDto,
    actor: IUserPayload,
    ipAddress?: string,
  ): Promise<TenantUserDto> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    await this.ensureHotelRbacSeeded(tenant.hotelId, client);

    const existing = await client.tenantUser.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Usuario de sede '${id}' no encontrado`);
    }

    const requestedIsActive = dto.isActive !== undefined ? dto.isActive : dto.is_active;
    if (requestedIsActive === false && !actor.isGlobal && !actor.isCompanyAdmin && id === actor.userId) {
      throw new ForbiddenException('No puedes desactivar tu propia cuenta');
    }

    const updateData: any = {};

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.toLowerCase().trim();
      if (normalizedEmail !== existing.email) {
        const conflict = await client.tenantUser.findUnique({ where: { email: normalizedEmail } });
        if (conflict) {
          throw new ConflictException(`El correo '${normalizedEmail}' ya está registrado en esta sede`);
        }
        updateData.email = normalizedEmail;
      }
    }

    const fullName = dto.fullName ?? dto.full_name;
    if (fullName !== undefined) updateData.full_name = fullName.trim();

    if (dto.roleId !== undefined) {
      if (dto.roleId === null) {
        updateData.role_id = null;
      } else {
        const resolved = await this.resolveTargetHotelRole(client, dto.roleId, dto.role);
        updateData.role_id = resolved.roleId;
        updateData.role = resolved.legacyRole;
      }
    } else if (dto.role !== undefined) {
      const resolved = await this.resolveTargetHotelRole(client, undefined, dto.role);
      updateData.role = resolved.legacyRole;
      if (resolved.roleId) updateData.role_id = resolved.roleId;
    }

    if (dto.phone !== undefined) updateData.phone = this.cleanOptionalStr(dto.phone);
    if (dto.documentNumber !== undefined) updateData.document_number = this.cleanOptionalStr(dto.documentNumber);
    if (dto.jobTitle !== undefined) updateData.job_title = this.cleanOptionalStr(dto.jobTitle);
    if (dto.department !== undefined) updateData.department = this.cleanOptionalStr(dto.department);
    if (dto.shiftSchedule !== undefined) updateData.shift_schedule = this.cleanOptionalStr(dto.shiftSchedule);
    if (requestedIsActive !== undefined) updateData.is_active = requestedIsActive;

    const performUpdate = async (tx: any) => {
      if (Array.isArray(dto.directPermissions) && tx.tenantUserPermission?.deleteMany) {
        await tx.tenantUserPermission.deleteMany({ where: { user_id: id } });
        if (dto.directPermissions.length > 0) {
          await tx.tenantUserPermission.createMany({
            data: dto.directPermissions.map((dp) => ({
              user_id: id,
              permission_id: dp.permissionId,
              effect: dp.effect,
            })),
            skipDuplicates: true,
          });
        }
      }
      return tx.tenantUser.update({
        where: { id },
        data: updateData,
        include: TENANT_USER_RBAC_INCLUDE,
      });
    };

    const updated =
      Array.isArray(dto.directPermissions) && typeof client.$transaction === 'function'
        ? await client.$transaction(async (tx: any) => performUpdate(tx))
        : await performUpdate(client);

    await this.recordTenantAudit(
      client,
      actor,
      'TENANT_USER_UPDATED',
      'TenantUser',
      updated.id,
      {
        email: updated.email,
        updatedFields: [
          ...Object.keys(updateData),
          ...(Array.isArray(dto.directPermissions) ? ['directPermissions'] : []),
        ],
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return this.mapTenantUser(updated);
  }

  async changePassword(
    tenant: ITenantContext,
    id: string,
    dto: ChangeTenantPasswordDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const newPassword = dto.newPassword || dto.password;
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException('La nueva contraseña debe tener al menos 8 caracteres');
    }

    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.tenantUser.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Usuario de sede '${id}' no encontrado`);
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    const updated = await client.tenantUser.update({
      where: { id },
      data: { password_hash: passwordHash },
    });

    await this.recordTenantAudit(
      client,
      actor,
      'TENANT_USER_PASSWORD_CHANGED',
      'TenantUser',
      updated.id,
      {
        email: updated.email,
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return {
      id: updated.id,
      email: updated.email,
      updatedAt: this.toIso(updated.updated_at),
    };
  }

  async deleteUser(
    tenant: ITenantContext,
    id: string,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    if (!actor.isGlobal && !actor.isCompanyAdmin && id === actor.userId) {
      throw new ForbiddenException('No puedes eliminar tu propia cuenta');
    }

    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.tenantUser.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Usuario de sede '${id}' no encontrado`);
    }

    await client.tenantUser.delete({ where: { id } });

    await this.recordTenantAudit(
      client,
      actor,
      'TENANT_USER_DELETED',
      'TenantUser',
      id,
      {
        email: existing.email,
        fullName: existing.full_name,
        role: existing.role,
        hotelCode: tenant.hotelCode,
      },
      ipAddress,
    );

    return { deleted: true, id };
  }
}
