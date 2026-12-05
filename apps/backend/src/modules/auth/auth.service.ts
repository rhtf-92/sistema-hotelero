import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/account.dto';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ICompanyHotelSummary, IUserPayload } from '../../core/interfaces';
import { computeEffectivePermissions } from '../iam/iam.utils';
import { computeTenantEffectivePermissions } from '../tenant-users/tenant-rbac.utils';

const SUPERADMIN_DEFAULT_MODULES = [
  'dashboard',
  'companies',
  'hotels',
  'iam',
  'audit',
  'settings',
];

const COMPANY_ADMIN_ALLOWED_MODULES = [
  'dashboard',
  'gantt',
  'frontdesk',
  'rooms',
  'housekeeping',
  'billing',
  'sunat',
  'cashier',
  'reports',
  'staff',
];

const COMPANY_ADMIN_PERMISSIONS = [
  'dashboard.read',
  'reservations.read',
  'reservations.create',
  'reservations.update',
  'reservations.cancel',
  'reservations.manage',
  'bookings.manage',
  'gantt.read',
  'gantt.manage',
  'frontdesk.read',
  'frontdesk.checkin',
  'frontdesk.checkout',
  'frontdesk.manage',
  'guests.read',
  'guests.manage',
  'rooms.read',
  'rooms.rates',
  'rooms.manage',
  'housekeeping.read',
  'housekeeping.inspect',
  'housekeeping.manage',
  'billing.read',
  'billing.charge',
  'billing.payment',
  'billing.discount',
  'billing.manage',
  'sunat.read',
  'sunat.emit',
  'sunat.void',
  'sunat.manage',
  'cashier.read',
  'cashier.open_close',
  'cashier.manage',
  'reports.read',
  'reports.export',
  'staff.read',
  'staff.manage',
  'roles.read',
  'roles.manage',
  'audit.read',
  'users.manage',
  'hotels.read',
];

