# 轻记 LightLedger — 产品规格说明书（spec.md）

| 项目 | 内容 |
|---|---|
| 产品名称 | 轻记 LightLedger |
| 版本 | v1.0（2026-12-20） |
| 选题方向 | 效率工具 |
| 仓库 | <https://github.com/hjiancheng/light-ledger> |
| 适用对象 | 大学生（个人生活费管理） |

---

## 1. 定位与痛点

**一句话定位**：为没有记账习惯的大学生提供「一句话记一笔、月底知道钱花哪了」的轻量生活费记账 Web 应用。

**痛点（150 字以内）**：大学生生活费按月到手，花到月底才发现超支；手工记账要选分类、算金额，麻烦到坚持不下来；记账 App 广告多、功能臃肿、数据不在自己手里，校园场景用不上。轻记把「记一笔」压缩成一句话或三步点选，自动汇总预算与统计。

---

## 2. 用户与用户故事

| 编号 | 角色 | 用户故事 | 优先级 |
|---|---|---|---|
| US-01 | 游客 | 我想先看到产品是做什么的，再决定是否注册 | P1 |
| US-02 | 新用户 | 我想用邮箱和密码注册账号，并能立刻登录开始记账 | P0 |
| US-03 | 记账用户 | 我想用一句话（如「午饭 15」）快速生成一笔草稿，确认后保存 | P0 |
| US-04 | 记账用户 | 我想按月查看自己的收支明细，并按类型、分类、关键词筛选 | P0 |
| US-05 | 预算用户 | 我想给本月设置总预算和分类预算，在接近或超过预算时收到提醒 | P0 |
| US-06 | 回访用户 | 我想看到当月收支汇总、分类占比和每日趋势，并能导出 CSV 对账 | P0 |
| US-07 | 任意用户 | 我希望只能看到自己的数据，别人不能查看或修改我的账单 | P0 |

---

## 3. 范围

### 3.1 In Scope（本期必做）

1. **登录 / 注册页**：邮箱 + 密码注册、登录、登出；未登录访问业务页跳转登录页。
2. **记一笔**：金额、类型（支出 / 收入）、分类、日期、备注；顶部「一句话快记」输入框（亮点入口）。
3. **账单列表**：筛选条（月份、类型、分类、关键词）、汇总条（收入 / 支出 / 结余）、列表、分页、删除二次确认、导出按钮、空状态。
4. **统计与预算页**：当月汇总、分类占比图、每日支出趋势图；总预算 / 分类预算设置与三色预算条。
5. **账号与数据隔离**：所有业务接口必须登录；每条数据按 `user_id` 隔离。
6. **`/health` 健康检查**与统一错误响应、404 / 500 页面。

### 3.2 Out of Scope（本期明确不做）

多币种与汇率、共享账本 / 家庭账本、银行卡或支付账单导入、AI 自学习分类、预算结转、原生 App / 小程序、管理员后台与社区功能、退款/冲正流程、多因素认证。

---

## 4. 功能需求（FR）

### FR-1 注册 / 登录 / 登出

- 输入：邮箱（合法格式、≤254 字符）、密码（≥8 位，且同时含字母和数字）、昵称（可选，≤20 字符）。
- 密码使用 `bcrypt`（cost ≥ 10）或 Node 内置 `scrypt` 加盐存储，任何日志与响应不出现明文密码或哈希。
- 登录成功创建会话：生成 32 字节随机 token，数据库只存其 SHA-256 哈希；Cookie 名 `qj_session`，属性 `HttpOnly`、`SameSite=Lax`、`Path=/`、`Max-Age=7 天`，`NODE_ENV=production` 且 `APP_URL` 为 https 时加 `Secure`。
- 会话有效期 7 天（`SESSION_TTL_DAYS`）；登出删除数据库会话并清 Cookie。
- 未登录访问页面（`/transactions`、`/stats` 等）302 跳转 `/login`；访问业务 API 返回 `401 UNAUTHENTICATED`。
- 登录限流：同一 `IP + 邮箱` 每 1 分钟最多 5 次失败尝试，超出返回 `429 RATE_LIMITED`；第 6 次起即便密码正确也拒绝，1 分钟后恢复（内存计数即可，重启清零）。
- 注册邮箱唯一，不区分大小写；重复返回 `409 EMAIL_TAKEN`。

### FR-2 交易记录（收支 CRUD）

- 字段：`type`（`expense` | `income`）、`amount`、`categoryId`、`note`（≤100 字符，可为空）、`occurredAt`（`YYYY-MM-DD`，默认按 Asia/Shanghai 的今天）。
- **金额规则**：必须 > 0、≤ 999,999.99、最多两位小数；数据库以整数「分」存储（`amount_cents`，上限 99,999,999）。
  - 输入接受数字或字符串（如 `15`、`"15.5"`、`"15.55"`、`"15.55"` 前后空白忽略）；拒绝 `0`、负数、`1.234`、`1e3`、`NaN`、超上限值，错误码 `400 VALIDATION_ERROR`。
  - 解析必须按字符串做「元 → 分」，禁止 `parseFloat(x) * 100`；`0.1 + 0.2` 类计算全部在整数分上进行。
  - 展示形如 `¥15.55`；负号仅用于「结余」为负时。
- 分类必须属于当前用户，且分类的 `type` 必须与交易的 `type` 一致，否则 `400 CATEGORY_TYPE_MISMATCH`；分类不存在或属于他人返回 `404 CATEGORY_NOT_FOUND`。
- 列表查询参数：`month`（`YYYY-MM`，按 `occurred_at` 归属月份，时区无关，因为日期已是 Asia/Shanghai 自然日）、`type`、`categoryId`、`q`（对 `note` 模糊匹配，`LIKE` 转义 `%` `_`）、`page`（默认 1）、`pageSize`（默认 20，最大 100）。
- 默认排序：`occurred_at DESC, id DESC`。
- 列表响应附带当前筛选条件下的汇总：`summary: { incomeCents, expenseCents, netCents }`。
- 只能查看 / 修改 / 删除本人的交易；访问他人交易统一 `404 TRANSACTION_NOT_FOUND`（不泄露资源是否存在）。
- 删除为物理删除；删除后列表与统计立即反映。

### FR-3 分类

- 每个用户注册时自动获得默认分类：支出（餐饮、交通、购物、学习、娱乐、其他），收入（生活费、兼职、奖学金、其他）。
- 默认分类与自定义分类行为一致：可改名、可删除（仅当未被任何交易引用）。
- 新增 / 改名：`name` 1–20 字符、去首尾空白；同一用户同类型下不允许重名（不区分大小写），冲突 `409 CATEGORY_EXISTS`。
- 删除被交易引用的分类：`409 CATEGORY_IN_USE`；删除预算引用的分类时预算级联删除（`ON DELETE CASCADE`）。
- 不允许把分类的 `type` 改来改去（本期不提供修改 `type`）。

### FR-4 月度预算与提醒

