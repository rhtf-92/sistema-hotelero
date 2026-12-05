import { Controller, Post, Body, Param, Headers, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiHeader } from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import { CurrentTenant, Public } from '../../core/decorators';
import { ITenantContext } from '../../core/interfaces';
import { GatewayProvider, PaymentIntentRequest } from './adapters/payment-gateway.adapter';

@ApiTags('Payment Gateways (LatAm - Mercado Pago, Culqi, Niubiz)')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Public()
  @Post('checkout')
  @ApiHeader({ name: 'X-Hotel-ID', description: 'Tenant hotel identifier' })
  @ApiOperation({ summary: 'Create checkout intent via Mercado Pago, Culqi or Niubiz with reservation metadata' })
  async createCheckout(
    @CurrentTenant() tenant: ITenantContext,
    @Query('provider') provider: GatewayProvider,
    @Body() request: PaymentIntentRequest,
  ) {
    return this.paymentsService.createCheckoutSession(tenant, provider || 'MERCADO_PAGO', request);
  }

  @Public()
  @Post('webhooks/:provider')
  @ApiOperation({ summary: 'Asynchronous payment gateway reconciliation webhook (reconciles reservation, folio & releases locks)' })
  async webhook(
    @Param('provider') provider: GatewayProvider,
    @Body() payload: any,
    @Headers('x-signature') signature: string,
    @Headers('x-hotel-id') hotelIdHeader?: string,
    @Query('hotelId') hotelIdQuery?: string,
  ) {
    const hotelId = hotelIdHeader || hotelIdQuery;
    return this.paymentsService.handleWebhook(provider, payload, signature || '', hotelId);
  }
}
