import React, { useState, useEffect } from 'react';
import {
  User,
  Package,
  ChevronLeft,
  CheckCircle2,
  ShieldCheck,
  Lock,
  Download,
  Trash2,
  Eye,
  ArrowRight,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Clock,
  MapPin,
  Mail,
  CreditCard,
  Send,
  Star,
  Edit3,
  AlertCircle,
  Home,
  RotateCcw,
  Heart,
  Wallet,
} from 'lucide-react';
import { CanonicalProduct, Currency } from '../../../types';
import { formatCurrency } from '../../../utils';
import { SupportChatConversation } from '../SupportChatConversation';
import {
  CustomerAddress,
  DEFAULT_STORE_FEATURE_SETTINGS,
  IRANIAN_PROVINCES,
  StoreFeatureSettings,
  containsProfanityOrAbuse,
  isValidEmail,
  isValidIranianNationalId,
  isValidIranianPostalCode,
  normalizeDigits,
  validateSafePreferredName,
} from '../../../utils/iranianValidators';
import {
  ConversationalTurnOptions,
  CustomerAccount,
  SupportChatSession,
  SupportTicketRecord,
  SUPPORT_UPDATED_EVENT,
  createFreshSession,
  fetchAndMergeSessions,
  fetchCustomerTickets,
  fetchStoreFeatureSettings,
  getCachedCustomerAccount,
  getCustomerAuthHeaders,
  getLocalSessionsForPhone,
  getSavedSupportPhone,
  identifyCustomerAccount,
  isValidIranianPhone,
  normalizeIranianPhone,
  pollSupportSession,
  processConversationalTurn,
  replyToSupportTicket,
  requestOtpCode,
  saveSessionLocallyAndRemote,
  setGuestPhoneToken,
  setSavedSupportPhone,
  stripChatMarkdown,
  toPersianDigits,
  updateCustomerProfile,
  verifyOtpCode,
} from '../../../utils/supportChatStore';
import { openCookieConsentModal } from '../../../utils/cookieConsent';
import { SiteConfig, INITIAL_SITE_CONFIG, pickSiteText } from '../../../utils/cmsStore';
import { SiteTextBlocksRenderer } from '../SiteTextBlocksRenderer';

interface UserDashboardPageProps {
  products: CanonicalProduct[];
  currency: Currency;
  onSelectProduct: (product: CanonicalProduct) => void;
  onAddToCart: (product: CanonicalProduct) => void;
  onBackToHome: () => void;
  initialTab?: 'overview' | 'orders' | 'chats' | 'profile' | 'addresses' | 'privacy' | 'wishlist' | 'wallet';
  siteConfig?: SiteConfig;
}

