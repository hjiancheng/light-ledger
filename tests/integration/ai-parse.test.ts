import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '@/lib/db';
import { todayInShanghai } from '@/lib/dates';
import { api, registerUser } from '../helpers/http';
import { setupTestDb } from '../helpers/env';

setupTestDb();

interface Cat {
  id: number;
  name: string;
  type: 'expense' | 'income';
}

async function setupUser(email: string) {
  const user = await registerUser(email);
  const catsRes = await api('GET', '/api/categories', { cookie: user.cookie });
  return { ...user, cats: catsRes.json?.data as Cat[] };
}

/** 本地假的 OpenAI 兼容服务，用于验证真实的超时 / 上游错误 / 非法输出 / 低置信度处理 */
interface StubServer {
  url: string;
  calls: Array<{ url: string; headers: http.IncomingHttpHeaders; body: string }>;
  close: () => Promise<void>;
}

async function startStub(handler: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void): Promise<StubServer> {
  const calls: StubServer['calls'] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      calls.push({ url: req.url ?? '', headers: req.headers, body });
      handler(req, res, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function chatResponse(content: string): string {
  return JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
  });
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

async function enableRealLlmMode(baseUrl: string, timeoutMs = 150): Promise<void> {
  process.env.LLM_MOCK = '0';
  process.env.LLM_API_KEY = 'test-llm-key-do-not-log';
  process.env.LLM_BASE_URL = baseUrl;
  process.env.LLM_MODEL = 'stub-model';
  process.env.LLM_TIMEOUT_MS = String(timeoutMs);
}

describe('AI 一句话记账 —— 规则桩模式（LLM_MOCK=1）', () => {
  it('「午饭 15」返回草稿且不落库；用户确认前交易表仍为空', async () => {
    const u = await setupUser('ai1@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.draft).toMatchObject({
      type: 'expense',
      amountCents: 1500,
      categoryId: u.cats.find((c) => c.name === '餐饮' && c.type === 'expense')!.id,
      categoryName: '餐饮',
    });
    expect(res.json?.draft.categoryId).toBeTypeOf('number');
    expect(res.json?.draft.confidence).toBeGreaterThanOrEqual(0.6);

    const list = await api('GET', '/api/transactions?month=' + res.json?.draft.occurredAt.slice(0, 7), { cookie: u.cookie });
    expect(list.json?.data).toHaveLength(0);
    expect(list.json?.pagination.total).toBe(0);
  });

  it('无法识别金额 → 200 fallback low_confidence', async () => {
    const u = await setupUser('ai2@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '今天天气不错' } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: false, fallback: true, reason: 'low_confidence' });
  });

  it('输入校验：空文本 / 超过 200 字 → 400；未登录 → 401', async () => {
    const u = await setupUser('ai3@example.com');
    expect((await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '   ' } })).status).toBe(400);
    expect((await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '长'.repeat(201) } })).status).toBe(400);
    expect((await api('POST', '/api/ai/parse', { cookie: u.cookie, body: {} })).status).toBe(400);
    expect((await api('POST', '/api/ai/parse', { body: { text: '午饭 15' } })).status).toBe(401);
  });

  it('规则模式识别「我今天收入了30块」→ 收入 / 其他，确认保存后计入收入', async () => {
    const u = await setupUser('ai-income@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '我今天收入了30块' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    const incomeOther = u.cats.find((c) => c.type === 'income' && c.name === '其他')!;
    expect(res.json?.draft).toMatchObject({
      type: 'income',
      amountCents: 3000,
      categoryId: incomeOther.id,
      categoryName: '其他',
    });

    const saved = await api('POST', '/api/transactions', {
      cookie: u.cookie,
      body: {
        type: 'income',
        amount: '30',
        categoryId: incomeOther.id,
        occurredAt: res.json?.draft.occurredAt,
        note: res.json?.draft.note,
      },
    });
    expect(saved.status).toBe(201);
    expect(saved.json?.data.type).toBe('income');
    expect(saved.json?.data.amountCents).toBe(3000);
  });

  it('每用户每小时限流：超过上限返回 429 AI_RATE_LIMITED，且不影响其他用户', async () => {
    process.env.AI_RATE_LIMIT_PER_HOUR = '3';
    const u = await setupUser('ai4@example.com');
    const other = await setupUser('ai4b@example.com');

    for (let i = 0; i < 3; i += 1) {
      const ok = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15' } });
      expect(ok.status).toBe(200);
    }
    const blocked = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15' } });
    expect(blocked.status).toBe(429);
    expect(blocked.json?.error.code).toBe('AI_RATE_LIMITED');

    const otherOk = await api('POST', '/api/ai/parse', { cookie: other.cookie, body: { text: '午饭 15' } });
    expect(otherOk.status).toBe(200);
  });
});

