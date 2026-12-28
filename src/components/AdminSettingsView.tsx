import React, { useState, useEffect } from 'react';
import {
  Sliders,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Send,
  Key,
  BookOpen,
  UserCheck,
  CreditCard,
  Mail,
  MapPin,
  Save,
  Wallet,
  Eye,
  Lock,
  RefreshCw,
} from 'lucide-react';
import {
  DEFAULT_STORE_FEATURE_SETTINGS,
  StoreFeatureSettings,
  isValidIranianPhoneStrict,
  normalizeIranianPhoneStrict,
} from '../utils/iranianValidators';
import { toPersianDigits } from '../utils/supportChatStore';
import { MarketplaceAndSocialSettings } from './admin/MarketplaceAndSocialSettings';
import { MultiAiRouterPanel } from './admin/MultiAiRouterPanel';
import { PronunciationDictionaryTab } from './admin/PronunciationDictionaryTab';
import { AdminSmsEventSettings } from './admin/AdminSmsEventSettings';
import { EditorialRbacTab } from './admin/EditorialRbacTab';
import { NOTIFICATION_EVENT_CATALOG, type NotificationEventKey } from '../../server/services/notificationEventCatalog';

type PaymentProviderType = 'zarinpal' | 'zibal' | 'idpay' | 'sandbox';

interface PaymentPublicConfig {
  provider: PaymentProviderType;
  sandbox: boolean;
  enabled: boolean;
  configured: boolean;
  hasMerchantId: boolean;
  maskedMerchantId: string;
  callbackUrl: string;
  source: 'env' | 'database' | 'unconfigured';
}

interface AdminSettingsViewProps {
  onPreviewLoader?: () => void;
}

type SmsProviderType = 'smsir' | 'kavenegar' | 'melipayamak' | 'ippanel' | 'custom';
type SmsTemplateEventKey = NotificationEventKey | 'REFUND_UPDATED';

const SMS_EVENT_TEMPLATE_FIELDS: Array<{ key: SmsTemplateEventKey; label: string; variables: string }> = [
  ...NOTIFICATION_EVENT_CATALOG.map((event) => ({
    key: event.key,
    label: event.labelFa,
    variables: event.key === 'INVENTORY_LOW'
      ? '#ProductName# · #Sku# · #StockQuantity#'
      : event.key === 'PRODUCT_BACK_IN_STOCK'
        ? '#ProductName# · #Sku#'
        : event.key === 'ORDER_CREATED' || event.key === 'PAYMENT_CONFIRMED'
      ? '#OrderNumber# · #CustomerName# · #Amount#'
      : event.key === 'ORDER_SHIPPED'
        ? '#OrderNumber# · #CustomerName# · #CarrierName# · #TrackingCode#'
        : event.key === 'ORDER_DELIVERED'
          ? '#OrderNumber# · #CustomerName#'
          : '#EventLabel# · #OrderNumber# · #CustomerName# · #Amount# · #Status# · #TrackingCode#',
  })),
  { key: 'REFUND_UPDATED', label: 'به‌روزرسانی عودت وجه (سازگاری قدیمی)', variables: '#OrderNumber# · #CustomerName# · #RefundStatus#' },
];

interface SmsPublicConfig {
  provider: SmsProviderType;
  enabled: boolean;
  configured: boolean;
  hasApiKey: boolean;
  maskedApiKey: string;
  templateId: string;
  eventTemplateIds?: Partial<Record<SmsTemplateEventKey, string>>;
  otpConfigured?: boolean;
  transactionalConfigured?: boolean;
  lineNumber: string;
  adminPhone: string;
  eventEnabled?: Partial<Record<NotificationEventKey, boolean>>;
  paramName: string;
  customUrl: string;
  source: 'env' | 'database' | 'unconfigured';
}

const PROVIDER_OPTIONS: Array<{
  id: SmsProviderType;
  title: string;
  badge?: string;
  desc: string;
}> = [
  {
    id: 'smsir',
    title: 'SMS.ir (ایده‌آل‌پیام)',
    badge: 'پیشنهادی',
    desc: 'ارسال سریع کد تایید (UltraFast Verify) با سرعت زیر ۳ ثانیه بدون نیاز به خط اختصاصی در الگوهای خدماتی',
  },
  {
    id: 'kavenegar',
    title: 'کاوه‌نگار (Kavenegar)',
    desc: 'ارسال الگو با متد verify/lookup یا ارسال عادی از طریق سرشماره',
  },
  {
    id: 'melipayamak',
    title: 'ملی‌پیامک (MeliPayamak)',
    desc: 'ارسال پترن اشتراکی خدماتی ویژه تایید شماره موبایل مشتریان',
  },
  {
    id: 'ippanel',
    title: 'IPPanel / فراز اس‌ام‌اس',
    desc: 'وب‌سرویس ارسال بر پایه پترن (Pattern Normal Send)',
  },
  {
    id: 'custom',
    title: 'وب‌سرویس اختصاصی (Webhook)',
    desc: 'ارسال POST امن با بدنه JSON به درگاه اختصاصی شما',
  },
];

