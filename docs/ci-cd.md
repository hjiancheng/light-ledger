# CI/CD 流水线说明

> 平台：GitHub Actions；仓库：<https://github.com/hjiancheng/light-ledger>；默认分支：`main`。

## 1. 工作流一览

| 工作流 | 文件 | 触发条件 | 作用 |
|---|---|---|---|
| `CI` | `.github/workflows/ci.yml` | 任意分支 `push`、`pull_request` | job `quality`：`npm ci` → `lint` → `typecheck` → `test` → `build`；job `e2e`：安装 Chromium → `npm run test:e2e`（默认 Playwright 冒烟 + 三宽度截图回归）→ `npx playwright test -c playwright.llm.config.ts`（真实大模型模式，本地 OpenAI 兼容桩）；main 分支 push 且 `quality` 与 `e2e` 都通过后，job `deploy` 通过 SSH 部署到服务器 |
| `Rollback` | `.github/workflows/rollback.yml` | `workflow_dispatch`（手动） | 回滚到 `previous` 或指定 40 位提交 SHA 对应的镜像 |
| `Uptime check` | `.github/workflows/uptime.yml` | 每 15 分钟计划 + 手动 | 定时请求线上 `/health`；失败标红，并在配置 `ALERT_WEBHOOK_URL` 时发送企业微信 / 飞书 / 钉钉 / 通用 Webhook 告警 |

## 2. CI 步骤与门禁

- `quality`：Node 22、npm 缓存；环境变量 `SESSION_SECRET`（仅 CI 测试用假值）、`DATABASE_PATH=./data/ci.sqlite`、`LLM_MOCK=1`；`concurrency` 在 PR 上取消旧运行。
- `e2e`：`needs: quality`；默认配置使用独立数据库 `DATABASE_PATH=./data/e2e.sqlite`、独立端口 `3100`；步骤：`npm ci` → `npx playwright install --with-deps chromium` → `npm run test:e2e`（内部先 `next build` 再启动 `next start -p 3100`）→ `npx playwright test -c playwright.llm.config.ts`（`LLM_MOCK=0` + `LLM_BASE_URL=http://127.0.0.1:9392` 指向 `scripts/e2e-llm-stub.mjs` 本地桩，独立端口 `3101` + `data/e2e-llm.sqlite`）；失败时上传 `test-results/` 与 `test-results-llm/`（含 trace / 失败截图）供排查。3 条功能冒烟覆盖：白底主题与旧提示移除 + Tab 焦点、AI 快记建议新分类并保存、设置页保存 Key → 暂停 → 开启 → 清除；另有 1 条 375/768/1280 响应式无横向滚动 + 截图回归。
- `deploy`：
  - `needs: [quality, e2e]` —— **quality 或 e2e 任一失败，deploy 不会执行，即"失败阻止发布"**；
  - `if: github.event_name == 'push' && github.ref == 'refs/heads/main'` —— 只有 main 分支 push 触发，PR 分支不会部署；
  - 并发组 `deploy-production`，`cancel-in-progress: false`，避免部署中断；
  - 步骤：`Check deploy secrets`（未配置 Secrets 时 warning 并跳过后续步骤，避免未部署阶段误报红）→ `Deploy over SSH`。
- PR 触发时运行 `quality` 与 `e2e`，用于评审前验证。

## 3. 部署流程（服务器端）

`.github/workflows/ci.yml` 的 `deploy` 任务 SSH 到服务器执行 `scripts/server/deploy.sh <sha>`：

1. `git fetch` + `git reset --hard <sha>`；
2. `docker build -t light-ledger:<sha> .`；
3. `IMAGE_TAG=light-ledger:<sha> docker compose up -d --no-build`；
4. 轮询 `http://127.0.0.1:${APP_PORT}/health`（默认 60 秒）直到 `status:"ok"`；
5. 健康检查失败 → 若 `previous_tag` 镜像存在，自动切回上一版本并再次校验，任务以非零退出（失败记录）；
6. 成功后幂等执行 `npm run seed`（演示账号与示例数据），写入 `current_tag`，旧镜像清理（保留当前与上一版）。