- 预算维度：`(user_id, month, category_id)`，其中 `category_id IS NULL` 表示当月总预算；`month` 格式 `YYYY-MM`。
- 金额规则同 FR-2（>0，≤999,999.99，整数分）。
- 同一用户同月同一维度仅一条预算（新增用 `PUT` 幂等 upsert）。
- 已用金额：总预算 = 当月该用户全部 `expense` 交易的 `amount_cents` 之和；分类预算 = 当月该分类下 `expense` 之和。**收入不消耗预算。**
- 状态机（`spent` 为已用金额，`amount` 为预算金额）：
  - `spent === 0 && 无预算` → `no_budget`（无预算时 `amountCents = null`，不计百分比）。
  - `spent / amount < 80%` → `normal`。
  - `80% ≤ spent / amount ≤ 100%` → `warning`。
  - `spent / amount > 100%` → `exceeded`。**支出恰好等于预算不算超支**（浮点误差不允许出现，用交叉相乘比较整数：`spent * 100 >= amount * 80`、`spent > amount`）。
- 月份归属：按 `occurred_at` 的 `YYYY-MM` 前缀统计（用户在 Asia/Shanghai 自然日录入）；「今天」取 `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })`，不依赖服务器本地时区。
- 接口：`GET /api/budgets?month=YYYY-MM` 返回该月所有预算（含总预算与分类预算）及计算出的 `spentCents`、`status`、`percent`（保留一位小数；总预算无上限时 `percent=null`）。
- 前端：记一笔页与账单列表页顶部展示当月总预算进度条（三色：normal 绿 / warning 橙 / exceeded 红），并显示「已用 / 预算」金额。

### FR-5 统计

- `GET /api/stats?month=YYYY-MM` 返回：
  - `incomeCents`、`expenseCents`、`netCents`（收入 − 支出，可为负）；
  - `byCategory`：当月支出按分类聚合，`[{ categoryId, name, amountCents, percent }]`，按金额降序；`percent` 为该分类占当月总支出百分比（保留一位小数，0–100）；当月无支出时为空数组；
  - `daily`：当月每一天（1 号到月末）的支出合计 `{ date: 'YYYY-MM-DD', expenseCents }`，无交易的日期补 0；2 月按实际天数（闰年 29 天）；
  - 仅统计当前用户、当前月；无数据时各项为 0 / 空数组，不出现 `NaN` 或 500。
- 统计页展示：三个汇总卡片、分类占比（横向条形或饼图，依赖最少方案）、每日趋势（柱状或折线）。金额带 `¥` 且两位小数；空数据显示空状态文案。

### FR-6 CSV 导出

- `GET /api/export/transactions` 接受与列表相同的 `month / type / categoryId / q` 筛选参数（忽略分页，导出全部匹配记录，按 `occurred_at DESC, id DESC`）。
- 响应：`Content-Type: text/csv; charset=utf-8`，`Content-Disposition: attachment; filename="light-ledger-YYYY-MM.csv"`（无 `month` 时为 `light-ledger-all.csv`）。
- 内容：UTF-8 带 BOM（`\uFEFF`）；表头 `日期,类型,分类,金额(元),备注`；类型显示 `支出` / `收入`；金额显示两位小数（如 `15.50`）；字段含逗号/引号/换行时按 CSV 规则双引号包裹并双写引号。
- **公式注入防护**：对 `备注`、`分类` 等文本字段，若首字符为 `=`、`+`、`-`、`@`、制表符或回车，则在前面加一个英文单引号 `'`。
- 仅导出当前用户数据；未登录 401。

### FR-7 亮点：AI 一句话记账

- `POST /api/ai/parse`，请求体 `{ "text": "午饭 15" }`。
- 输入校验：`text` 为 1–200 字符（去首尾空白后非空），超出 `400 VALIDATION_ERROR`；未登录 `401`。
- 限流：每用户滚动 1 小时最多 20 次成功或失败的解析请求（统计 `ai_calls` 表），超出返回 `429 AI_RATE_LIMITED`。
- 处理流程：服务端调用 OpenAI 兼容接口（默认 DeepSeek：`POST {LLM_BASE_URL}/chat/completions`，`model=LLM_MODEL`），`temperature=0`，要求模型只输出 JSON：`{ "type": "expense|income", "amount": "15.00", "category": "餐饮", "occurredAt": "YYYY-MM-DD", "note": "午饭", "confidence": 0.9 }`。
- 超时：`AbortController` 控制，默认 `LLM_TIMEOUT_MS=8000`（测试可注入更小值）。
- 服务端校验与归一化：`type` 必须合法；`amount` 按字符解析为整数分且落在合法区间；`occurredAt` 非法则取今天；`category` 必须命中当前用户该类型的分类名，否则映射到「其他」；`confidence` 取 0–1。
- **兜底返回**（HTTP 200，不落库）：
  - `{ "ok": false, "fallback": true, "reason": "timeout" }` — 超过超时时间或 `AbortError`
  - `{ "ok": false, "fallback": true, "reason": "upstream_error" }` — 网络错误或上游非 2xx
  - `{ "ok": false, "fallback": true, "reason": "invalid_output" }` — 非 JSON / 缺字段 / 字段非法
  - `{ "ok": false, "fallback": true, "reason": "low_confidence" }` — 无法识别金额或 `confidence < 0.5`
- 成功返回（HTTP 200，**不写 transactions 表**）：`{ "ok": true, "draft": { "type", "amountCents", "categoryId", "categoryName", "occurredAt", "note", "confidence" } }`。
- `LLM_MOCK=1`（默认值）：不访问外网，使用本地规则桩——正则提取金额（`15`、`15.5`、`¥15`、`15块`）+ 关键词分类 + 「今天 / 昨天」日期；无法提取金额返回 `low_confidence`。保证本地/CI/离线演示稳定。
- 每次请求写一条 `ai_calls`（`user_id`、`ok`、`fallback_reason`、`latency_ms`、`created_at`），**不保存用户输入原文**。
- 环境变量 `LLM_API_KEY` 仅服务端读取，不写入任何响应、日志、前端 bundle。
- 前端：记一笔页「一句话快记」输入框。成功 → 用 `draft` 预填下方表单并提示「AI 已填好，请确认后保存」；回退 → Toast/提示对应原因，打开空白手工表单并保留用户原文在输入框，用户可继续手填。

### FR-8 健康检查

- `GET /health` 无需鉴权。
- 正常：`200 { "status": "ok", "db": "ok", "time": "<ISO 时间>" }`，其中 `db` 必须执行真实查询（如 `SELECT 1`）。
- 数据库不可用：`503 { "status": "error", "db": "fail", "time": "<ISO 时间>" }`。
- 响应不包含环境变量、路径、版本明细等敏感信息（版本可另设 `/api/status` 只读返回 `version` / `uptimeSeconds`）。

### FR-9 AI 自动账单分析（扩展）

