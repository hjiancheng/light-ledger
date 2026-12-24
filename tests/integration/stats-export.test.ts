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
  return {
    ...user,
    food: cats.find((c) => c.name === '餐饮' && c.type === 'expense')!,
    transport: cats.find((c) => c.name === '交通' && c.type === 'expense')!,
    fun: cats.find((c) => c.name === '娱乐' && c.type === 'expense')!,
    income: cats.find((c) => c.name === '生活费' && c.type === 'income')!,
  };
}

async function addTx(
  cookie: string,
  body: {
    type: 'expense' | 'income';
    amount: string;
    categoryId: number;
    occurredAt: string;
    note?: string;
    paymentChannel?: string;
  },
): Promise<void> {
  const res = await api('POST', '/api/transactions', { cookie, body });
  if (res.status !== 201) throw new Error(`create tx failed: ${res.status} ${res.text}`);
}

describe('统计报表（FR-5）', () => {
  it('空月份：汇总为 0、分类为空数组、每日趋势按当月天数补 0，不出现 NaN 或 500', async () => {
    const u = await setupUser('stat1@example.com');
    const res = await api('GET', '/api/stats?month=2026-12', { cookie: u.cookie });
    expect(res.status).toBe(200);
    expect(res.json?.month).toBe('2026-12');
    expect(res.json?.incomeCents).toBe(0);
    expect(res.json?.expenseCents).toBe(0);
    expect(res.json?.netCents).toBe(0);
    expect(res.json?.byCategory).toEqual([]);
    expect(res.json?.byChannel).toEqual([]);
    const daily = res.json?.daily as Array<{ date: string; expenseCents: number }>;
    expect(daily).toHaveLength(31);
    expect(daily[0]).toEqual({ date: '2026-12-01', expenseCents: 0 });
    expect(daily[30]).toEqual({ date: '2026-12-31', expenseCents: 0 });
    expect(res.text).not.toContain('NaN');

    // 闰年 2 月 29 天
    const feb = await api('GET', '/api/stats?month=2024-02', { cookie: u.cookie });
    expect(feb.json?.daily).toHaveLength(29);
  });

  it('有数据月份：收入/支出/结余、分类占比（降序）与每日趋势精确到分', async () => {
    const u = await setupUser('stat2@example.com');
    await addTx(u.cookie, { type: 'income', amount: '1500', categoryId: u.income.id, occurredAt: '2026-12-01', note: '生活费' });
    await addTx(u.cookie, { type: 'expense', amount: '15', categoryId: u.food.id, occurredAt: '2026-12-05', note: '午饭', paymentChannel: 'wechat' });
    await addTx(u.cookie, { type: 'expense', amount: '4', categoryId: u.transport.id, occurredAt: '2026-12-05', note: '地铁', paymentChannel: 'alipay' });
    await addTx(u.cookie, { type: 'expense', amount: '30', categoryId: u.food.id, occurredAt: '2026-12-07', note: '聚餐', paymentChannel: 'alipay' });
    // 上月交易不计入
    await addTx(u.cookie, { type: 'expense', amount: '100', categoryId: u.fun.id, occurredAt: '2026-11-30', note: '上月电影' });

    const res = await api('GET', '/api/stats?month=2026-12', { cookie: u.cookie });
    expect(res.status).toBe(200);
    expect(res.json?.incomeCents).toBe(150000);
    expect(res.json?.expenseCents).toBe(4900);
    expect(res.json?.netCents).toBe(145100);

    const byCategory = res.json?.byCategory as Array<{
      categoryId: number;
      name: string;
      amountCents: number;
      percent: number;
    }>;
    expect(byCategory).toHaveLength(2);
    expect(byCategory[0]).toMatchObject({ categoryId: u.food.id, name: '餐饮', amountCents: 4500, percent: 91.8 });
    expect(byCategory[1]).toMatchObject({ categoryId: u.transport.id, name: '交通', amountCents: 400, percent: 8.2 });

    const byChannel = res.json?.byChannel as Array<{
      channel: string;
      label: string;
      amountCents: number;
      count: number;
      percent: number;
    }>;
    expect(byChannel).toHaveLength(2);
    expect(byChannel[0]).toEqual({ channel: 'alipay', label: '支付宝', amountCents: 3400, count: 2, percent: 69.4 });
    expect(byChannel[1]).toEqual({ channel: 'wechat', label: '微信支付', amountCents: 1500, count: 1, percent: 30.6 });
    expect(byChannel.reduce((sum, item) => sum + item.amountCents, 0)).toBe(4900);

    const daily = res.json?.daily as Array<{ date: string; expenseCents: number }>;
    expect(daily).toHaveLength(31);
    expect(daily.find((d) => d.date === '2026-12-05')?.expenseCents).toBe(1900);
    expect(daily.find((d) => d.date === '2026-12-07')?.expenseCents).toBe(3000);
    expect(daily.find((d) => d.date === '2026-12-06')?.expenseCents).toBe(0);
    expect(daily.reduce((sum, d) => sum + d.expenseCents, 0)).toBe(4900);
  });

  it('越权隔离：统计只含当前用户数据；参数校验与未登录', async () => {
    const a = await setupUser('stat3a@example.com');
    const b = await setupUser('stat3b@example.com');
    await addTx(a.cookie, { type: 'expense', amount: '88', categoryId: a.food.id, occurredAt: '2026-12-05' });
    await addTx(b.cookie, { type: 'expense', amount: '12', categoryId: b.food.id, occurredAt: '2026-12-05' });

    const statsB = await api('GET', '/api/stats?month=2026-12', { cookie: b.cookie });
    expect(statsB.json?.expenseCents).toBe(1200);
    expect(statsB.json?.byCategory).toHaveLength(1);
    expect(statsB.json?.byCategory[0].amountCents).toBe(1200);

    expect((await api('GET', '/api/stats', { cookie: a.cookie })).status).toBe(400);
    expect((await api('GET', '/api/stats?month=2026-13', { cookie: a.cookie })).status).toBe(400);
    expect((await api('GET', '/api/stats?month=2026-12')).status).toBe(401);
  });
});

