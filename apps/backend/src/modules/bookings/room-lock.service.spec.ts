import { ConfigService } from '@nestjs/config';
import { ConflictException } from '@nestjs/common';
import { RoomLockService } from './room-lock.service';

describe('RoomLockService', () => {
  let service: RoomLockService;

  beforeEach(() => {
    const configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'REDIS_HOST') return 'localhost';
        if (key === 'REDIS_PORT') return '6379';
        if (key === 'REDIS_PASSWORD') return 'redis_secure_pass123';
        return undefined;
      }),
    } as unknown as ConfigService;

    service = new RoomLockService(configService);
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should generate the correct standardized key format: lock:hotel:{hotelId}:room:{roomId}:{checkIn}_{checkOut}', () => {
    const key = service.buildLockKey('hotel-cusco', 'room-101', '2026-12-01', '2026-12-05');
    expect(key).toBe('lock:hotel:hotel-cusco:room:room-101:2026-12-01_2026-12-05');
  });

  describe('In-Memory / Atomic Lock Lifecycle', () => {
    const hotelId = 'hotel-cusco-test';
    const roomId = 'room-202';
    const checkIn = '2026-12-10';
    const checkOut = '2026-12-15';
    const token = 'token-uuid-1234';

    it('should acquire lock successfully and verify with isRoomLocked', async () => {
      // Clean start
      await service.releaseLock(hotelId, roomId, checkIn, checkOut, token);

      const isLockedBefore = await service.isRoomLocked(hotelId, roomId, checkIn, checkOut);
      expect(isLockedBefore).toBe(false);

      const acquired = await service.acquireLock(hotelId, roomId, checkIn, checkOut, token, 900);
      expect(acquired).toBe(true);

      const isLockedAfter = await service.isRoomLocked(hotelId, roomId, checkIn, checkOut);
      expect(isLockedAfter).toBe(true);
    });

    it('should throw ConflictException when acquiring an already locked room', async () => {
      await service.acquireLock(hotelId, roomId, checkIn, checkOut, token, 900);

      // Attempt to acquire with another token
      await expect(
        service.acquireLock(hotelId, roomId, checkIn, checkOut, 'different-token', 900),
      ).rejects.toThrow(ConflictException);
    });

    it('should extend lock TTL only when caller provides matching token', async () => {
      await service.acquireLock(hotelId, roomId, checkIn, checkOut, token, 900);

      // Extension with wrong token should fail
      const extendedWrong = await service.extendLock(
        hotelId,
        roomId,
        checkIn,
        checkOut,
        'wrong-token',
        1800,
      );
      expect(extendedWrong).toBe(false);

      // Extension with valid token should succeed
      const extendedValid = await service.extendLock(
        hotelId,
        roomId,
        checkIn,
        checkOut,
        token,
        1800,
      );
      expect(extendedValid).toBe(true);
    });

    it('should release lock only when caller provides matching token', async () => {
      await service.acquireLock(hotelId, roomId, checkIn, checkOut, token, 900);

      // Release with wrong token should fail
      const releasedWrong = await service.releaseLock(
        hotelId,
        roomId,
        checkIn,
        checkOut,
        'wrong-token',
      );
      expect(releasedWrong).toBe(false);

      // Lock must still be active
      expect(await service.isRoomLocked(hotelId, roomId, checkIn, checkOut)).toBe(true);

      // Release with correct token should succeed
      const releasedValid = await service.releaseLock(
        hotelId,
        roomId,
        checkIn,
        checkOut,
        token,
      );
      expect(releasedValid).toBe(true);

      // Lock should now be free
      expect(await service.isRoomLocked(hotelId, roomId, checkIn, checkOut)).toBe(false);
    });
  });

  describe('Real Redis 7 Integration', () => {
    it('should connect to Redis and execute atomic operations with Lua scripts', async () => {
      await service.onModuleInit();

      const hotelId = 'hotel-lima-redis';
      const roomId = 'room-303';
      const checkIn = '2026-11-20';
      const checkOut = '2026-11-25';
      const token = `redis-token-${Date.now()}`;

      // Clean state first
      await service.releaseLock(hotelId, roomId, checkIn, checkOut, token);

      // 1. Acquire
      const acquired = await service.acquireLock(hotelId, roomId, checkIn, checkOut, token, 60);
      expect(acquired).toBe(true);

      // 2. Exists
      const isLocked = await service.isRoomLocked(hotelId, roomId, checkIn, checkOut);
      expect(isLocked).toBe(true);

      // 3. Collision
      await expect(
        service.acquireLock(hotelId, roomId, checkIn, checkOut, 'intruder-token', 60),
      ).rejects.toThrow(ConflictException);

      // 4. Extend
      const extended = await service.extendLock(hotelId, roomId, checkIn, checkOut, token, 120);
      expect(extended).toBe(true);

      // 5. Release
      const released = await service.releaseLock(hotelId, roomId, checkIn, checkOut, token);
      expect(released).toBe(true);

      // 6. Free
      expect(await service.isRoomLocked(hotelId, roomId, checkIn, checkOut)).toBe(false);
    });
  });
});
