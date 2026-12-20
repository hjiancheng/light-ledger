import { describe, expect, it } from 'vitest';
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
  const food = cats.find((c) => c.name === '餐饮' && c.type === 'expense')!;
  const transport = cats.find((c) => c.name === '交通' && c.type === 'expense')!;
  const income = cats.find((c) => c.name === '生活费' && c.type === 'income')!;
  return { ...user, food, transport, income };
}

async function addTx(
  cookie: string,
  type: 'expense' | 'income',
  amount: string,
  categoryId: number,
  occurredAt: string,
): Promise<void> {
  const res = await api('POST', '/api/transactions', {
    cookie,
    body: { type, amount, categoryId, occurredAt },
  });
  if (res.status !== 201) throw new Error(`create tx failed: ${res.status} ${res.text}`);
}

async function getBudgets(cookie: string, month = '2026-12') {
  const res = await api('GET', `/api/budgets?month=${month}`, { cookie });
  return res;
}

describe('月度预算与提醒（FR-4）', () => {
  it('总预算 upsert：重复 PUT 只更新同一条；未设置时返回空数组', async () => {
    const u = await setupUser('bud1@example.com');
    const empty = await getBudgets(u.cookie);
    expect(empty.status).toBe(200);
    expect(empty.json?.data).toEqual([]);

    const first = await api('PUT', '/api/budgets', {
      cookie: u.cookie,
      body: { month: '2026-12', amount: '2000' },
    });
    expect(first.status).toBe(200);
    expect(first.json?.data).toMatchObject({
      month: '2026-12',
      categoryId: null,
      categoryName: '总预算',
      amountCents: 200000,
      spentCents: 0,
      percent: 0,
      status: 'normal',
    });

    const second = await api('PUT', '/api/budgets', {
      cookie: u.cookie,
      body: { month: '2026-12', amount: 2500 },
    });
    expect(second.status).toBe(200);
    expect(second.json?.data.amountCents).toBe(250000);
    expect(second.json?.data.id).toBe(first.json?.data.id);

    const list = await getBudgets(u.cookie);
    expect(list.json?.data).toHaveLength(1);
  });

  it('总预算状态随支出变化：79.99% normal → 80% warning → 100% warning（不算超支）→ 100.01% exceeded；收入与上月不消耗预算', async () => {
    const u = await setupUser('bud2@example.com');
    await api('PUT', '/api/budgets', { cookie: u.cookie, body: { month: '2026-12', amount: '1000' } });

    // 收入 500 与上月支出 300 都不应计入本月预算已用
    await addTx(u.cookie, 'income', '500', u.income.id, '2026-12-01');
    await addTx(u.cookie, 'expense', '300', u.food.id, '2026-11-30');

    let res = await getBudgets(u.cookie);
    let total = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === null);
    expect(total).toMatchObject({ spentCents: 0, status: 'normal' });

    await addTx(u.cookie, 'expense', '799', u.food.id, '2026-12-05'); // 79.9%
    res = await getBudgets(u.cookie);
    total = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === null);
    expect(total).toMatchObject({ spentCents: 79900, status: 'normal', percent: 79.9 });

    await addTx(u.cookie, 'expense', '1', u.transport.id, '2026-12-06'); // 恰好 800 = 80%
    res = await getBudgets(u.cookie);
    total = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === null);
    expect(total).toMatchObject({ spentCents: 80000, status: 'warning', percent: 80 });

    await addTx(u.cookie, 'expense', '200', u.food.id, '2026-12-07'); // 恰好 1000 = 100%
    res = await getBudgets(u.cookie);
    total = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === null);
    expect(total).toMatchObject({ spentCents: 100000, status: 'warning', percent: 100 });

    await addTx(u.cookie, 'expense', '0.01', u.food.id, '2026-12-08'); // 1000.01 = 100.01%
    res = await getBudgets(u.cookie);
    total = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === null);
    expect(total).toMatchObject({ spentCents: 100001, status: 'exceeded', percent: 100 });
  });

  it('分类预算只统计该分类的支出；与总预算并存互不干扰', async () => {
    const u = await setupUser('bud3@example.com');
    await api('PUT', '/api/budgets', { cookie: u.cookie, body: { month: '2026-12', amount: '2000' } });
    const catBudget = await api('PUT', '/api/budgets', {
      cookie: u.cookie,
      body: { month: '2026-12', categoryId: u.food.id, amount: '600' },
    });
    expect(catBudget.status).toBe(200);
    expect(catBudget.json?.data).toMatchObject({
      categoryId: u.food.id,
      categoryName: '餐饮',
      amountCents: 60000,
      spentCents: 0,
      status: 'normal',
    });

    await addTx(u.cookie, 'expense', '500', u.food.id, '2026-12-02');
    await addTx(u.cookie, 'expense', '100', u.transport.id, '2026-12-03');
    await addTx(u.cookie, 'expense', '150', u.food.id, '2026-12-04');

    const res = await getBudgets(u.cookie);
    expect(res.json?.data).toHaveLength(2);
    const foodB = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === u.food.id);
    const totalB = res.json?.data.find((b: { categoryId: number | null }) => b.categoryId === null);
    expect(foodB).toMatchObject({ spentCents: 65000, status: 'exceeded', percent: 108.3 });
    expect(totalB).toMatchObject({ spentCents: 75000, status: 'normal', percent: 37.5 });

    // 不跨月：上月餐饮支出不计入 12 月分类预算
    await addTx(u.cookie, 'expense', '999', u.food.id, '2026-11-15');
    const again = await getBudgets(u.cookie);
    const foodB2 = again.json?.data.find((b: { categoryId: number | null }) => b.categoryId === u.food.id);
    expect(foodB2.spentCents).toBe(65000);
  });

  it('修改/删除交易后已用金额同步；删除预算后回到未设置', async () => {
    const u = await setupUser('bud4@example.com');
    await api('PUT', '/api/budgets', { cookie: u.cookie, body: { month: '2026-12', amount: '100' } });

    const created = await api('POST', '/api/transactions', {
      cookie: u.cookie,
      body: { type: 'expense', amount: '120', categoryId: u.food.id, occurredAt: '2026-12-05' },
    });
    const txId = created.json?.data.id as number;

    let res = await getBudgets(u.cookie);
    expect(res.json?.data[0]).toMatchObject({ spentCents: 12000, status: 'exceeded' });

    const patched = await api('PATCH', `/api/transactions/${txId}`, {
      cookie: u.cookie,
      body: { amount: '50' },
    });
    expect(patched.status).toBe(200);

    res = await getBudgets(u.cookie);
    expect(res.json?.data[0]).toMatchObject({ spentCents: 5000, status: 'normal', percent: 50 });

    const deleted = await api('DELETE', `/api/transactions/${txId}`, { cookie: u.cookie });
    expect(deleted.status).toBe(204);
    res = await getBudgets(u.cookie);
    expect(res.json?.data[0]).toMatchObject({ spentCents: 0, status: 'normal', percent: 0 });

    const budgetId = res.json?.data[0].id as number;
    const delBudget = await api('DELETE', `/api/budgets/${budgetId}`, { cookie: u.cookie });
    expect(delBudget.status).toBe(204);

    res = await getBudgets(u.cookie);
    expect(res.json?.data).toEqual([]);

    const delAgain = await api('DELETE', `/api/budgets/${budgetId}`, { cookie: u.cookie });
    expect(delAgain.status).toBe(404);
    expect(delAgain.json?.error.code).toBe('BUDGET_NOT_FOUND');
  });

  it('参数校验：缺月份、非法月份、非法金额、收入分类、非法 ID', async () => {
    const u = await setupUser('bud5@example.com');

    expect((await api('GET', '/api/budgets', { cookie: u.cookie })).status).toBe(400);
    expect((await api('GET', '/api/budgets?month=2026-13', { cookie: u.cookie })).status).toBe(400);

    const zero = await api('PUT', '/api/budgets', {
      cookie: u.cookie,
      body: { month: '2026-12', amount: '0' },
    });
    expect(zero.status).toBe(400);

    const badMonth = await api('PUT', '/api/budgets', {
      cookie: u.cookie,
      body: { month: '2026-1', amount: '100' },
    });
    expect(badMonth.status).toBe(400);

    const incomeCat = await api('PUT', '/api/budgets', {
      cookie: u.cookie,
      body: { month: '2026-12', categoryId: u.income.id, amount: '100' },
    });
    expect(incomeCat.status).toBe(400);

    const missing = await api('DELETE', '/api/budgets/abc', { cookie: u.cookie });
    expect(missing.status).toBe(404);
  });

  it('数据隔离：用户 B 看不到 A 的预算，不能修改或删除 A 的预算', async () => {
    const a = await setupUser('bud6a@example.com');
    const b = await setupUser('bud6b@example.com');
    const created = await api('PUT', '/api/budgets', {
      cookie: a.cookie,
      body: { month: '2026-12', amount: '1000' },
    });
    const budgetId = created.json?.data.id as number;
    await addTx(a.cookie, 'expense', '500', a.food.id, '2026-12-05');

    const listB = await getBudgets(b.cookie);
    expect(listB.json?.data).toEqual([]);

    // B 的 spend 计算不含 A 的数据：B 设置预算后已用应为 0
    const bBudget = await api('PUT', '/api/budgets', {
      cookie: b.cookie,
      body: { month: '2026-12', amount: '1000' },
    });
    expect(bBudget.json?.data.spentCents).toBe(0);

    // B 用 A 的分类设置分类预算 → 404
    const foreignCat = await api('PUT', '/api/budgets', {
      cookie: b.cookie,
      body: { month: '2026-12', categoryId: a.food.id, amount: '100' },
    });
    expect(foreignCat.status).toBe(404);
    expect(foreignCat.json?.error.code).toBe('CATEGORY_NOT_FOUND');

    const delOther = await api('DELETE', `/api/budgets/${budgetId}`, { cookie: b.cookie });
    expect(delOther.status).toBe(404);
    expect(delOther.json?.error.code).toBe('BUDGET_NOT_FOUND');

    const noAuth = await api('GET', '/api/budgets?month=2026-12');
    expect(noAuth.status).toBe(401);
  });
});
