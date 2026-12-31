import React, { useState, useEffect, useRef } from 'react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import {
  Send,
  ShoppingCart,
  ExternalLink,
  Package,
  Slash,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertCircle,
  Flag,
  ImagePlus,
  Headphones,
  X,
  Loader2,
  ShieldAlert,
  FileCheck2,
  Info,
} from 'lucide-react';
import { CanonicalProduct, Currency } from '../../types';
import { formatCurrency } from '../../utils';
import {
  ALLOWED_SUPPORT_IMAGE_TYPES,
  ConversationalTurnOptions,
  DEFAULT_LEARNING_DISCLOSURE_FA,
  MAX_SUPPORT_IMAGE_BYTES,
  REPORT_CATEGORIES_LIST,
  SLASH_COMMANDS,
  SlashCommandDef,
  SupportChatMessage,
  SupportChatSession,
  SupportLiveAvailability,
  SupportReportCategoryKey,
  createSupportTicket,
  fetchSupportPublicConfig,
  getAuthorizedAttachmentUrl,
  stripChatMarkdown,
  submitSourcingRequest,
  submitSupportReport,
  toPersianDigits,
  uploadSupportImage,
} from '../../utils/supportChatStore';

interface SupportChatConversationProps {
  session: SupportChatSession;
  products: CanonicalProduct[];
  currency?: Currency;
  isTyping: boolean;
  errorMessage?: string | null;
  focusedProduct?: CanonicalProduct | null;
  quickSuggestions?: string[];
  onSendMessage: (text: string, options?: ConversationalTurnOptions) => void;
  onSelectProduct?: (product: CanonicalProduct) => void;
  onAddToCart?: (product: CanonicalProduct) => void;
  compact?: boolean;
}

interface PendingAttachment {
  id: string;
  url: string;
  originalName: string;
}

const TICKET_STATUS_FA: Record<string, string> = {
  NEW: 'جدید',
  UNDER_REVIEW: 'در حال بررسی',
  WAITING_CUSTOMER: 'در انتظار پاسخ مشتری',
  AWAITING_OWNER_DECISION: 'در انتظار تایید مالک گوردیه',
  ANSWERED: 'پاسخ داده‌شده',
  CLOSED: 'بسته‌شده',
};

