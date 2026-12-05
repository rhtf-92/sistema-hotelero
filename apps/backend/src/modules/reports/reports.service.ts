import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext, IUserPayload } from '../../core/interfaces';
import { getDefaultCurrencyMeta, sortCurrenciesByPriority } from '../currencies/currencies.constants';
import {
  CreateCashMovementDto,
  CreateCashRegisterDto,
  OpenShiftDto,
  UpdateCashRegisterDto,
} from './dto';

export interface FinancialKpis {
  totalRooms: number;
  occupiedRooms: number;
  availableRooms: number;
  occupancyRate: number;
  adr: number;
  revpar: number;
  totalRevenue: number;
  totalInvoiced: number;
  currency: string;
}

export interface HotelSetupStatus {
  staffCount: number;
  rolesCount: number;
  roomTypesCount: number;
  roomsCount: number;
  seasonsCount: number;
  policiesCount: number;
  cashRegistersCount: number;
  openShiftsCount: number;
  bookingsCount: number;
  invoicesCount: number;
}

export interface CurrencyBreakdownItem {
  currency: string;
  opening: number;
  cashPayments: number;
  manualIncomes: number;
  manualExpenses: number;
  withdrawals: number;
  expected: number;
  exchangeRateToBase: number;
  expectedInBase: number;
}

export interface ShiftFinancialsResult {
  baseCurrency: string;
  openingAmount: number;
  totalCashCollected: number;
  totalManualIncome: number;
  totalManualExpense: number;
  totalWithdrawals: number;
  expectedClosingAmount: number;
  currencyBreakdown: CurrencyBreakdownItem[];
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  /**
   * Returns real live setup counts for the Manager Onboarding Checklist in a single parallel round-trip
   */
  async getSetupStatus(tenant: ITenantContext): Promise<HotelSetupStatus> {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const safeCount = async (fn?: () => Promise<number>): Promise<number> => {
      if (!fn) return 0;
      try {
        return Number(await fn()) || 0;
      } catch {
        return 0;
      }
    };

    const [
      staffCount,
      rolesCount,
      roomTypesCount,
      roomsCount,
      seasonsCount,
      policiesCount,
      cashRegistersCount,
      openShiftsCount,
      bookingsCount,
      invoicesCount,
    ] = await Promise.all([
      safeCount(() => client.tenantUser?.count({ where: { is_active: true } })),
      safeCount(() => client.hotelRole?.count({ where: { is_active: true } })),
      safeCount(() => client.roomType?.count({ where: { is_active: true } })),
      safeCount(() => client.room?.count({ where: { is_active: true } })),
      safeCount(() => client.season?.count({ where: { is_active: true } })),
      safeCount(() => client.cancellationPolicy?.count({ where: { is_active: true } })),
      safeCount(() => client.cashRegister?.count({ where: { is_active: true } })),
      safeCount(() => client.cashRegisterSession?.count({ where: { status: 'OPEN' } })),
      safeCount(() => client.reservation?.count({ where: { status: { not: 'CANCELLED' } } })),
      safeCount(() => client.sunatDocument?.count()),
    ]);

    return {
      staffCount,
      rolesCount,
      roomTypesCount,
      roomsCount,
      seasonsCount,
      policiesCount,
      cashRegistersCount,
      openShiftsCount,
      bookingsCount,
      invoicesCount,
    };
  }

  /**
   * Computes real hospitality metrics directly from PostgreSQL
   */
  async getKpis(tenant: ITenantContext, period = 'daily'): Promise<FinancialKpis> {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    const [totalRooms, occupiedRooms, roomCharges, invoices] = await Promise.all([
      client.room.count({ where: { is_active: true } }),
      client.room.count({ where: { is_occupied: true } }),
      client.folioCharge.findMany({
        where: { category: 'ROOM' },
        select: { total_price: true },
      }),
      client.sunatDocument.findMany({
        where: { cdr_status: 'ACCEPTED' },
        select: { total_venta: true },
      }),
    ]);

    const realTotalRooms = Math.max(0, totalRooms);
    const safeOccupiedRooms = Math.max(0, occupiedRooms);
    const denominatorRooms = Math.max(1, realTotalRooms);

    const totalRoomRevenue = roomCharges.reduce((acc, c) => acc + Number(c.total_price), 0);
    const totalInvoiced = invoices.reduce((acc, inv) => acc + Number(inv.total_venta), 0);

    const occupancyRate =
      realTotalRooms > 0 ? Number(((safeOccupiedRooms / denominatorRooms) * 100).toFixed(2)) : 0.0;
    const adr = safeOccupiedRooms > 0 ? Number((totalRoomRevenue / safeOccupiedRooms).toFixed(2)) : 0.0;
    const revpar =
      realTotalRooms > 0 ? Number((totalRoomRevenue / denominatorRooms).toFixed(2)) : 0.0;

    const currency = tenant.defaultCurrency || tenant.currency || 'PEN';

    return {
      totalRooms: realTotalRooms,
      occupiedRooms: safeOccupiedRooms,
      availableRooms: Math.max(0, realTotalRooms - safeOccupiedRooms),
      occupancyRate,
      adr,
      revpar,
      totalRevenue: Number(totalRoomRevenue.toFixed(2)),
      totalInvoiced: Number(totalInvoiced.toFixed(2)),
      currency,
    };
  }

  /**
   * Monthly Occupancy and RevPAR trend analysis (real PostgreSQL aggregation over the last 6 calendar months)
   */
  async getMonthlyOccupancyTrend(tenant: ITenantContext) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const MONTH_LABELS = [
      'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
      'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
    ];
    const MS_PER_DAY = 24 * 60 * 60 * 1000;

    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();

