import type { LlmConfig } from './config';
import { isValidDateStr, todayInShanghai } from './dates';
import type { Db } from './db';
import { AppError } from './http';
import { extractAmountFromText, parseAmountToCents } from './money';
import { getEffectiveLlmConfig } from './user-ai';
import {
  PAYMENT_CHANNELS,
  detectPaymentChannel,
  normalizePaymentChannel,
  type PaymentChannelId,
} from './payment-channels';

export type LlmFallbackReason = 'timeout' | 'upstream_error' | 'invalid_output' | 'low_confidence';

export interface RuleCategory {
  id: number;
  name: string;
  type: 'expense' | 'income';
  /** 默认分类的稳定标识（重命名后不变），自定义分类为 null/undefined */
  systemKey?: string | null;
}

export interface SuggestedCategory {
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
  /** 识别到的支付渠道；null 表示未提到 */
  paymentChannel: PaymentChannelId | null;
  /** 现有分类都不贴切时，AI 建议用户新建的分类（仅建议，不自动落库） */
  suggestedCategory?: SuggestedCategory;
}

export type QuickResult =
  | { ok: true; draft: QuickDraft }
  | { ok: false; fallback: true; reason: LlmFallbackReason };

interface RuleDef {
  /** 默认分类稳定标识：分类被重命名后仍能命中 */
  systemKey: string;
  category: string;
  keywords: string[];
}

const INCOME_RULES: RuleDef[] = [
  { systemKey: 'living', category: '生活费', keywords: ['生活费', '家里给', '转账'] },
  { systemKey: 'parttime', category: '兼职', keywords: ['兼职', '工资', '家教', '实习', '勤工'] },
  { systemKey: 'scholarship', category: '奖学金', keywords: ['奖学金', '助学金', '奖金'] },
];

/** 通用收入表达：未命中具体收入分类时归入收入「其他」，避免被误判成支出 */
const GENERIC_INCOME_KEYWORDS = ['收入', '进账', '入账', '到账', '赚了', '赚到', '挣了', '挣到', '进钱'];

const EXPENSE_RULES: RuleDef[] = [
  {
    systemKey: 'food',
    category: '餐饮',
    keywords: ['饭', '午餐', '晚餐', '早餐', '夜宵', '奶茶', '咖啡', '外卖', '食堂', '零食', '水果', '餐', '烧烤', '火锅'],
  },
  { systemKey: 'transport', category: '交通', keywords: ['地铁', '公交', '打车', '滴滴', '高铁', '火车', '机票', '单车', '停车', '加油', '车费', '路费'] },
  { systemKey: 'study', category: '学习', keywords: ['书', '教材', '打印', '文具', '网课', '课程', '考试', '资料', '学习', '报名费'] },
  { systemKey: 'entertainment', category: '娱乐', keywords: ['电影', '游戏', 'KTV', '唱歌', '演唱会', '旅游', '聚会', '娱乐', '桌游'] },
  { systemKey: 'shopping', category: '购物', keywords: ['买', '淘宝', '京东', '拼多多', '衣服', '鞋', '日用', '超市', '购物'] },
];

/**
 * 现有默认分类覆盖不到、但大学生常见的新分类场景。
 * 命中规则时：用户分类里已有同名分类就直接用；没有则落到「其他」并建议新建。
 */
const EXPENSE_SUGGEST_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: '运动健身',
    keywords: ['健身', '游泳', '瑜伽', '球馆', '球场', '羽毛球', '篮球', '足球', '跑步', '运动', '私教', '体育馆'],
  },
  { category: '医疗健康', keywords: ['药店', '买药', '医院', '看病', '挂号', '体检', '牙科', '看牙', '诊所', '医药'] },
  { category: '通讯网络', keywords: ['话费', '流量', '宽带', '网费', '充话费', '校园网'] },
  { category: '个人护理', keywords: ['理发', '剪头', '洗发水', '洗面奶', '护肤', '化妆品', '牙膏', '卫生纸'] },
  { category: '人情往来', keywords: ['红包', '份子', '送礼', '礼物', '请客', '生日礼物'] },
  { category: '快递物流', keywords: ['快递', '寄件', '邮费', '顺丰', '菜鸟'] },
  { category: '数码电子', keywords: ['键盘', '鼠标', '耳机', '充电器', '数据线', 'U盘', '充电宝', '显示器'] },
  { category: '住宿水电', keywords: ['房租', '水费', '电费', '物业', '住宿费', '宿舍费'] },
  { category: '旅行出游', keywords: ['旅行', '旅游', '酒店', '民宿', '景区', '门票'] },
  { category: '宠物', keywords: ['猫粮', '狗粮', '猫砂', '宠物', '兽医'] },
];

const SUGGEST_NAME_RE = /^[\u4e00-\u9fa5A-Za-z0-9 ·-]{2,12}$/;