- `POST /api/ai/analyze`，请求体 `{ "month": "YYYY-MM" }`（必填；格式非法 400；未登录 401）。
- 服务端只聚合当前用户当前月指标：收入 / 支出 / 结余 / 储蓄率、支出分类占比 Top3、日均支出、单日最高支出、总预算与分类预算状态、上月支出与环比；**不发送交易备注等原文**。
- 响应：`{ ok, month, source: "llm" | "rules", fallback, reason?, analysis: { score, level, headline, summary, insights: [{label, text, tone}], suggestions: [string] }, facts }`。
- 本地规则分析永远可用：0–100 财务健康度评分与等级（优秀 / 良好 / 注意 / 预警 / 待记录），1–5 条洞察与 1–4 条建议；空月份返回「待记录」说明与引导。
- 配置 DeepSeek 后由模型基于上述事实生成 `summary / insights / suggestions`（zod 校验，仅允许引用给定事实，不编造金额）；模型超时（8s）/ 上游失败 / 非 JSON / 字段非法一律回退本地规则分析（`source:"rules", fallback:true, reason`），响应仍为 HTTP 200。
- 与 FR-7 共用每用户每小时 AI 限流（默认 20 次）与 `ai_calls` 记录（不保存用户原文与 Key）。
- 前端：统计页进入即自动生成，展示评分徽章、结论摘要、洞察卡片与建议列表，并提供「重新分析」；回退或规则模式时在卡片内明显标注来源。

### FR-10 自定义分类与 AI 分类建议（扩展）

- 分类管理页 `/categories`（需登录）：支出 / 收入分类切换；新增（1–20 字、同类型不重名 409）、重命名、删除（被交易引用 409 `CATEGORY_IN_USE`，预算级联删除）；默认与自定义分类都带「默认 / 自定义」标识，均可管理。
- 「记一笔」页分类选择旁提供「＋ 新建分类」与「管理」入口：输入名称即创建并自动选中；同名冲突时回退为选中已有同名分类；用户确认后才保存交易。
- AI 一句话快记分类建议：规则桩对现有分类覆盖不到的常见消费给出建议（运动健身、医疗健康、通讯网络、个人护理、人情往来、快递物流、数码电子、住宿水电、旅行出游、宠物）；用户已建同名分类时直接命中，不再建议；输入中直接出现用户自定义分类名时优先命中该分类。
- 真实 DeepSeek 调用新增可选输出 `suggestNewCategory`：仅当 `category` 不在给定分类列表且经清洗合法（中英文/数字/空格/`·`/`-`，2–12 字，非「其他」）时，草稿落到「其他」并返回 `suggestedCategory: { name, type }`；建议名已存在时直接使用该分类，非法建议静默忽略。
- 草稿与建议**不会自动写入**分类表或交易表；前端展示「＋ 添加并使用」，用户点击后才调用 `POST /api/categories` 创建并选中（建成功或已存在后均选中该分类）。

### FR-11 用户自带大模型 API Key（BYOK，扩展）

- 设置页 `/settings`（需登录）：服务商预设 DeepSeek / 通义千问 / 智谱 GLM / 月之暗面 Kimi / 自定义（OpenAI 兼容）；可填写 / 更新 / 清除自己的 API Key，显示当前生效模式（`user` 自己的 Key / `server` 服务器默认 / `mock` 本地规则）与「测试连接」。
- 接口：`GET /api/ai/settings` → `{ data: { configured, mode, provider, providerLabel, baseUrl, model, maskedKey, updatedAt } }`（永不返回明文或密文 Key）；`PUT /api/ai/settings`（`{ provider, apiKey?, model?, baseUrl? }`，更新时 `apiKey` 留空保留原 Key）；`DELETE /api/ai/settings`；`POST /api/ai/settings/test`（用已保存配置发起最小 chat/completions 请求，返回 `{ ok, latencyMs }` 或 `{ ok:false, reason }`，不泄露 Key 与上游响应体）。
- 数据表 `user_ai_settings`（`user_id` 主键、`provider`、`base_url`、`model`、`api_key_ciphertext`、`api_key_last4`、`created_at`、`updated_at`，DDL 见 `src/lib/schema.ts` 与 `migrations/002_user_ai_settings.sql`）。
- Key 加密：AES-256-GCM，密钥由 `SESSION_SECRET` 经域隔离 SHA-256 派生，密文格式 `v1.<iv>.<tag>.<ciphertext>`；解密失败（密钥变更 / 篡改）视为未配置并回退默认模式。
- 校验：Key 8–200 位可见 ASCII、不含空白；预设服务商 `baseUrl` 由服务端白名单决定，忽略客户端传入值；自定义 `baseUrl` 仅 http/https、不带账号密码/查询串，正式环境仅允许 https（非生产环境允许 `http://localhost` 与 `127.0.0.1` 本地调试）；模型名 `[A-Za-z0-9][A-Za-z0-9._:/-]{0,59}`，为空时预设服务商取默认模型。
- 生效优先级：用户自己的 Key（`mock:false`、使用保存的 `baseUrl/model`）> 服务器环境变量（`LLM_MOCK=0` 且有 `LLM_API_KEY`）> 本地规则模式；AI 快记与 AI 账单分析均按此顺序取配置，且按用户隔离、共享原有 AI 限流。
- 统计页 AI 分析卡片头部的「模型设置」链接进入设置页；界面上不再显示长段规则模式说明，仅在徽标处标注来源（大模型生成 / 本地规则分析 / 本地规则兜底）。

### FR-12 大模型调用开关（扩展）

- 已保存 API Key 的用户可在「设置」页随时暂停 / 开启大模型调用：`PATCH /api/ai/settings`，请求体 `{ "enabled": boolean }`（未配置用户 400；未登录 401；参数非法 400）。
- 暂停语义：保留已保存的 Key（`configured:true, enabled:false, mode:"paused"`，继续显示脱敏末 4 位），但 `getEffectiveLlmConfig` 强制返回 `mock:true`，AI 快记与 AI 账单分析一律使用本地规则、**不请求任何外部模型**（也不回退服务器默认 Key）；暂停期间「测试连接」返回 400。
- 恢复语义：`PATCH { enabled: true }` 恢复使用用户自己的 Key；再次 `PUT /api/ai/settings` 保存设置时自动重新开启（`enabled=1`）。
- 设置页首屏由服务端注入 `getPublicAiSettings` 初值（不再先显示加载占位）；界面展示状态徽标、「大模型调用开关」按钮（开启中显示「暂停大模型调用」，暂停时显示「开启大模型调用」）与说明。
- 「测试连接」每用户 10 分钟最多 5 次，超出返回 `429 AI_TEST_RATE_LIMITED`（单实例内存滑动窗口，重置与隔离行为见测试）。

### FR-13 安全、数据与可观测性加固（扩展）

