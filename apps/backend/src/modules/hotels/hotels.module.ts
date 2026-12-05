import { Module } from '@nestjs/common';
import { HotelsController } from './hotels.controller';
import { HotelsService } from './hotels.service';
import { DockerProvisionerService } from './docker-provisioner.service';
import { TenancyModule } from '../tenancy/tenancy.module';

@Module({
  imports: [TenancyModule],
  controllers: [HotelsController],
  providers: [HotelsService, DockerProvisionerService],
  exports: [HotelsService, DockerProvisionerService],
})
export class HotelsModule {}