export const SupportChatConversation: React.FC<SupportChatConversationProps> = ({
  session,
  products,
  currency = 'TOMAN',
  isTyping,
  errorMessage,
  focusedProduct,
  quickSuggestions,
  onSendMessage,
  onSelectProduct,
  onAddToCart,
  compact = false,
}) => {
  const [inputText, setInputText] = useState('');
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [selectedCmdIndex, setSelectedCmdIndex] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Server Config & Honest Availability State
  const [learningDisclosureFa, setLearningDisclosureFa] = useState(DEFAULT_LEARNING_DISCLOSURE_FA);
  const [showDisclosureBanner, setShowDisclosureBanner] = useState(true);
  const [liveAvailability, setLiveAvailability] = useState<SupportLiveAvailability>({
    liveAvailable: false,
  });

  // Multimodal Pending Attachments
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Report Modal State
  const [reportTargetMsg, setReportTargetMsg] = useState<SupportChatMessage | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<SupportReportCategoryKey>('INCORRECT_ANSWER');
  const [reportNote, setReportNote] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const reportDialogRef = useModalAccessibility<HTMLDivElement>(
    reportModalOpen,
    () => { if (!reportSubmitting) setReportModalOpen(false); }
  );

  // Offline / Manual Human Handoff Ticket Modal
  const [handoffTicketModalOpen, setHandoffTicketModalOpen] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('درخواست ارتباط و پیگیری توسط گوردیه');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketContact, setTicketContact] = useState(session.phone || '');
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [ticketFeedback, setTicketFeedback] = useState<{
    ok: boolean;
    ticketNumber?: string;
    text: string;
  } | null>(null);
  const handoffDialogRef = useModalAccessibility<HTMLDivElement>(
    handoffTicketModalOpen,
    () => { if (!ticketSubmitting) setHandoffTicketModalOpen(false); }
  );
  const lightboxDialogRef = useModalAccessibility<HTMLDivElement>(
    Boolean(lightboxUrl),
    () => setLightboxUrl(null)
  );

  // Sourcing Request Inline State (Scenario C)
  const [sourcingProductByMsg, setSourcingProductByMsg] = useState<Record<string, string>>({});
  const [sourcingUseByMsg, setSourcingUseByMsg] = useState<Record<string, string>>({});
  const [sourcingConsentByMsg, setSourcingConsentByMsg] = useState<Record<string, boolean>>({});
  const [sourcingSubmittingId, setSourcingSubmittingId] = useState<string | null>(null);
  const [sourcingResultByMsg, setSourcingResultByMsg] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  useEffect(() => {
    let cancelled = false;
    fetchSupportPublicConfig()
      .then((cfg) => {
        if (cancelled) return;
        if (cfg.learningDisclosureFa) setLearningDisclosureFa(cfg.learningDisclosureFa);
        if (cfg.liveAvailability) setLiveAvailability(cfg.liveAvailability);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.messages.length, isTyping, session.id]);

  // Filter slash commands dynamically when input starts with /
  const slashQuery = inputText.trim().startsWith('/')
    ? inputText.trim().toLowerCase()
    : '';

  const filteredCommands: SlashCommandDef[] = slashQuery
    ? SLASH_COMMANDS.filter(
        (cmd) =>
          cmd.command.toLowerCase().includes(slashQuery) ||
          cmd.label.includes(slashQuery.slice(1)) ||
          cmd.aliases.some((a) => a.toLowerCase().includes(slashQuery))
      )
    : SLASH_COMMANDS;

  const visibleCommands = filteredCommands.length > 0 ? filteredCommands : SLASH_COMMANDS;

  useEffect(() => {
    if (inputText.trim().startsWith('/')) {
      setSlashMenuOpen(true);
      setSelectedCmdIndex(0);
    } else if (slashMenuOpen && inputText.length > 0) {
      setSlashMenuOpen(false);
    }
  }, [inputText]);

  const submitCurrentInput = (overrideText?: string) => {
    const clean = (overrideText ?? inputText).trim();
    if ((!clean && pendingAttachments.length === 0) || isTyping || uploadingImage) return;
    const attachmentIds = pendingAttachments.map((a) => a.id);
    const attachmentUrls = pendingAttachments.map((a) => a.url);
    setSlashMenuOpen(false);
    if (overrideText === undefined) {
      setInputText('');
    }
    setPendingAttachments([]);
    setUploadError(null);
    onSendMessage(clean, {
      ...(attachmentIds.length > 0 ? { attachmentIds, attachmentUrls } : {}),
    });
  };

  const handleSelectSlashCommand = (cmd: SlashCommandDef) => {
    setSlashMenuOpen(false);
    setInputText('');
    onSendMessage(cmd.command);
    inputRef.current?.focus();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    if (!ALLOWED_SUPPORT_IMAGE_TYPES.includes((file.type || '').toLowerCase())) {
      setUploadError('فقط تصاویر JPEG، PNG یا WebP مجاز هستند.');
      return;
    }
    if (file.size > MAX_SUPPORT_IMAGE_BYTES) {
      setUploadError('حجم تصویر نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }

    setUploadingImage(true);
    try {
      const uploaded = await uploadSupportImage(file, {
        sessionId: session.id,
        phone: session.phone,
        visitorId: session.visitorId,
      });
      if (!uploaded.ok || !uploaded.attachment) {
        setUploadError(uploaded.error || 'بارگذاری تصویر انجام نشد.');
        return;
      }
      setPendingAttachments((prev) => [
        ...prev.slice(-3),
        {
          id: uploaded.attachment!.id,
          url: uploaded.attachment!.url,
          originalName: uploaded.attachment!.originalName,
        },
      ]);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleOpenReportModal = (msg?: SupportChatMessage | null) => {
    setReportTargetMsg(msg || null);
    setReportCategory('INCORRECT_ANSWER');
    setReportNote('');
    setReportFeedback(null);
    setReportModalOpen(true);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportSubmitting) return;
    setReportSubmitting(true);
    setReportFeedback(null);
    try {
      const res = await submitSupportReport({
        sessionId: session.id,
        messageId: reportTargetMsg?.id,
        category: reportCategory,
        note: reportNote.trim() || undefined,
        phone: session.phone,
        visitorId: session.visitorId,
        contextMessages: session.messages.slice(-4).map((m) => ({
          id: m.id,
          sender: m.sender,
          text: m.text,
        })),
      });
      if (!res.ok) {
        setReportFeedback({ ok: false, text: res.error || 'ثبت گزارش ناموفق بود.' });
        return;
      }
      setReportFeedback({
        ok: true,
        text: res.message || `گزارش شما با کد ${res.report?.id} ثبت شد.`,
      });
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleConnectGordiyeh = () => {
    if (liveAvailability.liveAvailable) {
      onSendMessage('', { action: 'REQUEST_HUMAN' });
    } else {
      const lastUserText = [...session.messages]
        .reverse()
        .find((m) => m.sender === 'user')?.text;
      setTicketSubject('درخواست ارتباط و پیگیری توسط گوردیه');
      setTicketMessage(
        lastUserText && lastUserText.length >= 4
          ? `ادامه گفتگوی پشتیبانی: ${lastUserText.slice(0, 260)}`
          : 'درخواست بررسی موضوع توسط کارشناس پشتیبانی گوردیه'
      );
      setTicketContact(session.phone || '');
      setTicketFeedback(null);
      setHandoffTicketModalOpen(true);
    }
  };

  const handleSubmitOfflineTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ticketSubmitting) return;
    setTicketSubmitting(true);
    setTicketFeedback(null);
    try {
      const res = await createSupportTicket({
        subject: ticketSubject.trim(),
        message: ticketMessage.trim(),
        category: 'human_handoff',
        source: 'OFFLINE_HANDOFF',
        sessionId: session.id,
        phone: session.phone,
        visitorId: session.visitorId,
        customerName: session.customerName,
        contact: ticketContact.trim() || session.phone || undefined,
      });
      if (!res.ok) {
        setTicketFeedback({ ok: false, text: res.error || 'ثبت تیکت ناموفق بود.' });
        return;
      }
      setTicketFeedback({
        ok: true,
        ticketNumber: res.ticketNumber,
        text:
          res.message ||
          `درخواست شما همراه با تاریخچه همین گفتگو با کد پیگیری ${res.ticketNumber} ثبت شد.`,
      });
    } finally {
      setTicketSubmitting(false);
    }
  };

  const handleSubmitSourcing = async (msg: SupportChatMessage) => {
    const productName = (
      sourcingProductByMsg[msg.id] ??
      msg.requestedProductSummary ??
      ''
    ).trim();
    const consentGiven = Boolean(sourcingConsentByMsg[msg.id]);
    if (!consentGiven) {
      setSourcingResultByMsg((prev) => ({
        ...prev,
        [msg.id]: {
          ok: false,
          text: 'برای ثبت درخواست تامین، تایید گزینه موافقت الزامی است.',
        },
      }));
      return;
    }
    if (productName.length < 2) {
      setSourcingResultByMsg((prev) => ({
        ...prev,
        [msg.id]: {
          ok: false,
          text: 'لطفاً نام یا توضیح کوتاه کالا را وارد کنید.',
        },
      }));
      return;
    }
    setSourcingSubmittingId(msg.id);
    try {
      const res = await submitSourcingRequest({
        productName,
        intendedUse: (sourcingUseByMsg[msg.id] || '').trim() || undefined,
        contact: session.phone || undefined,
        consentGiven: true,
        sessionId: session.id,
        phone: session.phone,
        visitorId: session.visitorId,
      });
      setSourcingResultByMsg((prev) => ({
        ...prev,
        [msg.id]: {
          ok: res.ok,
          text: res.ok
            ? res.message || 'درخواست تامین کالا ثبت شد.'
            : res.error || 'ثبت درخواست ناموفق بود.',
        },
      }));
    } finally {
      setSourcingSubmittingId(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (slashMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedCmdIndex((prev) => (prev + 1) % visibleCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedCmdIndex((prev) => (prev - 1 + visibleCommands.length) % visibleCommands.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashMenuOpen(false);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const exactMatch = visibleCommands.find(
          (c) => c.command.toLowerCase() === inputText.trim().toLowerCase()
        );
        const chosen = exactMatch || visibleCommands[selectedCmdIndex] || visibleCommands[0];
        if (chosen) {
          handleSelectSlashCommand(chosen);
          return;
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCurrentInput();
    }
  };

  const findProductObj = (productId: string, fallbackTitle: string): CanonicalProduct | undefined => {
    return (
      products.find((p) => p.id === productId) ||
      products.find((p) => p.title === fallbackTitle)
    );
  };

  const activeFlowLabel =
    session.flowState?.flow === 'ONBOARD_NAME'
      ? 'آشنایی و شروع گفتگو'
      : session.flowState?.flow === 'HUMAN_LIVE'
      ? 'متصل به پشتیبانی انسانی گوردیه'
      : session.flowState?.flow === 'TICKET_HANDOFF'
      ? 'ارجاع‌شده به تیکت پشتیبانی'
      : session.flowState?.flow === 'AWAITING_OWNER_DECISION'
      ? 'در انتظار تایید مالک گوردیه'
      : session.flowState?.flow === 'CLOSED'
      ? 'گفتگو تکمیل و بسته شد'
      : session.flowState?.flow === 'GIFT'
      ? 'مشاوره هوشمند انتخاب هدیه'
      : session.flowState?.flow === 'TRACKING'
      ? 'پیگیری سفارش'
      : session.flowState?.flow === 'OPERATOR'
      ? 'هماهنگی با گوردیه'
      : session.flowState?.flow === 'QUESTION'
      ? 'پرسش و پاسخ هوشمند'
      : session.flowState?.flow === 'PRIVACY'
      ? 'تنظیمات حافظه گفتگو'
      : null;

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-main)] relative">
      {/* Subtle Top Toolbar with Honest Availability, Connect with Gordiyeh & Report Problem */}
      <div className="px-3 py-2 bg-[var(--bg-card)]/80 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
          <span className="truncate font-medium text-[var(--text-secondary)]">
            {activeFlowLabel || 'پاسخ‌گوی هوشمند گُردیه'}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
              liveAvailability.liveAvailable
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-color)]'
            }`}
            title={
              liveAvailability.liveAvailable
                ? 'پشتیبان آنلاین است و پاسخ زنده ارسال می‌کند'
                : 'پشتیبان زنده هم‌اکنون آفلاین است؛ درخواست‌ها به تیکت با حفظ سابقه تبدیل می‌شوند'
            }
          >
            {liveAvailability.liveAvailable ? 'پشتیبان آنلاین' : 'پاسخ‌گویی غیرزنده (تیکت)'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleConnectGordiyeh}
            className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-[var(--accent-primary)] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            title="ارتباط با گوردیه (پشتیبانی انسانی یا ثبت تیکت)"
          >
            <Headphones className="w-3 h-3" />
            <span>ارتباط با گوردیه</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenReportModal(null)}
            className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-rose-500/50 text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400 font-bold flex items-center gap-1 cursor-pointer transition-colors"
            title="گزارش مشکل یا خطا در گفتگو"
            aria-label="گزارش مشکل"
          >
            <Flag className="w-3 h-3" />
            <span>گزارش مشکل</span>
          </button>
        </div>
      </div>

      {/* Part 1.4 AI Learning & Mistake Disclosure Notice (Shown once at top of chat) */}
      {showDisclosureBanner && (
        <div className="px-3.5 py-2 bg-[var(--accent-soft)]/35 border-b border-[var(--border-color)] flex items-start justify-between gap-2 text-[10px] leading-[1.7] text-[var(--text-secondary)] shrink-0">
          <div className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <span>{learningDisclosureFa}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowDisclosureBanner(false)}
            aria-label="بستن اعلان هوش مصنوعی"
            className="text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Messages Stream */}
      <div className={`flex-1 overflow-y-auto ${compact ? 'p-3.5' : 'p-4 sm:p-5'} space-y-3.5`}>
        {session.messages.map((msg) => {
          const isUser = msg.sender === 'user';
          const isHumanAgent = msg.sender === 'human_agent';
          const resolvedAttUrls =
            Array.isArray(msg.attachmentUrls) && msg.attachmentUrls.length > 0
              ? msg.attachmentUrls
              : Array.isArray(msg.attachmentIds)
              ? msg.attachmentIds.map((attId) =>
                  getAuthorizedAttachmentUrl(attId, session.phone, session.visitorId)
                )
              : [];

          return (
            <div key={msg.id} className="space-y-2">
              <div className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-[1.8] shadow-sm ${
                    isUser
                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA] rounded-tr-sm'
                      : isHumanAgent
                      ? 'bg-emerald-500/10 border border-emerald-500/35 text-[var(--text-main)] rounded-tl-sm'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] rounded-tl-sm'
                  }`}
                >
                  {/* Human Agent vs AI Role Distinction */}
                  {!isUser && (
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      {isHumanAgent ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                          <Headphones className="w-2.5 h-2.5" />
                          <span>{msg.senderActor || 'پشتیبان گوردیه'} (پاسخ انسانی)</span>
                        </span>
                      ) : msg.flowTag ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--badge-bg)] text-[var(--accent-primary)] text-[10px] font-bold">
                          {msg.flowTag}
                        </span>
                      ) : null}
                    </div>
                  )}

                  {/* Uploaded Attachments inside bubble */}
                  {resolvedAttUrls.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2">
                      {resolvedAttUrls.map((attUrl, idx) => (
                        <button
                          key={`${msg.id}_att_${idx}`}
                          type="button"
                          onClick={() => setLightboxUrl(attUrl)}
                          className="block rounded-xl overflow-hidden border border-black/15 hover:opacity-90 transition-opacity cursor-pointer"
                          title="بزرگ‌نمایی تصویر"
                        >
                          <img
                            src={attUrl}
                            alt={`تصویر پیوست ${toPersianDigits(idx + 1)}`}
                            className="w-24 h-24 object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-line">{stripChatMarkdown(msg.text)}</div>

                  {/* Honest Vision Notice if user attached images while vision model wasn't available */}
                  {msg.visionUnavailableReason && !isUser && (
                    <div className="mt-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{msg.visionUnavailableReason}</span>
                    </div>
                  )}

                  {/* Owner Decision Pending Badge */}
                  {msg.ownerDecision && !isUser && (
                    <div className="mt-2 p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-[11px] text-[var(--text-main)] flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <div>
                        <div className="font-bold">
                          وضعیت تصمیم مالک:{' '}
                          {msg.ownerDecision.status === 'APPROVED'
                            ? 'تاییدشده توسط مالک گوردیه'
                            : msg.ownerDecision.status === 'REJECTED'
                            ? 'ردشده توسط مالک گوردیه'
                            : 'در انتظار تایید مالک گوردیه'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Created / Linked Ticket Card */}
                  {msg.ticketRef && !isUser && (
                    <div className="mt-2 p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 font-bold text-[var(--text-main)]">
                        <FileCheck2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        <span>تیکت ثبت‌شده:</span>
                        <span className="font-mono text-[var(--accent-text)]">
                          {msg.ticketRef.ticketNumber}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--badge-bg)] text-[var(--accent-primary)] text-[10px] font-bold">
                        {TICKET_STATUS_FA[msg.ticketRef.status] || msg.ticketRef.status}
                      </span>
                    </div>
                  )}

                  {/* Order Status Card inside Chat */}
                  {msg.orderCard && (
                    <div className="mt-2.5 p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2 text-[var(--text-main)]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                          <Package className="w-4 h-4 text-[var(--accent-primary)]" />
                          <span className="font-mono">{msg.orderCard.orderNumber}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-[var(--badge-bg)] text-[var(--accent-primary)] text-[10px] font-bold">
                          {msg.orderCard.status === 'PAID'
                            ? 'پرداخت‌شده / آماده‌سازی'
                            : msg.orderCard.status === 'DELIVERED'
                            ? 'تحویل‌شده'
                            : msg.orderCard.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-secondary)]">
                        <div>
                          <span className="text-[var(--text-muted)]">کد رهگیری: </span>
                          <span className="font-mono font-bold">
                            {msg.orderCard.trackingCode || 'در انتظار ثبت دستی'}
                          </span>
                        </div>
                        {typeof msg.orderCard.totalAmount === 'number' && msg.orderCard.totalAmount > 0 && (
                          <div>
                            <span className="text-[var(--text-muted)]">مبلغ: </span>
                            <span className="font-bold tabular-nums">
                              {formatCurrency(msg.orderCard.totalAmount, currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Product Recommendation Cards inside Chat */}
                  {msg.recommendedProducts && msg.recommendedProducts.length > 0 && (
                    <div className="mt-2.5 space-y-2">
                      {msg.recommendedProducts.map((rec) => {
                        const prodObj = findProductObj(rec.productId, rec.title);
                        return (
                          <div
                            key={rec.productId}
                            className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center gap-3 text-[var(--text-main)]"
                          >
                            {rec.image && (
                              <img
                                src={rec.image}
                                alt={rec.title}
                                loading="lazy"
                                decoding="async"
                                className="w-12 h-12 rounded-lg object-cover border border-[var(--border-color)] shrink-0"
                              />
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-bold truncate">{rec.title}</div>
                              <div className="text-[11px] font-bold text-[var(--accent-primary)] tabular-nums mt-0.5">
                                {rec.price > 0 ? formatCurrency(rec.price, currency) : 'استعلام قیمت'}
                              </div>
                              {rec.matchReason && (
                                <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                                  {rec.matchReason}
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col gap-1 shrink-0">
                              {prodObj && onSelectProduct && (
                                <button
                                  type="button"
                                  onClick={() => onSelectProduct(prodObj)}
                                  className="px-2 py-1 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>مشاهده</span>
                                </button>
                              )}
                              {prodObj && onAddToCart && rec.price > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onAddToCart(prodObj)}
                                  className="px-2 py-1 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <ShoppingCart className="w-3 h-3" />
                                  <span>خرید</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Scenario C: Consent-First Sourcing Request Box */}
                  {msg.sourcingSuggested && !isUser && (
                    <div className="mt-2.5 p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2 text-[var(--text-main)]">
                      <div className="text-[11px] font-bold">
                        ثبت درخواست تامین کالا با موافقت شما (بدون تعهد تامین یا قیمت قطعی)
                      </div>
                      {sourcingResultByMsg[msg.id]?.ok ? (
                        <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                          {sourcingResultByMsg[msg.id].text}
                        </div>
                      ) : (
                        <>
                          <input
                            type="text"
                            value={sourcingProductByMsg[msg.id] ?? msg.requestedProductSummary ?? ''}
                            onChange={(e) =>
                              setSourcingProductByMsg((prev) => ({
                                ...prev,
                                [msg.id]: e.target.value,
                              }))
                            }
                            placeholder="نام یا مدل محصول درخواستی..."
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] outline-none focus:border-[var(--accent-primary)]"
                          />
                          <input
                            type="text"
                            value={sourcingUseByMsg[msg.id] ?? ''}
                            onChange={(e) =>
                              setSourcingUseByMsg((prev) => ({
                                ...prev,
                                [msg.id]: e.target.value,
                              }))
                            }
                            placeholder="کاربرد مورد نظر یا مشخصات مهم (اختیاری)"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] outline-none focus:border-[var(--accent-primary)]"
                          />
                          <label className="flex items-start gap-2 text-[10px] text-[var(--text-secondary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(sourcingConsentByMsg[msg.id])}
                              onChange={(e) =>
                                setSourcingConsentByMsg((prev) => ({
                                  ...prev,
                                  [msg.id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 accent-[var(--accent-primary)]"
                            />
                            <span>
                              موافقم درخواست تامین این کالا برای بررسی کارشناسان گوردیه ثبت شود.
                            </span>
                          </label>
                          {sourcingResultByMsg[msg.id] && !sourcingResultByMsg[msg.id].ok && (
                            <div className="text-[10px] text-rose-500 font-bold">
                              {sourcingResultByMsg[msg.id].text}
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={sourcingSubmittingId === msg.id}
                            onClick={() => void handleSubmitSourcing(msg)}
                            className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-[11px] font-bold cursor-pointer"
                          >
                            {sourcingSubmittingId === msg.id
                              ? 'در حال ثبت...'
                              : 'ثبت درخواست تامین با رضایت من'}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Optional Non-Forced Human Escalation Offer */}
                  {msg.escalationOffer && !isUser && (
                    <div className="mt-2.5 p-3 rounded-xl bg-[var(--accent-soft)]/45 border border-[var(--accent-primary)]/35 space-y-2 text-[var(--text-main)]">
                      <div className="text-[11px] font-bold">{msg.escalationOffer.reason}</div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleConnectGordiyeh}
                          className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold cursor-pointer flex items-center gap-1"
                        >
                          <Headphones className="w-3.5 h-3.5" />
                          <span>ارتباط با گوردیه</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendMessage('', { action: 'DECLINE_ESCALATION' })}
                          className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-color)] text-[11px] font-bold text-[var(--text-main)] cursor-pointer"
                        >
                          ادامه با دستیار
                        </button>
                      </div>
                    </div>
                  )}

                  {msg.sourceLabel && !isUser && (
                    <div className="mt-1.5 text-[10px] text-[var(--accent-text)]/90 font-medium flex items-center gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                      <span>منبع: {msg.sourceLabel}</span>
                    </div>
                  )}

                  <div
                    className={`mt-1.5 flex items-center justify-between gap-2 text-[10px] tabular-nums ${
                      isUser ? 'text-white/75' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{toPersianDigits(msg.timestamp)}</span>
                    </div>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleOpenReportModal(msg)}
                        className="inline-flex items-center gap-1 hover:text-rose-500 cursor-pointer transition-colors"
                        title="گزارش مشکل درباره این پاسخ"
                      >
                        <Flag className="w-2.5 h-2.5" />
                        <span>گزارش</span>
                      </button>
                    )}
                    {isUser && <CheckCircle2 className="w-2.5 h-2.5" />}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {focusedProduct &&
          quickSuggestions &&
          quickSuggestions.length > 0 &&
          session.messages.length <= 2 &&
          !isTyping && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {quickSuggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitCurrentInput(q)}
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-medium text-[var(--text-main)] transition-colors cursor-pointer text-right"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

        {isTyping && (
          <div className="flex justify-end">
            <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-bounce" />
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-bounce"
                style={{ animationDelay: '0.15s' }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-bounce"
                style={{ animationDelay: '0.3s' }}
              />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Floating Slash Command Palette (/) */}
      {slashMenuOpen && (
        <div
          role="listbox"
          aria-label="لیست دستورهای چت پشتیبانی"
          className="mx-3 mb-2 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-active)] shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150 z-20"
        >
          <div className="px-3 py-2 bg-[var(--bg-card)] border-b border-[var(--border-color)] flex items-center justify-between text-[11px] font-bold text-[var(--text-main)]">
            <div className="flex items-center gap-1.5">
              <Slash className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>لیست درخواست‌ها و دستورهای سریع</span>
            </div>
            <button
              type="button"
              onClick={() => setSlashMenuOpen(false)}
              className="text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              بستن
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-color)]/60">
            {visibleCommands.map((cmd, idx) => {
              const active = idx === selectedCmdIndex;
              return (
                <button
                  key={cmd.command}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setSelectedCmdIndex(idx)}
                  onClick={() => handleSelectSlashCommand(cmd)}
                  className={`w-full text-right px-3.5 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                    active ? 'bg-[var(--badge-bg)]' : 'hover:bg-[var(--bg-card)]/60'
                  }`}
                >
                  <span className="px-2 py-0.5 rounded-md bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold shrink-0">
                    {cmd.command}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-[var(--text-main)]">{cmd.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                      {cmd.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Upload or API Error Feedback Banner */}
      {(errorMessage || uploadError) && (
        <div
          role="alert"
          className="mx-3 mb-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[11px] font-medium flex items-center gap-2 shrink-0"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError || errorMessage}</span>
        </div>
      )}

      {/* Pending Image Attachment Chips */}
      {(pendingAttachments.length > 0 || uploadingImage) && (
        <div className="mx-3 mb-2 p-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex flex-wrap items-center gap-2 shrink-0">
          {pendingAttachments.map((att) => (
            <div
              key={att.id}
              className="relative group w-14 h-14 rounded-lg overflow-hidden border border-[var(--border-color)]"
            >
              <img
                src={att.url}
                alt={att.originalName}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                aria-label="حذف تصویر"
                onClick={() =>
                  setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                }
                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center text-[10px] cursor-pointer"
              >
                ×
              </button>
            </div>
          ))}
          {uploadingImage && (
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
              <span>در حال بارگذاری تصویر...</span>
            </div>
          )}
        </div>
      )}

      {/* Single Chat Input Bar */}
      <div className="p-3 bg-[var(--bg-card)] border-t border-[var(--border-color)] shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSlashMenuOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
            title="باز کردن لیست درخواست‌ها با /"
            aria-label="باز کردن لیست دستورهای پشتیبانی"
            className={`w-9 h-10 rounded-xl border flex items-center justify-center font-bold text-sm transition-colors cursor-pointer shrink-0 ${
              slashMenuOpen
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] border-[var(--accent-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--accent-primary)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
            }`}
          >
            /
          </button>

          <button
            type="button"
            disabled={uploadingImage || isTyping}
            onClick={() => fileInputRef.current?.click()}
            title="ارسال تصویر (JPEG، PNG یا WebP حداکثر ۵ مگابایت)"
            aria-label="پیوست تصویر"
            className="w-9 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-45 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ImagePlus className="w-4 h-4" />
          </button>

          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="پیامتون رو بنویسید، عکس بفرستید یا / بزنید..."
            className="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] outline-none transition-colors"
          />

          <button
            type="button"
            onClick={() => submitCurrentInput()}
            disabled={(!inputText.trim() && pendingAttachments.length === 0) || isTyping || uploadingImage}
            aria-label="ارسال پیام"
            className="w-10 h-10 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-45 text-[#F7F3EA] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Report Problem Modal (6 Exact Categories) */}
      {reportModalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReportModalOpen(false)}
        >
          <div
            ref={reportDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="گزارش مشکل در گفتگوی پشتیبانی"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-2xl p-5 space-y-4 text-right text-xs"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-[var(--text-main)]">
                <Flag className="w-4 h-4 text-rose-500" />
                <span>گزارش مشکل گفتگو</span>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportFeedback?.ok ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold leading-[1.8]">
                  {reportFeedback.text}
                </div>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                >
                  بستن
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="space-y-3">
                <div className="space-y-1.5">
                  <div className="font-bold text-[var(--text-main)]">دلیل گزارش را انتخاب کنید:</div>
                  <div className="space-y-1.5">
                    {REPORT_CATEGORIES_LIST.map((cat) => (
                      <label
                        key={cat.key}
                        className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                          reportCategory === cat.key
                            ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)] text-[var(--text-main)] font-bold'
                            : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="report_category"
                          value={cat.key}
                          checked={reportCategory === cat.key}
                          onChange={() => setReportCategory(cat.key)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>{cat.labelFa}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="support-report-note" className="font-bold text-[var(--text-main)] block">
                    توضیحات تکمیلی (اختیاری)
                  </label>
                  <textarea
                    id="support-report-note"
                    aria-label="توضیحات تکمیلی گزارش"
                    rows={2}
                    value={reportNote}
                    onChange={(e) => setReportNote(e.target.value)}
                    placeholder="اگر نکته خاصی هست بنویسید تا تیم گوردیه بررسی کند..."
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>

                {reportFeedback && !reportFeedback.ok && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 font-bold">
                    {reportFeedback.text}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                  >
                    {reportSubmitting ? 'در حال ثبت...' : 'ثبت گزارش'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Offline / Manual Ticket Handoff Modal */}
      {handoffTicketModalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setHandoffTicketModalOpen(false)}
        >
          <div
            ref={handoffDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="ثبت تیکت ارتباط با گوردیه"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-2xl p-5 space-y-4 text-right text-xs"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-[var(--text-main)]">
                <Headphones className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>ثبت تیکت ارتباط با گوردیه</span>
              </div>
              <button
                type="button"
                onClick={() => setHandoffTicketModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {ticketFeedback?.ok ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold leading-[1.8]">
                  {ticketFeedback.text}
                </div>
                <button
                  type="button"
                  onClick={() => setHandoffTicketModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                >
                  تایید و بازگشت به گفتگو
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitOfflineTicket} className="space-y-3">
                <p className="text-[11px] text-[var(--text-muted)] leading-[1.8]">
                  پشتیبان زنده هم‌اکنون آنلاین نیست. با ثبت این تیکت، خلاصه همین گفتگو و سابقه پیام‌ها مستقیماً برای تیم پشتیبانی گوردیه ارسال می‌شود.
                </p>

                <div className="space-y-1">
                  <label htmlFor="support-ticket-subject" className="font-bold text-[var(--text-main)] block">موضوع درخواست</label>
                  <input
                    id="support-ticket-subject"
                    aria-label="موضوع تیکت ارتباط با گوردیه"
                    type="text"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="support-ticket-message" className="font-bold text-[var(--text-main)] block">شرح درخواست</label>
                  <textarea
                    id="support-ticket-message"
                    aria-label="شرح تیکت ارتباط با گوردیه"
                    rows={3}
                    required
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="support-ticket-contact" className="font-bold text-[var(--text-main)] block">
                    شماره تماس یا ایمیل جهت پیگیری (اختیاری)
                  </label>
                  <input
                    id="support-ticket-contact"
                    aria-label="شماره تماس یا ایمیل برای پیگیری تیکت"
                    type="text"
                    dir="ltr"
                    value={ticketContact}
                    onChange={(e) => setTicketContact(e.target.value)}
                    placeholder="09123456789"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>

                {ticketFeedback && !ticketFeedback.ok && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 font-bold">
                    {ticketFeedback.text}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setHandoffTicketModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    disabled={ticketSubmitting}
                    className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold cursor-pointer"
                  >
                    {ticketSubmitting ? 'در حال ثبت...' : 'ثبت تیکت با سابقه گفتگو'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Image Preview Lightbox */}
      {lightboxUrl && (
        <div
          ref={lightboxDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="پیش‌نمایش تصویر پیوست در گفت‌وگوی پشتیبانی"
          className="fixed inset-0 z-[110] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            aria-label="بستن پیش‌نمایش تصویر"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="پیش‌نمایش تصویر پیوست"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain border border-white/20 shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
