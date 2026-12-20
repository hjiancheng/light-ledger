import { z } from 'zod';
import { budgetPercent, budgetStatus, type BudgetStatus } from '../budget';
import { isValidMonthStr, nowIso } from '../dates';
import { findCategory } from '../default-categories';
import type { Db } from '../db';
import {
  badRequest,
  jsonResponse,
  notFound,
  readJsonBody,
  unauthorized,
} from '../http';
import { parseAmountToCents } from '../money';
import { parseId } from './params';
import type { Ctx, RouteDef } from './types';

export interface BudgetView {
  id: number;
  month: string;
  categoryId: number | null;
  categoryName: string;
  amountCents: number;
  spentCents: number;
  percent: number;
  status: BudgetStatus;
}

interface BudgetJoinRow {
  id: number;
  month: string;
  category_id: number | null;
  amount_cents: number;
  category_name: string | null;
}

const putSchema = z.object({
  month: z.string({ required_error: '请提供月份' }).trim(),
  categoryId: z.union([z.null(), z.coerce.number().int('分类不正确').positive('分类不正确')]).optional(),
  amount: z.any(),
});

function uidOf(ctx: Ctx): number {
  if (!ctx.user) throw unauthorized();
  return ctx.user.id;
}

/** 计算某月所有已设置预算的已用金额与状态（仅统计当前用户、仅统计支出） */
export function computeBudgetViews(db: Db, userId: number, month: string): BudgetView[] {
  const rows = db
    .prepare(
      `SELECT b.id, b.month, b.category_id, b.amount_cents, c.name AS category_name
       FROM budgets b
       LEFT JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
       WHERE b.user_id = ? AND b.month = ?
       ORDER BY CASE WHEN b.category_id IS NULL THEN 0 ELSE 1 END, b.id ASC`,
    )
    .all(userId, month) as BudgetJoinRow[];

  const totalSpent = db
    .prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS s FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(occurred_at, 1, 7) = ?`,
    )
    .get(userId, month) as { s: number };

  const byCategory = db
    .prepare(
      `SELECT category_id, COALESCE(SUM(amount_cents), 0) AS s FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(occurred_at, 1, 7) = ?
       GROUP BY category_id`,
    )
    .all(userId, month) as Array<{ category_id: number; s: number }>;
  const spentByCategory = new Map(byCategory.map((row) => [row.category_id, row.s]));

  return rows.map((row) => {
    const spentCents = row.category_id === null ? totalSpent.s : (spentByCategory.get(row.category_id) ?? 0);
    return {
      id: row.id,
      month: row.month,
      categoryId: row.category_id,
      categoryName: row.category_id === null ? '总预算' : (row.category_name ?? '未分类'),
      amountCents: row.amount_cents,
      spentCents,
      percent: budgetPercent(spentCents, row.amount_cents),
      status: budgetStatus(spentCents, row.amount_cents),
    };
  });
}

export const budgetRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/budgets',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const month = ctx.url.searchParams.get('month');
      if (!month || !isValidMonthStr(month)) throw badRequest('月份格式不正确，应为 YYYY-MM');
      const data = computeBudgetViews(ctx.db, userId, month);
      return jsonResponse({ month, data });
    },
  },
  {
    method: 'PUT',
    path: '/api/budgets',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const body = putSchema.parse(await readJsonBody(ctx.request));
      if (!isValidMonthStr(body.month)) throw badRequest('月份格式不正确，应为 YYYY-MM');

      const amount = parseAmountToCents(body.amount);
      if (!amount.ok) throw badRequest(amount.message, [{ field: 'amount', message: amount.message }]);

      const categoryId = body.categoryId ?? null;
      if (categoryId !== null) {
        const category = findCategory(ctx.db, userId, categoryId);
        if (!category) throw notFound('CATEGORY_NOT_FOUND', '分类不存在');
        if (category.type !== 'expense') throw badRequest('只能为支出分类设置预算');
      }

      const existing =
        categoryId === null
          ? (ctx.db
              .prepare('SELECT id FROM budgets WHERE user_id = ? AND month = ? AND category_id IS NULL')
              .get(userId, body.month) as { id: number } | undefined)
          : (ctx.db
              .prepare('SELECT id FROM budgets WHERE user_id = ? AND month = ? AND category_id = ?')
              .get(userId, body.month, categoryId) as { id: number } | undefined);

      const now = nowIso();
      if (existing) {
        ctx.db
          .prepare('UPDATE budgets SET amount_cents = ?, updated_at = ? WHERE id = ? AND user_id = ?')
          .run(amount.cents, now, existing.id, userId);
      } else {
        ctx.db
          .prepare(
            'INSERT INTO budgets (user_id, month, category_id, amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .run(userId, body.month, categoryId, amount.cents, now, now);
      }

      const views = computeBudgetViews(ctx.db, userId, body.month);
      const view = views.find((item) => item.categoryId === categoryId);
      return jsonResponse({ data: view });
    },
  },
  {
    method: 'DELETE',
    path: '/api/budgets/:id',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const id = parseId(ctx.params.id, 'BUDGET_NOT_FOUND', '预算不存在');
      const row = ctx.db
        .prepare('SELECT id FROM budgets WHERE id = ? AND user_id = ?')
        .get(id, userId) as { id: number } | undefined;
      if (!row) throw notFound('BUDGET_NOT_FOUND', '预算不存在');
      ctx.db.prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?').run(id, userId);
      return new Response(null, { status: 204 });
    },
  },
];
