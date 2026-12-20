/**
 * SQLite 一致性备份：VACUUM INTO + 完整性校验 + 按份数保留。
 * 用法：npm run backup
 * 环境变量：BACKUP_DIR（默认 ./backups，容器内 /app/backups）、BACKUP_KEEP（默认 7）
 */
import path from "node:path";
import { createBackup } from "../src/lib/backup";
import { closeAllDbs, openDb, resolveDbPath } from "../src/lib/db";

const outDir = path.resolve(process.env.BACKUP_DIR ?? "./backups");
const keep = Number(process.env.BACKUP_KEEP ?? 7);

const db = openDb();
try {
  const result = createBackup(db, outDir, keep);
  console.log(
    `[backup] 已完成：${resolveDbPath()} -> ${result.file}（${result.bytes} 字节，已校验 integrity_check=ok）`,
  );
  if (result.pruned.length > 0) {
    console.log(`[backup] 清理超过保留份数（${keep}）的旧备份：${result.pruned.join(", ")}`);
  }
} finally {
  closeAllDbs();
}
