import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { CommerceDB } from '../db';
import { CryptoVault } from '../cryptoVault';
import { getAdminSigningSecret } from '../security/adminAuth';
import { safeFetchWebhook, validateWebhookUrlAsync } from '../utils/ssrfGuard';
import { maskSecret, getObjectStorageSecrets, saveObjectStorageSecrets } from './objectStorageService';
import type { PodcastEpisode, PodcastSystemSettings } from '../../src/types/podcastStudio';

const PROVIDER_SECRETS_KV_KEY = 'podcast_external_provider_secrets_v1';

export interface PodcastProviderSecrets {
  elevenLabsApiKey?: string;
  videoApiKey?: string;
  videoWebhookSecret?: string;
  rssComApiKey?: string;
  youtubeClientId?: string;
  youtubeClientSecret?: string;
  youtubeAccessToken?: string;
  youtubeRefreshToken?: string;
  youtubeTokenExpiresAt?: number;
  youtubeChannelTitle?: string;
  youtubeChannelId?: string;
}

export function getProviderSecrets(): PodcastProviderSecrets {
  let dbSecrets: PodcastProviderSecrets = {};
  try {
    const raw = CommerceDB.getKvJson(PROVIDER_SECRETS_KV_KEY, null) as { ciphertext?: string } | null;
    if (raw?.ciphertext) {
      dbSecrets = CryptoVault.decryptJson<PodcastProviderSecrets>(raw.ciphertext, {});
    }
  } catch {
    dbSecrets = {};
  }

  return {
    elevenLabsApiKey: (process.env.ELEVENLABS_API_KEY || '').trim() || dbSecrets.elevenLabsApiKey || '',
    videoApiKey: (process.env.VIDEO_API_KEY || '').trim() || dbSecrets.videoApiKey || '',
    videoWebhookSecret: (process.env.VIDEO_API_WEBHOOK_SECRET || '').trim() || dbSecrets.videoWebhookSecret || '',
    rssComApiKey: (process.env.RSS_COM_API_KEY || '').trim() || dbSecrets.rssComApiKey || '',
    youtubeClientId: (process.env.YOUTUBE_CLIENT_ID || '').trim() || dbSecrets.youtubeClientId || '',
    youtubeClientSecret: (process.env.YOUTUBE_CLIENT_SECRET || '').trim() || dbSecrets.youtubeClientSecret || '',
    youtubeAccessToken: dbSecrets.youtubeAccessToken || '',
    youtubeRefreshToken: dbSecrets.youtubeRefreshToken || '',
    youtubeTokenExpiresAt: dbSecrets.youtubeTokenExpiresAt || 0,
    youtubeChannelTitle: dbSecrets.youtubeChannelTitle || '',
    youtubeChannelId: dbSecrets.youtubeChannelId || '',
  };
}

export function saveProviderSecrets(patch: Partial<PodcastProviderSecrets & {
  objectStorageAccessKey?: string;
  objectStorageSecretKey?: string;
}>): void {
  const current = getProviderSecrets();
  const next: PodcastProviderSecrets = { ...current };

  const stringFields: Array<keyof PodcastProviderSecrets> = [
    'elevenLabsApiKey',
    'videoApiKey',
    'videoWebhookSecret',
    'rssComApiKey',
    'youtubeClientId',
    'youtubeClientSecret',
    'youtubeAccessToken',
    'youtubeRefreshToken',
    'youtubeChannelTitle',
    'youtubeChannelId',
  ];
  for (const key of stringFields) {
    const val = patch[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      (next as any)[key] = val.trim();
    }
  }
  if (typeof patch.youtubeTokenExpiresAt === 'number') {
    next.youtubeTokenExpiresAt = patch.youtubeTokenExpiresAt;
  }

  CommerceDB.setKvJson(PROVIDER_SECRETS_KV_KEY, {
    ciphertext: CryptoVault.encryptJson(next),
    updatedAt: new Date().toISOString(),
  });

  if (patch.objectStorageAccessKey || patch.objectStorageSecretKey) {
    saveObjectStorageSecrets({
      accessKeyId: patch.objectStorageAccessKey,
      secretAccessKey: patch.objectStorageSecretKey,
    });
  }
}

