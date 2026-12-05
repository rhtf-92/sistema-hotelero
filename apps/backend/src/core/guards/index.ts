import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY, ROLES_KEY, PERMISSIONS_KEY, ANY_PERMISSIONS_KEY } from '../decorators';
import { IUserPayload } from '../interfaces';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentication bearer token is required');
    }

    const token = authHeader.split(' ')[1];
    try {
      const decoded = this.jwtService.verify(token);
      const userPayload: IUserPayload = {
        userId: decoded.sub || decoded.userId,
        id: decoded.sub || decoded.userId,
        email: decoded.email,
        role: decoded.role,
        fullName: decoded.fullName,
        isGlobal: decoded.isGlobal ?? false,
        isCompanyAdmin:
          decoded.isCompanyAdmin ??
          (decoded.role === 'COMPANY_SUPERADMIN' || decoded.role === 'COMPANY_ADMIN'),
        tokenScope: decoded.tokenScope || (decoded.isGlobal ? 'HQ' : 'HOTEL'),
        isActive: decoded.isActive ?? true,
        hotel_id: decoded.hotel_id || decoded.hotelId,
        hotelCode: decoded.hotelCode,
        hotelName: decoded.hotelName,
        companyId: decoded.companyId,
        companyName: decoded.companyName,
        assignedHotelIds: decoded.assignedHotelIds || (decoded.hotel_id ? [decoded.hotel_id] : []),
        companyHotels: Array.isArray(decoded.companyHotels) ? decoded.companyHotels : undefined,
        roleId: decoded.roleId ?? null,
        roleName: decoded.roleName ?? null,
        profileId: decoded.profileId ?? null,
        profileName: decoded.profileName ?? null,
        profileScope: decoded.profileScope ?? (decoded.isGlobal ? 'GLOBAL' : 'HOTEL'),
        allowedModules: Array.isArray(decoded.allowedModules) ? decoded.allowedModules : [],
        permissions: Array.isArray(decoded.permissions) ? decoded.permissions : [],
        baseRole: decoded.baseRole ?? null,
      };

      request.user = userPayload;
      return true;
    } catch (err: any) {
      throw new UnauthorizedException(`Invalid or expired token: ${err.message}`);
    }
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyPermissions = this.reflector.getAllAndOverride<string[]>(ANY_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const hasRequired = Boolean(requiredPermissions && requiredPermissions.length > 0);
    const hasAny = Boolean(anyPermissions && anyPermissions.length > 0);

    if (!hasRequired && !hasAny) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const { user } = request;
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }

    // Strict isolation: ONLY Global Control Plane users may access Control Plane routes
    const reqPath = String(request.originalUrl || request.url || '').toLowerCase();
    const reqMethod = String(request.method || '').toUpperCase();
    const isControlPlaneHotelMutation =
      (reqMethod === 'POST' && /\/hotels\/?(\?|$)/i.test(reqPath)) ||
      (reqMethod === 'PATCH' && /\/hotels\/[^/]+(\/currencies)?\/?(\?|$)/i.test(reqPath)) ||
      (reqMethod === 'DELETE' && /\/hotels\/[^/]+\/?(\?|$)/i.test(reqPath));
    const isControlPlaneAdminPath =
      reqPath.includes('/iam') ||
      reqPath.includes('/hotels/central') ||
      reqPath.includes('/platform-settings') ||
      isControlPlaneHotelMutation;
    const isNonGlobalUser =
      user.isGlobal !== true ||
      user.isCompanyAdmin === true ||
      user.tokenScope === 'HOTEL' ||
      user.role === 'COMPANY_SUPERADMIN' ||
      user.role === 'COMPANY_ADMIN';

    if (isControlPlaneAdminPath && isNonGlobalUser) {
      throw new ForbiddenException(
        'Acceso denegado: los usuarios de empresas y sedes hoteleras no tienen acceso al Plano de Control de la Plataforma Central',
      );
    }

    // Global SUPERADMIN always bypasses fine-grained permission checks
    if (
      (user.role === 'SUPERADMIN' || user.role === 'SUPER_ADMIN') &&
      user.isCompanyAdmin !== true &&
      user.tokenScope !== 'HOTEL'
    ) {
      return true;
    }

    const userPermissions: string[] = Array.isArray(user.permissions) ? user.permissions : [];
    if (userPermissions.includes('*')) {
      return true;
    }

    if (hasRequired) {
      const missing = requiredPermissions!.filter((perm) => !userPermissions.includes(perm));
      if (missing.length > 0) {
        throw new ForbiddenException(
          `Permisos insuficientes. Faltan: [${missing.join(', ')}]`,
        );
      }
    }

    if (hasAny) {
      const matched = anyPermissions!.some((perm) => userPermissions.includes(perm));
      if (!matched) {
        throw new ForbiddenException(
          `Permisos insuficientes. Se requiere al menos uno de: [${anyPermissions!.join(', ')}]`,
        );
      }
    }

    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const { user } = request;
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }

    // Strict isolation on Control Plane paths in RolesGuard too
    const reqPath = String(request.originalUrl || request.url || '').toLowerCase();
    const reqMethod = String(request.method || '').toUpperCase();
    const isControlPlaneHotelMutation =
      (reqMethod === 'POST' && /\/hotels\/?(\?|$)/i.test(reqPath)) ||
      (reqMethod === 'PATCH' && /\/hotels\/[^/]+(\/currencies)?\/?(\?|$)/i.test(reqPath)) ||
      (reqMethod === 'DELETE' && /\/hotels\/[^/]+\/?(\?|$)/i.test(reqPath));
    const isControlPlaneAdminPath =
      reqPath.includes('/iam') ||
      reqPath.includes('/hotels/central') ||
      reqPath.includes('/platform-settings') ||
      isControlPlaneHotelMutation;
    const isNonGlobalUser =
      user.isGlobal !== true ||
      user.isCompanyAdmin === true ||
      user.tokenScope === 'HOTEL' ||
      user.role === 'COMPANY_SUPERADMIN' ||
      user.role === 'COMPANY_ADMIN';

    if (isControlPlaneAdminPath && isNonGlobalUser) {
      throw new ForbiddenException(
        'Acceso denegado: los usuarios de empresas y sedes hoteleras no tienen acceso al Plano de Control de la Plataforma Central',
      );
    }

    // SuperAdmin has universal override access
    if (
      (user.role === 'SUPERADMIN' || user.role === 'SUPER_ADMIN') &&
      user.isCompanyAdmin !== true &&
      user.tokenScope !== 'HOTEL'
    ) {
      return true;
    }

    // Role normalization & hierarchy mapping
    const roleHierarchy: Record<string, string[]> = {
      SUPERADMIN: ['SUPERADMIN', 'SUPER_ADMIN', 'GLOBAL_ADMIN', 'ENTERPRISE_ADMIN', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      SUPER_ADMIN: ['SUPERADMIN', 'SUPER_ADMIN', 'GLOBAL_ADMIN', 'ENTERPRISE_ADMIN', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      GLOBAL_ADMIN: ['GLOBAL_ADMIN', 'ENTERPRISE_ADMIN', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      ENTERPRISE_ADMIN: ['ENTERPRISE_ADMIN', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      COMPANY_SUPERADMIN: ['COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      COMPANY_ADMIN: ['COMPANY_ADMIN', 'GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      GERENTE: ['GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      SUBGERENTE: ['SUBGERENTE', 'GERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      HOTEL_MANAGER: ['GERENTE', 'SUBGERENTE', 'HOTEL_MANAGER', 'RECEPCIONISTA', 'JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'CAJERO', 'AUDITOR', 'CONTADOR', 'GUEST'],
      RECEPCIONISTA: ['RECEPCIONISTA', 'CAJERO', 'GUEST'],
      JEFE_HOUSEKEEPING: ['JEFE_HOUSEKEEPING', 'HOUSEKEEPING', 'GUEST'],
      HOUSEKEEPING: ['HOUSEKEEPING'],
      CAJERO: ['CAJERO', 'RECEPCIONISTA', 'GUEST'],
      AUDITOR: ['AUDITOR', 'GUEST'],
      CONTADOR: ['CONTADOR', 'AUDITOR', 'GUEST'],
      GUEST: ['GUEST'],
    };

    // Custom dynamic hotel roles (e.g. CONCIERGE_NOCTURNO) inherit from their legacy base role
    const effectiveRoleKeys = [user.role, user.baseRole].filter(
      (r): r is string => typeof r === 'string' && r.length > 0,
    );
    const userInheritedRoles = new Set<string>();
    for (const key of effectiveRoleKeys) {
      for (const inherited of roleHierarchy[key] || [key]) {
        userInheritedRoles.add(inherited);
      }
    }
    const hasPermission = requiredRoles.some((role) => userInheritedRoles.has(role));

    if (!hasPermission) {
      throw new ForbiddenException(
        `User role '${user.role}' lacks required permissions: [${requiredRoles.join(', ')}]`,
      );
    }

    return true;
  }
}

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: IUserPayload | undefined = request.user;
    const tenant = request.tenant;

    if (!tenant) {
      throw new ForbiddenException('Tenant context is required for this operation');
    }

    // SuperAdmins & Global Admins have universal cross-tenant access
    if (
      user &&
      user.isCompanyAdmin !== true &&
      (user.role === 'SUPERADMIN' ||
        user.role === 'SUPER_ADMIN' ||
        user.role === 'GLOBAL_ADMIN' ||
        user.isGlobal === true)
    ) {
      return true;
    }

    // Company SuperAdmin / Company Admin: strictly scoped to hotels belonging to their own company
    if (
      user &&
      (user.isCompanyAdmin === true ||
        user.role === 'COMPANY_SUPERADMIN' ||
        user.role === 'COMPANY_ADMIN')
    ) {
      if (user.companyId && tenant.companyId) {
        if (user.companyId === tenant.companyId) {
          return true;
        }
        throw new ForbiddenException(
          `Usuario de empresa [${user.email}] no está autorizado para acceder a hoteles de otra empresa [${tenant.hotelCode || tenant.hotelId}]`,
        );
      }

      if (
        user.assignedHotelIds &&
        (user.assignedHotelIds.includes(tenant.hotelId) ||
          user.assignedHotelIds.includes(tenant.hotelCode))
      ) {
        return true;
      }

      throw new ForbiddenException(
        `Usuario de empresa [${user.email}] no está autorizado para acceder al hotel [${tenant.hotelCode || tenant.hotelId}]`,
      );
    }

    // Verify tenant assignment for local users
    if (user) {
      if (user.hotel_id && user.hotel_id === tenant.hotelId) {
        return true;
      }
      if (
        user.assignedHotelIds &&
        (user.assignedHotelIds.includes('*') ||
          user.assignedHotelIds.includes(tenant.hotelId) ||
          user.assignedHotelIds.includes(tenant.hotelCode))
      ) {
        return true;
      }

      throw new ForbiddenException(
        `User [${user.email}] is not authorized to access tenant hotel [${tenant.hotelId}]`,
      );
    }

    return true;
  }
}