- **稳定分类映射**：`categories.system_key` 保存默认分类稳定标识（food / transport / shopping / study / entertainment / other / living / parttime / scholarship），AI 规则优先按 `system_key` 命中再按名称回退；默认分类被重命名后仍正确归类；被删除时建议补建原默认名称。唯一索引 `(user_id, type, system_key) WHERE system_key IS NOT NULL`。
- **迁移版本化**：`schema_migrations(name, applied_at)` 记录已应用迁移；`runSqlMigrations` 只执行未记录的 `migrations/*.sql`；SQLite 加列由 `applySchemaUpgrades` 在 `openDb()` 幂等完成（兼容旧库并回填 `system_key`、`enabled=1`）。
- **CSRF / HSTS**：所有写方法校验 `Origin` 与 Fetch Metadata：`Sec-Fetch-Site: cross-site` 一律拒绝；无 `Origin` 的客户端正常；`Origin` 与 Host / `X-Forwarded-Host` 一致、浏览器声明 `Sec-Fetch-Site: same-origin`、或命中 `APP_URL` / `TRUSTED_ORIGINS` 信任来源时放行（兼容反向代理改写 Host 的预览网关部署）；其余跨站返回 `403 CSRF_ORIGIN_MISMATCH`。响应头增加 `Strict-Transport-Security: max-age=31536000; includeSubDomains`。
- **自定义服务商白名单**：`custom` 类型除 https 校验外，主机名必须命中 `AI_CUSTOM_API_HOSTS`（逗号分隔）；非生产环境允许 `localhost` / `127.0.0.1`；预设服务商不受影响。
- **数据运维**：`npm run backup` 用 `VACUUM INTO` 生成一致性快照并 `PRAGMA integrity_check` 校验、按份数清理；`npm run restore` 校验后覆盖目标并清理 `-wal/-shm`（恢复前停应用）；Docker Compose 挂载 `./backups:/app/backups`。
- **告警**：`uptime.yml` 探活失败时，若配置 `ALERT_WEBHOOK_URL`（Secret）与 `ALERT_WEBHOOK_TYPE`（Variable：`wecom` 默认 / `feishu` / `dingtalk` / `generic`），发送包含 `/health` 地址与运行链接的文本通知；未配置时 warning 跳过。
- **E2E 与响应式回归**：Playwright 在独立端口 3100 / 独立库 `data/e2e.sqlite` 跑 3 条功能冒烟（白底主题与旧提示移除 + Tab 焦点、AI 快记建议分类并保存、设置页保存→暂停→开启→清除）与 1 条 375/768/1280 三宽度无横向滚动截图回归（输出到 `docs/evidence/responsive/`）；CI 新增 `e2e` job 且 `deploy` 需 `[quality, e2e]` 全部通过。

### FR-14 AI 记账助手：模式提示与「识别并保存」（扩展）

- 「记一笔」页加载 `/api/ai/settings` 获知当前模式，在「一句话快记」标题旁显示徽标与说明：`user` → 「大模型识别」；`server` → 「大模型识别 · 服务器默认」；`mock` → 「本地规则识别」；`paused` → 「本地规则 · 已暂停大模型」。暂停或未配置 Key 时仍可用本地规则一键代填。
- 保留「AI 识别」两段式（自动填好全部字段 → 用户核对 → 「保存记录」）；新增「识别并保存」：一次点击完成 `POST /api/ai/parse` → 成功后前端立即 `POST /api/transactions` → 跳转账单列表；`/api/ai/parse` 本身仍**不写库**，落库由用户点击该按钮确认。
- 若草稿带 `suggestedCategory`，自动创建该分类（同名已存在则复用，冲突回退已有分类），创建失败时仍以草稿分类（通常为「其他」）保存；自动保存失败时保留已填表单/提示手动点「保存记录」。
- 识别成功提示按模式措辞：大模型 `AI 已识别为…`；本地规则/暂停 `已按本地规则识别为…`。

### FR-15 本地规则通用收入表达识别（修复）

- 通用收入关键词：`收入 / 进账 / 入账 / 到账 / 赚了 / 赚到 / 挣了 / 挣到 / 进钱`。命中且未命中具体收入规则（生活费 / 兼职 / 奖学金）时，草稿 `type:"income"`、分类落到收入「其他」（`systemKey=other`），置信度 0.85。
- 具体收入规则命中的分类被删除时，回退到收入「其他」并建议补建原分类（`suggestedCategory`），不再回退为支出；仅当用户没有任何收入分类时才回退到支出规则。
- 支出关键词不受影响：「今天支出 30」「午饭 15」「打车 12.5」仍为支出；提示文案按模式显示「AI 已识别为…」或「已按本地规则识别为…」。

### FR-16 真实大模型日期纠偏与分类建议补齐（修复）

- 调用真实模型时，用户消息显式注入 `今天是 YYYY-MM-DD（Asia/Shanghai）` 以及昨天 / 前天换算规则；SYSTEM 提示要求 `occurredAt` 必须基于该日期计算，禁止凭记忆填写往年日期。
- 服务端归一化 `normalizeLlmOutput(..., today)`：`occurredAt` 必须是合法日期且位于 `[today-366 天, today+1 天]`（允许时区误差）；过期 / 未来 / 非法 / 缺失一律回落为 `today`，防止记录被写进旧月份而从默认当月账单中"消失"。
- 模型按提示返回 `category:"其他"`（或列表外分类）且 `suggestNewCategory` 合法时，`draft.suggestedCategory` 仍需附带建议（已存在同名分类时直接选用该分类，非法名忽略）；已精确命中现有分类时忽略建议。
- 「记一笔」页由服务端注入当前 AI 模式作为首屏徽标（不再先闪「本地规则识别」）；「识别并保存」与手工保存成功后按记录日期所在月份跳转：当月 `/transactions`，跨月 `/transactions?month=YYYY-MM`，账单页读取该参数并切换月份。

### FR-17 支付渠道（支付方式）识别与统计（扩展）

- 支付渠道取值：`alipay` 支付宝、`wechat` 微信支付、`campus` 校园卡、`bank` 银行卡、`cash` 现金、`other` 其他支付；空字符串 `""` 表示「未记录」。历史账单不猜测、默认未记录。
- 关键词识别（`src/lib/payment-channels.ts`，服务端与前端共用）：支付宝（支付宝 / zfb / alipay / 花呗 / 余额宝 / 蚂蚁花呗）→ 微信支付（微信支付 / 微信 / wechat / wx / 零钱 / 零钱通）→ 校园卡（校园卡 / 校园一卡通 / 一卡通 / 饭卡）→ 银行卡（银行卡 / 储蓄卡 / 信用卡 / 云闪付 / 银联 / Apple Pay）→ 现金 → 其他支付（美团支付 / 京东支付 / 京东白条 / 白条 / 多多支付 / 抖音支付）；按上述优先级匹配，英文关键词按词边界匹配（避免 `wxid`、`alipayx` 误判）；`normalizePaymentChannel` 接受 id、中文标签或含关键词的文本，未知值回落空串。
- 数据模型：`transactions.payment_channel TEXT NOT NULL DEFAULT ''`；旧库由 `applySchemaUpgrades` 幂等补列（默认空串，不改写历史记录），`migrations/004_payment_channel.sql` 补索引 `idx_tx_user_channel`。
- 交易接口：`POST /api/transactions` 可传 `paymentChannel`（缺省为空；非法值 400）；`PATCH /api/transactions/:id` 可修改或清空（不传保持原值）；列表与导出支持 `?channel=wechat|alipay|...|none`（`none` 筛选未记录，非法值 400）；响应 `data.paymentChannel`；CSV 导出表头为 `日期,类型,分类,支付方式,金额(元),备注`（空值显示「未记录」）。
- AI 快记：规则桩与真实模型均返回 `draft.paymentChannel`（未提到为 `null`）；真实模型提示词提供可选渠道列表，模型返回值经 `normalizePaymentChannel` 规范化，缺失或非法时按用户原文关键词兜底识别；「记一笔」识别后自动回填支付方式，用户可改；「识别并保存」一并保存。
- 统计：`GET /api/stats` 增加 `byChannel`（当月支出按渠道汇总：`channel / label / amountCents / count / percent`，按金额降序，空月份为空数组，仅含当前用户）；统计页新增「支付方式分布」卡片；账单页行内显示渠道徽标、支持按支付方式筛选、编辑弹窗可补记支付方式。

