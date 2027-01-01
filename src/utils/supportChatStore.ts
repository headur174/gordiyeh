import { CanonicalProduct } from '../types';
import {
  CustomerAddress,
  DEFAULT_STORE_FEATURE_SETTINGS,
  StoreFeatureSettings,
  containsProfanityOrAbuse,
  normalizeDigits,
  validateSafePreferredName,
} from './iranianValidators';

export type SupportFlowType =
  | 'ONBOARD_NAME'
  | 'OFFER_OTP_ACCOUNT'
  | 'OTP_VERIFY'
  | 'GIFT'
  | 'TRACKING'
  | 'QUESTION'
  | 'OPERATOR'
  | 'PRIVACY'
  | 'HUMAN_LIVE'
  | 'TICKET_HANDOFF'
  | 'AWAITING_OWNER_DECISION'
  | 'CLOSED'
  | null;

export interface SupportFlowState {
  flow: SupportFlowType | string | null;
  step: number;
  data: Record<string, any>;
  turnCount?: number;
  failedAttemptsCount?: number;
  escalationOffered?: boolean;
  escalationOfferedAtTurn?: number;
  escalationDeclinedAtTurn?: number;
  dissatisfactionLevel?: 'NONE' | 'MILD' | 'SERIOUS';
  escalated?: boolean;
  ticketNumber?: string;
}

export type SupportReportCategoryKey =
  | 'INCORRECT_ANSWER'
  | 'TECHNICAL_ERROR'
  | 'OFFENSIVE_OR_INAPPROPRIATE'
  | 'REPEATED_OR_IRRELEVANT'
  | 'WRONG_PRODUCT_OR_ORDER_INFO'
  | 'OTHER';

export const REPORT_CATEGORIES_LIST: Array<{
  key: SupportReportCategoryKey;
  labelFa: string;
}> = [
  { key: 'INCORRECT_ANSWER', labelFa: 'پاسخ نادرست یا گمراه‌کننده' },
  { key: 'TECHNICAL_ERROR', labelFa: 'خطای فنی یا پاسخ‌ندادن چت' },
  { key: 'OFFENSIVE_OR_INAPPROPRIATE', labelFa: 'محتوای توهین‌آمیز یا نامناسب' },
  { key: 'REPEATED_OR_IRRELEVANT', labelFa: 'تکرار بیش از حد یا نامرتبط بودن پاسخ' },
  { key: 'WRONG_PRODUCT_OR_ORDER_INFO', labelFa: 'اطلاعات اشتباه درباره محصول یا سفارش' },
  { key: 'OTHER', labelFa: 'سایر موارد' },
];

export const DEFAULT_LEARNING_DISCLOSURE_FA =
  'توجه: دستیار گُردیه از هوش مصنوعی استفاده می‌کند و ممکن است گاهی خطا داشته باشد. پیام‌های گفتگو برای بهبود کیفیت پاسخ‌گویی و بررسی گزارش‌ها نگهداری می‌شوند؛ لطفاً اطلاعات حساس غیرضروری (مانند رمز کارت بانکی) ارسال نکنید.';

export interface SupportLiveAvailability {
  liveAvailable: boolean;
  onlineAgentsCount?: number;
  agents?: Array<{ username: string; displayName: string; role: string }>;
  reasonFa?: string;
}

export interface SupportAiCapabilities {
  aiEnabled: boolean;
  provider?: string;
  model?: string;
  visionSupported: boolean;
  visionUnavailableReason?: string | null;
}

