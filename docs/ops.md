# 运维手册（日志、监控、故障恢复与回滚）

> 适用环境：国内轻量云服务器（Ubuntu 22.04/24.04）+ Docker Compose，单容器运行，数据目录 `./data` 持久化。

## 1. 运行形态

| 项 | 位置 / 值 |
|---|---|
| 应用目录 | `/opt/light-ledger`（服务器） |
| 容器名 | `light-ledger`（`docker compose`，restart: unless-stopped） |
| 对外端口 | `3000`（云控制台防火墙放行 TCP 3000；无域名，地址 `http://<公网IP>:3000`） |
| 数据文件 | `./data/app.sqlite`（容器内 `/app/data/app.sqlite`，SQLite WAL 模式） |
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
- **不记录**：密码、Cookie、会话 token、`LLM_API_KEY`、用户输入原文；`ai_calls` 表只存 `user_id / ok / fallback_reason / latency_ms / created_at`。

## 3. 健康检查与监控

| 接口 | 用途 | 响应 |
|---|---|---|
| `GET /health` | 存活 + 数据库真实查询（`SELECT 1`） | 正常 `200 {"status":"ok","db":"ok","time":"..."}`；数据库异常 `503 {"status":"error","db":"fail","time":"..."}`（`Cache-Control: no-store`） |
| `GET /api/status` | 版本与运行时长（只读，不含环境变量） | `200 {"status":"ok","version":"1.0.0","uptimeSeconds":N}` |

- Docker 自带 `HEALTHCHECK` 每 30 秒访问 `/health`（`docker ps` 可看 `healthy`）。
- **可用性监控**：`.github/workflows/uptime.yml` 每 15 分钟 curl `vars.HEALTH_URL`（仓库 Settings → Secrets and variables → Actions → Variables → New repository variable，值如 `http://<公网IP>:3000/health`）；失败时该 workflow 变红并发送 GitHub 通知。未配置变量时自动跳过（warning，不误报）。
- 可选：UptimeRobot / 阿里云拨测 对同一 URL 做 1–5 分钟探活，作为双保险。
- 首次部署后可在服务器手工确认：
  ```bash
  curl -i http://127.0.0.1:3000/health
  curl -i http://<公网IP>:3000/health
  ```

## 4. 故障演练记录（真实执行）

**演练时间**：2026-12-20 14:00（本地生产构建，模拟数据库不可用）  
**演练方法**：将 `DATABASE_PATH` 指向一个目录（无法作为 SQLite 文件打开），启动 `next start` 在 3100 端口，请求 `/health`；随后恢复为正常路径并重新请求。  
**实际结果**：

```
$ curl -s -i http://127.0.0.1:3100/health
HTTP/1.1 503 Service Unavailable
...
{"status":"error","db":"fail","time":"2026-12-20T06:00:56.949Z"}

（正常实例）$ curl -s http://127.0.0.1:3000/health
{"status":"ok","db":"ok","time":"2026-12-20T06:00:52.472Z"}
```

**结论**：数据库不可用时 `/health` 在 1 秒内返回 503，且不泄露文件路径；恢复后立即回到 200。服务端日志同时记录了数据库初始化错误。

## 5. 故障恢复与回滚

| 场景 | 处理步骤 |
|---|---|
| 新版本部署后 `/health` 60 秒内不就绪 | `deploy.sh` 自动切回 `previous_tag` 并再次验证健康检查，Actions 运行标红；无需人工介入 |
| 部署成功但发现功能异常，需要回滚到上一版本 | GitHub Actions → `Rollback` → Run workflow（`tag=previous`）；或服务器上 `bash scripts/server/rollback.sh previous` |
| 回滚到指定历史版本 | Actions → `Rollback`，`tag` 填 40 位提交 SHA（需该版本镜像仍在本机，默认保留当前与上一版） |
| 改配置 / 密码 / Key 后不生效 | `ssh` 登录服务器 → `vim /opt/light-ledger/.env` → `cd /opt/light-ledger && docker compose up -d`（配置变更无需回滚镜像） |
| 容器挂了 / 进程异常退出 | `docker compose ps`；`docker compose restart app`；`docker compose logs --tail=100 app` 定位；必要时 `docker compose up -d --force-recreate` |
| 数据库损坏或误删 | `docker compose stop app` → 用最近备份覆盖 `data/app.sqlite`（同时删除 `-wal` / `-shm`）→ `docker compose up -d` → 验证登录与数据 |
| 磁盘写满 | `docker system df`；清理旧镜像/日志：`docker image prune -f`（`deploy.sh` 已自动清理旧标签镜像） |

### 数据备份（建议设置每日 cron）

```bash
cd /opt/light-ledger
# 先做 WAL checkpoint，再复制备份文件
docker compose exec -T app node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('/app/data/app.sqlite');d.exec('PRAGMA wal_checkpoint(TRUNCATE)');d.close()"
cp data/app.sqlite "data/backup-$(date +%F-%H%M).sqlite"
ls -lh data/backup-*.sqlite | tail -5
```

恢复：`docker compose stop app && cp data/backup-YYYY-MM-DD-HHMM.sqlite data/app.sqlite && rm -f data/app.sqlite-wal data/app.sqlite-shm && docker compose up -d`。

## 6. 密钥与轮换

- `SESSION_SECRET`：服务器 `.env` 随机生成（`openssl rand -hex 32`）；轮换后现有登录会话全部失效（用户需重新登录）。
- `LLM_API_KEY`：只写在服务器 `.env`（建议同时在 DeepSeek 控制台生成新 Key 并吊销旧 Key）。修改后执行 `docker compose up -d` 生效；`LLM_MOCK=1` 时不调用外网。
- GitHub Secrets（`SSH_HOST / SSH_USER / SSH_PRIVATE_KEY` 等）只用于 Actions SSH 部署，不参与应用运行时；SSH 部署密钥放在 `~/.ssh/light_ledger_deploy`，**不进入仓库**。
- 轮换/泄露处置：更换 Key → 更新服务器 `.env`（或本地 `.env`）→ 重启容器 → 在 DeepSeek 控制台吊销旧 Key；检查 `git log -p` 确认未入库。
