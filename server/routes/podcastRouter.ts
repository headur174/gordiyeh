import path from 'node:path';
import { Router, Request, Response } from 'express';
import {
  actorHasPermission,
  getRequestAuthActor,
  requirePermission,
} from '../security/adminAuth';
import { CommerceDB } from '../db';
import { listAllDocuments, getDocumentBySlug } from '../db/cmsDb';
import { podcastsDir } from '../mediaHandler';
import { getSiteUrl } from '../seoEngine';
import { testObjectStorageConnection } from '../services/objectStorageService';
import {
  buildYouTubeCallbackUrl,
  clearYouTubeOAuthTokens,
  exchangeYouTubeOAuthCode,
  getPublicProviderCredentialsStatus,
  getYouTubeOAuthAuthorizeUrl,
  pollExternalVideoApiStatus,
  publishEpisodeToRssComApi,
  saveProviderSecrets,
  setYouTubeVideoPrivacyStatus,
  testElevenLabsConnection,
  testRssComConnection,
  testYouTubeConnection,
  uploadEpisodeVideoToYouTube,
  verifySignedYouTubeOAuthState,
  verifyVideoWebhookSignature,
} from '../services/externalMediaAdapters';
import {
  PodcastServiceError,
  getPodcastSettings,
  savePodcastSettings,
  resetPodcastSettings,
  resolveEffectiveEpisodeConfig,
  previewPronunciation,
  getFinancesAndGovernanceOverview,
  createEpisodeFromArticle,
  evaluateAndRecordArticleSync,
  generateScriptForEpisode,
  generateSegmentTts,
  assembleEpisodeAudio,
  generateBrandedEpisodeCover,
  rollbackEpisodeRevision,
  buildPodcastRssXml,
  validatePodcastRssFeed,
  buildManualPublishingPackage,
  exportFullPodcastBackup,
  restorePodcastBackup,
  getPodcastStudioAnalytics,
  generateTimingSubtitlesFromSegments,
  enqueuePodcastJob,
  processNextPodcastJob,
} from '../services/podcastStudioService';
import type { PodcastEpisode, PodcastJobRecord, PodcastPronunciationEntry } from '../../src/types/podcastStudio';

export const podcastRouter = Router();

function getActorName(req: Request): string {
  const actor = getRequestAuthActor(req);
  if (actor) return actor.username;
  return String(req.headers['x-admin-user'] || 'admin').trim() || 'admin';
}

function handleRouteError(res: Response, err: any, fallbackMessage: string) {
  if (err instanceof PodcastServiceError) {
    return res.status(err.statusCode).json({ error: err.message, code: err.code });
  }
  console.error('[PodcastRouter]', err?.message || err);
  return res.status(500).json({ error: fallbackMessage });
}

function isEpisodeLivePublicly(ep: PodcastEpisode): boolean {
  if (ep?.approvals?.publish?.status !== 'APPROVED') return false;
  if (!ep?.publications?.website?.enabled) return false;
  if (ep?.publications?.website?.status !== 'PUBLISHED') return false;
  if (!ep?.audioUrl) return false;
  if (ep.scheduledPublishAt) {
    const t = new Date(ep.scheduledPublishAt).getTime();
    if (!Number.isNaN(t) && t > Date.now()) return false;
  }
  return true;
}

// ============================================================================
// 1. PUBLIC STOREFRONT, RSS 2.0 FEED, SIGNED VIDEO WEBHOOK & YOUTUBE OAUTH CALLBACK
// ============================================================================

podcastRouter.get('/rss.xml', (req: Request, res: Response) => {
  try {
    const settings = getPodcastSettings();
    if (!settings.enabled || !settings.modules.rssFeedEnabled) {
      return res.status(404).type('text/plain; charset=utf-8').send('Podcast RSS feed is disabled.');
    }
    const xml = buildPodcastRssXml(getSiteUrl(req));
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(xml);
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در تولید خروجی RSS پادکست.');
  }
});

podcastRouter.get('/public', (_req: Request, res: Response) => {
  try {
    const settings = getPodcastSettings();
    const playerEnabled = Boolean(settings.enabled && settings.modules.storefrontPlayerEnabled);
    if (!playerEnabled) {
      return res.json({ success: true, storefrontPlayerEnabled: false, episodes: [] });
    }
    const episodes = (CommerceDB.listPodcastEpisodes() as PodcastEpisode[])
      .filter(isEpisodeLivePublicly)
      .map((ep) => ({
        id: ep.id,
        articleId: ep.articleId,
        articleSlug: ep.articleSlug,
        episodeNumber: ep.episodeNumber,
        seasonNumber: ep.seasonNumber,
        version: ep.version,
        title: ep.title,
        description: ep.description,
        audioUrl: ep.audioUrl,
        audioFormat: ep.audioFormat || 'wav',
        durationSeconds: ep.durationSeconds,
        coverImageUrl: ep.coverImageUrl || settings.editorial.showArtworkUrl,
        transcriptText: ep.transcriptText,
        srtContent: ep.srtContent,
        vttContent: ep.vttContent,
        publishedAt: ep.publications?.website?.publishedAt || ep.updatedAt,
      }));

    return res.json({ success: true, storefrontPlayerEnabled: true, episodes });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت لیست اپیزودهای پادکست.');
  }
});

podcastRouter.get('/public/:slug', (req: Request, res: Response) => {
  try {
    const settings = getPodcastSettings();
    const playerEnabled = Boolean(settings.enabled && settings.modules.storefrontPlayerEnabled);
    if (!playerEnabled) {
      return res.json({ success: true, storefrontPlayerEnabled: false, episode: null });
    }
    const slug = decodeURIComponent(String(req.params.slug || '').trim());
    if (!slug) {
      return res.status(400).json({ error: 'اسلاگ مقاله الزامی است.' });
    }
    const ep = CommerceDB.getPodcastEpisodeBySlug(slug) as PodcastEpisode | null;
    if (!ep || !isEpisodeLivePublicly(ep)) {
      return res.json({ success: true, storefrontPlayerEnabled: true, episode: null });
    }
    return res.json({
      success: true,
      storefrontPlayerEnabled: true,
      episode: {
        id: ep.id,
        articleId: ep.articleId,
        articleSlug: ep.articleSlug,
        episodeNumber: ep.episodeNumber,
        seasonNumber: ep.seasonNumber,
        version: ep.version,
        title: ep.title,
        description: ep.description,
        showNotes: ep.showNotes,
        audioUrl: ep.audioUrl,
        audioFormat: ep.audioFormat || 'wav',
        durationSeconds: ep.durationSeconds,
        coverImageUrl: ep.coverImageUrl || settings.editorial.showArtworkUrl,
        transcriptText: ep.transcriptText,
        srtContent: ep.srtContent,
        vttContent: ep.vttContent,
        publishedAt: ep.publications?.website?.publishedAt || ep.updatedAt,
      },
    });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت اطلاعات پادکست مقاله.');
  }
});

