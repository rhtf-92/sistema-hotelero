import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { RoomLockService } from './room-lock.service';
import { PricingService } from '../rooms/pricing.service';
import { getDefaultCurrencyMeta } from '../currencies/currencies.constants';
import {
  AddFolioChargeDto,
  CancelBookingDto,
  ConfirmBookingDto,
  CreateBookingDto,
  RecordFolioPaymentDto,
} from './dto';

const CANCELLATION_WAIVE_ROLES = [
  'GERENTE',
  'SUBGERENTE',
  'COMPANY_SUPERADMIN',
  'COMPANY_ADMIN',
  'SUPERADMIN',
  'GLOBAL_ADMIN',
];

export interface CancellationEvaluation {
  reservationId: string;
  reservationCode: string;
  status: string;
  checkInDate: string;
  currency: string;
  reservationTotal: number;
  daysUntilCheckIn: number;
  hasPolicy: boolean;
  policy: any | null;
  isFreeCancellation: boolean;
  appliedPenaltyPercentage: number;
  penaltyAmount: number;
  nonRoomCharges: number;
  totalPaid: number;
  refundDue: number;
  balanceDue: number;
  canWaivePenalty: boolean;
}

export function evaluateCancellationPolicy(
  reservation: any,
  folio: any,
  now: Date = new Date(),
): CancellationEvaluation {
  const checkInDateObj =
    reservation.check_in_date instanceof Date
      ? reservation.check_in_date
      : new Date(reservation.check_in_date);
  const nowDateObj = now instanceof Date ? now : new Date(now);

  const checkInUtc = Date.UTC(
    checkInDateObj.getUTCFullYear(),
    checkInDateObj.getUTCMonth(),
    checkInDateObj.getUTCDate(),
  );
  const nowUtc = Date.UTC(
    nowDateObj.getUTCFullYear(),
    nowDateObj.getUTCMonth(),
    nowDateObj.getUTCDate(),
  );
  const daysUntilCheckIn = Math.round((checkInUtc - nowUtc) / 86400000);

  const rawPolicy = reservation.cancellation_policy || null;
  const policy = rawPolicy
    ? {
        ...rawPolicy,
        penalty_percentage: Number(rawPolicy.penalty_percentage),
        days_before_checkin: Number(rawPolicy.days_before_checkin),
      }
    : null;

  const isFreeCancellation =
    !policy ||
    Number(policy.penalty_percentage) <= 0 ||
    daysUntilCheckIn >= Number(policy.days_before_checkin);

  const appliedPenaltyPercentage = isFreeCancellation
    ? 0
    : Number(policy.penalty_percentage);

  const reservationTotal = Number(reservation.total_amount ?? 0);
  const penaltyAmount = Number(
    ((reservationTotal * appliedPenaltyPercentage) / 100).toFixed(2),
  );

  const totalPaid = Number(folio?.total_payments ?? 0);
  const charges = Array.isArray(folio?.charges) ? folio.charges : [];
  const nonRoomCharges = Number(
    charges
      .filter((c: any) => c.category !== 'ROOM')
      .reduce((sum: number, c: any) => sum + Number(c.total_price ?? 0), 0)
      .toFixed(2),
  );

  const effectiveTotalAfterCancel = Number(
    (nonRoomCharges + penaltyAmount).toFixed(2),
  );
  const refundDue = Number(
    Math.max(0, totalPaid - effectiveTotalAfterCancel).toFixed(2),
  );
  const balanceDue = Number(
    Math.max(0, effectiveTotalAfterCancel - totalPaid).toFixed(2),
  );

  return {
    reservationId: reservation.id,
    reservationCode: reservation.code,
    status: reservation.status,
    checkInDate: checkInDateObj.toISOString().split('T')[0],
    currency: reservation.currency || folio?.currency || 'PEN',
    reservationTotal,
    daysUntilCheckIn,
    hasPolicy: Boolean(policy),
    policy,
    isFreeCancellation,
    appliedPenaltyPercentage,
    penaltyAmount,
    nonRoomCharges,
    totalPaid,
    refundDue,
    balanceDue,
    canWaivePenalty: !isFreeCancellation && penaltyAmount > 0,
  };
}

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly connectionManager: ConnectionManagerService,
    private readonly roomLockService: RoomLockService,
    private readonly pricingService: PricingService,
  ) {}

  private resolveExchangeRate(
    tenant: ITenantContext,
    paymentCurrency: string,
    baseCurrency: string,
    overrideRate?: number,
  ): number {
    if (paymentCurrency === baseCurrency) {
      return 1.0;
    }
    if (overrideRate && Number(overrideRate) > 0) {
      return Number(Number(overrideRate).toFixed(6));
    }
    if (tenant.currencies && tenant.currencies.length > 0) {
      const fromEntry = tenant.currencies.find((c) => c.code.toUpperCase() === paymentCurrency);
      const toEntry = tenant.currencies.find((c) => c.code.toUpperCase() === baseCurrency);
      if (fromEntry && toEntry && fromEntry.exchangeRate > 0 && toEntry.exchangeRate > 0) {
        return Number((fromEntry.exchangeRate / toEntry.exchangeRate).toFixed(6));
      }
    }
    const fromMeta = getDefaultCurrencyMeta(paymentCurrency);
    const toMeta = getDefaultCurrencyMeta(baseCurrency);
    return Number((fromMeta.exchangeRateToPen / toMeta.exchangeRateToPen).toFixed(6));
  }

  private formatGuestFullName(guest: any): string {
    if (!guest) return '';
    const companyName = String(guest.company_name || '').trim();
    if (guest.document_type === 'RUC' && companyName) {
      return companyName;
    }
    const firstName = String(guest.first_name || '').trim();
    const lastName = String(guest.last_name || '').trim();
    if (!lastName || lastName === '-' || lastName.toLowerCase() === firstName.toLowerCase()) {
      return firstName;
    }
    return `${firstName} ${lastName}`.trim();
  }

  /**
   * Lists guests for the hotel with optional search query and reservation counts
   */
  async getGuests(tenant: ITenantContext, search?: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const term = (search || '').trim();

    const where: any = term
      ? {
          OR: [
            { document_number: { contains: term, mode: 'insensitive' } },
            { first_name: { contains: term, mode: 'insensitive' } },
            { last_name: { contains: term, mode: 'insensitive' } },
            { paternal_last_name: { contains: term, mode: 'insensitive' } },
            { maternal_last_name: { contains: term, mode: 'insensitive' } },
            { company_name: { contains: term, mode: 'insensitive' } },
            { trade_name: { contains: term, mode: 'insensitive' } },
            { email: { contains: term, mode: 'insensitive' } },
            { phone: { contains: term, mode: 'insensitive' } },
          ],
        }
      : {};

    const rows = await client.guest.findMany({
      where,
      include: { _count: { select: { reservations: true } } },
      orderBy: { created_at: 'desc' },
      take: 100,
    });

    return rows.map((g: any) => {
      const reservationsCount = Number(g._count?.reservations ?? 0);
      return {
        id: g.id,
        document_type: g.document_type,
        documentType: g.document_type,
        document_number: g.document_number,
        documentNumber: g.document_number,
        first_name: g.first_name,
        firstName: g.first_name,
        last_name: g.last_name,
        lastName: g.last_name,
        paternal_last_name: g.paternal_last_name ?? null,
        paternalLastName: g.paternal_last_name ?? null,
        maternal_last_name: g.maternal_last_name ?? null,
        maternalLastName: g.maternal_last_name ?? null,
        company_name: g.company_name ?? null,
        companyName: g.company_name ?? null,
        trade_name: g.trade_name ?? null,
        tradeName: g.trade_name ?? null,
        address: g.address ?? null,
        fullName: this.formatGuestFullName(g),
        email: g.email ?? null,
        phone: g.phone ?? null,
        nationality: g.nationality ?? 'PER',
        is_foreign: Boolean(g.is_foreign),
        isForeigner: Boolean(g.is_foreign),
        igv_exemption_status: Boolean(g.igv_exemption_status),
        is_foreign_exempt: Boolean(g.igv_exemption_status),
        reservationsCount,
        _count: { reservations: reservationsCount },
        createdAt: g.created_at instanceof Date ? g.created_at.toISOString() : g.created_at,
      };
    });
  }

  /**
   * Returns a complete Folio detail (reservation, guest, room, charges, payments, sunat_documents)
   */
  async getFolioById(tenant: ITenantContext, folioId: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const folio = await client.folio.findUnique({
      where: { id: folioId },
      include: {
        reservation: {
          include: {
            guest: true,
            reservation_rooms: {
              include: {
                room: { include: { room_type: true } },
                room_type: true,
              },
            },
          },
        },
        charges: { orderBy: { created_at: 'asc' } },
        payments: { orderBy: { created_at: 'desc' } },
        sunat_documents: {
          include: { items: true },
          orderBy: { created_at: 'desc' },
        },
      },
    });

    if (!folio) {
      throw new NotFoundException(`Folio [${folioId}] no encontrado en esta sede`);
    }

    const firstResRoom = folio.reservation?.reservation_rooms?.[0] ?? null;
    const room = firstResRoom?.room ?? null;
    const rawGuest = folio.reservation?.guest ?? null;
    const guestName = this.formatGuestFullName(rawGuest);
    const guest = rawGuest
      ? {
          ...rawGuest,
          fullName: guestName,
        }
      : null;

    return {
      id: folio.id,
      reservation_id: folio.reservation_id,
      reservationId: folio.reservation_id,
      status: folio.status,
      currency: folio.currency,
      balance: Number(folio.balance),
      total_charges: Number(folio.total_charges),
      totalCharges: Number(folio.total_charges),
      total_payments: Number(folio.total_payments),
      totalPayments: Number(folio.total_payments),
      opened_at: folio.opened_at,
      closed_at: folio.closed_at,
      reservation: folio.reservation,
      guest,
      guestName,
      room,
      charges: (folio.charges || []).map((c: any) => ({
        ...c,
        quantity: Number(c.quantity),
        unit_price: Number(c.unit_price),
        unitPrice: Number(c.unit_price),
        total_price: Number(c.total_price),
        totalPrice: Number(c.total_price),
        igv_amount: Number(c.igv_amount),
        igvAmount: Number(c.igv_amount),
      })),
      payments: (folio.payments || []).map((p: any) => ({
        ...p,
        amount: Number(p.amount),
        exchange_rate: Number(p.exchange_rate ?? 1),
        base_amount: Number(p.base_amount ?? p.amount),
        reference:
          (p.metadata as any)?.reference ||
          p.gateway_transaction_id ||
          null,
      })),
      sunat_documents: folio.sunat_documents || [],
    };
  }

  /**
   * Records a payment against a Folio, atomically recalculating total_payments and balance
   */
  async recordFolioPayment(
    tenant: ITenantContext,
    folioId: string,
    dto: RecordFolioPaymentDto,
    userId?: string,
  ) {
    const paymentAmount = Number(dto.amount);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      throw new BadRequestException('El monto del pago debe ser mayor a 0');
    }

    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const folio = await client.folio.findUnique({
      where: { id: folioId },
      include: { reservation: true },
    });

    if (!folio) {
      throw new NotFoundException(`Folio [${folioId}] no encontrado`);
    }
    if (folio.status === 'CLOSED') {
      throw new BadRequestException('El folio ya se encuentra CERRADO.');
    }

    const baseCurrency = (
      folio.currency ||
      folio.reservation?.currency ||
      tenant.defaultCurrency ||
      tenant.currency ||
      'PEN'
    )
      .trim()
      .toUpperCase();
    const paymentCurrency = (dto.currency || baseCurrency).trim().toUpperCase();

    if (tenant.supportedCurrencies && tenant.supportedCurrencies.length > 0) {
      const allowed = tenant.supportedCurrencies.map((c) => c.trim().toUpperCase());
      if (!allowed.includes(paymentCurrency)) {
        throw new BadRequestException(
          `La moneda '${paymentCurrency}' no está habilitada para este hotel. Monedas permitidas: [${allowed.join(', ')}]`,
        );
      }
    }

    const exchangeRate = this.resolveExchangeRate(
      tenant,
      paymentCurrency,
      baseCurrency,
      dto.exchangeRate,
    );
    const baseAmount = Number((paymentAmount * exchangeRate).toFixed(2));
    const cleanRef = dto.reference?.trim() || null;

    return client.$transaction(async (tx: any) => {
      const payment = await tx.payment.create({
        data: {
          folio_id: folio.id,
          method: dto.method,
          gateway: dto.method === 'GATEWAY' ? 'MERCADO_PAGO' : 'NONE',
          gateway_transaction_id: cleanRef,
          amount: paymentAmount,
          currency: paymentCurrency,
          exchange_rate: exchangeRate,
          base_currency: baseCurrency,
          base_amount: baseAmount,
          status: 'COMPLETED',
          metadata: {
            recordedAt: new Date().toISOString(),
            recordedBy: userId || null,
            reference: cleanRef,
            ...(dto.cashRegisterId ? { cashRegisterId: dto.cashRegisterId } : {}),
            paymentCurrency,
            baseCurrency,
            exchangeRate,
            baseAmount,
          },
        },
      });

      const nextTotalPayments = Number((Number(folio.total_payments) + baseAmount).toFixed(2));
      const totalCharges = Number(folio.total_charges);
      const nextBalance = Math.max(0, Number((totalCharges - nextTotalPayments).toFixed(2)));

      const updatedFolio = await tx.folio.update({
        where: { id: folio.id },
        data: {
          total_payments: nextTotalPayments,
          balance: nextBalance,
        },
      });

      return {
        payment: {
          ...payment,
          amount: Number(payment.amount),
          base_amount: Number(payment.base_amount ?? baseAmount),
          reference: cleanRef,
        },
        folio: {
          ...updatedFolio,
          total_charges: Number(updatedFolio.total_charges),
          total_payments: Number(updatedFolio.total_payments),
          balance: Number(updatedFolio.balance),
        },
      };
    });
  }

  /**
   * Creates a new booking supporting both flat payloads and nested `guest` payloads from Front Desk / Gantt:
   * 1. Foreigner 18% IGV exemption check (RF-01.3: Foreigners with Passport/CE < 60 days are EXONERADO_20)
   * 2. Resolves physical room explicitly (roomId) or auto-selects an available room of roomTypeId
   * 3. Atomic room anti-overbooking lock in Redis (15-min TTL)
   * 4. Atomic Prisma transaction: Guest upsert -> Reservation -> ReservationRoom -> Open Folio -> Initial Room Charge
   */
  async createBooking(tenant: ITenantContext, dto: CreateBookingDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const rawFirstName = (dto.guest?.firstName ?? dto.firstName ?? '').trim();
    const rawLastName = (dto.guest?.lastName ?? dto.lastName ?? '').trim();
    const rawPaternal = (dto.guest?.paternalLastName ?? dto.paternalLastName ?? '').trim();
    const rawMaternal = (dto.guest?.maternalLastName ?? dto.maternalLastName ?? '').trim();
    const rawCompanyName = (dto.guest?.companyName ?? dto.companyName ?? '').trim();
    const rawTradeName = (dto.guest?.tradeName ?? dto.tradeName ?? '').trim();
    const address = (dto.guest?.address ?? dto.address ?? '').trim() || null;
    const documentType = (dto.guest?.documentType ?? dto.documentType) as
      | 'DNI'
      | 'RUC'
      | 'PASSPORT'
      | 'CE'
      | undefined;
    const documentNumber = (dto.guest?.documentNumber ?? dto.documentNumber ?? '').trim();
    const email = (dto.guest?.email ?? dto.email ?? '').trim() || null;
    const phone = (dto.guest?.phone ?? dto.phone ?? '').trim() || null;
    const nationality = (dto.guest?.nationality ?? dto.nationality ?? '').trim() || undefined;
    const rawForeignFlag = Boolean(
      dto.guest?.isForeignExempt ??
        dto.guest?.isForeigner ??
        dto.isForeignExempt ??
        dto.isForeigner,
    );

    let firstName = rawFirstName;
    let lastName = rawLastName;
    let paternalLastName: string | null = rawPaternal || null;
    let maternalLastName: string | null = rawMaternal || null;
    let companyName: string | null = rawCompanyName || null;
    const tradeName: string | null = rawTradeName || null;

    if (documentType === 'RUC') {
      companyName = rawCompanyName || rawFirstName || null;
      firstName = companyName || rawFirstName;
      const normalizedFirst = firstName.toLowerCase();
      const distinctLastName = [rawLastName, rawTradeName].find(
        (val) => Boolean(val) && val !== '-' && val.toLowerCase() !== normalizedFirst,
      );
      lastName = distinctLastName || '';
    } else {
      const composedLastName =
        [rawPaternal, rawMaternal].filter(Boolean).join(' ').trim() || rawLastName;
      lastName = composedLastName;
      if (!paternalLastName && !maternalLastName && rawLastName) {
        const parts = rawLastName.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
          paternalLastName = parts[0];
          maternalLastName = parts.slice(1).join(' ');
        } else if (parts.length === 1) {
          paternalLastName = parts[0];
        }
      }
    }

    if (!firstName || (!lastName && !companyName) || !documentType || !documentNumber) {
      throw new BadRequestException(
        'Datos obligatorios del huésped incompletos (nombre, apellido o empresa, tipo y número de documento)',
      );
    }

    const startDate = new Date(dto.checkInDate);
    const endDate = new Date(dto.checkOutDate);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      throw new BadRequestException('Formato de fecha inválido para checkInDate o checkOutDate');
    }
    if (startDate >= endDate) {
      throw new BadRequestException('La fecha de Check-out debe ser posterior a la fecha de Check-in');
    }

    const totalNights = Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)),
    );

    // 1. Foreigner / explicit tax mode exemption rule
    const isForeigner = Boolean(
      rawForeignFlag || documentType === 'PASSPORT' || documentType === 'CE',
    );
    const isIgvExempt =
      dto.taxMode === 'EXEMPT'
        ? true
        : dto.taxMode === 'GRAVADA'
          ? false
          : dto.isIgvExempt !== undefined
            ? Boolean(dto.isIgvExempt)
            : Boolean(isForeigner && totalNights < 60);

    const now = new Date();
    const todayUtcEnd = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999),
    );

    // 2. Resolve physical room (explicit roomId OR auto-pick an available room of roomTypeId)
    let room: any = null;
    if (dto.roomId && dto.roomId.trim()) {
      room = await client.room.findUnique({
        where: { id: dto.roomId.trim() },
        include: { room_type: true },
      });
      if (!room) {
        throw new NotFoundException(`Habitación [${dto.roomId}] no encontrada en la propiedad`);
      }

      if (room.is_active === false || room.status === 'MAINTENANCE') {
        throw new ConflictException(
          `La habitación ${room.room_number} no está disponible para reservas (inactiva o en mantenimiento)`,
        );
      }
      if (startDate <= todayUtcEnd && room.is_occupied) {
        throw new ConflictException(
          `La habitación ${room.room_number} se encuentra actualmente ocupada`,
        );
      }

      const overlapping = await client.reservationRoom.findFirst({
        where: {
          room_id: room.id,
          reservation: {
            status: { in: ['CONFIRMED', 'CHECKED_IN', 'PENDING'] },
            check_in_date: { lt: endDate },
            check_out_date: { gt: startDate },
          },
        },
        include: { reservation: true },
      });

      if (overlapping) {
        throw new ConflictException(
          `La habitación ${room.room_number} ya se encuentra reservada para las fechas seleccionadas`,
        );
      }
    } else if (dto.roomTypeId && dto.roomTypeId.trim()) {
      const candidateRooms: any[] = await client.room.findMany({
        where: {
          room_type_id: dto.roomTypeId.trim(),
          is_active: true,
          status: { not: 'MAINTENANCE' },
        },
        include: { room_type: true },
        orderBy: [{ floor: 'asc' }, { room_number: 'asc' }],
      });

      if (candidateRooms.length === 0) {
        throw new BadRequestException(
          'No existen habitaciones físicas activas para la categoría seleccionada. Regístrelas primero en Habitaciones & Tarifas.',
        );
      }

      for (const candidate of candidateRooms) {
        const overlapping = await client.reservationRoom.findFirst({
          where: {
            room_id: candidate.id,
            reservation: {
              status: { in: ['CONFIRMED', 'CHECKED_IN', 'PENDING'] },
              check_in_date: { lt: endDate },
              check_out_date: { gt: startDate },
            },
          },
        });
        if (!overlapping) {
          room = candidate;
          break;
        }
      }

      if (!room) {
        throw new ConflictException(
          'No hay habitaciones disponibles en esta categoría para las fechas seleccionadas',
        );
      }
    } else {
      throw new BadRequestException('Debe especificar roomId o roomTypeId para crear la reserva');
    }

    // 3. Atomic Redis lock
    const lockToken = dto.lockToken || `lock-${crypto.randomUUID()}`;
    await this.roomLockService.acquireLock(
      tenant.hotelId,
      room.id,
      dto.checkInDate,
      dto.checkOutDate,
      lockToken,
    );

    // 4. Dynamic rate calculation
    const quote = await this.pricingService.calculateQuote(tenant, {
      roomTypeId: room.room_type_id,
      checkInDate: dto.checkInDate,
      checkOutDate: dto.checkOutDate,
      adultCount: dto.adultCount,
      isForeigner,
      isIgvExempt,
      taxMode: isIgvExempt ? 'EXEMPT' : 'GRAVADA',
    });

    const cleanHotelCode = (tenant.hotelCode || 'HOTEL').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const uniqueNumber = Math.floor(1000 + Math.random() * 9000);
    const bookingCode = `RES-${new Date().getFullYear()}-${cleanHotelCode}-${uniqueNumber}`;
    const reservationSource = dto.source || 'DIRECT';
    const initialStatus = dto.status || 'CONFIRMED';

    // 5. Atomic database transaction
    const result = await client.$transaction(async (tx: any) => {
      const guest = await tx.guest.upsert({
        where: {
          document_type_document_number: {
            document_type: documentType,
            document_number: documentNumber,
          },
        },
        create: {
          document_type: documentType,
          document_number: documentNumber,
          first_name: firstName,
          last_name: lastName,
          paternal_last_name: paternalLastName,
          maternal_last_name: maternalLastName,
          company_name: companyName,
          trade_name: tradeName,
          address,
          email,
          phone,
          nationality: nationality || (isForeigner ? 'EXT' : 'PER'),
          is_foreign: isForeigner,
          igv_exemption_status: isIgvExempt,
        },
        update: {
          first_name: firstName,
          last_name: lastName,
          ...(paternalLastName !== null ? { paternal_last_name: paternalLastName } : {}),
          ...(maternalLastName !== null ? { maternal_last_name: maternalLastName } : {}),
          ...(companyName !== null ? { company_name: companyName } : {}),
          ...(tradeName !== null ? { trade_name: tradeName } : {}),
          ...(address !== null ? { address } : {}),
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
          ...(nationality ? { nationality } : {}),
          is_foreign: isForeigner,
          igv_exemption_status: isIgvExempt,
        },
      });

      const reservation = await tx.reservation.create({
        data: {
          code: bookingCode,
          guest_id: guest.id,
          check_in_date: startDate,
          check_out_date: endDate,
          status: initialStatus,
          adult_count: dto.adultCount || 1,
          child_count: dto.childCount || 0,
          total_amount: quote.totalAmount,
          currency: quote.currency,
          igv_amount: quote.igvAmount,
          is_igv_exempt: isIgvExempt,
          source: reservationSource,
          ...(dto.cancellationPolicyId ? { cancellation_policy_id: dto.cancellationPolicyId } : {}),
        },
      });

      const guestDisplayName =
        documentType === 'RUC'
          ? companyName || firstName
          : [firstName, lastName].filter(Boolean).join(' ');

      const reservationRoom = await tx.reservationRoom.create({
        data: {
          reservation_id: reservation.id,
          room_id: room.id,
          room_type_id: room.room_type_id,
          nightly_rate: Number((quote.totalAmount / totalNights).toFixed(2)),
          guest_names: [guestDisplayName],
        },
      });

      const folio = await tx.folio.create({
        data: {
          reservation_id: reservation.id,
          status: 'OPEN',
          currency: quote.currency,
          balance: quote.totalAmount,
          total_charges: quote.totalAmount,
          total_payments: 0.0,
        },
      });

      // Note: quote.subtotal is base net, quote.totalAmount includes IGV when gravado
      await tx.folioCharge.create({
        data: {
          folio_id: folio.id,
          category: 'ROOM',
          description: `Alojamiento: Hab. ${room.room_number} (${room.room_type.name}) - ${totalNights} noche(s)`,
          quantity: totalNights,
          unit_price: Number((quote.totalAmount / totalNights).toFixed(2)),
          total_price: quote.totalAmount,
          igv_amount: quote.igvAmount,
          currency: quote.currency,
          exchange_rate: 1.0,
          base_amount: quote.totalAmount,
          is_exempt: isIgvExempt,
        },
      });

      return {
        reservation,
        guest,
        reservationRoom,
        folio,
      };
    });

    this.logger.log(`Created reservation [${bookingCode}] for ${this.formatGuestFullName(result.guest)} (${tenant.hotelCode})`);

    return {
      id: result.reservation.id,
      code: result.reservation.code,
      status: result.reservation.status,
      hotelId: tenant.hotelId,
      hotelCode: tenant.hotelCode,
      roomId: room.id,
      roomNumber: room.room_number,
      guest: {
        id: result.guest.id,
        fullName: this.formatGuestFullName(result.guest),
        firstName: result.guest.first_name,
        lastName: result.guest.last_name,
        paternalLastName: result.guest.paternal_last_name ?? null,
        maternalLastName: result.guest.maternal_last_name ?? null,
        companyName: result.guest.company_name ?? null,
        tradeName: result.guest.trade_name ?? null,
        address: result.guest.address ?? null,
        documentType: result.guest.document_type,
        documentNumber: result.guest.document_number,
        isForeigner: result.guest.is_foreign,
        isIgvExempt: result.guest.igv_exemption_status,
      },
      checkInDate: dto.checkInDate,
      checkOutDate: dto.checkOutDate,
      totalNights,
      subtotal: quote.subtotal,
      igvAmount: quote.igvAmount,
      totalAmount: quote.totalAmount,
      currency: quote.currency,
      isIgvExempt,
      folioId: result.folio.id,
      lockToken,
    };
  }

  /**
   * Confirms reservation (with optional immediate payment recording in Folio)
   */
  async confirmBooking(tenant: ITenantContext, bookingId: string, paymentDto?: ConfirmBookingDto) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservation = await client.reservation.findUnique({
      where: { id: bookingId },
      include: { folios: true },
    });
    if (!reservation) {
      throw new NotFoundException(`Reserva [${bookingId}] no encontrada`);
    }

    const folio = reservation.folios[0];

    // Status-only confirmation (e.g. Front Desk / Gantt "Confirmar" button with empty body)
    if (!paymentDto || !paymentDto.amount || Number(paymentDto.amount) <= 0) {
      const updatedReservation = await client.reservation.update({
        where: { id: reservation.id },
        data: { status: 'CONFIRMED' },
      });
      return {
        reservation: updatedReservation,
        folio: folio ?? null,
        payment: null,
      };
    }

    if (!folio) {
      throw new NotFoundException(`Folio no encontrado para la reserva [${bookingId}]`);
    }

    const baseCurrency = ((folio as any).currency || reservation.currency || tenant.currency || 'PEN')
      .trim()
      .toUpperCase();
    const paymentCurrency = (paymentDto.currency || baseCurrency).trim().toUpperCase();

    if (tenant.supportedCurrencies && tenant.supportedCurrencies.length > 0) {
      const allowed = tenant.supportedCurrencies.map((c) => c.trim().toUpperCase());
      if (!allowed.includes(paymentCurrency)) {
        throw new BadRequestException(
          `La moneda '${paymentCurrency}' no está habilitada para este hotel. Monedas permitidas: [${allowed.join(', ')}]`,
        );
      }
    }

    const exchangeRate = this.resolveExchangeRate(
      tenant,
      paymentCurrency,
      baseCurrency,
      paymentDto.exchangeRate,
    );
    const paymentAmount = Number(paymentDto.amount);
    const baseAmount = Number((paymentAmount * exchangeRate).toFixed(2));
    const method = paymentDto.paymentMethod || 'CASH';

    return client.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          folio_id: folio.id,
          method,
          gateway: paymentDto.gateway || 'NONE',
          gateway_transaction_id: paymentDto.transactionId || null,
          amount: paymentAmount,
          currency: paymentCurrency,
          exchange_rate: exchangeRate,
          base_currency: baseCurrency,
          base_amount: baseAmount,
          status: 'COMPLETED',
          metadata: {
            confirmedAt: new Date().toISOString(),
            paymentCurrency,
            baseCurrency,
            exchangeRate,
            baseAmount,
          },
        },
      });

      const currentPayments = Number((Number(folio.total_payments) + baseAmount).toFixed(2));
      const currentCharges = Number(folio.total_charges);
      const newBalance = Math.max(0, Number((currentCharges - currentPayments).toFixed(2)));

      const updatedFolio = await tx.folio.update({
        where: { id: folio.id },
        data: {
          total_payments: currentPayments,
          balance: newBalance,
        },
      });

      const updatedReservation = await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: 'CONFIRMED' },
      });

      return {
        reservation: updatedReservation,
        folio: updatedFolio,
        payment,
      };
    });
  }

  /**
   * Pure policy evaluation wrapper
   */
  evaluateCancellationPolicy(reservation: any, folio: any, now: Date = new Date()) {
    return evaluateCancellationPolicy(reservation, folio, now);
  }

  /**
   * Previews cancellation policy evaluation, penalty, and folio refund/balance impact
   */
  async getCancellationPreview(tenant: ITenantContext, bookingId: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservation = await client.reservation.findUnique({
      where: { id: bookingId },
      include: {
        cancellation_policy: true,
        folios: {
          include: {
            charges: true,
          },
        },
      },
    });
    if (!reservation) {
      throw new NotFoundException(`Reserva [${bookingId}] no encontrada`);
    }

    const folio = reservation.folios?.[0] ?? null;
    return evaluateCancellationPolicy(reservation, folio);
  }

  /**
   * Cancels booking, evaluates cancellation policy, adjusts open folio, and releases atomic room lock
   */
  async cancelBooking(
    tenant: ITenantContext,
    bookingId: string,
    cancelDto?: CancelBookingDto,
    actor?: IUserPayload,
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservation = await client.reservation.findUnique({
      where: { id: bookingId },
      include: {
        reservation_rooms: true,
        cancellation_policy: true,
        folios: {
          include: {
            charges: true,
            sunat_documents: true,
          },
        },
      },
    });
    if (!reservation) {
      throw new NotFoundException(`Reserva [${bookingId}] no encontrada`);
    }

    if (reservation.status === 'CANCELLED' || reservation.status === 'CHECKED_OUT') {
      throw new BadRequestException(
        `No se puede cancelar la reserva [${reservation.code}] en estado '${reservation.status}'.`,
      );
    }

    if (
      cancelDto?.waivePenalty === true &&
      actor?.role &&
      !CANCELLATION_WAIVE_ROLES.includes(String(actor.role).toUpperCase())
    ) {
      throw new ForbiddenException(
        'Solo la Gerencia puede exonerar penalidades de cancelación.',
      );
    }

    const folio = reservation.folios?.[0] ?? null;
    const preview = evaluateCancellationPolicy(reservation, folio);
    const applyPolicy = cancelDto?.applyPolicy !== false;
    const waived = Boolean(
      cancelDto?.waivePenalty === true && applyPolicy && preview.canWaivePenalty,
    );

    const finalPenaltyAmount =
      waived || !applyPolicy ? 0 : preview.penaltyAmount;
    const finalPenaltyPercentage =
      waived || !applyPolicy ? 0 : preview.appliedPenaltyPercentage;

    const effectiveFinalCharges = Number(
      (preview.nonRoomCharges + finalPenaltyAmount).toFixed(2),
    );
    const refundDue = Number(
      Math.max(0, preview.totalPaid - effectiveFinalCharges).toFixed(2),
    );
    const balanceDue = Number(
      Math.max(0, effectiveFinalCharges - preview.totalPaid).toFixed(2),
    );

    for (const rr of reservation.reservation_rooms || []) {
      if (rr.room_id) {
        await this.roomLockService.releaseLock(
          tenant.hotelId,
          rr.room_id,
          reservation.check_in_date.toISOString().split('T')[0],
          reservation.check_out_date.toISOString().split('T')[0],
          'any',
        );
      }
    }

    const updated = await client.reservation.update({
      where: { id: bookingId },
      data: { status: 'CANCELLED' },
    });

    const hasAcceptedSunat = Boolean(
      folio?.sunat_documents?.some((d: any) => d.cdr_status === 'ACCEPTED'),
    );

    if (folio && folio.status === 'OPEN' && !hasAcceptedSunat) {
      const charges = Array.isArray(folio.charges) ? folio.charges : [];
      const roomChargesTotal = Number(
        charges
          .filter((c: any) => c.category === 'ROOM')
          .reduce((sum: number, c: any) => sum + Number(c.total_price ?? 0), 0)
          .toFixed(2),
      );

      if (roomChargesTotal > 0 && client.folioCharge?.create) {
        await client.folioCharge.create({
          data: {
            folio_id: folio.id,
            category: 'OTHER',
            description: 'Anulación de alojamiento por cancelación de reserva',
            quantity: 1,
            unit_price: -roomChargesTotal,
            total_price: -roomChargesTotal,
            currency: folio.currency || reservation.currency || 'PEN',
            exchange_rate: 1.0,
            base_amount: -roomChargesTotal,
            is_exempt: Boolean(reservation.is_igv_exempt),
          },
        });
      }

      if (finalPenaltyAmount > 0 && client.folioCharge?.create) {
        const policyName = preview.policy?.name || 'Política de cancelación';
        await client.folioCharge.create({
          data: {
            folio_id: folio.id,
            category: 'OTHER',
            description: `Penalidad por cancelación (${policyName} - ${finalPenaltyPercentage}%)`,
            quantity: 1,
            unit_price: finalPenaltyAmount,
            total_price: finalPenaltyAmount,
            currency: folio.currency || reservation.currency || 'PEN',
            exchange_rate: 1.0,
            base_amount: finalPenaltyAmount,
            is_exempt: Boolean(reservation.is_igv_exempt),
          },
        });
      }

      if (client.folio?.update) {
        const nextBalance = Number(
          Math.max(0, effectiveFinalCharges - preview.totalPaid).toFixed(2),
        );
        const nextStatus = nextBalance <= 0.01 ? 'CLOSED' : 'OPEN';
        await client.folio.update({
          where: { id: folio.id },
          data: {
            total_charges: effectiveFinalCharges,
            balance: nextBalance,
            status: nextStatus,
            ...(nextStatus === 'CLOSED' ? { closed_at: new Date() } : {}),
          },
        });
      }
    }

    const reason = cancelDto?.reason || 'Cancelada por recepción';
    this.logger.log(`Cancelled reservation [${reservation.code}]: ${reason}`);

    return {
      ...updated,
      cancellationSummary: {
        ...preview,
        waived,
        finalPenaltyPercentage,
        finalPenaltyAmount,
        refundDue,
        balanceDue,
        reason,
      },
    };
  }

  /**
   * Real-time Front Desk Gantt occupancy matrix ({ rooms, bookings })
   */
  async getGanttData(tenant: ITenantContext, startDateStr: string, endDateStr: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const startRange = new Date(startDateStr);
    const endRange = new Date(endDateStr);

    const [rooms, reservationRooms] = await Promise.all([
      client.room.findMany({
        include: { room_type: true },
        orderBy: [{ floor: 'asc' }, { room_number: 'asc' }],
      }),
      client.reservationRoom.findMany({
        where: {
          reservation: {
            status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'] },
            check_in_date: { lte: endRange },
            check_out_date: { gte: startRange },
          },
        },
        include: {
          room: true,
          reservation: {
            include: {
              guest: true,
              folios: true,
            },
          },
        },
      }),
    ]);

    const roomNumberById = new Map<string, string>();
    for (const r of rooms) {
      roomNumberById.set(r.id, r.room_number);
    }

    const bookings = reservationRooms.map((rr: any) => {
      const res = rr.reservation;
      const folio = Array.isArray(res.folios) && res.folios.length > 0 ? res.folios[0] : null;
      const checkInIso = res.check_in_date.toISOString().split('T')[0];
      const checkOutIso = res.check_out_date.toISOString().split('T')[0];
      const roomNumber = rr.room?.room_number || (rr.room_id ? roomNumberById.get(rr.room_id) : null) || 'Sin asignar';

      return {
        id: res.id,
        reservationId: res.id,
        code: res.code,
        room_id: rr.room_id,
        roomId: rr.room_id,
        roomNumber,
        guest: res.guest
          ? {
              ...res.guest,
              fullName: this.formatGuestFullName(res.guest),
            }
          : null,
        guestName: this.formatGuestFullName(res.guest),
        docNumber: res.guest.document_number,
        checkIn: checkInIso,
        checkInDate: checkInIso,
        check_in_date: checkInIso,
        checkOut: checkOutIso,
        checkOutDate: checkOutIso,
        check_out_date: checkOutIso,
        status: res.status,
        totalAmount: Number(res.total_amount ?? 0),
        total_amount: Number(res.total_amount ?? 0),
        folioId: folio?.id ?? null,
        balance: Number(folio?.balance ?? 0),
      };
    });

    const ganttRooms = rooms.map((r) => {
      const roomBookings = bookings.filter((b) => b.room_id === r.id);
      const assignedStays = roomBookings.map((b) => ({
        reservationId: b.reservationId,
        code: b.code,
        guestName: b.guestName,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        status: b.status,
        folioId: b.folioId,
        balance: b.balance,
      }));

      return {
        id: r.id,
        roomId: r.id,
        number: r.room_number,
        roomNumber: r.room_number,
        room_number: r.room_number,
        floor: r.floor,
        type: r.room_type.name,
        roomType: r.room_type.name,
        room_type_id: r.room_type_id,
        room_type: r.room_type,
        status: r.status,
        isOccupied: r.is_occupied,
        stays: assignedStays,
        bookings: roomBookings,
      };
    });

    return {
      hotelId: tenant.hotelId,
      hotelName: tenant.hotelName,
      startDate: startDateStr,
      endDate: endDateStr,
      rooms: ganttRooms,
      bookings,
    };
  }

  /**
   * Check-in guest: marks reservation CHECKED_IN and physical room occupied
   */
  async checkIn(tenant: ITenantContext, reservationId: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservation = await client.reservation.findUnique({
      where: { id: reservationId },
      include: { reservation_rooms: true },
    });
    if (!reservation) {
      throw new NotFoundException(`Reserva [${reservationId}] no encontrada`);
    }

    if (reservation.status !== 'CONFIRMED' && reservation.status !== 'PENDING') {
      throw new BadRequestException(`No se puede realizar check-in: Reserva en estado '${reservation.status}'`);
    }

    return client.$transaction(async (tx) => {
      const updatedReservation = await tx.reservation.update({
        where: { id: reservationId },
        data: { status: 'CHECKED_IN' },
      });

      for (const rr of reservation.reservation_rooms) {
        if (rr.room_id) {
          await tx.room.update({
            where: { id: rr.room_id },
            data: { is_occupied: true },
          });
          await tx.reservationRoom.update({
            where: { id: rr.id },
            data: { checked_in_at: new Date() },
          });
        }
      }

      return updatedReservation;
    });
  }

  /**
   * Check-out guest: enforces zero folio balance, marks CHECKED_OUT, closes folio, sets room DIRTY
   */
  async checkOut(tenant: ITenantContext, reservationId: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservation = await client.reservation.findUnique({
      where: { id: reservationId },
      include: {
        folios: true,
        reservation_rooms: true,
      },
    });
    if (!reservation) {
      throw new NotFoundException(`Reserva [${reservationId}] no encontrada`);
    }

    const folio = reservation.folios[0];
    if (!folio) {
      throw new NotFoundException(`Folio no encontrado para la reserva [${reservationId}]`);
    }

    const currentBalance = Number(folio.balance);
    if (currentBalance > 0.01) {
      throw new BadRequestException(
        `Imposible realizar Check-out: El huésped tiene un saldo pendiente de ${reservation.currency} ${currentBalance.toFixed(2)}. Por favor cobre la cuenta antes de cerrar.`,
      );
    }

    return client.$transaction(async (tx) => {
      const updatedReservation = await tx.reservation.update({
        where: { id: reservationId },
        data: { status: 'CHECKED_OUT' },
      });

      await tx.folio.update({
        where: { id: folio.id },
        data: {
          status: 'CLOSED',
          closed_at: new Date(),
        },
      });

      for (const rr of reservation.reservation_rooms) {
        if (rr.room_id) {
          await tx.room.update({
            where: { id: rr.room_id },
            data: {
              is_occupied: false,
              status: 'DIRTY',
            },
          });
          await tx.reservationRoom.update({
            where: { id: rr.id },
            data: { checked_out_at: new Date() },
          });
        }
      }

      return updatedReservation;
    });
  }

  /**
   * Adds an incidental charge to the reservation Folio (Minibar, Restaurant, Laundry, Spa, etc.)
   */
  async addFolioCharge(
    tenant: ITenantContext,
    folioId: string,
    dto: AddFolioChargeDto,
    userId?: string,
  ) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const folio = await client.folio.findUnique({
      where: { id: folioId },
      include: { reservation: true },
    });
    if (!folio) {
      throw new NotFoundException(`Folio [${folioId}] no encontrado`);
    }
    if (folio.status === 'CLOSED') {
      throw new BadRequestException('El folio se encuentra CERRADO. No se admiten cargos adicionales.');
    }

    const quantity = Number(dto.quantity);
    const unitPrice = Number(dto.unitPrice);
    const grossTotal = Number((quantity * unitPrice).toFixed(2));
    const dbCategory = dto.category === 'SPA' ? 'OTHER' : dto.category;

    const isExempt = Boolean(folio.reservation.is_igv_exempt && dbCategory === 'ROOM');
    const baseVal = Number((grossTotal / 1.18).toFixed(2));
    const totalCharge = grossTotal;
    const igvAmount = isExempt ? 0.0 : Number((grossTotal - baseVal).toFixed(2));

    let validTenantUserId: string | null = null;
    if (userId && (client as any).tenantUser?.findUnique) {
      try {
        const exists = await (client as any).tenantUser.findUnique({
          where: { id: userId },
          select: { id: true },
        });
        if (exists) validTenantUserId = exists.id;
      } catch {}
    }

    return client.$transaction(async (tx) => {
      const charge = await tx.folioCharge.create({
        data: {
          folio_id: folio.id,
          category: dbCategory as any,
          description: dto.description,
          quantity,
          unit_price: unitPrice,
          total_price: totalCharge,
          igv_amount: igvAmount,
          is_exempt: isExempt,
          charged_by_user_id: validTenantUserId,
        },
      });

      const updatedCharges = Number((Number(folio.total_charges) + totalCharge).toFixed(2));
      const updatedBalance = Math.max(0, Number((Number(folio.balance) + totalCharge).toFixed(2)));

      const updatedFolio = await tx.folio.update({
        where: { id: folio.id },
        data: {
          total_charges: updatedCharges,
          balance: updatedBalance,
        },
      });

      return {
        charge,
        folio: updatedFolio,
      };
    });
  }

  /**
   * Retrieves all bookings for the tenant (includes both camelCase & Prisma relational fields)
   */
  async getBookings(tenant: ITenantContext) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const reservations = await client.reservation.findMany({
      include: {
        guest: true,
        reservation_rooms: {
          include: {
            room: { include: { room_type: true } },
            room_type: true,
          },
        },
        folios: {
          include: {
            charges: true,
            payments: true,
            sunat_documents: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return reservations.map((r: any) => {
      const checkInIso = r.check_in_date.toISOString().split('T')[0];
      const checkOutIso = r.check_out_date.toISOString().split('T')[0];
      const firstFolio = r.folios[0] || null;
      const firstRoom = r.reservation_rooms[0]?.room || null;
      const firstRoomType = r.reservation_rooms[0]?.room_type || firstRoom?.room_type || null;

      return {
        id: r.id,
        code: r.code,
        status: r.status,
        source: r.source,
        checkInDate: checkInIso,
        check_in_date: checkInIso,
        checkOutDate: checkOutIso,
        check_out_date: checkOutIso,
        adultCount: r.adult_count,
        childCount: r.child_count,
        totalAmount: Number(r.total_amount),
        total_amount: Number(r.total_amount),
        currency: r.currency,
        isIgvExempt: r.is_igv_exempt,
        roomNumber: firstRoom?.room_number || 'Sin asignar',
        roomType: firstRoomType?.name || 'Estándar',
        folioId: firstFolio?.id || null,
        balance: firstFolio ? Number(firstFolio.balance) : 0,
        guestName: this.formatGuestFullName(r.guest),
        guest: {
          ...r.guest,
          fullName: this.formatGuestFullName(r.guest),
          documentType: r.guest.document_type,
          documentNumber: r.guest.document_number,
          isForeigner: r.guest.is_foreign,
        },
        reservation_rooms: r.reservation_rooms,
        rooms: r.reservation_rooms.map((rr: any) => ({
          roomId: rr.room_id,
          roomNumber: rr.room?.room_number || 'N/A',
          roomType: rr.room?.room_type?.name || rr.room_type?.name || 'N/A',
        })),
        folios: r.folios,
        folio: firstFolio
          ? {
              id: firstFolio.id,
              status: firstFolio.status,
              balance: Number(firstFolio.balance),
              totalCharges: Number(firstFolio.total_charges),
              totalPayments: Number(firstFolio.total_payments),
            }
          : null,
        createdAt: r.created_at.toISOString(),
      };
    });
  }

  /**
   * Guest self-service: lookup reservation by unique code
   */
  async getBookingByCode(tenant: ITenantContext, code: string) {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);
    const r = await client.reservation.findFirst({
      where: { code: code.trim().toUpperCase() },
      include: {
        guest: true,
        reservation_rooms: {
          include: {
            room: {
              include: {
                room_type: true,
              },
            },
          },
        },
        folios: {
          include: {
            charges: true,
            payments: true,
            sunat_documents: true,
          },
        },
      },
    });

    if (!r) {
      throw new NotFoundException(`Reserva con código ${code} no encontrada en esta propiedad.`);
    }

    const firstFolio = r.folios[0];
    const lastDoc = firstFolio?.sunat_documents?.[0];

    return {
      id: r.id,
      code: r.code,
      status: r.status,
      checkInDate: r.check_in_date.toISOString().split('T')[0],
      checkOutDate: r.check_out_date.toISOString().split('T')[0],
      adultCount: r.adult_count,
      childCount: r.child_count,
      totalAmount: Number(r.total_amount),
      currency: r.currency,
      isIgvExempt: r.is_igv_exempt,
      guest: {
        id: r.guest.id,
        fullName: this.formatGuestFullName(r.guest),
        email: r.guest.email,
        phone: r.guest.phone,
        documentType: r.guest.document_type,
        documentNumber: r.guest.document_number,
        isForeigner: r.guest.is_foreign,
      },
      room: r.reservation_rooms[0]?.room?.room_number || 'N/A',
      roomType: r.reservation_rooms[0]?.room?.room_type?.name || 'Alojamiento Estándar',
      folio: firstFolio
        ? {
            id: firstFolio.id,
            status: firstFolio.status,
            balance: Number(firstFolio.balance),
            totalCharges: Number(firstFolio.total_charges),
            totalPayments: Number(firstFolio.total_payments),
          }
        : null,
      invoice: lastDoc
        ? {
            serie: lastDoc.serie,
            correlativo: String(lastDoc.correlativo).padStart(8, '0'),
            cdrStatus: lastDoc.cdr_status === 'ACCEPTED' ? 'ACEPTADO POR SUNAT' : lastDoc.cdr_status,
            hash: lastDoc.xml_hash,
            qrData: lastDoc.qr_data,
          }
        : null,
      createdAt: r.created_at.toISOString(),
    };
  }
}
