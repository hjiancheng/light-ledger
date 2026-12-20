import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, registerUser } from '../helpers/http';
import { setupTestDb } from '../helpers/env';
import { openDb } from '@/lib/db';

setupTestDb();

const USER_KEY = 'sk-user-test-key-1234567890abcd';

interface StubServer {
  url: string;
  calls: Array<{ url: string; authorization: string | undefined; body: string }>;
  setHandler: (handler: (req: http.IncomingMessage, res: http.ServerResponse) => void) => void;
  close: () => Promise<void>;
}

async function startStub(initial?: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<StubServer> {
  const calls: StubServer['calls'] = [];
  let handler =
    initial ??
    ((_req: http.IncomingMessage, res: http.ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' }],
        }),
      );
    });
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      calls.push({ url: req.url ?? '', authorization: req.headers.authorization, body });
      handler(req, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    setHandler: (next) => {
      handler = next;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

let stub: StubServer | null = null;

beforeEach(() => {
  stub = null;
});

afterEach(async () => {
  if (stub) {
    await stub.close();
    stub = null;
  }
});

describe('用户大模型 API Key 设置 —— 增删查与安全', () => {
  it('默认未配置：GET 返回 configured=false、mode=mock；未登录 401', async () => {
    const u = await registerUser('set1@example.com');
    const res = await api('GET', '/api/ai/settings', { cookie: u.cookie });
    expect(res.status).toBe(200);
    expect(res.json?.data).toEqual({
      configured: false,
      mode: 'mock',
      enabled: false,
      provider: null,
      providerLabel: null,
      baseUrl: null,
      model: null,
      maskedKey: null,
      updatedAt: null,
    });
    expect((await api('GET', '/api/ai/settings')).status).toBe(401);
  });

  it('保存自定义 OpenAI 兼容服务：返回脱敏信息，密文入库，明文 Key 不出现在响应和数据库里', async () => {
    stub = await startStub();
    const u = await registerUser('set2@example.com');
    const saved = await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });
    expect(saved.status).toBe(200);
    expect(saved.json?.data).toMatchObject({
      configured: true,
      mode: 'user',
      enabled: true,
      provider: 'custom',
      providerLabel: '自定义（OpenAI 兼容）',
      baseUrl: stub.url,
      model: 'stub-model',
      maskedKey: '••••••••abcd',
    });
    expect(saved.text).not.toContain(USER_KEY);
    expect(saved.text).not.toContain('sk-user-test');

    const again = await api('GET', '/api/ai/settings', { cookie: u.cookie });
    expect(again.json?.data.maskedKey).toBe('••••••••abcd');
    expect(again.text).not.toContain(USER_KEY);

    const db = openDb();
    const row = db
      .prepare('SELECT provider, base_url, model, api_key_ciphertext, api_key_last4 FROM user_ai_settings WHERE user_id = ?')
      .get(u.userId) as { api_key_ciphertext: string; api_key_last4: string; provider: string };
    expect(row.provider).toBe('custom');
    expect(row.api_key_last4).toBe('abcd');
    expect(row.api_key_ciphertext).not.toContain(USER_KEY);
    expect(row.api_key_ciphertext.startsWith('v1.')).toBe(true);
  });

  it('预设服务商用服务端白名单地址；更新时留空 apiKey 保持原 Key 不变', async () => {
    const u = await registerUser('set3@example.com');
    const deepseek = await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: {
        provider: 'deepseek',
        apiKey: USER_KEY,
        baseUrl: 'https://evil.example.com',
        model: 'deepseek-chat',
      },
    });
    expect(deepseek.status).toBe(200);
    expect(deepseek.json?.data.baseUrl).toBe('https://api.deepseek.com');
    expect(deepseek.json?.data.model).toBe('deepseek-chat');
    expect(deepseek.json?.data.maskedKey).toBe('••••••••abcd');

    const updated = await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'qwen', apiKey: '', model: 'qwen-turbo' },
    });
    expect(updated.status).toBe(200);
    expect(updated.json?.data).toMatchObject({
      provider: 'qwen',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-turbo',
      maskedKey: '••••••••abcd',
    });
  });

  it('输入校验：首次不填 Key、Key 过短、自定义缺地址/模型、非 https 远程地址、模型非法 → 400', async () => {
    const u = await registerUser('set4@example.com');
    const cases: Array<Record<string, unknown>> = [
      { provider: 'deepseek', model: 'deepseek-chat' },
      { provider: 'deepseek', apiKey: 'short' },
      { provider: 'deepseek', apiKey: 'has space 12345678' },
      { provider: 'custom', apiKey: USER_KEY, model: 'stub-model' },
      { provider: 'custom', apiKey: USER_KEY, baseUrl: 'https://api.example.com/v1' },
      { provider: 'custom', apiKey: USER_KEY, baseUrl: 'http://evil.example.com/v1', model: 'm' },
      { provider: 'custom', apiKey: USER_KEY, baseUrl: 'ftp://127.0.0.1/v1', model: 'm' },
      { provider: 'deepseek', apiKey: USER_KEY, model: 'bad model name!' },
      { provider: 'unknown', apiKey: USER_KEY },
    ];
    for (const body of cases) {
      const res = await api('PUT', '/api/ai/settings', { cookie: u.cookie, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const list = await api('GET', '/api/ai/settings', { cookie: u.cookie });
    expect(list.json?.data.configured).toBe(false);
  });

  it('用户之间隔离：A 的 Key 对 B 不可见，B 的删除/更新不影响 A', async () => {
    const a = await registerUser('set5a@example.com');
    const b = await registerUser('set5b@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: a.cookie,
      body: { provider: 'deepseek', apiKey: USER_KEY, model: 'deepseek-chat' },
    });

    const bView = await api('GET', '/api/ai/settings', { cookie: b.cookie });
    expect(bView.json?.data.configured).toBe(false);
    expect((await api('DELETE', '/api/ai/settings', { cookie: b.cookie })).status).toBe(200);

    const aView = await api('GET', '/api/ai/settings', { cookie: a.cookie });
    expect(aView.json?.data.configured).toBe(true);
    expect(aView.text).not.toContain(USER_KEY);
  });

  it('清除 Key 后恢复未配置状态', async () => {
    const u = await registerUser('set6@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'deepseek', apiKey: USER_KEY, model: 'deepseek-chat' },
    });
    const del = await api('DELETE', '/api/ai/settings', { cookie: u.cookie });
    expect(del.status).toBe(200);
    expect(del.json?.data).toMatchObject({ configured: false, mode: 'mock', maskedKey: null });
    const view = await api('GET', '/api/ai/settings', { cookie: u.cookie });
    expect(view.json?.data.configured).toBe(false);
  });
});

