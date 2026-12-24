/**
 * 支付渠道（纯数据与纯函数，服务端与浏览器共用）：
 * 分类回答「钱花在什么上」，支付渠道回答「从哪付的」，两者互不替代。
 */
export type PaymentChannelId = 'alipay' | 'wechat' | 'campus' | 'bank' | 'cash' | 'other';

export interface PaymentChannelDef {
  id: PaymentChannelId;
  label: string;
  keywords: string[];
}

/**
 * 顺序即关键词匹配优先级：花呗 / 余额宝等更具体的词放在前面，
 * 避免同时出现多个词时被更宽泛的渠道抢走。
 */
export const PAYMENT_CHANNELS: PaymentChannelDef[] = [
  {
    id: 'alipay',
    label: '支付宝',
    keywords: ['支付宝', 'zfb', 'alipay', '花呗', '余额宝', '蚂蚁花呗'],
  },
  {
    id: 'wechat',
    label: '微信支付',
    keywords: ['微信支付', '微信', 'wechat', 'wx', '零钱通', '零钱'],
  },
  {
    id: 'campus',
    label: '校园卡',
    keywords: ['校园一卡通', '校园卡', '一卡通', '饭卡'],
  },
  {
    id: 'bank',
    label: '银行卡',
    keywords: ['银行卡', '储蓄卡', '信用卡', '云闪付', '银联', 'apple pay', 'applepay'],
  },
  {
    id: 'cash',
    label: '现金',
    keywords: ['现金'],
  },
  {
    id: 'other',
    label: '其他支付',
    keywords: ['美团支付', '京东支付', '京东白条', '白条', '多多支付', '抖音支付'],
  },
];

export const PAYMENT_CHANNEL_IDS: PaymentChannelId[] = PAYMENT_CHANNELS.map((item) => item.id);

export function isPaymentChannelId(value: unknown): value is PaymentChannelId {
  return typeof value === 'string' && (PAYMENT_CHANNEL_IDS as string[]).includes(value);
}

export function getPaymentChannel(id: string | null | undefined): PaymentChannelDef | undefined {
  if (!id) return undefined;
  return PAYMENT_CHANNELS.find((item) => item.id === id);
}

/** 渠道中文名称；空值或未知值统一显示「未记录」 */
export function paymentChannelLabel(id: string | null | undefined): string {
  return getPaymentChannel(id)?.label ?? '未记录';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 英文/数字关键词按词边界匹配（避免 wx 命中 wxid、alipay 命中 alipayx）；中文直接包含匹配 */
function matchesKeyword(loweredText: string, keyword: string): boolean {
  const kw = keyword.toLowerCase();
  if (/^[a-z0-9 ]+$/.test(kw)) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`);
    return re.test(loweredText);
  }
  return loweredText.includes(kw);
}

/** 从备注 / 一句话里识别支付渠道；识别不到返回 null */
export function detectPaymentChannel(text: string): PaymentChannelId | null {
  const lowered = text.toLowerCase();
  if (!lowered.trim()) return null;
  for (const channel of PAYMENT_CHANNELS) {
    if (channel.keywords.some((keyword) => matchesKeyword(lowered, keyword))) {
      return channel.id;
    }
  }
  return null;
}

/** 把表单/接口/模型返回值规范为渠道 id；无法识别返回空字符串（未记录） */
export function normalizePaymentChannel(raw: unknown): PaymentChannelId | '' {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (isPaymentChannelId(trimmed)) return trimmed;
  const byLabel = PAYMENT_CHANNELS.find((item) => item.label === trimmed);
  if (byLabel) return byLabel.id;
  return detectPaymentChannel(trimmed) ?? '';
}