export const UserDashboardPage: React.FC<UserDashboardPageProps> = ({
  products,
  currency,
  onSelectProduct,
  onAddToCart,
  onBackToHome,
  initialTab = 'overview',
  siteConfig,
}) => {
  const dt = siteConfig?.dashboardTexts;
  const defDt = INITIAL_SITE_CONFIG.dashboardTexts!;
  const pageTitle = pickSiteText(dt?.pageTitle, defDt.pageTitle);
  const pageSubtitle = pickSiteText(dt?.pageSubtitle, defDt.pageSubtitle);
  const backToHomeLabel = pickSiteText(dt?.backToHomeLabel, defDt.backToHomeLabel);

  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'chats' | 'profile' | 'addresses' | 'privacy' | 'wishlist' | 'wallet'>(
    initialTab
  );
  const [orderSubFilter, setOrderSubFilter] = useState<'all' | 'processing' | 'delivered' | 'cancelled'>('all');
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<any | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [featureSettings, setFeatureSettings] = useState<StoreFeatureSettings>(
    DEFAULT_STORE_FEATURE_SETTINGS
  );
  const [wishlistItems, setWishlistItems] = useState<Array<{ productId: string; variantId?: string; createdAt?: string }>>([]);
  const [commerceWallet, setCommerceWallet] = useState<{ availableBalance: number; reservedBalance: number; history: any[] } | null>(null);
  const [commerceLoading, setCommerceLoading] = useState(false);
  const [commerceError, setCommerceError] = useState<string | null>(null);

  // Clean up any legacy raw PII key from earlier versions
  useEffect(() => {
    try {
      localStorage.removeItem('commerce_os_last_customer');
    } catch {}
  }, []);

  // Persistent Support Chat & Customer Account State
  const [supportPhone, setSupportPhone] = useState<string>(() => getSavedSupportPhone());
  const [supportPhoneInput, setSupportPhoneInput] = useState<string>(() => getSavedSupportPhone());
  const [supportPhoneError, setSupportPhoneError] = useState<string>('');
  const [isEditingSupportPhone, setIsEditingSupportPhone] = useState<boolean>(false);
  const [customerAccount, setCustomerAccount] = useState<CustomerAccount | null>(() => {
    const p = getSavedSupportPhone();
    return p ? getCachedCustomerAccount(p) : null;
  });

  // Profile Form State
  const [preferredNameInput, setPreferredNameInput] = useState<string>(() => {
    const p = getSavedSupportPhone();
    return p ? getCachedCustomerAccount(p)?.preferredName || '' : '';
  });
  const [fullNameInput, setFullNameInput] = useState<string>(() => {
    const p = getSavedSupportPhone();
    return p ? getCachedCustomerAccount(p)?.fullName || '' : '';
  });
  const [emailInput, setEmailInput] = useState<string>(() => {
    const p = getSavedSupportPhone();
    return p ? getCachedCustomerAccount(p)?.email || '' : '';
  });
  const [nationalIdInput, setNationalIdInput] = useState<string>(() => {
    const p = getSavedSupportPhone();
    return p ? getCachedCustomerAccount(p)?.nationalId || '' : '';
  });
  const [profileError, setProfileError] = useState<string>('');
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);

  // OTP Upgrade Flow State
  const [otpPanelOpen, setOtpPanelOpen] = useState<boolean>(false);
  const [otpRequested, setOtpRequested] = useState<boolean>(false);
  const [otpCodeInput, setOtpCodeInput] = useState<string>('');
  const [otpSending, setOtpSending] = useState<boolean>(false);
  const [otpVerifying, setOtpVerifying] = useState<boolean>(false);
  const [otpFeedback, setOtpFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Address Book State
  const [addresses, setAddresses] = useState<CustomerAddress[]>(() => {
    const p = getSavedSupportPhone();
    return (p ? getCachedCustomerAccount(p)?.addresses : undefined) || [];
  });
  const [isAddressFormOpen, setIsAddressFormOpen] = useState<boolean>(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState('خانه');
  const [addrRecipientName, setAddrRecipientName] = useState('');
  const [addrRecipientPhone, setAddrRecipientPhone] = useState('');
  const [addrProvince, setAddrProvince] = useState('تهران');
  const [addrCity, setAddrCity] = useState('تهران');
  const [addrLine, setAddrLine] = useState('');
  const [addrPlaque, setAddrPlaque] = useState('');
  const [addrUnit, setAddrUnit] = useState('');
  const [addrPostalCode, setAddrPostalCode] = useState('');
  const [addrIsDefault, setAddrIsDefault] = useState(true);
  const [addrFormError, setAddrFormError] = useState('');
  const [isSavingAddress, setIsSavingAddress] = useState(false);

  const [supportSessions, setSupportSessions] = useState<SupportChatSession[]>(() => {
    const p = getSavedSupportPhone();
    return p ? getLocalSessionsForPhone(p) : [];
  });
  const [activeChatSessionId, setActiveChatSessionId] = useState<string>('');
  const [isLoadingChats, setIsLoadingChats] = useState<boolean>(false);
  const [isChatTyping, setIsChatTyping] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string>('');

  // Registration Mode & 3-Consent State
  const [authGateMode, setAuthGateMode] = useState<'login' | 'register'>('login');
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAcceptTerms, setRegAcceptTerms] = useState(false);
  const [regAcceptPrivacy, setRegAcceptPrivacy] = useState(false);
  const [regAcceptMarketing, setRegAcceptMarketing] = useState(false);
  const [regSubmitting, setRegSubmitting] = useState(false);

  // Privacy Tab Consents & Ticket Deletion Request State
  const [marketingSmsConsent, setMarketingSmsConsent] = useState(false);
  const [marketingEmailConsent, setMarketingEmailConsent] = useState(false);
  const [consentsLoading, setConsentsLoading] = useState(false);
  const [consentsSaving, setConsentsSaving] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionSubmitting, setDeletionSubmitting] = useState(false);
  const [deletionResult, setDeletionResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!supportPhone || (activeTab !== "wishlist" && activeTab !== "wallet")) return;
    let cancelled = false;
    const loadCustomerCommerce = async () => {
      setCommerceLoading(true);
      setCommerceError(null);
      try {
        const endpoint = activeTab === "wishlist"
          ? "/api/v1/customer/commerce/wishlist"
          : "/api/v1/customer/commerce/wallet";
        const response = await fetch(endpoint, { headers: getCustomerAuthHeaders({}, supportPhone) });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok) {
          setCommerceError(response.status === 401
            ? "برای مشاهده این بخش، ابتدا با کد یک‌بارمصرف وارد حساب مشتری شوید."
            : data?.error || "دریافت اطلاعات با خطا مواجه شد.");
          return;
        }
        if (activeTab === "wishlist") {
          setWishlistItems(Array.isArray(data?.items) ? data.items : []);
        } else if (data?.wallet) {
          setCommerceWallet(data.wallet);
        }
      } catch {
        if (!cancelled) setCommerceError("ارتباط با سرویس حساب مشتری برقرار نشد.");
      } finally {
        if (!cancelled) setCommerceLoading(false);
      }
    };
    void loadCustomerCommerce();
    return () => { cancelled = true; };
  }, [activeTab, supportPhone]);

  useEffect(() => {
    void fetchStoreFeatureSettings().then(setFeatureSettings);
  }, []);

  const syncAccountToLocalForm = (account: CustomerAccount | null) => {
    if (!account) return;
    setCustomerAccount(account);
    if (account.preferredName !== undefined) setPreferredNameInput(account.preferredName || '');
    if (account.fullName !== undefined) setFullNameInput(account.fullName || '');
    if (account.email !== undefined) setEmailInput(account.email || '');
    if (account.nationalId !== undefined) setNationalIdInput(account.nationalId || '');
    if (Array.isArray(account.addresses)) setAddresses(account.addresses);
  };

  const [customerTickets, setCustomerTickets] = useState<SupportTicketRecord[]>([]);
  const [ticketReplyDrafts, setTicketReplyDrafts] = useState<Record<string, string>>({});
  const [replyingTicketId, setReplyingTicketId] = useState<string | null>(null);

  const loadChatsForPhone = async (phone: string) => {
    if (!isValidIranianPhone(phone)) return;
    setIsLoadingChats(true);
    try {
      const [{ account }, merged, ordersRes, ticketsList] = await Promise.all([
        identifyCustomerAccount(phone),
        fetchAndMergeSessions(phone),
        fetch(`/api/v1/customer/orders?phone=${encodeURIComponent(phone)}`, {
          headers: getCustomerAuthHeaders({}, phone),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetchCustomerTickets(phone),
      ]);
      syncAccountToLocalForm(account);
      setCustomerTickets(ticketsList);
      if (ordersRes?.success && Array.isArray(ordersRes.orders) && ordersRes.orders.length > 0) {
        setOrders(
          ordersRes.orders.map((o: any) => ({
            id: o.id || o.orderNumber,
            orderNumber: o.orderNumber || o.id,
            date: o.createdAt ? String(o.createdAt) : 'ثبت‌شده',
            status: o.status || 'PENDING_PAYMENT',
            trackingCode: o.carrierTrackingCode || o.trackingCode || null,
            carrierName: o.carrierName || o.fulfillment?.carrierName || undefined,
            totalAmount: Number(o.totalAmount || 0),
            items: Array.isArray(o.items) ? o.items : [],
          }))
        );
      }
      if (merged.length > 0) {
        setSupportSessions(merged);
        setActiveChatSessionId((prev) =>
          prev && merged.some((s) => s.id === prev) ? prev : merged[0].id
        );
      } else {
        setSupportSessions([]);
        setActiveChatSessionId('');
      }
    } finally {
      setIsLoadingChats(false);
    }
  };

  useEffect(() => {
    if (supportPhone && isValidIranianPhone(supportPhone)) {
      void loadChatsForPhone(supportPhone);
    }
  }, [supportPhone]);

  useEffect(() => {
    const onSync = () => {
      const saved = getSavedSupportPhone();
      if (saved && saved !== supportPhone && !isEditingSupportPhone) {
        setSupportPhone(saved);
        setSupportPhoneInput(saved);
      }
      if (saved) {
        const cachedAcc = getCachedCustomerAccount(saved);
        syncAccountToLocalForm(cachedAcc);
        const latest = getLocalSessionsForPhone(saved);
        setSupportSessions(latest);
        if (latest.length > 0) {
          setActiveChatSessionId((prev) =>
            prev && latest.some((s) => s.id === prev) ? prev : latest[0].id
          );
        }
      }
    };
    window.addEventListener(SUPPORT_UPDATED_EVENT, onSync);
    return () => window.removeEventListener(SUPPORT_UPDATED_EVENT, onSync);
  }, [supportPhone, isEditingSupportPhone]);

  const handleVerifySupportPhone = async (raw: string) => {
    const normalized = normalizeIranianPhone(raw);
    if (!isValidIranianPhone(normalized)) {
      setSupportPhoneError('لطفاً شماره موبایل معتبر ۱۱ رقمی (مانند ۰۹۱۲۳۴۵۶۷۸۹) وارد کنید.');
      return;
    }
    setSupportPhoneError('');
    setChatError('');
    setSavedSupportPhone(normalized);
    setSupportPhone(normalized);
    setSupportPhoneInput(normalized);
    setIsEditingSupportPhone(false);
    await loadChatsForPhone(normalized);
  };

  const handleRegisterCustomer = async () => {
    const normalized = normalizeIranianPhone(supportPhoneInput);
    if (!isValidIranianPhone(normalized)) {
      setSupportPhoneError('لطفاً شماره موبایل معتبر ۱۱ رقمی (مانند ۰۹۱۲۳۴۵۶۷۸۹) وارد کنید.');
      return;
    }
    if (!regAcceptTerms) {
      setSupportPhoneError('پذیرش «شرایط استفاده از خدمات گوردیه» برای ثبت‌نام الزامی است.');
      return;
    }
    if (!regAcceptPrivacy) {
      setSupportPhoneError('تایید جمع‌آوری و پردازش اطلاعات ضروری مطابق «سیاست حریم خصوصی» الزامی است.');
      return;
    }
    const cleanEmail = regEmail.trim();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      setSupportPhoneError('فرمت ایمیل واردشده معتبر نیست.');
      return;
    }

    setSupportPhoneError('');
    setRegSubmitting(true);
    try {
      const res = await fetch('/api/v1/customer/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          fullName: regFullName.trim(),
          email: cleanEmail,
          acceptTerms: regAcceptTerms,
          acceptPrivacy: regAcceptPrivacy,
          acceptMarketing: regAcceptMarketing,
          acceptMarketingSms: regAcceptMarketing,
          acceptMarketingEmail: regAcceptMarketing,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSupportPhoneError(data?.error || 'ثبت‌نام با خطا مواجه شد.');
        return;
      }
      if (typeof data?.guestToken === 'string') {
        setGuestPhoneToken(normalized, data.guestToken);
      }
      setSavedSupportPhone(normalized);
      setSupportPhone(normalized);
      setSupportPhoneInput(normalized);
      setIsEditingSupportPhone(false);
      await loadChatsForPhone(normalized);
      showToast('حساب کاربری شما با ثبت رضایت‌های قانونی ایجاد شد.');
    } catch {
      setSupportPhoneError('خطا در برقراری ارتباط با سرور برای ثبت‌نام.');
    } finally {
      setRegSubmitting(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'privacy' || !supportPhone || !isValidIranianPhone(supportPhone)) return;
    setConsentsLoading(true);
    fetch(`/api/v1/customer/consents?phone=${encodeURIComponent(supportPhone)}`, {
      headers: getCustomerAuthHeaders({}, supportPhone),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.consents)) {
          const sms = data.consents.find((c: any) => c.category === 'MARKETING_SMS');
          const email = data.consents.find((c: any) => c.category === 'MARKETING_EMAIL');
          setMarketingSmsConsent(Boolean(sms?.accepted));
          setMarketingEmailConsent(Boolean(email?.accepted));
        }
      })
      .catch(() => {})
      .finally(() => setConsentsLoading(false));
  }, [activeTab, supportPhone]);

  const handleSaveMarketingConsents = async (nextSms: boolean, nextEmail: boolean) => {
    if (!supportPhone) return;
    setConsentsSaving(true);
    try {
      const res = await fetch('/api/v1/customer/consents', {
        method: 'PUT',
        headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, supportPhone),
        body: JSON.stringify({
          phone: supportPhone,
          marketingSms: nextSms,
          marketingEmail: nextEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setMarketingSmsConsent(nextSms);
        setMarketingEmailConsent(nextEmail);
        showToast('تنظیمات اطلاع‌رسانی تبلیغاتی با موفقیت به‌روزرسانی شد.');
      } else {
        showToast(data?.error || 'ذخیره تنظیمات تبلیغاتی ناموفق بود.');
      }
    } finally {
      setConsentsSaving(false);
    }
  };

  const handleSubmitDeletionTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportPhone || deletionReason.trim().length < 6) {
      setDeletionResult({
        ok: false,
        text: 'لطفاً شرح درخواست بررسی یا حذف حساب/داده‌ها را (حداقل ۶ کاراکتر) بنویسید.',
      });
      return;
    }
    setDeletionSubmitting(true);
    setDeletionResult(null);
    try {
      const res = await fetch('/api/v1/support/tickets', {
        method: 'POST',
        headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, supportPhone),
        body: JSON.stringify({
          phone: supportPhone,
          source: 'DELETION_REQUEST',
          category: 'privacy',
          subject: 'درخواست بررسی یا حذف حساب کاربری و داده‌ها',
          message: deletionReason.trim(),
          customerName: customerAccount?.fullName || customerAccount?.preferredName || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeletionResult({ ok: false, text: data?.error || 'ثبت درخواست ناموفق بود.' });
        return;
      }
      setDeletionReason('');
      setDeletionResult({
        ok: true,
        text: `درخواست شما با شماره تیکت ${data.ticketNumber} ثبت شد و توسط تیم پشتیبانی و حفظ حریم خصوصی بررسی می‌شود.`,
      });
    } catch {
      setDeletionResult({ ok: false, text: 'خطا در ارتباط با سرور برای ثبت تیکت.' });
    } finally {
      setDeletionSubmitting(false);
    }
  };

  const handleStartNewPanelChat = async () => {
    if (!supportPhone) return;
    setChatError('');
    const account = customerAccount || getCachedCustomerAccount(supportPhone);
    const fresh = createFreshSession(supportPhone, account);
    const updated = await saveSessionLocallyAndRemote(fresh);
    setSupportSessions(updated);
    setActiveChatSessionId(fresh.id);
  };

  const handleSendOtpForAccount = async () => {
    const targetPhone = supportPhone || '';
    if (!isValidIranianPhone(targetPhone)) {
      setOtpFeedback({ ok: false, text: 'ابتدا شماره موبایل معتبر خود را ثبت کنید.' });
      return;
    }
    setOtpSending(true);
    setOtpFeedback(null);
    try {
      const res = await requestOtpCode(targetPhone);
      if (res.ok) {
        setOtpRequested(true);
        setOtpFeedback({
          ok: true,
          text: `کد تایید ۶ رقمی به شماره ${toPersianDigits(targetPhone)} ارسال شد.`,
        });
      } else {
        setOtpFeedback({
          ok: false,
          text:
            res.error ||
            'درگاه ارسال پیامک در حال حاضر پیکربندی نشده است؛ لطفاً با پشتیبانی ۰۹۹۸۱۰۶۲۱۰ تماس بگیرید.',
        });
      }
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyAccountOtp = async () => {
    const targetPhone = supportPhone || '';
    const digits = normalizeDigits(otpCodeInput).replace(/\D/g, '');
    if (!digits || digits.length < 4) {
      setOtpFeedback({ ok: false, text: 'لطفاً کد تایید پیامکی دریافتی را وارد کنید.' });
      return;
    }
    setOtpVerifying(true);
    setOtpFeedback(null);
    try {
      const res = await verifyOtpCode(targetPhone, digits);
      if (res.ok && res.account) {
        syncAccountToLocalForm(res.account);
        setOtpPanelOpen(false);
        setOtpRequested(false);
        setOtpCodeInput('');
        showToast('حساب کاربری شما با موفقیت تایید شد.');
      } else {
        setOtpFeedback({ ok: false, text: res.error || 'کد تایید نادرست یا منقضی است.' });
      }
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleSaveProfile = async () => {
    const targetPhone = supportPhone || '';
    if (!isValidIranianPhone(targetPhone)) {
      showToast('ابتدا شماره موبایل خود را ثبت کنید.');
      return;
    }
    setProfileError('');
    const cleanPreferredRaw = preferredNameInput.trim();
    let finalPreferredName = cleanPreferredRaw;
    if (cleanPreferredRaw.length > 0) {
      const prefCheck = validateSafePreferredName(cleanPreferredRaw);
      if (!prefCheck.ok) {
        setProfileError(prefCheck.reason || 'نام دلخواه واردشده مجاز یا محترمانه نیست.');
        return;
      }
      finalPreferredName = prefCheck.cleaned;
    }

    const cleanFull = fullNameInput.trim();
    if (cleanFull.length > 0 && containsProfanityOrAbuse(cleanFull)) {
      setProfileError('نام و نام خانوادگی واردشده حاوی عبارات نامناسب یا غیرمجاز است.');
      return;
    }

    const cleanEmail = emailInput.trim();
    if (featureSettings.enableEmail && cleanEmail.length > 0 && !isValidEmail(cleanEmail)) {
      setProfileError('فرمت آدرس ایمیل واردشده معتبر نیست (مثال: name@example.com).');
      return;
    }

    const cleanNationalId = normalizeDigits(nationalIdInput).replace(/[\s\-]/g, '');
    if (featureSettings.enableNationalId) {
      if (featureSettings.requireNationalId && !cleanNationalId) {
        setProfileError('تکمیل فیلد کد ملی طبق تنظیمات فروشگاه الزامی است.');
        return;
      }
      if (cleanNationalId.length > 0 && !isValidIranianNationalId(cleanNationalId)) {
        setProfileError('کد ملی باید ۱۰ رقم و مطابق الگوریتم رسمی صحت‌سنجی کد ملی ایران باشد.');
        return;
      }
    }

    setIsSavingProfile(true);
    try {
      const res = await updateCustomerProfile(targetPhone, {
        ...(finalPreferredName ? { preferredName: finalPreferredName } : {}),
        fullName: cleanFull,
        ...(featureSettings.enableEmail ? { email: cleanEmail } : {}),
        ...(featureSettings.enableNationalId ? { nationalId: cleanNationalId } : {}),
      });
      if (!res.ok) {
        setProfileError(res.error || 'خطا در ذخیره اطلاعات کاربری.');
        return;
      }
      if (res.account) {
        syncAccountToLocalForm(res.account);
      }
      showToast('مشخصات حساب کاربری با موفقیت در سرور ذخیره شد.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const openNewAddressForm = () => {
    setEditingAddressId(null);
    setAddrLabel('خانه');
    setAddrRecipientName(fullNameInput || preferredNameInput || '');
    setAddrRecipientPhone(supportPhone || '');
    setAddrProvince('تهران');
    setAddrCity('تهران');
    setAddrLine('');
    setAddrPlaque('');
    setAddrUnit('');
    setAddrPostalCode('');
    setAddrIsDefault(addresses.length === 0);
    setAddrFormError('');
    setIsAddressFormOpen(true);
  };

  const openEditAddressForm = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    setAddrLabel(addr.label);
    setAddrRecipientName(addr.recipientName);
    setAddrRecipientPhone(addr.recipientPhone);
    setAddrProvince(addr.province);
    setAddrCity(addr.city);
    setAddrLine(addr.addressLine);
    setAddrPlaque(addr.plaque || '');
    setAddrUnit(addr.unit || '');
    setAddrPostalCode(addr.postalCode);
    setAddrIsDefault(Boolean(addr.isDefault));
    setAddrFormError('');
    setIsAddressFormOpen(true);
  };

  const handleSaveAddress = async () => {
    const targetPhone = supportPhone || '';
    if (!isValidIranianPhone(targetPhone)) {
      setAddrFormError('ابتدا شماره موبایل (نام کاربری) خود را در حساب کاربری وارد کنید.');
      return;
    }
    if (addrRecipientName.trim().length < 2) {
      setAddrFormError('لطفاً نام و نام خانوادگی تحویل‌گیرنده را وارد کنید.');
      return;
    }
    const cleanRecPhone = normalizeIranianPhone(addrRecipientPhone);
    if (!isValidIranianPhone(cleanRecPhone)) {
      setAddrFormError('شماره موبایل تحویل‌گیرنده باید ۱۱ رقم معتبر باشد.');
      return;
    }
    if (addrLine.trim().length < 5) {
      setAddrFormError('لطفاً نشانی دقیق خیابان و کوچه را کامل‌تر وارد کنید.');
      return;
    }
    const cleanPostal = normalizeDigits(addrPostalCode).replace(/[\s\-]/g, '');
    if ((featureSettings.requirePostalCode || cleanPostal.length > 0) && !isValidIranianPostalCode(cleanPostal)) {
      setAddrFormError('کد پستی باید ۱۰ رقم معتبر بدون خط تیره (غیرتکراری و بدون صفر یا ۲ در ابتدا) باشد.');
      return;
    }

    const newItem: CustomerAddress = {
      id: editingAddressId || `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: addrLabel.trim() || 'آدرس من',
      recipientName: addrRecipientName.trim(),
      recipientPhone: cleanRecPhone,
      province: addrProvince.trim() || 'تهران',
      city: addrCity.trim() || 'تهران',
      addressLine: addrLine.trim(),
      postalCode: cleanPostal,
      plaque: addrPlaque.trim() || undefined,
      unit: addrUnit.trim() || undefined,
      isDefault: addrIsDefault,
    };

    let nextList = editingAddressId
      ? addresses.map((a) => (a.id === editingAddressId ? newItem : a))
      : [newItem, ...addresses];

    if (newItem.isDefault) {
      nextList = nextList.map((a) => ({ ...a, isDefault: a.id === newItem.id }));
    } else if (!nextList.some((a) => a.isDefault) && nextList.length > 0) {
      nextList[0] = { ...nextList[0], isDefault: true };
    }

    setIsSavingAddress(true);
    setAddrFormError('');
    try {
      const res = await updateCustomerProfile(targetPhone, { addresses: nextList });
      if (!res.ok) {
        setAddrFormError(res.error || 'خطا در ذخیره آدرس.');
        return;
      }
      if (res.account) {
        syncAccountToLocalForm(res.account);
      } else {
        setAddresses(nextList);
      }
      setIsAddressFormOpen(false);
      showToast('آدرس در دفترچه آدرس‌های حساب کاربری ذخیره شد.');
    } finally {
      setIsSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (addrId: string) => {
    const targetPhone = supportPhone || '';
    if (!isValidIranianPhone(targetPhone)) return;
    let nextList = addresses.filter((a) => a.id !== addrId);
    if (nextList.length > 0 && !nextList.some((a) => a.isDefault)) {
      nextList = [{ ...nextList[0], isDefault: true }, ...nextList.slice(1)];
    }
    const res = await updateCustomerProfile(targetPhone, { addresses: nextList });
    if (res.ok && res.account) {
      syncAccountToLocalForm(res.account);
      showToast('آدرس از دفترچه آدرس‌ها حذف شد.');
    }
  };

  const handleSetDefaultAddress = async (addrId: string) => {
    const targetPhone = supportPhone || '';
    if (!isValidIranianPhone(targetPhone)) return;
    const nextList = addresses.map((a) => ({ ...a, isDefault: a.id === addrId }));
    const res = await updateCustomerProfile(targetPhone, { addresses: nextList });
    if (res.ok && res.account) {
      syncAccountToLocalForm(res.account);
      showToast('آدرس پیش‌فرض تحویل بروزرسانی شد.');
    }
  };

  const activeChatSession: SupportChatSession | null =
    supportSessions.find((s) => s.id === activeChatSessionId) || supportSessions[0] || null;

  useEffect(() => {
    if (activeTab !== 'chats' || !supportPhone || !activeChatSession?.id) return;
    if (
      activeChatSession.status !== 'OPERATOR_REQUESTED' &&
      activeChatSession.flowState?.flow !== 'HUMAN_LIVE' &&
      activeChatSession.flowState?.flow !== 'AWAITING_OWNER_DECISION'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void pollSupportSession(activeChatSession.id, supportPhone).then((updatedSess) => {
        if (!updatedSess) return;
        setSupportSessions((prev) =>
          prev.some((s) => s.id === updatedSess.id)
            ? prev.map((s) => (s.id === updatedSess.id ? updatedSess : s))
            : [updatedSess, ...prev]
        );
      });
    }, 6000);
    return () => window.clearInterval(timer);
  }, [
    activeTab,
    supportPhone,
    activeChatSession?.id,
    activeChatSession?.status,
    activeChatSession?.flowState?.flow,
  ]);

  const handleSendPanelChatMessage = async (text: string, options?: ConversationalTurnOptions) => {
    if (!supportPhone || !activeChatSession) return;
    setChatError('');
    setIsChatTyping(true);
    try {
      const result = await processConversationalTurn(
        activeChatSession,
        text,
        products,
        activeChatSession.focusedProductId,
        options
      );
      if (result.errorMessage) {
        setChatError(result.errorMessage);
        return;
      }
      const updated = await saveSessionLocallyAndRemote(result.updatedSession);
      setSupportSessions(updated);
      setActiveChatSessionId(result.updatedSession.id);
      void fetchCustomerTickets(supportPhone).then(setCustomerTickets);
    } finally {
      setIsChatTyping(false);
    }
  };

  const handleCustomerTicketReply = async (ticketIdOrNumber: string) => {
    const draft = (ticketReplyDrafts[ticketIdOrNumber] || '').trim();
    if (draft.length < 2 || !supportPhone) return;
    setReplyingTicketId(ticketIdOrNumber);
    try {
      const res = await replyToSupportTicket(ticketIdOrNumber, draft, supportPhone);
      if (res.ok && res.ticket) {
        setCustomerTickets((prev) =>
          prev.map((t) => (t.id === res.ticket!.id ? res.ticket! : t))
        );
        setTicketReplyDrafts((prev) => ({ ...prev, [ticketIdOrNumber]: '' }));
        showToast('پاسخ شما در تیکت ثبت شد.');
      } else if (res.error) {
        showToast(res.error);
      }
    } finally {
      setReplyingTicketId(null);
    }
  };

  // Orders list (loaded from real local & backend orders)
  const [orders, setOrders] = useState<Array<{
    id: string;
    orderNumber: string;
    date: string;
    status: string;
    trackingCode: string | null;
    carrierName?: string;
    totalAmount: number;
    items: Array<{ id?: string; title: string; image?: string; quantity?: number; count?: number; unitPrice?: number; price?: number }>;
  }>>(() => {
    try {
      const saved = localStorage.getItem('commerce_os_orders');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((o: any) => ({
            id: o.id || o.orderNumber,
            orderNumber: o.orderNumber || o.id,
            date: o.createdAt ? new Date(o.createdAt).toLocaleDateString('fa-IR') : 'امروز',
            status: o.status || 'PENDING_PAYMENT',
            trackingCode:
              o.carrierTrackingCode ||
              (o.trackingNumber && o.trackingNumber !== o.orderNumber ? o.trackingNumber : null) ||
              (o.trackingCode && o.trackingCode !== o.orderNumber && o.trackingCode !== 'TRK-PENDING' ? o.trackingCode : null),
            carrierName: o.carrierName || undefined,
            totalAmount: o.totalAmount || 0,
            items: o.items || []
          }));
        }
      }
    } catch {}
    return [];
  });

  const [orderRefunds, setOrderRefunds] = useState<any[]>([]);
  const [refundReason, setRefundReason] = useState('');
  const [refundCard, setRefundCard] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [retryingOrderPay, setRetryingOrderPay] = useState(false);
  const [orderActionMessage, setOrderActionMessage] = useState<string | null>(null);

  useEffect(() => {
    setOrderActionMessage(null);
    setOrderRefunds([]);
    if (!selectedOrderDetail?.orderNumber) return;
    fetch(`/api/v1/customer/orders/${encodeURIComponent(selectedOrderDetail.orderNumber)}/refund-requests`, {
      headers: getCustomerAuthHeaders({}, supportPhone || undefined),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success && Array.isArray(d.refundRequests)) {
          setOrderRefunds(d.refundRequests);
        }
      })
      .catch(() => {});
  }, [selectedOrderDetail?.orderNumber, supportPhone]);

  const handleCustomerRetryPayment = async (orderNumber: string) => {
    setRetryingOrderPay(true);
    setOrderActionMessage(null);
    try {
      let verifyTok = '';
      try {
        verifyTok = sessionStorage.getItem(`gordiyeh_pay_verify_${orderNumber}`) || '';
      } catch {}
      const res = await fetch(`/api/v1/orders/${encodeURIComponent(orderNumber)}/retry-payment`, {
        method: 'POST',
        headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, supportPhone || undefined),
        body: JSON.stringify({
          ...(verifyTok ? { paymentVerifyToken: verifyTok } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.session?.liveGateway && data?.session?.gatewayUrl) {
        window.location.assign(data.session.gatewayUrl);
        return;
      }
      setOrderActionMessage(
        data?.session?.gatewayNotice || data?.error || 'سفارش شما محفوظ است؛ در حال حاضر امکان انتقال خودکار به درگاه وجود ندارد.'
      );
    } catch {
      setOrderActionMessage('خطا در اتصال به درگاه پرداخت؛ لطفاً کمی بعد دوباره تلاش کنید.');
    } finally {
      setRetryingOrderPay(false);
    }
  };

  const handleCustomerSubmitRefund = async (order: any) => {
    if (refundReason.trim().length < 4) {
      setOrderActionMessage('لطفاً دلیل درخواست عودت وجه (حداقل ۴ کاراکتر) را بنویسید.');
      return;
    }
    setRefundSubmitting(true);
    setOrderActionMessage(null);
    try {
      let verifyTok = '';
      try {
        verifyTok = sessionStorage.getItem(`gordiyeh_pay_verify_${order.orderNumber}`) || '';
      } catch {}
      const res = await fetch(`/api/v1/customer/orders/${encodeURIComponent(order.orderNumber)}/refund-request`, {
        method: 'POST',
        headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, supportPhone || undefined),
        body: JSON.stringify({
          reason: refundReason.trim(),
          cardOrIban: refundCard.trim(),
          customerNote: refundNote.trim(),
          ...(verifyTok ? { paymentVerifyToken: verifyTok } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.refundRequest) {
        setOrderActionMessage(data?.error || 'ثبت درخواست بازپرداخت ناموفق بود.');
        return;
      }
      setOrderRefunds([data.refundRequest]);
      setRefundReason('');
      setRefundNote('');
      setOrderActionMessage('درخواست عودت وجه با موفقیت ثبت شد و در صف بررسی مالی قرار گرفت.');
    } catch {
      setOrderActionMessage('خطا در ارتباط با سرور برای ثبت درخواست بازپرداخت.');
    } finally {
      setRefundSubmitting(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const processingOrdersCount = orders.filter((o) =>
    ['PROCESSING', 'PENDING_PAYMENT', 'HIGH_RISK_HOLD', 'PAID', 'FULFILLING', 'SHIPPED'].includes(o.status)
  ).length;
  const deliveredOrdersCount = orders.filter((o) => o.status === 'DELIVERED').length;
  const cancelledOrdersCount = orders.filter((o) => o.status === 'CANCELLED' || o.status === 'REFUNDED').length;

  const filteredOrders = orders.filter(o => {
    if (orderSubFilter === 'processing') {
      return ['PROCESSING', 'PENDING_PAYMENT', 'HIGH_RISK_HOLD', 'PAID', 'FULFILLING', 'SHIPPED'].includes(o.status);
    }
    if (orderSubFilter === 'delivered') return o.status === 'DELIVERED';
    if (orderSubFilter === 'cancelled') return o.status === 'CANCELLED' || o.status === 'REFUNDED';
    return true;
  });

  return (
    <div className="space-y-6 pb-12 font-sans text-right max-w-7xl mx-auto px-4 sm:px-6 text-[var(--text-main)]">
      {/* Top Breadcrumbs */}
      <nav className="flex items-center justify-between text-xs text-[var(--text-muted)] pb-3 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-2">
          <button onClick={onBackToHome} className="hover:text-[var(--text-main)] transition-colors cursor-pointer">فروشگاه گُردیه</button>
          {pageTitle && (
            <>
              <span>/</span>
              <span className="text-[var(--text-main)] font-medium">{pageTitle}</span>
            </>
          )}
        </div>
        {backToHomeLabel && (
          <button
            onClick={onBackToHome}
            className="text-[var(--accent-primary)] hover:underline flex items-center gap-1 font-bold cursor-pointer"
          >
            <span>{backToHomeLabel}</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </nav>

      {(pageTitle || pageSubtitle) && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl px-5 py-4 flex flex-col gap-1">
          {pageTitle && <h1 className="text-base font-bold text-[var(--text-main)]">{pageTitle}</h1>}
          {pageSubtitle && <p className="text-xs text-[var(--text-muted)]">{pageSubtitle}</p>}
        </div>
      )}

      <SiteTextBlocksRenderer config={siteConfig} slot="DASHBOARD" />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-6 z-50 bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-main)] px-4 py-2.5 rounded-xl shadow-2xl text-xs flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Phone Authentication & Customer Registration Gate */}
      {!supportPhone || !isValidIranianPhone(supportPhone) || isEditingSupportPhone ? (
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl p-6 sm:p-8 max-w-lg mx-auto w-full space-y-5 text-center shadow-lg my-6">
          <div className="w-14 h-14 rounded-2xl bg-[var(--badge-bg)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--accent-primary)]">
            <Phone className="w-7 h-7" />
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthGateMode('login');
                setSupportPhoneError('');
              }}
              className={`py-2.5 rounded-xl transition-colors cursor-pointer ${
                authGateMode === 'login'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              ورود به حساب
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthGateMode('register');
                setSupportPhoneError('');
              }}
              className={`py-2.5 rounded-xl transition-colors cursor-pointer ${
                authGateMode === 'register'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              ثبت‌نام مشتری جدید
            </button>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
              {authGateMode === 'register'
                ? 'ایجاد حساب کاربری جدید در گُردیه'
                : 'ورود به حساب کاربری با شماره موبایل'}
            </h1>
            <p className="text-xs text-[var(--text-muted)] leading-[1.8]">
              {authGateMode === 'register'
                ? 'برای ثبت‌نام، شماره موبایل خود را وارد کرده و شرایط استفاده و سیاست حریم خصوصی گوردیه را مطالعه و تایید کنید.'
                : 'برای دسترسی به سفارش‌ها، آدرس‌ها، مشخصات کاربری و تاریخچه گفتگوهای پشتیبانی، شماره موبایل خود را وارد کنید.'}
            </p>
          </div>

          <div className="space-y-3 text-right">
            <div>
              <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                شماره موبایل <span className="text-rose-500">*</span>
              </label>
              <input
                type="tel"
                dir="ltr"
                value={supportPhoneInput}
                onChange={(e) => {
                  setSupportPhoneInput(e.target.value);
                  if (supportPhoneError) setSupportPhoneError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && authGateMode === 'login') {
                    e.preventDefault();
                    void handleVerifySupportPhone(supportPhoneInput);
                  }
                }}
                placeholder="09123456789"
                className="w-full px-4 py-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-sm font-bold text-center tabular-nums text-[var(--text-main)] outline-none"
              />
            </div>

            {authGateMode === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[var(--text-main)] block mb-1">
                      نام و نام خانوادگی (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="نام شما"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-xs text-[var(--text-main)] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[var(--text-main)] block mb-1">
                      ایمیل (اختیاری)
                    </label>
                    <input
                      type="email"
                      dir="ltr"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-xs text-[var(--text-main)] outline-none"
                    />
                  </div>
                </div>

                {/* Exact 3 Registration Consent Checkboxes */}
                <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3 text-xs leading-[1.8]">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regAcceptTerms}
                      onChange={(e) => {
                        setRegAcceptTerms(e.target.checked);
                        if (supportPhoneError) setSupportPhoneError('');
                      }}
                      className="mt-1 w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
                    />
                    <span className="text-[var(--text-main)]">
                      «شرایط استفاده از خدمات گوردیه را مطالعه کرده‌ام و می‌پذیرم.»{' '}
                      <span className="text-rose-500 font-bold">(الزامی)</span>{' '}
                      <a
                        href="/page/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--accent-text)] font-bold underline"
                      >
                        مشاهده شرایط
                      </a>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regAcceptPrivacy}
                      onChange={(e) => {
                        setRegAcceptPrivacy(e.target.checked);
                        if (supportPhoneError) setSupportPhoneError('');
                      }}
                      className="mt-1 w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
                    />
                    <span className="text-[var(--text-main)]">
                      «با جمع‌آوری و پردازش اطلاعات ضروری برای ایجاد حساب، ارائه خدمات فروشگاه، ثبت و ارسال سفارش، پرداخت، پشتیبانی و اجرای تعهدات قانونی، مطابق سیاست حریم خصوصی گوردیه موافقم.»{' '}
                      <span className="text-rose-500 font-bold">(الزامی)</span>{' '}
                      <a
                        href="/page/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--accent-text)] font-bold underline"
                      >
                        مشاهده حریم خصوصی
                      </a>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer pt-2 border-t border-[var(--border-color)]/60">
                    <input
                      type="checkbox"
                      checked={regAcceptMarketing}
                      onChange={(e) => setRegAcceptMarketing(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
                    />
                    <span className="text-[var(--text-secondary)]">
                      «با دریافت پیام‌ها و پیشنهادهای تبلیغاتی گوردیه از طریق پیامک و ایمیل موافقم.»{' '}
                      <span className="text-[var(--text-muted)] text-[11px]">(اختیاری)</span>
                    </span>
                  </label>
                </div>
              </>
            )}

            {supportPhoneError && (
              <div className="text-[11px] text-rose-500 font-bold">{supportPhoneError}</div>
            )}

            {authGateMode === 'register' ? (
              <button
                type="button"
                disabled={regSubmitting}
                onClick={() => void handleRegisterCustomer()}
                className="w-full py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold cursor-pointer transition-colors shadow-sm"
              >
                {regSubmitting ? 'در حال ایجاد حساب...' : 'ثبت‌نام و ایجاد حساب کاربری'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleVerifySupportPhone(supportPhoneInput)}
                className="w-full py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer transition-colors shadow-sm"
              >
                ورود و مشاهده حساب کاربری
              </button>
            )}

            {isEditingSupportPhone && supportPhone && (
              <button
                type="button"
                onClick={() => {
                  setIsEditingSupportPhone(false);
                  setSupportPhoneError('');
                }}
                className="w-full py-2 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                انصراف
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sticky Right Sidebar: Customer Card & Vertical Nav (Digikala RTL Profile Structure in Gordiyeh Theme) */}
          <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 space-y-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl overflow-hidden shadow-sm">
              {/* Customer Identity Header */}
              <div className="p-5 border-b border-[var(--border-color)] space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)]/40 flex items-center justify-center text-[var(--accent-primary)] shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[var(--text-main)] truncate">
                        {customerAccount?.preferredName || customerAccount?.fullName || 'کاربر گُردیه'}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] font-mono tabular-nums mt-0.5" dir="ltr">
                        {toPersianDigits(supportPhone)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('profile');
                      setSelectedOrderDetail(null);
                    }}
                    title="ویرایش مشخصات کاربری"
                    className="p-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[var(--accent-primary)] cursor-pointer transition-colors shrink-0"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      customerAccount?.isVerified
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-[var(--badge-bg)] text-[var(--accent-primary)] border-[var(--border-color)]'
                    }`}
                  >
                    {customerAccount?.isVerified ? 'احراز هویت پیامکی تاییدشده' : 'ثبت‌شده با شماره موبایل'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingSupportPhone(true);
                      setSupportPhoneInput('');
                    }}
                    className="text-[11px] font-bold text-[var(--text-muted)] hover:text-rose-500 cursor-pointer transition-colors"
                  >
                    تغییر شماره / خروج
                  </button>
                </div>
              </div>

              {/* Navigation Menu with Right Accent Indicator */}
              <nav className="p-2 space-y-1">
                {[
                  { id: 'overview' as const, label: 'خلاصه فعالیت‌ها', icon: Home },
                  { id: 'orders' as const, label: 'سفارش‌های من', icon: Package, badge: orders.length },
                  { id: 'wishlist' as const, label: 'علاقه‌مندی‌های من', icon: Heart, badge: wishlistItems.length },
                  { id: 'wallet' as const, label: 'کیف پول', icon: Wallet },
                  { id: 'chats' as const, label: 'چت‌ها و پشتیبانی', icon: MessageSquare, badge: supportSessions.length },
                  { id: 'addresses' as const, label: 'دفترچه آدرس‌ها و کد پستی', icon: MapPin, badge: addresses.length },
                  { id: 'profile' as const, label: 'مشخصات حساب کاربری', icon: User },
                  { id: 'privacy' as const, label: 'حفاظت از داده‌ها و حریم خصوصی', icon: ShieldCheck },
                ].map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setSelectedOrderDetail(null);
                      }}
                      className={`relative w-full px-3.5 py-3 rounded-2xl text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[var(--accent-primary)]"
                        />
                      )}
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </div>
                      {item.badge !== undefined && (
                        <span className="tabular-nums text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)]">
                          {toPersianDigits(item.badge)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>

          {/* Left Main Content Area (8/9 cols) */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-5">
            {/* Top Verification / National ID Completeness Banner */}
            {(!customerAccount?.isVerified || !customerAccount?.nationalId || !customerAccount?.fullName) && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 text-xs">
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
                  <span className="text-[var(--text-main)] font-medium leading-[1.7]">
                    {!customerAccount?.nationalId || !customerAccount?.fullName
                      ? 'برای صدور فاکتور رسمی و ارسال سریع‌تر سفارش‌ها، نام و نام خانوادگی و کد ملی ۱۰ رقمی خود را تکمیل کنید.'
                      : 'برای افزایش امنیت حساب کاربری، می‌توانید شماره موبایل خود را با کد پیامکی تایید کنید.'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {(!customerAccount?.nationalId || !customerAccount?.fullName) && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      تکمیل مشخصات و کد ملی
                    </button>
                  )}
                  {!customerAccount?.isVerified && (
                    <button
                      type="button"
                      onClick={() => setOtpPanelOpen((prev) => !prev)}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-[var(--text-main)] text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      تایید پیامکی شماره
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Inline OTP Verification Box */}
            {otpPanelOpen && !customerAccount?.isVerified && (
              <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent-primary)]/40 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[var(--text-main)]">
                    تایید شماره موبایل{' '}
                    <span className="font-mono tabular-nums" dir="ltr">
                      {toPersianDigits(supportPhone)}
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    کد پیامکی ارسال‌شده را وارد کنید.
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    disabled={otpSending}
                    onClick={() => void handleSendOtpForAccount()}
                    className="px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold cursor-pointer shrink-0"
                  >
                    {otpSending ? 'در حال ارسال...' : otpRequested ? 'ارسال مجدد کد' : 'ارسال کد پیامکی'}
                  </button>

                  {otpRequested && (
                    <>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={8}
                        value={otpCodeInput}
                        onChange={(e) => setOtpCodeInput(e.target.value)}
                        placeholder="کد ۶ رقمی"
                        className="sm:w-44 px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-xs font-bold text-center tabular-nums text-[var(--text-main)] outline-none"
                      />
                      <button
                        type="button"
                        disabled={otpVerifying}
                        onClick={() => void handleVerifyAccountOtp()}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        {otpVerifying ? 'در حال بررسی...' : 'تایید نهایی شماره'}
                      </button>
                    </>
                  )}
                </div>

                {otpFeedback && (
                  <div
                    className={`text-xs font-medium ${
                      otpFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                    }`}
                  >
                    {otpFeedback.text}
                  </div>
                )}
              </div>
            )}

            {/* TAB 0: OVERVIEW SUMMARY (سفارش‌های من KPI Strip + خلاصه فعالیت‌ها) */}
            {activeTab === 'overview' && !selectedOrderDetail && (
              <div className="space-y-5">
                {/* 3-Status Orders KPI Strip Card */}
                <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                    <h2 className="text-sm sm:text-base font-bold text-[var(--text-main)]">سفارش‌های من</h2>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderSubFilter('all');
                        setActiveTab('orders');
                      }}
                      className="text-xs font-bold text-[var(--accent-primary)] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>مشاهده همه</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[var(--border-color)]">
                    <button
                      type="button"
                      onClick={() => {
                        setOrderSubFilter('processing');
                        setActiveTab('orders');
                      }}
                      className="flex items-center gap-4 p-3 rounded-2xl hover:bg-[var(--bg-card)] transition-colors text-right cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-sky-500 flex items-center justify-center shrink-0">
                        <Clock className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--text-main)] tabular-nums">
                          {toPersianDigits(processingOrdersCount)} سفارش
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">جاری و در حال ارسال</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOrderSubFilter('delivered');
                        setActiveTab('orders');
                      }}
                      className="flex items-center gap-4 p-3 sm:pr-5 rounded-2xl hover:bg-[var(--bg-card)] transition-colors text-right cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--text-main)] tabular-nums">
                          {toPersianDigits(deliveredOrdersCount)} سفارش
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">تحویل‌شده</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOrderSubFilter('cancelled');
                        setActiveTab('orders');
                      }}
                      className="flex items-center gap-4 p-3 sm:pr-5 rounded-2xl hover:bg-[var(--bg-card)] transition-colors text-right cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
                        <RotateCcw className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--text-main)] tabular-nums">
                          {toPersianDigits(cancelledOrdersCount)} سفارش
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">مرجوع یا لغوشده</div>
                      </div>
                    </button>
                  </div>
                </section>

                {/* Quick Summary Cards: Support Chats & Saved Default Address */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-5 space-y-3 shadow-sm flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-[var(--accent-primary)]" />
                          <span>نشانی تحویل پیش‌فرض</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('addresses')}
                          className="text-[11px] font-bold text-[var(--accent-primary)] hover:underline cursor-pointer"
                        >
                          مدیریت آدرس‌ها
                        </button>
                      </div>
                      {addresses.length > 0 ? (
                        (() => {
                          const defAddr = addresses.find((a) => a.isDefault) || addresses[0];
                          return (
                            <div className="p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs space-y-1">
                              <div className="font-bold text-[var(--text-main)]">
                                {defAddr.label} — {defAddr.city}
                              </div>
                              <p className="text-[var(--text-secondary)] leading-[1.7] line-clamp-2">
                                {defAddr.province}، {defAddr.addressLine}
                              </p>
                              <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                                کد پستی: {toPersianDigits(defAddr.postalCode)}
                              </div>
                            </div>
                          );
                        })()
                      ) : (
                        <p className="text-xs text-[var(--text-muted)] leading-[1.8]">
                          هنوز آدرسی ثبت نشده است. با ثبت آدرس و کد پستی ۱۰ رقمی، تسویه حساب سریع‌تر انجام می‌شود.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('addresses');
                        if (addresses.length === 0) openNewAddressForm();
                      }}
                      className="w-full py-2.5 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] cursor-pointer transition-colors"
                    >
                      {addresses.length > 0 ? 'مشاهده و ویرایش آدرس‌ها' : 'افزودن اولین آدرس تحویل'}
                    </button>
                  </div>

                  <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-5 space-y-3 shadow-sm flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                          <MessageSquare className="w-4 h-4 text-[var(--accent-primary)]" />
                          <span>گفتگوهای پشتیبانی گُردیه</span>
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {toPersianDigits(supportSessions.length)} گفتگو
                        </span>
                      </div>
                      {supportSessions.length > 0 ? (
                        <div className="p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs space-y-1">
                          <div className="font-bold text-[var(--text-main)] truncate">
                            {supportSessions[0].title}
                          </div>
                          {supportSessions[0].messages.length > 0 && (
                            <p className="text-[var(--text-secondary)] line-clamp-2 leading-[1.7]">
                              {stripChatMarkdown(
                                supportSessions[0].messages[supportSessions[0].messages.length - 1].text
                              )}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--text-muted)] leading-[1.8]">
                          سوابق مشاوره خرید و پیگیری سفارش شما در اینجا ذخیره می‌شود تا همیشه به آن دسترسی داشته باشید.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('chats')}
                      className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer transition-colors"
                    >
                      {supportSessions.length > 0 ? 'ادامه گفتگوهای پشتیبانی' : 'شروع گفتگو با پشتیبانی'}
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* TAB 1: ORDERS */}
          {activeTab === 'orders' && !selectedOrderDetail && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2">
                  <Package className="w-5 h-5 text-[var(--accent-primary)]" />
                  <h3 className="text-sm font-bold text-[var(--text-main)]">لیست سفارش‌ها و کدهای پیگیری</h3>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    onClick={() => setOrderSubFilter('all')}
                    className={`px-3.5 py-1.5 rounded-full font-medium transition-colors cursor-pointer ${
                      orderSubFilter === 'all' ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    همه
                  </button>
                  <button
                    onClick={() => setOrderSubFilter('processing')}
                    className={`px-3.5 py-1.5 rounded-full font-medium transition-colors cursor-pointer ${
                      orderSubFilter === 'processing' ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    در حال آماده‌سازی و ارسال
                  </button>
                  <button
                    onClick={() => setOrderSubFilter('delivered')}
                    className={`px-3.5 py-1.5 rounded-full font-medium transition-colors cursor-pointer ${
                      orderSubFilter === 'delivered' ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    تحویل‌شده
                  </button>
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="text-center py-16 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--accent-primary)]">
                    <Package className="w-7 h-7" />
                  </div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">هنوز سفارشی ثبت نشده است</h4>
                  <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                    پس از نهایی‌سازی سفارش در سبد خرید، وضعیت آماده‌سازی، کد رهگیری پستی و زمان تحویل در این بخش نمایش داده خواهد شد.
                  </p>
                  <button
                    onClick={onBackToHome}
                    className="px-6 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold transition-all inline-block mt-2 shadow-sm cursor-pointer"
                  >
                    مشاهده کاتالوگ محصولات
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOrders.map(order => (
                    <div
                      key={order.id}
                      className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[var(--text-main)]">سفارش <span className="font-mono">{order.orderNumber}</span></span>
                          <span className="opacity-40">•</span>
                          <span className="text-[var(--text-muted)] tabular-nums">{order.date}</span>
                        </div>
                        <span className="text-[var(--accent-primary)] font-bold tabular-nums">
                          {formatCurrency(order.totalAmount, currency)}
                        </span>
                      </div>
                      <button
                        onClick={() => setSelectedOrderDetail(order)}
                        className="text-xs text-[var(--accent-primary)] hover:underline flex items-center gap-1 font-bold pt-2 border-t border-[var(--border-color)]"
                      >
                        <Eye className="w-4 h-4 text-[var(--accent-primary)]" />
                        <span>مشاهده جزئیات سفارش و رهگیری بارنامه ترابری</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ORDER DETAIL VIEW WITH TIMELINE & HYBRID ACTIONS */}
          {selectedOrderDetail && (
            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 space-y-6 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border-color)]">
                <button
                  onClick={() => setSelectedOrderDetail(null)}
                  className="text-xs text-[var(--accent-primary)] hover:underline flex items-center gap-1 font-bold"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت به لیست سفارش‌ها</span>
                </button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                  <span>
                    شماره سفارش: <strong className="font-mono text-[var(--text-main)]">{selectedOrderDetail.orderNumber}</strong>
                  </span>
                  <span>
                    کد رهگیری مرسوله:{' '}
                    <strong className="font-mono text-[var(--text-main)]">
                      {selectedOrderDetail.trackingCode || 'پس از ارسال صادر می‌شود'}
                    </strong>
                  </span>
                  {selectedOrderDetail.carrierName && (
                    <span>شرکت ارسال: <strong className="text-[var(--text-main)]">{selectedOrderDetail.carrierName}</strong></span>
                  )}
                </div>
              </div>

              {/* Status Timeline */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-[var(--text-main)]">وضعیت سفارش و ترابری ({selectedOrderDetail.status}):</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  <div className="p-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] font-bold">
                    ۱. ثبت سفارش
                  </div>
                  <div className={`p-2.5 rounded-xl border font-bold ${
                    ['PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED'].includes(selectedOrderDetail.status)
                      ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)]'
                  }`}>
                    ۲. تایید پرداخت
                  </div>
                  <div className={`p-2.5 rounded-xl border font-bold ${
                    ['SHIPPED', 'DELIVERED'].includes(selectedOrderDetail.status)
                      ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)]'
                  }`}>
                    ۳. ارسال و کد رهگیری
                  </div>
                  <div className={`p-2.5 rounded-xl border font-bold ${
                    selectedOrderDetail.status === 'DELIVERED'
                      ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-main)]/50 text-[var(--text-muted)]'
                  }`}>
                    ۴. تحویل‌شده
                  </div>
                </div>
              </div>

              {/* Payment Retry Action if PENDING_PAYMENT */}
              {selectedOrderDetail.status === 'PENDING_PAYMENT' && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs">
                  <div className="font-bold text-[var(--text-main)]">سفارش در انتظار تایید پرداخت است</div>
                  <p className="text-[var(--text-muted)]">
                    بدون ثبت سفارش تکراری می‌توانید پرداخت همین سفارش ({selectedOrderDetail.orderNumber}) را دوباره انجام دهید.
                  </p>
                  <button
                    type="button"
                    disabled={retryingOrderPay}
                    onClick={() => void handleCustomerRetryPayment(selectedOrderDetail.orderNumber)}
                    className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {retryingOrderPay ? 'در حال بررسی درگاه...' : 'تلاش مجدد پرداخت همین سفارش'}
                  </button>
                </div>
              )}

              {/* Refund Request Section for Paid/Fulfilled Orders */}
              {['PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED'].includes(selectedOrderDetail.status) && (
                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3 text-xs">
                  <div className="font-bold text-[var(--text-main)]">درخواست بازپرداخت / عودت وجه</div>
                  {orderRefunds.length > 0 ? (
                    <div className="space-y-2">
                      {orderRefunds.map((rf) => (
                        <div key={rf.id} className="p-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold">وضعیت پرونده: <span className="font-mono text-[var(--accent-primary)]">{rf.status}</span></span>
                            <span className="tabular-nums font-bold">{formatCurrency(rf.requestedAmount, currency)}</span>
                          </div>
                          <div className="text-[var(--text-muted)]">دلیل: {rf.reason}</div>
                          {rf.paymentReference && <div className="font-mono text-[var(--text-muted)]">مرجع عودت بانکی: {rf.paymentReference}</div>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="دلیل درخواست عودت وجه (الزامی)"
                        className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)]"
                      />
                      <input
                        type="text"
                        value={refundCard}
                        onChange={(e) => setRefundCard(e.target.value)}
                        placeholder="شماره کارت یا شبا جهت واریز (اختیاری)"
                        className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] font-mono"
                      />
                      <input
                        type="text"
                        value={refundNote}
                        onChange={(e) => setRefundNote(e.target.value)}
                        placeholder="توضیحات تکمیلی مشتری (اختیاری)"
                        className="sm:col-span-2 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)]"
                      />
                      <button
                        type="button"
                        disabled={refundSubmitting}
                        onClick={() => void handleCustomerSubmitRefund(selectedOrderDetail)}
                        className="sm:col-span-2 px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-60"
                      >
                        {refundSubmitting ? 'در حال ثبت درخواست...' : 'ثبت درخواست بازپرداخت'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {orderActionMessage && (
                <div className="p-3 rounded-xl bg-[var(--badge-bg)] border border-[var(--accent-primary)]/40 text-xs font-medium text-[var(--text-main)]">
                  {orderActionMessage}
                </div>
              )}

              {/* Items in this Order */}
              {selectedOrderDetail.items && selectedOrderDetail.items.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                  <h4 className="text-xs font-bold text-[var(--text-main)]">قطعات این محموله:</h4>
                  <div className="space-y-2">
                    {selectedOrderDetail.items.map((item: any, idx: number) => (
                      <div key={idx} className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                          <span className="text-[var(--text-main)] font-semibold">{item.title}</span>
                          <span className="text-[var(--text-muted)] tabular-nums">({item.quantity || item.count || 1} عدد)</span>
                        </div>
                        <span className="text-[var(--accent-primary)] tabular-nums font-bold">
                          {formatCurrency(item.unitPrice || item.price || 0, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 1.5: SUPPORT CHATS & PERSISTENT HISTORY */}
          {activeTab === 'chats' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl overflow-hidden shadow-sm flex flex-col">
              {/* Header Bar */}
              <div className="px-5 py-4 bg-[var(--bg-card)]/70 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]" />
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-main)]">چت‌ها و تاریخچه پشتیبانی</h3>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {supportPhone && !isEditingSupportPhone
                        ? `متصل به شماره ${toPersianDigits(supportPhone)}`
                        : 'شماره موبایل خود را وارد کنید تا تاریخچه گفتگوها نمایش داده شود'}
                    </div>
                  </div>
                </div>

                {supportPhone && !isEditingSupportPhone && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadChatsForPhone(supportPhone)}
                      disabled={isLoadingChats}
                      className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingChats ? 'animate-spin' : ''}`} />
                      <span>بروزرسانی</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSupportPhoneInput(supportPhone);
                        setIsEditingSupportPhone(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                    >
                      تغییر شماره
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStartNewPanelChat()}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>گفتگوی جدید</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Phone Gate Inside Panel (if no verified phone yet or changing) */}
              {!supportPhone || !isValidIranianPhone(supportPhone) || isEditingSupportPhone ? (
                <div className="p-8 max-w-md mx-auto w-full space-y-4 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--badge-bg)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--accent-primary)]">
                    <Phone className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">
                    ورود به حساب کاربری و تاریخچه گفتگوها
                  </h4>
                  <p className="text-xs text-[var(--text-muted)] leading-[1.8]">
                    با وارد کردن شماره موبایل، حساب کاربری شما ساخته یا بازیابی می‌شه و تمام گفتگوهای پشتیبانی ذخیره می‌شن.
                  </p>
                  <div className="space-y-2.5 text-right">
                    <input
                      type="tel"
                      dir="ltr"
                      value={supportPhoneInput}
                      onChange={(e) => {
                        setSupportPhoneInput(e.target.value);
                        if (supportPhoneError) setSupportPhoneError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleVerifySupportPhone(supportPhoneInput);
                        }
                      }}
                      placeholder="09123456789"
                      className="w-full px-4 py-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-sm font-bold text-center tabular-nums text-[var(--text-main)] outline-none"
                    />
                    {supportPhoneError && (
                      <div className="text-[11px] text-rose-500 font-bold">{supportPhoneError}</div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleVerifySupportPhone(supportPhoneInput)}
                      className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer"
                    >
                      نمایش تاریخچه چت‌ها
                    </button>
                    {isEditingSupportPhone && supportPhone && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingSupportPhone(false);
                          setSupportPhoneError('');
                        }}
                        className="w-full py-2 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                      >
                        انصراف
                      </button>
                    )}
                  </div>
                </div>
              ) : supportSessions.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--accent-primary)]">
                    <MessageSquare className="w-7 h-7" />
                  </div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">
                    هنوز گفتگویی برای این شماره ذخیره نشده است
                  </h4>
                  <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-[1.8]">
                    همین الان می‌تونید اولین گفتگوی خودتون رو شروع کنید و با تایپ «/» از دستورهای هوشمند استفاده کنید.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleStartNewPanelChat()}
                    className="px-6 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>شروع گفتگوی جدید</span>
                  </button>
                </div>
              ) : (
                /* Two-Pane Persistent History & Interactive Chatbot Inside Panel */
                <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
                  {/* Saved Conversations List (4 cols) */}
                  <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-l border-[var(--border-color)] bg-[var(--bg-card)]/40 p-3 space-y-2 max-h-[260px] lg:max-h-[560px] overflow-y-auto">
                    {supportSessions.map((sess) => {
                      const isSelected = sess.id === activeChatSession?.id;
                      const lastMsg = sess.messages[sess.messages.length - 1];
                      return (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => setActiveChatSessionId(sess.id)}
                          className={`w-full text-right p-3 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                            isSelected
                              ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)] shadow-sm'
                              : 'bg-[var(--bg-surface)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--text-main)] truncate">
                              {sess.title}
                            </span>
                            <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0 flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" />
                              {new Date(sess.updatedAt).toLocaleDateString('fa-IR')}
                            </span>
                          </div>
                          {lastMsg && (
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {stripChatMarkdown(lastMsg.text)}
                            </div>
                          )}
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-[var(--text-muted)] tabular-nums">
                              {toPersianDigits(sess.messages.length)} پیام
                            </span>
                            {sess.status === 'OPERATOR_REQUESTED' && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
                                ارجاع به اپراتور
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Chat Transcript & Slash-Command Composer (8 cols) */}
                  <div className="lg:col-span-8 flex flex-col h-[540px] lg:h-[560px]">
                    {activeChatSession && (
                      <SupportChatConversation
                        session={activeChatSession}
                        products={products}
                        currency={currency}
                        isTyping={isChatTyping}
                        errorMessage={chatError}
                        onSendMessage={handleSendPanelChatMessage}
                        onSelectProduct={onSelectProduct}
                        onAddToCart={onAddToCart}
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Customer Support Tickets & Owner Decisions Tracker */}
              {supportPhone && !isEditingSupportPhone && customerTickets.length > 0 && (
                <div className="p-5 border-t border-[var(--border-color)] bg-[var(--bg-main)]/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[var(--text-main)]">
                      تیکت‌ها و پیگیری‌های ثبت‌شده شما ({toPersianDigits(customerTickets.length)})
                    </h4>
                  </div>
                  <div className="space-y-3">
                    {customerTickets.map((tkt) => {
                      const statusMap: Record<string, string> = {
                        NEW: 'جدید',
                        UNDER_REVIEW: 'در حال بررسی',
                        WAITING_CUSTOMER: 'در انتظار پاسخ شما',
                        AWAITING_OWNER_DECISION: 'در انتظار تایید مالک گوردیه',
                        ANSWERED: 'پاسخ داده‌شده',
                        CLOSED: 'بسته‌شده',
                      };
                      return (
                        <div
                          key={tkt.id}
                          className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[var(--accent-text)]">
                                {tkt.ticketNumber}
                              </span>
                              <span className="font-bold text-[var(--text-main)]">{tkt.subject}</span>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-md bg-[var(--badge-bg)] text-[var(--accent-primary)] text-[10px] font-bold">
                              {statusMap[tkt.status] || tkt.status}
                            </span>
                          </div>
                          {Array.isArray(tkt.messages) && tkt.messages.length > 0 && (
                            <div className="space-y-1.5 max-h-40 overflow-y-auto p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                              {tkt.messages.map((m) => (
                                <div key={m.id} className="text-[11px] leading-[1.7]">
                                  <span className="font-bold text-[var(--text-main)]">
                                    {m.senderActor}:{' '}
                                  </span>
                                  <span className="text-[var(--text-secondary)]">{m.text}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {tkt.status !== 'CLOSED' && (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={ticketReplyDrafts[tkt.ticketNumber] || ''}
                                onChange={(e) =>
                                  setTicketReplyDrafts((prev) => ({
                                    ...prev,
                                    [tkt.ticketNumber]: e.target.value,
                                  }))
                                }
                                placeholder="ارسال پیام تکمیلی در این تیکت..."
                                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none focus:border-[var(--accent-primary)] text-xs"
                              />
                              <button
                                type="button"
                                disabled={replyingTicketId === tkt.ticketNumber}
                                onClick={() => void handleCustomerTicketReply(tkt.ticketNumber)}
                                className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {replyingTicketId === tkt.ticketNumber ? 'ارسال...' : 'ارسال پاسخ'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PROFILE WITH VALIDATED EMAIL & ADMIN-TOGGLED NATIONAL ID */}
          {activeTab === 'profile' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2">
                  <User className="w-5 h-5 text-[var(--accent-primary)]" />
                  <h3 className="text-sm font-bold text-[var(--text-main)]">مشخصات حساب کاربری</h3>
                </div>
                {supportPhone && (
                  <span className="text-xs text-[var(--text-muted)]">
                    شماره موبایل:{' '}
                    <span className="font-mono font-bold text-[var(--text-main)] tabular-nums" dir="ltr">
                      {toPersianDigits(supportPhone)}
                    </span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Preferred Name */}
                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[var(--text-main)] block font-bold">
                      نام دلخواه در گفتگوها
                    </label>
                    {preferredNameInput.trim().length > 0 && (
                      <span
                        className={`text-[11px] font-bold ${
                          validateSafePreferredName(preferredNameInput).ok
                            ? 'text-emerald-600'
                            : 'text-rose-500'
                        }`}
                      >
                        {validateSafePreferredName(preferredNameInput).ok
                          ? 'مناسب و مجاز'
                          : 'نام غیرمجاز / نامعتبر'}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={preferredNameInput}
                    onChange={(e) => {
                      setPreferredNameInput(e.target.value);
                      if (profileError) setProfileError('');
                    }}
                    placeholder="نام دلخواه شما"
                    className={`w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border text-xs font-bold text-[var(--text-main)] outline-none ${
                      preferredNameInput.trim().length > 0 &&
                      !validateSafePreferredName(preferredNameInput).ok
                        ? 'border-rose-500'
                        : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                    }`}
                  />
                </div>

                {/* Full Legal Name */}
                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[var(--text-main)] block font-bold">
                      نام و نام خانوادگی (جهت صدور فاکتور و ارسال)
                    </label>
                    {fullNameInput.trim().length > 0 && containsProfanityOrAbuse(fullNameInput) && (
                      <span className="text-[11px] font-bold text-rose-500">عبارت غیرمجاز</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={fullNameInput}
                    onChange={(e) => {
                      setFullNameInput(e.target.value);
                      if (profileError) setProfileError('');
                    }}
                    placeholder="نام و نام خانوادگی خریدار"
                    className={`w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border text-xs font-bold text-[var(--text-main)] outline-none ${
                      fullNameInput.trim().length > 0 && containsProfanityOrAbuse(fullNameInput)
                        ? 'border-rose-500'
                        : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                    }`}
                  />
                </div>

                {/* Email with Live Validation */}
                {featureSettings.enableEmail && (
                  <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[var(--text-main)] font-bold flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        <span>ایمیل</span>
                      </label>
                      {emailInput.trim().length > 0 && (
                        <span
                          className={`text-[11px] font-bold ${
                            isValidEmail(emailInput) ? 'text-emerald-600' : 'text-rose-500'
                          }`}
                        >
                          {isValidEmail(emailInput) ? 'ایمیل معتبر است' : 'فرمت ایمیل نادرست است'}
                        </span>
                      )}
                    </div>
                    <input
                      type="email"
                      dir="ltr"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (profileError) setProfileError('');
                      }}
                      placeholder="name@example.com"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border text-xs font-bold text-[var(--text-main)] outline-none ${
                        emailInput.trim().length > 0 && !isValidEmail(emailInput)
                          ? 'border-rose-500'
                          : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                      }`}
                    />
                  </div>
                )}

                {/* Conditional National ID Field controlled by Admin Panel Toggle */}
                {featureSettings.enableNationalId && (
                  <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[var(--text-main)] font-bold flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        <span>
                          کد ملی {featureSettings.requireNationalId ? '(الزامی)' : '(اختیاری)'}
                        </span>
                      </label>
                      {nationalIdInput.trim().length > 0 && (
                        <span
                          className={`text-[11px] font-bold ${
                            isValidIranianNationalId(nationalIdInput)
                              ? 'text-emerald-600'
                              : 'text-rose-500'
                          }`}
                        >
                          {isValidIranianNationalId(nationalIdInput)
                            ? 'کد ملی معتبر است'
                            : 'کد ملی ۱۰ رقمی معتبر نیست'}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={10}
                      value={nationalIdInput}
                      onChange={(e) => {
                        setNationalIdInput(e.target.value);
                        if (profileError) setProfileError('');
                      }}
                      placeholder="کد ملی ۱۰ رقمی (بدون خط تیره)"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border text-xs font-bold tabular-nums text-[var(--text-main)] outline-none ${
                        nationalIdInput.trim().length > 0 &&
                        !isValidIranianNationalId(nationalIdInput)
                          ? 'border-rose-500'
                          : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                      }`}
                    />
                  </div>
                )}

                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1">
                  <span className="text-[var(--text-muted)]">شماره موبایل:</span>
                  <div className="text-[var(--text-main)] tabular-nums font-bold" dir="ltr">
                    {toPersianDigits(supportPhone)}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1">
                  <span className="text-[var(--text-muted)]">وضعیت حساب کاربری:</span>
                  <div className="text-[var(--text-main)] font-bold">
                    {customerAccount?.isVerified
                      ? 'احراز هویت پیامکی تاییدشده'
                      : 'حساب فعال (ثبت‌شده با شماره موبایل)'}
                  </div>
                </div>
              </div>

              {profileError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {supportPhone && !customerAccount?.isVerified && (
                  <button
                    type="button"
                    onClick={() => setOtpPanelOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] text-xs font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>تایید حساب با پیامک</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={() => void handleSaveProfile()}
                  className="px-6 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold cursor-pointer mr-auto shadow-sm"
                >
                  {isSavingProfile ? 'در حال ذخیره...' : 'ذخیره مشخصات حساب کاربری'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 2.5: SAVED ADDRESSES BOOK & POSTAL CODE VALIDATION */}
          {activeTab === 'addresses' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[var(--accent-primary)]" />
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-main)]">دفترچه آدرس‌ها و کد پستی</h3>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      ثبت نشانی دقیق همراه با کد پستی ۱۰ رقمی برای ارسال سریع‌تر سفارش‌ها
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openNewAddressForm}
                  className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>افزودن آدرس جدید</span>
                </button>
              </div>

              {isAddressFormOpen && (
                <div className="p-5 rounded-2xl bg-[var(--bg-main)] border border-[var(--accent-primary)]/40 space-y-4 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
                    <h4 className="font-bold text-[var(--text-main)]">
                      {editingAddressId ? 'ویرایش آدرس' : 'ثبت آدرس جدید تحویل سفارش'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setIsAddressFormOpen(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                    >
                      بستن
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">عنوان آدرس</label>
                      <input
                        type="text"
                        value={addrLabel}
                        onChange={(e) => setAddrLabel(e.target.value)}
                        placeholder="مثلاً خانه یا محل کار"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">نام تحویل‌گیرنده</label>
                      <input
                        type="text"
                        value={addrRecipientName}
                        onChange={(e) => setAddrRecipientName(e.target.value)}
                        placeholder="نام و نام خانوادگی"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">موبایل تحویل‌گیرنده</label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={addrRecipientPhone}
                        onChange={(e) => setAddrRecipientPhone(e.target.value)}
                        placeholder="09123456789"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">استان</label>
                      <select
                        value={addrProvince}
                        onChange={(e) => setAddrProvince(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      >
                        {IRANIAN_PROVINCES.map((prov) => (
                          <option key={prov} value={prov}>
                            {prov}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">شهر</label>
                      <input
                        type="text"
                        value={addrCity}
                        onChange={(e) => setAddrCity(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">پلاک</label>
                      <input
                        type="text"
                        value={addrPlaque}
                        onChange={(e) => setAddrPlaque(e.target.value)}
                        placeholder="مثلاً ۱۲"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">واحد</label>
                      <input
                        type="text"
                        value={addrUnit}
                        onChange={(e) => setAddrUnit(e.target.value)}
                        placeholder="مثلاً ۴"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="font-bold text-[var(--text-main)] block">نشانی کامل (خیابان و کوچه)</label>
                      <input
                        type="text"
                        value={addrLine}
                        onChange={(e) => setAddrLine(e.target.value)}
                        placeholder="خیابان، کوچه، جزئیات تکمیلی مسیر"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <label className="font-bold text-[var(--text-main)]">کد پستی ۱۰ رقمی</label>
                        {addrPostalCode.trim().length > 0 && (
                          <span
                            className={`text-[10px] font-bold ${
                              isValidIranianPostalCode(addrPostalCode)
                                ? 'text-emerald-600'
                                : 'text-rose-500'
                            }`}
                          >
                            {isValidIranianPostalCode(addrPostalCode) ? 'معتبر' : 'نامعتبر'}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={10}
                        value={addrPostalCode}
                        onChange={(e) => setAddrPostalCode(e.target.value)}
                        placeholder="1983963113"
                        className={`w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border tabular-nums text-[var(--text-main)] outline-none ${
                          addrPostalCode.trim().length > 0 &&
                          !isValidIranianPostalCode(addrPostalCode)
                            ? 'border-rose-500'
                            : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="addrDefaultCheck"
                      checked={addrIsDefault}
                      onChange={(e) => setAddrIsDefault(e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent-primary)]"
                    />
                    <label htmlFor="addrDefaultCheck" className="cursor-pointer font-medium">
                      تنظیم به‌عنوان آدرس پیش‌فرض در مرحله تسویه حساب
                    </label>
                  </div>

                  {addrFormError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold">
                      {addrFormError}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAddressFormOpen(false)}
                      className="px-4 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-bold cursor-pointer"
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      disabled={isSavingAddress}
                      onClick={() => void handleSaveAddress()}
                      className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold cursor-pointer"
                    >
                      {isSavingAddress ? 'در حال ذخیره...' : 'ذخیره آدرس'}
                    </button>
                  </div>
                </div>
              )}

              {addresses.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--accent-primary)]">
                    <MapPin className="w-7 h-7" />
                  </div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">هنوز آدرسی ذخیره نشده است</h4>
                  <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-[1.8]">
                    با ثبت نشانی و کد پستی ۱۰ رقمی در این بخش، در زمان خرید تنها با یک کلیک آدرس تحویل را انتخاب می‌کنید.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`p-4 rounded-2xl bg-[var(--bg-main)] border space-y-2.5 ${
                        addr.isDefault ? 'border-[var(--accent-primary)] shadow-sm' : 'border-[var(--border-color)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold text-[var(--text-main)]">
                          <MapPin className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                          <span>{addr.label}</span>
                          {addr.isDefault && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--badge-bg)] text-[var(--accent-primary)] text-[10px]">
                              پیش‌فرض
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {!addr.isDefault && (
                            <button
                              type="button"
                              onClick={() => void handleSetDefaultAddress(addr.id)}
                              title="تنظیم به‌عنوان پیش‌فرض"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
                            >
                              <Star className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditAddressForm(addr)}
                            title="ویرایش آدرس"
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAddress(addr.id)}
                            title="حذف آدرس"
                            className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="text-[var(--text-secondary)] leading-[1.8]">
                        {addr.province}، {addr.city} — {addr.addressLine}
                        {addr.plaque ? `، پلاک ${toPersianDigits(addr.plaque)}` : ''}
                        {addr.unit ? `، واحد ${toPersianDigits(addr.unit)}` : ''}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                        <span>
                          تحویل‌گیرنده: <strong className="text-[var(--text-main)]">{addr.recipientName}</strong> (
                          <span dir="ltr" className="tabular-nums">
                            {toPersianDigits(addr.recipientPhone)}
                          </span>
                          )
                        </span>
                        <span className="font-mono tabular-nums font-bold text-[var(--accent-primary)]">
                          کد پستی: {toPersianDigits(addr.postalCode)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'wishlist' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-5 shadow-sm">
              <div className="flex items-center gap-2 pb-4 border-b border-[var(--border-color)]">
                <Heart className="w-5 h-5 text-rose-500" />
                <h3 className="text-sm font-bold text-[var(--text-main)]">علاقه‌مندی‌های من</h3>
              </div>
              {commerceLoading && <div className="text-xs text-[var(--text-muted)]">در حال دریافت فهرست...</div>}
              {commerceError && <div role="alert" className="text-xs text-rose-600">{commerceError}</div>}
              {!commerceLoading && !commerceError && wishlistItems.length === 0 && (
                <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                  هنوز کالایی به علاقه‌مندی‌ها اضافه نکرده‌اید. روی نشان قلب در کارت هر محصول بزنید.
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {wishlistItems.map((item) => {
                  const product = products.find((candidate) => candidate.id === item.productId);
                  if (!product) {
                    return (
                      <div key={item.productId + (item.variantId || '')} className="rounded-2xl border border-[var(--border-color)] p-3 flex items-center justify-between gap-3">
                        <span className="text-xs text-[var(--text-muted)]">این کالا دیگر در کاتالوگ فعال نیست.</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const response = await fetch('/api/v1/customer/commerce/wishlist/' + encodeURIComponent(item.productId), {
                              method: 'DELETE',
                              headers: getCustomerAuthHeaders({}, supportPhone),
                            });
                            if (response.ok) setWishlistItems((prev) => prev.filter((entry) => entry.productId !== item.productId));
                          }}
                          className="text-xs text-rose-600 font-bold"
                        >حذف</button>
                      </div>
                    );
                  }
                  return (
                    <div key={item.productId + (item.variantId || '')} className="rounded-2xl border border-[var(--border-color)] p-3 flex gap-3 items-center">
                      <img src={product.image} alt={product.title} className="w-20 h-20 rounded-xl object-cover bg-[var(--bg-main)]" loading="lazy" />
                      <div className="flex-1 min-w-0 space-y-1">
                        <button type="button" onClick={() => onSelectProduct(product)} className="text-right text-xs font-bold text-[var(--text-main)] line-clamp-2">
                          {product.title}
                        </button>
                        <div className="text-xs font-bold text-[var(--accent-primary)]">{formatCurrency(product.retailPrice, currency)}</div>
                        <div className="flex items-center gap-2 pt-1">
                          <button type="button" onClick={() => onAddToCart(product)} className="text-[11px] font-bold text-[var(--accent-primary)]">افزودن به سبد</button>
                          <button
                            type="button"
                            onClick={async () => {
                              const response = await fetch('/api/v1/customer/commerce/wishlist/' + encodeURIComponent(item.productId), {
                                method: 'DELETE',
                                headers: getCustomerAuthHeaders({}, supportPhone),
                              });
                              if (response.ok) setWishlistItems((prev) => prev.filter((entry) => entry.productId !== item.productId || entry.variantId !== item.variantId));
                            }}
                            className="text-[11px] font-bold text-rose-600"
                          >حذف</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'wallet' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-6 space-y-5 shadow-sm">
              <div className="flex items-center gap-2 pb-4 border-b border-[var(--border-color)]">
                <Wallet className="w-5 h-5 text-[var(--accent-primary)]" />
                <h3 className="text-sm font-bold text-[var(--text-main)]">کیف پول گُردیه</h3>
              </div>
              {commerceLoading && <div className="text-xs text-[var(--text-muted)]">در حال دریافت موجودی...</div>}
              {commerceError && <div role="alert" className="text-xs text-rose-600">{commerceError}</div>}
              {commerceWallet && !commerceError && (
                <>
                  <div className="rounded-2xl border border-[var(--border-color)] p-5 bg-[var(--bg-main)]">
                    <div className="text-xs text-[var(--text-muted)]">موجودی قابل استفاده</div>
                    <div className="text-2xl font-bold text-[var(--accent-primary)] tabular-nums mt-1">{formatCurrency(commerceWallet.availableBalance, currency)}</div>
                    <div className="text-xs text-[var(--text-muted)] mt-3">اعتبار رزروشده برای سفارش‌های در حال پرداخت: {formatCurrency(commerceWallet.reservedBalance, currency)}</div>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[var(--text-main)]">تاریخچه تراکنش‌ها</h4>
                    {commerceWallet.history.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[var(--text-muted)]">هنوز تراکنشی برای کیف پول ثبت نشده است.</div>
                    ) : commerceWallet.history.map((entry: any) => (
                      <div key={entry.id} className="flex justify-between gap-3 border-b border-[var(--border-color)] py-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-main)]">{entry.description}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{entry.createdAt ? new Date(entry.createdAt).toLocaleString('fa-IR') : ''}</div>
                        </div>
                        <div className={`font-bold tabular-nums whitespace-nowrap ${entry.type === 'CREDIT' || entry.type === 'RELEASE' ? 'text-emerald-600 dark:text-emerald-400' : entry.type === 'DEBIT' || entry.type === 'RESERVE' ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--text-secondary)]'}`}>
                          {entry.type === 'CREDIT' ? 'اعتبار ' : entry.type === 'DEBIT' ? 'برداشت ' : entry.type === 'RESERVE' ? 'رزرو ' : entry.type === 'CAPTURE' ? 'مصرف ' : entry.type === 'RELEASE' ? 'آزادسازی ' : ''}
                          {entry.type === 'CREDIT' || entry.type === 'RELEASE' ? '+' : entry.type === 'DEBIT' || entry.type === 'RESERVE' ? '−' : ''}
                          {formatCurrency(Math.abs(Number(entry.amount)), currency)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">شارژ مستقیم کیف پول در حال حاضر فعال نیست. اعتبارهای ثبت‌شده، بازپرداخت‌ها و اصلاحات مجاز در این بخش نمایش داده می‌شوند.</p>
                </>
              )}
            </div>
          )}

          {/* TAB 3: PRIVACY, MARKETING CONSENTS & TICKET-BASED DELETION REQUEST */}
          {activeTab === 'privacy' && (
            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 space-y-6 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)]" />
                  <h3 className="text-sm font-bold text-[var(--text-main)]">حفاظت از داده‌ها، رضایت‌ها و حریم خصوصی</h3>
                </div>
                <button
                  type="button"
                  onClick={() => openCookieConsentModal()}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--accent-primary)] cursor-pointer"
                >
                  مدیریت تنظیمات کوکی‌ها
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2 text-xs text-[var(--text-main)]">
                <div className="flex items-center gap-2 text-[var(--text-main)] font-bold">
                  <Lock className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>تفکیک پردازش ضروری و اختیاری</span>
                </div>
                <p className="leading-relaxed text-[var(--text-muted)]">
                  داده‌های ضروری حساب برای پیگیری سفارش‌ها، ارسال و پشتیبانی نگهداری می‌شوند. دریافت پیام‌های تبلیغاتی کاملاً اختیاری است و از همین بخش در هر زمان قابل تغییر است.
                </p>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
                  <a href="/page/privacy" target="_blank" rel="noopener noreferrer" className="text-[var(--accent-primary)] underline font-bold">
                    مطالعه سیاست حریم خصوصی
                  </a>
                  <a href="/page/terms" target="_blank" rel="noopener noreferrer" className="text-[var(--accent-primary)] underline font-bold">
                    شرایط استفاده و خرید
                  </a>
                  <a href="/page/cookies" target="_blank" rel="noopener noreferrer" className="text-[var(--accent-primary)] underline font-bold">
                    سیاست کوکی‌ها
                  </a>
                </div>
              </div>

              {/* Optional Marketing Consents */}
              <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3 text-xs">
                <div className="font-bold text-[var(--text-main)]">تنظیمات اطلاع‌رسانی تبلیغاتی (اختیاری)</div>
                {consentsLoading ? (
                  <div className="text-[var(--text-muted)]">در حال خواندن وضعیت رضایت‌ها...</div>
                ) : (
                  <div className="space-y-2.5">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span>دریافت پیشنهادهای تبلیغاتی از طریق پیامک</span>
                      <input
                        type="checkbox"
                        disabled={consentsSaving}
                        checked={marketingSmsConsent}
                        onChange={(e) => void handleSaveMarketingConsents(e.target.checked, marketingEmailConsent)}
                        className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span>دریافت پیشنهادهای تبلیغاتی از طریق ایمیل</span>
                      <input
                        type="checkbox"
                        disabled={consentsSaving}
                        checked={marketingEmailConsent}
                        onChange={(e) => void handleSaveMarketingConsents(marketingSmsConsent, e.target.checked)}
                        className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Ticket-based Account & Data Deletion Request (No standalone delete button) */}
              <form
                onSubmit={(e) => void handleSubmitDeletionTicket(e)}
                className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3 text-xs"
              >
                <div className="font-bold text-[var(--text-main)]">
                  درخواست بررسی یا حذف حساب/اطلاعات از طریق تیکت پشتیبانی
                </div>
                <p className="text-[11px] text-[var(--text-muted)] leading-[1.8]">
                  حذف حساب به‌صورت خودکار انجام نمی‌شود؛ برای درخواست حذف حساب کاربری یا بررسی سوابق داده‌های غیرالزامی، تیکت خود را ثبت کنید تا پس از بررسی تکالیف قانونی و سفارش‌های باز اقدام شود.
                </p>
                {deletionResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-bold ${
                      deletionResult.ok
                        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/35 text-rose-500'
                    }`}
                  >
                    {deletionResult.text}
                  </div>
                )}
                <textarea
                  rows={3}
                  value={deletionReason}
                  onChange={(e) => setDeletionReason(e.target.value)}
                  placeholder="توضیح درخواست خود (مثلاً: درخواست حذف حساب کاربری یا پاکسازی داده‌های ارتباطی غیرالزامی)..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] outline-none text-[var(--text-main)] resize-none"
                />
                <button
                  type="submit"
                  disabled={deletionSubmitting}
                  className="px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold cursor-pointer"
                >
                  {deletionSubmitting ? 'در حال ثبت تیکت...' : 'ثبت تیکت درخواست بررسی / حذف'}
                </button>
              </form>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const exportPayload = {
                      exportedAt: new Date().toISOString(),
                      username: supportPhone,
                      account: customerAccount,
                      addresses,
                      orders,
                      supportSessions,
                    };
                    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `gordiyeh-user-data-${supportPhone}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    showToast('نسخه کامل داده‌های شخصی شما (JSON) دانلود شد.');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] text-xs font-bold flex items-center gap-2 transition-colors border border-[var(--border-color)] cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>دانلود نسخه کامل داده‌های شخصی من (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('commerce_os_orders');
                      localStorage.removeItem('commerce_storefront_filters');
                      localStorage.removeItem('commerce_os_last_customer');
                      setOrders([]);
                    } catch {}
                    showToast('حافظه محلی و سابقه مرورگر شما با موفقیت پاکسازی شد.');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-rose-500 text-xs font-bold flex items-center gap-2 transition-colors border border-[var(--border-color)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>پاکسازی حافظه محلی مرورگر</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};