export function clearYouTubeOAuthTokens(): void {
  let dbSecrets: PodcastProviderSecrets = {};
  try {
    const raw = CommerceDB.getKvJson(PROVIDER_SECRETS_KV_KEY, null) as { ciphertext?: string } | null;
    if (raw?.ciphertext) {
      dbSecrets = CryptoVault.decryptJson<PodcastProviderSecrets>(raw.ciphertext, {});
    }
  } catch {
    dbSecrets = {};
  }
  delete dbSecrets.youtubeAccessToken;
  delete dbSecrets.youtubeRefreshToken;
  delete dbSecrets.youtubeTokenExpiresAt;
  delete dbSecrets.youtubeChannelId;
  delete dbSecrets.youtubeChannelTitle;
  CommerceDB.setKvJson(PROVIDER_SECRETS_KV_KEY, {
    ciphertext: CryptoVault.encryptJson(dbSecrets),
    updatedAt: new Date().toISOString(),
  });
}

export function getPublicProviderCredentialsStatus(settings: PodcastSystemSettings) {
  const sec = getProviderSecrets();
  const s3 = getObjectStorageSecrets();
  return {
    gemini: {
      configured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      maskedKey: maskSecret(process.env.GEMINI_API_KEY),
    },
    elevenLabs: {
      configured: Boolean(sec.elevenLabsApiKey),
      maskedKey: maskSecret(sec.elevenLabsApiKey),
      voiceId: settings.editorial.elevenLabsVoiceId,
      modelId: settings.editorial.elevenLabsModelId,
    },
    videoApi: {
      configured: Boolean(settings.externalProviders.videoApiEndpoint),
      hasApiKey: Boolean(sec.videoApiKey),
      maskedApiKey: maskSecret(sec.videoApiKey),
      hasWebhookSecret: Boolean(sec.videoWebhookSecret),
      maskedWebhookSecret: maskSecret(sec.videoWebhookSecret),
      endpoint: settings.externalProviders.videoApiEndpoint,
      provider: settings.externalProviders.videoApiProvider,
    },
    rssCom: {
      configured: Boolean(sec.rssComApiKey && settings.externalProviders.rssComPodcastId),
      maskedApiKey: maskSecret(sec.rssComApiKey),
      podcastId: settings.externalProviders.rssComPodcastId,
      baseUrl: settings.externalProviders.rssComApiBaseUrl,
    },
    youtube: {
      oauthConfigured: Boolean(sec.youtubeClientId && sec.youtubeClientSecret),
      connected: Boolean(sec.youtubeRefreshToken || sec.youtubeAccessToken),
      maskedClientId: maskSecret(sec.youtubeClientId),
      channelId: sec.youtubeChannelId || '',
      channelTitle: sec.youtubeChannelTitle || '',
    },
    objectStorage: {
      provider: settings.objectStorage.provider,
      bucket: settings.objectStorage.bucket,
      endpoint: settings.objectStorage.endpoint,
      configured:
        settings.objectStorage.provider === 'LOCAL_DISK' ||
        Boolean(s3.accessKeyId && s3.secretAccessKey && settings.objectStorage.bucket && settings.objectStorage.endpoint),
      maskedAccessKey: maskSecret(s3.accessKeyId),
    },
  };
}

// ============================================================================
// 1. ELEVENLABS TTS ADAPTER
// ============================================================================

export async function testElevenLabsConnection(): Promise<{
  ok: boolean;
  message: string;
  voiceCount?: number;
}> {
  const sec = getProviderSecrets();
  if (!sec.elevenLabsApiKey) {
    return { ok: false, message: 'کلید API سرویس ElevenLabs ثبت نشده است.' };
  }
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': sec.elevenLabsApiKey },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!resp.ok) {
      return { ok: false, message: `پاسخ خطا از ElevenLabs (کد ${resp.status}). کلید را بررسی کنید.` };
    }
    const data = (await resp.json().catch(() => null)) as any;
    const count = Array.isArray(data?.voices) ? data.voices.length : 0;
    return { ok: true, voiceCount: count, message: `اتصال به ElevenLabs برقرار است (${count} صدا در دسترس).` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'خطا در اتصال به ElevenLabs.' };
  } finally {
    clearTimeout(t);
  }
}

