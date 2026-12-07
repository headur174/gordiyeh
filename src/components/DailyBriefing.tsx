import React, { useEffect, useMemo, useState } from 'react';
import { StoreFinancialSummary, ApprovalItem, Order } from '../types';
import { formatCurrency, formatNumber, formatPercent } from '../utils/formatters';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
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
  BarChart3,
} from 'lucide-react';

interface DailyBriefingProps {
  summary: StoreFinancialSummary;
  pendingApprovals: ApprovalItem[];
  onNavigateToTab: (tab: string) => void;
  onQuickApproveFirst: () => void;
  orders?: Order[];
}

interface DailyProfitPoint {
  key: string;
  shortLabel: string;
  fullLabel: string;
  netProfit: number;
  revenue: number;
  ordersCount: number;
  isToday: boolean;
}

const PERSIAN_TO_ASCII: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function toAsciiDigits(input: string): string {
  return String(input || '').replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_TO_ASCII[ch] || ch);
}

function getPersianParts(date: Date): { y: number; m: number; d: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(date);
    const y = Number(parts.find((p) => p.type === 'year')?.value || 0);
    const m = Number(parts.find((p) => p.type === 'month')?.value || 0);
    const d = Number(parts.find((p) => p.type === 'day')?.value || 0);
    if (y && m && d) return { y, m, d };
  } catch {}
  return { y: 0, m: 0, d: 0 };
}

function extractOrderDateKeys(createdAt?: string): { gregKey?: string; jalaliKey?: string } {
  const raw = toAsciiDigits(String(createdAt || '')).trim();
  if (!raw) return {};

  const parsedMs = Date.parse(raw);
  if (!Number.isNaN(parsedMs) && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const dt = new Date(parsedMs);
    const j = getPersianParts(dt);
    return {
      gregKey: `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`,
      jalaliKey: j.y ? `${j.y}/${j.m}/${j.d}` : undefined,
    };
  }

  const match = raw.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (y >= 1300 && y <= 1599) {
      return { jalaliKey: `${y}/${m}/${d}` };
    }
    if (y >= 1900) {
      return { gregKey: `${y}-${m}-${d}` };
    }
  }

  return {};
}

function formatCompactAxisToman(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = Math.round((abs / 1_000_000) * 10) / 10;
    return `${sign}${formatNumber(m)} م`;
  }
  if (abs >= 1_000) {
    const k = Math.round(abs / 1_000);
    return `${sign}${formatNumber(k)} هـ`;
  }
  return `${sign}${formatNumber(abs)}`;
}

