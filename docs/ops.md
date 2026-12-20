# 运维手册（日志、监控、迁移、备份、故障恢复与回滚）

> 适用环境：国内轻量云服务器（Ubuntu 22.04/24.04）+ Docker Compose，单容器运行，数据目录 `./data`、备份目录 `./backups` 持久化。

## 1. 运行形态

| 项 | 位置 / 值 |
|---|---|
| 应用目录 | `/opt/light-ledger`（服务器） |
| 容器名 | `light-ledger`（`docker compose`，restart: unless-stopped） |
| 对外端口 | `3000`（云控制台防火墙放行 TCP 3000；无域名，地址 `http://<公网IP>:3000`） |
| 数据文件 | `./data/app.sqlite`（容器内 `/app/data/app.sqlite`，SQLite WAL 模式） |
| 备份目录 | `./backups`（容器内 `/app/backups`，compose 已挂载；默认保留最近 7 份） |
| 环境变量 | `/opt/light-ledger/.env`（权限 600，由 `init.sh` 生成，**不入库**） |
| 版本标签 | `/opt/light-ledger/current_tag`、`/opt/light-ledger/previous_tag`（供回滚使用） |

## 2. 日志

- 日志为 JSON 行（stdout/stderr），由 Docker `json-file` 驱动收集；`init.sh` 已在 `/etc/docker/daemon.json` 设置 `max-size=10m, max-file=3`，防止磁盘被写满。
- 查看：
  ```bash
  cd /opt/light-ledger
  docker compose logs -f --tail=100 app        # 实时跟随
  docker compose logs --tail=200 app | grep '"level":"error"'
  ```
- 字段：`ts`、`level`、`msg`；请求日志含 `reqId`、`method`、`path`、`status`、`uid`、`ms`；异常日志含 `error`（仅服务端）。
- **不记录**：密码、Cookie、会话 token、`LLM_API_KEY`、用户 API Key、用户输入原文；`ai_calls` 表只存 `user_id / ok / fallback_reason / latency_ms / created_at`。

## 3. 健康检查与监控告警

| 接口 | 用途 | 响应 |
|---|---|---|
| `GET /health` | 存活 + 数据库真实查询（`SELECT 1`） | 正常 `200 {"status":"ok","db":"ok","time":"..."}`；数据库异常 `503 {"status":"error","db":"fail","time":"..."}`（`Cache-Control: no-store`） |
| `GET /api/status` | 版本与运行时长（只读，不含环境变量） | `200 {"status":"ok","version":"1.0.0","uptimeSeconds":N}` |

- Docker 自带 `HEALTHCHECK` 每 30 秒访问 `/health`（`docker ps` 可看 `healthy`）。
- **可用性监控**：`.github/workflows/uptime.yml` 每 15 分钟 curl `vars.HEALTH_URL`（仓库 Settings → Secrets and variables → Actions → Variables，值如 `http://<公网IP>:3000/health`）；失败时该 workflow 变红并发送 GitHub 通知；未配置变量时自动跳过（warning，不误报）。
- **失败 Webhook 告警**（已实现，配置后生效）：在仓库配置
  - Secret `ALERT_WEBHOOK_URL`：企业微信 / 飞书 / 钉钉群机器人或自建接收地址；
  - Variable `ALERT_WEBHOOK_TYPE`：`wecom`（默认）/ `feishu` / `dingtalk` / `generic`。
  - 探活失败时 `Notify webhook on failure` 步骤会 POST 文本告警（含失败的 `/health` 地址与 Actions 运行链接）；未配置 URL 时输出 warning 跳过。企业微信/钉钉机器人若启用了关键词校验，请把关键词设为「轻记」。
- 可选：UptimeRobot / 阿里云拨测 对同一 URL 做 1–5 分钟探活，作为双保险。
- 首次部署后可在服务器手工确认：
  ```bash
  curl -i http://127.0.0.1:3000/health
  curl -i http://<公网IP>:3000/health
  ```

## 4. 演练记录（真实执行）

### 4.1 数据库不可用 / 恢复（2026-12-20 14:00）

**方法**：将 `DATABASE_PATH` 指向一个目录（无法作为 SQLite 文件打开），启动 `next start` 在 3100 端口请求 `/health`；随后恢复为正常路径并重新请求。

```
$ curl -s -i http://127.0.0.1:3100/health
HTTP/1.1 503 Service Unavailable
...
{"status":"error","db":"fail","time":"2026-12-20T06:00:56.949Z"}

（正常实例）$ curl -s http://127.0.0.1:3000/health
{"status":"ok","db":"ok","time":"2026-12-20T06:00:52.472Z"}
```

