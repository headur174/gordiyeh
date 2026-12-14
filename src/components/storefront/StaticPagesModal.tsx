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
  ChevronDown,
  MapPin,
  Mail,
  Instagram,
  Send,
  MessageSquare,
  Clock,
  AlertCircle,
  Cookie,
  History
} from 'lucide-react';
import { SiteConfig, StaticPage } from '../../utils/cmsStore';
import { BlockRenderer } from '../cms/BlockRenderer';
import { ContentBlock, UnifiedDocument } from '../../types/cms';
import { openCookieConsentModal } from '../../utils/cookieConsent';

interface StaticPagesViewProps {
  isOpen?: boolean;
  onClose: () => void;
  pageSlug: string;
  pages: StaticPage[];
  onSelectPage: (slug: string) => void;
  trustLicenses?: SiteConfig['trustLicenses'];
  siteConfig?: SiteConfig;
}

interface LegalSectionDto {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

interface LegalDocumentVersionDto {
  id: string;
  version: string;
  publishedAt: string;
  changeNote?: string;
}

interface LegalDocumentDto {
  slug: 'terms' | 'privacy' | 'cookies';
  title: string;
  summary: string;
  version: string;
  publishedAt: string;
  ownerReviewFlags?: string[];
  sections: LegalSectionDto[];
  versions?: LegalDocumentVersionDto[];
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
  const [legalDoc, setLegalDoc] = useState<LegalDocumentDto | null>(null);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [, setIsLoading] = useState(false);