export async function synthesizeElevenLabsTts(opts: {
  text: string;
  voiceId: string;
  modelId: string;
}): Promise<{ buffer: Buffer; mimeType: string; ext: 'mp3' | 'wav' }> {
  const sec = getProviderSecrets();
  if (!sec.elevenLabsApiKey) {
    throw new Error('کلید API سرویس ElevenLabs تنظیم نشده است.');
  }
  const safeVoiceId = encodeURIComponent(String(opts.voiceId || '21m00Tcm4TlvDq8ikWAM').trim());
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${safeVoiceId}`;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 30000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'xi-api-key': sec.elevenLabsApiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: opts.text,
        model_id: opts.modelId || 'eleven_multilingual_v2',
        voice_settings: { stability: 0.48, similarity_boost: 0.78 },
      }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`ElevenLabs HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    }
    const arrayBuf = await resp.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: 'audio/mpeg',
      ext: 'mp3',
    };
  } finally {
    clearTimeout(t);
  }
}

// ============================================================================
// 2. EXTERNAL VIDEO API + SIGNED WEBHOOK RECEIVER
// ============================================================================

export async function dispatchExternalVideoApiJob(opts: {
  episode: PodcastEpisode;
  settings: PodcastSystemSettings;
  callbackUrl: string;
  siteUrl: string;
}): Promise<{ externalJobId: string; pollUrl?: string; statusUrl?: string }> {
  const endpoint = String(opts.settings.externalProviders.videoApiEndpoint || '').trim();
  if (!endpoint) {
    throw new Error('آدرس External Video API در تنظیمات عملیات وارد نشده است.');
  }
  const sec = getProviderSecrets();
  const payload = {
    episodeId: opts.episode.id,
    articleSlug: opts.episode.articleSlug,
    title: opts.episode.title,
    audioUrl: opts.episode.audioUrl
      ? `${opts.siteUrl.replace(/\/+$/, '')}${opts.episode.audioUrl}`
      : undefined,
    coverImageUrl: opts.episode.coverImageUrl
      ? (opts.episode.coverImageUrl.startsWith('http')
          ? opts.episode.coverImageUrl
          : `${opts.siteUrl.replace(/\/+$/, '')}${opts.episode.coverImageUrl}`)
      : undefined,
    srtContent: opts.episode.srtContent,
    durationSeconds: opts.episode.durationSeconds,
    webhookUrl: opts.callbackUrl,
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'Gordiyeh-MediaHub/1.0',
  };
  if (sec.videoApiKey) {
    headers.Authorization = `Bearer ${sec.videoApiKey}`;
  }
  if (sec.videoWebhookSecret) {
    headers['X-Webhook-Signature'] = crypto
      .createHmac('sha256', sec.videoWebhookSecret)
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  const resp = await safeFetchWebhook(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    timeoutMs: 15000,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`External Video API HTTP ${resp.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await resp.json().catch(() => ({}))) as any;
  const externalJobId = String(data.jobId || data.id || `extvid_${Date.now()}`);
  const pollUrl = typeof data.pollUrl === 'string' ? data.pollUrl : undefined;
  return { externalJobId, pollUrl, statusUrl: data.statusUrl };
}

export async function pollExternalVideoApiStatus(pollUrl: string): Promise<{
  status: 'WAITING_EXTERNAL' | 'READY' | 'FAILED';
  videoUrl?: string;
  error?: string;
}> {
  const ssrf = await validateWebhookUrlAsync(pollUrl);
  if (!ssrf.isSafe) {
    throw new Error(`SSRF Blocked on poll URL: ${ssrf.reason}`);
  }
  const sec = getProviderSecrets();
  const headers: Record<string, string> = {};
  if (sec.videoApiKey) {
    headers.Authorization = `Bearer ${sec.videoApiKey}`;
  }
  const resp = await safeFetchWebhook(pollUrl, { method: 'GET', headers, timeoutMs: 12000 });
  if (!resp.ok) {
    return { status: 'FAILED', error: `Poll HTTP ${resp.status}` };
  }
  const data = (await resp.json().catch(() => ({}))) as any;
  const rawState = String(data.status || '').toUpperCase();
  if (rawState === 'COMPLETED' || rawState === 'READY' || rawState === 'DONE') {
    return { status: 'READY', videoUrl: data.videoUrl || data.url };
  }
  if (rawState === 'FAILED' || rawState === 'ERROR') {
    return { status: 'FAILED', error: data.error || 'External render failed' };
  }
  return { status: 'WAITING_EXTERNAL' };
}

export function verifyVideoWebhookSignature(req: Request, rawBodyString: string): boolean {
  const sec = getProviderSecrets();
  const configuredSecret = sec.videoWebhookSecret;
  if (!configuredSecret) {
    return false;
  }
  const sigHeader = String(req.headers['x-webhook-signature'] || req.headers['x-gordiyeh-signature'] || '').trim();
  if (sigHeader) {
    const cleaned = sigHeader.replace(/^sha256=/i, '').trim();
    const expectedHex = crypto.createHmac('sha256', configuredSecret).update(rawBodyString).digest('hex');
    if (cleaned.length === expectedHex.length) {
      return crypto.timingSafeEqual(Buffer.from(cleaned, 'hex'), Buffer.from(expectedHex, 'hex'));
    }
  }
  const bearerToken = String(req.headers['x-webhook-secret'] || '').trim();
  if (bearerToken) {
    const a = crypto.createHash('sha256').update(bearerToken).digest();
    const b = crypto.createHash('sha256').update(configuredSecret).digest();
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

// ============================================================================
// 3. YOUTUBE OAUTH 2.0 + DATA API V3
// ============================================================================

export function buildYouTubeCallbackUrl(req: Request): string {
  const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredAppUrl) {
    return `${configuredAppUrl}/api/v1/podcast/oauth/youtube/callback`;
  }
  const host = req.get('host') || 'localhost:3000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  return `${proto}://${host}/api/v1/podcast/oauth/youtube/callback`;
}

export function createSignedYouTubeOAuthState(actorUsername: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: actorUsername,
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getAdminSigningSecret()).update(`yt:${payload}`).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySignedYouTubeOAuthState(state: string): { username: string } | null {
  const parts = String(state || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getAdminSigningSecret()).update(`yt:${payload}`).digest('hex');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return null;
    return { username: String(decoded.u || 'admin') };
  } catch {
    return null;
  }
}

export function getYouTubeOAuthAuthorizeUrl(req: Request, actorUsername: string): {
  authUrl: string;
  redirectUri: string;
} {
  const sec = getProviderSecrets();
  if (!sec.youtubeClientId || !sec.youtubeClientSecret) {
    throw new Error('Client ID و Client Secret یوتیوب (Google Cloud OAuth) تنظیم نشده است.');
  }
  const redirectUri = buildYouTubeCallbackUrl(req);
  const state = createSignedYouTubeOAuthState(actorUsername);
  const params = new URLSearchParams({
    client_id: sec.youtubeClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    scope: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
    ].join(' '),
    state,
  });
  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri,
  };
}