---

## 5. 数据模型

SQLite（Node.js 22 内置 `node:sqlite`，WAL 模式，`PRAGMA foreign_keys = ON`）；所有时间戳为 UTC ISO 字符串；金额一律整数分。

```sql
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  nickname      TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user    ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  type       TEXT    NOT NULL CHECK (type IN ('expense','income')),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, type, name COLLATE NOCASE)
);
CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id, type);

CREATE TABLE IF NOT EXISTS transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id  INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  type         TEXT    NOT NULL CHECK (type IN ('expense','income')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 99999999),
  note         TEXT    NOT NULL DEFAULT '' CHECK (length(note) <= 100),
  payment_channel TEXT NOT NULL DEFAULT '',
  occurred_at  TEXT    NOT NULL CHECK (occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date      ON transactions(user_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_user_cat       ON transactions(user_id, category_id);
CREATE INDEX IF NOT EXISTS idx_tx_user_type_date ON transactions(user_id, type, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_user_channel   ON transactions(user_id, payment_channel, occurred_at);

CREATE TABLE IF NOT EXISTS budgets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month        TEXT    NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  category_id  INTEGER REFERENCES categories(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 99999999),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- SQLite 中 UNIQUE 约束不把 NULL 视为相等，因此总预算用部分唯一索引
CREATE UNIQUE INDEX IF NOT EXISTS uq_budget_total    ON budgets(user_id, month)              WHERE category_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_budget_category ON budgets(user_id, month, category_id) WHERE category_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS ai_calls (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ok              INTEGER NOT NULL CHECK (ok IN (0,1)),
  fallback_reason TEXT,
  latency_ms      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_calls_user_time ON ai_calls(user_id, created_at);
```

### 表关系

```
users 1 ──< sessions
users 1 ──< categories 1 ──< transactions >── 1 users
users 1 ──< budgets    >── 0..1 categories
users 1 ──< ai_calls
```

---

## 6. API 契约

- 基础路径 `/api`；请求与响应均为 JSON（导出接口除外）；字符编码 UTF-8。
- 鉴权：Cookie `qj_session`；除 `POST /api/auth/register`、`POST /api/auth/login`、`GET /health` 外均需登录。
- 统一错误响应体：
  `{ "error": { "code": "VALIDATION_ERROR", "message": "金额必须大于 0", "details": [ { "field": "amount", "message": "..." } ] } }`（`details` 可选，`message` 面向用户可读）。
- 通用状态码：`400 VALIDATION_ERROR`、`401 UNAUTHENTICATED`、`404 NOT_FOUND`、`409 CONFLICT`（具体 code 见下）、`429 RATE_LIMITED`、`500 INTERNAL_ERROR`、`503 SERVICE_UNAVAILABLE`。

| 方法 | 路径 | 鉴权 | 请求 / 查询（含校验） | 成功响应 | 主要错误码 |
|---|---|---|---|---|---|
| POST | `/api/auth/register` | 否 | `{ email, password, nickname? }`：邮箱格式、密码 ≥8 位含字母数字、昵称 ≤20 | `201 { user: { id, email, nickname } }` + Set-Cookie | 400 VALIDATION_ERROR；409 EMAIL_TAKEN |
| POST | `/api/auth/login` | 否 | `{ email, password }` | `200 { user }` + Set-Cookie | 400 VALIDATION_ERROR；401 INVALID_CREDENTIALS；429 RATE_LIMITED |
| POST | `/api/auth/logout` | 是 | 无 | `204`（清除 Cookie） | 401 UNAUTHENTICATED |
| GET | `/api/auth/me` | 是 | 无 | `200 { user }` | 401 UNAUTHENTICATED |
| GET | `/api/categories` | 是 | `?type=expense\|income`（可选） | `200 { data: [{ id, name, type, isDefault }] }`（默认分类在前，按 id 升序） | 400 VALIDATION_ERROR；401 |
| POST | `/api/categories` | 是 | `{ name, type }` | `201 { data: {...} }` | 400；409 CATEGORY_EXISTS |
| PATCH | `/api/categories/:id` | 是 | `{ name }` | `200 { data: {...} }` | 400；404 CATEGORY_NOT_FOUND；409 CATEGORY_EXISTS |
| DELETE | `/api/categories/:id` | 是 | 无 | `204` | 404 CATEGORY_NOT_FOUND；409 CATEGORY_IN_USE |
| GET | `/api/transactions` | 是 | `?month=YYYY-MM&type=&categoryId=&channel=&q=&page=1&pageSize=20`（`channel=none` 筛选未记录） | `200 { data: [{ id, type, amountCents, category: { id, name }, note, paymentChannel, occurredAt, createdAt }], summary: { incomeCents, expenseCents, netCents }, pagination: { page, pageSize, total, totalPages } }` | 400 VALIDATION_ERROR；401 |
| POST | `/api/transactions` | 是 | `{ type, amount, categoryId, note?, paymentChannel?, occurredAt? }`（`paymentChannel`：`alipay \| wechat \| campus \| bank \| cash \| other \| ""`，缺省为空） | `201 { data: {...} }` | 400 VALIDATION_ERROR / CATEGORY_TYPE_MISMATCH；404 CATEGORY_NOT_FOUND |
| GET | `/api/transactions/:id` | 是 | 无 | `200 { data: {...} }` | 404 TRANSACTION_NOT_FOUND |
| PATCH | `/api/transactions/:id` | 是 | 同 POST 字段（部分字段可选） | `200 { data: {...} }` | 400；404 TRANSACTION_NOT_FOUND / CATEGORY_NOT_FOUND |
| DELETE | `/api/transactions/:id` | 是 | 无 | `204` | 404 TRANSACTION_NOT_FOUND |
| GET | `/api/budgets` | 是 | `?month=YYYY-MM`（必填） | `200 { month, data: [{ id, month, categoryId, categoryName, amountCents, spentCents, percent, status }] }`（总预算 `categoryId=null`、`categoryName="总预算"`；未设总预算时不返回条目，页面按「未设置」展示） | 400 VALIDATION_ERROR；401 |
| PUT | `/api/budgets` | 是 | `{ month, categoryId?\|null, amount }`（`categoryId` 省略或 null 为总预算；金额规则同 FR-2） | `200 { data: {...} }`（有则更新、无则创建） | 400；404 CATEGORY_NOT_FOUND |
| DELETE | `/api/budgets/:id` | 是 | 无 | `204` | 404 BUDGET_NOT_FOUND |
| GET | `/api/stats` | 是 | `?month=YYYY-MM`（必填） | `200 { month, incomeCents, expenseCents, netCents, byCategory: [{ categoryId, name, amountCents, percent }], byChannel: [{ channel, label, amountCents, count, percent }], daily: [{ date, expenseCents }] }` | 400；401 |
| GET | `/api/export/transactions` | 是 | `?month=&type=&categoryId=&channel=&q=` | `200 text/csv`（UTF-8 BOM，列：日期,类型,分类,支付方式,金额(元),备注，见 FR-6/FR-17） | 400；401 |
| POST | `/api/ai/parse` | 是 | `{ text }`（1–200 字符） | `200 { ok: true, draft }`（draft 含 `paymentChannel`，未识别为 `null`）或 `200 { ok: false, fallback: true, reason }` | 400 VALIDATION_ERROR；401；429 AI_RATE_LIMITED |
| GET | `/health` | 否 | 无 | `200 { status: "ok", db: "ok", time }` | 503 `{ status: "error", db: "fail", time }` |
| GET | `/api/status` | 否 | 无 | `200 { status, version, uptimeSeconds }`（不含任何环境变量） | — |

