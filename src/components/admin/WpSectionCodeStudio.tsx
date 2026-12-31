import React, { useState, useEffect } from 'react';
import {
  Code2,
  Plus,
  Trash2,
  Copy,
  Check,
  Sparkles,
  LayoutTemplate,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  FileCode2,
} from 'lucide-react';
import { A11yBlindIcon } from '../storefront/A11yBlindIcon';
import { useAccessibleTabs } from '../../hooks/useAccessibleTabs';
import {
  CustomStorefrontSection,
  SiteConfig,
  loadSiteConfig,
  saveSiteConfig,
} from '../../utils/cmsStore';

interface CodeStudioRequestRecord {
  id: string;
  targetArea: string;
  actionType: 'ADD' | 'REMOVE' | 'MODIFY';
  prompt: string;
  summaryFa: string;
  affectedFiles: string[];
  implementationSteps: string[];
  codeSnippet: string;
  liveSectionProposal?: {
    title: string;
    subtitle: string;
    kind: 'callout' | 'cards' | 'checklist';
    ctaLabel?: string;
    ctaUrl?: string;
    items: Array<{ title: string; text: string }>;
  } | null;
  status: 'OPEN' | 'APPLIED';
  source: string;
  createdAt: string;
}

const TARGET_AREAS = [
  { id: 'storefront', label: 'ویترین فروشگاه (صفحه اصلی و دسته‌ها)' },
  { id: 'product', label: 'صفحه محصول و کارت کالا' },
  { id: 'checkout', label: 'سبد خرید و تسویه‌حساب' },
  { id: 'campaigns', label: 'شبیه‌ساز کمپین و تخفیف‌ها' },
  { id: 'suppliers', label: 'تأمین‌کنندگان و موجودی' },
  { id: 'cms', label: 'مدیریت محتوا (نوشته‌ها و برگه‌ها)' },
  { id: 'admin', label: 'ساختار کلی پنل مدیریت' },
];

