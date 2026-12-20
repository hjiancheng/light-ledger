# PLAN — 轻记 LightLedger 实施计划

> 对应《提示词手册-大学生生活费记账.md》Prompt 0–15；每一步完成即更新本文件的「进度」列。

## 0. 已确认事项（2026-12-20）

| 项 | 结论 |
|---|---|
| 选题方向 | 效率工具：大学生生活费记账 Web 应用（轻记 LightLedger） |
| 仓库 | <https://github.com/hjiancheng/light-ledger>（分支 `main`，起始提交 `43e04dd`） |
| 项目目录 | `D:/作业/微专业结课大作业/qingji` |
| 团队 | 1 人独立完成（报告封面「同组成员」填：无） |
| 技术栈 | Next.js 15 (App Router) + TypeScript + Tailwind CSS + SQLite (better-sqlite3) + Vitest；Docker；GitHub Actions |
| AI 能力 | DeepSeek（OpenAI 兼容接口），`LLM_MOCK=1` 本地规则桩；带 8 秒超时与失败回退 |
| Git 身份 | 本地仓库 `user.name=hjiancheng`、`user.email=3080487085@qq.com` |
| 线上环境 | ✅ **已确认 A**：国内轻量云服务器（腾讯云 Ubuntu 22.04/24.04）+ Docker + GitHub Actions SSH 部署（WorkBuddy 发布仅作额外演示链接） |
| 演示链接 | ⏳ 可选：骨架完成后发布到 WorkBuddy（需在发布前再次确认） |

### 环境检查结果（Prompt 0）

- ✅ Node v22.23.4，npm 10.9.9（另有 pnpm 11.5.1），Python 3.13.14
- ✅ Git 2.55.0，Docker 29.5.2；GitHub 可访问（本机代理证书吊销检查异常，仓库本地已设 `http.sslVerify=false`）
- ⚠️ GitHub CLI (`gh`) 未安装 —— 不阻塞，直接用 git 推送
- ⚠️ 全局 git 身份未配置 —— 已在 `qingji/` 本地配置

## 1. 阶段与完成定义（DoD）

| 阶段 | 对应 Prompt | 目标 | 完成定义（DoD） | 预计提交 | 状态 |
|---|---|---|---|---|---|
| P0 | 0 | 启动、环境检查、路线确认 | PLAN/AI_LOG 建立；仓库克隆；git 身份配置 | `chore: bootstrap project plan and ai log` | ✅ 已完成 |
| P1 | 1 | 需求规格 | `spec.md` 含需求、数据模型、接口契约、验收标准、≥8 个可验证小任务；`.env.example` 就绪 | `docs: add spec.md and env example` | ✅ 已完成 |
| P2 | 2 | 可部署骨架 + 首次上线 | 首页、`/health`、404/500 页、Dockerfile、`ci.yml`；本地 `lint/typecheck/build` 通过；**首次公网部署 `/health` 返回 200** | `chore: scaffold next.js app with health check` / `ci: add baseline workflow` / `docs: record first deployment` | ⏳ 待服务器首次上线 |
| P3 | 3 | 账号与会话 | 注册/登录/登出/限流；种子脚本幂等；认证与隔离测试通过 | `test: add auth and isolation tests` / `feat: auth with sessions and rate limit` / `chore: seed script` | ⏳ |
| P4 | 4 | 核心一：记账 | 交易与分类 API + 记一笔/列表页；金额解析、筛选分页、越权 404 测试通过 | `test: transaction validation` / `feat: transaction api` / `feat: ledger pages` | ⏳ |
| P5 | 5 | 核心二：预算与提醒 | 预算 API + 状态机（80% 预警、>100% 超支、等于不算超支、Asia/Shanghai 月份边界）+ 预算条 UI；边界测试通过 | `test: budget boundary tests` / `feat: budget api and status` / `feat: budget ui` | ⏳ |
| P6 | 6 | 核心三：统计与导出 | 汇总/分类占比/每日趋势接口与页面；CSV（BOM + 防公式注入）测试通过 | `test: stats and csv export` / `feat: stats api and page` | ⏳ |
| P7 | 7 | 亮点：AI 一句话记账 | 成功解析 + 超时/上游失败/非 JSON/低置信兜底 + 每用户限流；`LLM_MOCK=1` 全套测试离线通过；前端回退手工表单 | `test: ai parse fallback` / `feat: ai quick add with fallback` | ⏳ |
| P8 | 8 | 安全、错误、日志、监控 | 安全响应头、404/500、统一错误格式、结构化日志、探活与故障演练记录 `docs/ops.md` | `feat: harden errors logging and security` / `docs: add ops runbook` | ⏳ |
| P9 | 9 | 测试盘点与手工验收 | 全量测试干净环境通过；`docs/test-report.md`、`docs/manual-acceptance.md` | `test: fill coverage gaps` / `docs: add test report and manual acceptance` | ⏳ |
| P10 | 10 | CI/CD 定稿 | `ci.yml`（lint/typecheck/test/build）+ `deploy.yml`（main 自动部署）+ 回滚工作流/步骤 + 分支保护清单 | `ci: add deploy and rollback workflow` / `docs: document ci cd pipeline` | ⏳ |
| P11 | 11 | 成功 / 失败阻断 / 回滚证据 | 图 7-1、7-2、7-3 实际截图入库；`docs/evidence/records.md` 记录时间线与恢复耗时 | `docs: add ci cd evidence records` | ⏳ |
| P12 | 12 | 交付文档收尾 | README（线上地址、演示账号、部署步骤、Git 地址）、`docs/ops.md`、`docs/ci-cd.md` 完成 | `docs: finalize readme and runbooks` | ⏳ |
| P13 | 13 | 红线审计与打包 | 密钥全历史扫描通过；自查表全绿；生成 `班级-学号-姓名-源码.zip` | `chore: add packaging script and audit` | ⏳ |
| P14 | 14 | 实训报告 | 按模板生成 `班级-学号-姓名-实训报告.docx`，插入 7 张截图与 4.2 提示词记录 | 报告不入库（单独提交） | ⏳ |
| P15 | 15 | 演示脚本与预演 | `docs/demo-script.md`；完整彩排 ≥1 次 | `docs: add demo script` | ⏳ |

