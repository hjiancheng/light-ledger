import Link from 'next/link';
import { formatMoney } from '@/lib/money';

export interface BudgetBarData {
  amountCents: number;
  spentCents: number;
  percent: number;
  status: 'normal' | 'warning' | 'exceeded';
}

const STATUS_STYLES: Record<BudgetBarData['status'], { bar: string; text: string; chip: string; label: string }> = {
  normal: { bar: 'bg-brand', text: 'text-brand', chip: 'bg-brand-soft', label: '节奏正常' },
  warning: { bar: 'bg-amber', text: 'text-amber', chip: 'bg-[#FDF1DC]', label: '接近预算' },
  exceeded: { bar: 'bg-danger', text: 'text-danger', chip: 'bg-[#FBEAE8]', label: '已超支' },
};

interface BudgetBarProps {
  budget: BudgetBarData | null;
  month: string;
  showManageLink?: boolean;
  /** 嵌在别的卡片里时不加外层卡片样式 */
  bare?: boolean;
}

export default function BudgetBar({ budget, month, showManageLink = true, bare = false }: BudgetBarProps) {
  const [year, monthNum] = month.split('-');

  if (!budget) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-card border border-dashed border-line bg-white px-4 py-3.5 text-sm">
        <span className="text-muted">
          <span className="num">{year} 年 {Number(monthNum)} 月</span> 还没设置预算
        </span>
        {showManageLink && (
          <Link href="/stats" className="text-sm font-medium text-brand hover:text-brand-dark">
            去设置 →
          </Link>
        )}
      </div>
    );
  }

  const style = STATUS_STYLES[budget.status];
  const remaining = budget.amountCents - budget.spentCents;
  const width = Math.min(100, Math.max(0, budget.percent));

  return (
    <div className={bare ? '' : 'card px-4 py-4 sm:px-5'}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted">本月预算</span>
          <span className={`rounded-pill px-2 py-0.5 text-[11px] font-medium ${style.chip} ${style.text}`}>
            {style.label}
          </span>
        </div>
        <span className="text-xs text-muted">
          已用 <span className={`num text-sm font-medium ${style.text}`}>{formatMoney(budget.spentCents)}</span>
          {' / '}
          <span className="num">{formatMoney(budget.amountCents)}</span>
          <span className={`num ml-1.5 font-medium ${style.text}`}>{budget.percent}%</span>
        </span>
      </div>
      <div className="mt-3 h-2 w-full overflow-hidden rounded-pill bg-line/70">
        <div className={`h-full rounded-pill ${style.bar}`} style={{ width: `${width}%` }} />
      </div>
      <div className="mt-2 text-xs text-muted">
        {budget.status === 'exceeded' ? (
          <span className="text-danger">已超出预算 {formatMoney(Math.abs(remaining))}，接下来的日子省着点花。</span>
        ) : (
          <span>还可以花 {formatMoney(remaining)}</span>
        )}
      </div>
    </div>
  );
}
