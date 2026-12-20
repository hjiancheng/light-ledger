import { z } from 'zod';
import type { LlmConfig } from '../config';
import { AppError, badRequest, jsonResponse, readJsonBody, unauthorized } from '../http';
import {
  deleteUserAiSettings,
  getPublicAiSettings,
  getUserLlmConfig,
  saveUserAiSettings,
  setUserAiEnabled,
} from '../user-ai';
import { checkAiTestRateLimit } from '../ai-test-rate-limit';
import type { Ctx, RouteDef } from './types';

const providerSchema = z.enum(['deepseek', 'qwen', 'zhipu', 'kimi', 'custom'], {
  errorMap: () => ({ message: '不支持的服务商' }),
});

const putSchema = z.object({
  provider: providerSchema,
  apiKey: z.string().max(200, 'API Key 过长').optional(),
  model: z.string().max(60, '模型名称过长').optional(),
  baseUrl: z.string().max(200, 'Base URL 过长').optional(),
});

const patchSchema = z.object({
  enabled: z.boolean({ required_error: '请指定 enabled（开启 / 暂停）' }),
});

function uid(ctx: Ctx): number {
  if (!ctx.user) throw unauthorized();
  return ctx.user.id;
}

type TestResult =
  | { ok: true; latencyMs: number }
  | { ok: false; reason: 'timeout' | 'upstream_error' | 'invalid_output' };

async function testConnection(cfg: LlmConfig): Promise<TestResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  const started = Date.now();
  try {
    let response: Response;
    try {
      response = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 1,
          temperature: 0,
          messages: [{ role: 'user', content: 'ping' }],
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const aborted =
        controller.signal.aborted || (error as { name?: string } | null)?.name === 'AbortError';
      return { ok: false, reason: aborted ? 'timeout' : 'upstream_error' };
    }
    if (!response.ok) {
      try {
        await response.text();
      } catch {
        // 丢弃上游错误响应体，不回显给前端
      }
      return { ok: false, reason: 'upstream_error' };
    }
    const payload = (await response.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    } | null;
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return { ok: false, reason: 'invalid_output' };
    return { ok: true, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

export const aiSettingsRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/ai/settings',
    handler: async (ctx: Ctx) => {
      const userId = uid(ctx);
      return jsonResponse({ data: getPublicAiSettings(ctx.db, userId) });
    },
  },
  {
    method: 'PUT',
    path: '/api/ai/settings',
    handler: async (ctx: Ctx) => {
      const userId = uid(ctx);
      const body = putSchema.parse(await readJsonBody(ctx.request));
      const data = saveUserAiSettings(ctx.db, userId, body);
      return jsonResponse({ data });
    },
  },
  {
    method: 'PATCH',
    path: '/api/ai/settings',
    handler: async (ctx: Ctx) => {
      const userId = uid(ctx);
      const body = patchSchema.parse(await readJsonBody(ctx.request));
      return jsonResponse({ data: setUserAiEnabled(ctx.db, userId, body.enabled) });
    },
  },
  {
    method: 'DELETE',
    path: '/api/ai/settings',
    handler: async (ctx: Ctx) => {
      const userId = uid(ctx);
      return jsonResponse({ data: deleteUserAiSettings(ctx.db, userId) });
    },
  },
  {
    method: 'POST',
    path: '/api/ai/settings/test',
    handler: async (ctx: Ctx) => {
      const userId = uid(ctx);
      const cfg = getUserLlmConfig(ctx.db, userId);
      if (!cfg) throw badRequest('请先开启并保存自己的 API Key 再测试连接');
      if (!checkAiTestRateLimit(userId)) {
        throw new AppError(429, 'AI_TEST_RATE_LIMITED', '测试连接太频繁了，请稍后再试（每 10 分钟最多 5 次）');
      }
      return jsonResponse(await testConnection(cfg));
    },
  },
];
