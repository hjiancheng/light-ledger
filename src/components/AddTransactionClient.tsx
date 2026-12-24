'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import BudgetBar from '@/components/BudgetBar';
import { apiFetch, ApiError } from '@/lib/api-client';
import { centsToPlain, formatMoney } from '@/lib/money';
import type { AiMode } from '@/lib/ai-settings-types';
import {
  PAYMENT_CHANNELS,
  paymentChannelLabel,
  type PaymentChannelId,
} from '@/lib/payment-channels';
import type {
  AiParseResponse,
  BudgetListResponse,
  CategoryView,
} from '@/lib/view-types';

const EXAMPLES = ['午饭 15', '打车 12.5', '昨天 奶茶 9', '生活费 1500'];

const FALLBACK_TEXT: Record<string, string> = {
  timeout: 'AI 等了 8 秒还没回应，已切回手工记账，直接在下面填写即可。',
  upstream_error: 'AI 服务暂时不可用，已切回手工记账，直接在下面填写即可。',
  invalid_output: 'AI 没整理出结果，已切回手工记账，直接在下面填写即可。',
  low_confidence: '这句话没太听懂，换个说法试试，或者直接在下面手工填。',
};

export default function AddTransactionClient({
  today,
  initialAiMode,
}: {
  today: string;
  initialAiMode: AiMode;
}) {
  const router = useRouter();
  const month = today.slice(0, 7);

  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [budget, setBudget] = useState<{
    amountCents: number;
    spentCents: number;
    percent: number;
    status: 'normal' | 'warning' | 'exceeded';
  } | null>(null);

  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [occurredAt, setOccurredAt] = useState(today);
  const [note, setNote] = useState('');
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannelId | ''>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const assistantMode: AiMode = initialAiMode;
  const [aiNotice, setAiNotice] = useState<{ kind: 'success' | 'info'; text: string } | null>(null);
  const [suggested, setSuggested] = useState<{ name: string; type: 'expense' | 'income' } | null>(null);
  const [creatingSuggested, setCreatingSuggested] = useState(false);

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatBusy, setNewCatBusy] = useState(false);
  const [newCatError, setNewCatError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cats, budgets] = await Promise.all([
          apiFetch<{ data: CategoryView[] }>('/api/categories'),
          apiFetch<BudgetListResponse>(`/api/budgets?month=${month}`),
        ]);
        if (cancelled) return;
        setCategories(cats.data);
        setBudget(budgets.data.find((b) => b.categoryId === null) ?? null);
        const first = cats.data.find((c) => c.type === 'expense');
        if (first) setCategoryId((prev) => prev || String(first.id));
      } catch {
        // 分类加载失败时提交会得到服务端校验提示，不阻塞页面
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month]);

  const visibleCategories = categories.filter((c) => c.type === type);

  function changeType(next: 'expense' | 'income') {
    setType(next);
    setSuggested(null);
    setNewCatError('');
    const first = categories.find((c) => c.type === next);
    if (first) setCategoryId(String(first.id));
  }

  /** 保存成功后回到账单页：若这笔日期不在当前月份，自动带上月份参数，避免"存了却看不到" */
  function goToLedger(dateStr: string) {
    const rawMonth = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : month;
    router.replace(rawMonth === month ? '/transactions' : `/transactions?month=${rawMonth}`);
    router.refresh();
  }

  async function reloadCategories(): Promise<CategoryView[]> {
    const res = await apiFetch<{ data: CategoryView[] }>('/api/categories');
    setCategories(res.data);
    return res.data;
  }

  /** 新建分类；若同名分类已存在（并发/重复点击），回退为直接使用已有分类 */
  async function createCategory(name: string, catType: 'expense' | 'income'): Promise<CategoryView> {
    const trimmed = name.trim();
    try {
      const res = await apiFetch<{ data: CategoryView }>('/api/categories', {
        method: 'POST',
        body: { name: trimmed, type: catType },
      });
      setCategories((prev) => [...prev, res.data]);
      return res.data;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CATEGORY_EXISTS') {
        const list = await reloadCategories();
        const existing = list.find((c) => c.type === catType && c.name.toLowerCase() === trimmed.toLowerCase());
        if (existing) return existing;
      }
      throw err;
    }
  }

  async function submitNewCategory() {
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setNewCatError('请输入分类名称');
      return;
    }
    setNewCatBusy(true);
    setNewCatError('');
    try {
      const created = await createCategory(trimmed, type);
      setCategoryId(String(created.id));
      setNewCatName('');
      setNewCatOpen(false);
      setSuggested(null);
      setAiNotice({ kind: 'success', text: `已新建分类「${created.name}」并选中，核对后点保存。` });
    } catch (err) {
      setNewCatError(err instanceof Error ? err.message : '新建分类失败，请重试');
    } finally {
      setNewCatBusy(false);
    }
  }

  async function acceptSuggestedCategory() {
    if (!suggested || creatingSuggested) return;
    setCreatingSuggested(true);
    try {
      const created = await createCategory(suggested.name, suggested.type);
      setType(created.type);
      setCategoryId(String(created.id));
      setSuggested(null);
      setNewCatOpen(false);
      setAiNotice({ kind: 'success', text: `已新建分类「${created.name}」并选中，核对后点保存。` });
    } catch (err) {
      setAiNotice({ kind: 'info', text: err instanceof Error ? err.message : '新建分类失败，请重试。' });
    } finally {
      setCreatingSuggested(false);
    }
  }

  const assistantBadge =
    assistantMode === 'user'
      ? {
          label: '大模型识别',
          cls: 'bg-brand-soft text-brand',
          hint: '已启用你的大模型：AI 助手会按更自然的说法识别，帮你一次填好全部字段。',
        }
      : assistantMode === 'paused'
        ? {
            label: '本地规则 · 已暂停大模型',
            cls: 'bg-subtle text-muted',
            hint: '已暂停大模型调用：仍可用本地规则一键代填，不会请求外部模型；可在「设置」页重新开启。',
          }
        : assistantMode === 'server'
          ? {
              label: '大模型识别 · 服务器默认',
              cls: 'bg-brand-soft text-brand',
              hint: '使用服务器默认大模型：帮你一次填好全部字段。',
            }
          : {
              label: '本地规则识别',
              cls: 'bg-subtle text-muted',
              hint: '当前未配置大模型 Key：先用本地规则一键代填，常见说法都能识别；可在「设置」页接入大模型。',
            };
  const assistantSourceText = assistantMode === 'user' || assistantMode === 'server' ? 'AI 已识别为' : '已按本地规则识别为';

  async function runParse(text: string, autoSave = false) {
    const trimmed = text.trim();
    if (!trimmed) {
      setAiNotice({ kind: 'info', text: '先输入一句话，比如「午饭 15」。' });
      return;
    }
    setAiBusy(true);
    setAiNotice(null);
    setSuggested(null);
    try {
      const res = await apiFetch<AiParseResponse>('/api/ai/parse', { method: 'POST', body: { text: trimmed } });
      if (res.ok) {
        const draft = res.draft;
        setType(draft.type);
        setAmount(centsToPlain(draft.amountCents));
        setCategoryId(String(draft.categoryId));
        setOccurredAt(draft.occurredAt);
        setNote(draft.note);
        setPaymentChannel(draft.paymentChannel ?? '');
        setError('');
        setSuggested(draft.suggestedCategory ?? null);

        if (autoSave) {
          // 识别并保存：用户主动点按钮 = 确认；若 AI 建议了新分类，先自动创建（已存在则复用）再入账
          let saveCategoryId = draft.categoryId;
          if (draft.suggestedCategory) {
            try {
              const created = await createCategory(draft.suggestedCategory.name, draft.suggestedCategory.type);
              saveCategoryId = created.id;
              setCategoryId(String(created.id));
            } catch {
              // 建分类失败时保留草稿分类（通常为「其他」），照常保存不阻塞
            }
          }
          try {
            await apiFetch('/api/transactions', {
              method: 'POST',
              body: {
                type: draft.type,
                amount: centsToPlain(draft.amountCents),
                categoryId: saveCategoryId,
                occurredAt: draft.occurredAt,
                note: draft.note,
                paymentChannel: draft.paymentChannel ?? '',
              },
            });
            goToLedger(draft.occurredAt);
            return;
          } catch (err) {
            setSuggested(null);
            setAiNotice({
              kind: 'info',
              text: `已帮你填好表单，但自动保存失败：${err instanceof Error ? err.message : '请检查后点「保存记录」重试'}`,
            });
            return;
          }
        }

        const channelHint = draft.paymentChannel ? ` · ${paymentChannelLabel(draft.paymentChannel)}` : '';
        setAiNotice({
          kind: 'success',
          text: `${assistantSourceText}「${draft.categoryName}」${formatMoney(draft.amountCents)}${channelHint}，已帮你填好，核对后点保存；想更省事可直接点「识别并保存」。`,
        });
      } else {
        setSuggested(null);
        setAiNotice({ kind: 'info', text: FALLBACK_TEXT[res.reason] ?? 'AI 暂时帮不上忙，请手工填写。' });
      }
    } catch {
      setSuggested(null);
      setAiNotice({ kind: 'info', text: 'AI 请求失败，已切回手工记账，可以直接在下面填写。' });
    } finally {
      setAiBusy(false);
    }
  }

  function handleAiSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runParse(aiText);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!amount.trim()) {
      setError('请输入金额');
      return;
    }
    if (!categoryId) {
      setError('请选择分类');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/transactions', {
        method: 'POST',
        body: {
          type,
          amount: amount.trim(),
          categoryId: Number(categoryId),
          occurredAt,
          note: note.trim(),
          paymentChannel,
        },
      });
      goToLedger(occurredAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs text-muted">我的账本</p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight">记一笔</h1>
      </header>

      <BudgetBar budget={budget} month={month} showManageLink />

      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-medium">一句话快记</h2>
          <span className={`rounded-pill px-2 py-0.5 text-[11px] font-medium ${assistantBadge.cls}`}>
            {assistantBadge.label}
          </span>
        </div>
        <p className="mt-1 text-xs leading-5 text-muted">{assistantBadge.hint}</p>
        <p className="mt-1 text-xs leading-5 text-muted">
          会自动识别分类与支付方式：说「微信 打车 12.5」「支付宝 午饭 20」就行。
        </p>
        <form onSubmit={handleAiSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            value={aiText}
            onChange={(event) => setAiText(event.target.value)}
            maxLength={200}
            placeholder="比如：午饭 15 / 微信 打车 12.5 / 昨天 奶茶 9"
            className="input rounded-pill px-4 sm:min-w-0 sm:flex-1"
            aria-label="一句话快记输入框"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={aiBusy} className="btn-primary flex-1 px-5 sm:flex-none">
              {aiBusy ? '识别中…' : 'AI 识别'}
            </button>
            <button
              type="button"
              onClick={() => void runParse(aiText, true)}
              disabled={aiBusy}
              title="识别后直接保存，无需再点「保存记录」"
              className="btn-ghost flex-1 px-4 sm:flex-none"
            >
              识别并保存
            </button>
          </div>
        </form>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setAiText(example);
                void runParse(example);
              }}
              className="chip hover:border-brand hover:text-brand"
            >
              {example}
            </button>
          ))}
        </div>
        {aiNotice && (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm ${
              aiNotice.kind === 'success' ? 'bg-brand-soft text-brand' : 'bg-subtle text-muted'
            }`}
          >
            {aiNotice.text}
          </p>
        )}
        {suggested && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-brand/40 bg-brand-soft/60 px-3.5 py-2.5 text-sm">
            <span className="text-ink">
              现有分类都不太贴切，建议新建{suggested.type === 'expense' ? '支出' : '收入'}分类「
              <span className="font-medium text-brand">{suggested.name}</span>」
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void acceptSuggestedCategory()}
                disabled={creatingSuggested}
                className="btn-primary px-3.5 py-1.5 text-xs"
              >
                {creatingSuggested ? '添加中…' : '＋ 添加并使用'}
              </button>
              <button
                type="button"
                onClick={() => setSuggested(null)}
                className="text-xs text-muted transition-colors hover:text-ink"
              >
                忽略
              </button>
            </div>
          </div>
        )}
      </section>

      <form onSubmit={handleSubmit} className="card p-4 sm:p-6" noValidate>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => changeType('expense')}
            className={`rounded-xl border px-3 py-2.5 text-sm transition-colors ${
              type === 'expense' ? 'border-coral bg-[#FBEAE8] font-medium text-coral' : 'border-line text-muted'
            }`}
          >
            支出
          </button>
          <button
            type="button"
            onClick={() => changeType('income')}
            className={`rounded-xl border px-3 py-2.5 text-sm transition-colors ${
              type === 'income' ? 'border-brand bg-brand-soft font-medium text-brand' : 'border-line text-muted'
            }`}
          >
            收入
          </button>
        </div>

        <div className="mt-5">
          <label htmlFor="amount" className="label">
            金额（元）
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-muted">¥</span>
            <input
              id="amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className="input num pl-9 text-2xl font-medium"
            />
          </div>
          <p className="mt-1 text-xs text-muted">最多两位小数；示范：15、15.5、15.55</p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="category" className="label">
                分类
              </label>
              <div className="mb-1 flex items-center gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setNewCatOpen((open) => !open);
                    setNewCatError('');
                  }}
                  className="font-medium text-brand transition-colors hover:text-brand-dark"
                >
                  ＋ 新建分类
                </button>
                <Link href="/categories" className="text-muted transition-colors hover:text-ink">
                  管理
                </Link>
              </div>
            </div>
            <select
              id="category"
              className="input"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              {visibleCategories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
            {newCatOpen && (
              <div className="mt-2 rounded-xl border border-line bg-subtle p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    value={newCatName}
                    onChange={(event) => {
                      setNewCatName(event.target.value);
                      setNewCatError('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void submitNewCategory();
                      }
                    }}
                    maxLength={20}
                    placeholder={`新${type === 'expense' ? '支出' : '收入'}分类名称`}
                    aria-label="新分类名称"
                    className="input"
                  />
                  <button
                    type="button"
                    onClick={() => void submitNewCategory()}
                    disabled={newCatBusy}
                    className="btn-primary shrink-0 px-4"
                  >
                    {newCatBusy ? '添加中…' : '添加'}
                  </button>
                </div>
                {newCatError && <p className="field-error">{newCatError}</p>}
                <p className="mt-1 text-[11px] text-muted">最多 20 个字，同一类型下不能重名；建好后会直接选中。</p>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="occurredAt" className="label">
              日期
            </label>
            <input
              id="occurredAt"
              type="date"
              className="input num"
              value={occurredAt}
              onChange={(event) => setOccurredAt(event.target.value)}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="note" className="label">
              备注
            </label>
            <input
              id="note"
              className="input"
              maxLength={100}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="选填，比如：和室友吃食堂"
            />
          </div>
          <div>
            <label htmlFor="paymentChannel" className="label">
              支付方式（选填）
            </label>
            <select
              id="paymentChannel"
              className="input"
              value={paymentChannel}
              onChange={(event) => setPaymentChannel(event.target.value as PaymentChannelId | '')}
            >
              <option value="">未记录</option>
              {PAYMENT_CHANNELS.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-muted">
              备注里写「微信 / 支付宝 / 花呗 / 校园卡」等会自动识别，也可以在这里修改。
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              router.replace('/transactions');
            }}
            className="btn-ghost px-5"
          >
            取消
          </button>
          <button type="submit" disabled={busy} className="btn-primary px-7 py-2.5">
            {busy ? '保存中…' : '保存记录'}
          </button>
        </div>
      </form>
    </div>
  );
}
