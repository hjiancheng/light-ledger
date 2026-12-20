export type BudgetStatus = 'normal' | 'warning' | 'exceeded';

/**
 * 预算状态机（整数交叉相乘，避免浮点误差）：
 *  - spent > amount            → exceeded（严格超过 100%）
 *  - spent / amount ∈ [80%,100%] → warning
 *  - 其余                      → normal
 */
export function budgetStatus(spentCents: number, amountCents: number): BudgetStatus {
  if (amountCents <= 0) return 'normal';
  if (spentCents > amountCents) return 'exceeded';
  if (spentCents * 100 >= amountCents * 80) return 'warning';
  return 'normal';
}

/** 已用百分比，保留一位小数（如 108.3） */
export function budgetPercent(spentCents: number, amountCents: number): number {
  if (amountCents <= 0) return 0;
  return Math.round((spentCents / amountCents) * 1000) / 10;
}
