import { Module } from '@nestjs/common';
import { IamController } from './iam.controller';
import { IamService } from './iam.service';
import { TenancyModule } from '../tenancy/tenancy.module';
import { PermissionsGuard } from '../../core/guards';

@Module({
  imports: [TenancyModule],
  controllers: [IamController],
  providers: [IamService, PermissionsGuard],
  exports: [IamService, PermissionsGuard],
})
export class IamModule {}
