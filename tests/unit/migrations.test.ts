import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { closeAllDbs, openDb } from '@/lib/db';
import { listAppliedMigrations, runSqlMigrations } from '@/lib/migrate';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');
const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightledger-mig-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  closeAllDbs();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('数据库迁移版本表与旧库升级', () => {
  it('全新库：migrate 按顺序记录全部迁移，第二次全部跳过', () => {
    const db = openDb(path.join(tempDir(), 'fresh.sqlite'));
    const first = runSqlMigrations(db, MIGRATIONS_DIR);
    expect(first.applied).toEqual(['001_init.sql', '002_user_ai_settings.sql', '003_category_system_key_and_ai_toggle.sql']);
    expect(first.skipped).toEqual([]);
    expect(listAppliedMigrations(db)).toEqual(first.applied);

    const second = runSqlMigrations(db, MIGRATIONS_DIR);
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual(first.applied);
    expect(listAppliedMigrations(db)).toHaveLength(3);
  });

  it('旧库（无 system_key / enabled 列）：openDb 自动补列并回填默认分类标识、迁移只记录一次', () => {
    const dir = tempDir();
    const legacyPath = path.join(dir, 'legacy.sqlite');
    const legacy = new DatabaseSync(legacyPath);
    legacy.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, '001_init.sql'), 'utf8'));
    legacy.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, '002_user_ai_settings.sql'), 'utf8'));
    legacy.prepare("INSERT INTO users (email, password_hash, nickname) VALUES ('old@example.com', 'hash', '老用户')").run();
    const insertCat = legacy.prepare('INSERT INTO categories (user_id, name, type, is_default) VALUES (1, ?, ?, ?)');
    insertCat.run('餐饮', 'expense', 1);
    insertCat.run('交通', 'expense', 1);
    insertCat.run('其他', 'expense', 1);
    insertCat.run('生活费', 'income', 1);
    insertCat.run('宠物', 'expense', 0);
    legacy.prepare(
      "INSERT INTO user_ai_settings (user_id, provider, base_url, model, api_key_ciphertext, api_key_last4) VALUES (1, 'deepseek', 'https://api.deepseek.com', 'deepseek-chat', 'v1.old.cipher', 'abcd')",
    ).run();
    legacy.close();

    const before = new DatabaseSync(legacyPath);
    const legacyCols = (before.prepare('PRAGMA table_info(categories)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(legacyCols).not.toContain('system_key');
    before.close();

    const db = openDb(legacyPath);
    const catCols = (db.prepare('PRAGMA table_info(categories)').all() as Array<{ name: string }>).map((c) => c.name);
    const aiCols = (db.prepare('PRAGMA table_info(user_ai_settings)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(catCols).toContain('system_key');
    expect(aiCols).toContain('enabled');

    const rows = db
      .prepare("SELECT name, type, is_default, system_key FROM categories WHERE user_id = 1 ORDER BY id ASC")
      .all() as Array<{ name: string; type: string; is_default: number; system_key: string | null }>;
    expect(rows.find((r) => r.name === '餐饮')?.system_key).toBe('food');
    expect(rows.find((r) => r.name === '交通')?.system_key).toBe('transport');
    expect(rows.find((r) => r.name === '其他' && r.type === 'expense')?.system_key).toBe('other');
    expect(rows.find((r) => r.name === '生活费')?.system_key).toBe('living');
    expect(rows.find((r) => r.name === '宠物')?.system_key).toBeNull();

    const aiRow = db.prepare('SELECT enabled, api_key_last4 FROM user_ai_settings WHERE user_id = 1').get() as {
      enabled: number;
      api_key_last4: string;
    };
    expect(aiRow).toEqual({ enabled: 1, api_key_last4: 'abcd' });

    const migrated = runSqlMigrations(db, MIGRATIONS_DIR);
    // 001/002 幂等可重复执行，003 回填/索引可重复执行；旧库此前无版本记录，因此三个文件被记录一次
    expect(migrated.applied).toEqual(['001_init.sql', '002_user_ai_settings.sql', '003_category_system_key_and_ai_toggle.sql']);
    expect(runSqlMigrations(db, MIGRATIONS_DIR).applied).toEqual([]);
    expect(listAppliedMigrations(db)).toHaveLength(3);
  });
});