**结论**：数据库不可用时 `/health` 在 1 秒内返回 503，且不泄露文件路径；恢复后立即回到 200。

### 4.2 备份 → 模拟误删 → 恢复（2026-12-20 15:47，本地真实执行）

**方法**：在独立临时目录 `tmp-ops-drill/` 初始化数据库 → `npm run seed` 写入演示账号 → `npm run backup` 生成备份 → 删除 `users` 全部数据模拟误删 → `npm run restore -- <备份文件>` → 校验数据与完整性。

**实际结果**：

```
backup=tmp-ops-drill/backups/light-ledger-20261220-074757.sqlite
users before/after simulated loss: 1 0
[restore] 已从 ...\light-ledger-20261220-074757.sqlite 恢复数据库到 ...\tmp-ops-drill\app.sqlite（... 字节）
users after restore: 1
integrity: ok
```

**结论**：`VACUUM INTO` 快照包含已提交数据并通过 `PRAGMA integrity_check`；恢复覆盖目标文件并清理 `-wal/-shm` 后数据完整；损坏的备份文件会被 `verifyBackupFile` 拒绝（单元测试覆盖）。

### 4.3 迁移版本表（2026-12-20 15:47，本地真实执行）

```
$ npm run migrate
[migrate] 数据库已就绪：...\data\app.sqlite（本次应用 0 个，跳过 3 个已记录迁移；共记录 3 个版本，8 张表）
$ npm run migrate
[migrate] 数据库已就绪：...\data\app.sqlite（本次应用 0 个，跳过 3 个已记录迁移；共记录 3 个版本，8 张表）
```

`data/app.sqlite` 的 `schema_migrations` 记录 `001_init.sql`、`002_user_ai_settings.sql`、`003_category_system_key_and_ai_toggle.sql`；旧库（无 `system_key` / `enabled` 列）在测试中被验证可由 `openDb()` 自动补列并回填 `system_key`、`enabled=1`（`tests/unit/migrations.test.ts`）。

## 5. 故障恢复与回滚

| 场景 | 处理步骤 |
|---|---|
| 新版本部署后 `/health` 60 秒内不就绪 | `deploy.sh` 自动切回 `previous_tag` 并再次验证健康检查，Actions 运行标红；无需人工介入 |
| 部署成功但发现功能异常，需要回滚到上一版本 | GitHub Actions → `Rollback` → Run workflow（`tag=previous`）；或服务器上 `bash scripts/server/rollback.sh previous` |
| 回滚到指定历史版本 | Actions → `Rollback`，`tag` 填 40 位提交 SHA（需该版本镜像仍在本机，默认保留当前与上一版） |
| 改配置 / 密码 / 白名单后不生效 | `ssh` 登录服务器 → `vim /opt/light-ledger/.env` → `cd /opt/light-ledger && docker compose up -d`（配置变更无需回滚镜像） |
| 容器挂了 / 进程异常退出 | `docker compose ps`；`docker compose restart app`；`docker compose logs --tail=100 app` 定位；必要时 `docker compose up -d --force-recreate` |
| 数据库损坏或误删 | `docker compose stop app` → 执行下方恢复命令 → `docker compose up -d` → 验证 `/health`、登录与数据 |
| 磁盘写满 | `docker system df`；清理旧镜像/日志：`docker image prune -f`（`deploy.sh` 已自动清理旧标签镜像）；检查 `backups/` 保留份数（`BACKUP_KEEP`） |

### 数据备份与恢复（已脚本化）

```bash
# 备份：VACUUM INTO 一致性快照 + integrity_check 校验 + 自动清理超过保留份数的旧备份
cd /opt/light-ledger
docker compose exec -T app npm run backup          # 输出 /app/backups/light-ledger-YYYYMMDD-HHMMSS.sqlite（宿主机 ./backups）
ls -lh backups/ | tail -5

# 恢复：必须先前停止应用；脚本会校验备份、覆盖目标库并清理 -wal/-shm
docker compose stop app
docker compose run --rm --no-deps -T app npm run restore -- /app/backups/light-ledger-YYYYMMDD-HHMMSS.sqlite
docker compose up -d && curl -fsS http://127.0.0.1:3000/health
```

**定时备份（服务器 crontab 示例，每日 03:30）**：

```cron
30 3 * * * cd /opt/light-ledger && docker compose exec -T app npm run backup >> /var/log/light-ledger-backup.log 2>&1
```

