import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema';
import { applySchemaUpgrades } from './schema-upgrades';

type SqlParam = string | number | bigint | null;

export interface RunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

/**
 * 轻量数据库封装：底层为 Node.js 22 内置的 node:sqlite（DatabaseSync）。
 * 零原生依赖、无需编译，接口保持 prepare(sql).run/get/all、exec(sql)、transaction(fn)、close()。
 */
export class Db {
  private readonly database: DatabaseSync;
  open = true;

  constructor(dbPath: string) {
    this.database = new DatabaseSync(dbPath);
  }

  exec(sql: string): void {
    this.database.exec(sql);
  }

  prepare(sql: string): {
    run: (...params: SqlParam[]) => RunResult;
    get: (...params: SqlParam[]) => unknown;
    all: (...params: SqlParam[]) => unknown[];
  } {
    const statement = this.database.prepare(sql);
    return {
      run: (...params: SqlParam[]) => statement.run(...params) as unknown as RunResult,
      get: (...params: SqlParam[]) => statement.get(...params),
      all: (...params: SqlParam[]) => statement.all(...params),
    };
  }

  /** 同步事务：fn 返回后提交，抛错则回滚 */
  transaction<T>(fn: () => T): () => T {
    return () => {
      this.database.exec('BEGIN');
      try {
        const result = fn();
        this.database.exec('COMMIT');
        return result;
      } catch (error) {
        try {
          this.database.exec('ROLLBACK');
        } catch {
          // 回滚失败时保留原始错误
        }
        throw error;
      }
    };
  }

  close(): void {
    if (!this.open) return;
    try {
      this.database.close();
    } finally {
      this.open = false;
    }
  }
}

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
  const db = new Db(abs);
  try {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec(SCHEMA_SQL);
    applySchemaUpgrades(db);
  } catch (error) {
    db.close();
    throw error;
  }
  cache.set(abs, db);
  return db;
}

export function migrate(db: Db): void {
  db.exec(SCHEMA_SQL);
  applySchemaUpgrades(db);
}

export function closeAllDbs(): void {
  for (const db of cache.values()) {
    try {
      db.close();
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
      db.close();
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
