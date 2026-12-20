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
  systemKey?: string | null;
}

async function getCategories(cookie: string): Promise<Cat[]> {
  const res = await api('GET', '/api/categories', { cookie });
  return res.json?.data as Cat[];
}

/** 本地假的 OpenAI 兼容服务，验证真实模型返回的分类建议与边界 */
interface StubServer {
  url: string;
  close: () => Promise<void>;
}

async function startStub(content: Record<string, unknown>): Promise<StubServer> {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'chatcmpl-test',
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(content) }, finish_reason: 'stop' }],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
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

async function enableRealLlmMode(baseUrl: string): Promise<void> {
  process.env.LLM_MOCK = '0';
  process.env.LLM_API_KEY = 'test-llm-key-do-not-log';
  process.env.LLM_BASE_URL = baseUrl;
  process.env.LLM_MODEL = 'stub-model';
  process.env.LLM_TIMEOUT_MS = '1000';
}

describe('AI 快记分类建议 —— 规则模式与自动创建分类闭环', () => {
  it('「健身房 30」先落到「其他」并给出建议；自动创建「运动健身」后再识别就直接命中', async () => {
    const user = await registerUser('sug1@example.com');

    const first = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '健身房 30' } });
    expect(first.status).toBe(200);
    expect(first.json?.ok).toBe(true);
    expect(first.json?.draft.categoryName).toBe('其他');
    expect(first.json?.draft.suggestedCategory).toEqual({ name: '运动健身', type: 'expense' });
    // 只是草稿：建议不会偷偷写入分类表或交易表
    expect((await getCategories(user.cookie)).some((c) => c.name === '运动健身')).toBe(false);

    const created = await api('POST', '/api/categories', {
      cookie: user.cookie,
      body: { name: first.json?.draft.suggestedCategory.name, type: first.json?.draft.suggestedCategory.type },
    });
    expect(created.status).toBe(201);
    const newId = created.json?.data.id as number;

    const second = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '健身房 30' } });
    expect(second.status).toBe(200);
    expect(second.json?.ok).toBe(true);
    expect(second.json?.draft.categoryId).toBe(newId);
    expect(second.json?.draft.categoryName).toBe('运动健身');
    expect(second.json?.draft.suggestedCategory).toBeUndefined();

    // 确认后保存，交易正确归到新分类
    const saved = await api('POST', '/api/transactions', {
      cookie: user.cookie,
      body: {
        type: second.json?.draft.type,
        amount: '30',
        categoryId: second.json?.draft.categoryId,
        occurredAt: second.json?.draft.occurredAt,
        note: second.json?.draft.note,
      },
    });
    expect(saved.status).toBe(201);
    expect(saved.json?.data.category).toMatchObject({ id: newId, name: '运动健身' });
  });

  it('重命名默认分类「餐饮」为「吃饭」后 AI 仍命中「吃饭」；删除后建议补建「餐饮」', async () => {
    const user = await registerUser('sug6@example.com');
    const cats = await getCategories(user.cookie);
    const food = cats.find((c) => c.name === '餐饮' && c.type === 'expense')!;
    expect(food.systemKey).toBe('food');

    const renamed = await api('PATCH', `/api/categories/${food.id}`, {
      cookie: user.cookie,
      body: { name: '吃饭' },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.json?.data).toMatchObject({ name: '吃饭', systemKey: 'food' });

    const afterRename = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '午饭 15' } });
    expect(afterRename.status).toBe(200);
    expect(afterRename.json?.ok).toBe(true);
    expect(afterRename.json?.draft.categoryId).toBe(food.id);
    expect(afterRename.json?.draft.categoryName).toBe('吃饭');
    expect(afterRename.json?.draft.suggestedCategory).toBeUndefined();

    const removed = await api('DELETE', `/api/categories/${food.id}`, { cookie: user.cookie });
    expect(removed.status).toBe(204);

    const afterDelete = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '午饭 15' } });
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.json?.ok).toBe(true);
    expect(afterDelete.json?.draft.categoryName).toBe('其他');
    expect(afterDelete.json?.draft.suggestedCategory).toEqual({ name: '餐饮', type: 'expense' });
  });

  it('建议创建的分类属于当前用户，不影响其他用户', async () => {
    const a = await registerUser('sug2a@example.com');
    const b = await registerUser('sug2b@example.com');
    const created = await api('POST', '/api/categories', { cookie: a.cookie, body: { name: '运动健身', type: 'expense' } });
    expect(created.status).toBe(201);

    const resB = await api('POST', '/api/ai/parse', { cookie: b.cookie, body: { text: '健身房 30' } });
    expect(resB.status).toBe(200);
    expect(resB.json?.draft.categoryName).toBe('其他');
    expect(resB.json?.draft.suggestedCategory).toEqual({ name: '运动健身', type: 'expense' });
  });
});

