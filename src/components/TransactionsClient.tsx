'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import BudgetBar from '@/components/BudgetBar';
import { apiFetch } from '@/lib/api-client';
import { centsToPlain, formatMoney } from '@/lib/money';
import { PAYMENT_CHANNELS, paymentChannelLabel, type PaymentChannelId } from '@/lib/payment-channels';
import type {
  BudgetItem,
  BudgetListResponse,
  CategoryView,
  TxListResponse,
  TxView,
} from '@/lib/view-types';

type TypeFilter = '' | 'expense' | 'income';

export default function TransactionsClient({ today }: { today: string }) {
  const defaultMonth = today.slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [list, setList] = useState<TxListResponse | null>(null);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  // 从「记一笔」跳转过来时可能带 ?month=YYYY-MM（例如补记上月支出），首屏据此切换月份
  useEffect(() => {
    const queryMonth = new URLSearchParams(window.location.search).get('month');
    if (
      queryMonth &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(queryMonth) &&
      queryMonth !== defaultMonth
    ) {
      setMonth(queryMonth);
    }
  }, [defaultMonth]);

  const [editing, setEditing] = useState<TxView | null>(null);
  const [editType, setEditType] = useState<'expense' | 'income'>('expense');
  const [editAmount, setEditAmount] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editPaymentChannel, setEditPaymentChannel] = useState<PaymentChannelId | ''>('');
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ data: CategoryView[] }>('/api/categories');
        if (!cancelled) setCategories(res.data);
      } catch {
        // 分类加载失败不阻断列表，筛选分类暂不可用
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ month, page: String(page), pageSize: '10' });
        if (typeFilter) params.set('type', typeFilter);
        if (categoryFilter) params.set('categoryId', categoryFilter);
        if (channelFilter) params.set('channel', channelFilter);
        if (q) params.set('q', q);
        const [listRes, budgetRes] = await Promise.all([
          apiFetch<TxListResponse>(`/api/transactions?${params.toString()}`),
          apiFetch<BudgetListResponse>(`/api/budgets?month=${month}`),
        ]);
        if (!cancelled) {
          setList(listRes);
          setBudgets(budgetRes.data);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败，请稍后重试');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month, typeFilter, categoryFilter, channelFilter, q, page, refreshKey]);

  const totalBudget = budgets.find((b) => b.categoryId === null) ?? null;
  const filterCategories = typeFilter ? categories.filter((c) => c.type === typeFilter) : categories;

  function changeTypeFilter(next: TypeFilter) {
    setTypeFilter(next);
    setPage(1);
    if (categoryFilter && next) {
      const current = categories.find((c) => String(c.id) === categoryFilter);
      if (current && current.type !== next) setCategoryFilter('');
    }
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  function resetFilters() {
    setMonth(defaultMonth);
    setTypeFilter('');
    setCategoryFilter('');
    setChannelFilter('');
    setQInput('');
    setQ('');
    setPage(1);
  }

  async function handleDelete(tx: TxView) {
    if (!window.confirm(`确定删除这笔「${tx.category.name} ${formatMoney(tx.amountCents)}」吗？删除后不可恢复。`)) return;
    try {
      await apiFetch(`/api/transactions/${tx.id}`, { method: 'DELETE' });
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败，请重试');
    }
  }

  function openEdit(tx: TxView) {
    setEditing(tx);
    setEditType(tx.type);
    setEditAmount(centsToPlain(tx.amountCents));
    setEditCategoryId(String(tx.category.id));
    setEditDate(tx.occurredAt);
    setEditNote(tx.note);
    setEditPaymentChannel(tx.paymentChannel ?? '');
    setEditError('');
  }

  function changeEditType(next: 'expense' | 'income') {
    setEditType(next);
    const first = categories.find((c) => c.type === next);
    if (first) setEditCategoryId(String(first.id));
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setEditError('');
    setEditBusy(true);
    try {
      await apiFetch(`/api/transactions/${editing.id}`, {
        method: 'PATCH',
        body: {
          type: editType,
          amount: editAmount.trim(),
          categoryId: Number(editCategoryId),
          occurredAt: editDate,
          note: editNote.trim(),
          paymentChannel: editPaymentChannel,
        },
      });
      setEditing(null);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setEditBusy(false);
    }
  }

  const exportParams = new URLSearchParams({ month });
  if (typeFilter) exportParams.set('type', typeFilter);
  if (categoryFilter) exportParams.set('categoryId', categoryFilter);
  if (channelFilter) exportParams.set('channel', channelFilter);
  if (q) exportParams.set('q', q);
  const exportUrl = `/api/export/transactions?${exportParams.toString()}`;

  const summary = list?.summary ?? { incomeCents: 0, expenseCents: 0, netCents: 0 };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">我的账本</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">账单明细</h1>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="month" className="sr-only">
            选择月份
          </label>
          <input
            id="month"
            type="month"
            value={month}
            max="2100-12"
            onChange={(event) => {
              setMonth(event.target.value || defaultMonth);
              setPage(1);
            }}
            className="input num w-auto py-1.5 text-sm"
          />
          <a href={exportUrl} className="btn-ghost px-3 py-1.5 text-xs">
            导出 CSV
          </a>
        </div>
      </header>

      <BudgetBar budget={totalBudget} month={month} />

      <div className="grid grid-cols-3 gap-3">
        <div className="card px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-xs text-muted">收入</p>
          <p className="num mt-1 text-lg font-medium text-brand sm:text-2xl">{formatMoney(summary.incomeCents)}</p>
        </div>
        <div className="card px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-xs text-muted">支出</p>
          <p className="num mt-1 text-lg font-medium text-ink sm:text-2xl">{formatMoney(summary.expenseCents)}</p>
        </div>
        <div className="card px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-xs text-muted">结余</p>
          <p
            className={`num mt-1 text-lg font-medium sm:text-2xl ${
              summary.netCents < 0 ? 'text-danger' : 'text-ink'
            }`}
          >
            {formatMoney(summary.netCents)}
          </p>
        </div>
      </div>

      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['', '全部'],
                ['expense', '支出'],
                ['income', '收入'],
              ] as Array<[TypeFilter, string]>
            ).map(([value, label]) => (
              <button
                key={value || 'all'}
                type="button"
                onClick={() => changeTypeFilter(value)}
                className={`chip ${typeFilter === value ? 'chip-active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="按分类筛选"
            value={categoryFilter}
            onChange={(event) => {
              setCategoryFilter(event.target.value);
              setPage(1);
            }}
            className="input w-auto py-1.5 text-xs"
          >
            <option value="">全部分类</option>
            {filterCategories.map((cat) => (
              <option key={cat.id} value={String(cat.id)}>
                {cat.name}
              </option>
            ))}
          </select>
          <select
            aria-label="按支付方式筛选"
            value={channelFilter}
            onChange={(event) => {
              setChannelFilter(event.target.value);
              setPage(1);
            }}
            className="input w-auto py-1.5 text-xs"
          >
            <option value="">全部支付方式</option>
            {PAYMENT_CHANNELS.map((channel) => (
              <option key={channel.id} value={channel.id}>
                {channel.label}
              </option>
            ))}
            <option value="none">未记录</option>
          </select>
          <form onSubmit={handleSearch} className="flex min-w-[180px] flex-1 items-center gap-2">
            <input
              value={qInput}
              onChange={(event) => setQInput(event.target.value)}
              placeholder="搜索备注，如：奶茶"
              maxLength={50}
              className="input py-1.5 text-xs"
            />
            <button type="submit" className="btn-ghost shrink-0 px-3 py-1.5 text-xs">
              搜索
            </button>
          </form>
          <button type="button" onClick={resetFilters} className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline">
            重置
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="mt-4">
          {loading && !list ? (
            <p className="py-12 text-center text-sm text-muted">正在翻开账本…</p>
          ) : list && list.data.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-lg text-brand">账</div>
              <p className="mt-3 text-sm font-medium">这个范围里还没有记录</p>
              <p className="mt-1 text-xs text-muted">换个筛选条件，或者现在记一笔。</p>
              <Link href="/add" className="btn-primary mt-4 px-5 py-2 text-sm">
                去记一笔
              </Link>
            </div>
          ) : (
            <ul className={`divide-y divide-line ${loading ? 'opacity-60' : ''}`}>
              {list?.data.map((tx) => (
                <li key={tx.id} className="flex items-center gap-3 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-sm font-medium text-brand">
                    {tx.category.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {tx.category.name}
                      {tx.note && <span className="ml-2 font-normal text-muted">{tx.note}</span>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span className="num">{tx.occurredAt}</span>
                      {tx.paymentChannel && (
                        <span className="rounded-pill bg-subtle px-1.5 py-0.5 text-[10px] text-muted">
                          {paymentChannelLabel(tx.paymentChannel)}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`num text-sm font-medium ${tx.type === 'income' ? 'text-brand' : 'text-ink'}`}>
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amountCents)}
                    </span>
                    <div className="flex gap-2 text-[11px] text-muted">
                      <button type="button" onClick={() => openEdit(tx)} className="hover:text-brand">
                        编辑
                      </button>
                      <button type="button" onClick={() => handleDelete(tx)} className="hover:text-danger">
                        删除
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {list && list.pagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
            <span>
              共 <span className="num">{list.pagination.total}</span> 条 · 第{' '}
              <span className="num">{list.pagination.page}</span>/<span className="num">{list.pagination.totalPages}</span> 页
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="chip disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={page >= list.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="chip disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          </div>
        )}
      </section>

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="编辑记录"
          onClick={(event) => {
            if (event.target === event.currentTarget && !editBusy) setEditing(null);
          }}
        >
          <form onSubmit={saveEdit} className="w-full max-w-md space-y-4 rounded-card bg-white p-5 shadow-soft sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium">编辑这笔记录</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-xs text-muted hover:text-ink">
                关闭
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => changeEditType('expense')}
                className={`rounded-xl border px-3 py-2 text-sm transition-colors ${
                  editType === 'expense' ? 'border-coral bg-[#FBEAE8] font-medium text-coral' : 'border-line text-muted'
                }`}
              >
                支出
              </button>
              <button
                type="button"
                onClick={() => changeEditType('income')}
                className={`rounded-xl border px-3 py-2 text-sm transition-colors ${
                  editType === 'income' ? 'border-brand bg-brand-soft font-medium text-brand' : 'border-line text-muted'
                }`}
              >
                收入
              </button>
            </div>

            <div>
              <label htmlFor="edit-amount" className="label">
                金额（元）
              </label>
              <input
                id="edit-amount"
                className="input num"
                inputMode="decimal"
                value={editAmount}
                onChange={(event) => setEditAmount(event.target.value)}
                placeholder="如 15.5"
              />
            </div>
            <div>
              <label htmlFor="edit-category" className="label">
                分类
              </label>
              <select
                id="edit-category"
                className="input"
                value={editCategoryId}
                onChange={(event) => setEditCategoryId(event.target.value)}
              >
                {categories
                  .filter((c) => c.type === editType)
                  .map((cat) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-payment-channel" className="label">
                支付方式
              </label>
              <select
                id="edit-payment-channel"
                className="input"
                value={editPaymentChannel}
                onChange={(event) => setEditPaymentChannel(event.target.value as PaymentChannelId | '')}
              >
                <option value="">未记录</option>
                {PAYMENT_CHANNELS.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-date" className="label">
                  日期
                </label>
                <input
                  id="edit-date"
                  type="date"
                  className="input num"
                  value={editDate}
                  onChange={(event) => setEditDate(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="edit-note" className="label">
                  备注
                </label>
                <input
                  id="edit-note"
                  className="input"
                  maxLength={100}
                  value={editNote}
                  onChange={(event) => setEditNote(event.target.value)}
                />
              </div>
            </div>

            {editError && (
              <p role="alert" className="rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditing(null)} className="btn-ghost text-sm">
                取消
              </button>
              <button type="submit" disabled={editBusy} className="btn-primary text-sm">
                {editBusy ? '保存中…' : '保存修改'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