export const DailyBriefing: React.FC<DailyBriefingProps> = ({
  summary,
  pendingApprovals,
  onNavigateToTab,
  onQuickApproveFirst,
  orders: propOrders,
}) => {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [ledgerOrders, setLedgerOrders] = useState<Order[]>(propOrders || []);
  const [ordersLoading, setOrdersLoading] = useState<boolean>(!propOrders);

  useEffect(() => {
    if (propOrders && propOrders.length > 0) {
      setLedgerOrders(propOrders);
      setOrdersLoading(false);
      return;
    }

    let cancelled = false;
    setOrdersLoading(true);
    fetch('/api/v1/orders', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.orders)) {
          setLedgerOrders(data.orders);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setOrdersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [propOrders, summary.todayContributionProfit, summary.todayOrdersCount]);

  const profitSeries = useMemo<DailyProfitPoint[]>(() => {
    const today = new Date();
    const shortFmt = new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' });
    const fullFmt = new Intl.DateTimeFormat('fa-IR', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });

    const buckets: DailyProfitPoint[] = [];
    const gregMap = new Map<string, DailyProfitPoint>();
    const jalaliMap = new Map<string, DailyProfitPoint>();

    for (let offset = rangeDays - 1; offset >= 0; offset--) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const isToday = offset === 0;
      const gregKey = `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`;
      const j = getPersianParts(dt);
      const jalaliKey = j.y ? `${j.y}/${j.m}/${j.d}` : gregKey;

      const point: DailyProfitPoint = {
        key: gregKey,
        shortLabel: isToday ? 'امروز' : shortFmt.format(dt),
        fullLabel: isToday ? `امروز (${fullFmt.format(dt)})` : fullFmt.format(dt),
        netProfit: 0,
        revenue: 0,
        ordersCount: 0,
        isToday,
      };
      buckets.push(point);
      gregMap.set(gregKey, point);
      jalaliMap.set(jalaliKey, point);
    }

    const settledStatuses = new Set(['PAID', 'FULFILLING', 'DELIVERED']);
    for (const order of ledgerOrders) {
      if (!settledStatuses.has(String(order.status || '').toUpperCase())) continue;
      const { gregKey, jalaliKey } = extractOrderDateKeys(order.createdAt);
      const bucket =
        (gregKey && gregMap.get(gregKey)) ||
        (jalaliKey && jalaliMap.get(jalaliKey)) ||
        null;
      if (bucket) {
        bucket.netProfit += Number(order.contributionProfit || 0);
        bucket.revenue += Number(order.totalAmount || 0);
        bucket.ordersCount += 1;
      }
    }

    const todayBucket = buckets[buckets.length - 1];
    if (todayBucket) {
      if (todayBucket.ordersCount === 0 && Number(summary.todayContributionProfit || 0) !== 0) {
        todayBucket.netProfit = Number(summary.todayContributionProfit || 0);
        todayBucket.revenue = Number(summary.todayRevenue || 0);
        todayBucket.ordersCount = Number(summary.todayOrdersCount || 0);
      } else if (Number(summary.todayContributionProfit || 0) !== 0 && todayBucket.netProfit === 0) {
        todayBucket.netProfit = Number(summary.todayContributionProfit || 0);
      }
    }

    return buckets;
  }, [ledgerOrders, rangeDays, summary.todayContributionProfit, summary.todayRevenue, summary.todayOrdersCount]);

  const periodStats = useMemo(() => {
    const totalProfit = profitSeries.reduce((acc, p) => acc + p.netProfit, 0);
    const totalOrders = profitSeries.reduce((acc, p) => acc + p.ordersCount, 0);
    const activeDays = profitSeries.filter((p) => p.ordersCount > 0 || p.netProfit !== 0);
    const avgDaily = activeDays.length > 0 ? Math.round(totalProfit / activeDays.length) : 0;
    const peakPoint = profitSeries.reduce<DailyProfitPoint | null>(
      (best, curr) => (!best || curr.netProfit > best.netProfit ? curr : best),
      null
    );
    const hasNegative = profitSeries.some((p) => p.netProfit < 0);
    return {
      totalProfit,
      totalOrders,
      avgDaily,
      activeDaysCount: activeDays.length,
      peakPoint,
      hasNegative,
    };
  }, [profitSeries]);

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
            <div className="text-[11px] text-[var(--text-muted)]">
              بر اساس دفتر کل سفارشات امروز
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
            <div className="text-[11px] text-[var(--text-muted)]">کنترل خودکار حاشیه سود و ریسک</div>
          </div>
        </div>
      </section>

      {/* Metabox 2: Daily Net Profit Trend Widget (Recharts) */}
      <section
        id="daily-net-profit-widget"
        className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BarChart3 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                روند سود خالص روزانه (Contribution Profit)
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                پایش روزبه‌روز بازده خالص سفارش‌های تسویه‌شده در بازه انتخابی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] self-start sm:self-auto">
            {([7, 14, 30] as const).map((days) => {
              const active = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {formatNumber(days)} روز
                </button>
              );
            })}
          </div>
        </div>

        {/* Period Financial Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[var(--border-color)] divide-y lg:divide-y-0 divide-x divide-x-reverse divide-[var(--border-color)] tabular-nums bg-[var(--bg-main)]/40">
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">جمع سود بازه ({formatNumber(rangeDays)} روز)</div>
            <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">
              {formatCurrency(periodStats.totalProfit)}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">میانگین روز فعال</div>
            <div className="text-sm font-bold text-[var(--text-main)] mt-0.5">
              {formatCurrency(periodStats.avgDaily)}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">سفارش‌های تسویه‌شده</div>
            <div className="text-sm font-bold text-[var(--text-main)] mt-0.5">
              {formatNumber(periodStats.totalOrders)} سفارش
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-[var(--text-muted)]">اوج سود روزانه بازه</div>
            <div className="text-sm font-bold text-[var(--text-main)] mt-0.5 truncate">
              {periodStats.peakPoint && periodStats.peakPoint.netProfit > 0
                ? `${formatCurrency(periodStats.peakPoint.netProfit)} (${periodStats.peakPoint.shortLabel})`
                : 'بدون ثبت سود'}
            </div>
          </div>
        </div>

        {/* Recharts Area Chart */}
        <div className="p-4 sm:p-5">
          <div className="w-full h-[260px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={profitSeries} margin={{ top: 10, right: 12, left: 6, bottom: 4 }}>
                <defs>
                  <linearGradient id="gordiyehProfitFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1E4635" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#1E4635" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-color)" opacity={0.6} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border-color)' }}
                  interval={rangeDays === 30 ? 4 : rangeDays === 14 ? 1 : 0}
                />
                <YAxis
                  orientation="right"
                  tickFormatter={formatCompactAxisToman}
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  tickLine={false}
                  axisLine={false}
                  width={62}
                />
                {periodStats.hasNegative && (
                  <ReferenceLine y={0} stroke="#C9A75A" strokeDasharray="4 4" />
                )}
                <Tooltip
                  cursor={{ stroke: '#C9A75A', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const point = payload[0].payload as DailyProfitPoint;
                    return (
                      <div
                        dir="rtl"
                        className="rounded-xl border border-[var(--border-active)] bg-[var(--bg-surface)] px-3.5 py-2.5 shadow-lg text-right space-y-1.5 min-w-[190px] tabular-nums"
                      >
                        <div className="text-[11px] font-bold text-[var(--text-main)] border-b border-[var(--border-color)] pb-1">
                          {point.fullLabel}
                        </div>
                        <div className="flex items-center justify-between gap-4 text-xs">
                          <span className="text-[var(--text-muted)]">سود خالص:</span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            {formatCurrency(point.netProfit)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-[11px]">
                          <span className="text-[var(--text-muted)]">فروش کل:</span>
                          <span className="font-semibold text-[var(--text-main)]">
                            {formatCurrency(point.revenue)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-[11px]">
                          <span className="text-[var(--text-muted)]">تعداد سفارش:</span>
                          <span className="font-semibold text-[var(--text-main)]">
                            {formatNumber(point.ordersCount)} سفارش
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="netProfit"
                  name="سود خالص روزانه"
                  stroke="#1E4635"
                  strokeWidth={2.25}
                  fillOpacity={1}
                  fill="url(#gordiyehProfitFill)"
                  activeDot={{ r: 5, fill: '#C9A75A', stroke: '#1E4635', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span>
              {ordersLoading
                ? 'در حال همگام‌سازی دفتر کل سفارشات...'
                : periodStats.totalOrders === 0
                  ? 'در این بازه زمانی هنوز سفارش تسویه‌شده‌ای در دفتر کل ثبت نشده است.'
                  : `داده‌های نمودار مستقیماً از ${formatNumber(periodStats.totalOrders)} سفارش تسویه‌شده در دفتر کل استخراج شده است.`}
            </span>
            <span className="font-medium text-[var(--accent-text)]">واحد محور عمودی: تومان</span>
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
