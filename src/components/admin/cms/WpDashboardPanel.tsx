import React, { useState, useEffect } from 'react';
import {
  FileText,
  Files,
  PenLine,
  Package,
  Database,
  ExternalLink,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { UnifiedDocument, DocumentKind, derivePlainTextFromBlocks } from '../../../types/cms';
import { CanonicalProduct } from '../../../types';

interface WpDashboardPanelProps {
  documents: UnifiedDocument[];
  products: CanonicalProduct[];
  onOpenDocument: (doc: UnifiedDocument) => void;
  onCreateNew: (kind: DocumentKind) => void;
  onCreateQuickDraft: (title: string, bodyText: string) => Promise<boolean>;
  onNavigateSection: (section: 'posts' | 'pages' | 'media' | 'appearance' | 'tools') => void;
}

interface DbHealthState {
  checked: boolean;
  connected: boolean;
  driver: string;
  latencyMs?: number;
}

export const WpDashboardPanel: React.FC<WpDashboardPanelProps> = ({
  documents,
  products,
  onOpenDocument,
  onCreateNew,
  onCreateQuickDraft,
  onNavigateSection,
}) => {
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickNotice, setQuickNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [dbHealth, setDbHealth] = useState<DbHealthState>({
    checked: false,
    connected: false,
    driver: 'unknown',
  });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/db-health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setDbHealth({
            checked: true,
            connected: Boolean(data.connected ?? data.persistent),
            driver: data.driver || (data.connected ? 'postgresql' : 'in-memory'),
            latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDbHealth({ checked: true, connected: false, driver: 'unavailable' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const articles = documents.filter((d) => d.kind === 'article');
  const pages = documents.filter((d) => d.kind === 'page');
  const drafts = documents.filter((d) => d.status === 'DRAFT');
  const published = documents.filter((d) => d.status === 'PUBLISHED');

  const recentDocs = [...documents]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 6);

  const handleQuickDraftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || quickSaving) return;
    setQuickSaving(true);
    setQuickNotice(null);
    const ok = await onCreateQuickDraft(quickTitle.trim(), quickBody.trim());
    setQuickSaving(false);
    if (ok) {
      setQuickTitle('');
      setQuickBody('');
      setQuickNotice({ ok: true, text: 'پیش‌نویس سریع در بخش نوشته‌ها ذخیره شد.' });
    } else {
      setQuickNotice({ ok: false, text: 'ذخیره پیش‌نویس انجام نشد؛ عنوان یا دسترسی را بررسی کنید.' });
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };

  return (
    <div className="space-y-5 text-right font-sans">
      {/* Screen Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-main)]">پیشخوان مدیریت محتوا</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            مرور سریع نوشته‌ها، برگه‌ها، پیش‌نویس‌ها و دسترسی مستقیم به ابزارهای ویرایش
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateNew('article')}
            className="px-3.5 py-2 min-h-[38px] rounded-md bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>افزودن نوشته</span>
          </button>
          <button
            type="button"
            onClick={() => onCreateNew('page')}
            className="px-3.5 py-2 min-h-[38px] rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>افزودن برگه</span>
          </button>
        </div>
      </div>

      {/* At-a-Glance Summary Strip (Single Elevation) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateSection('posts')}
          className="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-right transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>نوشته‌های وبلاگ</span>
            <FileText className="w-4 h-4 text-[var(--accent-text)]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-main)] tabular-nums">
            {articles.length.toLocaleString('fa-IR')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
            {articles.filter((d) => d.status === 'PUBLISHED').length.toLocaleString('fa-IR')} منتشرشده
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection('pages')}
          className="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-right transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>برگه‌های ثابت</span>
            <Files className="w-4 h-4 text-[var(--accent-text)]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-main)] tabular-nums">
            {pages.length.toLocaleString('fa-IR')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
            {pages.filter((d) => d.status === 'PUBLISHED').length.toLocaleString('fa-IR')} فعال در سایت
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection('posts')}
          className="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-right transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>پیش‌نویس‌های آماده بازبینی</span>
            <PenLine className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-main)] tabular-nums">
            {drafts.length.toLocaleString('fa-IR')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
            از مجموع {documents.length.toLocaleString('fa-IR')} سند
          </div>
        </button>

        <div className="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-right">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>کالاهای قابل اتصال در متن</span>
            <Package className="w-4 h-4 text-[var(--accent-text)]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-main)] tabular-nums">
            {products.length.toLocaleString('fa-IR')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
            درج مستقیم کارت محصول در نوشته‌ها
          </div>
        </div>
      </div>

      {/* WordPress 2-Column Metabox Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Right Column (7 cols): Activity & At a Glance */}
        <div className="lg:col-span-7 space-y-5">
          {/* Metabox: Recent Activity */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
              <h3 className="text-xs font-bold text-[var(--text-main)]">فعالیت‌های اخیر</h3>
              <button
                type="button"
                onClick={() => onNavigateSection('posts')}
                className="text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                مشاهده همه نوشته‌ها
              </button>
            </div>

            {recentDocs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)] space-y-2">
                <p>هنوز هیچ نوشته یا برگه‌ای ثبت نشده است.</p>
                <button
                  type="button"
                  onClick={() => onCreateNew('article')}
                  className="px-3.5 py-2 rounded-md bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-semibold cursor-pointer"
                >
                  نوشتن اولین مقاله
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {recentDocs.map((doc) => {
                  const words = derivePlainTextFromBlocks(doc.blocks).split(/\s+/).filter(Boolean).length;
                  return (
                    <div
                      key={doc.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-card-hover)]/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc)}
                          className="text-xs font-bold text-[var(--text-main)] hover:text-[var(--accent-text)] truncate block text-right cursor-pointer"
                        >
                          {doc.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                          <span>{doc.kind === 'article' ? 'نوشته' : 'برگه'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{words.toLocaleString('fa-IR')} کلمه</span>
                          <span aria-hidden="true">·</span>
                          <span>نسخه {doc.version}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDate(doc.updatedAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            doc.status === 'PUBLISHED'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {doc.status === 'PUBLISHED' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{doc.status === 'PUBLISHED' ? 'منتشرشده' : 'پیش‌نویس'}</span>
                        </span>

                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc)}
                          className="px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-medium text-[var(--text-main)] cursor-pointer whitespace-nowrap"
                        >
                          ویرایش
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Metabox: Site Content Health & Shortcuts */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
              <h3 className="text-xs font-bold text-[var(--text-main)]">وضعیت مخزن محتوا و میانبرها</h3>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2 text-[var(--text-main)]">
                  <Database className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span>ذخیره‌سازی سندهای CMS:</span>
                </div>
                <span
                  className={`font-medium tabular-nums ${
                    !dbHealth.checked
                      ? 'text-[var(--text-muted)]'
                      : dbHealth.connected
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {!dbHealth.checked
                    ? 'در حال بررسی...'
                    : dbHealth.connected
                    ? `متصل به PostgreSQL (${dbHealth.latencyMs ?? 0}ms)`
                    : 'حافظه موقت (برای ذخیره دائمی DATABASE_URL لازم است)'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigateSection('media')}
                  className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs text-[var(--text-main)] cursor-pointer"
                >
                  کتابخانه رسانه و آپلود WebP
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('appearance')}
                  className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs text-[var(--text-main)] cursor-pointer"
                >
                  سفارشی‌سازی اسلایدرها و ویترین
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('tools')}
                  className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs text-[var(--text-main)] cursor-pointer"
                >
                  ابزارهای نگارش و دستورالعمل گُردیه
                </button>
                <a
                  href="/sitemap.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs text-[var(--accent-text)] inline-flex items-center gap-1"
                >
                  <span>نقشه سایت (Sitemap)</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Left Column (5 cols): Classic WordPress Quick Draft Box */}
        <div className="lg:col-span-5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--text-main)]">پیش‌نویس سریع</h3>
            <span className="text-[11px] text-[var(--text-muted)]">ایده یادداشت فوری</span>
          </div>

          <form onSubmit={handleQuickDraftSubmit} className="p-4 space-y-3 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                عنوان نوشته *
              </label>
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="مثلاً: راهنمای نگهداری باتری گجت‌های همراه"
                className="w-full px-3 py-2 rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                چه چیزی در ذهن دارید؟
              </label>
              <textarea
                rows={4}
                value={quickBody}
                onChange={(e) => setQuickBody(e.target.value)}
                placeholder="چکیده یا نکته‌های اصلی مقاله را یادداشت کنید تا بعداً در ویرایشگر گوتنبرگ کاملش کنید..."
                className="w-full px-3 py-2 rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)] leading-relaxed focus:outline-none focus:border-[var(--border-active)]"
              />
            </div>

            {quickNotice && (
              <div
                className={`p-2.5 rounded text-[11px] border ${
                  quickNotice.ok
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300'
                }`}
              >
                {quickNotice.text}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="submit"
                disabled={!quickTitle.trim() || quickSaving}
                className="px-4 py-2 min-h-[38px] rounded-md bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {quickSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>ذخیره پیش‌نویس</span>
              </button>
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {published.length.toLocaleString('fa-IR')} منتشرشده کل سایت
              </span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
