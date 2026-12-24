# 测试报告（本地运行记录）

> 记录时间：2026-12-20 · 环境：Windows（Git Bash）+ Node v22.23.4 + npm 10.9.9
> 说明：以下为本地实际执行命令与输出摘要；CI 中同一套 `npm test` 会自动运行。

## 1. 执行命令与结果

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `npm run lint` | ✅ 通过 | `eslint . --ext .ts,.tsx --max-warnings=0`，无 error/warning |
| `npm run typecheck` | ✅ 通过 | `tsc --noEmit`，无错误 |
| `npm test` | ✅ 通过 | `Test Files 21 passed (21)`、`Tests 135 passed (135)`、`Duration 12.90s` |
| `npm run build` | ✅ 通过 | Next.js 16.5.3（Turbopack）构建成功，生成 `/login`、`/transactions`、`/add`、`/stats`、`/categories`、`/settings`、`/health`、`/api/[...path]` 等路由 |
| `PW_CHANNEL=chrome npx playwright test` | ✅ 通过 | `5 passed (11.1s)`：4 条功能冒烟（smoke.spec.ts：白底主题/焦点 + 支付方式分布、AI 快记建议分类、懒人一键识别保存并自动带出微信支付、设置页开关）+ 1 条 375/768/1280 三宽度截图回归（responsive.spec.ts）；CI 中以 `npm run test:e2e`（Playwright Chromium）执行 |
| `PW_CHANNEL=chrome npx playwright test -c playwright.llm.config.ts` | ✅ 通过 | `3 passed (7.4s)`：真实大模型模式（本地 OpenAI 兼容桩）：模型编造 2025-06-11 → 归一化为今天 → 「识别并保存」后当期账单可见；`category=其他 + suggestNewCategory` 一键新建分类并保存、收入入账；模型返回 `paymentChannel=alipay` → 行显示支付宝徽标、按支付方式筛选、统计页支付方式分布 |

`npm test` 摘要（节选）：

```
 ✓ tests/unit/money.test.ts (6 tests)
 ✓ tests/unit/budget.test.ts (6 tests)
 ✓ tests/unit/csv.test.ts (3 tests)
 ✓ tests/unit/llm-rules.test.ts (8 tests)
 ✓ tests/integration/auth.test.ts (8 tests)
 ✓ tests/integration/transactions.test.ts (10 tests)
 ✓ tests/integration/budgets.test.ts (6 tests)
 ✓ tests/integration/stats-export.test.ts (5 tests)
 ✓ tests/integration/ai-parse.test.ts (13 tests)
 ✓ tests/integration/transactions.test.ts (11 tests)
 ✓ tests/integration/health-errors.test.ts (2 tests)
 ✓ tests/integration/security.test.ts (7 tests)
 ✓ tests/unit/ai-analysis.test.ts (6 tests)
 ✓ tests/integration/ai-analyze.test.ts (7 tests)
 ✓ tests/unit/category-suggest.test.ts (10 tests)
 ✓ tests/integration/category-suggest.test.ts (7 tests)
 ✓ tests/unit/ai-key-crypto.test.ts (4 tests)
 ✓ tests/integration/ai-settings.test.ts (13 tests)
 ✓ tests/unit/migrations.test.ts (2 tests)
 ✓ tests/unit/backup.test.ts (3 tests)

 ✓ tests/unit/llm-normalize.test.ts (3 tests)
 ✓ tests/unit/payment-channel.test.ts (5 tests)

 Test Files  21 passed (21)
      Tests  135 passed (135)
```

> 截图（报告图 5-1）建议在终端中执行 `npm test` 后截取「✓ / Test Files / Tests」四行与命令本身；若在 CI 中截图，可在 Actions 的 `Automated tests` 步骤日志中截取同样区域。

## 2. 测试清单（按报告 5.1 表格口径）