**分页参数**：`page ≥ 1` 整数（默认 1），`pageSize` 1–100（默认 20）；越界或非整数返回 400。

---

## 7. 权限与数据隔离规则

1. 所有业务表（`categories`、`transactions`、`budgets`、`ai_calls`、`sessions`）的读写必须带 `user_id = 当前会话用户` 条件，不依赖前端传 `userId`。
2. 对他人资源的 `GET / PATCH / DELETE` 一律返回 `404`（`TRANSACTION_NOT_FOUND` / `CATEGORY_NOT_FOUND` / `BUDGET_NOT_FOUND`），不返回 `403`，避免泄露资源存在性。
3. 创建 / 修改交易时，`categoryId` 必须属于当前用户且类型一致，否则 404 / 400。
4. 统计、列表汇总、CSV 导出逐条按 `user_id` 过滤，不出现跨用户聚合。
5. 会话校验在服务端中间件 / 辅助函数中完成，前端仅负责展示与 401 跳转。
6. 本期无管理员角色；不提供任何跨用户查询接口。

---

## 8. 非功能要求

- **输入校验**：所有接口入参用 `zod`（或等价物）校验；未知字段忽略；类型错误做明确提示；请求体大小限制 100KB。
- **统一错误处理**：API 统一 JSON 错误格式；页面级未捕获异常进入 `error.tsx`（500 页，生产环境不显示堆栈），未知路由进入 `not-found.tsx`（404 页）；未知 API 路由返回 JSON 404。
- **安全**：安全响应头（`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy`、生产环境 CSP）；不使用 `dangerouslySetInnerHTML`；登录/注册/AI 接口限流；SQL 全部参数化；Cookie 属性见 FR-1。
- **结构化日志**：JSON 行日志（stdout / 文件），字段：`ts`、`level`、`reqId`、`method`、`path`、`status`、`uid`、`ms`、`msg`（错误另带 `stack`）；禁止记录密码、Cookie、Token、API Key、用户原文全文。
- **可观测**：`/health` + `/api/status`；部署后配置定时探活（见 Prompt 8）。
- **可用性**：移动端宽度（375px）可正常操作；表单错误提示清晰可读。
- **性能**：列表查询有索引；接口本地 P95 < 200ms（种子数据量级）；AI 接口 8 秒超时内必须返回。

---

## 9. 验收标准（AC）

