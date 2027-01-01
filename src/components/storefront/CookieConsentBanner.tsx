import React, { useEffect, useState } from 'react';
import { Cookie, ShieldCheck, SlidersHorizontal, X, CheckCircle2 } from 'lucide-react';
import {
  COOKIE_CONSENT_UPDATED_EVENT,
  OPEN_COOKIE_MODAL_EVENT,
  getCookieConsent,
  saveCookieConsent,
} from '../../utils/cookieConsent';

interface CookieConsentBannerProps {
  onOpenPolicyPage?: (slug: 'cookies' | 'privacy' | 'terms') => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  onOpenPolicyPage,
}) => {
  const [visible, setVisible] = useState<boolean>(false);
  const [showCustomize, setShowCustomize] = useState<boolean>(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState<boolean>(false);
  const [advertisingEnabled, setAdvertisingEnabled] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    const initial = getCookieConsent();
    setAnalyticsEnabled(initial.analytics);
    setAdvertisingEnabled(initial.advertising);
    if (!initial.decided) {
      setVisible(true);
    }

    const handleReopen = () => {
      const current = getCookieConsent();
      setAnalyticsEnabled(current.analytics);
      setAdvertisingEnabled(current.advertising);
      setShowCustomize(true);
      setVisible(true);
    };

    const handleUpdated = () => {
      const current = getCookieConsent();
      setAnalyticsEnabled(current.analytics);
      setAdvertisingEnabled(current.advertising);
    };

    window.addEventListener(OPEN_COOKIE_MODAL_EVENT, handleReopen);
    window.addEventListener(COOKIE_CONSENT_UPDATED_EVENT, handleUpdated);
    return () => {
      window.removeEventListener(OPEN_COOKIE_MODAL_EVENT, handleReopen);
      window.removeEventListener(COOKIE_CONSENT_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  const handleSave = async (analytics: boolean, advertising: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      await saveCookieConsent({ analytics, advertising });
      setVisible(false);
      setShowCustomize(false);
    } finally {
      setSaving(false);
    }
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="تنظیمات کوکی‌ها و حریم خصوصی"
      dir="rtl"
      className="gordiyeh-cookie-consent-banner fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-lg z-[60] bg-[var(--bg-surface)] border border-[var(--border-active)] rounded-3xl shadow-2xl p-5 text-right text-[var(--text-main)] animate-in fade-in slide-in-from-bottom-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-active)]/40 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Cookie className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
              مدیریت کوکی‌ها و حافظه مرورگر
            </h3>
            <p className="hidden sm:block text-[11px] text-[var(--text-muted)] mt-0.5">
              کوکی‌های ضروری برای خرید و ورود همیشه فعال هستند؛ موارد غیراختیاری با انتخاب شما کنترل می‌شوند.
            </p>
            <p className="sm:hidden text-[10px] text-[var(--text-muted)] mt-0.5 leading-5">
              کوکی‌های ضروری همیشه فعال‌اند؛ موارد اختیاری با انتخاب شما کنترل می‌شوند.
            </p>
          </div>
        </div>
        {getCookieConsent().decided && (
          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="بستن پنجره کوکی‌ها"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="hidden sm:block mt-3 text-[11px] text-[var(--text-secondary)] leading-[1.8]">
        در نسخه فعلی، هیچ ردیاب تبلیغاتی شخص ثالثی بدون اجازه شما اجرا نمی‌شود. برای جزئیات بیشتر{' '}
        {onOpenPolicyPage ? (
          <button
            type="button"
            onClick={() => onOpenPolicyPage('cookies')}
            className="text-[var(--accent-text)] font-bold underline cursor-pointer"
          >
            سیاست کوکی‌ها
          </button>
        ) : (
          <a href="/page/cookies" className="text-[var(--accent-text)] font-bold underline">
            سیاست کوکی‌ها
          </a>
        )}{' '}
        و{' '}
        {onOpenPolicyPage ? (
          <button
            type="button"
            onClick={() => onOpenPolicyPage('privacy')}
            className="text-[var(--accent-text)] font-bold underline cursor-pointer"
          >
            حریم خصوصی
          </button>
        ) : (
          <a href="/page/privacy" className="text-[var(--accent-text)] font-bold underline">
            حریم خصوصی
          </a>
        )}{' '}
        را مطالعه کنید.
      </div>

      <details className="sm:hidden mt-2 text-[11px] text-[var(--text-secondary)] leading-[1.8]">
        <summary className="min-h-9 flex items-center cursor-pointer font-semibold text-[var(--accent-text)]">
          جزئیات حریم خصوصی و کوکی‌ها
        </summary>
        <p className="pt-1">
          در نسخه فعلی، هیچ ردیاب تبلیغاتی شخص ثالثی بدون اجازه شما اجرا نمی‌شود. برای جزئیات بیشتر{' '}
          {onOpenPolicyPage ? (
            <button
              type="button"
              onClick={() => onOpenPolicyPage('cookies')}
              className="text-[var(--accent-text)] font-bold underline cursor-pointer"
            >
              سیاست کوکی‌ها
            </button>
          ) : (
            <a href="/page/cookies" className="text-[var(--accent-text)] font-bold underline">
              سیاست کوکی‌ها
            </a>
          )}{' '}
          و{' '}
          {onOpenPolicyPage ? (
            <button
              type="button"
              onClick={() => onOpenPolicyPage('privacy')}
              className="text-[var(--accent-text)] font-bold underline cursor-pointer"
            >
              حریم خصوصی
            </button>
          ) : (
            <a href="/page/privacy" className="text-[var(--accent-text)] font-bold underline">
              حریم خصوصی
            </a>
          )}{' '}
          را مطالعه کنید.
        </p>
      </details>

      {showCustomize && (
        <div className="mt-3.5 space-y-2.5 p-3 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs">
          {/* Essential (Locked) */}
          <div className="flex items-start justify-between gap-3 pb-2 border-b border-[var(--border-color)]/60">
            <div>
              <div className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>کوکی‌های ضروری (همیشه فعال)</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                برای حفظ سبد خرید، امنیت نشست ورود و نمایش صحیح سایت لازم است.
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold shrink-0">
              فعال
            </span>
          </div>

          {/* Analytics (Optional) */}
          <label className="flex items-start justify-between gap-3 pb-2 border-b border-[var(--border-color)]/60 cursor-pointer">
            <div>
              <div className="font-bold text-[var(--text-main)]">تحلیل و بهبود عملکرد (اختیاری)</div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                کمک به سنجش کیفیت صفحات (تنها در صورت فعال‌سازی ابزار تحلیلی و با رضایت شما اجرا می‌شود).
              </div>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
            />
          </label>

          {/* Advertising (Optional) */}
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-bold text-[var(--text-main)]">بازاریابی و تبلیغات (اختیاری)</div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                شخصی‌سازی پیشنهادهای تبلیغاتی؛ در حال حاضر ردیاب تبلیغاتی خارجی غیرفعال است.
              </div>
            </div>
            <input
              type="checkbox"
              checked={advertisingEnabled}
              onChange={(e) => setAdvertisingEnabled(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
            />
          </label>
        </div>
      )}

      <div className="gordiyeh-cookie-consent-banner__actions mt-3 sm:mt-4 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave(true, true)}
          className="min-h-10 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>پذیرش همه</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave(false, false)}
          className="min-h-10 px-3.5 py-2 rounded-xl bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] disabled:opacity-50 text-[var(--text-main)] text-[11px] font-bold cursor-pointer transition-colors"
        >
          رد کوکی‌های غیراختیاری
        </button>

        {showCustomize ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(analyticsEnabled, advertisingEnabled)}
            className="min-h-10 col-span-2 sm:col-span-1 px-3.5 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-active)] text-[var(--accent-text)] text-[11px] font-bold cursor-pointer transition-colors sm:mr-auto"
          >
            ذخیره تنظیمات انتخابی
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowCustomize(true)}
            className="min-h-10 col-span-2 sm:col-span-1 px-3 py-2 rounded-xl text-[var(--accent-text)] hover:bg-[var(--bg-card)] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer sm:mr-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>تنظیمات انتخابی</span>
          </button>
        )}
      </div>
    </div>
  );
};
