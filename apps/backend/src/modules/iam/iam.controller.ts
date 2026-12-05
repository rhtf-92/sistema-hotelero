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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { IamService } from './iam.service';
import { JwtAuthGuard, PermissionsGuard } from '../../core/guards';
import { CurrentUser, RequirePermissions } from '../../core/decorators';
import { IUserPayload } from '../../core/interfaces';
import {
  AuditQueryDto,
  ChangeUserPasswordDto,
  CreateIamUserDto,
  CreatePermissionDto,
  CreateProfileDto,
  CreateRoleDto,
  ListUsersQueryDto,
  UpdateIamUserDto,
  UpdatePermissionDto,
  UpdateProfileDto,
  UpdateRoleDto,
  UpdateUserStatusDto,
} from './dto/iam.dto';

@ApiTags('IAM - Users, Profiles, Roles & Permissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('iam')
export class IamController {
  constructor(private readonly iamService: IamService) {}

  private extractIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }

  // ==========================================================================
  // SUMMARY
  // ==========================================================================

  @Get('summary')
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'IAM dashboard summary counts and recent audit logs' })
  async getSummary() {
    return this.iamService.getSummary();
  }

  // ==========================================================================
  // USERS
  // ==========================================================================

  @Get('users')
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'List global platform users with optional filters' })
  async listUsers(@Query() query: ListUsersQueryDto) {
    return this.iamService.listUsers(query);
  }

  @Get('users/:id')
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'Get global user details and effective permissions breakdown' })
  async getUserById(@Param('id') id: string) {
    return this.iamService.getUserById(id);
  }

  @Post('users')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('users.create')
  @ApiOperation({ summary: 'Create a new global platform user' })
  async createUser(
    @Body() dto: CreateIamUserDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.createUser(dto, actor, this.extractIp(req));
  }

  @Patch('users/:id')
  @RequirePermissions('users.update')
  @ApiOperation({ summary: 'Update global user profile, role, profile, and direct permissions' })
  async updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateIamUserDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.updateUser(id, dto, actor, this.extractIp(req));
  }

  @Patch('users/:id/status')
  @RequirePermissions('users.update')
  @ApiOperation({ summary: 'Activate or deactivate a global user' })
  async updateUserStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.updateUserStatus(id, dto, actor, this.extractIp(req));
  }

  @Patch('users/:id/password')
  @RequirePermissions('users.update')
  @ApiOperation({ summary: 'Change password of a global user' })
  async changeUserPassword(
    @Param('id') id: string,
    @Body() dto: ChangeUserPasswordDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.changeUserPassword(id, dto, actor, this.extractIp(req));
  }

  @Delete('users/:id')
  @RequirePermissions('users.delete')
  @ApiOperation({ summary: 'Delete a global user (blocks self-delete & last active SUPERADMIN)' })
  async deleteUser(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.deleteUser(id, actor, this.extractIp(req));
  }

  // ==========================================================================
  // PROFILES
  // ==========================================================================

  @Get('profiles')
  @RequirePermissions('profiles.read')
  @ApiOperation({ summary: 'List operational user profiles' })
  async listProfiles() {
    return this.iamService.listProfiles();
  }

  @Get('profiles/:id')
  @RequirePermissions('profiles.read')
  @ApiOperation({ summary: 'Get operational profile detail with assigned roles and users' })
  async getProfileById(@Param('id') id: string) {
    return this.iamService.getProfileById(id);
  }

  @Post('profiles')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('profiles.manage')
  @ApiOperation({ summary: 'Create a new operational user profile' })
  async createProfile(
    @Body() dto: CreateProfileDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.createProfile(dto, actor, this.extractIp(req));
  }

  @Patch('profiles/:id')
  @RequirePermissions('profiles.manage')
  @ApiOperation({ summary: 'Update an operational user profile' })
  async updateProfile(
    @Param('id') id: string,
    @Body() dto: UpdateProfileDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.updateProfile(id, dto, actor, this.extractIp(req));
  }

  @Delete('profiles/:id')
  @RequirePermissions('profiles.manage')
  @ApiOperation({ summary: 'Delete an operational profile (blocks system or in-use profiles)' })
  async deleteProfile(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.deleteProfile(id, actor, this.extractIp(req));
  }

  // ==========================================================================
  // ROLES
  // ==========================================================================

  @Get('roles')
  @RequirePermissions('roles.read')
  @ApiOperation({ summary: 'List RBAC roles with assigned permissions' })
  async listRoles() {
    return this.iamService.listRoles();
  }

  @Get('roles/:id')
  @RequirePermissions('roles.read')
  @ApiOperation({ summary: 'Get RBAC role detail with assigned permissions and users' })
  async getRoleById(@Param('id') id: string) {
    return this.iamService.getRoleById(id);
  }

  @Post('roles')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Create a new RBAC role' })
  async createRole(
    @Body() dto: CreateRoleDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.createRole(dto, actor, this.extractIp(req));
  }

  @Patch('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Update an RBAC role and its permissions' })
  async updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.updateRole(id, dto, actor, this.extractIp(req));
  }

  @Delete('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Delete an RBAC role (blocks system or in-use roles)' })
  async deleteRole(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.deleteRole(id, actor, this.extractIp(req));
  }

  // ==========================================================================
  // PERMISSIONS
  // ==========================================================================

  @Get('permissions')
  @RequirePermissions('permissions.read')
  @ApiOperation({ summary: 'List all granular permissions (flat array + groupedByModule)' })
  async listPermissions() {
    return this.iamService.listPermissions();
  }

  @Post('permissions')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('permissions.manage')
  @ApiOperation({ summary: 'Create a custom permission' })
  async createPermission(
    @Body() dto: CreatePermissionDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.createPermission(dto, actor, this.extractIp(req));
  }

  @Patch('permissions/:id')
  @RequirePermissions('permissions.manage')
  @ApiOperation({ summary: 'Update a permission' })
  async updatePermission(
    @Param('id') id: string,
    @Body() dto: UpdatePermissionDto,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.updatePermission(id, dto, actor, this.extractIp(req));
  }

  @Delete('permissions/:id')
  @RequirePermissions('permissions.manage')
  @ApiOperation({ summary: 'Delete a custom permission (blocks system permissions)' })
  async deletePermission(
    @Param('id') id: string,
    @CurrentUser() actor: IUserPayload,
    @Req() req: Request,
  ) {
    return this.iamService.deletePermission(id, actor, this.extractIp(req));
  }

  // ==========================================================================
  // AUDIT LOGS
  // ==========================================================================

  @Get('audit')
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: 'List paginated GlobalAuditLog IAM entries' })
  async listAuditLogs(@Query() query: AuditQueryDto) {
    return this.iamService.listAuditLogs(query);
  }
}
