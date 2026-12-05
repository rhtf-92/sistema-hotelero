import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly ivLength = 12; // 12 bytes is optimal for AES-GCM
  private readonly key: Buffer;

  constructor(private readonly configService: ConfigService) {
    const rawKey =
      this.configService.get<string>('TENANT_CREDENTIALS_ENCRYPTION_KEY') ||
      process.env.TENANT_CREDENTIALS_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    // Ensure master key is strictly 32 bytes
    if (rawKey.length === 64 && /^[0-9a-fA-F]+$/.test(rawKey)) {
      this.key = Buffer.from(rawKey, 'hex');
    } else if (Buffer.from(rawKey, 'utf-8').length === 32) {
      this.key = Buffer.from(rawKey, 'utf-8');
    } else {
      // Deterministically derive 32-byte key via SHA-256
      this.key = crypto.createHash('sha256').update(rawKey).digest();
    }
  }

  /**
   * Encrypts plaintext using AES-256-GCM.
   * Returns formatted string: ivHex:authTagHex:ciphertextHex
   */
  encrypt(plaintext: string): string {
    if (!plaintext) {
      return '';
    }

    try {
      const iv = crypto.randomBytes(this.ivLength);
      const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);

      const encrypted = Buffer.concat([
        cipher.update(plaintext, 'utf8'),
        cipher.final(),
      ]);

      const authTag = cipher.getAuthTag();

      return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
    } catch (error: any) {
      this.logger.error(`Failed to encrypt payload: ${error.message}`);
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypts formatted AES-256-GCM ciphertext (ivHex:authTagHex:ciphertextHex)
   */
  decrypt(ciphertext: string): string {
    if (!ciphertext) {
      return '';
    }

    try {
      const parts = ciphertext.split(':');
      if (parts.length !== 3) {
        // If not in standard iv:tag:content format, return as-is (e.g. unencrypted plain connection strings in local dev)
        this.logger.warn('Ciphertext format invalid (expected iv:tag:data), returning raw string');
        return ciphertext;
      }

      const [ivHex, tagHex, encryptedHex] = parts;
      const iv = Buffer.from(ivHex, 'hex');
      const authTag = Buffer.from(tagHex, 'hex');
      const encryptedBuffer = Buffer.from(encryptedHex, 'hex');

      const decipher = crypto.createDecipheriv(this.algorithm, this.key, iv);
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([
        decipher.update(encryptedBuffer),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    } catch (error: any) {
      this.logger.error(`Failed to decrypt payload: ${error.message}`);
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Helper to encrypt arbitrary JSON-serializable objects
   */
  encryptObject<T>(obj: T): string {
    return this.encrypt(JSON.stringify(obj));
  }

  /**
   * Helper to decrypt into a typed object
   */
  decryptObject<T>(ciphertext: string): T {
    const raw = this.decrypt(ciphertext);
    return JSON.parse(raw) as T;
  }
}