| 编号 | 前置条件 → 操作 → 预期结果 |
|---|---|
| AC-1 | 游客访问 `/transactions` → 跳转 `/login`；未登录 `GET /api/transactions` → `401 UNAUTHENTICATED`。 |
| AC-2 | 新邮箱注册 → `201` 并登录；重复注册 → `409 EMAIL_TAKEN`；弱密码（如 `12345678`）→ `400 VALIDATION_ERROR`。 |
| AC-3 | 已登录用户提交 `amount=0` / `-5` / `1.234` / `1000000` → `400`；提交 `15`、`"15.5"`、`"15.55"` → `201` 且 `amountCents` 分别为 `1500`、`1550`、`1555`。 |
| AC-4 | 用户 B 用自己的会话访问用户 A 的交易详情 / 删除 / 修改 / 分类 / 预算 → 全部 `404`。 |
| AC-5 | 列表按月份、类型、分类、关键词组合筛选结果正确；分页 `total` / `totalPages` 正确；删除交易后列表与汇总同步变化。 |
| AC-6 | 预算 1000 元：支出 799 元 → `normal`；800 元 → `warning`；1000 元 → `warning`（不算超支）；1000.01 元 → `exceeded`；收入不计入预算消耗。 |
| AC-7 | 空月份统计返回 0 与空数组、无 500；有数据月份的收入/支出/结余、分类占比、每日补 0 趋势均正确且只含本人数据。 |
| AC-8 | 导出 CSV 带 BOM，表头与金额格式正确；备注为 `=1+1` / `+cmd` / `-2` / `@SUM(1)` 时导出为 `'...`；导出结果仅本人且符合筛选条件。 |
| AC-9 | `POST /api/ai/parse`：`text="午饭 15"` 成功返回草稿且不落库；上游超时 / 非 2xx / 非 JSON / 无法识别金额时分别返回对应 `fallback:true` 且 HTTP 200、时限内返回；未登录 401；超 200 字 400；超限流 429。 |
| AC-10 | `GET /health` 正常时 `200 {status:"ok",db:"ok"}`；数据库不可用时 `503`；未知 `/api/*` 返回 JSON 404；未知页面返回 404 页；生产环境 500 不泄露堆栈。 |
| AC-11 | `POST /api/ai/analyze` 返回 0–100 评分、洞察与建议且只含本人当月数据；未配置 Key 时 `source:"rules"`；模型超时/500/非法输出时回退规则并标 `fallback:true`；响应与事实不泄露备注原文与 Key。 |
| AC-12 | 可新增自定义支出 / 收入分类并在「记一笔」中使用，重名返回 409；`POST /api/ai/parse` 对「健身房 30」在无对应分类时返回 `suggestedCategory:{name:"运动健身",type:"expense"}` 且不落库，创建后再次解析直接命中；真实模型建议名非法 / 过长 / 「其他」时忽略，已存在时直接选用；建议创建的分类仅属于当前用户。 |
| AC-13 | 设置页可保存自己的 API Key（预设服务商用白名单地址；自定义 Base URL 正式环境仅 https）；GET/PUT/DELETE 响应与页面只回显末 4 位，数据库仅存 AES-256-GCM 密文，明文 Key 不出现在响应与日志；保存后 AI 快记与账单分析优先使用该用户 Key（覆盖全局 `LLM_MOCK=1`），其他用户仍走默认模式；「测试连接」与「清除我的 Key」可用。 |
| AC-14 | 已配置用户可 `PATCH /api/ai/settings {enabled:false}` 暂停大模型调用：返回 `enabled:false, mode:"paused"` 且保留脱敏 Key；暂停后 AI 快记与账单分析均为本地规则、不调用上游、测试连接 400；`{enabled:true}` 或再次保存后恢复调用；未配置用户切换返回 400；测试连接第 6 次/10 分钟返回 429。 |
| AC-15 | 重命名默认分类「餐饮→吃饭」后 `POST /api/ai/parse`「午饭 15」命中改名后的分类；删除后落到「其他」并建议补建「餐饮」；旧库经 `openDb()` 自动补列并回填 `system_key`、`enabled=1`；`migrate` 重复执行跳过已记录迁移；备份可恢复且完整性校验通过。 |
| AC-16 | 跨站 `Origin` 或 `Sec-Fetch-Site: cross-site` 的写请求返回 403 `CSRF_ORIGIN_MISMATCH`，同源 / 无 Origin 客户端正常；反向代理场景下 `Sec-Fetch-Site: same-origin`、匹配 `APP_URL` 或 `TRUSTED_ORIGINS` 的同源写请求放行，同站跨源仍 403；`AI_CUSTOM_API_HOSTS` 未命中时自定义服务商 400；E2E 3 条功能冒烟 + 三宽度截图回归通过，设置页 SSR 首屏不出现「设置加载中」。 |
| AC-17 | 记一笔页按 `/api/ai/settings` 模式显示对应徽标（大模型识别 / 服务器默认 / 本地规则识别 / 本地规则 · 已暂停大模型）；点击「识别并保存」输入「昨天 奶茶 9」后直接保存为支出/餐饮/¥9.00/昨天并跳转账单，建议新分类时自动创建/复用，保存失败保留表单；`/api/ai/parse` 仍不写库；暂停后徽标与提示同步变化且代填可用。 |
| AC-18 | 未配置 Key / 暂停大模型（本地规则）时，`POST /api/ai/parse`「我今天收入了30块」返回 `type:"income", amountCents:3000, categoryName:"其他"`（收入「其他」分类），确认保存交易 `type=income`；「入账 88」「卖二手赚了50」同样为收入；常见支出（今天支出 30 / 午饭 15 / 打车 12.5）仍为支出。 |
| AC-19 | 真实模型返回 `occurredAt:"2025-06-11"` 时 `POST /api/ai/parse` 草稿日期归一化为今天，发送给上游的用户消息包含今天日期；保存后当月列表可见、2025-06 列表为空；模型返回 `category:"其他"` + `suggestNewCategory:"运动健身"` 仍返回建议；真实大模型模式 E2E（本地 OpenAI 兼容桩）验证首屏「大模型识别 · 服务器默认」、一键保存后记录在账单可见、自动新建分类并保存、收入入账。 |
| AC-20 | 「微信 午饭 15」「支付宝 打车 12.5」「花呗 买书 45」等在规则桩与真实模型（含模型缺失 / 非法渠道时按原文兜底）下返回正确 `paymentChannel` 且未提到时为 `null`；交易创建 / 编辑 / 列表 `?channel=` / `?channel=none` 筛选 / 导入导出 CSV 支付方式列正确，非法渠道 400，默认未记录；`GET /api/stats` 的 `byChannel` 金额 / 笔数 / 占比正确且用户隔离；旧库升级自动补 `payment_channel` 列且历史记录保持空串；默认 E2E 与真实大模型 E2E 覆盖渠道自动回填、行内徽标、筛选与统计分布。 |

---

## 10. spec 小任务清单（可验证）

| ID | 任务 | 交付物 | 对应测试 | 依赖 | 完成标准（DoD） |
|---|---|---|---|---|---|
| T-01 | 项目骨架与 `/health` | Next.js 工程、首页、`/health`、404/500 页、Dockerfile、`ci.yml` 草稿 | `tests/integration/health-errors.test.ts`（部分） | 无 | `npm run lint && npm run typecheck && npm run build` 通过；`/health` 本地 200 |
| T-02 | 数据库迁移与种子 | `migrations/001_init.sql`、`scripts/migrate.ts`、`scripts/seed.ts`、`src/lib/db.ts` | `tests/integration/health-errors.test.ts`（幂等重建） | T-01 | 删除 `data/` 后 `npm run migrate && npm run seed` 可一键重建；重复执行无重复数据 |
| T-03 | 认证、会话与限流 | 注册/登录/登出/me 接口、Cookie 会话、登录限流、`tests/helpers` | `tests/integration/auth.test.ts` | T-02 | 认证与 401 用例全部通过；弱密码/重复邮箱/限流符合 FR-1 |
| T-04 | 分类与交易 CRUD + 数据隔离 | 分类/交易 API、金额解析与校验、筛选分页、`src/lib/money.ts` | `tests/unit/money.test.ts`、`tests/integration/transactions.test.ts` | T-03 | 金额边界、筛选分页、越权 404、分类冲突 409 全部通过 |
| T-05 | 记账前端页面 | 登录/注册页、记一笔页、账单列表页、错误提示与空状态 | 构建通过 + 手工验收项 1–3 | T-03、T-04 | `npm run build` 通过；手工验收 1–3 实际通过并记录 |
| T-06 | 预算与提醒 | 预算 API、状态计算 `src/lib/budget.ts`、预算条 UI | `tests/unit/budget.test.ts`、`tests/integration/budgets.test.ts` | T-04、T-05 | AC-6 全过（80% / 100% / 100.01% / 收入不计入 / 月份边界） |
| T-07 | 统计与 CSV 导出 | `/api/stats`、统计页、`/api/export/transactions`、`src/lib/csv.ts` | `tests/unit/csv.test.ts`、`tests/integration/stats-export.test.ts` | T-04 | AC-7、AC-8 全过 |
| T-08 | 亮点：AI 一句话记账 | `/api/ai/parse`、`src/lib/llm.ts`、规则桩 `mock`、前端「一句话快记」与回退 | `tests/unit/llm-rules.test.ts`、`tests/integration/ai-parse.test.ts` | T-04、T-05 | AC-9 全过（成功 / 超时 / 上游错误 / 非法 JSON / 低置信 / 限流 / 不落库） |
| T-09 | 安全加固与运维 | 安全响应头、统一错误、结构化日志、探活、`docs/ops.md`（故障演练） | `tests/integration/health-errors.test.ts` | T-03~T-08 | AC-10 全过；日志无敏感字段；故障演练记录入库 |
| T-10 | CI/CD 与上线 | `deploy.yml`、回滚工作流/步骤、分支保护清单、`docs/ci-cd.md`、证据截图 | GitHub Actions 实际运行 | T-01、T-09 | 一次成功运行 + 一次失败被阻断 + 一次修复/回滚恢复的真实记录；线上 `/health` 200 |

