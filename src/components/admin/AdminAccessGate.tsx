import React, { FormEvent, useState } from 'react';
import { AlertCircle, ArrowLeft, KeyRound, Loader2, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';

type AdminAuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated' | 'error';

interface AdminAccessGateProps {
  status: AdminAuthStatus;
  message: string | null;
  onRetry: () => void;
  onAuthenticated: () => Promise<boolean>;
}

export const AdminAccessGate: React.FC<AdminAccessGateProps> = ({
  status,
  message,
  onRetry,
  onAuthenticated,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/v1/admin/login', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.actor) {
        setFeedback(data?.error || 'ورود انجام نشد. نام کاربری و رمز عبور را بررسی کنید.');
        return;
      }

      setPassword('');
      const verified = await onAuthenticated();
      if (!verified) {
        setFeedback('ورود اولیه پذیرفته شد، اما هویت و مجوزها از سرور تأیید نشدند. تا تأیید کامل، پنل باز نمی‌شود.');
      }
    } catch {
      setFeedback('ارتباط با سرور برقرار نشد. وضعیت شبکه را بررسی و دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  };

  const isVerifying = status === 'loading';
  const displayMessage = feedback || message;

  return (
    <main className="min-h-screen w-full bg-[var(--bg-main)] text-[var(--text-main)] flex items-center justify-center p-4 sm:p-6" dir="rtl">
      <section className="w-full max-w-md rounded-3xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl p-6 sm:p-8 space-y-6" aria-labelledby="admin-login-title">
        <div className="flex items-center justify-between gap-3">
          <a href="/" className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-main)]">
            <ArrowLeft className="w-4 h-4" />
            بازگشت به فروشگاه
          </a>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-muted)]">
            <LockKeyhole className="w-3.5 h-3.5" />
            دسترسی محافظت‌شده
          </span>
        </div>

        <div className="text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)] text-[var(--accent-text)] flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h1 id="admin-login-title" className="text-xl sm:text-2xl font-black">ورود امن به پنل مدیریت گُردیه</h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-2 leading-6">
              برای مشاهدهٔ پنل، نشست و مجوزها باید مستقیماً از سرور تأیید شوند.
            </p>
          </div>
        </div>

        {isVerifying && (
          <div role="status" aria-live="polite" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3 flex items-center gap-2 text-xs">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
            در حال بررسی نشست و سطح دسترسی…
          </div>
        )}

        {!isVerifying && displayMessage && (
          <div role="alert" aria-live="assertive" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2 text-xs leading-5 text-amber-800 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{displayMessage}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold">نام کاربری مدیر</span>
            <span className="relative block">
              <KeyRound className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <input
                autoComplete="username"
                required
                minLength={2}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] pr-10 pl-3 py-2 text-sm"
                dir="ltr"
                placeholder="username"
              />
            </span>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold">رمز عبور</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              minLength={1}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full min-h-11 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm"
              dir="ltr"
            />
          </label>
          <button
            type="submit"
            disabled={submitting || isVerifying || !username.trim() || !password}
            className="w-full min-h-11 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LockKeyhole className="w-4 h-4" />}
            ورود و تأیید دسترسی
          </button>
        </form>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-color)]">
          <span className="text-[10px] text-[var(--text-muted)]">در صورت شکست تأیید، هیچ محتوای مدیریتی نمایش داده نمی‌شود.</span>
          <button
            type="button"
            onClick={onRetry}
            disabled={isVerifying || submitting}
            className="shrink-0 rounded-lg border border-[var(--border-color)] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--bg-card)] disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            بررسی دوباره
          </button>
        </div>
      </section>
    </main>
  );
};
