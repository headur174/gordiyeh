import React, { useState } from 'react';
import { 
  HelpCircle, 
  Search, 
  PackageCheck, 
  RotateCcw, 
  CreditCard, 
  Truck, 
  ShieldCheck, 
  PhoneCall, 
  MessageSquare, 
  ChevronLeft, 
  ChevronDown,
  CheckCircle2, 
  Clock, 
  Sparkles,
  BookOpen,
  Award,
  Lightbulb,
  Copy,
  Check
} from 'lucide-react';
import { BEHZAD_ECOM_FAQ_PLAYBOOK, BEHZAD_ECOM_PRINCIPLES } from '../../../data/negotiationPlaybook';
import { getCustomerAuthHeaders } from '../../../utils/supportChatStore';
import { SiteConfig, INITIAL_SITE_CONFIG, pickSiteText } from '../../../utils/cmsStore';
import { SiteTextBlocksRenderer } from '../SiteTextBlocksRenderer';

interface HelpCenterPageProps {
  onBackToHome: () => void;
  siteConfig?: SiteConfig;
}

export const HelpCenterPage: React.FC<HelpCenterPageProps> = ({ onBackToHome, siteConfig }) => {
  const hc = siteConfig?.helpCenterTexts;
  const defHc = INITIAL_SITE_CONFIG.helpCenterTexts!;
  const breadcrumbHome = pickSiteText(hc?.breadcrumbHome, defHc.breadcrumbHome);
  const breadcrumbCurrent = pickSiteText(hc?.breadcrumbCurrent, defHc.breadcrumbCurrent);
  const backToStoreLabel = pickSiteText(hc?.backToStoreLabel, defHc.backToStoreLabel);
  const eyebrow = pickSiteText(hc?.eyebrow, defHc.eyebrow);
  const heroTitle = pickSiteText(hc?.heroTitle, defHc.heroTitle);
  const heroSubtitle = pickSiteText(hc?.heroSubtitle, defHc.heroSubtitle);
  const trackingPlaceholder = pickSiteText(hc?.trackingPlaceholder, defHc.trackingPlaceholder);
  const trackingButton = pickSiteText(hc?.trackingButton, defHc.trackingButton);
  const faqSectionTitle = pickSiteText(hc?.faqSectionTitle, defHc.faqSectionTitle);
  const contactTitle = pickSiteText(hc?.contactTitle, defHc.contactTitle);
  const contactDescription = pickSiteText(
    hc?.contactDescription,
    siteConfig?.supportHours || defHc.contactDescription
  );
  const ticketSectionTitle = pickSiteText(hc?.ticketSectionTitle, defHc.ticketSectionTitle);
  const ticketSubmitLabel = pickSiteText(hc?.ticketSubmitLabel, defHc.ticketSubmitLabel);

  const displayPhone = pickSiteText(siteConfig?.supportPhone ?? siteConfig?.contactPhone, INITIAL_SITE_CONFIG.contactPhone);
  const displayEmail = pickSiteText(siteConfig?.supportEmail ?? siteConfig?.contactEmail, INITIAL_SITE_CONFIG.contactEmail);
  const displayAddress = pickSiteText(siteConfig?.contactAddress, INITIAL_SITE_CONFIG.contactAddress);
  const socialHandles = [
    siteConfig?.instagramHandle?.trim() ? `اینستاگرام: ${siteConfig.instagramHandle}` : '',
    siteConfig?.telegramHandle?.trim() ? `تلگرام: ${siteConfig.telegramHandle}` : '',
    siteConfig?.eitaaHandle?.trim() ? `ایتا: ${siteConfig.eitaaHandle}` : '',
  ]
    .filter(Boolean)
    .join(' • ');
  const [trackingCode, setTrackingCode] = useState('');
  const [trackingResult, setTrackingResult] = useState<any | null>(null);
  const [activeFaqCategory, setActiveFaqCategory] = useState<'returns' | 'payment' | 'shipping' | 'guarantee' | 'playbook'>('returns');
  const [expandedFaq, setExpandedFaq] = useState<number | null>(0);
  const [playbookSearch, setPlaybookSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Ticket form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketContact, setTicketContact] = useState('');
  const [ticketDept, setTicketDept] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [ticketNumber, setTicketNumber] = useState<string | null>(null);
  const [ticketSuccess, setTicketSuccess] = useState(false);

  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = trackingCode.trim();
    if (!cleanCode) return;

    if (/^TKT-/i.test(cleanCode)) {
      try {
        const res = await fetch(`/api/v1/contact/track/${encodeURIComponent(cleanCode.toUpperCase())}`);
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ticket) {
          const statusMap: Record<string, string> = {
            OPEN: 'ثبت‌شده و در صف پاسخ‌گویی',
            IN_PROGRESS: 'در دست پیگیری کارشناس',
            RESOLVED: 'پاسخ داده‌شده',
          };
          setTrackingResult({
            isTicket: true,
            code: data.ticket.ticketNumber,
            subject: data.ticket.subject,
            status: statusMap[data.ticket.status] || 'ثبت‌شده',
            adminReply: data.ticket.adminReply || null,
            repliedAt: data.ticket.repliedAt || null,
            createdAt: data.ticket.createdAt,
          });
        } else {
          setTrackingResult({
            isTicket: true,
            isNotFound: true,
            code: cleanCode.toUpperCase(),
            status: 'تیکتی با این کد پیگیری پیدا نشد.',
            message: 'کد تیکت را بررسی کنید یا پیام جدیدی در بخش پایین همین صفحه ثبت کنید.',
          });
        }
      } catch {
        setTrackingResult({
          isTicket: true,
          isNotFound: true,
          code: cleanCode.toUpperCase(),
          status: 'خطا در استعلام وضعیت تیکت.',
          message: 'لطفاً چند لحظه بعد دوباره امتحان کنید.',
        });
      }
      return;
    }

    let matchedOrder: any = null;
    try {
      const res = await fetch(`/api/v1/orders/track/${encodeURIComponent(cleanCode)}`, {
        headers: getCustomerAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.order) matchedOrder = data.order;
      }
    } catch {}

    if (!matchedOrder) {
      try {
        const orders = JSON.parse(localStorage.getItem('commerce_os_orders') || '[]');
        matchedOrder = orders.find((o: any) =>
          (o.orderNumber && o.orderNumber.toLowerCase() === cleanCode.toLowerCase()) ||
          (o.trackingNumber && o.trackingNumber.toLowerCase() === cleanCode.toLowerCase()) ||
          (o.id && o.id.toLowerCase() === cleanCode.toLowerCase())
        );
      } catch {}
    }

    if (matchedOrder) {
      const isPaidOrFurther = ['PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED'].includes(matchedOrder.status);
      const statusTextMap: Record<string, string> = {
        PENDING_PAYMENT: 'در انتظار تایید پرداخت درگاه',
        HIGH_RISK_HOLD: 'در صف تایید امنیتی ناظر',
        PAID: 'پرداخت تایید شد؛ در حال آماده‌سازی انبار',
        FULFILLING: 'در حال بسته‌بندی و تحویل به پست',
        SHIPPED: 'تحویل پست شده و در مسیر ارسال',
        DELIVERED: 'تحویل داده شده به مشتری',
        CANCELLED: 'لغو شده / پرداخت ناموفق',
        REFUNDED: 'مستردشده به خریدار',
      };
      setTrackingResult({
        code: matchedOrder.trackingNumber || matchedOrder.trackingCode || cleanCode,
        orderId: matchedOrder.orderNumber || matchedOrder.id,
        recipient: matchedOrder.customerName,
        destination: [matchedOrder.province, matchedOrder.city].filter(Boolean).join(' - ') || 'ثبت‌شده',
        status: statusTextMap[matchedOrder.status] || 'در حال پردازش',
        carrier: 'شرکت ملی پست جمهوری اسلامی ایران (پیشتاز)',
        estimatedDelivery: '۲ الی ۳ روز کاری پس از تایید پرداخت',
        steps: [
          {
            title: 'ثبت سفارش و تأیید پرداخت اینترنتی',
            done: isPaidOrFurther,
            time: matchedOrder.status === 'PENDING_PAYMENT' ? 'در انتظار پرداخت' : 'ثبت‌شده',
          },
          { title: 'کنترل کیفی اصالت و صدور بارنامه پستی', done: isPaidOrFurther, time: 'انبار مرکزی' },
          {
            title: 'تحویل به باجه پستی و ثبت در سامانه رهگیری',
            done: matchedOrder.status === 'SHIPPED' || matchedOrder.status === 'DELIVERED',
            time: 'در فرآیند ارسال',
          },
          { title: 'تحویل به خریدار در نشانی مقصد', done: matchedOrder.status === 'DELIVERED', time: 'پیش‌بینی: ۳ روز کاری' },
        ]
      });
    } else {
      setTrackingResult({
        code: cleanCode,
        isNotFound: true,
        status: 'سفارشی با این شماره یا کد پیگیری پیدا نشد.',
        carrier: 'پست پیشتاز / پیک گُردیه',
        message: 'شماره سفارش یا کد پیگیری را دوباره بررسی کنید. اگر مطمئنید درسته، به پشتیبانی پیام بدید تا بررسی کنیم.'
      });
    }
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketDept || !ticketContact.trim() || !ticketMessage.trim()) {
      setTicketError('لطفاً تمام بخش‌های ستاره‌دار (موضوع، بخش مرتبط، شماره تماس یا ایمیل و شرح پیام) را تکمیل کنید.');
      return;
    }
    setTicketSubmitting(true);
    setTicketError(null);
    try {
      const res = await fetch('/api/v1/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: ticketSubject.trim(),
          department: ticketDept,
          message: ticketMessage.trim(),
          contact: ticketContact.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTicketError(json?.error || 'خطا در ارسال پیام پشتیبانی. لطفاً دوباره تلاش کنید.');
        return;
      }
      setTicketNumber(json?.ticketNumber || null);
      setTicketSuccess(true);
      setTicketSubject('');
      setTicketContact('');
      setTicketDept('');
      setTicketMessage('');
      setTimeout(() => {
        setTicketSuccess(false);
        setTicketNumber(null);
      }, 6000);
    } catch {
      setTicketError('خطا در برقراری ارتباط با سرور.');
    } finally {
      setTicketSubmitting(false);
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredPlaybook = BEHZAD_ECOM_FAQ_PLAYBOOK.filter(item => 
    item.question.includes(playbookSearch) ||
    item.recommendedResponse.includes(playbookSearch) ||
    item.quickTags.some(tag => tag.includes(playbookSearch))
  );

  const activeHelpFaqs = (
    hc?.helpFaqs && Array.isArray(hc.helpFaqs) ? hc.helpFaqs : defHc.helpFaqs
  ).filter((item) => item.enabled !== false);

  const standardFaqData = {
    returns: activeHelpFaqs.filter((f) => f.category === 'returns').map((f) => ({ q: f.question, a: f.answer })),
    payment: activeHelpFaqs.filter((f) => f.category === 'payment').map((f) => ({ q: f.question, a: f.answer })),
    shipping: activeHelpFaqs.filter((f) => f.category === 'shipping').map((f) => ({ q: f.question, a: f.answer })),
    guarantee: activeHelpFaqs.filter((f) => f.category === 'guarantee').map((f) => ({ q: f.question, a: f.answer })),
  };

  return (
    <div className="space-y-8 pb-12 font-sans text-right text-[var(--text-main)]">
      {/* Top Breadcrumbs */}
      <nav className="flex items-center justify-between text-xs text-[var(--text-muted)] pb-2 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-2">
          <button onClick={onBackToHome} className="hover:text-[var(--text-main)] transition-colors cursor-pointer">
            {breadcrumbHome}
          </button>
          {breadcrumbCurrent && (
            <>
              <span>/</span>
              <span className="text-[var(--text-main)] font-medium">{breadcrumbCurrent}</span>
            </>
          )}
        </div>
        {backToStoreLabel && (
          <button
            onClick={onBackToHome}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
          >
            <span>{backToStoreLabel}</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </nav>

      {/* Clean Botanical Hero Search Box */}
      <div className="rounded-[28px] overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] min-h-[240px] sm:min-h-[260px] p-6 sm:p-10 flex flex-col justify-end text-right space-y-4 shadow-sm">
        <div className="max-w-2xl space-y-3">
          {eyebrow && (
            <span className="inline-block px-3.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[11px] font-semibold">
              {eyebrow}
            </span>
          )}
          {heroTitle && (
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text-main)] leading-[1.5]">{heroTitle}</h1>
          )}
          {heroSubtitle && (
            <p className="text-[13px] sm:text-sm text-[var(--text-secondary)] max-w-xl leading-[1.85]">
              {heroSubtitle}
            </p>
          )}
        </div>

        {/* Order Tracking Bar */}
        <form onSubmit={handleTrackSubmit} className="max-w-xl w-full pt-2 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <PackageCheck className="w-4 h-4 text-[var(--text-muted)] absolute right-4 top-3.5" />
            <input
              type="text"
              placeholder={trackingPlaceholder}
              value={trackingCode}
              onChange={(e) => setTrackingCode(e.target.value)}
              className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-full pr-10 pl-4 py-3 text-xs sm:text-[13px] text-[var(--text-main)] placeholder-[var(--text-muted)] tabular-nums focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold transition-all flex-shrink-0 cursor-pointer shadow-sm"
          >
            {trackingButton || 'پیگیری سفارش'}
          </button>
        </form>
      </div>

      <SiteTextBlocksRenderer config={siteConfig} slot="HELP_CENTER" />

      {/* Tracking Result Box */}
      {trackingResult && (
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm animate-in fade-in">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
            <div>
              <span className="text-[11px] text-[var(--text-muted)] block">کد پیگیری:</span>
              <span className="text-base font-bold text-[var(--text-main)] font-mono">{trackingResult.code}</span>
            </div>
            <div className="text-left">
              <span className="text-[11px] text-[var(--text-muted)] block">وضعیت:</span>
              <span className={`text-xs font-bold ${trackingResult.isNotFound ? 'text-amber-500' : 'text-emerald-500'}`}>
                {trackingResult.status}
              </span>
            </div>
          </div>

          {trackingResult.isNotFound ? (
            <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-amber-500/30 text-xs text-[var(--text-main)] space-y-1">
              <p className="font-semibold text-amber-500">{trackingResult.message}</p>
              <p className="text-[11px] text-[var(--text-secondary)]">پشتیبانی شنبه تا چهارشنبه ۹ تا ۱۹ و پنج‌شنبه ۹ تا ۱۴ پاسخ‌گوست.</p>
            </div>
          ) : trackingResult.isTicket ? (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
                <span>موضوع تیکت: <strong>{trackingResult.subject}</strong></span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  تاریخ ثبت: {trackingResult.createdAt ? new Date(trackingResult.createdAt).toLocaleDateString('fa-IR') : 'ثبت‌شده'}
                </span>
              </div>
              {trackingResult.adminReply ? (
                <div className="p-4 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-active)] space-y-1.5">
                  <div className="font-bold text-[var(--accent-text)]">پاسخ کارشناس پشتیبانی:</div>
                  <p className="text-[var(--text-main)] leading-[1.85]">{trackingResult.adminReply}</p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                  پیام شما در صف بررسی کارشناسان گُردیه است و پس از ثبت پاسخ همین‌جا نمایش داده می‌شود.
                </div>
              )}
            </div>
          ) : (
            <>
              {trackingResult.recipient && (
                <div className="text-xs text-[var(--text-main)] flex items-center justify-between p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <span>تحویل‌گیرنده: <strong>{trackingResult.recipient}</strong></span>
                  <span>مقصد: <strong>{trackingResult.destination}</strong></span>
                </div>
              )}

              {/* Timeline steps */}
              {trackingResult.steps && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  {trackingResult.steps.map((st: any, idx: number) => (
                    <div
                      key={idx}
                      className={`p-4 rounded-xl border ${
                        st.done
                          ? 'bg-[var(--bg-main)] border-emerald-500/50'
                          : 'bg-[var(--bg-main)]/40 border-[var(--border-color)] opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold tabular-nums ${
                            st.done ? 'bg-emerald-500 text-white' : 'bg-[var(--bg-card)] text-[var(--text-muted)]'
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <span className="text-xs font-bold text-[var(--text-main)]">{st.title}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">{st.time}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 5 Topic Category Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          onClick={() => setActiveFaqCategory('returns')}
          className={`p-4 rounded-xl border text-right transition-all space-y-2 cursor-pointer ${
            activeFaqCategory === 'returns'
              ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] shadow-sm'
              : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
          }`}
        >
          <RotateCcw className="w-5 h-5 text-current" />
          <h3 className="text-xs font-bold">تست و تعویض کالا</h3>
          <p className="text-[10px] opacity-80">بر اساس شرایط هر محصول</p>
        </button>

        <button
          onClick={() => setActiveFaqCategory('payment')}
          className={`p-4 rounded-xl border text-right transition-all space-y-2 cursor-pointer ${
            activeFaqCategory === 'payment'
              ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] shadow-sm'
              : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
          }`}
        >
          <CreditCard className="w-5 h-5 text-current" />
          <h3 className="text-xs font-bold">پرداخت آنلاین</h3>
          <p className="text-[10px] opacity-80">درگاه بانکی شاپرک و شتاب</p>
        </button>

        <button
          onClick={() => setActiveFaqCategory('shipping')}
          className={`p-4 rounded-xl border text-right transition-all space-y-2 cursor-pointer ${
            activeFaqCategory === 'shipping'
              ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] shadow-sm'
              : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
          }`}
        >
          <Truck className="w-5 h-5 text-current" />
          <h3 className="text-xs font-bold">ارسال و تحویل</h3>
          <p className="text-[10px] opacity-80">پیک تهران و پست پیشتاز ایران</p>
        </button>

        <button
          onClick={() => setActiveFaqCategory('guarantee')}
          className={`p-4 rounded-xl border text-right transition-all space-y-2 cursor-pointer ${
            activeFaqCategory === 'guarantee'
              ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] shadow-sm'
              : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
          }`}
        >
          <ShieldCheck className="w-5 h-5 text-current" />
          <h3 className="text-xs font-bold">تست پیش از ارسال</h3>
          <p className="text-[10px] opacity-80">بررسی سلامت اقلام و بسته</p>
        </button>

        {/* 5th Card: Direct FAQ Playbook */}
        <button
          onClick={() => setActiveFaqCategory('playbook')}
          className={`p-4 rounded-xl border text-right transition-all space-y-2 cursor-pointer ${
            activeFaqCategory === 'playbook'
              ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] shadow-sm'
              : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
          }`}
        >
          <BookOpen className="w-5 h-5 text-current" />
          <h3 className="text-xs font-bold">سؤال‌های رایج پشتیبانی</h3>
          <p className="text-[10px] opacity-80">پاسخ‌های روشن به دغدغه‌ها</p>
        </button>
      </div>

      {/* CATEGORY 5: PLAYBOOK VIEW */}
      {activeFaqCategory === 'playbook' ? (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* Header Banner */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[var(--accent-primary)]" />
                <h2 className="text-base font-bold text-[var(--text-main)]">
                  پاسخ‌های صادقانه به دغدغه‌های خریدار
                </h2>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              مجموعه پاسخ‌های آماده برای پشتیبانی آنلاین جهت توضیح روشن قیمت، ارسال، پرداخت شاپرک و شرایط تعویض.
            </p>
          </div>

          {/* 8 Core Principles Grid */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>اصول پاسخ‌گویی به خریدار:</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {BEHZAD_ECOM_PRINCIPLES.map(p => (
                <div key={p.number} className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1.5 shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[11px] font-bold flex items-center justify-center tabular-nums">
                      {p.number}
                    </span>
                    <h4 className="text-xs font-bold text-[var(--text-main)]">{p.title}</h4>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">{p.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Search bar inside Playbook */}
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute right-3.5 top-3" />
            <input
              type="text"
              placeholder="جستجو در سؤال‌ها (قیمت، تخفیف، اعتماد، تعویض)..."
              value={playbookSearch}
              onChange={(e) => setPlaybookSearch(e.target.value)}
              className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-full pr-10 pl-4 py-2.5 text-xs sm:text-[13px] text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          {/* Scenarios List */}
          <div className="space-y-3">
            {filteredPlaybook.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden space-y-3 p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs font-bold flex items-center justify-center tabular-nums">
                      {idx + 1}
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[var(--text-main)]">{item.question}</h4>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {item.quickTags.map((t, ti) => (
                      <span key={ti} className="px-2.5 py-0.5 rounded-full bg-[var(--bg-card)] text-[var(--text-muted)] text-[10px]">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Recommended Response */}
                <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[var(--accent-primary)] font-bold">
                    <span>پاسخ پیشنهادی:</span>
                    <button
                      onClick={() => handleCopyText(item.id, item.recommendedResponse)}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-600 font-bold">کپی شد</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>کپی متن</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-[var(--text-main)] leading-relaxed whitespace-pre-line">
                    {item.recommendedResponse}
                  </p>
                </div>

                {/* Strategic Advice */}
                <div className="text-[11px] text-[var(--text-muted)] flex items-start gap-1.5 pt-1">
                  <Lightbulb className="w-4 h-4 text-[var(--accent-primary)] flex-shrink-0 mt-0.5" />
                  <span><strong className="text-[var(--text-main)]">نکته‌ی مهم:</strong> {item.strategicNote}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* STANDARD FAQ ACCORDION */
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 sm:p-8 space-y-4 shadow-sm">
          {faqSectionTitle && (
            <h2 className="text-sm font-bold text-[var(--text-main)] pb-3 border-b border-[var(--border-color)]">
              {faqSectionTitle}
            </h2>
          )}

          {standardFaqData[activeFaqCategory].length === 0 ? (
            <div className="p-4 text-xs text-[var(--text-muted)] text-center">
              سؤالی در این بخش ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-3">
              {standardFaqData[activeFaqCategory].map((faq, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-main)] overflow-hidden transition-all"
                >
                  <button
                    onClick={() => setExpandedFaq(expandedFaq === idx ? null : idx)}
                    className="w-full p-4 text-right flex items-center justify-between text-xs sm:text-sm font-bold text-[var(--text-main)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${expandedFaq === idx ? 'rotate-180' : ''}`} />
                  </button>

                  {expandedFaq === idx && (
                    <div className="p-4 pt-3 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.85] border-t border-[var(--border-color)]/60 whitespace-pre-line">
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Contact & Ticket Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Contact info box */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-4 shadow-sm">
          {contactTitle && (
            <div className="flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">{contactTitle}</h3>
            </div>
          )}
          {contactDescription && (
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.8]">
              {contactDescription}
            </p>
          )}

          <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-2.5 text-xs">
            {displayPhone && (
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--text-muted)]">تلفن پشتیبانی:</span>
                <a
                  href={`tel:${displayPhone.replace(/[^\d+]/g, '')}`}
                  className="font-mono font-bold text-[var(--accent-primary)] hover:underline dir-ltr"
                >
                  {displayPhone}
                </a>
              </div>
            )}
            {displayEmail && (
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--text-muted)]">ایمیل پشتیبانی:</span>
                <a
                  href={`mailto:${displayEmail}`}
                  className="font-mono font-bold text-[var(--text-main)] hover:underline dir-ltr"
                >
                  {displayEmail}
                </a>
              </div>
            )}
            {displayAddress && (
              <div className="flex justify-between items-start gap-2">
                <span className="text-[var(--text-muted)] shrink-0">نشانی گُردیه:</span>
                <span className="text-[var(--text-main)] font-semibold text-left">
                  {displayAddress}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center gap-2">
              <span className="text-[var(--text-muted)]">شبکه‌های اجتماعی:</span>
              <span className="font-bold text-[var(--accent-primary)]">
                {socialHandles || 'به‌زودی (Coming Soon)'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-color)]/60">
              ارسال سفارش‌ها از تهران به سراسر ایران با پیک یا پست پیشتاز
            </div>
          </div>
        </div>

        {/* Submit Ticket Form */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-4 shadow-sm">
          {ticketSectionTitle && (
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">{ticketSectionTitle}</h3>
            </div>
          )}

          {ticketSuccess ? (
            <div className="p-6 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/40 text-center space-y-2 text-[var(--accent-primary)] text-xs font-bold animate-in fade-in">
              <CheckCircle2 className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <div>پیامتون ثبت شد{ticketNumber ? ` (کد پیگیری: ${ticketNumber})` : ''}.</div>
              <div className="text-[11px] text-[var(--text-muted)] font-normal">تیم پشتیبانی در ساعات کاری پیگیری می‌کنه.</div>
            </div>
          ) : (
            <form onSubmit={handleTicketSubmit} className="space-y-3">
              {ticketError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-[11px] font-bold">
                  {ticketError}
                </div>
              )}

              <div>
                <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                  موضوع: <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="مثلاً: پیگیری سفارش، سؤال درباره یک محصول..."
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                    بخش مرتبط: <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={ticketDept}
                    onChange={(e) => setTicketDept(e.target.value)}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--accent-primary)]"
                  >
                    <option value="" disabled>بخش مرتبط را انتخاب کنید...</option>
                    <option value="orders">پیگیری سفارش و ارسال</option>
                    <option value="returns">تست و تعویض محصول</option>
                    <option value="presale">سؤال قبل از خرید</option>
                    <option value="general">انتقاد و پیشنهاد</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                    شماره تماس یا ایمیل جهت پاسخ: <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    dir="auto"
                    placeholder="09123456789 یا name@example.com"
                    value={ticketContact}
                    onChange={(e) => setTicketContact(e.target.value)}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                  شرح پیام: <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="شماره سفارش یا جزئیات سؤالتون رو بنویسید..."
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <button
                type="submit"
                disabled={ticketSubmitting}
                className="w-full py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                {ticketSubmitting ? 'در حال ارسال...' : (ticketSubmitLabel || 'ارسال پیام')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
