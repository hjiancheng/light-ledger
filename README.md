# 轻记 LightLedger

> 为没有记账习惯的大学生提供「一句话记一笔、月底知道钱花哪了」的轻量生活费记账 Web 应用。

- 线上地址（WorkBuddy 托管发布，HTTPS；访问需带完整 `?sharecode=...` 分享链接）：<https://light-ledger-65417.app.workbuddy.host/?sharecode=AJ3JZZCWBQ>
- 健康检查：`/health` → `{"status":"ok","db":"ok","time":"..."}`（同样带上分享链接访问）
- Git 仓库：<https://github.com/hjiancheng/light-ledger>
- 演示账号：`demo@qingji.app` / `Demo12345`（`npm run seed` 幂等创建，含当月示例收支与 1500 元总预算）

## 状态

✅ 功能、测试、CI/CD 与公网发布已完成：21 个测试文件 135 项 + 默认 E2E 5 条 + 真实大模型模式 E2E 3 条；线上由 WorkBuddy 托管发布（HTTPS），`/health` 正常；GitHub Actions `ci.yml` 对每次 push / PR 执行 lint / typecheck / test / build / E2E，`deploy` 任务内置 SSH 自动部署与失败回滚，未配置部署 Secrets 时按守卫跳过并给出 warning。仓库内置 Ubuntu + Docker + SSH 部署方案，配置 Secrets 后可平滑切换到自有云服务器。

## 核心功能（3 核心 + 1 亮点）

1. **收支记录**：记一笔 / 编辑 / 删除；按月份、类型、分类、关键词筛选与分页；金额以整数「分」存储，最多两位小数。
2. **月度预算与提醒**：总预算与分类预算；正常（<80%）/ 预警（80%–100%）/ 超支（>100%，恰好等于预算不算超支）三态进度条。
3. **统计与导出**：当月收入 / 支出 / 结余、支出分类占比、每日支出趋势（补零到当月天数）；CSV 导出（UTF-8 BOM + 公式注入防护）。
4. **亮点 · AI 记账助手（一句话快记 / 懒人模式）**：输入「午饭 15」「昨天 奶茶 ¥9」自动解析成草稿并**一次填好全部表单字段**（类型、金额、分类、日期、备注）；可先核对再保存（`/api/ai/parse` 本身**不落库**），也可直接点「识别并保存」一步完成识别、入账并跳转账单（若 AI 建议新分类会自动创建/复用，保存失败保留表单）。卡片会标明当前识别模式：大模型识别 / 大模型识别 · 服务器默认 / 本地规则识别 / 本地规则 · 已暂停大模型；真实模型不知道今天日期时会把日期编成往年（如 `2025-06-11`），已在提示词注入「今天」并由服务端校验（只接受今天往前 366 天内，否则回落今天），保存后自动跳到记录所在月份，不会再出现"存了却看不到"；模型返回「其他」+ 新分类名时也会带出「＋ 添加并使用」建议。DeepSeek 超时 8 秒，超时 / 上游失败 / 非法输出 / 低置信度一律 `fallback:true` 回退手工表单；无 Key、暂停或 `LLM_MOCK=1` 时本地规则仍可一键代填（含「收入 / 到账 / 赚了」等通用收入表达，不会再误判为支出），离线可测可演示。
5. **账号与安全**：注册 / 登录 / 登出、scrypt 密码哈希、HttpOnly 会话 Cookie、登录限流、严格用户数据隔离（越权统一 404）。
6. **AI 自动账单分析**：统计页自动生成月度「财务健康度」评分、收支/预算/环比/支出大头等洞察与可执行建议；`POST /api/ai/analyze` 只发送聚合指标（不含备注原文），DeepSeek 超时/失败/输出非法时自动回退本地规则分析并在界面标注「本地规则兜底」。
7. **自定义分类与 AI 分类建议**：分类管理页 `/categories` 支持新增 / 重命名 / 删除支出与收入分类；「记一笔」页可内联「＋ 新建分类」并自动选中；AI 快记遇到现有分类不贴切（如「健身房 30」）时建议新建「运动健身」，用户点「添加并使用」才创建——**建议只是草稿，不会自动写入分类表或交易表**。
8. **自带大模型 Key（BYOK）与调用开关**：设置页 `/settings` 可填写自己的 API Key，支持 DeepSeek / 通义千问 / 智谱 GLM / Kimi / 自定义 OpenAI 兼容服务；Key 以 AES-256-GCM 加密保存在服务端，接口与页面只回显末 4 位；保存后 AI 快记与 AI 账单分析优先使用用户自己的模型。**可随时「暂停 / 开启大模型调用」**：暂停后保留 Key 但不请求任何外部模型、AI 统一走本地规则；也支持「测试连接」（每用户 10 分钟最多 5 次）与「清除我的 Key」。自定义 Base URL 在正式环境仅允许 https 且域名需在服务端 `AI_CUSTOM_API_HOSTS` 白名单中。
9. **界面风格**：纯白底简约风（页面 / 侧栏 / 顶栏 `#FFFFFF`），卡片细边框 + 轻阴影，卡片内分区用浅灰 `#F7F6F3` 区分层次；墨绿主色与珊瑚橙支出强调保持不变；已用 Playwright 在 375 / 768 / 1280 三个宽度回归并留档截图（`docs/evidence/responsive/`）。
10. **工程与运维**：版本化迁移（`schema_migrations` + 幂等旧库升级）、SQLite 一致性备份 / 恢复脚本（`VACUUM INTO` + `integrity_check`）、探活失败 Webhook 告警（企业微信 / 飞书 / 钉钉 / 通用）、写请求 CSRF Origin 校验与 HSTS、Playwright E2E 冒烟（登录、AI 快记建议分类、设置页开关、三宽度响应式）。
11. **支付方式（支付渠道）识别与统计**：备注 / 一句话里写「微信 / 支付宝 / 花呗 / 校园卡 / 银行卡 / 现金」等会自动识别支付渠道（规则与真实大模型均支持；模型没给出或给错时按原文关键词兜底）。「记一笔」可手动选择或修改，账单行显示渠道徽标、可按支付方式筛选、编辑可补记，CSV 导出含「支付方式」列；统计页新增「支付方式分布」卡片（当月各渠道支出金额 / 笔数 / 占比）。分类回答「钱花在什么上」，支付渠道回答「从哪付的」；历史账单不硬猜，默认「未记录」。