export interface SupportPublicConfig {
  aiEnabled: boolean;
  journeys: Record<string, boolean>;
  escalationOffersEnabled: boolean;
  learningDisclosureFa: string;
  aiCapabilities?: SupportAiCapabilities;
  liveAvailability?: SupportLiveAvailability;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  source: string;
  sessionId?: string | null;
  customerPhone?: string | null;
  customerName?: string | null;
  contact?: string | null;
  subject: string;
  category: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  status: 'NEW' | 'UNDER_REVIEW' | 'WAITING_CUSTOMER' | 'AWAITING_OWNER_DECISION' | 'ANSWERED' | 'CLOSED';
  assignedTo?: string | null;
  attachmentIds?: string[];
  contextPacket?: any;
  messages?: Array<{
    id: string;
    senderType: string;
    senderActor: string;
    text: string;
    attachmentIds?: string[];
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAccount {
  phone: string;
  username?: string;
  preferredName?: string;
  fullName?: string;
  email?: string;
  nationalId?: string;
  addresses?: CustomerAddress[];
  accountType?: 'GUEST_1Y' | 'VERIFIED';
  isVerified?: boolean;
  verifiedAt?: string;
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupportRecommendedCard {
  productId: string;
  title: string;
  price: number;
  image?: string;
  matchReason?: string;
  watchOut?: string;
}

export interface SupportOrderCard {
  orderNumber: string;
  trackingCode?: string;
  status: string;
  customerName?: string;
  totalAmount?: number;
  createdAt?: string;
}

export interface SupportChatMessage {
  id: string;
  sender: 'user' | 'bot' | 'human_agent';
  senderActor?: string;
  senderRole?: string;
  text: string;
  timestamp: string;
  createdAt: string;
  recommendedProducts?: SupportRecommendedCard[];
  orderCard?: SupportOrderCard;
  flowTag?: string;
  sourceLabel?: string;
  focusedProductId?: string;
  attachmentIds?: string[];
  attachmentUrls?: string[];
  visionAnalyzed?: boolean;
  visionUnavailableReason?: string | null;
  escalationOffer?: {
    label: string;
    reason: string;
    liveAvailable: boolean;
  } | null;
  sourcingSuggested?: boolean;
  requestedProductSummary?: string;
  ownerDecision?: {
    id: string;
    decisionType: string;
    status: string;
  } | null;
  ticketRef?: {
    id: string;
    ticketNumber: string;
    status: string;
  } | null;
  conversationClosed?: boolean;
}

export interface SupportChatSession {
  id: string;
  ownerKey?: string;
  visitorId?: string;
  phone: string;
  customerName?: string;
  title: string;
  status: 'ACTIVE' | 'OPERATOR_REQUESTED' | 'RESOLVED';
  flowState: SupportFlowState;
  messages: SupportChatMessage[];
  focusedProductId?: string;
  focusedProductTitle?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SlashCommandDef {
  command: string;
  aliases: string[];
  label: string;
  description: string;
  actionType: SupportFlowType | 'NEW';
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  {
    command: '/هدیه',
    aliases: ['/هدیه', '/کادو', '/gift'],
    label: 'مشاوره انتخاب هدیه و گجت',
    description: 'پیشنهاد صمیمی و دقیق محصول متناسب با نیاز و بودجه شما از موجودی واقعی فروشگاه',
    actionType: 'GIFT',
  },
  {
    command: '/پیگیری',
    aliases: ['/پیگیری', '/سفارش', '/track'],
    label: 'پیگیری سفارش و کد رهگیری',
    description: 'استعلام وضعیت فعلی سفارش و کد رهگیری پستی ثبت‌شده با شماره یا کد سفارش',
    actionType: 'TRACKING',
  },
  {
    command: '/سوال',
    aliases: ['/سوال', '/پرسش', '/faq'],
    label: 'پرسش درباره کالا، تست، تعویض و ارسال',
    description: 'پاسخ روشن درباره جزئیات فنی محصولات، شرایط تست و تعویض، پرداخت و ارسال',
    actionType: 'QUESTION',
  },
  {
    command: '/اپراتور',
    aliases: ['/اپراتور', '/تماس', '/پشتیبان'],
    label: 'هماهنگی تماس با پشتیبان انسانی',
    description: 'ثبت درخواست تماس کارشناس پشتیبانی با شماره حساب کاربری شما',
    actionType: 'OPERATOR',
  },
  {
    command: '/جدید',
    aliases: ['/جدید', '/تازه', '/new'],
    label: 'شروع گفتگوی جدید',
    description: 'ساخت یک گفتگوی تازه با حفظ تمام تاریخچه گفتگوهای قبلی در حساب کاربری',
    actionType: 'NEW',
  },
  {
    command: '/حریم',
    aliases: ['/حریم', '/حذف', '/حافظه'],
    label: 'مدیریت تاریخچه و حریم خصوصی چت‌ها',
    description: 'بررسی یا پاکسازی سوابق گفتگوی ثبت‌شده برای شماره شما',
    actionType: 'PRIVACY',
  },
];

const SUPPORT_PHONE_STORAGE_KEY = 'commerce_os_support_phone';
const CHAT_VISITOR_ID_STORAGE_KEY = 'commerce_os_chat_visitor_id_v1';
const SUPPORT_SESSIONS_STORAGE_KEY = 'commerce_os_support_sessions_v1';
const CUSTOMER_ACCOUNTS_STORAGE_KEY = 'commerce_os_customer_accounts_v1';
export const SUPPORT_UPDATED_EVENT = 'gordiyeh-support-updated';

let inMemoryVisitorId: string | null = null;

export function isValidChatVisitorId(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return /^usr_[a-zA-Z0-9_-]{12,64}$/.test(raw.trim());
}

export function getOrCreateChatUserId(): string {
  if (inMemoryVisitorId && isValidChatVisitorId(inMemoryVisitorId)) {
    return inMemoryVisitorId;
  }
  try {
    const existing = localStorage.getItem(CHAT_VISITOR_ID_STORAGE_KEY);
    if (existing && isValidChatVisitorId(existing)) {
      inMemoryVisitorId = existing.trim();
      return inMemoryVisitorId;
    }
  } catch {}

  let freshToken = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      freshToken = `usr_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {}

  if (!freshToken) {
    const partA = Date.now().toString(36);
    const partB = Math.random().toString(36).slice(2, 10);
    const partC = Math.random().toString(36).slice(2, 10);
    freshToken = `usr_${partA}${partB}${partC}`;
  }

  inMemoryVisitorId = freshToken;
  try {
    localStorage.setItem(CHAT_VISITOR_ID_STORAGE_KEY, freshToken);
  } catch {}
  return freshToken;
}

// Keep verified session tokens strictly in memory (never localStorage/sessionStorage)
let activeSessionToken: string | null = null;
const guestPhoneTokens = new Map<string, string>();

export function setGuestPhoneToken(rawPhone: string, token?: string | null): void {
  const phone = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(phone) || !token || typeof token !== 'string') return;
  guestPhoneTokens.set(phone, token.trim());
}

export function getActiveCustomerSessionToken(): string | null {
  return activeSessionToken;
}

export function getCustomerAuthHeaders(
  extra: Record<string, string> = {},
  rawPhone?: string | null
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (activeSessionToken) {
    headers.Authorization = `Bearer ${activeSessionToken}`;
  }
  const normalized = rawPhone ? normalizeIranianPhone(rawPhone) : getSavedSupportPhone();
  if (normalized && isValidIranianPhone(normalized)) {
    const guestTok = guestPhoneTokens.get(normalized);
    if (guestTok) {
      headers['x-guest-token'] = guestTok;
    }
  }
  return headers;
}

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function formatPersianDate(iso?: string | null): string {
  if (!iso) {
    const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    return oneYearLater.toLocaleDateString('fa-IR');
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    return oneYearLater.toLocaleDateString('fa-IR');
  }
  return parsed.toLocaleDateString('fa-IR');
}

export function stripChatMarkdown(text: string): string {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/`{1,3}/g, '')
    .trim();
}

export function normalizeIranianPhone(raw: string): string {
  let digits = String(raw || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\s\-().]/g, '');

  if (digits.startsWith('0098')) {
    digits = '0' + digits.slice(4);
  } else if (digits.startsWith('+98')) {
    digits = '0' + digits.slice(3);
  } else if (digits.startsWith('98') && digits.length === 12) {
    digits = '0' + digits.slice(2);
  } else if (/^9\d{9}$/.test(digits)) {
    digits = '0' + digits;
  }

  return digits;
}

export function isValidIranianPhone(raw: string): boolean {
  const normalized = normalizeIranianPhone(raw);
  return /^09\d{9}$/.test(normalized);
}

const sessionAccountsMemory = new Map<string, CustomerAccount>();

export function getKnownCustomerInfo(): { name?: string; phone?: string } | null {
  try {
    const savedPhone = getSavedSupportPhone();
    if (!savedPhone || !isValidIranianPhone(savedPhone)) return null;
    const cachedAccount = getCachedCustomerAccount(savedPhone);
    return {
      name: cachedAccount?.preferredName || cachedAccount?.fullName || undefined,
      phone: savedPhone,
    };
  } catch {
    return null;
  }
}

function readAccountsMap(): Record<string, CustomerAccount> {
  try {
    const raw = localStorage.getItem(CUSTOMER_ACCOUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCachedCustomerAccount(rawPhone: string): CustomerAccount | null {
  const phone = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(phone)) return null;
  const inMem = sessionAccountsMemory.get(phone);
  if (inMem) return inMem;
  const map = readAccountsMap();
  return map[phone] || null;
}

export function saveCachedCustomerAccount(account: CustomerAccount): CustomerAccount | null {
  const phone = normalizeIranianPhone(account.phone);
  if (!isValidIranianPhone(phone)) return null;
  const isVerified = Boolean(account.isVerified || account.accountType === 'VERIFIED');
  const defaultOneYearIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  const cleanAccount: CustomerAccount = {
    phone,
    username: account.username || phone,
    preferredName: account.preferredName?.trim() || undefined,
    fullName: account.fullName?.trim() || undefined,
    email: account.email?.trim() || undefined,
    nationalId: account.nationalId?.trim() || undefined,
    addresses: Array.isArray(account.addresses) ? account.addresses : [],
    accountType: isVerified ? 'VERIFIED' : 'GUEST_1Y',
    isVerified,
    verifiedAt: account.verifiedAt,
    expiresAt: isVerified ? undefined : account.expiresAt || defaultOneYearIso,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };

  sessionAccountsMemory.set(phone, cleanAccount);

  try {
    // Store only minimal non-PII account metadata in localStorage (zero email/nationalId/addresses/fullName)
    const minimalPersisted: CustomerAccount = {
      phone: cleanAccount.phone,
      username: cleanAccount.username,
      preferredName: cleanAccount.preferredName,
      accountType: cleanAccount.accountType,
      isVerified: cleanAccount.isVerified,
      verifiedAt: cleanAccount.verifiedAt,
      expiresAt: cleanAccount.expiresAt,
      createdAt: cleanAccount.createdAt,
      updatedAt: cleanAccount.updatedAt,
    };
    const map = readAccountsMap();
    map[phone] = minimalPersisted;
    localStorage.setItem(CUSTOMER_ACCOUNTS_STORAGE_KEY, JSON.stringify(map));
    localStorage.removeItem('commerce_os_last_customer');
  } catch {}
  return cleanAccount;
}

export async function fetchStoreFeatureSettings(): Promise<StoreFeatureSettings> {
  try {
    const res = await fetch('/api/v1/settings/store-features');
    if (res.ok) {
      const data = await res.json();
      if (data?.settings) {
        return {
          ...DEFAULT_STORE_FEATURE_SETTINGS,
          ...data.settings,
        };
      }
    }
  } catch {}
  return DEFAULT_STORE_FEATURE_SETTINGS;
}

export async function identifyCustomerAccount(
  rawPhone: string
): Promise<{ isNew: boolean; account: CustomerAccount | null }> {
  const phone = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(phone)) {
    return { isNew: false, account: null };
  }

  const cached = getCachedCustomerAccount(phone);
  try {
    const res = await fetch('/api/v1/customer/account/identify', {
      method: 'POST',
      headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, phone),
      body: JSON.stringify({ phone }),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.guestToken === 'string') {
        setGuestPhoneToken(phone, data.guestToken);
      }
      if (data?.account) {
        if (data.requiresOtpReauth && cached) {
          const mergedMeta = saveCachedCustomerAccount({
            ...cached,
            preferredName: data.account.preferredName || cached.preferredName,
            isVerified: true,
            accountType: 'VERIFIED',
          });
          emitSupportUpdated(phone);
          return { isNew: false, account: mergedMeta };
        }
        const synced = saveCachedCustomerAccount(data.account);
        emitSupportUpdated(phone);
        return { isNew: Boolean(data.isNew), account: synced };
      }
    }
  } catch {}

  const fallbackAccount: CustomerAccount = cached || {
    phone,
    username: phone,
    accountType: 'GUEST_1Y',
    isVerified: false,
    expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: new Date().toISOString(),
  };
  saveCachedCustomerAccount(fallbackAccount);
  emitSupportUpdated(phone);
  return { isNew: !cached, account: fallbackAccount };
}

export interface ProfileUpdatePayload {
  preferredName?: string;
  fullName?: string;
  email?: string;
  nationalId?: string;
  addresses?: CustomerAddress[];
  keepOneYearGuest?: boolean;
}

export async function updateCustomerProfile(
  rawPhone: string,
  updates: ProfileUpdatePayload
): Promise<{ ok: boolean; account: CustomerAccount | null; error?: string }> {
  const phone = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(phone)) {
    return { ok: false, account: null, error: 'شماره موبایل نامعتبر است.' };
  }

  const payload: Record<string, unknown> = { phone };
  if (typeof updates.preferredName === 'string') {
    const strippedPref = stripChatMarkdown(updates.preferredName).trim();
    if (strippedPref.length > 0) {
      const prefCheck = validateSafePreferredName(strippedPref);
      if (!prefCheck.ok) {
        return {
          ok: false,
          account: null,
          error: prefCheck.reason || 'نام انتخابی معتبر نیست.',
        };
      }
      payload.preferredName = prefCheck.cleaned;
    } else {
      payload.preferredName = '';
    }
  }
  if (typeof updates.fullName === 'string') {
    const trimmedFull = updates.fullName.trim();
    if (trimmedFull.length > 0 && containsProfanityOrAbuse(trimmedFull)) {
      return {
        ok: false,
        account: null,
        error: 'نام و نام خانوادگی واردشده حاوی عبارات نامناسب یا غیرمجاز است.',
      };
    }
    payload.fullName = trimmedFull;
  }
  if (typeof updates.email === 'string') {
    payload.email = updates.email.trim();
  }
  if (typeof updates.nationalId === 'string') {
    payload.nationalId = normalizeDigits(updates.nationalId);
  }
  if (Array.isArray(updates.addresses)) {
    payload.addresses = updates.addresses;
  }
  if (typeof updates.keepOneYearGuest === 'boolean') {
    payload.keepOneYearGuest = updates.keepOneYearGuest;
  }

  try {
    const res = await fetch('/api/v1/customer/account', {
      method: 'PATCH',
      headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, phone),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        account: null,
        error:
          res.status === 401
            ? data?.error || 'برای ویرایش اطلاعات این حساب تاییدشده، لطفاً ابتدا کد پیامکی را تایید کنید.'
            : data?.error || 'خطا در ذخیره اطلاعات حساب کاربری.',
      };
    }

    const saved = data?.account ? saveCachedCustomerAccount(data.account) : null;
    if (saved?.preferredName) {
      const sessions = getLocalSessionsForPhone(phone);
      if (sessions.length > 0) {
        writeLocalSessionsForPhone(
          phone,
          sessions.map((s) => ({ ...s, customerName: saved.preferredName }))
        );
      } else {
        emitSupportUpdated(phone);
      }
    } else {
      emitSupportUpdated(phone);
    }

    return { ok: true, account: saved };
  } catch {
    return {
      ok: false,
      account: null,
      error: 'خطا در برقراری ارتباط با سرور برای ذخیره اطلاعات.',
    };
  }
}

