import type { Db } from './db';

export type CategoryType = 'expense' | 'income';

export interface DefaultCategorySpec {
  name: string;
  type: CategoryType;
  /** 稳定标识：分类被重命名后，AI 规则仍能按它命中 */
  systemKey: string;
}

/** 新用户注册时自动创建的默认分类 */
export const DEFAULT_CATEGORIES: DefaultCategorySpec[] = [
  { name: '餐饮', type: 'expense', systemKey: 'food' },
  { name: '交通', type: 'expense', systemKey: 'transport' },
  { name: '购物', type: 'expense', systemKey: 'shopping' },
  { name: '学习', type: 'expense', systemKey: 'study' },
  { name: '娱乐', type: 'expense', systemKey: 'entertainment' },
  { name: '其他', type: 'expense', systemKey: 'other' },
  { name: '生活费', type: 'income', systemKey: 'living' },
  { name: '兼职', type: 'income', systemKey: 'parttime' },
  { name: '奖学金', type: 'income', systemKey: 'scholarship' },
  { name: '其他', type: 'income', systemKey: 'other' },
];

export function insertDefaultCategories(db: Db, userId: number): void {
  const insert = db.prepare(
    'INSERT INTO categories (user_id, name, type, is_default, system_key) VALUES (?, ?, ?, 1, ?)',
  );
  for (const category of DEFAULT_CATEGORIES) {
    insert.run(userId, category.name, category.type, category.systemKey);
  }
}

export interface CategoryRow {
  id: number;
  user_id: number;
  name: string;
  type: CategoryType;
  is_default: number;
  system_key: string | null;
}

const CATEGORY_COLUMNS = 'id, user_id, name, type, is_default, system_key';

export function listCategories(db: Db, userId: number, type?: CategoryType): CategoryRow[] {
  if (type) {
    return db
      .prepare(
        `SELECT ${CATEGORY_COLUMNS} FROM categories WHERE user_id = ? AND type = ? ORDER BY is_default DESC, id ASC`,
      )
      .all(userId, type) as CategoryRow[];
  }
  return db
    .prepare(`SELECT ${CATEGORY_COLUMNS} FROM categories WHERE user_id = ? ORDER BY is_default DESC, id ASC`)
    .all(userId) as CategoryRow[];
}

export function findCategory(db: Db, userId: number, id: number): CategoryRow | undefined {
  return db
    .prepare(`SELECT ${CATEGORY_COLUMNS} FROM categories WHERE id = ? AND user_id = ?`)
    .get(id, userId) as CategoryRow | undefined;
}

export function serializeCategory(row: CategoryRow): {
  id: number;
  name: string;
  type: CategoryType;
  isDefault: boolean;
  systemKey: string | null;
} {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    isDefault: row.is_default === 1,
    systemKey: row.system_key,
  };
}
