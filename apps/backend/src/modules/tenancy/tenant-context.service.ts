import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { ITenantContext } from '../../core/interfaces';

@Injectable()
export class TenantContextService {
  private readonly asyncLocalStorage = new AsyncLocalStorage<ITenantContext>();

  runWithContext<T>(context: ITenantContext, fn: () => T): T {
    return this.asyncLocalStorage.run(context, fn);
  }

  getCurrentTenant(): ITenantContext | undefined {
    return this.asyncLocalStorage.getStore();
  }

  getTenantId(): string {
    const tenant = this.getCurrentTenant();
    if (!tenant) {
      throw new Error('Tenant context is not initialized in the current async execution context');
    }
    return tenant.tenantId;
  }

  getHotelId(): string {
    const tenant = this.getCurrentTenant();
    if (!tenant) {
      throw new Error('Tenant context is not initialized in the current async execution context');
    }
    return tenant.hotelId;
  }

  getDatabaseUrl(): string {
    const tenant = this.getCurrentTenant();
    if (!tenant) {
      throw new Error('Tenant context is not initialized in the current async execution context');
    }
    return tenant.databaseUrl;
  }
}