| 序号 | 测试文件 / 用例 | 覆盖的核心流程 | 类型 | 本地通过 | 接入 CI |
|---|---|---|---|---|---|
| 1 | `tests/unit/money.test.ts`（6） | 金额字符串→整数分解析、0.1+0.2 精度、非法金额拒绝、格式化 | 单元 | ✅ | ✅ |
| 2 | `tests/unit/budget.test.ts`（6） | 预算状态机阈值（79.99%/80%/100%/100.01%）、Asia/Shanghai 跨日/跨月、闰年天数 | 单元 | ✅ | ✅ |
| 3 | `tests/unit/csv.test.ts`（3） | UTF-8 BOM、表头含「支付方式」列、CSV 转义、公式注入防护（= + - @ / Tab / CR） | 单元 | ✅ | ✅ |
| 4 | `tests/unit/llm-rules.test.ts`（8） | AI 规则桩：金额/分类/日期/收入识别、通用收入表达（收入/入账/到账/赚了 → 收入「其他」）、支出不误判、无法识别回退 `low_confidence`、超限金额拒绝 | 单元 | ✅ | ✅ |
| 5 | `tests/integration/auth.test.ts`（8） | 注册/登录/登出、弱密码与重复邮箱、Cookie 属性、未登录 401、登录限流 429、默认分类 | 接口 | ✅ | ✅ |
| 6 | `tests/integration/transactions.test.ts`（11） | 分类 CRUD/409、交易 CRUD、金额边界、筛选分页、LIKE 转义、非法日期、**越权 404**；**支付方式**创建/编辑/清空/不传保持/非法 400、列表按渠道与 `none` 筛选、汇总随筛选变化 | 接口 | ✅ | ✅ |
| 7 | `tests/integration/budgets.test.ts`（6） | 预算 upsert、状态流转（79.9%→80%→100%→100.01%）、收入/上月不计入、修改删除交易同步、隔离 | 接口 | ✅ | ✅ |
| 8 | `tests/integration/stats-export.test.ts`（5） | 空月补零、分类占比、每日趋势、隔离；**支付方式分布 `byChannel`（金额/笔数/占比/排序）**；CSV BOM/表头（含支付方式）/公式注入/按渠道筛选/文件名 | 接口 | ✅ | ✅ |
| 9 | `tests/integration/ai-parse.test.ts`（13） | 规则桩成功不落库、低置信回退、「我今天收入了30块」识别为收入/其他并可保存、**微信/支付宝/花呗/校园卡/现金渠道识别与未提到为 null**；假 OpenAI 服务验证成功解析、过期日期纠偏、超时、上游 500、非 JSON、缺字段、未知分类映射、限流 429、Key 不泄露；**真实模型 `paymentChannel` 读取与缺失/非法时按原文兜底** | 接口 | ✅ | ✅ |
| 10 | `tests/integration/health-errors.test.ts`（2） | `/health` 200 真实查库；数据库不可用 503 且不泄露路径 | 接口 | ✅ | ✅ |
| 11 | `tests/integration/security.test.ts`（7） | 未知 API 返回 JSON 404、未捕获异常 500 无堆栈泄露、`/api/status` 不泄露环境变量、安全响应头（含 HSTS）配置；CSRF：跨站 Origin / cross-site 写请求 403、同源与无 Origin 正常、登录 CSRF 防护、反向代理场景（`Sec-Fetch-Site: same-origin` / `APP_URL` / `TRUSTED_ORIGINS` 放行，同站跨源仍拒绝） | 接口 / 单元 | ✅ | ✅ |
| 12 | `tests/unit/ai-analysis.test.ts`（6） | 账单分析规则：健康/预警/超支入不敷出、未设预算、空月份「待记录」、评分 0–100 边界 | 单元 | ✅ | ✅ |
| 13 | `tests/integration/ai-analyze.test.ts`（7） | AI 账单分析：聚合事实正确且不泄露备注、用户隔离、参数/401/限流 429；假 OpenAI 服务验证成功（仅发聚合事实）、上游 500、超时、非 JSON → 规则兜底 | 接口 | ✅ | ✅ |
| 14 | `tests/unit/category-suggest.test.ts`（10） | AI 分类建议：健身房/药店/话费/猫粮/快递等建议规则；已有分类直接命中；自定义分类名优先；被删除的默认分类可建议补建；默认分类重命名后按 `systemKey` 仍命中且不误建议；建议名清洗；规则金额/日期/收入/低置信回归 | 单元 | ✅ | ✅ |
| 15 | `tests/integration/category-suggest.test.ts`（7） | 建议不落库 → 创建「运动健身」→ 再解析直接命中并保存交易；用户隔离；重命名默认分类「餐饮→吃饭」后 AI 仍命中、删除后建议补建「餐饮」；真实模型 `suggestNewCategory` 建议、`其他 + suggestNewCategory` 建议、已存在则直接选用、非法建议忽略 | 接口 | ✅ | ✅ |
| 16 | `tests/unit/ai-key-crypto.test.ts`（4） | API Key 加解密往返、随机 IV、密文不含明文、篡改/密钥变更解密失败返回 null、脱敏只显示末 4 位 | 单元 | ✅ | ✅ |
| 17 | `tests/integration/ai-settings.test.ts`（13） | 默认状态、保存/更新/清除设置、预设白名单地址、自定义 Base URL 与模型校验、**自定义域名白名单**、用户隔离、密文入库且明文不入响应、用户 Key 覆盖 `LLM_MOCK=1` 驱动 AI 快记与账单分析、测试连接成功/失败与**限流 429**、**暂停/恢复大模型开关（暂停后仅走本地规则、禁止测试、保留 Key）** | 接口 | ✅ | ✅ |
| 18 | `tests/unit/migrations.test.ts`（2） | 全新库 `migrate` 记录 4 个版本且第二次全部跳过；旧库（无 `system_key`/`enabled`/`payment_channel` 列）经 `openDb()` 自动补列并回填默认分类标识，AI 设置默认 `enabled=1`，历史交易 `payment_channel=''` 且内容不变，迁移只记录一次 | 单元 | ✅ | ✅ |
| 19 | `tests/unit/backup.test.ts`（3） | `VACUUM INTO` 快照含已提交数据且 `integrity_check=ok`；同秒备份自动追加序号；超保留份数清理最旧；恢复覆盖目标并清理 `-wal/-shm`；损坏备份拒绝恢复 | 单元 | ✅ | ✅ |
| 20 | `tests/e2e/smoke.spec.ts` + `tests/e2e/responsive.spec.ts`（5 条） | 真实浏览器：白底主题 + 旧提示移除 + Tab 焦点可见性；AI 快记「健身房 30」→ 一键新建「运动健身」→ 保存入账；懒人模式「昨天 奶茶 9」→ 点「识别并保存」直接入账且显示本地规则识别徽标；设置页保存 Key → 暂停（记一笔页显示「本地规则 · 已暂停大模型」且仍可代填）→ 重新开启 → 清除；375 / 768 / 1280 三宽度无横向滚动并截图留档至 `docs/evidence/responsive/`（18 张） | E2E（Playwright） | ✅ | ✅（job `e2e`） |
| 21 | `tests/unit/llm-normalize.test.ts`（3） | 真实大模型输出归一化：编造 2025-06-11 → 今天、昨天/明天保留、缺失回落今天；`category:"其他" + suggestNewCategory` 附带建议、已存在直接选用、精确命中忽略；日期边界 `isAcceptableLlmDate` | 单元 | ✅ | ✅ |
| 22 | `tests/e2e-llm/save.spec.ts`（3 条，配置 `playwright.llm.config.ts`） | 真实大模型模式（本地 OpenAI 兼容桩 9392）：首屏即「大模型识别 · 服务器默认」；模型返回 2025-06-11 → 识别并保存后 `/transactions` 当月行可见且日期为今天；`其他 + 运动健身` 一键自动建类入账；收入入账；模型返回 `paymentChannel=alipay` → 行显示支付宝徽标、按支付方式筛选、统计页支付方式分布 | E2E（Playwright） | ✅ | ✅（job `e2e` 追加步骤） |
| 23 | `tests/unit/payment-channel.test.ts`（5） | 支付渠道关键词识别（微信/支付宝/花呗/校园卡/银行卡/现金/其他支付）、英文词边界不误判（wxid/alipayx）、多渠道优先级、`normalizePaymentChannel` 接受 id/中文标签/未知回落空、`paymentChannelLabel` 未记录显示 | 单元 | ✅ | ✅ |

