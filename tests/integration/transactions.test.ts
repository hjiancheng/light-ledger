import { describe, expect, it } from 'vitest';
import { api, registerUser, TEST_PASSWORD } from '../helpers/http';
import { setupTestDb } from '../helpers/env';

setupTestDb();

interface Cat {
  id: number;
  name: string;
  type: 'expense' | 'income';
}

async function getCategories(cookie: string): Promise<Cat[]> {
  const res = await api('GET', '/api/categories', { cookie });
  return res.json?.data as Cat[];
}

async function createTx(
  cookie: string,
  body: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, any> | null }> {
  const res = await api('POST', '/api/transactions', { cookie, body });
  return { status: res.status, json: res.json };
}

describe('分类管理（FR-3）', () => {
  it('新增、重名冲突 409、改名、删除未使用分类 204', async () => {
    const { cookie } = await registerUser('cat1@example.com');
    const create = await api('POST', '/api/categories', {
      cookie,
      body: { name: '宠物', type: 'expense' },
    });
    expect(create.status).toBe(201);
    expect(create.json?.data).toMatchObject({ name: '宠物', type: 'expense', isDefault: false });
    const id = create.json!.data.id as number;

    const dup = await api('POST', '/api/categories', {
      cookie,
      body: { name: '宠物', type: 'expense' },
    });
    expect(dup.status).toBe(409);
    expect(dup.json?.error.code).toBe('CATEGORY_EXISTS');

    const dupOtherTypeOk = await api('POST', '/api/categories', {
      cookie,
      body: { name: '宠物', type: 'income' },
    });
    expect(dupOtherTypeOk.status).toBe(201);

    const rename = await api('PATCH', `/api/categories/${id}`, {
      cookie,
      body: { name: '宠物用品' },
    });
    expect(rename.status).toBe(200);
    expect(rename.json?.data.name).toBe('宠物用品');

    const del = await api('DELETE', `/api/categories/${id}`, { cookie });
    expect(del.status).toBe(204);

    const list = await getCategories(cookie);
    expect(list.some((c) => c.name === '宠物用品')).toBe(false);
  });

  it('被交易引用的分类不可删除（409）；未使用分类可以删除', async () => {
    const { cookie } = await registerUser('cat2@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮' && c.type === 'expense')!;
    const otherExpense = cats.find((c) => c.name === '其他' && c.type === 'expense')!;

    await createTx(cookie, { type: 'expense', amount: '12', categoryId: food.id, occurredAt: '2026-12-01' });

    const inUse = await api('DELETE', `/api/categories/${food.id}`, { cookie });
    expect(inUse.status).toBe(409);
    expect(inUse.json?.error.code).toBe('CATEGORY_IN_USE');

    const unused = await api('DELETE', `/api/categories/${otherExpense.id}`, { cookie });
    expect(unused.status).toBe(204);
  });

  it('不能修改或删除他人的分类（404）', async () => {
    const a = await registerUser('cat3a@example.com');
    const b = await registerUser('cat3b@example.com');
    const create = await api('POST', '/api/categories', { cookie: a.cookie, body: { name: '旅行', type: 'expense' } });
    const id = create.json!.data.id as number;

    const rename = await api('PATCH', `/api/categories/${id}`, { cookie: b.cookie, body: { name: '偷改' } });
    expect(rename.status).toBe(404);
    expect(rename.json?.error.code).toBe('CATEGORY_NOT_FOUND');

    const del = await api('DELETE', `/api/categories/${id}`, { cookie: b.cookie });
    expect(del.status).toBe(404);
  });
});