export async function updateCustomerPreferredName(
  rawPhone: string,
  preferredName: string,
  fullName?: string
): Promise<CustomerAccount | null> {
  const cleanName = stripChatMarkdown(preferredName).trim();
  if (cleanName.length < 2) return null;
  const result = await updateCustomerProfile(rawPhone, {
    preferredName: cleanName,
    ...(typeof fullName === 'string' ? { fullName } : {}),
  });
  return result.account;
}

export async function optOutToOneYearGuest(rawPhone: string): Promise<CustomerAccount | null> {
  const res = await updateCustomerProfile(rawPhone, { keepOneYearGuest: true });
  return res.account;
}

export async function requestOtpCode(rawPhone: string): Promise<{
  ok: boolean;
  provider?: string;
  expiresInSeconds?: number;
  retryAfterSeconds?: number;
  code?: string;
  error?: string;
}> {
  const phone = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(phone)) {
    return { ok: false, error: 'شماره موبایل معتبر ۱۱ رقمی الزامی است.' };
  }
  try {
    const res = await fetch('/api/v1/auth/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        code: data?.code,
        retryAfterSeconds: data?.retryAfterSeconds,
        error: data?.error || 'ارسال پیامک تایید انجام نشد.',
      };
    }
    return {
      ok: true,
      provider: data?.provider,
      expiresInSeconds: data?.expiresInSeconds,
    };
  } catch {
    return { ok: false, error: 'خطا در اتصال به سرویس پیامک سرور.' };
  }
}

export async function verifyOtpCode(
  rawPhone: string,
  rawCode: string,
  options?: { acceptTerms?: boolean; acceptPrivacy?: boolean; acceptMarketingSms?: boolean; acceptMarketingEmail?: boolean }
): Promise<{
  ok: boolean;
  account?: CustomerAccount | null;
  error?: string;
}> {
  const phone = normalizeIranianPhone(rawPhone);
  const code = normalizeDigits(rawCode).replace(/\D/g, '');
  if (!isValidIranianPhone(phone) || code.length < 4) {
    return { ok: false, error: 'کد تایید پیامکی واردشده معتبر نیست.' };
  }
  try {
    const res = await fetch('/api/v1/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ phone, code, ...(options || {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || 'کد تایید نادرست یا منقضی شده است.',
      };
    }
    if (typeof data?.sessionToken === 'string') {
      activeSessionToken = data.sessionToken;
    }
    const synced = data?.account ? saveCachedCustomerAccount(data.account) : null;
    emitSupportUpdated(phone);
    return { ok: true, account: synced };
  } catch {
    return { ok: false, error: 'خطا در تایید کد پیامکی.' };
  }
}

export async function restoreCustomerSession(): Promise<CustomerAccount | null> {
  try {
    const res = await fetch('/api/v1/auth/session', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.account?.isVerified || !data.account.phone) return null;
    const account = saveCachedCustomerAccount(data.account);
    setSavedSupportPhone(account.phone);
    return account;
  } catch {
    return null;
  }
}

export function getSavedSupportPhone(): string {
  try {
    const direct = localStorage.getItem(SUPPORT_PHONE_STORAGE_KEY);
    if (direct && isValidIranianPhone(direct)) {
      return normalizeIranianPhone(direct);
    }
    const known = getKnownCustomerInfo();
    if (known?.phone && isValidIranianPhone(known.phone)) {
      return known.phone;
    }
  } catch {}
  return '';
}

export function emitSupportUpdated(phone?: string) {
  try {
    window.dispatchEvent(new CustomEvent(SUPPORT_UPDATED_EVENT, { detail: { phone } }));
  } catch {}
}

export function setSavedSupportPhone(rawPhone: string): string | null {
  const normalized = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(normalized)) return null;
  try {
    localStorage.setItem(SUPPORT_PHONE_STORAGE_KEY, normalized);
    emitSupportUpdated(normalized);
  } catch {}
  return normalized;
}

export function clearSavedSupportPhone(): void {
  activeSessionToken = null;
  guestPhoneTokens.clear();
  try {
    localStorage.removeItem(SUPPORT_PHONE_STORAGE_KEY);
    emitSupportUpdated('');
  } catch {}
}

/** Clear browser-local customer context after an explicitly configured public kiosk timeout. */
export function clearKioskCustomerContext(): void {
  activeSessionToken = null;
  guestPhoneTokens.clear();
  sessionAccountsMemory.clear();
  inMemoryVisitorId = null;
  try {
    [SUPPORT_PHONE_STORAGE_KEY, CHAT_VISITOR_ID_STORAGE_KEY, SUPPORT_SESSIONS_STORAGE_KEY,
      CUSTOMER_ACCOUNTS_STORAGE_KEY, "commerce_os_last_customer", "commerce_os_orders"]
      .forEach((key) => localStorage.removeItem(key));
    emitSupportUpdated("");
  } catch {}
}

function resolveOwnerKeyFromString(rawOwnerOrPhone?: string | null): string {
  const normalizedPhone = normalizeIranianPhone(rawOwnerOrPhone || '');
  if (isValidIranianPhone(normalizedPhone)) return normalizedPhone;
  const trimmed = String(rawOwnerOrPhone || '').trim();
  if (isValidChatVisitorId(trimmed)) return trimmed;
  return '';
}

export function resolveSessionOwnerKey(session: SupportChatSession): string {
  if (session.ownerKey) {
    const resolvedExplicit = resolveOwnerKeyFromString(session.ownerKey);
    if (resolvedExplicit) return resolvedExplicit;
  }
  const normalizedPhone = normalizeIranianPhone(session.phone || '');
  if (isValidIranianPhone(normalizedPhone)) return normalizedPhone;
  if (session.visitorId && isValidChatVisitorId(session.visitorId)) {
    return session.visitorId.trim();
  }
  return '';
}