/** 清洗 AI 建议的新分类名：允许中英文、数字、空格、·、-，长度 2~12，且不能是「其他」 */
export function sanitizeSuggestedCategoryName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  if (!name || name === '其他') return null;
  if (!SUGGEST_NAME_RE.test(name)) return null;
  return name;
}

function exactCategory(
  categories: RuleCategory[],
  type: 'expense' | 'income',
  name: string,
): RuleCategory | undefined {
  return categories.find((c) => c.type === type && c.name === name);
}

function shiftDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function findRuleCategory(
  categories: RuleCategory[],
  type: 'expense' | 'income',
  systemKey: string | undefined,
  fallbackName: string,
): RuleCategory | undefined {
  return (
    (systemKey ? categories.find((c) => c.type === type && c.systemKey === systemKey) : undefined) ??
    exactCategory(categories, type, fallbackName)
  );
}

function fallbackOther(
  categories: RuleCategory[],
  type: 'expense' | 'income',
): RuleCategory | undefined {
  return (
    categories.find((c) => c.type === type && c.systemKey === 'other') ??
    exactCategory(categories, type, '其他') ??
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

  const incomeRule = INCOME_RULES.find((item) => item.keywords.some((keyword) => trimmed.includes(keyword)));
  const genericIncome = GENERIC_INCOME_KEYWORDS.some((keyword) => trimmed.includes(keyword));
  const isIncome = Boolean(incomeRule) || genericIncome;
  let type: 'expense' | 'income' = isIncome ? 'income' : 'expense';
  let category: RuleCategory | undefined;
  let confidence = 0.9;
  let suggestedName: string | null = null;

  if (isIncome) {
    if (incomeRule) {
      category = findRuleCategory(categories, 'income', incomeRule.systemKey, incomeRule.category);
      if (!category) {
        // 具体收入分类被删除：退回收入「其他」并建议补建原分类
        category = fallbackOther(categories, 'income');
        if (category) {
          suggestedName = incomeRule.category;
          confidence = 0.6;
        }
      }
    } else {
      // 「收入 / 到账 / 赚了」等通用说法：归入收入「其他」，不当作支出
      category = fallbackOther(categories, 'income');
      confidence = 0.85;
    }
    if (!category) {
      // 用户把所有收入分类都删了：才回退到支出规则（保持既有兜底行为）
      type = 'expense';
      suggestedName = null;
    }
  }

  if (type === 'expense') {
    // 1) 用户自己建过的分类名（含改过名的默认分类）直接出现在输入里，优先命中（长名优先）
    const direct = [...categories]
      .filter(
        (c) =>
          c.type === 'expense' &&
          c.systemKey !== 'other' &&
          c.name !== '其他' &&
          c.name.length >= 2,
      )
      .sort((a, b) => b.name.length - a.name.length)
      .find((c) => trimmed.includes(c.name));

    if (direct) {
      category = direct;
      confidence = 0.85;
    } else {
      const rule = EXPENSE_RULES.find((item) => item.keywords.some((keyword) => trimmed.includes(keyword)));
      if (rule) {
        // 2) 默认规则优先按 systemKey 命中（分类改名后仍正确），其次按名称
        category = findRuleCategory(categories, 'expense', rule.systemKey, rule.category);
        if (category) {
          confidence = 0.9;
        } else {
          suggestedName = rule.category;
          confidence = 0.6;
        }
      } else {
        const suggestRule = EXPENSE_SUGGEST_RULES.find((item) =>
          item.keywords.some((keyword) => trimmed.includes(keyword)),
        );
        if (suggestRule) {
          category = exactCategory(categories, 'expense', suggestRule.category);
          if (category) {
            confidence = 0.8;
          } else {
            suggestedName = suggestRule.category;
            confidence = 0.6;
          }
        }
      }
    }

    if (!category) {
      category = fallbackOther(categories, 'expense');
      confidence = Math.min(confidence, 0.6);
    }
  }

  if (!category) return { ok: false, fallback: true, reason: 'low_confidence' };

  let occurredAt = today;
  if (trimmed.includes('前天')) occurredAt = shiftDate(today, -2);
  else if (trimmed.includes('昨天')) occurredAt = shiftDate(today, -1);

  const draft: QuickDraft = {
    type,
    amountCents,
    categoryId: category.id,
    categoryName: category.name,
    occurredAt,
    note: trimmed.slice(0, 100),
    confidence,
    paymentChannel: detectPaymentChannel(trimmed),
  };
  const safeSuggested = sanitizeSuggestedCategoryName(suggestedName);
  if (safeSuggested && !exactCategory(categories, type, safeSuggested)) {
    draft.suggestedCategory = { name: safeSuggested, type };
  }
  return { ok: true, draft };
}

function stripCodeFence(content: string): string {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(content.trim());
  return fenced ? fenced[1]! : content.trim();
}

/** 两个 YYYY-MM-DD 相差的天数（to - from） */
function daysBetween(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  return Math.round(
    (Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000,
  );
}

/**
 * 校验模型给出的日期：必须是今天往前 366 天内（允许 +1 天时区误差）。
 * 真实模型不知道今天几号时会凭记忆编造往年日期（如 2025-06-11），
 * 若照单全收，记录会存进旧月份、在默认的当月账单里"消失"。
 */
export function isAcceptableLlmDate(dateStr: string, today: string = todayInShanghai()): boolean {
  if (!isValidDateStr(dateStr)) return false;
  if (!isValidDateStr(today)) return true;
  const diff = daysBetween(dateStr, today);
  return diff >= -1 && diff <= 366;
}

export function normalizeLlmOutput(
  raw: unknown,
  text: string,
  categories: RuleCategory[],
  today: string = todayInShanghai(),
): QuickResult {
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
  const exact = exactCategory(categories, type, rawCategory);
  let category = exact ?? fallbackOther(categories, type);
  if (!category) return { ok: false, fallback: true, reason: 'invalid_output' };

  let suggested: SuggestedCategory | undefined;
  // 提示词要求模型「没有贴切分类时 category 填其他、并给出 suggestNewCategory」，
  // 因此「其他」与列表外分类都视为未命中，允许附带建议新分类。
  const notMatched = !exact || exact.name === '其他' || exact.systemKey === 'other';
  if (notMatched) {
    const suggestedName = sanitizeSuggestedCategoryName(data.suggestNewCategory);
    if (suggestedName) {
      const existing = exactCategory(categories, type, suggestedName);
      if (existing) {
        // 用户已经建过这个分类：直接使用，不再重复建议
        category = existing;
      } else {
        suggested = { name: suggestedName, type };
      }
    }
  }

  const rawDate = typeof data.occurredAt === 'string' ? data.occurredAt.trim() : '';
  const occurredAt = isAcceptableLlmDate(rawDate, today) ? rawDate : today;
  const note =
    typeof data.note === 'string' && data.note.trim() !== '' ? data.note.trim().slice(0, 100) : text.trim().slice(0, 100);

  const draft: QuickDraft = {
    type,
    amountCents: amount.cents,
    categoryId: category.id,
    categoryName: category.name,
    occurredAt,
    note,
    confidence: data.confidence,
    paymentChannel: normalizePaymentChannel(data.paymentChannel) || detectPaymentChannel(text),
  };
  if (suggested) draft.suggestedCategory = suggested;
  return { ok: true, draft };
}

const SYSTEM_PROMPT = [
  '你是大学生记账助手，把用户的一句话解析成一条记账草稿。',
  '只输出一个 JSON 对象，不要输出任何解释或 markdown。',
  'JSON 字段：type("expense"|"income")、amount(字符串，最多两位小数的正数，单位元)、',
  'category(字符串，必须从给定分类列表里选，且 type 与分类类型一致；都不合适时填"其他")、',
  'suggestNewCategory(可选字符串，2~12 个字：仅当 category 填"其他"且存在更贴切的新分类名时填写，否则空字符串)、',
  'occurredAt(YYYY-MM-DD，时区 Asia/Shanghai；必须根据用户消息给出的"今天"日期计算，严禁凭记忆编造往年日期)、',
  'paymentChannel(可选字符串：用户提到支付渠道时从给定渠道列表选，例如 wechat/alipay/campus/bank/cash/other；没提到就填空字符串)、',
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
  const yesterday = shiftDate(today, -1);
  const beforeYesterday = shiftDate(today, -2);
  const userPrompt = [
    `今天是 ${today}（Asia/Shanghai）。`,
    `日期规则：用户没提日期就用 ${today}；说"昨天"用 ${yesterday}；说"前天"用 ${beforeYesterday}；`,
    '其它日期说法按今天换算；无法确定一律用今天，禁止编造年份。',
    `可选分类：${JSON.stringify(categoryOptions)}`,
    `可选支付方式：${JSON.stringify(PAYMENT_CHANNELS.map((c) => ({ id: c.id, label: c.label })))}`,
    `用户输入：${text}`,
  ].join('\n');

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
            { role: 'user', content: userPrompt },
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

    return normalizeLlmOutput(parsed, text, categories, today);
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
  const cfg = getEffectiveLlmConfig(db, userId);
  const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const used = db
    .prepare('SELECT COUNT(*) AS n FROM ai_calls WHERE user_id = ? AND created_at >= ?')
    .get(userId, cutoff) as { n: number };
  if (used.n >= cfg.rateLimitPerHour) {
    throw new AppError(429, 'AI_RATE_LIMITED', '今天说得有点多，休息一下再试试');
  }

  const categories =
    options.categories ??
    (
      db
        .prepare('SELECT id, name, type, system_key FROM categories WHERE user_id = ? ORDER BY id ASC')
        .all(userId) as Array<ParsedDraftCategory & { system_key: string | null }>
    ).map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      systemKey: row.system_key,
    }));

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