    const months = Array.from({ length: 6 }, (_, idx) => {
      const offset = 5 - idx;
      const start = new Date(Date.UTC(currentYear, currentMonth - offset, 1));
      const end = new Date(Date.UTC(currentYear, currentMonth - offset + 1, 1));
      const daysInMonth = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
      return {
        label: MONTH_LABELS[start.getUTCMonth()],
        start,
        end,
        daysInMonth,
      };
    });

    const windowStart = months[0].start;
    const windowEnd = months[months.length - 1].end;

    const [totalRoomsRaw, reservationsRaw, roomChargesRaw] = await Promise.all([
      client.room?.count?.({ where: { is_active: true } }) ?? 0,
      client.reservation?.findMany?.({
        where: {
          status: { not: 'CANCELLED' },
          check_in_date: { lt: windowEnd },
          check_out_date: { gt: windowStart },
        },
        select: {
          check_in_date: true,
          check_out_date: true,
          reservation_rooms: { select: { id: true } },
        },
      }) ?? [],
      client.folioCharge?.findMany?.({
        where: {
          category: 'ROOM',
          created_at: { gte: windowStart, lt: windowEnd },
        },
        select: {
          total_price: true,
          base_amount: true,
          created_at: true,
        },
      }) ?? [],
    ]);

    const totalRooms = Math.max(0, Number(totalRoomsRaw) || 0);
    const reservations = Array.isArray(reservationsRaw) ? reservationsRaw : [];
    const roomCharges = Array.isArray(roomChargesRaw) ? roomChargesRaw : [];

