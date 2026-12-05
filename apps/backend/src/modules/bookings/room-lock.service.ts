import { Injectable, Logger, ConflictException, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RoomLockService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RoomLockService.name);
  private readonly defaultTtlSeconds = 900; // 15 minutes (900s) atomic hold during booking checkout

  private redisClient: Redis | null = null;
  // In-memory fallback map (mimicking Redis SET NX EX)
  private readonly inMemoryLocks = new Map<string, { token: string; expiresAt: number }>();

  // Lua script to atomically acquire multiple keys (range + individual nights) only if NONE of them exist
  private readonly multiAcquireLockLua = `
    for i = 1, #KEYS do
      if redis.call("exists", KEYS[i]) == 1 then
        return 0
      end
    end
    for i = 1, #KEYS do
      redis.call("set", KEYS[i], ARGV[1], "ex", tonumber(ARGV[2]))
    end
    return 1
  `;

  // Lua script to atomically release multiple keys only if the token matches
  private readonly multiReleaseLockLua = `
    local count = 0
    for i = 1, #KEYS do
      if redis.call("get", KEYS[i]) == ARGV[1] then
        redis.call("del", KEYS[i])
        count = count + 1
      end
    end
    return count
  `;

  // Lua script to atomically extend multiple keys only if the token matches
  private readonly multiExtendLockLua = `
    local count = 0
    for i = 1, #KEYS do
      if redis.call("get", KEYS[i]) == ARGV[1] then
        redis.call("expire", KEYS[i], tonumber(ARGV[2]))
        count = count + 1
      end
    end
    return count
  `;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    try {
      const host = this.configService.get<string>('REDIS_HOST') || 'localhost';
      const port = parseInt(this.configService.get<string>('REDIS_PORT') || '6379', 10);
      const password = this.configService.get<string>('REDIS_PASSWORD') || 'redis_secure_pass123';

      this.redisClient = new Redis({
        host,
        port,
        password,
        lazyConnect: true,
        maxRetriesPerRequest: 3,
        enableOfflineQueue: false,
        retryStrategy: (times) => {
          if (times > 3) return null;
          return Math.min(times * 100, 1000);
        },
      });

      await this.redisClient.connect();
      this.logger.log(`Connected successfully to Redis 7 (${host}:${port}) for atomic anti-overbooking room locks.`);
    } catch (err: any) {
      this.logger.warn(`Redis connection failed for room locks (${err.message}). Using in-memory fallback.`);
      this.redisClient = null;
    }
  }

  /**
   * Builds the standardized atomic lock key:
   * lock:hotel:{hotelId}:room:{roomId}:{checkIn}_{checkOut}
   */
  public buildLockKey(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
  ): string {
    return `lock:hotel:${hotelId}:room:${roomId}:${checkInDate}_${checkOutDate}`;
  }

  /**
   * Generates per-night lock keys to prevent overlapping interval collisions:
   * lock:hotel:{hotelId}:room:{roomId}:night:{YYYY-MM-DD}
   */
  public getNightKeys(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
  ): string[] {
    const keys: string[] = [];
    const start = new Date(checkInDate);
    const end = new Date(checkOutDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      return keys;
    }
    const cur = new Date(start);
    while (cur < end) {
      const dateStr = cur.toISOString().split('T')[0];
      keys.push(`lock:hotel:${hotelId}:room:${roomId}:night:${dateStr}`);
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return keys;
  }

  /**
   * Returns all keys (range key + per-night keys) associated with a stay
   */
  public getAllLockKeys(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
  ): string[] {
    const rangeKey = this.buildLockKey(hotelId, roomId, checkInDate, checkOutDate);
    const nightKeys = this.getNightKeys(hotelId, roomId, checkInDate, checkOutDate);
    return [rangeKey, ...nightKeys];
  }

  /**
   * Acquires atomic lock for a room in date range across all covered nights.
   * Uses an atomic Lua script in Redis so either all nights are locked or none are.
   * TTL: default 900 seconds (15 minutes)
   */
  async acquireLock(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
    lockToken: string,
    ttlSeconds = this.defaultTtlSeconds,
  ): Promise<boolean> {
    const allKeys = this.getAllLockKeys(hotelId, roomId, checkInDate, checkOutDate);

    // 1. Try Redis Atomic Multi-Key Lua script
    if (this.redisClient) {
      try {
        const result = await this.redisClient.eval(
          this.multiAcquireLockLua,
          allKeys.length,
          ...allKeys,
          lockToken,
          ttlSeconds,
        );

        if (result === 1) {
          this.logger.log(
            `Acquired Redis atomic lock on ${allKeys.length} keys for [${allKeys[0]}] for ${ttlSeconds}s (Token: ${lockToken.slice(0, 8)}...)`,
          );
          return true;
        } else {
          this.logger.warn(`Redis lock collision: ${allKeys[0]} or overlapping nights already locked`);
          throw new ConflictException(
            `Habitación ${roomId} bloqueada temporalmente por otro proceso de reserva. Intente nuevamente en unos minutos.`,
          );
        }
      } catch (err: any) {
        if (err instanceof ConflictException) throw err;
        this.logger.warn(`Redis command failed, falling back to in-memory: ${err.message}`);
      }
    }

    // 2. In-memory fallback
    const now = Date.now();
    for (const key of allKeys) {
      const existing = this.inMemoryLocks.get(key);
      if (existing && existing.expiresAt > now) {
        this.logger.warn(`In-memory lock collision on [${key}]`);
        throw new ConflictException(
          `Habitación ${roomId} reservada temporalmente por otro huésped. Por favor seleccione otra habitación o espere unos minutos.`,
        );
      }
    }

    for (const key of allKeys) {
      this.inMemoryLocks.set(key, {
        token: lockToken,
        expiresAt: now + ttlSeconds * 1000,
      });
    }

    this.logger.log(`Acquired in-memory lock on ${allKeys.length} keys for [${allKeys[0]}] for ${ttlSeconds}s`);
    return true;
  }

  /**
   * Checks whether a room is currently locked for a given date range or any covered night.
   */
  async isRoomLocked(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
  ): Promise<boolean> {
    const allKeys = this.getAllLockKeys(hotelId, roomId, checkInDate, checkOutDate);

    if (this.redisClient) {
      try {
        const existsCount = await this.redisClient.exists(...allKeys);
        return existsCount > 0;
      } catch (err: any) {
        this.logger.warn(`Redis exists check failed, falling back to memory: ${err.message}`);
      }
    }

    const now = Date.now();
    for (const key of allKeys) {
      const existing = this.inMemoryLocks.get(key);
      if (existing) {
        if (existing.expiresAt > now) {
          return true;
        }
        this.inMemoryLocks.delete(key);
      }
    }

    return false;
  }

  /**
   * Extends the TTL of an active lock if the caller holds the valid token.
   * Uses an atomic Lua script in Redis across all keys.
   */
  async extendLock(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
    lockToken: string,
    ttlSeconds = this.defaultTtlSeconds,
  ): Promise<boolean> {
    const allKeys = this.getAllLockKeys(hotelId, roomId, checkInDate, checkOutDate);

    if (this.redisClient) {
      try {
        const res = await this.redisClient.eval(
          this.multiExtendLockLua,
          allKeys.length,
          ...allKeys,
          lockToken,
          ttlSeconds,
        );
        const count = Number(res);
        if (count > 0) {
          this.logger.log(`Extended Redis lock on ${count} keys for [${allKeys[0]}] by ${ttlSeconds}s`);
          return true;
        }
        return false;
      } catch (err: any) {
        this.logger.warn(`Redis extend lock failed: ${err.message}`);
      }
    }

    let anyExtended = false;
    const now = Date.now();
    for (const key of allKeys) {
      const existing = this.inMemoryLocks.get(key);
      if (existing && existing.token === lockToken && existing.expiresAt > now) {
        existing.expiresAt = now + ttlSeconds * 1000;
        anyExtended = true;
      }
    }

    if (anyExtended) {
      this.logger.log(`Extended in-memory lock on [${allKeys[0]}] by ${ttlSeconds}s`);
    }
    return anyExtended;
  }

  /**
   * Releases atomic lock safely using token ownership check (Lua script in Redis) across all keys.
   */
  async releaseLock(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
    lockToken: string,
  ): Promise<boolean> {
    const allKeys = this.getAllLockKeys(hotelId, roomId, checkInDate, checkOutDate);

    if (this.redisClient) {
      try {
        const res = await this.redisClient.eval(
          this.multiReleaseLockLua,
          allKeys.length,
          ...allKeys,
          lockToken,
        );
        const count = Number(res);
        if (count > 0) {
          this.logger.log(`Released Redis atomic lock on ${count} keys for [${allKeys[0]}]`);
          return true;
        }
        return false;
      } catch (err: any) {
        this.logger.warn(`Redis release lock failed: ${err.message}`);
      }
    }

    let anyReleased = false;
    for (const key of allKeys) {
      const existing = this.inMemoryLocks.get(key);
      if (existing && (existing.token === lockToken || lockToken === 'any')) {
        this.inMemoryLocks.delete(key);
        anyReleased = true;
      }
    }

    if (anyReleased) {
      this.logger.log(`Released in-memory lock on [${allKeys[0]}]`);
    }
    return anyReleased;
  }

  /**
   * Gets the remaining TTL in seconds for an active lock.
   */
  async getRemainingTtl(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
  ): Promise<number> {
    const lockKey = this.buildLockKey(hotelId, roomId, checkInDate, checkOutDate);

    if (this.redisClient) {
      try {
        return await this.redisClient.ttl(lockKey);
      } catch (err: any) {
        this.logger.warn(`Redis TTL check failed: ${err.message}`);
      }
    }

    const existing = this.inMemoryLocks.get(lockKey);
    if (existing && existing.expiresAt > Date.now()) {
      return Math.max(0, Math.floor((existing.expiresAt - Date.now()) / 1000));
    }

    return -2; // Key does not exist
  }

  /**
   * Unconditionally releases lock (used in testing and supervisor resets)
   */
  async forceReleaseLock(
    hotelId: string,
    roomId: string,
    checkInDate: string,
    checkOutDate: string,
  ): Promise<boolean> {
    const allKeys = this.getAllLockKeys(hotelId, roomId, checkInDate, checkOutDate);
    if (this.redisClient) {
      await this.redisClient.del(...allKeys).catch(() => {});
    }
    for (const key of allKeys) {
      this.inMemoryLocks.delete(key);
    }
    return true;
  }

  async onModuleDestroy() {
    if (this.redisClient) {
      try {
        await this.redisClient.quit();
        this.logger.log('Redis client disconnected gracefully.');
      } catch {}
    }
  }
}
