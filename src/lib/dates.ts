export const SHANGHAI_TZ = 'Asia/Shanghai';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SHANGHAI_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 按 Asia/Shanghai 时区返回今天，格式 YYYY-MM-DD；不依赖服务器本地时区 */
export function todayInShanghai(now: Date = new Date()): string {
  return dateFormatter.format(now);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function isValidDateStr(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 2000 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidMonthStr(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** YYYY-MM-DD → YYYY-MM */
export function monthOf(dateStr: string): string {
  return dateStr.slice(0, 7);
}

/** 返回该月全部日期（YYYY-MM-DD），用于每日趋势补零 */
export function datesOfMonth(month: string): string[] {
  const total = daysInMonth(month);
  const out: string[] = [];
  for (let d = 1; d <= total; d += 1) {
    out.push(`${month}-${String(d).padStart(2, '0')}`);
  }
  return out;
}
