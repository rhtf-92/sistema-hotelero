import { Injectable, BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import {
  MercadoPagoAdapter,
  CulqiAdapter,
  NiubizAdapter,
  GatewayProvider,
  PaymentGatewayAdapter,
  PaymentIntentRequest,
} from './adapters';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { RoomLockService } from '../bookings/room-lock.service';
import { IHotelCurrency, ITenantContext } from '../../core/interfaces';
import { getDefaultCurrencyMeta } from '../currencies/currencies.constants';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly adapters = new Map<GatewayProvider, PaymentGatewayAdapter>();

  constructor(
    private readonly connectionManager: ConnectionManagerService,
    private readonly roomLockService: RoomLockService,
    mpAdapter: MercadoPagoAdapter,
    culqiAdapter: CulqiAdapter,
    niubizAdapter: NiubizAdapter,
  ) {
    this.adapters.set('MERCADO_PAGO', mpAdapter);
    this.adapters.set('CULQI', culqiAdapter);
    this.adapters.set('NIUBIZ', niubizAdapter);
  }

  private assertCurrencyEnabled(currencyCode: string, supportedCurrencies?: string[]) {
    if (!supportedCurrencies || supportedCurrencies.length === 0) {
      return;
    }
    const normalized = currencyCode.trim().toUpperCase();
    const allowed = supportedCurrencies.map((c) => c.trim().toUpperCase());
    if (!allowed.includes(normalized)) {
      throw new BadRequestException(
        `La moneda '${normalized}' no está habilitada para este hotel. Monedas permitidas: [${allowed.join(', ')}]`,
      );
    }
  }

  private computeExchangeRate(
    paymentCurrency: string,
    baseCurrency: string,
    hotelCurrencies?: IHotelCurrency[],
  ): number {
    const from = (paymentCurrency || 'PEN').trim().toUpperCase();
    const to = (baseCurrency || 'PEN').trim().toUpperCase();
    if (from === to) return 1.0;

    if (hotelCurrencies && hotelCurrencies.length > 0) {
      const fromEntry = hotelCurrencies.find((c) => c.code.toUpperCase() === from);
      const toEntry = hotelCurrencies.find((c) => c.code.toUpperCase() === to);
      if (fromEntry && toEntry && fromEntry.exchangeRate > 0 && toEntry.exchangeRate > 0) {
        return Number((fromEntry.exchangeRate / toEntry.exchangeRate).toFixed(6));
      }
    }

    const fromMeta = getDefaultCurrencyMeta(from);
    const toMeta = getDefaultCurrencyMeta(to);
    return Number((fromMeta.exchangeRateToPen / toMeta.exchangeRateToPen).toFixed(6));
  }

  /**
   * Generates a checkout session for Mercado Pago, Culqi, or Niubiz
   */
  async createCheckoutSession(
    tenant: ITenantContext,
    provider: GatewayProvider,
    request: PaymentIntentRequest,
  ) {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new BadRequestException(`Proveedor de pasarela de pago no soportado: ${provider}`);
    }

    const requestedCurrency = (
      request.currency ||
      tenant.defaultCurrency ||
      tenant.currency ||
      'PEN'
    )
      .trim()
      .toUpperCase();

    this.assertCurrencyEnabled(requestedCurrency, tenant.supportedCurrencies);

    this.logger.log(
      `Initiating checkout with ${provider} for hotel ${tenant.hotelCode} (Booking: ${request.bookingId}, Currency: ${requestedCurrency})`,
    );

    return adapter.createPaymentIntent({
      ...request,
      hotelId: tenant.hotelId,
      currency: requestedCurrency,
    });
  }

  /**
   * Reconciles asynchronous webhooks from payment gateways with multi-currency base_amount conversion:
   * 1. Cryptographic signature verification
   * 2. Locates reservation and open folio across tenant database
   * 3. Validates payment currency against hotel supportedCurrencies & computes exchange_rate / base_amount
   * 4. Creates Payment record with multi-currency fields in database
   * 5. Updates Folio payments and balance in base_currency (base_amount)
   * 6. Confirms Reservation & releases atomic room lock in Redis
   */
  async handleWebhook(
    provider: GatewayProvider,
    payload: any,
    signature: string,
    targetHotelId?: string,
  ) {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new BadRequestException(`Unsupported payment gateway provider: ${provider}`);
    }

    // 1. Signature verification
    const isValidSignature = await adapter.verifyWebhook(signature, payload);
    if (!isValidSignature) {
      throw new BadRequestException('Firma criptográfica de webhook inválida');
    }

    // 2. Parse gateway event
    const event = await adapter.processWebhookEvent(payload);
    this.logger.log(`Processing ${provider} webhook for booking [${event.bookingId}] - Status: ${event.status}`);

    if (event.status !== 'PAID') {
      return { success: false, status: event.status, message: 'Pago rechazado o fallido por la pasarela' };
    }

    // 3. Find reservation across active tenant databases registered in Control Plane (ZERO hardcoded hotels)
    let candidateHotels: string[] = [];
    if (targetHotelId || event.hotelId) {
      candidateHotels = [targetHotelId || event.hotelId!];
    } else {
      try {
        const controlPrisma = this.connectionManager.getControlClient?.();
        if (controlPrisma?.hotel?.findMany) {
          const activeHotels = await controlPrisma.hotel.findMany({
            where: { status: 'ACTIVE' },
            select: { id: true },
          });
          candidateHotels = activeHotels.map((h) => h.id);
        }
      } catch {
        candidateHotels = [];
      }
    }

    for (const hotelId of candidateHotels) {
      try {
        const client = await this.connectionManager.getTenantClient(hotelId);
        const reservation = await client.reservation.findFirst({
          where: {
            OR: [
              { id: event.bookingId },
              { code: event.bookingId },
            ],
          },
          include: {
            folios: true,
            reservation_rooms: true,
          },
        });

        if (reservation) {
          const folio = reservation.folios[0];
          if (!folio) {
            throw new NotFoundException(`Folio no encontrado para la reserva ${reservation.id}`);
          }

          // Resolve hotel currency configuration if available
          let tenantContext: ITenantContext | null = null;
          try {
            if (typeof this.connectionManager.resolveTenantContext === 'function') {
              tenantContext = await this.connectionManager.resolveTenantContext(hotelId);
            }
          } catch {
            tenantContext = null;
          }

          const baseCurrency = ((folio as any).currency || reservation.currency || tenantContext?.currency || 'PEN')
            .trim()
            .toUpperCase();
          const paymentCurrency = (event.currency || baseCurrency).trim().toUpperCase();

          this.assertCurrencyEnabled(paymentCurrency, tenantContext?.supportedCurrencies);

          const exchangeRate = this.computeExchangeRate(
            paymentCurrency,
            baseCurrency,
            tenantContext?.currencies,
          );
          const baseAmount = Number((event.amount * exchangeRate).toFixed(2));

          // Idempotency: Prevent duplicate payment recording if gateway retries webhook
          const existingPayment = await client.payment.findFirst({
            where: { gateway_transaction_id: event.transactionId },
          });

          if (existingPayment) {
            this.logger.log(`Idempotent webhook: Transaction [${event.transactionId}] already processed for reservation [${reservation.code}]`);
            return {
              success: true,
              reconciled: true,
              alreadyProcessed: true,
              hotelId,
              bookingId: reservation.id,
              bookingCode: reservation.code,
              folioId: folio.id,
              totalCharges: Number(folio.total_charges),
              totalPayments: Number(folio.total_payments),
              balance: Number(folio.balance),
              paymentId: existingPayment.id,
              transactionId: event.transactionId,
              currency: existingPayment.currency,
              baseCurrency,
              exchangeRate: Number((existingPayment as any).exchange_rate ?? exchangeRate),
              baseAmount: Number((existingPayment as any).base_amount ?? baseAmount),
            };
          }

          // Atomic reconciliation transaction in PostgreSQL (folio updated in base_amount!)
          const reconciliation = await client.$transaction(async (tx) => {
            const payment = await tx.payment.create({
              data: {
                folio_id: folio.id,
                method: 'GATEWAY',
                gateway: provider,
                gateway_transaction_id: event.transactionId,
                amount: event.amount,
                currency: paymentCurrency,
                exchange_rate: exchangeRate,
                base_currency: baseCurrency,
                base_amount: baseAmount,
                status: 'COMPLETED',
                metadata: {
                  provider,
                  webhookPayload: payload,
                  reconciledAt: new Date().toISOString(),
                },
              },
            });

            const newPayments = Number((Number(folio.total_payments) + baseAmount).toFixed(2));
            const newBalance = Math.max(0, Number((Number(folio.total_charges) - newPayments).toFixed(2)));

            const updatedFolio = await tx.folio.update({
              where: { id: folio.id },
              data: {
                total_payments: newPayments,
                balance: newBalance,
              },
            });

            const updatedReservation = await tx.reservation.update({
              where: { id: reservation.id },
              data: { status: 'CONFIRMED' },
            });

            return { payment, folio: updatedFolio, reservation: updatedReservation };
          });

          // 4. Release atomic room lock in Redis
          for (const rr of reservation.reservation_rooms) {
            if (rr.room_id) {
              const checkIn = reservation.check_in_date.toISOString().split('T')[0];
              const checkOut = reservation.check_out_date.toISOString().split('T')[0];
              await this.roomLockService.releaseLock(hotelId, rr.room_id, checkIn, checkOut, 'any');
            }
          }

          this.logger.log(
            `Successfully reconciled payment [${event.transactionId}] (${event.amount} ${paymentCurrency} -> ${baseAmount} ${baseCurrency} @ ${exchangeRate}) for reservation [${reservation.code}]. New balance: ${reconciliation.folio.balance}`,
          );

          return {
            success: true,
            reconciled: true,
            hotelId,
            bookingId: reservation.id,
            bookingCode: reservation.code,
            folioId: folio.id,
            totalCharges: Number(reconciliation.folio.total_charges),
            totalPayments: Number(reconciliation.folio.total_payments),
            balance: Number(reconciliation.folio.balance),
            paymentId: reconciliation.payment.id,
            transactionId: event.transactionId,
            currency: paymentCurrency,
            baseCurrency,
            exchangeRate,
            baseAmount,
          };
        }
      } catch (err: any) {
        if (err instanceof BadRequestException) {
          throw err;
        }
        this.logger.debug(`Could not reconcile booking in hotel [${hotelId}]: ${err.message}`);
      }
    }

    return {
      success: true,
      reconciled: false,
      message: `Reserva [${event.bookingId}] no encontrada en los tenants activos para conciliación automática`,
      event,
    };
  }
}
