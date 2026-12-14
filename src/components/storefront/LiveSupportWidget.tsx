import React, { useState, useEffect } from 'react';
import {
  X,
  Phone,
  History,
  Plus,
  Edit3,
  ArrowRight,
  MessageSquare,
  ExternalLink,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { CanonicalProduct, Currency } from '../../types';
import { GORDIYEH_BRAND } from '../../gordiyehKit';
import { SupportChatConversation } from './SupportChatConversation';
import {
  ConversationalTurnOptions,
  CustomerAccount,
  SupportChatSession,
  SUPPORT_UPDATED_EVENT,
  clearLocalSessionsBucket,
  createFreshSession,
  createProductConsultationSession,
  fetchAndMergeSessionsByOwner,
  fetchSupportAvailability,
  getCachedCustomerAccount,
  getKnownCustomerInfo,
  getLocalSessionsForOwner,
  getOrCreateChatUserId,
  getProductAiSourceDisplayLabel,
  getSavedSupportPhone,
  identifyCustomerAccount,
  isValidIranianPhone,
  normalizeIranianPhone,
  pollSupportSession,
  processConversationalTurn,
  saveSessionLocallyAndRemote,
  setSavedSupportPhone,
  stripChatMarkdown,
  toPersianDigits,
} from '../../utils/supportChatStore';

interface LiveSupportWidgetProps {
  products?: CanonicalProduct[];
  currency?: Currency;
  focusedProductRequest?: { product: CanonicalProduct; nonce: number } | null;
  onSelectProduct?: (product: CanonicalProduct) => void;
  onAddToCart?: (product: CanonicalProduct) => void;
  onOpenCart?: () => void;
  onOpenCustomerChats?: () => void;
}

export const LiveSupportWidget: React.FC<LiveSupportWidgetProps> = ({
  products = [],
  currency = 'TOMAN',
  focusedProductRequest = null,
  onSelectProduct,
  onAddToCart,
  onOpenCustomerChats,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [chatUserId] = useState<string>(() => getOrCreateChatUserId());
  const [activePhone, setActivePhone] = useState<string>(() => getSavedSupportPhone());
  const [phoneInput, setPhoneInput] = useState<string>(() => getSavedSupportPhone());
  const [phoneError, setPhoneError] = useState<string>('');
  const [isEditingPhone, setIsEditingPhone] = useState<boolean>(false);
  const [allowGuestChat, setAllowGuestChat] = useState<boolean>(() => {
    const phone = getSavedSupportPhone();
    if (phone && isValidIranianPhone(phone)) return true;
    return getLocalSessionsForOwner(getOrCreateChatUserId()).length > 0;
  });

  const [focusedProduct, setFocusedProduct] = useState<CanonicalProduct | null>(null);

  const [sessions, setSessions] = useState<SupportChatSession[]>(() => {
    const phone = getSavedSupportPhone();
    const ownerKey = phone && isValidIranianPhone(phone) ? phone : getOrCreateChatUserId();
    return getLocalSessionsForOwner(ownerKey);
  });
  const [customerAccount, setCustomerAccount] = useState<CustomerAccount | null>(() => {
    const phone = getSavedSupportPhone();
    return phone ? getCachedCustomerAccount(phone) : null;
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const phone = getSavedSupportPhone();
    const ownerKey = phone && isValidIranianPhone(phone) ? phone : getOrCreateChatUserId();
    return getLocalSessionsForOwner(ownerKey)[0]?.id || '';
  });
  const [showHistoryList, setShowHistoryList] = useState<boolean>(false);
  const [isTyping, setIsTyping] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string>('');
  const [liveAgentOnline, setLiveAgentOnline] = useState<boolean>(false);

  const knownCustomer = getKnownCustomerInfo();
  const hasValidPhone = Boolean(activePhone && isValidIranianPhone(activePhone));
  const activeOwnerKey = hasValidPhone ? activePhone : chatUserId;

  const activateProductConsultation = async (prod: CanonicalProduct) => {
    setFocusedProduct(prod);
    setChatError('');
    setShowHistoryList(false);
    setIsEditingPhone(false);
    setAllowGuestChat(true);
    setIsOpen(true);

    const ownerKey = hasValidPhone ? activePhone : chatUserId;
    const localList = getLocalSessionsForOwner(ownerKey);
    const existing = localList.find((s) => s.focusedProductId === prod.id);
    if (existing) {
      setSessions(localList);
      setActiveSessionId(existing.id);
      return;
    }

    const account = hasValidPhone
      ? customerAccount || getCachedCustomerAccount(activePhone)
      : null;
    const prodSess = createProductConsultationSession(
      hasValidPhone ? activePhone : '',
      prod,
      account,
      chatUserId
    );
    const nextList = await saveSessionLocallyAndRemote(prodSess);
    setSessions(nextList);
    setActiveSessionId(prodSess.id);
  };

  useEffect(() => {
    if (focusedProductRequest?.product) {
      void activateProductConsultation(focusedProductRequest.product);
    }
  }, [focusedProductRequest?.nonce]);

  useEffect(() => {
    const handleOpenEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ product?: CanonicalProduct }>)?.detail;
      if (detail?.product) {
        void activateProductConsultation(detail.product);
      } else {
        setIsOpen(true);
      }
    };
    window.addEventListener('gordiyeh:open-support-ai', handleOpenEvent);
    return () => window.removeEventListener('gordiyeh:open-support-ai', handleOpenEvent);
  }, [activePhone, customerAccount, chatUserId]);

  const loadSessionsForOwner = async (ownerKey: string, isPhoneOwner: boolean) => {
    let account: CustomerAccount | null = null;
    if (isPhoneOwner) {
      const identified = await identifyCustomerAccount(ownerKey);
      account = identified.account;
      setCustomerAccount(account);
    }

    const local = getLocalSessionsForOwner(ownerKey);
    if (local.length > 0) {
      setSessions(local);
      setActiveSessionId((prev) =>
        prev && local.some((s) => s.id === prev) ? prev : local[0].id
      );
    }

    const merged = await fetchAndMergeSessionsByOwner(ownerKey);
    if (merged.length > 0) {
      setSessions(merged);
      setActiveSessionId((prev) =>
        prev && merged.some((s) => s.id === prev) ? prev : merged[0].id
      );
    } else if (!focusedProduct && (isPhoneOwner || allowGuestChat)) {
      const fresh = createFreshSession(
        isPhoneOwner ? ownerKey : '',
        account,
        chatUserId
      );
      await saveSessionLocallyAndRemote(fresh);
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (hasValidPhone) {
      void loadSessionsForOwner(activePhone, true);
    } else {
      void loadSessionsForOwner(chatUserId, false);
    }
  }, [isOpen, activePhone, hasValidPhone, chatUserId]);

  useEffect(() => {
    const handleSync = () => {
      const savedPhone = getSavedSupportPhone();
      if (savedPhone && savedPhone !== activePhone && !isEditingPhone) {
        setActivePhone(savedPhone);
        setPhoneInput(savedPhone);
      }
      const nextOwnerKey =
        savedPhone && isValidIranianPhone(savedPhone) ? savedPhone : chatUserId;
      if (savedPhone && isValidIranianPhone(savedPhone)) {
        setCustomerAccount(getCachedCustomerAccount(savedPhone));
      }
      const latestLocal = getLocalSessionsForOwner(nextOwnerKey);
      setSessions(latestLocal);
      if (latestLocal.length > 0) {
        setAllowGuestChat(true);
        setActiveSessionId((prev) =>
          prev && latestLocal.some((s) => s.id === prev) ? prev : latestLocal[0].id
        );
      }
    };

    window.addEventListener(SUPPORT_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(SUPPORT_UPDATED_EVENT, handleSync);
  }, [activePhone, isEditingPhone, chatUserId]);

  const handleConfirmPhone = async (rawValue: string) => {
    const normalized = normalizeIranianPhone(rawValue);
    if (!isValidIranianPhone(normalized)) {
      setPhoneError('لطفاً شماره موبایل معتبر ۱۱ رقمی (مانند ۰۹۱۲۳۴۵۶۷۸۹) وارد کنید.');
      return;
    }
    setPhoneError('');
    setChatError('');
    setSavedSupportPhone(normalized);
    setActivePhone(normalized);
    setPhoneInput(normalized);
    setIsEditingPhone(false);
    setShowHistoryList(false);

    const guestSessions = getLocalSessionsForOwner(chatUserId);
    if (guestSessions.length > 0) {
      let migratedList: SupportChatSession[] = [];
      let preferredActiveId = activeSessionId;
      for (const gs of guestSessions) {
        const migrated: SupportChatSession = {
          ...gs,
          ownerKey: normalized,
          visitorId: gs.visitorId || chatUserId,
          phone: normalized,
        };
        migratedList = await saveSessionLocallyAndRemote(migrated);
        if (!preferredActiveId || gs.id === activeSessionId) {
          preferredActiveId = migrated.id;
        }
      }
      clearLocalSessionsBucket(chatUserId);
      setSessions(migratedList);
      if (preferredActiveId) {
        setActiveSessionId(preferredActiveId);
      }
    } else {
      await loadSessionsForOwner(normalized, true);
    }
  };

  const handleContinueAsGuest = async () => {
    setPhoneError('');
    setChatError('');
    setIsEditingPhone(false);
    setShowHistoryList(false);
    setAllowGuestChat(true);

    const existingGuest = getLocalSessionsForOwner(chatUserId);
    if (existingGuest.length > 0) {
      setSessions(existingGuest);
      setActiveSessionId(existingGuest[0].id);
      return;
    }

    const fresh = focusedProduct
      ? createProductConsultationSession('', focusedProduct, null, chatUserId)
      : createFreshSession('', null, chatUserId);
    const nextList = await saveSessionLocallyAndRemote(fresh);
    setSessions(nextList);
    setActiveSessionId(fresh.id);
  };

  const handleCreateNewSession = async () => {
    setChatError('');
    setAllowGuestChat(true);
    const account = hasValidPhone
      ? customerAccount || getCachedCustomerAccount(activePhone)
      : null;
    const fresh = focusedProduct
      ? createProductConsultationSession(
          hasValidPhone ? activePhone : '',
          focusedProduct,
          account,
          chatUserId
        )
      : createFreshSession(hasValidPhone ? activePhone : '', account, chatUserId);
    const nextList = await saveSessionLocallyAndRemote(fresh);
    setSessions(nextList);
    setActiveSessionId(fresh.id);
    setShowHistoryList(false);
  };

  const currentSession: SupportChatSession | null =
    sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  useEffect(() => {
    let cancelled = false;
    fetchSupportAvailability()
      .then((res) => {
        if (!cancelled) setLiveAgentOnline(Boolean(res.liveAvailability?.liveAvailable));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !currentSession?.id) return;
    if (
      currentSession.status !== 'OPERATOR_REQUESTED' &&
      currentSession.flowState?.flow !== 'HUMAN_LIVE' &&
      currentSession.flowState?.flow !== 'AWAITING_OWNER_DECISION'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void pollSupportSession(
        currentSession.id,
        hasValidPhone ? activePhone : undefined,
        chatUserId
      ).then((updatedSess) => {
        if (!updatedSess) return;
        setSessions((prev) => {
          const exists = prev.some((s) => s.id === updatedSess.id);
          return exists
            ? prev.map((s) => (s.id === updatedSess.id ? updatedSess : s))
            : [updatedSess, ...prev];
        });
      });
    }, 6000);
    return () => window.clearInterval(timer);
  }, [
    isOpen,
    currentSession?.id,
    currentSession?.status,
    currentSession?.flowState?.flow,
    hasValidPhone,
    activePhone,
    chatUserId,
  ]);

  const handleSendMessage = async (text: string, options?: ConversationalTurnOptions) => {
    if (!currentSession) return;
    setChatError('');
    setIsTyping(true);
    try {
      const result = await processConversationalTurn(
        {
          ...currentSession,
          visitorId: currentSession.visitorId || chatUserId,
          ownerKey: currentSession.ownerKey || activeOwnerKey,
        },
        text,
        products,
        focusedProduct?.id || currentSession.focusedProductId,
        options
      );
      if (result.errorMessage) {
        setChatError(result.errorMessage);
        return;
      }
      const nextList = await saveSessionLocallyAndRemote(result.updatedSession);
      setSessions(nextList);
      setActiveSessionId(result.updatedSession.id);
    } finally {
      setIsTyping(false);
    }
  };

  const [liftedBottomPx, setLiftedBottomPx] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setLiftedBottomPx(null);
      return;
    }

    let rafId = 0;
    const updatePosition = () => {
      rafId = 0;
      const contactBar = document.querySelector('[data-gordiyeh-footer-contact-bar]');
      if (!contactBar) {
        setLiftedBottomPx(null);
        return;
      }
      const rect = contactBar.getBoundingClientRect();
      const baseBottom = window.innerWidth >= 768 ? 48 : 96;
      const clearanceBottom = Math.ceil(window.innerHeight - rect.top + 12);
      if (rect.top < window.innerHeight && rect.bottom > 0 && clearanceBottom > baseBottom) {
        setLiftedBottomPx(Math.min(clearanceBottom, Math.max(baseBottom, window.innerHeight - 104)));
      } else {
        setLiftedBottomPx(null);
      }
    };

    const scheduleUpdate = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updatePosition);
      }
    };

    updatePosition();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(document.body);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      resizeObserver?.disconnect();
    };
  }, [isOpen]);

  const needsPhoneGate =
    isEditingPhone || (!hasValidPhone && !allowGuestChat && sessions.length === 0);

  return (
    <div
      style={liftedBottomPx !== null ? { bottom: `${liftedBottomPx}px` } : undefined}
      className="fixed bottom-24 md:bottom-12 right-4 sm:right-6 z-40 font-sans"
    >
      {/* Compact Floating Trigger Button — Preserved Iranian Arch Portal */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          aria-label="پشتیبانی گُردیه"
          title="پشتیبانی گُردیه"
          className="relative group inline-flex flex-col items-center transition-all duration-200 hover:-translate-y-1 cursor-pointer focus-visible:outline-none"
        >
          {/* Honest online presence indicator (only shown when live agent is actually online) */}
          {liveAgentOnline && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 z-20 flex h-3 w-3"
              title="پشتیبان زنده آنلاین است"
            >
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-[var(--bg-main)] shadow-sm" />
            </span>
          )}

          {/* Outer Iranian Arch portal frame */}
          <div className="gordiyeh-support-arch-outer relative p-[2.5px] rounded-t-[44px] rounded-b-[4px] transition-all">
            <div className="w-[56px] h-[58px] rounded-t-[40px] rounded-b-[2px] bg-[var(--bg-card)] p-[2.5px] relative overflow-hidden">
              {/* Inner arched portal */}
              <div className="gordiyeh-support-arch-inner w-full h-full rounded-t-[37px] rounded-b-[2px] relative flex items-end justify-center pt-0.5 overflow-hidden">
                <img
                  src={GORDIYEH_BRAND.supportAvatarAsset}
                  alt="پشتیبانی گُردیه"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top scale-[1.03] group-hover:scale-[1.09] transition-transform drop-shadow-sm select-none"
                />
              </div>
            </div>
          </div>

          {/* Architectural Two-Step Iranian Arch Plinth Base */}
          <span
            aria-hidden="true"
            className="gordiyeh-support-arch-plinth1 w-[62px] h-[3.5px] rounded-t-[2px] border-x border-t"
          />
          <span
            aria-hidden="true"
            className="gordiyeh-support-arch-plinth2 w-[68px] h-[4px] rounded-b-sm border shadow-md"
          />
        </button>
      )}

      {/* Unified Single-Screen Support Chatbot Window */}
      {isOpen && (
        <div className="w-[390px] sm:w-[450px] h-[610px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-7.5rem)] md:max-h-[82vh] bg-[var(--bg-main)] border border-[var(--border-color)] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-200 text-right text-[var(--text-main)]">
          {/* Unified Header */}
          <div className="px-4 py-3 bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="gordiyeh-support-arch-inner w-10 h-10 rounded-t-[20px] rounded-b-md border border-white/35 flex items-end justify-center pt-0.5 overflow-hidden shrink-0 shadow-sm">
                <img
                  src={GORDIYEH_BRAND.supportAvatarAsset}
                  alt="پشتیبان گُردیه"
                  decoding="async"
                  className="w-full h-full object-cover object-top scale-[1.04]"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">
                  {customerAccount?.preferredName
                    ? `پشتیبانی گُردیه • ${customerAccount.preferredName} عزیز`
                    : focusedProduct
                    ? 'مشاور هوشمند محصول گُردیه'
                    : 'چت با پشتیبانی گُردیه'}
                </div>
                {activePhone && !needsPhoneGate ? (
                  <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneInput(activePhone);
                        setIsEditingPhone(true);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] text-white/90 hover:text-white tabular-nums cursor-pointer"
                      title="تغییر شماره موبایل"
                    >
                      <span dir="ltr">{toPersianDigits(activePhone)}</span>
                      <Edit3 className="w-2.5 h-2.5 opacity-80" />
                    </button>
                    {customerAccount?.isVerified && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/15 text-white/95">
                        تاییدشده
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="mt-0.5 text-[10px] text-white/85">
                    {focusedProduct
                      ? 'پاسخ مستند از مشخصات کالا'
                      : liveAgentOnline
                      ? 'دستیار هوشمند و پشتیبان زنده گُردیه'
                      : 'پاسخ‌گوی هوشمند فروشگاه گُردیه'}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {!needsPhoneGate && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowHistoryList((prev) => !prev)}
                    title="تاریخچه گفتگوهای ذخیره‌شده شما"
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                      showHistoryList
                        ? 'bg-white text-[#182B22]'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>تاریخچه</span>
                    <span className="tabular-nums opacity-85">({toPersianDigits(sessions.length)})</span>
                  </button>

                  {!hasValidPhone && (
                    <button
                      type="button"
                      onClick={() => setIsEditingPhone(true)}
                      title="اتصال شماره موبایل برای پیگیری سفارش و همگام‌سازی"
                      className="px-2 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Phone className="w-3 h-3" />
                      <span>ثبت شماره</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateNewSession}
                    title="شروع گفتگوی جدید"
                    aria-label="گفتگوی جدید"
                    className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  {onOpenCustomerChats && hasValidPhone && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onOpenCustomerChats();
                      }}
                      title="مشاهده تاریخچه در پنل کاربری"
                      aria-label="پنل کاربری و تاریخچه چت"
                      className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="بستن پنجره پشتیبانی"
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/25 text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Active Product Dedicated AI Source Banner */}
          {focusedProduct && !needsPhoneGate && !showHistoryList && (
            <div className="px-3.5 py-2 bg-[var(--accent-soft)]/50 border-b border-[var(--border-color)] flex items-center justify-between gap-2 text-[11px] shrink-0">
              <div className="min-w-0">
                <div className="font-bold text-[var(--text-main)] truncate">
                  {focusedProduct.title}
                </div>
                <div className="text-[10px] text-[var(--accent-text)] truncate">
                  منبع فعال: {getProductAiSourceDisplayLabel(focusedProduct)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFocusedProduct(null)}
                className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-main)] px-2 py-0.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] shrink-0 cursor-pointer"
                title="تغییر به گفتگوی عمومی"
              >
                حالت آزاد
              </button>
            </div>
          )}

          {/* STATE A: Phone Gate (Required to Start & Persist Chat History) */}
          {needsPhoneGate ? (
            <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-center space-y-5 bg-[var(--bg-main)]">
              <div className="text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-[var(--badge-bg)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--accent-primary)]">
                  <Phone className="w-7 h-7" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-[var(--text-main)]">
                  {isEditingPhone ? 'تغییر شماره موبایل' : 'ورود به چت پشتیبانی'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                  برای شروع گفتگو و پیگیری سریع‌تر، شماره موبایل خود را وارد کنید.
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-main)] block">
                    شماره موبایل
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      if (phoneError) setPhoneError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleConfirmPhone(phoneInput);
                      }
                    }}
                    placeholder="09123456789"
                    className="w-full px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-sm font-bold text-center tracking-wider tabular-nums text-[var(--text-main)] outline-none"
                  />
                  {phoneError && (
                    <div className="text-[11px] text-rose-500 font-bold">{phoneError}</div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleConfirmPhone(phoneInput)}
                  className="w-full py-3 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold transition-colors cursor-pointer shadow-sm"
                >
                  ورود به چت پشتیبانی
                </button>

                {knownCustomer?.phone && knownCustomer.phone !== normalizeIranianPhone(phoneInput) && (
                  <button
                    type="button"
                    onClick={() => void handleConfirmPhone(knownCustomer.phone!)}
                    className="w-full py-2.5 px-3 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--accent-primary)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>ادامه با شماره ثبت‌شده ({toPersianDigits(knownCustomer.phone)})</span>
                  </button>
                )}

                {!isEditingPhone && (
                  <button
                    type="button"
                    onClick={() => void handleContinueAsGuest()}
                    className="w-full py-2.5 px-3 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] transition-colors cursor-pointer"
                  >
                    گفتگوی سریع بدون شماره
                  </button>
                )}

                {isEditingPhone && (hasValidPhone || allowGuestChat || sessions.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingPhone(false);
                      setPhoneError('');
                    }}
                    className="w-full py-2 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                  >
                    بازگشت به گفتگوی فعلی
                  </button>
                )}
              </div>
            </div>
          ) : showHistoryList ? (
            /* STATE B: Saved Chat History Drawer inside Widget */
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--bg-main)]">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setShowHistoryList(false)}
                  className="text-xs font-bold text-[var(--accent-primary)] flex items-center gap-1 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>برگشت به چت</span>
                </button>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {hasValidPhone ? (
                    <>
                      تاریخچه شماره <span className="font-bold tabular-nums">{toPersianDigits(activePhone)}</span>
                    </>
                  ) : (
                    <span>تاریخچه گفتگوهای شما</span>
                  )}
                </span>
              </div>

              <div className="space-y-2.5">
                {sessions.map((sess) => {
                  const isCurrent = sess.id === currentSession?.id;
                  const lastMsg = sess.messages[sess.messages.length - 1];
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => {
                        setActiveSessionId(sess.id);
                        setShowHistoryList(false);
                      }}
                      className={`w-full text-right p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                        isCurrent
                          ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-main)] truncate">
                          <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                          <span className="truncate">{sess.title}</span>
                        </div>
                        <span className="text-[10px] text-[var(--text-muted)] shrink-0 tabular-nums flex items-center gap-1">
                          <Clock className="w-3 h-3" />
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
                            درخواست تماس ثبت‌شده
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {onOpenCustomerChats && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenCustomerChats();
                  }}
                  className="w-full py-2.5 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--accent-primary)] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>مدیریت کامل چت‌ها در پنل کاربری</span>
                </button>
              )}
            </div>
          ) : currentSession ? (
            /* STATE C: Single Conversational Chatbot Interface (No Forms, Slash Palette Ready) */
            <SupportChatConversation
              session={currentSession}
              products={products}
              currency={currency}
              isTyping={isTyping}
              errorMessage={chatError}
              focusedProduct={focusedProduct}
              quickSuggestions={
                focusedProduct
                  ? [
                      'این کالا برای چه کسانی مناسب نیست و محدودیتش چیه؟',
                      'مهلت تست و شرایط تعویض این محصول چقدره؟',
                      'مهم‌ترین مشخصات فنی ثبت‌شده‌ش چیه؟',
                    ]
                  : undefined
              }
              onSendMessage={handleSendMessage}
              onSelectProduct={(p) => {
                setIsOpen(false);
                onSelectProduct?.(p);
              }}
              onAddToCart={onAddToCart}
              compact
            />
          ) : null}
        </div>
      )}
    </div>
  );
};
