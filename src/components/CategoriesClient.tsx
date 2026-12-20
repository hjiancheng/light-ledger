'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import type { CategoryView } from '@/lib/view-types';

type CatType = 'expense' | 'income';

export default function CategoriesClient() {
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [type, setType] = useState<CatType>('expense');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ data: CategoryView[] }>('/api/categories');
        if (!cancelled) setCategories(res.data);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : '分类加载失败，请刷新重试');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const expenseCount = categories.filter((c) => c.type === 'expense').length;
  const incomeCount = categories.filter((c) => c.type === 'income').length;
  const visible = categories.filter((c) => c.type === type);
  const typeLabel = type === 'expense' ? '支出' : '收入';

  function switchType(next: CatType) {
    if (next === type) return;
    setType(next);
    setAddError('');
    setNotice('');
    setEditingId(null);
    setEditError('');
    setDeletingId(null);
    setDeleteError('');
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setAddError('请输入分类名称');
      return;
    }
    setAdding(true);
    setAddError('');
    setNotice('');
    try {
      const res = await apiFetch<{ data: CategoryView }>('/api/categories', {
        method: 'POST',
        body: { name: trimmed, type },
      });
      setCategories((prev) => [...prev, res.data]);
      setName('');
      setNotice(`已添加${typeLabel}分类「${res.data.name}」，记一笔和 AI 快记会自动识别它。`);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : '添加失败，请重试');
    } finally {
      setAdding(false);
    }
  }

  function startEdit(cat: CategoryView) {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditError('');
    setDeletingId(null);
    setDeleteError('');
    setNotice('');
  }

  async function submitEdit(cat: CategoryView) {
    const trimmed = editName.trim();
    if (!trimmed) {
      setEditError('请输入分类名称');
      return;
    }
    if (trimmed === cat.name) {
      setEditingId(null);
      return;
    }
    setEditBusy(true);
    setEditError('');
    try {
      const res = await apiFetch<{ data: CategoryView }>(`/api/categories/${cat.id}`, {
        method: 'PATCH',
        body: { name: trimmed },
      });
      setCategories((prev) => prev.map((item) => (item.id === cat.id ? res.data : item)));
      setEditingId(null);
      setNotice(`已将分类改名为「${res.data.name}」。`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '改名失败，请重试');
    } finally {
      setEditBusy(false);
    }
  }

  function startDelete(cat: CategoryView) {
    setDeletingId(cat.id);
    setDeleteError('');
    setEditingId(null);
    setEditError('');
    setNotice('');
  }

  async function confirmDelete(cat: CategoryView) {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/categories/${cat.id}`, { method: 'DELETE' });
      setCategories((prev) => prev.filter((item) => item.id !== cat.id));
      setDeletingId(null);
      setNotice(`已删除${typeLabel}分类「${cat.name}」。`);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '删除失败，请重试');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">我的账本</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">分类管理</h1>
          <p className="mt-1 text-sm text-muted">默认分类不够用？加上自己的分类，记一笔、AI 快记和预算都能直接选用。</p>
        </div>
        <Link href="/add" className="btn-ghost shrink-0 text-sm">
          去记一笔 →
        </Link>
      </header>

      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-pill border border-line bg-subtle p-1" role="tablist" aria-label="分类类型">
            {(
              [
                { key: 'expense', label: '支出分类', count: expenseCount },
                { key: 'income', label: '收入分类', count: incomeCount },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={type === tab.key}
                onClick={() => switchType(tab.key)}
                className={`rounded-pill px-4 py-1.5 text-sm transition-colors ${
                  type === tab.key ? 'bg-white font-medium text-brand shadow-soft' : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
                <span className="num ml-1.5 text-xs opacity-70">{tab.count}</span>
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">共 {visible.length} 个{typeLabel}分类</span>
        </div>

        <form onSubmit={handleAdd} className="mt-4 noValidate">
          <label htmlFor="new-category-name" className="label">
            添加{typeLabel}分类
          </label>
          <div className="flex items-center gap-2">
            <input
              id="new-category-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setAddError('');
              }}
              maxLength={20}
              placeholder={`比如：${type === 'expense' ? '运动健身、医疗健康' : '退款、报销'}`}
              className="input"
              autoComplete="off"
            />
            <button type="submit" disabled={adding} className="btn-primary shrink-0 px-5">
              {adding ? '添加中…' : '＋ 添加分类'}
            </button>
          </div>
          {addError && <p className="field-error">{addError}</p>}
          <p className="mt-1 text-xs text-muted">名称 1–20 个字，同一类型下不能重名；添加后可随时改名或删除。</p>
        </form>

        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-brand-soft px-3.5 py-2.5 text-sm text-brand">
            {notice}
          </p>
        )}
      </section>

      <section className="card overflow-hidden">
        {loading ? (
          <p className="px-5 py-10 text-center text-sm text-muted">分类加载中…</p>
        ) : loadError ? (
          <p role="alert" className="px-5 py-10 text-center text-sm text-danger">
            {loadError}
          </p>
        ) : visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted">还没有{typeLabel}分类，在上面的输入框添加一个吧。</p>
        ) : (
          <ul className="divide-y divide-line">
            {visible.map((cat) => {
              const isEditing = editingId === cat.id;
              const isDeleting = deletingId === cat.id;
              return (
                <li key={cat.id} className="px-4 py-3.5 sm:px-5">
                  {isEditing ? (
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={editName}
                          onChange={(event) => {
                            setEditName(event.target.value);
                            setEditError('');
                          }}
                          maxLength={20}
                          aria-label={`修改分类「${cat.name}」的名称`}
                          className="input max-w-[240px]"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void submitEdit(cat)}
                          disabled={editBusy}
                          className="btn-primary px-4 py-1.5 text-xs"
                        >
                          {editBusy ? '保存中…' : '保存'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditError('');
                          }}
                          className="btn-ghost px-4 py-1.5 text-xs"
                        >
                          取消
                        </button>
                      </div>
                      {editError && <p className="field-error">{editError}</p>}
                    </div>
                  ) : isDeleting ? (
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-ink">
                          确定删除「<span className="font-medium">{cat.name}</span>」吗？该分类下的预算也会一并移除，删除后不可恢复。
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void confirmDelete(cat)}
                            disabled={deleteBusy}
                            className="btn-danger px-4 py-1.5 text-xs"
                          >
                            {deleteBusy ? '删除中…' : '确认删除'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingId(null);
                              setDeleteError('');
                            }}
                            className="btn-ghost px-4 py-1.5 text-xs"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                      {deleteError && <p className="field-error">{deleteError}</p>}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-sm font-medium text-brand">
                          {cat.name.slice(0, 1)}
                        </span>
                        <span className="truncate text-sm font-medium">{cat.name}</span>
                        <span
                          className={`shrink-0 rounded-pill px-2 py-0.5 text-[11px] ${
                            cat.isDefault ? 'bg-subtle text-muted' : 'bg-brand-soft text-brand'
                          }`}
                        >
                          {cat.isDefault ? '默认' : '自定义'}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => startEdit(cat)}
                          className="rounded-pill border border-line px-3 py-1.5 text-muted transition-colors hover:border-brand hover:text-brand"
                        >
                          重命名
                        </button>
                        <button
                          type="button"
                          onClick={() => startDelete(cat)}
                          className="rounded-pill border border-line px-3 py-1.5 text-muted transition-colors hover:border-danger hover:text-danger"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="text-xs text-muted">
        小提示：自定义分类建好后，在「记一笔」里可以直接选；AI 一句话快记遇到不认识的消费也会建议新分类，一键添加即可使用。
      </p>
    </div>
  );
}
