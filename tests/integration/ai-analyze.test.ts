import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
  const cats = catsRes.json?.data as Cat[];
  return {
    ...user,
    cats,
    food: cats.find((c) => c.name === '餐饮' && c.type === 'expense')!,
    transport: cats.find((c) => c.name === '交通' && c.type === 'expense')!,
    income: cats.find((c) => c.name === '生活费' && c.type === 'income')!,
  };
}

async function addTx(
  cookie: string,
  body: { type: 'expense' | 'income'; amount: string; categoryId: number; occurredAt: string; note?: string },
): Promise<void> {
  const res = await api('POST', '/api/transactions', { cookie, body });
  if (res.status !== 201) throw new Error(`create tx failed: ${res.status} ${res.text}`);
}

interface StubServer {
  url: string;
  calls: Array<{ url: string; headers: http.IncomingHttpHeaders; body: string }>;
  close: () => Promise<void>;
}

async function startStub(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<StubServer> {
  const calls: StubServer['calls'] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      calls.push({ url: req.url ?? '', headers: req.headers, body });
      handler(req, res);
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
    id: 'chatcmpl-analyze',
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
  process.env.LLM_API_KEY = 'test-analyze-key-do-not-log';
  process.env.LLM_BASE_URL = baseUrl;
  process.env.LLM_MODEL = 'stub-model';
  process.env.LLM_TIMEOUT_MS = String(timeoutMs);
}

async function seedDecember(u: Awaited<ReturnType<typeof setupUser>>): Promise<void> {
  await addTx(u.cookie, { type: 'income', amount: '1500', categoryId: u.income.id, occurredAt: '2026-12-01' });
  await addTx(u.cookie, { type: 'expense', amount: '500', categoryId: u.food.id, occurredAt: '2026-12-05', note: '私密午饭备注' });
  await addTx(u.cookie, { type: 'expense', amount: '100', categoryId: u.transport.id, occurredAt: '2026-12-06' });
  await api('PUT', '/api/budgets', { cookie: u.cookie, body: { month: '2026-12', amount: '500' } });
  await api('PUT', '/api/budgets', {
    cookie: u.cookie,
    body: { month: '2026-12', categoryId: u.food.id, amount: '400' },
  });
}

describe('AI 自动账单分析 —— 规则模式（LLM_MOCK=1）', () => {
  it('按当前用户、当前月聚合事实：超支与分类超支体现在分析结论里，且不泄露备注原文', async () => {
    const u = await setupUser('ana1@example.com');
    await seedDecember(u);

    const res = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.month).toBe('2026-12');
    expect(res.json?.source).toBe('rules');
    expect(res.json?.fallback).toBe(false);

    expect(res.json?.facts).toMatchObject({
      incomeCents: 150000,
      expenseCents: 60000,
      netCents: 90000,
      savingsRate: 60,
      empty: false,
      prevExpenseCents: 0,
      expenseChangePercent: null,
    });
    expect(res.json?.facts.topCategories[0]).toMatchObject({ name: '餐饮', amountCents: 50000, percent: 83.3 });
    expect(res.json?.facts.totalBudget).toMatchObject({ amountCents: 50000, spentCents: 60000, status: 'exceeded' });
    expect(res.json?.facts.categoryBudgets[0]).toMatchObject({ name: '餐饮', status: 'exceeded', percent: 125 });
    expect(res.json?.facts.maxDay).toEqual({ date: '2026-12-05', expenseCents: 50000 });

    const analysis = res.json?.analysis;
    expect(analysis.headline).toContain('超支');
    expect(analysis.score).toBeLessThanOrEqual(60);
    expect(analysis.summary).toContain('¥600.00');
    expect(analysis.insights.some((i: { label: string; tone: string }) => i.label === '预算进度' && i.tone === 'warning')).toBe(true);
    expect(analysis.suggestions.join('｜')).toContain('超支');

    // 聚合事实与响应都不应包含备注原文
    expect(res.text).not.toContain('私密午饭备注');
  });

  it('空月份返回「待记录」分析；不同用户之间互不影响', async () => {
    const a = await setupUser('ana2a@example.com');
    const b = await setupUser('ana2b@example.com');
    await seedDecember(a);

    const resB = await api('POST', '/api/ai/analyze', { cookie: b.cookie, body: { month: '2026-12' } });
    expect(resB.status).toBe(200);
    expect(resB.json?.facts.empty).toBe(true);
    expect(resB.json?.facts.expenseCents).toBe(0);
    expect(resB.json?.analysis.level).toBe('待记录');
    expect(resB.json?.analysis.headline).toContain('还没有');

    const resA = await api('POST', '/api/ai/analyze', { cookie: a.cookie, body: { month: '2026-12' } });
    expect(resA.json?.facts.empty).toBe(false);
    expect(resA.json?.facts.expenseCents).toBe(60000);
  });

  it('参数校验：缺月份 / 非法月份 400；未登录 401；超出每小时限流 429', async () => {
    process.env.AI_RATE_LIMIT_PER_HOUR = '2';
    const u = await setupUser('ana3@example.com');
    expect((await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: {} })).status).toBe(400);
    expect((await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-13' } })).status).toBe(400);
    expect((await api('POST', '/api/ai/analyze', { body: { month: '2026-12' } })).status).toBe(401);

    const first = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(first.status).toBe(200);
    const second = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(second.status).toBe(200);
    const third = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(third.status).toBe(429);
    expect(third.json?.error.code).toBe('AI_RATE_LIMITED');
  });
});

