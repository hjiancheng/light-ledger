import { describe, expect, it } from 'vitest';
import { buildRuleAnalysis } from '@/lib/analysis';
import type { AnalysisFacts } from '@/lib/view-types';

function makeFacts(overrides: Partial<AnalysisFacts> = {}): AnalysisFacts {
  return {
    month: '2026-12',
    empty: false,
    incomeCents: 150000,
    expenseCents: 90000,
    netCents: 60000,
    savingsRate: 40,
    transactionCount: 8,
    expenseCount: 7,
    prevMonth: '2026-11',
    prevExpenseCents: 80000,
    expenseChangePercent: 12.5,
    topCategories: [
      { name: '餐饮', amountCents: 60000, percent: 66.7 },
      { name: '交通', amountCents: 30000, percent: 33.3 },
    ],
    dailyAverageCents: 3000,
    maxDay: { date: '2026-12-05', expenseCents: 12000 },
    totalBudget: { amountCents: 200000, spentCents: 90000, percent: 45, status: 'normal' },
    categoryBudgets: [],
    ...overrides,
  };
}

describe('AI 账单分析 —— 本地规则分析 / 兜底', () => {
  it('健康场景：储蓄率 40%、预算正常 → 优秀、正面的收支洞察与储蓄建议', () => {
    const result = buildRuleAnalysis(makeFacts());
    expect(result.level).toBe('优秀');
    expect(result.score).toBeGreaterThanOrEqual(85);
    expect(result.headline).toContain('健康');
    expect(result.summary).toContain('¥1,500.00');
    expect(result.summary).toContain('餐饮');
    const overview = result.insights.find((item) => item.label === '收支概况');
    expect(overview?.tone).toBe('positive');
    expect(result.insights.some((item) => item.label === '预算进度' && item.tone === 'positive')).toBe(true);
    expect(result.suggestions.join('｜')).toContain('储蓄率');
    expect(result.insights.length).toBeGreaterThanOrEqual(3);
    expect(result.insights.length).toBeLessThanOrEqual(5);
    expect(result.suggestions.length).toBeLessThanOrEqual(4);
  });

  it('预警场景：预算接近上限 → 提示预算快用完', () => {
    const result = buildRuleAnalysis(
      makeFacts({ totalBudget: { amountCents: 100000, spentCents: 90000, percent: 90, status: 'warning' } }),
    );
    expect(result.headline).toContain('预算');
    const budget = result.insights.find((item) => item.label === '预算进度');
    expect(budget?.tone).toBe('warning');
    expect(budget?.text).toContain('只剩');
    expect(result.suggestions.join('｜')).toContain('预算只剩');
  });

  it('超支 + 入不敷出 + 分类超支：分数落入预警区，建议具体指出超支类别', () => {
    const result = buildRuleAnalysis(
      makeFacts({
        incomeCents: 100000,
        expenseCents: 130000,
        netCents: -30000,
        savingsRate: -30,
        prevExpenseCents: 80000,
        expenseChangePercent: 62.5,
        topCategories: [{ name: '餐饮', amountCents: 91000, percent: 70 }],
        totalBudget: { amountCents: 100000, spentCents: 130000, percent: 130, status: 'exceeded' },
        categoryBudgets: [{ name: '餐饮', amountCents: 50000, spentCents: 65000, percent: 130, status: 'exceeded' }],
      }),
    );
    expect(result.score).toBeLessThan(55);
    expect(result.level).toBe('预警');
    expect(result.headline).toContain('超支');
    const budget = result.insights.find((item) => item.label === '预算进度');
    expect(budget?.tone).toBe('warning');
    expect(budget?.text).toContain('已超支');
    const change = result.insights.find((item) => item.label === '环比变化');
    expect(change?.tone).toBe('warning');
    expect(change?.text).toContain('增加');
    const allSuggestions = result.suggestions.join('｜');
    expect(allSuggestions).toContain('超支');
    expect(allSuggestions).toContain('餐饮');
    expect(allSuggestions).toContain('入不敷出');
    expect(allSuggestions).toContain('复盘');
    expect(result.suggestions.length).toBeLessThanOrEqual(4);
  });

  it('未设预算时提醒设置预算；上月无支出时如实说明暂无环比', () => {
    const result = buildRuleAnalysis(
      makeFacts({ totalBudget: null, prevExpenseCents: 0, expenseChangePercent: null }),
    );
    const budget = result.insights.find((item) => item.label === '预算进度');
    expect(budget?.text).toContain('还没有设置总预算');
    expect(result.suggestions.join('｜')).toContain('总预算');
    const change = result.insights.find((item) => item.label === '环比变化');
    expect(change?.text).toContain('上月没有支出记录');
  });

  it('空月份：待记录、0 分，仍返回可展示的说明与建议', () => {
    const result = buildRuleAnalysis(
      makeFacts({
        empty: true,
        incomeCents: 0,
        expenseCents: 0,
        netCents: 0,
        savingsRate: null,
        transactionCount: 0,
        expenseCount: 0,
        prevExpenseCents: 0,
        expenseChangePercent: null,
        topCategories: [],
        dailyAverageCents: 0,
        maxDay: null,
        totalBudget: null,
        categoryBudgets: [],
      }),
    );
    expect(result.level).toBe('待记录');
    expect(result.score).toBe(0);
    expect(result.headline).toContain('还没有');
    expect(result.summary.length).toBeGreaterThan(10);
    expect(result.insights.length).toBeGreaterThanOrEqual(1);
    expect(result.suggestions.length).toBeGreaterThanOrEqual(1);
  });

  it('分数始终在 0–100 之间', () => {
    for (const facts of [
      makeFacts(),
      makeFacts({
        household: undefined,
        incomeCents: 0,
        expenseCents: 99999999,
        netCents: -99999999,
        savingsRate: null,
        totalBudget: { amountCents: 100, spentCents: 99999999, percent: 99999999, status: 'exceeded' },
        categoryBudgets: [
          { name: 'a', amountCents: 100, spentCents: 200, percent: 200, status: 'exceeded' },
          { name: 'b', amountCents: 100, spentCents: 200, percent: 200, status: 'exceeded' },
        ],
      } as unknown as AnalysisFacts),
    ]) {
      const { score } = buildRuleAnalysis(facts);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });
});
