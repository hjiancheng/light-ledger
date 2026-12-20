'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        msg: 'page render error',
        digest: error.digest,
      }),
    );
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
      <p className="num text-6xl font-medium tracking-tight text-coral">500</p>
      <h1 className="mt-4 text-xl font-medium">账本暂时翻不开了</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        服务器出了点小状况，你的数据没有丢。可以稍后重试，或者返回首页。
      </p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={() => reset()} className="btn-primary">
          再试一次
        </button>
        <Link href="/" className="btn-ghost">
          回到首页
        </Link>
      </div>
    </main>
  );
}