describe('CSV 导出接口（FR-6）', () => {
  it('带 BOM 与正确响应头，按筛选导出全部匹配记录并防护公式注入', async () => {
    const u = await setupUser('exp1@example.com');
    await addTx(u.cookie, { type: 'expense', amount: '15.5', categoryId: u.food.id, occurredAt: '2026-12-05', note: '午饭', paymentChannel: 'wechat' });
    await addTx(u.cookie, { type: 'income', amount: '1500', categoryId: u.income.id, occurredAt: '2026-12-01', note: '生活费' });
    await addTx(u.cookie, { type: 'expense', amount: '20', categoryId: u.food.id, occurredAt: '2026-12-08', note: '=1+1' });
    await addTx(u.cookie, { type: 'expense', amount: '30', categoryId: u.transport.id, occurredAt: '2026-12-09', note: '100% 完成' });
    await addTx(u.cookie, { type: 'expense', amount: '99', categoryId: u.food.id, occurredAt: '2026-11-20', note: '上月' });

    const res = await api('GET', '/api/export/transactions?month=2026-12', { cookie: u.cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="light-ledger-2026-12.csv"');
    // 真实响应字节以 UTF-8 BOM（EF BB BF）开头
    expect(Array.from(res.bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const bodyWithBom = new TextDecoder('utf-8', { ignoreBOM: true }).decode(res.bytes);
    expect(bodyWithBom.charCodeAt(0)).toBe(0xfeff);
    const body = res.text;
    const lines = body.split('\r\n').filter(Boolean);
    expect(lines[0]).toBe('日期,类型,分类,支付方式,金额(元),备注');
    expect(lines).toHaveLength(5); // 表头 + 4 条
    expect(body).toContain('2026-12-05,支出,餐饮,微信支付,15.50,午饭');
    expect(body).toContain('2026-12-01,收入,生活费,未记录,1500.00,生活费');
    expect(body).toContain("'=1+1");
    expect(body).not.toContain('上月');

    const expenseOnly = await api('GET', '/api/export/transactions?month=2026-12&type=expense', { cookie: u.cookie });
    const expLines = expenseOnly.text.slice(1).split('\r\n').filter(Boolean);
    expect(expLines).toHaveLength(4);
    expect(expenseOnly.text).not.toContain('生活费');

    const wechatOnly = await api('GET', '/api/export/transactions?month=2026-12&channel=wechat', { cookie: u.cookie });
    expect(wechatOnly.status).toBe(200);
    const wechatLines = wechatOnly.text.slice(1).split('\r\n').filter(Boolean);
    expect(wechatLines).toHaveLength(2);
    expect(wechatLines[1]).toBe('2026-12-05,支出,餐饮,微信支付,15.50,午饭');

    const all = await api('GET', '/api/export/transactions', { cookie: u.cookie });
    expect(all.headers.get('content-disposition')).toBe('attachment; filename="light-ledger-all.csv"');

    const noAuth = await api('GET', '/api/export/transactions?month=2026-12');
    expect(noAuth.status).toBe(401);
  });

  it('导出只含当前用户数据（隔离）', async () => {
    const a = await setupUser('exp2a@example.com');
    const b = await setupUser('exp2b@example.com');
    await addTx(a.cookie, { type: 'expense', amount: '77', categoryId: a.food.id, occurredAt: '2026-12-05', note: 'A 的私房钱' });
    await addTx(b.cookie, { type: 'expense', amount: '11', categoryId: b.food.id, occurredAt: '2026-12-06', note: 'B 的记录' });

    const exportB = await api('GET', '/api/export/transactions?month=2026-12', { cookie: b.cookie });
    expect(exportB.text).toContain('B 的记录');
    expect(exportB.text).not.toContain('A 的私房钱');

    const exportA = await api('GET', '/api/export/transactions?month=2026-12', { cookie: a.cookie });
    expect(exportA.text).toContain('A 的私房钱');
    expect(exportA.text).not.toContain('B 的记录');
  });
});