describe('AI 一句话记账 —— 支付方式识别（规则桩）', () => {
  it('规则桩从一句话里识别微信 / 支付宝 / 花呗等渠道；没提到时为 null', async () => {
    const u = await setupUser('ai-pay1@example.com');
    const cases: Array<[string, string | null, string]> = [
      ['微信 午饭 15', 'wechat', '餐饮'],
      ['微信支付 奶茶 9', 'wechat', '餐饮'],
      ['支付宝 打车 12.5', 'alipay', '交通'],
      ['花呗 买书 45', 'alipay', '学习'],
      ['校园卡 食堂 12', 'campus', '餐饮'],
      ['现金 理发 35', 'cash', '其他'],
      ['午饭 15', null, '餐饮'],
    ];
    for (const [text, channel, category] of cases) {
      const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text } });
      expect(res.status, text).toBe(200);
      expect(res.json?.ok, text).toBe(true);
      expect(res.json?.draft.paymentChannel, text).toBe(channel);
      expect(res.json?.draft.categoryName, text).toBe(category);
    }
  });
});

describe('AI 一句话记账 —— 真实接口调用与失败/超时兜底', () => {
  it('成功：向上游发送模型请求（Bearer Key 只在服务端），解析 JSON 为草稿，响应不泄露 Key', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '15.5',
            category: '餐饮',
            occurredAt: todayInShanghai(),
            note: '午饭',
            confidence: 0.92,
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url, 1000);
    const u = await setupUser('ai5@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15.5' } });

    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.draft).toMatchObject({
      type: 'expense',
      amountCents: 1550,
      categoryName: '餐饮',
      occurredAt: todayInShanghai(),
      note: '午饭',
      confidence: 0.92,
    });
    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0]!.url).toBe('/chat/completions');
    expect(stub.calls[0]!.headers.authorization).toBe('Bearer test-llm-key-do-not-log');
    const upstreamBody = JSON.parse(stub.calls[0]!.body) as { model: string; temperature: number };
    expect(upstreamBody.model).toBe('stub-model');
    expect(upstreamBody.temperature).toBe(0);
    expect(res.text).not.toContain('test-llm-key-do-not-log');

    // 仍然不落库
    const list = await api('GET', '/api/transactions?month=2026-12', { cookie: u.cookie });
    expect(list.json?.data).toHaveLength(0);
  });

  it('上游超时：在超时时间内返回 fallback timeout，并记录 ai_calls（不存原文、不存 Key）', async () => {
    stub = await startStub((_req, res) => {
      // 故意不响应，等待被客户端中止
      res.on('close', () => undefined);
      void res;
    });
    await enableRealLlmMode(stub.url, 120);
    const u = await setupUser('ai6@example.com');
    const started = Date.now();
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '秘制红烧肉饭 28' } });
    const elapsed = Date.now() - started;

    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: false, fallback: true, reason: 'timeout' });
    expect(elapsed).toBeLessThan(2000);

    const db = openDb();
    const rows = db.prepare('SELECT ok, fallback_reason, latency_ms FROM ai_calls WHERE user_id = ?').all(u.userId) as Array<{
      ok: number;
      fallback_reason: string | null;
      latency_ms: number;
    }>;
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0]!.ok).toBe(0);
    expect(rows[0]!.fallback_reason).toBe('timeout');
    const raw = JSON.stringify(rows);
    expect(raw).not.toContain('秘制红烧肉饭');
    expect(raw).not.toContain('test-llm-key-do-not-log');
  });

  it('上游返回 500 → fallback upstream_error', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{"error":"boom"}');
    });
    await enableRealLlmMode(stub.url);
    const u = await setupUser('ai7@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15' } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: false, fallback: true, reason: 'upstream_error' });
  });

  it('上游返回非 JSON 内容或缺字段 → fallback invalid_output', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(chatResponse('我觉得这顿饭大概十五块钱'));
    });
    await enableRealLlmMode(stub.url);
    const u = await setupUser('ai8@example.com');
    const notJson = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15' } });
    expect(notJson.status).toBe(200);
    expect(notJson.json).toEqual({ ok: false, fallback: true, reason: 'invalid_output' });

    await stub.close();
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(chatResponse(JSON.stringify({ type: 'expense', amount: '15' })));
    });
    await enableRealLlmMode(stub.url);
    const u2 = await setupUser('ai8b@example.com');
    const missing = await api('POST', '/api/ai/parse', { cookie: u2.cookie, body: { text: '午饭 15' } });
    expect(missing.status).toBe(200);
    expect(missing.json).toEqual({ ok: false, fallback: true, reason: 'invalid_output' });
  });

  it('模型给出低置信度 → fallback low_confidence；未知分类映射到「其他」', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '30',
            category: '不存在的分类',
            occurredAt: '2026-12-05',
            note: '测试',
            confidence: 0.2,
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url);
    const u = await setupUser('ai9@example.com');
    const low = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '买了 30' } });
    expect(low.status).toBe(200);
    expect(low.json).toEqual({ ok: false, fallback: true, reason: 'low_confidence' });

    await stub.close();
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '30',
            category: '不存在的分类',
            occurredAt: '2026-12-05',
            note: '测试',
            confidence: 0.8,
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url);
    const u2 = await setupUser('ai9b@example.com');
    const mapped = await api('POST', '/api/ai/parse', { cookie: u2.cookie, body: { text: '买了 30' } });
    expect(mapped.status).toBe(200);
    expect(mapped.json?.ok).toBe(true);
    expect(mapped.json?.draft.categoryName).toBe('其他');
    expect(mapped.json?.draft.categoryId).toBe(u2.cats.find((c) => c.name === '其他' && c.type === 'expense')!.id);
  });

  it('真实模型编造过期日期（2025-06-11）→ 归一化为今天，保存后当期账单可见；提示词包含今天日期', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '15',
            category: '餐饮',
            occurredAt: '2025-06-11',
            note: '午饭',
            confidence: 0.95,
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url, 1000);
    const u = await setupUser('ai10@example.com');
    const today = todayInShanghai();

    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '午饭 15' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.draft.occurredAt).toBe(today);
    // 发送给模型的用户消息必须带今天的日期与日期规则，避免模型凭记忆编造年份
    expect(stub.calls).toHaveLength(1);
    const upstream = JSON.parse(stub.calls[0]!.body) as { messages: Array<{ role: string; content: string }> };
    const userMsg = upstream.messages.find((m) => m.role === 'user')?.content ?? '';
    expect(userMsg).toContain(today);
    expect(userMsg).toContain('日期');

    // 用户确认保存（与前端「识别并保存」相同的请求体）后，记录出现在当月账单而不是 2025-06
    const draft = res.json!.draft as { type: 'expense'; amountCents: number; categoryId: number; occurredAt: string; note: string };
    const saved = await api('POST', '/api/transactions', {
      cookie: u.cookie,
      body: {
        type: draft.type,
        amount: '15',
        categoryId: draft.categoryId,
        occurredAt: draft.occurredAt,
        note: draft.note,
      },
    });
    expect(saved.status).toBe(201);
    expect(saved.json?.data.occurredAt).toBe(today);
    const monthList = await api('GET', `/api/transactions?month=${today.slice(0, 7)}`, { cookie: u.cookie });
    expect(monthList.json?.data).toHaveLength(1);
    expect(monthList.json?.data[0].note).toBe('午饭');
    const staleList = await api('GET', '/api/transactions?month=2025-06', { cookie: u.cookie });
    expect(staleList.json?.pagination.total).toBe(0);
  });

  it('真实模型：读取模型返回的 paymentChannel；缺失或非法时按原文关键词兜底识别', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '20',
            category: '餐饮',
            occurredAt: todayInShanghai(),
            note: '午饭',
            confidence: 0.93,
            paymentChannel: 'alipay',
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url, 1000);
    const u = await setupUser('ai-pay2@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: u.cookie, body: { text: '支付宝 午饭 20' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.draft.paymentChannel).toBe('alipay');
    const upstream = JSON.parse(stub.calls[0]!.body) as { messages: Array<{ role: string; content: string }> };
    const userMsg = upstream.messages.find((m) => m.role === 'user')?.content ?? '';
    expect(userMsg).toContain('可选支付方式');
    expect(userMsg).toContain('微信支付');

    // 模型返回非法渠道 + 空渠道：按原文关键词兜底（微信 → wechat；没提到 → null）
    await stub.close();
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '15',
            category: '餐饮',
            occurredAt: todayInShanghai(),
            note: '午饭',
            confidence: 0.95,
            paymentChannel: 'paypal',
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url, 1000);
    const u2 = await setupUser('ai-pay3@example.com');
    const fallback = await api('POST', '/api/ai/parse', { cookie: u2.cookie, body: { text: '微信 午饭 15' } });
    expect(fallback.json?.ok).toBe(true);
    expect(fallback.json?.draft.paymentChannel).toBe('wechat');

    await stub.close();
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            type: 'expense',
            amount: '15',
            category: '餐饮',
            occurredAt: todayInShanghai(),
            note: '午饭',
            confidence: 0.95,
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url, 1000);
    const u3 = await setupUser('ai-pay4@example.com');
    const none = await api('POST', '/api/ai/parse', { cookie: u3.cookie, body: { text: '午饭 15' } });
    expect(none.json?.ok).toBe(true);
    expect(none.json?.draft.paymentChannel).toBeNull();
  });
});
