import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db';

export interface MigrationRunResult {
  applied: string[];
  skipped: string[];
}

/** 读取 schema_migrations 已记录的迁移文件 */
export function listAppliedMigrations(db: Db): string[] {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const rows = db.prepare('SELECT name FROM schema_migrations ORDER BY name ASC').all() as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

/**
 * 按文件名顺序执行 migrations/*.sql，并用 schema_migrations 记录已应用版本。
 * 重复执行只会跳过已记录的文件；返回本次实际应用与跳过的列表。
 */
export function runSqlMigrations(db: Db, migrationsDir: string): MigrationRunResult {
  const applied: string[] = [];
  const skipped: string[] = [];
  const done = new Set(listAppliedMigrations(db));

  if (!fs.existsSync(migrationsDir)) return { applied, skipped };

  const files = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();

  const insert = db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)');
  for (const file of files) {
    if (done.has(file)) {
      skipped.push(file);
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.exec(sql);
    insert.run(file, new Date().toISOString());
    applied.push(file);
  }
  return { applied, skipped };
}