---

## 11. 测试计划

测试框架：Vitest（Node 环境）；使用 `tests/helpers/test-db.ts` 为每个测试文件创建独立临时 SQLite 文件并跑迁移，测试结束清理；接口测试启动应用（`next dev`/`next start` 或直接调用 Route Handler，实现阶段二选一，但断言不变）；**不访问真实外网**（`LLM_MOCK=1` + 注入 fake LLM 客户端）。

### 11.1 单元测试

| 文件 | 覆盖点 |
|---|---|
| `tests/unit/money.test.ts` | 元→分字符串解析（`"15"`→1500、`"15.5"`→1550、`"15.55"`→1555）；拒绝 `0`/负数/3 位小数/`1e3`/超过 `999999.99`/非数字；整数分求和与格式化无浮点误差 |
| `tests/unit/budget.test.ts` | 状态机阈值：79.99% normal、80% warning、100% warning、100.01% exceeded；收入不计入；0 支出 normal；月份天数（闰年 2 月、跨年 12 月→1 月）；Asia/Shanghai 的「今天」与月份键 |
| `tests/unit/csv.test.ts` | BOM、表头、金额两位小数、逗号/引号/换行转义；`=` `+` `-` `@` 开头加 `'` |
| `tests/unit/llm-rules.test.ts` | 规则桩解析「午饭 15」「打车 12.5」「昨天 奶茶 ¥9」「生活费 1500」；无法识别金额返回 low_confidence |

### 11.2 接口测试

| 文件 | 覆盖点 |
|---|---|
| `tests/integration/auth.test.ts` | 注册成功/弱密码/重复邮箱；登录成功/错误密码；登出失效；401；登录限流 429 |
| `tests/integration/transactions.test.ts` | CRUD；金额校验；筛选（月份/类型/分类/关键词）与分页；分类 CRUD 与 409；**A 访问 B 资源 404** |
| `tests/integration/budgets.test.ts` | 总预算/分类预算 upsert；状态与 spent 计算；修改/删除交易后同步；删除预算；越权 404 |
| `tests/integration/stats-export.test.ts` | 空数据与有数据统计；占比与每日补 0；越权隔离；CSV BOM 与公式注入；导出筛选 |
| `tests/integration/ai-parse.test.ts` | 成功解析不落库；超时（`LLM_TIMEOUT_MS=50`）/上游 500/非 JSON/缺字段/低置信 → 对应 fallback；>200 字 400；401；429 限流 |
| `tests/integration/health-errors.test.ts` | `/health` 200；模拟 DB 失败 503；未知 API 404 JSON；安全响应头；生产环境 500 无堆栈；日志字段抽样 |

### 11.3 手工验收清单（6 条，详见 `docs/manual-acceptance.md`）

1. 注册 → 登录 → 首页显示演示数据与预算条。
2. 记一笔（金额 15.55、餐饮、今天、备注）→ 列表出现且金额显示 ¥15.55，汇总同步增加。
3. 输入「打车 12.5」→ AI 预填草稿 → 确认保存 → 列表新增一条交通支出。
4. 输入「今天天气不错」→ 提示无法识别并回到手工表单，原文保留。
5. 将月份预算设为低于当前支出 → 预算条变红并显示超支。
6. 375px 手机宽度下完成登录与记一笔，无横向滚动。

---

## 12. 风险与兜底

| 风险 | 兜底 |
|---|---|
| LLM 接口超时 / 不可用 / 费用 / Key 失效 | `LLM_MOCK=1` 规则桩；8 秒超时 + `fallback:true` 回退手工表单；自动化测试用 fake 客户端 |
| SQLite 文件在部署后丢失 | 部署到持久磁盘/数据卷；迁移与种子脚本可一键重建；`docs/ops.md` 写备份与恢复 |
| 托管平台免费实例休眠导致首屏慢 | 定时探活（每 10 分钟）；演示前预热；或改用国内轻量服务器 |
| 密钥泄露 | `.env` 不入库；全历史扫描；Key 轮换流程写入 `docs/ops.md` |
| 服务器时区非 Asia/Shanghai 导致月份错位 | 日期按 `YYYY-MM-DD` 存字符串、`today` 用 `Intl` 指定 Asia/Shanghai；单测覆盖 |
| 流水线失败被合入 | 分支保护 + `needs` 依赖；失败时 deploy job 不执行 |

---

## 13. 变更记录

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-12-20 | 初稿（Prompt 1 产出）：FR-1~FR-8、6 张表、API 契约、AC-1~AC-10、T-01~T-10、测试计划 |
| v1.1 | 2026-12-20 | 扩展 FR-9 AI 自动账单分析、API 与 AC-11（提交 f10e6f9） |
| v1.2 | 2026-12-20 | 扩展 FR-10 自定义分类与 AI 分类建议、AC-12 |
| v1.3 | 2026-12-20 | 扩展 FR-11 用户自带大模型 API Key（BYOK）、AC-13；界面改为白底简约；移除统计页规则模式提示 |
| v1.4 | 2026-12-20 | 扩展 FR-12 大模型调用开关、FR-13 安全 / 迁移 / 备份 / 告警 / E2E 加固与 AC-14~AC-16（提交 1d7b429） |
| v1.4.1 | 2026-12-20 | 修复反向代理（预览网关）下同源登录被 CSRF 误拦：支持 `Sec-Fetch-Site: same-origin` 与 `APP_URL` / `TRUSTED_ORIGINS`；security 增至 7 项、全量 119 项（提交 7b9d4f8） |
| v1.5 | 2026-12-20 | 扩展 FR-14 AI 记账助手模式徽标 / 「识别并保存」与 AC-17（提交 287b35b） |
| v1.5.1 | 2026-12-20 | 修复本地规则将「收入」误判为支出：新增 FR-15 通用收入表达、AC-18（提交 f26c67c） |
| v1.5.2 | 2026-12-20 | 修复真实大模型编造过期日期导致账目落入旧月份：新增 FR-16 日期纠偏 / 分类建议补齐 / 跨月跳转、AC-19，新增真实大模型模式 E2E；全量 20 文件 127 项 + LLM E2E 2 条（提交 2597e3b） |
| v1.6.0 | 2026-12-24 | 扩展 FR-17 支付渠道（微信 / 支付宝等）关键词识别、手动选择、筛选、CSV 列、统计分布与 AC-20；迁移 004；全量 21 文件 135 项 + LLM E2E 3 条（提交 62e6d9a） |
