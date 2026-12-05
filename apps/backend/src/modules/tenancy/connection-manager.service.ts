import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import {
  ControlPrismaClient,
  TenantPrismaClient,
  buildTenantDatabaseUrl,
} from '@hotel-pms/database';
import { CryptoService } from '../../core/security/crypto.service';
import { IHotelCurrency, ITenantContext } from '../../core/interfaces';
import { getDefaultCurrencyMeta, sortCurrenciesByPriority } from '../currencies/currencies.constants';

interface PoolEntry {
  client: TenantPrismaClient;
  lastAccessedAt: number;
  databaseUrl: string;
}

@Injectable()
export class ConnectionManagerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConnectionManagerService.name);

  // Pool of active tenant database client instances
  private readonly clientPool = new Map<string, PoolEntry>();

  // Control Plane client singleton
  private readonly controlPrisma: ControlPrismaClient;

  // Optional Redis client for tenant routing configuration caching
  private redisClient: Redis | null = null;

  // Eviction timer
  private evictionTimer: NodeJS.Timeout | null = null;
  private readonly idleTimeoutMs: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly cryptoService: CryptoService,
  ) {
    const defaultPort = process.env.POSTGRES_PORT || '5433';
    const controlUrl =
      this.configService.get<string>('CONTROL_DATABASE_URL') ||
      this.configService.get<string>('CONTROL_PLANE_DATABASE_URL') ||
      process.env.CONTROL_DATABASE_URL ||
      `postgresql://pms_admin:pms_secure_pass123@localhost:${defaultPort}/pms_global_control?schema=public`;

    this.controlPrisma = new ControlPrismaClient({
      datasources: { db: { url: controlUrl } },
    });

    this.idleTimeoutMs = parseInt(
      this.configService.get<string>('TENANT_DB_IDLE_TIMEOUT_MS') || '300000',
      10,
    );
  }

  async onModuleInit() {
    // Initialize Redis client gracefully
    try {
      const host = this.configService.get<string>('REDIS_HOST') || 'localhost';
      const port = parseInt(this.configService.get<string>('REDIS_PORT') || '6379', 10);
      const password = this.configService.get<string>('REDIS_PASSWORD') || undefined;

      this.redisClient = new Redis({
        host,
        port,
        password,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      });

      await this.redisClient.connect().catch((err) => {
        this.logger.warn(`Redis not available (${err.message}). Using in-memory caching.`);
        this.redisClient = null;
      });

      if (this.redisClient) {
        this.logger.log('Redis connected successfully for tenant config caching');
      }
    } catch (err: any) {
      this.logger.warn(`Redis initialization skipped: ${err.message}`);
      this.redisClient = null;
    }

    // Schedule connection eviction for idle clients
    this.evictionTimer = setInterval(() => {
      this.evictIdleConnections();
    }, 15000);
  }

  /**
   * Resolves tenant connection context through Redis -> Control DB -> Fallback defaults
   */
  async resolveTenantContext(hotelIdentifier: string): Promise<ITenantContext> {
    if (!hotelIdentifier) {
      throw new NotFoundException('Hotel tenant identifier cannot be empty');
    }

    const cleanId = hotelIdentifier.toLowerCase().trim();
    const redisKey = `tenant:config:${cleanId}`;

    // 1. Check Redis cache
    if (this.redisClient) {
      try {
        const cached = await this.redisClient.get(redisKey);
        if (cached) {
          return JSON.parse(cached) as ITenantContext;
        }
      } catch (redisErr: any) {
        this.logger.debug(`Redis get failed: ${redisErr.message}`);
      }
    }

    // 2. Query Control Plane Database
    try {
      const hotel = await this.controlPrisma.hotel.findFirst({
        where: {
          OR: [
            { id: cleanId },
            { code: { equals: cleanId, mode: 'insensitive' } },
            { name: { contains: cleanId, mode: 'insensitive' } },
          ],
        },
        include: {
          company: true,
          tenant_mapping: true,
          currencies: {
            where: { is_active: true },
            include: { currency: true },
          },
        },
      });

      if (hotel && hotel.tenant_mapping) {
        const mapping = hotel.tenant_mapping;
        let decryptedPassword = mapping.db_password_encrypted;

        try {
          decryptedPassword = this.cryptoService.decrypt(mapping.db_password_encrypted);
        } catch (decryptErr: any) {
          this.logger.warn(`Failed decrypting password for hotel ${hotel.code}: ${decryptErr.message}`);
        }

        const databaseUrl = buildTenantDatabaseUrl({
          hotelId: hotel.id,
          dbHost: mapping.db_host,
          dbPort: mapping.db_port,
          dbName: mapping.db_name,
          dbUser: mapping.db_user,
          dbPassword: decryptedPassword,
          sslMode: mapping.ssl_mode,
          poolMin: mapping.pool_min,
          poolMax: mapping.pool_max,
        });

        const baseCode = (hotel.default_currency || 'PEN').toUpperCase();
        const mappedCurrencies: IHotelCurrency[] =
          hotel.currencies && hotel.currencies.length > 0
            ? sortCurrenciesByPriority(
                hotel.currencies.map((hc: any) => {
                  const meta = getDefaultCurrencyMeta(hc.currency_code);
                  return {
                    code: hc.currency_code,
                    name: hc.currency?.name || meta.name,
                    symbol: hc.currency?.symbol || meta.symbol,
                    isDefault: Boolean(hc.is_default || hc.currency_code === baseCode),
                    exchangeRate: Number(hc.exchange_rate ?? 1.0),
                    isActive: hc.is_active !== false,
                    useOfficialRate: hc.use_official_rate !== false,
                  };
                }),
              ).sort((a, b) => (a.isDefault === b.isDefault ? 0 : a.isDefault ? -1 : 1))
            : [
                {
                  code: baseCode,
                  name: getDefaultCurrencyMeta(baseCode).name,
                  symbol: getDefaultCurrencyMeta(baseCode).symbol,
                  isDefault: true,
                  exchangeRate: 1.0,
                  isActive: true,
                },
              ];

        const settingsObj = (hotel.settings as Record<string, any>) || {};
        const context: ITenantContext = {
          tenantId: hotel.id,
          hotelId: hotel.id,
          hotelCode: hotel.code,
          hotelName: hotel.name,
          databaseUrl,
          companyId: hotel.company_id,
          companyName: hotel.company?.razon_social,
          companyRuc: hotel.company?.ruc || undefined,
          hotelRuc: hotel.ruc || hotel.company?.ruc || undefined,
          address: hotel.address || hotel.company?.address || undefined,
          sunatSeries: {
            factura: settingsObj.sunatSeries?.factura || 'F001',
            boleta: settingsObj.sunatSeries?.boleta || 'B001',
          },
          currency: baseCode,
          defaultCurrency: baseCode,
          supportedCurrencies: mappedCurrencies.map((c) => c.code),
          currencies: mappedCurrencies,
          timezone: hotel.timezone,
        };

        // Cache in Redis (TTL: 1 hour)
        if (this.redisClient) {
          await this.redisClient.setex(redisKey, 3600, JSON.stringify(context)).catch(() => {});
          if (hotel.id !== cleanId) {
            await this.redisClient.setex(`tenant:config:${hotel.id}`, 3600, JSON.stringify(context)).catch(() => {});
          }
          if (hotel.code.toLowerCase() !== cleanId) {
            await this.redisClient.setex(`tenant:config:${hotel.code.toLowerCase()}`, 3600, JSON.stringify(context)).catch(() => {});
          }
        }

        return context;
      }
    } catch (dbErr: any) {
      this.logger.warn(`Control Plane query failed for hotel [${cleanId}]: ${dbErr.message}`);
    }

    // 3. Strict Control Plane enforcement: no hardcoded demo hotel fallbacks
    throw new NotFoundException(
      `Sede hotelera '${hotelIdentifier}' no encontrada o sin base de datos aprovisionada en el plano de control`,
    );
  }

  /**
   * Retrieves or instantiates an isolated TenantPrismaClient instance for a given hotel
   */
  async getTenantClient(hotelId: string): Promise<TenantPrismaClient> {
    const context = await this.resolveTenantContext(hotelId);
    const existing = this.clientPool.get(context.hotelId);

    if (existing) {
      existing.lastAccessedAt = Date.now();
      return existing.client;
    }

    this.logger.log(`Creating new TenantPrismaClient for [${context.hotelId}] -> ${context.databaseUrl}`);
    const client = new TenantPrismaClient({
      datasources: { db: { url: context.databaseUrl } },
    });

    this.clientPool.set(context.hotelId, {
      client,
      lastAccessedAt: Date.now(),
      databaseUrl: context.databaseUrl,
    });

    return client;
  }

  /**
   * Access the Control Plane Prisma Client directly
   */
  getControlClient(): ControlPrismaClient {
    return this.controlPrisma;
  }

  /**
   * Invalidates cached tenant routing/currency config in Redis
   */
  async invalidateTenantCache(identifiers: string[]): Promise<void> {
    if (!this.redisClient) return;
    for (const rawId of identifiers) {
      if (!rawId) continue;
      const cleanId = rawId.toLowerCase().trim();
      await this.redisClient.del(`tenant:config:${cleanId}`).catch(() => {});
    }
  }

  /**
   * Disconnects and removes any pooled TenantPrismaClient for a hotel and invalidates its Redis cache
   */
  async evictHotelConnection(hotelId: string, hotelCode?: string): Promise<void> {
    const keysToCheck = new Set<string>();
    if (hotelId) {
      keysToCheck.add(hotelId);
      keysToCheck.add(hotelId.toLowerCase().trim());
    }
    if (hotelCode) {
      keysToCheck.add(hotelCode);
      keysToCheck.add(hotelCode.toLowerCase().trim());
    }

    for (const key of keysToCheck) {
      const entry = this.clientPool.get(key);
      if (entry) {
        try {
          await entry.client.$disconnect();
          this.logger.log(`Evicted & disconnected TenantPrismaClient for [${key}]`);
        } catch (err: any) {
          this.logger.warn(`Error disconnecting client during eviction [${key}]: ${err.message}`);
        }
        this.clientPool.delete(key);
      }
    }

    await this.invalidateTenantCache(Array.from(keysToCheck));
  }

  /**
   * Evicts connections that exceeded the idle timeout
   */
  private async evictIdleConnections() {
    const now = Date.now();
    for (const [hotelId, entry] of this.clientPool.entries()) {
      if (now - entry.lastAccessedAt > this.idleTimeoutMs) {
        this.logger.log(`Evicting idle TenantPrismaClient connection for [${hotelId}]`);
        try {
          await entry.client.$disconnect();
        } catch (e: any) {
          this.logger.warn(`Error disconnecting client for [${hotelId}]: ${e.message}`);
        }
        this.clientPool.delete(hotelId);
      }
    }
  }

  async onModuleDestroy() {
    this.logger.log('Closing all active tenant database connection pools and Control Plane connection...');
    if (this.evictionTimer) {
      clearInterval(this.evictionTimer);
      this.evictionTimer = null;
    }

    for (const [hotelId, entry] of this.clientPool.entries()) {
      try {
        await entry.client.$disconnect();
        this.logger.log(`Disconnected client for [${hotelId}]`);
      } catch (e: any) {
        this.logger.warn(`Error disconnecting client for [${hotelId}]: ${e.message}`);
      }
    }
    this.clientPool.clear();

    try {
      await this.controlPrisma.$disconnect();
    } catch {}

    if (this.redisClient) {
      try {
        await this.redisClient.quit();
      } catch {}
    }
  }
}
