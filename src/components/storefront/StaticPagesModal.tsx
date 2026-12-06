import React, { useState, useEffect } from 'react';
import {
  FileText,
  ShieldCheck,
  HelpCircle,
  Phone,
  Info,
  Award,
  ExternalLink,
  CheckCircle2,
  Lock,
  ChevronLeft,
  MapPin,
  Mail,
  Instagram,
  Send,
  MessageSquare,
  Clock,
  AlertCircle
} from 'lucide-react';
import { SiteConfig, StaticPage } from '../../utils/cmsStore';
import { BlockRenderer } from '../cms/BlockRenderer';
import { UnifiedDocument } from '../../types/cms';

interface StaticPagesViewProps {
  isOpen?: boolean;
  onClose: () => void;
  pageSlug: string;
  pages: StaticPage[];
  onSelectPage: (slug: string) => void;
  trustLicenses?: SiteConfig['trustLicenses'];
  siteConfig?: SiteConfig;
}

export const StaticPageView: React.FC<StaticPagesViewProps> = ({
  isOpen = true,
  onClose,
  pageSlug,
  pages,
  onSelectPage,
  trustLicenses,
  siteConfig
}) => {
  const [remoteDoc, setRemoteDoc] = useState<UnifiedDocument | null>(null);
  const [, setIsLoading] = useState(false);

  // Interactive contact form state for /page/contact
  const [contactName, setContactName] = useState('');
  const [contactChannel, setContactChannel] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactDept, setContactDept] = useState('general');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactResult, setContactResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);

  const normalizedSlug = pageSlug === 'terms' ? 'faq' : pageSlug;
  const activePage = pages.find(p => p.slug === normalizedSlug) || pages[0];
  const isLicensesPage = activePage?.slug === 'licenses';
  const isContactPage = activePage?.slug === 'contact';

  const resolvedLicenses = trustLicenses || siteConfig?.trustLicenses;
  const phoneDisplay = siteConfig?.contactPhone || '۰۹۹۸۱۰۶۲۱۰';
  const phoneTelHref = 'tel:' + (phoneDisplay.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d+]/g, '') || '0998106210');
  const contactEmail = siteConfig?.contactEmail || 'support@gordiyeh.ir';
  const contactAddress = siteConfig?.contactAddress || 'تهران، بلوار کشاورز، خیابان وصال شیرازی';
  const supportHours = siteConfig?.supportHours || 'شنبه تا چهارشنبه ۹ تا ۱۹، پنج‌شنبه ۹ تا ۱۴';

  useEffect(() => {
    if (!isOpen || !activePage) return;

    setIsLoading(true);
    fetch(`/api/documents/${activePage.slug}`)
      .then(res => res.json())
      .then(res => {
        if (res.success && res.data) {
          setRemoteDoc(res.data);
        } else {
          setRemoteDoc(null);
        }
      })
      .catch(() => setRemoteDoc(null))
      .finally(() => setIsLoading(false));
  }, [isOpen, activePage?.slug]);

  // Synchronize <meta name="robots" content="noindex, nofollow" /> in client DOM when viewing licenses page
  useEffect(() => {
    if (!isOpen || !activePage) return;

    const shouldNoindexNofollow = Boolean(activePage.noindex && activePage.nofollow) || activePage.slug === 'licenses';
    if (!shouldNoindexNofollow) return;

    const head = document.head;
    const existingMeta = head.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const previousContent = existingMeta?.getAttribute('content') ?? null;

    let createdMeta: HTMLMetaElement | null = null;
    if (existingMeta) {
      existingMeta.setAttribute('content', 'noindex, nofollow');
    } else {
      createdMeta = document.createElement('meta');
      createdMeta.setAttribute('name', 'robots');
      createdMeta.setAttribute('content', 'noindex, nofollow');
      head.appendChild(createdMeta);
    }

    return () => {
      if (createdMeta && createdMeta.parentNode) {
        createdMeta.parentNode.removeChild(createdMeta);
      } else if (existingMeta) {
        if (previousContent !== null) {
          existingMeta.setAttribute('content', previousContent);
        } else {
          existingMeta.removeAttribute('content');
        }
      }
    };
  }, [isOpen, activePage?.slug, activePage?.noindex, activePage?.nofollow]);

  if (!isOpen || !activePage) return null;

  const getPageIcon = (slug: string) => {
    switch (slug) {
      case 'about-us':
        return <Info className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'faq':
        return <HelpCircle className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'contact':
        return <Phone className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'privacy':
        return <ShieldCheck className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'licenses':
        return <Award className="w-5 h-5 text-[var(--accent-text)]" />;
      default:
        return <FileText className="w-5 h-5 text-[var(--text-muted)]" />;
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactSubject.trim() || !contactMessage.trim()) return;
    setContactSubmitting(true);
    setContactResult(null);
    try {
      const res = await fetch('/api/v1/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          contact: contactChannel.trim(),
          subject: contactSubject.trim(),
          department: contactDept,
          message: contactMessage.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setContactResult({ ok: false, text: json?.error || 'خطا در ارسال پیام. لطفاً دوباره تلاش کنید.' });
        return;
      }
      setContactResult({
        ok: true,
        text: json?.message || 'پیام شما با موفقیت ثبت شد و همکاران ما پیگیری می‌کنند.',
      });
      setContactSubject('');
      setContactMessage('');
    } catch {
      setContactResult({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setContactSubmitting(false);
    }
  };

  const title = remoteDoc?.title || activePage.title;
  const lastUpdated = remoteDoc?.updatedAt
    ? new Date(remoteDoc.updatedAt).toLocaleDateString('fa-IR')
    : activePage.lastUpdated;

  const enamadUrl = resolvedLicenses?.enamadUrl?.trim() || '';
  const enamadCode = resolvedLicenses?.enamadCode?.trim() || '';
  const zarinpalUrl = resolvedLicenses?.zarinpalUrl?.trim() || '';
  const samandehiUrl = resolvedLicenses?.samandehiUrl?.trim() || '';
  const unionTitle = resolvedLicenses?.unionTitle?.trim() || '';
  const unionUrl = resolvedLicenses?.unionUrl?.trim() || '';

  return (
    <article className="space-y-6 pb-8 text-right font-sans text-[var(--text-main)]">
      {/* Breadcrumb & Back to Storefront */}
      <nav className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)] pb-3 border-b border-[var(--border-color)]" aria-label="Breadcrumb">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="hover:text-[var(--text-main)] transition-colors cursor-pointer"
          >
            فروشگاه گُردیه
          </button>
          <span>/</span>
          <span className="text-[var(--text-main)] font-semibold">{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-[var(--accent-text)] hover:underline flex items-center gap-1 font-bold cursor-pointer"
        >
          <span>برگشت به صفحه اصلی فروشگاه</span>
          <ChevronLeft className="w-4 h-4" />
        </button>
      </nav>

      {/* Dedicated Full-Page Hero Header */}
      <header className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-5 sm:p-7 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)] flex items-center justify-center shrink-0">
              {getPageIcon(activePage.slug)}
            </div>
            <div className="min-w-0 space-y-1">
              <h1 className="text-lg sm:text-2xl font-bold text-[var(--text-main)] leading-[1.4]">
                {title}
              </h1>
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Clock className="w-3.5 h-3.5" />
                <span>آخرین به‌روزرسانی: {lastUpdated}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs between dedicated storefront pages */}
        <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--border-color)] overflow-x-auto scrollbar-none">
          {pages.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPage(p.slug)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                p.slug === activePage.slug
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)]'
              }`}
            >
              {p.title.split('|')[0].trim()}
            </button>
          ))}
        </div>
      </header>

      {/* Page Summary Callout */}
      {activePage.summary && (
        <div className="p-4 bg-[var(--accent-soft)] border border-[var(--border-active)] rounded-2xl text-xs sm:text-[13px] text-[var(--accent-text)] font-semibold leading-relaxed">
          {activePage.summary}
        </div>
      )}

      {/* Dedicated Trust Seals & Licenses Showcase (/page/licenses) */}
      {isLicensesPage && (
        <section
          aria-label="نمادهای اعتماد و مجوزهای رسمی گُردیه"
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          {/* 1. eNamad Slot */}
          <div
            id="gordiyeh-enamad-slot"
            className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <div className="w-14 h-16 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col items-center justify-center shrink-0 p-1.5">
                <Award className="w-7 h-7 text-[var(--accent-text)]" />
                <span className="text-[9px] font-bold text-[var(--text-muted)] mt-1">eNamad</span>
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                  نماد اعتماد الکترونیکی (اینماد)
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                  مرکز توسعه تجارت الکترونیکی وزارت صمت — محل درج نشان و لینک استعلام رسمی فروشگاه.
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-color)]/70 flex items-center justify-between gap-2">
              {enamadUrl ? (
                <a
                  href={enamadUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  referrerPolicy="origin"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold transition-colors"
                >
                  <span>استعلام رسمی اینماد</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--badge-bg)] text-[var(--accent-text)] text-[10px] font-semibold">
                  <Lock className="w-3 h-3" />
                  <span>جایگاه آماده‌ی درج کد اینماد</span>
                </span>
              )}
              {enamadCode && (
                <span className="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[120px]">
                  کد: {enamadCode}
                </span>
              )}
            </div>
          </div>

          {/* 2. ZarinPal Slot */}
          <div
            id="gordiyeh-zarinpal-slot"
            className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <div className="w-14 h-16 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col items-center justify-center shrink-0 p-1.5">
                <ShieldCheck className="w-7 h-7 text-amber-500" />
                <span className="text-[9px] font-bold text-[var(--text-muted)] mt-1">ZarinPal</span>
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                  نشان اعتماد درگاه زرین‌پال
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                  پرداخت‌یار رسمی بانک مرکزی — محل درج گواهی تایید پذیرنده و تراست‌پنل زرین‌پال.
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-color)]/70 flex items-center justify-between gap-2">
              {zarinpalUrl ? (
                <a
                  href={zarinpalUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold transition-colors"
                >
                  <span>مشاهده گواهی زرین‌پال</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--badge-bg)] text-[var(--accent-text)] text-[10px] font-semibold">
                  <Lock className="w-3 h-3" />
                  <span>جایگاه آماده‌ی درج نشان زرین‌پال</span>
                </span>
              )}
            </div>
          </div>

          {/* 3. Samandehi & Union Slot */}
          <div
            id="gordiyeh-samandehi-slot"
            className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <div className="w-14 h-16 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col items-center justify-center shrink-0 p-1.5">
                <ShieldCheck className="w-7 h-7 text-[var(--accent-text)]" />
                <span className="text-[9px] font-bold text-[var(--text-muted)] mt-1">ساماندهی</span>
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                  {unionTitle || 'نشان ملی ثبت (ساماندهی) و اتحادیه'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                  ثبت رسانه‌های دیجیتال و پروانه‌های صنفی کسب‌وکارهای اینترنتی برای بررسی اصالت فروشگاه.
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-color)]/70 flex flex-wrap items-center justify-between gap-2">
              {samandehiUrl || unionUrl ? (
                <a
                  href={samandehiUrl || unionUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold transition-colors"
                >
                  <span>استعلام مجوز رسمی</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--badge-bg)] text-[var(--accent-text)] text-[10px] font-semibold">
                  <Lock className="w-3 h-3" />
                  <span>جایگاه آماده‌ی درج کد شامد / مجوز</span>
                </span>
              )}
            </div>
          </div>

          {/* 4. Active Shaparak & Shetab Infrastructure */}
          <div className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-colors flex flex-col justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="w-11 h-16 rounded-xl bg-white border border-[var(--border-color)] p-1 flex items-center justify-center overflow-hidden">
                  <img
                    src="/assets/payments/shaparak.svg"
                    alt="درگاه شاپرک"
                    className="h-full w-auto object-contain"
                  />
                </div>
                <div className="w-11 h-16 rounded-xl bg-white border border-[var(--border-color)] p-1 flex items-center justify-center overflow-hidden">
                  <img
                    src="/assets/payments/shetab.svg"
                    alt="شبکه شتاب"
                    className="h-full w-auto object-contain"
                  />
                </div>
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                  پرداخت ایمن شاپرک و شتاب
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                  تسویه آنلاین در بستر شاپرک با رمزنگاری کامل TLS و پشتیبانی مستقیم شتاب.
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-color)]/70 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-[var(--accent-text)] text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" />
                <span>زیرساخت فعال</span>
              </span>
              <a
                href="https://shaparak.ir"
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-text)] hover:underline font-medium"
              >
                <span>پرتال شاپرک</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Dedicated Contact Actions + Interactive Form (/page/contact) */}
      {isContactPage && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Contact Channels (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
              <h2 className="text-sm font-bold text-[var(--text-main)] pb-2 border-b border-[var(--border-color)]">
                راه‌های ارتباط مستقیم با گُردیه
              </h2>

              <a
                href={phoneTelHref}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)]">
                      تماس تلفنی پشتیبانی
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{supportHours}</div>
                  </div>
                </div>
                <span className="font-mono font-bold text-sm text-[var(--accent-text)] tabular-nums" dir="ltr">
                  {phoneDisplay}
                </span>
              </a>

              <a
                href={`mailto:${contactEmail}`}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)]">
                      ارسال ایمیل به پشتیبانی
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">پاسخ‌گویی در ساعات کاری</div>
                  </div>
                </div>
                <span className="font-mono font-bold text-xs text-[var(--text-main)]" dir="ltr">
                  {contactEmail}
                </span>
              </a>

              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[var(--text-main)]">نشانی دفتر گُردیه</div>
                  <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                    {contactAddress}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-main)]">شبکه‌های اجتماعی</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10px] font-bold">
                    به‌زودی (Coming Soon)
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="https://instagram.com/gordiyeh_gadgets"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setSocialNotice('صفحه رسمی اینستاگرام گُردیه به‌زودی راه‌اندازی می‌شود.')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-xs font-semibold text-[var(--text-main)] transition-colors"
                  >
                    <Instagram className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>اینستاگرام (به‌زودی)</span>
                  </a>
                  <a
                    href="https://t.me/gordiyeh_gadgets"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setSocialNotice('کانال و پشتیبانی تلگرام گُردیه به‌زودی راه‌اندازی می‌شود.')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-xs font-semibold text-[var(--text-main)] transition-colors"
                  >
                    <Send className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>تلگرام و ایتا (به‌زودی)</span>
                  </a>
                </div>
                {socialNotice && (
                  <p className="text-[11px] text-[var(--accent-text)] font-medium">{socialNotice}</p>
                )}
              </div>
            </div>
          </div>

          {/* Wired Contact Form (7 cols) */}
          <div className="lg:col-span-7 p-5 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
            <div className="flex items-center gap-2 pb-2 border-b border-[var(--border-color)]">
              <MessageSquare className="w-4 h-4 text-[var(--accent-text)]" />
              <h2 className="text-sm font-bold text-[var(--text-main)]">ارسال مستقیم پیام به پشتیبانی</h2>
            </div>

            {contactResult && (
              <div
                className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                  contactResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-300'
                }`}
              >
                {contactResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{contactResult.text}</span>
              </div>
            )}

            <form onSubmit={handleContactSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">نام و نام خانوادگی (اختیاری)</label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="نام و نام خانوادگی شما"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">شماره تماس یا ایمیل جهت پاسخ</label>
                  <input
                    type="text"
                    dir="auto"
                    value={contactChannel}
                    onChange={(e) => setContactChannel(e.target.value)}
                    placeholder="09123456789 یا name@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">موضوع پیام</label>
                  <input
                    type="text"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="موضوع پیام شما..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">بخش مرتبط</label>
                  <select
                    value={contactDept}
                    onChange={(e) => setContactDept(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)]"
                  >
                    <option value="orders">پیگیری سفارش و ارسال</option>
                    <option value="returns">تست و تعویض کالا</option>
                    <option value="presale">مشاوره و سؤال پیش از خرید</option>
                    <option value="general">ارتباط عمومی / پیشنهاد</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[var(--text-main)] block">شرح پیام</label>
                <textarea
                  required
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="پیام یا پرسش خود را بنویسید..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)] resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={contactSubmitting}
                className="px-6 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold text-xs shadow-sm transition-colors cursor-pointer"
              >
                {contactSubmitting ? 'در حال ارسال...' : 'ارسال پیام به پشتیبانی'}
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Full Page Content Body */}
      <div className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.9] space-y-4 bg-[var(--bg-surface)] p-5 sm:p-7 rounded-3xl border border-[var(--border-color)] shadow-sm">
        {remoteDoc?.blocks && remoteDoc.blocks.length > 0 ? (
          <BlockRenderer blocks={remoteDoc.blocks} />
        ) : (
          <div className="whitespace-pre-line">
            {activePage.contentHtml}
          </div>
        )}
      </div>
    </article>
  );
};

export const StaticPagesModal = StaticPageView;
