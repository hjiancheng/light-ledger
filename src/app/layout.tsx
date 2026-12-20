import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '轻记 LightLedger',
  description: '大学生生活费记账：一句话记一笔，月底知道钱花哪了',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-paper text-ink antialiased">{children}</body>
    </html>
  );
}
