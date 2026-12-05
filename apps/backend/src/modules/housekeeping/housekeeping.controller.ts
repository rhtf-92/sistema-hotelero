import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HousekeepingService,
  ResolveMaintenanceDto,
  UpdateCleaningStatusDto,
} from './housekeeping.service';
import { CurrentTenant, CurrentUser, Roles } from '../../core/decorators';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../core/guards';

@ApiTags('Housekeeping Operations & Maintenance Logs')
@ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
@Controller('housekeeping')
export class HousekeepingController {
  constructor(private readonly housekeepingService: HousekeepingService) {}

  @Get('board')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'HOUSEKEEPING',
    'JEFE_HOUSEKEEPING',
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'AUDITOR',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Get live housekeeping board and status summary directly from PostgreSQL' })
  async getBoard(@CurrentTenant() tenant: ITenantContext) {
    return this.housekeepingService.getBoard(tenant);
  }

  @Get('maintenance')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'HOUSEKEEPING',
    'JEFE_HOUSEKEEPING',
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'AUDITOR',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'List room maintenance orders ordered by created_at desc' })
  async getMaintenance(@CurrentTenant() tenant: ITenantContext) {
    return this.housekeepingService.getMaintenanceLogs(tenant);
  }

  @Patch('maintenance/:id/resolve')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'HOUSEKEEPING',
    'JEFE_HOUSEKEEPING',
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Resolve a room maintenance order and restore room status' })
  async resolveMaintenance(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto?: ResolveMaintenanceDto,
  ) {
    return this.housekeepingService.resolveMaintenance(tenant, id, dto || {});
  }

  @Patch('status')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'HOUSEKEEPING',
    'JEFE_HOUSEKEEPING',
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({
    summary: 'Update room cleaning status (DIRTY -> CLEAN -> INSPECTED / MAINTENANCE) with RoomMaintenanceLog tracking',
  })
  async updateStatus(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: UpdateCleaningStatusDto,
    @CurrentUser() user: IUserPayload,
  ) {
    return this.housekeepingService.updateStatus(tenant, dto, user?.userId);
  }
}
