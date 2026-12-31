import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileText,
  Flag,
  Headphones,
  Inbox,
  Loader2,
  MessageSquare,
  PackageSearch,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAccessibleTabs } from '../../hooks/useAccessibleTabs';
import {
  REPORT_CATEGORIES_LIST,
  SupportLiveAvailability,
  SupportTicketRecord,
  toPersianDigits,
} from '../../utils/supportChatStore';

type SubTab = 'inbox' | 'owner_decisions' | 'reports' | 'config_kb_legal' | 'analytics';
type InboxSubView = 'tickets' | 'sessions' | 'sourcing';

const TICKET_STATUS_LABELS: Record<string, string> = {
  NEW: 'جدید',
  UNDER_REVIEW: 'در حال بررسی',
  WAITING_CUSTOMER: 'در انتظار مشتری',
  AWAITING_OWNER_DECISION: 'در انتظار تایید مالک گوردیه',
  ANSWERED: 'پاسخ داده‌شده',
  CLOSED: 'بسته‌شده',
};

const TICKET_SOURCE_LABELS: Record<string, string> = {
  CHAT_ESCALATION: 'ارجاع از چت',
  CONTACT_FORM: 'فرم تماس با ما',
  OFFLINE_HANDOFF: 'تیکت آفلاین چت',
  DELETION_REQUEST: 'درخواست بررسی/حذف اطلاعات',
  OWNER_ESCALATION: 'نیازمند تصمیم مالک',
};

const REPORT_CATEGORY_MAP = Object.fromEntries(
  REPORT_CATEGORIES_LIST.map((r) => [r.key, r.labelFa])
);

type SupportPermissionAction = 'VIEW' | 'EDIT' | 'APPROVE' | 'DELETE';
type SupportAuthInfo = {
  username: string;
  role: string;
  isSuperAdmin: boolean;
  permissions: string[];
  permissionDetails: Record<string, { level: string; actions: string[] }>;
};

function hasSupportAction(
  actor: SupportAuthInfo | null,
  key: string,
  action: SupportPermissionAction
): boolean {
  if (!actor) return false;
  if (actor.isSuperAdmin || actor.role === 'SUPER_ADMIN') return true;
  const grant = actor.permissionDetails?.[key];
  if (grant && typeof grant === 'object' && Array.isArray(grant.actions)) {
    return grant.level !== 'NONE' && grant.actions.includes(action);
  }
  // Older identity payloads only prove visibility; never infer write/approve.
  return action === 'VIEW' && actor.permissions.includes(key);
}

