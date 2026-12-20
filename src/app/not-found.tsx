import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
      <p className="num text-6xl font-medium tracking-tight text-brand">404</p>
      <h1 className="mt-4 text-xl font-medium">这一页没记在账本里</h1>
      <p className="mt-2 text-sm leading-6 text-muted">地址可能写错了，或者这条记录已经被删掉了。</p>
      <Link href="/" className="btn-primary mt-6">
        回到首页
      </Link>
    </main>
  );
}