describe('AI 快记分类建议 —— 真实模型输出校验', () => {
  it('模型按提示返回 category=「其他」+ suggestNewCategory：仍附带建议新分类；创建后再次解析自动命中', async () => {
    stub = await startStub({
      type: 'expense',
      amount: '30',
      category: '其他',
      suggestNewCategory: '运动健身',
      occurredAt: '2026-12-20',
      note: '健身房 30',
      confidence: 0.9,
    });
    await enableRealLlmMode(stub.url);
    const user = await registerUser('sug6@example.com');
    const first = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '健身房 30' } });
    expect(first.status).toBe(200);
    expect(first.json?.ok).toBe(true);
    expect(first.json?.draft.categoryName).toBe('其他');
    expect(first.json?.draft.suggestedCategory).toEqual({ name: '运动健身', type: 'expense' });

    const created = await api('POST', '/api/categories', { cookie: user.cookie, body: { name: '运动健身', type: 'expense' } });
    expect(created.status).toBe(201);
    const second = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '健身房 30' } });
    expect(second.json?.draft.categoryName).toBe('运动健身');
    expect(second.json?.draft.suggestedCategory).toBeUndefined();
  });

  it('模型返回列表外分类 + suggestNewCategory：落到「其他」并附带建议', async () => {
    stub = await startStub({
      type: 'expense',
      amount: '30',
      category: '运动健身',
      suggestNewCategory: '运动健身',
      occurredAt: '2026-12-20',
      note: '健身房',
      confidence: 0.88,
    });
    await enableRealLlmMode(stub.url);
    const user = await registerUser('sug3@example.com');
    const res = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '健身房 30' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.draft.categoryName).toBe('其他');
    expect(res.json?.draft.suggestedCategory).toEqual({ name: '运动健身', type: 'expense' });
  });

  it('模型建议的名称已存在于用户分类中：直接选用该分类，不重复建议', async () => {
    const user = await registerUser('sug4@example.com');
    const created = await api('POST', '/api/categories', { cookie: user.cookie, body: { name: '运动健身', type: 'expense' } });
    const newId = created.json?.data.id as number;

    stub = await startStub({
      type: 'expense',
      amount: '30',
      category: '运动健身',
      suggestNewCategory: '运动健身',
      occurredAt: '2026-12-20',
      note: '健身房',
      confidence: 0.88,
    });
    await enableRealLlmMode(stub.url);
    const res = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '健身房 30' } });
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.draft.categoryId).toBe(newId);
    expect(res.json?.draft.categoryName).toBe('运动健身');
    expect(res.json?.draft.suggestedCategory).toBeUndefined();
  });

  it('模型给出非法建议名（过长/特殊字符/其他）时忽略建议，仅映射为「其他」', async () => {
    for (const [index, bad] of ['超'.repeat(13), '运动<健身>', '其他', ''].entries()) {
      stub = await startStub({
        type: 'expense',
        amount: '30',
        category: '不存在的分类',
        suggestNewCategory: bad,
        occurredAt: '2026-12-20',
        note: '测试',
        confidence: 0.8,
      });
      await enableRealLlmMode(stub.url);
      const user = await registerUser(`sug5-${index}@example.com`);
      const res = await api('POST', '/api/ai/parse', { cookie: user.cookie, body: { text: '买了 30' } });
      expect(res.status).toBe(200);
      expect(res.json?.ok).toBe(true);
      expect(res.json?.draft.categoryName).toBe('其他');
      expect(res.json?.draft.suggestedCategory).toBeUndefined();
      await stub.close();
      stub = null;
    }
  });
});
