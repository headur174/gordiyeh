import React from 'react';
import { StoreFinancialSummary, ApprovalItem } from '../types';
import { formatCurrency, formatNumber, formatPercent } from '../utils/formatters';
import {
  TrendingUp,
  Wallet,
  ShoppingBag,
  Sparkles,
  AlertTriangle,
  Package,
  Tag,
  Calendar,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  ChevronLeft,
} from 'lucide-react';

interface DailyBriefingProps {
  summary: StoreFinancialSummary;
  pendingApprovals: ApprovalItem[];
  onNavigateToTab: (tab: string) => void;
  onQuickApproveFirst: () => void;
}

export const DailyBriefing: React.FC<DailyBriefingProps> = ({
  summary,
  pendingApprovals,
  onNavigateToTab,
  onQuickApproveFirst,
}) => {
  const operationalRows = [
    {
      id: 'winners',
      label: `${formatNumber(summary.winnersCount)} کالای برنده (Winners)`,
      detail: 'کالاهای با تقاضای صعودی و حاشیه سود بالا',
      icon: Sparkles,
      tab: 'catalog',
      tone: 'text-[var(--accent-text)]',
    },
    {
      id: 'problems',
      label: `${formatNumber(summary.problemsCount)} چالش عملیاتی`,
      detail: 'مرجوعی بالا یا تأخیر تأمین‌کننده',
      icon: AlertTriangle,
      tab: 'suppliers',
      tone: summary.problemsCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-[var(--text-muted)]',
    },
    {
      id: 'stock',
      label: `${formatNumber(summary.stockIssuesCount)} اخطار موجودی`,
      detail: 'در آستانه اتمام یا نیازمند تغییر تأمین‌کننده',
      icon: Package,
      tab: 'catalog',
      tone: summary.stockIssuesCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-[var(--text-muted)]',
    },
    {
      id: 'pricing',
      label: `${formatNumber(summary.priceOpportunitiesCount)} فرصت بازقیمت‌گذاری`,
      detail: 'تعدیل هوشمند طبق میانه بازار و قوانین',
      icon: Tag,
      tab: 'rules',
      tone: 'text-[var(--accent-text)]',
    },
    {
      id: 'campaigns',
      label: `${formatNumber(summary.campaignOpportunitiesCount)} فرصت کمپین`,
      detail: 'کمپین‌های فصلی و مناسبتی پیش رو',
      icon: Calendar,
      tab: 'campaigns',
      tone: 'text-[var(--accent-text)]',
    },
  ];

  return (
    <div className="space-y-5 text-right font-sans">
      {/* Classic WordPress Page Title Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-main)]">پیشخوان ناظر سیستم</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            خلاصه وضعیت فروش، سود خالص سهم‌آور و موارد نیازمند تأیید
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>اتوپایلوت هسته: فعال</span>
          </div>

          <button
            id="btn-nav-approval"
            type="button"
            onClick={() => onNavigateToTab('approvals')}
            className="px-3.5 py-2 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>مشاهده صف تأیید ({formatNumber(pendingApprovals.length)})</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Metabox 1: Daily Financial Overview Strip */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-[var(--text-main)]">آمار مالی و عملکرد امروز</h2>
          <span className="text-[11px] text-[var(--text-muted)]">به‌روزرسانی زنده</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[var(--border-color)] tabular-nums">
          <div className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>فروش ناخالص امروز</span>
              <Wallet className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-bold text-[var(--text-main)]">
              {formatCurrency(summary.todayRevenue)}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              +۱۴.۲٪ نسبت به دیروز
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>سود خالص سهم‌آور</span>
              <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-bold text-emerald-800 dark:text-emerald-300">
              {formatCurrency(summary.todayContributionProfit)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              حاشیه سود واقعی: <strong className="text-[var(--text-main)]">{formatPercent(summary.profitMarginPercent)}</strong>
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>سفارشات قطعی امروز</span>
              <ShoppingBag className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-bold text-[var(--text-main)]">
              {formatNumber(summary.todayOrdersCount)} <span className="text-xs font-normal text-[var(--text-muted)]">سفارش</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              میانگین سبد: {formatCurrency(summary.averageOrderValue)}
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>پایش گاردریل قوانین</span>
              <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            </div>
            <div className="text-lg sm:text-xl font-bold text-[var(--text-main)]">۱۰۰٪ فعال</div>
            <div className="text-[11px] text-[var(--text-muted)]">۸ قانون فعال بدون نقض سیاست تجاری</div>
          </div>
        </div>
      </section>

      {/* WordPress 2-Column Dashboard Metabox Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Metabox A: At a Glance Operational Status */}
        <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-[var(--text-main)]">در یک نگاه — وضعیت عملیات</h2>
            <button
              type="button"
              onClick={() => onNavigateToTab('catalog')}
              className="text-[11px] font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              مدیریت کاتالوگ
            </button>
          </div>

          <div className="divide-y divide-[var(--border-color)]">
            {operationalRows.map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onNavigateToTab(row.tab)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${row.tone}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-main)] truncate">
                        {row.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {row.detail}
                      </div>
                    </div>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              );
            })}
          </div>
        </section>

        {/* Metabox B: Pending Approvals (Needs You) */}
        <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-[var(--text-main)]">
              نیازمند اقدام مستقیم شما ({formatNumber(pendingApprovals.length)})
            </h2>
            <div className="flex items-center gap-3">
              {pendingApprovals.length > 0 && (
                <button
                  type="button"
                  onClick={onQuickApproveFirst}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  تأیید سریع اولین مورد
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateToTab('approvals')}
                className="text-[11px] font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                مدیریت کامل صف
              </button>
            </div>
          </div>

          {pendingApprovals.length === 0 ? (
            <div className="p-6 text-center space-y-2.5">
              <CheckCircle2 className="w-7 h-7 text-emerald-700 dark:text-emerald-400 mx-auto" />
              <div className="text-xs font-semibold text-[var(--text-main)]">
                مورد معلقی در صف تأیید وجود ندارد
              </div>
              <p className="text-[11px] text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
                همه تصمیم‌های فعلی در محدوده مجاز قوانین اتوپایلوت قرار دارند. برای بررسی تنظیمات یا کاتالوگ از منوی کناری استفاده کنید.
              </p>
              <div className="pt-1 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateToTab('rules')}
                  className="px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-main)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-main)] cursor-pointer"
                >
                  مشاهده موتور قوانین
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateToTab('cms_posts')}
                  className="px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-main)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-main)] cursor-pointer"
                >
                  مدیریت نوشته‌ها
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-color)]">
              {pendingApprovals.slice(0, 5).map((item, idx) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`font-bold ${
                          item.priority === 'HIGH'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {idx + 1}. {item.priority === 'HIGH' ? 'فوری' : 'بررسی'}
                      </span>
                      <span className="text-[var(--text-muted)] font-mono">{item.createdAt}</span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--text-main)] truncate">
                      {item.productTitle}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1">{item.reason}</p>
                    <div className="text-[11px] font-mono text-[var(--accent-text)] truncate">
                      {item.proposedValue}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateToTab('approvals')}
                    className="px-2.5 py-1 rounded border border-[var(--border-active)] bg-[var(--accent-soft)] hover:bg-[var(--accent-primary)] text-[var(--accent-text)] hover:text-[#F7F3EA] text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    بررسی
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Metabox 3: Contribution Profit Formula Reference */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <h2 className="text-xs font-bold text-[var(--text-main)]">
            مبنای محاسبه سود سهم‌آور واقعی (Contribution Profit)
          </h2>
        </div>
        <div className="p-4 space-y-2.5 text-xs">
          <div
            className="p-3 bg-[var(--bg-main)] rounded font-mono text-[var(--text-main)] text-xs overflow-x-auto border border-[var(--border-color)] text-left"
            dir="ltr"
          >
            Contribution Profit = Revenue - Supplier Cost - Shipping - Payment Gateway Fee - Discount - Return/Refund - Marketing Allocation
          </div>
          <p className="text-[var(--text-muted)] leading-relaxed">
            معیار تصمیم‌گیری اتوپایلوت و رتبه‌بندی کالاها در گُردیه، بازدهی خالص پس از کسر تمامی هزینه‌های لجستیک، کارمزد درگاه، تخفیف و مرجوعی است.
          </p>
        </div>
      </section>
    </div>
  );
};
