# 测试报告（本地运行记录）

> 记录时间：2026-12-20 · 环境：Windows（Git Bash）+ Node v22.23.4 + npm 10.9.9
> 说明：以下为本地实际执行命令与输出摘要；CI 中同一套 `npm test` 会自动运行。

## 1. 执行命令与结果

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `npm run lint` | ✅ 通过 | `eslint . --ext .ts,.tsx --max-warnings=0`，无 error/warning |
| `npm run typecheck` | ✅ 通过 | `tsc --noEmit`，无错误 |
| `npm test` | ✅ 通过 | `Test Files 17 passed (17)`、`Tests 104 passed (104)`、`Duration 9.92s` |
| `npm run build` | ✅ 通过 | Next.js 16.5.3（Turbopack）构建成功，生成 `/login`、`/transactions`、`/add`、`/stats`、`/categories`、`/settings`、`/health`、`/api/[...path]` 等路由 |

`npm test` 摘要（节选）：

```
 ✓ tests/unit/money.test.ts (6 tests)
 ✓ tests/unit/budget.test.ts (6 tests)
 ✓ tests/unit/csv.test.ts (3 tests)
 ✓ tests/unit/llm-rules.test.ts (6 tests)
 ✓ tests/integration/auth.test.ts (8 tests)
 ✓ tests/integration/transactions.test.ts (10 tests)
 ✓ tests/integration/budgets.test.ts (6 tests)
 ✓ tests/integration/stats-export.test.ts (5 tests)
 ✓ tests/integration/ai-parse.test.ts (9 tests)
 ✓ tests/integration/health-errors.test.ts (2 tests)
 ✓ tests/integration/security.test.ts (4 tests)
 ✓ tests/unit/ai-analysis.test.ts (6 tests)
 ✓ tests/integration/ai-analyze.test.ts (7 tests)
 ✓ tests/unit/category-suggest.test.ts (8 tests)
 ✓ tests/integration/category-suggest.test.ts (5 tests)
 ✓ tests/unit/ai-key-crypto.test.ts (4 tests)
 ✓ tests/integration/ai-settings.test.ts (9 tests)

 Test Files  17 passed (17)
      Tests  104 passed (104)
```

> 截图（报告图 5-1）建议在终端中执行 `npm test` 后截取「✓ / Test Files / Tests」四行与命令本身；若在 CI 中截图，可在 Actions 的 `Automated tests` 步骤日志中截取同样区域。

## 2. 测试清单（按报告 5.1 表格口径）

