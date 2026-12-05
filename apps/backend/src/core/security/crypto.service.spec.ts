import { ConfigService } from '@nestjs/config';
import { CryptoService } from './crypto.service';

describe('CryptoService', () => {
  let service: CryptoService;

  beforeEach(() => {
    const configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'TENANT_CREDENTIALS_ENCRYPTION_KEY') {
          return '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    service = new CryptoService(configService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should encrypt and decrypt plaintext using AES-256-GCM', () => {
    const secret = 'pms_secure_pass123@localhost:5432';
    const encrypted = service.encrypt(secret);

    expect(encrypted).not.toEqual(secret);
    expect(encrypted.split(':')).toHaveLength(3);

    const decrypted = service.decrypt(encrypted);
    expect(decrypted).toEqual(secret);
  });

  it('should encrypt and decrypt objects accurately', () => {
    const config = {
      host: 'localhost',
      port: 5432,
      database: 'pms_tenant_hotel_cusco',
      credentials: { user: 'pms_admin', pass: 'secret' },
    };

    const encrypted = service.encryptObject(config);
    const decrypted = service.decryptObject<typeof config>(encrypted);

    expect(decrypted).toEqual(config);
  });

  it('should return empty string when empty input is provided', () => {
    expect(service.encrypt('')).toEqual('');
    expect(service.decrypt('')).toEqual('');
  });
});
