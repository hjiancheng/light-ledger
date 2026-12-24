# 证据截图与 CI/CD 记录归档

> 对应《实训报告模板》第七章、第八章与 7 张必放截图。
> 截图统一放在本目录（`docs/evidence/`），文件名固定如下；**以下均为真实截图，不使用示意图或 P 图**。
> 说明：`responsive/` 子目录另存有 Playwright 真实浏览器在 375 / 768 / 1280 三个宽度下的白底主题页面截图（`login/transactions/add/stats/categories/settings` × 3 共 18 张），可用于报告移动端适配说明；它不替代下列 7 张必需截图。

## 1. 截图清单

| 图号 | 文件名 | 内容要求 | 状态 |
|---|---|---|---|
| 图 4-1 | `fig4-1-git-log.png` | Git 提交历史（小步提交、先测后改）：`git log --oneline --graph` 最近 32 条，含 `test: ... (red)` → `feat: ...` 交替与 `HEAD -> main` | ✅ 已截（Git Bash 终端，2026-12-24） |
| 图 5-1 | `fig5-1-tests-pass.png` | 本地 `npm test` 全部通过：命令、`Test Files 21 passed (21)`、`Tests 135 passed (135)`、`Duration 12.07s`（已对 `RUN` 行中的本机临时路径做黑条隐私遮挡，不影响测试结果） | ✅ 已截（2026-12-24 本地真实运行） |
| 图 6-1 | `fig6-1-home.png` | 线上系统首页（含浏览器地址栏 `https://light-ledger-65417.app.workbuddy.host/transactions`）与页面实际内容（预算 1500 / 已用 90 / 5 条种子记录） | ✅ 已截（2026-12-24，WorkBuddy 托管发布） |
| 图 6-2 | `fig6-2-health.png` | 线上 `/health` 返回 `{"status":"ok","db":"ok","time":"..."}`（含浏览器地址栏） | ✅ 已截（2026-12-24） |
| 图 7-1 | `fig7-1-ci-success.png` | GitHub Actions 成功运行 run #28：`ci.yml`，quality 全绿 → E2E 全绿 → `Deploy to server (SSH)` 显示完成（未配置 Secrets 的步骤按守卫跳过） | ✅ 已截（run 51486196848） |
| 图 7-2 | `fig7-2-ci-failed.png` | 流水线失败被阻断 run #18：`Lint, typecheck, test, build` 红色失败（Typecheck 报 `Property 'suggestedCategory' does not exist on type 'QuickDraft'`），`Deploy to server (SSH)` 灰色跳过 | ✅ 已截（run 50593513638） |
| 图 7-3 | `fig7-3-recovered.png` | 修复后重新变绿 run #19：提交 `b83f64e`，`Lint, typecheck, test, build` 与 `Deploy to server (SSH)` 均绿色，1m 6s | ✅ 已截（run 50593572472） |

### 截图复现命令

```bash
# 图 4-1
git log --oneline --graph -32

# 图 5-1（本地）
npm test

# 图 6-2（线上；需带分享凭证）
curl -s "https://light-ledger-65417.app.workbuddy.host/health?sharecode=AJ3JZZCWBQ"
```

## 2. 失败阻断 / 恢复演练说明

本次未人为制造缺陷，使用的是开发过程中**真实发生的 CI 失败与修复恢复**（见第 3 节）：

- 失败：提交 `d907ace` 推送 `main` 后，GitHub Actions run #18（`50593513638`）在 `quality` 的 Typecheck 步骤失败（新增测试 `tests/unit/category-suggest.test.ts` 引用了尚未实现的 `QuickDraft.suggestedCategory` 与 `sanitizeSuggestedCategoryName`），`deploy` 任务因 `needs: quality` 被跳过，流水线红色阻断（图 7-2）。
- 恢复：随后提交 `b551921`（实现 AI 分类建议与导出）与 `b83f64e`（文档提交）重新触发 run #19（`50593572472`），`quality` 与 `deploy` 任务全部绿色，耗时 1m 6s（图 7-3）。
- 早期另有 3 次 `deploy` 任务因未配置部署 Secrets 在 “Check required secrets” 步骤失败（run `50588143192` / `50588321171` / `50588596515`），之后给 deploy 增加守卫：未配置 `SSH_HOST` / `SSH_USER` / `SSH_PRIVATE_KEY` 时只给出 warning 并跳过 SSH 步骤，不再误报失败。

### 备用方案：自有服务器 + Secrets 就绪后的 PR 阻断演练

若后续配置了自有服务器 Secrets（`SSH_HOST` / `SSH_USER` / `SSH_PRIVATE_KEY`），可按以下步骤再演练一次 PR 级阻断（非本次必需）：

