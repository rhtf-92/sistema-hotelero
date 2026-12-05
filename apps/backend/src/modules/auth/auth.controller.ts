import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/account.dto';
import { Public, CurrentUser } from '../../core/decorators';
import { JwtAuthGuard } from '../../core/guards';
import { IUserPayload } from '../../core/interfaces';

@ApiTags('Authentication & Identity (Dual Multi-Tenant)')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private extractIpAddress(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    return typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip;
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dual login endpoint (Global SuperAdmin or Sede Tenant User)',
    description:
      'Authenticates strictly against Control Plane (global users) or Data Plane (tenant users). Returns JWT bearer token with effective IAM permissions.',
  })
  async login(@Body() loginDto: LoginDto, @Req() req: Request) {
    return this.authService.login(loginDto, this.extractIpAddress(req));
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Retrieve profile and effective IAM permissions of currently authenticated user',
  })
  async getProfile(@CurrentUser() user: IUserPayload) {
    const profile = await this.authService.getCurrentProfile(user);
    return {
      success: true,
      data: profile,
    };
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Retrieve editable account settings and preferences for currently authenticated user',
  })
  async getAccountSettings(@CurrentUser() user: IUserPayload) {
    const account = await this.authService.getAccountSettings(user);
    return {
      success: true,
      data: account,
    };
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update profile metadata and theme preference for currently authenticated user',
  })
  async updateAccountSettings(
    @CurrentUser() user: IUserPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    const result = await this.authService.updateAccountSettings(user, dto);
    return {
      success: true,
      data: result,
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change password for currently authenticated user (Global, Company, or Tenant)',
  })
  async changePassword(
    @CurrentUser() user: IUserPayload,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    const result = await this.authService.changePassword(
      user,
      dto,
      this.extractIpAddress(req),
    );
    return {
      success: true,
      data: result,
    };
  }
}
