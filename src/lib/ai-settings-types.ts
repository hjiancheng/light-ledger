import type { AiProviderId } from './ai-providers';

export type AiMode = 'user' | 'paused' | 'server' | 'mock';

export interface PublicAiSettings {
  configured: boolean;
  mode: AiMode;
  /** 仅当已保存 Key 时有效：true=允许调用大模型，false=已暂停（Key 保留） */
  enabled: boolean;
  provider: AiProviderId | null;
  providerLabel: string | null;
  baseUrl: string | null;
  model: string | null;
  maskedKey: string | null;
  updatedAt: string | null;
}

export interface SaveAiSettingsInput {
  provider: AiProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}