## 3. 真实缺陷与回归

开发过程中有 3 个缺陷被测试真实捕获（详见 `AI_LOG.md` 翻车记录）：

1. 导出接口未带 `month` 时文件名错误（期望 `light-ledger-all.csv`，实际 `light-ledger-2026-12.csv`）→ 修复后 46 项通过（提交 `fd96d76`）。
2. AI 规则桩金额提取正则缺少边界，把 `9999999` 截成 `999999` → 修复后 61 项通过（提交 `6795995`）。
3. 真实大模型把 `occurredAt` 编造成 `2025-06-11`，记录被存进 2025-06 而从当月账单"消失" → 提示词注入今天 + 服务端日期区间校验 + 跨月跳转；修复后 127 项通过（提交 `2597e3b`）。

## 4. 其他验证记录

- **种子脚本幂等**：`npm run seed` 连跑两次，第二次输出「已存在」，数据库无重复用户/收支/预算（演示账号 `demo@qingji.app`）。
- **生产模式冒烟**（本地 `next start`）：`GET /health` → `200 {"status":"ok","db":"ok",...}`；`GET /` 未登录 → 307 跳转 `/login`；`POST /api/auth/login` 演示账号 → 200；`GET /api/transactions?month=2026-12` → 200 含 5 条种子数据；`POST /api/ai/parse {"text":"午饭 15"}` → 200 草稿；`GET /api/export/transactions?month=2026-12` → CSV 带 BOM。
- **故障演练**：见 `docs/ops.md` 第 4 节（`/health` 返回 503 并恢复）。
- **备份 / 恢复演练**：见 `docs/ops.md` 第 4.2 节（临时库 `npm run backup` → 删除全部用户模拟误删 1→0 → `npm run restore` → 用户数恢复为 1，`integrity_check=ok`）。
- **迁移版本演练**：见 `docs/ops.md` 第 4.3 节（`schema_migrations` 记录 3 个版本；重复执行跳过 3 个；本地库已回填 `system_key` 与 `enabled`）。
- **响应式截图留档**：`docs/evidence/responsive/` 下 18 张真实浏览器截图（login / transactions / add / stats / categories / settings × 375 / 768 / 1280）。