## 技术栈（实际安装版本）

| 层 | 选型 |
|---|---|
| 前端 + 后端 | Next.js 16.5.3（App Router）+ React 19 + TypeScript 5 + Tailwind CSS 3 |
| 数据库 | SQLite（Node.js 22 内置 `node:sqlite`，零原生依赖），文件放 `DATABASE_PATH`，Docker 中挂载 `/app/data` 持久卷 |
| 测试 | Vitest 3：21 个测试文件、135 个用例（单元 + 接口）+ Playwright E2E 5 条（4 条功能冒烟 + 1 条 375/768/1280 响应式截图回归）+ 真实大模型模式 E2E 3 条（本地 OpenAI 兼容桩，覆盖日期纠偏、一键保存与支付渠道） |
| 校验 / 日志 | zod；JSON 行结构化日志（含 `reqId` / `uid` / `status` / `ms`） |
| 部署 | 当前线上：WorkBuddy 托管发布（HTTPS，自动构建 `next start`，注入 `APP_URL` / `SESSION_SECRET`）；仓库内置：Docker 多阶段镜像 + docker compose + GitHub Actions SSH 部署 / 回滚（数据卷、健康检查、非 root 用户） |
| CI/CD | GitHub Actions：`ci.yml`（quality：lint/typecheck/test/build → e2e：默认 Playwright + 真实大模型模式 E2E → main 自动 SSH 部署，任一失败阻止部署）、`rollback.yml`（手动回滚）、`uptime.yml`（每 15 分钟探活，失败可发 Webhook 告警） |
| AI | DeepSeek `deepseek-chat`（OpenAI 兼容接口 `LLM_BASE_URL/chat/completions`），支持本地规则桩 |

## 本地启动

要求 Node.js 22+、npm 10+。

```bash
npm ci
cp .env.example .env        # 填写 SESSION_SECRET（如 openssl rand -hex 32）；Local 演示保持 LLM_MOCK=1
npm run migrate             # 幂等建表（应用启动时也会自动确保表存在）
npm run seed                # 幂等写入演示账号与示例数据
npm run dev                 # http://localhost:3000
```

