import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Database, RefreshCw, ShieldCheck } from "lucide-react";

type BackupEvent = {
  at?: string;
  status?: string;
  backupFile?: string;
  sizeBytes?: number;
  uploadsFileCount?: number;
  uploadsTotalBytes?: number;
  uploadsArchiveSizeBytes?: number;
  integrity?: string;
  offsiteStatus?: string;
  offsiteKey?: string;
  offsiteError?: string;
  error?: string;
};

type BackupStatus = {
  enabled: boolean;
  intervalHours: number;
  retentionDays: number;
  latest: {
    createdAt: string;
    sizeBytes: number;
    uploadsFileCount: number;
    uploadsTotalBytes: number;
    uploadsArchiveSizeBytes: number;
    integrity: string;
    offsiteStatus: "UPLOADED" | "NOT_CONFIGURED" | "FAILED";
    offsiteKey?: string | null;
    offsiteError?: string | null;
  } | null;
  recentHistory: BackupEvent[];
};

async function callApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.success === false) {
    throw new Error(result?.error || result?.message || `درخواست ناموفق بود (HTTP ${response.status})`);
  }
  return result as T;
}

function formatTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("fa-IR") : "—";
}
function formatBytes(bytes?: number) {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) return "—";
  if (value >= 1024 ** 3) return (value / 1024 ** 3).toFixed(2) + " GB";
  if (value >= 1024 ** 2) return (value / 1024 ** 2).toFixed(1) + " MB";
  return (value / 1024).toFixed(1) + " KB";
}

