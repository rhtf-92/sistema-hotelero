import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Min } from 'class-validator';

export type GatewayProvider = 'MERCADO_PAGO' | 'CULQI' | 'NIUBIZ';

export class PaymentIntentRequest {
  @ApiProperty({ example: 'res-uuid-1' })
  @IsString()
  @IsNotEmpty()
  bookingId!: string;

  @ApiProperty({ example: 450.0 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: 'PEN' })
  @IsString()
  @IsNotEmpty()
  currency!: string;

  @ApiProperty({ example: 'Pago de reserva hotelera' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiProperty({ example: 'huesped@email.pe' })
  @IsEmail()
  customerEmail!: string;

  @ApiProperty({ example: 'Carlos Rodríguez' })
  @IsString()
  @IsNotEmpty()
  customerName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}

export interface PaymentIntentResponse {
  transactionId: string;
  provider: GatewayProvider;
  status: 'PENDING' | 'PAID' | 'FAILED';
  paymentUrl?: string;
  qrCode?: string;
  rawResponse?: any;
}

export interface PaymentGatewayAdapter {
  provider: GatewayProvider;
  createPaymentIntent(request: PaymentIntentRequest): Promise<PaymentIntentResponse>;
  verifyWebhook(signature: string, payload: any): Promise<boolean>;
  processWebhookEvent(payload: any): Promise<{ bookingId: string; status: 'PAID' | 'FAILED'; transactionId: string }>;
}
