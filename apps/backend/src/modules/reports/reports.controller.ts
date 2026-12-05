import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ReportsService } from './reports.service';
import { CurrentTenant, CurrentUser, Roles } from '../../core/decorators';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../core/guards';
import {
  CloseShiftDto,
  CreateCashMovementDto,
  CreateCashRegisterDto,
  OpenShiftDto,
  UpdateCashRegisterDto,
} from './dto';

@ApiTags('Reports, Manager Setup Status, Financial KPIs, SIRE RVIE & Cash Registers')
@ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(
  'GERENTE',
  'SUBGERENTE',
  'RECEPCIONISTA',
  'CAJERO',
  'CONTADOR',
  'AUDITOR',
  'COMPANY_SUPERADMIN',
  'COMPANY_ADMIN',
  'SUPERADMIN',
  'GLOBAL_ADMIN',
)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('setup-status')
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'JEFE_HOUSEKEEPING',
    'HOUSEKEEPING',
    'CAJERO',
    'CONTADOR',
    'AUDITOR',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Real-time Manager Onboarding Checklist & inventory counters for the hotel' })
  async getSetupStatus(@CurrentTenant() tenant: ITenantContext) {
    return this.reportsService.getSetupStatus(tenant);
  }

  @Get('kpis')
  @ApiOperation({ summary: 'Calculate current ADR, RevPAR and occupancy percentage' })
  async getKpis(
    @CurrentTenant() tenant: ITenantContext,
    @Query('period') period?: string,
  ) {
    return this.reportsService.getKpis(tenant, period);
  }

  @Get('occupancy-trend')
  @ApiOperation({ summary: 'Historical monthly occupancy and RevPAR trends' })
  async getTrend(@CurrentTenant() tenant: ITenantContext) {
    return this.reportsService.getMonthlyOccupancyTrend(tenant);
  }

  @Get('sire')
  @ApiOperation({ summary: 'Download official SUNAT SIRE RVIE pipe-delimited file (Res. N° 000112-2021/SUNAT)' })
  @ApiProduces('text/plain')
  async downloadSire(
    @CurrentTenant() tenant: ITenantContext,
    @Query('year') year?: number,
    @Query('month') month?: number,
    @Res() res?: Response,
  ) {
    const y = year ? Number(year) : new Date().getFullYear();
    const m = month ? Number(month) : new Date().getMonth() + 1;
    const { filename, content } = await this.reportsService.generateSireRvie(tenant, y, m);

    if (res) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(content);
    }
    return { filename, content };
  }

  // ==========================================================================
  // CASH REGISTERS & SHIFTS (static sub-routes declared BEFORE :id)
  // ==========================================================================

  @Get('cash-registers/history')
  @ApiOperation({ summary: 'List last 30 closed cash register shifts with reconciliation totals' })
  async getShiftHistory(
    @CurrentTenant() tenant: ITenantContext,
    @Query('cashRegisterId') cashRegisterId?: string,
  ) {
    return this.reportsService.getShiftHistory(tenant, cashRegisterId);
  }

  @Post('cash-registers/open-shift')
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'CAJERO',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Open cash register shift (auto-creates CAJA-01 if none exists)' })
  async openShift(
    @CurrentTenant() tenant: ITenantContext,
    @CurrentUser() user: IUserPayload | undefined,
    @Body() dto: OpenShiftDto,
  ) {
    return this.reportsService.openShift(tenant, dto, undefined, user);
  }

  @Post('cash-registers/close-shift/:sessionId')
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'CAJERO',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Close cash register shift, balancing opening cash + cash payments + manual movements' })
  async closeShift(
    @CurrentTenant() tenant: ITenantContext,
    @CurrentUser() user: IUserPayload | undefined,
    @Param('sessionId') sessionId: string,
    @Body() dto: CloseShiftDto,
  ) {
    return this.reportsService.closeShift(
      tenant,
      sessionId,
      dto.closingAmount,
      user?.userId,
      dto.countedByCurrency,
      dto.notes,
    );
  }

  @Get('cash-registers/current-shift')
  @ApiOperation({ summary: 'Get current active cash register shift balance and cash transactions' })
  async getCurrentShift(
    @CurrentTenant() tenant: ITenantContext,
    @Query('cashRegisterId') cashRegisterId?: string,
  ) {
    return this.reportsService.getCurrentShift(tenant, cashRegisterId);
  }

  @Get('cash-registers/sessions/:sessionId/movements')
  @ApiOperation({ summary: 'List manual cash movements for a cash register shift session' })
  async getCashMovements(
    @CurrentTenant() tenant: ITenantContext,
    @Param('sessionId') sessionId: string,
  ) {
    return this.reportsService.getCashMovements(tenant, sessionId);
  }

  @Post('cash-registers/sessions/:sessionId/movements')
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'CAJERO',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Create manual cash movement (INCOME, EXPENSE, WITHDRAWAL) in an open shift' })
  async createCashMovement(
    @CurrentTenant() tenant: ITenantContext,
    @CurrentUser() user: IUserPayload | undefined,
    @Param('sessionId') sessionId: string,
    @Body() dto: CreateCashMovementDto,
  ) {
    return this.reportsService.createCashMovement(tenant, sessionId, dto, user);
  }

  @Delete('cash-registers/sessions/:sessionId/movements/:movementId')
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Delete a manual cash movement from an open shift' })
  async deleteCashMovement(
    @CurrentTenant() tenant: ITenantContext,
    @Param('sessionId') sessionId: string,
    @Param('movementId') movementId: string,
  ) {
    return this.reportsService.deleteCashMovement(tenant, sessionId, movementId);
  }

  @Get('cashier/current')
  @ApiOperation({ summary: 'Alias for current active cash register shift (clean empty-hotel safe)' })
  async getCurrentCashierShift(
    @CurrentTenant() tenant: ITenantContext,
    @Query('cashRegisterId') cashRegisterId?: string,
  ) {
    return this.reportsService.getCurrentShift(tenant, cashRegisterId);
  }

  @Get('cash-registers')
  @ApiOperation({ summary: 'List all cash registers with active sessions' })
  async getCashRegisters(
    @CurrentTenant() tenant: ITenantContext,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.reportsService.getCashRegisters(
      tenant,
      includeInactive === 'true' || includeInactive === '1',
    );
  }

  @Post('cash-registers')
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Create a new cash register for the hotel' })
  async createCashRegister(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateCashRegisterDto,
  ) {
    return this.reportsService.createCashRegister(tenant, dto);
  }

  @Patch('cash-registers/:id')
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Update a cash register' })
  async updateCashRegister(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateCashRegisterDto,
  ) {
    return this.reportsService.updateCashRegister(tenant, id, dto);
  }

  @Delete('cash-registers/:id')
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Delete a cash register (409 if it has shift sessions)' })
  async deleteCashRegister(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.reportsService.deleteCashRegister(tenant, id);
  }
}
