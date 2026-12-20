import { z } from 'zod';
import { budgetPercent, budgetStatus } from './budget';
import type { LlmConfig } from './config';
import { getEffectiveLlmConfig } from './user-ai';
import { daysInMonth, isValidMonthStr } from './dates';
import type { Db } from './db';
import { AppError, badRequest } from './http';
import type { LlmFallbackReason } from './llm';
import { formatMoney } from './money';
import type {
  AnalysisFacts,
  AnalysisInsight,
  AnalyzeResponse,
  BillAnalysis,
} from './view-types';

function previousMonth(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year!, mon! - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 从数据库聚合某月的分析所需事实（只含聚合指标，不含任何交易备注原文） */
export function buildAnalysisFacts(db: Db, userId: number, month: string): AnalysisFacts {
  const totals = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense,
              COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income,
              COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN type = 'expense' THEN 1 ELSE 0 END), 0) AS expenseCount
       FROM transactions
       WHERE user_id = ? AND substr(occurred_at, 1, 7) = ?`,
    )
    .get(userId, month) as { expense: number; income: number; total: number; expenseCount: number };

  const prevMonth = previousMonth(month);
  const prev = db
    .prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS expense FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(occurred_at, 1, 7) = ?`,
    )
    .get(userId, prevMonth) as { expense: number };

  const topCategories = (
    db
      .prepare(
        `SELECT c.name AS name, SUM(t.amount_cents) AS amountCents
         FROM transactions t JOIN categories c ON c.id = t.category_id
         WHERE t.user_id = ? AND t.type = 'expense' AND substr(t.occurred_at, 1, 7) = ?
         GROUP BY c.id, c.name
         ORDER BY amountCents DESC, c.id ASC
         LIMIT 3`,
      )
      .all(userId, month) as Array<{ name: string; amountCents: number }>
  ).map((row) => ({
    name: row.name,
    amountCents: row.amountCents,
    percent: totals.expense === 0 ? 0 : Math.round((row.amountCents / totals.expense) * 1000) / 10,
  }));

  const maxDayRow = db
    .prepare(
      `SELECT occurred_at AS date, SUM(amount_cents) AS expenseCents
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(occurred_at, 1, 7) = ?
       GROUP BY occurred_at
       ORDER BY expenseCents DESC, occurred_at ASC
       LIMIT 1`,
    )
    .get(userId, month) as { date: string; expenseCents: number } | undefined;

  const budgetRows = db
    .prepare(
      `SELECT b.category_id AS categoryId, b.amount_cents AS amountCents, c.name AS categoryName
       FROM budgets b
       LEFT JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
       WHERE b.user_id = ? AND b.month = ?
       ORDER BY CASE WHEN b.category_id IS NULL THEN 0 ELSE 1 END, b.id ASC`,
    )
    .all(userId, month) as Array<{ categoryId: number | null; amountCents: number; categoryName: string | null }>;

  const spentRows = db
    .prepare(
      `SELECT category_id AS categoryId, COALESCE(SUM(amount_cents), 0) AS spent
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND substr(occurred_at, 1, 7) = ?
       GROUP BY category_id`,
    )
    .all(userId, month) as Array<{ categoryId: number; spent: number }>;
  const spentMap = new Map(spentRows.map((row) => [row.categoryId, row.spent]));

  let totalBudget: AnalysisFacts['totalBudget'] = null;
  const categoryBudgets: AnalysisFacts['categoryBudgets'] = [];
  for (const row of budgetRows) {
    const spentCents = row.categoryId === null ? totals.expense : (spentMap.get(row.categoryId) ?? 0);
    const view = {
      amountCents: row.amountCents,
      spentCents,
      percent: budgetPercent(spentCents, row.amountCents),
      status: budgetStatus(spentCents, row.amountCents),
    };
    if (row.categoryId === null) totalBudget = view;
    else categoryBudgets.push({ name: row.categoryName ?? '未分类', ...view });
  }

  const monthDays = daysInMonth(month);
  const expenseChangePercent =
    prev.expense > 0 ? Math.round(((totals.expense - prev.expense) / prev.expense) * 1000) / 10 : null;

  return {
    month,
    empty: totals.total === 0,
    incomeCents: totals.income,
    expenseCents: totals.expense,
    netCents: totals.income - totals.expense,
    savingsRate:
      totals.income > 0 ? Math.round(((totals.income - totals.expense) / totals.income) * 1000) / 10 : null,
    transactionCount: totals.total,
    expenseCount: totals.expenseCount,
    prevMonth,
    prevExpenseCents: prev.expense,
    expenseChangePercent,
    topCategories,
    dailyAverageCents: Math.round(totals.expense / monthDays),
    maxDay: maxDayRow ? { date: maxDayRow.date, expenseCents: maxDayRow.expenseCents } : null,
    totalBudget,
    categoryBudgets,
  };
}

