import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, listBackups, restoreBackup, verifyBackupFile } from '@/lib/backup';
import { closeAllDbs, openDb } from '@/lib/db';

const tempDirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  closeAllDbs();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('SQLite 备份、保留与恢复', () => {
  it('VACUUM INTO 备份包含已提交数据且通过完整性校验', () => {
    const dir = tempDir('lightledger-bak-');
    const db = openDb(path.join(dir, 'app.sqlite'));
    db.prepare("INSERT INTO users (email, password_hash, nickname) VALUES ('backup@example.com', 'h', '备份用户')").run();

    const outDir = path.join(dir, 'backups');
    const res = createBackup(db, outDir, 7, new Date('2026-12-20T15:30:45.123Z'));
    expect(res.name).toBe('light-ledger-20261220-153045.sqlite');
    expect(res.bytes).toBeGreaterThan(0);
    expect(fs.existsSync(res.file)).toBe(true);
    expect(verifyBackupFile(res.file)).toEqual({ ok: true, detail: 'ok' });

    const check = new DatabaseSync(res.file);
    const row = check.prepare("SELECT email, nickname FROM users WHERE email = 'backup@example.com'").get() as {
      email: string;
      nickname: string;
    };
    check.close();
    expect(row).toEqual({ email: 'backup@example.com', nickname: '备份用户' });
  });

  it('同一秒内重复备份自动追加序号；超过保留份数时清理最旧文件', () => {
    const dir = tempDir('lightledger-bak-');
    const db = openDb(path.join(dir, 'app.sqlite'));
    const outDir = path.join(dir, 'backups');

    const first = createBackup(db, outDir, 2, new Date('2026-12-20T15:30:45.000Z'));
    const second = createBackup(db, outDir, 2, new Date('2026-12-20T15:30:45.000Z'));
    expect(second.name).toBe('light-ledger-20261220-153045-1.sqlite');

    const third = createBackup(db, outDir, 2, new Date('2026-12-20T16:00:00.000Z'));
    expect(third.pruned).toEqual([first.name]);
    const remaining = listBackups(outDir).map((file) => path.basename(file));
    expect(remaining).toHaveLength(2);
    expect(remaining).not.toContain(first.name);
    expect(remaining).toContain(second.name);
    expect(remaining).toContain(third.name);
  });

  it('恢复：覆盖目标库、清理 -wal/-shm，恢复后数据可读；损坏文件拒绝恢复', () => {
    const dir = tempDir('lightledger-bak-');
    const dbPath = path.join(dir, 'app.sqlite');
    const db = openDb(dbPath);
    db.prepare("INSERT INTO users (email, password_hash, nickname) VALUES ('keep@example.com', 'h', '要保留')").run();
    const backup = createBackup(db, path.join(dir, 'backups'), 3, new Date('2026-12-20T15:30:45.000Z'));
    db.prepare("DELETE FROM users WHERE email = 'keep@example.com'").run();
    closeAllDbs();

    // 先放一个旧 WAL 文件，恢复时应被清理
    fs.writeFileSync(`${dbPath}-wal`, 'stale-wal');
    fs.writeFileSync(`${dbPath}-shm`, 'stale-shm');
    const restored = restoreBackup(backup.file, dbPath);
    expect(restored.bytes).toBeGreaterThan(0);
    expect(fs.existsSync(`${dbPath}-wal`)).toBe(false);
    expect(fs.existsSync(`${dbPath}-shm`)).toBe(false);

    const reopened = openDb(dbPath);
    const row = reopened.prepare("SELECT nickname FROM users WHERE email = 'keep@example.com'").get() as
      | { nickname: string }
      | undefined;
    expect(row?.nickname).toBe('要保留');

    const badFile = path.join(dir, 'bad.sqlite');
    fs.writeFileSync(badFile, 'not a sqlite database');
    expect(verifyBackupFile(badFile).ok).toBe(false);
    expect(() => restoreBackup(badFile, dbPath)).toThrow(/备份文件不可用/);
  });
});