    return months.map((m) => {
      const mStartMs = m.start.getTime();
      const mEndMs = m.end.getTime();

      let occupiedRoomNights = 0;
      for (const res of reservations) {
        if (!res?.check_in_date || !res?.check_out_date) continue;
        const ci = new Date(res.check_in_date);
        const co = new Date(res.check_out_date);
        if (Number.isNaN(ci.getTime()) || Number.isNaN(co.getTime())) continue;

        const ciDayMs = Date.UTC(ci.getUTCFullYear(), ci.getUTCMonth(), ci.getUTCDate());
        const coDayMs = Date.UTC(co.getUTCFullYear(), co.getUTCMonth(), co.getUTCDate());
        const overlapStart = Math.max(ciDayMs, mStartMs);
        const overlapEnd = Math.min(coDayMs, mEndMs);
        if (overlapEnd > overlapStart) {
          const nights = Math.round((overlapEnd - overlapStart) / MS_PER_DAY);
          const roomsCount =
            Array.isArray(res.reservation_rooms) && res.reservation_rooms.length > 0
              ? res.reservation_rooms.length
              : 1;
          occupiedRoomNights += nights * roomsCount;
        }
      }

      let monthRoomRevenue = 0;
      for (const charge of roomCharges) {
        if (!charge?.created_at) continue;
        const createdMs = new Date(charge.created_at).getTime();
        if (Number.isNaN(createdMs)) continue;
        if (createdMs >= mStartMs && createdMs < mEndMs) {
          const amount =
            charge.base_amount !== null && charge.base_amount !== undefined
              ? Number(charge.base_amount)
              : Number(charge.total_price ?? 0);
          if (Number.isFinite(amount)) {
            monthRoomRevenue += amount;
          }
        }
      }

      const capacityNights = totalRooms * m.daysInMonth;
      const occupancy =
        capacityNights > 0
          ? Number(Math.min(100, (occupiedRoomNights / capacityNights) * 100).toFixed(2))
          : 0;
      const revpar =
        totalRooms > 0 ? Number((monthRoomRevenue / totalRooms).toFixed(2)) : 0;

      return {
        month: m.label,
        occupancy,
        revpar,
      };
    });
  }

  /**
   * Generates official SUNAT SIRE RVIE (Registro de Ventas e Ingresos Electrónico)
   * Formatted in pipe-delimited text/CSV according to Res. SUNAT N° 000112-2021/SUNAT
   */
  async generateSireRvie(
    tenant: ITenantContext,
    periodOrYear: string | number = 2026,
    month = 11,
  ): Promise<{ filename: string; content: string; totalRecords: number }> {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    let yearNum = 2026;
    let monthNum = 11;
    if (typeof periodOrYear === 'string') {
      yearNum = parseInt(periodOrYear.substring(0, 4), 10) || 2026;
      monthNum = parseInt(periodOrYear.substring(4, 6), 10) || 11;
    } else {
      yearNum = periodOrYear;
      monthNum = month;
    }

    const startDate = new Date(Date.UTC(yearNum, monthNum - 1, 1));
    const endDate = new Date(Date.UTC(yearNum, monthNum, 0, 23, 59, 59));

    const documents = await client.sunatDocument.findMany({
      where: {
        fecha_emision: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: [{ serie: 'asc' }, { correlativo: 'asc' }],
    });

    const hotelRuc = tenant.hotelRuc || tenant.companyRuc || '20601234567';
    const hotelRazonSocial = tenant.companyName || tenant.hotelName || 'HOTEL';
    const periodStr = `${yearNum}${String(monthNum).padStart(2, '0')}00`;

    const lines: string[] = [];
    lines.push(`## SUNAT SIRE RVIE - Res. N° 000112-2021/SUNAT - Periodo: ${periodStr} - RUC: ${hotelRuc}`);

    for (const doc of documents) {
      const isFactura = doc.serie.startsWith('F');
      const tipoComp = isFactura ? '01' : '03';
      const numPad = String(doc.correlativo).padStart(8, '0');
      const carSunat = `${hotelRuc}${tipoComp}${doc.serie}${numPad}`;
      const fechaEmision = doc.fecha_emision.toISOString().split('T')[0];

      const tipoDocAdq = doc.cliente_num_doc.length === 11 ? '6' : '1';
      const numDocAdq = doc.cliente_num_doc;
      const nomAdq = (doc.cliente_denominacion || '').replace(/\|/g, '');

      const biGravada = Number(doc.total_gravada).toFixed(2);
      const igv = Number(doc.total_igv).toFixed(2);
      const exonerada = Number(doc.total_exonerada).toFixed(2);
      const total = Number(doc.total_venta).toFixed(2);
      const moneda = doc.moneda;
      const estadoCdr = doc.cdr_status === 'ACCEPTED' ? '1' : '0';

      const row = [
        hotelRuc,
        hotelRazonSocial,
        periodStr,
        carSunat,
        fechaEmision,
        fechaEmision,
        tipoComp,
        doc.serie,
        numPad,
        '',
        tipoDocAdq,
        numDocAdq,
        nomAdq,
        '0.00',
        biGravada,
        '0.00',
        igv,
        '0.00',
        exonerada,
        '0.00',
        '0.00',
        '0.00',
        '0.00',
        '0.00',
        '0.00',
        total,
        moneda,
        '1.000',
        '',
        '',
        '',
        '',
        estadoCdr,
        '',
        '1',
      ].join('|');

      lines.push(`${row}|`);
    }

    const filename = `LE${hotelRuc}${periodStr}140400021111.txt`;
    const content = lines.join('\n');

    this.logger.log(
      `Generated SUNAT SIRE RVIE for [${tenant.hotelCode}] with ${documents.length} records -> ${filename}`,
    );
    return { filename, content, totalRecords: documents.length };
  }

  // --------------------------------------------------------------------------
  // Cash Registers CRUD + Shifts + Multicurrency Movements (Caja Chica)
  // --------------------------------------------------------------------------

  private round2(value: number): number {
    return Number(Number(value || 0).toFixed(2));
  }

  private resolveBaseCurrency(tenant: ITenantContext): string {
    return (tenant.defaultCurrency || tenant.currency || 'PEN').trim().toUpperCase();
  }

  private validateCurrencyAllowed(tenant: ITenantContext, currency?: string): string {
    const normalized = (currency || this.resolveBaseCurrency(tenant)).trim().toUpperCase();
    if (tenant.supportedCurrencies && tenant.supportedCurrencies.length > 0) {
      const allowed = tenant.supportedCurrencies.map((c) => c.trim().toUpperCase());
      if (!allowed.includes(normalized)) {
        throw new BadRequestException(
          `La moneda '${normalized}' no está habilitada para este hotel. Monedas permitidas: [${allowed.join(', ')}]`,
        );
      }
    }
    return normalized;
  }

  private resolveExchangeRate(
    tenant: ITenantContext,
    currency: string,
    baseCurrency: string,
    overrideRate?: number,
  ): number {
    const normalizedCurrency = (currency || baseCurrency).trim().toUpperCase();
    const normalizedBase = (baseCurrency || 'PEN').trim().toUpperCase();
    if (normalizedCurrency === normalizedBase) {
      return 1.0;
    }
    if (overrideRate && Number(overrideRate) > 0) {
      return Number(Number(overrideRate).toFixed(6));
    }
    if (tenant.currencies && tenant.currencies.length > 0) {
      const fromEntry = tenant.currencies.find(
        (c) => c.code.trim().toUpperCase() === normalizedCurrency,
      );
      const toEntry = tenant.currencies.find(
        (c) => c.code.trim().toUpperCase() === normalizedBase,
      );
      if (fromEntry && toEntry && fromEntry.exchangeRate > 0 && toEntry.exchangeRate > 0) {
        return Number((fromEntry.exchangeRate / toEntry.exchangeRate).toFixed(6));
      }
    }
    const fromMeta = getDefaultCurrencyMeta(normalizedCurrency);
    const toMeta = getDefaultCurrencyMeta(normalizedBase);
    return Number((fromMeta.exchangeRateToPen / toMeta.exchangeRateToPen).toFixed(6));
  }

  private resolveLineAmounts(
    tenant: ITenantContext,
    row: any,
    baseCurrency: string,
  ): { currency: string; amount: number; exchangeRate: number; baseAmount: number } {
    const currency = (row.currency || baseCurrency).trim().toUpperCase();
    const amount = Number(row.amount ?? 0);
    const exchangeRate = row.exchange_rate
      ? Number(row.exchange_rate)
      : this.resolveExchangeRate(tenant, currency, baseCurrency);
    const hasMatchingBase =
      row.base_amount !== null &&
      row.base_amount !== undefined &&
      (!row.base_currency || String(row.base_currency).trim().toUpperCase() === baseCurrency);
    const baseAmount = hasMatchingBase
      ? Number(row.base_amount)
      : this.round2(amount * exchangeRate);
    return { currency, amount, exchangeRate, baseAmount };
  }

  private async resolveOperator(
    client: any,
    actorOrUserId?: IUserPayload | string,
  ): Promise<{
    resolvedUserId: string | null;
    operatorName: string | null;
    operatorEmail: string | null;
  }> {
    const candidateUserId =
      typeof actorOrUserId === 'string' ? actorOrUserId : actorOrUserId?.userId;
    const actorObj = typeof actorOrUserId === 'object' ? actorOrUserId : undefined;

    let resolvedUserId: string | null = null;
    let operatorName: string | null = actorObj?.fullName || actorObj?.email || null;
    let operatorEmail: string | null = actorObj?.email || null;

    if (candidateUserId) {
      if (client.tenantUser?.findUnique) {
        try {
          const localUser = await client.tenantUser.findUnique({
            where: { id: candidateUserId },
            select: { id: true, full_name: true, email: true },
          });
          if (localUser) {
            resolvedUserId = localUser.id;
            operatorName = localUser.full_name || operatorName;
            operatorEmail = localUser.email || operatorEmail;
          }
        } catch {
          resolvedUserId = null;
        }
      } else if (typeof actorOrUserId === 'string') {
        resolvedUserId = candidateUserId;
      }
    }

    return { resolvedUserId, operatorName, operatorEmail };
  }

  private async getShiftCashPayments(client: any, session: any, endDate?: Date): Promise<any[]> {
    const createdAtFilter: any = { gte: session.opened_at };
    if (endDate) {
      createdAtFilter.lte = endDate;
    }

    const cashPayments = await client.payment.findMany({
      where: {
        method: 'CASH',
        status: 'COMPLETED',
        created_at: createdAtFilter,
      },
      orderBy: { created_at: 'desc' },
    });

    return cashPayments.filter((p: any) => {
      const meta = p.metadata || {};
      if (meta.cashRegisterId) {
        return meta.cashRegisterId === session.cash_register_id;
      }
      return true;
    });
  }

  computeShiftFinancials(
    tenant: ITenantContext,
    session: any,
    cashPayments: any[],
    manualMovements: any[],
  ): ShiftFinancialsResult {
    const baseCurrency = (session.currency || this.resolveBaseCurrency(tenant)).trim().toUpperCase();
    const rawOpeningMap =
      session.currency_totals && typeof session.currency_totals === 'object'
        ? (session.currency_totals as any).openingByCurrency
        : null;

    const openingByCurrency: Record<string, number> = {};
    const hasExplicitOpeningMap =
      rawOpeningMap && typeof rawOpeningMap === 'object' && Object.keys(rawOpeningMap).length > 0;

    if (hasExplicitOpeningMap) {
      for (const [rawCode, rawAmount] of Object.entries(rawOpeningMap)) {
        const code = rawCode.trim().toUpperCase();
        openingByCurrency[code] = this.round2(Number(rawAmount ?? 0));
      }
    } else {
      openingByCurrency[baseCurrency] = this.round2(Number(session.opening_amount ?? 0));
    }

    const buckets = new Map<
      string,
      {
        opening: number;
        cashPayments: number;
        manualIncomes: number;
        manualExpenses: number;
        withdrawals: number;
      }
    >();

    const ensureBucket = (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!buckets.has(normalized)) {
        buckets.set(normalized, {
          opening: 0,
          cashPayments: 0,
          manualIncomes: 0,
          manualExpenses: 0,
          withdrawals: 0,
        });
      }
      return buckets.get(normalized)!;
    };

    ensureBucket(baseCurrency);

    let openingAmountBase = 0;
    if (hasExplicitOpeningMap) {
      for (const [code, amt] of Object.entries(openingByCurrency)) {
        const bucket = ensureBucket(code);
        bucket.opening += amt;
        const rate = this.resolveExchangeRate(tenant, code, baseCurrency);
        openingAmountBase += amt * rate;
      }
    } else {
      const amt = openingByCurrency[baseCurrency] || 0;
      ensureBucket(baseCurrency).opening = amt;
      openingAmountBase = amt;
    }

    let totalCashCollectedBase = 0;
    for (const p of cashPayments) {
      const { currency: cur, amount: amt, baseAmount: baseAmt } = this.resolveLineAmounts(
        tenant,
        p,
        baseCurrency,
      );
      ensureBucket(cur).cashPayments += amt;
      totalCashCollectedBase += baseAmt;
    }

    let totalManualIncomeBase = 0;
    let totalManualExpenseBase = 0;
    let totalWithdrawalsBase = 0;

    for (const m of manualMovements) {
      const { currency: cur, amount: amt, baseAmount: baseAmt } = this.resolveLineAmounts(
        tenant,
        m,
        baseCurrency,
      );
      const bucket = ensureBucket(cur);
      if (m.type === 'INCOME') {
        bucket.manualIncomes += amt;
        totalManualIncomeBase += baseAmt;
      } else if (m.type === 'EXPENSE') {
        bucket.manualExpenses += amt;
        totalManualExpenseBase += baseAmt;
      } else if (m.type === 'WITHDRAWAL') {
        bucket.withdrawals += amt;
        totalWithdrawalsBase += baseAmt;
      }
    }

    const sortedCodes = sortCurrenciesByPriority(
      Array.from(buckets.keys()).map((code) => ({ code })),
    ).map((x) => x.code);
    // Keep hotel base currency first
    const orderedCodes = [baseCurrency, ...sortedCodes.filter((c) => c !== baseCurrency)];

    const currencyBreakdown: CurrencyBreakdownItem[] = orderedCodes.map((code) => {
      const b = buckets.get(code)!;
      const opening = this.round2(b.opening);
      const cash = this.round2(b.cashPayments);
      const manualIncomes = this.round2(b.manualIncomes);
      const manualExpenses = this.round2(b.manualExpenses);
      const withdrawals = this.round2(b.withdrawals);
      const expected = this.round2(opening + cash + manualIncomes - manualExpenses - withdrawals);
      const exchangeRateToBase = this.resolveExchangeRate(tenant, code, baseCurrency);
      const expectedInBase = this.round2(expected * exchangeRateToBase);

      return {
        currency: code,
        opening,
        cashPayments: cash,
        manualIncomes,
        manualExpenses,
        withdrawals,
        expected,
        exchangeRateToBase,
        expectedInBase,
      };
    });

    const openingAmount = this.round2(openingAmountBase);
    const totalCashCollected = this.round2(totalCashCollectedBase);
    const totalManualIncome = this.round2(totalManualIncomeBase);
    const totalManualExpense = this.round2(totalManualExpenseBase);
    const totalWithdrawals = this.round2(totalWithdrawalsBase);
    const expectedClosingAmount = this.round2(
      openingAmount + totalCashCollected + totalManualIncome - totalManualExpense - totalWithdrawals,
    );

    return {
      baseCurrency,
      openingAmount,
      totalCashCollected,
      totalManualIncome,
      totalManualExpense,
      totalWithdrawals,
      expectedClosingAmount,
      currencyBreakdown,
    };
  }

  async getCashRegisters(tenant: ITenantContext, includeInactive = false) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    return client.cashRegister.findMany({
      ...(includeInactive ? {} : { where: { is_active: true } }),
      include: {
        sessions: {
          where: { status: 'OPEN' },
          take: 1,
          include: { user: true },
        },
        _count: {
          select: { sessions: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createCashRegister(tenant: ITenantContext, dto: CreateCashRegisterDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const code = dto.code.trim().toUpperCase();

    const existing = await client.cashRegister.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException(`Ya existe una caja registradora con el código [${code}]`);
    }

    return client.cashRegister.create({
      data: {
        name: dto.name.trim(),
        code,
        is_active: dto.is_active ?? true,
      },
    });
  }

  async updateCashRegister(tenant: ITenantContext, id: string, dto: UpdateCashRegisterDto) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.cashRegister.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Caja registradora [${id}] no encontrada`);
    }

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.code !== undefined) {
      const nextCode = dto.code.trim().toUpperCase();
      if (nextCode !== existing.code) {
        const conflict = await client.cashRegister.findUnique({ where: { code: nextCode } });
        if (conflict) {
          throw new ConflictException(`Ya existe una caja registradora con el código [${nextCode}]`);
        }
        data.code = nextCode;
      }
    }
    if (dto.is_active !== undefined) data.is_active = dto.is_active;

    return client.cashRegister.update({ where: { id }, data });
  }

  async deleteCashRegister(tenant: ITenantContext, id: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const existing = await client.cashRegister.findUnique({
      where: { id },
      include: { _count: { select: { sessions: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Caja registradora [${id}] no encontrada`);
    }

    const sessionsCount = Number(existing._count?.sessions ?? 0);
    if (sessionsCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la caja '${existing.name}': cuenta con ${sessionsCount} sesión(es) registrada(s). Desactívela en su lugar.`,
      );
    }

    await client.cashRegister.delete({ where: { id } });
    return { deleted: true, id, code: existing.code };
  }

  async getShiftHistory(tenant: ITenantContext, cashRegisterId?: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const trimmedRegisterId = (cashRegisterId || '').trim();
    const sessions = await client.cashRegisterSession.findMany({
      where: {
        status: 'CLOSED',
        ...(trimmedRegisterId ? { cash_register_id: trimmedRegisterId } : {}),
      },
      include: {
        cash_register: true,
        user: true,
      },
      orderBy: { closed_at: 'desc' },
      take: 30,
    });

    const fallbackCurrency = this.resolveBaseCurrency(tenant);

    return sessions.map((s: any) => {
      const openingAmount = Number(s.opening_amount ?? 0);
      const expectedClosingAmount = Number(s.expected_closing_amount ?? openingAmount);
      const closingAmount = Number(s.closing_amount ?? 0);
      const difference = this.round2(closingAmount - expectedClosingAmount);

      return {
        id: s.id,
        cashRegisterId: s.cash_register_id,
        cashRegister: s.cash_register?.name || 'Caja',
        cashRegisterCode: s.cash_register?.code || 'CAJA',
        operatorName:
          s.user?.full_name || s.operator_name || s.operator_email || 'Operador',
        currency: s.currency || fallbackCurrency,
        openingAmount,
        expectedClosingAmount,
        closingAmount,
        difference,
        isBalanced: Math.abs(difference) < 0.01,
        closingNotes: s.closing_notes ?? null,
        currencyTotals:
          s.currency_totals && typeof s.currency_totals === 'object' ? s.currency_totals : {},
        openedAt: s.opened_at instanceof Date ? s.opened_at.toISOString() : s.opened_at,
        closedAt: s.closed_at instanceof Date ? s.closed_at.toISOString() : s.closed_at,
      };
    });
  }

  async openShift(
    tenant: ITenantContext,
    dtoOrCashRegisterId: OpenShiftDto | string | undefined,
    openingAmountOrActor?: number | IUserPayload | string,
    actorOrUserId?: IUserPayload | string,
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const isDtoInput = dtoOrCashRegisterId !== null && typeof dtoOrCashRegisterId === 'object';
    const dto = isDtoInput ? (dtoOrCashRegisterId as OpenShiftDto) : undefined;
    const cashRegisterId = isDtoInput ? dto?.cashRegisterId : (dtoOrCashRegisterId as string | undefined);
    const openingAmountInput = isDtoInput
      ? Number(dto?.openingAmount ?? 0)
      : typeof openingAmountOrActor === 'number'
        ? openingAmountOrActor
        : 0;
    const resolvedActor =
      actorOrUserId ?? (typeof openingAmountOrActor !== 'number' ? openingAmountOrActor : undefined);

    if (!Number.isFinite(openingAmountInput) || openingAmountInput < 0) {
      throw new BadRequestException('El monto de apertura debe ser mayor o igual a 0');
    }

    // Resolve cash register: explicit ID -> first active register -> auto-create CAJA-01
    let register: any = null;
    const trimmedId = (cashRegisterId || '').trim();

    if (trimmedId) {
      register = await client.cashRegister.findUnique({ where: { id: trimmedId } });
      if (!register) {
        throw new NotFoundException(`Caja registradora [${trimmedId}] no encontrada`);
      }
      if (register.is_active === false) {
        throw new BadRequestException(
          `La caja registradora [${register.name}] se encuentra desactivada`,
        );
      }
    } else {
      const activeRegisters = await client.cashRegister.findMany({
        where: { is_active: true },
        orderBy: { createdAt: 'asc' },
      });
      if (activeRegisters && activeRegisters.length > 0) {
        register = activeRegisters[0];
      } else if (client.cashRegister.upsert) {
        register = await client.cashRegister.upsert({
          where: { code: 'CAJA-01' },
          update: { is_active: true },
          create: {
            name: 'Caja Principal Recepción',
            code: 'CAJA-01',
            is_active: true,
          },
        });
      } else {
        register = await client.cashRegister.create({
          data: {
            name: 'Caja Principal Recepción',
            code: 'CAJA-01',
            is_active: true,
          },
        });
      }
    }

    const activeSession = await client.cashRegisterSession.findFirst({
      where: {
        cash_register_id: register.id,
        status: 'OPEN',
      },
    });
    if (activeSession) {
      throw new ConflictException(
        `La caja [${register.name}] ya cuenta con un turno abierto desde ${activeSession.opened_at.toISOString()}`,
      );
    }

    const baseCurrency = this.resolveBaseCurrency(tenant);
    const openingByCurrency: Record<string, number> = {};
    let consolidatedOpeningAmount = 0;

    const rawBalances = dto?.openingBalances;
    if (rawBalances && typeof rawBalances === 'object' && Object.keys(rawBalances).length > 0) {
      for (const [rawCode, rawVal] of Object.entries(rawBalances)) {
        const code = this.validateCurrencyAllowed(tenant, rawCode);
        const amount = Number(rawVal);
        if (!Number.isFinite(amount) || amount < 0) {
          throw new BadRequestException(
            `El saldo inicial para la moneda '${code}' debe ser mayor o igual a 0`,
          );
        }
        const rounded = this.round2(amount);
        openingByCurrency[code] = rounded;
        consolidatedOpeningAmount += rounded * this.resolveExchangeRate(tenant, code, baseCurrency);
      }
      consolidatedOpeningAmount = this.round2(consolidatedOpeningAmount);
    } else {
      const sessionCurrency = this.validateCurrencyAllowed(tenant, dto?.currency || baseCurrency);
      const rounded = this.round2(openingAmountInput);
      openingByCurrency[sessionCurrency] = rounded;
      consolidatedOpeningAmount = this.round2(
        rounded * this.resolveExchangeRate(tenant, sessionCurrency, baseCurrency),
      );
    }

    const { resolvedUserId, operatorName, operatorEmail } = await this.resolveOperator(
      client,
      resolvedActor,
    );

    const session = await client.cashRegisterSession.create({
      data: {
        cash_register_id: register.id,
        user_id: resolvedUserId,
        operator_name: operatorName,
        operator_email: operatorEmail,
        currency: baseCurrency,
        opening_amount: consolidatedOpeningAmount,
        currency_totals: { openingByCurrency },
        status: 'OPEN',
        opened_at: new Date(),
      },
      include: {
        cash_register: true,
      },
    });

    this.logger.log(
      `Opened shift for [${register.name}] with initial amount ${consolidatedOpeningAmount} ${baseCurrency} by operator [${operatorEmail || resolvedUserId || 'system'}]`,
    );
    return session;
  }

  async getCashMovements(tenant: ITenantContext, sessionId: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const session = await client.cashRegisterSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException(`Sesión de caja [${sessionId}] no encontrada`);
    }

    const rows =
      (await client.cashMovement?.findMany({
        where: { session_id: sessionId },
        include: { user: true },
        orderBy: { created_at: 'desc' },
      })) || [];

    return rows.map((m: any) => ({
      id: m.id,
      sessionId: m.session_id,
      type: m.type,
      category: m.category,
      description: m.description,
      reference: m.reference || null,
      amount: Number(m.amount),
      currency: m.currency,
      exchangeRate: Number(m.exchange_rate ?? 1),
      baseCurrency: m.base_currency,
      baseAmount: Number(m.base_amount),
      operatorName: m.user?.full_name || m.operator_name || null,
      deletable: session.status === 'OPEN',
      createdAt: m.created_at instanceof Date ? m.created_at.toISOString() : m.created_at,
    }));
  }

  async createCashMovement(
    tenant: ITenantContext,
    sessionId: string,
    dto: CreateCashMovementDto,
    actor?: IUserPayload | string,
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const session = await client.cashRegisterSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException(`Sesión de caja [${sessionId}] no encontrada`);
    }
    if (session.status !== 'OPEN') {
      throw new BadRequestException(
        'Solo se pueden registrar movimientos manuales en un turno de caja ABIERTO',
      );
    }

    const rawAmount = Number(dto.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new BadRequestException('El monto del movimiento debe ser mayor a 0');
    }

    const baseCurrency = (session.currency || this.resolveBaseCurrency(tenant)).trim().toUpperCase();
    const movementCurrency = this.validateCurrencyAllowed(tenant, dto.currency || baseCurrency);
    const exchangeRate = this.resolveExchangeRate(
      tenant,
      movementCurrency,
      baseCurrency,
      dto.exchangeRate,
    );
    const amount = this.round2(rawAmount);
    const baseAmount = this.round2(amount * exchangeRate);

    const { resolvedUserId, operatorName } = await this.resolveOperator(client, actor);

    const created = await client.cashMovement.create({
      data: {
        session_id: sessionId,
        type: dto.type,
        category: dto.category.trim(),
        description: dto.description.trim(),
        reference: dto.reference?.trim() || null,
        amount,
        currency: movementCurrency,
        exchange_rate: exchangeRate,
        base_currency: baseCurrency,
        base_amount: baseAmount,
        user_id: resolvedUserId,
        operator_name: operatorName,
      },
      include: { user: true },
    });

    this.logger.log(
      `Created cash movement [${created.type}] ${amount} ${movementCurrency} (${baseAmount} ${baseCurrency}) on session [${sessionId}]`,
    );

    return {
      ...created,
      amount: Number(created.amount),
      exchangeRate: Number(created.exchange_rate ?? exchangeRate),
      baseCurrency: created.base_currency,
      baseAmount: Number(created.base_amount),
      operatorName: created.user?.full_name || created.operator_name || operatorName,
      deletable: true,
      createdAt:
        created.created_at instanceof Date ? created.created_at.toISOString() : created.created_at,
    };
  }

  async deleteCashMovement(tenant: ITenantContext, sessionId: string, movementId: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);
    const session = await client.cashRegisterSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException(`Sesión de caja [${sessionId}] no encontrada`);
    }
    if (session.status !== 'OPEN') {
      throw new BadRequestException(
        'No se pueden eliminar movimientos manuales de un turno CERRADO',
      );
    }

    const movement = await client.cashMovement.findUnique({
      where: { id: movementId },
    });
    if (!movement || movement.session_id !== sessionId) {
      throw new NotFoundException(
        `Movimiento de caja [${movementId}] no encontrado en la sesión [${sessionId}]`,
      );
    }

    await client.cashMovement.delete({ where: { id: movementId } });
    return { deleted: true, id: movementId, sessionId };
  }

  async closeShift(
    tenant: ITenantContext,
    sessionId: string,
    closingAmountInput: number | undefined,
    userId?: string,
    countedByCurrency?: Record<string, number>,
    notes?: string,
  ) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const session = await client.cashRegisterSession.findUnique({
      where: { id: sessionId },
      include: { cash_register: true },
    });
    if (!session) {
      throw new NotFoundException(`Sesión de caja [${sessionId}] no encontrada`);
    }
    if (session.status === 'CLOSED') {
      throw new BadRequestException('La sesión de caja ya se encuentra CERRADA');
    }

    const [registerPayments, manualMovements] = await Promise.all([
      this.getShiftCashPayments(client, session, new Date()),
      (client.cashMovement?.findMany({ where: { session_id: sessionId } }) ?? Promise.resolve([])),
    ]);

    const financials = this.computeShiftFinancials(
      tenant,
      session,
      registerPayments,
      manualMovements || [],
    );

    const normalizedCounted: Record<string, number> = {};
    let closingAmount = 0;

    if (
      countedByCurrency &&
      typeof countedByCurrency === 'object' &&
      Object.keys(countedByCurrency).length > 0
    ) {
      for (const [rawCode, rawVal] of Object.entries(countedByCurrency)) {
        const code = rawCode.trim().toUpperCase();
        const val = Number(rawVal);
        if (!Number.isFinite(val) || val < 0) {
          throw new BadRequestException(
            `El monto contado para la moneda '${code}' debe ser mayor o igual a 0`,
          );
        }
        const rounded = this.round2(val);
        normalizedCounted[code] = rounded;
        closingAmount += rounded * this.resolveExchangeRate(tenant, code, financials.baseCurrency);
      }
      closingAmount = this.round2(closingAmount);
    } else if (closingAmountInput !== undefined && closingAmountInput !== null) {
      const val = Number(closingAmountInput);
      if (!Number.isFinite(val) || val < 0) {
        throw new BadRequestException('El monto real de cierre debe ser mayor o igual a 0');
      }
      closingAmount = this.round2(val);
      normalizedCounted[financials.baseCurrency] = closingAmount;
    } else {
      throw new BadRequestException(
        'Debe proporcionar closingAmount o countedByCurrency para cerrar el turno',
      );
    }

    const existingTotals =
      session.currency_totals && typeof session.currency_totals === 'object'
        ? (session.currency_totals as Record<string, any>)
        : {};

    const byCurrency: Record<string, any> = {};
    const allCodes = new Set<string>([
      ...financials.currencyBreakdown.map((item) => item.currency),
      ...Object.keys(normalizedCounted),
    ]);

    for (const code of allCodes) {
      const row = financials.currencyBreakdown.find((item) => item.currency === code);
      const expected = row ? row.expected : 0;
      const counted =
        normalizedCounted[code] !== undefined ? normalizedCounted[code] : expected === 0 ? 0 : null;
      const diff = counted !== null ? this.round2(counted - expected) : null;
      const rate = row
        ? row.exchangeRateToBase
        : this.resolveExchangeRate(tenant, code, financials.baseCurrency);

      byCurrency[code] = {
        currency: code,
        opening: row ? row.opening : 0,
        cashPayments: row ? row.cashPayments : 0,
        manualIncomes: row ? row.manualIncomes : 0,
        manualExpenses: row ? row.manualExpenses : 0,
        withdrawals: row ? row.withdrawals : 0,
        expected,
        counted,
        difference: diff,
        exchangeRateToBase: rate,
        expectedInBase: row ? row.expectedInBase : 0,
        countedInBase: counted !== null ? this.round2(counted * rate) : null,
      };
    }

    const currencyTotals = {
      ...existingTotals,
      openingByCurrency: existingTotals.openingByCurrency || {
        [financials.baseCurrency]: financials.openingAmount,
      },
      countedByCurrency: normalizedCounted,
      byCurrency,
    };

    const difference = this.round2(closingAmount - financials.expectedClosingAmount);
    const closingNotes = notes?.trim() ? notes.trim().slice(0, 500) : null;

    const closed = await client.cashRegisterSession.update({
      where: { id: sessionId },
      data: {
        closing_amount: closingAmount,
        expected_closing_amount: financials.expectedClosingAmount,
        currency_totals: currencyTotals,
        closing_notes: closingNotes,
        status: 'CLOSED',
        closed_at: new Date(),
      },
    });

    this.logger.log(
      `Closed shift [${session.id}] by [${userId || 'system'}] - Expected: ${financials.expectedClosingAmount} ${financials.baseCurrency}, Actual: ${closingAmount}, Diff: ${difference}`,
    );

    return {
      id: closed.id,
      status: closed.status,
      session: closed,
      currency: financials.baseCurrency,
      openingAmount: financials.openingAmount,
      totalCashCollected: financials.totalCashCollected,
      totalManualIncome: financials.totalManualIncome,
      totalManualExpense: financials.totalManualExpense,
      totalWithdrawals: financials.totalWithdrawals,
      expectedClosingAmount: financials.expectedClosingAmount,
      closingAmount,
      difference,
      isBalanced: Math.abs(difference) < 0.01,
      closingNotes,
      currencyBreakdown: financials.currencyBreakdown,
      currencyTotals,
    };
  }

  async getCurrentShift(tenant: ITenantContext, cashRegisterId?: string) {
    const client: any = await this.connectionManager.getTenantClient(tenant.hotelId);

    const session = await client.cashRegisterSession.findFirst({
      where: {
        status: 'OPEN',
        ...(cashRegisterId ? { cash_register_id: cashRegisterId } : {}),
      },
      include: {
        cash_register: true,
        user: true,
      },
      orderBy: { opened_at: 'desc' },
    });

    if (!session) {
      return null;
    }

    const [registerPayments, manualMovements] = await Promise.all([
      this.getShiftCashPayments(client, session),
      client.cashMovement?.findMany({
        where: { session_id: session.id },
        include: { user: true },
        orderBy: { created_at: 'desc' },
      }) ?? Promise.resolve([]),
    ]);

    const safeMovements = manualMovements || [];
    const financials = this.computeShiftFinancials(
      tenant,
      session,
      registerPayments,
      safeMovements,
    );

    const paymentTransactions = registerPayments.map((p: any) => {
      const ref = (p.metadata as any)?.reference || p.gateway_transaction_id || null;
      const { currency: cur, amount, exchangeRate: rate, baseAmount } = this.resolveLineAmounts(
        tenant,
        p,
        financials.baseCurrency,
      );
      const createdAtIso =
        p.created_at instanceof Date ? p.created_at.toISOString() : String(p.created_at || '');

      return {
        id: p.id,
        source: 'FOLIO_PAYMENT' as const,
        kind: 'FOLIO_PAYMENT' as const,
        type: 'INCOME' as const,
        category: 'FOLIO_CASH',
        amount,
        currency: cur,
        exchangeRate: rate,
        baseCurrency: financials.baseCurrency,
        baseAmount,
        method: p.method,
        reference: ref,
        description: ref ? `Cobro en efectivo · ${ref}` : 'Cobro en efectivo de folio',
        operatorName: null,
        deletable: false,
        createdAt: createdAtIso,
        created_at: createdAtIso,
      };
    });

    const movementTransactions = safeMovements.map((m: any) => {
      const { currency: cur, amount, exchangeRate: rate, baseAmount } = this.resolveLineAmounts(
        tenant,
        m,
        financials.baseCurrency,
      );
      const createdAtIso =
        m.created_at instanceof Date ? m.created_at.toISOString() : String(m.created_at || '');

      return {
        id: m.id,
        source: 'MANUAL_MOVEMENT' as const,
        kind: 'MANUAL_MOVEMENT' as const,
        type: m.type as 'INCOME' | 'EXPENSE' | 'WITHDRAWAL',
        category: m.category,
        amount,
        currency: cur,
        exchangeRate: rate,
        baseCurrency: financials.baseCurrency,
        baseAmount,
        method: 'CASH',
        reference: m.reference || null,
        description: m.description,
        operatorName: m.user?.full_name || m.operator_name || null,
        deletable: true,
        createdAt: createdAtIso,
        created_at: createdAtIso,
      };
    });

    const transactions = [...paymentTransactions, ...movementTransactions].sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    return {
      id: session.id,
      cashRegisterId: session.cash_register_id,
      cashRegister: session.cash_register?.name || 'Caja',
      cashRegisterCode: session.cash_register?.code || 'CAJA',
      operatorName:
        session.user?.full_name ||
        (session as any).operator_name ||
        (session as any).operator_email ||
        'Operador',
      currency: financials.baseCurrency,
      openedAt:
        session.opened_at instanceof Date ? session.opened_at.toISOString() : String(session.opened_at),
      openingAmount: financials.openingAmount,
      totalCashCollected: financials.totalCashCollected,
      totalManualIncome: financials.totalManualIncome,
      totalManualExpense: financials.totalManualExpense,
      totalWithdrawals: financials.totalWithdrawals,
      expectedClosingAmount: financials.expectedClosingAmount,
      currentBalance: financials.expectedClosingAmount,
      currencyBreakdown: financials.currencyBreakdown,
      status: session.status,
      transactions,
    };
  }
}
