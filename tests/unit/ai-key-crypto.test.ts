import { describe, expect, it, beforeEach } from 'vitest';
import { decryptApiKey, encryptApiKey, maskApiKey, apiKeyLast4 } from '@/lib/ai-key-crypto';

const KEY = 'sk-unit-test-1234567890abcd';

describe('AI Key 加密存储', () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = 'unit-test-session-secret-0123456789abcdef';
  });

  it('加解密可还原，密文不包含明文且每次随机 IV 结果不同', () => {
    const c1 = encryptApiKey(KEY);
    const c2 = encryptApiKey(KEY);
    expect(c1).not.toBe(c2);
    expect(c1).not.toContain(KEY);
    expect(c1).not.toContain('sk-unit-test');
    expect(c1.startsWith('v1.')).toBe(true);
    expect(decryptApiKey(c1)).toBe(KEY);
    expect(decryptApiKey(c2)).toBe(KEY);
  });

  it('篡改密文或格式非法时解密返回 null，不抛异常', () => {
    const c = encryptApiKey(KEY);
    const parts = c.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3]!.slice(0, -2)}AA`;
    expect(decryptApiKey(tampered)).toBeNull();
    expect(decryptApiKey('not-a-valid-token')).toBeNull();
    expect(decryptApiKey('')).toBeNull();
  });

  it('换一个 SESSION_SECRET 后旧密文无法解开', () => {
    const c = encryptApiKey(KEY);
    process.env.SESSION_SECRET = 'another-session-secret-0123456789abcdef';
    expect(decryptApiKey(c)).toBeNull();
  });

  it('脱敏只显示末 4 位且不含 Key 前缀', () => {
    expect(apiKeyLast4(KEY)).toBe('abcd');
    expect(maskApiKey(KEY)).toBe('••••••••abcd');
    expect(maskApiKey(KEY)).not.toContain('sk-');
    expect(maskApiKey('abc')).toBe('••••••••');
  });
});
