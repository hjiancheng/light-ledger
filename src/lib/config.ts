import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface LlmConfig {
  mock: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  rateLimitPerHour: number;
}

let fallbackSecret: string | null = null;

/**
 * 生产环境未配置 SESSION_SECRET 时的兜底（如临时预览平台无法注入环境变量）：
 * 首次随机生成 32 字节密钥并保存到本地文件，使同一进程内各路由 bundle 读到同一个值；
 * 重启后沿用该文件。正式部署仍应在 .env 中显式配置 SESSION_SECRET。
 */
function loadOrCreateFallbackSecret(): string {
  if (fallbackSecret) return fallbackSecret;
  const secretFile = process.env.SESSION_SECRET_FILE ?? path.join(process.cwd(), '.session_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) {
        fallbackSecret = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    fallbackSecret = generated;
    return generated;
  } catch {
    fallbackSecret = crypto.randomBytes(32).toString('hex');
    return fallbackSecret;
  }
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') return loadOrCreateFallbackSecret();
  return 'dev-only-insecure-session-secret-please-change';
}

export function getSessionTtlDays(): number {
  const value = Number(process.env.SESSION_TTL_DAYS ?? 7);
  return Number.isFinite(value) && value > 0 ? value : 7;
}

export function getLlmConfig(): LlmConfig {
  const apiKey = (process.env.LLM_API_KEY ?? '').trim();
  const mockEnv = process.env.LLM_MOCK;
  const mock = mockEnv === undefined ? apiKey === '' : mockEnv !== '0';
  const timeout = Number(process.env.LLM_TIMEOUT_MS ?? 8000);
  const rateLimit = Number(process.env.AI_RATE_LIMIT_PER_HOUR ?? 20);
  return {
    mock,
    apiKey,
    baseUrl: (process.env.LLM_BASE_URL ?? 'https://api.deepseek.com').replace(/\/+$/, ''),
    model: process.env.LLM_MODEL ?? 'deepseek-chat',
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 8000,
    rateLimitPerHour: Number.isFinite(rateLimit) && rateLimit > 0 ? rateLimit : 20,
  };
}