function levelFor(score: number): string {
  if (score >= 85) return '优秀';
  if (score >= 70) return '良好';
  if (score >= 55) return '注意';
  return '预警';
}

function computeScore(facts: AnalysisFacts): number {
  if (facts.empty) return 0;
  let score = 82;
  if (facts.savingsRate !== null) {
    if (facts.savingsRate >= 30) score += 8;
    else if (facts.savingsRate >= 10) score += 3;
    else if (facts.savingsRate < 0) score -= 20;
  } else if (facts.incomeCents === 0) {
    score -= 4;
  }
  if (facts.totalBudget) {
    if (facts.totalBudget.status === 'exceeded') score -= 22;
    else if (facts.totalBudget.status === 'warning') score -= 8;
    else score += 3;
  } else {
    score -= 3;
  }
  score -= 8 * facts.categoryBudgets.filter((budget) => budget.status === 'exceeded').length;
  const top = facts.topCategories[0];
  if (top && top.percent >= 50) score -= 6;
  if (facts.expenseChangePercent !== null && facts.expenseChangePercent > 30) score -= 5;
  return Math.max(0, Math.min(100, score));
}

/** 本地规则版分析（LLM_MOCK=1 时直接使用；大模型失败/超时/输出非法时作为兜底） */
export function buildRuleAnalysis(facts: AnalysisFacts): BillAnalysis {
  const score = computeScore(facts);
  const level = facts.empty ? '待记录' : levelFor(score);

  if (facts.empty) {
    return {
      score,
      level,
      headline: '这个月还没有记账，先从第一笔开始',
      summary: '本月还没有收支记录，记几笔之后就能看到消费结构、预算进度和针对你的建议。',
      insights: [
        { label: '收支概况', text: '本月暂无收入与支出记录。', tone: 'neutral' },
        { label: '预算进度', text: facts.totalBudget ? '已设置预算，但还没有支出发生。' : '本月还没有设置预算。', tone: 'neutral' },
      ],
      suggestions: ['先记下第一笔支出或收入，再来生成分析，结论会更有参考价值。'],
    };
  }

  let headline: string;
  if (facts.totalBudget?.status === 'exceeded') headline = '本月已经超支，建议马上收紧开支';
  else if (facts.netCents < 0) headline = '本月支出大于收入，注意控制节奏';
  else if (facts.totalBudget?.status === 'warning') headline = '预算快用完了，留意接下来的花销';
  else if (facts.savingsRate !== null && facts.savingsRate >= 30) headline = '收支很健康，继续保持';
  else headline = '本月收支整体平稳';

  const summaryParts: string[] = [
    `本月收入 ${formatMoney(facts.incomeCents)}、支出 ${formatMoney(facts.expenseCents)}，结余 ${formatMoney(facts.netCents)}。`,
  ];
  const top = facts.topCategories[0];
  if (top) {
    summaryParts.push(`支出最多的是「${top.name}」，占总支出的 ${top.percent}%。`);
  }
  if (facts.totalBudget) {
    summaryParts.push(
      facts.totalBudget.status === 'exceeded'
        ? `已超出总预算 ${formatMoney(facts.totalBudget.spentCents - facts.totalBudget.amountCents)}。`
        : `总预算已用 ${facts.totalBudget.percent}%。`,
    );
  }
  const summary = summaryParts.join('');

  const insights: AnalysisInsight[] = [];
  insights.push({
    label: '收支概况',
    text: `收入 ${formatMoney(facts.incomeCents)}，支出 ${formatMoney(facts.expenseCents)}，结余 ${formatMoney(facts.netCents)}${
      facts.savingsRate === null ? '。' : `（储蓄率 ${facts.savingsRate}%）。`
    }`,
    tone: facts.netCents >= 0 ? 'positive' : 'warning',
  });

  if (top) {
    insights.push({
      label: '支出大头',
      text: `「${top.name}」共 ${formatMoney(top.amountCents)}，占总支出的 ${top.percent}%${
        facts.topCategories[1] ? `；其次是「${facts.topCategories[1].name}」${facts.topCategories[1].percent}%` : ''
      }。`,
      tone: top.percent >= 45 ? 'warning' : 'neutral',
    });
  }

  if (facts.expenseChangePercent !== null) {
    const up = facts.expenseChangePercent > 0;
    const same = facts.expenseChangePercent === 0;
    insights.push({
      label: '环比变化',
      text: same
        ? `与上月支出基本持平（上月 ${formatMoney(facts.prevExpenseCents)}）。`
        : `支出较上月${up ? '增加' : '减少'} ${Math.abs(facts.expenseChangePercent)}%（上月 ${formatMoney(
            facts.prevExpenseCents,
          )}）。`,
      tone: up ? (facts.expenseChangePercent > 20 ? 'warning' : 'neutral') : 'positive',
    });
  } else if (facts.expenseCents > 0) {
    insights.push({ label: '环比变化', text: '上月没有支出记录，暂时看不出变化趋势。', tone: 'neutral' });
  }

  if (facts.totalBudget) {
    const budget = facts.totalBudget;
    const statusText =
      budget.status === 'exceeded'
        ? `已超支 ${formatMoney(budget.spentCents - budget.amountCents)}`
        : budget.status === 'warning'
          ? `已用 ${budget.percent}%，只剩 ${formatMoney(budget.amountCents - budget.spentCents)}`
          : `已用 ${budget.percent}%，节奏正常`;
    insights.push({
      label: '预算进度',
      text: `总预算 ${formatMoney(budget.amountCents)}，已用 ${formatMoney(budget.spentCents)}，${statusText}。`,
      tone: budget.status === 'exceeded' ? 'warning' : budget.status === 'warning' ? 'warning' : 'positive',
    });
  } else {
    insights.push({ label: '预算进度', text: '本月还没有设置总预算，建议先设一个上限。', tone: 'neutral' });
  }

  insights.push({
    label: '支出节奏',
    text: `日均支出 ${formatMoney(facts.dailyAverageCents)}${
      facts.maxDay ? `，单日最高是 ${facts.maxDay.date.slice(5)} 的 ${formatMoney(facts.maxDay.expenseCents)}` : ''
    }。`,
    tone: 'neutral',
  });

  const suggestions: string[] = [];
  if (facts.totalBudget?.status === 'exceeded') {
    suggestions.push(
      `本月已超支 ${formatMoney(facts.totalBudget.spentCents - facts.totalBudget.amountCents)}，接下来优先压缩${
        top ? `「${top.name}」` : ''
      }等非必要开销。`,
    );
  } else if (facts.totalBudget?.status === 'warning') {
    suggestions.push(`预算只剩 ${formatMoney(facts.totalBudget.amountCents - facts.totalBudget.spentCents)}，接下来几天尽量少点外卖和冲动消费。`);
  } else if (!facts.totalBudget) {
    suggestions.push('给本月设置一个总预算，超支前就能收到提醒。');
  }
  if (top && top.percent >= 40) {
    suggestions.push(`「${top.name}」占了近 ${top.percent}% 的支出，可以给它设一个分类预算盯住它。`);
  }
  if (facts.savingsRate !== null && facts.savingsRate < 0) {
    suggestions.push(`本月入不敷出 ${formatMoney(Math.abs(facts.netCents))}，下月先留出固定储蓄再安排消费。`);
  }
  if (facts.expenseChangePercent !== null && facts.expenseChangePercent > 20) {
    suggestions.push(`本月支出比上月多了 ${facts.expenseChangePercent}%，复盘一下最近新增的开销。`);
  }
  if (facts.savingsRate !== null && facts.savingsRate >= 30) {
    suggestions.push(`储蓄率 ${facts.savingsRate}% 很不错，可以把结余的一部分存起来或投入学习。`);
  }
  const exceededCats = facts.categoryBudgets.filter((budget) => budget.status === 'exceeded');
  if (exceededCats.length > 0) {
    suggestions.push(
      `分类预算中 ${exceededCats
        .slice(0, 2)
        .map((budget) => `「${budget.name}」${budget.percent}%`)
        .join('、')} 已超支，下月可以适当调高或减少该类支出。`,
    );
  }
  if (suggestions.length === 0) {
    suggestions.push('坚持每天顺手记账，月底的分析会越来越准。');
  }

  return { score, level, headline, summary, insights: insights.slice(0, 5), suggestions: suggestions.slice(0, 4) };
}

