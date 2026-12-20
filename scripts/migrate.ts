/**
 * 幂等数据库迁移：重复执行不会报错、不会丢数据。
 * 用法：npm run migrate（容器内 docker compose exec app npm run migrate）
 */
import fs from "node:fs";
import path from "node:path";
import { closeAllDbs, openDb, resolveDbPath } from "../src/lib/db";

function main(): void {
  const db = openDb();
  const migrationsDir = path.resolve(process.cwd(), "migrations");
  const applied: string[] = [];

  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      db.exec(sql);
      applied.push(file);
    }
  }

  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as Array<{ name: string }>;

  console.log(
    `[migrate] 数据库已就绪：${resolveDbPath()}（应用 ${applied.length} 个迁移文件，共 ${tables.length} 张表）`,
  );
  closeAllDbs();
}

main();
