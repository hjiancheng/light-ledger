import { z } from 'zod';
import { isValidDateStr, nowIso, todayInShanghai } from '../dates';
import { findCategory, type CategoryRow } from '../default-categories';
import type { Db } from '../db';
import {
  AppError,
  badRequest,
  jsonResponse,
  notFound,
  readJsonBody,
  unauthorized,
} from '../http';
import { parseAmountToCents } from '../money';
import { PAYMENT_CHANNEL_IDS, type PaymentChannelId } from '../payment-channels';
import { parseTxFilters, txFilterSql } from '../tx-query';
import { parseId } from './params';
import type { Ctx, RouteDef } from './types';

const typeSchema = z.enum(['expense', 'income'], {
  errorMap: () => ({ message: '交易类型不正确' }),
});

const paymentChannelSchema = z.enum(['', ...PAYMENT_CHANNEL_IDS] as [string, ...string[]], {
  errorMap: () => ({ message: '支付方式不正确' }),
});

const createSchema = z.object({
  type: typeSchema,
  amount: z.any(),
  categoryId: z.coerce
    .number({ invalid_type_error: '请选择分类' })
    .int('请选择分类')
    .positive('请选择分类'),
  note: z.string().trim().max(100, '备注最多 100 个字符').optional(),
  paymentChannel: paymentChannelSchema.optional(),
  occurredAt: z.string().trim().optional(),
});

const patchSchema = z.object({
  type: typeSchema.optional(),
  amount: z.any().optional(),
  categoryId: z.coerce
    .number({ invalid_type_error: '请选择分类' })
    .int('请选择分类')
    .positive('请选择分类')
    .optional(),
  note: z.string().trim().max(100, '备注最多 100 个字符').optional(),
  paymentChannel: paymentChannelSchema.optional(),
  occurredAt: z.string().trim().optional(),
});

export interface TxJoinRow {
  id: number;
  user_id: number;
  category_id: number;
  type: 'expense' | 'income';
  amount_cents: number;
  note: string;
  payment_channel: string;
  occurred_at: string;
  created_at: string;
  updated_at: string;
  category_name: string;
}

export interface SerializedTx {
  id: number;
  type: 'expense' | 'income';
  amountCents: number;
  category: { id: number; name: string };
  note: string;
  paymentChannel: PaymentChannelId | '';
  occurredAt: string;
  createdAt: string;
}

export function serializeTx(row: TxJoinRow): SerializedTx {
  return {
    id: row.id,
    type: row.type,
    amountCents: row.amount_cents,
    category: { id: row.category_id, name: row.category_name },
    note: row.note,
    paymentChannel: (row.payment_channel ?? '') as PaymentChannelId | '',
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
  };
}

export function getTxById(db: Db, userId: number, id: number): TxJoinRow | undefined {
  return db
    .prepare(
      `SELECT t.id, t.user_id, t.category_id, t.type, t.amount_cents, t.note, t.payment_channel, t.occurred_at,
              t.created_at, t.updated_at, c.name AS category_name
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.id = ? AND t.user_id = ?`,
    )
    .get(id, userId) as TxJoinRow | undefined;
}

function uidOf(ctx: Ctx): number {
  if (!ctx.user) throw unauthorized();
  return ctx.user.id;
}

function resolveOccurredAt(raw: string | undefined, fallback: string): string {
  if (raw === undefined || raw === '') return fallback;
  if (!isValidDateStr(raw)) {
    throw badRequest('日期格式不正确，应为 YYYY-MM-DD', [
      { field: 'occurredAt', message: '日期格式不正确' },
    ]);
  }
  return raw;
}

function resolveCategory(db: Db, userId: number, categoryId: number, type: 'expense' | 'income'): CategoryRow {
  const category = findCategory(db, userId, categoryId);
  if (!category) throw notFound('CATEGORY_NOT_FOUND', '分类不存在');
  if (category.type !== type) {
    throw new AppError(400, 'CATEGORY_TYPE_MISMATCH', '分类类型与交易类型不一致');
  }
  return category;
}

function parsePageParam(params: URLSearchParams, name: string, fallback: number, max: number): number {
  const raw = params.get(name);
  if (raw === null || raw === '') return fallback;
  if (!/^\d+$/.test(raw)) throw badRequest('分页参数不正确');
  const value = Number(raw);
  if (value < 1 || value > max) throw badRequest('分页参数不正确');
  return value;
}