const llmAnalysisSchema = z.object({
  summary: z.string().trim().min(8).max(200),
  insights: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(12),
        text: z.string().trim().min(4).max(80),
        tone: z.enum(['positive', 'neutral', 'warning']).default('neutral'),
      }),
    )
    .min(1)
    .max(5),
  suggestions: z.array(z.string().trim().min(4).max(80)).min(1).max(4),
});

const ANALYSIS_SYSTEM_PROMPT = [
  '你是大学生生活费记账助手，请根据用户某个月的聚合账单事实给出温和、具体、可执行的中文消费分析。',
  '只输出一个 JSON 对象，不要输出 markdown 或解释。字段：',
  'summary(字符串，<=120字，概括本月收支、消费结构与预算状态)，',
  'insights(数组，1~5 项，每项 {label:<=8字短标签, text:<=60字, tone:"positive"|"neutral"|"warning"})，',
  'suggestions(数组，2~4 条，每条 <=50字，具体可执行)。',
  '必须只引用给定的事实数字，不要编造没有出现的金额或分类；语气友善，不训斥。',
].join('');

interface LlmAnalysisOutput {
  summary: string;
  insights: AnalysisInsight[];
  suggestions: string[];
}

async function requestLlmAnalysis(
  facts: AnalysisFacts,
  cfg: LlmConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; content: string } | { ok: false; reason: LlmFallbackReason }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: ANALYSIS_SYSTEM_PROMPT },
            { role: 'user', content: `账单事实（仅聚合数据）：${JSON.stringify(facts)}` },
          ],
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const aborted =
        controller.signal.aborted || (error as { name?: string } | null)?.name === 'AbortError';
      return { ok: false, reason: aborted ? 'timeout' : 'upstream_error' };
    }
    if (!response.ok) return { ok: false, reason: 'upstream_error' };
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'invalid_output' };
    }
    const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
      ?.message?.content;
    if (typeof content !== 'string') return { ok: false, reason: 'invalid_output' };
    return { ok: true, content };
  } finally {
    clearTimeout(timer);
  }
}

