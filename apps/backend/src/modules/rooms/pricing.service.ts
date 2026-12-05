import { Injectable, NotFoundException } from '@nestjs/common';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext } from '../../core/interfaces';

export interface NightRateBreakdown {
  date: string;
  isWeekend: boolean;
  baseRate: number;
  multiplier: number;
  finalRate: number;
  appliedSeason?: string;
}

export interface QuoteStayDto {
  roomTypeId: string;
  checkInDate: string; // YYYY-MM-DD
  checkOutDate: string; // YYYY-MM-DD
  adultCount?: number;
  childCount?: number;
  isForeigner?: boolean;
  isForeign?: boolean;
  isForeignGuest?: boolean;
  isIgvExempt?: boolean;
  taxMode?: 'GRAVADA' | 'EXEMPT';
}

export interface StayQuoteResponse {
  roomTypeId: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  totalNights: number;
  currency: string;
  nightlyRates: NightRateBreakdown[];
  grossTotal?: number;
  taxMode: 'GRAVADA' | 'EXEMPT';
  taxIncluded?: boolean;
  subtotal: number;
  igvRate: number;
  igvAmount: number;
  totalAmount: number;
  isIgvExempt: boolean;
  appliedSeasons: string[];
}

export type QuoteResult = StayQuoteResponse;

@Injectable()
export class PricingService {
  constructor(private readonly connectionManager: ConnectionManagerService) {}

  /**
   * Calculates night-by-night dynamic rates using:
   * 1. Room Type base price
   * 2. Active Seasons and date multipliers (e.g. High Season 1.35x)
   * 3. Specific Dynamic Rate overrides from database
   * 4. Tax mode (GRAVADA: IGV 18% included vs EXEMPT: Sin IGV)
   */
  async calculateQuote(tenant: ITenantContext, dto: QuoteStayDto): Promise<StayQuoteResponse> {
    const client = await this.connectionManager.getTenantClient(tenant.hotelId);

    // 1. Fetch Room Type (by UUID or code)
    let roomType = await client.roomType.findUnique({
      where: { id: dto.roomTypeId },
    });

    if (!roomType) {
      const codeCandidate = dto.roomTypeId.split('-').pop()?.toUpperCase() || dto.roomTypeId.toUpperCase();
      roomType = await client.roomType.findFirst({
        where: {
          OR: [
            { code: dto.roomTypeId.toUpperCase() },
            { code: codeCandidate },
          ],
        },
      });
    }

    if (!roomType) {
      throw new NotFoundException(`RoomType [${dto.roomTypeId}] not found in tenant database`);
    }

    const basePrice = Number(roomType.base_price);
    const startDate = new Date(dto.checkInDate);
    const endDate = new Date(dto.checkOutDate);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      throw new Error('Invalid date format for checkInDate or checkOutDate (expected YYYY-MM-DD)');
    }

    const totalNights = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)));

    // 2. Fetch Active Seasons and Dynamic Rates
    const [seasons, dynamicRates] = await Promise.all([
      client.season.findMany({ where: { is_active: true } }),
      client.dynamicRate.findMany({ where: { room_type_id: roomType.id } }),
    ]);

    const nightlyRates: NightRateBreakdown[] = [];
    let nightlySum = 0;

    const cur = new Date(startDate);
    for (let i = 0; i < totalNights; i++) {
      const dateStr = cur.toISOString().split('T')[0];
      const dayOfWeek = cur.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
      const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;

      let multiplier = 1.0;
      let appliedSeason: string | undefined;

      // Check dynamic rates table for exact date range match
      const matchingDynamicRate = dynamicRates.find(
        (dr) => dr.start_date <= cur && dr.end_date >= cur,
      );

      let finalRate = basePrice;

      if (matchingDynamicRate) {
        finalRate = Number(matchingDynamicRate.price);
        multiplier = Number((finalRate / basePrice).toFixed(2));
        appliedSeason = 'Tarifa Dinámica Específica';
      } else {
        // Check matching season
        const matchingSeason = seasons.find(
          (s) => s.start_date <= cur && s.end_date >= cur,
        );

        if (matchingSeason) {
          multiplier = Number(matchingSeason.price_multiplier);
          appliedSeason = matchingSeason.name;
        }

        finalRate = Number((basePrice * multiplier).toFixed(2));
      }

      nightlyRates.push({
        date: dateStr,
        isWeekend,
        baseRate: basePrice,
        multiplier,
        finalRate,
        appliedSeason,
      });

      nightlySum += finalRate;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }

    const grossTotal = Number(nightlySum.toFixed(2));
    const appliedSeasons = Array.from(
      new Set(
        nightlyRates
          .map((nr) => nr.appliedSeason)
          .filter((s): s is string => Boolean(s)),
      ),
    );

    // 3. Tax mode & IGV calculation (GRAVADA vs EXEMPT)
    const isForeignGuest = Boolean(dto.isForeigner ?? dto.isForeign ?? dto.isForeignGuest);
    const isIgvExempt =
      dto.taxMode === 'EXEMPT'
        ? true
        : dto.taxMode === 'GRAVADA'
          ? false
          : dto.isIgvExempt !== undefined
            ? Boolean(dto.isIgvExempt)
            : Boolean(isForeignGuest && totalNights < 60);

    const taxMode: 'GRAVADA' | 'EXEMPT' = isIgvExempt ? 'EXEMPT' : 'GRAVADA';
    const igvRate = isIgvExempt ? 0.0 : 0.18;
    const totalAmount = grossTotal;
    const subtotal = isIgvExempt
      ? grossTotal
      : Number((grossTotal / 1.18).toFixed(2));
    const igvAmount = isIgvExempt
      ? 0.0
      : Number((totalAmount - subtotal).toFixed(2));

    return {
      roomTypeId: roomType.id,
      roomTypeName: roomType.name,
      checkInDate: dto.checkInDate,
      checkOutDate: dto.checkOutDate,
      totalNights,
      currency: tenant.currency || 'PEN',
      nightlyRates,
      grossTotal,
      taxMode,
      taxIncluded: !isIgvExempt,
      isIgvExempt,
      subtotal,
      igvRate,
      igvAmount,
      totalAmount,
      appliedSeasons,
    };
  }
}
