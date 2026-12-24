# AI_LOG — 轻记 LightLedger 的 Vibe Coding 过程记录

> 本文件逐轮记录我与 AI 编程助手的真实协作过程：我给的提示词（原文或核心摘要）、AI 的输出与我的处理（采纳 / 修改 / 放弃及原因）、验证结果与对应提交。
> 规则：如实记录，不补写、不编造；被测试捕获的 AI 缺陷统一记入文末「翻车记录」。

## 一、轮次记录

| 轮次 | 日期 | 目标 | 我的提示词（原文或核心摘要） | AI 输出与我的处理 | 验证结果 | 提交 |
|---|---|---|---|---|---|---|
| 0 | 2026-12-20 | 启动、环境检查与路线确认 | 提供任务书与报告模板，要求先读文档、检查本机环境（Node/npm/git/docker/gh）、确认选题「效率工具：大学生生活费记账（轻记）」、推荐技术栈，并一次提出 ≤3 个待确认问题；明确全流程纪律（先测后改、小步提交、密钥不入库、不伪造结果） | **采纳**：确认 Next.js 全栈 TS + SQLite + Vitest 方案；检查环境（Node v22.23.4、npm 10.9.9、Git 2.55.0、Docker 29.5.2、无 gh CLI）；克隆仓库 `hjiancheng/light-ledger`（起始提交 `43e04dd`），配置本地 git 身份；**我的处理**：确认 1 人完成、Next.js 全栈、DeepSeek 接口；部署路线选「国内轻量服务器 + Docker」 | 环境检查命令实际输出与仓库 `main` 分支 `43e04dd` 一致；未写业务代码 | `chore: bootstrap project plan and ai log`（见 git log） |
| 1 | 2026-12-20 | 需求规格 `spec.md` | 按手册 Prompt 1：把定位痛点、用户故事、范围、FR-1~FR-8（含边界条件）、数据模型、API 契约、权限隔离、非功能要求、AC-1~AC-10、≥8 个可验证小任务、测试计划、风险与兜底写入 `spec.md`；创建 `.env.example`；对照任务书自查 | **采纳**：生成 `spec.md`（6 张表、8 组功能需求、10 条验收标准、10 个小任务 T-01~T-10）；创建 `.env.example`、`AI_LOG.md`、`PLAN.md`；**未修改范围**：无功能删减 | 对照任务书「交付要求 4」逐条核对，spec 字段齐全 | `docs: add spec, plan and ai log; chore: add env example and gitignore`（1b16a86） |
| 2 | 2026-12-20 | 可部署骨架 + 本地验证 | 按手册 Prompt 2 + 确认的视觉风格「A 暖白轻记」：App Router + TS + Tailwind + better-sqlite3 + Vitest；实现 `/health`（真实查库）、404/500 页、`/api` 统一错误与日志基础设施、Dockerfile、docker-compose、基线 CI 工作流 | **采纳**：完成骨架与设计令牌（暖纸白 #F7F5F0 / 墨绿 #0F766E / 珊瑚橙 #E8663D）；修正两处小问题：`next lint` 在 Next 15.5 按目录解析 → 改用 `eslint . --ext .ts,.tsx`；`error.tsx` 中 `<a href="/">` 触发 lint 错误 → 改用 `Link` | 本地 `lint`、`typecheck`、`vitest`（2 个 health 用例）、`next build` 全部通过 | `chore: scaffold next.js app with health check and docker`（e7705ca） |
| 2-部署 | 2026-12-20 | 最小上线链路准备（路线 A） | 确认租一台国内轻量云服务器，按「Docker + GitHub Actions SSH 部署」搭最小上线链路 | **采纳**：新增 `scripts/migrate.ts`、`scripts/seed.ts`（幂等；演示账号 `demo@qingji.app / Demo12345` + 当月示例数据）、`scripts/server/{init,deploy,rollback}.sh`、`ci.yml` 的 `deploy` job（`needs: quality`、仅 main push、失败自动回滚）、`rollback.yml`、`docs/deploy.md`；Dockerfile 依赖阶段补编译工具、compose 支持 `IMAGE_TAG` | 本地 46 项测试、`next build` 通过；生产模式冒烟：`/health` 200、演示账号登录 200；migrate/seed 连跑两次无重复数据；**未完成**：首次公网部署（待租服务器、配置 Secrets） | `docs: add server deploy runbook and seeding scripts`（5581c7e） |
| 3 | 2026-12-20 | 账号、会话与数据隔离（FR-1/FR-3） | 按手册 Prompt 3：先写测试再实现注册/登录/登出、会话 Cookie、登录限流、默认分类与数据隔离；提交顺序先 test 后 feat | **采纳**：先提交失败测试 `test: add auth and session tests (red)`；实现 `src/lib/auth.ts`（scrypt 密码哈希、会话 token 仅存 HMAC）、`login-rate-limit.ts`（同 IP+邮箱 5 次/分钟）、`/api/auth/*`、`/api/categories`；修正两处测试问题：保护接口断言先用已存在的 `/api/categories`；`useTestDb` 被 ESLint 当 Hook → 改名 `setupTestDb` | 10 项测试通过（auth 8 + health 2）；lint / typecheck 通过 | `test: add auth and session tests (red)` → `feat: auth with sessions, default categories and rate limit`（28b0ad6） |
| 4 | 2026-12-20 | 核心一：收支记录与分类（FR-2/FR-3） | 按手册 Prompt 4：先写金额单元测试与交易/分类接口测试（金额边界、筛选分页、LIKE 转义、越权 404），再实现 | **采纳**：`money.ts`（字符串解析元→分、整数运算）、`tx-query.ts`、`/api/transactions` CRUD 与 `/api/categories` 完整 CRUD；测试一次实现后全部通过（26 项） | `npm test` 4 文件 26 项通过；lint / typecheck 通过 | `test: add money unit tests and transaction/category tests (red)` → `feat: transaction and category APIs with user isolation`（9ef39e6） |
| 5 | 2026-12-20 | 核心二：预算与提醒（FR-4） | 按手册 Prompt 5：先写阈值/时区单元测试与预算接口测试（80% 预警、恰好等于不超支、收入不计入、跨月归属、修改删除交易同步），再实现 | **采纳**：`budget.ts`（整数交叉相乘判定状态）、`/api/budgets` GET/PUT/DELETE（部分唯一索引保证总预算/分类预算各一条）；**本轮边界测试一次通过，未出现缺陷，如实记录、未编造翻车** | 38 项测试通过（含 budget 单元 6 + budget 接口 6） | `test: add budget threshold and api tests (red)` → `feat: budget API with thresholds and month isolation`（bb1dba8） |
| 6 | 2026-12-20 | 核心三：统计与 CSV 导出（FR-5/FR-6） | 按手册 Prompt 6：先写 CSV 单元测试与统计/导出接口测试（BOM、公式注入、空月份、越权隔离），再实现 | **部分采纳并修复**：`csv.ts`、`/api/stats`、`/api/export/transactions` 初版在「不带 month 时文件名」上出错，被测试捕获（见翻车记录 #1），已修复；测试助手读取 `res.text()` 会剥离 BOM → 改用 `bytes` 断言真实字节（测试问题，非产品缺陷） | 修复后 8 文件 46 项测试通过；lint / typecheck 通过 | `test: add stats and csv export tests (red)` → `feat: stats api and csv export with formula-injection guard`（fd96d76，含修复） |
| 7 | 2026-12-20 | 亮点：AI 一句话记账（FR-7） | 按手册 Prompt 7：先写规则桩单元测试、接口测试（成功不落库、超时/上游 500/非 JSON/低置信/限流）与本地假 OpenAI 服务测试，再实现 | **部分采纳并修复**：`llm.ts`（规则桩 + 真实 OpenAI 兼容调用 + AbortController 超时 + JSON 归一化 + `ai_calls` 记录不存原文）、`/api/ai/parse`；规则桩金额提取正则被测试捕获缺陷（见翻车记录 #2），已修复为带前后边界 | 修复后 10 文件 61 项测试通过；lint / typecheck 通过 | `test: add ai quick-entry rules and fallback tests (red)` → `feat: ai quick-entry with fallback; fix amount extraction boundary`（6795995） |
| 8 | 2026-12-20 | 四个页面、安全加固与部署守卫 | 按确认的「A 暖白轻记」风格实现登录/注册、账单列表、记一笔（含 AI 快记回退）、统计与预算 4 个页面；同时按手册 Prompt 8 补安全响应头、`/api/status`、错误处理测试与部署工作流守卫 | **采纳**：`AuthForm`、`AppShell`、`BudgetBar`、`TransactionsClient`（含编辑弹窗）、`AddTransactionClient`、`StatsClient`；`next.config.ts` 增加安全头 + 生产 CSP；`security.test.ts` 4 项；`ci.yml`/`rollback.yml` 增加 Secrets 守卫（未配置时 main 上 quality 通过、部署步骤跳过并告警，不误报红）；协调者补充阿里云初始化脚本支持与共享构建验证 | 本地全量 11 文件 65 项测试通过；`next build` 通过；本地生产模式冒烟：登录、列表、AI 解析、导出、`/health` 正常；数据库故障演练 `/health` 返回 503 | `feat: warm-paper ledger UI for login, ledger, add, stats pages`（ec4406f）；`feat: security headers, status endpoint and deploy workflow guards`（7510ea3） |
| 9 | 2026-12-20 | WorkBuddy 演示发布 | 用户要求「先把项目部署在 WorkBuddy 上，给一个演示链接」 | **出现问题并修复**：首次发布 `SITES_INSTALL_FAILED`（锁文件 `resolved` 指向 npmmirror → `EALLOWREMOTE`；本机重装又暴露 better-sqlite3 需现场编译 C++ 且无 VS 工具）→ 把锁文件地址改为官方 `registry.npmjs.org`，数据库驱动改成 Node 22 内置 `node:sqlite`（`src/lib/db.ts` 封装，移除 better-sqlite3 与 Dockerfile 编译工具）→ 重新发布成功 | 发布成功：`verified:true`、`deployedAs:http-service`；实测线上：完整分享链接落地 `/login` 200，`/health` 返回 `{"status":"ok","db":"ok"}`，演示账号登录 200，`/transactions` 200（5 条种子数据），`/api/ai/parse`（`LLM_MOCK=1` 规则桩）返回「午饭 15」草稿 | `fix: switch to built-in node:sqlite and official npm registry lock URLs`（59dcfd7） |
| 10 | 2026-12-20 | AI 自动账单分析（扩展） | 用户需求：「我想要你加一个AI自动分析账单的功能」；要求分析月度账单、给出健康度与建议，并沿用大模型 + 失败/超时兜底的思路 | **采纳**：新增 `src/lib/analysis.ts`（聚合事实 `buildAnalysisFacts`、规则分析 `buildRuleAnalysis`、真实 LLM 解读 + 失败回退）与 `POST /api/ai/analyze`；统计页新增「AI 账单分析」卡片（健康度评分、结论摘要、洞察卡片、建议，「重新分析」按钮与来源/兜底标注）；只把聚合指标发送给模型，不含备注原文；与 FR-7 共用限流与 `ai_calls` | 新增测试 13 项（unit 6 + integration 7）一次通过；全量 13 文件 78 项通过，lint / typecheck / build 通过；本地生产模式实测演示账号：`source:rules`、score 87「优秀」，统计页含「AI 账单分析」 | `feat: AI monthly bill analysis with rule fallback (POST /api/ai/analyze)`（f10e6f9） |

