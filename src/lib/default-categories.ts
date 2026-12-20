import type { Db } from './db';

export type CategoryType = 'expense' | 'income';

/** 新用户注册时自动创建的默认分类 */
export const DEFAULT_CATEGORIES: Array<{ name: string; type: CategoryType }> = [
  { name: '餐饮', type: 'expense' },
  { name: '交通', type: 'expense' },
  { name: '购物', type: 'expense' },
  { name: '学习', type: 'expense' },
  { name: '娱乐', type: 'expense' },
  { name: '其他', type: 'expense' },
  { name: '生活费', type: 'income' },
  { name: '兼职', type: 'income' },
  { name: '奖学金', type: 'income' },
  { name: '其他', type: 'income' },
];

export function insertDefaultCategories(db: Db, userId: number): void {
  const insert = db.prepare(
    'INSERT INTO categories (user_id, name, type, is_default) VALUES (?, ?, ?, 1)',
  );
  for (const category of DEFAULT_CATEGORIES) {
    insert.run(userId, category.name, category.type);
  }
}

export interface CategoryRow {
  id: number;
  user_id: number;
  name: string;
  type: CategoryType;
  is_default: number;
}

export function listCategories(db: Db, userId: number, type?: CategoryType): CategoryRow[] {
  if (type) {
    return db
      .prepare(
        'SELECT id, user_id, name, type, is_default FROM categories WHERE user_id = ? AND type = ? ORDER BY is_default DESC, id ASC',
      )
      .all(userId, type) as CategoryRow[];
  }
  return db
    .prepare(
      'SELECT id, user_id, name, type, is_default FROM categories WHERE user_id = ? ORDER BY is_default DESC, id ASC',
    )
    .all(userId) as CategoryRow[];
}

export function findCategory(db: Db, userId: number, id: number): CategoryRow | undefined {
  return db
    .prepare('SELECT id, user_id, name, type, is_default FROM categories WHERE id = ? AND user_id = ?')
    .get(id, userId) as CategoryRow | undefined;
}

export function serializeCategory(row: CategoryRow): {
  id: number;
  name: string;
  type: CategoryType;
  isDefault: boolean;
} {
  return { id: row.id, name: row.name, type: row.type, isDefault: row.is_default === 1 };
}
