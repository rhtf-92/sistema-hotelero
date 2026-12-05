import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Header,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiHeader, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { SunatService, EmitInvoiceRequestDto } from './sunat.service';
import { SunatLookupService } from './sunat-lookup.service';
import { CurrentTenant, Public, Roles } from '../../core/decorators';
import { ITenantContext } from '../../core/interfaces';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../core/guards';

@ApiTags('Facturación Electrónica SUNAT (Perú UBL 2.1)')
@ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
@Controller('sunat')
export class SunatController {
  constructor(
    private readonly sunatService: SunatService,
    private readonly sunatLookupService: SunatLookupService,
  ) {}

  @Public()
  @Get('ruc/:ruc')
  @ApiOperation({
    summary: 'Official SUNAT RUC lookup with Modulo 11 validation, fiscal address, Ubigeo & MTC postal code enrichment',
  })
  async lookupRuc(@Param('ruc') ruc: string) {
    return this.sunatLookupService.lookupRuc(ruc);
  }

  @Public()
  @Get('dni/:dni')
  @ApiOperation({
    summary: 'Official RENIEC DNI lookup returning nombres, apellidoPaterno, apellidoMaterno and nombreCompleto',
  })
  async lookupDni(@Param('dni') dni: string) {
    return this.sunatLookupService.lookupDni(dni);
  }

  @Public()
  @Get('validate-ruc/:ruc')
  @ApiOperation({ summary: 'Validate RUC in SUNAT Padrón' })
  async validateRuc(@Param('ruc') ruc: string) {
    return this.sunatService.validateRuc(ruc);
  }

  @Public()
  @Get('validate-dni/:dni')
  @ApiOperation({ summary: 'Validate DNI with RENIEC' })
  async validateDni(@Param('dni') dni: string) {
    return this.sunatService.validateDni(dni);
  }

  @Post('emit')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'RECEPCIONISTA', 'CAJERO', 'CONTADOR', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({
    summary: 'Emit official UBL 2.1 electronic invoice/boleta to SUNAT with digital hash and QR code',
  })
  async emitInvoice(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: EmitInvoiceRequestDto,
  ) {
    return this.sunatService.emitInvoice(tenant, dto);
  }

  @Get('invoices')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'RECEPCIONISTA', 'CAJERO', 'CONTADOR', 'AUDITOR', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'List all emitted electronic invoices (Facturas/Boletas) for the hotel' })
  async getInvoices(@CurrentTenant() tenant: ITenantContext) {
    return this.sunatService.getInvoices(tenant);
  }

  @Get('invoices/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'RECEPCIONISTA', 'CAJERO', 'CONTADOR', 'AUDITOR', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Get details of an emitted electronic invoice including line items' })
  async getInvoiceById(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.sunatService.getInvoiceById(tenant, id);
  }

  @Get('invoices/:id/xml')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'RECEPCIONISTA', 'CAJERO', 'CONTADOR', 'AUDITOR', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @Header('Content-Type', 'application/xml')
  @ApiOperation({ summary: 'Download generated official UBL 2.1 XML document' })
  async getInvoiceXml(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const xml = await this.sunatService.getInvoiceXml(tenant, id);
    res.setHeader('Content-Disposition', `attachment; filename="${id}.xml"`);
    res.type('application/xml').send(xml);
  }
}