export const WpSectionCodeStudio: React.FC = () => {
  const [studioTab, setStudioTab] = useState<'code_ai' | 'live_sections'>('code_ai');
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(() => loadSiteConfig());

  // AI Code & Change Studio state
  const [targetArea, setTargetArea] = useState<string>('storefront');
  const [actionType, setActionType] = useState<'ADD' | 'REMOVE' | 'MODIFY'>('ADD');
  const [prompt, setPrompt] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(false);
  const [requests, setRequests] = useState<CodeStudioRequestRecord[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Live Storefront Section manual form
  const [newSecTitle, setNewSecTitle] = useState('');
  const [newSecSubtitle, setNewSecSubtitle] = useState('');
  const [newSecKind, setNewSecKind] = useState<'callout' | 'cards' | 'checklist'>('cards');
  const [newSecCtaLabel, setNewSecCtaLabel] = useState('مشاهده محصولات');
  const [newSecCtaUrl, setNewSecCtaUrl] = useState('/catalog');
  const [newSecItems, setNewSecItems] = useState<Array<{ title: string; text: string }>>([
    { title: 'نکته اول', text: 'توضیح شفاف برای خریدار' },
    { title: 'نکته دوم', text: 'شرایط تست یا مزیت کلیدی' },
  ]);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  useEffect(() => {
    fetch('/api/admin/code-studio/requests')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.requests)) {
          setRequests(data.requests);
          if (data.requests[0]) setActiveRequestId(data.requests[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const persistCustomSections = (nextSections: CustomStorefrontSection[]) => {
    const updated: SiteConfig = {
      ...loadSiteConfig(),
      customSections: nextSections,
    };
    saveSiteConfig(updated);
    setSiteConfig(updated);
  };

  const customSections = siteConfig.customSections || [];
  const studioTabIds = ['code_ai', 'live_sections'] as const;
  const accessibleTabs = useAccessibleTabs<(typeof studioTabIds)[number]>(studioTabIds, studioTab, setStudioTab, 'code-studio-tabs');

  const handleGenerateCodeAndSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 5 || generating) return;
    setGenerating(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/code-studio/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetArea, actionType, prompt: prompt.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice('error', data.error || 'ساخت طرح و کد با خطا مواجه شد.');
        return;
      }
      if (Array.isArray(data.requests)) {
        setRequests(data.requests);
      }
      if (data.request?.id) {
        setActiveRequestId(data.request.id);
      }
      setPrompt('');
      showNotice('success', 'طرح فنی و کد آماده تولید و در صف تغییرات ذخیره شد.');
    } catch {
      showNotice('error', 'خطا در ارتباط با سرور.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      showNotice('error', 'کپی خودکار انجام نشد؛ متن را دستی کپی کنید.');
    }
  };

  const handlePublishProposalToStorefront = (proposal: NonNullable<CodeStudioRequestRecord['liveSectionProposal']>) => {
    const section: CustomStorefrontSection = {
      id: `sec_${Date.now()}`,
      title: proposal.title,
      subtitle: proposal.subtitle,
      kind: proposal.kind,
      ctaLabel: proposal.ctaLabel,
      ctaUrl: proposal.ctaUrl || '/catalog',
      items: proposal.items,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    persistCustomSections([section, ...customSections]);
    showNotice('success', `بخش «${section.title}» با موفقیت به‌صورت زنده روی ویترین فروشگاه منتشر شد.`);
    setStudioTab('live_sections');
  };

  const handleAddManualSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSecTitle.trim()) return;
    const cleanItems = newSecItems.filter((i) => i.title.trim() || i.text.trim());
    const section: CustomStorefrontSection = {
      id: `sec_${Date.now()}`,
      title: newSecTitle.trim(),
      subtitle: newSecSubtitle.trim(),
      kind: newSecKind,
      ctaLabel: newSecCtaLabel.trim() || undefined,
      ctaUrl: newSecCtaUrl.trim() || '/catalog',
      items: cleanItems,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    persistCustomSections([section, ...customSections]);
    setNewSecTitle('');
    setNewSecSubtitle('');
    showNotice('success', `بخش «${section.title}» به صفحه اصلی ویترین اضافه شد.`);
  };

  const handleToggleSection = (id: string) => {
    persistCustomSections(
      customSections.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    );
  };

  const handleMoveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= customSections.length) return;
    const next = [...customSections];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    persistCustomSections(next);
  };

  const handleDeleteSection = (id: string) => {
    persistCustomSections(customSections.filter((s) => s.id !== id));
    showNotice('success', 'بخش از ویترین حذف شد.');
  };

  const handleDeleteRequest = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/code-studio/requests/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        setRequests(data.requests || []);
        if (activeRequestId === id) {
          setActiveRequestId(data.requests?.[0]?.id || null);
        }
      }
    } catch {
      // ignore
    }
  };

  const activeRequest = requests.find((r) => r.id === activeRequestId) || requests[0] || null;

  return (
    <div className="space-y-5 text-right font-sans">
      {/* Classic WordPress Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-main)]">بخش‌ساز زنده و کدساز هوشمند</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            توضیح دهید چه بخشی باید اضافه، کم یا اصلاح شود تا یا زنده روی ویترین ساخته شود یا کد آماده و طرح مهندسی دریافت کنید.
          </p>
        </div>

        <div role="tablist" aria-label="بخش‌های کدساز و ویترین" aria-orientation="horizontal" dir="rtl" className="inline-flex rounded border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 text-xs shrink-0">
          <button
            type="button"
            {...accessibleTabs.getTabProps('code_ai')}
            className={`px-3 py-1.5 rounded font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              studioTab === 'code_ai'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>کدساز و درخواست تغییر</span>
          </button>
          <button
            type="button"
            {...accessibleTabs.getTabProps('live_sections')}
            className={`px-3 py-1.5 rounded font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              studioTab === 'live_sections'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>بخش‌های زنده ویترین ({customSections.length})</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded border text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-500/45 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div {...accessibleTabs.getPanelProps(studioTab)}>
      {studioTab === 'code_ai' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Request Form + Saved Requests List (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleGenerateCodeAndSpec}
              className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden"
            >
              <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <h2 className="text-xs font-bold text-[var(--text-main)]">
                  ثبت نیاز جدید (اضافه / کم‌کردن / تغییر بخش)
                </h2>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    کدام بخش سایت؟
                  </label>
                  <select
                    aria-label="کدام بخش سایت؟"
                    value={targetArea}
                    onChange={(e) => setTargetArea(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                  >
                    {TARGET_AREAS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    نوع تغییر
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'ADD' as const, label: 'افزودن بخش' },
                      { id: 'MODIFY' as const, label: 'تغییر / تکمیل' },
                      { id: 'REMOVE' as const, label: 'حذف / کم‌کردن' },
                    ].map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setActionType(act.id)}
                        className={`py-2 px-2 rounded border text-[11px] font-semibold cursor-pointer transition-colors ${
                          actionType === act.id
                            ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-text)]'
                            : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    توضیح کامل (چه چیزی اضافه یا حذف بشه و چطور کار کنه؟)
                  </label>
                  <textarea
                    rows={5}
                    required
                    aria-label="شرح دقیق تغییر موردنیاز در بخش سایت"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="مثال: توی صفحه اصلی زیر بنر قهرمان، یک بخش مقایسه سریع ۳ گجت پرفروش با جدول ساده و توضیح صوتی برای نابینایان اضافه بشه..."
                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] leading-relaxed"
                  />
                </div>

                <button
                  type="submit"
                  disabled={generating || prompt.trim().length < 5}
                  className="w-full py-2.5 px-4 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Code2 className="w-4 h-4 shrink-0" />
                  <span>{generating ? 'در حال طراحی و تولید کد...' : 'تولید طرح فنی، کد و بخش آماده'}</span>
                </button>
              </div>
            </form>

            {/* Saved Requests List */}
            <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
                <h2 className="text-xs font-bold text-[var(--text-main)]">
                  درخواست‌ها و کدهای تولیدشده ({requests.length})
                </h2>
              </div>

              {requests.length === 0 ? (
                <div className="p-5 text-center text-xs text-[var(--text-muted)]">
                  هنوز درخواستی ثبت نشده است. نیاز خود را در فرم بالا بنویسید.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-color)] max-h-80 overflow-y-auto">
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className={`p-3 flex items-start justify-between gap-2 transition-colors ${
                        activeRequest?.id === req.id
                          ? 'bg-[var(--accent-soft)]'
                          : 'hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={activeRequest?.id === req.id}
                        aria-label={`انتخاب درخواست ${req.actionType === 'ADD' ? 'افزودن' : req.actionType === 'REMOVE' ? 'حذف' : 'اصلاح'} برای ${req.targetArea}`}
                        onClick={() => setActiveRequestId(req.id)}
                        className="min-w-0 flex-1 space-y-1 text-right rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
                      >
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="font-bold text-[var(--accent-text)]">
                            {req.actionType === 'ADD'
                              ? 'افزودن'
                              : req.actionType === 'REMOVE'
                              ? 'حذف'
                              : 'اصلاح'}
                          </span>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono text-[var(--text-muted)]">{req.targetArea}</span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--text-main)] line-clamp-2">
                          {req.prompt}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteRequest(req.id);
                        }}
                        className="p-1 text-[var(--text-muted)] hover:text-rose-600 cursor-pointer shrink-0"
                        title="حذف درخواست"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Output Inspector (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {activeRequest ? (
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-main)]">
                    <FileCode2 className="w-4 h-4 text-[var(--accent-text)]" />
                    <span>خروجی فنی و کد پیشنهادی</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeRequest.liveSectionProposal && (
                      <button
                        type="button"
                        onClick={() =>
                          handlePublishProposalToStorefront(activeRequest.liveSectionProposal!)
                        }
                        className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        + انتشار زنده روی ویترین
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(`code_${activeRequest.id}`, activeRequest.codeSnippet)
                      }
                      className="px-3 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === `code_${activeRequest.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === `code_${activeRequest.id}` ? 'کپی شد' : 'کپی کد'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-4 text-xs">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">خلاصه پیاده‌سازی</div>
                    <p className="text-[var(--text-main)] leading-relaxed">{activeRequest.summaryFa}</p>
                  </div>

                  {activeRequest.affectedFiles.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-[var(--text-muted)]">فایل‌های مرتبط</div>
                      <div className="flex flex-wrap gap-1.5" dir="ltr">
                        {activeRequest.affectedFiles.map((file) => (
                          <code
                            key={file}
                            className="px-2 py-0.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-main)]"
                          >
                            {file}
                          </code>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeRequest.implementationSteps.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-[var(--text-muted)]">مراحل اجرا</div>
                      <ol className="list-decimal list-inside space-y-1 text-[var(--text-secondary)]">
                        {activeRequest.implementationSteps.map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        کد آماده React / TypeScript
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        {activeRequest.source}
                      </span>
                    </div>
                    <pre
                      dir="ltr"
                      className="p-3.5 rounded bg-[#0F1713] text-[#E5EFE9] border border-[var(--border-color)] text-[11px] font-mono overflow-x-auto max-h-80 leading-relaxed text-left"
                    >
                      {activeRequest.codeSnippet}
                    </pre>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-6 space-y-3 text-xs text-[var(--text-muted)]">
                <div className="font-bold text-[var(--text-main)]">راهنمای کار با کدساز و بخش‌ساز</div>
                <p className="leading-relaxed">
                  در پنل سمت راست توضیح بدهید چه بخشی در سایت یا پنل باید اضافه، حذف یا اصلاح شود.
                  برای بخش‌های ویترین فروشگاه می‌توانید همان لحظه با یک کلیک بخش را زنده منتشر کنید؛ و برای تغییرات عمیق‌تر کد آماده و مسیر فایل‌ها تحویل شما می‌شود.
                </p>
              </div>
            )}

            {/* Blind-Friendly & Screen Reader Status Box */}
            <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 flex items-start gap-3 text-xs">
              <A11yBlindIcon className="w-5 h-5 text-[var(--accent-text)] shrink-0 mt-0.5" strokeWidth={1.85} />
              <div className="space-y-1">
                <div className="font-bold text-[var(--text-main)]">
                  وضعیت دسترس‌پذیری ویژه نابینایان و کم‌بینایان در ویترین (فعال)
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  ویترین فروشگاه اکنون به پیوند «پرش به محتوای اصلی»، گزارشگر صوتی زنده (aria-live) برای سبد خرید و جستجو، دکمه خواندن صوتی صفحه به فارسی، حالت کنتراست بالا و فونت درشت برای کم‌بینایان مجهز است.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: LIVE STOREFRONT SECTIONS MANAGER */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleAddManualSection}
            className="lg:col-span-5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--accent-text)]" />
              <h2 className="text-xs font-bold text-[var(--text-main)]">افزودن بخش زنده جدید به ویترین</h2>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  عنوان بخش
                </label>
                <input
                  type="text"
                  required
                  aria-label="عنوان بخش زنده جدید"
                   value={newSecTitle}
                  onChange={(e) => setNewSecTitle(e.target.value)}
                  placeholder="مثلاً: چرا گُردیه قبل از خرید محدودیت‌ها را هم می‌نویسد؟"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  زیرتیتر / توضیح کوتاه
                </label>
                <textarea
                  rows={2}
                  aria-label="زیرعنوان یا توضیح کوتاه بخش زنده جدید"
                   value={newSecSubtitle}
                  onChange={(e) => setNewSecSubtitle(e.target.value)}
                  placeholder="توضیحی که زیر عنوان نمایش داده می‌شود..."
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  قالب نمایش
                </label>
                <select
                  aria-label="قالب نمایش بخش زنده جدید"
                   value={newSecKind}
                  onChange={(e) => setNewSecKind(e.target.value as 'callout' | 'cards' | 'checklist')}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                >
                  <option value="cards">کارت‌های چندستونه (Cards)</option>
                  <option value="checklist">فهرست تیک‌دار (Checklist)</option>
                  <option value="callout">کادر اطلاع‌رسانی / فراخوان (Callout)</option>
                </select>
              </div>

              <div className="space-y-2 pt-1 border-t border-[var(--border-color)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">آیتم‌های بخش</span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewSecItems([...newSecItems, { title: 'عنوان آیتم', text: 'متن توضیح' }])
                    }
                    className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    + افزودن آیتم
                  </button>
                </div>
                {newSecItems.map((it, idx) => (
                  <div key={idx} className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`عنوان آیتم ${idx + 1} در بخش جدید`}
                         value={it.title}
                        onChange={(e) =>
                          setNewSecItems(
                            newSecItems.map((row, rIdx) =>
                              rIdx === idx ? { ...row, title: e.target.value } : row
                            )
                          )
                        }
                        placeholder="تیتر آیتم"
                        className="flex-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)]"
                      />
                      {newSecItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewSecItems(newSecItems.filter((_, rIdx) => rIdx !== idx))
                          }
                          className="text-rose-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      aria-label={`متن آیتم ${idx + 1} در بخش جدید`}
                       value={it.text}
                      onChange={(e) =>
                        setNewSecItems(
                          newSecItems.map((row, rIdx) =>
                            rIdx === idx ? { ...row, text: e.target.value } : row
                          )
                        )
                      }
                      placeholder="متن توضیح آیتم"
                      className="w-full px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)]"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">متن دکمه</label>
                  <input
                    type="text"
                    aria-label="متن دکمه فراخوان بخش جدید"
                     value={newSecCtaLabel}
                    onChange={(e) => setNewSecCtaLabel(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">مسیر لینک</label>
                  <input
                    type="text"
                    dir="ltr"
                    aria-label="مسیر لینک دکمه فراخوان بخش جدید"
                     value={newSecCtaUrl}
                    onChange={(e) => setNewSecCtaUrl(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] text-left"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold cursor-pointer"
              >
                + انتشار فوری در صفحه اصلی ویترین
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
              <h2 className="text-xs font-bold text-[var(--text-main)]">
                بخش‌های سفارشی منتشرشده در ویترین ({customSections.length})
              </h2>
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
              >
                مشاهده در ویترین
              </a>
            </div>

            {customSections.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)] space-y-1.5">
                <p>هنوز بخش سفارشی مستقلی اضافه نشده است.</p>
                <p>از فرم سمت راست یا خروجی کدساز برای ساخت بخش‌های جدید استفاده کنید.</p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {customSections.map((sec, idx) => (
                  <div key={sec.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-[var(--text-main)]">{sec.title}</span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          ({sec.enabled ? 'نمایش در سایت' : 'مخفی'})
                        </span>
                      </div>
                      {sec.subtitle && (
                        <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                          {sec.subtitle}
                        </p>
                      )}
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        قالب: {sec.kind} · {sec.items.length} آیتم
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveSection(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-30 cursor-pointer"
                        title="انتقال به بالا"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSection(idx, 1)}
                        disabled={idx === customSections.length - 1}
                        className="p-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-30 cursor-pointer"
                        title="انتقال به پایین"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSection(sec.id)}
                        className="p-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                        title={sec.enabled ? 'مخفی‌سازی' : 'نمایش'}
                      >
                        {sec.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSection(sec.id)}
                        className="p-1.5 rounded border border-[var(--border-color)] text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        title="حذف بخش"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
