import type { PaymentChannelId } from './payment-channels';

export interface CategoryView {
  id: number;
  name: string;
  type: 'expense' | 'income';
  isDefault: boolean;
  /** 默认分类的稳定标识（重命名后不变）；自定义分类为 null */
  systemKey?: string | null;
}

export interface TxView {
  id: number;
  type: 'expense' | 'income';
  amountCents: number;
  category: { id: number; name: string };
  note: string;
  /** 支付渠道 id；空字符串表示未记录 */
  paymentChannel: PaymentChannelId | '';
  occurredAt: string;
  createdAt: string;
}

export interface TxListResponse {
  data: TxView[];
  summary: { incomeCents: number; expenseCents: number; netCents: number };
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface BudgetItem {
  id: number;
  month: string;
  categoryId: number | null;
  categoryName: string;
  amountCents: number;
  spentCents: number;
  percent: number;
  status: 'normal' | 'warning' | 'exceeded';
}

export interface BudgetListResponse {
  month: string;
  data: BudgetItem[];
}

export interface StatsResponse {
  month: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  byCategory: Array<{ categoryId: number; name: string; amountCents: number; percent: number }>;
  /** 当月支出按支付渠道汇总（含未记录）；空月份为空数组 */
  byChannel: Array<{
    channel: PaymentChannelId | '';
    label: string;
    amountCents: number;
    count: number;
    percent: number;
  }>;
  daily: Array<{ date: string; expenseCents: number }>;
}

export interface AiDraft {
  type: 'expense' | 'income';
  amountCents: number;
  categoryId: number;
  categoryName: string;
  occurredAt: string;
  note: string;
  confidence: number;
  /** 识别到的支付渠道（微信 / 支付宝等）；null 表示未提到 */
  paymentChannel: PaymentChannelId | null;
  /** 现有分类都不贴切时，AI 建议新建的分类（用户确认后才会创建） */
  suggestedCategory?: { name: string; type: 'expense' | 'income' };
}

export type AiFallbackReason = 'timeout' | 'upstream_error' | 'invalid_output' | 'low_confidence';

export type AiParseResponse =
  | { ok: true; draft: AiDraft }
  | { ok: false; fallback: true; reason: AiFallbackReason };

export type AnalysisTone = 'positive' | 'neutral' | 'warning';

export interface AnalysisInsight {
  label: string;
  text: string;
  tone: AnalysisTone;
}

export interface AnalysisFacts {
  month: string;
  empty: boolean;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  /** 结余 / 收入 的百分比（一位小数）；无收入时为 null */
  savingsRate: number | null;
  transactionCount: number;
  expenseCount: number;
  prevMonth: string;
  prevExpenseCents: number;
  /** 较上月支出变化百分比（一位小数）；上月无支出时为 null */
  expenseChangePercent: number | null;
  topCategories: Array<{ name: string; amountCents: number; percent: number }>;
  dailyAverageCents: number;
  maxDay: { date: string; expenseCents: number } | null;
  totalBudget: { amountCents: number; spentCents: number; percent: number; status: 'normal' | 'warning' | 'exceeded' } | null;
  categoryBudgets: Array<{
    name: string;
    amountCents: number;
    spentCents: number;
    percent: number;
    status: 'normal' | 'warning' | 'exceeded';
  }>;
}

export interface BillAnalysis {
  score: number;
  level: string;
  headline: string;
  summary: string;
  insights: AnalysisInsight[];
  suggestions: string[];
}

export interface AnalyzeResponse {
  ok: true;
  month: string;
  source: 'llm' | 'rules';
  fallback: boolean;
  reason?: 'timeout' | 'upstream_error' | 'invalid_output' | 'low_confidence';
  analysis: BillAnalysis;
  facts: AnalysisFacts;
}
