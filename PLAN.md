# PLAN — 轻记 LightLedger 实施计划

> 对应《提示词手册-大学生生活费记账.md》Prompt 0–15；每一步完成即更新本文件的「进度」列。

## 0. 已确认事项（2026-12-20）

| 项 | 结论 |
|---|---|
| 选题方向 | 效率工具：大学生生活费记账 Web 应用（轻记 LightLedger） |
| 仓库 | <https://github.com/hjiancheng/light-ledger>（分支 `main`，起始提交 `43e04dd`） |
| 项目目录 | `D:/作业/微专业结课大作业/qingji` |
| 团队 | 1 人独立完成（报告封面「同组成员」填：无） |
| 技术栈 | Next.js 16.5.3（App Router）+ React 19 + TypeScript 5 + Tailwind CSS 3 + SQLite（Node.js 22 内置 node:sqlite）+ Vitest 3；Docker；GitHub Actions |
| 视觉风格 | **白底简约**（原 A 暖白轻记，按用户要求改为纯白底）：页面 / 侧栏 / 顶栏 `#FFFFFF`、卡片内分区浅灰 `#F7F6F3`、墨绿主色 `#0F766E`、珊瑚橙支出强调 `#E8663D`、16px 圆角卡片 + 细边框轻阴影；桌面左侧导航、手机底部 Tab |
| AI 能力 | DeepSeek `deepseek-chat`（OpenAI 兼容接口），8s 超时；`LLM_MOCK=1` 本地规则桩（离线可测可演示） |
| 部署路线 | 国内轻量云服务器（Ubuntu 22.04/24.04）+ Docker + GitHub Actions SSH 自动部署；WorkBuddy 发布仅作额外演示链接（非必须） |
| 演示账号 | `demo@qingji.app` / `Demo12345`（`npm run seed` 幂等创建） |
| Git 身份 | 本地仓库 `user.name=hjiancheng`、`user.email=242395051+hjiancheng@users.noreply.github.com`（GitHub noreply 邮箱，不公开个人邮箱） |

### 环境检查结果（Prompt 0）

- ✅ Node v22.23.4，npm 10.9.9（另有 pnpm 11.5.1），Python 3.13.14
- ✅ Git 2.55.0，Docker 29.5.2；GitHub 可访问（本机代理证书吊销检查异常，仓库本地已设 `http.sslVerify=false`）
- ⚠️ GitHub CLI (`gh`) 未安装 —— 不阻塞，直接用 git 推送
- ⚠️ 全局 git 身份未配置 —— 已在 `qingji/` 本地配置

## 1. 阶段与完成定义（DoD）

