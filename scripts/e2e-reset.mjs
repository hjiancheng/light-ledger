/** E2E 测试前重置独立数据库（只删除 e2e.sqlite，不影响本地开发库） */
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.env.DATABASE_PATH ?? './data/e2e.sqlite');
for (const suffix of ['', '-wal', '-shm']) {
  fs.rmSync(`${dbPath}${suffix}`, { force: true });
}
console.log(`[e2e] 已重置测试数据库：${dbPath}`);