| 序号 | 测试文件 / 用例 | 覆盖的核心流程 | 类型 | 本地通过 | 接入 CI |
|---|---|---|---|---|---|
| 1 | `tests/unit/money.test.ts`（6） | 金额字符串→整数分解析、0.1+0.2 精度、非法金额拒绝、格式化 | 单元 | ✅ | ✅ |
| 2 | `tests/unit/budget.test.ts`（6） | 预算状态机阈值（79.99%/80%/100%/100.01%）、Asia/Shanghai 跨日/跨月、闰年天数 | 单元 | ✅ | ✅ |
| 3 | `tests/unit/csv.test.ts`（3） | UTF-8 BOM、CSV 转义、公式注入防护（= + - @ / Tab / CR） | 单元 | ✅ | ✅ |
| 4 | `tests/unit/llm-rules.test.ts`（6） | AI 规则桩：金额/分类/日期/收入识别、无法识别回退 `low_confidence`、超限金额拒绝 | 单元 | ✅ | ✅ |
| 5 | `tests/integration/auth.test.ts`（8） | 注册/登录/登出、弱密码与重复邮箱、Cookie 属性、未登录 401、登录限流 429、默认分类 | 接口 | ✅ | ✅ |
| 6 | `tests/integration/transactions.test.ts`（10） | 分类 CRUD/409、交易 CRUD、金额边界、筛选分页、LIKE 转义、非法日期、**越权 404** | 接口 | ✅ | ✅ |
| 7 | `tests/integration/budgets.test.ts`（6） | 预算 upsert、状态流转（79.9%→80%→100%→100.01%）、收入/上月不计入、修改删除交易同步、隔离 | 接口 | ✅ | ✅ |
| 8 | `tests/integration/stats-export.test.ts`（5） | 空月补零、分类占比、每日趋势、隔离；CSV BOM/表头/公式注入/筛选/文件名 | 接口 | ✅ | ✅ |
| 9 | `tests/integration/ai-parse.test.ts`（9） | 规则桩成功不落库、低置信回退；假 OpenAI 服务验证成功解析、超时、上游 500、非 JSON、缺字段、未知分类映射、限流 429、Key 不泄露 | 接口 | ✅ | ✅ |
| 10 | `tests/integration/health-errors.test.ts`（2） | `/health` 200 真实查库；数据库不可用 503 且不泄露路径 | 接口 | ✅ | ✅ |
| 11 | `tests/integration/security.test.ts`（4） | 未知 API 返回 JSON 404、未捕获异常 500 无堆栈泄露、`/api/status` 不泄露环境变量、安全响应头配置 | 接口 / 单元 | ✅ | ✅ |
| 12 | `tests/unit/ai-analysis.test.ts`（6） | 账单分析规则：健康/预警/超支入不敷出、未设预算、空月份「待记录」、评分 0–100 边界 | 单元 | ✅ | ✅ |
| 13 | `tests/integration/ai-analyze.test.ts`（7） | AI 账单分析：聚合事实正确且不泄露备注、用户隔离、参数/401/限流 429；假 OpenAI 服务验证成功（仅发聚合事实）、上游 500、超时、非 JSON → 规则兜底 | 接口 | ✅ | ✅ |
| 14 | `tests/unit/category-suggest.test.ts`（8） | AI 分类建议：健身房/药店/话费/猫粮/快递等建议规则；已有分类直接命中；自定义分类名优先；被删除的默认分类可建议补建；建议名清洗（空值/过长/特殊字符/「其他」） | 单元 | ✅ | ✅ |
| 15 | `tests/integration/category-suggest.test.ts`（5） | 建议不落库 → 创建「运动健身」→ 再解析直接命中并保存交易；用户隔离；真实模型 `suggestNewCategory` 建议、已存在则直接选用、非法建议忽略 | 接口 | ✅ | ✅ |
| 16 | `tests/unit/ai-key-crypto.test.ts`（4） | API Key 加解密往返、随机 IV、密文不含明文、篡改/密钥变更解密失败返回 null、脱敏只显示末 4 位 | 单元 | ✅ | ✅ |
| 17 | `tests/integration/ai-settings.test.ts`（9） | 默认状态、保存/更新/清除设置、预设白名单地址、自定义 Base URL 与模型校验、用户隔离、密文入库且明文不入响应、用户 Key 覆盖 `LLM_MOCK=1` 驱动 AI 快记与账单分析、测试连接成功/失败 | 接口 | ✅ | ✅ |

## 3. 真实缺陷与回归

开发过程中有 2 个缺陷被测试真实捕获（详见 `AI_LOG.md` 翻车记录）：

1. 导出接口未带 `month` 时文件名错误（期望 `light-ledger-all.csv`，实际 `light-ledger-2026-12.csv`）→ 修复后 46 项通过（提交 `fd96d76`）。
2. AI 规则桩金额提取正则缺少边界，把 `9999999` 截成 `999999` → 修复后 61 项通过（提交 `6795995`）。

## 4. 其他验证记录

- **种子脚本幂等**：`npm run seed` 连跑两次，第二次输出「已存在」，数据库无重复用户/收支/预算（演示账号 `demo@qingji.app`）。
- **生产模式冒烟**（本地 `next start`）：`GET /health` → `200 {"status":"ok","db":"ok",...}`；`GET /` 未登录 → 307 跳转 `/login`；`POST /api/auth/login` 演示账号 → 200；`GET /api/transactions?month=2026-12` → 200 含 5 条种子数据；`POST /api/ai/parse {"text":"午饭 15"}` → 200 草稿；`GET /api/export/transactions?month=2026-12` → CSV 带 BOM。
- **故障演练**：见 `docs/ops.md` 第 4 节（`/health` 返回 503 并恢复）。
