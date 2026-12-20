import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_SQL } from './schema';

export type Db = Database.Database;

const cache = new Map<string, Db>();

/** 将 DATABASE_PATH（相对或绝对）解析为绝对路径 */
export function resolveDbPath(input?: string): string {
  const raw = input ?? process.env.DATABASE_PATH ?? './data/app.sqlite';
  return path.isAbsolute(raw)
    ? raw
    : path.resolve(/* turbopackIgnore: true */ process.cwd(), raw);
}

/** 打开（并缓存）数据库连接；自动创建目录并执行幂等建表 */
export function openDb(dbPath?: string): Db {
  const abs = resolveDbPath(dbPath);
  const cached = cache.get(abs);
  if (cached && cached.open) return cached;

  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const db = new Database(abs);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  cache.set(abs, db);
  return db;
}

export function migrate(db: Db): void {
  db.exec(SCHEMA_SQL);
}

export function closeAllDbs(): void {
  for (const db of cache.values()) {
    try {
      if (db.open) db.close();
    } catch {
      // ignore close errors during cleanup
    }
  }
  cache.clear();
}

export function closeDb(dbPath?: string): void {
  const abs = resolveDbPath(dbPath);
  const db = cache.get(abs);
  if (db) {
    try {
      if (db.open) db.close();
    } catch {
      // ignore
    }
    cache.delete(abs);
  }
}

/** /health 使用：真实执行一次查询，失败抛错 */
export function checkDbHealth(dbPath?: string): boolean {
  const db = openDb(dbPath);
  const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
  return row?.ok === 1;
}