质量检查：

```bash
npm run lint
npm run typecheck
npm test                    # vitest run（单元 + 接口）
npm run build
npm run test:e2e            # 先 build 再跑 Playwright（独立端口 3100 + data/e2e.sqlite）
npm run test:e2e:llm        # 真实大模型模式 E2E（本地 OpenAI 兼容桩 9392 + 独立端口 3101 + data/e2e-llm.sqlite）
# 本机无 Playwright Chromium 时可复用已安装浏览器：PW_CHANNEL=chrome npm run test:e2e（或 msedge），test:e2e:llm 同理
```

数据备份与恢复（详见 [docs/ops.md](./docs/ops.md)）：

```bash
npm run backup              # VACUUM INTO 到 ./backups（默认保留最近 7 份，可用 BACKUP_DIR / BACKUP_KEEP 覆盖）
npm run restore -- ./backups/light-ledger-YYYYMMDD-HHMMSS.sqlite   # 先停止应用再恢复，自动清理 -wal/-shm
npm run migrate             # schema_migrations 记录版本，重复执行只跳过已应用迁移
```

## 环境变量（详见 `.env.example`）

| 变量 | 说明 |
|---|---|
| `DATABASE_PATH` | SQLite 文件路径（本地 `./data/app.sqlite`，Docker `/app/data/app.sqlite`） |
| `SESSION_SECRET` | 会话签名密钥（生产必填，≥16 字符，随机 64 位十六进制最佳） |
| `SESSION_TTL_DAYS` | 会话有效天数（默认 7） |
| `APP_URL` | 对外访问地址（用于 https 时给 Cookie 加 Secure；反向代理 / 自定义域名部署时设为公开访问源，用于 CSRF 来源校验） |
| `TRUSTED_ORIGINS` | 额外信任的请求来源（逗号分隔）；反向代理改写 Host 的部署（如预览网关、多域名前端）配置后，同源写请求可通过 CSRF 校验 |
| `LLM_MOCK` | `1` 走本地规则桩；`0` 真实调用（需同时配置 `LLM_API_KEY`） |
| `LLM_API_KEY` | 服务器默认大模型 Key，**仅服务端**，不进仓库、不下发前端；用户也可在「设置」页保存自己的 Key（优先于此处默认配置） |
| `LLM_BASE_URL` / `LLM_MODEL` | 默认 `https://api.deepseek.com` / `deepseek-chat` |
| `LLM_TIMEOUT_MS` | 单次上游超时（默认 8000） |
| `AI_RATE_LIMIT_PER_HOUR` | 每用户每小时 AI 解析上限（默认 20） |
| `AI_CUSTOM_API_HOSTS` | 「自定义 OpenAI 兼容服务」允许的域名白名单（逗号分隔，如 `api.example.com`）；不配置时正式环境只能使用预设服务商；本地调试允许 `localhost` / `127.0.0.1` |
| `BACKUP_DIR` / `BACKUP_KEEP` | `npm run backup` 的备份目录（默认 `./backups`，容器内 `/app/backups`）与保留份数（默认 7） |

## 目录结构

```
qingji/
├─ src/
│  ├─ app/              # 页面（/login /transactions /add /stats /categories /settings）、/health、/api/[...path]
│  ├─ components/       # 白底简约风 UI 组件（AppShell、AuthForm、TransactionsClient、AiSettingsClient…）
│  ├─ lib/              # db、auth、money、budget、csv、llm、analysis、payment-channels、http、logger、api 路由与客户封装
│  ├─ instrumentation.ts# 启动时确保数据库表存在
│  └─ middleware 无（鉴权在服务端页面与 API 路由内完成）
├─ migrations/          # 001_init.sql / 002_user_ai_settings.sql / 003_category_system_key_and_ai_toggle.sql / 004_payment_channel.sql（schema_migrations 记录版本）
├─ scripts/             # migrate.ts / seed.ts / backup.ts / restore.ts / e2e-reset.mjs / e2e-llm-stub.mjs / package.sh / server/*.sh
├─ tests/               # tests/unit、tests/integration、tests/e2e 与 tests/e2e-llm（真实大模型模式 Playwright）
├─ playwright.config.ts / playwright.llm.config.ts  # 默认 E2E 与真实大模型模式 E2E 配置
├─ docs/                # deploy.md / ci-cd.md / ops.md / test-report.md / manual-acceptance.md / evidence/（含 responsive/ 三宽度截图）
└─ .github/workflows/   # ci.yml / rollback.yml / uptime.yml
```

