'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import BudgetBar from '@/components/BudgetBar';
import { apiFetch } from '@/lib/api-client';
import { centsToPlain, formatMoney } from '@/lib/money';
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

export default function AddTransactionClient({ today }: { today: string }) {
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState<{ kind: 'success' | 'info'; text: string } | null>(null);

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
    const first = categories.find((c) => c.type === next);
    if (first) setCategoryId(String(first.id));
  }

  async function runParse(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      setAiNotice({ kind: 'info', text: '先输入一句话，比如「午饭 15」。' });
      return;
    }
    setAiBusy(true);
    setAiNotice(null);
    try {
      const res = await apiFetch<AiParseResponse>('/api/ai/parse', { method: 'POST', body: { text: trimmed } });
      if (res.ok) {
        const draft = res.draft;
        setType(draft.type);
        setAmount(centsToPlain(draft.amountCents));
        setCategoryId(String(draft.categoryId));
        setOccurredAt(draft.occurredAt);
        setNote(draft.note);
        setError('');
        setAiNotice({
          kind: 'success',
          text: `AI 已识别为「${draft.categoryName}」${formatMoney(draft.amountCents)}，帮你填好了，核对后点保存。`,
        });
      } else {
        setAiNotice({ kind: 'info', text: FALLBACK_TEXT[res.reason] ?? 'AI 暂时帮不上忙，请手工填写。' });
      }
    } catch {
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
        body: { type, amount: amount.trim(), categoryId: Number(categoryId), occurredAt, note: note.trim() },
      });
      router.replace('/transactions');
      router.refresh();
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
        <div className="flex items-center gap-2">
          <h2 className="text-base font-medium">一句话快记</h2>
          <span className="rounded-pill bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">AI</span>
        </div>
        <p className="mt-1 text-xs text-muted">说一句「午饭 15」或「打车 12.5」，我来帮你填好下面的表单。</p>
        <form onSubmit={handleAiSubmit} className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <input
              value={aiText}
              onChange={(event) => setAiText(event.target.value)}
              maxLength={200}
              placeholder="比如：午饭 15"
              className="input rounded-pill pr-3 pl-4"
              aria-label="一句话快记输入框"
            />
          </div>
          <button type="submit" disabled={aiBusy} className="btn-primary shrink-0 px-5">
            {aiBusy ? '识别中…' : 'AI 识别'}
          </button>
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
              aiNotice.kind === 'success' ? 'bg-brand-soft text-brand' : 'bg-paper text-muted'
            }`}
          >
            {aiNotice.text}
          </p>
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
            <label htmlFor="category" className="label">
              分类
            </label>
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

        <div className="mt-4">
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
