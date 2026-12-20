export const MAX_AMOUNT_CENTS = 99_999_999; // ¥999,999.99

export type ParseAmountResult = { ok: true; cents: number } | { ok: false; message: string };

/**
 * 把「元」字符串/数字解析为整数「分」。
 * 规则：>0、≤999,999.99、最多两位小数；拒绝科学计数法、前导正负号、千分位、空白。
 */
export function parseAmountToCents(input: unknown): ParseAmountResult {
  let raw: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return { ok: false, message: '金额格式不正确' };
    raw = String(input);
  } else if (typeof input === 'string') {
    raw = input.trim();
  } else {
    return { ok: false, message: '金额格式不正确' };
  }

  if (raw === '') return { ok: false, message: '请输入金额' };
  if (/^[-+]/.test(raw)) {
    return {
      ok: false,
      message: raw.startsWith('-') ? '金额必须大于 0' : '金额最多两位小数，且不超过 999,999.99',
    };
  }
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw)) {
    return { ok: false, message: '金额最多两位小数，且不超过 999,999.99' };
  }

  const [intPart, fracPart = ''] = raw.split('.');
  const cents = Number(intPart) * 100 + Number((fracPart + '00').slice(0, 2));

  if (cents <= 0) return { ok: false, message: '金额必须大于 0' };
  if (cents > MAX_AMOUNT_CENTS) return { ok: false, message: '金额不能超过 999,999.99' };
  return { ok: true, cents };
}

/** 整数分 → 无符号两位小数，如 1555 → "15.55"；不使用浮点运算 */
export function centsToPlain(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** 整数分 → 带千分位的金额字符串，如 113450 → "¥1,134.50" */
export function formatMoney(cents: number, options: { symbol?: boolean; signed?: boolean } = {}): string {
  const { symbol = true, signed = false } = options;
  const neg = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const intPart = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decPart = String(abs % 100).padStart(2, '0');
  const prefix = neg ? '-' : signed && cents > 0 ? '+' : '';
  return `${prefix}${symbol ? '¥' : ''}${intPart}.${decPart}`;
}

/** 从任意文本提取第一段金额（供 AI 规则桩使用），返回分或 null */
export function extractAmountFromText(text: string): number | null {
  // 前后边界：不能是更长数字/小数的一部分（避免把 9999999 截成 999999 误判为合法）
  const m = /(?<![\d.])(?:¥|￥|rmb|RMB)?\s*(\d{1,6}(?:\.\d{1,2})?)(?![\d.])/.exec(text);
  if (!m) return null;
  const parsed = parseAmountToCents(m[1]);
  return parsed.ok ? parsed.cents : null;
}
