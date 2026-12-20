import crypto from 'node:crypto';
import { getSessionSecret } from './config';

const VERSION = 'v1';
const IV_BYTES = 12;

function deriveKey(): Buffer {
  // 与会话签名密钥做域隔离，避免同一密钥被复用在不同用途上
  return crypto
    .createHash('sha256')
    .update(`light-ledger:user-ai-key:${getSessionSecret()}`)
    .digest();
}

/** AES-256-GCM 加密用户 API Key，返回 `v1.<iv>.<tag>.<ciphertext>`（base64url） */
export function encryptApiKey(plain: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

/** 解密失败（密钥变更、密文被篡改、格式错误）一律返回 null，不向上抛错 */
export function decryptApiKey(payload: string): string | null {
  try {
    const parts = payload.split('.');
    if (parts.length !== 4 || parts[0] !== VERSION) return null;
    const iv = Buffer.from(parts[1]!, 'base64url');
    const tag = Buffer.from(parts[2]!, 'base64url');
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    if (iv.length !== IV_BYTES || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return plain || null;
  } catch {
    return null;
  }
}

export function apiKeyLast4(plain: string): string {
  return plain.length >= 4 ? plain.slice(-4) : '';
}

/** 仅用于界面展示：固定 8 个圆点 + 末 4 位，不暴露 Key 前缀与长度 */
export function maskApiKey(plain: string): string {
  const last4 = apiKeyLast4(plain);
  return `${'•'.repeat(8)}${last4}`;
}
