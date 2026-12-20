import type { Db } from './db';
import { getLlmConfig, type LlmConfig } from './config';
import { apiKeyLast4, decryptApiKey, encryptApiKey, maskApiKey } from './ai-key-crypto';
import {
  getAiProvider,
  isLocalHostname,
  isValidModelName,
  normalizeBaseUrl,
  type AiProviderId,
} from './ai-providers';
import { badRequest } from './http';

export type AiMode = 'user' | 'server' | 'mock';

export interface PublicAiSettings {
  configured: boolean;
  mode: AiMode;
  provider: AiProviderId | null;
  providerLabel: string | null;
  baseUrl: string | null;
  model: string | null;
  maskedKey: string | null;
  updatedAt: string | null;
}

interface UserAiRow {
  user_id: number;
  provider: AiProviderId;
  base_url: string;
  model: string;
  api_key_ciphertext: string;
  api_key_last4: string;
  updated_at: string;
}

export interface SaveAiSettingsInput {
  provider: AiProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export function getUserAiRow(db: Db, userId: number): UserAiRow | undefined {
  return db
    .prepare(
      'SELECT user_id, provider, base_url, model, api_key_ciphertext, api_key_last4, updated_at FROM user_ai_settings WHERE user_id = ?',
    )
    .get(userId) as UserAiRow | undefined;
}

function buildUserConfig(row: UserAiRow): LlmConfig | null {
  const plain = decryptApiKey(row.api_key_ciphertext);
  if (!plain) return null;
  const base = getLlmConfig();
  return {
    ...base,
    mock: false,
    apiKey: plain,
    baseUrl: row.base_url,
    model: row.model,
  };
}

/** 当前请求实际生效的 LLM 配置：用户自己的 Key 优先；否则回退服务器环境变量/规则模式 */
export function getEffectiveLlmConfig(db: Db, userId: number): LlmConfig {
  const row = getUserAiRow(db, userId);
  if (row) {
    const cfg = buildUserConfig(row);
    if (cfg) return cfg;
  }
  return getLlmConfig();
}

/** 测试连接等场景：只取用户自己的配置，未配置返回 null */
export function getUserLlmConfig(db: Db, userId: number): LlmConfig | null {
  const row = getUserAiRow(db, userId);
  if (!row) return null;
  return buildUserConfig(row);
}

/** 返回给前端的设置视图：永不包含明文或密文 Key，只给脱敏末 4 位 */
export function getPublicAiSettings(db: Db, userId: number): PublicAiSettings {
  const row = getUserAiRow(db, userId);
  if (row) {
    const plain = decryptApiKey(row.api_key_ciphertext);
    if (plain) {
      const preset = getAiProvider(row.provider);
      return {
        configured: true,
        mode: 'user',
        provider: row.provider,
        providerLabel: preset?.label ?? row.provider,
        baseUrl: row.base_url,
        model: row.model,
        maskedKey: maskApiKey(plain),
        updatedAt: row.updated_at,
      };
    }
  }
  const global = getLlmConfig();
  return {
    configured: false,
    mode: global.mock || !global.apiKey ? 'mock' : 'server',
    provider: null,
    providerLabel: null,
    baseUrl: null,
    model: null,
    maskedKey: null,
    updatedAt: null,
  };
}

function validateApiKey(raw: string): string {
  const key = raw.trim();
  if (key.length < 8 || key.length > 200 || !/^[\x21-\x7E]+$/.test(key)) {
    throw badRequest('API Key 格式不正确（长度 8–200 位，不能包含空格或换行）');
  }
  return key;
}

export function saveUserAiSettings(db: Db, userId: number, input: SaveAiSettingsInput): PublicAiSettings {
  const preset = getAiProvider(input.provider);
  if (!preset) throw badRequest('不支持的服务商');

  const existing = getUserAiRow(db, userId);
  const rawKey = (input.apiKey ?? '').trim();
  let cipher: string;
  let last4: string;
  if (rawKey !== '') {
    const key = validateApiKey(rawKey);
    cipher = encryptApiKey(key);
    last4 = apiKeyLast4(key);
  } else if (existing) {
    cipher = existing.api_key_ciphertext;
    last4 = existing.api_key_last4;
  } else {
    throw badRequest('请输入 API Key');
  }

  let baseUrl: string;
  let model: string;
  if (input.provider === 'custom') {
    const normalized = normalizeBaseUrl(input.baseUrl ?? '');
    if (!normalized) throw badRequest('请填写合法的 Base URL（http:// 或 https:// 开头）');
    const parsed = new URL(normalized);
    const isHttps = parsed.protocol === 'https:';
    const allowLocalHttp = process.env.NODE_ENV !== 'production' && isLocalHostname(parsed.hostname);
    if (!isHttps && !allowLocalHttp) {
      throw badRequest('自定义 Base URL 必须使用 https://（本地调试可用 http://localhost 或 127.0.0.1）');
    }
    baseUrl = normalized;
    model = (input.model ?? '').trim();
    if (!model) throw badRequest('请填写模型名称');
  } else {
    baseUrl = preset.baseUrl;
    model = (input.model ?? '').trim() || preset.defaultModel;
  }
  if (!isValidModelName(model)) throw badRequest('模型名称格式不正确');

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_ai_settings (user_id, provider, base_url, model, api_key_ciphertext, api_key_last4, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       provider = excluded.provider,
       base_url = excluded.base_url,
       model = excluded.model,
       api_key_ciphertext = excluded.api_key_ciphertext,
       api_key_last4 = excluded.api_key_last4,
       updated_at = excluded.updated_at`,
  ).run(userId, input.provider, baseUrl, model, cipher, last4, now);

  return getPublicAiSettings(db, userId);
}

export function deleteUserAiSettings(db: Db, userId: number): PublicAiSettings {
  db.prepare('DELETE FROM user_ai_settings WHERE user_id = ?').run(userId);
  return getPublicAiSettings(db, userId);
}
