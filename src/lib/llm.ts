import { getLlmConfig, type LlmConfig } from './config';
import { isValidDateStr, todayInShanghai } from './dates';
import type { Db } from './db';
import { AppError } from './http';
import { extractAmountFromText, parseAmountToCents } from './money';

export type LlmFallbackReason = 'timeout' | 'upstream_error' | 'invalid_output' | 'low_confidence';

export interface RuleCategory {
  id: number;
  name: string;
  type: 'expense' | 'income';
}

export interface QuickDraft {
  type: 'expense' | 'income';
  amountCents: number;
  categoryId: number;
  categoryName: string;
  occurredAt: string;
  note: string;
  confidence: number;
}

export type QuickResult =
  | { ok: true; draft: QuickDraft }
  | { ok: false; fallback: true; reason: LlmFallbackReason };

const INCOME_RULES: Array<{ category: string; keywords: string[] }> = [
  { category: '生活费', keywords: ['生活费', '家里给', '转账'] },
  { category: '兼职', keywords: ['兼职', '工资', '家教', '实习', '勤工'] },
  { category: '奖学金', keywords: ['奖学金', '助学金', '奖金'] },
];

const EXPENSE_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: '餐饮',
    keywords: ['饭', '午餐', '晚餐', '早餐', '夜宵', '奶茶', '咖啡', '外卖', '食堂', '零食', '水果', '餐', '烧烤', '火锅'],
  },
  { category: '交通', keywords: ['地铁', '公交', '打车', '滴滴', '高铁', '火车', '机票', '单车', '停车', '加油', '车费', '路费'] },
  { category: '学习', keywords: ['书', '教材', '打印', '文具', '网课', '课程', '考试', '资料', '学习', '报名费'] },
  { category: '娱乐', keywords: ['电影', '游戏', 'KTV', '唱歌', '演唱会', '旅游', '聚会', '娱乐', '桌游'] },
  { category: '购物', keywords: ['买', '淘宝', '京东', '拼多多', '衣服', '鞋', '日用', '超市', '购物'] },
];

function shiftDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function pickCategory(
  categories: RuleCategory[],
  type: 'expense' | 'income',
  preferredName: string,
): RuleCategory | undefined {
  return (
    categories.find((c) => c.type === type && c.name === preferredName) ??
    categories.find((c) => c.type === type && c.name === '其他') ??
    categories.find((c) => c.type === type)
  );
}

/** 本地规则桩：不访问外网，离线 / CI / 无 Key 时可稳定给出草稿或 low_confidence */
export function parseWithRules(
  text: string,
  categories: RuleCategory[],
  today: string = todayInShanghai(),
): QuickResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, fallback: true, reason: 'low_confidence' };

  const amountCents = extractAmountFromText(trimmed);
  if (amountCents === null) return { ok: false, fallback: true, reason: 'low_confidence' };

  const isIncome = INCOME_RULES.some((rule) => rule.keywords.some((keyword) => trimmed.includes(keyword)));
  let type: 'expense' | 'income' = isIncome ? 'income' : 'expense';
  let matchedName = '其他';
  let confidence = 0.6;

  if (isIncome) {
    const rule = INCOME_RULES.find((item) => item.keywords.some((keyword) => trimmed.includes(keyword)));
    if (rule) {
      matchedName = rule.category;
      confidence = 0.9;
    }
    if (!pickCategory(categories, 'income', matchedName)) type = 'expense';
  }

  if (type === 'expense') {
    const rule = EXPENSE_RULES.find((item) => item.keywords.some((keyword) => trimmed.includes(keyword)));
    if (rule) {
      matchedName = rule.category;
      confidence = 0.9;
    } else {
      matchedName = '其他';
      confidence = 0.6;
    }
  }

  const category = pickCategory(categories, type, matchedName);
  if (!category) return { ok: false, fallback: true, reason: 'low_confidence' };

  let occurredAt = today;
  if (trimmed.includes('前天')) occurredAt = shiftDate(today, -2);
  else if (trimmed.includes('昨天')) occurredAt = shiftDate(today, -1);

  return {
    ok: true,
    draft: {
      type,
      amountCents,
      categoryId: category.id,
      categoryName: category.name,
      occurredAt,
      note: trimmed.slice(0, 100),
      confidence: category.name === matchedName ? confidence : Math.min(confidence, 0.6),
    },
  };
}

function stripCodeFence(content: string): string {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(content.trim());
  return fenced ? fenced[1]! : content.trim();
}

