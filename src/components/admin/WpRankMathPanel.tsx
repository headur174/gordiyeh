import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Search,
  Globe,
  Plus,
  Trash2,
  ExternalLink,
  Save,
  SlidersHorizontal,
  ArrowRight,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { CanonicalProduct } from '../../types';
import { UnifiedDocument, derivePlainTextFromBlocks } from '../../types/cms';
import { useAccessibleTabs } from '../../hooks/useAccessibleTabs';

interface RankMathRedirectRule {
  id: string;
  source: string;
  target: string;
  statusCode: 301 | 302 | 307;
  enabled: boolean;
  hits: number;
}

interface RankMathConfig {
  modules: {
    sitemap: boolean;
    productSchema: boolean;
    articleSchema: boolean;
    redirections: boolean;
    imageSeo: boolean;
    instantIndexing: boolean;
    breadcrumbs: boolean;
    monitor404: boolean;
  };
  titlesMeta: {
    separator: string;
    siteTitle: string;
    homepageSeoTitle: string;
    homepageMetaDescription: string;
    defaultNoindexArchives: boolean;
    addTrailingSlash: boolean;
    autoAltFromTitle: boolean;
  };
  redirects: RankMathRedirectRule[];
}

interface WpRankMathPanelProps {
  products: CanonicalProduct[];
  onNavigateTab?: (tabId: string) => void;
}

const RANK_MATH_MODULES: Array<{
  key: keyof RankMathConfig['modules'];
  title: string;
  desc: string;
}> = [
  { key: 'sitemap', title: 'نقشه سایت (Sitemap XML)', desc: 'تولید خودکار /sitemap.xml برای محصولات، نوشته‌ها و برگه‌ها' },
  { key: 'productSchema', title: 'اسکیمای محصول ووکامرس (Product Schema)', desc: 'ارسال خودکار قیمت، موجودی، SKU و امتیاز به گوگل' },
  { key: 'articleSchema', title: 'اسکیمای مقاله و پرسش‌وپاسخ (Article & FAQ)', desc: 'ساخت داده‌های ساختاریافته JSON-LD برای نوشته‌های بلاگ' },
  { key: 'redirections', title: 'مدیریت تغییرمسیرهای ۳۰۱ (Redirections)', desc: 'هدایت خودکار پیوندهای قدیمی بدون افت رتبه و خطای ۴۰۴' },
  { key: 'imageSeo', title: 'سئو خودکار تصاویر (Image Alt)', desc: 'تکمیل خودکار صفت Alt تصاویر فاقد متن جایگزین از عنوان کالا' },
  { key: 'instantIndexing', title: 'نمایه‌سازی سریع (Instant Indexing)', desc: 'بروزرسانی سریع تاریخ اصلاح محتوا در نقشه سایت پس از ذخیره' },
  { key: 'breadcrumbs', title: 'مسیر راهنمای گوگل (Breadcrumbs)', desc: 'ساخت اسکیمای BreadcrumbList برای نمایش تمیز در نتایج جستجو' },
  { key: 'monitor404', title: 'پایشگر صفحات یافت‌نشده (404 Monitor)', desc: 'ثبت و بررسی پیوندهای شکسته برای اتصال سریع به تغییرمسیر ۳۰۱' },
];

export function scoreRankMathProduct(p: CanonicalProduct) {
  let score = 0;
  const issues: string[] = [];
  const passed: string[] = [];

  const titleStr = (p.seoTitle || p.title || '').trim();
  if (titleStr.length >= 25 && titleStr.length <= 65) {
    score += 25;
    passed.push('طول عنوان سئو استاندارد است');
  } else {
    issues.push('عنوان سئو را بین ۲۵ تا ۶۵ کاراکتر تنظیم کنید');
  }

  const descStr = (p.seoDescription || p.description || '').trim();
  if (descStr.length >= 100 && descStr.length <= 165) {
    score += 25;
    passed.push('توضیحات متا کامل و در بازه ۱۰۰ تا ۱۶۵ کاراکتر است');
  } else if (descStr.length > 0) {
    score += 12;
    issues.push('طول توضیحات متا بهتر است بین ۱۰۰ تا ۱۶۵ کاراکتر باشد');
  } else {
    issues.push('توضیحات متا (Meta Description) ثبت نشده است');
  }

  if (p.slug && /^[a-z0-9-]+$/i.test(p.slug)) {
    score += 15;
    passed.push('نشانی پیوند یکتا (Slug) انگلیسی و خواناست');
  } else {
    issues.push('پیوند یکتا (Slug) انگلیسی ثبت نشده است');
  }

  if (p.image) {
    score += 15;
    passed.push('تصویر شاخص برای نمایش در گوگل و شبکه‌های اجتماعی موجود است');
  } else {
    issues.push('تصویر شاخص محصول مشخص نیست');
  }

  if (p.notSuitableFor && p.keyFeatures && p.keyFeatures.length > 0) {
    score += 20;
    passed.push('محتوای غنی (ویژگی‌ها و محدودیت کاربرد) تکمیل شده است');
  } else {
    score += 10;
    issues.push('تکمیل بخش ویژگی‌ها و «برای چه کسی نیست» ارزش محتوای سئو را بالا می‌برد');
  }

  return { score: Math.min(100, score), issues, passed };
}