function parseLlmAnalysis(content: string): LlmAnalysisOutput | null {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const raw = fenced ? fenced[1]! : trimmed;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = llmAnalysisSchema.safeParse(parsed);
  if (!result.success) return null;
  return result.data;
}

/**
 * 生成账单分析：本地规则分析永远可用；当配置了真实 LLM 时让模型生成解读，
 * 任何失败（超时/上游错误/输出非法）都回退到规则分析并标记 fallback。
 */
export async function analyzeBills(
  db: Db,
  userId: number,
  month: string,
  options: { fetchImpl?: typeof fetch; cfg?: LlmConfig } = {},
): Promise<AnalyzeResponse> {
  if (!isValidMonthStr(month)) throw badRequest('月份格式不正确，应为 YYYY-MM');
  const cfg = options.cfg ?? getEffectiveLlmConfig(db, userId);

  const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const used = db
    .prepare('SELECT COUNT(*) AS n FROM ai_calls WHERE user_id = ? AND created_at >= ?')
    .get(userId, cutoff) as { n: number };
  if (used.n >= cfg.rateLimitPerHour) {
    throw new AppError(429, 'AI_RATE_LIMITED', '今天说得有点多，休息一下再试试');
  }

  const facts = buildAnalysisFacts(db, userId, month);
  const rules = buildRuleAnalysis(facts);

  const elapsed = (started: number) => Date.now() - started;
  const record = (ok: boolean, reason: string | null, started: number) => {
    try {
      db.prepare('INSERT INTO ai_calls (user_id, ok, fallback_reason, latency_ms) VALUES (?, ?, ?, ?)').run(
        userId,
        ok ? 1 : 0,
        reason,
        elapsed(started),
      );
    } catch {
      // 记录失败不影响分析返回
    }
  };

  const started = Date.now();
  if (cfg.mock || !cfg.apiKey) {
    record(true, null, started);
    return { ok: true, month, source: 'rules', fallback: false, analysis: rules, facts };
  }

  const llm = await requestLlmAnalysis(facts, cfg, options.fetchImpl);
  if (!llm.ok) {
    record(false, llm.reason, started);
    return { ok: true, month, source: 'rules', fallback: true, reason: llm.reason, analysis: rules, facts };
  }
  const parsed = parseLlmAnalysis(llm.content);
  if (!parsed) {
    record(false, 'invalid_output', started);
    return { ok: true, month, source: 'rules', fallback: true, reason: 'invalid_output', analysis: rules, facts };
  }
  record(true, null, started);
  return {
    ok: true,
    month,
    source: 'llm',
    fallback: false,
    analysis: {
      ...rules,
      summary: parsed.summary,
      insights: parsed.insights,
      suggestions: parsed.suggestions,
    },
    facts,
  };
}