/**
 * Signed External Video API Webhook Callback (in PUBLIC_RULES; protected by HMAC signature verification)
 */
podcastRouter.post('/webhooks/video', (req: Request, res: Response) => {
  try {
    const rawBody = JSON.stringify(req.body || {});
    if (!verifyVideoWebhookSignature(req, rawBody)) {
      return res.status(401).json({ error: 'Unauthorized: invalid or missing video webhook signature.' });
    }

    const body = req.body || {};
    const externalJobId = String(body.jobId || body.externalJobId || '').trim();
    const episodeId = String(body.episodeId || '').trim();
    const status = String(body.status || '').toUpperCase();
    const videoUrl = typeof body.videoUrl === 'string' ? body.videoUrl.trim() : undefined;

    const allEps = CommerceDB.listPodcastEpisodes() as PodcastEpisode[];
    const ep =
      allEps.find((e) => (episodeId && e.id === episodeId) || (externalJobId && e.videoAsset?.externalJobId === externalJobId)) ||
      null;

    if (!ep) {
      return res.status(404).json({ error: 'Episode for webhook callback not found.' });
    }

    const nowIso = new Date().toISOString();
    const isSuccess = status === 'READY' || status === 'COMPLETED' || status === 'DONE';
    const nextEp: PodcastEpisode = {
      ...ep,
      videoAsset: {
        ...ep.videoAsset,
        mode: 'EXTERNAL_API',
        status: isSuccess ? 'READY' : 'FAILED',
        externalUrl: videoUrl || ep.videoAsset.externalUrl,
        notes: typeof body.message === 'string' ? body.message : ep.videoAsset.notes,
        updatedAt: nowIso,
      },
      auditTrail: [
        {
          id: `paud_${Date.now()}`,
          timestamp: nowIso,
          actor: 'video-webhook',
          mode: 'API' as const,
          stage: 'video' as const,
          action: isSuccess ? 'EXTERNAL_VIDEO_WEBHOOK_READY' : 'EXTERNAL_VIDEO_WEBHOOK_FAILED',
          details: isSuccess
            ? `ویدئوی اپیزود از طریق وب‌هوک امضاشده دریافت شد (${videoUrl || externalJobId}).`
            : `خطا در رندر خارجی ویدئو (${body.error || status}).`,
        },
        ...ep.auditTrail,
      ].slice(0, 60),
      updatedAt: nowIso,
    };
    CommerceDB.savePodcastEpisode(nextEp);

    // Complete waiting job if present
    const jobs = CommerceDB.listPodcastJobs(200) as PodcastJobRecord[];
    const waitingJob = jobs.find(
      (j) =>
        j.episodeId === ep.id &&
        j.jobType === 'DISPATCH_VIDEO_API' &&
        (j.status === 'WAITING_FOR_PROVIDER' || j.status === 'PROCESSING')
    );
    if (waitingJob) {
      CommerceDB.savePodcastJob({
        ...waitingJob,
        status: isSuccess ? 'COMPLETED' : 'FAILED',
        stage: isSuccess ? 'webhook_completed' : 'webhook_failed',
        progress: isSuccess ? 100 : waitingJob.progress,
        lastError: isSuccess ? undefined : String(body.error || 'Webhook failed'),
        completedAt: isSuccess ? nowIso : undefined,
        updatedAt: nowIso,
      });
    }

    return res.json({ success: true, episodeId: ep.id, videoStatus: nextEp.videoAsset.status });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در پردازش وب‌هوک ویدئو.');
  }
});

/**
 * YouTube OAuth 2.0 Callback Route (in PUBLIC_RULES; protected by HMAC-signed state)
 */
podcastRouter.get('/oauth/youtube/callback', async (req: Request, res: Response) => {
  const code = String(req.query.code || '').trim();
  const state = String(req.query.state || '').trim();
  const oauthErr = String(req.query.error || '').trim();

  let targetOrigin = '';
  try {
    targetOrigin = new URL(getSiteUrl(req)).origin;
  } catch {
    targetOrigin = '';
  }

  const escapeHtml = (input: string) =>
    String(input || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/\//g, '&#x2F;');

  const safeScriptJson = (val: unknown) =>
    JSON.stringify(val ?? '')
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');

  const mapOAuthErrorLabel = (rawErr: string): string => {
    const clean = rawErr.toLowerCase();
    if (clean === 'access_denied') return 'اجازه دسترسی توسط کاربر رد شد.';
    if (clean === 'invalid_request' || clean === 'invalid_scope') return 'درخواست احراز هویت معتبر نیست.';
    if (clean === 'server_error' || clean === 'temporarily_unavailable') return 'سرویس یوتیوب موقتاً در دسترس نیست.';
    return 'اتصال حساب یوتیوب لغو یا رد شد.';
  };

  const renderPopupHtml = (ok: boolean, message: string, channelTitle = '') => {
    const safeMsg = String(message || '').slice(0, 200);
    const safeChannel = String(channelTitle || '').slice(0, 120);
    return `<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8" /><title>اتصال یوتیوب</title></head>
<body style="font-family:Tahoma,sans-serif;background:#111;color:#fff;padding:24px;text-align:center;">
  <p>${escapeHtml(safeMsg)}</p>
  <script>
    (function () {
      var targetOrigin = ${safeScriptJson(targetOrigin)};
      if (window.opener && targetOrigin) {
        window.opener.postMessage({
          type: ${ok ? "'youtube-oauth-success'" : "'youtube-oauth-error'"},
          channelTitle: ${safeScriptJson(safeChannel)},
          message: ${safeScriptJson(safeMsg)}
        }, targetOrigin);
      }
      setTimeout(function(){ window.close(); }, 1000);
    })();
  </script>
</body></html>`;
  };

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
  );
  res.setHeader('Cache-Control', 'no-store');

  if (oauthErr) {
    return res.status(400).type('text/html; charset=utf-8').send(renderPopupHtml(false, mapOAuthErrorLabel(oauthErr)));
  }
  const verifiedState = verifySignedYouTubeOAuthState(state);
  if (!verifiedState || !code) {
    return res.status(400).type('text/html; charset=utf-8').send(renderPopupHtml(false, 'شناسه امنیتی (state) یا کد تایید نامعتبر است.'));
  }

  try {
    const redirectUri = buildYouTubeCallbackUrl(req);
    const result = await exchangeYouTubeOAuthCode(code, redirectUri);
    CommerceDB.appendPodcastAuditLog(verifiedState.username, 'YOUTUBE_OAUTH_CONNECTED', null, {
      channelId: result.channelId,
      channelTitle: result.channelTitle,
    });
    return res.status(200).type('text/html; charset=utf-8').send(
      renderPopupHtml(true, `کانال «${result.channelTitle || 'YouTube'}» با موفقیت متصل شد.`, result.channelTitle)
    );
  } catch (err: any) {
    console.error('[PodcastRouter:YouTubeOAuth]', err?.message || err);
    return res.status(500).type('text/html; charset=utf-8').send(
      renderPopupHtml(false, 'خطا در تبادل توکن یوتیوب. لطفاً تنظیمات اتصال را بررسی کنید.')
    );
  }
});

