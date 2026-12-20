'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';

type Mode = 'login' | 'register';

export default function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function switchMode(next: Mode) {
    setMode(next);
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        await apiFetch('/api/auth/register', { method: 'POST', body: { email, password, nickname } });
      } else {
        await apiFetch('/api/auth/login', { method: 'POST', body: { email, password } });
      }
      router.replace('/transactions');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请稍后重试');
      setBusy(false);
    }
  }

  function fillDemo() {
    setMode('login');
    setEmail('demo@qingji.app');
    setPassword('Demo12345');
    setError('');
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-2xl font-medium text-white shadow-soft">
            轻
          </div>
          <h1 className="mt-4 text-2xl font-medium tracking-tight">轻记 LightLedger</h1>
          <p className="mt-1.5 text-sm text-muted">一句话记一笔，月底知道钱花哪了</p>
        </div>

        <div className="card p-6 sm:p-7">
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-pill bg-subtle p-1 text-sm">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`rounded-pill py-2 font-medium transition-colors ${
                mode === 'login' ? 'bg-white text-ink shadow-soft' : 'text-muted hover:text-ink'
              }`}
            >
              登录
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`rounded-pill py-2 font-medium transition-colors ${
                mode === 'register' ? 'bg-white text-ink shadow-soft' : 'text-muted hover:text-ink'
              }`}
            >
              注册
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label htmlFor="nickname" className="label">
                  昵称（选填）
                </label>
                <input
                  id="nickname"
                  className="input"
                  value={nickname}
                  maxLength={20}
                  onChange={(event) => setNickname(event.target.value)}
                  placeholder="怎么称呼你，如：小记同学"
                  autoComplete="nickname"
                />
              </div>
            )}
            <div>
              <label htmlFor="email" className="label">
                邮箱
              </label>
              <input
                id="email"
                type="email"
                className="input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>
            <div>
              <label htmlFor="password" className="label">
                密码
              </label>
              <input
                id="password"
                type="password"
                className="input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'register' ? '至少 8 位，含字母和数字' : '请输入密码'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
              />
              {mode === 'register' && <p className="mt-1 text-xs text-muted">至少 8 位，需同时包含字母和数字</p>}
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
                {error}
              </p>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-[15px]">
              {busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并开始记账'}
            </button>
          </form>

          {mode === 'login' && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl bg-subtle px-3.5 py-3 text-xs text-muted">
              <div>
                <p className="font-medium text-ink">演示账号</p>
                <p className="mt-0.5">demo@qingji.app · Demo12345</p>
              </div>
              <button type="button" onClick={fillDemo} className="chip chip-active shrink-0 border-0">
                一键填入
              </button>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-muted">轻记 LightLedger · 大学生生活费记账</p>
      </div>
    </main>
  );
}