export async function exchangeYouTubeOAuthCode(code: string, redirectUri: string): Promise<{
  channelId: string;
  channelTitle: string;
}> {
  const sec = getProviderSecrets();
  if (!sec.youtubeClientId || !sec.youtubeClientSecret) {
    throw new Error('YouTube OAuth Client ID/Secret not configured.');
  }
  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: sec.youtubeClientId,
      client_secret: sec.youtubeClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  });
  if (!tokenResp.ok) {
    const txt = await tokenResp.text().catch(() => '');
    throw new Error(`YouTube OAuth token exchange failed (${tokenResp.status}): ${txt.slice(0, 180)}`);
  }
  const tokenData = (await tokenResp.json()) as any;
  const expiresAt = Date.now() + Math.max(60, Number(tokenData.expires_in || 3600)) * 1000;

  let channelId = '';
  let channelTitle = '';
  const chResp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (chResp.ok) {
    const chData = (await chResp.json().catch(() => ({}))) as any;
    const item = chData?.items?.[0];
    if (item) {
      channelId = String(item.id || '');
      channelTitle = String(item.snippet?.title || '');
    }
  }

  saveProviderSecrets({
    youtubeAccessToken: tokenData.access_token,
    ...(tokenData.refresh_token ? { youtubeRefreshToken: tokenData.refresh_token } : {}),
    youtubeTokenExpiresAt: expiresAt,
    youtubeChannelId: channelId,
    youtubeChannelTitle: channelTitle,
  });

  return { channelId, channelTitle };
}