// ============================================================================
// 2. ADMIN SETTINGS, PROVIDERS VAULT, PRONUNCIATION & FINANCES
// ============================================================================

podcastRouter.get('/admin/settings', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish', 'settings.system'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    return res.json({ success: true, settings: getPodcastSettings() });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت تنظیمات سیستم پادکست.');
  }
});

podcastRouter.put('/admin/settings', requirePermission('settings.system', 'EDIT'), (req: Request, res: Response) => {
  try {
    const updated = savePodcastSettings(req.body || {}, getActorName(req));
    return res.json({ success: true, settings: updated });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ذخیره تنظیمات سیستم پادکست.');
  }
});

podcastRouter.post('/admin/settings/reset', requirePermission('settings.system', 'DELETE'), (req: Request, res: Response) => {
  try {
    const fresh = resetPodcastSettings(getActorName(req));
    return res.json({ success: true, settings: fresh });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در بازنشانی تنظیمات پادکست.');
  }
});

// Encrypted Provider Credentials Status, Save & Connection Tests
podcastRouter.get('/admin/providers/status', requirePermission(['podcast.publish', 'settings.system'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    const settings = getPodcastSettings();
    return res.json({ success: true, providers: getPublicProviderCredentialsStatus(settings) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت وضعیت اتصال سرویس‌های خارجی.');
  }
});

podcastRouter.put('/admin/providers/credentials', requirePermission('settings.system', 'EDIT'), (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    saveProviderSecrets({
      elevenLabsApiKey: b.elevenLabsApiKey,
      videoApiKey: b.videoApiKey,
      videoWebhookSecret: b.videoWebhookSecret,
      rssComApiKey: b.rssComApiKey,
      youtubeClientId: b.youtubeClientId,
      youtubeClientSecret: b.youtubeClientSecret,
      objectStorageAccessKey: b.objectStorageAccessKey,
      objectStorageSecretKey: b.objectStorageSecretKey,
    });

    if (b.settingsPatch && typeof b.settingsPatch === 'object') {
      savePodcastSettings(b.settingsPatch, getActorName(req));
    }

    const settings = getPodcastSettings();
    CommerceDB.appendPodcastAuditLog(getActorName(req), 'PROVIDER_CREDENTIALS_UPDATED', null, {
      fieldsUpdated: Object.keys(b).filter((k) => k !== 'settingsPatch'),
    });
    return res.json({
      success: true,
      settings,
      providers: getPublicProviderCredentialsStatus(settings),
    });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ذخیره امن کلیدهای سرویس‌های خارجی.');
  }
});

podcastRouter.post('/admin/providers/:provider/test', requirePermission('settings.system', 'EDIT'), async (req: Request, res: Response) => {
  try {
    const provider = String(req.params.provider || '').toLowerCase();
    const settings = getPodcastSettings();

    if (provider === 'elevenlabs') {
      return res.json(await testElevenLabsConnection());
    }
    if (provider === 'object_storage' || provider === 's3') {
      return res.json(await testObjectStorageConnection(settings.objectStorage));
    }
    if (provider === 'rss_com' || provider === 'rsscom') {
      return res.json(await testRssComConnection(settings));
    }
    if (provider === 'youtube') {
      return res.json(await testYouTubeConnection());
    }
    if (provider === 'video_api') {
      const epUrl = settings.externalProviders.videoApiEndpoint;
      if (!epUrl) {
        return res.json({ ok: false, message: 'آدرس External Video API تنظیم نشده است.' });
      }
      const { validateWebhookUrlAsync } = await import('../utils/ssrfGuard');
      const ssrf = await validateWebhookUrlAsync(epUrl);
      if (!ssrf.isSafe) {
        return res.json({ ok: false, message: `آدرس نامعتبر یا مسدودشده: ${ssrf.reason}` });
      }
      return res.json({ ok: true, message: `آدرس وب‌سرویس ویدئو از نظر امنیتی و DNS تایید شد (${ssrf.resolvedIps?.[0] || 'OK'}).` });
    }
    return res.status(400).json({ ok: false, message: 'نام سرویس برای تست معتبر نیست.' });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در تست اتصال سرویس خارجی.');
  }
});

podcastRouter.get('/admin/oauth/youtube/url', requirePermission(['podcast.publish', 'settings.system'], 'VIEW'), (req: Request, res: Response) => {
  try {
    const data = getYouTubeOAuthAuthorizeUrl(req, getActorName(req));
    return res.json({ success: true, ...data });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ساخت لینک احراز هویت یوتیوب.');
  }
});

podcastRouter.post('/admin/providers/youtube/disconnect', requirePermission('settings.system', 'EDIT'), (req: Request, res: Response) => {
  try {
    clearYouTubeOAuthTokens();
    CommerceDB.appendPodcastAuditLog(getActorName(req), 'YOUTUBE_OAUTH_DISCONNECTED', null, {});
    return res.json({ success: true, providers: getPublicProviderCredentialsStatus(getPodcastSettings()) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در قطع اتصال یوتیوب.');
  }
});

// Pronunciation Dictionary Management
podcastRouter.get('/admin/pronunciation', requirePermission(['podcast.edit', 'podcast.produce', 'settings.system'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    const settings = getPodcastSettings();
    return res.json({ success: true, entries: settings.pronunciationDictionary });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت فرهنگ تلفظ فارسی.');
  }
});

podcastRouter.put('/admin/pronunciation', requirePermission(['podcast.produce', 'settings.system'], 'EDIT'), (req: Request, res: Response) => {
  try {
    const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : null;
    if (!rawEntries) {
      return res.status(400).json({ error: 'آرایه entries برای ذخیره فرهنگ تلفظ الزامی است.' });
    }
    const cleanEntries: PodcastPronunciationEntry[] = rawEntries
      .map((item: any, idx: number): PodcastPronunciationEntry => ({
        id: String(item?.id || `pron_${Date.now()}_${idx}`),
        term: String(item?.term || '').trim(),
        spokenForm: String(item?.spokenForm || '').trim(),
        notes: item?.notes ? String(item.notes).trim() : undefined,
        enabled: item?.enabled !== false,
      }))
      .filter((e: PodcastPronunciationEntry) => e.term.length > 0 && e.spokenForm.length > 0);

    const updated = savePodcastSettings({ pronunciationDictionary: cleanEntries }, getActorName(req));
    return res.json({ success: true, entries: updated.pronunciationDictionary });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ذخیره فرهنگ تلفظ فارسی.');
  }
});

podcastRouter.post('/admin/pronunciation/preview', requirePermission(['podcast.edit', 'podcast.produce', 'settings.system'], 'VIEW'), (req: Request, res: Response) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'متن نمونه برای پیش‌نمایش تلفظ الزامی است.' });
    }
    const overrideEntries = Array.isArray(req.body?.entries) ? req.body.entries : undefined;
    const preview = previewPronunciation(text, overrideEntries);
    return res.json({ success: true, ...preview });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در پیش‌نمایش فرهنگ تلفظ.');
  }
});

