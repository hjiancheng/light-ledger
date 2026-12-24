import { describe, expect, it } from 'vitest';
import { buildTransactionsCsv, escapeCsvField, sanitizeCsvText } from '@/lib/csv';

const rows = [
  { occurredAt: '2026-12-05', type: 'expense' as const, categoryName: '餐饮', amountCents: 1555, note: '午饭', paymentChannel: 'wechat' as const },
  { occurredAt: '2026-12-01', type: 'income' as const, categoryName: '生活费', amountCents: 150000, note: '', paymentChannel: '' as const },
];

describe('CSV 导出工具（FR-6）', () => {
  it('带 UTF-8 BOM、表头与 CRLF 行尾，金额固定两位小数', () => {
    const csv = buildTransactionsCsv(rows);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('日期,类型,分类,支付方式,金额(元),备注');
    expect(lines[1]).toBe('2026-12-05,支出,餐饮,微信支付,15.55,午饭');
    expect(lines[2]).toBe('2026-12-01,收入,生活费,未记录,1500.00,');
    expect(csv.endsWith('\r\n')).toBe(true);
    // 无数据时仍包含表头
    expect(buildTransactionsCsv([]).slice(1)).toBe('日期,类型,分类,支付方式,金额(元),备注\r\n');
  });

  it('逗号、双引号、换行字段按 CSV 规则转义', () => {
    expect(escapeCsvField('午饭')).toBe('午饭');
    expect(escapeCsvField('午饭,加蛋')).toBe('"午饭,加蛋"');
    expect(escapeCsvField('他说"好"')).toBe('"他说""好"""');
    expect(escapeCsvField('第一行\n第二行')).toBe('"第一行\n第二行"');

    const csv = buildTransactionsCsv([
      { occurredAt: '2026-12-05', type: 'expense', categoryName: '餐饮', amountCents: 100, note: '午饭,加"蛋"' },
    ]);
    expect(csv).toContain('"午饭,加""蛋"""');
  });

  it('公式注入防护：= + - @ 开头与制表符/回车开头前加单引号', () => {
    expect(sanitizeCsvText('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvText('+cmd')).toBe("'+cmd");
    expect(sanitizeCsvText('-2')).toBe("'-2");
    expect(sanitizeCsvText('@SUM(1)')).toBe("'@SUM(1)");
    expect(sanitizeCsvText('\t=1')).toBe("'\t=1");
    expect(sanitizeCsvText('\r=1')).toBe("'\r=1");
    expect(sanitizeCsvText('普通备注')).toBe('普通备注');
    expect(sanitizeCsvText('')).toBe('');

    const csv = buildTransactionsCsv([
      { occurredAt: '2026-12-05', type: 'expense', categoryName: '餐饮', amountCents: 100, note: '=HYPERLINK("x")' },
      { occurredAt: '2026-12-06', type: 'expense', categoryName: '=坏分类', amountCents: 200, note: '+cmd' },
    ]);
    expect(csv).toContain("'=HYPERLINK(\"\"x\"\")");
    expect(csv).toContain("'=坏分类");
    expect(csv).toContain("'+cmd");
  });
});