const TENANT_USER_AUTH_INCLUDE = {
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

const GLOBAL_USER_AUTH_INCLUDE = {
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

interface TenantRoleAccessConfig {
  roleName: string;
  profileName: string;
  profileScope: 'HOTEL';
  allowedModules: string[];
  permissions: string[];
}

export type AccountUserScope = 'GLOBAL' | 'COMPANY' | 'TENANT';

export interface AccountSettingsResponse {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  department: string | null;
  role: string;
  roleName: string;
  userScope: AccountUserScope;
  themePreference: 'auto' | 'light' | 'dark';
  passwordChangedAt: Date | null;
  lastLoginAt: Date | null;
  hotelCode: string | null;
  hotelName: string | null;
  companyName: string | null;
  canEditJobMeta: boolean;
}

interface ScopedAccountContext {
  scope: AccountUserScope;
  record: any;
  controlPrisma: any;
  tenantPrisma?: any;
  hotelId?: string;
  activeHotel?: any;
  companyHotels?: ICompanyHotelSummary[];
  resolvedContext?: any;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly connectionManager: ConnectionManagerService,
  ) {}

  private parseAllowedModules(raw: unknown): string[] {
    if (Array.isArray(raw)) {
      return Array.from(
        new Set(
          raw
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      );
    }
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return this.parseAllowedModules(parsed);
        }
      } catch {
        return [];
      }
    }
    return [];
  }

  private buildGlobalUserPayload(globalUser: any): IUserPayload {
    const breakdown = computeEffectivePermissions(globalUser);
    const effectiveRole = globalUser.rbac_role?.code || globalUser.role;
    const isSuperAdmin =
      effectiveRole === 'SUPERADMIN' ||
      effectiveRole === 'SUPER_ADMIN' ||
      globalUser.role === 'SUPERADMIN';

    const profileScope: 'GLOBAL' | 'HOLDING' | 'HOTEL' =
      (globalUser.profile?.scope as 'GLOBAL' | 'HOLDING' | 'HOTEL') || 'GLOBAL';

    let allowedModules = this.parseAllowedModules(globalUser.profile?.allowed_modules);
    if (isSuperAdmin && allowedModules.length === 0) {
      allowedModules = [...SUPERADMIN_DEFAULT_MODULES];
    } else if (!globalUser.profile && allowedModules.length === 0) {
      allowedModules = ['dashboard'];
    }

    return {
      userId: globalUser.id,
      id: globalUser.id,
      email: globalUser.email,
      role: effectiveRole,
      fullName: globalUser.full_name,
      isGlobal: true,
      isCompanyAdmin: false,
      tokenScope: 'HQ',
      isActive: Boolean(globalUser.is_active),
      assignedHotelIds: ['*'],
      roleId: globalUser.role_id ?? globalUser.rbac_role?.id ?? null,
      roleName: globalUser.rbac_role?.name ?? globalUser.role,
      profileId: globalUser.profile_id ?? globalUser.profile?.id ?? null,
      profileName: globalUser.profile?.name ?? null,
      profileScope,
      allowedModules,
      permissions: breakdown.effective,
    };
  }

  private resolveTenantRoleAccess(role: string): TenantRoleAccessConfig {
    const normalized = (role || '').toUpperCase().trim();

    if (normalized === 'GERENTE' || normalized === 'ADMIN' || normalized === 'HOTEL_MANAGER') {
      return {
        roleName: normalized === 'ADMIN' ? 'Administrador de Hotel' : 'Gerente General de Hotel',
        profileName: 'Perfil Gerencia de Hotel',
        profileScope: 'HOTEL',
        allowedModules: [
          'dashboard',
          'gantt',
          'frontdesk',
          'rooms',
          'housekeeping',
          'billing',
          'sunat',
          'cashier',
          'reports',
          'staff',
        ],
        permissions: [
          'dashboard.read',
          'reservations.read',
          'reservations.manage',
          'gantt.read',
          'gantt.manage',
          'frontdesk.read',
          'frontdesk.manage',
          'rooms.read',
          'rooms.manage',
          'housekeeping.read',
          'housekeeping.manage',
          'billing.read',
          'billing.manage',
          'sunat.read',
          'sunat.emit',
          'cashier.read',
          'cashier.manage',
          'reports.read',
          'staff.read',
          'staff.manage',
          'users.manage',
        ],
      };
    }

    if (normalized === 'RECEPCIONISTA') {
      return {
        roleName: 'Recepcionista Front Desk',
        profileName: 'Perfil Recepción & Front Desk',
        profileScope: 'HOTEL',
        allowedModules: ['dashboard', 'gantt', 'frontdesk', 'rooms', 'billing', 'cashier'],
        permissions: [
          'dashboard.read',
          'reservations.read',
          'reservations.manage',
          'gantt.read',
          'gantt.manage',
          'frontdesk.read',
          'frontdesk.manage',
          'rooms.read',
          'billing.read',
          'billing.manage',
          'cashier.read',
          'cashier.manage',
        ],
      };
    }

    if (normalized === 'HOUSEKEEPING') {
      return {
        roleName: 'Personal de Housekeeping',
        profileName: 'Perfil Housekeeping & Habitaciones',
        profileScope: 'HOTEL',
        allowedModules: ['dashboard', 'housekeeping', 'rooms'],
        permissions: [
          'dashboard.read',
          'housekeeping.read',
          'housekeeping.manage',
          'rooms.read',
        ],
      };
    }

    if (normalized === 'CONTADOR' || normalized === 'AUDITOR') {
      return {
        roleName: normalized === 'AUDITOR' ? 'Auditor Financiero' : 'Contador Tributario',
        profileName: 'Perfil Contabilidad & SUNAT',
        profileScope: 'HOTEL',
        allowedModules: ['dashboard', 'billing', 'sunat', 'cashier', 'reports'],
        permissions: [
          'dashboard.read',
          'billing.read',
          'sunat.read',
          'sunat.emit',
          'cashier.read',
          'reports.read',
        ],
      };
    }

    return {
      roleName: normalized || 'Usuario de Sede',
      profileName: 'Perfil Operativo Básico',
      profileScope: 'HOTEL',
      allowedModules: ['dashboard'],
      permissions: ['dashboard.read'],
    };
  }

  private buildCompanyUserPayload(
    companyUser: any,
    activeHotel: {
      id: string;
      code: string;
      name: string;
      city?: string;
      company_id?: string;
      company?: { razon_social?: string } | null;
    } | null,
    companyHotels: ICompanyHotelSummary[],
  ): IUserPayload {
    const isCompanySuper = companyUser.role === 'COMPANY_SUPERADMIN';
    const companyName =
      activeHotel?.company?.razon_social || companyUser.company?.razon_social || undefined;
    const resolvedHotel = activeHotel || companyHotels[0] || null;

    return {
      userId: companyUser.id,
      id: companyUser.id,
      email: companyUser.email,
      role: companyUser.role,
      fullName: companyUser.full_name,
      isGlobal: false,
      isCompanyAdmin: true,
      tokenScope: 'HOTEL',
      isActive: Boolean(companyUser.is_active),
      companyId: companyUser.company_id,
      companyName,
      hotel_id: resolvedHotel?.id,
      hotelCode: resolvedHotel?.code,
      hotelName: resolvedHotel?.name,
      assignedHotelIds: companyHotels.map((h) => h.id),
      companyHotels,
      roleId: null,
      roleName: isCompanySuper ? 'SuperAdmin de Empresa' : 'Administrador de Empresa',
      profileId: null,
      profileName: isCompanySuper ? 'Perfil SuperAdmin de Empresa' : 'Perfil Administración de Empresa',
      profileScope: 'HOLDING',
      allowedModules: [...COMPANY_ADMIN_ALLOWED_MODULES],
      permissions: [...COMPANY_ADMIN_PERMISSIONS],
    };
  }

  private buildTenantUserPayload(
    tenantUser: any,
    hotelMeta: {
      hotelId: string;
      hotelCode?: string;
      hotelName?: string;
      companyId?: string;
      companyName?: string;
    },
  ): IUserPayload {
    const rbacRole = tenantUser.rbac_role;
    const hasActiveDynamicRole = Boolean(rbacRole && rbacRole.is_active !== false);
    const hasDirectOverrides =
      Array.isArray(tenantUser.direct_permissions) && tenantUser.direct_permissions.length > 0;

    if (hasActiveDynamicRole) {
      const computed = computeTenantEffectivePermissions(tenantUser);
      return {
        userId: tenantUser.id,
        id: tenantUser.id,
        email: tenantUser.email,
        role: rbacRole.code || tenantUser.role,
        fullName: tenantUser.full_name,
        isGlobal: false,
        isCompanyAdmin: false,
        tokenScope: 'HOTEL',
        isActive: Boolean(tenantUser.is_active),
        hotel_id: hotelMeta.hotelId,
        hotelCode: hotelMeta.hotelCode,
        hotelName: hotelMeta.hotelName,
        companyId: hotelMeta.companyId,
        companyName: hotelMeta.companyName,
        assignedHotelIds: [hotelMeta.hotelId],
        roleId: rbacRole.id ?? tenantUser.role_id ?? null,
        roleName: rbacRole.name ?? tenantUser.role,
        profileId: null,
        profileName: rbacRole.name ?? 'Perfil de Sede',
        profileScope: 'HOTEL',
        allowedModules: computed.allowedModules,
        permissions: computed.effective,
        baseRole: rbacRole.base_role ?? tenantUser.role ?? null,
      };
    }

    const access = this.resolveTenantRoleAccess(tenantUser.role);
    let finalPermissions = access.permissions;
    let finalAllowedModules = access.allowedModules;

    if (hasDirectOverrides) {
      const syntheticUser = {
        ...tenantUser,
        rbac_role: {
          permissions: access.permissions.map((code) => ({ permission: { code } })),
        },
      };
      const computed = computeTenantEffectivePermissions(syntheticUser);
      finalPermissions = computed.effective;
      finalAllowedModules = computed.allowedModules;
    }

    return {
      userId: tenantUser.id,
      id: tenantUser.id,
      email: tenantUser.email,
      role: tenantUser.role,
      fullName: tenantUser.full_name,
      isGlobal: false,
      isCompanyAdmin: false,
      tokenScope: 'HOTEL',
      isActive: Boolean(tenantUser.is_active),
      hotel_id: hotelMeta.hotelId,
      hotelCode: hotelMeta.hotelCode,
      hotelName: hotelMeta.hotelName,
      companyId: hotelMeta.companyId,
      companyName: hotelMeta.companyName,
      assignedHotelIds: [hotelMeta.hotelId],
      roleId: tenantUser.role_id ?? null,
      roleName: access.roleName,
      profileId: null,
      profileName: access.profileName,
      profileScope: access.profileScope,
      allowedModules: finalAllowedModules,
      permissions: finalPermissions,
      baseRole: tenantUser.role ?? null,
    };
  }

  private mapCompanyHotels(rawHotels: any[], fallbackHotel?: any): ICompanyHotelSummary[] {
    const list = Array.isArray(rawHotels) && rawHotels.length > 0
      ? rawHotels
      : fallbackHotel
        ? [fallbackHotel]
        : [];
    return list.map((h) => ({
      id: h.id,
      code: h.code,
      name: h.name,
      city: h.city || '',
    }));
  }

  /**
   * Strict Bidirectional Database-Only Scoped Authentication (ZERO cross-scope fallback):
   * - resolvedScope === 'HOTEL' (authScope === 'HOTEL' OR (!authScope && (hotelCode || hotelId))):
   *     Accepts ONLY CompanyUser belonging to hotel's company OR local TenantUser in that hotel's isolated DB.
   *     Strictly rejects GlobalUser (Central HQ) and CompanyUsers of other companies.
   * - resolvedScope === 'HQ' (authScope === 'HQ' OR (!authScope && !hotelCode && !hotelId)):
   *     Accepts ONLY Control Plane GlobalUser. NEVER issues tokens to CompanyUser or TenantUser
   *     (returns 403 Forbidden if the email belongs to a company/hotel account).
   */
  async validateUser(loginDto: LoginDto, ipAddress?: string): Promise<IUserPayload> {
    const cleanEmail = loginDto.email.toLowerCase().trim();
    const controlPrisma = this.connectionManager.getControlClient();
    const rawAuthScope = (loginDto.authScope || '').toUpperCase().trim();
    const targetHotelRef = (loginDto.hotelCode || loginDto.hotelId || '').trim();

    const resolvedScope: 'HQ' | 'HOTEL' =
      rawAuthScope === 'HOTEL' || (!rawAuthScope && Boolean(targetHotelRef))
        ? 'HOTEL'
        : 'HQ';

    // ========================================================================
    // BRANCH A: STRICT HOTEL SCOPE (/h/[hotelCode]/login)
    // ========================================================================
    if (resolvedScope === 'HOTEL') {
      if (!targetHotelRef) {
        throw new BadRequestException('Debe especificar el código o identificador de la sede hotelera');
      }

      const targetHotel = await controlPrisma.hotel.findFirst({
        where: {
          OR: [
            { id: targetHotelRef },
            { code: { equals: targetHotelRef, mode: 'insensitive' } },
          ],
        },
        include: {
          company: {
            include: {
              hotels: {
                where: { status: 'ACTIVE' },
                orderBy: { createdAt: 'asc' },
              },
            },
          },
          tenant_mapping: { select: { status: true } },
        },
      });

      if (!targetHotel) {
        throw new NotFoundException(`Sede hotelera '${targetHotelRef}' no encontrada en la plataforma`);
      }

      // 1. Check CompanyUser (COMPANY_SUPERADMIN / COMPANY_ADMIN) in Control Plane DB
      if ((controlPrisma as any).companyUser?.findUnique) {
        const companyUser = await (controlPrisma as any).companyUser.findUnique({
          where: { email: cleanEmail },
          include: { company: true },
        });

        if (companyUser) {
          let passwordMatches = false;
          try {
            passwordMatches = bcrypt.compareSync(loginDto.password, companyUser.password_hash);
          } catch {
            passwordMatches = false;
          }

          if (!passwordMatches) {
            throw new UnauthorizedException('Credenciales inválidas');
          }

          if (!companyUser.is_active) {
            throw new UnauthorizedException('Su cuenta de administrador de empresa ha sido desactivada');
          }

          if (companyUser.company_id !== targetHotel.company_id) {
            throw new ForbiddenException('Estas credenciales pertenecen a otra empresa');
          }

          try {
            await (controlPrisma as any).companyUser.update({
              where: { id: companyUser.id },
              data: {
                last_login_at: new Date(),
                ...(ipAddress ? { last_login_ip: ipAddress } : {}),
              },
            });
          } catch (updateErr: any) {
            this.logger.warn(`Could not update last_login_at for company admin ${cleanEmail}: ${updateErr.message}`);
          }

          const companyHotels = this.mapCompanyHotels(
            targetHotel.company?.hotels || [],
            targetHotel,
          );
          const payload = this.buildCompanyUserPayload(companyUser, targetHotel, companyHotels);
          this.logger.log(
            `Authenticated Company Admin: ${cleanEmail} (${payload.role}) for company [${payload.companyName}] at hotel [${payload.hotelCode}]`,
          );
          return payload;
        }
      }

      // 2. Check Local TenantUser inside the target hotel's isolated tenant DB
      try {
        const tenantPrisma = await this.connectionManager.getTenantClient(targetHotel.id);
        let tenantUser: any = null;
        try {
          tenantUser = await (tenantPrisma.tenantUser as any).findUnique({
            where: { email: cleanEmail },
            include: TENANT_USER_AUTH_INCLUDE,
          });
        } catch {
          tenantUser = await tenantPrisma.tenantUser.findUnique({
            where: { email: cleanEmail },
          });
        }

        if (tenantUser) {
          let passwordMatches = false;
          try {
            passwordMatches = bcrypt.compareSync(loginDto.password, tenantUser.password_hash);
          } catch {
            passwordMatches = false;
          }

          if (!passwordMatches) {
            throw new UnauthorizedException('Credenciales inválidas');
          }

          if (!tenantUser.is_active) {
            throw new UnauthorizedException('Su cuenta de sede ha sido desactivada');
          }

          // Persist last_login_at & last_login_ip (best effort)
          try {
            if ((tenantPrisma.tenantUser as any).update) {
              await (tenantPrisma.tenantUser as any).update({
                where: { id: tenantUser.id },
                data: {
                  last_login_at: new Date(),
                  ...(ipAddress ? { last_login_ip: ipAddress } : {}),
                },
              });
            }
          } catch (updateErr: any) {
            this.logger.warn(
              `Could not update last_login_at for tenant user ${cleanEmail}: ${updateErr.message}`,
            );
          }

          let resolvedContext: any = null;
          if (!targetHotel.code || !targetHotel.company?.razon_social) {
            try {
              resolvedContext = await this.connectionManager.resolveTenantContext(targetHotel.id);
            } catch {}
          }

          const tenantPayload = this.buildTenantUserPayload(tenantUser, {
            hotelId: targetHotel.id,
            hotelCode: targetHotel.code || resolvedContext?.hotelCode,
            hotelName: targetHotel.name || resolvedContext?.hotelName,
            companyId: targetHotel.company_id || resolvedContext?.companyId,
            companyName: targetHotel.company?.razon_social || resolvedContext?.companyName,
          });

          this.logger.log(
            `Authenticated Hotel Staff: ${cleanEmail} (${tenantPayload.role}, roleId=${tenantPayload.roleId ?? 'legacy'}, perms=${tenantPayload.permissions?.length ?? 0}) at hotel [${tenantPayload.hotelCode}]`,
          );
          return tenantPayload;
        }
      } catch (tenantErr: any) {
        if (
          tenantErr instanceof UnauthorizedException ||
          tenantErr instanceof ForbiddenException
        ) {
          throw tenantErr;
        }
        this.logger.debug(`Hotel-scope tenant DB check failed for [${targetHotel.code || targetHotel.id}]: ${tenantErr.message}`);
      }

      // 3. Strictly reject GlobalUser (Central HQ SuperAdmin) on HOTEL scope
      try {
        const globalUser = await controlPrisma.globalUser.findUnique({
          where: { email: cleanEmail },
          select: { id: true },
        });
        if (globalUser) {
          throw new UnauthorizedException(
            'Usa las credenciales del SuperAdmin de esta empresa o del personal de esta sede',
          );
        }
      } catch (globalCheckErr: any) {
        if (globalCheckErr instanceof UnauthorizedException) {
          throw globalCheckErr;
        }
      }

      throw new UnauthorizedException('Credenciales inválidas o usuario no encontrado en esta sede');
    }

    // ========================================================================
    // BRANCH B: STRICT HQ CONTROL PLANE SCOPE (/login) — ZERO FALLBACK TO COMPANY/TENANT USERS
    // ========================================================================
    let globalUser: any = null;
    try {
      globalUser = await controlPrisma.globalUser.findUnique({
        where: { email: cleanEmail },
        include: GLOBAL_USER_AUTH_INCLUDE,
      });
    } catch (controlErr: any) {
      this.logger.error(`Control DB user lookup failed: ${controlErr.message}`);
      throw new UnauthorizedException('Error de autenticación con el plano de control');
    }

    if (globalUser) {
      let passwordMatches = false;
      try {
        passwordMatches = bcrypt.compareSync(loginDto.password, globalUser.password_hash);
      } catch {
        passwordMatches = false;
      }

      if (!passwordMatches) {
        throw new UnauthorizedException('Credenciales inválidas');
      }

      if (!globalUser.is_active) {
        throw new UnauthorizedException('Su cuenta global ha sido desactivada');
      }

      const userPayload = this.buildGlobalUserPayload(globalUser);

      // Persist last_login_at & last_login_ip (best effort)
      try {
        await controlPrisma.globalUser.update({
          where: { id: globalUser.id },
          data: {
            last_login_at: new Date(),
            ...(ipAddress ? { last_login_ip: ipAddress } : {}),
          },
        });
      } catch (updateErr: any) {
        this.logger.warn(`Could not update last_login_at for ${cleanEmail}: ${updateErr.message}`);
      }

      this.logger.log(
        `Authenticated Global User (HQ): ${cleanEmail} (${userPayload.role}, scope=${userPayload.profileScope}, modules=${userPayload.allowedModules?.length ?? 0}, permissions=${userPayload.permissions?.length ?? 0})`,
      );

      return userPayload;
    }

    // Not a GlobalUser: check if email belongs to a CompanyUser or TenantUser ONLY to return a clear 403 Forbidden (NEVER issue a token)
    const HQ_RESTRICTED_MESSAGE =
      'Acceso restringido: los usuarios de empresas y sedes hoteleras no pueden iniciar sesión en la Plataforma Central. Ingrese desde el portal independiente de su sede (/h/<código>/login).';

    try {
      if ((controlPrisma as any).companyUser?.findUnique) {
        const companyUserMatch = await (controlPrisma as any).companyUser.findUnique({
          where: { email: cleanEmail },
          select: { id: true },
        });
        if (companyUserMatch) {
          throw new ForbiddenException(HQ_RESTRICTED_MESSAGE);
        }
      }

      if (controlPrisma.hotel?.findMany) {
        const activeHotels = await controlPrisma.hotel.findMany({
          where: { status: 'ACTIVE' },
          select: { id: true },
        });
        for (const h of activeHotels || []) {
          try {
            const tenantPrisma = await this.connectionManager.getTenantClient(h.id);
            const tenantUserMatch = await tenantPrisma.tenantUser.findUnique({
              where: { email: cleanEmail },
              select: { id: true },
            });
            if (tenantUserMatch) {
              throw new ForbiddenException(HQ_RESTRICTED_MESSAGE);
            }
          } catch (innerErr: any) {
            if (innerErr instanceof ForbiddenException) {
              throw innerErr;
            }
          }
        }
      }
    } catch (scopeErr: any) {
      if (scopeErr instanceof ForbiddenException) {
        throw scopeErr;
      }
    }

    throw new UnauthorizedException('Credenciales inválidas o usuario no encontrado en la Plataforma Central');
  }

  /**
   * Generates JWT token after successful database validation
   */
  async login(loginDto: LoginDto, ipAddress?: string) {
    const user = await this.validateUser(loginDto, ipAddress);
    const tokenScope: 'HQ' | 'HOTEL' = user.tokenScope || (user.isGlobal ? 'HQ' : 'HOTEL');

    const payload = {
      sub: user.userId,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      isGlobal: user.isGlobal ?? false,
      isCompanyAdmin: user.isCompanyAdmin ?? false,
      tokenScope,
      isActive: user.isActive ?? true,
      hotel_id: user.hotel_id,
      hotelCode: user.hotelCode,
      hotelName: user.hotelName,
      companyId: user.companyId,
      companyName: user.companyName,
      assignedHotelIds: user.assignedHotelIds,
      companyHotels: user.companyHotels ?? undefined,
      roleId: user.roleId ?? null,
      roleName: user.roleName ?? null,
      profileId: user.profileId ?? null,
      profileName: user.profileName ?? null,
      profileScope: user.profileScope ?? (user.isGlobal ? 'GLOBAL' : 'HOTEL'),
      allowedModules: user.allowedModules ?? [],
      permissions: user.permissions ?? [],
      baseRole: user.baseRole ?? null,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      tokenType: 'Bearer',
      expiresIn: '8h',
      user: {
        id: user.userId,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        isGlobal: user.isGlobal ?? false,
        isCompanyAdmin: user.isCompanyAdmin ?? false,
        tokenScope,
        isActive: user.isActive ?? true,
        hotel_id: user.hotel_id,
        hotelCode: user.hotelCode,
        hotelName: user.hotelName,
        companyId: user.companyId,
        companyName: user.companyName,
        assignedHotelIds: user.assignedHotelIds,
        companyHotels: user.companyHotels ?? undefined,
        roleId: user.roleId ?? null,
        roleName: user.roleName ?? null,
        profileId: user.profileId ?? null,
        profileName: user.profileName ?? null,
        profileScope: user.profileScope ?? (user.isGlobal ? 'GLOBAL' : 'HOTEL'),
        allowedModules: user.allowedModules ?? [],
        permissions: user.permissions ?? [],
        baseRole: user.baseRole ?? null,
      },
    };
  }

  /**
   * Resolves fresh live profile, allowedModules, role, active state, companyHotels, and effective permissions for /auth/me
   */
  async getCurrentProfile(user: IUserPayload): Promise<IUserPayload> {
    const resolved = await this.resolveScopedAccount(user);
    return this.buildProfileFromScoped(resolved, user);
  }

  private resolveUserScope(user: IUserPayload): AccountUserScope {
    if (user.isGlobal) return 'GLOBAL';
    if (
      user.isCompanyAdmin === true ||
      user.role === 'COMPANY_SUPERADMIN' ||
      user.role === 'COMPANY_ADMIN'
    ) {
      return 'COMPANY';
    }
    return 'TENANT';
  }

  private normalizeThemePreference(raw: unknown): 'auto' | 'light' | 'dark' {
    return raw === 'light' || raw === 'dark' || raw === 'auto' ? raw : 'auto';
  }

  private async resolveScopedAccount(user: IUserPayload): Promise<ScopedAccountContext> {
    const scope = this.resolveUserScope(user);
    const controlPrisma = this.connectionManager.getControlClient();

    if (scope === 'GLOBAL') {
      let globalUser: any = null;
      try {
        globalUser = await controlPrisma.globalUser.findUnique({
          where: { id: user.userId },
          include: GLOBAL_USER_AUTH_INCLUDE,
        });
      } catch (err: any) {
        this.logger.error(`Error refreshing global user profile (${user.userId}): ${err.message}`);
        throw new UnauthorizedException('No se pudo verificar el estado de la sesión');
      }

      if (!globalUser || !globalUser.is_active) {
        throw new UnauthorizedException('Usuario inactivo o inexistente');
      }

      return { scope, record: globalUser, controlPrisma };
    }

    if (scope === 'COMPANY') {
      let companyUser: any = null;
      try {
        companyUser = await (controlPrisma as any).companyUser.findUnique({
          where: { id: user.userId },
          include: {
            company: {
              include: {
                hotels: {
                  where: { status: 'ACTIVE' },
                  orderBy: { createdAt: 'asc' },
                },
              },
            },
          },
        });
      } catch (err: any) {
        this.logger.error(`Error refreshing company admin profile (${user.userId}): ${err.message}`);
        throw new UnauthorizedException('No se pudo verificar el estado de la sesión de empresa');
      }

      if (!companyUser || !companyUser.is_active) {
        throw new UnauthorizedException('Cuenta de administrador de empresa inactiva o inexistente');
      }

      const rawHotels: any[] = companyUser.company?.hotels || [];
      const activeHotel =
        rawHotels.find(
          (h) =>
            (user.hotel_id && h.id === user.hotel_id) ||
            (user.hotelCode && h.code.toLowerCase() === user.hotelCode.toLowerCase()),
        ) ||
        rawHotels[0] ||
        null;

      const companyHotels = this.mapCompanyHotels(rawHotels, activeHotel);
      return { scope, record: companyUser, controlPrisma, activeHotel, companyHotels };
    }

    const hotelId = user.hotel_id || user.assignedHotelIds?.[0];
    if (!hotelId || hotelId === '*') {
      throw new UnauthorizedException('Contexto de hotel inválido para sesión de sede');
    }

    let tenantPrisma: any;
    let tenantUser: any = null;
    try {
      tenantPrisma = await this.connectionManager.getTenantClient(hotelId);
      try {
        tenantUser = await (tenantPrisma.tenantUser as any).findUnique({
          where: { id: user.userId },
          include: TENANT_USER_AUTH_INCLUDE,
        });
      } catch {
        tenantUser = await tenantPrisma.tenantUser.findUnique({
          where: { id: user.userId },
        });
      }
    } catch (err: any) {
      this.logger.error(`Error refreshing tenant user profile (${user.userId}): ${err.message}`);
      throw new UnauthorizedException('No se pudo verificar el estado de la sesión de sede');
    }

    if (!tenantUser || !tenantUser.is_active) {
      throw new UnauthorizedException('Usuario de sede inactivo o inexistente');
    }

    let resolvedContext: any = null;
    try {
      resolvedContext = await this.connectionManager.resolveTenantContext(hotelId);
    } catch {}

    return {
      scope,
      record: tenantUser,
      controlPrisma,
      tenantPrisma,
      hotelId,
      resolvedContext,
    };
  }

  private buildProfileFromScoped(resolved: ScopedAccountContext, user: IUserPayload): IUserPayload {
    if (resolved.scope === 'GLOBAL') {
      return this.buildGlobalUserPayload(resolved.record);
    }
    if (resolved.scope === 'COMPANY') {
      return this.buildCompanyUserPayload(
        resolved.record,
        resolved.activeHotel ?? null,
        resolved.companyHotels ?? [],
      );
    }
    return this.buildTenantUserPayload(resolved.record, {
      hotelId: resolved.hotelId!,
      hotelCode: resolved.resolvedContext?.hotelCode || user.hotelCode,
      hotelName: resolved.resolvedContext?.hotelName || user.hotelName,
      companyId: resolved.resolvedContext?.companyId || user.companyId,
      companyName: resolved.resolvedContext?.companyName || user.companyName,
    });
  }

  private buildAccountSettingsFromScoped(
    resolved: ScopedAccountContext,
    user: IUserPayload,
  ): AccountSettingsResponse {
    const profile = this.buildProfileFromScoped(resolved, user);
    const { scope, record, activeHotel, resolvedContext } = resolved;

    const hotelCode =
      scope === 'GLOBAL'
        ? null
        : scope === 'COMPANY'
          ? (activeHotel?.code ?? user.hotelCode ?? null)
          : (resolvedContext?.hotelCode ?? user.hotelCode ?? null);

    const hotelName =
      scope === 'GLOBAL'
        ? null
        : scope === 'COMPANY'
          ? (activeHotel?.name ?? user.hotelName ?? null)
          : (resolvedContext?.hotelName ?? user.hotelName ?? null);

    const companyName =
      scope === 'GLOBAL'
        ? null
        : scope === 'COMPANY'
          ? (activeHotel?.company?.razon_social ??
            record.company?.razon_social ??
            user.companyName ??
            null)
          : (resolvedContext?.companyName ?? user.companyName ?? null);

    const canEditJobMeta = scope !== 'COMPANY';

    return {
      id: record.id,
      email: record.email,
      fullName: record.full_name,
      phone: record.phone ?? null,
      jobTitle: canEditJobMeta ? (record.job_title ?? null) : null,
      department: canEditJobMeta ? (record.department ?? null) : null,
      role: String(profile.role),
      roleName: profile.roleName ?? String(profile.role),
      userScope: scope,
      themePreference: this.normalizeThemePreference(record.theme_preference),
      passwordChangedAt: record.password_changed_at ?? null,
      lastLoginAt: record.last_login_at ?? null,
      hotelCode,
      hotelName,
      companyName,
      canEditJobMeta,
    };
  }

  private async updateScopedUserRecord(
    resolved: ScopedAccountContext,
    data: Record<string, any>,
  ): Promise<void> {
    if (resolved.scope === 'GLOBAL') {
      await resolved.controlPrisma.globalUser.update({
        where: { id: resolved.record.id },
        data,
      });
      return;
    }
    if (resolved.scope === 'COMPANY') {
      await (resolved.controlPrisma as any).companyUser.update({
        where: { id: resolved.record.id },
        data,
      });
      return;
    }
    await (resolved.tenantPrisma.tenantUser as any).update({
      where: { id: resolved.record.id },
      data,
    });
  }

  async getAccountSettings(user: IUserPayload): Promise<AccountSettingsResponse> {
    const resolved = await this.resolveScopedAccount(user);
    return this.buildAccountSettingsFromScoped(resolved, user);
  }

  async updateAccountSettings(
    user: IUserPayload,
    dto: UpdateProfileDto,
  ): Promise<{ account: AccountSettingsResponse; profile: IUserPayload }> {
    const resolved = await this.resolveScopedAccount(user);
    const updateData: Record<string, any> = {};

    if (dto.fullName !== undefined) {
      const trimmedName = dto.fullName.trim();
      if (trimmedName.length < 2) {
        throw new BadRequestException('El nombre completo debe tener al menos 2 caracteres');
      }
      updateData.full_name = trimmedName;
    }

    if (dto.phone !== undefined) {
      updateData.phone = dto.phone === null ? null : dto.phone.trim() || null;
    }

    if (dto.themePreference !== undefined) {
      updateData.theme_preference = dto.themePreference;
    }

    if (resolved.scope !== 'COMPANY') {
      if (dto.jobTitle !== undefined) {
        updateData.job_title = dto.jobTitle === null ? null : dto.jobTitle.trim() || null;
      }
      if (dto.department !== undefined) {
        updateData.department = dto.department === null ? null : dto.department.trim() || null;
      }
    }

    if (Object.keys(updateData).length > 0) {
      await this.updateScopedUserRecord(resolved, updateData);
    }

    const refreshed = await this.resolveScopedAccount(user);
    return {
      account: this.buildAccountSettingsFromScoped(refreshed, user),
      profile: this.buildProfileFromScoped(refreshed, user),
    };
  }

  async changePassword(
    user: IUserPayload,
    dto: ChangePasswordDto,
    ipAddress?: string,
  ): Promise<{ changed: true; passwordChangedAt: Date }> {
    if (dto.confirmPassword !== undefined && dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('La confirmación de la nueva contraseña no coincide');
    }

    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'La nueva contraseña debe ser diferente a la contraseña actual',
      );
    }

    const resolved = await this.resolveScopedAccount(user);

    let currentMatches = false;
    try {
      currentMatches = await bcrypt.compare(dto.currentPassword, resolved.record.password_hash);
    } catch {
      currentMatches = false;
    }

    if (!currentMatches) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    const passwordChangedAt = new Date();

    await this.updateScopedUserRecord(resolved, {
      password_hash: passwordHash,
      password_changed_at: passwordChangedAt,
    });

    await this.recordPasswordChangeAudit(resolved, ipAddress);

    return {
      changed: true,
      passwordChangedAt,
    };
  }

  private async recordPasswordChangeAudit(
    resolved: ScopedAccountContext,
    ipAddress?: string,
  ): Promise<void> {
    try {
      if (resolved.scope === 'GLOBAL') {
        if (!resolved.controlPrisma?.globalAuditLog?.create) return;
        await resolved.controlPrisma.globalAuditLog.create({
          data: {
            user_id: resolved.record.id,
            action: 'PASSWORD_CHANGED',
            entity: 'GlobalUser',
            entity_id: resolved.record.id,
            ip_address: ipAddress ?? null,
            details: {
              email: resolved.record.email,
              scope: 'GLOBAL',
            },
          },
        });
        return;
      }

      if (resolved.scope === 'COMPANY') {
        if (!resolved.controlPrisma?.globalAuditLog?.create) return;
        await resolved.controlPrisma.globalAuditLog.create({
          data: {
            user_id: null,
            action: 'PASSWORD_CHANGED',
            entity: 'CompanyUser',
            entity_id: resolved.record.id,
            ip_address: ipAddress ?? null,
            details: {
              companyUserId: resolved.record.id,
              companyId: resolved.record.company_id ?? null,
              email: resolved.record.email,
              scope: 'COMPANY',
            },
          },
        });
        return;
      }

      if (!resolved.tenantPrisma?.tenantAuditLog?.create) return;
      await resolved.tenantPrisma.tenantAuditLog.create({
        data: {
          user_id: resolved.record.id,
          actor_email: resolved.record.email ?? null,
          actor_name: resolved.record.full_name ?? resolved.record.email ?? null,
          ip_address: ipAddress ?? null,
          action: 'PASSWORD_CHANGED',
          entity: 'TenantUser',
          entity_id: resolved.record.id,
          details: {
            email: resolved.record.email,
            hotelId: resolved.hotelId ?? null,
            scope: 'TENANT',
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write password change audit log: ${err.message}`);
    }
  }

  /**
   * Helper to hash password with bcrypt
   */
  hashPassword(password: string): string {
    return bcrypt.hashSync(password, 10);
  }
}