async function getValidYouTubeAccessToken(): Promise<string> {
  const sec = getProviderSecrets();
  if (sec.youtubeAccessToken && sec.youtubeTokenExpiresAt && sec.youtubeTokenExpiresAt > Date.now() + 60000) {
    return sec.youtubeAccessToken;
  }
  if (!sec.youtubeRefreshToken || !sec.youtubeClientId || !sec.youtubeClientSecret) {
    throw new Error('حساب یوتیوب متصل نیست یا Refresh Token منقضی شده است.');
  }
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: sec.youtubeClientId,
      client_secret: sec.youtubeClientSecret,
      refresh_token: sec.youtubeRefreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!resp.ok) {
    throw new Error(`خطا در تمدید خودکار توکن یوتیوب (کد ${resp.status}).`);
  }
  const data = (await resp.json()) as any;
  saveProviderSecrets({
    youtubeAccessToken: data.access_token,
    youtubeTokenExpiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000,
  });
  return data.access_token;
}

export async function testYouTubeConnection(): Promise<{ ok: boolean; message: string; channelTitle?: string }> {
  try {
    const token = await getValidYouTubeAccessToken();
    const resp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      return { ok: false, message: `پاسخ خطا از YouTube Data API (کد ${resp.status}).` };
    }
    const data = (await resp.json().catch(() => ({}))) as any;
    const item = data?.items?.[0];
    const title = item?.snippet?.title || 'کانال متصل‌شده';
    return { ok: true, channelTitle: title, message: `اتصال به کانال یوتیوب «${title}» برقرار است.` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'حساب یوتیوب متصل نشده است.' };
  }
}

export async function setYouTubeVideoPrivacyStatus(
  videoId: string,
  privacyStatus: 'public' | 'unlisted' | 'private'
): Promise<boolean> {
  const token = await getValidYouTubeAccessToken();
  const resp = await fetch('https://www.googleapis.com/youtube/v3/videos?part=status', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: videoId,
      status: { privacyStatus },
    }),
  });
  return resp.ok;
}

