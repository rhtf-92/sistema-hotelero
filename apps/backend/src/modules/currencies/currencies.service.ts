import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { IHotelCurrency } from '../../core/interfaces';
import {
  DEFAULT_CURRENCY_CATALOG,
  getDefaultCurrencyMeta,
  sortCurrenciesByPriority,
} from './currencies.constants';
import { ConvertCurrencyDto, UpdateCurrencyDto } from './dto/currency.dto';

export interface CurrencyDto {
  id: string;
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  exchangeRateToPen: number;
  buyRateToPen: number | null;
  sellRateToPen: number | null;
  rateSource: string;
  lastSyncedAt: string | null;
  isActive: boolean;
  isSystem: boolean;
}

export interface CurrencyConversionResult {
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  exchangeRate: number;
  convertedAmount: number;
  roundedAmount: number;
}

export interface CurrencySyncResult {
  syncedAt: string;
  sources: string[];
  updatedCount: number;
  currencies: CurrencyDto[];
  errors: string[];
}

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const SUNAT_URL = 'https://api.apis.net.pe/v1/tipo-cambio-sunat';
const OPEN_ER_URL = 'https://open.er-api.com/v6/latest/PEN';

@Injectable()
export class CurrenciesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CurrenciesService.name);
  private syncTimer: NodeJS.Timeout | null = null;

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    // Background check on startup: sync if last_synced_at is missing or older than 6h
    void this.syncIfStale().catch((err: any) => {
      this.logger.warn(`Initial background FX sync check failed: ${err?.message}`);
    });

    this.syncTimer = setInterval(() => {
      void this.syncOfficialRates().catch((err: any) => {
        this.logger.warn(`Scheduled FX sync failed: ${err?.message}`);
      });
    }, SIX_HOURS_MS);

    if (typeof this.syncTimer.unref === 'function') {
      this.syncTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
  }

  private async syncIfStale(): Promise<void> {
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      const nonPenCurrencies = await controlPrisma.currency.findMany({
        where: { is_active: true, code: { not: 'PEN' } },
        select: { last_synced_at: true },
      });

      const cutoff = Date.now() - SIX_HOURS_MS;
      const needsSync =
        nonPenCurrencies.length === 0 ||
        nonPenCurrencies.some(
          (c) => !c.last_synced_at || new Date(c.last_synced_at).getTime() < cutoff,
        );

      if (needsSync) {
        this.logger.log('FX rates stale or unsynced on startup. Triggering official rate sync...');
        await this.syncOfficialRates();
      }
    } catch (err: any) {
      this.logger.debug(`Skipped startup stale FX check: ${err?.message}`);
    }
  }

  private async fetchJsonWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  private mapCurrency(c: any): CurrencyDto {
    const lastSyncedRaw = c.last_synced_at ?? c.lastSyncedAt ?? null;
    return {
      id: c.id || `curr-${c.code.toLowerCase()}`,
      code: c.code,
      name: c.name,
      symbol: c.symbol,
      decimalPlaces: Number(c.decimal_places ?? c.decimalPlaces ?? 2),
      exchangeRateToPen: Number(c.exchange_rate_to_pen ?? c.exchangeRateToPen ?? 1.0),
      buyRateToPen:
        c.buy_rate_to_pen !== undefined && c.buy_rate_to_pen !== null
          ? Number(c.buy_rate_to_pen)
          : c.buyRateToPen !== undefined && c.buyRateToPen !== null
            ? Number(c.buyRateToPen)
            : null,
      sellRateToPen:
        c.sell_rate_to_pen !== undefined && c.sell_rate_to_pen !== null
          ? Number(c.sell_rate_to_pen)
          : c.sellRateToPen !== undefined && c.sellRateToPen !== null
            ? Number(c.sellRateToPen)
            : null,
      rateSource: c.rate_source ?? c.rateSource ?? 'SYSTEM_DEFAULT',
      lastSyncedAt: lastSyncedRaw
        ? lastSyncedRaw instanceof Date
          ? lastSyncedRaw.toISOString()
          : String(lastSyncedRaw)
        : null,
      isActive: c.is_active ?? c.isActive ?? true,
      isSystem: c.is_system ?? c.isSystem ?? true,
    };
  }

  async listCurrencies(includeInactive = false): Promise<CurrencyDto[]> {
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      const rows = await controlPrisma.currency.findMany({
        where: includeInactive ? {} : { is_active: true },
      });

      if (rows && rows.length > 0) {
        return sortCurrenciesByPriority(rows.map((r) => this.mapCurrency(r)));
      }
    } catch (err: any) {
      this.logger.warn(`Could not query currencies from Control DB, using catalog fallback: ${err.message}`);
    }

    return sortCurrenciesByPriority(
      DEFAULT_CURRENCY_CATALOG.filter((c) => includeInactive || c.isActive).map((c) =>
        this.mapCurrency(c),
      ),
    );
  }

  /**
   * Synchronizes official exchange rates from:
   * 1. SUNAT / SBS Perú (USD compra/venta oficial)
   * 2. Open ER API (EUR, CLP, COP, BRL, MXN + USD fallback)
   * Propagates updated rates to all hotel_currencies with use_official_rate = true
   * while strictly preserving manual overrides (use_official_rate = false).
   */
  async syncOfficialRates(): Promise<CurrencySyncResult> {
    const syncedAt = new Date();
    const sources: string[] = [];
    const errors: string[] = [];
    const updates = new Map<
      string,
      {
        exchange_rate_to_pen: number;
        buy_rate_to_pen: number | null;
        sell_rate_to_pen: number | null;
        rate_source: string;
      }
    >();

    // 1. SUNAT Official USD Rate (Perú)
    let sunatUsdUpdated = false;
    try {
      const sunatData = await this.fetchJsonWithTimeout(SUNAT_URL);
      const compra = Number(sunatData?.compra ?? sunatData?.precioCompra);
      const venta = Number(sunatData?.venta ?? sunatData?.precioVenta);

      if (!isNaN(venta) && venta > 0) {
        const safeCompra = !isNaN(compra) && compra > 0 ? Number(compra.toFixed(6)) : Number(venta.toFixed(6));
        const safeVenta = Number(venta.toFixed(6));
        updates.set('USD', {
          exchange_rate_to_pen: safeVenta,
          buy_rate_to_pen: safeCompra,
          sell_rate_to_pen: safeVenta,
          rate_source: 'SUNAT',
        });
        sunatUsdUpdated = true;
        sources.push('SUNAT');
        this.logger.log(`SUNAT official USD rate fetched: compra=${safeCompra}, venta=${safeVenta}`);
      } else {
        errors.push('SUNAT devolvió un payload sin valor válido de venta para USD');
      }
    } catch (err: any) {
      const msg = `Error consultando SUNAT (${SUNAT_URL}): ${err?.message || 'timeout'}`;
      this.logger.warn(msg);
      errors.push(msg);
    }

    // 2. Open ER API (EUR, CLP, COP, BRL, MXN, and USD fallback if SUNAT failed)
    try {
      const erData = await this.fetchJsonWithTimeout(OPEN_ER_URL);
      const rates: Record<string, number> = erData?.rates || {};
      const targetCodes = ['EUR', 'CLP', 'COP', 'BRL', 'MXN'];
      if (!sunatUsdUpdated) {
        targetCodes.unshift('USD');
      }

      let erHits = 0;
      for (const code of targetCodes) {
        const ratePerPen = Number(rates[code]);
        if (!isNaN(ratePerPen) && ratePerPen > 0) {
          const rateToPen = Number((1 / ratePerPen).toFixed(6));
          updates.set(code, {
            exchange_rate_to_pen: rateToPen,
            buy_rate_to_pen: null,
            sell_rate_to_pen: null,
            rate_source: 'OPEN_ER_API',
          });
          erHits++;
        }
      }

      if (erHits > 0) {
        sources.push('OPEN_ER_API');
        this.logger.log(`Open ER API fetched ${erHits} currency rates relative to PEN`);
      } else {
        errors.push('Open ER API no devolvió tasas válidas para las monedas configuradas');
      }
    } catch (err: any) {
      const msg = `Error consultando Open ER API (${OPEN_ER_URL}): ${err?.message || 'timeout'}`;
      this.logger.warn(msg);
      errors.push(msg);
    }

    // 3. Persist updated rates in PostgreSQL & propagate to hotel_currencies(use_official_rate=true)
    let updatedCount = 0;
    const controlPrisma = this.connectionManager.getControlClient();

    if (updates.size > 0) {
      try {
        const existingCurrencies = await controlPrisma.currency.findMany();
        const existingByCode = new Map<string, any>(
          existingCurrencies.map((c: any) => [c.code.toUpperCase(), c]),
        );

        for (const [code, data] of updates.entries()) {
          if (!existingByCode.has(code)) continue;
          await controlPrisma.currency.update({
            where: { code },
            data: {
              exchange_rate_to_pen: data.exchange_rate_to_pen,
              buy_rate_to_pen: data.buy_rate_to_pen,
              sell_rate_to_pen: data.sell_rate_to_pen,
              rate_source: data.rate_source,
              last_synced_at: syncedAt,
            },
          });
          existingByCode.set(code, {
            ...existingByCode.get(code),
            exchange_rate_to_pen: data.exchange_rate_to_pen,
          });
          updatedCount++;
        }

        // Update PEN timestamp as reference base
        if (existingByCode.has('PEN')) {
          await controlPrisma.currency.update({
            where: { code: 'PEN' },
            data: {
              exchange_rate_to_pen: 1.0,
              buy_rate_to_pen: 1.0,
              sell_rate_to_pen: 1.0,
              last_synced_at: syncedAt,
            },
          });
        }

        // Propagate relative rates to hotel_currencies where use_official_rate = true
        if (controlPrisma.hotelCurrency?.findMany) {
          const officialHotelCurrencies = await controlPrisma.hotelCurrency.findMany({
            where: {
              is_active: true,
              use_official_rate: true,
            },
            include: {
              hotel: {
                select: { id: true, code: true, default_currency: true },
              },
            },
          });

          const affectedHotelIdentifiers = new Set<string>();

          for (const hc of officialHotelCurrencies) {
            const baseCode = (hc.hotel?.default_currency || 'PEN').toUpperCase();
            const currCode = hc.currency_code.toUpperCase();
            const nextRate =
              hc.is_default || currCode === baseCode
                ? 1.0
                : Number(
                    (
                      Number(existingByCode.get(currCode)?.exchange_rate_to_pen ?? getDefaultCurrencyMeta(currCode).exchangeRateToPen) /
                      Number(existingByCode.get(baseCode)?.exchange_rate_to_pen ?? getDefaultCurrencyMeta(baseCode).exchangeRateToPen)
                    ).toFixed(6),
                  );

            await controlPrisma.hotelCurrency.update({
              where: { id: hc.id },
              data: { exchange_rate: nextRate },
            });

            if (hc.hotel?.id) affectedHotelIdentifiers.add(hc.hotel.id);
            if (hc.hotel?.code) affectedHotelIdentifiers.add(hc.hotel.code);
          }

          if (
            affectedHotelIdentifiers.size > 0 &&
            typeof this.connectionManager.invalidateTenantCache === 'function'
          ) {
            await this.connectionManager.invalidateTenantCache(Array.from(affectedHotelIdentifiers));
          }
        }
      } catch (dbErr: any) {
        const msg = `Error persistiendo tasas oficiales en BD: ${dbErr?.message}`;
        this.logger.error(msg);
        errors.push(msg);
      }
    }

    const currencies = await this.listCurrencies(false);

    return {
      syncedAt: syncedAt.toISOString(),
      sources,
      updatedCount,
      currencies,
      errors,
    };
  }

  async updateCurrency(code: string, dto: UpdateCurrencyDto): Promise<CurrencyDto> {
    const normalizedCode = (code || '').trim().toUpperCase();
    if (!normalizedCode) {
      throw new BadRequestException('El código de moneda es obligatorio');
    }

    const controlPrisma = this.connectionManager.getControlClient();
    const existing = await controlPrisma.currency.findUnique({
      where: { code: normalizedCode },
    });

    if (!existing) {
      throw new NotFoundException(`Moneda '${normalizedCode}' no encontrada en el catálogo`);
    }

    const rate = dto.exchangeRateToPen ?? dto.exchange_rate_to_pen;
    const isActive = dto.isActive !== undefined ? dto.isActive : dto.is_active;

    if (normalizedCode === 'PEN' && isActive === false) {
      throw new BadRequestException('No se puede desactivar la moneda base del catálogo (PEN)');
    }

    const updateData: any = {};
    if (rate !== undefined) {
      if (rate <= 0) {
        throw new BadRequestException('El tipo de cambio debe ser mayor a 0');
      }
      updateData.exchange_rate_to_pen = rate;
      updateData.rate_source = 'MANUAL';
    }
    if (isActive !== undefined) updateData.is_active = isActive;
    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.symbol !== undefined) updateData.symbol = dto.symbol.trim();
    if (dto.decimalPlaces !== undefined) updateData.decimal_places = dto.decimalPlaces;

    const updated = await controlPrisma.currency.update({
      where: { code: normalizedCode },
      data: updateData,
    });

    return this.mapCurrency(updated);
  }

  async convert(dto: ConvertCurrencyDto): Promise<CurrencyConversionResult> {
    const amount = Number(dto.amount);
    if (isNaN(amount) || amount < 0) {
      throw new BadRequestException('El monto (amount) debe ser un número mayor o igual a 0');
    }

    const fromCurrency = (dto.fromCurrency || '').trim().toUpperCase();
    const toCurrency = (dto.toCurrency || '').trim().toUpperCase();

    if (!fromCurrency || !toCurrency) {
      throw new BadRequestException('fromCurrency y toCurrency son obligatorios');
    }

    if (fromCurrency === toCurrency) {
      return {
        amount,
        fromCurrency,
        toCurrency,
        exchangeRate: 1,
        convertedAmount: Number(amount.toFixed(6)),
        roundedAmount: Number(amount.toFixed(2)),
      };
    }

    const controlPrisma = this.connectionManager.getControlClient();

    // 1. Try hotel-specific exchange rates if hotelId is provided
    if (dto.hotelId) {
      try {
        const hotel = await controlPrisma.hotel.findFirst({
          where: {
            OR: [
              { id: dto.hotelId },
              { code: { equals: dto.hotelId, mode: 'insensitive' } },
            ],
          },
          include: {
            currencies: {
              where: { is_active: true },
              include: { currency: true },
            },
          },
        });

        if (hotel?.currencies && hotel.currencies.length > 0) {
          const fromEntry = hotel.currencies.find((hc) => hc.currency_code === fromCurrency);
          const toEntry = hotel.currencies.find((hc) => hc.currency_code === toCurrency);

          if (fromEntry && toEntry) {
            const fromRate = Number(fromEntry.exchange_rate);
            const toRate = Number(toEntry.exchange_rate);
            if (fromRate > 0 && toRate > 0) {
              const rate = fromRate / toRate;
              const converted = amount * rate;
              return {
                amount,
                fromCurrency,
                toCurrency,
                exchangeRate: Number(rate.toFixed(6)),
                convertedAmount: Number(converted.toFixed(6)),
                roundedAmount: Number(converted.toFixed(2)),
              };
            }
          }
        }
      } catch (err: any) {
        this.logger.debug(`Hotel-specific currency lookup skipped for [${dto.hotelId}]: ${err.message}`);
      }
    }

    // 2. Use global Control Plane Currency catalog (fallback to default catalog)
    const catalog = await this.listCurrencies(true);
    const fromMeta = catalog.find((c) => c.code === fromCurrency);
    const toMeta = catalog.find((c) => c.code === toCurrency);

    if (!fromMeta) {
      throw new BadRequestException(`Moneda origen no soportada: '${fromCurrency}'`);
    }
    if (!toMeta) {
      throw new BadRequestException(`Moneda destino no soportada: '${toCurrency}'`);
    }

    const rate = fromMeta.exchangeRateToPen / toMeta.exchangeRateToPen;
    const converted = amount * rate;

    return {
      amount,
      fromCurrency,
      toCurrency,
      exchangeRate: Number(rate.toFixed(6)),
      convertedAmount: Number(converted.toFixed(6)),
      roundedAmount: Number(converted.toFixed(2)),
    };
  }

  /**
   * Resolves conversion rate between two currencies given optional hotel currency configs.
   */
  resolveRateFromHotelCurrencies(
    fromCurrency: string,
    toCurrency: string,
    hotelCurrencies?: IHotelCurrency[],
  ): number {
    const from = (fromCurrency || 'PEN').toUpperCase().trim();
    const to = (toCurrency || 'PEN').toUpperCase().trim();
    if (from === to) return 1.0;

    if (hotelCurrencies && hotelCurrencies.length > 0) {
      const fromEntry = hotelCurrencies.find((c) => c.code.toUpperCase() === from);
      const toEntry = hotelCurrencies.find((c) => c.code.toUpperCase() === to);
      if (fromEntry && toEntry && fromEntry.exchangeRate > 0 && toEntry.exchangeRate > 0) {
        return Number((fromEntry.exchangeRate / toEntry.exchangeRate).toFixed(6));
      }
    }

    const fromDefault = getDefaultCurrencyMeta(from);
    const toDefault = getDefaultCurrencyMeta(to);
    return Number((fromDefault.exchangeRateToPen / toDefault.exchangeRateToPen).toFixed(6));
  }
}
