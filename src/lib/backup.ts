import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from './db';

export interface BackupResult {
  file: string;
  name: string;
  bytes: number;
  createdAt: string;
  pruned: string[];
}

export interface RestoreResult {
  source: string;
  target: string;
  bytes: number;
}

function formatStamp(date: Date): string {
  const iso = date.toISOString(); // 2026-12-20T15:30:45.123Z
  return `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}`;
}

function backupFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => /^light-ledger-\d{8}-\d{6}(?:-\d+)?\.sqlite$/.test(name))
    .map((name) => path.join(dir, name));
}

/** 校验一个 SQLite 文件是否完整可读（PRAGMA integrity_check），不修改文件 */
export function verifyBackupFile(file: string): { ok: boolean; detail: string } {
  if (!fs.existsSync(file)) return { ok: false, detail: '文件不存在' };
  let checkDb: DatabaseSync | null = null;
  try {
    checkDb = new DatabaseSync(file);
    const row = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    const detail = row?.integrity_check ?? 'unknown';
    return { ok: detail === 'ok', detail };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  } finally {
    try {
      checkDb?.close();
    } catch {
      // ignore close errors
    }
  }
}

/**
 * 使用 SQLite `VACUUM INTO` 生成一致性快照（自动包含 WAL 中已提交数据），
 * 备份后做完整性校验，并按时间保留最近 keep 份。
 */
export function createBackup(db: Db, outDir: string, keep = 7, now = new Date()): BackupResult {
  fs.mkdirSync(outDir, { recursive: true });
  const base = `light-ledger-${formatStamp(now)}`;
  let name = `${base}.sqlite`;
  let index = 1;
  while (fs.existsSync(path.join(outDir, name))) {
    name = `${base}-${index}.sqlite`;
    index += 1;
  }
  const file = path.resolve(outDir, name);
  const escaped = file.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);

  const check = verifyBackupFile(file);
  if (!check.ok) {
    throw new Error(`备份完整性校验失败：${check.detail}`);
  }

  const keepCount = Number.isFinite(keep) && keep > 0 ? Math.floor(keep) : 7;
  const sorted = backupFiles(outDir).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const pruned: string[] = [];
  for (const stale of sorted.slice(keepCount)) {
    try {
      fs.rmSync(stale, { force: true });
      pruned.push(path.basename(stale));
    } catch {
      // 清理旧备份失败不影响本次备份结果
    }
  }

  return {
    file,
    name,
    bytes: fs.statSync(file).size,
    createdAt: now.toISOString(),
    pruned,
  };
}

/**
 * 用备份文件覆盖目标数据库并清理旧 WAL/SHM。
 * 调用前必须先停止应用进程（脚本会在文档中提示），恢复后启动并检查 /health。
 */
export function restoreBackup(backupFile: string, targetDbPath: string): RestoreResult {
  const source = path.resolve(backupFile);
  const target = path.resolve(targetDbPath);
  const check = verifyBackupFile(source);
  if (!check.ok) throw new Error(`备份文件不可用：${check.detail}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  for (const suffix of ['-wal', '-shm']) {
    fs.rmSync(`${target}${suffix}`, { force: true });
  }
  return { source, target, bytes: fs.statSync(target).size };
}

/** 按修改时间倒序列出备份文件 */
export function listBackups(outDir: string): string[] {
  return backupFiles(outDir).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
}
