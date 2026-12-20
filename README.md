# 轻记 LightLedger

> 为没有记账习惯的大学生提供「一句话记一笔、月底知道钱花哪了」的轻量生活费记账 Web 应用。

- 线上地址：**待部署**（部署后更新）
- Git 仓库：<https://github.com/hjiancheng/light-ledger>
- 演示账号：**待种子数据初始化后填写**

## 状态

🚧 开发中（当前阶段：需求规格已完成，即将进入项目骨架与首次上线）。

## 核心功能

1. **收支记录**：记一笔 / 编辑 / 删除，按月份、类型、分类、关键词筛选与分页。
2. **月度预算与提醒**：总预算与分类预算，正常 / 预警（≥80%）/ 超支（>100%）三态。
3. **统计与导出**：当月收支汇总、分类占比、每日支出趋势，CSV 导出（防公式注入）。
4. **亮点：AI 一句话记账**：输入「午饭 15」自动生成记账草稿；超时 / 失败 / 无法识别时自动回退手工表单。
5. **账号与安全**：注册 / 登录 / 登出、会话 Cookie、严格用户数据隔离（越权返回 404）。

## 技术栈

- 前端 + 后端：Next.js 15（App Router）+ TypeScript + Tailwind CSS
- 数据库：SQLite（better-sqlite3），金额以整数「分」存储
- 测试：Vitest
- 部署与 CI/CD：Docker + GitHub Actions（待 Prompt 2 / Prompt 10 落地）
- AI：DeepSeek（OpenAI 兼容接口），未配置 Key 或 `LLM_MOCK=1` 时使用本地规则桩

## 本地启动（脚手架完成后可用）

```bash
npm install
cp .env.example .env       # 填写 SESSION_SECRET 等
npm run migrate            # 初始化数据库
npm run seed               # 写入演示账号与种子数据
npm run dev                # http://localhost:3000
npm test                   # 自动化测试
```

## 文档

- 产品规格与验收标准：[spec.md](./spec.md)
- Vibe Coding 过程记录：[AI_LOG.md](./AI_LOG.md)
- 实施计划：[PLAN.md](./PLAN.md)

## 目录结构（规划）

```
qingji/
├─ src/
│  ├─ app/            # 页面与 API 路由
│  ├─ components/     # 通用组件
│  └─ lib/            # 数据库、鉴权、金额、预算、CSV、LLM 等
├─ migrations/        # SQL 迁移
├─ scripts/           # migrate / seed / package
├─ tests/             # 单元测试与接口测试
├─ docs/              # 运维、CI/CD、证据截图
└─ .github/workflows/ # CI/CD
```
