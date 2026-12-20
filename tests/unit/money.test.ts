import { describe, expect, it } from 'vitest';
import {
  centsToPlain,
  extractAmountFromText,
  formatMoney,
  MAX_AMOUNT_CENTS,
  parseAmountToCents,
} from '@/lib/money';

describe('金额解析：元 → 整数分（禁用浮点）', () => {
  it('接受合法金额：整数、一位小数、两位小数', () => {
    expect(parseAmountToCents('15')).toEqual({ ok: true, cents: 1500 });
    expect(parseAmountToCents('15.5')).toEqual({ ok: true, cents: 1550 });
    expect(parseAmountToCents('15.55')).toEqual({ ok: true, cents: 1555 });
    expect(parseAmountToCents(15.5)).toEqual({ ok: true, cents: 1550 });
    expect(parseAmountToCents(' 0.01 ')).toEqual({ ok: true, cents: 1 });
    expect(parseAmountToCents('999999.99')).toEqual({ ok: true, cents: MAX_AMOUNT_CENTS });
  });

  it('0.1 + 0.2 在整数分上相加精确等于 30 分', () => {
    const a = parseAmountToCents('0.1');
    const b = parseAmountToCents('0.2');
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.cents + b.cents).toBe(30);
      expect(centsToPlain(a.cents + b.cents)).toBe('0.30');
    }
  });

  it('拒绝非法金额并给出中文提示', () => {
    const invalid = ['0', '0.00', '-5', '+5', '1.234', '1000000', 'abc', '1e3', '1,000', '', '  ', null, undefined, NaN];
    for (const value of invalid) {
      const res = parseAmountToCents(value);
      expect(res.ok, `输入 ${String(value)} 应被拒绝`).toBe(false);
      if (!res.ok) expect(res.message.length).toBeGreaterThan(0);
    }
    const zero = parseAmountToCents('0');
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.message).toContain('大于 0');

    const neg = parseAmountToCents('-5');
    expect(neg.ok).toBe(false);

    const tooBig = parseAmountToCents('1000000');
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) expect(tooBig.message).toContain('999,999.99');

    const threeDecimals = parseAmountToCents('1.234');
    expect(threeDecimals.ok).toBe(false);
  });
});

describe('金额格式化', () => {
  it('centsToPlain 不使用浮点除法', () => {
    expect(centsToPlain(0)).toBe('0.00');
    expect(centsToPlain(5)).toBe('0.05');
    expect(centsToPlain(1555)).toBe('15.55');
    expect(centsToPlain(113450)).toBe('1134.50');
    expect(centsToPlain(-2050)).toBe('-20.50');
  });

  it('formatMoney 带千分位与符号', () => {
    expect(formatMoney(113450)).toBe('¥1,134.50');
    expect(formatMoney(1500, { signed: true })).toBe('+¥15.00');
    expect(formatMoney(-1500, { signed: true })).toBe('-¥15.00');
    expect(formatMoney(99999999)).toBe('¥999,999.99');
  });

  it('extractAmountFromText 从一句话中提取金额', () => {
    expect(extractAmountFromText('午饭 15')).toBe(1500);
    expect(extractAmountFromText('打车 12.5')).toBe(1250);
    expect(extractAmountFromText('奶茶 ¥9')).toBe(900);
    expect(extractAmountFromText('买书花了 45 块')).toBe(4500);
    expect(extractAmountFromText('今天天气不错')).toBeNull();
    expect(extractAmountFromText('0 元')).toBeNull();
  });
});
