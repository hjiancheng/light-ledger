# 证据截图与 CI/CD 记录归档

> 对应《实训报告模板》第七章、第八章与 7 张必放截图。
> 截图统一放在本目录（`docs/evidence/`），文件名固定如下；**以下均为真实截图，不得用示意图或 P 图替代**。
> 说明：`responsive/` 子目录另存有 Playwright 真实浏览器在 375 / 768 / 1280 三个宽度下的白底主题页面截图（`login/transactions/add/stats/categories/settings` × 3 共 18 张），可用于报告移动端适配说明；它不替代下列 7 张必需截图。

## 1. 截图清单

| 图号 | 文件名 | 内容要求 | 状态 |
|---|---|---|---|
| 图 4-1 | `fig4-1-git-log.png` | Git 提交历史（小步提交、先测后改）：`git log --oneline --graph` 或 GitHub Commits 页面，能看到 `test: ... (red)` → `feat: ...` 交替 | ☐ 待截 |
| 图 5-1 | `fig5-1-tests-pass.png` | 本地 `npm test` 全部通过：能看到命令、`Test Files 21 passed`、`Tests 135 passed`（当前实际输出；截图时以当时真实输出为准） | ☐ 待截 |
| 图 6-1 | `fig6-1-home.png` | 线上系统首页（含浏览器地址栏公网 URL `http://<IP>:3000/...`）与页面实际内容 | ☐ 待线上部署后截 |
| 图 6-2 | `fig6-2-health.png` | 线上 `/health` 返回 `{"status":"ok","db":"ok"}`（浏览器或 curl 均可） | ☐ 待线上部署后截 |
| 图 7-1 | `fig7-1-ci-success.png` | GitHub Actions 成功运行：工作流名、`quality` 全部绿色步骤、`deploy` 步骤均通过 | ☐ 待首次部署后截 |
| 图 7-2 | `fig7-2-ci-failed.png` | 流水线失败被阻断：某个失败步骤（红色 ✗）与对应日志关键行；`deploy` 未执行/被跳过 | ☐ 待截（见下方演练步骤） |
| 图 7-3 | `fig7-3-recovered.png` | 修复后重新变绿，或 `Rollback` 工作流执行成功 / 回滚后线上 `/health` 正常 | ☐ 待截 |

## 2. 失败阻断 / 回滚演练步骤（拿到服务器与 Secrets 后执行）

**准备**：确认线上已成功部署一次（`fig7-1` 已截）。

### 方案 A：PR 失败被阻断 + 修复恢复（推荐，最稳）

1. 从 `main` 切分支：`git checkout -b demo/ci-failed`
2. 制造一处**真实缺陷**（例如把 `src/lib/budget.ts` 中 `if (spentCents > amountCents) return 'exceeded';` 改成 `>=`），提交并推送：
   ```bash
   git add -A && git commit -m "demo: introduce budget threshold bug for ci failure drill" && git push -u origin demo/ci-failed
   ```
3. 在 GitHub 上对该分支发起 Pull Request。
4. 等 `CI / quality` 变红（`budgets.test.ts` 的「恰好等于预算不算超支」用例失败），确认 `deploy` 没有执行。
5. 截图 PR Checks 页面（红色 ✗ + 失败步骤）→ 保存为 `fig7-2-ci-failed.png`。
6. 在同一分支修复（`git revert <坏提交>` 或直接改回），推送：
   ```bash
   git commit -am "fix: restore budget exceeded condition" && git push
   ```
7. 等 CI 变绿，截图 → `fig7-3-recovered.png`；合并 PR（若已设置分支保护，第 4 步时合并按钮应为禁用状态，可一并截入说明中）。
8. 清理分支：`git checkout main && git pull && git branch -d demo/ci-failed`。

> 说明：任务书「建议实施步骤 6」明确允许「有意提交一次会失败的改动」，这里制造的是真实的测试失败与真实的 CI 阻断，不是伪造记录。

### 方案 B：自动回滚 / 手动回滚演练（加分项证据）

1. 在服务器上已有上一版本：`cat /opt/light-ledger/current_tag`、`cat /opt/light-ledger/previous_tag`。
2. 手动回滚：GitHub Actions → `Rollback` → Run workflow，`tag` 填 `previous` → 运行成功后截图（含执行日志与 `回滚完成：线上当前版本 ...`）→ `fig7-3-recovered.png`。
3. 回滚后在本地/浏览器请求线上 `/health` 确认 `200 ok`。
4. 可选：临时合并一个会破坏 `/health` 的提交（如启动时抛错）观察 `deploy.sh` 日志中「自动回滚到上一版本」；该提交会留在 git 历史中，操作前先与老师确认或改用手动回滚。

## 3. CI/CD 记录时间线（真实填写）

> 完成上述操作后，把实际信息填入下表，供报告 7.2 / 7.3 / 8.5 使用。

| 事件 | 工作流 / Run 链接 | 提交 | 开始时间 | 结束时间 | 结果 / 说明 |
|---|---|---|---|---|---|
| 首次成功部署 | 待填 | 待填 | 待填 | 待填 | `quality` 通过 → `deploy` 成功 → `/health` 200 |
| 失败被阻断（PR） | 待填 | 待填 | 待填 | 待填 | `budgets.test.ts` 失败，`deploy` 未执行 |
| 修复后恢复 | 待填 | 待填 | 待填 | 待填 | CI 重新变绿并合并 / 回滚后 `/health` 200 |
| 回滚（可选） | 待填 | 待填 | 待填 | 待填 | 恢复至 `previous_tag`，耗时约 N 秒 |

## 4. 线上访问与健康检查记录

| 项 | 值 |
|---|---|
| 线上地址 | `http://<公网IP>:3000`（首次部署后更新） |
| `/health` | `{"status":"ok","db":"ok","time":"..."}`（待填实际输出） |
| 演示账号 | `demo@qingji.app / Demo12345` |
| 重启后数据仍在 | 待验证：`docker compose restart app` 后重新登录，记录仍在 |
