/**
 * @hotel-pms/database
 * Database-per-Tenant and Control Plane persistence package.
 */

// Export Control Plane Prisma Client and Types
export * as ControlPlane from '../client/control';
export { PrismaClient as ControlPrismaClient } from '../client/control';

// Export Tenant Plane Prisma Client and Types
export * as TenantPlane from '../client/tenant';
export { PrismaClient as TenantPrismaClient } from '../client/tenant';

// Export Utility Types
export type { PrismaClient as ControlClient } from '../client/control';
export type { PrismaClient as TenantClient } from '../client/tenant';

/**
 * Tenant Connection Configuration Interface
 */
export interface TenantConnectionConfig {
  hotelId?: string;
  dbHost?: string;
  host?: string;
  dbPort?: number;
  port?: number;
  dbName?: string;
  database?: string;
  dbUser?: string;
  user?: string;
  dbPassword?: string;
  password?: string;
  sslMode?: string;
  poolMin?: number;
  poolMax?: number;
}

/**
 * Build a PostgreSQL connection URL from TenantConnectionConfig
 */
export function buildTenantDatabaseUrl(config: TenantConnectionConfig): string {
  const host = config.dbHost || config.host || 'localhost';
  const port = config.dbPort || config.port || 5433;
  const dbName = config.dbName || config.database || 'pms_tenant_default';
  const user = config.dbUser || config.user || 'pms_admin';
  const password = config.dbPassword || config.password || 'pms_secure_pass123';
  const sslMode = config.sslMode || 'prefer';

  const encodedUser = encodeURIComponent(user);
  const encodedPassword = encodeURIComponent(password);
  
  const queryParts = ['schema=public'];
  if (sslMode && sslMode !== 'disable') {
    queryParts.push(`sslmode=${encodeURIComponent(sslMode)}`);
  }
  if (config.poolMax) {
    queryParts.push(`connection_limit=${encodeURIComponent(String(config.poolMax))}`);
  }
  queryParts.push('pool_timeout=15');

  return `postgresql://${encodedUser}:${encodedPassword}@${host}:${port}/${dbName}?${queryParts.join('&')}`;
}

export * from './utils/crypto';
export * from './constants/permissions';
export * from './constants/currencies';
export * from './seed/hotel-rbac.seed';