1. 从 `main` 切分支：`git checkout -b demo/ci-failed`
2. 制造一处真实缺陷（例如把 `src/lib/budget.ts` 中 `if (spentCents > amountCents) return 'exceeded';` 改成 `>=`），提交并推送。
3. 对该分支发起 Pull Request，等 `CI / quality` 变红（`budgets.test.ts` 的「恰好等于预算不算超支」用例失败），确认 `deploy` 没有执行，截图存档。
4. 修复（`git revert <坏提交>`）并推送，等 CI 重新变绿后合并 PR、清理分支。

### 备用方案：手动回滚（自有服务器）

1. `cat /opt/light-ledger/current_tag`、`cat /opt/light-ledger/previous_tag` 查看当前与上一版本。
2. GitHub Actions → `Rollback` → Run workflow，`tag` 填 `previous` → 成功日志含 `回滚完成：线上当前版本 ...`。
3. 回滚后请求 `/health` 确认 `200 ok`。本地故障与恢复演练记录见 `docs/ops.md` 第 4 节（`/health` 503→200、SQLite 备份误删恢复、迁移版本跳过）。

## 3. CI/CD 记录时间线（真实记录）

| 事件 | 工作流 / Run 链接 | 提交 | 开始时间（UTC） | 结果 / 说明 |
|---|---|---|---|---|
| 失败被阻断（真实） | CI #18 · <https://github.com/hjiancheng/light-ledger/actions/runs/50593513638> | `d907ace` | 2026-12-20 06:54:03 | **Failure**，23s；job 156112384745 在 Typecheck 步骤失败（`tests/unit/category-suggest.test.ts` 报 `Property 'suggestedCategory' does not exist on type 'QuickDraft'` 等 8 处，`@/lib/llm` 缺少 `sanitizeSuggestedCategoryName`）；部署 job 156112479711 被跳过 |
| 修复后恢复 | CI #19 · <https://github.com/hjiancheng/light-ledger/actions/runs/50593572472> | `b83f64e`（修复实现 `b551921`） | 2026-12-20 06:54:46 | **Success**，1m 6s；`Lint, typecheck, test, build` 46s + `Deploy to server (SSH)` 4s（SSH 按守卫跳过）全部绿色；Annotations 2 warnings（Node 20 弃用提示 + 未配置 Secrets 跳过自动部署） |
| 成功流水线（最新） | CI #28 · <https://github.com/hjiancheng/light-ledger/actions/runs/51486196848> | `9df45af` | 2026-12-24 01:51:43 | **Success**，2m 8s；jobs：Lint, typecheck, test, build（36s）✅、E2E smoke (Playwright)（1m 9s）✅、Deploy to server (SSH)（3s，SSH 步骤 skipped）✅；Annotations 3 warnings 含“未配置部署 Secrets，本次跳过自动部署；配置 Secrets 后下一次 main 推送会自动部署”；随后 WorkBuddy 重新发布同步线上 |
| Uptime 探活 | Uptime · <https://github.com/hjiancheng/light-ledger/actions/runs/51486799005> | `main` | 2026-12-24 | **Success**；累计 16 次探活成功 |
| 早期守卫修复 | runs `50588143192` / `50588321171` / `50588596515` | — | 2026-12-20 | deploy 任务 “Check required secrets” 失败（尚未配置 Secrets）→ 增加守卫后不再失败 |

## 4. 线上访问与健康检查记录

| 项 | 值 |
|---|---|
| 线上地址 | `https://light-ledger-65417.app.workbuddy.host/?sharecode=AJ3JZZCWBQ`（WorkBuddy 托管发布，HTTPS；必须带完整分享链接访问） |
| `/health` | `https://light-ledger-65417.app.workbuddy.host/health?sharecode=AJ3JZZCWBQ` → `{"status":"ok","db":"ok","time":"2026-12-24T02:35:47.228Z"}` |
| 演示账号 | `demo@qingji.app / Demo12345` |
| 演示数据 | `npm run seed` 幂等写入：演示同学账号 + 5 条当月示例流水（生活费 +2000、地铁 -4、食堂午饭 -15、奶茶 -13、教材 -58）+ 1500 元总预算 |
| 数据持久化 | 线上实例使用 SQLite 文件（`DATABASE_PATH`，WAL 模式）；托管发布若重建实例，通过启动时 `migrate` + `seed` 恢复表结构与演示数据；自有 Docker 部署时挂载 `/app/data` 卷，重启后数据仍在（`docs/ops.md` 有备份/恢复演练记录） |
| 已知限制 | 未配置自有服务器 Secrets，SSH 自动部署任务按守卫跳过；当前生产由 WorkBuddy 托管发布承载 |