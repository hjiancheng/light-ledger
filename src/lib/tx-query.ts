import { isValidMonthStr, todayInShanghai } from './dates';
import { badRequest } from './http';
import { isPaymentChannelId, type PaymentChannelId } from './payment-channels';

export interface TxFilters {
  month: string;
  type?: 'expense' | 'income';
  categoryId?: number;
  /** 支付渠道筛选；空字符串表示筛选「未记录」（?channel=none） */
  paymentChannel?: PaymentChannelId | '';
  q?: string;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** 解析列表/导出共用的筛选参数；month 省略时默认当前月（Asia/Shanghai） */
export function parseTxFilters(params: URLSearchParams): TxFilters {
  const monthParam = params.get('month');
  let month = todayInShanghai().slice(0, 7);
  if (monthParam !== null && monthParam !== '') {
    if (!isValidMonthStr(monthParam)) throw badRequest('月份格式不正确，应为 YYYY-MM');
    month = monthParam;
  }

  const filters: TxFilters = { month };

  const typeParam = params.get('type');
  if (typeParam) {
    if (typeParam !== 'expense' && typeParam !== 'income') throw badRequest('交易类型不正确');
    filters.type = typeParam;
  }

  const categoryParam = params.get('categoryId');
  if (categoryParam) {
    if (!/^\d+$/.test(categoryParam)) throw badRequest('分类参数不正确');
    filters.categoryId = Number(categoryParam);
  }

  const channelParam = params.get('channel');
  if (channelParam) {
    if (channelParam === 'none') {
      filters.paymentChannel = '';
    } else if (isPaymentChannelId(channelParam)) {
      filters.paymentChannel = channelParam;
    } else {
      throw badRequest('支付渠道参数不正确');
    }
  }

  const q = params.get('q')?.trim();
  if (q) {
    if (q.length > 50) throw badRequest('关键词最多 50 个字符');
    filters.q = q;
  }

  return filters;
}

/** 生成带 user_id 隔离的 WHERE 子句（别名固定为 t） */
export function txFilterSql(
  userId: number,
  filters: TxFilters,
): { whereSql: string; args: Array<string | number> } {
  const where: string[] = ['t.user_id = ?', 'substr(t.occurred_at, 1, 7) = ?'];
  const args: Array<string | number> = [userId, filters.month];
  if (filters.type) {
    where.push('t.type = ?');
    args.push(filters.type);
  }
  if (filters.categoryId !== undefined) {
    where.push('t.category_id = ?');
    args.push(filters.categoryId);
  }
  if (filters.paymentChannel !== undefined) {
    where.push('t.payment_channel = ?');
    args.push(filters.paymentChannel);
  }
  if (filters.q) {
    where.push("t.note LIKE ? ESCAPE '\\'");
    args.push(`%${escapeLike(filters.q)}%`);
  }
  return { whereSql: where.join(' AND '), args };
}
