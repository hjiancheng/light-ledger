/**
 * 幂等数据库迁移：先由 openDb() 完成结构升级，再按顺序执行 migrations/*.sql 并写入 schema_migrations 版本表。
 * 用法：npm run migrate（容器内 docker compose exec app npm run migrate）
 */
import fs from "node:fs";
import path from "node:path";
import { closeAllDbs, openDb, resolveDbPath } from "../src/lib/db";
import { listAppliedMigrations, runSqlMigrations } from "../src/lib/migrate";

function main(): void {
  const db = openDb();
  const migrationsDir = path.resolve(process.cwd(), "migrations");
  const result = runSqlMigrations(db, migrationsDir);
  const appliedAll = listAppliedMigrations(db);

  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as Array<{ name: string }>;

  console.log(
    `[migrate] 数据库已就绪：${resolveDbPath()}（本次应用 ${result.applied.length} 个，跳过 ${result.skipped.length} 个已记录迁移；共记录 ${appliedAll.length} 个版本，${tables.length} 张表）`,
  );
  if (!fs.existsSync(migrationsDir)) {
    console.warn(`[migrate] 未找到 migrations 目录：${migrationsDir}`);
  }
  closeAllDbs();
}

main();