// Finances & Governance Overview + Budget Cap / Auto-Suspension Controls
podcastRouter.get('/admin/finances', requirePermission(['finances.governance', 'settings.system'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    const overview = getFinancesAndGovernanceOverview();
    return res.json({ success: true, ...overview });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت گزارش مالی و حاکمیت API.');
  }
});

podcastRouter.put('/admin/finances/budget', requirePermission('settings.system', 'EDIT'), (req: Request, res: Response) => {
  try {
    const current = getPodcastSettings();
    const b = req.body || {};
    const resume = b.resumeSuspension === true || b.autoSuspended === false;

    const dailyLimitUsd =
      typeof b.dailyLimitUsd === 'number' && Number.isFinite(b.dailyLimitUsd) && b.dailyLimitUsd >= 0
        ? b.dailyLimitUsd
        : current.budget.dailyLimitUsd;
    const monthlyLimitUsd =
      typeof b.monthlyLimitUsd === 'number' && Number.isFinite(b.monthlyLimitUsd) && b.monthlyLimitUsd >= 0
        ? b.monthlyLimitUsd
        : current.budget.monthlyLimitUsd;
    const perEpisodeLimitUsd =
      typeof b.perEpisodeLimitUsd === 'number' && Number.isFinite(b.perEpisodeLimitUsd) && b.perEpisodeLimitUsd >= 0
        ? b.perEpisodeLimitUsd
        : current.budget.perEpisodeLimitUsd;
    const warningPercent =
      typeof b.warningPercent === 'number' && Number.isFinite(b.warningPercent)
        ? Math.min(99, Math.max(10, Math.round(b.warningPercent)))
        : current.budget.warningPercent;

    const nextBudget = {
      ...current.budget,
      dailyLimitUsd,
      monthlyLimitUsd,
      perEpisodeLimitUsd,
      warningPercent,
      hardStopOnLimit: typeof b.hardStopOnLimit === 'boolean' ? b.hardStopOnLimit : current.budget.hardStopOnLimit,
      preferEconomyModel:
        typeof b.preferEconomyModel === 'boolean' ? b.preferEconomyModel : current.budget.preferEconomyModel,
      autoSuspended: resume ? false : typeof b.autoSuspended === 'boolean' ? b.autoSuspended : current.budget.autoSuspended,
      suspendedAt: resume ? undefined : current.budget.suspendedAt,
      suspensionReason: resume ? undefined : current.budget.suspensionReason,
    };

    const actor = getActorName(req);
    savePodcastSettings({ budget: nextBudget }, actor);
    if (resume && current.budget.autoSuspended) {
      CommerceDB.appendPodcastAuditLog(actor, 'BUDGET_SUSPENSION_RESUMED', null, {
        dailyLimitUsd,
        monthlyLimitUsd,
      });
    }

    return res.json({ success: true, ...getFinancesAndGovernanceOverview() });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در به‌روزرسانی سقف بودجه و قوانین توقف خودکار.');
  }
});

// ============================================================================
// 3. ADMIN EPISODES, 3-LEVEL RESOLUTION, WORKFLOW, ASYNC GENERATION & PUBLISH
// ============================================================================

podcastRouter.get('/admin/episodes', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    const episodes = CommerceDB.listPodcastEpisodes();
    return res.json({ success: true, episodes });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت لیست اپیزودها.');
  }
});

podcastRouter.get('/admin/episodes/:id', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW'), (req: Request, res: Response) => {
  try {
    const episode = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!episode) {
      return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
    }
    const resolvedConfig = resolveEffectiveEpisodeConfig(episode);
    return res.json({ success: true, episode, resolvedConfig });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت جزئیات اپیزود.');
  }
});

podcastRouter.post('/admin/episodes/from-article/:articleId', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  try {
    const key = decodeURIComponent(String(req.params.articleId || '').trim());
    const allArticles = await listAllDocuments('article', true);
    let doc = allArticles.find((d) => d.id === key || d.slug === key) || null;
    if (!doc) {
      doc = await getDocumentBySlug(key, 'article', true);
    }
    if (!doc) {
      return res.status(404).json({ error: 'مقاله مرجع برای ساخت اپیزود یافت نشد.' });
    }

    const episode = createEpisodeFromArticle(doc, getActorName(req));
    return res.status(201).json({ success: true, episode });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ایجاد اپیزود از مقاله.');
  }
});

podcastRouter.post('/admin/episodes/sync-all', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  try {
    const actor = getActorName(req);
    const articles = await listAllDocuments('article', true);
    let createdCount = 0;
    let evaluatedCount = 0;

    for (const doc of articles) {
      const existing = CommerceDB.getPodcastEpisodeByArticleId(doc.id);
      if (!existing) {
        createEpisodeFromArticle(doc, actor);
        createdCount += 1;
      } else {
        evaluateAndRecordArticleSync(doc, actor);
        evaluatedCount += 1;
      }
    }

    return res.json({
      success: true,
      createdCount,
      evaluatedCount,
      episodes: CommerceDB.listPodcastEpisodes(),
    });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در همگام‌سازی مقالات با اپیزودها.');
  }
});