| 11 | 2026-12-20 | 自定义分类与 AI 自动建议新分类（扩展） | 用户需求：「我感觉这个分类可能不太全面，不一定能满足用户的需求，所以我想让你加一个给用户自动添加分类的功能」 | **采纳**：① 新增 `/categories` 分类管理页（`CategoriesClient.tsx`）支持支出 / 收入分类新增、重命名、删除，桌面侧栏、移动端顶部与统计页加入口；② 「记一笔」页分类下拉旁支持内联「＋ 新建分类」并自动选中，重名时回退选择已有同名分类；③ `llm.ts` 规则桩新增常见新分类映射（运动健身、医疗健康、通讯网络、个人护理、人情往来、快递物流、数码电子、住宿水电、旅行出游、宠物），并支持用户自定义分类名直接命中；④ 真实模型新增可选 `suggestNewCategory`，经清洗校验后以 `draft.suggestedCategory = { name, type }` 返回，**仅建议不落库**，前端展示「添加并使用」按钮点击才 `POST /api/categories`，非法 / 过长 / 重名建议忽略或直接选用已有分类 | 先提交失败测试（unit 8 + integration 5），实现后 13 项新增测试全部通过；全量 15 文件 91 项测试通过，lint / typecheck / build 通过；本地生产模式实测：`/categories` 200，`/add` 含「新建分类」入口，「健身房 30」解析为 `categoryName:"其他", suggestedCategory:{name:"运动健身",type:"expense"}`，创建「运动健身」后再次解析直接命中该分类，重名返回 409，删除返回 204 | `test: add ai category suggestion rules and api tests (red)` → `feat: custom category management and ai category suggestions` |

