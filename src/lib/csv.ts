import { centsToPlain } from './money';

export interface CsvTxRow {
  occurredAt: string;
  type: 'expense' | 'income';
  categoryName: string;
  amountCents: number;
  note: string;
}

/** 公式注入防护：文本首字符为 = + - @ 或制表符/回车时前面加单引号 */
export function sanitizeCsvText(value: string): string {
  if (value === '') return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** RFC 4180 转义：含逗号、双引号、换行的字段用双引号包裹并双写引号 */
export function escapeCsvField(value: string): string {
  const doubled = value.replace(/"/g, '""');
  return /[",\r\n]/.test(value) ? `"${doubled}"` : doubled;
}

/** 生成带 UTF-8 BOM 的 CSV 文本（CRLF 行尾） */
export function buildTransactionsCsv(rows: CsvTxRow[]): string {
  const lines: string[] = ['日期,类型,分类,金额(元),备注'];
  for (const row of rows) {
    lines.push(
      [
        row.occurredAt,
        row.type === 'expense' ? '支出' : '收入',
        escapeCsvField(sanitizeCsvText(row.categoryName)),
        centsToPlain(row.amountCents),
        escapeCsvField(sanitizeCsvText(row.note)),
      ].join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