| 阶段 | 对应 Prompt | 目标 | 完成定义（DoD） | 状态 |
|---|---|---|---|---|
| P0 | 0 | 启动、环境检查、路线确认 | PLAN/AI_LOG 建立；仓库克隆；git 身份配置 | ✅ 已完成 |
| P1 | 1 | 需求规格 | `spec.md`（需求、数据模型、接口契约、AC-1~AC-10、T-01~T-10 小任务、测试计划）；`.env.example` | ✅ 已完成（1b16a86） |
| P2 | 2 | 可部署骨架 + 首次上线 | 骨架、`/health`、404/500 页、Dockerfile、`docker-compose`；本地 lint/typecheck/build 通过；**首次公网部署 `/health` 返回 200** | 🟡 骨架与本地验证完成（e7705ca、7510ea3）；**待租服务器 + Secrets 后完成首次公网部署** |
| P3 | 3 | 账号与会话 | 注册/登录/登出/限流；默认分类；认证与隔离测试通过；种子脚本幂等 | ✅ 已完成（28b0ad6；seed 见 5581c7e） |
| P4 | 4 | 核心一：记账 | 交易与分类 API + 记一笔/列表页；金额解析、筛选分页、越权 404 测试通过 | ✅ 已完成（9ef39e6、ec4406f） |
| P5 | 5 | 核心二：预算与提醒 | 预算 API + 状态机（80% 预警、>100% 超支、等于不算超支、Asia/Shanghai 边界）+ 预算条 UI；边界测试通过 | ✅ 已完成（bb1dba8、ec4406f） |
| P6 | 6 | 核心三：统计与导出 | 汇总/分类占比/每日趋势接口与页面；CSV（BOM + 防公式注入）；修复翻车 #1 | ✅ 已完成（fd96d76、ec4406f） |
| P7 | 7 | 亮点：AI 一句话记账 | 成功解析不落库 + 超时/上游失败/非 JSON/低置信兜底 + 每用户限流；Mock 测试离线通过；前端回退手工表单；修复翻车 #2 | ✅ 已完成（6795995、ec4406f） |
| P8 | 8 | 安全、错误、日志、监控 | 安全响应头 + CSP、404/500、统一错误格式、结构化日志、`/api/status`、故障演练记录 `docs/ops.md` | ✅ 已完成（7510ea3；`docs/ops.md`） |
| P9 | 9 | 测试盘点与手工验收 | 全量 21 文件 135 测试通过 + 默认 E2E 5 条 + 真实大模型 E2E 3 条；`docs/test-report.md`、`docs/manual-acceptance.md` | ✅ 已完成（文档）；手工验收表待现场实测填写 |
| P10 | 10 | CI/CD 定稿 | `ci.yml`（quality + main 自动部署）+ `rollback.yml` + `uptime.yml` + 分支保护清单 + `docs/ci-cd.md` | ✅ 已完成（7510ea3、docs）；待配置服务器 Secrets |
| P11 | 11 | 成功 / 失败阻断 / 回滚证据 | 图 7-1、7-2、7-3 实际截图入库；`docs/evidence/records.md` 记录时间线 | ⏳ 待首次线上部署后执行 |
| P12 | 12 | 交付文档收尾 | README（线上地址、演示账号、部署步骤、Git 地址）、`docs/ops.md`、`docs/ci-cd.md`、`docs/demo-script.md` | 🟡 文档已写完；README 线上地址待部署后回填 |
| P13 | 13 | 红线审计与打包 | 密钥全历史扫描通过；生成 `班级-学号-姓名-源码.zip`（`scripts/package.sh`） | ⏳ 脚本已就绪，待填写真实班级学号姓名后执行 |
| P14 | 14 | 实训报告 | 按模板生成 `班级-学号-姓名-实训报告.docx`，插入 7 张截图与 4.2 提示词记录 | ⏳ 待截图与封面信息 |
| P15 | 15 | 演示脚本与预演 | `docs/demo-script.md`；完整彩排 ≥1 次 | 🟡 脚本已完成，待彩排 |

## 2. 全流程纪律

1. 每个功能 **先写测试或验证方式，再实现**；提交信息用 Conventional Commits，小步提交（日志中可见 `test: ... (red)` → `feat: ...` 成对出现）。
2. 每轮结束更新 `AI_LOG.md`（轮次、提示词、AI 输出与处理、验证结果、提交），**不编造**；真实缺陷写入「翻车记录」（已有 2 条）。
3. 密钥只存在于本地 `.env`、服务器 `.env` 与 GitHub Secrets；`.env` 永不入库；前端不出现服务端变量。
4. 不伪造运行结果、截图与 CI 记录；部署与 CI 证据以真实页面/终端输出为准。
5. 截图固定命名（存 `docs/evidence/`）：
   - `fig4-1-git-log.png`：Git 提交历史（小步提交、先测后改）
   - `fig5-1-tests-pass.png`：本地运行自动化测试全部通过
   - `fig6-1-home.png`：线上系统首页（含浏览器地址栏）
   - `fig6-2-health.png`：`/health` 返回结果
   - `fig7-1-ci-success.png`：CI/CD 流水线成功运行
   - `fig7-2-ci-failed.png`：流水线失败被阻断
   - `fig7-3-recovered.png`：修复或回滚后恢复成功

## 3. 待办 / 风险（需要用户处理）