| 12 | 2026-12-20 | 白底简约风 + 移除规则提示 + 用户自接入大模型 Key | 用户需求：「前端页面的风格调成白色底的，这样看上去会比较简约」；去掉统计页「当前为本地规则分析模式（尚未配置大模型 Key 或 LLM_MOCK=1）；接入 DeepSeek 后会由大模型生成更自然的解读。」；「加一个让用户可以接入大模型 api key 的入口」 | **采纳**：① 主题改为纯白页面（`paper=#FFFFFF`）+ 卡片内分区浅灰 `subtle=#F7F6F3`，侧栏/顶栏/登录页全白、细边框与更轻阴影，保留墨绿主色与珊瑚橙强调；② 删除统计页上述提示，AI 分析卡片头部增加「模型设置」链接；③ 新增 `/settings` 设置页（服务商预设 DeepSeek / 通义千问 / 智谱 GLM / Kimi / 自定义）+ `GET/PUT/DELETE /api/ai/settings`、`POST /api/ai/settings/test`；Key 用 AES-256-GCM（密钥由 SESSION_SECRET 派生）加密存 `user_ai_settings`，接口只返回 `••••••••` + 末 4 位；`getEffectiveLlmConfig` 让用户 Key 优先于全局 `LLM_MOCK=1`，AI 快记与账单分析均已接入；自定义 Base URL 正式环境仅允许 https，模型名与 Key 格式校验 | 先提交失败测试（unit 4 + integration 9），实现后 13 项新增测试全部通过；全量 17 文件 104 项测试通过，lint / typecheck / build 通过；本地生产模式实测：`/settings` 200，统计页不再含旧提示且含「模型设置」，保存 Key 后返回 `mode:"user", maskedKey:"••••••••5678"`，SQLite 仅存 `v1.` 密文不含明文，清除后回到 `mode:"mock"` | `test: add user ai key crypto and settings api tests (red)` → `feat: white minimal theme, remove analysis notice and add user ai key settings`（c01afe3） |