describe('交易记录 CRUD 与校验（FR-2）', () => {
  it('支付方式：创建 / 编辑 / 列表筛选 / 未记录筛选 / 非法值 400，默认未记录', async () => {
    const { cookie } = await registerUser('tx-pay@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮' && c.type === 'expense')!;
    const transport = cats.find((c) => c.name === '交通' && c.type === 'expense')!;

    const noChannel = await createTx(cookie, {
      type: 'expense',
      amount: '10',
      categoryId: food.id,
      note: '未写支付方式',
      occurredAt: '2026-12-02',
    });
    expect(noChannel.status).toBe(201);
    expect(noChannel.json?.data.paymentChannel).toBe('');

    const wechat = await createTx(cookie, {
      type: 'expense',
      amount: '15',
      categoryId: food.id,
      note: '微信午饭',
      occurredAt: '2026-12-03',
      paymentChannel: 'wechat',
    });
    expect(wechat.status).toBe(201);
    expect(wechat.json?.data.paymentChannel).toBe('wechat');

    const alipay = await createTx(cookie, {
      type: 'expense',
      amount: '4',
      categoryId: transport.id,
      note: '支付宝地铁',
      occurredAt: '2026-12-04',
      paymentChannel: 'alipay',
    });
    expect(alipay.status).toBe(201);

    const bad = await createTx(cookie, {
      type: 'expense',
      amount: '8',
      categoryId: food.id,
      note: '非法渠道',
      occurredAt: '2026-12-04',
      paymentChannel: 'paypal',
    });
    expect(bad.status).toBe(400);

    // 列表筛选：按渠道 / 未记录 / 非法参数
    const onlyWechat = await api('GET', '/api/transactions?month=2026-12&channel=wechat', { cookie });
    expect(onlyWechat.status).toBe(200);
    expect(onlyWechat.json?.data).toHaveLength(1);
    expect(onlyWechat.json?.data[0].note).toBe('微信午饭');
    expect(onlyWechat.json?.summary.expenseCents).toBe(1500);

    const onlyNone = await api('GET', '/api/transactions?month=2026-12&channel=none', { cookie });
    expect(onlyNone.json?.data).toHaveLength(1);
    expect(onlyNone.json?.data[0].note).toBe('未写支付方式');

    const badFilter = await api('GET', '/api/transactions?month=2026-12&channel=paypal', { cookie });
    expect(badFilter.status).toBe(400);

    // 编辑：可补记支付方式，也可清空为未记录；不传 paymentChannel 时保持原值
    const id = wechat.json!.data.id as number;
    const patched = await api('PATCH', `/api/transactions/${id}`, { cookie, body: { paymentChannel: 'cash' } });
    expect(patched.status).toBe(200);
    expect(patched.json?.data.paymentChannel).toBe('cash');

    const patchedOther = await api('PATCH', `/api/transactions/${id}`, { cookie, body: { note: '改备注不动支付方式' } });
    expect(patchedOther.json?.data.paymentChannel).toBe('cash');

    const cleared = await api('PATCH', `/api/transactions/${id}`, { cookie, body: { paymentChannel: '' } });
    expect(cleared.status).toBe(200);
    expect(cleared.json?.data.paymentChannel).toBe('');

    const badPatch = await api('PATCH', `/api/transactions/${id}`, { cookie, body: { paymentChannel: 'unknown' } });
    expect(badPatch.status).toBe(400);
  });

  it('创建支出与收入，金额以分存储，列表与汇总正确', async () => {
    const { cookie } = await registerUser('tx1@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮' && c.type === 'expense')!;
    const income = cats.find((c) => c.name === '生活费' && c.type === 'income')!;

    const created = await createTx(cookie, {
      type: 'expense',
      amount: '15.55',
      categoryId: food.id,
      note: '午饭',
      occurredAt: '2026-12-05',
    });
    expect(created.status).toBe(201);
    expect(created.json?.data).toMatchObject({
      type: 'expense',
      amountCents: 1555,
      note: '午饭',
      occurredAt: '2026-12-05',
      category: { id: food.id, name: '餐饮' },
    });

    const createdIncome = await createTx(cookie, {
      type: 'income',
      amount: 1500,
      categoryId: income.id,
      note: '12 月生活费',
      occurredAt: '2026-12-01',
    });
    expect(createdIncome.status).toBe(201);
    expect(createdIncome.json?.data.amountCents).toBe(150000);

    const list = await api('GET', '/api/transactions?month=2026-12', { cookie });
    expect(list.status).toBe(200);
    expect(list.json?.data).toHaveLength(2);
    expect(list.json?.data[0].occurredAt).toBe('2026-12-05'); // occurred_at desc
    expect(list.json?.summary).toEqual({ incomeCents: 150000, expenseCents: 1555, netCents: 148445 });
    expect(list.json?.pagination).toEqual({ page: 1, pageSize: 20, total: 2, totalPages: 1 });
  });

  it('金额边界：接受 15 / 15.5 / 15.55，拒绝 0 / 负数 / 1.234 / 1000000 / 非数字', async () => {
    const { cookie } = await registerUser('tx2@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮')!;
    const base = { type: 'expense', categoryId: food.id, occurredAt: '2026-12-02' };

    for (const [amount, cents] of [
      ['15', 1500],
      ['15.5', 1550],
      ['15.55', 1555],
    ] as const) {
      const res = await createTx(cookie, { ...base, amount });
      expect(res.status).toBe(201);
      expect(res.json?.data.amountCents).toBe(cents);
    }

    for (const amount of ['0', '0.00', '-5', '1.234', '1000000', 'abc', '1e3']) {
      const res = await createTx(cookie, { ...base, amount });
      expect(res.status, `金额 ${amount} 应返回 400`).toBe(400);
      expect(res.json?.error.code).toBe('VALIDATION_ERROR');
    }

    const tooLongNote = await createTx(cookie, { ...base, amount: '1', note: '长'.repeat(101) });
    expect(tooLongNote.status).toBe(400);

    const badDate = await createTx(cookie, { ...base, amount: '1', occurredAt: '2026-02-30' });
    expect(badDate.status).toBe(400);
  });

  it('分类必须属于当前用户且类型一致，否则 400 / 404', async () => {
    const a = await registerUser('tx3a@example.com');
    const b = await registerUser('tx3b@example.com');
    const catsA = await getCategories(a.cookie);
    const catsB = await getCategories(b.cookie);
    const foodA = catsA.find((c) => c.name === '餐饮' && c.type === 'expense')!;
    const incomeA = catsA.find((c) => c.name === '生活费' && c.type === 'income')!;
    const foodB = catsB.find((c) => c.name === '餐饮' && c.type === 'expense')!;

    const mismatch = await createTx(a.cookie, {
      type: 'expense',
      amount: '10',
      categoryId: incomeA.id,
      occurredAt: '2026-12-03',
    });
    expect(mismatch.status).toBe(400);
    expect(mismatch.json?.error.code).toBe('CATEGORY_TYPE_MISMATCH');

    const foreign = await createTx(a.cookie, {
      type: 'expense',
      amount: '10',
      categoryId: foodB.id,
      occurredAt: '2026-12-03',
    });
    expect(foreign.status).toBe(404);
    expect(foreign.json?.error.code).toBe('CATEGORY_NOT_FOUND');

    const ok = await createTx(a.cookie, {
      type: 'expense',
      amount: '10',
      categoryId: foodA.id,
      occurredAt: '2026-12-03',
    });
    expect(ok.status).toBe(201);
  });

  it('筛选：月份 / 类型 / 分类 / 关键词（含 LIKE 通配符转义）与分页', async () => {
    const { cookie } = await registerUser('tx4@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮')!;
    const transport = cats.find((c) => c.name === '交通')!;
    const income = cats.find((c) => c.name === '生活费' && c.type === 'income')!;

    const rows = [
      { type: 'expense', amount: '15', categoryId: food.id, note: '午饭', occurredAt: '2026-12-05' },
      { type: 'expense', amount: '4', categoryId: transport.id, note: '地铁', occurredAt: '2026-12-06' },
      { type: 'expense', amount: '30', categoryId: food.id, note: '100% 完成奖励', occurredAt: '2026-12-07' },
      { type: 'expense', amount: '18', categoryId: food.id, note: '1000 元大餐', occurredAt: '2026-12-08' },
      { type: 'income', amount: '1500', categoryId: income.id, note: '生活费', occurredAt: '2026-12-01' },
      { type: 'expense', amount: '22', categoryId: food.id, note: '上月聚餐', occurredAt: '2026-11-20' },
    ];
    for (const row of rows) {
      const res = await createTx(cookie, row);
      expect(res.status).toBe(201);
    }

    const dec = await api('GET', '/api/transactions?month=2026-12', { cookie });
    expect(dec.json?.data).toHaveLength(5);
    expect(dec.json?.pagination.total).toBe(5);

    const nov = await api('GET', '/api/transactions?month=2026-11', { cookie });
    expect(nov.json?.data).toHaveLength(1);

    const expenseOnly = await api('GET', '/api/transactions?month=2026-12&type=expense', { cookie });
    expect(expenseOnly.json?.data).toHaveLength(4);
    expect(expenseOnly.json?.summary.expenseCents).toBe(6700);
    expect(expenseOnly.json?.summary.incomeCents).toBe(0);

    const byCat = await api('GET', `/api/transactions?month=2026-12&categoryId=${transport.id}`, { cookie });
    expect(byCat.json?.data).toHaveLength(1);
    expect(byCat.json?.data[0].note).toBe('地铁');

    // 关键词：% 与 _ 必须按字面匹配，不能当通配符
    const percent = await api('GET', `/api/transactions?month=2026-12&q=${encodeURIComponent('100%')}`, { cookie });
    expect(percent.json?.data).toHaveLength(1);
    expect(percent.json?.data[0].note).toBe('100% 完成奖励');

    const underscore = await api('GET', '/api/transactions?month=2026-12&q=_', { cookie });
    expect(underscore.json?.data).toHaveLength(0);

    const paged = await api('GET', '/api/transactions?month=2026-12&page=2&pageSize=2', { cookie });
    expect(paged.json?.data).toHaveLength(2);
    expect(paged.json?.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });

    const badPage = await api('GET', '/api/transactions?page=0', { cookie });
    expect(badPage.status).toBe(400);

    const badMonth = await api('GET', '/api/transactions?month=2026-13', { cookie });
    expect(badMonth.status).toBe(400);
  });

  it('详情、编辑与删除；type 与 category 不一致时拒绝', async () => {
    const { cookie } = await registerUser('tx5@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮')!;
    const transport = cats.find((c) => c.name === '交通')!;
    const income = cats.find((c) => c.name === '生活费' && c.type === 'income')!;

    const created = await createTx(cookie, {
      type: 'expense',
      amount: '15',
      categoryId: food.id,
      note: '午饭',
      occurredAt: '2026-12-05',
    });
    const id = created.json!.data.id as number;

    const detail = await api('GET', `/api/transactions/${id}`, { cookie });
    expect(detail.status).toBe(200);
    expect(detail.json?.data.note).toBe('午饭');

    const patch = await api('PATCH', `/api/transactions/${id}`, {
      cookie,
      body: { amount: '18.5', categoryId: transport.id, note: '打车' },
    });
    expect(patch.status).toBe(200);
    expect(patch.json?.data).toMatchObject({ amountCents: 1850, note: '打车', category: { name: '交通' } });

    const patchMismatch = await api('PATCH', `/api/transactions/${id}`, {
      cookie,
      body: { categoryId: income.id },
    });
    expect(patchMismatch.status).toBe(400);
    expect(patchMismatch.json?.error.code).toBe('CATEGORY_TYPE_MISMATCH');

    const del = await api('DELETE', `/api/transactions/${id}`, { cookie });
    expect(del.status).toBe(204);

    const after = await api('GET', `/api/transactions/${id}`, { cookie });
    expect(after.status).toBe(404);
    expect(after.json?.error.code).toBe('TRANSACTION_NOT_FOUND');
  });

  it('数据隔离：用户 B 读/改/删用户 A 的交易与列表均不可见（404）', async () => {
    const a = await registerUser('iso-a@example.com');
    const b = await registerUser('iso-b@example.com');
    const catsA = await getCategories(a.cookie);
    const foodA = catsA.find((c) => c.name === '餐饮')!;

    const created = await createTx(a.cookie, {
      type: 'expense',
      amount: '20',
      categoryId: foodA.id,
      note: 'A 的午饭',
      occurredAt: '2026-12-05',
    });
    const id = created.json!.data.id as number;

    for (const [method, path, body] of [
      ['GET', `/api/transactions/${id}`, undefined],
      ['PATCH', `/api/transactions/${id}`, { note: '偷改' }],
      ['DELETE', `/api/transactions/${id}`, undefined],
    ] as const) {
      const res = await api(method, path, { cookie: b.cookie, body });
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.json?.error.code).toBe('TRANSACTION_NOT_FOUND');
    }

    const listB = await api('GET', '/api/transactions?month=2026-12', { cookie: b.cookie });
    expect(listB.status).toBe(200);
    expect(listB.json?.data).toHaveLength(0);
    expect(listB.json?.summary).toEqual({ incomeCents: 0, expenseCents: 0, netCents: 0 });

    // A 的数据仍在
    const listA = await api('GET', '/api/transactions?month=2026-12', { cookie: a.cookie });
    expect(listA.json?.data).toHaveLength(1);

    // B 用 A 的分类创建交易 → 404
    const foreign = await createTx(b.cookie, {
      type: 'expense',
      amount: '9',
      categoryId: foodA.id,
      occurredAt: '2026-12-06',
    });
    expect(foreign.status).toBe(404);
  });

  it('默认日期按 Asia/Shanghai 的今天；未登录访问 401', async () => {
    const { cookie } = await registerUser('tx6@example.com');
    const cats = await getCategories(cookie);
    const food = cats.find((c) => c.name === '餐饮')!;
    const created = await createTx(cookie, { type: 'expense', amount: '5', categoryId: food.id });
    expect(created.status).toBe(201);
    const occurredAt = created.json?.data.occurredAt as string;
    expect(occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const noAuth = await api('GET', '/api/transactions?month=2026-12');
    expect(noAuth.status).toBe(401);
    const noAuthPost = await api('POST', '/api/transactions', {
      body: { type: 'expense', amount: '5', categoryId: food.id },
    });
    expect(noAuthPost.status).toBe(401);
  });
});

void TEST_PASSWORD;
