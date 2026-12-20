export interface CategoryView {
  id: number;
  name: string;
  type: 'expense' | 'income';
  isDefault: boolean;
}

export interface TxView {
  id: number;
  type: 'expense' | 'income';
  amountCents: number;
  category: { id: number; name: string };
  note: string;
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
}

export type AiFallbackReason = 'timeout' | 'upstream_error' | 'invalid_output' | 'low_confidence';

export type AiParseResponse =
  | { ok: true; draft: AiDraft }
  | { ok: false; fallback: true; reason: AiFallbackReason };