| 13 | 2026-12-20 | 工程完善 + 大模型调用开关 | 用户要求完善工程面：Playwright E2E、安全细节、默认分类稳定标识、备份与告警、迁移版本表、三宽度视觉回归；并反馈「填入 API Key 之后不能停止调用模型，需要能随时开启和停止大模型调用」 | **采纳**：① 设置页/接口新增大模型开关：`PATCH /api/ai/settings { enabled }`，暂停后保留 Key 但强制走本地规则（不请求外部、不回退服务器 Key、测试连接禁用 400），重新开启或再次保存恢复；② 设置页改为服务端注入初值，移除「设置加载中」；③ 新增 Playwright 配置与 3 条功能冒烟 + 1 条三宽度响应式截图（18 张，输出 `docs/evidence/responsive/`），CI 增加 `e2e` job 且 `deploy` 需 `[quality, e2e]`；④ CSRF Origin / Fetch Metadata 校验、HSTS、`AI_CUSTOM_API_HOSTS` 自定义域名白名单、测试连接 5 次/10 分钟限流、`:focus-visible` 焦点样式；⑤ 默认分类新增 `system_key` 稳定标识（AI 规则重命名后仍命中、删除后建议补建），`categories` 与 `user_ai_settings` 新列由幂等升级补齐；⑥ `schema_migrations` 版本表 + 跟踪式迁移脚本；⑦ `VACUUM INTO` 备份 / 完整性校验 / 恢复脚本与本地真实演练；⑧ `uptime.yml` 探活失败 Webhook 告警（企业微信/飞书/钉钉/通用） | 先写迁移/备份测试并补设置、安全、分类用例；最终 `npm test` 19 文件 118 项全部通过；`lint` / `typecheck` / `next build` 通过；`PW_CHANNEL=chrome npx playwright test` 4 passed（含 375/768/1280 无横向滚动）；实测备份→误删 1→0→恢复→1 且 `integrity_check=ok`；`npm run migrate` 本地库跳过 3 个已记录版本、`schema_migrations` 3 行 | `feat: e2e tests, ai call toggle, category system keys and ops hardening`（1d7b429）+ 本文档提交 |

