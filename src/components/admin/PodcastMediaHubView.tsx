import React, { useState, useEffect, useCallback } from 'react';
import {
  Mic,
  Radio,
  Rss,
  Settings,
  Server,
  RefreshCw,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Unlock,
  Play,
  RotateCcw,
  Plus,
  Save,
  Layers,
  Download,
  FileAudio,
  Youtube,
  Video,
  Sliders,
  ShieldCheck,
  Clock,
  FileText,
  Image as ImageIcon,
  Cloud,
  Trash2,
  KeyRound,
  Send,
  ListOrdered,
  ExternalLink,
} from 'lucide-react';
import type {
  PodcastApprovalStatus,
  PodcastCategoryOverride,
  PodcastEpisode,
  PodcastExecutionMode,
  PodcastJobRecord,
  PodcastResolvedEpisodeConfig,
  PodcastSegment,
  PodcastStageKey,
  PodcastSystemSettings,
} from '../../types/podcastStudio';
import { toPersianDigits } from '../../utils/supportChatStore';

interface PodcastMediaHubViewProps {
  onNavigateTab?: (tabId: string) => void;
}

type AdminRole = string;

const ROLE_LABELS_FA: Record<string, string> = {
  SUPER_ADMIN: 'مدیر کل',
  PUBLISHER: 'ناشر / سردبیر',
  EDITOR: 'ویراستار',
  AUTHOR: 'نویسنده',
};

