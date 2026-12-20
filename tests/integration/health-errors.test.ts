import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeAllDbs } from '@/lib/db';
import { getHealth } from '@/lib/health';

let tmpDir: string;
let originalDbPath: string | undefined;

beforeEach(() => {
  originalDbPath = process.env.DATABASE_PATH;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightledger-'));
  process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
  closeAllDbs();
});

afterEach(() => {
  closeAllDbs();
  if (originalDbPath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalDbPath;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('GET /health', () => {
  it('返回 200，且 db 字段来自真实查询', () => {
    const res = getHealth();
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('ok');
    expect(Number.isNaN(Date.parse(res.body.time))).toBe(false);
    // 真实数据库文件已创建
    expect(fs.existsSync(path.join(tmpDir, 'test.sqlite'))).toBe(true);
  });

  it('数据库不可用时返回 503 且不泄露内部错误', () => {
    closeAllDbs();
    process.env.DATABASE_PATH = tmpDir; // 目录不能作为 SQLite 文件打开
    const res = getHealth();
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
    expect(res.body.db).toBe('fail');
    expect(JSON.stringify(res.body)).not.toContain(tmpDir);
  });
});
