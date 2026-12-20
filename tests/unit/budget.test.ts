import { describe, expect, it } from 'vitest';
import { budgetPercent, budgetStatus } from '@/lib/budget';
import { datesOfMonth, daysInMonth, isValidDateStr, isValidMonthStr, todayInShanghai } from '@/lib/dates';

describe('预算状态机（FR-4）', () => {
  it('阈值：<80% normal，80%–100% warning，>100% exceeded，等于预算不算超支', () => {
    expect(budgetStatus(0, 10000)).toBe('normal');
    expect(budgetStatus(7999, 10000)).toBe('normal'); // 79.99%
    expect(budgetStatus(8000, 10000)).toBe('warning'); // 80.00%
    expect(budgetStatus(9999, 10000)).toBe('warning');
    expect(budgetStatus(10000, 10000)).toBe('warning'); // 恰好等于预算
    expect(budgetStatus(10001, 10000)).toBe('exceeded'); // 100.01%
    expect(budgetStatus(1, 3)).toBe('normal'); // 33.3%
  });

  it('小金额场景也按整数交叉相乘比较，不出现浮点误差', () => {
    // 预算 3 分，花 2 分 = 66.7% → normal；花 3 分 = 100% → warning；花 4 分 → exceeded
    expect(budgetStatus(2, 3)).toBe('normal');
    expect(budgetStatus(3, 3)).toBe('warning');
    expect(budgetStatus(4, 3)).toBe('exceeded');
    // 预算 100 分，花 80 分 = 80% → warning（80/100 浮点也精确）
    expect(budgetStatus(80, 100)).toBe('warning');
    // 预算 7 分，花 6 分 = 85.7% → warning
    expect(budgetStatus(6, 7)).toBe('warning');
  });

  it('budgetPercent 保留一位小数', () => {
    expect(budgetPercent(0, 10000)).toBe(0);
    expect(budgetPercent(8000, 10000)).toBe(80);
    expect(budgetPercent(2, 3)).toBe(66.7);
    expect(budgetPercent(10001, 10000)).toBe(100);
    expect(budgetPercent(15000, 10000)).toBe(150);
  });
});

describe('日期与时区工具（Asia/Shanghai）', () => {
  it('todayInShanghai 在 UTC 跨日边界按北京时间归属', () => {
    // 2026-03-31 15:59:59 UTC = 北京 2026-03-31 23:59:59
    expect(todayInShanghai(new Date('2026-03-31T15:59:59.000Z'))).toBe('2026-03-31');
    // 2026-03-31 16:30:00 UTC = 北京 2026-04-01 00:30:00
    expect(todayInShanghai(new Date('2026-03-31T16:30:00.000Z'))).toBe('2026-04-01');
    // 2025-12-31 16:00:00 UTC = 北京 2026-01-01 00:00:00
    expect(todayInShanghai(new Date('2025-12-31T16:00:00.000Z'))).toBe('2026-01-01');
  });

  it('月份与日期校验', () => {
    expect(isValidMonthStr('2026-12')).toBe(true);
    expect(isValidMonthStr('2026-13')).toBe(false);
    expect(isValidMonthStr('2026-00')).toBe(false);
    expect(isValidMonthStr('2026-1')).toBe(false);
    expect(isValidDateStr('2026-12-31')).toBe(true);
    expect(isValidDateStr('2026-02-29')).toBe(false);
    expect(isValidDateStr('2024-02-29')).toBe(true);
    expect(isValidDateStr('2026-04-31')).toBe(false);
    expect(isValidDateStr('2026-1-1')).toBe(false);
  });

  it('每月天数与每日日期列表（闰年 2 月 29 天）', () => {
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2026-12')).toBe(31);
    const dec = datesOfMonth('2026-12');
    expect(dec).toHaveLength(31);
    expect(dec[0]).toBe('2026-12-01');
    expect(dec[30]).toBe('2026-12-31');
  });
});