podcastRouter.patch('/admin/episodes/:id', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'EDIT'), (req: Request, res: Response) => {
  try {
    const existing = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!existing) {
      return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
    }

    const actorInfo = getRequestAuthActor(req);
    const actorRole = actorInfo?.role || 'SUPER_ADMIN';
    const actor = actorInfo?.username || 'admin';
    const patch = req.body || {};
    const nowIso = new Date().toISOString();

    // Multi-Role RBAC Guard inside PATCH using dynamic section + action permissions:
    // 1. Changing script/audio/video approvals to APPROVED/REJECTED requires podcast.produce/publish APPROVE permission
    if (patch.approvals) {
      const stages = ['script', 'audio', 'video'] as const;
      for (const st of stages) {
        const nextStatus = patch.approvals?.[st]?.status;
        if (nextStatus && nextStatus !== existing.approvals[st].status && (nextStatus === 'APPROVED' || nextStatus === 'REJECTED')) {
          if (!actorHasPermission(actorInfo, ['podcast.produce', 'podcast.publish'], 'APPROVE')) {
            return res.status(403).json({
              error: 'حساب یا نقش شما مجوز تأیید/رد مراحل تولید پادکست را ندارد؛ تنها می‌توانید وضعیت را به «در انتظار بازبینی» ارسال کنید.',
              code: 'RBAC_AUTHOR_APPROVAL_DENIED',
            });
          }
        }
      }
    }

    // 2. Changing 'publish' approval, website publish status/enabled, or scheduledPublishAt requires podcast.publish APPROVE permission
    const isPublishMutation =
      (patch.approvals?.publish?.status && patch.approvals.publish.status !== existing.approvals.publish.status) ||
      (patch.publications?.website?.status && patch.publications.website.status !== existing.publications.website.status) ||
      (typeof patch.publications?.website?.enabled === 'boolean' &&
        patch.publications.website.enabled !== existing.publications.website.enabled) ||
      (patch.scheduledPublishAt !== undefined && patch.scheduledPublishAt !== existing.scheduledPublishAt);

    if (isPublishMutation && !actorHasPermission(actorInfo, 'podcast.publish', 'APPROVE')) {
      return res.status(403).json({
        error: 'حساب یا نقش شما مجوز انتشار نهایی یا زمان‌بندی اپیزود (podcast.publish) را ندارد.',
        code: 'RBAC_PUBLISHER_REQUIRED',
      });
    }

    let nextSegments = Array.isArray(patch.segments) ? patch.segments : existing.segments;
    if (Array.isArray(patch.segments)) {
      nextSegments = patch.segments.map((s: any, idx: number) => ({
        ...s,
        order: typeof s.order === 'number' ? s.order : idx,
        updatedAt: s.updatedAt || nowIso,
      }));
    }

    let nextDuration =
      typeof patch.durationSeconds === 'number' ? patch.durationSeconds : existing.durationSeconds;
    if (nextDuration === 0 && Array.isArray(nextSegments) && nextSegments.length > 0) {
      const sum = nextSegments.reduce(
        (acc: number, s: any) => acc + Number(s.actualSeconds || s.estimatedSeconds || 0),
        0
      );
      if (sum > 0 && (patch.audioUrl || existing.audioUrl)) {
        nextDuration = sum;
      }
    }

    const nextApprovals = patch.approvals
      ? {
          script: patch.approvals.script
            ? { ...existing.approvals.script, ...patch.approvals.script, updatedBy: actor, updatedAt: nowIso }
            : existing.approvals.script,
          audio: patch.approvals.audio
            ? { ...existing.approvals.audio, ...patch.approvals.audio, updatedBy: actor, updatedAt: nowIso }
            : existing.approvals.audio,
          video: patch.approvals.video
            ? { ...existing.approvals.video, ...patch.approvals.video, updatedBy: actor, updatedAt: nowIso }
            : existing.approvals.video,
          publish: patch.approvals.publish
            ? { ...existing.approvals.publish, ...patch.approvals.publish, updatedBy: actor, updatedAt: nowIso }
            : existing.approvals.publish,
        }
      : existing.approvals;

    const nextPublications = patch.publications
      ? {
          website: { ...existing.publications.website, ...(patch.publications.website || {}) },
          rssFeed: { ...existing.publications.rssFeed, ...(patch.publications.rssFeed || {}) },
          rssCom: { ...existing.publications.rssCom, ...(patch.publications.rssCom || {}) },
          youtube: { ...existing.publications.youtube, ...(patch.publications.youtube || {}) },
        }
      : existing.publications;

    if (
      nextApprovals.publish.status === 'APPROVED' &&
      nextPublications.website.enabled &&
      nextPublications.website.status === 'PUBLISHED' &&
      !nextPublications.website.publishedAt
    ) {
      nextPublications.website.publishedAt = nowIso;
    }

    let transcriptText = typeof patch.transcriptText === 'string' ? patch.transcriptText : existing.transcriptText;
    let srtContent = typeof patch.srtContent === 'string' ? patch.srtContent : existing.srtContent;
    let vttContent = typeof patch.vttContent === 'string' ? patch.vttContent : existing.vttContent;
    if (patch.regenerateTimingSubtitles === true && nextSegments.length > 0) {
      const generated = generateTimingSubtitlesFromSegments(nextSegments);
      transcriptText = generated.transcriptText;
      srtContent = generated.srtContent;
      vttContent = generated.vttContent;
    }

    const updated: PodcastEpisode = {
      ...existing,
      title: typeof patch.title === 'string' ? patch.title : existing.title,
      description: typeof patch.description === 'string' ? patch.description : existing.description,
      showNotes: typeof patch.showNotes === 'string' ? patch.showNotes : existing.showNotes,
      articleCategory: typeof patch.articleCategory === 'string' ? patch.articleCategory : existing.articleCategory,
      episodeNumber:
        typeof patch.episodeNumber === 'number' ? patch.episodeNumber : existing.episodeNumber,
      seasonNumber:
        typeof patch.seasonNumber === 'number' ? patch.seasonNumber : existing.seasonNumber,
      inheritGlobal:
        typeof patch.inheritGlobal === 'boolean' ? patch.inheritGlobal : existing.inheritGlobal,
      useCategoryOverrides:
        typeof patch.useCategoryOverrides === 'boolean' ? patch.useCategoryOverrides : existing.useCategoryOverrides,
      scriptLocked:
        typeof patch.scriptLocked === 'boolean' ? patch.scriptLocked : existing.scriptLocked,
      stageModes: patch.stageModes
        ? { ...existing.stageModes, ...patch.stageModes }
        : existing.stageModes,
      customOverrides: patch.customOverrides !== undefined ? patch.customOverrides : existing.customOverrides,
      scheduledPublishAt:
        patch.scheduledPublishAt !== undefined ? patch.scheduledPublishAt : existing.scheduledPublishAt,
      segments: nextSegments,
      audioUrl: patch.audioUrl !== undefined ? patch.audioUrl : existing.audioUrl,
      audioFormat: patch.audioFormat !== undefined ? patch.audioFormat : existing.audioFormat,
      durationSeconds: nextDuration,
      fileSizeBytes:
        typeof patch.fileSizeBytes === 'number' ? patch.fileSizeBytes : existing.fileSizeBytes,
      audioQaStatus: patch.audioQaStatus !== undefined ? patch.audioQaStatus : existing.audioQaStatus,
      audioQaSummary: patch.audioQaSummary !== undefined ? patch.audioQaSummary : existing.audioQaSummary,
      coverImageUrl: patch.coverImageUrl !== undefined ? patch.coverImageUrl : existing.coverImageUrl,
      transcriptText,
      srtContent,
      vttContent,
      videoAsset: patch.videoAsset ? { ...existing.videoAsset, ...patch.videoAsset, updatedAt: nowIso } : existing.videoAsset,
      approvals: nextApprovals,
      publications: nextPublications,
      auditTrail: [
        {
          id: `paud_${Date.now()}`,
          timestamp: nowIso,
          actor,
          mode: 'MANUAL' as const,
          stage: (patch.auditStage || 'publish') as PodcastEpisode['auditTrail'][number]['stage'],
          action: String(patch.auditAction || 'EPISODE_MANUAL_UPDATE'),
          details: String(patch.auditDetails || `به‌روزرسانی دستی توسط ${actor} (${actorRole}).`),
        },
        ...existing.auditTrail,
      ].slice(0, 60),
      updatedAt: nowIso,
    };

    const saved = CommerceDB.savePodcastEpisode(updated);
    CommerceDB.appendPodcastAuditLog(actor, updated.auditTrail[0].action, existing.id, {
      role: actorRole,
      publishStatus: updated.approvals.publish.status,
      websiteStatus: updated.publications.website.status,
    });

    return res.json({ success: true, episode: saved, resolvedConfig: resolveEffectiveEpisodeConfig(saved as PodcastEpisode) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ذخیره تغییرات اپیزود.');
  }
});

