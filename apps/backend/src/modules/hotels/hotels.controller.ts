import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader, ApiParam } from '@nestjs/swagger';
import { Request } from 'express';
import { HotelsService } from './hotels.service';
import { JwtAuthGuard, PermissionsGuard, RolesGuard, TenantGuard } from '../../core/guards';
import {
  CurrentTenant,
  CurrentUser,
  Public,
  RequireAnyPermission,
  RequirePermissions,
  Roles,
} from '../../core/decorators';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { UpdateHotelCurrenciesDto } from './dto/hotel-currencies.dto';
import {
  CreateCompanyAdminDto,
  CreateCompanyDto,
  UpdateCompanyAdminDto,
  UpdateCompanyDto,
  UpdateHotelDto,
} from './dto/company-hotel.dto';

@ApiTags('Hotels & Multi-Sede Management')
@Controller('hotels')
export class HotelsController {
  constructor(private readonly hotelsService: HotelsService) {}

  private extractIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }

  @Public()
  @Get('directory')
  @ApiOperation({ summary: 'Public directory of available hotel branches/properties' })
  async getDirectory() {
    return this.hotelsService.getDirectory();
  }

  @Public()
  @Get('config/:code')
  @ApiParam({ name: 'code', description: 'Hotel code or ID (e.g. HSH-01 or any provisioned hotel)' })
  @ApiOperation({
    summary: 'Public endpoint delivering complete visual, commercial & multi-currency configuration for a hotel frontend',
  })
  async getHotelConfig(@Param('code') code: string) {
    return this.hotelsService.getHotelConfig(code);
  }

  @Get('central/metrics')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('companies.read', 'companies.manage', 'hotels.read', 'hotels.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Central HQ metrics and status of all hotels, tenants, currencies, and DBs (Control Plane only)' })
  async getCentralMetrics() {
    return this.hotelsService.getCentralMetrics();
  }

  @Get('central/companies')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('companies.read', 'companies.manage', 'hotels.read', 'hotels.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all corporate holding companies with dedicated Docker containers, child hotels, currencies, subscriptions, and DB mappings (Control Plane only)' })
  async getCentralCompanies() {
    return this.hotelsService.getCompaniesWithHotels();
  }

  @Post('central/companies')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create an independent holding company and provision its dedicated PostgreSQL 16 Docker container' })
  async createCompany(
    @Body() dto: CreateCompanyDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.createCompany(dto, actor, this.extractIp(req));
  }

  @Patch('central/companies/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiOperation({ summary: 'Update corporate holding company details' })
  async updateCompany(
    @Param('id') id: string,
    @Body() dto: UpdateCompanyDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.updateCompany(id, dto, actor, this.extractIp(req));
  }

  @Delete('central/companies/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiOperation({ summary: 'Delete holding company, evict tenant pools, remove its dedicated Docker container/volume (or legacy tenant DBs), and cascade Control Plane records' })
  async deleteCompany(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.deleteCompany(id, actor, this.extractIp(req));
  }

  @Post('central/companies/:id/provision-container')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiOperation({ summary: 'Provision/ensure a dedicated PostgreSQL 16 Docker container for an existing company and migrate its hotels databases into it' })
  async provisionCompanyContainer(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.provisionCompanyContainer(id, actor, this.extractIp(req));
  }

  @Get('central/companies/:id/admins')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiOperation({ summary: 'List independent Company SuperAdmin / Admin accounts for a company' })
  async listCompanyAdmins(@Param('id') id: string) {
    return this.hotelsService.listCompanyAdmins(id);
  }

  @Post('central/companies/:id/admins')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiOperation({ summary: 'Create an independent Company SuperAdmin / Admin account scoped to all hotels of this company' })
  async createCompanyAdmin(
    @Param('id') id: string,
    @Body() dto: CreateCompanyAdminDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.createCompanyAdmin(id, dto, actor, this.extractIp(req));
  }

  @Patch('central/companies/:id/admins/:adminId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiParam({ name: 'adminId', description: 'Company Admin ID' })
  @ApiOperation({ summary: 'Update Company SuperAdmin / Admin details, active status, role, or password' })
  async updateCompanyAdmin(
    @Param('id') id: string,
    @Param('adminId') adminId: string,
    @Body() dto: UpdateCompanyAdminDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.updateCompanyAdmin(id, adminId, dto, actor, this.extractIp(req));
  }

  @Delete('central/companies/:id/admins/:adminId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('companies.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Holding Company ID' })
  @ApiParam({ name: 'adminId', description: 'Company Admin ID' })
  @ApiOperation({ summary: 'Delete an independent Company SuperAdmin / Admin account' })
  async deleteCompanyAdmin(
    @Param('id') id: string,
    @Param('adminId') adminId: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.deleteCompanyAdmin(id, adminId, actor, this.extractIp(req));
  }

  @Get('current')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles('GERENTE', 'RECEPCIONISTA', 'HOUSEKEEPING', 'AUDITOR', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiBearerAuth()
  @ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
  @ApiOperation({ summary: 'Get current tenant hotel details & configuration' })
  async getCurrentHotel(@CurrentTenant() tenant: ITenantContext) {
    return this.hotelsService.getHotelDetails(tenant.hotelId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('hotels.provision', 'hotels.manage', 'companies.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Provision a new hotel property inside its company dedicated PostgreSQL 16 container with multi-currency configuration (Control Plane only)' })
  async provisionHotel(
    @Body() payload: any,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.provisionHotel(payload, actor, this.extractIp(req));
  }

  @Patch(':id/currencies')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('hotels.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Hotel ID or code' })
  @ApiOperation({ summary: 'Update enabled currencies, base currency, and exchange rates for a hotel' })
  async updateHotelCurrencies(
    @Param('id') id: string,
    @Body() dto: UpdateHotelCurrenciesDto,
  ) {
    return this.hotelsService.updateHotelCurrencies(id, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('hotels.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Hotel ID or code' })
  @ApiOperation({ summary: 'Update hotel branch details, status, and settings' })
  async updateHotel(
    @Param('id') id: string,
    @Body() dto: UpdateHotelDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.updateHotel(id, dto, actor, this.extractIp(req));
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('hotels.manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Hotel ID or code' })
  @ApiOperation({ summary: 'Delete hotel branch, evict pool, drop its tenant database inside the company container, and record audit log' })
  async deleteHotel(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.hotelsService.deleteHotel(id, actor, this.extractIp(req));
  }
}
