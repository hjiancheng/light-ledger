# AI_LOG — 轻记 LightLedger 的 Vibe Coding 过程记录

> 本文件逐轮记录我与 AI 编程助手的真实协作过程：我给的提示词（原文或核心摘要）、AI 的输出与我的处理（采纳 / 修改 / 放弃及原因）、验证结果与对应提交。
> 规则：如实记录，不补写、不编造；被测试捕获的 AI 缺陷统一记入文末「翻车记录」。

## 一、轮次记录

| 轮次 | 日期 | 目标 | 我的提示词（原文或核心摘要） | AI 输出与我的处理 | 验证结果 | 提交 |
|---|---|---|---|---|---|---|
| 0 | 2026-12-20 | 启动、环境检查与路线确认 | 提供任务书与报告模板，要求先读文档、检查本机环境（Node/npm/git/docker/gh）、确认选题「效率工具：大学生生活费记账（轻记）」、推荐技术栈，并一次提出 ≤3 个待确认问题；明确全流程纪律（先测后改、小步提交、密钥不入库、不伪造结果） | **采纳**：确认默认 Next.js 15 全栈 TS + SQLite + Vitest 方案；检查环境（Node v22.23.4、npm 10.9.9、Git 2.55.0、Docker 29.5.2、无 gh CLI）；克隆仓库 `hjiancheng/light-ledger`（起始提交 `43e04dd`），配置本地 git 身份；**我的处理**：确认 1 人完成、Next.js 全栈、DeepSeek 接口；部署路线待定（WorkBuddy 发布只作演示链接） | 环境检查命令实际输出与仓库 `main` 分支 `43e04dd` 一致；未写业务代码 | `chore: bootstrap project plan and ai log`（见 git log） |
| 1 | 2026-12-20 | 需求规格 `spec.md` | 按手册 Prompt 1：把定位痛点、用户故事、范围、FR-1~FR-8（含边界条件）、数据模型、API 契约、权限隔离、非功能要求、AC-1~AC-10、≥8 个可验证小任务、测试计划、风险与兜底写入 `spec.md`；创建 `.env.example`；对照任务书自查 | **采纳**：生成 `spec.md`（6 张表、8 组功能需求、10 条验收标准、10 个小任务 T-01~T-10）；创建 `.env.example` 与 `AI_LOG.md`/`PLAN.md`；**未修改范围**：无功能删减 | 待提交后执行 `git log -1 --stat` 与任务书「交付要求 4」逐条核对（spec 字段齐全性人工复核通过） | `docs: add spec.md and env example`（见 git log） |
| 2 | 2026-12-20 | 可部署骨架 + 本地验证 | 按手册 Prompt 2 + 确认的视觉风格「A 暖白轻记」：Next.js 15 App Router + TS + Tailwind + better-sqlite3 + Vitest；实现 `/health`（真实查库）、404/500 页、`/api` 统一错误与日志基础设施、Dockerfile、docker-compose、基线 CI 工作流 | **采纳**：完成骨架与设计令牌（暖纸白 #F7F5F0 / 墨绿 #0F766E / 珊瑚橙 #E8663D）；修正两处小问题：`next lint` 在 Next 15.5 按目录解析 → 改用 `eslint . --ext .ts,.tsx`；`error.tsx` 中 `<a href="/">` 触发 lint 错误 → 改用 `Link`；**未采纳**：`output: standalone` 改为保留完整 node_modules 的三段式镜像，便于容器内执行 migrate/seed | 本地 `lint`、`typecheck`、`vitest`（2 个 health 用例）、`next build` 全部通过（真实输出）；线上部署待服务器 SSH 信息 | `chore: scaffold next.js app with health check and docker`（见 git log） |
| 2-部署 | 2026-12-20 | 最小上线链路准备（路线 A） | 确认租一台国内轻量云服务器，按「Docker + GitHub Actions SSH 部署」搭最小上线链路：补齐可构建的 Dockerfile、部署/回滚工作流、服务器初始化脚本、迁移与种子脚本、部署手册 | **采纳**：新增 `scripts/migrate.ts`、`scripts/seed.ts`（幂等；演示账号 `demo@qingji.app / Demo12345` + 当月示例数据）；新增 `scripts/server/{init,deploy,rollback}.sh`、`ci.yml` 的 `deploy` job（`needs: quality`、仅 main push、失败自动回滚）、`rollback.yml`、`docs/deploy.md`；改进 Dockerfile 依赖阶段编译工具、compose 支持 `IMAGE_TAG`、`.dockerignore`；更新 README/PLAN；生成独立部署密钥 `~/.ssh/light_ledger_deploy` | 本地 `lint`、`typecheck`、46 项测试、`next build` 通过；生产模式 `next start` 冒烟：`/health` 返回 200、演示账号登录返回 200、首页 200；migrate/seed 连跑两次无重复数据；**未完成**：Docker 镜像构建（本机 Docker Desktop 未启动）与首次公网部署（待租服务器、配置 Secrets 后 push） | `docs: add server deploy runbook and seeding scripts`（5581c7e） |

## 二、翻车记录（被测试捕获的 AI 缺陷）

> 记录格式（发生真实缺陷时逐条填写，禁止编造）：
>
> - **编号 / 轮次 / 日期**
> - **我的提示词**：（原文）
> - **AI 的产出**：（缺陷相关的代码或行为）
> - **缺陷现象**：（实际与预期的偏差）
> - **捕获测试**：（测试文件:用例名 + 失败断言）
> - **报错原文**：（粘贴测试失败输出关键行）
> - **根因分析**：
> - **我的修正提示词**：
> - **修复提交**：（commit hash）
> - **回归结果**：（全部测试通过的真实输出摘要）

_（截至第 1 轮：尚无；待 Prompt 4–7 开发阶段真实发生后补填。）_

## 三、待补充材料

- [ ] Prompt 2 起每轮追加记录并保留完整提示词原文
- [ ] 报告 4.2「提示词记录」将从本文件挑选 4–6 轮（含 1 条 AI 翻车与修正）