podcastRouter.post('/admin/episodes/:id/sync-override', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), (req: Request, res: Response) => {
  try {
    const existing = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!existing) {
      return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
    }
    const action = String(req.body?.action || '').trim();
    const actor = getActorName(req);
    const nowIso = new Date().toISOString();

    let nextSegments = existing.segments;
    let nextSync = existing.syncEvaluation;
    if (action === 'IGNORED' || action === 'APPROVED_AS_IS') {
      nextSegments = existing.segments.map((s) =>
        s.status === 'STALE' ? { ...s, status: s.audioUrl ? 'MANUAL' : 'READY', updatedAt: nowIso } : s
      );
      if (nextSync) {
        nextSync = { ...nextSync, overriddenAction: action };
      }
    } else if (action === 'MARK_STALE') {
      nextSegments = existing.segments.map((s) => ({ ...s, status: 'STALE', updatedAt: nowIso }));
    } else {
      return res.status(400).json({ error: 'نوع دستور همگام‌سازی نامعتبر است.' });
    }

    const updated: PodcastEpisode = {
      ...existing,
      segments: nextSegments,
      syncEvaluation: nextSync,
      auditTrail: [
        {
          id: `paud_${Date.now()}`,
          timestamp: nowIso,
          actor,
          mode: 'MANUAL' as const,
          stage: 'sync' as const,
          action: `SYNC_OVERRIDE_${action}`,
          details: `تصمیم تحریریه برای همگام‌سازی: ${action}`,
        },
        ...existing.auditTrail,
      ].slice(0, 60),
      updatedAt: nowIso,
    };

    const saved = CommerceDB.savePodcastEpisode(updated);
    CommerceDB.appendPodcastAuditLog(actor, `SYNC_OVERRIDE_${action}`, existing.id, {});
    return res.json({ success: true, episode: saved });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ثبت تصمیم همگام‌سازی.');
  }
});

podcastRouter.post('/admin/episodes/:id/script/generate', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  const actor = getActorName(req);
  const existing = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
  if (!existing) {
    return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
  }

  // Optional async queue mode (?async=true or body.async === true)
  if (req.query.async === 'true' || req.body?.async === true) {
    const job = enqueuePodcastJob({
      episodeId: existing.id,
      articleId: existing.articleId,
      jobType: 'GENERATE_SCRIPT',
      priority: 4,
      payload: { actor },
    });
    return res.status(202).json({ success: true, queued: true, job });
  }

  const job = enqueuePodcastJob({
    episodeId: existing.id,
    articleId: existing.articleId,
    jobType: 'GENERATE_SCRIPT',
    priority: 4,
    payload: { actor },
  });

  const startedJob = CommerceDB.savePodcastJob({ ...job, status: 'PROCESSING', attempts: 1, stage: 'generating_script', progress: 30 });
  try {
    const docs = await listAllDocuments('article', true);
    const doc = docs.find((d) => d.id === existing.articleId || d.slug === existing.articleSlug) || null;
    const updated = await generateScriptForEpisode(existing.id, doc, actor);
    CommerceDB.savePodcastJob({
      ...startedJob,
      status: 'COMPLETED',
      stage: 'done',
      progress: 100,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, episode: updated });
  } catch (err: any) {
    CommerceDB.savePodcastJob({
      ...startedJob,
      status: 'FAILED',
      stage: 'error',
      lastError: err?.message || 'Script generation failed',
      updatedAt: new Date().toISOString(),
    });
    return handleRouteError(res, err, 'خطا در تولید خودکار اسکریپت.');
  }
});

podcastRouter.post('/admin/episodes/:id/segments/:segId/tts', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  const actor = getActorName(req);
  const existing = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
  if (!existing) {
    return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
  }

  if (req.query.async === 'true' || req.body?.async === true) {
    const job = enqueuePodcastJob({
      episodeId: existing.id,
      articleId: existing.articleId,
      jobType: 'GENERATE_SEGMENT_TTS',
      priority: 5,
      payload: { segmentId: req.params.segId, actor },
    });
    return res.status(202).json({ success: true, queued: true, job });
  }

  const job = enqueuePodcastJob({
    episodeId: existing.id,
    articleId: existing.articleId,
    jobType: 'GENERATE_SEGMENT_TTS',
    priority: 5,
    payload: { segmentId: req.params.segId, actor },
  });
  const startedJob = CommerceDB.savePodcastJob({ ...job, status: 'PROCESSING', attempts: 1, stage: `tts_${req.params.segId}`, progress: 40 });

  try {
    const updated = await generateSegmentTts(existing.id, req.params.segId, actor);
    CommerceDB.savePodcastJob({
      ...startedJob,
      status: 'COMPLETED',
      stage: 'done',
      progress: 100,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, episode: updated });
  } catch (err: any) {
    CommerceDB.savePodcastJob({
      ...startedJob,
      status: 'FAILED',
      stage: 'error',
      lastError: err?.message || 'Segment TTS failed',
      updatedAt: new Date().toISOString(),
    });
    return handleRouteError(res, err, 'خطا در تولید صوت بخش.');
  }
});

