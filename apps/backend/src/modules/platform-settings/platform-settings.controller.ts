import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PlatformSettingsService } from './platform-settings.service';
import {
  CreateSaasPlanDto,
  UpdatePlatformSettingsDto,
  UpdateSaasPlanDto,
  UploadPlatformLogoDto,
} from './dto/platform-settings.dto';
import {
  CurrentUser,
  Public,
  RequireAnyPermission,
  RequirePermissions,
} from '../../core/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../../core/guards';
import { IUserPayload } from '../../core/interfaces';

@ApiTags('Platform Settings, White-Label Branding, Diagnostics & SaaS Plans')
@Controller('platform-settings')
export class PlatformSettingsController {
  constructor(private readonly settingsService: PlatformSettingsService) {}

  private extractIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Public endpoint returning global platform branding, logo, contact, solar schedule & operational settings',
  })
  async getSettings() {
    return this.settingsService.getSettings();
  }

  @Patch()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('system.settings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update global platform settings with validation and GlobalAuditLog' })
  async updateSettings(
    @Body() dto: UpdatePlatformSettingsDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.settingsService.updateSettings(dto, actor, this.extractIp(req));
  }

  @Post('logo')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('system.settings')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Upload or reset validated platform logo (light, dark, or favicon; PNG/JPG/WEBP <= 1.5MB; SVG/XSS blocked)',
  })
  async uploadLogo(
    @Body() dto: UploadPlatformLogoDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.settingsService.uploadLogo(dto, actor, this.extractIp(req));
  }

  @Get('diagnostics')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('system.settings')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Live infrastructure diagnostics (Control DB latency, Redis status, entity counts, SUNAT FX sync & uptime)',
  })
  async getDiagnostics() {
    return this.settingsService.getDiagnostics();
  }

  @Get('plans')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('subscriptions.manage', 'system.settings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List SaaS subscription plans with active subscription counts' })
  async listPlans() {
    return this.settingsService.listPlans();
  }

  @Post('plans')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('subscriptions.manage', 'system.settings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new SaaS subscription plan' })
  async createPlan(
    @Body() dto: CreateSaasPlanDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.settingsService.createPlan(dto, actor, this.extractIp(req));
  }

  @Patch('plans/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('subscriptions.manage', 'system.settings')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Subscription Plan ID' })
  @ApiOperation({ summary: 'Update a SaaS subscription plan' })
  async updatePlan(
    @Param('id') id: string,
    @Body() dto: UpdateSaasPlanDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.settingsService.updatePlan(id, dto, actor, this.extractIp(req));
  }

  @Delete('plans/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireAnyPermission('subscriptions.manage', 'system.settings')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', description: 'Subscription Plan ID' })
  @ApiOperation({ summary: 'Delete a SaaS subscription plan (blocked if it has active subscriptions)' })
  async deletePlan(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.settingsService.deletePlan(id, actor, this.extractIp(req));
  }
}