function normalizeLlmOutput(raw: unknown, text: string, categories: RuleCategory[]): QuickResult {
  if (!raw || typeof raw !== 'object') return { ok: false, fallback: true, reason: 'invalid_output' };
  const data = raw as Record<string, unknown>;

  if (data.type !== 'expense' && data.type !== 'income') {
    return { ok: false, fallback: true, reason: 'invalid_output' };
  }
  const amount = parseAmountToCents(data.amount);
  if (!amount.ok) return { ok: false, fallback: true, reason: 'invalid_output' };
  if (typeof data.confidence !== 'number' || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1) {
    return { ok: false, fallback: true, reason: 'invalid_output' };
  }
  if (typeof data.category !== 'string' || data.category.trim() === '') {
    return { ok: false, fallback: true, reason: 'invalid_output' };
  }
  if (data.confidence < 0.5) return { ok: false, fallback: true, reason: 'low_confidence' };

  const type = data.type;
  const rawCategory = data.category.trim();
  const category =
    categories.find((c) => c.type === type && c.name === rawCategory) ??
    categories.find((c) => c.type === type && c.name === '其他') ??
    categories.find((c) => c.type === type);
  if (!category) return { ok: false, fallback: true, reason: 'invalid_output' };

  const today = todayInShanghai();
  const occurredAt =
    typeof data.occurredAt === 'string' && isValidDateStr(data.occurredAt) ? data.occurredAt : today;
  const note =
    typeof data.note === 'string' && data.note.trim() !== '' ? data.note.trim().slice(0, 100) : text.trim().slice(0, 100);

  return {
    ok: true,
    draft: {
      type,
      amountCents: amount.cents,
      categoryId: category.id,
      categoryName: category.name,
      occurredAt,
      note,
      confidence: data.confidence,
    },
  };
}

const SYSTEM_PROMPT = [
  '你是大学生记账助手，把用户的一句话解析成一条记账草稿。',
  '只输出一个 JSON 对象，不要输出任何解释或 markdown。',
  'JSON 字段：type("expense"|"income")、amount(字符串，最多两位小数的正数，单位元)、',
  'category(字符串，必须从给定分类列表里选，且 type 与分类类型一致)、occurredAt(YYYY-MM-DD，时区 Asia/Shanghai)、',
  'note(字符串，<=100 字)、confidence(0~1 的数字，表示你对解析结果的把握)。',
  '如果无法确定金额或类型，把 confidence 设为 0.2。',
].join('');

/**
 * 调用 OpenAI 兼容的 chat/completions 接口，带超时与兜底。
 * 任何失败都不会抛出到上层，而是返回 fallback 结果。
 */
export async function callLlmForDraft(
  text: string,
  categories: RuleCategory[],
  cfg: LlmConfig,
  fetchImpl: typeof fetch = fetch,
  today: string = todayInShanghai(),
): Promise<QuickResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  const categoryOptions = categories.map((c) => ({ name: c.name, type: c.type }));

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
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `可选分类：${JSON.stringify(categoryOptions)}\n用户输入：${text}` },
          ],
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const aborted =
        controller.signal.aborted || (error as { name?: string } | null)?.name === 'AbortError';
      return { ok: false, fallback: true, reason: aborted ? 'timeout' : 'upstream_error' };
    }

    if (!response.ok) return { ok: false, fallback: true, reason: 'upstream_error' };

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return {
        ok: false,
        fallback: true,
        reason: controller.signal.aborted ? 'timeout' : 'invalid_output',
      };
    }

    const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
      ?.message?.content;
    if (typeof content !== 'string') return { ok: false, fallback: true, reason: 'invalid_output' };

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripCodeFence(content));
    } catch {
      return { ok: false, fallback: true, reason: 'invalid_output' };
    }

    return normalizeLlmOutput(parsed, text, categories);
  } finally {
    clearTimeout(timer);
  }
}

export interface ParsedDraftCategory {
  id: number;
  name: string;
  type: 'expense' | 'income';
}

/**
 * 完整流程：限流检查 → 规则桩或真实 LLM → 记录 ai_calls（不存原文/Key）→ 返回草稿或兜底。
 */
export async function parseQuickEntry(
  db: Db,
  userId: number,
  text: string,
  options: { fetchImpl?: typeof fetch; categories?: RuleCategory[] } = {},
): Promise<QuickResult> {
  const cfg = getLlmConfig();
  const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const used = db
    .prepare('SELECT COUNT(*) AS n FROM ai_calls WHERE user_id = ? AND created_at >= ?')
    .get(userId, cutoff) as { n: number };
  if (used.n >= cfg.rateLimitPerHour) {
    throw new AppError(429, 'AI_RATE_LIMITED', '今天说得有点多，休息一下再试试');
  }

  const categories =
    options.categories ??
    (db
      .prepare('SELECT id, name, type FROM categories WHERE user_id = ? ORDER BY id ASC')
      .all(userId) as ParsedDraftCategory[]);

  const started = Date.now();
  let result: QuickResult;
  try {
    result =
      cfg.mock || !cfg.apiKey
        ? parseWithRules(text, categories)
        : await callLlmForDraft(text, categories, cfg, options.fetchImpl);
  } catch {
    result = { ok: false, fallback: true, reason: 'upstream_error' };
  }
  const latencyMs = Date.now() - started;

  try {
    db.prepare('INSERT INTO ai_calls (user_id, ok, fallback_reason, latency_ms) VALUES (?, ?, ?, ?)').run(
      userId,
      result.ok ? 1 : 0,
      result.ok ? null : result.reason,
      latencyMs,
    );
  } catch {
    // 记录失败不影响主流程
  }

  return result;
}