podcastRouter.post('/admin/episodes/:id/assemble', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  const actor = getActorName(req);
  const existing = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
  if (!existing) {
    return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
  }

  if (req.query.async === 'true' || req.body?.async === true) {
    const job = enqueuePodcastJob({
      episodeId: existing.id,
      articleId: existing.articleId,
      jobType: 'ASSEMBLE_AUDIO',
      priority: 6,
      maxAttempts: 2,
      payload: { actor },
    });
    return res.status(202).json({ success: true, queued: true, job });
  }

  const job = enqueuePodcastJob({
    episodeId: existing.id,
    articleId: existing.articleId,
    jobType: 'ASSEMBLE_AUDIO',
    priority: 6,
    maxAttempts: 2,
    payload: { actor },
  });
  const startedJob = CommerceDB.savePodcastJob({ ...job, status: 'PROCESSING', attempts: 1, stage: 'assembling_wav', progress: 50 });

  try {
    const updated = await assembleEpisodeAudio(existing.id, actor);
    CommerceDB.savePodcastJob({
      ...startedJob,
      status: 'COMPLETED',
      stage: 'done',
      progress: 100,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, episode: updated });
  } catch (err: any) {
    CommerceDB.savePodcastJob({
      ...startedJob,
      status: 'FAILED',
      stage: 'error',
      lastError: err?.message || 'Assembly failed',
      updatedAt: new Date().toISOString(),
    });
    return handleRouteError(res, err, 'خطا در سرهم‌بندی و خروجی صوتی نهایی اپیزود.');
  }
});

// Studio Cover Artwork Generation (Sharp 1400x1400 WebP)
podcastRouter.post('/admin/episodes/:id/cover/generate', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  try {
    const updated = await generateBrandedEpisodeCover(req.params.id, getActorName(req));
    return res.json({ success: true, episode: updated });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در تولید کاور استودیویی اپیزود.');
  }
});

// External Video API Dispatch & Poll
podcastRouter.post('/admin/episodes/:id/video/dispatch', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  try {
    const ep = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!ep) {
      return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
    }
    const settings = getPodcastSettings();
    if (!settings.modules.externalVideoApiEnabled || settings.externalProviders.videoApiProvider === 'NONE') {
      return res.status(400).json({ error: 'ماژول External Video API خاموش یا انتخاب‌نشده است.' });
    }
    const job = enqueuePodcastJob({
      episodeId: ep.id,
      articleId: ep.articleId,
      jobType: 'DISPATCH_VIDEO_API',
      priority: 7,
      payload: { actor: getActorName(req), siteUrl: getSiteUrl(req) },
    });
    if (req.query.async === 'true' || req.body?.async === true) {
      return res.status(202).json({ success: true, queued: true, job });
    }
    const processed = await processNextPodcastJob();
    const updatedEp = CommerceDB.getPodcastEpisodeById(ep.id);
    return res.json({ success: true, job: processed, episode: updatedEp });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در ارسال درخواست تولید ویدئو به API خارجی.');
  }
});

podcastRouter.post('/admin/episodes/:id/video/poll', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  try {
    const ep = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!ep) return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
    if (!ep.videoAsset?.pollUrl) {
      return res.status(400).json({ error: 'آدرس استعلام (Poll URL) برای این اپیزود ثبت نشده است.' });
    }
    const statusRes = await pollExternalVideoApiStatus(ep.videoAsset.pollUrl);
    const nowIso = new Date().toISOString();
    const updated = CommerceDB.savePodcastEpisode({
      ...ep,
      videoAsset: {
        ...ep.videoAsset,
        status: statusRes.status,
        externalUrl: statusRes.videoUrl || ep.videoAsset.externalUrl,
        notes: statusRes.error || ep.videoAsset.notes,
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    });
    return res.json({ success: true, ...statusRes, episode: updated });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در استعلام وضعیت ویدئوی خارجی.');
  }
});

// Publish via RSS.com REST API & YouTube OAuth Data API v3
podcastRouter.post('/admin/episodes/:id/publish/rss-com', requirePermission('podcast.publish', 'APPROVE'), async (req: Request, res: Response) => {
  try {
    const ep = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!ep) return res.status(404).json({ error: 'اپیزود یافت نشد.' });
    const settings = getPodcastSettings();
    const result = await publishEpisodeToRssComApi({
      episode: ep,
      settings,
      siteUrl: getSiteUrl(req),
    });
    const nowIso = new Date().toISOString();
    const updated = CommerceDB.savePodcastEpisode({
      ...ep,
      publications: {
        ...ep.publications,
        rssCom: {
          status: 'API_PUBLISHED',
          externalEpisodeId: result.externalEpisodeId,
          externalUrl: result.externalUrl,
          recordedAt: nowIso,
        },
      },
      updatedAt: nowIso,
    });
    CommerceDB.appendPodcastAuditLog(getActorName(req), 'RSS_COM_API_PUBLISHED', ep.id, result);
    return res.json({ success: true, result, episode: updated });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در انتشار اپیزود روی RSS.com.');
  }
});