## 2. 全流程纪律

1. 每个功能 **先写测试或验证方式，再实现**；提交信息用 Conventional Commits，小步提交。
2. 每轮结束更新 `AI_LOG.md`（轮次、提示词、AI 输出与处理、验证结果、提交），**不编造**；真实缺陷写入「翻车记录」。
3. 密钥只存在于本地 `.env` 与 GitHub Secrets / 部署平台环境变量；`.env` 永不入库；前端不出现服务端变量。
4. 不伪造运行结果、截图与 CI 记录；部署与 CI 证据以真实页面/终端输出为准。
5. 截图固定命名（存 `docs/evidence/`）：
   - `fig4-1-git-log.png`：Git 提交历史（小步提交、先测后改）
   - `fig5-1-tests-pass.png`：本地运行自动化测试全部通过
   - `fig6-1-home.png`：线上系统首页（含浏览器地址栏）
   - `fig6-2-health.png`：`/health` 返回结果
   - `fig7-1-ci-success.png`：CI/CD 流水线成功运行
   - `fig7-2-ci-failed.png`：流水线失败被阻断
   - `fig7-3-recovered.png`：修复或回滚后恢复成功

## 3. 待办 / 风险

- [x] **部署路线确认**（2026-12-20）：A 国内轻量云服务器 + Docker + GitHub Actions SSH 部署；部署脚本/工作流/文档已就绪（`docs/deploy.md`），待租服务器并配置 Secrets 完成首次公网部署。
- [ ] 发起 Git 推送前确认本机 GitHub 凭据（当前无 `gh`，无全局 credential helper）。
- [ ] DeepSeek Key 已在聊天中出现过明文，建议轮换新 Key 后只写入本地 `.env` 与 GitHub Secrets。
- [ ] 收集报告封面信息：班级、学号、姓名、指导教师、提交日期。
- [ ] 7 张截图需在对应阶段及时截取并归档。
- [ ] Prompt 14 填写报告前关闭 Word 中的任务书/模板（当前存在 `~$` 锁文件）。

## 4. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-20 | 建立 PLAN、AI_LOG、.gitignore、.env.example、spec.md |
