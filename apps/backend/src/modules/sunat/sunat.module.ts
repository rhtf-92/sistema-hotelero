import { Module } from '@nestjs/common';
import { SunatController } from './sunat.controller';
import { GeoController } from './geo.controller';
import { SunatService } from './sunat.service';
import { SunatLookupService } from './sunat-lookup.service';
import { UbigeoService } from './ubigeo.service';
import { UblBuilderService } from './ubl-builder.service';
import { TenancyModule } from '../tenancy/tenancy.module';

@Module({
  imports: [TenancyModule],
  controllers: [SunatController, GeoController],
  providers: [SunatService, SunatLookupService, UbigeoService, UblBuilderService],
  exports: [SunatService, SunatLookupService, UbigeoService, UblBuilderService],
})
export class SunatModule {}