| 14 | 2026-12-20 | 修复预览网关反代下登录 CSRF 误拦（线上反馈） | 用户发送线上登录截图：输入演示账号后提示「请求来源校验失败」 | **问题定位并修复**：新增的 CSRF Origin 校验只比对 Host / `X-Forwarded-Host` / `url.host` / `APP_URL`；WorkBuddy 预览网关改写了 Host 且未透传 `X-Forwarded-Host`，浏览器同源请求的 `Origin=https://light-ledger-65417.app.workbuddy.host` 与内部 Host 不匹配 → 403 `CSRF_ORIGIN_MISMATCH`。修复：① 浏览器 `Sec-Fetch-Site: same-origin` 时信任（`cross-site` 始终拒绝、`same-site` 仍按源比对拒绝）；② 支持 `APP_URL` 与新增 `TRUSTED_ORIGINS`（逗号分隔）信任来源；③ 预览发布启动命令注入 `APP_URL=https://light-ledger-65417.app.workbuddy.host`；补反向代理场景测试（3 种放行 + 同站跨源拒绝）并同步文档 | `security.test.ts` 7 项通过，全量 19 文件 119 项通过，lint / typecheck 通过；重新发布预览后用携带分享 Cookie + `Origin` 请求实测 POST `/api/auth/login` 不再返回 403（正确进入登录校验），页面可正常登录 | `fix: allow proxied same-origin csrf via fetch metadata and trusted origins`（7b9d4f8） |

| 15 | 2026-12-20 | AI 记账助手模式提示 + 「识别并保存」（懒人模式） | 用户：「如果我确实很懒，就想要一个 AI 助手根据我输入的内容帮我一键填写好呢？你可以实现这个功能吗？」（此前已说明暂停大模型后 AI 识别仍走本地规则） | **采纳**：① 记一笔页加载 `/api/ai/settings`，按模式显示徽标与说明：大模型识别 / 大模型识别 · 服务器默认 / 本地规则识别 / 本地规则 · 已暂停大模型；② 保留「AI 识别」填表后再保存，新增「识别并保存」按钮：点击一次完成解析 →（如有建议分类先创建/复用）→ 保存交易 → 跳转账单页；③ 识别提示按模式区分「AI 已识别为…」/「已按本地规则识别为…」；自动保存失败保留表单并提示手工保存；`/api/ai/parse` 仍不写库 | 新增 E2E 用例：默认「本地规则识别」徽标 + 「昨天 奶茶 9」点「识别并保存」→ 账单出现支出/餐饮/-¥9.00；设置页暂停后跳转记一笔断言徽标为「本地规则 · 已暂停大模型」且仍可代填；`PW_CHANNEL=chrome npm run test:e2e` 5 passed（11.6s：4 功能冒烟 + 1 响应式）；Vitest 19 文件 119 项、lint / typecheck / build 通过 | `feat: ai assistant mode badge and one-click recognize-and-save`（287b35b） |