describe('AI 自动账单分析 —— 真实接口调用与兜底', () => {
  it('成功：只把聚合事实发给大模型（不含备注原文与 Key 泄露），采用模型生成的解读', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        chatResponse(
          JSON.stringify({
            summary: '本月餐饮占比偏高，且已超出预算，建议接下来优先控制外卖和聚餐。',
            insights: [
              { label: '餐饮预警', text: '餐饮支出占比超过八成，是本月超支的主要原因。', tone: 'warning' },
              { label: '结余尚可', text: '收入减支出后仍有 900 元结余，基础不错。', tone: 'positive' },
            ],
            suggestions: ['给餐饮单独设置一个更贴近实际的分类预算。', '接下来一周尽量食堂就餐，把超支的 100 元省回来。'],
          }),
        ),
      );
    });
    await enableRealLlmMode(stub.url, 1000);
    const u = await setupUser('ana4@example.com');
    await seedDecember(u);

    const res = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(res.status).toBe(200);
    expect(res.json?.source).toBe('llm');
    expect(res.json?.fallback).toBe(false);
    expect(res.json?.analysis.summary).toContain('餐饮占比偏高');
    expect(res.json?.analysis.insights[0]).toMatchObject({ label: '餐饮预警', tone: 'warning' });
    expect(res.json?.analysis.suggestions).toHaveLength(2);
    expect(typeof res.json?.analysis.score).toBe('number');

    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0]!.url).toBe('/chat/completions');
    expect(stub.calls[0]!.headers.authorization).toBe('Bearer test-analyze-key-do-not-log');
    expect(stub.calls[0]!.body).not.toContain('私密午饭备注');
    expect(res.text).not.toContain('test-analyze-key-do-not-log');
    expect(res.text).not.toContain('私密午饭备注');
  });

  it('上游 500 → 回退本地规则并标记 fallback / upstream_error', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{"error":"boom"}');
    });
    await enableRealLlmMode(stub.url);
    const u = await setupUser('ana5@example.com');
    await seedDecember(u);

    const res = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(res.status).toBe(200);
    expect(res.json?.source).toBe('rules');
    expect(res.json?.fallback).toBe(true);
    expect(res.json?.reason).toBe('upstream_error');
    expect(res.json?.analysis.headline).toContain('超支');
    expect(res.json?.analysis.summary.length).toBeGreaterThan(10);
  });

  it('上游超时 → 在超时时间内回退本地规则（timeout）', async () => {
    stub = await startStub((_req, res) => {
      res.on('close', () => undefined);
      void res;
    });
    await enableRealLlmMode(stub.url, 120);
    const u = await setupUser('ana6@example.com');
    await seedDecember(u);

    const started = Date.now();
    const res = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    const elapsed = Date.now() - started;
    expect(res.status).toBe(200);
    expect(res.json?.source).toBe('rules');
    expect(res.json?.fallback).toBe(true);
    expect(res.json?.reason).toBe('timeout');
    expect(elapsed).toBeLessThan(2000);
    expect(res.json?.analysis.insights.length).toBeGreaterThanOrEqual(3);
  });

  it('模型返回非 JSON 或字段不合法 → 回退本地规则（invalid_output）', async () => {
    stub = await startStub((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(chatResponse('这不是 JSON，而是一段普通文字'));
    });
    await enableRealLlmMode(stub.url);
    const u = await setupUser('ana7@example.com');
    await seedDecember(u);

    const res = await api('POST', '/api/ai/analyze', { cookie: u.cookie, body: { month: '2026-12' } });
    expect(res.status).toBe(200);
    expect(res.json?.source).toBe('rules');
    expect(res.json?.fallback).toBe(true);
    expect(res.json?.reason).toBe('invalid_output');
    expect(res.json?.analysis.suggestions.length).toBeGreaterThanOrEqual(1);
  });
});