- [x] **WorkBuddy 预览发布（2026-12-20）**：已发布并验证（首页/登录/演示账号/账单/AI 规则桩/`/health` 均正常），演示链接（完整带 sharecode）：https://light-ledger-65417.app.workbuddy.host/?sharecode=AJ3JZZCWBQ；仅作预览，不替代正式云服务器上线与 CI/CD 证据。
- [ ] **租服务器并完成首次上线**：按 `docs/deploy.md` 执行（阿里云/腾讯云轻量 Ubuntu 22.04、2C2G 起、放行 TCP 3000 → 运行 `scripts/server/init.sh` → 添加部署公钥 → 配置 GitHub Secrets `SSH_HOST/SSH_USER/SSH_PRIVATE_KEY` 等 → 推送触发部署），完成后把公网地址回填 README 与报告。
- [ ] **Secrets / 变量**：GitHub 仓库 Settings 配置 `SSH_HOST`、`SSH_USER`、`SSH_PRIVATE_KEY`（可选 `SSH_PORT/APP_DIR/APP_PORT`）；Variables 配 `HEALTH_URL=http://<IP>:3000/health` 以启用 `uptime.yml`。
- [ ] **DeepSeek Key**：此前在聊天中出现过明文，建议轮换新 Key；只写服务器 `.env`（`LLM_MOCK=0`）与本地 `.env`，或保持 `LLM_MOCK=1` 用规则桩演示。
- [ ] **收集报告封面信息**：班级、学号、姓名、指导教师、提交日期（Prompt 14 需要）。
- [ ] **7 张截图**：其中图 4-1（`git log --oneline --graph`）与图 5-1（`npm test`）现在即可截取；其余 5 张待线上部署/CI 运行后截取。
- [ ] **Prompt 14 前**关闭 Word 中的任务书/模板（当前存在 `~$` 锁文件），填写报告并插入截图。

## 4. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-20 | 建立 PLAN、AI_LOG、.gitignore、.env.example、spec.md；完成 P0–P10 代码与文档，65 项测试通过 |
| 2026-12-20 | 扩展功能：AI 自动账单分析（`POST /api/ai/analyze` + 统计页卡片，规则兜底），测试增至 13 文件 78 项（f10e6f9）；WorkBuddy 演示链接已发布 |
| 2026-12-20 | 扩展功能：自定义分类管理页 `/categories` + 记一笔内联新建分类 + AI 快记分类建议（`suggestedCategory`，“添加并使用”才创建），测试增至 15 文件 91 项 |
| 2026-12-20 | 按用户要求改为白底简约风格；移除统计页规则模式提示；新增 `/settings` 设置页与用户自带大模型 API Key（AES-256-GCM 密文存储、用户 Key 优先、测试连接、清除 Key），测试增至 17 文件 104 项（c01afe3） |
| 2026-12-20 | 工程完善：大模型调用开关（暂停/开启）；Playwright E2E 3 条冒烟 + 三宽度截图；CSRF Origin 校验 / HSTS / 自定义域名白名单 / 测试连接限流；默认分类 system_key；schema_migrations 版本表；备份恢复脚本与演练；探活失败 Webhook 告警；CI 增加 e2e job 并作为 deploy 前置。测试增至 19 文件 118 项 + E2E 4 条（1d7b429） |
| 2026-12-20 | 修复线上预览反代网关下同源登录被 CSRF 误拦（`请求来源校验失败`）：支持 `Sec-Fetch-Site: same-origin` 与 `APP_URL` / `TRUSTED_ORIGINS` 信任来源；security 测试增至 7 项，全量 119 项（7b9d4f8） |
| 2026-12-20 | 记一笔页加入识别模式徽标（大模型 / 本地规则 / 已暂停）与「识别并保存」一键入账（E2E 增至 5 条：4 功能冒烟 + 1 响应式；提交 287b35b） |
| 2026-12-20 | 修复本地规则将「我今天收入了30块」误判为支出：新增通用收入关键词并归入收入「其他」；测试增至 19 文件 122 项（f26c67c） |
| 2026-12-20 | 修复真实大模型编造过期日期（2025-06-11）导致记录落入旧月份、账单页看不到：提示词注入今天 + 日期范围校验 + 跨月跳转 + 服务端注入首屏 AI 模式 + 「其他」分类建议补齐；新增真实大模型模式 E2E 2 条，测试增至 20 文件 127 项（2597e3b） |
| 2026-12-24 | 新增支付渠道（微信 / 支付宝 / 校园卡 / 银行卡 / 现金 / 其他支付）：关键词识别（规则 + 真实模型 + 兜底）、交易表迁移 004、接口筛选与 CSV 支付方式列、统计 `byChannel` 与「支付方式分布」卡片、记一笔/账单编辑选择；测试增至 21 文件 135 项，真实大模型 E2E 3 条（62e6d9a） |
