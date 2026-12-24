import type { Db } from './db';
import { DEFAULT_CATEGORIES } from './default-categories';

function columnsOf(db: Db, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name);
}

/**
 * 幂等的“旧库升级”逻辑：SQLite 的 ADD COLUMN 没有 IF NOT EXISTS，
 * 对已存在的库（历史版本创建，或 preview/服务器升级）在应用启动时按列补齐；
 * 全新库由 schema.ts 的最新 DDL 直接创建，这里全部跳过。
 */
export function applySchemaUpgrades(db: Db): string[] {
  const applied: string[] = [];

  const categoryColumns = columnsOf(db, 'categories');
  if (!categoryColumns.includes('system_key')) {
    db.exec('ALTER TABLE categories ADD COLUMN system_key TEXT');
    applied.push('categories.system_key');
  }

  // 旧库的默认分类回填稳定标识（仅 is_default=1 且尚未有 key 的行；重命名过的旧分类保持 NULL）
  const backfill = db.prepare(
    "UPDATE categories SET system_key = ? WHERE type = ? AND name = ? AND is_default = 1 AND system_key IS NULL",
  );
  let backfilled = 0;
  for (const item of DEFAULT_CATEGORIES) {
    const info = backfill.run(item.systemKey, item.type, item.name);
    backfilled += Number(info.changes);
  }
  if (backfilled > 0) applied.push(`categories.system_key.backfill(${backfilled})`);

  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_system_key ON categories(user_id, type, system_key) WHERE system_key IS NOT NULL',
  );

  const txColumns = columnsOf(db, 'transactions');
  if (!txColumns.includes('payment_channel')) {
    db.exec("ALTER TABLE transactions ADD COLUMN payment_channel TEXT NOT NULL DEFAULT ''");
    applied.push('transactions.payment_channel');
  }

  const aiColumns = columnsOf(db, 'user_ai_settings');
  if (!aiColumns.includes('enabled')) {
    db.exec(
      'ALTER TABLE user_ai_settings ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1))',
    );
    applied.push('user_ai_settings.enabled');
  }

  return applied;
}