export function scoreRankMathDocument(doc: UnifiedDocument) {
  let score = 0;
  const issues: string[] = [];
  const titleStr = (doc.seoTitle || doc.title || '').trim();
  const descStr = (doc.seoDescription || derivePlainTextFromBlocks(doc.blocks).slice(0, 155)).trim();
  const words = derivePlainTextFromBlocks(doc.blocks).split(/\s+/).filter(Boolean).length;
  const hasH2 = doc.blocks.some((b) => b.type === 'heading');
  const images = doc.blocks.filter((b) => b.type === 'image');
  const allImagesHaveAlt = images.every((img) => img.type === 'image' && img.alt.trim().length > 0);

  if (titleStr.length >= 25 && titleStr.length <= 65) score += 20;
  else issues.push('عنوان سئو خارج از بازه ۲۵ تا ۶۵ کاراکتر');

  if (descStr.length >= 100 && descStr.length <= 165) score += 20;
  else issues.push('توضیحات متا نیازمند بهینه‌سازی به ۱۰۰–۱۶۵ کاراکتر');

  if (doc.slug && doc.slug.length >= 3) score += 15;
  else issues.push('نشانی پیوند یکتا (Slug) کوتاه است');

  if (words >= 150) score += 20;
  else if (words >= 60) {
    score += 10;
    issues.push(`تعداد کلمات (${words}) کمتر از ۱۵۰ کلمه توصیه‌شده است`);
  } else {
    issues.push(`محتوا بسیار کوتاه است (${words} کلمه)`);
  }

  if (hasH2) score += 15;
  else issues.push('تیتر بخش (H2/H3) در متن وجود ندارد');

  if (doc.coverImage && allImagesHaveAlt) score += 10;
  else issues.push('تصویر شاخص یا متن جایگزین (Alt) تصویر را تکمیل کنید');

  return { score: Math.min(100, score), words, issues };
}