export const SupportCenterView: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('inbox');
  const [inboxSubView, setInboxSubView] = useState<InboxSubView>('tickets');
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<SupportAuthInfo | null>(null);

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Presence & Availability
  const [availability, setAvailability] = useState<SupportLiveAvailability>({
    liveAvailable: false,
    onlineAgentsCount: 0,
    agents: [],
  });
  const [isSelfOnline, setIsSelfOnline] = useState(false);

  // Inbox Data
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [ownerDecisions, setOwnerDecisions] = useState<any[]>([]);
  const [sourcingRequests, setSourcingRequests] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);

  // Inbox Filters & Selection
  const [ticketStatusFilter, setTicketStatusFilter] = useState('ALL');
  const [ticketSourceFilter, setTicketSourceFilter] = useState('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string>('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [selectedSessionDetail, setSelectedSessionDetail] = useState<{
    session: any;
    relatedOrders: any[];
  } | null>(null);
  const [sessionDetailLoading, setSessionDetailLoading] = useState(false);
  const sessionRequestSequence = useRef(0);

  // Ticket Edit Drafts
  const [ticketReplyDraft, setTicketReplyDraft] = useState('');
  const [ticketNotesDraft, setTicketNotesDraft] = useState('');
  const [sessionReplyDraft, setSessionReplyDraft] = useState('');

  // Owner Decision Drafts
  const [decisionNoteById, setDecisionNoteById] = useState<Record<string, string>>({});

  // Reports Filters & Drafts
  const [reportCategoryFilter, setReportCategoryFilter] = useState('ALL');
  const [reportStatusFilter, setReportStatusFilter] = useState('ALL');
  const [reportSeverityFilter, setReportSeverityFilter] = useState('ALL');
  const [reportDrafts, setReportDrafts] = useState<
    Record<string, { status: string; severity: string; internalNotes: string; correctiveAction: string }>
  >({});

  // Config / KB / Legal Drafts
  const [aiConfig, setAiConfig] = useState<any>(null);
  const [aiCapabilities, setAiCapabilities] = useState<any>(null);
  const [kbEntries, setKbEntries] = useState<any[]>([]);
  const [newKbTitle, setNewKbTitle] = useState('');
  const [newKbTags, setNewKbTags] = useState('');
  const [newKbContent, setNewKbContent] = useState('');

  const [legalDocs, setLegalDocs] = useState<any[]>([]);
  const [activeLegalSlug, setActiveLegalSlug] = useState<'terms' | 'privacy' | 'cookies'>('terms');
  const [legalEditTitle, setLegalEditTitle] = useState('');
  const [legalEditSummary, setLegalEditSummary] = useState('');
  const [legalEditVersion, setLegalEditVersion] = useState('');
  const [legalEditChangeNote, setLegalEditChangeNote] = useState('');
  const [legalEditBodyJson, setLegalEditBodyJson] = useState('');

  const canViewSupport = hasSupportAction(authInfo, 'support.manage', 'VIEW');
  const canEditSupport = hasSupportAction(authInfo, 'support.manage', 'EDIT');
  const canConfigure = hasSupportAction(authInfo, 'support.configure', 'VIEW');
  const canEditConfigure = hasSupportAction(authInfo, 'support.configure', 'EDIT');
  const canViewOwnerDecisions = hasSupportAction(authInfo, 'support.owner_approve', 'VIEW');
  const canOwnerApprove = hasSupportAction(authInfo, 'support.owner_approve', 'APPROVE');

  const pendingDecisionsCount = ownerDecisions.filter((d) => d.status === 'PENDING').length;
  const openReportsCount = reports.filter(
    (r) => r.status === 'NEW' || r.status === 'UNDER_REVIEW'
  ).length;

  const visibleSubTabs = useMemo(() => {
    const tabs = [
      { id: 'inbox' as const, label: 'صندوق یکپارچه پشتیبانی', icon: Inbox, count: tickets.length, allowed: canViewSupport },
      { id: 'owner_decisions' as const, label: 'تصمیم‌های مالک گوردیه', icon: ShieldAlert, count: pendingDecisionsCount, allowed: canViewSupport && canViewOwnerDecisions },
      { id: 'reports' as const, label: 'گزارش خطاهای گفتگو', icon: Flag, count: openReportsCount, allowed: canViewSupport },
      { id: 'config_kb_legal' as const, label: 'پیکربندی، دانش و اسناد حقوقی', icon: Settings, allowed: canConfigure },
      { id: 'analytics' as const, label: 'گزارش‌ها و آمار', icon: BarChart3, allowed: canViewSupport },
    ];
    return tabs.filter((tab) => tab.allowed);
  }, [tickets.length, pendingDecisionsCount, openReportsCount, canViewSupport, canViewOwnerDecisions, canOwnerApprove, canConfigure]);

  useEffect(() => {
    if (visibleSubTabs.length > 0 && !visibleSubTabs.some((tab) => tab.id === subTab)) {
      setSubTab(visibleSubTabs[0].id);
    }
  }, [visibleSubTabs, subTab]);

  const accessibleTabs = useAccessibleTabs<SubTab>(visibleSubTabs.map((tab) => tab.id), subTab, setSubTab, 'support-center-tabs');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setAccessError(null);
    setAuthInfo(null);
    sessionRequestSequence.current += 1;
    setSessionDetailLoading(false);
    setTickets([]);
    setSessions([]);
    setReports([]);
    setOwnerDecisions([]);
    setSourcingRequests([]);
    setAnalytics(null);
    setAiConfig(null);
    setAiCapabilities(null);
    setKbEntries([]);
    setLegalDocs([]);
    setAvailability({ liveAvailable: false, onlineAgentsCount: 0, agents: [] });
    setSelectedSessionDetail(null);
    setSessionDetailLoading(false);

    const readJson = async (url: string): Promise<any | null> => {
      try {
        const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
        if (!response.ok) return null;
        return await response.json().catch(() => null);
      } catch {
        return null;
      }
    };

    try {
      const meResponse = await fetch('/api/v1/admin/me', {
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const meData = await meResponse.json().catch(() => null);
      if (!meResponse.ok || !meData?.actor || !Array.isArray(meData.permissions)) {
        setAccessError(
          meResponse.status === 401 || meResponse.status === 403
            ? 'نشست مدیریت معتبر نیست یا مجوز مشاهده مرکز پشتیبانی تأیید نشد.'
            : 'هویت و مجوزهای مرکز پشتیبانی از سرور قابل تأیید نیست.'
        );
        return;
      }

      const nextMe: SupportAuthInfo = {
        username: String(meData.actor.username || ''),
        role: String(meData.actor.role || ''),
        isSuperAdmin: Boolean(meData.isSuperAdmin || meData.actor.role === 'SUPER_ADMIN'),
        permissions: meData.permissions,
        permissionDetails:
          meData.permissionDetails && typeof meData.permissionDetails === 'object'
            ? meData.permissionDetails
            : {},
      };
      setAuthInfo(nextMe);

      const canReadInbox = hasSupportAction(nextMe, 'support.manage', 'VIEW');
      const canReadConfig = hasSupportAction(nextMe, 'support.configure', 'VIEW');

      const [inboxData, analyticsData, configData, knowledgeData, legalData] = await Promise.all([
        canReadInbox ? readJson('/api/v1/admin/support/inbox') : Promise.resolve(null),
        canReadInbox ? readJson('/api/v1/admin/support/analytics') : Promise.resolve(null),
        canReadConfig ? readJson('/api/v1/admin/support/config') : Promise.resolve(null),
        canReadConfig ? readJson('/api/v1/admin/support/knowledge') : Promise.resolve(null),
        canReadConfig ? readJson('/api/v1/legal/documents') : Promise.resolve(null),
      ]);

      if (canReadInbox && inboxData?.success) {
        const nextTickets = Array.isArray(inboxData.tickets) ? inboxData.tickets : [];
        const nextSessions = Array.isArray(inboxData.sessions) ? inboxData.sessions : [];
        const nextReports = Array.isArray(inboxData.reports) ? inboxData.reports : [];
        setTickets(nextTickets);
        setSessions(nextSessions);
        setReports(nextReports);
        setOwnerDecisions(Array.isArray(inboxData.ownerDecisions) ? inboxData.ownerDecisions : []);
        setSourcingRequests(Array.isArray(inboxData.sourcingRequests) ? inboxData.sourcingRequests : []);
        if (inboxData.availability) setAvailability(inboxData.availability);

        const drafts: Record<string, any> = {};
        for (const report of nextReports) {
          drafts[report.id] = {
            status: report.status || 'NEW',
            severity: report.severity || 'LOW',
            internalNotes: report.internalNotes || '',
            correctiveAction: report.correctiveAction || '',
          };
        }
        setReportDrafts(drafts);
      } else if (canReadInbox) {
        setFeedback({ ok: false, text: 'هویت تأیید شد، اما دریافت صندوق پشتیبانی ناموفق بود. برای تازه‌سازی دوباره تلاش کنید.' });
      }

      if (canReadInbox && analyticsData?.analytics) setAnalytics(analyticsData.analytics);
      if (canReadConfig && configData?.config) {
        setAiConfig(configData.config);
        setAiCapabilities(configData.capabilities || null);
      }
      if (canReadConfig && Array.isArray(knowledgeData?.entries)) {
        setKbEntries(knowledgeData.entries);
      }
      if (canReadConfig && Array.isArray(legalData?.documents)) {
        setLegalDocs(legalData.documents);
      }
    } catch (error) {
      setAuthInfo(null);
      setTickets([]);
      setSessions([]);
      setReports([]);
      setOwnerDecisions([]);
      setSourcingRequests([]);
      setAnalytics(null);
      setAiConfig(null);
      setAiCapabilities(null);
      setKbEntries([]);
      setLegalDocs([]);
      setAvailability({ liveAvailable: false, onlineAgentsCount: 0, agents: [] });
      setSelectedSessionDetail(null);
      setAccessError(
        error instanceof Error
          ? `بارگذاری مرکز پشتیبانی ناموفق بود: ${error.message}`
          : 'ارتباط با سرور برای تأیید هویت برقرار نشد.'
      );
      setFeedback({ ok: false, text: 'خطا در دریافت اطلاعات مرکز پشتیبانی؛ داده‌های قبلی پاک شدند.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Keep presence self-state synced & send 30s heartbeat when online
  useEffect(() => {
    if (!authInfo?.username) return;
    const active = Boolean(
      availability.agents?.some((a) => a.username === authInfo.username)
    );
    setIsSelfOnline(active);
  }, [availability, authInfo?.username]);

  useEffect(() => {
    if (!isSelfOnline || !canEditSupport) return;
    const timer = window.setInterval(() => {
      void fetch('/api/v1/admin/support/presence', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isOnline: true }),
      }).catch(() => {});
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isSelfOnline, canEditSupport]);

  // Sync active legal document draft when slug changes
  useEffect(() => {
    const doc = legalDocs.find((d) => d.slug === activeLegalSlug);
    if (!doc) return;
    setLegalEditTitle(doc.title || '');
    setLegalEditSummary(doc.summary || '');
    setLegalEditVersion(doc.version || '1.0.0');
    setLegalEditChangeNote(doc.changeNote || '');
    setLegalEditBodyJson(JSON.stringify(doc.sections || [], null, 2));
  }, [activeLegalSlug, legalDocs]);

  const handleTogglePresence = async () => {
    if (!canEditSupport) { setFeedback({ ok: false, text: 'مجوز support.manage / EDIT برای تغییر وضعیت حضور لازم است.' }); return; }
    setBusyId('presence');
    try {
      const res = await fetch('/api/v1/admin/support/presence', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isOnline: !isSelfOnline }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.availability) {
        setAvailability(data.availability);
        setIsSelfOnline(!isSelfOnline);
        setFeedback({
          ok: true,
          text: !isSelfOnline
            ? 'وضعیت شما به «پشتیبان آنلاین» تغییر یافت و مشتریان امکان اتصال زنده دارند.'
            : 'وضعیت آنلاین شما غیرفعال شد.',
        });
      } else {
        setFeedback({ ok: false, text: 'ثبت وضعیت حضور در سرور تأیید نشد.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای تغییر وضعیت حضور برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) || tickets[0] || null;

  useEffect(() => {
    if (selectedTicket) {
      setTicketNotesDraft((selectedTicket as any).internalNotes || '');
    }
  }, [selectedTicket?.id]);

  const handleSelectSession = async (sessId: string) => {
    if (!canViewSupport) return;
    const requestId = ++sessionRequestSequence.current;
    setSelectedSessionId(sessId);
    setSelectedSessionDetail(null);
    setSessionDetailLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/support/sessions/${encodeURIComponent(sessId)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (requestId !== sessionRequestSequence.current) return;
      if (!res.ok || !data.session) {
        setFeedback({ ok: false, text: data?.error || 'جزئیات گفتگو دریافت نشد.' });
        return;
      }
      setSelectedSessionDetail({
        session: data.session,
        relatedOrders: Array.isArray(data.relatedOrders) ? data.relatedOrders : [],
      });
    } catch {
      if (requestId === sessionRequestSequence.current) {
        setFeedback({ ok: false, text: 'ارتباط با سرور برای دریافت جزئیات گفتگو برقرار نشد.' });
      }
    } finally {
      if (requestId === sessionRequestSequence.current) setSessionDetailLoading(false);
    }
  };

  const handleSendSessionReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSupport) { setFeedback({ ok: false, text: 'مجوز support.manage / EDIT برای پاسخ‌گویی لازم است.' }); return; }
    if (!selectedSessionDetail?.session?.id || !sessionReplyDraft.trim()) return;
    setBusyId('session_reply');
    try {
      const res = await fetch(
        `/api/v1/admin/support/sessions/${encodeURIComponent(selectedSessionDetail.session.id)}/reply`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: sessionReplyDraft.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.session) {
        setSessionReplyDraft('');
        setSelectedSessionDetail((prev) => (prev ? { ...prev, session: data.session } : prev));
        setSessions((prev) => prev.map((s) => (s.id === data.session.id ? data.session : s)));
        setFeedback({ ok: true, text: 'پاسخ انسانی شما مستقیماً در گفتگوی مشتری ثبت شد.' });
      } else {
        setFeedback({ ok: false, text: data?.error || 'ارسال پاسخ انجام نشد.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارسال پاسخ انسانی به دلیل خطای ارتباط ناموفق بود.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    patch: { status?: string; priority?: string; adminReply?: string; internalNotes?: string }
  ) => {
    if (!canEditSupport) { setFeedback({ ok: false, text: 'مجوز support.manage / EDIT برای تغییر تیکت لازم است.' }); return; }
    setBusyId(`tkt_${ticketId}`);
    try {
      const res = await fetch(`/api/v1/admin/support/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ticket) {
        setTickets((prev) => prev.map((t) => (t.id === data.ticket.id ? data.ticket : t)));
        if (patch.adminReply) setTicketReplyDraft('');
        setFeedback({ ok: true, text: `تیکت ${data.ticket.ticketNumber} به‌روزرسانی شد.` });
      } else {
        setFeedback({ ok: false, text: data?.error || 'خطا در به‌روزرسانی تیکت.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای به‌روزرسانی تیکت برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleOwnerDecision = async (decisionId: string, decision: 'APPROVED' | 'REJECTED') => {
    if (!canOwnerApprove) { setFeedback({ ok: false, text: 'برای ثبت تصمیم، مجوز support.owner_approve / APPROVE لازم است.' }); return; }
    setBusyId(`dec_${decisionId}`);
    try {
      const res = await fetch(
        `/api/v1/admin/support/owner-decisions/${encodeURIComponent(decisionId)}/decide`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            decisionNote: decisionNoteById[decisionId] || '',
            notifyCustomer: true,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.decision) {
        setOwnerDecisions((prev) =>
          prev.map((d) => (d.id === data.decision.id ? data.decision : d))
        );
        setFeedback({
          ok: true,
          text: `تصمیم مالک گوردیه (${decision === 'APPROVED' ? 'تایید' : 'رد'}) ثبت و به مشتری اعلام شد.`,
        });
      } else {
        setFeedback({ ok: false, text: data?.error || 'مجوز ثبت تصمیم مالک وجود ندارد.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای ثبت تصمیم مالک برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReportReview = async (reportId: string) => {
    if (!canEditSupport) { setFeedback({ ok: false, text: 'مجوز support.manage / EDIT برای بررسی گزارش لازم است.' }); return; }
    const draft = reportDrafts[reportId];
    if (!draft) return;
    setBusyId(`rpt_${reportId}`);
    try {
      const res = await fetch(`/api/v1/admin/support/reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.report) {
        setReports((prev) => prev.map((r) => (r.id === data.report.id ? data.report : r)));
        setFeedback({ ok: true, text: `بررسی گزارش ${reportId} ذخیره شد.` });
      } else {
        setFeedback({ ok: false, text: data?.error || 'خطا در ثبت بررسی گزارش.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای ذخیره بررسی گزارش برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateSourcingStatus = async (reqId: string, status: string, adminNote?: string) => {
    if (!canEditSupport) { setFeedback({ ok: false, text: 'مجوز support.manage / EDIT برای تغییر درخواست تأمین لازم است.' }); return; }
    setBusyId(`src_${reqId}`);
    try {
      const res = await fetch(
        `/api/v1/admin/support/sourcing-requests/${encodeURIComponent(reqId)}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, ...(adminNote ? { adminNote } : {}) }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.request) {
        setSourcingRequests((prev) => prev.map((s) => (s.id === data.request.id ? data.request : s)));
        setFeedback({ ok: true, text: `درخواست تامین ${reqId} به‌روزرسانی شد.` });
      } else {
        setFeedback({ ok: false, text: data?.error || 'به‌روزرسانی درخواست تأمین ناموفق بود.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای تغییر درخواست تأمین برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveAiConfig = async () => {
    if (!canEditConfigure) { setFeedback({ ok: false, text: 'مجوز support.configure / EDIT برای ذخیره پیکربندی لازم است.' }); return; }
    if (!aiConfig) return;
    setBusyId('save_config');
    try {
      const res = await fetch('/api/v1/admin/support/config', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(aiConfig),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.config) {
        setAiConfig(data.config);
        setFeedback({ ok: true, text: 'پیکربندی دستیار پشتیبانی با موفقیت ذخیره شد.' });
      } else {
        setFeedback({ ok: false, text: data?.error || 'ذخیره تنظیمات ناموفق بود.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای ذخیره پیکربندی برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveKbEntries = async (nextList: any[]) => {
    if (!canEditConfigure) { setFeedback({ ok: false, text: 'مجوز support.configure / EDIT برای تغییر پایگاه دانش لازم است.' }); return; }
    setBusyId('save_kb');
    try {
      const res = await fetch('/api/v1/admin/support/knowledge', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: nextList }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.entries)) {
        setKbEntries(data.entries);
        setFeedback({ ok: true, text: 'پایگاه دانش پشتیبانی به‌روزرسانی شد.' });
      } else {
        setFeedback({ ok: false, text: data?.error || 'ذخیره پایگاه دانش ناموفق بود.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای ذخیره پایگاه دانش برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishLegalDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditConfigure) { setFeedback({ ok: false, text: 'مجوز support.configure / EDIT برای انتشار سند حقوقی لازم است.' }); return; }
    let parsedSections: any[] = [];
    try {
      parsedSections = JSON.parse(legalEditBodyJson);
      if (!Array.isArray(parsedSections)) throw new Error('invalid');
    } catch {
      setFeedback({ ok: false, text: 'فرمت JSON بخش‌های سند حقوقی معتبر نیست.' });
      return;
    }
    setBusyId('save_legal');
    try {
      const res = await fetch(`/api/v1/admin/legal/documents/${activeLegalSlug}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: legalEditTitle,
          summary: legalEditSummary,
          version: legalEditVersion,
          changeNote: legalEditChangeNote,
          sections: parsedSections,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.document) {
        setLegalDocs((prev) =>
          prev.map((d) => (d.slug === data.document.slug ? data.document : d))
        );
        setFeedback({
          ok: true,
          text: `نسخه ${data.document.version} سند «${data.document.title}» منتشر و در تاریخچه ثبت شد.`,
        });
      } else {
        setFeedback({ ok: false, text: data?.error || 'انتشار سند حقوقی ناموفق بود.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای انتشار سند حقوقی برقرار نشد.' });
    } finally {
      setBusyId(null);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (ticketStatusFilter !== 'ALL' && t.status !== ticketStatusFilter) return false;
    if (ticketSourceFilter !== 'ALL' && t.source !== ticketSourceFilter) return false;
    return true;
  });

  const filteredReports = reports.filter((r) => {
    if (reportCategoryFilter !== 'ALL' && r.category !== reportCategoryFilter) return false;
    if (reportStatusFilter !== 'ALL' && r.status !== reportStatusFilter) return false;
    if (reportSeverityFilter !== 'ALL' && r.severity !== reportSeverityFilter) return false;
    return true;
  });

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="min-h-[40vh] flex items-center justify-center gap-3 text-sm text-[var(--text-muted)]" dir="rtl">
        <RefreshCw className="w-5 h-5 animate-spin" />
        در حال تأیید نشست و مجوزهای مرکز پشتیبانی…
      </div>
    );
  }
  if (!authInfo) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center p-4 text-right" dir="rtl">
        <section className="w-full max-w-xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-black text-[var(--text-main)]">دسترسی مرکز پشتیبانی تأیید نشد</h2>
          <p role="alert" className="text-xs leading-6 text-[var(--text-muted)]">{accessError || 'تا دریافت هویت معتبر از سرور، اطلاعات صندوق و عملیات پشتیبانی نمایش داده نمی‌شود.'}</p>
          <button type="button" onClick={() => void loadAll()} className="min-h-10 rounded-xl px-4 py-2 bg-[var(--accent-primary)] text-white font-bold text-xs inline-flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> تلاش مجدد
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans text-right text-[var(--text-main)]" dir="rtl">
      {/* Header & Honest Live Presence Controls */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black text-[var(--text-main)]">
              مرکز پشتیبانی یکپارچه و حاکمیت پاسخ‌گویی گُردیه
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              مدیریت گفتگوهای زنده، تیکت‌های ارجاعی، تصمیم‌های انحصاری مالک، گزارش خطاهای چت و اسناد حقوقی
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <button
            type="button"
            disabled={busyId === 'presence' || loading || !canEditSupport}
            onClick={() => void handleTogglePresence()}
            className={`px-3.5 py-2 rounded-xl font-bold border flex items-center gap-2 cursor-pointer transition-colors ${
              isSelfOnline
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-[var(--bg-main)] text-[var(--text-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isSelfOnline ? 'bg-white animate-pulse' : 'bg-stone-400'
              }`}
            />
            <span>
              {isSelfOnline
                ? `آنلاین هستید (${toPersianDigits(availability.onlineAgentsCount || 1)} پشتیبان فعال)`
                : 'وضعیت: آفلاین (شروع حضور زنده)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>بروزرسانی</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {/* 5 Sub-Tabs */}
      <div role="tablist" aria-label="بخش‌های مرکز پشتیبانی" aria-orientation="horizontal" dir="rtl" className="flex flex-wrap gap-2 border-b border-[var(--border-color)] pb-3 text-xs font-bold">
        {visibleSubTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              {...accessibleTabs.getTabProps(tab.id)}
              className={`px-3.5 py-2 rounded-xl border flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] ${
                active
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] border-[var(--accent-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className={`px-1.5 py-0.2 rounded-md text-[10px] tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'}`}>
                  {toPersianDigits(tab.count)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div {...accessibleTabs.getPanelProps(subTab)}>
      {/* SUB-TAB 1: UNIFIED SUPPORT INBOX */}
      {subTab === 'inbox' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setInboxSubView('tickets')}
                className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                  inboxSubView === 'tickets'
                    ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                تیکت‌ها و ارجاع‌ها ({toPersianDigits(tickets.length)})
              </button>
              <button
                type="button"
                onClick={() => setInboxSubView('sessions')}
                className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                  inboxSubView === 'sessions'
                    ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                گفتگوهای چت زنده ({toPersianDigits(sessions.length)})
              </button>
              <button
                type="button"
                onClick={() => setInboxSubView('sourcing')}
                className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                  inboxSubView === 'sourcing'
                    ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                درخواست‌های تامین کالا ({toPersianDigits(sourcingRequests.length)})
              </button>
            </div>

            {inboxSubView === 'tickets' && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="فیلتر وضعیت تیکت‌ها"
                  value={ticketStatusFilter}
                  onChange={(e) => setTicketStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-bold"
                >
                  <option value="ALL">همه وضعیت‌ها</option>
                  {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="فیلتر منبع تیکت‌ها"
                  value={ticketSourceFilter}
                  onChange={(e) => setTicketSourceFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-bold"
                >
                  <option value="ALL">همه منابع</option>
                  {Object.entries(TICKET_SOURCE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {inboxSubView === 'tickets' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-3 space-y-2 max-h-[620px] overflow-y-auto">
                {filteredTickets.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                    تیکتی با این فیلتر یافت نشد.
                  </div>
                ) : (
                  filteredTickets.map((tkt) => (
                    <button
                      key={tkt.id}
                      type="button"
                      onClick={() => setSelectedTicketId(tkt.id)}
                      className={`w-full text-right p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 text-xs ${
                        selectedTicket?.id === tkt.id
                          ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[var(--accent-text)]">
                          {tkt.ticketNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-[10px] font-bold">
                          {TICKET_STATUS_LABELS[tkt.status] || tkt.status}
                        </span>
                      </div>
                      <div className="font-bold text-[var(--text-main)] truncate">{tkt.subject}</div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                        <span>{TICKET_SOURCE_LABELS[tkt.source] || tkt.source}</span>
                        <span dir="ltr">{tkt.customerPhone || tkt.contact || 'مهمان'}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 text-xs">
                {!selectedTicket ? (
                  <div className="p-8 text-center text-[var(--text-muted)]">
                    یک تیکت را از ستون کناری انتخاب کنید.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-sm text-[var(--accent-text)]">
                            {selectedTicket.ticketNumber}
                          </span>
                          <span className="font-bold text-sm">{selectedTicket.subject}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-1 flex flex-wrap gap-3">
                          <span>مشتری: {selectedTicket.customerName || 'نامشخص'}</span>
                          <span dir="ltr">تماس: {selectedTicket.customerPhone || selectedTicket.contact || '-'}</span>
                          <span>منبع: {TICKET_SOURCE_LABELS[selectedTicket.source] || selectedTicket.source}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`وضعیت تیکت ${selectedTicket.ticketNumber}`}
                          value={selectedTicket.status}
                          disabled={!canEditSupport || busyId === `tkt_${selectedTicket.id}`}
                          onChange={(e) =>
                            void handleUpdateTicket(selectedTicket.id, { status: e.target.value })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                        >
                          {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`اولویت تیکت ${selectedTicket.ticketNumber}`}
                          value={selectedTicket.priority}
                          disabled={busyId === `tkt_${selectedTicket.id}`}
                          onChange={(e) =>
                            void handleUpdateTicket(selectedTicket.id, { priority: e.target.value })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                        >
                          <option value="LOW">کم</option>
                          <option value="NORMAL">عادی</option>
                          <option value="HIGH">بالا</option>
                          <option value="URGENT">فوری</option>
                        </select>
                      </div>
                    </div>

                    {/* Transferred Context Packet */}
                    {selectedTicket.contextPacket && (
                      <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1.5">
                        <div className="font-bold text-[11px] text-[var(--accent-primary)]">
                          بسته زمینه منتقل‌شده از گفتگو (Context Packet):
                        </div>
                        {selectedTicket.contextPacket.conciseSummary && (
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            خلاصه: {selectedTicket.contextPacket.conciseSummary}
                          </div>
                        )}
                        {selectedTicket.contextPacket.authorizedOrder && (
                          <div className="text-[11px] font-mono">
                            سفارش: {selectedTicket.contextPacket.authorizedOrder.orderNumber} (
                            {selectedTicket.contextPacket.authorizedOrder.status})
                          </div>
                        )}
                      </div>
                    )}

                    {/* Ticket Attachments */}
                    {Array.isArray(selectedTicket.attachmentIds) &&
                      selectedTicket.attachmentIds.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {selectedTicket.attachmentIds.map((attId) => (
                            <a
                              key={attId}
                              href={`/api/v1/support/attachments/${encodeURIComponent(attId)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block rounded-xl overflow-hidden border border-[var(--border-color)]"
                            >
                              <img
                                src={`/api/v1/support/attachments/${encodeURIComponent(attId)}`}
                                alt={attId}
                                className="w-20 h-20 object-cover"
                              />
                            </a>
                          ))}
                        </div>
                      )}

                    {/* Ticket Messages Thread */}
                    <div className="space-y-2 max-h-56 overflow-y-auto p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                      {(selectedTicket.messages || []).map((m) => (
                        <div key={m.id} className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]/60">
                          <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] mb-1">
                            <span className="font-bold text-[var(--text-main)]">{m.senderActor}</span>
                            <span>{new Date(m.createdAt).toLocaleString('fa-IR')}</span>
                          </div>
                          <div className="text-xs leading-[1.7]">{m.text}</div>
                        </div>
                      ))}
                    </div>

                    {/* Reply + Internal Notes */}
                    <div className="space-y-2">
                      <label className="font-bold block">ارسال پاسخ به مشتری (نمایش در تیکت و گفتگو):</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={!canEditSupport}
                          aria-label={`پاسخ به مشتری در تیکت ${selectedTicket.ticketNumber}`}
                          value={ticketReplyDraft}
                          onChange={(e) => setTicketReplyDraft(e.target.value)}
                          placeholder="پاسخ کارشناس پشتیبانی..."
                          className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none focus:border-[var(--accent-primary)]"
                        />
                        <button
                          type="button"
                          disabled={!canEditSupport || busyId === `tkt_${selectedTicket.id}` || !ticketReplyDraft.trim()}
                          onClick={() =>
                            void handleUpdateTicket(selectedTicket.id, {
                              adminReply: ticketReplyDraft.trim(),
                            })
                          }
                          className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>ارسال پاسخ</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                      <label className="font-bold block text-[var(--text-muted)]">
                        یادداشت داخلی تیم پشتیبانی (مخفی از مشتری):
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={!canEditSupport}
                          aria-label={`یادداشت داخلی تیکت ${selectedTicket.ticketNumber}`}
                          value={ticketNotesDraft}
                          onChange={(e) => setTicketNotesDraft(e.target.value)}
                          placeholder="ثبت یادداشت بررسی داخلی..."
                          className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyId === `tkt_${selectedTicket.id}`}
                          onClick={() =>
                            void handleUpdateTicket(selectedTicket.id, {
                              internalNotes: ticketNotesDraft,
                            })
                          }
                          className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] font-bold cursor-pointer"
                        >
                          ذخیره یادداشت
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {inboxSubView === 'sessions' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-3 space-y-2 max-h-[600px] overflow-y-auto">
                {sessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void handleSelectSession(s.id)}
                    className={`w-full text-right p-3 rounded-xl border transition-colors cursor-pointer space-y-1 text-xs ${
                      selectedSessionId === s.id
                        ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">{s.title}</span>
                      {s.status === 'OPERATOR_REQUESTED' && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          درخواست پشتیبان
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] flex justify-between">
                      <span>{s.customerName || 'مشتری'}</span>
                      <span dir="ltr">{s.phone || s.visitorId?.slice(-8)}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 text-xs">
                {!selectedSessionDetail ? (
                  <div className="p-8 text-center text-[var(--text-muted)]">
                    برای مشاهده تاریخچه گفتگو و ارسال پاسخ انسانی زنده، یک گفتگو را انتخاب کنید.
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                      <div>
                        <div className="font-bold text-sm">{selectedSessionDetail.session.title}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          مشتری: {selectedSessionDetail.session.customerName || 'نامشخص'} ·{' '}
                          <span dir="ltr">{selectedSessionDetail.session.phone || selectedSessionDetail.session.visitorId}</span>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[var(--badge-bg)] text-[var(--accent-primary)] font-bold">
                        {selectedSessionDetail.session.status}
                      </span>
                    </div>

                    {selectedSessionDetail.relatedOrders.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px]">
                        سفارش‌های مرتبط:{' '}
                        {selectedSessionDetail.relatedOrders
                          .map((o) => `${o.orderNumber} (${o.status})`)
                          .join('، ')}
                      </div>
                    )}

                    <div className="space-y-2 max-h-80 overflow-y-auto p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                      {(selectedSessionDetail.session.messages || []).map((m: any) => (
                        <div
                          key={m.id}
                          className={`p-2.5 rounded-xl text-xs ${
                            m.sender === 'human_agent'
                              ? 'bg-emerald-500/12 border border-emerald-500/35'
                              : m.sender === 'user'
                              ? 'bg-[var(--bg-surface)] border border-[var(--border-color)]'
                              : 'bg-[var(--bg-card)] border border-[var(--border-color)]'
                          }`}
                        >
                          <div className="text-[10px] font-bold text-[var(--text-muted)] mb-1">
                            {m.sender === 'human_agent'
                              ? `${m.senderActor || 'پشتیبان گوردیه'} (انسانی)`
                              : m.sender === 'user'
                              ? 'مشتری'
                              : 'دستیار هوشمند'}
                          </div>
                          {Array.isArray(m.attachmentIds) && m.attachmentIds.length > 0 && (
                            <div className="flex gap-2 mb-1.5">
                              {m.attachmentIds.map((attId: string) => (
                                <a
                                  key={attId}
                                  href={`/api/v1/support/attachments/${encodeURIComponent(attId)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <img
                                    src={`/api/v1/support/attachments/${encodeURIComponent(attId)}`}
                                    alt={attId}
                                    className="w-16 h-16 rounded-lg object-cover border"
                                  />
                                </a>
                              ))}
                            </div>
                          )}
                          <div className="leading-[1.7] whitespace-pre-line">{m.text}</div>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleSendSessionReply} className="flex gap-2">
                      <input
                        type="text"
                        disabled={!canEditSupport}
                        aria-label="متن پاسخ مستقیم به گفت‌وگوی پشتیبانی"
                        value={sessionReplyDraft}
                        onChange={(e) => setSessionReplyDraft(e.target.value)}
                        placeholder="ارسال پاسخ مستقیم پشتیبان انسانی به همین گفتگو..."
                        className="flex-1 px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none focus:border-[var(--accent-primary)]"
                      />
                      <button
                        type="submit"
                        disabled={!canEditSupport || busyId === 'session_reply' || !sessionReplyDraft.trim()}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold cursor-pointer flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>ارسال پاسخ زنده</span>
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}

          {inboxSubView === 'sourcing' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3 text-xs">
              {sourcingRequests.length === 0 ? (
                <div className="p-8 text-center text-[var(--text-muted)]">
                  هنوز درخواست تامین کالای ثبت‌شده با رضایت مشتری وجود ندارد.
                </div>
              ) : (
                sourcingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-sm flex items-center gap-2">
                        <PackageSearch className="w-4 h-4 text-[var(--accent-primary)]" />
                        <span>{req.productName}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        کاربرد: {req.intendedUse || '-'} · تماس: <span dir="ltr">{req.contact || '-'}</span>
                      </div>
                    </div>
                    <select
                      aria-label={`وضعیت درخواست تأمین ${req.productName}`}
                      value={req.status}
                      disabled={!canEditSupport || busyId === `src_${req.id}`}
                      onChange={(e) => void handleUpdateSourcingStatus(req.id, e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                    >
                      <option value="NEW">ثبت جدید</option>
                      <option value="REVIEWING">در حال بررسی تامین</option>
                      <option value="QUOTED">استعلام انجام شد</option>
                      <option value="UNAVAILABLE">امکان تامین نیست</option>
                      <option value="COMPLETED">تامین و اطلاع‌رسانی شد</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: OWNER-ONLY DECISIONS */}
      {subTab === 'owner_decisions' && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 text-xs">
          {!canOwnerApprove && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-800 dark:text-amber-300 font-bold">
              توجه: مشاهده این موارد برای شما مجاز است، اما ثبت تصمیم نهایی (تایید یا رد خسارت، استرداد خارج از مهلت، تخفیف استثنایی یا استثنای قوانین) منحصراً در اختیار مالک گوردیه است.
            </div>
          )}

          {ownerDecisions.length === 0 ? (
            <div className="p-8 text-center text-[var(--text-muted)]">
              هیچ درخواست تصمیم مالی یا استثنای قوانین ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-3">
              {ownerDecisions.map((dec) => (
                <div
                  key={dec.id}
                  className="p-4 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-500" />
                      <span>{dec.summary}</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                        dec.status === 'APPROVED'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : dec.status === 'REJECTED'
                          ? 'bg-rose-500/15 text-rose-500'
                          : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {dec.status === 'APPROVED'
                        ? 'تایید مالک'
                        : dec.status === 'REJECTED'
                        ? 'رد مالک'
                        : 'در انتظار تایید مالک گوردیه'}
                    </span>
                  </div>

                  {dec.evidence?.conciseSummary && (
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      زمینه گفتگو: {dec.evidence.conciseSummary}
                    </div>
                  )}

                  {dec.status === 'PENDING' ? (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        aria-label={`توضیح تصمیم مالک برای ${dec.customerName || dec.id}`}
                        value={decisionNoteById[dec.id] || ''}
                        onChange={(e) =>
                          setDecisionNoteById((prev) => ({ ...prev, [dec.id]: e.target.value }))
                        }
                        placeholder="توضیح یا شرط تصمیم مالک جهت اطلاع به مشتری..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] outline-none"
                      />
                      <button
                        type="button"
                        disabled={!canOwnerApprove || busyId === `dec_${dec.id}`}
                        onClick={() => void handleOwnerDecision(dec.id, 'APPROVED')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>تایید مالک</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canOwnerApprove || busyId === `dec_${dec.id}`}
                        onClick={() => void handleOwnerDecision(dec.id, 'REJECTED')}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>رد درخواست</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      تصمیم‌گیرنده: {dec.decidedBy || 'مالک'} · یادداشت: {dec.decisionNote || 'ندارد'}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: CHAT PROBLEM REPORTS */}
      {subTab === 'reports' && (
        <div className="space-y-4 text-xs">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-[var(--text-secondary)] font-bold">
              این گزارش‌ها پس از بررسی کارشناسان و تایید مدیر اعمال می‌شوند و هیچ تغییری به‌صورت خودکار روی کاتالوگ یا قوانین ایجاد نمی‌کند.
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="فیلتر دسته‌بندی گزارش‌ها"
                value={reportCategoryFilter}
                onChange={(e) => setReportCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
              >
                <option value="ALL">همه دسته‌ها</option>
                {REPORT_CATEGORIES_LIST.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.labelFa}
                  </option>
                ))}
              </select>
              <select
                aria-label="فیلتر وضعیت گزارش‌ها"
                value={reportStatusFilter}
                onChange={(e) => setReportStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
              >
                <option value="ALL">همه وضعیت‌ها</option>
                <option value="NEW">جدید</option>
                <option value="UNDER_REVIEW">در حال بررسی</option>
                <option value="RESOLVED">برطرف‌شده</option>
                <option value="DISMISSED">بسته‌شده / غیروارد</option>
              </select>
              <select
                aria-label="فیلتر شدت گزارش‌ها"
                value={reportSeverityFilter}
                onChange={(e) => setReportSeverityFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
              >
                <option value="ALL">همه شدت‌ها</option>
                <option value="LOW">کم</option>
                <option value="MEDIUM">متوسط</option>
                <option value="HIGH">بالا</option>
                <option value="CRITICAL">بحرانی</option>
              </select>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="p-8 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl text-center text-[var(--text-muted)]">
              گزارشی با فیلتر انتخاب‌شده یافت نشد.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((rpt) => {
                const draft = reportDrafts[rpt.id] || {
                  status: rpt.status,
                  severity: rpt.severity,
                  internalNotes: rpt.internalNotes || '',
                  correctiveAction: rpt.correctiveAction || '',
                };
                return (
                  <div
                    key={rpt.id}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold">
                        <span className="font-mono text-[var(--accent-text)]">{rpt.id}</span>
                        <span>{REPORT_CATEGORY_MAP[rpt.category] || rpt.category}</span>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {new Date(rpt.createdAt).toLocaleString('fa-IR')}
                      </span>
                    </div>

                    {rpt.note && (
                      <div className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                        توضیح کاربر: {rpt.note}
                      </div>
                    )}

                    {Array.isArray(rpt.contextSnippet?.messages) && (
                      <div className="p-2.5 rounded-xl bg-[var(--bg-main)]/70 border border-[var(--border-color)] space-y-1 text-[11px]">
                        {rpt.contextSnippet.messages.map((m: any, idx: number) => (
                          <div key={idx}>
                            <span className="font-bold">{m.sender === 'user' ? 'مشتری: ' : 'دستیار: '}</span>
                            <span className="text-[var(--text-secondary)]">{m.text}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      <select
                        disabled={!canEditSupport}
                        aria-label={`وضعیت گزارش ${rpt.id}`}
                        value={draft.status}
                        onChange={(e) =>
                          setReportDrafts((prev) => ({
                            ...prev,
                            [rpt.id]: { ...draft, status: e.target.value },
                          }))
                        }
                        className="px-2.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                      >
                        <option value="NEW">جدید</option>
                        <option value="UNDER_REVIEW">در حال بررسی</option>
                        <option value="RESOLVED">برطرف‌شده</option>
                        <option value="DISMISSED">غیرقابل اقدام / رد</option>
                      </select>

                      <select
                        disabled={!canEditSupport}
                        aria-label={`شدت گزارش ${rpt.id}`}
                        value={draft.severity}
                        onChange={(e) =>
                          setReportDrafts((prev) => ({
                            ...prev,
                            [rpt.id]: { ...draft, severity: e.target.value },
                          }))
                        }
                        className="px-2.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                      >
                        <option value="LOW">کم</option>
                        <option value="MEDIUM">متوسط</option>
                        <option value="HIGH">بالا</option>
                        <option value="CRITICAL">بحرانی</option>
                      </select>

                      <input
                        type="text"
                        disabled={!canEditSupport}
                        aria-label={`یادداشت بررسی گزارش ${rpt.id}`}
                        value={draft.internalNotes}
                        onChange={(e) =>
                          setReportDrafts((prev) => ({
                            ...prev,
                            [rpt.id]: { ...draft, internalNotes: e.target.value },
                          }))
                        }
                        placeholder="یادداشت بررسی کارشناس..."
                        className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                      />

                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={!canEditSupport}
                          aria-label={`اقدام اصلاحی گزارش ${rpt.id}`}
                          value={draft.correctiveAction}
                          onChange={(e) =>
                            setReportDrafts((prev) => ({
                              ...prev,
                              [rpt.id]: { ...draft, correctiveAction: e.target.value },
                            }))
                          }
                          placeholder="اقدام اصلاحی دستی..."
                          className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                        />
                        <button
                          type="button"
                          disabled={!canEditSupport || busyId === `rpt_${rpt.id}`}
                          onClick={() => void handleSaveReportReview(rpt.id)}
                          className="px-3 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                        >
                          ثبت
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: AI CONFIG, KNOWLEDGE BASE & VERSIONED LEGAL DOCUMENTS */}
      {subTab === 'config_kb_legal' && (
        <div className="space-y-6 text-xs">
          {!canConfigure ? (
            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-amber-500/35 font-bold">
              دسترسی «تنظیمات پشتیبانی و اسناد حقوقی (support.configure)» برای این حساب فعال نیست.
            </div>
          ) : (
            <>
              {!canEditConfigure && <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">این بخش برای شما فقط‌خواندنی است. ذخیره پیکربندی، تغییر پایگاه دانش و انتشار سند به <code>support.configure / EDIT</code> نیاز دارد.</div>}
              {/* AI Config Card */}
              {aiConfig && (
                <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                    <div className="font-bold text-sm flex items-center gap-2">
                      <Settings className="w-4 h-4 text-[var(--accent-primary)]" />
                      <span>پیکربندی دستیار هوشمند پشتیبانی</span>
                    </div>
                    {aiCapabilities && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        بینایی تصویر:{' '}
                        <strong className="text-[var(--text-main)]">
                          {aiCapabilities.visionSupported
                            ? `متصل (${aiCapabilities.model})`
                            : aiCapabilities.visionUnavailableReason || 'غیرفعال'}
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <label className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between cursor-pointer font-bold">
                      <span>فعال بودن پاسخ‌گوی هوشمند</span>
                      <input
                        type="checkbox"
                        disabled={!canEditConfigure}
                        checked={Boolean(aiConfig.aiEnabled)}
                        onChange={(e) =>
                          setAiConfig({ ...aiConfig, aiEnabled: e.target.checked })
                        }
                        className="accent-[var(--accent-primary)]"
                      />
                    </label>
                    <label className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between cursor-pointer font-bold">
                      <span>پیشنهاد ارجاع اختیاری به گوردیه</span>
                      <input
                        type="checkbox"
                        disabled={!canEditConfigure}
                        checked={Boolean(aiConfig.escalationEnabled)}
                        onChange={(e) =>
                          setAiConfig({ ...aiConfig, escalationEnabled: e.target.checked })
                        }
                        className="accent-[var(--accent-primary)]"
                      />
                    </label>
                    <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between gap-2 font-bold">
                      <span>آستانه تلاش ناموفق</span>
                      <input
                        type="number"
                        disabled={!canEditConfigure}
                        min={1}
                        max={6}
                        aria-label={"آستانه تعداد تلاش ناموفق پیش از ارجاع خودکار"}
                        value={Number(aiConfig.escalationFailureThreshold || 2)}
                        onChange={(e) =>
                          setAiConfig({
                            ...aiConfig,
                            escalationFailureThreshold: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-center"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {[
                      ['prePurchase', 'مشاوره پیش از خرید'],
                      ['orderTracking', 'پیگیری سفارش'],
                      ['postPurchase', 'پشتیبانی پس از خرید'],
                      ['complaints', 'ثبت شکایت و مغایرت'],
                      ['sourcing', 'درخواست تامین کالا'],
                    ].map(([k, lbl]) => (
                      <label
                        key={k}
                        className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center gap-2 cursor-pointer font-bold"
                      >
                        <input
                          type="checkbox"
                          disabled={!canEditConfigure}
                        checked={Boolean(aiConfig.journeys?.[k])}
                          onChange={(e) =>
                            setAiConfig({
                              ...aiConfig,
                              journeys: {
                                ...aiConfig.journeys,
                                [k]: e.target.checked,
                              },
                            })
                          }
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold block">متن اعلان شفافیت و یادگیری هوش مصنوعی:</label>
                    <textarea
                      rows={2}
                      disabled={!canEditConfigure}
                      aria-label={"متن اعلان شفافیت و یادگیری هوش مصنوعی"}
                      value={aiConfig.learningDisclosureText || ''}
                      onChange={(e) =>
                        setAiConfig({ ...aiConfig, learningDisclosureText: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!canEditConfigure || busyId === 'save_config'}
                    onClick={() => void handleSaveAiConfig()}
                    className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>ذخیره پیکربندی پشتیبانی</span>
                  </button>
                </div>
              )}

              {/* Knowledge Base CRUD */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4">
                <div className="font-bold text-sm flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
                  <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>پایگاه دانش تاییدشده گُردیه ({toPersianDigits(kbEntries.length)})</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <input
                    type="text"
                    disabled={!canEditConfigure}
                    aria-label={"عنوان مدخل جدید پایگاه دانش"}
                    value={newKbTitle}
                    onChange={(e) => setNewKbTitle(e.target.value)}
                    placeholder="عنوان موضوع (مثلاً زمان ارسال تهران)"
                    className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                  />
                  <input
                    type="text"
                    disabled={!canEditConfigure}
                    aria-label={"کلیدواژه‌های مدخل جدید پایگاه دانش"}
                    value={newKbTags}
                    onChange={(e) => setNewKbTags(e.target.value)}
                    placeholder="کلیدواژه‌ها با ویرگول (ارسال، پست، تحویل)"
                    className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      disabled={!canEditConfigure}
                    aria-label={"پاسخ تأییدشده مدخل جدید پایگاه دانش"}
                    value={newKbContent}
                      onChange={(e) => setNewKbContent(e.target.value)}
                      placeholder="پاسخ رسمی تاییدشده..."
                      className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                    />
                    <button
                      type="button"
                      disabled={!canEditConfigure || busyId === 'save_kb'}
                      onClick={() => {
                        if (!newKbTitle.trim() || !newKbContent.trim()) return;
                        const next = [
                          ...kbEntries,
                          {
                            id: `kb_${Date.now()}`,
                            title: newKbTitle.trim(),
                            tags: newKbTags
                              .split(/[،,]/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                            content: newKbContent.trim(),
                            isActive: true,
                          },
                        ];
                        setNewKbTitle('');
                        setNewKbTags('');
                        setNewKbContent('');
                        void handleSaveKbEntries(next);
                      }}
                      className="px-3 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                    >
                      افزودن
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {kbEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="font-bold">{entry.title}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{entry.content}</div>
                      </div>
                      <button
                        type="button"
                        disabled={!canEditConfigure || busyId === 'save_kb'}
                        onClick={() =>
                          void handleSaveKbEntries(kbEntries.filter((k) => k.id !== entry.id))
                        }
                        className="text-rose-500 font-bold text-[11px] cursor-pointer shrink-0"
                      >
                        حذف
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Legal Document Versioning Editor */}
              <form
                onSubmit={handlePublishLegalDoc}
                className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                  <div className="font-bold text-sm flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>مدیریت اسناد حقوقی (نسخه‌بندی‌شده)</span>
                  </div>
                  <div className="flex gap-1.5">
                    {(['terms', 'privacy', 'cookies'] as const).map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => setActiveLegalSlug(slug)}
                        className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${
                          activeLegalSlug === slug
                            ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                            : 'bg-[var(--bg-main)] border border-[var(--border-color)]'
                        }`}
                      >
                        {slug === 'terms'
                          ? 'شرایط استفاده'
                          : slug === 'privacy'
                          ? 'حریم خصوصی'
                          : 'کوکی‌ها'}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const activeDoc = legalDocs.find((d) => d.slug === activeLegalSlug);
                  return activeDoc?.ownerReviewFlags?.length ? (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-800 dark:text-amber-300 space-y-1 text-[11px]">
                      <div className="font-bold">موارد نیازمند بررسی حقوقی یا تکمیل مالک پیش از تغییر:</div>
                      {activeDoc.ownerReviewFlags.map((fl: string, idx: number) => (
                        <div key={idx}>• {fl}</div>
                      ))}
                    </div>
                  ) : null;
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    disabled={!canEditConfigure}
                    aria-label={"عنوان سند حقوقی جدید"}
                    value={legalEditTitle}
                    onChange={(e) => setLegalEditTitle(e.target.value)}
                    placeholder="عنوان سند"
                    className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!canEditConfigure}
                    aria-label={"شماره نسخه سند حقوقی جدید"}
                    value={legalEditVersion}
                    onChange={(e) => setLegalEditVersion(e.target.value)}
                    placeholder="1.0.1"
                    className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none font-mono"
                  />
                  <input
                    type="text"
                    disabled={!canEditConfigure}
                    aria-label={"شرح تغییرات نسخه جدید سند حقوقی"}
                    value={legalEditChangeNote}
                    onChange={(e) => setLegalEditChangeNote(e.target.value)}
                    placeholder="توضیح تغییرات این نسخه..."
                    className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                  />
                </div>

                <textarea
                  rows={2}
                  disabled={!canEditConfigure}
                    aria-label={"خلاصه نسخه جدید سند حقوقی"}
                    value={legalEditSummary}
                  onChange={(e) => setLegalEditSummary(e.target.value)}
                  placeholder="خلاصه سند..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none"
                />

                <textarea
                  rows={6}
                  dir="ltr"
                  disabled={!canEditConfigure}
                    aria-label={"محتوای JSON نسخه جدید سند حقوقی"}
                    value={legalEditBodyJson}
                  onChange={(e) => setLegalEditBodyJson(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] outline-none font-mono text-[11px]"
                />

                <button
                  type="submit"
                  disabled={!canEditConfigure || busyId === 'save_legal'}
                  className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>انتشار نسخه جدید سند</span>
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 5: REAL DB-DERIVED SUPPORT ANALYTICS (NEVER FABRICATE) */}
      {subTab === 'analytics' && (
        <div className="space-y-4 text-xs">
          {!analytics ? (
            <div className="p-8 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl text-center">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--accent-primary)]" />
              <span>در حال دریافت آمار واقعی از پایگاه داده...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['کل گفتگوها', toPersianDigits(analytics.totalConversations || 0)],
                  ['کل تیکت‌ها', toPersianDigits(analytics.totalTickets || 0)],
                  ['پاسخ خودکار حل‌شده', toPersianDigits(analytics.aiResolvedCount || 0)],
                  ['ارجاع به پشتیبانی انسانی', toPersianDigits(analytics.humanEscalationsCount || 0)],
                  ['تیکت‌های باز / پیگیری', toPersianDigits(analytics.unresolvedCasesCount || 0)],
                  ['در انتظار تایید مالک', toPersianDigits(analytics.awaitingOwnerDecisionsCount || 0)],
                  ['گزارش‌های خطای چت', toPersianDigits(analytics.totalReportsCount || 0)],
                  ['درخواست‌های تامین کالا', toPersianDigits(analytics.sourcingRequestsCount || 0)],
                ].map(([title, val]) => (
                  <div
                    key={title}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1"
                  >
                    <div className="text-[11px] text-[var(--text-muted)]">{title}</div>
                    <div className="text-lg font-black tabular-nums text-[var(--text-main)]">{val}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2">
                  <div className="font-bold flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>میانگین زمان اولین پاسخ واقعی</span>
                  </div>
                  <div className="text-sm font-black text-[var(--accent-text)]">
                    {analytics.firstResponseSampleSize > 0 && analytics.avgFirstResponseMinutes !== null
                      ? `${toPersianDigits(analytics.avgFirstResponseMinutes)} دقیقه (بر اساس ${toPersianDigits(analytics.firstResponseSampleSize)} تیکت پاسخ‌داده‌شده)`
                      : 'داده واقعی کافی ثبت نشده'}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2">
                  <div className="font-bold flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>پرتکرارترین موضوعات تیکت‌ها</span>
                  </div>
                  {Array.isArray(analytics.topTicketCategories) &&
                  analytics.topTicketCategories.length > 0 ? (
                    <div className="space-y-1">
                      {analytics.topTicketCategories.map((c: any) => (
                        <div key={c.category} className="flex justify-between text-[11px]">
                          <span>{c.category}</span>
                          <span className="font-bold tabular-nums">{toPersianDigits(c.count)} مورد</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[var(--text-muted)]">داده واقعی کافی ثبت نشده</div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
      </div>
    </div>
  );
};
