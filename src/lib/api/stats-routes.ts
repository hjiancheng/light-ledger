import { buildTransactionsCsv } from '../csv';
import { datesOfMonth, isValidMonthStr } from '../dates';
import { badRequest, jsonResponse, unauthorized } from '../http';
import { parseTxFilters, txFilterSql } from '../tx-query';
import { paymentChannelLabel, type PaymentChannelId } from '../payment-channels';
import type { Ctx, RouteDef } from './types';

function uidOf(ctx: Ctx): number {
  if (!ctx.user) throw unauthorized();
  return ctx.user.id;
}

function requireMonth(ctx: Ctx): string {
  const month = ctx.url.searchParams.get('month');
  if (!month || !isValidMonthStr(month)) throw badRequest('月份格式不正确，应为 YYYY-MM');
  return month;
}

interface CategoryStatRow {
  categoryId: number;
  name: string;
  amountCents: number;
}

export const statsRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/stats',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const month = requireMonth(ctx);

      const totals = ctx.db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense,
                  COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income
           FROM transactions
           WHERE user_id = ? AND substr(occurred_at, 1, 7) = ?`,
        )
        .get(userId, month) as { expense: number; income: number };

      const byCategoryRows = ctx.db
        .prepare(
          `SELECT c.id AS categoryId, c.name AS name, SUM(t.amount_cents) AS amountCents
           FROM transactions t JOIN categories c ON c.id = t.category_id
           WHERE t.user_id = ? AND t.type = 'expense' AND substr(t.occurred_at, 1, 7) = ?
           GROUP BY c.id, c.name
           ORDER BY amountCents DESC, c.id ASC`,
        )
        .all(userId, month) as CategoryStatRow[];

      const byCategory = byCategoryRows.map((row) => ({
        categoryId: row.categoryId,
        name: row.name,
        amountCents: row.amountCents,
        percent: totals.expense === 0 ? 0 : Math.round((row.amountCents / totals.expense) * 1000) / 10,
      }));

      const byChannelRows = ctx.db
        .prepare(
          `SELECT t.payment_channel AS channel, SUM(t.amount_cents) AS amountCents, COUNT(*) AS count
           FROM transactions t
           WHERE t.user_id = ? AND t.type = 'expense' AND substr(t.occurred_at, 1, 7) = ?
           GROUP BY t.payment_channel
           ORDER BY amountCents DESC, t.payment_channel ASC`,
        )
        .all(userId, month) as Array<{ channel: string; amountCents: number; count: number }>;

      const byChannel = byChannelRows.map((row) => ({
        channel: (row.channel || '') as PaymentChannelId | '',
        label: paymentChannelLabel(row.channel),
        amountCents: row.amountCents,
        count: row.count,
        percent: totals.expense === 0 ? 0 : Math.round((row.amountCents / totals.expense) * 1000) / 10,
      }));

      const dailyRows = ctx.db
        .prepare(
          `SELECT occurred_at AS date, COALESCE(SUM(amount_cents), 0) AS expenseCents
           FROM transactions
           WHERE user_id = ? AND type = 'expense' AND substr(occurred_at, 1, 7) = ?
           GROUP BY occurred_at`,
        )
        .all(userId, month) as Array<{ date: string; expenseCents: number }>;
      const dailyMap = new Map(dailyRows.map((row) => [row.date, row.expenseCents]));
      const daily = datesOfMonth(month).map((date) => ({
        date,
        expenseCents: dailyMap.get(date) ?? 0,
      }));

      return jsonResponse({
        month,
        incomeCents: totals.income,
        expenseCents: totals.expense,
        netCents: totals.income - totals.expense,
        byCategory,
        byChannel,
        daily,
      });
    },
  },
  {
    method: 'GET',
    path: '/api/export/transactions',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const filters = parseTxFilters(ctx.url.searchParams);
      const { whereSql, args } = txFilterSql(userId, filters);

      const rows = ctx.db
        .prepare(
          `SELECT t.occurred_at AS occurredAt, t.type AS type, c.name AS categoryName,
                  t.amount_cents AS amountCents, t.note AS note, t.payment_channel AS paymentChannel
           FROM transactions t JOIN categories c ON c.id = t.category_id
           WHERE ${whereSql}
           ORDER BY t.occurred_at DESC, t.id DESC`,
        )
        .all(...args) as Array<{
        occurredAt: string;
        type: 'expense' | 'income';
        categoryName: string;
        amountCents: number;
        note: string;
        paymentChannel: PaymentChannelId | '';
      }>;

      const csv = buildTransactionsCsv(rows);
      // 文件名按「请求是否带 month」决定：带 → light-ledger-YYYY-MM.csv；不带 → light-ledger-all.csv
      const rawMonth = ctx.url.searchParams.get('month');
      const filename = rawMonth ? `light-ledger-${rawMonth}.csv` : 'light-ledger-all.csv';
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    },
  },
];