describe('用户大模型 Key 实际生效 —— 覆盖全局 LLM_MOCK=1 且互不影响', () => {
  it('配置了用户 Key 后：AI 快记走用户指定的模型服务，未配置的用户仍走本地规则；Key 不泄露', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: JSON.stringify({
                  type: 'expense',
                  amount: '20',
                  category: '餐饮',
                  occurredAt: '2026-12-20',
                  note: '和室友吃饭',
                  confidence: 0.93,
                }),
              },
              finish_reason: 'stop',
            },
          ],
        }),
      );
    });
    const a = await registerUser('use1a@example.com');
    const b = await registerUser('use1b@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: a.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });

    // 全局仍为 LLM_MOCK=1（setupTestDb 默认），但用户 A 的 Key 应优先生效
    const resA = await api('POST', '/api/ai/parse', { cookie: a.cookie, body: { text: '吃饭 20' } });
    expect(resA.status).toBe(200);
    expect(resA.json?.ok).toBe(true);
    expect(resA.json?.draft).toMatchObject({
      amountCents: 2000,
      categoryName: '餐饮',
      note: '和室友吃饭',
    });
    expect(resA.text).not.toContain(USER_KEY);
    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0]!.url).toBe('/chat/completions');
    expect(stub.calls[0]!.authorization).toBe(`Bearer ${USER_KEY}`);
    const upstreamBody = JSON.parse(stub.calls[0]!.body) as { model: string };
    expect(upstreamBody.model).toBe('stub-model');

    const resB = await api('POST', '/api/ai/parse', { cookie: b.cookie, body: { text: '打车 12.5' } });
    expect(resB.status).toBe(200);
    expect(resB.json?.ok).toBe(true);
    expect(resB.json?.draft.categoryName).toBe('交通');
    expect(stub.calls).toHaveLength(1); // B 没有调用 A 的上游
  });

  it('配置了用户 Key 后：AI 账单分析返回 source=llm；未配置用户仍为 source=rules', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: JSON.stringify({
                  summary: '本月收支平稳，预算使用很少，继续保持即可。',
                  insights: [{ label: '预算', text: '总预算只用了 6%，节奏很轻松。', tone: 'positive' }],
                  suggestions: ['继续保持记账习惯。', '可以考虑把结余存起来。'],
                }),
              },
              finish_reason: 'stop',
            },
          ],
        }),
      );
    });
    const a = await registerUser('use2a@example.com');
    const b = await registerUser('use2b@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: a.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });

    const resA = await api('POST', '/api/ai/analyze', { cookie: a.cookie, body: { month: '2026-12' } });
    expect(resA.status).toBe(200);
    expect(resA.json?.source).toBe('llm');
    expect(resA.json?.fallback).toBe(false);
    expect(resA.json?.analysis.summary).toContain('本月收支平稳');
    expect(resA.text).not.toContain(USER_KEY);
    expect(stub.calls).toHaveLength(1);

    const resB = await api('POST', '/api/ai/analyze', { cookie: b.cookie, body: { month: '2026-12' } });
    expect(resB.status).toBe(200);
    expect(resB.json?.source).toBe('rules');
    expect(stub.calls).toHaveLength(1);
  });

  it('测试连接：已配置时成功返回 ok；未配置返回 400；上游异常返回 ok=false 且不泄露 Key', async () => {
    const u = await registerUser('use3@example.com');
    expect((await api('POST', '/api/ai/settings/test', { cookie: u.cookie })).status).toBe(400);

    stub = await startStub();
    await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });
    const ok = await api('POST', '/api/ai/settings/test', { cookie: u.cookie });
    expect(ok.status).toBe(200);
    expect(ok.json?.ok).toBe(true);
    expect(ok.json?.latencyMs).toBeTypeOf('number');
    expect(ok.text).not.toContain(USER_KEY);
    expect(stub.calls[0]!.authorization).toBe(`Bearer ${USER_KEY}`);

    // 上游 500
    stub.setHandler((_req, res) => {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{"error":"boom"}');
    });
    const fail = await api('POST', '/api/ai/settings/test', { cookie: u.cookie });
    expect(fail.status).toBe(200);
    expect(fail.json).toEqual({ ok: false, reason: 'upstream_error' });
    expect(fail.text).not.toContain(USER_KEY);
  });

  it('大模型开关：暂停后保留 Key 但停止调用并按本地规则处理，重新开启后恢复调用', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: JSON.stringify({
                  type: 'expense',
                  amount: '20',
                  category: '餐饮',
                  occurredAt: '2026-12-20',
                  note: '模型解析的午饭',
                  confidence: 0.93,
                }),
              },
              finish_reason: 'stop',
            },
          ],
        }),
      );
    });
    const u = await registerUser('toggle1@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });

    const on = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 20' } });
    expect(on.status).toBe(200);
    expect(on.json?.draft.note).toBe('模型解析的午饭');
    expect(stub.calls).toHaveLength(1);

    const pause = await api('PATCH', '/api/ai/settings', { cookie: u.cookie, body: { enabled: false } });
    expect(pause.status).toBe(200);
    expect(pause.json?.data).toMatchObject({
      configured: true,
      enabled: false,
      mode: 'paused',
      maskedKey: '••••••••abcd',
    });
    expect(pause.text).not.toContain(USER_KEY);

    const view = await api('GET', '/api/ai/settings', { cookie: u.cookie });
    expect(view.json?.data).toMatchObject({ enabled: false, mode: 'paused', maskedKey: '••••••••abcd' });

    // 暂停：AI 快记走本地规则，不请求用户模型
    const pausedParse = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '打车 12.5' } });
    expect(pausedParse.status).toBe(200);
    expect(pausedParse.json?.draft.categoryName).toBe('交通');
    expect(stub.calls).toHaveLength(1);

    // 暂停：账单分析走本地规则
    const pausedAnalyze = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(pausedAnalyze.status).toBe(200);
    expect(pausedAnalyze.json?.source).toBe('rules');
    expect(stub.calls).toHaveLength(1);

    // 暂停：测试连接也禁止
    const blockedTest = await api('POST', '/api/ai/settings/test', { cookie: u.cookie });
    expect(blockedTest.status).toBe(400);

    const resume = await api('PATCH', '/api/ai/settings', { cookie: u.cookie, body: { enabled: true } });
    expect(resume.status).toBe(200);
    expect(resume.json?.data).toMatchObject({ enabled: true, mode: 'user' });

    const resumedParse = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 20' } });
    expect(resumedParse.json?.draft.note).toBe('模型解析的午饭');
    expect(stub.calls).toHaveLength(2);
  });

  it('大模型开关校验：未配置不能切换、参数必须是布尔值、未登录 401；暂停后保存设置会重新开启', async () => {
    const u = await registerUser('toggle2@example.com');
    expect((await api('PATCH', '/api/ai/settings', { cookie: u.cookie, body: { enabled: false } })).status).toBe(400);
    expect((await api('PATCH', '/api/ai/settings', { body: { enabled: false } })).status).toBe(401);

    await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'deepseek', apiKey: USER_KEY, model: 'deepseek-chat' },
    });
    await api('PATCH', '/api/ai/settings', { cookie: u.cookie, body: { enabled: false } });
    expect((await api('PATCH', '/api/ai/settings', { cookie: u.cookie, body: {} })).status).toBe(400);
    expect((await api('PATCH', '/api/ai/settings', { cookie: u.cookie, body: { enabled: 'no' } })).status).toBe(400);

    const savedAgain = await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'qwen', apiKey: '', model: 'qwen-turbo' },
    });
    expect(savedAgain.status).toBe(200);
    expect(savedAgain.json?.data).toMatchObject({
      configured: true,
      enabled: true,
      mode: 'user',
      provider: 'qwen',
      model: 'qwen-turbo',
      maskedKey: '••••••••abcd',
    });
  });

  it('自定义 Base URL 需命中服务端域名白名单；预设服务商不受影响', async () => {
    const u = await registerUser('whitelist1@example.com');
    const blocked = await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: 'https://api.example.com/v1', model: 'm' },
    });
    expect(blocked.status).toBe(400);
    expect(blocked.json?.error.message).toContain('白名单');

    process.env.AI_CUSTOM_API_HOSTS = 'api.example.com, extra.example.com';
    const ok = await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: 'https://api.example.com/v1', model: 'm' },
    });
    expect(ok.status).toBe(200);
    expect(ok.json?.data.baseUrl).toBe('https://api.example.com/v1');

    const other = await registerUser('whitelist2@example.com');
    const preset = await api('PUT', '/api/ai/settings', {
      cookie: other.cookie,
      body: { provider: 'deepseek', apiKey: USER_KEY, baseUrl: 'https://api.example.com/v1', model: 'deepseek-chat' },
    });
    expect(preset.status).toBe(200);
    expect(preset.json?.data.baseUrl).toBe('https://api.deepseek.com');
  });

  it('测试连接限流：同一用户 10 分钟内最多 5 次，第 6 次 429；不影响其他用户', async () => {
    stub = await startStub();
    const u = await registerUser('limit1@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: u.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });
    for (let i = 0; i < 5; i += 1) {
      const res = await api('POST', '/api/ai/settings/test', { cookie: u.cookie });
      expect(res.status).toBe(200);
      expect(res.json?.ok).toBe(true);
    }
    const sixth = await api('POST', '/api/ai/settings/test', { cookie: u.cookie });
    expect(sixth.status).toBe(429);
    expect(sixth.json?.error.code).toBe('AI_TEST_RATE_LIMITED');

    const other = await registerUser('limit2@example.com');
    await api('PUT', '/api/ai/settings', {
      cookie: other.cookie,
      body: { provider: 'custom', apiKey: USER_KEY, baseUrl: stub.url, model: 'stub-model' },
    });
    const otherRes = await api('POST', '/api/ai/settings/test', { cookie: other.cookie });
    expect(otherRes.status).toBe(200);
  });
});