podcastRouter.post('/admin/episodes/:id/publish/youtube', requirePermission('podcast.publish', 'APPROVE'), async (req: Request, res: Response) => {
  try {
    const ep = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!ep) return res.status(404).json({ error: 'اپیزود یافت نشد.' });
    const settings = getPodcastSettings();
    const localVideoUrl = String(ep.videoAsset?.videoUrl || req.body?.videoUrl || '').trim();
    if (!localVideoUrl.startsWith('/uploads/podcasts/')) {
      return res.status(400).json({ error: 'برای آپلود خودکار به یوتیوب، ابتدا فایل MP4 اپیزود باید در سیستم آپلود شده باشد.' });
    }
    const filename = localVideoUrl.replace('/uploads/podcasts/', '');
    const baseResolved = path.resolve(podcastsDir);
    const localFilePath = path.resolve(baseResolved, filename);
    if (!localFilePath.startsWith(baseResolved + path.sep)) {
      return res.status(400).json({ error: 'مسیر فایل ویدئو نامعتبر است.' });
    }
    const privacy = (req.body?.privacyStatus || settings.externalProviders.youtubeDefaultPrivacy || 'unlisted') as
      | 'public'
      | 'unlisted'
      | 'private';

    const uploaded = await uploadEpisodeVideoToYouTube({
      episode: ep,
      localVideoFilePath: localFilePath,
      privacyStatus: privacy,
    });

    const nowIso = new Date().toISOString();
    const updated = CommerceDB.savePodcastEpisode({
      ...ep,
      publications: {
        ...ep.publications,
        youtube: {
          ...ep.publications.youtube,
          status: 'API_PUBLISHED',
          videoId: uploaded.videoId,
          videoUrl: uploaded.videoUrl,
          recordedAt: nowIso,
        },
      },
      updatedAt: nowIso,
    });
    CommerceDB.appendPodcastAuditLog(getActorName(req), 'YOUTUBE_API_PUBLISHED', ep.id, uploaded);
    return res.json({ success: true, uploaded, episode: updated });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در آپلود ویدئو به یوتیوب.');
  }
});

podcastRouter.post('/admin/episodes/:id/youtube/privacy', requirePermission('podcast.publish', 'APPROVE'), async (req: Request, res: Response) => {
  try {
    const ep = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!ep || !ep.publications.youtube.videoId) {
      return res.status(404).json({ error: 'شناسه ویدئو یوتیوب برای این اپیزود ثبت نشده است.' });
    }
    const privacy = String(req.body?.privacyStatus || 'unlisted') as 'public' | 'unlisted' | 'private';
    const ok = await setYouTubeVideoPrivacyStatus(ep.publications.youtube.videoId, privacy);
    return res.json({ success: ok, privacyStatus: privacy });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در تغییر وضعیت نمایش ویدئوی یوتیوب.');
  }
});

podcastRouter.post('/admin/episodes/:id/rollback', requirePermission('podcast.publish', 'APPROVE'), (req: Request, res: Response) => {
  try {
    const targetVersion = Number(req.body?.version);
    if (!Number.isFinite(targetVersion) || targetVersion < 1) {
      return res.status(400).json({ error: 'شماره نسخه معتبر برای بازگشت الزامی است.' });
    }
    const restored = rollbackEpisodeRevision(req.params.id, targetVersion, getActorName(req));
    return res.json({ success: true, episode: restored });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در بازگشت به نسخه تاریخی اپیزود.');
  }
});

podcastRouter.get('/admin/episodes/:id/package', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW'), (req: Request, res: Response) => {
  try {
    const episode = CommerceDB.getPodcastEpisodeById(req.params.id) as PodcastEpisode | null;
    if (!episode) {
      return res.status(404).json({ error: 'اپیزود مورد نظر یافت نشد.' });
    }
    const pkg = buildManualPublishingPackage(episode, getSiteUrl(req));
    return res.json({ success: true, package: pkg });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در آماده‌سازی بسته انتشار دستی.');
  }
});

// ============================================================================
// 4. ADMIN JOBS WORKER QUEUE, ANALYTICS, AUDIT LOGS, RSS & BACKUP/RESTORE
// ============================================================================

podcastRouter.get('/admin/jobs', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    return res.json({ success: true, jobs: CommerceDB.listPodcastJobs(200) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت لیست صف کارها.');
  }
});

podcastRouter.post('/admin/jobs/process-next', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (_req: Request, res: Response) => {
  try {
    const processed = await processNextPodcastJob(async (articleId, slug) => {
      const docs = await listAllDocuments('article', true);
      return docs.find((d) => d.id === articleId || d.slug === slug) || null;
    });
    return res.json({ success: true, processed, jobs: CommerceDB.listPodcastJobs(200) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در اجرای کار بعدی صف.');
  }
});

podcastRouter.post('/admin/jobs/:jobId/retry', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), async (req: Request, res: Response) => {
  try {
    const job = CommerceDB.getPodcastJobById(req.params.jobId) as PodcastJobRecord | null;
    if (!job) {
      return res.status(404).json({ error: 'کار مورد نظر در صف یافت نشد.' });
    }
    const nextJob = CommerceDB.savePodcastJob({
      ...job,
      status: 'PENDING',
      stage: 'queued_for_retry',
      attempts: 0,
      lastError: undefined,
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, job: nextJob });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در تلاش مجدد کار.');
  }
});

podcastRouter.post('/admin/jobs/:jobId/cancel', requirePermission(['podcast.produce', 'podcast.publish'], 'EDIT'), (req: Request, res: Response) => {
  try {
    const job = CommerceDB.getPodcastJobById(req.params.jobId) as PodcastJobRecord | null;
    if (!job) {
      return res.status(404).json({ error: 'کار مورد نظر در صف یافت نشد.' });
    }
    const cancelled = CommerceDB.savePodcastJob({
      ...job,
      status: 'CANCELLED',
      stage: 'cancelled_by_admin',
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, job: cancelled });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در لغو کار.');
  }
});

podcastRouter.get('/admin/analytics', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW'), async (_req: Request, res: Response) => {
  try {
    const data = await getPodcastStudioAnalytics();
    return res.json({ success: true, ...data });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت آمار و وضعیت استودیو.');
  }
});

podcastRouter.get('/admin/audit-logs', requirePermission(['podcast.publish', 'settings.system'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    return res.json({ success: true, logs: CommerceDB.listPodcastAuditLogs(200) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در دریافت گزارش ممیزی.');
  }
});

podcastRouter.get('/admin/rss/validate', requirePermission(['podcast.edit', 'podcast.produce', 'podcast.publish'], 'VIEW'), (req: Request, res: Response) => {
  try {
    return res.json({ success: true, ...validatePodcastRssFeed(getSiteUrl(req)) });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در اعتبارسنجی فید RSS.');
  }
});

podcastRouter.get('/admin/backup', requirePermission(['podcast.publish', 'settings.system'], 'VIEW'), (_req: Request, res: Response) => {
  try {
    const backup = exportFullPodcastBackup();
    return res.json({ success: true, backup });
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در تهیه نسخه پشتیبان.');
  }
});

podcastRouter.post('/admin/backup/restore', requirePermission('settings.system', 'APPROVE'), (req: Request, res: Response) => {
  try {
    const payload = req.body?.backup || req.body;
    const result = restorePodcastBackup(payload, getActorName(req));
    return res.json(result);
  } catch (err: any) {
    return handleRouteError(res, err, 'خطا در بازیابی نسخه پشتیبان.');
  }
});