const PAYMENT_PROVIDER_OPTIONS: Array<{
  id: PaymentProviderType;
  title: string;
  badge?: string;
  desc: string;
}> = [
  {
    id: 'zarinpal',
    title: 'زرین‌پال (Zarinpal v4)',
    badge: 'محبوب‌ترین',
    desc: 'اتصال مستقیم شاپرک با پشتیبانی از حالت سندباکس آزمایشی و مرچنت ۳۶ کاراکتری رسمی',
  },
  {
    id: 'zibal',
    title: 'زیبال (Zibal)',
    desc: 'درگاه پرداخت اینترنتی با تایید آنی تراکنش و تسویه شاپرک',
  },
  {
    id: 'idpay',
    title: 'آیدی‌پی (IDPay)',
    desc: 'پشتیبانی کامل از API پرداخت و سندباکس تستی برای بررسی فرآیند خرید',
  },
  {
    id: 'sandbox',
    title: 'حالت شبیه‌ساز داخلی (Sandbox)',
    desc: 'ثبت سفارش و تست کامل چرخه خرید بدون نیاز به کد مرچنت بانکی واقعی',
  },
];

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({ onPreviewLoader }) => {
  const [activeSettingsTab, setActiveSettingsTab] = useState<'general' | 'pronunciation' | 'rbac'>('general');
  const [canManageSystem, setCanManageSystem] = useState<boolean>(true);
  const [canManagePronunciation, setCanManagePronunciation] = useState<boolean>(true);
  const [features, setFeatures] = useState<StoreFeatureSettings>(DEFAULT_STORE_FEATURE_SETTINGS);
  const [isSavingFeatures, setIsSavingFeatures] = useState(false);
  const [featureStatus, setFeatureStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [smsStatus, setSmsStatus] = useState<SmsPublicConfig | null>(null);
  const [provider, setProvider] = useState<SmsProviderType>('smsir');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [eventTemplateRows, setEventTemplateRows] = useState<Array<{ id: string; event: SmsTemplateEventKey; templateId: string }>>([]);
  const [lineNumber, setLineNumber] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [eventEnabled, setEventEnabled] = useState<Partial<Record<NotificationEventKey, boolean>>>({});
  const [paramName, setParamName] = useState('Code');
  const [customUrl, setCustomUrl] = useState('');
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [isSavingSms, setIsSavingSms] = useState(false);
  const [smsSaveFeedback, setSmsSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [testPhone, setTestPhone] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Payment Gateway State
  const [paymentStatus, setPaymentStatus] = useState<PaymentPublicConfig | null>(null);
  const [paymentProvider, setPaymentProvider] = useState<PaymentProviderType>('zarinpal');
  const [merchantIdInput, setMerchantIdInput] = useState('');
  const [paymentSandbox, setPaymentSandbox] = useState(true);
  const [paymentCallbackUrl, setPaymentCallbackUrl] = useState('');
  const [paymentEnabled, setPaymentEnabled] = useState(true);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [paymentSaveFeedback, setPaymentSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  // Admin Contact Tickets & Newsletter Inbox
  const [supportTickets, setSupportTickets] = useState<Array<{
    id: string;
    ticketNumber: string;
    department: string;
    subject: string;
    message: string;
    contact?: string;
    name?: string;
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
    adminReply?: string;
    createdAt: string;
  }>>([]);
  const [ticketReplyDrafts, setTicketReplyDrafts] = useState<Record<string, string>>({});
  const [savingTicketId, setSavingTicketId] = useState<string | null>(null);
  const [newsletterSubscribers, setNewsletterSubscribers] = useState<Array<{ email: string; subscribedAt: string }>>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxNotice, setInboxNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void loadAllSettings();
  }, []);

  const loadAllSettings = async () => {
    try {
      const meRes = await fetch('/api/v1/admin/me', { credentials: 'include' });
      const meData = await meRes.json().catch(() => null);
      let allowSystem = true;
      let allowPron = true;
      if (meRes.ok && meData?.actor) {
        const isSuper = Boolean(meData.isSuperAdmin || meData.actor.role === 'SUPER_ADMIN');
        const perms = new Set<string>(Array.isArray(meData.permissions) ? meData.permissions : []);
        allowSystem = isSuper || perms.has('settings.system');
        allowPron =
          isSuper ||
          perms.has('settings.system') ||
          perms.has('podcast.edit') ||
          perms.has('podcast.produce') ||
          perms.has('podcast.publish');
        setCanManageSystem(allowSystem);
        setCanManagePronunciation(allowPron);
        if (!allowSystem) {
          setActiveSettingsTab((prev) =>
            prev === 'general' ? (allowPron ? 'pronunciation' : 'rbac') : prev
          );
        }
      }

      if (!allowSystem) {
        setAuthRequired(false);
        return;
      }

      const [featRes, smsRes, payRes, tktRes, nlRes] = await Promise.all([
        fetch('/api/v1/settings/store-features', { credentials: 'include' }),
        fetch('/api/v1/admin/integrations/sms', { credentials: 'include' }),
        fetch('/api/v1/admin/integrations/payment', { credentials: 'include' }),
        fetch('/api/v1/admin/tickets', { credentials: 'include' }),
        fetch('/api/v1/admin/newsletter', { credentials: 'include' }),
      ]);
      if (smsRes.status === 401 || payRes.status === 401) {
        setAuthRequired(true);
      } else {
        setAuthRequired(false);
      }
      if (featRes.ok) {
        const featData = await featRes.json();
        if (featData?.settings) {
          setFeatures({ ...DEFAULT_STORE_FEATURE_SETTINGS, ...featData.settings });
        }
      }
      if (smsRes.ok) {
        const smsData = await smsRes.json();
        const cfg: SmsPublicConfig | undefined = smsData?.config;
        if (cfg) {
          setSmsStatus(cfg);
          setProvider(cfg.provider || 'smsir');
          setTemplateId(cfg.templateId || '');
          setEventTemplateRows(SMS_EVENT_TEMPLATE_FIELDS
            .filter((field) => Boolean(cfg.eventTemplateIds?.[field.key]))
            .map((field) => ({ id: field.key, event: field.key, templateId: cfg.eventTemplateIds?.[field.key] || '' })));
          setLineNumber(cfg.lineNumber || '');
          setAdminPhone(cfg.adminPhone || '');
          setEventEnabled(cfg.eventEnabled || {});
          setParamName(cfg.paramName || 'Code');
          setCustomUrl(cfg.customUrl || '');
          setSmsEnabled(Boolean(cfg.enabled));
        }
      }
      if (payRes.ok) {
        const payData = await payRes.json();
        const pCfg: PaymentPublicConfig | undefined = payData?.config;
        if (pCfg) {
          setPaymentStatus(pCfg);
          setPaymentProvider(pCfg.provider || 'zarinpal');
          setPaymentSandbox(Boolean(pCfg.sandbox));
          setPaymentCallbackUrl(pCfg.callbackUrl || '');
          setPaymentEnabled(Boolean(pCfg.enabled));
        }
      }
      if (tktRes.ok) {
        const tData = await tktRes.json().catch(() => null);
        if (Array.isArray(tData?.tickets)) {
          setSupportTickets(tData.tickets);
        }
      }
      if (nlRes.ok) {
        const nData = await nlRes.json().catch(() => null);
        if (Array.isArray(nData?.subscribers)) {
          setNewsletterSubscribers(nData.subscribers);
        }
      }
    } catch {}
  };

  const handleRefreshInbox = async () => {
    setInboxLoading(true);
    setInboxNotice(null);
    try {
      const [tktRes, nlRes] = await Promise.all([
        fetch('/api/v1/admin/tickets'),
        fetch('/api/v1/admin/newsletter'),
      ]);
      if (tktRes.ok) {
        const tData = await tktRes.json().catch(() => null);
        if (Array.isArray(tData?.tickets)) setSupportTickets(tData.tickets);
      }
      if (nlRes.ok) {
        const nData = await nlRes.json().catch(() => null);
        if (Array.isArray(nData?.subscribers)) setNewsletterSubscribers(nData.subscribers);
      }
    } catch {
      setInboxNotice({ ok: false, text: 'خطا در به‌روزرسانی صندوق تیکت‌ها.' });
    } finally {
      setInboxLoading(false);
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED',
    replyText?: string
  ) => {
    setSavingTicketId(ticketId);
    setInboxNotice(null);
    try {
      const res = await fetch(`/api/v1/admin/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          ...(replyText !== undefined ? { adminReply: replyText } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ticket) {
        setInboxNotice({ ok: false, text: json?.error || 'خطا در ثبت پاسخ تیکت.' });
        return;
      }
      setSupportTickets((prev) => prev.map((t) => (t.id === json.ticket.id ? json.ticket : t)));
      setInboxNotice({ ok: true, text: `تیکت ${json.ticket.ticketNumber} با موفقیت به‌روزرسانی شد.` });
    } catch {
      setInboxNotice({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setSavingTicketId(null);
    }
  };

  const handleSaveFeatures = async (nextFeatures: StoreFeatureSettings) => {
    setFeatures(nextFeatures);
    setIsSavingFeatures(true);
    setFeatureStatus(null);
    try {
      const res = await fetch('/api/v1/admin/settings/store-features', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextFeatures),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        setFeatureStatus({ ok: false, text: 'نشست مدیریت منقضی شده است؛ لطفاً صفحه /admin را بازگذاری و ورود کنید.' });
        return;
      }
      if (!res.ok) {
        setFeatureStatus({ ok: false, text: data?.error || 'خطا در ذخیره تنظیمات فیلدها.' });
        return;
      }
      if (data?.settings) {
        setFeatures({ ...DEFAULT_STORE_FEATURE_SETTINGS, ...data.settings });
      }
      setFeatureStatus({
        ok: true,
        text: 'تنظیمات فیلدهای اطلاعات کاربری و تسویه حساب بلافاصله در ویترین اعمال شد.',
      });
    } catch {
      setFeatureStatus({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setIsSavingFeatures(false);
    }
  };

  const handleSaveSmsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPhone.trim() && !normalizeIranianPhoneStrict(adminPhone)) {
      setSmsSaveFeedback({ ok: false, text: 'شماره موبایل مدیر معتبر نیست؛ آن را به قالب 09123456789 وارد کنید.' });
      return;
    }
    setIsSavingSms(true);
    setSmsSaveFeedback(null);
    try {
      const res = await fetch('/api/v1/admin/integrations/sms', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: apiKeyInput.trim(),
          templateId: templateId.trim(),
          eventTemplateIds: eventTemplateRows.reduce((acc, row) => {
            if (row.templateId.trim()) acc[row.event] = row.templateId.trim();
            return acc;
          }, {} as Partial<Record<SmsTemplateEventKey, string>>),
          lineNumber: lineNumber.trim(),
          adminPhone: normalizeIranianPhoneStrict(adminPhone) || '',
          eventEnabled,
          paramName: paramName.trim() || 'Code',
          customUrl: customUrl.trim(),
          enabled: smsEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        setSmsSaveFeedback({ ok: false, text: 'نشست مدیریت منقضی شده است؛ لطفاً صفحه /admin را بازگذاری و ورود کنید.' });
        return;
      }
      if (!res.ok) {
        setSmsSaveFeedback({ ok: false, text: data?.error || 'خطا در ذخیره تنظیمات درگاه پیامک.' });
        return;
      }
      if (data?.config) {
        setSmsStatus(data.config);
      }
      setApiKeyInput('');
      setSmsSaveFeedback({
        ok: true,
        text: data?.message || 'تنظیمات درگاه پیامک با امنیت کامل در سرور ذخیره شد.',
      });
    } catch {
      setSmsSaveFeedback({ ok: false, text: 'خطا در ذخیره تنظیمات درگاه پیامک.' });
    } finally {
      setIsSavingSms(false);
    }
  };

  const handleSendTestSms = async () => {
    const cleanPhone = normalizeIranianPhoneStrict(testPhone);
    if (!isValidIranianPhoneStrict(cleanPhone)) {
      setTestFeedback({
        ok: false,
        text: 'لطفاً شماره موبایل معتبر ۱۱ رقمی (مانند 09123456789) وارد کنید.',
      });
      return;
    }
    setIsSendingTest(true);
    setTestFeedback(null);
    try {
      const res = await fetch('/api/v1/admin/integrations/sms/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        setTestFeedback({ ok: false, text: 'نشست مدیریت منقضی شده است؛ لطفاً صفحه /admin را بازگذاری و ورود کنید.' });
        return;
      }
      if (!res.ok) {
        setTestFeedback({ ok: false, text: data?.error || 'ارسال پیامک آزمایشی ناموفق بود.' });
        return;
      }
      setTestFeedback({
        ok: true,
        text: data?.message || `پیامک آزمایشی با موفقیت به ${toPersianDigits(cleanPhone)} ارسال شد.`,
      });
    } catch {
      setTestFeedback({ ok: false, text: 'خطا در ارتباط با سرور برای تست پیامک.' });
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleSavePaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPayment(true);
    setPaymentSaveFeedback(null);
    try {
      const res = await fetch('/api/v1/admin/integrations/payment', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: paymentProvider,
          merchantId: merchantIdInput.trim(),
          sandbox: paymentSandbox,
          callbackUrl: paymentCallbackUrl.trim(),
          enabled: paymentEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        setPaymentSaveFeedback({ ok: false, text: 'نشست مدیریت منقضی شده است؛ لطفاً صفحه /admin را بازگذاری و ورود کنید.' });
        return;
      }
      if (!res.ok) {
        setPaymentSaveFeedback({ ok: false, text: data?.error || 'خطا در ذخیره تنظیمات درگاه پرداخت.' });
        return;
      }
      if (data?.config) {
        setPaymentStatus(data.config);
      }
      setMerchantIdInput('');
      setPaymentSaveFeedback({
        ok: true,
        text: data?.message || 'تنظیمات درگاه پرداخت با امنیت کامل در سرور ذخیره شد.',
      });
    } catch {
      setPaymentSaveFeedback({ ok: false, text: 'خطا در ذخیره تنظیمات درگاه پرداخت.' });
    } finally {
      setIsSavingPayment(false);
    }
  };

  return (
    <div className="space-y-6 text-right font-sans text-[var(--text-main)]">
      {/* Header */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--badge-bg)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-primary)]">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-[var(--text-main)]">
              مدیریت اطلاعات کاربری و تنظیمات احراز هویت پیامکی
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              کنترل فیلدهای اطلاعات حساب و تنظیم مسیر OTP؛ قالب‌های رویداد و گیرندگان مدیریتی در بخش مستقل بالاتر مدیریت می‌شوند.
            </p>
          </div>
        </div>

        <span
          className={`px-3 py-1 rounded-full text-xs font-bold border ${
            smsStatus?.configured || smsStatus?.transactionalConfigured
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
          }`}
        >
          {smsStatus?.enabled && (smsStatus?.configured || smsStatus?.transactionalConfigured)
            ? `درگاه ${smsStatus.provider} فعال · ورود: ${(smsStatus.otpConfigured ?? smsStatus.configured) ? 'آماده' : 'نیازمند الگو'} · اطلاع‌رسانی: ${smsStatus.transactionalConfigured ? 'آماده' : 'نیازمند تنظیم'}`
            : 'درگاه پیامک هنوز برای ارسال تنظیم نشده'}
        </span>
      </div>

      {/* Admin Settings Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-color)] pb-3">
        {canManageSystem && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('general')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeSettingsTab === 'general'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-active)]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>تنظیمات عمومی، درگاه‌ها و هوش مصنوعی</span>
          </button>
        )}

        {canManagePronunciation && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('pronunciation')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeSettingsTab === 'pronunciation'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-active)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>فرهنگ تلفظ فارسی (TTS)</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveSettingsTab('rbac')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
            activeSettingsTab === 'rbac'
              ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
              : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-active)]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>تیم، نقش‌ها و سطوح دسترسی (RBAC)</span>
        </button>
      </div>

      {activeSettingsTab === 'pronunciation' ? (
        <PronunciationDictionaryTab />
      ) : activeSettingsTab === 'rbac' ? (
        <EditorialRbacTab />
      ) : (
        <>
          {authRequired && (
            <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>نشست مدیریت فعال نیست یا منقضی شده است. برای مشاهده و ذخیره تنظیمات درگاه‌ها، وارد پنل مدیریت شوید.</span>
              </div>
              <a
                href="/admin"
                className="px-3.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition-colors"
              >
                ورود به پنل مدیریت
              </a>
            </div>
          )}

          {/* SECTION 0: MULTI-PROVIDER AI ROUTER & PRIORITY FALLBACK */}
          <MultiAiRouterPanel />

      {/* SECTION 1: CUSTOMER PROFILE FIELD CONTROLS */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
          <UserCheck className="w-5 h-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-main)]">
            ۱. کنترل فیلدهای اطلاعات کاربری و تسویه حساب
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* National ID Toggle */}
          <div className="p-4 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CreditCard className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold text-[var(--text-main)]">نمایش فیلد کد ملی در پروفایل و تسویه حساب</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    با روشن بودن این گزینه، فیلد کد ملی ۱۰ رقمی همراه با الگوریتم صحت‌سنجی رسمی برای مشتریان نمایش داده می‌شود.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingFeatures}
                onClick={() =>
                  void handleSaveFeatures({
                    ...features,
                    enableNationalId: !features.enableNationalId,
                  })
                }
                className={`px-3 py-1.5 rounded-xl font-bold shrink-0 cursor-pointer transition-colors ${
                  features.enableNationalId
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
                }`}
              >
                {features.enableNationalId ? 'روشن' : 'خاموش'}
              </button>
            </div>

            {features.enableNationalId && (
              <div className="pt-2.5 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-secondary)]">الزامی بودن کد ملی برای ثبت نهایی:</span>
                <button
                  type="button"
                  disabled={isSavingFeatures}
                  onClick={() =>
                    void handleSaveFeatures({
                      ...features,
                      requireNationalId: !features.requireNationalId,
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    features.requireNationalId
                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                      : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
                  }`}
                >
                  {features.requireNationalId ? 'الزامی' : 'اختیاری'}
                </button>
              </div>
            )}
          </div>

          {/* Email & Postal Code Controls */}
          <div className="p-4 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold text-[var(--text-main)]">فیلد ایمیل با صحت‌سنجی زنده</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    بررسی خودکار ساختار معتبر ایمیل در پنل کاربری و مرحله ثبت آدرس خریدار.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingFeatures}
                onClick={() =>
                  void handleSaveFeatures({
                    ...features,
                    enableEmail: !features.enableEmail,
                  })
                }
                className={`px-3 py-1.5 rounded-xl font-bold shrink-0 cursor-pointer transition-colors ${
                  features.enableEmail
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
                }`}
              >
                {features.enableEmail ? 'روشن' : 'خاموش'}
              </button>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>الزامی بودن کد پستی ۱۰ رقمی در دفترچه آدرس و خرید:</span>
              </div>
              <button
                type="button"
                disabled={isSavingFeatures}
                onClick={() =>
                  void handleSaveFeatures({
                    ...features,
                    requirePostalCode: !features.requirePostalCode,
                  })
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  features.requirePostalCode
                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                    : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
                }`}
              >
                {features.requirePostalCode ? 'الزامی' : 'اختیاری'}
              </button>
            </div>
          </div>
        </div>

        {featureStatus && (
          <div
            className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
              featureStatus.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
            }`}
          >
            {featureStatus.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{featureStatus.text}</span>
          </div>
        )}
      </div>

      <AdminSmsEventSettings />

      {/* SECTION 2: LEGACY SMS GATEWAY — OTP AND OPERATOR-INITIATED DIRECT MESSAGES */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form (7 cols) */}
        <form
          onSubmit={handleSaveSmsConfig}
          className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 shadow-sm text-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">
                ۲. تنظیمات اتصال درگاه پیامک (SMS.ir / کاوه‌نگار / ملی‌پیامک)
              </h3>
            </div>

            <button
              type="button"
              onClick={() => setSmsEnabled((prev) => !prev)}
              className={`px-3 py-1 rounded-xl font-bold cursor-pointer ${
                smsEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
              }`}
            >
              {smsEnabled ? 'ارسال پیامک فعال' : 'ارسال پیامک غیرفعال'}
            </button>
          </div>

          {/* Provider selector */}
          <div className="space-y-1.5">
            <label className="font-bold text-[var(--text-main)] block">سرویس‌دهنده پیامک</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PROVIDER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setProvider(opt.id)}
                  className={`text-right p-3 rounded-xl border transition-colors cursor-pointer ${
                    provider === opt.id
                      ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-bold text-[var(--text-main)]">
                    <span>{opt.title}</span>
                    {opt.badge && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] text-[10px]">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>کلید API سرویس پیامک (x-api-key)</span>
                </label>
                {smsStatus?.hasApiKey && (
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    کلید فعلی ({smsStatus.source === 'env' ? 'Env سرور' : 'ذخیره رمزنگاری‌شده'}):{' '}
                    {smsStatus.maskedApiKey}
                  </span>
                )}
              </div>
              <input
                type="password"
                dir="ltr"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  smsStatus?.hasApiKey
                    ? 'برای تغییر کلید مقدار جدید را وارد کنید (در غیر این صورت خالی بگذارید)'
                    : 'کلید API دریافتی از پنل sms.ir یا سرویس‌دهنده'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
              />
            </div>

            {provider !== 'custom' && (
              <>
                <div className="space-y-1.5">
                  <label className="font-bold text-[var(--text-main)] block">
                    {provider === 'smsir'
                      ? 'شناسه الگوی کد یک‌بارمصرف (OTP)'
                      : 'نام یا شناسه پترن / الگو'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={templateId}
                    onChange={(e) => setTemplateId(e.target.value)}
                    placeholder={provider === 'smsir' ? 'مثلاً 100000' : 'verify-code'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-[var(--text-main)] block">
                    نام پارامتر کد داخل الگو
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={paramName}
                    onChange={(e) => setParamName(e.target.value)}
                    placeholder="Code"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
                  />
                </div>

                {provider === 'smsir' && (
                  <div className="sm:col-span-2 space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3.5">
                    <div className="space-y-1">
                      <div className="font-bold text-[var(--text-main)]">الگوهای جداگانه اطلاع‌رسانی سفارش</div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">برای هر رخداد، یک الگوی خدماتی تأییدشده در SMS.ir بساز و شناسه عددی آن را وارد کن. نام متغیرها باید دقیقاً با همین حروف انگلیسی و همین بزرگ/کوچکی ثبت شود.</p>
                    </div>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)]/40 p-3 space-y-2">
                      <div className="font-bold text-sm text-[var(--text-main)]">رخدادهای اختیاری</div>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">موارد زیر به‌صورت پیش‌فرض خاموش‌اند. فقط رخدادهایی را روشن کن که واقعاً می‌خواهی برای مشتری یا مدیر ارسال شوند. پیام تبلیغاتی همچنان به رضایت صریح جداگانه نیاز دارد.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {NOTIFICATION_EVENT_CATALOG.filter((event) => event.optional).map((event) => (
                          <label key={event.key} className="flex items-start gap-2.5 rounded-lg border border-[var(--border-color)] p-2.5 cursor-pointer">
                            <input type="checkbox" checked={eventEnabled[event.key] ?? event.defaultEnabled} onChange={(e) => setEventEnabled((prev) => ({ ...prev, [event.key]: e.target.checked }))} className="mt-1 h-4 w-4 accent-[var(--accent-primary)]" />
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-[var(--text-main)]">{event.labelFa}</span>
                              <span className="block text-xs text-[var(--text-muted)] leading-relaxed">{event.descriptionFa}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-3">
                      {eventTemplateRows.map((row) => {
                        const field = SMS_EVENT_TEMPLATE_FIELDS.find((item) => item.key === row.event)!;
                        return (
                          <div key={row.id} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-end rounded-xl border border-[var(--border-color)] p-3">
                            <div className="space-y-1.5">
                              <label className="font-bold text-[var(--text-main)] block">کاربرد پیامک</label>
                              <select value={row.event} onChange={(e) => setEventTemplateRows((prev) => prev.map((item) => item.id === row.id ? { ...item, event: e.target.value as SmsTemplateEventKey } : item))} className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-main)]">
                                {SMS_EVENT_TEMPLATE_FIELDS.map((item) => <option key={item.key} value={item.key} disabled={eventTemplateRows.some((other) => other.id !== row.id && other.event === item.key)}>{item.label}</option>)}
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <label className="font-bold text-[var(--text-main)] block">شناسه الگو (Template ID)</label>
                              <input type="text" inputMode="numeric" dir="ltr" value={row.templateId} onChange={(e) => setEventTemplateRows((prev) => prev.map((item) => item.id === row.id ? { ...item, templateId: e.target.value.replace(/[^0-9]/g, '') } : item))} placeholder="مثلاً 100001" className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono" />
                            </div>
                            <button type="button" onClick={() => setEventTemplateRows((prev) => prev.filter((item) => item.id !== row.id))} className="min-h-10 px-3 py-2.5 rounded-xl border border-red-500/30 text-red-600 hover:bg-red-500/10">حذف</button>
                            <p className="sm:col-span-3 text-[10px] text-[var(--text-muted)]" dir="ltr">متغیرهای لازم: {field.variables}</p>
                          </div>
                        );
                      })}
                      <button type="button" onClick={() => {
                        const used = new Set(eventTemplateRows.map((row) => row.event));
                        const next = SMS_EVENT_TEMPLATE_FIELDS.find((field) => !used.has(field.key));
                        if (!next) {
                          setSmsSaveFeedback({ ok: false, text: 'برای همه رخدادهای پشتیبانی‌شده الگو اضافه شده است.' });
                          return;
                        }
                        setEventTemplateRows((prev) => [...prev, { id: `${next.key}-${Date.now()}`, event: next.key, templateId: '' }]);
                      }} disabled={eventTemplateRows.length >= SMS_EVENT_TEMPLATE_FIELDS.length} className="inline-flex min-h-10 items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] text-white font-bold disabled:opacity-50 disabled:cursor-not-allowed">
                        <span aria-hidden="true">＋</span> افزودن الگو
                      </button>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">برای هر کاربرد یک الگوی خدماتی تأییدشده در SMS.ir اضافه کن. هر کاربرد فقط یک الگوی فعال دارد؛ برای کاربردهای بدون الگو، در صورت تنظیم خط اختصاصی، ارسال متنی جایگزین می‌شود.</div>
                  </div>
                )}

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="sms-admin-phone" className="font-bold text-[var(--text-main)] block">شماره موبایل مدیر برای هشدارهای عملیاتی</label>
                  <input id="sms-admin-phone" type="tel" dir="ltr" value={adminPhone} onChange={(e) => setAdminPhone(e.target.value)} placeholder="09123456789" className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] outline-none" />
                  <p className="text-[10px] text-[var(--text-muted)]">رخدادهای مدیریتی علاوه بر پنل مدیریت، به این شماره پیامک می‌شوند.</p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="sms-line-number" className="font-bold text-[var(--text-main)] block">
                    شماره خط اختصاصی (Fallback — جایگزین الگوهای تنظیم‌نشده)
                  </label>
                  <input
                    id="sms-line-number"
                    type="text"
                    dir="ltr"
                    value={lineNumber}
                    onChange={(e) => setLineNumber(e.target.value)}
                    placeholder="30007732000000"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
                  />
                </div>
              </>
            )}

            {provider === 'custom' && (
              <div className="space-y-1.5 sm:col-span-2">
                <label className="font-bold text-[var(--text-main)] block">آدرس وب‌سرویس اختصاصی (HTTPS)</label>
                <input
                  type="url"
                  dir="ltr"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://sms-gateway.example.ir/send"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
                />
              </div>
            )}
          </div>

          {smsSaveFeedback && (
            <div
              className={`p-3 rounded-xl font-bold flex items-center gap-2 border ${
                smsSaveFeedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
              }`}
            >
              {smsSaveFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{smsSaveFeedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>کلیدها با استاندارد AES-256 روی سرور ذخیره می‌شوند و هرگز به مرورگر ارسال نمی‌گردند.</span>
            </span>

            <button
              type="submit"
              disabled={isSavingSms}
              className="px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingSms ? 'در حال ذخیره...' : 'ذخیره تنظیمات درگاه پیامک'}</span>
            </button>
          </div>

          {/* Live Test Box */}
          <div className="pt-4 mt-4 border-t border-[var(--border-color)] space-y-2.5">
            <label className="font-bold text-[var(--text-main)] block">
              تست زنده ارسال کد تایید پیامکی:
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="tel"
                dir="ltr"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="09123456789"
                className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none tabular-nums"
              />
              <button
                type="button"
                disabled={isSendingTest}
                onClick={() => void handleSendTestSms()}
                className="px-4 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-active)] text-[var(--accent-primary)] font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSendingTest ? 'در حال ارسال...' : 'ارسال پیامک آزمایشی'}</span>
              </button>
            </div>
            {testFeedback && (
              <div
                className={`text-xs font-bold ${
                  testFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                }`}
              >
                {testFeedback.text}
              </div>
            )}
          </div>
        </form>

        {/* Step-by-step Persian Guide Card (5 cols) */}
        <div className="lg:col-span-5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 shadow-sm text-xs">
          <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
            <BookOpen className="w-5 h-5 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-bold text-[var(--text-main)]">
              راهنمای گام‌به‌گام اتصال SMS.ir به فروشگاه
            </h3>
          </div>

          <ol className="space-y-3 text-[var(--text-secondary)] leading-[1.8] list-decimal pr-4">
            <li>
              <strong className="text-[var(--text-main)]">دریافت کلید API از پنل sms.ir:</strong> پس از ورود به
              حساب کاربری خود در سایت <span className="font-mono" dir="ltr">sms.ir</span>، وارد بخش{' '}
              <strong className="text-[var(--text-main)]">توسعه‌دهندگان / کلیدهای دسترسی (API Key)</strong> شوید و
              یک کلید جدید بسازید. (در بخش محدودیت IP یا بدون محدودیت بر اساس IP سرور تنظیم کنید).
            </li>
            <li>
              <strong className="text-[var(--text-main)]">ساخت الگوی ارسال سریع (UltraFast Verify):</strong> در منوی{' '}
              <strong className="text-[var(--text-main)]">ارسال سریع / وریفای</strong> پنل sms.ir یک الگو ثبت کنید؛
              برای مثال:
              <div className="mt-1.5 p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]" dir="rtl">
                کد تایید حساب شما در فروشگاه گُردیه: <span dir="ltr">#Code#</span>
              </div>
            </li>
            <li>
              <strong className="text-[var(--text-main)]">وارد کردن شناسه الگو و کلید در همین صفحه:</strong> پس از تایید الگو توسط
              پشتیبانی sms.ir، عدد{' '}
              <strong className="text-[var(--text-main)]">Template ID</strong> را در فیلد «شناسه الگو» و{' '}
              <strong className="text-[var(--text-main)]">API Key</strong> را در فرم سمت راست وارد و ذخیره کنید.
            </li>
            <li>
              <strong className="text-[var(--text-main)]">روش جایگزین با متغیر محیطی سرور (.env):</strong> برای محیط‌های
              تولید می‌توانید مقادیر <span className="font-mono" dir="ltr">SMS_PROVIDER=smsir</span>،{' '}
              <span className="font-mono" dir="ltr">SMSIR_API_KEY</span> و{' '}
              <span className="font-mono" dir="ltr">SMSIR_TEMPLATE_ID</span> را مستقیم در متغیرهای محیطی سرور
              قرار دهید تا بدون ذخیره در دیتابیس نیز فعال شود.
            </li>
          </ol>
        </div>
      </div>

      {/* SECTION 3: PAYMENT GATEWAY (ZARINPAL / ZIBAL / IDPAY / SANDBOX) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSavePaymentConfig}
          className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 shadow-sm text-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">
                ۳. تنظیمات درگاه پرداخت آنلاین (زرین‌پال، زیبال، آیدی‌پی)
              </h3>
            </div>

            <button
              type="button"
              onClick={() => setPaymentEnabled((prev) => !prev)}
              className={`px-3 py-1 rounded-xl font-bold cursor-pointer ${
                paymentEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
              }`}
            >
              {paymentEnabled ? 'درگاه فعال' : 'درگاه غیرفعال'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PAYMENT_PROVIDER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaymentProvider(opt.id)}
                className={`text-right p-3 rounded-xl border transition-colors cursor-pointer ${
                  paymentProvider === opt.id
                    ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-bold text-[var(--text-main)]">
                  <span>{opt.title}</span>
                  {opt.badge && (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] text-[10px]">
                      {opt.badge}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>

          {paymentProvider !== 'sandbox' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>کد پذیرنده / Merchant ID درگاه</span>
                  </label>
                  {paymentStatus?.hasMerchantId && (
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      مقدار فعلی ({paymentStatus.source === 'env' ? 'Env سرور' : 'رمزنگاری‌شده'}):{' '}
                      {paymentStatus.maskedMerchantId}
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  dir="ltr"
                  value={merchantIdInput}
                  onChange={(e) => setMerchantIdInput(e.target.value)}
                  placeholder={
                    paymentStatus?.hasMerchantId
                      ? 'برای تغییر کد مرچنت مقدار جدید را وارد کنید (در غیر این صورت خالی بگذارید)'
                      : 'مثلاً کد ۳۶ کاراکتری Merchant ID از پنل زرین‌پال یا API Key آیدی‌پی'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-main)] block">
                  آدرس بازگشت از بانک (Callback URL — اختیاری)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={paymentCallbackUrl}
                  onChange={(e) => setPaymentCallbackUrl(e.target.value)}
                  placeholder="https://yourdomain.ir/?payment_callback=1"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none font-mono"
                />
              </div>

              <div className="space-y-1.5 flex flex-col justify-end">
                <button
                  type="button"
                  onClick={() => setPaymentSandbox((prev) => !prev)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border font-bold cursor-pointer transition-colors ${
                    paymentSandbox
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {paymentSandbox ? 'حالت تستی درگاه (Sandbox) روشن است' : 'حالت واقعی پرداخت (Production Live)'}
                </button>
              </div>
            </div>
          )}

          {paymentSaveFeedback && (
            <div
              className={`p-3 rounded-xl font-bold flex items-center gap-2 border ${
                paymentSaveFeedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
              }`}
            >
              {paymentSaveFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{paymentSaveFeedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              وضعیت فعلی:{' '}
              <strong className="text-[var(--text-main)]">
                {paymentStatus?.configured
                  ? `متصل (${paymentStatus.provider}${paymentStatus.sandbox ? ' - Sandbox' : ' - Live'})`
                  : 'شبیه‌ساز داخلی تسویه حساب فعال است (بدون انتقال بانکی)'}
              </strong>
            </span>

            <button
              type="submit"
              disabled={isSavingPayment}
              className="px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingPayment ? 'در حال ذخیره...' : 'ذخیره تنظیمات درگاه پرداخت'}</span>
            </button>
          </div>
        </form>

        {/* Step-by-step Payment & Loader Inspection Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm text-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-[var(--border-color)]">
              <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">
                معماری پرداخت و امنیت تایید تراکنش
              </h3>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-[1.85]">
              موتور تراکنش گُردیه (<span className="font-mono" dir="ltr">PaymentStateMachine</span>) از کلید یکتا
              (Idempotency Key)، بررسی امضای HMAC و تطبیق دقیق مبلغ سرور پشتیبانی می‌کند تا هیچ پرداختی تکراری یا با دستکاری مبلغ تایید نشود. تا قبل از وارد کردن Merchant ID رسمی، سیستم در حالت شبیه‌ساز امن کار می‌کند و با ثبت مرچنت زرین‌پال/زیبال/آیدی‌پی به درگاه واقعی متصل می‌شود.
            </p>
          </div>

          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 shadow-sm text-xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-[var(--accent-primary)]" />
                <h3 className="text-sm font-bold text-[var(--text-main)]">
                  ۴. تست و بررسی صفحه لودینگ گُردیه
                </h3>
              </div>
              {onPreviewLoader && (
                <button
                  type="button"
                  onClick={onPreviewLoader}
                  className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer shadow-sm"
                >
                  مشاهده پیش‌نمایش تمام‌صفحه
                </button>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-[1.85]">
              به‌دلیل سبک بودن صفحه و پریلود لوگوی WebP، لودینگ اولیه در کمتر از نیم‌ثانیه محو می‌شود. برای دیدن دقیق انیمیشن طاق ایرانی و متن زیر آن، دکمه بالا را بزنید یا به انتهای آدرس سایت پارامتر{' '}
              <span className="font-mono font-bold text-[var(--text-main)]" dir="ltr">?preview_loader=1</span> اضافه کنید.
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 5–7: MARKETPLACES (TOROB, EMALLS, DIGIKALA) & SOCIAL AUTO-PUBLISH */}
      <MarketplaceAndSocialSettings onAuthRequired={() => setAuthRequired(true)} />

      {/* SECTION 8: LIVE SUPPORT TICKETS INBOX & NEWSLETTER SUBSCRIBERS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">
                صندوق تیکت‌ها و پیام‌های تماس با ما ({toPersianDigits(supportTickets.length)})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshInbox()}
              disabled={inboxLoading}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
              <span>به‌روزرسانی</span>
            </button>
          </div>

          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)]">
              مدیریت کامل چت زنده، تیکت‌های ارجاع‌شده، تصمیمات مالک، گزارش‌های خطا، تنظیمات دستیار هوشمند و اسناد حقوقی در بخش{' '}
              <strong className="text-[var(--text-main)]">مرکز پشتیبانی و چت</strong> در منوی کناری در دسترس است.
            </span>
            <a
              href="/admin?tab=support_center"
              className="px-3 py-1 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold hover:opacity-90 transition-opacity"
            >
              ورود به مرکز پشتیبانی و چت
            </a>
          </div>

          {inboxNotice && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold ${
                inboxNotice.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
              }`}
            >
              {inboxNotice.text}
            </div>
          )}

          {supportTickets.length === 0 ? (
            <div className="p-6 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)]">
              هنوز تیکت یا پیام پشتیبانی از سمت کاربران ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-3">
              {supportTickets.map((tkt) => {
                const draft = ticketReplyDrafts[tkt.id] ?? tkt.adminReply ?? '';
                const isSaving = savingTicketId === tkt.id;
                return (
                  <div
                    key={tkt.id}
                    className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[var(--accent-text)]">{tkt.ticketNumber}</span>
                        <span className="font-bold text-[var(--text-main)]">{tkt.subject}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={tkt.status}
                          disabled={isSaving}
                          onChange={(e) =>
                            void handleUpdateTicket(
                              tkt.id,
                              e.target.value as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED',
                              draft
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] font-bold text-[var(--text-main)]"
                        >
                          <option value="OPEN">باز</option>
                          <option value="IN_PROGRESS">در دست بررسی</option>
                          <option value="RESOLVED">پاسخ داده‌شده</option>
                        </select>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {new Date(tkt.createdAt).toLocaleDateString('fa-IR')}
                        </span>
                      </div>
                    </div>

                    <p className="text-[var(--text-secondary)] leading-[1.8]">{tkt.message}</p>

                    {(tkt.name || tkt.contact) && (
                      <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap gap-3">
                        {tkt.name && <span>فرستنده: {tkt.name}</span>}
                        {tkt.contact && <span dir="ltr">راه تماس: {tkt.contact}</span>}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) =>
                          setTicketReplyDrafts((prev) => ({ ...prev, [tkt.id]: e.target.value }))
                        }
                        placeholder="پاسخ کارشناس برای نمایش در استعلام کد تیکت..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] focus:border-[var(--accent-primary)] outline-none"
                      />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleUpdateTicket(tkt.id, 'RESOLVED', draft)}
                        className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold cursor-pointer shrink-0"
                      >
                        {isSaving ? 'در حال ثبت...' : 'ثبت پاسخ'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
            <div className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold text-[var(--text-main)]">
                مشترکین خبرنامه ({toPersianDigits(newsletterSubscribers.length)})
              </h3>
            </div>
          </div>

          {newsletterSubscribers.length === 0 ? (
            <div className="p-5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)]">
              هنوز ایمیلی از خبرنامه فوتر ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {newsletterSubscribers.map((sub) => (
                <div
                  key={sub.email}
                  className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-[var(--text-main)] truncate" dir="ltr">
                    {sub.email}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {new Date(sub.subscribedAt).toLocaleDateString('fa-IR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
