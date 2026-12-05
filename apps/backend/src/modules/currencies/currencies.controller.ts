import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrenciesService } from './currencies.service';
import { ConvertCurrencyDto, UpdateCurrencyDto } from './dto/currency.dto';
import { Public, RequirePermissions } from '../../core/decorators';
import { JwtAuthGuard, PermissionsGuard } from '../../core/guards';

@ApiTags('Currencies & Multi-Currency Exchange Rates')
@Controller('currencies')
export class CurrenciesController {
  constructor(private readonly currenciesService: CurrenciesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List active ISO 4217 currencies from Control Plane catalog' })
  async listCurrencies(@Query('includeInactive') includeInactive?: string) {
    return this.currenciesService.listCurrencies(includeInactive === 'true');
  }

  @Patch(':code')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('system.settings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update global exchange_rate_to_pen or active status of a currency' })
  async updateCurrency(@Param('code') code: string, @Body() dto: UpdateCurrencyDto) {
    return this.currenciesService.updateCurrency(code, dto);
  }

  @Public()
  @Post('convert')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Convert an amount between currencies (optionally using hotel-specific rates)' })
  async convert(@Body() dto: ConvertCurrencyDto) {
    return this.currenciesService.convert(dto);
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('system.settings')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Synchronize official exchange rates in real time (SUNAT/SBS Peru + Open ER API) and propagate to hotels',
  })
  async syncOfficialRates() {
    return this.currenciesService.syncOfficialRates();
  }
}
