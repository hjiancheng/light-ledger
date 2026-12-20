import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-6 inline-flex items-center gap-2 rounded-pill border border-line bg-white px-4 py-1.5 text-xs text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-brand" />
        轻记 LightLedger
      </div>
      <h1 className="text-4xl font-medium leading-tight tracking-tight sm:text-5xl">
        一句话记一笔，
        <br />
        月底知道钱花哪了。
      </h1>
      <p className="mt-5 max-w-xl text-base leading-7 text-muted">
        为没有记账习惯的大学生准备的轻量生活费记账本：说一句「午饭 15」就能记好一笔，预算快超了会提醒，每一笔都只属于你自己。
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link href="/login" className="btn-primary px-6 py-2.5">
          开始记账
        </Link>
        <span className="rounded-pill border border-line bg-white px-4 py-2 text-xs text-muted">
          开发中 · 即将上线
        </span>
      </div>
      <p className="mt-10 text-xs text-muted">大学生生活费记账 · 轻量 · 数据隔离 · AI 一句话快记</p>
    </main>
  );
}
