import { z } from 'zod';
import {
  badRequest,
  conflict,
  jsonResponse,
  notFound,
  readJsonBody,
  unauthorized,
} from '../http';
import {
  findCategory,
  listCategories,
  serializeCategory,
  type CategoryType,
} from '../default-categories';
import { parseId } from './params';
import type { Ctx, RouteDef } from './types';

const typeSchema = z.enum(['expense', 'income'], {
  errorMap: () => ({ message: '分类类型不正确' }),
});

const createSchema = z.object({
  name: z
    .string({ required_error: '请输入分类名称' })
    .trim()
    .min(1, '请输入分类名称')
    .max(20, '分类名称最多 20 个字符'),
  type: typeSchema,
});

const renameSchema = z.object({
  name: z
    .string({ required_error: '请输入分类名称' })
    .trim()
    .min(1, '请输入分类名称')
    .max(20, '分类名称最多 20 个字符'),
});

function uidOf(ctx: Ctx): number {
  if (!ctx.user) throw unauthorized();
  return ctx.user.id;
}

function nameTaken(
  ctx: Ctx,
  userId: number,
  type: CategoryType,
  name: string,
  excludeId?: number,
): boolean {
  const row = ctx.db
    .prepare(
      `SELECT id FROM categories WHERE user_id = ? AND type = ? AND name = ? COLLATE NOCASE ${
        excludeId ? 'AND id <> ?' : ''
      }`,
    )
    .get(...(excludeId ? [userId, type, name, excludeId] : [userId, type, name])) as
    | { id: number }
    | undefined;
  return Boolean(row);
}

export const categoryRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/categories',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const typeParam = ctx.url.searchParams.get('type');
      let type: CategoryType | undefined;
      if (typeParam !== null) {
        const parsed = typeSchema.safeParse(typeParam);
        if (!parsed.success) throw badRequest('分类类型不正确');
        type = parsed.data;
      }
      const rows = listCategories(ctx.db, userId, type);
      return jsonResponse({ data: rows.map(serializeCategory) });
    },
  },
  {
    method: 'POST',
    path: '/api/categories',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const body = createSchema.parse(await readJsonBody(ctx.request));
      if (nameTaken(ctx, userId, body.type, body.name)) {
        throw conflict('CATEGORY_EXISTS', '已存在同名分类');
      }
      try {
        const info = ctx.db
          .prepare('INSERT INTO categories (user_id, name, type, is_default) VALUES (?, ?, ?, 0)')
          .run(userId, body.name, body.type);
        const row = findCategory(ctx.db, userId, Number(info.lastInsertRowid));
        return jsonResponse({ data: serializeCategory(row!) }, { status: 201 });
      } catch {
        throw conflict('CATEGORY_EXISTS', '已存在同名分类');
      }
    },
  },
  {
    method: 'PATCH',
    path: '/api/categories/:id',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const id = parseId(ctx.params.id, 'CATEGORY_NOT_FOUND', '分类不存在');
      const existing = findCategory(ctx.db, userId, id);
      if (!existing) throw notFound('CATEGORY_NOT_FOUND', '分类不存在');
      const body = renameSchema.parse(await readJsonBody(ctx.request));
      if (nameTaken(ctx, userId, existing.type, body.name, id)) {
        throw conflict('CATEGORY_EXISTS', '已存在同名分类');
      }
      ctx.db.prepare('UPDATE categories SET name = ? WHERE id = ? AND user_id = ?').run(body.name, id, userId);
      const updated = findCategory(ctx.db, userId, id);
      return jsonResponse({ data: serializeCategory(updated!) });
    },
  },
  {
    method: 'DELETE',
    path: '/api/categories/:id',
    handler: async (ctx: Ctx) => {
      const userId = uidOf(ctx);
      const id = parseId(ctx.params.id, 'CATEGORY_NOT_FOUND', '分类不存在');
      const existing = findCategory(ctx.db, userId, id);
      if (!existing) throw notFound('CATEGORY_NOT_FOUND', '分类不存在');
      const used = ctx.db
        .prepare('SELECT COUNT(*) AS n FROM transactions WHERE user_id = ? AND category_id = ?')
        .get(userId, id) as { n: number };
      if (used.n > 0) {
        throw conflict('CATEGORY_IN_USE', '该分类下还有交易记录，不能删除');
      }
      ctx.db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?').run(id, userId);
      return new Response(null, { status: 204 });
    },
  },
];
