import { Global, Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { ConnectionManagerService } from './connection-manager.service';
import { TenantContextService } from './tenant-context.service';
import { TenantResolverMiddleware } from './tenant-resolver.middleware';
import { SecurityModule } from '../../core/security/security.module';

@Global()
@Module({
  imports: [SecurityModule],
  providers: [ConnectionManagerService, TenantContextService],
  exports: [ConnectionManagerService, TenantContextService],
})
export class TenancyModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TenantResolverMiddleware)
      .exclude(
        { path: 'api/v1/auth/login', method: RequestMethod.POST },
        { path: 'api/v1/hotels/directory', method: RequestMethod.GET },
        { path: 'health', method: RequestMethod.GET },
        { path: 'docs', method: RequestMethod.ALL },
      )
      .forRoutes('*');
  }
}