| 16 | 2026-12-20 | 修复本地规则把「收入」误判为支出 | 用户反馈：「如果在我没有调用大模型的情况下，我说我今天收入了30块，他还是会给我识别成支出」 | 复现确认：`INCOME_RULES` 仅覆盖生活费 / 兼职 / 奖学金等关键词，未命中后 `isIncome=false` 进入支出规则并落到支出「其他」。修复：新增通用收入关键词 `收入 / 进账 / 入账 / 到账 / 赚了 / 赚到 / 挣了 / 挣到 / 进钱`；命中且无具体分类时归入收入「其他」（置信度 0.85）；具体收入分类缺失时改回退收入「其他」并建议补建原分类，不再误判支出；支出规则不受影响 | 新增 3 项测试（`llm-rules` 2 + `ai-parse` 1），修复前确认失败、修复后通过；全量 19 文件 122 项通过，lint / typecheck / build 通过；线上预览复测「我今天收入了30块」返回收入 / 其他 / 3000 分 | `fix: recognize generic income phrases in local ai rules`（f26c67c） |

| 17 | 2026-12-20 | 真实大模型下「识别并保存」账目"消失"（模型编造过期日期） | 用户反馈：「用了大模型之后，没有真正保存到记账那里」 | **线上复现定位**：演示账号在预览配置了 DeepSeek Key（`GET /api/ai/settings` → `mode:"user"`）；调用 `POST /api/ai/parse` 两次均返回 `occurredAt:"2025-06-11"`；查询 `GET /api/transactions?month=2025-06` 发现 5 笔测试记录全被存进 2025 年 6 月，而账单页默认查当月 2026-12 → 记录存在但看不到。**修复**：① `callLlmForDraft` 用户消息注入「今天是 YYYY-MM-DD（Asia/Shanghai）」与昨天/前天换算，SYSTEM 提示要求 `occurredAt` 按今天计算；② `normalizeLlmOutput` 新增 `isAcceptableLlmDate`（只接受今天往前 366 天内、允许 +1 天时区，否则回落今天）；③ 「记一笔」页服务端注入 `initialAiMode`，首屏不再闪「本地规则识别」；④ 保存后按记录月份跳转 `/transactions?month=YYYY-MM`，账单页读取该参数；⑤ 修复真实模型按提示返回 `category:"其他" + suggestNewCategory` 时建议被吞的问题 | 新增 5 项 Vitest（`llm-normalize` 3 + `ai-parse` 1 + `category-suggest` 1），修复前确认失败（`expected '2025-06-11' to be '2026-12-20'` 等），修复后全量 20 文件 127 项通过；新增真实大模型模式 E2E（`scripts/e2e-llm-stub.mjs` + `playwright.llm.config.ts` + `tests/e2e-llm/save.spec.ts`）2 条通过，原 E2E 5 条通过；lint / typecheck / build 通过；CI `e2e` job 追加真实大模型 E2E 步骤 | `fix: correct hallucinated llm dates and real-llm one-click save; add real-llm e2e`（2597e3b） |

| 18 | 2026-12-24 | 支付渠道（微信 / 支付宝等）关键词识别与统计 | 用户提议：「加入对平日常用的微信支付、支付宝支付等进行关键词检测，并对不同平台支付情况进行分类总结，方便用户查看」；讨论后确认按渠道级 MVP 实施（分类与渠道分离、可手动修改、历史数据不硬猜） | **采纳**：① 新增 `src/lib/payment-channels.ts`（支付宝 / 微信支付 / 校园卡 / 银行卡 / 现金 / 其他支付，关键词优先级 + 英文词边界，标签与 normalize 共用）；② `transactions` 新增 `payment_channel` 列（旧库 `applySchemaUpgrades` 幂等补列默认空串不改写历史；`migrations/004_payment_channel.sql` 补索引）；③ 交易接口支持 `paymentChannel` 创建/编辑/校验与 `?channel=` 筛选（`none`=未记录），CSV 导出新增「支付方式」列；④ `GET /api/stats` 新增 `byChannel`（金额 / 笔数 / 占比）；⑤ AI 快记规则桩与真实模型均识别渠道并在草稿中返回 `paymentChannel`，模型缺失/非法时按原文关键词兜底；⑥ 「记一笔」支付方式下拉（AI 自动回填、可改），账单行内徽标 + 支付方式筛选 + 编辑可改，统计页新增「支付方式分布」卡片；种子示例数据补充渠道 | 新增测试：`payment-channel` 单元 5 项、交易接口支付方式 CRUD/筛选/校验、AI 解析规则 + 真实模型渠道与兜底、统计 `byChannel` 与 CSV 支付方式列/筛选、迁移 004 与旧库补列；Vitest 21 文件 135 项通过，lint / typecheck / build 通过；E2E 默认 5 条 + 真实大模型模式 3 条通过（新增支付宝徽标 / 筛选 / 统计分布断言） | `feat: payment channel detection, filtering, stats and ai parsing`（62e6d9a） |