  // Interactive contact form state for /page/contact
  const [contactName, setContactName] = useState('');
  const [contactChannel, setContactChannel] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactDept, setContactDept] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactResult, setContactResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);
  const [openAccordionIds, setOpenAccordionIds] = useState<string[]>([]);

  const normalizedSlug = pageSlug;
  const activePage = pages.find(p => p.slug === normalizedSlug) || pages[0];
  const isLicensesPage = activePage?.slug === 'licenses';
  const isContactPage = activePage?.slug === 'contact';
  const isLegalPage =
    activePage?.slug === 'terms' || activePage?.slug === 'privacy' || activePage?.slug === 'cookies';
  const isAccordionPage = activePage?.slug === 'faq' || isLegalPage;

  const resolvedLicenses = trustLicenses || siteConfig?.trustLicenses;
  const phoneDisplay = siteConfig?.contactPhone || '۰۹۹۸۱۰۶۲۱۰';
  const phoneTelHref = 'tel:' + (phoneDisplay.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d+]/g, '') || '0998106210');
  const contactEmail = siteConfig?.contactEmail || 'support@gordiyeh.ir';
  const contactAddress = siteConfig?.contactAddress || 'تهران، بلوار کشاورز، خیابان وصال شیرازی';
  const supportHours = siteConfig?.supportHours || 'شنبه تا چهارشنبه ۹ تا ۱۹، پنج‌شنبه ۹ تا ۱۴';

  useEffect(() => {
    if (!isOpen || !activePage) return;

    setIsLoading(true);
    setShowVersionHistory(false);
    if (isLegalPage) {
      fetch(`/api/v1/legal/documents/${activePage.slug}`)
        .then(res => res.json())
        .then(res => {
          if (res.success && res.document) {
            setLegalDoc(res.document);
          } else {
            setLegalDoc(null);
          }
        })
        .catch(() => setLegalDoc(null))
        .finally(() => setIsLoading(false));
    } else {
      setLegalDoc(null);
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
    }
  }, [isOpen, activePage?.slug, isLegalPage]);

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
      case 'terms':
        return <FileText className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'contact':
        return <Phone className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'privacy':
        return <ShieldCheck className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'cookies':
        return <Cookie className="w-5 h-5 text-[var(--accent-text)]" />;
      case 'licenses':
        return <Award className="w-5 h-5 text-[var(--accent-text)]" />;
      default:
        return <FileText className="w-5 h-5 text-[var(--text-muted)]" />;
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !contactChannel.trim() ||
      !contactDept ||
      !contactSubject.trim() ||
      !contactMessage.trim()
    ) {
      setContactResult({
        ok: false,
        text: 'لطفاً تمام فیلدهای الزامی (شماره تماس یا ایمیل، موضوع پیام، بخش مرتبط و شرح پیام) را تکمیل کنید.',
      });
      return;
    }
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
      setContactChannel('');
      setContactDept('');
    } catch {
      setContactResult({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setContactSubmitting(false);
    }
  };

  interface AccordionSection {
    id: string;
    title: string;
    blocks?: ContentBlock[];
    text?: string;
  }

  const accordionData = React.useMemo<{
    introBlocks: ContentBlock[];
    introText: string;
    sections: AccordionSection[];
  }>(() => {
    if (!isAccordionPage) {
      return { introBlocks: [], introText: '', sections: [] };
    }

    if (isLegalPage && legalDoc && Array.isArray(legalDoc.sections) && legalDoc.sections.length > 0) {
      return {
        introBlocks: [],
        introText: legalDoc.summary || '',
        sections: legalDoc.sections.map((sec) => ({
          id: sec.id,
          title: sec.heading,
          text: [
            ...(Array.isArray(sec.paragraphs) ? sec.paragraphs : []),
            ...(Array.isArray(sec.bullets) ? sec.bullets.map((b) => `• ${b}`) : []),
          ].join('\n\n'),
        })),
      };
    }

    const blocks = remoteDoc?.blocks;
    if (blocks && blocks.length > 0) {
      const introBlocks: ContentBlock[] = [];
      const sections: AccordionSection[] = [];
      let current: AccordionSection | null = null;

      for (const blk of blocks) {
        if (blk.type === 'heading') {
          if (current) sections.push(current);
          current = { id: blk.id, title: blk.text, blocks: [] };
        } else if (current) {
          current.blocks!.push(blk);
        } else {
          introBlocks.push(blk);
        }
      }
      if (current) sections.push(current);
      if (sections.length > 0) {
        return { introBlocks, introText: '', sections };
      }
    }

    const raw = String(activePage?.contentHtml || '').trim();
    const parts = raw.split(/\n(?=[۰-۹0-9]+\.\s)/);
    const introText = parts[0] && !/^[۰-۹0-9]+\.\s/.test(parts[0].trim()) ? parts[0].trim() : '';
    const sectionChunks = introText ? parts.slice(1) : parts;
    const sections: AccordionSection[] = sectionChunks
      .map((chunk, idx) => {
        const lines = chunk.trim().split('\n');
        const heading = (lines[0] || '').trim();
        const body = lines.slice(1).join('\n').trim();
        return {
          id: `${activePage?.slug || 'sec'}_${idx}`,
          title: heading,
          text: body,
        };
      })
      .filter((s) => s.title.length > 0);

    return { introBlocks: [], introText, sections };
  }, [isAccordionPage, isLegalPage, legalDoc, remoteDoc?.blocks, activePage?.contentHtml, activePage?.slug]);

  useEffect(() => {
    if (isAccordionPage && accordionData.sections.length > 0) {
      setOpenAccordionIds([accordionData.sections[0].id]);
    } else {
      setOpenAccordionIds([]);
    }
  }, [activePage?.slug, isAccordionPage, accordionData.sections.length]);

  const toggleAccordionItem = (id: string) => {
    setOpenAccordionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllAccordions = () => {
    const allIds = accordionData.sections.map((s) => s.id);
    if (openAccordionIds.length === allIds.length) {
      setOpenAccordionIds([]);
    } else {
      setOpenAccordionIds(allIds);
    }
  };

  const title = (isLegalPage && legalDoc?.title) || remoteDoc?.title || activePage.title;
  const lastUpdated =
    (isLegalPage && legalDoc?.publishedAt
      ? new Date(legalDoc.publishedAt).toLocaleDateString('fa-IR')
      : undefined) ||
    (remoteDoc?.updatedAt ? new Date(remoteDoc.updatedAt).toLocaleDateString('fa-IR') : activePage.lastUpdated);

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
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>آخرین به‌روزرسانی: {lastUpdated}</span>
                </span>
                {isLegalPage && legalDoc?.version && (
                  <span className="px-2 py-0.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] font-mono">
                    نسخه {legalDoc.version}
                  </span>
                )}
              </div>
            </div>
          </div>

          {isLegalPage && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(activePage.slug === 'cookies' || activePage.slug === 'privacy') && (
                <button
                  type="button"
                  onClick={() => openCookieConsentModal()}
                  className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Cookie className="w-3.5 h-3.5" />
                  <span>تنظیمات کوکی‌ها</span>
                </button>
              )}
              {legalDoc?.versions && legalDoc.versions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowVersionHistory((v) => !v)}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-xs font-bold text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>تاریخچه نسخه‌ها ({legalDoc.versions.length})</span>
                </button>
              )}
            </div>
          )}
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

      {/* Version History Drawer for Legal Pages */}
      {isLegalPage && showVersionHistory && legalDoc?.versions && legalDoc.versions.length > 0 && (
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2 text-xs">
          <div className="font-bold text-[var(--text-main)]">سابقه انتشار این سند حقوقی:</div>
          <div className="space-y-1.5">
            {legalDoc.versions.map((ver) => (
              <div
                key={ver.id}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]/60"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[var(--accent-text)]">v{ver.version}</span>
                  <span className="text-[var(--text-secondary)]">{ver.changeNote || 'نسخه منتشرشده'}</span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {new Date(ver.publishedAt).toLocaleDateString('fa-IR')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Owner Review Flags Note */}
      {isLegalPage && legalDoc?.ownerReviewFlags && legalDoc.ownerReviewFlags.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-xs">
          <div className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
            <span>توضیحات عملیاتی و نکات تحت بررسی مالک گُردیه</span>
          </div>
          <ul className="space-y-1 text-[var(--text-secondary)] pr-4 list-disc">
            {legalDoc.ownerReviewFlags.map((flag, i) => (
              <li key={i}>{flag}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Page Summary Callout */}
      {((isLegalPage && legalDoc?.summary) || activePage.summary) && (
        <div className="p-4 bg-[var(--accent-soft)] border border-[var(--border-active)] rounded-2xl text-xs sm:text-[13px] text-[var(--accent-text)] font-semibold leading-relaxed">
          {(isLegalPage && legalDoc?.summary) || activePage.summary}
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
                  <div className="text-xs font-bold text-[var(--text-main)]">نشانی گُردیه</div>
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
                  <label className="font-bold text-[var(--text-main)] block">
                    شماره تماس یا ایمیل جهت پاسخ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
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
                  <label className="font-bold text-[var(--text-main)] block">
                    موضوع پیام <span className="text-rose-500">*</span>
                  </label>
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
                  <label className="font-bold text-[var(--text-main)] block">
                    بخش مرتبط <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={contactDept}
                    onChange={(e) => setContactDept(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)]"
                  >
                    <option value="" disabled>بخش مرتبط را انتخاب کنید...</option>
                    <option value="orders">پیگیری سفارش و ارسال</option>
                    <option value="returns">تست و تعویض کالا</option>
                    <option value="presale">مشاوره و سؤال پیش از خرید</option>
                    <option value="general">ارتباط عمومی / پیشنهاد</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[var(--text-main)] block">
                  شرح پیام <span className="text-rose-500">*</span>
                </label>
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

      {/* Full Page Content Body: Dedicated Intro + Accordion for /page/faq & /page/privacy */}
      {isAccordionPage && accordionData.sections.length > 0 ? (
        <section className="space-y-5">
          {/* Intro Card */}
          {(accordionData.introBlocks.length > 0 || accordionData.introText) && (
            <div className="bg-[var(--bg-surface)] p-5 sm:p-6 rounded-3xl border border-[var(--border-color)] border-r-4 border-r-[var(--accent-primary)] shadow-sm space-y-2">
              <div className="text-xs font-bold text-[var(--accent-text)]">مقدمه</div>
              {accordionData.introBlocks.length > 0 ? (
                <div className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.9]">
                  <BlockRenderer blocks={accordionData.introBlocks} />
                </div>
              ) : (
                <p className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.9] whitespace-pre-line">
                  {accordionData.introText}
                </p>
              )}
            </div>
          )}

          {/* Accordion List */}
          <div className="bg-[var(--bg-surface)] p-4 sm:p-6 rounded-3xl border border-[var(--border-color)] shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
              <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                {activePage.slug === 'privacy'
                  ? 'بخش‌های سیاست حریم خصوصی'
                  : activePage.slug === 'terms'
                  ? 'بندهای شرایط استفاده و قوانین خرید'
                  : activePage.slug === 'cookies'
                  ? 'بخش‌های سیاست کوکی‌ها و حافظه مرورگر'
                  : 'پرسش‌ها و مقررات خرید'}{' '}
                ({accordionData.sections.length} مورد)
              </h2>
              <button
                type="button"
                onClick={toggleAllAccordions}
                className="text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                {openAccordionIds.length === accordionData.sections.length ? 'بستن همه' : 'باز کردن همه'}
              </button>
            </div>

            <div className="space-y-2.5">
              {accordionData.sections.map((section) => {
                const isExpanded = openAccordionIds.includes(section.id);
                const panelId = `static-acc-panel-${section.id}`;
                return (
                  <div
                    key={section.id}
                    className={`rounded-2xl border transition-colors ${
                      isExpanded
                        ? 'border-[var(--border-active)] bg-[var(--bg-card)]/40'
                        : 'border-[var(--border-color)] bg-[var(--bg-main)]/40 hover:border-[var(--border-active)]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      onClick={() => toggleAccordionItem(section.id)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right cursor-pointer"
                    >
                      <span className="text-xs sm:text-sm font-bold text-[var(--text-main)] leading-relaxed">
                        {section.title}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--accent-text)] shrink-0 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isExpanded && (
                      <div
                        id={panelId}
                        className="px-4 pb-4 pt-1 border-t border-[var(--border-color)]/60 text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.9]"
                      >
                        {section.blocks && section.blocks.length > 0 ? (
                          <BlockRenderer blocks={section.blocks} />
                        ) : (
                          <div className="whitespace-pre-line">{section.text}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <div className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.9] space-y-4 bg-[var(--bg-surface)] p-5 sm:p-7 rounded-3xl border border-[var(--border-color)] shadow-sm">
          {remoteDoc?.blocks && remoteDoc.blocks.length > 0 ? (
            <BlockRenderer blocks={remoteDoc.blocks} />
          ) : (
            <div className="whitespace-pre-line">
              {activePage.contentHtml}
            </div>
          )}
        </div>
      )}
    </article>
  );
};

export const StaticPagesModal = StaticPageView;
