'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import BudgetBar from '@/components/BudgetBar';
import { apiFetch } from '@/lib/api-client';
import { centsToPlain, formatMoney } from '@/lib/money';
import type {
  AnalyzeResponse,
  BudgetItem,
  BudgetListResponse,
  CategoryView,
  StatsResponse,
} from '@/lib/view-types';

export default function StatsClient({ initialMonth }: { initialMonth: string }) {
  const [month, setMonth] = useState(initialMonth);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [totalInput, setTotalInput] = useState('');
  const [savingTotal, setSavingTotal] = useState(false);
  const [catInputId, setCatInputId] = useState('');
  const [catAmount, setCatAmount] = useState('');
  const [savingCat, setSavingCat] = useState(false);
  const [budgetError, setBudgetError] = useState('');

  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(true);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisRefresh, setAnalysisRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ data: CategoryView[] }>('/api/categories');
        if (cancelled) return;
        const expenseCats = res.data.filter((c) => c.type === 'expense');
        setCategories(expenseCats);
        if (expenseCats.length > 0) setCatInputId((prev) => prev || String(expenseCats[0]!.id));
      } catch {
        // 分类仅用于预算下拉，失败不阻塞统计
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
        const [statsRes, budgetRes] = await Promise.all([
          apiFetch<StatsResponse>(`/api/stats?month=${month}`),
          apiFetch<BudgetListResponse>(`/api/budgets?month=${month}`),
        ]);
        if (cancelled) return;
        setStats(statsRes);
        setBudgets(budgetRes.data);
        const total = budgetRes.data.find((b) => b.categoryId === null);
        setTotalInput(total ? centsToPlain(total.amountCents) : '');
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败，请稍后重试');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setAnalysisLoading(true);
      setAnalysisError('');
      try {
        const res = await apiFetch<AnalyzeResponse>('/api/ai/analyze', {
          method: 'POST',
          body: { month },
        });
        if (!cancelled) setAnalysis(res);
      } catch (err) {
        if (!cancelled) setAnalysisError(err instanceof Error ? err.message : 'AI 分析失败，请稍后重试');
      } finally {
        if (!cancelled) setAnalysisLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey, analysisRefresh]);

  const totalBudget = budgets.find((b) => b.categoryId === null) ?? null;
  const categoryBudgets = budgets.filter((b) => b.categoryId !== null);

  async function saveTotalBudget() {
    setBudgetError('');
    if (!totalInput.trim()) {
      setBudgetError('请输入总预算金额');
      return;
    }
    setSavingTotal(true);
    try {
      await apiFetch('/api/budgets', { method: 'PUT', body: { month, amount: totalInput.trim() } });
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSavingTotal(false);
    }
  }

  async function addCategoryBudget() {
    setBudgetError('');
    if (!catInputId) {
      setBudgetError('请选择分类');
      return;
    }
    if (!catAmount.trim()) {
      setBudgetError('请输入分类预算金额');
      return;
    }
    setSavingCat(true);
    try {
      await apiFetch('/api/budgets', {
        method: 'PUT',
        body: { month, categoryId: Number(catInputId), amount: catAmount.trim() },
      });
      setCatAmount('');
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSavingCat(false);
    }
  }

  async function removeBudget(id: number) {
    if (!window.confirm('确定删除这条预算吗？')) return;
    setBudgetError('');
    try {
      await apiFetch(`/api/budgets/${id}`, { method: 'DELETE' });
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : '删除失败，请重试');
    }
  }

  const incomeCents = stats?.incomeCents ?? 0;
  const expenseCents = stats?.expenseCents ?? 0;
  const netCents = stats?.netCents ?? 0;
  const daily = stats?.daily ?? [];
  const maxDaily = Math.max(0, ...daily.map((d) => d.expenseCents));
  const byCategory = stats?.byCategory ?? [];
  const byChannel = stats?.byChannel ?? [];
  const analysisReasonText: Record<string, string> = {
    timeout: '响应超时',
    upstream_error: '服务暂时不可用',
    invalid_output: '返回内容无法解析',
    low_confidence: '信息不足',
  };
  const analysisScore = analysis?.analysis.score ?? 0;
  const scoreColor =
    analysisScore >= 70 ? 'text-brand' : analysisScore >= 55 ? 'text-amber' : 'text-danger';

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">我的账本</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">统计与预算</h1>
        </div>
        <div>
          <label htmlFor="stats-month" className="sr-only">
            选择月份
          </label>
          <input
            id="stats-month"
            type="month"
            value={month}
            max="2100-12"
            onChange={(event) => setMonth(event.target.value || initialMonth)}
            className="input num w-auto py-1.5 text-sm"
          />
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="card px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-xs text-muted">本月收入</p>
          <p className="num mt-1 text-lg font-medium text-brand sm:text-2xl">{formatMoney(incomeCents)}</p>
        </div>
        <div className="card px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-xs text-muted">本月支出</p>
          <p className="num mt-1 text-lg font-medium text-ink sm:text-2xl">{formatMoney(expenseCents)}</p>
        </div>
        <div className="card px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-xs text-muted">本月结余</p>
          <p className={`num mt-1 text-lg font-medium sm:text-2xl ${netCents < 0 ? 'text-danger' : 'text-ink'}`}>
            {formatMoney(netCents)}
          </p>
        </div>
      </div>

      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-medium">AI 账单分析</h2>
            <span className="rounded-pill bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">AI</span>
            {analysis && (
              <span className="rounded-pill bg-subtle px-2 py-0.5 text-[11px] text-muted">
                {analysis.source === 'llm'
                  ? '大模型生成'
                  : analysis.fallback
                    ? '本地规则兜底'
                    : '本地规则分析'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Link href="/settings" className="text-xs text-muted transition-colors hover:text-brand">
              模型设置
            </Link>
            <button
              type="button"
              onClick={() => setAnalysisRefresh((key) => key + 1)}
              disabled={analysisLoading}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              {analysisLoading ? '分析中…' : '重新分析'}
            </button>
          </div>
        </div>

        {analysisError ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
            <span>{analysisError}</span>
            <button
              type="button"
              onClick={() => setAnalysisRefresh((key) => key + 1)}
              className="text-xs underline underline-offset-2"
            >
              重试
            </button>
          </div>
        ) : !analysis ? (
          <p className="mt-4 rounded-xl bg-subtle px-3.5 py-6 text-center text-sm text-muted">
            AI 正在读你这个月的账单，稍等一下…
          </p>
        ) : (
          <div className={`mt-4 space-y-4 ${analysisLoading ? 'opacity-60' : ''}`}>
            {analysis.fallback && (
              <p className="rounded-xl bg-subtle px-3.5 py-2.5 text-xs text-muted">
                AI 服务暂时不可用（{analysisReasonText[analysis.reason ?? ''] ?? '未知原因'}），已自动使用本地规则完成分析，结论仍然可用。
              </p>
            )}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="shrink-0 rounded-2xl bg-subtle px-4 py-3 text-center sm:w-36">
                <p className="text-[11px] text-muted">财务健康度</p>
                <p className={`num mt-0.5 text-3xl font-medium ${analysis.facts.empty ? 'text-muted' : scoreColor}`}>
                  {analysis.facts.empty ? '—' : analysisScore}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">{analysis.analysis.level}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium">{analysis.analysis.headline}</p>
                <p className="mt-1.5 text-sm leading-6 text-muted">{analysis.analysis.summary}</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {analysis.analysis.insights.map((insight, index) => (
                <div key={`${insight.label}-${index}`} className="rounded-xl bg-subtle px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        insight.tone === 'warning'
                          ? 'bg-amber'
                          : insight.tone === 'positive'
                            ? 'bg-brand'
                            : 'bg-muted/50'
                      }`}
                    />
                    <span className="text-xs font-medium text-muted">{insight.label}</span>
                  </div>
                  <p className="mt-1 text-sm leading-6">{insight.text}</p>
                </div>
              ))}
            </div>

            <div>
              <p className="text-xs font-medium text-muted">给你的建议</p>
              <ul className="mt-2 space-y-1.5">
                {analysis.analysis.suggestions.map((suggestion, index) => (
                  <li key={index} className="flex gap-2 text-sm leading-6">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                    <span>{suggestion}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-medium">本月总预算</h2>
            <span className="num text-xs text-muted">{month}</span>
          </div>
          {totalBudget && <BudgetBar budget={totalBudget} month={month} showManageLink={false} bare />}
          <div className="mt-4 flex items-end gap-2">
            <div className="flex-1">
              <label htmlFor="total-budget" className="label">
                {totalBudget ? '调整每月总预算（元）' : '设置每月总预算（元）'}
              </label>
              <input
                id="total-budget"
                className="input num"
                inputMode="decimal"
                value={totalInput}
                onChange={(event) => setTotalInput(event.target.value)}
                placeholder="如 2000"
              />
            </div>
            <button type="button" onClick={() => void saveTotalBudget()} disabled={savingTotal} className="btn-primary shrink-0">
              {savingTotal ? '保存中…' : totalBudget ? '更新' : '设置'}
            </button>
          </div>
        </section>

        <section className="card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-medium">分类预算</h2>
            <Link href="/categories" className="text-xs font-medium text-brand transition-colors hover:text-brand-dark">
              管理分类 →
            </Link>
          </div>
          {categoryBudgets.length === 0 ? (
            <p className="rounded-xl bg-subtle px-3.5 py-3 text-xs text-muted">还没有分类预算，可以在下面添加。</p>
          ) : (
            <ul className="space-y-3">
              {categoryBudgets.map((item) => {
                const style =
                  item.status === 'exceeded'
                    ? { bar: 'bg-danger', text: 'text-danger' }
                    : item.status === 'warning'
                      ? { bar: 'bg-amber', text: 'text-amber' }
                      : { bar: 'bg-brand', text: 'text-brand' };
                return (
                  <li key={item.id} className="rounded-xl bg-subtle px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium">{item.categoryName}</span>
                      <span className="num text-xs text-muted">
                        <span className={`font-medium ${style.text}`}>{formatMoney(item.spentCents)}</span> / {formatMoney(item.amountCents)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-pill bg-line/70">
                      <div className={`h-full rounded-pill ${style.bar}`} style={{ width: `${Math.min(100, Math.max(0, item.percent))}%` }} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                      <span>
                        已用 <span className="num">{item.percent}%</span>
                      </span>
                      <button type="button" onClick={() => void removeBudget(item.id)} className="hover:text-danger">
                        删除
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <label htmlFor="cat-budget-select" className="label">
                分类
              </label>
              <select
                id="cat-budget-select"
                className="input"
                value={catInputId}
                onChange={(event) => setCatInputId(event.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={String(cat.id)}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cat-budget-amount" className="label">
                每月预算（元）
              </label>
              <input
                id="cat-budget-amount"
                className="input num"
                inputMode="decimal"
                value={catAmount}
                onChange={(event) => setCatAmount(event.target.value)}
                placeholder="如 600"
              />
            </div>
            <button type="button" onClick={() => void addCategoryBudget()} disabled={savingCat} className="btn-primary shrink-0">
              {savingCat ? '保存中…' : '保存'}
            </button>
          </div>
          {budgetError && <p className="field-error">{budgetError}</p>}
        </section>
      </div>

      <section className="card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-medium">支付方式分布</h2>
          <span className="text-xs text-muted">当月支出 · 按金额从高到低</span>
        </div>
        {loading && !stats ? (
          <p className="py-10 text-center text-sm text-muted">正在算账…</p>
        ) : byChannel.length === 0 ? (
          <p className="rounded-xl bg-subtle px-3.5 py-8 text-center text-sm text-muted">这个月还没有支出记录</p>
        ) : (
          <>
            <ul className="grid gap-4 sm:grid-cols-2">
              {byChannel.map((item) => (
                <li key={item.channel || 'unrecorded'}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">
                      {item.label}
                      <span className="ml-1.5 text-xs font-normal text-muted">{item.count} 笔</span>
                    </span>
                    <span className="num text-xs text-muted">
                      <span className="font-medium text-ink">{formatMoney(item.amountCents)}</span>
                      <span className="ml-1.5">{item.percent}%</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-pill bg-line/70">
                    <div
                      className={`h-full rounded-pill ${item.channel ? 'bg-brand' : 'bg-muted/40'}`}
                      style={{ width: `${Math.min(100, Math.max(0, item.percent))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {byChannel.length === 1 && byChannel[0]?.channel === '' && (
              <p className="mt-4 rounded-xl bg-subtle px-3.5 py-2.5 text-xs leading-5 text-muted">
                这些支出还没有记录支付方式：在「记一笔」选择支付方式，或备注里写「微信 / 支付宝 / 花呗 / 校园卡」会自动识别；已有账单也可以点「编辑」补记。
              </p>
            )}
          </>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-medium">支出分类占比</h2>
            <span className="text-xs text-muted">按金额从高到低</span>
          </div>
          {loading && !stats ? (
            <p className="py-10 text-center text-sm text-muted">正在算账…</p>
          ) : byCategory.length === 0 ? (
            <p className="rounded-xl bg-subtle px-3.5 py-8 text-center text-sm text-muted">这个月还没有支出记录</p>
          ) : (
            <ul className="space-y-4">
              {byCategory.map((item) => (
                <li key={item.categoryId}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{item.name}</span>
                    <span className="num text-xs text-muted">
                      <span className="font-medium text-ink">{formatMoney(item.amountCents)}</span>
                      <span className="ml-1.5">{item.percent}%</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-pill bg-line/70">
                    <div className="h-full rounded-pill bg-brand" style={{ width: `${Math.min(100, Math.max(0, item.percent))}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-medium">每日支出趋势</h2>
            <span className="text-xs text-muted">单位：元</span>
          </div>
          {loading && !stats ? (
            <p className="py-10 text-center text-sm text-muted">正在算账…</p>
          ) : maxDaily === 0 ? (
            <p className="rounded-xl bg-subtle px-3.5 py-8 text-center text-sm text-muted">这个月还没有支出记录</p>
          ) : (
            <>
              <div className="flex h-40 items-end gap-[3px]" role="img" aria-label={`${month} 每日支出趋势图`}>
                {daily.map((day) => (
                  <div
                    key={day.date}
                    title={`${day.date}：${formatMoney(day.expenseCents)}`}
                    className={`min-w-[3px] flex-1 rounded-t-[3px] ${day.expenseCents > 0 ? 'bg-brand/85 hover:bg-brand' : 'bg-line/60'}`}
                    style={{ height: day.expenseCents > 0 ? `${Math.max(3, Math.round((day.expenseCents / maxDaily) * 100))}%` : '2px' }}
                  />
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-muted">
                <span className="num">{daily[0]?.date.slice(5)}</span>
                <span>每天最高 {formatMoney(maxDaily)}</span>
                <span className="num">{daily[daily.length - 1]?.date.slice(5)}</span>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
