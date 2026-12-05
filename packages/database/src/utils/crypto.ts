import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getKey(rawKey?: string): Buffer {
  const keyStr =
    rawKey ||
    process.env.TENANT_CREDENTIALS_ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  if (keyStr.length === 64 && /^[0-9a-fA-F]+$/.test(keyStr)) {
    return Buffer.from(keyStr, 'hex');
  } else if (Buffer.from(keyStr, 'utf-8').length === 32) {
    return Buffer.from(keyStr, 'utf-8');
  } else {
    return crypto.createHash('sha256').update(keyStr).digest();
  }
}

/**
 * Encrypts plaintext using AES-256-GCM.
 * Output format: ivHex:authTagHex:ciphertextHex
 */
export function encryptCredentials(plaintext: string, rawKey?: string): string {
  if (!plaintext) {
    return '';
  }

  const key = getKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts formatted AES-256-GCM ciphertext (ivHex:authTagHex:ciphertextHex)
 */
export function decryptCredentials(ciphertext: string, rawKey?: string): string {
  if (!ciphertext) {
    return '';
  }

  const parts = ciphertext.split(':');
  if (parts.length !== 3) {
    return ciphertext;
  }

  const [ivHex, tagHex, encryptedHex] = parts;
  const key = getKey(rawKey);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encryptedBuffer = Buffer.from(encryptedHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encryptedBuffer),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}