## 4. Secrets 与 Variables（仓库 Settings → Secrets and variables → Actions）

| 名称 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `SSH_HOST` | Secret | 是 | 服务器公网 IP |
| `SSH_USER` | Secret | 是 | SSH 登录用户（阿里云轻量 Ubuntu 为 `root`；腾讯云轻量一般为 `ubuntu`） |
| `SSH_PRIVATE_KEY` | Secret | 是 | 部署私钥全文（`~/.ssh/light_ledger_deploy` 内容，含 BEGIN/END 行） |
| `SSH_PORT` | Secret | 否 | 默认 `22` |
| `APP_DIR` | Secret | 否 | 默认 `/opt/light-ledger` |
| `APP_PORT` | Secret | 否 | 默认 `3000` |
| `HEALTH_URL` | Variable | 建议 | `http://<公网IP>:3000/health`，供 `uptime.yml` 定时探活 |
| `ALERT_WEBHOOK_URL` | Secret | 可选 | 探活失败告警 Webhook（企业微信 / 飞书 / 钉钉机器人或自建接收地址）；不配置则跳过告警 |
| `ALERT_WEBHOOK_TYPE` | Variable | 可选 | `wecom`（默认）/ `feishu` / `dingtalk` / `generic` |

> 完整的租服务器、初始化（`scripts/server/init.sh`）、添加公钥、Secrets 配置逐步操作见 [deploy.md](./deploy.md)。

## 5. 分支保护（失败无法合入 main）

GitHub 仓库 → Settings → Branches → Add branch protection rule：

1. Branch name pattern：`main`；
2. 勾选 **Require a pull request before merging**；
3. 勾选 **Require status checks to pass before merging** → 搜索并勾选 `Lint, typecheck, test, build` 与 `E2E smoke (Playwright)`；
4. 勾选 **Require branches to be up to date before merging**（可选）；
5. 保存。

配置后：失败的 PR 无法合并到 main；main 只能通过已通过检查的 PR 更新；而 main 的 push 只有在 `quality` 与 `e2e` 都通过后才会进入 `deploy`。

## 6. 回滚

- **自动回滚**：部署后 `/health` 检查失败时 `deploy.sh` 自动切回 `previous_tag`，Actions 运行最终为失败状态（保留日志与失败步骤）。
- **手动回滚**：Actions → `Rollback` → Run workflow → `tag` 填 `previous`（上一版本）或 40 位提交 SHA → 服务器 `rollback.sh` 校验镜像存在 → 切换 → 验证 `/health` → 更新 `current_tag` / `previous_tag`。
- 服务器本机也可直接执行：`cd /opt/light-ledger && bash scripts/server/rollback.sh previous`。

## 7. 证据归档

- 7 张报告截图与时间线记录在 [evidence/records.md](./evidence/records.md)。
- 375 / 768 / 1280 三宽度响应式截图归档在 [evidence/responsive/](./evidence/responsive/)（由 `tests/e2e/responsive.spec.ts` 生成，共 18 张：登录 + 5 个页面 × 3 宽度）。
- 本地/CI 运行 E2E 的测试结果目录 `test-results/`、`test-results-llm/`、报告 `playwright-report/` 已 gitignore。
- 真实大模型模式 E2E 覆盖：首屏「大模型识别 · 服务器默认」徽标、模型编造过期日期（2025-06-11）被归一化为今天后「识别并保存」在当月账单可见、模型返回「其他 + 新分类」一键自动建类入账、收入入账、模型返回 `paymentChannel=alipay` 后保存并显示支付方式徽标 / 筛选 / 统计分布。
- 截图对应关系：图 7-1 成功运行（`fig7-1-ci-success.png`）、图 7-2 失败被阻断（`fig7-2-ci-failed.png`）、图 7-3 修复或回滚后恢复（`fig7-3-recovered.png`）。
- CI 运行页面：<https://github.com/hjiancheng/light-ledger/actions>。