## 二、翻车记录（被测试捕获的 AI 缺陷）

### 翻车 #1：未传 `month` 时导出文件名用成了默认当月

- **编号 / 轮次 / 日期**：#1 / 第 6 轮 / 2026-12-20
- **我的提示词**（摘要）：按手册 Prompt 6 实现统计与 CSV 导出；`Content-Disposition: attachment; filename="light-ledger-YYYY-MM.csv"`，无 `month` 时为 `light-ledger-all.csv`；先写测试再实现。
- **AI 的产出**：`stats-routes.ts` 导出处理中写成 `const filename = \`light-ledger-${filters.month || 'all'}.csv\`;`，而 `filters.month` 来自 `parseTxFilters()`，在没传 `month` 时被默认成当前月，导致文件名恒为当月而非 `all`。
- **缺陷现象**：`GET /api/export/transactions`（不带 month）返回的 `Content-Disposition` 为 `attachment; filename="light-ledger-2026-12.csv"`，与规格要求的 `light-ledger-all.csv` 不符。
- **捕获测试**：`tests/integration/stats-export.test.ts` → `CSV 导出接口（FR-6） > 带 BOM 与正确响应头，按筛选导出全部匹配记录并防护公式注入`（`expect(all.headers.get('content-disposition')).toBe('attachment; filename="light-ledger-all.csv"')`）
- **报错原文**：
  ```
  AssertionError: expected 'attachment; filename="light-ledger-20…' to be 'attachment; filename="light-ledger-al…' // Object.is equality
  Expected: "attachment; filename=\"light-ledger-all.csv\""
  Received: "attachment; filename=\"light-ledger-2026-12.csv\""
  ```
- **根因分析**：把「筛选默认值」当成了「请求是否携带 month」，没有区分「默认查询当月」和「文件名规则」两个语义。
- **我的修正提示词**：「导出文件名按请求是否带 month 决定：带 → light-ledger-YYYY-MM.csv；不带 → light-ledger-all.csv。」
- **修复提交**：`fd96d76`（`feat: stats api and csv export with formula-injection guard`，同一提交内含 `fix`）
- **回归结果**：修复后 `npm test` → Test Files 8 passed (8)，Tests 46 passed (46)；后续扩充至 135 项仍全部通过。

### 翻车 #2：金额提取正则缺少边界，把超限的 7 位数截成 6 位数

- **编号 / 轮次 / 日期**：#2 / 第 7 轮 / 2026-12-20
- **我的提示词**（摘要）：按手册 Prompt 7 实现规则桩 `parseWithRules`：无法识别金额或金额非法（0、超过上限）时返回 `low_confidence`；期望「奶茶 0」「电脑 9999999」都被拒绝。
- **AI 的产出**：`extractAmountFromText` 使用 `/(?:¥|￥|rmb|RMB)?\s*(\d{1,6}(?:\.\d{1,2})?)\s*(?:元|块|块钱)?/` 提取金额。
- **缺陷现象**：输入「电脑 9999999」时，正则只取前 6 位 `999999`（¥999,999.00），被当成合法金额返回草稿，而不是 `low_confidence` 回退手工表单。
- **捕获测试**：`tests/unit/llm-rules.test.ts` → `AI 规则桩（LLM_MOCK / 离线兜底） > 金额非法（0 元）或超过上限同样视为无法识别`（`expect(parseWithRules('电脑 9999999', CATS, TODAY).ok).toBe(false)`）
- **报错原文**：`× AI 规则桩（LLM_MOCK / 离线兜底） > 金额非法（0 元）或超过上限同样视为无法识别 4ms`（`Tests 1 failed | 60 passed (61)`）
- **根因分析**：正则没有「前后不能是更长数字/小数的一部分」的约束，`\d{1,6}` 对 7 位数字做了前缀截断匹配。
- **我的修正提示词**：「金额提取正则补前后边界，避免把 9999999 截成 999999；长数字/多小数应整体不匹配。」
- **修复提交**：`6795995`（`feat: ai quick-entry with fallback; fix amount extraction boundary`）
- **回归结果**：修复后 `npm test` → Test Files 10 passed (10)，Tests 61 passed (61)；后续扩充至 135 项仍全部通过。

