export interface LlmConfig {
  mock: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  rateLimitPerHour: number;
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET is required in production (length >= 16)');
  }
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
