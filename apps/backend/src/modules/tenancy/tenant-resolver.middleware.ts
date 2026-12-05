import { Injectable, NestMiddleware, BadRequestException, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConnectionManagerService } from './connection-manager.service';
import { TenantContextService } from './tenant-context.service';
import { ITenantContext } from '../../core/interfaces';

declare global {
  namespace Express {
    interface Request {
      tenant?: ITenantContext;
    }
  }
}

@Injectable()
export class TenantResolverMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantResolverMiddleware.name);

  constructor(
    private readonly connectionManager: ConnectionManagerService,
    private readonly tenantContextService: TenantContextService,
    private readonly jwtService: JwtService,
  ) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const path = req.originalUrl || req.baseUrl || req.path || req.url || '';

    // Control Plane, IAM, Platform Settings, Currencies, SUNAT lookups, Webhooks & Geo routes never require tenant database resolution
    const isControlPlaneRoute =
      path.includes('/iam') ||
      path.includes('/platform-settings') ||
      path.includes('/currencies') ||
      path.includes('/sunat/ruc') ||
      path.includes('/sunat/dni') ||
      path.includes('/sunat/validate-ruc') ||
      path.includes('/sunat/validate-dni') ||
      path.includes('/payments/webhooks') ||
      path.includes('/geo') ||
      path.includes('/auth/login') ||
      path.includes('/auth/me') ||
      path.includes('/auth/profile') ||
      path.includes('/auth/change-password') ||
      path.includes('/hotels/central') ||
      path.includes('/hotels/directory') ||
      (req.method === 'POST' && /\/hotels\/?(\?|$)/i.test(path)) ||
      (req.method === 'PATCH' && /\/hotels\/[^/]+(\/currencies)?\/?(\?|$)/i.test(path)) ||
      (req.method === 'DELETE' && /\/hotels\/[^/]+\/?(\?|$)/i.test(path)) ||
      path.includes('/docs') ||
      path.includes('/health');

    if (isControlPlaneRoute) {
      return next();
    }

    // 1. Hierarchical resolution:
    //    - Global / Company Admins: X-Hotel-ID header -> query -> JWT hotel_id (TenantGuard enforces companyId match)
    //    - Local TenantUsers: strictly pinned to JWT hotel_id -> fallback header/subdomain/query
    let tenantIdentifier: string | undefined;
    let jwtHotelIdentifier: string | undefined;
    let isGlobalUser = false;
    let isCompanyAdmin = false;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.split(' ')[1];
        const decoded: any = this.jwtService.decode(token);
        if (decoded?.isGlobal === true) {
          isGlobalUser = true;
        }
        if (
          decoded?.isCompanyAdmin === true ||
          decoded?.role === 'COMPANY_SUPERADMIN' ||
          decoded?.role === 'COMPANY_ADMIN'
        ) {
          isCompanyAdmin = true;
        }
        if (decoded && (decoded.hotel_id || decoded.hotelId)) {
          jwtHotelIdentifier = decoded.hotel_id || decoded.hotelId;
        } else if (
          decoded &&
          Array.isArray(decoded.assignedHotelIds) &&
          decoded.assignedHotelIds.length === 1 &&
          decoded.assignedHotelIds[0] !== '*'
        ) {
          jwtHotelIdentifier = decoded.assignedHotelIds[0];
        }
      } catch (err: any) {
        this.logger.debug(`Could not decode token for tenant resolution: ${err.message}`);
      }
    }

    const rawHeaderVal = req.headers['x-hotel-id'] || req.headers['x-tenant-id'];
    const headerHotelId =
      typeof rawHeaderVal === 'string' && rawHeaderVal.trim() ? rawHeaderVal.trim() : undefined;

    const rawQueryVal = req.query?.hotelId || req.query?.hotel_id;
    const queryHotelId =
      typeof rawQueryVal === 'string' && rawQueryVal.trim() ? rawQueryVal.trim() : undefined;

    if (isGlobalUser || isCompanyAdmin) {
      // Multi-hotel admins can switch hotels freely via X-Hotel-ID / query; TenantGuard enforces strict company isolation
      tenantIdentifier = headerHotelId || queryHotelId || jwtHotelIdentifier;
    } else {
      // Local TenantUsers stay strictly pinned to their JWT hotel_id; public requests fall back to header
      tenantIdentifier = jwtHotelIdentifier || headerHotelId;
    }

    // Fallback to Subdomain
    if (!tenantIdentifier) {
      const host = req.headers.host || '';
      const parts = host.split('.');
      if (parts.length > 2) {
        const sub = parts[0].toLowerCase();
        if (!['localhost', '127', 'api', 'admin', 'app', 'www'].includes(sub)) {
          tenantIdentifier = sub;
        }
      }
    }

    // Fallback to query param (for unauthenticated public requests)
    if (!tenantIdentifier && queryHotelId) {
      tenantIdentifier = queryHotelId;
    }

    // Fallback to URL path: /hotels/config/:code
    if (!tenantIdentifier) {
      const fullUrl = req.originalUrl || req.url || '';
      const match = fullUrl.match(/\/hotels\/config\/([^\/\?]+)/i);
      if (match && match[1]) {
        tenantIdentifier = match[1];
      }
    }

    // Exempt public or control plane routes from mandatory tenant identification
    const isExemptRoute =
      isControlPlaneRoute ||
      path.includes('/hotels/config') ||
      (req.method === 'POST' && path.includes('/hotels'));

    if (!tenantIdentifier) {
      if (isExemptRoute || isGlobalUser) {
        return next();
      }
      throw new BadRequestException(
        'Missing tenant identification. Please specify a valid JWT token, X-Hotel-ID header, or tenant subdomain.',
      );
    }

    // 2. Resolve tenant connection context
    try {
      const tenantContext = await this.connectionManager.resolveTenantContext(tenantIdentifier);

      // 3. Attach tenant context to express request and AsyncLocalStorage
      req.tenant = tenantContext;
      this.tenantContextService.runWithContext(tenantContext, () => {
        next();
      });
    } catch (err: any) {
      this.logger.error(`Tenant resolution failed for [${tenantIdentifier}]: ${err.message}`);
      if (isExemptRoute) {
        return next();
      }
      throw new BadRequestException(`Failed to resolve tenant [${tenantIdentifier}]: ${err.message}`);
    }
  }
}