export const transactionRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/transactions',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const filters = parseTxFilters(ctx.url.searchParams);
      const page = parsePageParam(ctx.url.searchParams, 'page', 1, 100000);
      const pageSize = parsePageParam(ctx.url.searchParams, 'pageSize', 20, 100);
      const { whereSql, args } = txFilterSql(userId, filters);

      const rows = ctx.db
        .prepare(
          `SELECT t.id, t.user_id, t.category_id, t.type, t.amount_cents, t.note, t.payment_channel, t.occurred_at,
                  t.created_at, t.updated_at, c.name AS category_name
           FROM transactions t JOIN categories c ON c.id = t.category_id
           WHERE ${whereSql}
           ORDER BY t.occurred_at DESC, t.id DESC
           LIMIT ? OFFSET ?`,
        )
        .all(...args, pageSize, (page - 1) * pageSize) as TxJoinRow[];

      const totalRow = ctx.db
        .prepare(`SELECT COUNT(*) AS n FROM transactions t WHERE ${whereSql}`)
        .get(...args) as { n: number };

      const sumRow = ctx.db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense,
                  COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income
           FROM transactions t WHERE ${whereSql}`,
        )
        .get(...args) as { expense: number; income: number };

      return jsonResponse({
        data: rows.map(serializeTx),
        summary: {
          incomeCents: sumRow.income,
          expenseCents: sumRow.expense,
          netCents: sumRow.income - sumRow.expense,
        },
        pagination: {
          page,
          pageSize,
          total: totalRow.n,
          totalPages: totalRow.n === 0 ? 0 : Math.ceil(totalRow.n / pageSize),
        },
      });
    },
  },
  {
    method: 'POST',
    path: '/api/transactions',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const body = createSchema.parse(await readJsonBody(ctx.request));

      const amount = parseAmountToCents(body.amount);
      if (!amount.ok) throw badRequest(amount.message, [{ field: 'amount', message: amount.message }]);

      const category = resolveCategory(ctx.db, userId, body.categoryId, body.type);
      const occurredAt = resolveOccurredAt(body.occurredAt, todayInShanghai());
      const note = body.note ?? '';
      const paymentChannel = body.paymentChannel ?? '';
      const now = nowIso();

      const info = ctx.db
        .prepare(
          `INSERT INTO transactions
             (user_id, category_id, type, amount_cents, note, payment_channel, occurred_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(userId, category.id, body.type, amount.cents, note, paymentChannel, occurredAt, now, now);

      const row = getTxById(ctx.db, userId, Number(info.lastInsertRowid))!;
      return jsonResponse({ data: serializeTx(row) }, { status: 201 });
    },
  },
  {
    method: 'GET',
    path: '/api/transactions/:id',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const id = parseId(ctx.params.id, 'TRANSACTION_NOT_FOUND', '交易记录不存在');
      const row = getTxById(ctx.db, userId, id);
      if (!row) throw notFound('TRANSACTION_NOT_FOUND', '交易记录不存在');
      return jsonResponse({ data: serializeTx(row) });
    },
  },
  {
    method: 'PATCH',
    path: '/api/transactions/:id',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const id = parseId(ctx.params.id, 'TRANSACTION_NOT_FOUND', '交易记录不存在');
      const existing = getTxById(ctx.db, userId, id);
      if (!existing) throw notFound('TRANSACTION_NOT_FOUND', '交易记录不存在');

      const body = patchSchema.parse(await readJsonBody(ctx.request));

      const nextType = body.type ?? existing.type;
      const nextCategoryId = body.categoryId ?? existing.category_id;
      const category = resolveCategory(ctx.db, userId, nextCategoryId, nextType);

      let nextAmountCents = existing.amount_cents;
      if (body.amount !== undefined) {
        const amount = parseAmountToCents(body.amount);
        if (!amount.ok) throw badRequest(amount.message, [{ field: 'amount', message: amount.message }]);
        nextAmountCents = amount.cents;
      }

      const nextOccurredAt =
        body.occurredAt === undefined
          ? existing.occurred_at
          : resolveOccurredAt(body.occurredAt, existing.occurred_at);
      const nextNote = body.note ?? existing.note;
      const nextPaymentChannel = body.paymentChannel ?? existing.payment_channel ?? '';

      ctx.db
        .prepare(
          `UPDATE transactions
           SET category_id = ?, type = ?, amount_cents = ?, note = ?, payment_channel = ?, occurred_at = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`,
        )
        .run(nextCategoryId, nextType, nextAmountCents, nextNote, nextPaymentChannel, nextOccurredAt, nowIso(), id, userId);

      const updated = getTxById(ctx.db, userId, id)!;
      void category;
      return jsonResponse({ data: serializeTx(updated) });
    },
  },
  {
    method: 'DELETE',
    path: '/api/transactions/:id',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const id = parseId(ctx.params.id, 'TRANSACTION_NOT_FOUND', '交易记录不存在');
      const existing = getTxById(ctx.db, userId, id);
      if (!existing) throw notFound('TRANSACTION_NOT_FOUND', '交易记录不存在');
      ctx.db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(id, userId);
      return new Response(null, { status: 204 });
    },
  },
];