function readAllLocalSessionsMap(): Record<string, SupportChatSession[]> {
  try {
    const raw = localStorage.getItem(SUPPORT_SESSIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalSessionsForOwner(ownerKey: string, sessions: SupportChatSession[]) {
  const cleanKey = resolveOwnerKeyFromString(ownerKey);
  if (!cleanKey) return;
  try {
    const map = readAllLocalSessionsMap();
    map[cleanKey] = sessions
      .slice()
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 50);
    localStorage.setItem(SUPPORT_SESSIONS_STORAGE_KEY, JSON.stringify(map));
    emitSupportUpdated(cleanKey);
  } catch {}
}

function writeLocalSessionsForPhone(phone: string, sessions: SupportChatSession[]) {
  writeLocalSessionsForOwner(phone, sessions);
}

export function getLocalSessionsForOwner(ownerOrPhone: string): SupportChatSession[] {
  const cleanKey = resolveOwnerKeyFromString(ownerOrPhone);
  if (!cleanKey) return [];
  const map = readAllLocalSessionsMap();
  const list = Array.isArray(map[cleanKey]) ? map[cleanKey] : [];
  return list.slice().sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function getLocalSessionsForPhone(rawPhone: string): SupportChatSession[] {
  const phone = normalizeIranianPhone(rawPhone);
  if (!isValidIranianPhone(phone)) return [];
  return getLocalSessionsForOwner(phone);
}

export function getProductAiSourceDisplayLabel(product?: CanonicalProduct | null): string {
  if (!product) return 'کاتالوگ مستند گُردیه';
  const src = product.aiSource;
  if (src?.sourceTitle?.trim()) return src.sourceTitle.trim();
  switch (src?.sourceMode) {
    case 'CUSTOM_TEXT':
      return 'منبع متنی و دیتاشیت اختصاصی کالا';
    case 'PRODUCT_CARD_AND_URL':
      return 'کارت محصول + لینک مرجع اختصاصی';
    case 'WEB_REVIEWS_AND_CARD':
      return 'کارت محصول + نقدهای معتبر وب';
    case 'PRODUCT_CARD':
    default:
      return 'کارت مستند و جدول مشخصات کالا';
  }
}

export function createProductConsultationSession(
  rawPhone: string,
  product: CanonicalProduct,
  accountOrName?: CustomerAccount | string | null,
  explicitVisitorId?: string
): SupportChatSession {
  const now = new Date();
  const nowIso = now.toISOString();
  const timeStr = now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
  const visitorId =
    explicitVisitorId && isValidChatVisitorId(explicitVisitorId)
      ? explicitVisitorId.trim()
      : getOrCreateChatUserId();
  const normalized = normalizeIranianPhone(rawPhone);
  const hasPhone = isValidIranianPhone(normalized);
  const phone = hasPhone ? normalized : '';
  const ownerKey = hasPhone ? normalized : visitorId;

  const cachedAccount = hasPhone ? getCachedCustomerAccount(normalized) : null;
  const preferredName = (
    typeof accountOrName === 'string'
      ? accountOrName
      : accountOrName?.preferredName || cachedAccount?.preferredName || ''
  ).trim();

  const sourceLabel = getProductAiSourceDisplayLabel(product);
  const greetingName = preferredName ? `${preferredName} عزیز` : 'دوست گرامی';

  return {
    id: `sup_prod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ownerKey,
    visitorId,
    phone,
    customerName: preferredName,
    title: `مشاوره ${product.title.slice(0, 34)}`,
    status: 'ACTIVE',
    flowState: { flow: 'QUESTION', step: 0, data: { activeIntent: '/سوال' } },
    focusedProductId: product.id,
    focusedProductTitle: product.title,
    createdAt: nowIso,
    updatedAt: nowIso,
    messages: [
      {
        id: `bot_prod_welcome_${Date.now()}`,
        sender: 'bot',
        text: `سلام ${greetingName}! الان مستقیماً روی محصول «${product.title}» متمرکز هستم.\nتمام پاسخ‌ها فقط از روی «${sourceLabel}» داده می‌شه و حدس یا اطلاعات تصادفی ارائه نمی‌شه.\nهر سؤالی درباره مشخصات، محدودیت‌ها یا شرایط تست و ارسال این کالا دارید بپرسید.`,
        timestamp: timeStr,
        createdAt: nowIso,
        sourceLabel,
        focusedProductId: product.id,
      },
    ],
  };
}

export function createFreshSession(
  rawPhone: string,
  accountOrName?: CustomerAccount | string | null,
  explicitVisitorId?: string
): SupportChatSession {
  const now = new Date();
  const nowIso = now.toISOString();
  const timeStr = now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
  const visitorId =
    explicitVisitorId && isValidChatVisitorId(explicitVisitorId)
      ? explicitVisitorId.trim()
      : getOrCreateChatUserId();
  const normalized = normalizeIranianPhone(rawPhone);
  const hasPhone = isValidIranianPhone(normalized);
  const phone = hasPhone ? normalized : '';
  const ownerKey = hasPhone ? normalized : visitorId;

  const cachedAccount = hasPhone ? getCachedCustomerAccount(normalized) : null;
  const preferredName = (
    typeof accountOrName === 'string'
      ? accountOrName
      : accountOrName?.preferredName || cachedAccount?.preferredName || ''
  ).trim();

  const needsPreferredName = hasPhone && !preferredName;

  const welcomeText = needsPreferredName
    ? `سلام! خیلی خوش اومدید به گُردیه.\nدوست دارید چی صداتون کنم؟`
    : preferredName
    ? `سلام ${preferredName} عزیز! خوش برگشتید.\nهر سؤالی درباره محصولات، انتخاب هدیه یا وضعیت سفارشتون دارید بپرسید، یا با تایپ «/» لیست درخواست‌ها رو باز کنید.`
    : `سلام دوست گرامی! خیلی خوش اومدید به پشتیبانی گُردیه.\nهر سؤالی درباره محصولات، مقایسه مدل‌ها یا راهنمای خرید دارید بپرسید، یا با تایپ «/» گزینه‌ها رو ببینید.`;

  return {
    id: `sup_sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ownerKey,
    visitorId,
    phone,
    customerName: preferredName,
    title: 'گفتگوی جدید پشتیبانی',
    status: 'ACTIVE',
    flowState: needsPreferredName
      ? { flow: 'ONBOARD_NAME', step: 1, data: {} }
      : { flow: null, step: 0, data: {} },
    createdAt: nowIso,
    updatedAt: nowIso,
    messages: [
      {
        id: `bot_welcome_${Date.now()}`,
        sender: 'bot',
        text: welcomeText,
        timestamp: timeStr,
        createdAt: nowIso,
      },
    ],
  };
}

export function upsertLocalSession(session: SupportChatSession): SupportChatSession[] {
  const visitorId = isValidChatVisitorId(session.visitorId)
    ? session.visitorId!.trim()
    : getOrCreateChatUserId();
  const ownerKey = resolveSessionOwnerKey(session) || visitorId;
  const normalizedSession: SupportChatSession = {
    ...session,
    ownerKey,
    visitorId,
    phone: isValidIranianPhone(normalizeIranianPhone(session.phone || ''))
      ? normalizeIranianPhone(session.phone || '')
      : '',
  };

  const existing = getLocalSessionsForOwner(ownerKey);
  const idx = existing.findIndex((s) => s.id === normalizedSession.id);
  const next =
    idx >= 0
      ? existing.map((s, i) => (i === idx ? normalizedSession : s))
      : [normalizedSession, ...existing];
  writeLocalSessionsForOwner(ownerKey, next);
  return next;
}

export async function syncSessionToServer(session: SupportChatSession): Promise<void> {
  const visitorId = isValidChatVisitorId(session.visitorId)
    ? session.visitorId!.trim()
    : getOrCreateChatUserId();
  const normalizedPhone = normalizeIranianPhone(session.phone || '');
  const phone = isValidIranianPhone(normalizedPhone) ? normalizedPhone : '';
  const ownerKey = resolveSessionOwnerKey(session) || visitorId;
  if (!ownerKey) return;

  try {
    await fetch('/api/v1/support/sessions', {
      method: 'POST',
      headers: getCustomerAuthHeaders(
        {
          'Content-Type': 'application/json',
          'x-chat-user-id': visitorId,
        },
        phone
      ),
      body: JSON.stringify({
        ...session,
        ownerKey,
        visitorId,
        phone,
      }),
    });
  } catch {
    // Offline fallback stays safely in localStorage
  }
}

export async function saveSessionLocallyAndRemote(
  session: SupportChatSession
): Promise<SupportChatSession[]> {
  const updatedList = upsertLocalSession(session);
  const savedItem = updatedList.find((s) => s.id === session.id) || session;
  void syncSessionToServer(savedItem);
  return updatedList;
}

export async function fetchAndMergeSessionsByOwner(
  ownerOrPhone: string
): Promise<SupportChatSession[]> {
  const cleanKey = resolveOwnerKeyFromString(ownerOrPhone);
  if (!cleanKey) return [];
  const local = getLocalSessionsForOwner(cleanKey);
  const isPhone = isValidIranianPhone(cleanKey);
  const visitorId = isPhone ? getOrCreateChatUserId() : cleanKey;

  try {
    const query = isPhone
      ? `phone=${encodeURIComponent(cleanKey)}&visitorId=${encodeURIComponent(visitorId)}`
      : `visitorId=${encodeURIComponent(visitorId)}`;
    const res = await fetch(`/api/v1/support/sessions?${query}`, {
      headers: getCustomerAuthHeaders({ 'x-chat-user-id': visitorId }, isPhone ? cleanKey : undefined),
    });
    if (!res.ok) return local;
    const data = await res.json();
    const remote: SupportChatSession[] = Array.isArray(data?.sessions) ? data.sessions : [];

    const byId = new Map<string, SupportChatSession>();
    for (const s of local) {
      byId.set(s.id, s);
    }
    for (const r of remote) {
      const existing = byId.get(r.id);
      if (!existing) {
        byId.set(r.id, r);
      } else {
        const remoteMsgs = r.messages?.length || 0;
        const localMsgs = existing.messages?.length || 0;
        const remoteTime = new Date(r.updatedAt || 0).getTime();
        const localTime = new Date(existing.updatedAt || 0).getTime();
        if (remoteMsgs > localMsgs || (remoteMsgs === localMsgs && remoteTime >= localTime)) {
          byId.set(r.id, r);
        }
      }
    }

    const merged = Array.from(byId.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    writeLocalSessionsForOwner(cleanKey, merged);

    for (const l of local) {
      if (!remote.some((r) => r.id === l.id) && (l.messages?.length || 0) > 1) {
        void syncSessionToServer(l);
      }
    }

    return merged;
  } catch {
    return local;
  }
}

export async function fetchAndMergeSessions(rawPhone: string): Promise<SupportChatSession[]> {
  return fetchAndMergeSessionsByOwner(rawPhone);
}

export function clearLocalSessionsBucket(ownerOrPhone: string): void {
  const cleanKey = resolveOwnerKeyFromString(ownerOrPhone);
  if (!cleanKey) return;
  try {
    const map = readAllLocalSessionsMap();
    delete map[cleanKey];
    localStorage.setItem(SUPPORT_SESSIONS_STORAGE_KEY, JSON.stringify(map));
    emitSupportUpdated(cleanKey);
  } catch {}
}

export async function clearSessionsForOwner(ownerOrPhone: string): Promise<void> {
  const cleanKey = resolveOwnerKeyFromString(ownerOrPhone);
  if (!cleanKey) return;
  const isPhone = isValidIranianPhone(cleanKey);
  const visitorId = isPhone ? getOrCreateChatUserId() : cleanKey;
  clearLocalSessionsBucket(cleanKey);
  try {
    const query = isPhone
      ? `phone=${encodeURIComponent(cleanKey)}`
      : `visitorId=${encodeURIComponent(visitorId)}`;
    await fetch(`/api/v1/support/sessions?${query}`, {
      method: 'DELETE',
      headers: getCustomerAuthHeaders({ 'x-chat-user-id': visitorId }, isPhone ? cleanKey : undefined),
    });
  } catch {}
}

export async function clearSessionsForPhone(rawPhone: string): Promise<void> {
  return clearSessionsForOwner(rawPhone);
}

function nowMeta() {
  const now = new Date();
  return {
    nowIso: now.toISOString(),
    timeStr: now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
  };
}

function matchSlashCommand(text: string): SlashCommandDef | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const firstToken = trimmed.split(/\s+/)[0].toLowerCase();
  return (
    SLASH_COMMANDS.find((cmd) =>
      cmd.aliases.some((alias) => alias.toLowerCase() === firstToken)
    ) || null
  );
}

function extractCleanPreferredName(raw: string): {
  ok: boolean;
  name: string;
  reason?: string;
} {
  let cleaned = stripChatMarkdown(raw)
    .replace(/^(سلام|درود|عرض ادب)[،,.\s!]+/i, '')
    .replace(/^(منو|من را|اسم من|اسمم|نام من|نامم|به من|لطفاً منو|لطفا منو)\s+/i, '')
    .replace(/\s+(صدا کن|صدام کن|صدا بزن|صدام بزن|صدا کنید|هستم|هست|بگو|بگید)[.!،,\s]*$/i, '')
    .replace(/["«»'()!?.،؛:]/g, '')
    .trim();

  if (!cleaned || cleaned.startsWith('/')) {
    return {
      ok: false,
      name: '',
      reason: 'متوجه اسمتون نشدم؛ لطفاً یک اسم کوتاه که دوست دارید باهاش صداتون کنم بنویسید.',
    };
  }

  const check = validateSafePreferredName(cleaned);
  if (!check.ok) {
    return {
      ok: false,
      name: '',
      reason: check.reason,
    };
  }

  return { ok: true, name: check.cleaned };
}

export const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_SUPPORT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function getAuthorizedAttachmentUrl(
  attachmentId: string,
  rawPhone?: string | null,
  explicitVisitorId?: string | null
): string {
  const visitorId =
    explicitVisitorId && isValidChatVisitorId(explicitVisitorId)
      ? explicitVisitorId.trim()
      : getOrCreateChatUserId();
  const phone = rawPhone ? normalizeIranianPhone(rawPhone) : '';
  const params = new URLSearchParams();
  if (isValidIranianPhone(phone)) {
    params.set('phone', phone);
  }
  if (visitorId) {
    params.set('visitorId', visitorId);
  }
  return `/api/v1/support/attachments/${encodeURIComponent(attachmentId)}?${params.toString()}`;
}

export async function fetchSupportPublicConfig(): Promise<SupportPublicConfig> {
  try {
    const res = await fetch('/api/v1/support/config/public');
    if (res.ok) {
      const data = await res.json();
      if (data?.config) {
        return {
          aiEnabled: data.config.aiEnabled !== false,
          journeys: data.config.journeys || {},
          escalationOffersEnabled: data.config.escalationOffersEnabled !== false,
          learningDisclosureFa: data.config.learningDisclosureFa || DEFAULT_LEARNING_DISCLOSURE_FA,
          aiCapabilities: data.aiCapabilities,
          liveAvailability: data.liveAvailability,
        };
      }
    }
  } catch {}
  return {
    aiEnabled: true,
    journeys: {},
    escalationOffersEnabled: true,
    learningDisclosureFa: DEFAULT_LEARNING_DISCLOSURE_FA,
    liveAvailability: { liveAvailable: false },
  };
}

export async function fetchSupportAvailability(): Promise<{
  liveAvailability: SupportLiveAvailability;
  aiCapabilities?: SupportAiCapabilities;
}> {
  try {
    const res = await fetch('/api/v1/support/availability');
    if (res.ok) {
      const data = await res.json();
      return {
        liveAvailability: data?.liveAvailability || { liveAvailable: false },
        aiCapabilities: data?.aiCapabilities,
      };
    }
  } catch {}
  return { liveAvailability: { liveAvailable: false } };
}

export async function uploadSupportImage(
  file: File,
  opts: { sessionId?: string; ticketId?: string; phone?: string; visitorId?: string } = {}
): Promise<{
  ok: boolean;
  attachment?: { id: string; mimeType: string; sizeBytes: number; originalName: string; url: string };
  error?: string;
}> {
  if (!ALLOWED_SUPPORT_IMAGE_TYPES.includes((file.type || '').toLowerCase())) {
    return { ok: false, error: 'فقط تصاویر با فرمت JPEG، PNG یا WebP پشتیبانی می‌شوند.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'فایل تصویر خالی است.' };
  }
  if (file.size > MAX_SUPPORT_IMAGE_BYTES) {
    return { ok: false, error: 'حجم تصویر نباید بیشتر از ۵ مگابایت باشد.' };
  }
  const visitorId =
    opts.visitorId && isValidChatVisitorId(opts.visitorId)
      ? opts.visitorId.trim()
      : getOrCreateChatUserId();
  const phone = opts.phone ? normalizeIranianPhone(opts.phone) : '';
  const form = new FormData();
  form.append('image', file);
  if (isValidIranianPhone(phone)) form.append('phone', phone);
  if (visitorId) form.append('visitorId', visitorId);
  if (opts.sessionId) form.append('sessionId', opts.sessionId);
  if (opts.ticketId) form.append('ticketId', opts.ticketId);

  try {
    const res = await fetch('/api/v1/support/attachments', {
      method: 'POST',
      headers: getCustomerAuthHeaders({ 'x-chat-user-id': visitorId }, isValidIranianPhone(phone) ? phone : undefined),
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.attachment) {
      return { ok: false, error: data?.error || 'بارگذاری تصویر با خطا مواجه شد.' };
    }
    return {
      ok: true,
      attachment: {
        ...data.attachment,
        url: getAuthorizedAttachmentUrl(data.attachment.id, phone, visitorId),
      },
    };
  } catch {
    return { ok: false, error: 'خطا در اتصال به سرور برای بارگذاری تصویر.' };
  }
}

export async function submitSupportReport(params: {
  sessionId: string;
  messageId?: string;
  category: SupportReportCategoryKey;
  note?: string;
  phone?: string;
  visitorId?: string;
  contextMessages?: Array<{ id?: string; sender?: string; text?: string }>;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  created?: boolean;
  report?: { id: string; category: string; status: string; createdAt: string };
  message?: string;
  error?: string;
}> {
  const visitorId =
    params.visitorId && isValidChatVisitorId(params.visitorId)
      ? params.visitorId.trim()
      : getOrCreateChatUserId();
  const phone = params.phone ? normalizeIranianPhone(params.phone) : '';
  try {
    const res = await fetch('/api/v1/support/reports', {
      method: 'POST',
      headers: getCustomerAuthHeaders(
        { 'Content-Type': 'application/json', 'x-chat-user-id': visitorId },
        isValidIranianPhone(phone) ? phone : undefined
      ),
      body: JSON.stringify({
        sessionId: params.sessionId,
        messageId: params.messageId,
        category: params.category,
        note: params.note,
        phone: isValidIranianPhone(phone) ? phone : undefined,
        visitorId,
        contextMessages: params.contextMessages,
        idempotencyKey: params.idempotencyKey,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || 'ثبت گزارش مشکل ناموفق بود.' };
    }
    return {
      ok: true,
      created: Boolean(data.created),
      report: data.report,
      message: data.message,
    };
  } catch {
    return { ok: false, error: 'خطا در ارتباط با سرور برای ثبت گزارش.' };
  }
}

export async function createSupportTicket(params: {
  subject: string;
  message: string;
  category?: string;
  source?: 'CHAT_ESCALATION' | 'CONTACT_FORM' | 'OFFLINE_HANDOFF' | 'DELETION_REQUEST' | 'OWNER_ESCALATION';
  sessionId?: string;
  phone?: string;
  visitorId?: string;
  customerName?: string;
  contact?: string;
  attachmentIds?: string[];
}): Promise<{
  ok: boolean;
  ticketNumber?: string;
  ticket?: SupportTicketRecord;
  message?: string;
  error?: string;
}> {
  const visitorId =
    params.visitorId && isValidChatVisitorId(params.visitorId)
      ? params.visitorId.trim()
      : getOrCreateChatUserId();
  const phone = params.phone ? normalizeIranianPhone(params.phone) : '';
  try {
    const res = await fetch('/api/v1/support/tickets', {
      method: 'POST',
      headers: getCustomerAuthHeaders(
        { 'Content-Type': 'application/json', 'x-chat-user-id': visitorId },
        isValidIranianPhone(phone) ? phone : undefined
      ),
      body: JSON.stringify({
        ...params,
        phone: isValidIranianPhone(phone) ? phone : undefined,
        visitorId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || 'ثبت تیکت پشتیبانی ناموفق بود.' };
    }
    return {
      ok: true,
      ticketNumber: data.ticketNumber,
      ticket: data.ticket,
      message: data.message,
    };
  } catch {
    return { ok: false, error: 'خطا در اتصال به سرور برای ثبت تیکت.' };
  }
}

export async function fetchCustomerTickets(
  rawPhone?: string | null,
  explicitVisitorId?: string | null
): Promise<SupportTicketRecord[]> {
  const visitorId =
    explicitVisitorId && isValidChatVisitorId(explicitVisitorId)
      ? explicitVisitorId.trim()
      : getOrCreateChatUserId();
  const phone = rawPhone ? normalizeIranianPhone(rawPhone) : '';
  const query = isValidIranianPhone(phone)
    ? `phone=${encodeURIComponent(phone)}&visitorId=${encodeURIComponent(visitorId)}`
    : `visitorId=${encodeURIComponent(visitorId)}`;
  try {
    const res = await fetch(`/api/v1/support/tickets?${query}`, {
      headers: getCustomerAuthHeaders(
        { 'x-chat-user-id': visitorId },
        isValidIranianPhone(phone) ? phone : undefined
      ),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data?.tickets) ? data.tickets : [];
  } catch {
    return [];
  }
}

export async function replyToSupportTicket(
  ticketIdOrNumber: string,
  text: string,
  rawPhone?: string | null,
  explicitVisitorId?: string | null
): Promise<{ ok: boolean; ticket?: SupportTicketRecord; error?: string }> {
  const visitorId =
    explicitVisitorId && isValidChatVisitorId(explicitVisitorId)
      ? explicitVisitorId.trim()
      : getOrCreateChatUserId();
  const phone = rawPhone ? normalizeIranianPhone(rawPhone) : '';
  try {
    const res = await fetch(`/api/v1/support/tickets/${encodeURIComponent(ticketIdOrNumber)}/messages`, {
      method: 'POST',
      headers: getCustomerAuthHeaders(
        { 'Content-Type': 'application/json', 'x-chat-user-id': visitorId },
        isValidIranianPhone(phone) ? phone : undefined
      ),
      body: JSON.stringify({
        text,
        phone: isValidIranianPhone(phone) ? phone : undefined,
        visitorId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || 'ارسال پاسخ در تیکت ناموفق بود.' };
    }
    return { ok: true, ticket: data.ticket };
  } catch {
    return { ok: false, error: 'خطا در اتصال به سرور.' };
  }
}

export async function submitSourcingRequest(params: {
  productName: string;
  intendedUse?: string;
  specs?: string;
  contact?: string;
  consentGiven: boolean;
  sessionId?: string;
  phone?: string;
  visitorId?: string;
}): Promise<{ ok: boolean; message?: string; request?: any; error?: string }> {
  const visitorId =
    params.visitorId && isValidChatVisitorId(params.visitorId)
      ? params.visitorId.trim()
      : getOrCreateChatUserId();
  const phone = params.phone ? normalizeIranianPhone(params.phone) : '';
  try {
    const res = await fetch('/api/v1/support/sourcing-requests', {
      method: 'POST',
      headers: getCustomerAuthHeaders(
        { 'Content-Type': 'application/json', 'x-chat-user-id': visitorId },
        isValidIranianPhone(phone) ? phone : undefined
      ),
      body: JSON.stringify({
        ...params,
        phone: isValidIranianPhone(phone) ? phone : undefined,
        visitorId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || 'ثبت درخواست تامین کالا ناموفق بود.' };
    }
    return { ok: true, message: data.message, request: data.request };
  } catch {
    return { ok: false, error: 'خطا در اتصال به سرور برای ثبت درخواست تامین.' };
  }
}

export async function pollSupportSession(
  sessionId: string,
  rawPhone?: string | null,
  explicitVisitorId?: string | null
): Promise<SupportChatSession | null> {
  if (!sessionId) return null;
  const visitorId =
    explicitVisitorId && isValidChatVisitorId(explicitVisitorId)
      ? explicitVisitorId.trim()
      : getOrCreateChatUserId();
  const phone = rawPhone ? normalizeIranianPhone(rawPhone) : '';
  const query = isValidIranianPhone(phone)
    ? `phone=${encodeURIComponent(phone)}&visitorId=${encodeURIComponent(visitorId)}`
    : `visitorId=${encodeURIComponent(visitorId)}`;
  try {
    const res = await fetch(`/api/v1/support/sessions/${encodeURIComponent(sessionId)}?${query}`, {
      headers: getCustomerAuthHeaders(
        { 'x-chat-user-id': visitorId },
        isValidIranianPhone(phone) ? phone : undefined
      ),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    if (!data?.session) return null;
    const remoteSess = data.session as SupportChatSession;
    const normalizedMsgs = (Array.isArray(remoteSess.messages) ? remoteSess.messages : []).map((m: any) => ({
      ...m,
      timestamp:
        m.timestamp ||
        (m.createdAt
          ? new Date(m.createdAt).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
          : ''),
    }));
    const hydrated: SupportChatSession = {
      ...remoteSess,
      messages: normalizedMsgs,
    };
    upsertLocalSession(hydrated);
    return hydrated;
  } catch {
    return null;
  }
}

export interface BotTurnResult {
  updatedSession: SupportChatSession;
  triggeredNewSession?: boolean;
  clearedHistory?: boolean;
  errorMessage?: string;
}

export interface ConversationalTurnOptions {
  attachmentIds?: string[];
  attachmentUrls?: string[];
  action?: 'REQUEST_HUMAN' | 'DECLINE_ESCALATION';
}

export async function processConversationalTurn(
  session: SupportChatSession,
  rawInput: string,
  products: CanonicalProduct[] = [],
  focusedProductId?: string | null,
  options: ConversationalTurnOptions = {}
): Promise<BotTurnResult> {
  const text = rawInput.trim();
  const attachmentIds = Array.isArray(options.attachmentIds) ? options.attachmentIds : [];
  const attachmentUrls = Array.isArray(options.attachmentUrls) ? options.attachmentUrls : [];
  const action = options.action;

  if (!text && attachmentIds.length === 0 && !action) {
    return { updatedSession: session };
  }

  const { nowIso, timeStr } = nowMeta();
  const normalized = normalizeIranianPhone(session.phone);
  const phone = isValidIranianPhone(normalized) ? normalized : '';
  const visitorId = isValidChatVisitorId(session.visitorId)
    ? session.visitorId!.trim()
    : getOrCreateChatUserId();
  const ownerKey = phone || visitorId;
  const cachedAccount = phone ? getCachedCustomerAccount(phone) : null;
  const effectivePreferredName = (
    session.customerName ||
    cachedAccount?.preferredName ||
    ''
  ).trim();
  const effectiveFocusedProductId = (focusedProductId || session.focusedProductId || '').trim();

  // 1. Handle /جدید (Create fresh session using known preferredName)
  const matchedCmd = matchSlashCommand(text);
  if (matchedCmd?.actionType === 'NEW') {
    const fresh = createFreshSession(phone, cachedAccount || effectivePreferredName, visitorId);
    return { updatedSession: fresh, triggeredNewSession: true };
  }

  const userDisplayText =
    text ||
    (action === 'REQUEST_HUMAN'
      ? 'درخواست ارتباط با گوردیه'
      : action === 'DECLINE_ESCALATION'
      ? 'ادامه گفتگو با دستیار'
      : 'تصویر پیوست شد.');

  const userMessage: SupportChatMessage = {
    id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    sender: 'user',
    text: userDisplayText,
    timestamp: timeStr,
    createdAt: nowIso,
    ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
    ...(attachmentUrls.length > 0 ? { attachmentUrls } : {}),
  };

  // 2. Onboarding Preferred Name Step -> Offer SMS OTP Permanent Account or 1-Year Guest Retention
  if (!matchedCmd && session.flowState?.flow === 'ONBOARD_NAME') {
    const nameResult = extractCleanPreferredName(text);
    if (!nameResult.ok || !nameResult.name) {
      const retryBotMessage: SupportChatMessage = {
        id: `bot_${Date.now()}`,
        sender: 'bot',
        text:
          nameResult.reason ||
          'متوجه اسمتون نشدم؛ لطفاً یک اسم کوتاه که دوست دارید باهاش صداتون کنم بنویسید.',
        timestamp: timeStr,
        createdAt: nowIso,
        flowTag: 'moderation-guard',
      };
      return {
        updatedSession: {
          ...session,
          updatedAt: nowIso,
          messages: [...session.messages, userMessage, retryBotMessage],
        },
      };
    }

    const cleanName = nameResult.name;
    const updatedAccount = await updateCustomerPreferredName(phone, cleanName);
    const alreadyVerified = Boolean(updatedAccount?.isVerified || cachedAccount?.isVerified);
    if (!alreadyVerified) {
      void optOutToOneYearGuest(phone);
    }

    const onboardedBotMessage: SupportChatMessage = {
      id: `bot_${Date.now()}`,
      sender: 'bot',
      text: `خوشبختم ${cleanName} عزیز! خیلی خوش اومدید به گُردیه.\nچطور می‌تونم کمکتون کنم؟ هر سؤالی درباره محصولات یا پیگیری سفارش دارید بپرسید، یا با تایپ «/» لیست درخواست‌ها رو باز کنید.`,
      timestamp: timeStr,
      createdAt: nowIso,
    };

    return {
      updatedSession: {
        ...session,
        customerName: cleanName,
        flowState: { flow: null, step: 0, data: {} },
        updatedAt: nowIso,
        messages: [...session.messages, userMessage, onboardedBotMessage],
      },
    };
  }

  // 2.5 Legacy OTP Account Prompt Recovery (falls through cleanly to chat)
  if (!matchedCmd && session.flowState?.flow === 'OFFER_OTP_ACCOUNT') {
    void optOutToOneYearGuest(phone);
  }

  // 2.6 SMS OTP Verification Step (if started explicitly)
  if (!matchedCmd && session.flowState?.flow === 'OTP_VERIFY') {
    const cleanLower = stripChatMarkdown(text).trim().toLowerCase();
    if (/^(انصراف|لغو|نه|خیر|بیخیال|بی‌خیال|بعدا|بعداً)/.test(cleanLower)) {
      const cancelMsg: SupportChatMessage = {
        id: `bot_${Date.now()}`,
        sender: 'bot',
        text: 'تایید پیامکی لغو شد. چطور می‌تونم کمکتون کنم؟',
        timestamp: timeStr,
        createdAt: nowIso,
      };
      return {
        updatedSession: {
          ...session,
          flowState: { flow: null, step: 0, data: {} },
          updatedAt: nowIso,
          messages: [...session.messages, userMessage, cancelMsg],
        },
      };
    }

    const codeDigits = normalizeDigits(text).replace(/\D/g, '');
    if (/^\d{4,8}$/.test(codeDigits)) {
      const verifyRes = await verifyOtpCode(phone, codeDigits);
      if (verifyRes.ok) {
        const verifiedMsg: SupportChatMessage = {
          id: `bot_${Date.now()}`,
          sender: 'bot',
          text: `عالیه ${effectivePreferredName || 'دوست'} عزیز! شماره شما با موفقیت تایید شد.\nحالا چطور می‌تونم کمکتون کنم؟`,
          timestamp: timeStr,
          createdAt: nowIso,
        };
        return {
          updatedSession: {
            ...session,
            flowState: { flow: null, step: 0, data: {} },
            updatedAt: nowIso,
            messages: [...session.messages, userMessage, verifiedMsg],
          },
        };
      }

      const wrongCodeMsg: SupportChatMessage = {
        id: `bot_${Date.now()}`,
        sender: 'bot',
        text: `${verifyRes.error || 'کد واردشده نادرست یا منقضی است.'} لطفاً دوباره کد رو بنویسید یا برای انصراف عبارت «انصراف» رو بفرستید.`,
        timestamp: timeStr,
        createdAt: nowIso,
      };
      return {
        updatedSession: {
          ...session,
          updatedAt: nowIso,
          messages: [...session.messages, userMessage, wrongCodeMsg],
        },
      };
    }
  }

  // 3. Privacy Command & Confirmation Flow (/حریم)
  if (matchedCmd?.actionType === 'PRIVACY') {
    const ownerDisplay = phone
      ? `شماره ${toPersianDigits(phone)}`
      : `شناسه کاربری ${visitorId.slice(-6).toUpperCase()}`;
    const privacyMsg: SupportChatMessage = {
      id: `bot_${Date.now()}`,
      sender: 'bot',
      text: `گفتگوهای شما با ${ownerDisplay} به‌صورت مجزا و تفکیک‌شده ذخیره می‌شن تا پاسخ‌ها و تاریخچه شما با هیچ کاربر دیگه‌ای تداخل نداشته باشه.\nاگر می‌خواهید تمام تاریخچه گفتگوهای قبلی این شناسه پاک بشه، عبارت «تاریخچه را پاک کن» رو بنویسید.`,
      timestamp: timeStr,
      createdAt: nowIso,
      flowTag: '/حریم',
    };
    return {
      updatedSession: {
        ...session,
        ownerKey,
        visitorId,
        title:
          session.title === 'گفتگوی جدید پشتیبانی' ? 'مدیریت حریم خصوصی گفتگو' : session.title,
        flowState: { flow: 'PRIVACY', step: 1, data: {} },
        updatedAt: nowIso,
        messages: [...session.messages, userMessage, privacyMsg],
      },
    };
  }

  if (!matchedCmd && session.flowState?.flow === 'PRIVACY') {
    if (text.includes('پاک') || text.includes('حذف') || text.trim() === 'بله') {
      await clearSessionsForOwner(ownerKey);
      const fresh = createFreshSession(phone, cachedAccount || effectivePreferredName, visitorId);
      fresh.messages.push({
        id: `bot_cleared_${Date.now()}`,
        sender: 'bot',
        text: 'تاریخچه گفتگوهای قبلی این شناسه به‌صورت کامل از سرور و حافظه محلی پاکسازی شد.',
        timestamp: timeStr,
        createdAt: nowIso,
      });
      return { updatedSession: fresh, clearedHistory: true };
    }
  }

  // 3.5 Client-side profanity/abuse guard for normal chat turns (also enforced on server)
  if (containsProfanityOrAbuse(text)) {
    const boundaryBotMessage: SupportChatMessage = {
      id: `bot_${Date.now()}`,
      sender: 'bot',
      text: 'لطفاً در گفتگو از الفاظ محترمانه و مناسب استفاده کنید تا بتونم با کمال میل راهنماییتون کنم.',
      timestamp: timeStr,
      createdAt: nowIso,
      flowTag: 'moderation-guard',
    };
    return {
      updatedSession: {
        ...session,
        updatedAt: nowIso,
        messages: [...session.messages, userMessage, boundaryBotMessage],
      },
    };
  }

  // 4. All Conversational Requests & Slash Commands -> Real Gemini 4 Hydrogen Backend Grounded in SQLite
  const resolvedIntent = matchedCmd
    ? matchedCmd.command
    : session.flowState?.data?.activeIntent ||
      (session.flowState?.flow &&
      session.flowState.flow !== 'PRIVACY' &&
      session.flowState.flow !== 'OFFER_OTP_ACCOUNT' &&
      session.flowState.flow !== 'OTP_VERIFY'
        ? session.flowState.flow
        : null);

  let nextTitle = session.title;
  if (!nextTitle || nextTitle === 'گفتگوی جدید پشتیبانی' || nextTitle === 'گفتگوی پشتیبانی') {
    nextTitle = matchedCmd ? matchedCmd.label : text.slice(0, 42);
  }

  const chatHistoryPayload = session.messages.slice(-14).map((m) => ({
    sender: m.sender,
    text: stripChatMarkdown(m.text),
  }));

  try {
    const res = await fetch('/api/v1/support/chat', {
      method: 'POST',
      headers: getCustomerAuthHeaders(
        {
          'Content-Type': 'application/json',
          'x-chat-user-id': visitorId,
        },
        phone
      ),
      body: JSON.stringify({
        message: text,
        phone,
        visitorId,
        sessionId: session.id,
        preferredName: effectivePreferredName,
        chatHistory: chatHistoryPayload,
        activeIntent: resolvedIntent,
        focusedProductId: effectiveFocusedProductId,
        attachmentIds,
        ...(action ? { action } : {}),
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return {
        updatedSession: session,
        errorMessage:
          data?.error ||
          'پاسخ‌گویی هوشمند موقتاً در دسترس نیست. لطفاً تنظیمات کلید سرویس را بررسی کرده و دوباره تلاش کنید.',
      };
    }

    const cleanReply = stripChatMarkdown(data.reply || 'بفرمایید، در خدمتم.');

    let matchedOrder: SupportOrderCard | undefined;
    if (data.order) {
      matchedOrder = {
        orderNumber: data.order.orderNumber || data.order.id,
        trackingCode: data.order.trackingCode || data.order.trackingNumber || 'در انتظار ثبت',
        status: data.order.status,
        customerName: data.order.customerName,
        totalAmount: data.order.totalAmount,
        createdAt: data.order.createdAt,
      };
    }

    let recommendedProducts: SupportRecommendedCard[] | undefined;
    if (Array.isArray(data.recommendedProducts) && data.recommendedProducts.length > 0) {
      recommendedProducts = data.recommendedProducts.map((p: any) => {
        const localMatch = products.find((lp) => lp.id === p.id);
        return {
          productId: p.id,
          title: p.title || localMatch?.title || 'محصول فروشگاه گُردیه',
          price: Number(p.retailPrice || localMatch?.retailPrice || 0),
          image: p.image || p.images?.[0] || localMatch?.image,
          matchReason:
            typeof p.category === 'string' ? `دسته ${p.category} • موجود و آماده ارسال` : 'موجود و آماده ارسال',
        };
      });
    } else if (data.matchedProduct) {
      recommendedProducts = [
        {
          productId: data.matchedProduct.id,
          title: data.matchedProduct.title,
          price: Number(data.matchedProduct.retailPrice || 0),
          image: data.matchedProduct.image || data.matchedProduct.images?.[0],
          matchReason: 'موجود و آماده ارسال',
        },
      ];
    }

    const nextFlowType: SupportFlowType | string | null =
      data.flowState?.flow ?? (matchedCmd ? matchedCmd.actionType : null);

    if (
      data.suggestedSessionTitle &&
      (session.title === 'گفتگوی جدید پشتیبانی' || session.title === 'گفتگوی پشتیبانی')
    ) {
      nextTitle = stripChatMarkdown(data.suggestedSessionTitle).slice(0, 48);
    }

    const botMessage: SupportChatMessage = {
      id: `bot_${Date.now()}`,
      sender: 'bot',
      text: cleanReply,
      timestamp: timeStr,
      createdAt: nowIso,
      flowTag: matchedCmd ? matchedCmd.command : undefined,
      sourceLabel: typeof data.sourceLabel === 'string' ? data.sourceLabel : undefined,
      focusedProductId:
        typeof data.focusedProductId === 'string' && data.focusedProductId
          ? data.focusedProductId
          : effectiveFocusedProductId || undefined,
      orderCard: matchedOrder,
      recommendedProducts,
      visionAnalyzed: Boolean(data.visionAnalyzed),
      visionUnavailableReason: data.visionUnavailableReason || null,
      escalationOffer: data.escalationOffer || null,
      sourcingSuggested: Boolean(data.sourcingSuggested),
      requestedProductSummary: data.requestedProductSummary || '',
      ownerDecision: data.ownerDecision || null,
      ticketRef: data.ticket || null,
      conversationClosed: Boolean(data.conversationClosed),
    };

    const nextStatus: SupportChatSession['status'] = data.conversationClosed
      ? 'RESOLVED'
      : data.operatorRequested || data.ownerDecisionRequired
      ? 'OPERATOR_REQUESTED'
      : session.status;

    const mergedMessages =
      action === 'REQUEST_HUMAN' || action === 'DECLINE_ESCALATION'
        ? [...session.messages, botMessage]
        : [...session.messages, userMessage, botMessage];

    return {
      updatedSession: {
        ...session,
        ownerKey,
        visitorId,
        phone,
        customerName: effectivePreferredName || session.customerName,
        title: nextTitle,
        status: nextStatus,
        focusedProductId: effectiveFocusedProductId || session.focusedProductId,
        flowState: {
          ...(data.flowState || {}),
          flow: nextFlowType,
          step: Number(data.flowState?.step || 0),
          data: {
            ...(data.flowState?.data || {}),
            ...(resolvedIntent ? { activeIntent: String(resolvedIntent) } : {}),
          },
        },
        updatedAt: nowIso,
        messages: mergedMessages,
      },
    };
  } catch {
    return {
      updatedSession: session,
      errorMessage: 'خطا در برقراری ارتباط با سرور پشتیبانی. لطفاً اتصال اینترنت را بررسی کنید.',
    };
  }
}
