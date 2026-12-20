import { describe, expect, it } from 'vitest';
import { parseWithRules, type RuleCategory } from '@/lib/llm';

const CATS: RuleCategory[] = [
  { id: 1, name: '餐饮', type: 'expense' },
  { id: 2, name: '交通', type: 'expense' },
  { id: 3, name: '购物', type: 'expense' },
  { id: 4, name: '学习', type: 'expense' },
  { id: 5, name: '娱乐', type: 'expense' },
  { id: 6, name: '其他', type: 'expense' },
  { id: 7, name: '生活费', type: 'income' },
  { id: 8, name: '兼职', type: 'income' },
  { id: 9, name: '奖学金', type: 'income' },
  { id: 10, name: '其他', type: 'income' },
];

const TODAY = '2026-12-20';

describe('AI 规则桩（LLM_MOCK / 离线兜底）', () => {
  it('识别「午饭 15」→ 支出 1500 分 / 餐饮 / 今天', () => {
    const res = parseWithRules('午饭 15', CATS, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft).toMatchObject({
        type: 'expense',
        amountCents: 1500,
        categoryId: 1,
        categoryName: '餐饮',
        occurredAt: TODAY,
        note: '午饭 15',
      });
      expect(res.draft.confidence).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('识别「打车 12.5」→ 交通；「昨天 奶茶 ¥9」→ 餐饮且日期为昨天', () => {
    const taxi = parseWithRules('打车 12.5', CATS, TODAY);
    expect(taxi.ok && taxi.draft).toMatchObject({ type: 'expense', amountCents: 1250, categoryName: '交通' });

    const milkTea = parseWithRules('昨天 奶茶 ¥9', CATS, TODAY);
    expect(milkTea.ok && milkTea.draft).toMatchObject({
      type: 'expense',
      amountCents: 900,
      categoryName: '餐饮',
      occurredAt: '2026-12-19',
    });
  });

  it('识别收入关键词：「生活费 1500」→ 收入 / 生活费；「兼职 200」→ 收入 / 兼职', () => {
    const living = parseWithRules('生活费 1500', CATS, TODAY);
    expect(living.ok && living.draft).toMatchObject({
      type: 'income',
      amountCents: 150000,
      categoryName: '生活费',
      categoryId: 7,
    });
    const partTime = parseWithRules('兼职 200', CATS, TODAY);
    expect(partTime.ok && partTime.draft).toMatchObject({
      type: 'income',
      amountCents: 20000,
      categoryName: '兼职',
    });
  });

  it('分类关键词：买书 → 学习；电影票 → 娱乐；无关键词但有金额 → 其他（较低置信度）', () => {
    const book = parseWithRules('买书 45', CATS, TODAY);
    expect(book.ok && book.draft.categoryName).toBe('学习');
    const movie = parseWithRules('电影票 40', CATS, TODAY);
    expect(movie.ok && movie.draft.categoryName).toBe('娱乐');
    const other = parseWithRules('乱七八糟 30', CATS, TODAY);
    expect(other.ok).toBe(true);
    if (other.ok) {
      expect(other.draft.categoryName).toBe('其他');
      expect(other.draft.confidence).toBeGreaterThanOrEqual(0.5);
      expect(other.draft.confidence).toBeLessThan(0.8);
    }
  });

  it('通用收入表达：「我今天收入了30块」「兼职到账 200」「卖二手赚了50」→ 收入', () => {
    const cases: Array<[string, number, string]> = [
      ['我今天收入了30块', 3000, '其他'],
      ['入账 88', 8800, '其他'],
      ['卖二手赚了50', 5000, '其他'],
      ['兼职到账 200', 20000, '兼职'],
    ];
    for (const [text, cents, category] of cases) {
      const res = parseWithRules(text, CATS, TODAY);
      expect(res.ok, text).toBe(true);
      if (res.ok) {
        expect(res.draft.type, text).toBe('income');
        expect(res.draft.amountCents, text).toBe(cents);
        expect(res.draft.categoryName, text).toBe(category);
      }
    }
  });

  it('常见支出表达仍为支出，不会被新增收入词误伤', () => {
    const cases: Array<[string, string]> = [
      ['今天支出 30', '其他'],
      ['午饭 15', '餐饮'],
      ['打车 12.5', '交通'],
    ];
    for (const [text, category] of cases) {
      const res = parseWithRules(text, CATS, TODAY);
      expect(res.ok, text).toBe(true);
      if (res.ok) {
        expect(res.draft.type, text).toBe('expense');
        expect(res.draft.categoryName, text).toBe(category);
      }
    }
  });

  it('无法识别金额时返回 low_confidence（回退手工表单）', () => {
    for (const text of ['今天天气不错', '中午吃了面', '']) {
      const res = parseWithRules(text, CATS, TODAY);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.fallback).toBe(true);
        expect(res.reason).toBe('low_confidence');
      }
    }
  });

  it('金额非法（0 元）或超过上限同样视为无法识别', () => {
    expect(parseWithRules('奶茶 0', CATS, TODAY).ok).toBe(false);
    expect(parseWithRules('电脑 9999999', CATS, TODAY).ok).toBe(false);
  });
});