> 本地/CI 可用环境变量覆盖：`BACKUP_DIR`（默认 `./backups`）、`BACKUP_KEEP`（默认 7）；对应实现见 `src/lib/backup.ts`、`scripts/backup.ts`、`scripts/restore.ts`。

## 6. 迁移与旧库升级

- `npm run migrate` 会先通过 `openDb()` 执行幂等结构升级（`src/lib/schema-upgrades.ts`：SQLite 无 `ADD COLUMN IF NOT EXISTS`，旧库补 `categories.system_key`、`user_ai_settings.enabled` 并回填默认分类标识），再按文件名顺序执行 `migrations/*.sql` 中**尚未记录**的文件，并写入 `schema_migrations(name, applied_at)`。
- 迁移文件要求幂等（`CREATE TABLE IF NOT EXISTS`、`CREATE INDEX IF NOT EXISTS`、条件 `UPDATE`）；重复执行 `npm run migrate` 只跳过已记录版本。
- 容器升级时 `deploy.sh` 在启动新镜像后执行 `npm run seed`（内部 `openDb()` 会触发结构升级）；如需显式跑迁移：`docker compose exec -T app npm run migrate`。

## 7. 密钥与轮换

- `SESSION_SECRET`：服务器 `.env` 随机生成（`openssl rand -hex 32`）；轮换后现有登录会话全部失效（用户需重新登录）。**同时注意**：用户自带 API Key 的加密密钥由 `SESSION_SECRET` 派生，轮换后已保存的用户 Key 会解密失败并按未配置回退（界面显示未配置），需要用户在「设置」页重新填写；如不想影响用户 Key，请勿随意轮换或在轮换前通知用户。
- `LLM_API_KEY`：只写在服务器 `.env`（建议同时在 DeepSeek 控制台生成新 Key 并吊销旧 Key）。修改后执行 `docker compose up -d` 生效；`LLM_MOCK=1` 时不调用外网。用户也可在「设置」页保存自己的 Key（加密入库、只回显末 4 位），并通过开关随时暂停/开启调用。
- `AI_CUSTOM_API_HOSTS`：自定义 OpenAI 兼容服务域名白名单（逗号分隔）。默认不配置时，正式环境只允许预设服务商（DeepSeek / 通义千问 / 智谱 GLM / Kimi）；如确实需要自建/第三方兼容服务，把域名加入该变量并重启容器。
- GitHub Secrets（`SSH_HOST / SSH_USER / SSH_PRIVATE_KEY / ALERT_WEBHOOK_URL` 等）只用于 Actions 或部署，不参与应用其他逻辑；SSH 部署密钥放在 `~/.ssh/light_ledger_deploy`，**不进入仓库**。
- 轮换/泄露处置：更换 Key → 更新服务器 `.env`（或本地 `.env`）→ 重启容器 → 在服务商控制台吊销旧 Key；检查 `git log -p` 确认未入库。

## 8. 已知限制与范围说明

- **进程内限流**：登录失败限流（5 次/分钟）与「测试连接」限流（5 次/10 分钟）为单实例内存滑动窗口，重启清零、多实例不共享；当前单容器部署适用，多实例需替换为 Redis 等共享存储。AI 解析 / 分析限流（`ai_calls` 表，20 次/小时/用户）持久化在 SQLite 中。
- **单实例 SQLite**：WAL 模式 + 单容器 + 持久卷；不支持多实例同时写同一文件。
- **账号范围**：暂未实现密码找回、邮箱验证、多因素认证。
- **密钥派生**：用户 Key 加密密钥绑定 `SESSION_SECRET`（见第 7 节）。
- **监控**：仅 GitHub Actions 定时探活 + Webhook 失败通知 + 结构化日志，未接入 Prometheus / 集中日志平台。
- **反向代理 / 预览网关**：若代理改写了 `Host`（如 WorkBuddy 预览链接），CSRF 校验依赖浏览器 `Sec-Fetch-Site: same-origin` 或服务端 `APP_URL` / `TRUSTED_ORIGINS` 信任来源；部署在自定义域名/反代后，请把 `APP_URL` 设为公网访问源，否则同源写请求（登录、记账等）会被判为 `CSRF_ORIGIN_MISMATCH`。WorkBuddy 预览发布时已通过启动命令传入 `APP_URL`。
- **E2E**：`npm run test:e2e` 使用独立数据库 `data/e2e.sqlite` 与端口 3100，不触碰开发库与线上库；三宽度截图仅在本地/CI 运行时更新到 `docs/evidence/responsive/`。
