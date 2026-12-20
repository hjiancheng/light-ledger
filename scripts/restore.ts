/**
 * 从备份恢复数据库（覆盖目标文件并清理 -wal/-shm）。
 * 用法：npm run restore -- <备份文件路径> [目标数据库路径，默认 DATABASE_PATH]
 * 注意：恢复前请先停止应用（容器：docker compose stop app；本机：停止 npm run start），恢复后再启动并访问 /health 验证。
 */
import fs from "node:fs";
import path from "node:path";
import { restoreBackup } from "../src/lib/backup";
import { resolveDbPath } from "../src/lib/db";

const [backupArg, targetArg] = process.argv.slice(2);
if (!backupArg) {
  console.error("用法：npm run restore -- <备份文件路径> [目标数据库路径]");
  process.exit(1);
}
const source = path.resolve(backupArg);
if (!fs.existsSync(source)) {
  console.error(`[restore] 备份文件不存在：${source}`);
  process.exit(1);
}

const target = resolveDbPath(targetArg);
try {
  const result = restoreBackup(source, target);
  console.log(`[restore] 已从 ${result.source} 恢复数据库到 ${result.target}（${result.bytes} 字节）`);
  console.log("[restore] 请重新启动应用并访问 /health 验证；容器环境请先执行 docker compose stop app 再恢复。");
} catch (error) {
  console.error(`[restore] 恢复失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
