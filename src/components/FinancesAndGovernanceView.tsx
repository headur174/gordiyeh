import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Cpu,
  AlertTriangle,
  RefreshCw,
  Save,
  Play,
  Sliders,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { PodcastFinancesOverview } from '../types/podcastStudio';
import { toPersianDigits } from '../utils/supportChatStore';

export const FinancesAndGovernanceView: React.FC = () => {
  const [data, setData] = useState<PodcastFinancesOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [canEditBudget, setCanEditBudget] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [dailyLimitUsd, setDailyLimitUsd] = useState<string>('5');
  const [monthlyLimitUsd, setMonthlyLimitUsd] = useState<string>('50');
  const [perEpisodeLimitUsd, setPerEpisodeLimitUsd] = useState<string>('1.5');
  const [warningPercent, setWarningPercent] = useState<string>('80');
  const [hardStopOnLimit, setHardStopOnLimit] = useState<boolean>(true);
  const [preferEconomyModel, setPreferEconomyModel] = useState<boolean>(false);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setData(null);
    setCanEditBudget(false);
    try {
      const meRes = await fetch('/api/v1/admin/me', { credentials: 'include', cache: 'no-store' });
      const meData = await meRes.json().catch(() => null);
      if (!meRes.ok || !meData?.actor || !Array.isArray(meData.permissions)) {
        setCanEditBudget(false);
        setLoadError('نشست و مجوزهای مالی از سرور قابل تأیید نیستند.');
        return;
      }
      const isSuperAdmin = Boolean(meData.isSuperAdmin || meData.actor.role === 'SUPER_ADMIN');
      const settingsGrant = meData.permissionDetails?.['settings.system'];
      setCanEditBudget(isSuperAdmin || Boolean(settingsGrant && settingsGrant.level !== 'NONE' && Array.isArray(settingsGrant.actions) && settingsGrant.actions.includes('EDIT')));

      const res = await fetch('/api/v1/podcast/admin/finances', { credentials: 'include', cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.budget || !json?.spend) {
        const reason = json?.error || (res.status ? `HTTP ${res.status}` : 'پاسخ نامعتبر');
        setLoadError(`دریافت اطلاعات مالی مجاز/موفق نبود (${reason}). مقادیر پیش‌فرض به‌جای دادهٔ سرور نمایش داده نمی‌شوند.`);
        setFeedback({ ok: false, text: json?.error || 'خطا در دریافت داده‌های مالی و حاکمیت API.' });
        return;
      }
      setData(json);
      if (json.budget) {
        setDailyLimitUsd(String(json.budget.dailyLimitUsd ?? 5));
        setMonthlyLimitUsd(String(json.budget.monthlyLimitUsd ?? 50));
        setPerEpisodeLimitUsd(String(json.budget.perEpisodeLimitUsd ?? 1.5));
        setWarningPercent(String(json.budget.warningPercent ?? 80));
        setHardStopOnLimit(Boolean(json.budget.hardStopOnLimit));
        setPreferEconomyModel(Boolean(json.budget.preferEconomyModel));
      }
    } catch {
      setCanEditBudget(false);
      setData(null);
      setLoadError('ارتباط با سرور برای دریافت گزارش مالی برقرار نشد؛ فرم‌های بودجه قفل ماندند.');
      setFeedback({ ok: false, text: 'ارتباط با سرور برای دریافت گزارش مالی برقرار نشد.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleSaveBudget = async (e?: React.FormEvent, resumeSuspension = false) => {
    if (e) e.preventDefault();
    if (!canEditBudget) {
      setFeedback({ ok: false, text: 'مجوز settings.system / EDIT برای تغییر یا رفع تعلیق بودجه لازم است.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/finances/budget', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          dailyLimitUsd: Math.max(0, Number(dailyLimitUsd) || 0),
          monthlyLimitUsd: Math.max(0, Number(monthlyLimitUsd) || 0),
          perEpisodeLimitUsd: Math.max(0, Number(perEpisodeLimitUsd) || 0),
          warningPercent: Math.min(99, Math.max(10, Number(warningPercent) || 80)),
          hardStopOnLimit,
          preferEconomyModel,
          resumeSuspension,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: json?.error || 'خطا در ذخیره قوانین بودجه.' });
        return;
      }
      setData(json);
      setFeedback({
        ok: true,
        text: resumeSuspension
          ? 'تعلیق سیستم برداشته شد و سقف‌های جدید بودجه اعمال گردید.'
          : 'سقف بودجه و سیاست‌های حاکمیت API با موفقیت ذخیره شد.',
      });
    } catch {
      setFeedback({ ok: false, text: 'خطا در ارتباط با سرور هنگام ذخیره بودجه.' });
    } finally {
      setSaving(false);
    }
  };

  const chartData = (data?.dailyTrend || []).map((pt) => ({
    date: pt.date.slice(5),
    cost: Number(pt.estimatedCostUsd.toFixed(4)),
    calls: pt.callCount,
  }));

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="min-h-[35vh] flex items-center justify-center gap-3 text-sm text-[var(--text-muted)]" dir="rtl">
        <RefreshCw className="w-5 h-5 animate-spin" />
        در حال دریافت و تأیید داده‌های مالی…
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-[35vh] flex items-center justify-center p-4 text-right" dir="rtl">
        <section className="w-full max-w-xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-black text-[var(--text-main)]">داده‌های مالی قابل تأیید نیستند</h2>
          <p role="alert" className="text-xs leading-6 text-[var(--text-muted)]">{loadError || 'تا دریافت پاسخ معتبر از سرور، مقادیر، نمودارها و فرم تغییر بودجه نمایش داده نمی‌شوند.'}</p>
          <button type="button" onClick={() => void fetchOverview()} disabled={loading} className="min-h-10 rounded-xl px-4 py-2 bg-[var(--accent-primary)] text-white font-bold text-xs inline-flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> تلاش مجدد
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-right font-sans text-[var(--text-main)]" dir="rtl">
      {/* Header */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--badge-bg)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-primary)]">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-[var(--text-main)]">
              حاکمیت مالی، مصرف API و سقف بودجه (Finances & Governance)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              پایش لحظه‌ای مصرف مدل‌ها، تفکیک هزینه به ازای ارائه‌دهنده و مدل، و توقف خودکار هنگام عبور از بودجه
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchOverview()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--border-active)] text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>بروزرسانی لحظه‌ای</span>
        </button>
      </div>

      {/* Auto-Suspension Banner */}
      {data?.autoSuspended && (
        <div className="p-4 rounded-2xl border border-rose-500/50 bg-rose-500/10 text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-black text-sm">سیستم تولید خودکار به دلیل عبور از سقف بودجه تعلیق شده است</div>
              <div className="mt-1 opacity-90">
                {data.budget.suspensionReason ||
                  'توقف خودکار (Hard Stop) برای جلوگیری از هزینه اضافی فعال شده است. ثبت دستی اپیزودها همچنان فعال است.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={saving || !canEditBudget}
            onClick={() => void handleSaveBudget(undefined, true)}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>رفع تعلیق و ازسرگیری</span>
          </button>
        </div>
      )}

      {/* Warning Banner */}
      {!data?.autoSuspended && data?.warningActive && (
        <div className="p-3.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            هشدار آستانه بودجه: مصرف فعلی به آستانه هشدار ({toPersianDigits(data.budget.warningPercent)}٪ از سقف) رسیده است.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {!canEditBudget && (
        <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">
          شما مجوز مشاهدهٔ گزارش مالی را دارید، اما تغییر سقف‌ها و رفع تعلیق به مجوز مستقل <code>settings.system / EDIT</code> نیاز دارد. فرم تغییرات فقط‌خواندنی است.
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>مصرف برآوردی امروز</span>
            <TrendingUp className="w-4 h-4 text-[var(--accent-primary)]" />
          </div>
          <div className="text-xl font-black tabular-nums" dir="ltr">
            ${(data?.spend.dailyUsd ?? 0).toFixed(4)}
            <span className="text-xs font-medium text-[var(--text-muted)] ml-1">
              / ${(data?.budget.dailyLimitUsd ?? 5).toFixed(2)}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-main)] overflow-hidden">
            <div
              className={`h-full rounded-full ${
                (data?.dailyPercent ?? 0) >= 90 ? 'bg-rose-500' : 'bg-[var(--accent-primary)]'
              }`}
              style={{ width: `${Math.min(100, data?.dailyPercent ?? 0)}%` }}
            />
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>مصرف برآوردی ماه جاری</span>
            <Wallet className="w-4 h-4 text-[var(--accent-primary)]" />
          </div>
          <div className="text-xl font-black tabular-nums" dir="ltr">
            ${(data?.spend.monthlyUsd ?? 0).toFixed(4)}
            <span className="text-xs font-medium text-[var(--text-muted)] ml-1">
              / ${(data?.budget.monthlyLimitUsd ?? 50).toFixed(2)}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-main)] overflow-hidden">
            <div
              className={`h-full rounded-full ${
                (data?.monthlyPercent ?? 0) >= 90 ? 'bg-rose-500' : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.min(100, data?.monthlyPercent ?? 0)}%` }}
            />
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>تعداد کل فراخوانی‌های API</span>
            <Cpu className="w-4 h-4 text-[var(--accent-primary)]" />
          </div>
          <div className="text-xl font-black tabular-nums">
            {toPersianDigits(data?.spend.totalCalls ?? 0)}
            <span className="text-xs font-medium text-[var(--text-muted)] mr-1.5">درخواست ثبت‌شده</span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] tabular-nums" dir="ltr">
            All-Time Est: ${(data?.spend.totalAllTimeUsd ?? 0).toFixed(4)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>وضعیت حاکمیت و توقف خودکار</span>
            {data?.autoSuspended ? (
              <ShieldAlert className="w-4 h-4 text-rose-500" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="text-base font-black">
            {data?.autoSuspended ? (
              <span className="text-rose-600 dark:text-rose-400">تعلیق خودکار (Hard Stop)</span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400">عملیاتی و تحت کنترل</span>
            )}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            مدل اقتصادی خودکار: {preferEconomyModel ? 'فعال' : 'خاموش'}
          </div>
        </div>
      </div>

      {/* Budget Caps Form + Daily Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Budget & Suspension Rules */}
        <form
          onSubmit={(e) => void handleSaveBudget(e, false)}
          className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
            <Sliders className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-bold">پیکربندی سقف بودجه و توقف خودکار</h3>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--text-secondary)] block">سقف روزانه (USD)</span>
              <input
                disabled={!canEditBudget}
                type="number"
                step="0.1"
                min="0"
                value={dailyLimitUsd}
                onChange={(e) => setDailyLimitUsd(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-secondary)] block">سقف ماهانه (USD)</span>
              <input
                disabled={!canEditBudget}
                type="number"
                step="0.5"
                min="0"
                value={monthlyLimitUsd}
                onChange={(e) => setMonthlyLimitUsd(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-secondary)] block">سقف هر اپیزود (USD)</span>
              <input
                disabled={!canEditBudget}
                type="number"
                step="0.1"
                min="0"
                value={perEpisodeLimitUsd}
                onChange={(e) => setPerEpisodeLimitUsd(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-secondary)] block">آستانه هشدار (٪)</span>
              <input
                disabled={!canEditBudget}
                type="number"
                min="10"
                max="99"
                value={warningPercent}
                onChange={(e) => setWarningPercent(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[var(--border-color)] text-xs">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-bold">توقف خودکار (Auto-Suspend) هنگام عبور از سقف</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  درخواست‌های تولید متن و صوت هوشمند تا رفع تعلیق توسط ناظر متوقف می‌شوند.
                </div>
              </div>
              <input
                disabled={!canEditBudget}
                type="checkbox"
                checked={hardStopOnLimit}
                onChange={(e) => setHardStopOnLimit(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-bold">اولویت مدل اقتصادی برای وظایف سبک</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  انتخاب خودکار مدل‌های Flash-Lite برای کاهش هزینه هر اپیزود.
                </div>
              </div>
              <input
                disabled={!canEditBudget}
                type="checkbox"
                checked={preferEconomyModel}
                onChange={(e) => setPreferEconomyModel(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-primary)]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || !canEditBudget}
            className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] hover:opacity-95 text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات بودجه و حاکمیت'}</span>
          </button>
        </form>

        {/* Daily Trend Chart */}
        <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
            <h3 className="text-sm font-bold">روند مصرف برآوردی ۱۰ روز اخیر (USD)</h3>
            <span className="text-[11px] text-[var(--text-muted)]">برآورد لحظه‌ای مبتنی بر کاراکتر و تعرفه مدل</span>
          </div>
          <div className="h-60 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" opacity={0.5} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <Tooltip
                  formatter={(value: any) => [`$${Number(value).toFixed(4)}`, 'هزینه برآوردی']}
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-color)',
                    fontSize: '12px',
                    borderRadius: '10px',
                  }}
                />
                <Bar dataKey="cost" fill="#2A5B47" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-start gap-2 text-[11px] text-[var(--text-muted)] bg-[var(--bg-main)] p-2.5 rounded-xl border border-[var(--border-color)]">
            <Info className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <span>{data?.isEstimateNotice || 'ارقام فوق برآوردی هستند و جایگزین صورت‌حساب رسمی ارائه‌دهنده نمی‌شوند.'}</span>
          </div>
        </div>
      </div>

      {/* Breakdown by Provider & Model */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm">
          <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
            تفکیک مصرف بر اساس ارائه‌دهنده (Provider)
          </h3>
          {!data?.byProvider.length ? (
            <div className="text-xs text-[var(--text-muted)] py-6 text-center">
              هنوز هیچ مصرف API در سامانه ثبت نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[var(--text-muted)] border-b border-[var(--border-color)]">
                    <th className="py-2 text-right font-semibold">ارائه‌دهنده</th>
                    <th className="py-2 text-center font-semibold">تعداد</th>
                    <th className="py-2 text-center font-semibold">واحد ورودی/خروجی</th>
                    <th className="py-2 text-left font-semibold">برآورد (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {data.byProvider.map((row) => (
                    <tr key={row.provider}>
                      <td className="py-2.5 font-mono font-bold" dir="ltr">
                        {row.provider}
                      </td>
                      <td className="py-2.5 text-center tabular-nums">{toPersianDigits(row.callCount)}</td>
                      <td className="py-2.5 text-center tabular-nums text-[var(--text-muted)]" dir="ltr">
                        {row.inputUnits.toLocaleString()} / {row.outputUnits.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-left font-mono font-bold tabular-nums" dir="ltr">
                        ${row.estimatedCostUsd.toFixed(5)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm">
          <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
            تفکیک مصرف بر اساس مدل (Model)
          </h3>
          {!data?.byModel.length ? (
            <div className="text-xs text-[var(--text-muted)] py-6 text-center">
              هنوز هیچ مدلی فراخوانی نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[var(--text-muted)] border-b border-[var(--border-color)]">
                    <th className="py-2 text-right font-semibold">مدل</th>
                    <th className="py-2 text-center font-semibold">تعداد</th>
                    <th className="py-2 text-left font-semibold">برآورد (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {data.byModel.map((row) => (
                    <tr key={`${row.provider}-${row.model}`}>
                      <td className="py-2.5">
                        <div className="font-mono font-bold" dir="ltr">
                          {row.model}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] font-mono" dir="ltr">
                          {row.provider}
                        </div>
                      </td>
                      <td className="py-2.5 text-center tabular-nums">{toPersianDigits(row.callCount)}</td>
                      <td className="py-2.5 text-left font-mono font-bold tabular-nums" dir="ltr">
                        ${row.estimatedCostUsd.toFixed(5)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent Usage Logs */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm">
        <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
          گزارش لحظه‌ای تراکنش‌های مصرف API
        </h3>
        {!data?.recentLogs.length ? (
          <div className="text-xs text-[var(--text-muted)] py-6 text-center">
            تراکنش API برای نمایش وجود ندارد.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[var(--text-muted)] border-b border-[var(--border-color)] sticky top-0 bg-[var(--bg-surface)]">
                  <th className="py-2 text-right font-semibold">وظیفه</th>
                  <th className="py-2 text-right font-semibold">مدل</th>
                  <th className="py-2 text-center font-semibold">اپیزود / سند</th>
                  <th className="py-2 text-left font-semibold">هزینه برآوردی</th>
                  <th className="py-2 text-left font-semibold">زمان</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {data.recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 font-mono" dir="ltr">
                      {log.task}
                    </td>
                    <td className="py-2 font-mono text-[var(--text-muted)]" dir="ltr">
                      {log.model}
                    </td>
                    <td className="py-2 text-center font-mono text-[11px]" dir="ltr">
                      {log.episodeId}
                    </td>
                    <td className="py-2 text-left font-mono font-bold tabular-nums" dir="ltr">
                      ${Number(log.estimatedCostUsd).toFixed(5)}
                    </td>
                    <td className="py-2 text-left text-[11px] text-[var(--text-muted)] tabular-nums">
                      {new Date(log.createdAt).toLocaleString('fa-IR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