export async function uploadEpisodeVideoToYouTube(opts: {
  episode: PodcastEpisode;
  localVideoFilePath: string;
  privacyStatus: 'public' | 'unlisted' | 'private';
}): Promise<{ videoId: string; videoUrl: string }> {
  const token = await getValidYouTubeAccessToken();
  const resolved = path.resolve(opts.localVideoFilePath);
  const videoBuffer = await fs.promises.readFile(resolved);

  // Step 1: Initiate YouTube Resumable Upload session
  const initResp = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuffer.length),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify({
        snippet: {
          title: opts.episode.title.slice(0, 95),
          description: `${opts.episode.description || opts.episode.articleTitle}\n\nپادکست رسمی گُردیه`,
          defaultLanguage: 'fa',
          defaultAudioLanguage: 'fa',
        },
        status: {
          privacyStatus: opts.privacyStatus || 'unlisted',
        },
      }),
    }
  );
  if (!initResp.ok) {
    const txt = await initResp.text().catch(() => '');
    throw new Error(`YouTube upload initiation failed (${initResp.status}): ${txt.slice(0, 180)}`);
  }
  const uploadLocation = initResp.headers.get('location');
  if (!uploadLocation) {
    throw new Error('YouTube upload initiation did not return an upload URL.');
  }

  // Step 2: Upload binary buffer
  const putResp = await fetch(uploadLocation, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length),
    },
    body: videoBuffer as any,
  });
  if (!putResp.ok) {
    const txt = await putResp.text().catch(() => '');
    throw new Error(`YouTube binary upload failed (${putResp.status}): ${txt.slice(0, 180)}`);
  }
  const uploaded = (await putResp.json()) as any;
  const videoId = String(uploaded.id || '');
  if (!videoId) {
    throw new Error('YouTube upload succeeded without returning a video ID.');
  }
  return {
    videoId,
    videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

// ============================================================================
// 4. RSS.COM REST API ADAPTER (Optional Plan-Gated + Manual Package Fallback)
// ============================================================================

export async function testRssComConnection(settings: PodcastSystemSettings): Promise<{
  ok: boolean;
  message: string;
}> {
  const sec = getProviderSecrets();
  const baseUrl = String(settings.externalProviders.rssComApiBaseUrl || 'https://api.rss.com/v4').replace(/\/+$/, '');
  const podcastId = String(settings.externalProviders.rssComPodcastId || '').trim();
  if (!sec.rssComApiKey || !podcastId) {
    return {
      ok: false,
      message: 'کلید API یا شناسه پادکست RSS.com ثبت نشده است (حالت بسته انتشار دستی + RSS 2.0 همیشه فعال است).',
    };
  }
  try {
    const resp = await safeFetchWebhook(`${baseUrl}/podcasts/${encodeURIComponent(podcastId)}`, {
      method: 'GET',
      headers: {
        'X-Api-Key': sec.rssComApiKey,
        Authorization: `Bearer ${sec.rssComApiKey}`,
      },
      timeoutMs: 10000,
    });
    if (!resp.ok) {
      return {
        ok: false,
        message: `پاسخ خطا از RSS.com (کد ${resp.status}). ممکن است پلن فعلی RSS.com دسترسی API نداشته باشد؛ از بسته انتشار دستی یا فید RSS 2.0 سایت استفاده کنید.`,
      };
    }
    return { ok: true, message: `اتصال API به پادکست ${podcastId} در RSS.com برقرار شد.` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'خطا در اتصال به RSS.com.' };
  }
}

export async function publishEpisodeToRssComApi(opts: {
  episode: PodcastEpisode;
  settings: PodcastSystemSettings;
  siteUrl: string;
}): Promise<{ externalEpisodeId: string; externalUrl?: string }> {
  const sec = getProviderSecrets();
  const baseUrl = String(opts.settings.externalProviders.rssComApiBaseUrl || 'https://api.rss.com/v4').replace(/\/+$/, '');
  const podcastId = String(opts.settings.externalProviders.rssComPodcastId || '').trim();
  if (!sec.rssComApiKey || !podcastId) {
    throw new Error('کلید API یا شناسه پادکست RSS.com تنظیم نشده است.');
  }
  if (!opts.episode.audioUrl) {
    throw new Error('اپیزود هنوز فایل صوتی نهایی ندارد.');
  }

  const audioPublicUrl = opts.episode.mirroredAudioUrl ||
    `${opts.siteUrl.replace(/\/+$/, '')}${opts.episode.audioUrl}`;

  const resp = await safeFetchWebhook(`${baseUrl}/podcasts/${encodeURIComponent(podcastId)}/episodes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': sec.rssComApiKey,
      Authorization: `Bearer ${sec.rssComApiKey}`,
    },
    body: JSON.stringify({
      title: opts.episode.title,
      description: opts.episode.showNotes || opts.episode.description,
      episode_number: opts.episode.episodeNumber,
      season_number: opts.episode.seasonNumber,
      audio_url: audioPublicUrl,
      duration: opts.episode.durationSeconds,
      guid: opts.episode.publications.rssFeed.guid,
    }),
    timeoutMs: 15000,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`RSS.com API HTTP ${resp.status}: ${errText.slice(0, 180)}`);
  }
  const data = (await resp.json().catch(() => ({}))) as any;
  const externalEpisodeId = String(data.id || data.episode_id || opts.episode.id);
  const externalUrl = typeof data.url === 'string' ? data.url : typeof data.link === 'string' ? data.link : undefined;
  return { externalEpisodeId, externalUrl };
}