## 架构简图

```
浏览器 (手机/桌面)
   │  HTML + Cookie(qj_session)
   ▼
Next.js 16 App Router (单进程，端口 3000)
   ├─ 页面 /login /transactions /add /stats /categories /settings   （Server Component 校验会话 → Client Component 调 API）
   ├─ /health、/api/status                   （健康检查，真实查询 DB）
   └─ /api/[...path] 统一 API 入口
        ├─ 鉴权（HMAC 会话 token）→ 统一错误格式 → 路由处理
        ├─ SQLite (node:sqlite, /app/data/app.sqlite)  ← 业务数据 + ai_calls
        └─ LLM: DeepSeek /chat/completions（8s 超时、失败 fallback；或 LLM_MOCK 规则桩）
```

## 部署与 CI/CD

- 当前线上：**WorkBuddy 托管发布（HTTPS）**，地址见页首（需带 `?sharecode=...` 完整分享链接）；发布时注入 `APP_URL` 与 `SESSION_SECRET`，启动后执行 `migrate` + `seed`，`/health` 返回 `{"status":"ok","db":"ok"}`。
- 仓库内置的自有服务器路线：**Ubuntu 22.04/24.04 + Docker + GitHub Actions SSH 部署**。首次部署：完整步骤（运行 `scripts/server/init.sh`、添加部署公钥、配置 GitHub Secrets、分支保护）见 [docs/deploy.md](./docs/deploy.md) 与 [docs/ci-cd.md](./docs/ci-cd.md)。
- 自动部署：push 到 `main` → `quality` 通过 → `e2e` 通过 → `deploy` 在服务器构建 `light-ledger:<sha>` 镜像并切换容器 → 轮询 `/health`（失败自动回滚 `previous_tag`）。
- 手动回滚：Actions → `Rollback` → Run workflow（`previous` 或 40 位提交 SHA）。
- 未配置 Secrets 时：`deploy` 任务只给出 warning 并跳过（`quality` / `e2e` 仍照常执行），因此托管发布阶段流水线仍为绿色；配置 `SSH_HOST` / `SSH_USER` / `SSH_PRIVATE_KEY` 后，下一次 `main` 推送会自动部署到自有服务器。
- 分支保护：`main` 需 PR + 必需检查 `Lint, typecheck, test, build` 与 `E2E smoke (Playwright)`；失败状态无法合并，因此不会触发部署。
- 运维与故障恢复：[docs/ops.md](./docs/ops.md)。

## API 速览

统一错误格式 `{ "error": { "code", "message" } }`；除注册/登录/健康检查外均需登录；越权统一 404。

