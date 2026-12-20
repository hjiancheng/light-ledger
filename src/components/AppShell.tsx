'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { apiFetch } from '@/lib/api-client';

interface AppShellProps {
  user: { id: number; email: string; nickname: string };
  children: ReactNode;
}

const NAV = [
  { href: '/transactions', label: '账单' },
  { href: '/stats', label: '统计' },
  { href: '/categories', label: '分类' },
  { href: '/settings', label: '设置' },
] as const;

export default function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // 即使网络失败也回到登录页，服务端会话会自然过期
    }
    router.replace('/login');
    router.refresh();
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const displayName = user.nickname || user.email.split('@')[0];

  return (
    <div className="min-h-screen bg-white">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-white px-5 py-6 md:flex">
        <Link href="/transactions" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-base font-medium text-white">
            轻
          </span>
          <span>
            <span className="block text-base font-medium leading-tight">轻记</span>
            <span className="block text-[11px] text-muted">LightLedger</span>
          </span>
        </Link>

        <nav className="mt-8 flex flex-col gap-1">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
                isActive(item.href) ? 'bg-brand-soft font-medium text-brand' : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <Link href="/add" className="btn-primary mt-6 w-full py-2.5">
          ＋ 记一笔
        </Link>

        <div className="mt-auto rounded-2xl bg-subtle p-3.5 text-xs">
          <p className="truncate font-medium text-ink">{displayName}</p>
          <p className="mt-0.5 truncate text-muted">{user.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="mt-3 w-full rounded-pill border border-line py-1.5 text-muted transition-colors hover:border-danger hover:text-danger"
          >
            {loggingOut ? '退出中…' : '退出登录'}
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white/95 px-4 py-3 backdrop-blur md:hidden">
        <Link href="/transactions" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-medium text-white">
            轻
          </span>
          <span className="text-base font-medium">轻记</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            href="/categories"
            className={`text-xs transition-colors ${
              isActive('/categories') ? 'font-medium text-brand' : 'text-muted hover:text-ink'
            }`}
          >
            分类
          </Link>
          <Link
            href="/settings"
            className={`text-xs transition-colors ${
              isActive('/settings') ? 'font-medium text-brand' : 'text-muted hover:text-ink'
            }`}
          >
            设置
          </Link>
          <button type="button" onClick={handleLogout} disabled={loggingOut} className="text-xs text-muted">
            {loggingOut ? '退出中…' : '退出登录'}
          </button>
        </div>
      </header>

      <main className="px-4 pb-28 pt-5 md:pl-[15rem] md:pr-8 md:pt-8 lg:pl-[17rem] lg:pr-12">
        <div className="mx-auto w-full max-w-[1040px]">{children}</div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 items-center border-t border-line bg-white/95 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur md:hidden">
        <Link
          href="/transactions"
          className={`flex flex-col items-center py-1.5 text-xs ${
            isActive('/transactions') ? 'font-medium text-brand' : 'text-muted'
          }`}
        >
          账单
        </Link>
        <div className="flex justify-center">
          <Link
            href="/add"
            className={`-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-brand text-2xl font-normal text-white shadow-soft transition-transform ${
              isActive('/add') ? 'scale-105' : ''
            }`}
            aria-label="记一笔"
          >
            ＋
          </Link>
        </div>
        <Link
          href="/stats"
          className={`flex flex-col items-center py-1.5 text-xs ${
            isActive('/stats') ? 'font-medium text-brand' : 'text-muted'
          }`}
        >
          统计
        </Link>
      </nav>
    </div>
  );
}