export const WpRankMathPanel: React.FC<WpRankMathPanelProps> = ({
  products,
  onNavigateTab,
}) => {
  const [subTab, setSubTab] = useState<'modules' | 'analyzer' | 'titles' | 'redirects'>('modules');
  const rankMathTabIds = ['modules', 'analyzer', 'titles', 'redirects'] as const;
  const accessibleTabs = useAccessibleTabs<(typeof rankMathTabIds)[number]>(rankMathTabIds, subTab, setSubTab, 'rank-math-tabs');
  const [config, setConfig] = useState<RankMathConfig | null>(null);
  const [docs, setDocs] = useState<UnifiedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [serpPreviewDevice, setSerpPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // New redirect form state
  const [newSource, setNewSource] = useState('');
  const [newTarget, setNewTarget] = useState('');
  const [newCode, setNewCode] = useState<301 | 302 | 307>(301);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rmRes, docRes] = await Promise.all([
        fetch('/api/admin/rank-math'),
        fetch('/api/admin/documents').catch(() => null),
      ]);
      const rmData = await rmRes.json().catch(() => ({}));
      if (rmRes.ok && rmData.config) {
        setConfig(rmData.config);
      }
      if (docRes && docRes.ok) {
        const docData = await docRes.json().catch(() => ({}));
        setDocs(Array.isArray(docData.documents) ? docData.documents : Array.isArray(docData.data) ? docData.data : []);
      }
    } catch {
      setNotice({ ok: false, text: 'خطا در بارگذاری تنظیمات رنک مث.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveConfig = async (nextConfig: RankMathConfig, successText = 'تنظیمات رنک مث ذخیره شد.') => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/rank-math', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextConfig),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'ذخیره تنظیمات سئو انجام نشد.' });
        return;
      }
      if (data.config) setConfig(data.config);
      setNotice({ ok: true, text: successText });
    } catch {
      setNotice({ ok: false, text: 'خطا در ارتباط با سرور سئو.' });
    } finally {
      setSaving(false);
    }
  };

  const productAudits = useMemo(
    () =>
      products.map((p) => ({
        product: p,
        audit: scoreRankMathProduct(p),
      })),
    [products]
  );

  const docAudits = useMemo(
    () =>
      docs.map((d) => ({
        doc: d,
        audit: scoreRankMathDocument(d),
      })),
    [docs]
  );

  const avgScore = useMemo(() => {
    const scores = [
      ...productAudits.map((x) => x.audit.score),
      ...docAudits.map((x) => x.audit.score),
    ];
    if (scores.length === 0) return 0;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }, [productAudits, docAudits]);

  const handleAddRedirect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !newSource.trim() || !newTarget.trim()) return;
    const rule: RankMathRedirectRule = {
      id: `rm_${Date.now()}`,
      source: newSource.trim().startsWith('/') ? newSource.trim() : `/${newSource.trim()}`,
      target:
        newTarget.trim().startsWith('/') || newTarget.trim().startsWith('https://')
          ? newTarget.trim()
          : `/${newTarget.trim()}`,
      statusCode: newCode,
      enabled: true,
      hits: 0,
    };
    const next: RankMathConfig = {
      ...config,
      redirects: [rule, ...config.redirects],
    };
    setNewSource('');
    setNewTarget('');
    void saveConfig(next, 'قانون تغییرمسیر ۳۰۱ اضافه شد.');
  };

  return (
    <div className="space-y-4 text-right font-sans">
      {/* Rank Math Header */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
              رنک مث سئو (Rank Math SEO Suite)
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              ماژول‌های سئو، امتیازدهی زنده محصولات و مقالات، نقشه سایت XML، اسکیما و تغییرمسیرهای ۳۰۱
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] tabular-nums">
            امتیاز میانگین کل سایت:{' '}
            <strong
              className={
                avgScore >= 80
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : avgScore >= 55
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-rose-700 dark:text-rose-400'
              }
            >
              {avgScore} / ۱۰۰
            </strong>
          </div>
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--accent-text)] inline-flex items-center gap-1"
          >
            <span>Sitemap XML</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Rank Math Navigation Tabs */}
      <div role="tablist" aria-label="بخش‌های تنظیمات رنک مث" aria-orientation="horizontal" dir="rtl" className="flex flex-wrap items-center gap-1 border-b border-[var(--border-color)] text-xs">
        {[
          { id: 'modules' as const, label: 'ماژول‌های رنک مث', icon: SlidersHorizontal },
          { id: 'analyzer' as const, label: 'تحلیلگر سئوی سایت', icon: Search },
          { id: 'titles' as const, label: 'عناوین و متای عمومی', icon: Globe },
          { id: 'redirects' as const, label: `تغییرمسیرهای ۳۰۱ (${config?.redirects.length || 0})`, icon: ArrowRight },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              {...accessibleTabs.getTabProps(t.id)}
              className={`px-4 py-2.5 flex items-center gap-1.5 border-b-2 cursor-pointer whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] ${
                active
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)] font-bold bg-[var(--bg-surface)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            notice.ok
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-400'
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div {...accessibleTabs.getPanelProps(subTab)}>
      {loading || !config ? (
        <div className="p-8 text-center text-xs text-[var(--text-muted)]">
          در حال بارگذاری ماژول‌های رنک مث...
        </div>
      ) : (
        <>
          {/* TAB 1: MODULES */}
          {subTab === 'modules' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {RANK_MATH_MODULES.map((mod) => {
                const enabled = Boolean(config.modules[mod.key]);
                return (
                  <div
                    key={mod.key}
                    className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-[var(--text-main)]">{mod.title}</div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{mod.desc}</p>
                    </div>
                    <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between">
                      <span
                        className={`text-[11px] font-bold ${
                          enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {enabled ? 'فعال' : 'غیرفعال'}
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void saveConfig(
                            {
                              ...config,
                              modules: { ...config.modules, [mod.key]: !enabled },
                            },
                            `ماژول «${mod.title}» ${!enabled ? 'فعال' : 'غیرفعال'} شد.`
                          )
                        }
                        className={`px-3 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          enabled
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                        }`}
                      >
                        {enabled ? 'روشن' : 'خاموش'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 2: LIVE SITEWIDE SEO ANALYZER */}
          {subTab === 'analyzer' && (
            <div className="space-y-5 text-xs">
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
                <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between">
                  <span className="font-bold text-[var(--text-main)]">
                    ممیزی سئوی محصولات ووکامرس ({productAudits.length} کالا)
                  </span>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('catalog')}
                      className="text-[var(--accent-text)] font-bold hover:underline cursor-pointer"
                    >
                      رفتن به محصولات
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-right">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                        <th className="py-2.5 px-4">محصول</th>
                        <th className="py-2.5 px-4 w-28 text-center">امتیاز رنک مث</th>
                        <th className="py-2.5 px-4">نکات قابل بهبود</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {productAudits.map(({ product, audit }) => (
                        <tr key={product.id} className="hover:bg-[var(--bg-main)]">
                          <td className="py-3 px-4 font-bold text-[var(--text-main)]">
                            <div>{product.title}</div>
                            <div className="text-[10px] font-mono text-[var(--text-muted)]" dir="ltr">
                              /product/{product.slug || product.id}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-bold tabular-nums">
                            <span
                              className={
                                audit.score >= 80
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : audit.score >= 55
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }
                            >
                              {audit.score}/100
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[var(--text-secondary)]">
                            {audit.issues.length === 0 ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                تمام شاخص‌های سئو کامل است
                              </span>
                            ) : (
                              audit.issues.join(' · ')
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
                <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between">
                  <span className="font-bold text-[var(--text-main)]">
                    ممیزی سئوی نوشته‌ها و برگه‌های CMS ({docAudits.length} سند)
                  </span>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('cms_posts')}
                      className="text-[var(--accent-text)] font-bold hover:underline cursor-pointer"
                    >
                      باز کردن نوشته‌ها
                    </button>
                  )}
                </div>
                {docAudits.length === 0 ? (
                  <div className="p-6 text-center text-[var(--text-muted)]">
                    هنوز سند منتشرشده یا پیش‌نویسی در CMS دریافت نشد.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-right">
                      <thead>
                        <tr className="border-b border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                          <th className="py-2.5 px-4">عنوان</th>
                          <th className="py-2.5 px-4 w-28 text-center">امتیاز رنک مث</th>
                          <th className="py-2.5 px-4 w-24 text-center">کلمات</th>
                          <th className="py-2.5 px-4">نکات قابل بهبود</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-color)]">
                        {docAudits.map(({ doc, audit }) => (
                          <tr key={doc.id} className="hover:bg-[var(--bg-main)]">
                            <td className="py-3 px-4 font-bold text-[var(--text-main)]">
                              <div>{doc.title}</div>
                              <div className="text-[10px] font-mono text-[var(--text-muted)]" dir="ltr">
                                /{doc.kind === 'article' ? 'blog' : 'page'}/{doc.slug}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center font-mono font-bold tabular-nums">
                              <span
                                className={
                                  audit.score >= 80
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : audit.score >= 55
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-rose-700 dark:text-rose-400'
                                }
                              >
                                {audit.score}/100
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center font-mono tabular-nums text-[var(--text-muted)]">
                              {audit.words}
                            </td>
                            <td className="py-3 px-4 text-[var(--text-secondary)]">
                              {audit.issues.length === 0 ? (
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  تأیید کامل رنک مث
                                </span>
                              ) : (
                                audit.issues.join(' · ')
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: TITLES & META */}
          {subTab === 'titles' && (
            <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
                <div className="font-bold text-sm text-[var(--text-main)]">پیش‌نمایش صفحه اصلی در گوگل (SERP)</div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSerpPreviewDevice('desktop')}
                    className={`px-2.5 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                      serpPreviewDevice === 'desktop'
                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                        : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    <Monitor className="w-3 h-3" />
                    <span>دسکتاپ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSerpPreviewDevice('mobile')}
                    className={`px-2.5 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                      serpPreviewDevice === 'mobile'
                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                        : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    <Smartphone className="w-3 h-3" />
                    <span>موبایل</span>
                  </button>
                </div>
              </div>

              <div
                className={`p-3.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1 ${
                  serpPreviewDevice === 'mobile' ? 'max-w-sm' : 'w-full'
                }`}
              >
                <div className="text-[11px] font-mono text-[var(--text-muted)]" dir="ltr">
                  https://gordiyeh.ir/
                </div>
                <div className="text-sm font-bold text-sky-700 dark:text-sky-400 truncate">
                  {config.titlesMeta.homepageSeoTitle}
                </div>
                <div className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                  {config.titlesMeta.homepageMetaDescription}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[var(--text-muted)] mb-1">جداکننده عنوان (Separator)</label>
                  <div className="flex items-center gap-1.5">
                    {['|', '-', '·', '/'].map((sep) => (
                      <button
                        key={sep}
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            titlesMeta: { ...config.titlesMeta, separator: sep },
                          })
                        }
                        className={`w-9 h-9 rounded font-mono font-bold cursor-pointer ${
                          config.titlesMeta.separator === sep
                            ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                            : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                        }`}
                      >
                        {sep}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-muted)] mb-1">عنوان کوتاه سایت (%sitename%)</label>
                  <input
                    type="text"
                    value={config.titlesMeta.siteTitle}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        titlesMeta: { ...config.titlesMeta, siteTitle: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[var(--text-muted)] mb-1">عنوان سئوی صفحه اصلی</label>
                <input
                  type="text"
                  value={config.titlesMeta.homepageSeoTitle}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      titlesMeta: { ...config.titlesMeta, homepageSeoTitle: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-medium text-[var(--text-muted)] mb-1">توضیحات متای صفحه اصلی</label>
                <textarea
                  rows={2}
                  value={config.titlesMeta.homepageMetaDescription}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      titlesMeta: { ...config.titlesMeta, homepageMetaDescription: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.titlesMeta.defaultNoindexArchives}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        titlesMeta: { ...config.titlesMeta, defaultNoindexArchives: e.target.checked },
                      })
                    }
                  />
                  <span>Noindex خودکار صفحات نتایج جستجو و بایگانی خالی</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.titlesMeta.autoAltFromTitle}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        titlesMeta: { ...config.titlesMeta, autoAltFromTitle: e.target.checked },
                      })
                    }
                  />
                  <span>تولید خودکار Alt برای تصاویر فاقد توضیح از عنوان صفحه</span>
                </label>
              </div>

              <div className="flex justify-end pt-2 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveConfig(config, 'تنظیمات عناوین و متای رنک مث ذخیره شد.')}
                  className="px-4 py-2 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات متا'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: REDIRECTIONS */}
          {subTab === 'redirects' && (
            <div className="space-y-4 text-xs">
              <form
                onSubmit={handleAddRedirect}
                className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-4">
                  <label className="block font-medium text-[var(--text-muted)] mb-1">آدرس مبدأ (Source URL) *</label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={newSource}
                    onChange={(e) => setNewSource(e.target.value)}
                    placeholder="/old-product-slug"
                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-medium text-[var(--text-muted)] mb-1">آدرس مقصد (Target URL) *</label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={newTarget}
                    onChange={(e) => setNewTarget(e.target.value)}
                    placeholder="/product/new-slug"
                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[var(--text-muted)] mb-1">نوع ریدایرکت</label>
                  <select
                    value={newCode}
                    onChange={(e) => setNewCode(Number(e.target.value) as 301 | 302 | 307)}
                    className="w-full px-2.5 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                  >
                    <option value={301}>301 دائمی</option>
                    <option value={302}>302 موقت</option>
                    <option value={307}>307 موقت</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full px-3 py-2 rounded bg-[var(--accent-primary)] text-[#F7F3EA] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>افزودن</span>
                  </button>
                </div>
              </form>

              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
                <table className="w-full text-right">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                      <th className="py-2.5 px-4">از نشانی</th>
                      <th className="py-2.5 px-4">به نشانی</th>
                      <th className="py-2.5 px-4 w-24 text-center">کد</th>
                      <th className="py-2.5 px-4 w-28 text-center">وضعیت</th>
                      <th className="py-2.5 px-4 w-20 text-center">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {config.redirects.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">
                          هنوز تغییرمسیری تعریف نشده است.
                        </td>
                      </tr>
                    ) : (
                      config.redirects.map((rule) => (
                        <tr key={rule.id} className="hover:bg-[var(--bg-main)]">
                          <td className="py-2.5 px-4 font-mono text-[var(--text-main)]" dir="ltr">
                            {rule.source}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[var(--accent-text)]" dir="ltr">
                            {rule.target}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono tabular-nums">{rule.statusCode}</td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                void saveConfig({
                                  ...config,
                                  redirects: config.redirects.map((r) =>
                                    r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                                  ),
                                })
                              }
                              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                                rule.enabled
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                              }`}
                            >
                              {rule.enabled ? 'فعال' : 'متوقف'}
                            </button>
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                void saveConfig({
                                  ...config,
                                  redirects: config.redirects.filter((r) => r.id !== rule.id),
                                })
                              }
                              className="p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
      </div>
    </div>
  );
};