| 模块 | 接口 |
|---|---|
| 认证 | `POST /api/auth/register`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me` |
| 分类 | `GET/POST /api/categories`、`PATCH/DELETE /api/categories/:id`（新增 / 改名 / 删除；AI 快记可建议新分类，确认后调用新增） |
| 交易 | `GET/POST /api/transactions`、`GET/PATCH/DELETE /api/transactions/:id`（记录含 `paymentChannel` 支付渠道；列表与导出支持 `?channel=wechat|...|none` 筛选，`none` 为未记录） |
| 预算 | `GET/PUT /api/budgets`、`DELETE /api/budgets/:id` |
| 统计 / 导出 | `GET /api/stats?month=YYYY-MM`（新增 `byChannel` 支付渠道汇总）、`GET /api/export/transactions`（支持 `?channel=`，CSV 含「支付方式」列） |
| AI 快记 | `POST /api/ai/parse`（草稿新增 `paymentChannel` 支付渠道，未提到为 `null`） |
| AI 账单分析 | `POST /api/ai/analyze`（body: `{ month }` → 健康度评分、洞察、建议；含规则兜底） |
| AI 设置（用户自带 Key） | `GET/PUT/PATCH/DELETE /api/ai/settings`、`POST /api/ai/settings/test`（`PATCH { enabled }` 开启/暂停大模型调用；Key 仅存 AES-256-GCM 密文，回显脱敏末 4 位；未配置时回退服务器默认 / 本地规则；自定义 Base URL 需域名白名单） |
| 系统 | `GET /health`、`GET /api/status` |

完整契约、数据模型与验收标准见 [spec.md](./spec.md)。

## 文档

- [spec.md](./spec.md)：需求规格、数据模型、接口契约、AC 验收标准、T-01~T-10 小任务、测试计划
- [AI_LOG.md](./AI_LOG.md)：Vibe Coding 过程轮次记录与 2 条真实「翻车记录」（含报错原文与修复提交）
- [PLAN.md](./PLAN.md)：阶段计划与进度
- [docs/deploy.md](./docs/deploy.md)：服务器购买 / 初始化 / Secrets / 首次部署手册
- [docs/ci-cd.md](./docs/ci-cd.md)：流水线、分支保护、回滚与监控
- [docs/ops.md](./docs/ops.md)：日志、监控告警、迁移、备份恢复演练、故障演练与密钥轮换
- [docs/test-report.md](./docs/test-report.md)：测试清单与本地真实运行摘要
- [docs/manual-acceptance.md](./docs/manual-acceptance.md)：手工验收清单
- [docs/evidence/records.md](./docs/evidence/records.md)：CI/CD 证据与 7 张截图归档清单
- [docs/demo-script.md](./docs/demo-script.md)：5 分钟现场演示脚本与答辩问答

## 安全说明

- `.env` 已 gitignore；仓库只保留 `.env.example`。服务器默认 Key 只存在服务器 `/opt/light-ledger/.env`（`chmod 600`）和本地 `.env`。
- 用户自带的 API Key 经 AES-256-GCM（密钥由 `SESSION_SECRET` 派生、域隔离）加密后存入 `user_ai_settings` 表；接口与页面只返回 `••••••••` + 末 4 位，日志和错误不打印 Key；自定义 Base URL 正式环境仅允许 `https://`。
- 前端不读取服务端环境变量；`NEXT_PUBLIC_*` 未使用。AI Key 只在服务端调用 DeepSeek 时使用，日志与响应不打印 Key 与用户输入原文。
- 生产构建自动加 CSP、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy`，关闭 `x-powered-by`。
- 写请求（POST/PUT/PATCH/DELETE）做 CSRF Origin / Fetch Metadata 校验（跨站返回 403 `CSRF_ORIGIN_MISMATCH`）；浏览器 `Sec-Fetch-Site: same-origin` 或命中 `APP_URL` / `TRUSTED_ORIGINS` 时放行（兼容反向代理改写 Host 的部署）；HSTS 与基础安全头已配置。
- 登录失败 5 次/分钟限流；AI 解析 20 次/小时/用户限流；测试连接每用户 10 分钟最多 5 次；请求体 100KB 上限；所有 SQL 参数化；CSV 备注/分类防公式注入。
- 自定义服务地址除 https 外还需命中 `AI_CUSTOM_API_HOSTS` 白名单（默认关闭自定义服务，预设服务商不受影响）。

## 已知限制与范围说明

- **进程内限流**：登录限流与「测试连接」限流为单实例内存滑动窗口，重启清零、多实例不共享；当前单容器部署适用，多实例需换 Redis 等共享存储。
- **暂未包含**：密码找回、邮箱验证、多因素认证；如需要可作为后续迭代。
- **单实例 SQLite**：WAL 模式 + 单容器 + 持久卷；备份通过 `npm run backup` 定时执行（服务器 cron 示例见 `docs/ops.md`），恢复需先停应用。
- **用户 Key 加密密钥**：由 `SESSION_SECRET` 派生；轮换 `SESSION_SECRET` 后已保存的用户 Key 会解密失败并按未配置回退，需要用户重新填写（详见 `docs/ops.md` 密钥轮换）。
- **Lighthouse**：本次已做键盘 Tab 焦点可见性自动化检查与三宽度无横向滚动回归；Lighthouse 报告未纳入仓库，可上线后按 `docs/ops.md` 手工复测。
