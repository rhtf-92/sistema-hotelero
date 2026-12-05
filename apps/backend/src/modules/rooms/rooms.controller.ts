import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoomsService } from './rooms.service';
import { CurrentTenant, CurrentUser, Public, Roles } from '../../core/decorators';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { JwtAuthGuard, RolesGuard, TenantGuard } from '../../core/guards';
import {
  AvailableRoomsQueryDto,
  BulkCreateRoomsDto,
  CreateCancellationPolicyDto,
  CreateRoomDto,
  CreateRoomTypeDto,
  CreateSeasonDto,
  NextRoomNumberQueryDto,
  QuoteStayRequestDto,
  UpdateCancellationPolicyDto,
  UpdateRoomDto,
  UpdateRoomStatusDto,
  UpdateRoomTypeDto,
  UpdateSeasonDto,
} from './dto';

@ApiTags('Rooms, Categories, Seasons, Policies & Dynamic Pricing')
@ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  // ==========================================================================
  // STATIC ROUTES FIRST (must precede :id routes)
  // ==========================================================================

  @Public()
  @Get('types')
  @ApiOperation({ summary: 'List room types, base capacity, room counts, and standard pricing' })
  async getRoomTypes(
    @CurrentTenant() tenant: ITenantContext,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.roomsService.getRoomTypes(tenant, includeInactive === 'true');
  }

  @Post('types')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Create new Room Type for this hotel property' })
  async createRoomType(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateRoomTypeDto,
  ) {
    return this.roomsService.createRoomType(tenant, dto);
  }

  @Patch('types/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Update an existing Room Type' })
  async updateRoomType(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateRoomTypeDto,
  ) {
    return this.roomsService.updateRoomType(tenant, id, dto);
  }

  @Delete('types/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Delete Room Type (409 if rooms or reservations exist)' })
  async deleteRoomType(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.roomsService.deleteRoomType(tenant, id);
  }

  @Get('seasons')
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
  @ApiOperation({ summary: 'List dynamic pricing seasons for this hotel' })
  async getSeasons(@CurrentTenant() tenant: ITenantContext) {
    return this.roomsService.getSeasons(tenant);
  }

  @Post('seasons')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Create dynamic pricing season' })
  async createSeason(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateSeasonDto,
  ) {
    return this.roomsService.createSeason(tenant, dto);
  }

  @Patch('seasons/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Update dynamic pricing season' })
  async updateSeason(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateSeasonDto,
  ) {
    return this.roomsService.updateSeason(tenant, id, dto);
  }

  @Delete('seasons/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Delete dynamic pricing season' })
  async deleteSeason(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.roomsService.deleteSeason(tenant, id);
  }

  @Get('policies')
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
  @ApiOperation({ summary: 'List cancellation policies for this hotel' })
  async getPolicies(@CurrentTenant() tenant: ITenantContext) {
    return this.roomsService.getPolicies(tenant);
  }

  @Post('policies')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Create cancellation policy' })
  async createPolicy(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateCancellationPolicyDto,
  ) {
    return this.roomsService.createPolicy(tenant, dto);
  }

  @Patch('policies/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Update cancellation policy' })
  async updatePolicy(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateCancellationPolicyDto,
  ) {
    return this.roomsService.updatePolicy(tenant, id, dto);
  }

  @Delete('policies/:id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Delete cancellation policy (409 if linked to reservations)' })
  async deletePolicy(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.roomsService.deletePolicy(tenant, id);
  }

  @Post('bulk')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Bulk-create consecutive physical rooms on a floor (skips duplicates)' })
  async bulkCreateRooms(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: BulkCreateRoomsDto,
  ) {
    return this.roomsService.bulkCreateRooms(tenant, dto);
  }

  @Public()
  @Post('quote')
  @ApiOperation({
    summary: 'Calculate dynamic stay quote with season multipliers, weekends, and foreign IGV tax exemption',
  })
  async quoteStay(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: QuoteStayRequestDto,
  ) {
    return this.roomsService.quoteStay(tenant, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'HOUSEKEEPING',
    'MANTENIMIENTO',
    'AUDITOR',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @Get('next-number')
  @ApiOperation({
    summary: 'Get next available room number and floor gaps from the tenant database',
  })
  async getNextAvailableRoomNumber(
    @CurrentTenant() tenant: ITenantContext,
    @Query() query: NextRoomNumberQueryDto,
  ) {
    return this.roomsService.getNextAvailableRoomNumber(tenant, query);
  }

  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'JEFE_HOUSEKEEPING',
    'HOUSEKEEPING',
    'MANTENIMIENTO',
    'CAJERO',
    'CONTADOR',
    'AUDITOR',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @Get('available')
  @ApiOperation({
    summary: 'List available physical rooms excluding maintenance, active occupancy, and overlapping reservations',
  })
  async getAvailableRooms(
    @CurrentTenant() tenant: ITenantContext,
    @Query() query: AvailableRoomsQueryDto,
  ) {
    return this.roomsService.getAvailableRooms(tenant, query);
  }

  // ==========================================================================
  // COLLECTION & :id ROUTES
  // ==========================================================================

  @Get()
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
  @ApiOperation({ summary: 'List all physical rooms with status and room type' })
  async getRooms(
    @CurrentTenant() tenant: ITenantContext,
    @Query('status') status?: string,
    @Query('roomTypeId') roomTypeId?: string,
    @Query('floor') floor?: number,
    @Query('isOccupied') isOccupied?: boolean,
  ) {
    return this.roomsService.getRooms(tenant, { status, roomTypeId, floor, isOccupied });
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Create new physical room inventory item' })
  async createRoom(
    @CurrentTenant() tenant: ITenantContext,
    @Body() dto: CreateRoomDto,
  ) {
    return this.roomsService.createRoom(tenant, dto);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles(
    'GERENTE',
    'SUBGERENTE',
    'RECEPCIONISTA',
    'JEFE_HOUSEKEEPING',
    'HOUSEKEEPING',
    'COMPANY_SUPERADMIN',
    'COMPANY_ADMIN',
    'SUPERADMIN',
    'GLOBAL_ADMIN',
  )
  @ApiOperation({ summary: 'Update room cleaning status (Clean, Dirty, Inspected, Maintenance) and occupancy' })
  async updateRoomStatus(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateRoomStatusDto,
    @CurrentUser() user: IUserPayload,
  ) {
    return this.roomsService.updateRoomStatus(tenant, id, dto, user?.userId);
  }

  @Get(':id')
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
  @ApiOperation({ summary: 'Get room details by ID' })
  async getRoomById(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.roomsService.getRoomById(tenant, id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Update physical room (number, floor, room type, status, active)' })
  async updateRoom(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
    @Body() dto: UpdateRoomDto,
  ) {
    return this.roomsService.updateRoom(tenant, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @ApiBearerAuth()
  @Roles('GERENTE', 'SUBGERENTE', 'COMPANY_SUPERADMIN', 'COMPANY_ADMIN', 'SUPERADMIN', 'GLOBAL_ADMIN')
  @ApiOperation({ summary: 'Delete physical room (409 if occupied or linked to reservations)' })
  async deleteRoom(
    @CurrentTenant() tenant: ITenantContext,
    @Param('id') id: string,
  ) {
    return this.roomsService.deleteRoom(tenant, id);
  }
}