### 翻车 #3：真实大模型把记账日期编造成 2025-06-11，记录"存了却看不到"

- **编号 / 轮次 / 日期**：#3 / 第 17 轮 / 2026-12-20
- **我的提示词**（摘要）：AI 一句话快记的 SYSTEM 提示只写 `occurredAt(YYYY-MM-DD，时区 Asia/Shanghai)`，既没告诉模型今天日期，服务端也只校验「是不是合法日期」就放行。
- **AI 的产出**：真实 DeepSeek 返回 `{"type":"expense","amount":"15","category":"餐饮","occurredAt":"2025-06-11","note":"午饭","confidence":0.95}`；`normalizeLlmOutput` 原样接受。
- **缺陷现象**：线上预览实测 `POST /api/ai/parse` 返回 `occurredAt:"2025-06-11"`；`POST /api/transactions` 返回 201 但记录写进 2025-06；账单页默认查当前月 2026-12，导致 5 笔记录在账本中"消失"，用户反馈"用了大模型之后没有真正保存到记账那里"。
- **捕获测试**：`tests/unit/llm-normalize.test.ts`（`model 编造过期年份回落为今天`）、`tests/integration/ai-parse.test.ts`（`真实模型编造过期日期（2025-06-11）→ 归一化为今天，保存后当期账单可见`）、`tests/e2e-llm/save.spec.ts`（真实浏览器一键识别并保存后行可见）。
- **报错原文**：
  ```
  AssertionError: expected '2025-06-11' to be '2026-12-20' // Object.is equality
  ```
- **根因分析**：大模型没有实时日期概念、会自信编造训练数据里的日期；服务端把"合法日期"误当成"可信日期"。
- **我的修正提示词**：「调用模型时在用户消息里给出今天日期与昨天/前天换算；服务端只接受今天往前 366 天内的日期，超出回落今天；保存后跳到记录所在月份。」
- **修复提交**：`2597e3b`（`fix: correct hallucinated llm dates and real-llm one-click save; add real-llm e2e`）
- **回归结果**：修复前新增用例失败；修复后全量 Vitest 20 文件 127 项通过、默认 E2E 5 条 + 真实大模型模式 E2E 2 条通过；线上预览同步清理了误存到 2025-06 的 5 笔测试记录。

## 三、迁移与跟进记录

- [x] 第 0–18 轮已全部记录并与提交对应；各轮的真实运行结果见上表。
- [x] 翻车记录 3 条均为测试真实捕获、保留失败输出并有修复提交与回归结果（#3 为线上真实大模型复现后固化为自动化测试）。
- [x] 2026-12-20 发布准备调整：WorkBuddy 发布沙箱安装依赖失败（锁文件 `resolved` 指向 npmmirror 被拒 `EALLOWREMOTE`；本机重装又发现原生模块 better-sqlite3 需 Visual Studio 现场编译失败）→ 锁文件下载地址改为官方 `registry.npmjs.org`，数据库驱动切换为 Node 22 内置 `node:sqlite`（`src/lib/db.ts` 薄封装、移除 better-sqlite3 依赖与 Docker 编译工具）；复验 `npm ci`、lint、typecheck、65 项测试、`next build`、seed 全部通过。
- [ ] Prompt 10–15（CI/CD 证据、报告、截图、演示）完成后继续在本文件追加。
- [ ] 报告 4.2「提示词记录」建议从本文件挑选：第 4 轮（金额解析与越权）、第 5 轮（预算边界一次通过）、第 6 轮（翻车 #1）、第 7 轮（翻车 #2 + 超时兜底）、第 8 轮（视觉与安全加固）。
