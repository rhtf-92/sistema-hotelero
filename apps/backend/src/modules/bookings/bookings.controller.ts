import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BookingsService } from './bookings.service';
import { CurrentTenant, CurrentUser, Public, Roles } from '../../core/decorators';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../core/guards';
import {
  AddFolioChargeDto,
  CancelBookingDto,
  ConfirmBookingDto,
  CreateBookingDto,
  RecordFolioPaymentDto,
} from './dto';

@ApiTags('Bookings, Guests, Gantt Occupancy & Front Desk Folios')
@ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  // ==========================================================================
  // STATIC & SUB-RESOURCE ROUTES FIRST
  // ==========================================================================

  @Get('guests')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @ApiOperation({ summary: 'List or search guests for this hotel with reservation count' })
  async getGuests(
    @CurrentTenant() tenant: ITenantContext,
    @Query('search') search?: string,
  ) {
    return this.bookingsService.getGuests(tenant, search);
  }

  @Public()
  @Get('lookup/:code')
  @ApiOperation({ summary: 'Guest self-service lookup reservation by unique code' })
  async getBookingByCode(
    @CurrentTenant() tenant: ITenantContext,
    @Param('code') code: string,
  ) {
    return this.bookingsService.getBookingByCode(tenant, code);
  }

  @Get('gantt')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @ApiOperation({ summary: 'Real-time Front Desk interactive visual Gantt occupancy matrix' })
  async getGantt(
    @CurrentTenant() tenant: ITenantContext,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const today = new Date().toISOString().split('T')[0];
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

    return this.bookingsService.getGanttData(
      tenant,
      startDate || today,
      endDate || nextWeek,
    );
  }

  @Get('folios/:folioId')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @ApiOperation({ summary: 'Get full Folio detail (reservation, guest, room, charges, payments, SUNAT docs)' })
  async getFolioById(
    @CurrentTenant() tenant: ITenantContext,
    @Param('folioId') folioId: string,
  ) {
    return this.bookingsService.getFolioById(tenant, folioId);
  }

  @Post('folios/:folioId/charges')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @ApiOperation({ summary: 'Add incidental charge to reservation Folio (Minibar, Restaurant, Laundry, etc.)' })
  async addFolioCharge(
    @CurrentTenant() tenant: ITenantContext,
    @Param('folioId') folioId: string,
    @Body() chargeDto: AddFolioChargeDto,
    @CurrentUser() user: IUserPayload,
  ) {
    return this.bookingsService.addFolioCharge(tenant, folioId, chargeDto, user?.userId);
  }

  @Post('folios/:folioId/payments')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'CAJERO',
    'CONTADOR',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Record payment against Folio and recalculate total_payments and balance' })
  async recordFolioPayment(
    @CurrentTenant() tenant: ITenantContext,
    @Param('folioId') folioId: string,
    @Body() paymentDto: RecordFolioPaymentDto,
    @CurrentUser() user: IUserPayload,
  ) {
    return this.bookingsService.recordFolioPayment(tenant, folioId, paymentDto, user?.userId);
  }

  // ==========================================================================
  // COLLECTION & :id ACTION ROUTES
  // ==========================================================================

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @ApiOperation({ summary: 'List all reservations for tenant property' })
  async getBookings(@CurrentTenant() tenant: ITenantContext) {
    return this.bookingsService.getBookings(tenant);
  }

  @Public()
  @Post()
  @ApiOperation({
    summary: 'Create booking with atomic Redis anti-overbooking lock, foreigner IGV tax exemption, and open folio',
  })
  async createBooking(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateBookingDto,
  ) {
    return this.bookingsService.createBooking(tenant, dto);
  }

  @Post(':id/confirm')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm booking (with optional payment recording in Folio)' })
  async confirmBooking(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() paymentDto?: ConfirmBookingDto,
  ) {
    return this.bookingsService.confirmBooking(tenant, id, paymentDto);
  }

  @Get(':id/cancellation-preview')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @ApiOperation({ summary: 'Preview cancellation policy evaluation, penalty, and folio impact' })
  async getCancellationPreview(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.bookingsService.getCancellationPreview(tenant, id);
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel reservation, apply cancellation policy, and release atomic Redis room lock' })
  async cancelBooking(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() cancelDto?: CancelBookingDto,
    @CurrentUser() user?: IUserPayload,
  ) {
    return this.bookingsService.cancelBooking(tenant, id, cancelDto, user);
  }

  @Post(':id/check-in')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Front Desk Check-in: marks reservation CHECKED_IN and physical room occupied' })
  async checkIn(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.bookingsService.checkIn(tenant, id);
  }

  @Post(':id/check-out')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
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
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Front Desk Check-out: enforces zero folio balance, marks CHECKED_OUT, closes folio, sets room DIRTY',
  })
  async checkOut(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.bookingsService.checkOut(tenant, id);
  }
}
