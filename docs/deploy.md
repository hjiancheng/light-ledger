# 部署手册（最小上线链路）

> 路线 A：**国内轻量云服务器 + Docker + GitHub Actions SSH 部署**。
> 目标：push 到 `main` → CI 通过 → 自动 SSH 部署 → 线上 `/health` 返回 `ok` → 失败可回滚。

## 0. 链路一览

```
本地 git push main
   └─ GitHub Actions「CI」
        ├─ quality：npm ci → lint → typecheck → test → build
        └─ deploy（needs: quality，仅 main push，quality 失败则不执行）
             └─ SSH 到服务器执行 scripts/server/deploy.sh <commit-sha>
                  ├─ git fetch/reset 到该提交
                  ├─ docker build -t light-ledger:<sha> .
                  ├─ docker compose up -d（数据卷 ./data 持久化）
                  ├─ 轮询 http://127.0.0.1:3000/health（最多 60s）
                  │    └─ 失败 → 自动切回 previous_tag 并再次验证
                  ├─ npm run seed（幂等：演示账号 + 示例数据）
                  └─ 写入 current_tag / previous_tag
手动回滚：Actions →「Rollback」→ Run workflow（tag 填 previous 或 40 位提交 SHA）
```

相关文件：

| 文件 | 作用 |
|---|---|
| `.github/workflows/ci.yml` | CI（lint/typecheck/test/build）+ main 自动部署（SSH） |
| `.github/workflows/rollback.yml` | 手动回滚（workflow_dispatch） |
| `scripts/server/init.sh` | 服务器首次初始化（Docker、镜像加速、Swap、仓库、`.env`） |
| `scripts/server/deploy.sh` | 服务器端部署 + 健康检查 + 失败自动回滚 |
| `scripts/server/rollback.sh` | 服务器端回滚脚本 |
| `scripts/migrate.ts` / `scripts/seed.ts` | 幂等迁移 / 演示数据 |
| `Dockerfile` / `docker-compose.yml` | 镜像构建（非 root、HEALTHCHECK）与持久化数据卷 |

> 不使用域名：线上地址为 `http://<公网IP>:3000`；80/443 需备案，本链路不依赖它们。

## 1. 租一台服务器

**腾讯云或阿里云均可**，都用「轻量应用服务器」（Simple Application Server）。**阿里云**步骤如下：

1. 阿里云控制台 → 搜索「轻量应用服务器」→ 创建服务器。
2. **地域**：选国内离你近的地域（如华东1-杭州、华北2-北京、华南1-深圳）。
3. **镜像**：系统镜像 → **Ubuntu 22.04 LTS**（24.04 也可）；不要选宝塔/WordPress 等应用镜像。
4. **套餐（最小推荐）**：**2 核 2G、带宽 3M 及以上、系统盘 40GB 及以上**（`init.sh` 会自动加 2G Swap）。不要选 1 核 1G/1 核 2G：Docker 构建 Next.js 镜像会又慢又容易 OOM；预算多 10–20 元/月可上 2 核 4G 更稳。
5. **登录方式**：创建时设置 `root` 密码（阿里云轻量 Ubuntu 默认登录用户是 **`root`**），之后用 WebShell 登录再加公钥。SSH 密钥也可，但本手册统一用「本机生成的 `light_ledger_deploy` 密钥对」。
6. **时长**：先买 1 个月（或新用户/学生活动月付）跑通链路；注意关闭自动续费，续费价通常更贵。
7. 创建完成后在实例详情页记下 **公网 IP**。
8. **防火墙**：轻量应用服务器 → 点击实例 → 防火墙 → 添加规则：协议 `TCP`、端口 `3000`、来源 `0.0.0.0/0`、策略允许（22 默认已放行；这就是我们不用 80/443 的原因，3000 端口不需要备案）。

> 腾讯云：轻量应用服务器 → 创建实例，Ubuntu 22.04，2 核 2G/3M 起，默认登录用户是 `ubuntu`；防火墙加 TCP 3000。
> 华为云/其他云同理；ECS/CVM 也可以，但要在「安全组」放行 TCP 3000，步骤略多。
> `init.sh` 会按云厂商自动选择 Docker CE 安装源（阿里云用 `mirrors.aliyun.com`，腾讯云用 `mirrors.cloud.tencent.com`），并写入可用镜像加速；拉取失败见第 8 节。

## 2. 添加部署公钥到服务器

本机已生成专用密钥（不进入仓库）：