function formatSecondsFa(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

const APPROVAL_BADGES: Record<PodcastApprovalStatus, { label: string; cls: string }> = {
  DRAFT: { label: 'پیش‌نویس', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' },
  PENDING_REVIEW: { label: 'در انتظار بازبینی', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  APPROVED: { label: 'تأیید شده', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  REJECTED: { label: 'رد شده', cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30' },
};

const MODULE_LABELS: Array<{ key: keyof PodcastSystemSettings['modules']; title: string; desc: string }> = [
  { key: 'autoSyncDetection', title: 'تشخیص تغییر مقالات (۴ سطحه)', desc: 'تشخیص تغییرات معنادار متن مقاله بدون ایجاد حلقه بر سر ویرایش سئو و کاور' },
  { key: 'autoGenerateOnPublish', title: 'ایجاد خودکار اپیزود هنگام انتشار مقاله', desc: 'ساخت پیش‌نویس اپیزود برای مقالات جدید منتشرشده (پیش‌فرض خاموش)' },
  { key: 'aiScriptEnabled', title: 'اسکریپت هوشمند (AI)', desc: 'امکان تبدیل مقاله به متن گفتاری پادکست با مدل‌های متنی' },
  { key: 'ttsEnabled', title: 'تبدیل متن به صوت (Gemini / ElevenLabs TTS)', desc: 'تولید صوت بخش‌به‌بخش با اعمال فرهنگ تلفظ فارسی' },
  { key: 'audioPostProcessEnabled', title: 'تبدیل خودکار MP3 و نرمال‌سازی (-16 LUFS)', desc: 'اعمال افکت، موسیقی زمینه و تبدیل WAV به MP3 در صورت نصب بودن ffmpeg' },
  { key: 'subtitlesEnabled', title: 'زیرنویس تایمینگ‌دار (SRT / VTT)', desc: 'استخراج دقیق زمان‌بندی بخش‌ها بدون نیاز به Whisper روی سرور' },
  { key: 'coverGenerationEnabled', title: 'تولید و مدیریت کاور ۱۴۰۰×۱۴۰۰ استودیویی', desc: 'ساخت کاور اختصاصی برند گُردیه (WebP) و شخصی‌سازی کاور هر قسمت' },
  { key: 'externalVideoApiEnabled', title: 'اتصال ویدئوی API خارجی و وب‌هوک امضاشده', desc: 'ارسال یا ثبت لینک ویدئو از سرویس‌های خارجی (بدون رندر سنگین روی سرور)' },
  { key: 'rssFeedEnabled', title: 'خوراک استاندارد RSS 2.0', desc: 'انتشار خوراک استاندارد اپل، اسپاتیفای و پادگیرها در /api/v1/podcast/rss.xml' },
  { key: 'youtubeSyncEnabled', title: 'همگام‌سازی و آپلود یوتیوب (OAuth 2.0)', desc: 'آماده‌سازی بسته انتشار و آپلود/مدیریت حریم خصوصی ویدئوی یوتیوب' },
  { key: 'storefrontPlayerEnabled', title: 'پخش‌کننده رسمی ویترین مقالات', desc: 'نمایش بخش «پادکست رسمی گُردیه» برای اپیزودهای تأییدشده در بلاگ' },
  { key: 'orphanCleanupEnabled', title: 'آزادسازی پاکسازی فایل‌های بدون ارجاع', desc: 'در حالت خاموش، هیچ فایلی بدون بررسی دستی پاک نمی‌شود' },
];

export const PodcastMediaHubView: React.FC<PodcastMediaHubViewProps> = ({ onNavigateTab }) => {
  const [hubTab, setHubTab] = useState<'episodes' | 'studio' | 'modules' | 'ops'>('episodes');
  const [actor, setActor] = useState<{ username: string; displayName: string; role: AdminRole } | null>(null);
  const [actorPermissions, setActorPermissions] = useState<string[] | null>(null);
  const [actorPermissionDetails, setActorPermissionDetails] = useState<Record<string, { level: string; actions: string[] }> | null>(null);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [selectedEp, setSelectedEp] = useState<PodcastEpisode | null>(null);
  const [resolvedConfig, setResolvedConfig] = useState<PodcastResolvedEpisodeConfig | null>(null);
  const [settings, setSettings] = useState<PodcastSystemSettings | null>(null);
  const [providersStatus, setProvidersStatus] = useState<any>(null);
  const [jobs, setJobs] = useState<PodcastJobRecord[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [rssValidation, setRssValidation] = useState<any>(null);
  const [manualPackage, setManualPackage] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [restoreJsonText, setRestoreJsonText] = useState('');
  const [newCatKey, setNewCatKey] = useState('');
  const [youtubePrivacyInput, setYoutubePrivacyInput] = useState<'public' | 'unlisted' | 'private'>('unlisted');
  const [secretInputs, setSecretInputs] = useState({
    elevenLabsApiKey: '',
    videoApiKey: '',
    videoWebhookSecret: '',
    rssComApiKey: '',
    youtubeClientId: '',
    youtubeClientSecret: '',
    objectStorageAccessKey: '',
    objectStorageSecretKey: '',
  });

  const hasPermAction = (
    keys: string[],
    action: 'VIEW' | 'EDIT' | 'APPROVE' | 'DELETE'
  ): boolean => {
    if (!actor || !Array.isArray(actorPermissions)) return false;
    if (actor.role === 'SUPER_ADMIN') return true;
    if (actorPermissionDetails) {
      return keys.some((key) => {
        const grant = actorPermissionDetails[key];
        return Boolean(grant && grant.level !== 'NONE' &&
          Array.isArray(grant.actions) && (grant.actions.includes(action) || (action === 'VIEW' && grant.actions.includes('EDIT'))));
      });
    }
    return action === 'VIEW' && keys.some((key) => actorPermissions.includes(key));
  };
  const canViewEpisodes = hasPermAction(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW');
  const canEditEpisodes = hasPermAction(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'EDIT');
  const canProduce = hasPermAction(['podcast.produce', 'podcast.publish'], 'EDIT');
  const canPublish = hasPermAction(['podcast.publish'], 'APPROVE');
  const canViewSettings = hasPermAction(['podcast.edit', 'podcast.produce', 'podcast.publish', 'settings.system'], 'VIEW');
  const canEditSettings = hasPermAction(['settings.system'], 'EDIT');
  const canReadProviderStatus = hasPermAction(['podcast.publish', 'settings.system'], 'VIEW');
  const canReadBackupAndAudit = hasPermAction(['podcast.publish', 'settings.system'], 'VIEW');
  const canRestoreBackup = hasPermAction(['settings.system'], 'APPROVE');
  const requirePodcastPermission = (allowed: boolean, message: string): boolean => {
    if (allowed) return true;
    setFeedback({ ok: false, text: message });
    return false;
  };

  useEffect(() => {
    if (loading) return;
    const availableTabs = [
      ...(canViewEpisodes ? ['episodes', 'studio'] : []),
      ...(canViewSettings ? ['modules'] : []),
      ...(canViewEpisodes || canReadBackupAndAudit ? ['ops'] : []),
    ];
    if (availableTabs.length > 0 && !availableTabs.includes(hubTab)) {
      setHubTab(availableTabs[0] as typeof hubTab);
    }
  }, [loading, hubTab, canViewEpisodes, canViewSettings, canReadBackupAndAudit]);

  const loadAllData = useCallback(async (preserveEpisodeId?: string) => {
    setLoading(true);
    setAccessError(null);
    setActor(null);
    setActorPermissions(null);
    setActorPermissionDetails(null);
    try {
      const [meRes, epRes, setRes, provRes, jobRes, anaRes, audRes, rssRes] = await Promise.all([
        fetch('/api/v1/admin/me', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/episodes', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/settings', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/providers/status', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/jobs', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/analytics', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/audit-logs', { credentials: 'include' }),
        fetch('/api/v1/podcast/admin/rss/validate', { credentials: 'include' }),
      ]);

      const [meData, epData, setData, provData, jobData, anaData, audData, rssData] = await Promise.all([
        meRes.json().catch(() => null),
        epRes.json().catch(() => null),
        setRes.json().catch(() => null),
        provRes.json().catch(() => null),
        jobRes.json().catch(() => null),
        anaRes.json().catch(() => null),
        audRes.json().catch(() => null),
        rssRes.json().catch(() => null),
      ]);

      if (!meRes.ok || !meData?.actor || !Array.isArray(meData.permissions)) {
        setActor(null);
        setActorPermissions(null);
        setActorPermissionDetails(null);
        setEpisodes([]);
        setSelectedEp(null);
        setSettings(null);
        setProvidersStatus(null);
        setJobs([]);
        setAnalytics(null);
        setAuditLogs([]);
        setRssValidation(null);
        setAccessError(meRes.status === 401 || meRes.status === 403
          ? 'نشست یا مجوز مرکز پادکست تأیید نشد. دوباره وارد پنل شوید.'
          : 'دریافت هویت و مجوزهای مرکز پادکست ناموفق بود. اطلاعات مدیریتی نمایش داده نمی‌شود.');
        return;
      }
      setActor(meData.actor);
      setActorPermissions(meData.permissions);
      setActorPermissionDetails(meData.permissionDetails && typeof meData.permissionDetails === 'object' ? meData.permissionDetails : null);
      if (epRes.ok && Array.isArray(epData?.episodes)) {
        setEpisodes(epData.episodes);
        const targetId = preserveEpisodeId || selectedEp?.id;
        if (targetId) {
          const found = epData.episodes.find((e: PodcastEpisode) => e.id === targetId);
          if (found) setSelectedEp(found);
        } else if (epData.episodes.length > 0 && !selectedEp) {
          setSelectedEp(epData.episodes[0]);
        }
      }
      if (setRes.ok && setData?.settings) setSettings(setData.settings);
      if (provRes.ok && provData?.providers) setProvidersStatus(provData.providers);
      if (jobRes.ok && Array.isArray(jobData?.jobs)) setJobs(jobData.jobs);
      if (anaRes.ok && anaData) setAnalytics(anaData);
      if (audRes.ok && Array.isArray(audData?.logs)) setAuditLogs(audData.logs);
      if (rssRes.ok && rssData) setRssValidation(rssData);
    } catch {
      setActor(null);
      setActorPermissions(null);
      setActorPermissionDetails(null);
      setEpisodes([]);
      setSelectedEp(null);
      setSettings(null);
      setProvidersStatus(null);
      setJobs([]);
      setAnalytics(null);
      setAuditLogs([]);
      setRssValidation(null);
      setAccessError('ارتباط با سرور برقرار نشد؛ برای جلوگیری از نمایش اطلاعات کهنه، مرکز پادکست قفل شد.');
      setFeedback({ ok: false, text: 'خطا در بارگذاری اطلاعات مرکز مدیریت پادکست و رسانه.' });
    } finally {
      setLoading(false);
    }
  }, [selectedEp?.id]);

  useEffect(() => {
    void loadAllData();
  }, []);

  // Listen for YouTube OAuth popup callback messages
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const payload = event?.data;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'youtube-oauth-success') {
        setFeedback({
          ok: true,
          text: payload.message || `اتصال یوتیوب (${payload.channelTitle || ''}) با موفقیت انجام شد.`,
        });
        void loadAllData(selectedEp?.id);
      } else if (payload.type === 'youtube-oauth-error') {
        setFeedback({
          ok: false,
          text: payload.message || 'خطا در احراز هویت یوتیوب.',
        });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadAllData, selectedEp?.id]);

  const handleSyncAllArticles = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای همگام‌سازی مقالات لازم است.')) return;
    setBusyAction('sync_all');
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/episodes/sync-all', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'خطا در همگام‌سازی مقالات.' });
        return;
      }
      setFeedback({
        ok: true,
        text: `همگام‌سازی تکمیل شد: ${toPersianDigits(data.createdCount || 0)} اپیزود جدید ایجاد و ${toPersianDigits(data.evaluatedCount || 0)} اپیزود ارزیابی شد.`,
      });
      await loadAllData(selectedEp?.id);
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برای همگام‌سازی مقالات برقرار نشد.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenStudio = async (ep: PodcastEpisode) => {
    if (!canViewEpisodes) { setFeedback({ ok: false, text: 'مجوز مشاهده اپیزودهای پادکست تأیید نشد.' }); return; }
    setSelectedEp(ep);
    setManualPackage(null);
    setResolvedConfig(null);
    setHubTab('studio');
    try {
      const [pkgRes, epDetailRes] = await Promise.all([
        fetch(`/api/v1/podcast/admin/episodes/${ep.id}/package`, { credentials: 'include' }),
        fetch(`/api/v1/podcast/admin/episodes/${ep.id}`, { credentials: 'include' }),
      ]);
      const [pkgData, detailData] = await Promise.all([
        pkgRes.json().catch(() => null),
        epDetailRes.json().catch(() => null),
      ]);
      if (pkgRes.ok && pkgData?.package) setManualPackage(pkgData.package);
      if (epDetailRes.ok && detailData?.resolvedConfig) setResolvedConfig(detailData.resolvedConfig);
    } catch {
      // ignore package load failure
    }
  };

  const handlePatchEpisode = async (
    epId: string,
    patch: Record<string, any>,
    successMsg = 'تغییرات اپیزود ذخیره شد.'
  ) => {
    if (!requirePodcastPermission(canEditEpisodes, 'مجوز podcast.edit / EDIT برای تغییر اپیزود لازم است.')) return;
    setBusyAction(`patch_${epId}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${epId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'خطا در ذخیره تغییرات اپیزود.' });
        return;
      }
      setSelectedEp(data.episode);
      if (data.resolvedConfig) setResolvedConfig(data.resolvedConfig);
      setFeedback({ ok: true, text: successMsg });
      await loadAllData(epId);
    } catch {
      setFeedback({ ok: false, text: 'خطا در ارتباط با سرور هنگام ذخیره اپیزود.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadAudioFile = async (file: File, target: { type: 'episode' } | { type: 'segment'; segId: string }) => {
    if (!requirePodcastPermission(canEditEpisodes, 'مجوز podcast.edit / EDIT برای اتصال فایل صوتی به اپیزود لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction(`upload_${target.type === 'segment' ? target.segId : 'episode'}`);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const upRes = await fetch('/api/v1/admin/media/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const upData = await upRes.json();
      if (!upRes.ok || !upData.url) {
        setFeedback({ ok: false, text: upData?.error || 'خطا در آپلود فایل صوتی.' });
        return;
      }

      if (target.type === 'episode') {
        await handlePatchEpisode(
          selectedEp.id,
          {
            audioUrl: upData.url,
            audioFormat: upData.format || 'wav',
            fileSizeBytes: upData.sizeBytes || file.size,
            audioQaStatus: 'PASSED',
            audioQaSummary: 'آپلود دستی مستقیم فایل صوتی نهایی توسط اپراتور',
            approvals: {
              ...selectedEp.approvals,
              audio: { status: 'APPROVED', notes: 'فایل نهایی به‌صورت دستی بارگذاری شد.' },
            },
            auditAction: 'MANUAL_MASTER_AUDIO_UPLOADED',
            auditDetails: `فایل صوتی نهایی ${upData.url} به‌صورت دستی آپلود شد.`,
          },
          'فایل صوتی نهایی اپیزود با موفقیت بارگذاری و متصل شد.'
        );
      } else {
        const nextSegs = selectedEp.segments.map((s) =>
          s.id === target.segId
            ? {
                ...s,
                audioUrl: upData.url,
                audioBytes: upData.sizeBytes || file.size,
                provider: 'MANUAL_UPLOAD' as const,
                status: 'MANUAL' as const,
                qaStatus: 'PASSED' as const,
                qaNotes: 'آپلود دستی فایل بخش',
                updatedAt: new Date().toISOString(),
              }
            : s
        );
        await handlePatchEpisode(
          selectedEp.id,
          {
            segments: nextSegs,
            auditAction: 'MANUAL_SEGMENT_AUDIO_UPLOADED',
            auditDetails: `فایل صوتی بخش به‌صورت دستی بارگذاری شد (${upData.url}).`,
          },
          'صوت دستی بخش با موفقیت بارگذاری شد.'
        );
      }
    } catch {
      setFeedback({ ok: false, text: 'خطا در آپلود فایل صوتی.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateAiScript = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای تولید اسکریپت لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('gen_script');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/script/generate`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'تولید هوشمند اسکریپت انجام نشد.' });
        return;
      }
      setSelectedEp(data.episode);
      setFeedback({ ok: true, text: 'اسکریپت بخش‌بندی‌شده با موفقیت تولید شد.' });
      await loadAllData(selectedEp.id);
    } catch {
      setFeedback({ ok: false, text: 'خطا در درخواست تولید اسکریپت.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateSegmentTts = async (segId: string) => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای تولید صوت لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction(`tts_${segId}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/segments/${segId}/tts`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'تولید صوت بخش ناموفق بود.' });
        return;
      }
      setSelectedEp(data.episode);
      setFeedback({ ok: true, text: 'صوت بخش با اعمال فرهنگ تلفظ فارسی تولید شد.' });
      await loadAllData(selectedEp.id);
    } catch {
      setFeedback({ ok: false, text: 'خطا در تولید صوت بخش.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssembleAudio = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای سرهم‌بندی صوت لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('assemble');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/assemble`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'سرهم‌بندی فایل نهایی ناموفق بود.' });
        return;
      }
      setSelectedEp(data.episode);
      setFeedback({
        ok: true,
        text: `نسخه جدید v${toPersianDigits(data.episode.version)} با موفقیت سرهم‌بندی و زیرنویس SRT/VTT آماده شد.`,
      });
      await loadAllData(selectedEp.id);
    } catch {
      setFeedback({ ok: false, text: 'خطا در سرهم‌بندی فایل صوتی نهایی.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncOverride = async (action: 'IGNORED' | 'APPROVED_AS_IS' | 'MARK_STALE') => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای تعیین تکلیف همگام‌سازی لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction(`sync_${action}`);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/sync-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (res.ok && data.episode) {
        setSelectedEp(data.episode);
        setFeedback({ ok: true, text: 'تصمیم تحریریه برای وضعیت همگام‌سازی ثبت شد.' });
        await loadAllData(selectedEp.id);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollbackRevision = async (version: number) => {
    if (!requirePodcastPermission(canPublish, 'مجوز podcast.publish / APPROVE برای بازگردانی نسخه لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction(`rb_${version}`);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ version }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'بازگشت نسخه ناموفق بود.' });
        return;
      }
      setSelectedEp(data.episode);
      setFeedback({ ok: true, text: `اپیزود به نسخه تاریخی v${toPersianDigits(version)} بازگردانده شد.` });
      await loadAllData(selectedEp.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async (nextSettings: PodcastSystemSettings) => {
    if (!requirePodcastPermission(canEditSettings, 'مجوز settings.system / EDIT برای ذخیره تنظیمات پادکست لازم است.')) return;
    setBusyAction('save_settings');
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(nextSettings),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'خطا در ذخیره تنظیمات ماژول‌ها.' });
        return;
      }
      setSettings(data.settings);
      setFeedback({ ok: true, text: 'تنظیمات ماژولار و سرمقاله پادکست ذخیره شد.' });
      await loadAllData(selectedEp?.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleJobAction = async (jobId: string, op: 'retry' | 'cancel') => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای مدیریت صف کارها لازم است.')) return;
    setBusyAction(`job_${jobId}`);
    try {
      await fetch(`/api/v1/podcast/admin/jobs/${jobId}/${op}`, {
        method: 'POST',
        credentials: 'include',
      });
      await loadAllData(selectedEp?.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadBackup = async () => {
    if (!requirePodcastPermission(canReadBackupAndAudit, 'مشاهدهٔ بکاپ به podcast.publish یا settings.system / VIEW نیاز دارد.')) return;
    const res = await fetch('/api/v1/podcast/admin/backup', { credentials: 'include' });
    const data = await res.json();
    if (res.ok && data.backup) {
      const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gordiyeh-podcast-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleRestoreBackup = async () => {
    if (!requirePodcastPermission(canRestoreBackup, 'بازیابی بکاپ فقط با settings.system / APPROVE مجاز است.')) return;
    if (!restoreJsonText.trim()) return;
    setBusyAction('restore_backup');
    try {
      const parsed = JSON.parse(restoreJsonText);
      const res = await fetch('/api/v1/podcast/admin/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ backup: parsed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'بازیابی بکاپ ناموفق بود.' });
        return;
      }
      setRestoreJsonText('');
      setFeedback({ ok: true, text: `پشتیبان با موفقیت بازیابی شد (${toPersianDigits(data.restoredEpisodes)} اپیزود).` });
      await loadAllData();
    } catch {
      setFeedback({ ok: false, text: 'فرمت JSON فایل پشتیبان معتبر نیست.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleQueueJob = async (endpointUrl: string, label: string) => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای افزودن کار به صف لازم است.')) return;
    setBusyAction(`queue_${label}`);
    setFeedback(null);
    try {
      const sep = endpointUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${endpointUrl}${sep}async=true`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || `ارسال ${label} به صف ناموفق بود.` });
        return;
      }
      setFeedback({ ok: true, text: `کار «${label}» با موفقیت در صف غیرهم‌زمان ثبت شد (شناسه: ${data.job?.id || ''}).` });
      await loadAllData(selectedEp?.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleProcessNextJob = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای اجرای کار صف لازم است.')) return;
    setBusyAction('process_next_job');
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/jobs/process-next', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'اجرای کار بعدی صف ناموفق بود.' });
        return;
      }
      setFeedback({
        ok: true,
        text: data.processed
          ? `کار ${data.processed.jobType} پردازش شد (وضعیت: ${data.processed.status}).`
          : 'در حال حاضر هیچ کار در انتظاری در صف وجود ندارد.',
      });
      await loadAllData(selectedEp?.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateCover = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای ساخت کاور لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('gen_cover');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/cover/generate`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'ساخت کاور استودیویی انجام نشد.' });
        return;
      }
      setSelectedEp(data.episode);
      setFeedback({ ok: true, text: 'کاور استودیویی ۱۴۰۰×۱۴۰۰ گُردیه با موفقیت ساخته و متصل شد.' });
      await loadAllData(selectedEp.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDispatchVideoApi = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای ارسال ویدئو لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('video_dispatch');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/video/dispatch`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'ارسال درخواست به API خارجی ویدئو ناموفق بود.' });
        return;
      }
      if (data.episode) setSelectedEp(data.episode);
      setFeedback({ ok: true, text: 'درخواست رندر ویدئو به سرویس خارجی ارسال شد.' });
      await loadAllData(selectedEp.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePollVideoApi = async () => {
    if (!requirePodcastPermission(canProduce, 'مجوز podcast.produce / EDIT برای استعلام ویدئو لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('video_poll');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/video/poll`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'استعلام وضعیت ویدئو ناموفق بود.' });
        return;
      }
      if (data.episode) setSelectedEp(data.episode);
      setFeedback({ ok: true, text: `وضعیت ویدئو به‌روزرسانی شد: ${data.status}` });
      await loadAllData(selectedEp.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishRssCom = async () => {
    if (!requirePodcastPermission(canPublish, 'مجوز podcast.publish / APPROVE برای انتشار RSS.com لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('publish_rss_com');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/publish/rss-com`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'انتشار در RSS.com API ناموفق بود.' });
        return;
      }
      if (data.episode) setSelectedEp(data.episode);
      setFeedback({ ok: true, text: 'اپیزود با موفقیت از طریق REST API در RSS.com منتشر شد.' });
      await loadAllData(selectedEp.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishYouTube = async () => {
    if (!requirePodcastPermission(canPublish, 'مجوز podcast.publish / APPROVE برای انتشار YouTube لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('publish_youtube');
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/publish/youtube`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ privacyStatus: youtubePrivacyInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'آپلود ویدئو به یوتیوب ناموفق بود.' });
        return;
      }
      if (data.episode) setSelectedEp(data.episode);
      setFeedback({ ok: true, text: `ویدئو با موفقیت روی یوتیوب بارگذاری شد (${data.uploaded?.videoUrl || ''}).` });
      await loadAllData(selectedEp.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateYouTubePrivacy = async () => {
    if (!requirePodcastPermission(canPublish, 'مجوز podcast.publish / APPROVE برای تغییر حریم خصوصی YouTube لازم است.')) return;
    if (!selectedEp) return;
    setBusyAction('yt_privacy');
    try {
      const res = await fetch(`/api/v1/podcast/admin/episodes/${selectedEp.id}/youtube/privacy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ privacyStatus: youtubePrivacyInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'تغییر حریم خصوصی یوتیوب ناموفق بود.' });
        return;
      }
      setFeedback({ ok: true, text: `وضعیت نمایش ویدئوی یوتیوب به ${youtubePrivacyInput} تغییر یافت.` });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProviderCredentials = async (settingsPatch?: Partial<PodcastSystemSettings>) => {
    if (!requirePodcastPermission(canEditSettings, 'مجوز settings.system / EDIT برای ذخیره کلیدها و اعتبارنامه‌ها لازم است.')) return;
    setBusyAction('save_secrets');
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/providers/credentials', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...secretInputs,
          ...(settingsPatch ? { settingsPatch } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'خطا در ذخیره کلیدهای رمزنگاری‌شده.' });
        return;
      }
      if (data.providers) setProvidersStatus(data.providers);
      if (data.settings) setSettings(data.settings);
      setSecretInputs({
        elevenLabsApiKey: '',
        videoApiKey: '',
        videoWebhookSecret: '',
        rssComApiKey: '',
        youtubeClientId: '',
        youtubeClientSecret: '',
        objectStorageAccessKey: '',
        objectStorageSecretKey: '',
      });
      setFeedback({ ok: true, text: 'کلیدهای امنیتی در گاوصندوق AES-256-GCM ذخیره و ماسک شدند.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestProvider = async (provider: string, label: string) => {
    if (!requirePodcastPermission(canEditSettings, 'مجوز settings.system / EDIT برای تست اتصال سرویس‌ها لازم است.')) return;
    setBusyAction(`test_${provider}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/podcast/admin/providers/${provider}/test`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      setFeedback({
        ok: Boolean(res.ok && data?.ok),
        text: data?.message || data?.error || `نتیجه تست ${label}`,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectYouTubeOAuth = async () => {
    if (!requirePodcastPermission(canReadProviderStatus, 'مشاهده و آغاز OAuth به podcast.publish یا settings.system / VIEW نیاز دارد.')) return;
    setBusyAction('yt_oauth');
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/podcast/admin/oauth/youtube/url', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setFeedback({ ok: false, text: data?.error || 'ابتدا Client ID و Client Secret یوتیوب را ذخیره کنید.' });
        return;
      }
      const popup = window.open(data.url, 'gordiyeh-youtube-oauth', 'width=540,height=680');
      if (!popup) {
        setFeedback({ ok: false, text: 'مرورگر پنجره بازشو (Popup) را مسدود کرده است.' });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectYouTube = async () => {
    if (!requirePodcastPermission(canEditSettings, 'مجوز settings.system / EDIT برای قطع اتصال YouTube لازم است.')) return;
    setBusyAction('yt_disconnect');
    try {
      const res = await fetch('/api/v1/podcast/admin/providers/youtube/disconnect', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.providers) setProvidersStatus(data.providers);
      setFeedback({ ok: true, text: 'اتصال کانال یوتیوب با موفقیت قطع شد.' });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="min-h-[40vh] flex items-center justify-center gap-3 text-sm text-[var(--text-muted)]" dir="rtl">
        <RefreshCw className="w-5 h-5 animate-spin" />
        در حال تأیید نشست و مجوزهای مرکز پادکست…
      </div>
    );
  }
  if (!actor || !Array.isArray(actorPermissions)) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center p-4 text-right" dir="rtl">
        <section className="w-full max-w-xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-black text-[var(--text-main)]">دسترسی مرکز پادکست تأیید نشد</h2>
          <p role="alert" className="text-xs leading-6 text-[var(--text-muted)]">{accessError || 'تا دریافت هویت معتبر از سرور، داده‌ها و عملیات این بخش نمایش داده نمی‌شوند.'}</p>
          <button type="button" onClick={() => void loadAllData()} className="min-h-10 rounded-xl px-4 py-2 bg-[var(--accent-primary)] text-white font-bold text-xs inline-flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> تلاش مجدد
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 text-right font-sans text-[var(--text-main)]" dir="rtl">
      {/* Top Studio Header */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--badge-bg)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-primary)]">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-[var(--text-main)]">
              مرکز مدیریت پادکست و رسانه گُردیه (دستی اول + اتوماسیون اختیاری)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              گردش‌کار کامل تولید، آپلود دستی یا هوشمند، تایید ۴ مرحله‌ای تحریریه، خوراک RSS 2.0 و انتشار بدون نیاز اجباری به کلید AI
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actor && (
            <span className="px-3 py-1.5 rounded-xl bg-[var(--badge-bg)] border border-[var(--border-color)] text-[11px] font-bold">
              اپراتور: {actor.displayName} ({ROLE_LABELS_FA[actor.role] || actor.role})
            </span>
          )}
          {onNavigateTab && actor && hasPermAction(['finances.governance'], 'VIEW') && (
            <button
              type="button"
              onClick={() => onNavigateTab('finances')}
              className="px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-bold cursor-pointer hover:border-[var(--border-active)]"
            >
              حاکمیت مالی و بودجه
            </button>
          )}
          <button
            type="button"
            disabled={!canProduce || busyAction === 'sync_all'}
            onClick={() => void handleSyncAllArticles()}
            className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'sync_all' ? 'animate-spin' : ''}`} />
            <span>همگام‌سازی با مقالات وبلاگ</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-color)] pb-3">
        {[
          { id: 'episodes', label: 'داشبورد و اپیزودها', icon: Layers, allowed: canViewEpisodes },
          { id: 'studio', label: 'استودیوی اپیزود و انتشار', icon: Mic, allowed: canViewEpisodes },
          { id: 'modules', label: 'ماژول‌ها، سرمقاله و RSS', icon: Rss, allowed: canViewSettings },
          { id: 'ops', label: 'صف کارها، ممیزی و سرور', icon: Server, allowed: canViewEpisodes || canReadBackupAndAudit },
        ].filter((tab) => tab.allowed).map((tab) => {
          const Icon = tab.icon;
          const active = hubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setHubTab(tab.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-active)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: EPISODES DASHBOARD */}
      {/* =================================================================== */}
      {hubTab === 'episodes' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">کل اپیزودها</div>
              <div className="text-xl font-black mt-1 tabular-nums">{toPersianDigits(episodes.length)}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">تایید و منتشرشده</div>
              <div className="text-xl font-black mt-1 tabular-nums text-emerald-600 dark:text-emerald-400">
                {toPersianDigits(analytics?.summary?.publishedEpisodes || 0)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">هشدار تغییر مقاله (Stale)</div>
              <div className="text-xl font-black mt-1 tabular-nums text-amber-600 dark:text-amber-400">
                {toPersianDigits(analytics?.summary?.outdatedEpisodes || 0)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">وضعیت بودجه / API</div>
              <div className="text-sm font-black mt-1.5">
                {settings?.budget?.autoSuspended ? (
                  <span className="text-rose-500">تعلیق خودکار بودجه</span>
                ) : (
                  <span className="text-emerald-600 dark:text-emerald-400">آماده (دستی + اختیاری)</span>
                )}
              </div>
            </div>
          </div>

          {episodes.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-center space-y-3">
              <Radio className="w-9 h-9 mx-auto text-[var(--accent-primary)] opacity-80" />
              <div className="text-sm font-bold">هنوز هیچ اپیزودی در استودیو ایجاد نشده است</div>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                روی دکمه «همگام‌سازی با مقالات وبلاگ» کلیک کنید تا مقالات سایت به عنوان اپیزود قابل ویرایش وارد شوند، یا بدون نیاز به API فایل صوتی هر مقاله را دستی بارگذاری کنید.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {episodes.map((ep) => {
                const pubBadge = APPROVAL_BADGES[ep.approvals?.publish?.status || 'DRAFT'];
                const hasSyncAlert = ep.syncEvaluation && ep.syncEvaluation.level >= 2 && ep.syncEvaluation.overriddenAction !== 'IGNORED';
                return (
                  <div
                    key={ep.id}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-colors flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[var(--badge-bg)] border border-[var(--border-color)] text-[11px] font-bold tabular-nums">
                          قسمت {toPersianDigits(ep.episodeNumber)} · v{toPersianDigits(ep.version)}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${pubBadge.cls}`}>
                          انتشار: {pubBadge.label}
                        </span>
                        {ep.scriptLocked && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold flex items-center gap-1">
                            <Lock className="w-3 h-3" /> متن قفل‌شده
                          </span>
                        )}
                        {hasSyncAlert && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            تغییر مقاله (سطح {toPersianDigits(ep.syncEvaluation!.level)})
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-black truncate">{ep.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-3 tabular-nums">
                        <span>اسلاگ: {ep.articleSlug}</span>
                        <span>مدت: {ep.durationSeconds > 0 ? formatSecondsFa(ep.durationSeconds) : 'ثبت‌نشده'}</span>
                        <span>بخش‌ها: {toPersianDigits(ep.segments.length)}</span>
                        <span>فایل صوتی: {ep.audioUrl ? 'موجود' : 'ندارد'}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleOpenStudio(ep)}
                      className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold cursor-pointer shrink-0"
                    >
                      ورود به استودیوی اپیزود
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: EPISODE STUDIO */}
      {/* =================================================================== */}
      {hubTab === 'studio' && (
        !selectedEp ? (
          <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)]">
            ابتدا از تب «داشبورد و اپیزودها» یک اپیزود را انتخاب کنید.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Episode Selector & Top Controls */}
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-[var(--text-muted)]">اپیزود فعال:</span>
                <select
                  value={selectedEp.id}
                  onChange={(e) => {
                    const found = episodes.find((x) => x.id === e.target.value);
                    if (found) void handleOpenStudio(found);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-bold"
                >
                  {episodes.map((ep) => (
                    <option key={ep.id} value={ep.id}>
                      قسمت {ep.episodeNumber}: {ep.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canEditEpisodes || Boolean(busyAction)}
                  onClick={() =>
                    void handlePatchEpisode(
                      selectedEp.id,
                      { scriptLocked: !selectedEp.scriptLocked },
                      selectedEp.scriptLocked ? 'قفل متن باز شد.' : 'متن این اپیزود قفل شد و در همگام‌سازی بازنویسی نمی‌شود.'
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                    selectedEp.scriptLocked
                      ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                      : 'bg-[var(--bg-main)] border-[var(--border-color)]'
                  }`}
                >
                  {selectedEp.scriptLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{selectedEp.scriptLocked ? 'متن قفل است' : 'قفل کردن متن'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void handlePatchEpisode(selectedEp.id, {
                      title: selectedEp.title,
                      articleCategory: selectedEp.articleCategory,
                      episodeNumber: selectedEp.episodeNumber,
                      seasonNumber: selectedEp.seasonNumber,
                      description: selectedEp.description,
                      showNotes: selectedEp.showNotes,
                      inheritGlobal: selectedEp.inheritGlobal,
                      useCategoryOverrides: selectedEp.useCategoryOverrides,
                      customOverrides: selectedEp.customOverrides,
                      coverImageUrl: selectedEp.coverImageUrl,
                      segments: selectedEp.segments,
                      stageModes: selectedEp.stageModes,
                      videoAsset: selectedEp.videoAsset,
                      publications: selectedEp.publications,
                      approvals: selectedEp.approvals,
                      scheduledPublishAt: selectedEp.scheduledPublishAt,
                    })
                  }
                  disabled={!canEditEpisodes || Boolean(busyAction)}
                  className="px-4 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>ذخیره کل اپیزود</span>
                </button>
              </div>
            </div>

            {/* Sync Diff Evaluation Alert */}
            {selectedEp.syncEvaluation && selectedEp.syncEvaluation.level > 0 && (
              <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 space-y-2 text-xs">
                <div className="font-black text-amber-800 dark:text-amber-200">
                  گزارش تغییر مقاله مرجع (سطح {toPersianDigits(selectedEp.syncEvaluation.level)} · {selectedEp.syncEvaluation.recommendedAction})
                </div>
                <p className="text-amber-800 dark:text-amber-100 leading-relaxed">
                  {selectedEp.syncEvaluation.reason}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!canProduce || Boolean(busyAction)}
                    onClick={() => void handleSyncOverride('APPROVED_AS_IS')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    تأیید نسخه صوتی فعلی بدون بازتولید
                  </button>
                  <button
                    type="button"
                    disabled={!canProduce || Boolean(busyAction)}
                    onClick={() => void handleSyncOverride('IGNORED')}
                    className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold cursor-pointer"
                  >
                    نادیده گرفتن تغییر
                  </button>
                  <button
                    type="button"
                    disabled={!canProduce || Boolean(busyAction)}
                    onClick={() => void handleSyncOverride('MARK_STALE')}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer"
                  >
                    علامت‌گذاری همه بخش‌ها جهت بازبینی
                  </button>
                </div>
              </div>
            )}

            {/* Metadata + Per-Stage Execution Mode Matrix */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3 text-xs">
                <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
                  ۱. مشخصات استاندارد اپیزود و RSS
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-[var(--text-muted)] block">عنوان اپیزود</span>
                    <input
                      type="text"
                      value={selectedEp.title}
                      onChange={(e) => setSelectedEp({ ...selectedEp, title: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-muted)] block">فصل (Season)</span>
                    <input
                      type="number"
                      min={1}
                      value={selectedEp.seasonNumber}
                      onChange={(e) => setSelectedEp({ ...selectedEp, seasonNumber: Number(e.target.value) || 1 })}
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-muted)] block">شماره قسمت</span>
                    <input
                      type="number"
                      min={1}
                      value={selectedEp.episodeNumber}
                      onChange={(e) => setSelectedEp({ ...selectedEp, episodeNumber: Number(e.target.value) || 1 })}
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                </div>
                <label className="space-y-1 block">
                  <span className="text-[var(--text-muted)] block">توضیحات اپیزود (Show Notes / RSS Description)</span>
                  <textarea
                    rows={2}
                    value={selectedEp.description}
                    onChange={(e) => setSelectedEp({ ...selectedEp, description: e.target.value })}
                    className="w-full p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
                  />
                </label>
              </div>

              <div className="lg:col-span-5 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3 text-xs">
                <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
                  ۲. حالت اجرای مراحل (دستی / API / ترکیبی)
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { key: 'script', label: 'نگارش متن (Script)' },
                      { key: 'audio', label: 'تولید/آپلود صدا' },
                      { key: 'subtitles', label: 'زیرنویس (SRT/VTT)' },
                      { key: 'cover', label: 'کاور اپیزود' },
                      { key: 'video', label: 'ویدئو (دستی/API خارجی)' },
                      { key: 'publish', label: 'انتشار نهایی' },
                    ] as Array<{ key: PodcastStageKey; label: string }>
                  ).map((st) => (
                    <label key={st.key} className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">{st.label}</span>
                      <select
                        value={selectedEp.stageModes[st.key]}
                        onChange={(e) =>
                          setSelectedEp({
                            ...selectedEp,
                            stageModes: {
                              ...selectedEp.stageModes,
                              [st.key]: e.target.value as PodcastExecutionMode,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-bold"
                      >
                        <option value="MANUAL">دستی کامل (MANUAL)</option>
                        <option value="HYBRID">ترکیبی (HYBRID)</option>
                        <option value="API">خودکار API</option>
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* 3-Level Configuration Inheritance + Sharp Studio Cover */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
              <div className="lg:col-span-8 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
                  <h3 className="text-sm font-bold">ارث‌بری سه‌سطحی تنظیمات (عمومی ← دسته‌بندی ← اختصاصی اپیزود)</h3>
                  {resolvedConfig && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--badge-bg)] border border-[var(--border-color)] text-[10px] font-bold">
                      موتور مؤثر: {resolvedConfig.ttsProvider} ({resolvedConfig.sources.ttsProvider})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-5">
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={selectedEp.useCategoryOverrides !== false}
                      onChange={(e) => setSelectedEp({ ...selectedEp, useCategoryOverrides: e.target.checked })}
                      className="w-4 h-4 accent-[var(--accent-primary)]"
                    />
                    <span>اعمال تنظیمات دسته‌بندی ({selectedEp.articleCategory || 'عمومی'})</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={selectedEp.inheritGlobal}
                      onChange={(e) => setSelectedEp({ ...selectedEp, inheritGlobal: e.target.checked })}
                      className="w-4 h-4 accent-[var(--accent-primary)]"
                    />
                    <span>ارث‌بری از تنظیمات سراسری</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">دسته‌بندی مقاله (برای Override)</span>
                    <input
                      type="text"
                      value={selectedEp.articleCategory || ''}
                      onChange={(e) => setSelectedEp({ ...selectedEp, articleCategory: e.target.value })}
                      placeholder="مثلاً: راهنمای خرید"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">سرویس صدای اختصاصی اپیزود</span>
                    <select
                      value={selectedEp.customOverrides?.ttsProvider || ''}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          customOverrides: {
                            ...selectedEp.customOverrides,
                            ttsProvider: (e.target.value || undefined) as any,
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                    >
                      <option value="">ارث‌بری از دسته / سراسری</option>
                      <option value="GEMINI_TTS">Gemini TTS</option>
                      <option value="ELEVENLABS">ElevenLabs API</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">صدای گوینده اختصاصی</span>
                    <input
                      type="text"
                      value={selectedEp.customOverrides?.defaultVoice || ''}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          customOverrides: {
                            ...selectedEp.customOverrides,
                            defaultVoice: e.target.value || undefined,
                          },
                        })
                      }
                      dir="ltr"
                      placeholder="Aoede / Kore / VoiceID"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                </div>
              </div>

              {/* Sharp 1400x1400 Branded Cover Artwork */}
              <div className="lg:col-span-4 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] overflow-hidden shrink-0 flex items-center justify-center">
                  {selectedEp.coverImageUrl ? (
                    <img src={selectedEp.coverImageUrl} alt={selectedEp.title} className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="w-7 h-7 text-[var(--text-muted)] opacity-50" />
                  )}
                </div>
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="font-bold">کاور رسمی اپیزود (۱۴۰۰×۱۴۰۰ WebP)</div>
                  <button
                    type="button"
                    disabled={!canProduce || busyAction === 'gen_cover'}
                    onClick={() => void handleGenerateCover()}
                    className="w-full px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{busyAction === 'gen_cover' ? 'در حال ساخت...' : 'ساخت کاور استودیویی ۱۴۰۰×۱۴۰۰'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Master Audio Upload + Playback */}
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2">
                  <FileAudio className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h3 className="text-sm font-bold">۳. فایل صوتی مستر اپیزود (آپلود دستی مستقیم یا سرهم‌بندی بخش‌ها)</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 rounded-xl border border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>آپلود مستقیم فایل صوتی نهایی (WAV/MP3)</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadAudioFile(f, { type: 'episode' });
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!canProduce || busyAction === 'assemble'}
                    onClick={() => void handleAssembleAudio()}
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{busyAction === 'assemble' ? 'در حال سرهم‌بندی...' : 'سرهم‌بندی بخش‌ها + تولید زیرنویس'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canProduce || Boolean(busyAction)}
                    onClick={() => void handleQueueJob(`/api/v1/podcast/admin/episodes/${selectedEp.id}/assemble`, 'سرهم‌بندی صوتی')}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>ارسال به صف</span>
                  </button>
                </div>
              </div>

              {selectedEp.audioUrl ? (
                <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                  <audio controls src={selectedEp.audioUrl} className="w-full h-9" />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <span>آدرس: <span className="font-mono" dir="ltr">{selectedEp.audioUrl}</span></span>
                    <span>فرمت: {(selectedEp.audioFormat || 'wav').toUpperCase()} · مدت: {formatSecondsFa(selectedEp.durationSeconds)} · کیفیت QA: {selectedEp.audioQaSummary || selectedEp.audioQaStatus}</span>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-dashed border-[var(--border-color)] text-center text-[var(--text-muted)]">
                  هنوز فایل صوتی مستر برای این اپیزود ثبت نشده است. می‌توانید مستقیماً فایل صوتی آماده را آپلود کنید یا بخش‌های زیر را تولید و سرهم‌بندی نمایید.
                </div>
              )}
            </div>

            {/* Segmented Script & Audio Editor */}
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[var(--border-color)]">
                <h3 className="text-sm font-bold">
                  ۴. سناریو و فایل‌های بخش‌بندی‌شده ({toPersianDigits(selectedEp.segments.length)} بخش)
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedEp.stageModes.script !== 'MANUAL' && !selectedEp.scriptLocked && (
                    <>
                      <button
                        type="button"
                        disabled={busyAction === 'gen_script'}
                        onClick={() => void handleGenerateAiScript()}
                        className="px-3.5 py-1.5 rounded-xl border border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{busyAction === 'gen_script' ? 'در حال نگارش...' : 'پیشنهاد اسکریپت هوشمند (AI)'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleQueueJob(`/api/v1/podcast/admin/episodes/${selectedEp.id}/script/generate`, 'تولید اسکریپت')}
                        className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold cursor-pointer"
                      >
                        صف غیرهم‌زمان
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const newSeg: PodcastSegment = {
                        id: `seg_manual_${Date.now()}`,
                        order: selectedEp.segments.length,
                        heading: `بخش ${toPersianDigits(selectedEp.segments.length + 1)}`,
                        sectionKey: `manual_${Date.now()}`,
                        sectionHash: String(Date.now()),
                        scriptText: '',
                        estimatedSeconds: 30,
                        actualSeconds: 0,
                        status: 'PENDING',
                        qaStatus: 'UNCHECKED',
                        updatedAt: new Date().toISOString(),
                      };
                      setSelectedEp({ ...selectedEp, segments: [...selectedEp.segments, newSeg] });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>افزودن بخش</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {selectedEp.segments.map((seg, idx) => (
                  <div
                    key={seg.id}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      seg.status === 'STALE'
                        ? 'bg-amber-500/5 border-amber-500/40'
                        : 'bg-[var(--bg-main)] border-[var(--border-color)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={seg.heading}
                        onChange={(e) => {
                          const next = selectedEp.segments.map((s) =>
                            s.id === seg.id ? { ...s, heading: e.target.value } : s
                          );
                          setSelectedEp({ ...selectedEp, segments: next });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold text-xs min-w-[220px]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[10px] font-mono">
                          {seg.status} · {seg.actualSeconds ? formatSecondsFa(seg.actualSeconds) : `~${formatSecondsFa(seg.estimatedSeconds)}`}
                        </span>

                        <label className="px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>آپلود صوت دستی</span>
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleUploadAudioFile(f, { type: 'segment', segId: seg.id });
                            }}
                          />
                        </label>

                        {selectedEp.stageModes.audio !== 'MANUAL' && (
                          <>
                            <button
                              type="button"
                              disabled={!canProduce || busyAction === `tts_${seg.id}`}
                              onClick={() => void handleGenerateSegmentTts(seg.id)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              <span>{busyAction === `tts_${seg.id}` ? 'در حال ساخت...' : 'تولید TTS بخش'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={!canProduce || Boolean(busyAction)}
                              onClick={() =>
                                void handleQueueJob(
                                  `/api/v1/podcast/admin/episodes/${selectedEp.id}/segments/${seg.id}/tts`,
                                  `TTS ${seg.heading}`
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-[10px] font-bold cursor-pointer"
                            >
                              صف
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={seg.scriptText}
                      onChange={(e) => {
                        const next = selectedEp.segments.map((s) =>
                          s.id === seg.id ? { ...s, scriptText: e.target.value } : s
                        );
                        setSelectedEp({ ...selectedEp, segments: next });
                      }}
                      placeholder={`متن بخش ${idx + 1}...`}
                      className="w-full p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs leading-relaxed"
                    />

                    {seg.audioUrl && (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <audio controls src={seg.audioUrl} className="h-8 flex-1 min-w-[200px]" />
                        {seg.qaNotes && <span className="text-[11px] text-[var(--text-muted)]">{seg.qaNotes}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 4-Stage Approvals, Video (External Only), Publishing & Rollback */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
              {/* Approvals & Website/RSS Publish */}
              <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
                <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>۵. دروازه تأیید ۴ مرحله‌ای تحریریه و زمان‌بندی انتشار</span>
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { k: 'script', label: 'تأیید متن (نویسنده/ویراستار)' },
                      { k: 'audio', label: 'تأیید صدا و کیفیت QA' },
                      { k: 'video', label: 'تأیید ویدئو (اختیاری)' },
                      { k: 'publish', label: 'تأیید نهایی ناشر روی سایت' },
                    ] as const
                  ).map((item) => {
                    const canApproveProd = hasPermAction(['podcast.produce', 'podcast.publish'], 'APPROVE');
                    const canPublishFinal = hasPermAction(['podcast.publish'], 'APPROVE');
                    const lockPublish = item.k === 'publish' && !canPublishFinal;
                    return (
                      <label key={item.k} className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)] block">{item.label}</span>
                        <select
                          disabled={lockPublish}
                          value={selectedEp.approvals[item.k].status}
                          onChange={(e) =>
                            setSelectedEp({
                              ...selectedEp,
                              approvals: {
                                ...selectedEp.approvals,
                                [item.k]: {
                                  ...selectedEp.approvals[item.k],
                                  status: e.target.value as PodcastApprovalStatus,
                                },
                              },
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold text-xs disabled:opacity-60"
                        >
                          <option value="DRAFT">پیش‌نویس (DRAFT)</option>
                          <option value="PENDING_REVIEW">در انتظار بازبینی</option>
                          <option value="APPROVED" disabled={!canApproveProd}>تأیید شده (APPROVED)</option>
                          <option value="REJECTED" disabled={!canApproveProd}>رد شده / نیازمند اصلاح</option>
                        </select>
                      </label>
                    );
                  })}
                </div>

                {actor && actor.role !== 'SUPER_ADMIN' && !(actorPermissionDetails?.['podcast.publish']?.actions?.includes('APPROVE')) && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
                    مطابق ماتریس RBAC، تنها حساب‌های دارای مجوز «تایید و انتشار پادکست (podcast.publish / APPROVE)» می‌توانند انتشار نهایی روی سایت را فعال کنند.
                  </div>
                )}

                <div className="pt-2 border-t border-[var(--border-color)] space-y-2.5">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="font-bold">انتشار در ویترین مقاله وب‌سایت</span>
                    <input
                      type="checkbox"
                      disabled={Boolean(
                        actor &&
                          actor.role !== 'SUPER_ADMIN' &&
                          !(actorPermissionDetails?.['podcast.publish']?.actions?.includes('APPROVE'))
                      )}
                      checked={selectedEp.publications.website.status === 'PUBLISHED'}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          publications: {
                            ...selectedEp.publications,
                            website: {
                              ...selectedEp.publications.website,
                              enabled: true,
                              status: e.target.checked ? 'PUBLISHED' : 'DRAFT',
                            },
                          },
                        })
                      }
                      className="w-4 h-4 accent-[var(--accent-primary)] disabled:opacity-50"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="font-bold">قرارگیری در فید استاندارد RSS 2.0</span>
                    <input
                      type="checkbox"
                      checked={selectedEp.publications.rssFeed.included}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          publications: {
                            ...selectedEp.publications,
                            rssFeed: {
                              ...selectedEp.publications.rssFeed,
                              included: e.target.checked,
                            },
                          },
                        })
                      }
                      className="w-4 h-4 accent-[var(--accent-primary)]"
                    />
                  </label>

                  <label className="space-y-1 block">
                    <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> زمان‌بندی انتشار خودکار (اختیاری)
                    </span>
                    <input
                      type="datetime-local"
                      value={selectedEp.scheduledPublishAt ? selectedEp.scheduledPublishAt.slice(0, 16) : ''}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          scheduledPublishAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                        })
                      }
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                </div>

                {/* Revisions & Rollback */}
                <div className="pt-2 border-t border-[var(--border-color)] space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>تاریخچه نسخه‌ها و بازگشت سریع ({toPersianDigits(selectedEp.revisions.length)})</span>
                  </div>
                  {selectedEp.revisions.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      با هر بار سرهم‌بندی نسخه جدید، نسخه قبلی بدون حذف شدن فایل‌ها اینجا بایگانی می‌شود.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {selectedEp.revisions.map((rev) => (
                        <div
                          key={rev.version}
                          className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-bold">نسخه v{toPersianDigits(rev.version)}</span>
                            <span className="text-[10px] text-[var(--text-muted)] mr-2">{rev.reason}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRollbackRevision(rev.version)}
                            className="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold cursor-pointer hover:border-[var(--border-active)]"
                          >
                            بازگشت به این نسخه
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Video (External/Manual Only) & Manual Publishing Package */}
              <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
                <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)] flex items-center gap-2">
                  <Video className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>۶. ویدئو (API خارجی / لینک دستی) و ثبت انتشار RSS.com و YouTube</span>
                </h3>

                <div className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                  به‌دلیل محدودیت منابع سرور لیارا، رندر ویدئوی 1080p به‌صورت محلی غیرفعال است و ویدئو فقط از طریق لینک/آپلود دستی یا API خارجی ثبت می‌شود.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">لینک ویدئو یوتیوب / خارجی</span>
                    <input
                      type="url"
                      value={selectedEp.videoAsset.externalUrl || ''}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          videoAsset: {
                            ...selectedEp.videoAsset,
                            mode: e.target.value ? 'EXTERNAL_URL' : 'NONE',
                            status: e.target.value ? 'READY' : 'NOT_STARTED',
                            externalUrl: e.target.value,
                          },
                        })
                      }
                      dir="ltr"
                      placeholder="https://youtube.com/watch?v=..."
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">لینک ثبت‌شده در RSS.com</span>
                    <input
                      type="url"
                      value={selectedEp.publications.rssCom.externalUrl || ''}
                      onChange={(e) =>
                        setSelectedEp({
                          ...selectedEp,
                          publications: {
                            ...selectedEp.publications,
                            rssCom: {
                              ...selectedEp.publications.rssCom,
                              status: e.target.value ? 'MANUAL_RECORDED' : 'NOT_PUBLISHED',
                              externalUrl: e.target.value,
                              recordedAt: e.target.value ? new Date().toISOString() : undefined,
                            },
                          },
                        })
                      }
                      dir="ltr"
                      placeholder="https://rss.com/podcasts/..."
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canProduce || busyAction === 'video_dispatch'}
                    onClick={() => void handleDispatchVideoApi()}
                    className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-active)]"
                  >
                    <Send className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>ارسال به Video API خارجی</span>
                  </button>
                  {selectedEp.videoAsset.pollUrl && (
                    <button
                      type="button"
                      disabled={!canProduce || busyAction === 'video_poll'}
                      onClick={() => void handlePollVideoApi()}
                      className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold cursor-pointer"
                    >
                      استعلام وضعیت ویدئو
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canPublish || busyAction === 'publish_rss_com'}
                    onClick={() => void handlePublishRssCom()}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold cursor-pointer"
                  >
                    انتشار خودکار در RSS.com API
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                  <div className="font-bold flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <Youtube className="w-4 h-4 text-rose-500" />
                      <span>انتشار و سیاست بازبینی یوتیوب</span>
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      وضعیت کانال: {providersStatus?.youtube?.connected ? providersStatus.youtube.channelTitle || 'متصل' : 'متصل‌نشده'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={youtubePrivacyInput}
                      onChange={(e) => setYoutubePrivacyInput(e.target.value as any)}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                    >
                      <option value="unlisted">Unlisted (غیرفهرست)</option>
                      <option value="public">Public (عمومی)</option>
                      <option value="private">Private (خصوصی)</option>
                    </select>
                    <button
                      type="button"
                      disabled={!canPublish || busyAction === 'publish_youtube'}
                      onClick={() => void handlePublishYouTube()}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      آپلود ویدئو به YouTube OAuth
                    </button>
                    {selectedEp.publications.youtube.videoId && (
                      <button
                        type="button"
                        disabled={!canPublish || busyAction === 'yt_privacy'}
                        onClick={() => void handleUpdateYouTubePrivacy()}
                        className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold cursor-pointer"
                      >
                        تغییر حریم خصوصی
                      </button>
                    )}
                  </div>
                </div>

                {selectedEp.srtContent && (
                  <div className="space-y-1">
                    <div className="font-bold flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-[var(--accent-primary)]" /> پیش‌نمایش زیرنویس SRT تایمینگ‌دار
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([selectedEp.srtContent || ''], { type: 'text/plain;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${selectedEp.articleSlug || 'episode'}.srt`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="text-[11px] text-[var(--accent-primary)] font-bold cursor-pointer hover:underline"
                      >
                        دانلود فایل .srt
                      </button>
                    </div>
                    <pre className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[10px] font-mono max-h-28 overflow-y-auto whitespace-pre-wrap" dir="auto">
                      {selectedEp.srtContent}
                    </pre>
                  </div>
                )}

                {manualPackage && (
                  <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1.5 text-[11px]">
                    <div className="font-bold flex items-center gap-1.5">
                      <Youtube className="w-3.5 h-3.5 text-rose-500" />
                      <span>چک‌لیست بسته انتشار دستی (RSS.com / YouTube)</span>
                    </div>
                    <div className="text-[var(--text-muted)]">GUID یکتا: <span className="font-mono" dir="ltr">{manualPackage.episode?.guid}</span></div>
                    <ul className="list-disc pr-4 space-y-0.5 text-[var(--text-secondary)]">
                      {(manualPackage.rssComChecklist || []).map((c: string, i: number) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      )}

      {/* =================================================================== */}
      {/* TAB 3: MODULES, EDITORIAL SETTINGS & RSS VALIDATOR */}
      {/* =================================================================== */}
      {hubTab === 'modules' && settings && (
        <div className="space-y-5 text-xs">
          {!canEditSettings && <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">این تب فقط‌خواندنی است. تغییر ماژول‌ها و تنظیمات سراسری پادکست به <code>settings.system / EDIT</code> نیاز دارد.</div>}
          <fieldset disabled={!canEditSettings} className="space-y-5 border-0 p-0 m-0 min-w-0">
          {/* Master Switch & Editorial Config */}
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3 className="text-sm font-bold">کلید اصلی سیستم پادکست و مشخصات برنامه (Show Metadata)</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canEditSettings}
                  onClick={() => setSettings({ ...settings, enabled: !settings.enabled })}
                  className={`px-3.5 py-1.5 rounded-xl font-bold cursor-pointer ${
                    settings.enabled ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {settings.enabled ? 'کل سیستم: روشن' : 'کل سیستم: خاموش'}
                </button>
                <button
                  type="button"
                  disabled={!canEditSettings || busyAction === 'save_settings'}
                  onClick={() => void handleSaveSettings(settings)}
                  className="px-4 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>ذخیره تنظیمات</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">نام برنامه پادکست (Show Name)</span>
                <input
                  type="text"
                  value={settings.editorial.showName}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      editorial: { ...settings.editorial, showName: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">نام ناشر / تحریریه</span>
                <input
                  type="text"
                  value={settings.editorial.authorName}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      editorial: { ...settings.editorial, authorName: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">تصویر کاور اصلی پادکست</span>
                <input
                  type="text"
                  value={settings.editorial.showArtworkUrl}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      editorial: { ...settings.editorial, showArtworkUrl: e.target.value },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-[var(--text-muted)] block">توضیحات کلی پادکست برای فید RSS</span>
              <textarea
                rows={2}
                value={settings.editorial.showDescription}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    editorial: { ...settings.editorial, showDescription: e.target.value },
                  })
                }
                className="w-full p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
              />
            </label>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-color)]">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">موتور پیش‌فرض تبدیل متن به گفتار (TTS)</span>
                <select
                  value={settings.editorial.ttsProvider}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      editorial: { ...settings.editorial, ttsProvider: e.target.value as 'GEMINI_TTS' | 'ELEVENLABS' },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                >
                  <option value="GEMINI_TTS">Gemini Flash TTS (پیش‌فرض)</option>
                  <option value="ELEVENLABS">ElevenLabs Multilingual v2 API</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">ElevenLabs Voice ID</span>
                <input
                  type="text"
                  value={settings.editorial.elevenLabsVoiceId}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      editorial: { ...settings.editorial, elevenLabsVoiceId: e.target.value },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">ElevenLabs Model ID</span>
                <input
                  type="text"
                  value={settings.editorial.elevenLabsModelId}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      editorial: { ...settings.editorial, elevenLabsModelId: e.target.value },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
            </div>
          </div>

          {/* Audio Post-Processing Settings */}
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold">تنظیمات پردازش صدا، اینترو/اوترو، موسیقی زمینه و LUFS</h3>
              <button
                type="button"
                onClick={() => void handleSaveSettings(settings)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
              >
                ذخیره تنظیمات صدا
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">نرخ بیت MP3 (Bitrate)</span>
                <select
                  value={settings.audioProduction.bitrateKbps}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, bitrateKbps: Number(e.target.value) as 128 | 192 | 256 },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                >
                  <option value={128}>128 kbps</option>
                  <option value={192}>192 kbps (استاندارد)</option>
                  <option value={256}>256 kbps</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">نرخ نمونه‌برداری (Sample Rate)</span>
                <select
                  value={settings.audioProduction.sampleRateHz}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, sampleRateHz: Number(e.target.value) as 24000 | 44100 | 48000 },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                >
                  <option value={24000}>24,000 Hz</option>
                  <option value={44100}>44,100 Hz</option>
                  <option value={48000}>48,000 Hz</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">هدف بلندی صدا (LUFS)</span>
                <input
                  type="number"
                  min={-24}
                  max={-10}
                  value={settings.audioProduction.loudnessTargetLufs}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, loudnessTargetLufs: Number(e.target.value) || -16 },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">مکث بین بخش‌ها (میلی‌ثانیه)</span>
                <input
                  type="number"
                  min={0}
                  max={2500}
                  value={settings.audioProduction.pauseDurationMs}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, pauseDurationMs: Number(e.target.value) || 0 },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">فایل اینترو (/uploads/podcasts/...)</span>
                <input
                  type="text"
                  value={settings.audioProduction.introAudioUrl || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, introAudioUrl: e.target.value },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">فایل اوترو (/uploads/podcasts/...)</span>
                <input
                  type="text"
                  value={settings.audioProduction.outroAudioUrl || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, outroAudioUrl: e.target.value },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">موسیقی زمینه (/uploads/podcasts/...)</span>
                <input
                  type="text"
                  value={settings.audioProduction.backgroundMusicUrl || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, backgroundMusicUrl: e.target.value },
                    })
                  }
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer font-bold">
                <input
                  type="checkbox"
                  checked={settings.audioProduction.loudnessNormalization}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, loudnessNormalization: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[var(--accent-primary)]"
                />
                <span>نرمال‌سازی استاندارد بلندی صدا (-16 LUFS)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-bold">
                <input
                  type="checkbox"
                  checked={settings.audioProduction.silenceTrimming}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      audioProduction: { ...settings.audioProduction, silenceTrimming: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[var(--accent-primary)]"
                />
                <span>حذف سکوت اضافی ابتدا و انتهای بخش‌ها</span>
              </label>
            </div>
          </div>

          {/* Category Overrides (Level 2 Config Inheritance) */}
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold">تنظیمات اختصاصی دسته‌بندی‌ها (Category Overrides · سطح ۲ ارث‌بری)</h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCatKey}
                  onChange={(e) => setNewCatKey(e.target.value)}
                  placeholder="نام دسته جدید (مثلاً: راهنمای خرید)"
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const key = newCatKey.trim();
                    if (!key) return;
                    const ov: PodcastCategoryOverride = {
                      category: key,
                      narratorMode: 'single',
                      ttsProvider: settings.editorial.ttsProvider,
                      defaultVoice: settings.editorial.defaultVoice,
                      targetMinutes: settings.editorial.targetMinutes,
                    };
                    setSettings({
                      ...settings,
                      categoryOverrides: { ...settings.categoryOverrides, [key]: ov },
                    });
                    setNewCatKey('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>افزودن دسته</span>
                </button>
              </div>
            </div>

            {Object.keys(settings.categoryOverrides || {}).length === 0 ? (
              <div className="text-[var(--text-muted)] text-center py-3">
                هنوز تنظیم اختصاصی برای هیچ دسته‌بندی تعریف نشده است.
              </div>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(settings.categoryOverrides || {}).map(([catKey, ov]) => (
                  <div
                    key={catKey}
                    className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end"
                  >
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">دسته‌بندی</div>
                      <div className="font-bold mt-1">{catKey}</div>
                    </div>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[var(--text-muted)] block">موتور TTS</span>
                      <select
                        value={ov.ttsProvider || ''}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            categoryOverrides: {
                              ...settings.categoryOverrides,
                              [catKey]: { ...ov, ttsProvider: (e.target.value || undefined) as any },
                            },
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                      >
                        <option value="">ارث‌بری</option>
                        <option value="GEMINI_TTS">Gemini TTS</option>
                        <option value="ELEVENLABS">ElevenLabs</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[var(--text-muted)] block">گوینده</span>
                      <input
                        type="text"
                        value={ov.defaultVoice || ''}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            categoryOverrides: {
                              ...settings.categoryOverrides,
                              [catKey]: { ...ov, defaultVoice: e.target.value },
                            },
                          })
                        }
                        dir="ltr"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[var(--text-muted)] block">زمان هدف (دقیقه)</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={ov.targetMinutes ?? settings.editorial.targetMinutes}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            categoryOverrides: {
                              ...settings.categoryOverrides,
                              [catKey]: { ...ov, targetMinutes: Number(e.target.value) || 4 },
                            },
                          })
                        }
                        dir="ltr"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMap = { ...settings.categoryOverrides };
                        delete nextMap[catKey];
                        setSettings({ ...settings, categoryOverrides: nextMap });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 12 Modular Feature Toggles */}
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold">سوییچ‌های ماژولار (غیرفعال کردن هر ماژول در سمت سرور اعمال می‌شود)</h3>
              <button
                type="button"
                onClick={() => void handleSaveSettings(settings)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
              >
                ذخیره کلیدهای ماژول
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {MODULE_LABELS.map((m) => {
                const isOn = settings.modules[m.key];
                return (
                  <div
                    key={m.key}
                    className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-start justify-between gap-2.5"
                  >
                    <div>
                      <div className="font-bold">{m.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">{m.desc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          modules: { ...settings.modules, [m.key]: !isOn },
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer ${
                        isOn
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                      }`}
                    >
                      {isOn ? 'روشن' : 'خاموش'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RSS 2.0 Validator */}
          {rssValidation && (
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
                <div className="flex items-center gap-2">
                  <Rss className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h3 className="text-sm font-bold">اعتبارسنجی خوراک استاندارد RSS 2.0 پادکست</h3>
                </div>
                <span className="font-mono text-[11px] text-[var(--accent-primary)]" dir="ltr">
                  {rssValidation.feedUrl}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-full font-bold ${
                    rssValidation.valid ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-500'
                  }`}
                >
                  {rssValidation.valid ? 'ساختار RSS استاندارد است' : 'دارای خطای ساختار'}
                </span>
                <span className="text-[var(--text-muted)]">
                  اپیزودهای حاضر در فید: {toPersianDigits(rssValidation.publishedEpisodeCount || 0)}
                </span>
              </div>
              {Array.isArray(rssValidation.warnings) && rssValidation.warnings.length > 0 && (
                <ul className="list-disc pr-5 text-amber-700 dark:text-amber-300 space-y-0.5">
                  {rssValidation.warnings.map((w: string, i: number) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              {Array.isArray(rssValidation.errors) && rssValidation.errors.length > 0 && (
                <ul className="list-disc pr-5 text-rose-500 space-y-0.5">
                  {rssValidation.errors.map((err: string, i: number) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          </fieldset>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: OPS, BACKGROUND JOBS, BACKUP & AUDIT */}
      {/* =================================================================== */}
      {hubTab === 'ops' && (
        <div className="space-y-5 text-xs">
          {!canProduce && <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">صف کارها برای شما فقط‌خواندنی است؛ اجرای فوری، تلاش مجدد و لغو کار به podcast.produce / EDIT نیاز دارد.</div>}
          {/* Runtime Capabilities */}
          {analytics?.runtime && (
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
              <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
                قابلیت‌های واقعی سرور و محیط اجرا (Runtime Capabilities)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Node.js</div>
                  <div className="font-mono font-bold mt-1" dir="ltr">{analytics.runtime.nodeVersion}</div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <div className="text-[10px] text-[var(--text-muted)]">حافظه مصرفی (RSS)</div>
                  <div className="font-mono font-bold mt-1" dir="ltr">{analytics.runtime.rssMemoryMb} MB</div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <div className="text-[10px] text-[var(--text-muted)]">FFmpeg محلی</div>
                  <div className="font-bold mt-1">{analytics.runtime.ffmpegAvailable ? 'نصب‌شده' : 'نصب‌نشده (حالت WAV)'}</div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <div className="text-[10px] text-[var(--text-muted)]">رندر محلی ویدئو</div>
                  <div className="font-bold mt-1 text-amber-600">غیرفعال (سیاست سرور)</div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <div className="text-[10px] text-[var(--text-muted)]">فایل‌های صوتی</div>
                  <div className="font-bold mt-1">{toPersianDigits(analytics.runtime.podcastFilesCount)} فایل</div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
                  <div className="text-[10px] text-[var(--text-muted)]">کلید Gemini سرور</div>
                  <div className="font-bold mt-1">{analytics.runtime.geminiConfigured ? 'متصل' : 'تنظیم‌نشده (دستی)'}</div>
                </div>
              </div>
            </div>
          )}

          {/* Jobs Queue */}
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold">
                صف کارهای پس‌زمینه ({toPersianDigits(jobs.length)})
              </h3>
              <button
                type="button"
                disabled={!canProduce || busyAction === 'process_next_job'}
                onClick={() => void handleProcessNextJob()}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{busyAction === 'process_next_job' ? 'در حال اجرا...' : 'اجرای فوری کار بعدی صف'}</span>
              </button>
            </div>
            {jobs.length === 0 ? (
              <div className="text-[var(--text-muted)] py-4 text-center">کار پس‌زمینه‌ای ثبت نشده است.</div>
            ) : (
              <div className="overflow-x-auto max-h-60 overflow-y-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-[var(--text-muted)] border-b border-[var(--border-color)]">
                      <th className="py-2 text-right">نوع عملیات</th>
                      <th className="py-2 text-center">وضعیت</th>
                      <th className="py-2 text-center">تلاش‌ها</th>
                      <th className="py-2 text-right">جزئیات / خطا</th>
                      <th className="py-2 text-left">اقدام</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {jobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-2 font-mono" dir="ltr">{job.jobType}</td>
                        <td className="py-2 text-center font-mono">{job.status}</td>
                        <td className="py-2 text-center tabular-nums">{toPersianDigits(job.attempts)}</td>
                        <td className="py-2 text-[11px] text-[var(--text-muted)]">{job.lastError || job.stage}</td>
                        <td className="py-2 text-left space-x-1 space-x-reverse">
                          <button
                            type="button"
                            disabled={!canProduce || Boolean(busyAction)}
                            onClick={() => void handleJobAction(job.id, 'retry')}
                            className="px-2 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-bold cursor-pointer"
                          >
                            تلاش مجدد
                          </button>
                          <button
                            type="button"
                            disabled={!canProduce || Boolean(busyAction)}
                            onClick={() => void handleJobAction(job.id, 'cancel')}
                            className="px-2 py-1 rounded bg-rose-500/10 text-rose-500 font-bold cursor-pointer"
                          >
                            لغو
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Encrypted External Providers Vault & Cloud Object Storage */}
          {settings && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {!canEditSettings && <div role="status" className="lg:col-span-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">اعتبارنامه‌ها و زیرساخت سرویس‌ها برای این نقش فقط‌خواندنی است؛ تغییر آن‌ها به <code>settings.system / EDIT</code> نیاز دارد.</div>}
              <fieldset disabled={!canEditSettings} className="contents">
              {/* Cloud Object Storage (S3 / Liara / R2) */}
              <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-[var(--accent-primary)]" />
                    <h3 className="text-sm font-bold">فضای ذخیره‌سازی ابری (Local / Liara S3 / Cloudflare R2)</h3>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'test_object_storage'}
                    onClick={() => void handleTestProvider('object_storage', 'فضای ذخیره‌سازی ابری')}
                    className="px-3 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] font-bold cursor-pointer"
                  >
                    تست اتصال فضای ابری
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">نوع فضای ذخیره</span>
                    <select
                      value={settings.objectStorage.provider}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          objectStorage: {
                            ...settings.objectStorage,
                            provider: e.target.value as 'LOCAL_DISK' | 'LIARA_S3' | 'CLOUDFLARE_R2',
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                    >
                      <option value="LOCAL_DISK">دیسک محلی سرور (/data/uploads)</option>
                      <option value="LIARA_S3">Liara Object Storage (S3)</option>
                      <option value="CLOUDFLARE_R2">Cloudflare R2 (S3)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">نام باکت (Bucket)</span>
                    <input
                      type="text"
                      value={settings.objectStorage.bucket}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          objectStorage: { ...settings.objectStorage, bucket: e.target.value },
                        })
                      }
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-[var(--text-muted)] block">Endpoint S3</span>
                    <input
                      type="url"
                      value={settings.objectStorage.endpoint}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          objectStorage: { ...settings.objectStorage, endpoint: e.target.value },
                        })
                      }
                      dir="ltr"
                      placeholder="https://storage.iran.liara.space"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-[var(--text-muted)] block">دامنه عمومی CDN (Public Base URL)</span>
                    <input
                      type="url"
                      value={settings.objectStorage.publicBaseUrl}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          objectStorage: { ...settings.objectStorage, publicBaseUrl: e.target.value },
                        })
                      }
                      dir="ltr"
                      placeholder="https://gordiyeh-media.storage.iran.liara.space"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Access Key {providersStatus?.objectStorage?.maskedAccessKey ? `(${providersStatus.objectStorage.maskedAccessKey})` : ''}
                    </span>
                    <input
                      type="password"
                      value={secretInputs.objectStorageAccessKey}
                      onChange={(e) => setSecretInputs({ ...secretInputs, objectStorageAccessKey: e.target.value })}
                      dir="ltr"
                      placeholder="کلید جدید برای تغییر..."
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">Secret Key (فقط نوشتنی)</span>
                    <input
                      type="password"
                      value={secretInputs.objectStorageSecretKey}
                      onChange={(e) => setSecretInputs({ ...secretInputs, objectStorageSecretKey: e.target.value })}
                      dir="ltr"
                      placeholder="سکرت جدید..."
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={settings.objectStorage.mirrorUploads}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          objectStorage: { ...settings.objectStorage, mirrorUploads: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-[var(--accent-primary)]"
                    />
                    <span>آینه‌سازی خودکار فایل‌ها به S3 بعد از سرهم‌بندی</span>
                  </label>
                  <button
                    type="button"
                    disabled={busyAction === 'save_secrets'}
                    onClick={() => void handleSaveProviderCredentials({ objectStorage: settings.objectStorage })}
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                  >
                    ذخیره تنظیمات و کلید S3
                  </button>
                </div>
              </div>

              {/* Encrypted External Providers Vault (ElevenLabs, Video API, RSS.com, YouTube OAuth) */}
              <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" />
                    <h3 className="text-sm font-bold">گاوصندوق کلیدهای سرویس‌های خارجی (AES-256-GCM)</h3>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'save_secrets'}
                    onClick={() => void handleSaveProviderCredentials({ externalProviders: settings.externalProviders })}
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                  >
                    ذخیره کلیدها و اندپوینت‌ها
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                      <span>ElevenLabs API Key {providersStatus?.elevenLabs?.maskedKey ? `(${providersStatus.elevenLabs.maskedKey})` : ''}</span>
                      <button
                        type="button"
                        onClick={() => void handleTestProvider('elevenlabs', 'ElevenLabs')}
                        className="text-[var(--accent-primary)] font-bold cursor-pointer hover:underline"
                      >
                        تست اتصال
                      </button>
                    </span>
                    <input
                      type="password"
                      value={secretInputs.elevenLabsApiKey}
                      onChange={(e) => setSecretInputs({ ...secretInputs, elevenLabsApiKey: e.target.value })}
                      dir="ltr"
                      placeholder="xi-..."
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                      <span>RSS.com API Key {providersStatus?.rssCom?.maskedApiKey ? `(${providersStatus.rssCom.maskedApiKey})` : ''}</span>
                      <button
                        type="button"
                        onClick={() => void handleTestProvider('rss_com', 'RSS.com')}
                        className="text-[var(--accent-primary)] font-bold cursor-pointer hover:underline"
                      >
                        تست اتصال
                      </button>
                    </span>
                    <input
                      type="password"
                      value={secretInputs.rssComApiKey}
                      onChange={(e) => setSecretInputs({ ...secretInputs, rssComApiKey: e.target.value })}
                      dir="ltr"
                      placeholder="Bearer token..."
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">RSS.com Podcast ID</span>
                    <input
                      type="text"
                      value={settings.externalProviders.rssComPodcastId}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          externalProviders: { ...settings.externalProviders, rssComPodcastId: e.target.value },
                        })
                      }
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                      <span>External Video API URL</span>
                      <button
                        type="button"
                        onClick={() => void handleTestProvider('video_api', 'Video API')}
                        className="text-[var(--accent-primary)] font-bold cursor-pointer hover:underline"
                      >
                        تست SSRF/DNS
                      </button>
                    </span>
                    <input
                      type="url"
                      value={settings.externalProviders.videoApiEndpoint}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          externalProviders: {
                            ...settings.externalProviders,
                            videoApiEndpoint: e.target.value,
                            videoApiProvider: e.target.value ? 'EXTERNAL_REST' : 'NONE',
                          },
                        })
                      }
                      dir="ltr"
                      placeholder="https://api.video-service.example/render"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">Video API Bearer Key</span>
                    <input
                      type="password"
                      value={secretInputs.videoApiKey}
                      onChange={(e) => setSecretInputs({ ...secretInputs, videoApiKey: e.target.value })}
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">Video HMAC Webhook Secret</span>
                    <input
                      type="password"
                      value={secretInputs.videoWebhookSecret}
                      onChange={(e) => setSecretInputs({ ...secretInputs, videoWebhookSecret: e.target.value })}
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      YouTube OAuth Client ID {providersStatus?.youtube?.maskedClientId ? `(${providersStatus.youtube.maskedClientId})` : ''}
                    </span>
                    <input
                      type="text"
                      value={secretInputs.youtubeClientId}
                      onChange={(e) => setSecretInputs({ ...secretInputs, youtubeClientId: e.target.value })}
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">YouTube OAuth Client Secret</span>
                    <input
                      type="password"
                      value={secretInputs.youtubeClientSecret}
                      onChange={(e) => setSecretInputs({ ...secretInputs, youtubeClientSecret: e.target.value })}
                      dir="ltr"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                </div>

                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">اتصال حساب گوگل / YouTube OAuth 2.0</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {providersStatus?.youtube?.connected
                        ? `متصل به کانال: ${providersStatus.youtube.channelTitle || 'YouTube'}`
                        : 'متصل‌نشده'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!canReadProviderStatus || busyAction === 'yt_oauth'}
                      onClick={() => void handleConnectYouTubeOAuth()}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>اتصال با گوگل / YouTube OAuth</span>
                    </button>
                    {providersStatus?.youtube?.connected && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleTestProvider('youtube', 'YouTube')}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold cursor-pointer"
                        >
                          تست توکن
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDisconnectYouTube()}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 font-bold cursor-pointer"
                        >
                          قطع اتصال
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              </fieldset>
            </div>
          )}

          {/* Backup & Restore + Audit Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
                <h3 className="text-sm font-bold">پشتیبان‌گیری و بازیابی داده‌های پادکست</h3>
                <button
                  type="button"
                  disabled={!canReadBackupAndAudit}
                  onClick={() => void handleDownloadBackup()}
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>دانلود بکاپ JSON</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={restoreJsonText}
                disabled={!canRestoreBackup}
                onChange={(e) => setRestoreJsonText(e.target.value)}
                dir="ltr"
                placeholder='{"settings": ..., "episodes": [...] }'
                className="w-full p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[11px]"
              />
              <button
                type="button"
                disabled={!canRestoreBackup || busyAction === 'restore_backup' || !restoreJsonText.trim()}
                onClick={() => void handleRestoreBackup()}
                className="px-4 py-2 rounded-xl border border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold cursor-pointer"
              >
                بازیابی از JSON
              </button>
            </div>

            {canReadBackupAndAudit && (
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
              <h3 className="text-sm font-bold pb-2 border-b border-[var(--border-color)]">
                گزارش ممیزی و تغییرات ({toPersianDigits(auditLogs.length)})
              </h3>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <span className="font-mono font-bold" dir="ltr">{log.action}</span>
                      <span className="text-[var(--text-muted)] mr-2">توسط {log.actor}</span>
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                      {new Date(log.createdAt).toLocaleString('fa-IR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
