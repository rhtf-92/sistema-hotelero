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
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { TenantUsersService } from './tenant-users.service';
import { JwtAuthGuard, PermissionsGuard, TenantGuard } from '../../core/guards';
import { CurrentTenant, CurrentUser, RequireAnyPermission } from '../../core/decorators';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import {
  ChangeTenantPasswordDto,
  CreateHotelRoleDto,
  CreateTenantUserDto,
  ListTenantAuditQueryDto,
  ListTenantUsersQueryDto,
  UpdateHotelRoleDto,
  UpdateHotelRolePermissionsDto,
  UpdateTenantUserDto,
} from './dto/tenant-users.dto';

@ApiTags('Tenant IAM — Staff, Roles, Permissions Matrix & Local Audit (Per-Hotel DB)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Hotel-ID', description: 'Target hotel code or ID', required: true })
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('tenant-users')
export class TenantUsersController {
  constructor(private readonly tenantUsersService: TenantUsersService) {}

  private extractIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }

  // ==========================================================================
  // STATIC ROUTES FIRST (NEVER SHADOWED BY :id)
  // ==========================================================================

  @Get('summary')
  @RequireAnyPermission('staff.read', 'users.manage', 'roles.read', 'roles.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Summary KPIs for hotel IAM (users, roles, permissions, audit count)' })
  async getSummary(@CurrentTenant() tenant: ITenantContext) {
    return this.tenantUsersService.getSummary(tenant);
  }

  @Get('permissions')
  @RequireAnyPermission('roles.read', 'roles.manage', 'staff.read', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'List hotel granular permissions catalog (flat list + grouped by module)' })
  async listPermissions(@CurrentTenant() tenant: ITenantContext) {
    return this.tenantUsersService.listPermissions(tenant);
  }

  @Get('roles')
  @RequireAnyPermission('roles.read', 'roles.manage', 'staff.read', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'List hotel roles ordered by hierarchy level with assigned permissions and users count' })
  async listRoles(@CurrentTenant() tenant: ITenantContext) {
    return this.tenantUsersService.listRoles(tenant);
  }

  @Post('roles')
  @HttpCode(HttpStatus.CREATED)
  @RequireAnyPermission('roles.manage', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Create a custom role inside this hotel isolated database' })
  async createRole(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateHotelRoleDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.createRole(tenant, dto, actor, this.extractIp(req));
  }

  @Patch('roles/:id')
  @RequireAnyPermission('roles.manage', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Update hotel role metadata (forbids deactivating system role GERENTE)' })
  async updateRole(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateHotelRoleDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.updateRole(tenant, id, dto, actor, this.extractIp(req));
  }

  @Put('roles/:id/permissions')
  @RequireAnyPermission('roles.manage', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Atomically replace permissions matrix for a hotel role (preserves dashboard.read)' })
  async updateRolePermissions(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateHotelRolePermissionsDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.updateRolePermissions(tenant, id, dto, actor, this.extractIp(req));
  }

  @Delete('roles/:id')
  @RequireAnyPermission('roles.manage', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Delete a custom hotel role (blocked if is_system or has assigned users)' })
  async deleteRole(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.deleteRole(tenant, id, actor, this.extractIp(req));
  }

  @Get('audit')
  @RequireAnyPermission('audit.read', 'roles.manage', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'List local TenantAuditLog events for this hotel' })
  async listAuditLogs(
    @CurrentTenant() tenant: ITenantContext,
    @Query() query: ListTenantAuditQueryDto,
  ) {
    return this.tenantUsersService.listAuditLogs(tenant, query);
  }

  // ==========================================================================
  // STAFF USERS CRUD
  // ==========================================================================

  @Get()
  @RequireAnyPermission('staff.read', 'users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'List staff users stored inside the active hotel isolated database with effective RBAC' })
  async listUsers(
    @CurrentTenant() tenant: ITenantContext,
    @Query() query: ListTenantUsersQueryDto,
  ) {
    return this.tenantUsersService.listUsers(tenant, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAnyPermission('users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Create a local hotel staff user inside the company PostgreSQL container' })
  async createUser(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateTenantUserDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.createUser(tenant, dto, actor, this.extractIp(req));
  }

  @Patch(':id')
  @RequireAnyPermission('users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Update local hotel staff user details, dynamic role, direct permissions, or active status' })
  async updateUser(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateTenantUserDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.updateUser(tenant, id, dto, actor, this.extractIp(req));
  }

  @Patch(':id/password')
  @RequireAnyPermission('users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Change password of a local hotel staff user' })
  async changePassword(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: ChangeTenantPasswordDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.changePassword(tenant, id, dto, actor, this.extractIp(req));
  }

  @Delete(':id')
  @RequireAnyPermission('users.manage', 'hotels.manage')
  @ApiOperation({ summary: 'Delete a local hotel staff user from the isolated hotel database' })
  async deleteUser(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.tenantUsersService.deleteUser(tenant, id, actor, this.extractIp(req));
  }
}