- 私钥：`C:\Users\hjc\.ssh\light_ledger_deploy`（只粘贴到 GitHub Secrets，勿发给他人）
- 公钥：`C:\Users\hjc\.ssh\light_ledger_deploy.pub`

在云控制台用「登录」（WebShell / OrcaTerm）进入服务器，执行：

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
echo 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOeOxI5mmFrUvu01u41FBAAw6JtYNC2cFK81mkhVwXMs github-actions-light-ledger' >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

在本机 Git Bash 验证（把 `IP` 换成公网 IP；腾讯云/普通 sudo 用户是 `ubuntu@IP`，**阿里云轻量是 `root@IP`**）：

```bash
chmod 600 ~/.ssh/light_ledger_deploy
ssh -i ~/.ssh/light_ledger_deploy root@IP "whoami && lsb_release -ds"
```

输出 `root` 与 Ubuntu 版本号即成功（腾讯云则应为 `ubuntu`）。

## 3. 初始化服务器（只需一次）

在本机 `qingji/` 目录执行（`IP` 换成公网 IP）：

```bash
# 阿里云轻量（root 登录）
scp -i ~/.ssh/light_ledger_deploy scripts/server/init.sh root@IP:/tmp/init.sh
ssh -i ~/.ssh/light_ledger_deploy root@IP "env PUBLIC_IP=IP bash /tmp/init.sh"

# 腾讯云轻量（ubuntu 登录 + sudo）
# scp -i ~/.ssh/light_ledger_deploy scripts/server/init.sh ubuntu@IP:/tmp/init.sh
# ssh -i ~/.ssh/light_ledger_deploy ubuntu@IP "sudo env PUBLIC_IP=IP bash /tmp/init.sh"
```

脚本会：安装 Docker 与 Compose 插件 → 配置镜像加速与日志轮转 → 低内存自动加 2G Swap → 克隆仓库到 `/opt/light-ledger` → 生成随机 `SESSION_SECRET` 的 `.env` → 把当前登录用户加入 docker 组 → 放行本机 ufw（如有）。看到 `================ 初始化完成 ================` 即可。脚本会自动识别部署用户（`root` 或 `ubuntu`），一般不用手动设置 `DEPLOY_USER`。

> 若服务器访问 GitHub 失败：在服务器上手动 `git clone https://github.com/hjiancheng/light-ledger.git /opt/light-ledger`（或配置代理/加速）后重跑脚本。
> 若脚本检测不到你的登录用户，可显式指定：`env DEPLOY_USER=root PUBLIC_IP=IP bash /tmp/init.sh`。

## 4. 配置 GitHub Secrets

仓库 GitHub 页面 → **Settings → Secrets and variables → Actions → New repository secret**，逐个添加：

| Name | 必填 | 值 |
|---|---|---|
| `SSH_HOST` | 是 | 服务器公网 IP |
| `SSH_USER` | 是 | **阿里云轻量为 `root`**；腾讯云轻量一般为 `ubuntu`（与公钥所在用户一致） |
| `SSH_PRIVATE_KEY` | 是 | 本机 `C:\Users\hjc\.ssh\light_ledger_deploy` 的**全部内容**（含 `-----BEGIN OPENSSH PRIVATE KEY-----` 和 `-----END...` 两行） |
| `SSH_PORT` | 否 | SSH 端口，默认 `22` |
| `APP_DIR` | 否 | 服务器部署目录，默认 `/opt/light-ledger` |
| `APP_PORT` | 否 | 对外端口，默认 `3000`；若改动需与服务器 `.env` 中 `APP_PORT` 一致 |

获取私钥内容（本机 Git Bash，复制输出后粘贴到 Secret 值里，切勿提交到仓库）：

```bash
cat ~/.ssh/light_ledger_deploy
```

> 以后如接入大模型：`LLM_API_KEY` 只写在服务器 `/opt/light-ledger/.env`（并把 `LLM_MOCK=0`），不要放进 GitHub Secrets 以外的任何仓库文件。