export const DatabaseBackupManager: React.FC = () => {
  const [backup, setBackup] = useState<BackupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await callApi<{ backup: BackupStatus }>("/api/v1/admin/system/backup/status");
      setBackup(result.backup);
    } catch (cause: any) {
      setError(cause?.message || "دریافت وضعیت پشتیبان‌گیری ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const runBackup = async () => {
    if (!window.confirm("یک نسخهٔ سازگار از دیتابیس و تمام رسانه‌های UPLOADS_DIR ساخته می‌شود و فضای دیسک مصرف می‌کند. ادامه می‌دهی؟")) return;
    setRunning(true);
    setError("");
    setNotice("");
    try {
      const result = await callApi<{ result: { status: string; offsiteStatus: string; sizeBytes: number; uploadsFileCount: number; uploadsTotalBytes: number } }>("/api/v1/admin/system/backup/run", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setNotice(
        `نسخهٔ دیتابیس و رسانه ساخته شد. دیتابیس: ${formatBytes(result.result.sizeBytes)} · رسانه: ${result.result.uploadsFileCount} فایل / ${formatBytes(result.result.uploadsTotalBytes)}. وضعیت Offsite: ${result.result.offsiteStatus}.`
      );
      await load();
    } catch (cause: any) {
      setError(cause?.message || "اجرای Backup ناموفق بود.");
      await load();
    } finally {
      setRunning(false);
    }
  };

  const offsiteText = backup?.latest?.offsiteStatus === "UPLOADED"
    ? "در فضای ذخیره‌سازی خارج از دیسک آپلود شده"
    : backup?.latest?.offsiteStatus === "FAILED"
      ? "آپلود خارج از دیسک ناموفق"
      : "فضای ذخیره‌سازی خارج از دیسک تنظیم نشده";
  const offsiteTone = backup?.latest?.offsiteStatus === "UPLOADED"
    ? "text-emerald-700 dark:text-emerald-300"
    : backup?.latest?.offsiteStatus === "FAILED"
      ? "text-rose-700 dark:text-rose-300"
      : "text-amber-700 dark:text-amber-300";

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-black text-[var(--text-main)]">پشتیبان‌گیری و بازیابی دیتابیس و رسانه‌ها</h3>
          </div>
          <p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">Snapshot هم‌زمان SQLite و فایل‌های UPLOADS_DIR، بررسی هش و وضعیت Offsite؛ بدون جایگزینی مستقیم Production.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} disabled={loading || running} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
            <RefreshCw className="h-3.5 w-3.5" /> تازه‌سازی
          </button>
          <button type="button" onClick={() => void runBackup()} disabled={loading || running} className="min-h-9 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-bold text-white disabled:opacity-50">
            {running ? "در حال تهیه نسخهٔ کامل..." : "اجرای Backup"}
          </button>
        </div>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-6 text-rose-700 dark:text-rose-300"><AlertCircle className="mt-1 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-6 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0" />{notice}</div>}

      {loading ? <div className="py-6 text-center text-xs text-[var(--text-muted)]">در حال دریافت وضعیت...</div> : backup ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-color)] p-3">
              <div className="text-[10px] text-[var(--text-muted)]">زمان‌بند خودکار</div>
              <div className="mt-1 text-xs font-black text-[var(--text-main)]">{backup.enabled ? "فعال" : "غیرفعال"}</div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">{backup.intervalHours} ساعت · نگهداری {backup.retentionDays} روز</div>
            </div>
            <div className="rounded-xl border border-[var(--border-color)] p-3">
              <div className="text-[10px] text-[var(--text-muted)]">آخرین Snapshot</div>
              <div className="mt-1 text-xs font-black text-[var(--text-main)]">{formatTime(backup.latest?.createdAt)}</div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">{formatBytes(backup.latest?.sizeBytes)} · {backup.latest?.integrity || "بدون گزارش"}</div>
            </div>
            <div className="rounded-xl border border-[var(--border-color)] p-3">
              <div className="text-[10px] text-[var(--text-muted)]">وضعیت Offsite</div>
              <div className={`mt-1 text-xs font-black ${offsiteTone}`}>{backup.latest ? offsiteText : "هنوز Snapshot نداریم"}</div>
              {backup.latest?.offsiteError ? <div className="mt-1 text-[10px] text-rose-600">{backup.latest.offsiteError}</div> : null}
            </div>
            <div className="rounded-xl border border-[var(--border-color)] p-3">
              <div className="text-[10px] text-[var(--text-muted)]">سیاست بازیابی</div>
              <div className="mt-1 flex items-center gap-1 text-xs font-black text-[var(--text-main)]"><ShieldCheck className="h-3.5 w-3.5" /> Restore فقط به Staging</div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">دیتابیس Production از پنل overwrite نمی‌شود.</div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] p-3 text-xs text-[var(--text-main)]">
            <span className="font-bold">فایل‌های رسانه در آخرین نسخه:</span> {backup.latest ? `${backup.latest.uploadsFileCount.toLocaleString("fa-IR")} فایل · ${formatBytes(backup.latest.uploadsTotalBytes)} محتوا · ${formatBytes(backup.latest.uploadsArchiveSizeBytes)} آرشیو فشرده` : "هنوز نسخه‌ای ثبت نشده است"}
          </div>

          <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
            <h4 className="text-xs font-black text-[var(--text-main)]">تاریخچهٔ آخرین اجراها</h4>
            {backup.recentHistory.length === 0 ? <p className="text-[10px] text-[var(--text-muted)]">هنوز رویدادی در تاریخچهٔ محلی ثبت نشده است.</p> : (
              <div className="max-h-64 space-y-2 overflow-auto">
                {[...backup.recentHistory].reverse().map((event, index) => (
                  <div key={`${event.at || index}:${event.status || "UNKNOWN"}:${index}`} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-[var(--bg-main)] p-2.5">
                    <div>
                      <div className="text-[11px] font-bold text-[var(--text-main)]">{event.status || "رویداد"} · {event.backupFile || ""}</div>
                      <div className="mt-1 text-[10px] text-[var(--text-muted)]">{formatTime(event.at)} {event.error ? "· " + event.error : ""}</div>
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">{event.offsiteStatus || ""} {event.sizeBytes ? "· " + formatBytes(event.sizeBytes) : ""}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <p className="text-[10px] leading-5 text-[var(--text-muted)]">دیتابیس و UPLOADS_DIR در هر اجرا با یک قفل مشترک Snapshot می‌شوند. فایل‌های پیوست پشتیبانی خارج از UPLOADS_DIR در این مرحله پوشش داده نمی‌شوند؛ برای بازیابی خارج از دیسک، Offsite خصوصی را تنظیم کنید.</p>
        </>
      ) : null}
    </section>
  );
};