> 可选环境变量（写入 `/opt/light-ledger/.env` 后 `docker compose up -d` 生效）：
> - `AI_CUSTOM_API_HOSTS=api.example.com`：允许「自定义（OpenAI 兼容）」服务域名；不配置则正式环境仅可使用预设服务商（DeepSeek / 通义千问 / 智谱 GLM / Kimi）。
> - `BACKUP_DIR=/app/backups`、`BACKUP_KEEP=7`：备份目录与保留份数（compose 已将宿主机 `./backups` 挂载到 `/app/backups`）。
> - 用户也可登录后在「设置」页填写自己的大模型 Key（加密入库、仅显示末 4 位），并随时暂停 / 开启大模型调用。
> - `APP_URL=http://<公网IP>:3000`（经域名 / 反向代理访问时改为公开地址，如 `https://your.domain`；用于 Cookie Secure 与 CSRF 来源校验）；如有多域名前端可另配 `TRUSTED_ORIGINS=https://a.example.com,https://b.example.com`。直连 IP:3000 时 Host 与 Origin 一致，可不改。
>
> 上线后建议：配置 `HEALTH_URL` 与可选的 `ALERT_WEBHOOK_URL` / `ALERT_WEBHOOK_TYPE`（探活失败告警），并在服务器 crontab 添加每日备份（命令见 [ops.md](./ops.md) 第 5 节）。

## 5. 触发首次部署

本机在 `qingji/` 提交并 push 到 `main`（或直接在 GitHub 上重新运行 CI）：

```bash
git push origin main
```

打开 GitHub 仓库 → **Actions → CI**：应依次看到 `quality` 绿色通过 → `Deploy to server (SSH)` 执行成功。部署完成后验证：

```bash
curl -i http://IP:3000/health
# 期望：HTTP/1.1 200，{"status":"ok","db":"ok","time":"..."}
```

浏览器打开 `http://IP:3000/` 首页正常；演示账号：`demo@qingji.app` / `Demo12345`（`seed.ts` 幂等创建，含 5 笔当月示例收支与 1500 元总预算）。

## 6. 回滚

- **自动回滚**：`deploy.sh` 在新版本 60 秒内 `/health` 不返回 `status=ok` 时，自动切回 `previous_tag`，工作流最终标红，日志会打印「已自动回滚」。
- **手动回滚**：GitHub → Actions → **Rollback** → Run workflow → `tag` 填 `previous`（上一版本）或某个 40 位提交 SHA（对应镜像 `light-ledger:<SHA>`）→ Run。

## 7. 服务器常用命令

```bash
cd /opt/light-ledger
cat current_tag previous_tag              # 当前 / 上一版本镜像
docker ps                                 # 容器状态（应看到 light-ledger 且 healthy）
docker compose logs --tail=100 app        # 应用日志
docker compose exec app npm run migrate   # 手动迁移（幂等）
docker compose exec app npm run seed      # 手动补种子数据（幂等）
curl -s http://127.0.0.1:3000/health      # 本机健康检查
```

## 8. 常见问题排查

| 现象 | 排查与处理 |
|---|---|
| 浏览器 `http://IP:3000` 超时 | 云控制台防火墙/安全组是否放行 TCP 3000；`docker ps` 看端口映射；服务器本机 `curl 127.0.0.1:3000/health` 是否通 |
| Actions 报缺少 Secret | 按第 4 节补齐 `SSH_HOST` / `SSH_USER` / `SSH_PRIVATE_KEY` |
| SSH `Permission denied (publickey)` | 公钥是否加到 `SSH_USER` 的 `~/.ssh/authorized_keys`；私钥是否完整复制（首尾行不能少）；本机先用 `ssh -i ...` 验证 |
| `docker build` 拉取基础镜像超时 | 编辑 `/etc/docker/daemon.json` 的 `registry-mirrors`（可保留 `https://mirror.ccs.tencentyun.com`、`https://docker.m.daocloud.io` 或换用云厂商自己的加速地址）→ `sudo systemctl restart docker` |
| `git fetch` 失败 / 超时 | 服务器访问 GitHub 不通：重试，或给服务器配置代理/加速；确认仓库为 Public 或配置只读 deploy key |
| 构建时 OOM / 卡死 | 确认 `/swapfile` 已启用（`swapon --show`）；或临时升配到 2核4G |
| 服务器重启后数据丢失 | 数据在宿主机 `/opt/light-ledger/data`（挂载到容器 `/app/data`），确认该目录存在且未删除；`docker compose up -d` 后检查历史记录仍在 |
| 想改演示账号密码 | 在服务器 `.env` 增加 `SEED_DEMO_PASSWORD=...` 后重新 `npm run seed`（仅对新建用户生效）；或直接注册新账号 |

## 9. 安全约定

- `.env`、`data/`、私钥永远不进 Git；`.env.example` 不含真实值。
- 服务器 `.env` 权限 `600`，仅部署用户可读；`SESSION_SECRET` 由 `init.sh` 随机生成。
- 演示账号仅用于课程演示；后续可在服务器修改 `SEED_DEMO_PASSWORD` 或停用。
