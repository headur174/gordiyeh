import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';
import { CommerceDB } from '../db';
import { podcastsDir, uploadsDir } from '../mediaHandler';
import { withUploadsDirectoryLock } from './uploadsDirectoryLock';
import { mirrorLocalFileToObjectStorage } from './objectStorageService';
import {
  dispatchExternalVideoApiJob,
  publishEpisodeToRssComApi,
  synthesizeElevenLabsTts,
  uploadEpisodeVideoToYouTube,
} from './externalMediaAdapters';
import type { ContentBlock, UnifiedDocument } from '../../src/types/cms';
import type {
  PodcastApprovalStatus,
  PodcastDailyCostPoint,
  PodcastEpisode,
  PodcastEpisodeAuditEntry,
  PodcastEpisodeRevision,
  PodcastExecutionMode,
  PodcastFinancesOverview,
  PodcastJobRecord,
  PodcastJobType,
  PodcastModelCostBreakdown,
  PodcastPronunciationEntry,
  PodcastProviderCostBreakdown,
  PodcastResolvedEpisodeConfig,
  PodcastSegment,
  PodcastStageApproval,
  PodcastStageKey,
  PodcastSyncEvaluation,
  PodcastSystemSettings,
  PodcastUsageLogEntry,
} from '../../src/types/podcastStudio';

const execFileAsync = promisify(execFile);

export const PODCAST_SETTINGS_KV_KEY = 'podcast_studio_settings_v1';
const ALLOWED_TTS_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

export class PodcastServiceError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, message: string, code = 'PODCAST_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const DEFAULT_PRONUNCIATION_DICTIONARY: PodcastPronunciationEntry[] = [
  {
    id: 'pron_gordiyeh',
    term: 'گُردیه',
    spokenForm: 'گُردیِه',
    notes: 'نام برند با تلفظ کشیده‌ی کسره پایانی',
    enabled: true,
  },
  {
    id: 'pron_usbc',
    term: 'USB-C',
    spokenForm: 'یو اِس بی سی',
    notes: 'استاندارد درگاه شارژ و تصویر',
    enabled: true,
  },
  {
    id: 'pron_oled',
    term: 'OLED',
    spokenForm: 'اُ لِد',
    notes: 'فناوری نمایشگر',
    enabled: true,
  },
  {
    id: 'pron_anc',
    term: 'ANC',
    spokenForm: 'اِی اِن سی',
    notes: 'حذف نویز فعال',
    enabled: true,
  },
  {
    id: 'pron_hdr',
    term: 'HDR',
    spokenForm: 'اِچ دی آر',
    notes: 'محدوده دینامیکی بالا',
    enabled: true,
  },
  {
    id: 'pron_wifi',
    term: 'Wi-Fi',
    spokenForm: 'وای‌فای',
    notes: 'شبکه بی‌سیم',
    enabled: true,
  },
  {
    id: 'pron_bluetooth',
    term: 'Bluetooth',
    spokenForm: 'بلوتوث',
    notes: 'اتصال بی‌سیم نزدیک',
    enabled: true,
  },
  {
    id: 'pron_fps',
    term: 'FPS',
    spokenForm: 'فریم بر ثانیه',
    notes: 'نرخ فریم تصویر',
    enabled: true,
  },
];

export const DEFAULT_PODCAST_SETTINGS: PodcastSystemSettings = {
  enabled: true,
  modules: {
    autoGenerateOnPublish: false,
    autoSyncDetection: true,
    aiScriptEnabled: true,
    ttsEnabled: true,
    audioPostProcessEnabled: false,
    subtitlesEnabled: true,
    coverGenerationEnabled: true,
    externalVideoApiEnabled: false,
    rssFeedEnabled: true,
    youtubeSyncEnabled: false,
    storefrontPlayerEnabled: true,
    orphanCleanupEnabled: false,
  },
  defaultStageModes: {
    script: 'HYBRID',
    audio: 'HYBRID',
    subtitles: 'HYBRID',
    cover: 'MANUAL',
    video: 'MANUAL',
    publish: 'MANUAL',
  },
  editorial: {
    showName: 'رادیو گُردیه',
    showDescription:
      'تحلیل صادقانه و کاربردی گجت‌ها، فناوری‌های روز و راهنمای خرید هوشمند از تحریریه گُردیه',
    showArtworkUrl: '/uploads/gordiyeh-podcast-cover.webp',
    authorName: 'تحریریه گُردیه',
    language: 'fa',
    category: 'Technology',
    narratorMode: 'single',
    ttsProvider: 'GEMINI_TTS',
    defaultVoice: 'Kore',
    secondaryVoice: 'Puck',
    defaultScriptModel: 'gemini-4-hydrogen',
    defaultTtsModel: 'gemini-3.8-flash-lite-tts',
    elevenLabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
    elevenLabsModelId: 'eleven_multilingual_v2',
    stylePrompt: 'گوینده مجله تخصصی گجت، لحن گرم، شفاف، محاوره‌ای محترمانه و صادقانه به فارسی معیار ایرانی',
    wordsPerMinute: 125,
    minMinutes: 15,
    targetMinutes: 20,
    maxMinutes: 30,
    enforceMinDurationReview: false,
    introEnabled: true,
    outroEnabled: true,
    introText: 'سلام، به پادکست گُردیه خوش آمدید. در این قسمت قرار است صادقانه و کاربردی درباره‌ی این موضوع گفتگو کنیم.',
    outroText: 'ممنون که تا پایان این قسمت همراه رادیو گُردیه بودید. اگر پرسشی دارید از بخش پشتیبانی سایت با ما در میان بگذارید.',
    outputFormat: 'wav',
  },
  audioProduction: {
    bitrateKbps: 128,
    sampleRateHz: 24000,
    channels: 1,
    loudnessNormalization: true,
    loudnessTargetLufs: -16,
    silenceTrimming: true,
    backgroundMusicUrl: '',
    backgroundVolume: 0.12,
    fadeInSec: 0.4,
    fadeOutSec: 0.8,
    introAudioUrl: '',
    outroAudioUrl: '',
    pauseDurationMs: 450,
  },
  categoryOverrides: {},
  objectStorage: {
    provider: 'LOCAL_DISK',
    endpoint: '',
    region: 'auto',
    bucket: '',
    publicBaseUrl: '',
    mirrorUploads: false,
  },
  pronunciationDictionary: DEFAULT_PRONUNCIATION_DICTIONARY,
  syncThresholds: {
    level1MaxPercent: 3,
    level1MaxWords: 150,
    level2MaxPercent: 10,
    level2MaxWords: 600,
    criticalKeywords: [
      'هشدار',
      'خطر',
      'ایمنی',
      'گارانتی',
      'ولتاژ',
      'وات',
      'ضدآب',
      'آتش‌سوزی',
      'ممنوع',
      'توقف',
    ],
  },
  budget: {
    dailyLimitUsd: 5.0,
    monthlyLimitUsd: 50.0,
    perEpisodeLimitUsd: 1.5,
    warningPercent: 80,
    hardStopOnLimit: true,
    preferEconomyModel: false,
    autoSuspended: false,
    suspendedAt: undefined,
    suspensionReason: undefined,
  },
  externalProviders: {
    videoApiProvider: 'NONE',
    videoApiEndpoint: '',
    rssComPlanMode: 'MANUAL_PACKAGE',
    rssComApiBaseUrl: 'https://api.rss.com/v4',
    rssComPodcastId: '',
    youtubeWorkflowMode: 'MANUAL_RECORD',
    youtubeDefaultPrivacy: 'unlisted',
  },
  updatedAt: new Date().toISOString(),
};

let studioAiClient: GoogleGenAI | null = null;
let studioAiKey = '';
function getStudioAi(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!studioAiClient || studioAiKey !== apiKey) {
    studioAiKey = apiKey;
    studioAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return studioAiClient;
}

let studioTtsClient: GoogleGenAI | null = null;
let studioTtsKey = '';
function getStudioTtsAi(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!studioTtsClient || studioTtsKey !== apiKey) {
    studioTtsKey = apiKey;
    studioTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return studioTtsClient;
}

// ============================================================================
// 1. PERSISTENT SETTINGS & GOVERNANCE CONFIG
// ============================================================================

export function mergePodcastSettings(raw: Partial<PodcastSystemSettings> | null | undefined): PodcastSystemSettings {
  const base = DEFAULT_PODCAST_SETTINGS;
  const r = raw || {};
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : base.enabled,
    modules: { ...base.modules, ...(r.modules || {}) },
    defaultStageModes: { ...base.defaultStageModes, ...(r.defaultStageModes || {}) },
    editorial: { ...base.editorial, ...(r.editorial || {}) },
    audioProduction: { ...base.audioProduction, ...(r.audioProduction || {}) },
    categoryOverrides: r.categoryOverrides && typeof r.categoryOverrides === 'object'
      ? r.categoryOverrides
      : base.categoryOverrides,
    objectStorage: { ...base.objectStorage, ...(r.objectStorage || {}) },
    pronunciationDictionary: Array.isArray(r.pronunciationDictionary)
      ? r.pronunciationDictionary
      : base.pronunciationDictionary,
    syncThresholds: {
      ...base.syncThresholds,
      ...(r.syncThresholds || {}),
      criticalKeywords: Array.isArray(r.syncThresholds?.criticalKeywords)
        ? r.syncThresholds.criticalKeywords
        : base.syncThresholds.criticalKeywords,
    },
    budget: {
      ...base.budget,
      ...(r.budget || {}),
    },
    externalProviders: {
      ...base.externalProviders,
      ...(r.externalProviders || {}),
    },
    updatedAt: r.updatedAt || base.updatedAt,
  };
}

export function getPodcastSettings(): PodcastSystemSettings {
  const stored = CommerceDB.getKvJson(PODCAST_SETTINGS_KV_KEY, null) as Partial<PodcastSystemSettings> | null;
  return mergePodcastSettings(stored);
}

export function savePodcastSettings(
  patch: Partial<PodcastSystemSettings>,
  actor = 'admin'
): PodcastSystemSettings {
  const current = getPodcastSettings();
  const next = mergePodcastSettings({
    ...current,
    ...patch,
    modules: { ...current.modules, ...(patch.modules || {}) },
    defaultStageModes: { ...current.defaultStageModes, ...(patch.defaultStageModes || {}) },
    editorial: { ...current.editorial, ...(patch.editorial || {}) },
    audioProduction: { ...current.audioProduction, ...(patch.audioProduction || {}) },
    categoryOverrides: patch.categoryOverrides !== undefined ? patch.categoryOverrides : current.categoryOverrides,
    objectStorage: { ...current.objectStorage, ...(patch.objectStorage || {}) },
    syncThresholds: { ...current.syncThresholds, ...(patch.syncThresholds || {}) },
    budget: { ...current.budget, ...(patch.budget || {}) },
    externalProviders: { ...current.externalProviders, ...(patch.externalProviders || {}) },
    pronunciationDictionary:
      patch.pronunciationDictionary !== undefined
        ? patch.pronunciationDictionary
        : current.pronunciationDictionary,
    updatedAt: new Date().toISOString(),
  });

  CommerceDB.setKvJson(PODCAST_SETTINGS_KV_KEY, next);
  CommerceDB.appendPodcastAuditLog(actor, 'SETTINGS_UPDATED', null, {
    enabled: next.enabled,
    budget: next.budget,
    dictionaryCount: next.pronunciationDictionary.length,
  });
  return next;
}

/**
 * 3-Level Configuration Inheritance Resolver:
 * Level 1: Global Settings -> Level 2: Category Override -> Level 3: Episode Override
 */
export function resolveEffectiveEpisodeConfig(
  episode: PodcastEpisode,
  settings = getPodcastSettings()
): PodcastResolvedEpisodeConfig {
  const categoryKey = String(episode.articleCategory || 'عمومی').trim();
  const cat = episode.useCategoryOverrides !== false
    ? settings.categoryOverrides[categoryKey] ||
      Object.values(settings.categoryOverrides).find(
        (c) => c.category.trim().toLowerCase() === categoryKey.toLowerCase()
      )
    : undefined;
  const epCustom = !episode.inheritGlobal ? episode.customOverrides || {} : {};

  const pick = <T>(
    epVal: T | undefined,
    catVal: T | undefined,
    globalVal: T
  ): { val: T; src: 'GLOBAL' | 'CATEGORY' | 'EPISODE' } => {
    if (epVal !== undefined && epVal !== '') return { val: epVal, src: 'EPISODE' };
    if (catVal !== undefined && catVal !== '') return { val: catVal, src: 'CATEGORY' };
    return { val: globalVal, src: 'GLOBAL' };
  };

  const stylePrompt = pick(epCustom.stylePrompt, cat?.stylePrompt, settings.editorial.stylePrompt);
  const narratorMode = pick(epCustom.narratorMode, cat?.narratorMode, settings.editorial.narratorMode);
  const ttsProvider = pick(epCustom.ttsProvider, cat?.ttsProvider, settings.editorial.ttsProvider);
  const defaultVoice = pick(epCustom.defaultVoice, cat?.defaultVoice, settings.editorial.defaultVoice);
  const secondaryVoice = pick(epCustom.secondaryVoice, cat?.secondaryVoice, settings.editorial.secondaryVoice);
  const minMinutes = pick(undefined, cat?.minMinutes, settings.editorial.minMinutes);
  const targetMinutes = pick(undefined, cat?.targetMinutes, settings.editorial.targetMinutes);
  const maxMinutes = pick(undefined, cat?.maxMinutes, settings.editorial.maxMinutes);
  const introText = pick(undefined, cat?.introText, settings.editorial.introText);
  const outroText = pick(undefined, cat?.outroText, settings.editorial.outroText);
  const bgMusic = pick(undefined, cat?.backgroundMusicUrl, settings.audioProduction.backgroundMusicUrl || '');

  const stageModes: Record<PodcastStageKey, PodcastExecutionMode> = {
    ...settings.defaultStageModes,
    ...(cat?.defaultStageModes || {}),
    ...(!episode.inheritGlobal ? episode.stageModes : {}),
  };

  return {
    category: categoryKey,
    stylePrompt: stylePrompt.val,
    narratorMode: narratorMode.val,
    ttsProvider: ttsProvider.val,
    defaultVoice: defaultVoice.val,
    secondaryVoice: secondaryVoice.val,
    minMinutes: minMinutes.val,
    targetMinutes: targetMinutes.val,
    maxMinutes: maxMinutes.val,
    introText: introText.val,
    outroText: outroText.val,
    backgroundMusicUrl: bgMusic.val || undefined,
    stageModes,
    sources: {
      stylePrompt: stylePrompt.src,
      narratorMode: narratorMode.src,
      ttsProvider: ttsProvider.src,
      defaultVoice: defaultVoice.src,
      secondaryVoice: secondaryVoice.src,
      minMinutes: minMinutes.src,
      targetMinutes: targetMinutes.src,
      maxMinutes: maxMinutes.src,
      introText: introText.src,
      outroText: outroText.src,
      backgroundMusicUrl: bgMusic.src,
    },
  };
}

export function resetPodcastSettings(actor = 'admin'): PodcastSystemSettings {
  const fresh: PodcastSystemSettings = {
    ...DEFAULT_PODCAST_SETTINGS,
    updatedAt: new Date().toISOString(),
  };
  CommerceDB.setKvJson(PODCAST_SETTINGS_KV_KEY, fresh);
  CommerceDB.appendPodcastAuditLog(actor, 'SETTINGS_RESET_TO_DEFAULT', null, {});
  return fresh;
}

// ============================================================================
// 2. PERSIAN PRONUNCIATION DICTIONARY PIPELINE
// ============================================================================

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function applyPronunciationDictionary(
  text: string,
  entries?: PodcastPronunciationEntry[]
): {
  text: string;
  replacementsApplied: Array<{ term: string; spokenForm: string; count: number }>;
} {
  let output = String(text || '');
  const list = (entries || getPodcastSettings().pronunciationDictionary || [])
    .filter((e) => e && e.enabled !== false && e.term.trim() && e.spokenForm.trim())
    .sort((a, b) => b.term.trim().length - a.term.trim().length);

  const applied: Array<{ term: string; spokenForm: string; count: number }> = [];

  for (const entry of list) {
    const term = entry.term.trim();
    const spoken = entry.spokenForm.trim();
    if (!term || term === spoken) continue;

    const isAsciiToken = /^[A-Za-z0-9._+-]+$/.test(term);
    const pattern = isAsciiToken
      ? new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(term)}(?![A-Za-z0-9])`, 'gi')
      : new RegExp(escapeRegExp(term), 'g');

    let count = 0;
    output = output.replace(pattern, () => {
      count += 1;
      return spoken;
    });

    if (count > 0) {
      applied.push({ term, spokenForm: spoken, count });
    }
  }

  return { text: output, replacementsApplied: applied };
}

export function previewPronunciation(
  rawText: string,
  overrideEntries?: PodcastPronunciationEntry[]
) {
  const { text, replacementsApplied } = applyPronunciationDictionary(rawText, overrideEntries);
  return {
    originalText: rawText,
    normalizedText: text,
    replacementsApplied,
    entryCount: (overrideEntries || getPodcastSettings().pronunciationDictionary).length,
  };
}

// ============================================================================
// 3. ESTIMATED COST, BUDGET GOVERNANCE & AUTO-SUSPENSION
// ============================================================================

export function estimateModelCallCostUsd(model: string, inputUnits: number, outputUnits: number): number {
  const m = String(model || '').toLowerCase();
  // Transparent estimated rates (USD per 1k chars / equivalent units)
  let inRatePer1k = 0.00015;
  let outRatePer1k = 0.0006;

  if (m.includes('3.8-flash-tts')) {
    inRatePer1k = 0.004;
    outRatePer1k = 0.012;
  } else if (m.includes('3.8-flash-lite-tts')) {
    inRatePer1k = 0.0015;
    outRatePer1k = 0.005;
  } else if (m.includes('3.1-flash-lite')) {
    inRatePer1k = 0.00008;
    outRatePer1k = 0.0003;
  } else if (m.includes('4-hydrogen')) {
    inRatePer1k = 0.00015;
    outRatePer1k = 0.0006;
  }

  const est = (Math.max(0, inputUnits) / 1000) * inRatePer1k + (Math.max(0, outputUnits) / 1000) * outRatePer1k;
  return Number(Math.max(0.0001, est).toFixed(6));
}

export function assertBudgetAndModuleAllowed(
  taskType: 'script' | 'tts' | 'subtitles' | 'sync',
  episodeId: string | undefined,
  estimatedCostUsd: number,
  actor = 'admin'
): PodcastSystemSettings {
  const settings = getPodcastSettings();
  if (!settings.enabled) {
    throw new PodcastServiceError(
      403,
      'سیستم پادکست و رسانه در تنظیمات سراسری غیرفعال است.',
      'PODCAST_SYSTEM_DISABLED'
    );
  }
  if (taskType === 'script' && !settings.modules.aiScriptEnabled) {
    throw new PodcastServiceError(
      403,
      'ماژول تولید هوشمند اسکریپت در تنظیمات غیرفعال شده است. می‌توانید متن را به‌صورت دستی ثبت کنید.',
      'MODULE_AI_SCRIPT_DISABLED'
    );
  }
  if (taskType === 'tts' && !settings.modules.ttsEnabled) {
    throw new PodcastServiceError(
      403,
      'ماژول تبدیل متن به صوت (TTS) در تنظیمات غیرفعال شده است. می‌توانید فایل صوتی را دستی آپلود کنید.',
      'MODULE_TTS_DISABLED'
    );
  }

  if (settings.budget.autoSuspended) {
    throw new PodcastServiceError(
      402,
      settings.budget.suspensionReason ||
        'تولید خودکار به دلیل عبور از سقف بودجه به‌صورت خودکار متوقف (تعلیق) شده است. از بخش مدیریت مالی و حاکمیت ناظر بررسی کنید.',
      'BUDGET_AUTO_SUSPENDED'
    );
  }

  const spend = CommerceDB.getPodcastSpendSummary(episodeId);
  const projectedDaily = spend.dailyUsd + estimatedCostUsd;
  const projectedMonthly = spend.monthlyUsd + estimatedCostUsd;
  const projectedEpisode = spend.episodeUsd + estimatedCostUsd;

  let breachedReason = '';
  if (settings.budget.dailyLimitUsd > 0 && projectedDaily > settings.budget.dailyLimitUsd) {
    breachedReason = `سقف بودجه روزانه (${settings.budget.dailyLimitUsd.toFixed(2)} دلار) تکمیل شده است (مصرف امروز: ${spend.dailyUsd.toFixed(4)} دلار).`;
  } else if (settings.budget.monthlyLimitUsd > 0 && projectedMonthly > settings.budget.monthlyLimitUsd) {
    breachedReason = `سقف بودجه ماهانه (${settings.budget.monthlyLimitUsd.toFixed(2)} دلار) تکمیل شده است (مصرف ماه: ${spend.monthlyUsd.toFixed(4)} دلار).`;
  } else if (
    episodeId &&
    settings.budget.perEpisodeLimitUsd > 0 &&
    projectedEpisode > settings.budget.perEpisodeLimitUsd
  ) {
    breachedReason = `سقف هزینه برای هر اپیزود (${settings.budget.perEpisodeLimitUsd.toFixed(2)} دلار) پر شده است.`;
  }

  if (breachedReason) {
    if (settings.budget.hardStopOnLimit) {
      const updatedBudget = {
        ...settings.budget,
        autoSuspended: true,
        suspendedAt: new Date().toISOString(),
        suspensionReason: breachedReason,
      };
      savePodcastSettings({ budget: updatedBudget }, actor);
      CommerceDB.appendPodcastAuditLog(actor, 'BUDGET_AUTO_SUSPENDED', episodeId || null, {
        reason: breachedReason,
        projectedDaily,
        projectedMonthly,
      });
      throw new PodcastServiceError(402, `${breachedReason} سیستم به‌صورت خودکار تعلیق شد.`, 'BUDGET_LIMIT_EXCEEDED');
    }
  }

  return settings;
}

export function recordPodcastApiUsage(params: {
  episodeId?: string;
  articleId?: string;
  provider: string;
  model: string;
  task: string;
  inputUnits: number;
  outputUnits: number;
  estimatedCostUsd?: number;
}) {
  const cost =
    typeof params.estimatedCostUsd === 'number'
      ? params.estimatedCostUsd
      : estimateModelCallCostUsd(params.model, params.inputUnits, params.outputUnits);
  const entry: PodcastUsageLogEntry = {
    id: `pusg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    episodeId: params.episodeId || 'general',
    articleId: params.articleId || 'general',
    provider: params.provider,
    model: params.model,
    task: params.task,
    inputUnits: Math.max(0, Math.round(params.inputUnits || 0)),
    outputUnits: Math.max(0, Math.round(params.outputUnits || 0)),
    estimatedCostUsd: Number(cost.toFixed(6)),
    isEstimate: true,
    createdAt: new Date().toISOString(),
  };
  CommerceDB.appendPodcastUsageLog(entry);
  return entry;
}

export function getFinancesAndGovernanceOverview(): PodcastFinancesOverview {
  const settings = getPodcastSettings();
  const spend = CommerceDB.getPodcastSpendSummary();
  const logs = CommerceDB.listPodcastUsageLogs(500) as PodcastUsageLogEntry[];

  const byProviderMap = new Map<string, PodcastProviderCostBreakdown>();
  const byModelMap = new Map<string, PodcastModelCostBreakdown>();
  const byDayMap = new Map<string, PodcastDailyCostPoint>();
  let totalAllTimeUsd = 0;

  for (const log of logs) {
    totalAllTimeUsd += Number(log.estimatedCostUsd || 0);

    const pKey = log.provider || 'unknown';
    const existingP = byProviderMap.get(pKey) || {
      provider: pKey,
      callCount: 0,
      inputUnits: 0,
      outputUnits: 0,
      estimatedCostUsd: 0,
      lastUsedAt: log.createdAt,
    };
    existingP.callCount += 1;
    existingP.inputUnits += Number(log.inputUnits || 0);
    existingP.outputUnits += Number(log.outputUnits || 0);
    existingP.estimatedCostUsd = Number((existingP.estimatedCostUsd + Number(log.estimatedCostUsd || 0)).toFixed(6));
    if (!existingP.lastUsedAt || log.createdAt > existingP.lastUsedAt) {
      existingP.lastUsedAt = log.createdAt;
    }
    byProviderMap.set(pKey, existingP);

    const mKey = `${pKey}::${log.model || 'unknown'}`;
    const existingM = byModelMap.get(mKey) || {
      provider: pKey,
      model: log.model || 'unknown',
      callCount: 0,
      inputUnits: 0,
      outputUnits: 0,
      estimatedCostUsd: 0,
    };
    existingM.callCount += 1;
    existingM.inputUnits += Number(log.inputUnits || 0);
    existingM.outputUnits += Number(log.outputUnits || 0);
    existingM.estimatedCostUsd = Number((existingM.estimatedCostUsd + Number(log.estimatedCostUsd || 0)).toFixed(6));
    byModelMap.set(mKey, existingM);

    const dayKey = String(log.createdAt || '').slice(0, 10);
    if (dayKey) {
      const d = byDayMap.get(dayKey) || { date: dayKey, callCount: 0, estimatedCostUsd: 0 };
      d.callCount += 1;
      d.estimatedCostUsd = Number((d.estimatedCostUsd + Number(log.estimatedCostUsd || 0)).toFixed(6));
      byDayMap.set(dayKey, d);
    }
  }

  // Fill last 10 calendar days cleanly so Recharts displays smooth trend
  const dailyTrend: PodcastDailyCostPoint[] = [];
  for (let offset = 9; offset >= 0; offset--) {
    const dt = new Date(Date.now() - offset * 86400_000);
    const key = dt.toISOString().slice(0, 10);
    dailyTrend.push(byDayMap.get(key) || { date: key, callCount: 0, estimatedCostUsd: 0 });
  }

  const dailyPct =
    settings.budget.dailyLimitUsd > 0
      ? Math.min(100, Math.round((spend.dailyUsd / settings.budget.dailyLimitUsd) * 100))
      : 0;
  const monthlyPct =
    settings.budget.monthlyLimitUsd > 0
      ? Math.min(100, Math.round((spend.monthlyUsd / settings.budget.monthlyLimitUsd) * 100))
      : 0;

  return {
    spend: {
      dailyUsd: Number(spend.dailyUsd.toFixed(6)),
      monthlyUsd: Number(spend.monthlyUsd.toFixed(6)),
      totalAllTimeUsd: Number(totalAllTimeUsd.toFixed(6)),
      totalCalls: logs.length,
    },
    budget: settings.budget,
    dailyPercent: dailyPct,
    monthlyPercent: monthlyPct,
    warningActive:
      dailyPct >= settings.budget.warningPercent || monthlyPct >= settings.budget.warningPercent,
    autoSuspended: Boolean(settings.budget.autoSuspended),
    byProvider: Array.from(byProviderMap.values()).sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd),
    byModel: Array.from(byModelMap.values()).sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd),
    dailyTrend,
    recentLogs: logs.slice(0, 40),
    isEstimateNotice:
      'تمامی ارقام هزینه به دلار برآوردی (Estimated) بر اساس حجم کاراکتر و تعرفه تقریبی مدل‌ها هستند و صورت‌حساب قطعی ارائه‌دهنده محسوب نمی‌شوند.',
  };
}

// ============================================================================
// 4. DETERMINISTIC ARTICLE–PODCAST FINGERPRINT & 4-LEVEL SYNC ENGINE
// ============================================================================

export interface ExtractedArticleSection {
  sectionKey: string;
  heading: string;
  text: string;
  sectionHash: string;
}

function stripHtmlTags(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf-8').digest('hex');
}

export function extractMeaningfulArticleSections(doc: Pick<UnifiedDocument, 'title' | 'blocks' | 'derivedPlainText'>): {
  sections: ExtractedArticleSection[];
  fingerprint: string;
  fullText: string;
} {
  const blocks: ContentBlock[] = Array.isArray(doc.blocks) ? doc.blocks : [];
  const sections: ExtractedArticleSection[] = [];

  let currentHeading = doc.title?.trim() || 'مقدمه مقاله';
  let currentKey = 'intro';
  let bufferParts: string[] = [doc.title?.trim() || ''];

  const flushSection = () => {
    const clean = bufferParts.join(' ').replace(/\s+/g, ' ').trim();
    if (clean) {
      sections.push({
        sectionKey: currentKey,
        heading: currentHeading,
        text: clean,
        sectionHash: sha256(`${currentHeading}::${clean}`),
      });
    }
    bufferParts = [];
  };

  let hIdx = 0;
  for (const b of blocks) {
    if (!b) continue;
    if (b.type === 'heading') {
      if (b.level === 2) {
        flushSection();
        hIdx += 1;
        currentHeading = stripHtmlTags(b.text) || `بخش ${hIdx}`;
        currentKey = b.id || `h2_${hIdx}`;
      } else {
        bufferParts.push(stripHtmlTags(b.text));
      }
    } else if (b.type === 'paragraph') {
      bufferParts.push(stripHtmlTags(b.html));
    } else if (b.type === 'list' && Array.isArray(b.items)) {
      bufferParts.push(b.items.map((it) => stripHtmlTags(it)).join('؛ '));
    } else if (b.type === 'callout') {
      bufferParts.push(`${stripHtmlTags(b.title || '')} ${stripHtmlTags(b.text || '')}`.trim());
    }
    // Note: image alt/caption cosmetic blocks, product_card prices, SEO fields, cover styles, slug, and podcastConfig are intentionally ignored
  }

  flushSection();

  if (sections.length === 0 && doc.derivedPlainText) {
    const fallbackText = stripHtmlTags(doc.derivedPlainText);
    sections.push({
      sectionKey: 'intro',
      heading: doc.title || 'متن مقاله',
      text: fallbackText,
      sectionHash: sha256(fallbackText),
    });
  }

  const canonicalPayload = sections.map((s) => `${s.sectionKey}|${s.sectionHash}`).join('\n');
  const fingerprint = sha256(canonicalPayload);
  const fullText = sections.map((s) => `${s.heading}. ${s.text}`).join('\n');

  return { sections, fingerprint, fullText };
}

function tokenizeWords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[،؛:.!؟()«»"']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function computeWordDiffCount(oldText: string, newText: string): { changedWords: number; totalWords: number; percent: number } {
  const oldTokens = tokenizeWords(oldText);
  const newTokens = tokenizeWords(newText);

  const oldMap = new Map<string, number>();
  for (const t of oldTokens) oldMap.set(t, (oldMap.get(t) || 0) + 1);

  const newMap = new Map<string, number>();
  for (const t of newTokens) newMap.set(t, (newMap.get(t) || 0) + 1);

  const allKeys = new Set([...oldMap.keys(), ...newMap.keys()]);
  let diffSum = 0;
  for (const k of allKeys) {
    diffSum += Math.abs((oldMap.get(k) || 0) - (newMap.get(k) || 0));
  }

  // Approximate symmetrical word edits (1 replacement changes 1 old + 1 new => average / 1.5 bounded)
  const changedWords = Math.ceil(diffSum / 2);
  const totalWords = Math.max(1, oldTokens.length, newTokens.length);
  const percent = Number(((changedWords / totalWords) * 100).toFixed(2));
  return { changedWords, totalWords, percent };
}

export function evaluateArticleSyncWithEpisode(
  doc: UnifiedDocument,
  episode: PodcastEpisode,
  settings = getPodcastSettings()
): { evaluation: PodcastSyncEvaluation; newSections: ExtractedArticleSection[]; newFingerprint: string } {
  const { sections: newSections, fingerprint: newFingerprint, fullText: newFullText } =
    extractMeaningfulArticleSections(doc);

  const prevVersion = episode.articleVersion || 1;
  const newVersion = doc.version || 1;
  const nowIso = new Date().toISOString();

  if (episode.contentFingerprint === newFingerprint) {
    return {
      newSections,
      newFingerprint,
      evaluation: {
        previousFingerprint: episode.contentFingerprint,
        newFingerprint,
        previousArticleVersion: prevVersion,
        newArticleVersion: newVersion,
        changedWords: 0,
        changedPercent: 0,
        changedSectionKeys: [],
        level: 0,
        recommendedAction: 'NO_ACTION',
        reason: 'تغییرات مقاله فقط در بخش متادیتا، سئو، کاور یا تنظیمات بوده و متن معنادار تغییری نکرده است (سطح ۰).',
        evaluatedAt: nowIso,
      },
    };
  }

  const prevSegMap = new Map(episode.segments.map((s) => [s.sectionKey, s]));
  const changedSectionKeys: string[] = [];
  for (const sec of newSections) {
    const prevSeg = prevSegMap.get(sec.sectionKey);
    if (!prevSeg || prevSeg.sectionHash !== sec.sectionHash) {
      changedSectionKeys.push(sec.sectionKey);
    }
  }
  const newKeySet = new Set(newSections.map((s) => s.sectionKey));
  for (const seg of episode.segments) {
    if (!newKeySet.has(seg.sectionKey)) {
      changedSectionKeys.push(seg.sectionKey);
    }
  }

  const oldSnapshotText = episode.segments.map((s) => `${s.heading}. ${s.scriptText}`).join('\n');
  const diff = computeWordDiffCount(oldSnapshotText, newFullText);

  // Check if any critical safety/spec keyword was introduced/modified in changed sections
  const changedTextLower = newSections
    .filter((s) => changedSectionKeys.includes(s.sectionKey))
    .map((s) => s.text.toLowerCase())
    .join(' ');
  const criticalTriggered = settings.syncThresholds.criticalKeywords.find((kw) =>
    changedTextLower.includes(kw.toLowerCase())
  );

  // Level 1: minor typo/punctuation/wording tweak
  if (
    !criticalTriggered &&
    diff.percent <= settings.syncThresholds.level1MaxPercent &&
    diff.changedWords <= settings.syncThresholds.level1MaxWords
  ) {
    return {
      newSections,
      newFingerprint,
      evaluation: {
        previousFingerprint: episode.contentFingerprint,
        newFingerprint,
        previousArticleVersion: prevVersion,
        newArticleVersion: newVersion,
        changedWords: diff.changedWords,
        changedPercent: diff.percent,
        changedSectionKeys,
        level: 1,
        recommendedAction: 'METADATA_ONLY',
        reason: `ویرایش جزئی (${diff.changedWords} کلمه / ${diff.percent}٪) پایین‌تر از آستانه بازتولید است؛ نسخه صوتی فعلی حفظ می‌شود (سطح ۱).`,
        evaluatedAt: nowIso,
      },
    };
  }

  // Level 2: localized to 1–2 sections and within level2 limits (unless critical safety keyword added)
  const structureAddedOrRemoved =
    newSections.length !== episode.segments.length && Math.abs(newSections.length - episode.segments.length) > 1;
  if (
    !criticalTriggered &&
    !structureAddedOrRemoved &&
    changedSectionKeys.length > 0 &&
    changedSectionKeys.length <= 2 &&
    diff.percent <= settings.syncThresholds.level2MaxPercent &&
    diff.changedWords <= settings.syncThresholds.level2MaxWords
  ) {
    return {
      newSections,
      newFingerprint,
      evaluation: {
        previousFingerprint: episode.contentFingerprint,
        newFingerprint,
        previousArticleVersion: prevVersion,
        newArticleVersion: newVersion,
        changedWords: diff.changedWords,
        changedPercent: diff.percent,
        changedSectionKeys,
        level: 2,
        recommendedAction: 'PARTIAL_SEGMENTS',
        reason: `تغییر موضعی در ${changedSectionKeys.length} بخش (${diff.changedWords} کلمه / ${diff.percent}٪). فقط بخش‌های تغییرکرده نیازمند بازتولید هستند (سطح ۲).`,
        evaluatedAt: nowIso,
      },
    };
  }

  // Level 3: major editorial change or critical factual/safety update
  return {
    newSections,
    newFingerprint,
    evaluation: {
      previousFingerprint: episode.contentFingerprint,
      newFingerprint,
      previousArticleVersion: prevVersion,
      newArticleVersion: newVersion,
      changedWords: diff.changedWords,
      changedPercent: diff.percent,
      changedSectionKeys,
      criticalKeywordTriggered: criticalTriggered,
      level: 3,
      recommendedAction: 'FULL_REBUILD',
      reason: criticalTriggered
        ? `تغییر حاوی کلیدواژه حساس ایمنی/فنی («${criticalTriggered}») شناسایی شد؛ بازبینی و بازتولید کامل توصیه می‌شود (سطح ۳).`
        : `تغییر عمده در مقاله (${diff.changedWords} کلمه / ${diff.percent}٪ در ${changedSectionKeys.length} بخش) شناسایی شد (سطح ۳).`,
      evaluatedAt: nowIso,
    },
  };
}

// ============================================================================
// 5. EPISODE CREATION, MANUAL WORKFLOW & STAGES
// ============================================================================

function makeDefaultApproval(actor = 'system'): PodcastStageApproval {
  return {
    status: 'DRAFT',
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
}

function buildInitialSegmentsFromArticle(doc: UnifiedDocument, settings: PodcastSystemSettings): PodcastSegment[] {
  const { sections } = extractMeaningfulArticleSections(doc);
  const wpm = Math.max(80, settings.editorial.wordsPerMinute || 125);
  const nowIso = new Date().toISOString();

  return sections.map((sec, idx) => {
    const words = sec.text.split(/\s+/).filter(Boolean).length;
    const estSeconds = Math.max(15, Math.round((words / wpm) * 60));
    return {
      id: `seg_${idx + 1}_${sec.sectionKey.slice(0, 14)}`,
      order: idx,
      heading: sec.heading,
      sectionKey: sec.sectionKey,
      sectionHash: sec.sectionHash,
      scriptText: sec.text,
      estimatedSeconds: estSeconds,
      actualSeconds: 0,
      status: 'PENDING',
      qaStatus: 'UNCHECKED',
      updatedAt: nowIso,
    };
  });
}

export function createEpisodeFromArticle(
  doc: UnifiedDocument,
  actor = 'admin'
): PodcastEpisode {
  const existing = CommerceDB.getPodcastEpisodeByArticleId(doc.id) as PodcastEpisode | null;
  if (existing) {
    return existing;
  }

  const settings = getPodcastSettings();
  const { fingerprint } = extractMeaningfulArticleSections(doc);
  const allEpisodes = CommerceDB.listPodcastEpisodes() as PodcastEpisode[];
  const nextEpNumber = allEpisodes.reduce((max, e) => Math.max(max, Number(e.episodeNumber || 0)), 0) + 1;
  const nowIso = new Date().toISOString();

  const categoryName = String((doc as any).category || settings.editorial.category || 'عمومی').trim();
  const catOverride = settings.categoryOverrides[categoryName];

  const episode: PodcastEpisode = {
    id: `pep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    articleId: doc.id,
    articleSlug: doc.slug,
    articleTitle: doc.title,
    articleCategory: categoryName,
    articleVersion: doc.version || 1,
    contentFingerprint: fingerprint,
    episodeNumber: nextEpNumber,
    seasonNumber: 1,
    version: 1,
    title: doc.title,
    description: doc.seoDescription || doc.derivedPlainText?.slice(0, 220) || doc.title,
    showNotes: doc.derivedPlainText?.slice(0, 800) || '',
    inheritGlobal: true,
    useCategoryOverrides: true,
    scriptLocked: false,
    stageModes: { ...settings.defaultStageModes, ...(catOverride?.defaultStageModes || {}) },
    approvals: {
      script: makeDefaultApproval(actor),
      audio: makeDefaultApproval(actor),
      video: makeDefaultApproval(actor),
      publish: makeDefaultApproval(actor),
    },
    segments: buildInitialSegmentsFromArticle(doc, settings),
    audioUrl: doc.podcastAudioUrl || undefined,
    audioFormat: doc.podcastAudioUrl?.endsWith('.mp3') ? 'mp3' : 'wav',
    durationSeconds: 0,
    fileSizeBytes: 0,
    audioQaStatus: 'UNCHECKED',
    coverImageUrl: doc.coverImage || settings.editorial.showArtworkUrl,
    transcriptText: doc.podcastConfig?.script || '',
    videoAsset: {
      mode: 'NONE',
      status: 'NOT_STARTED',
    },
    publications: {
      website: {
        enabled: true,
        status: doc.podcastAudioUrl ? 'PUBLISHED' : 'DRAFT',
      },
      rssFeed: {
        included: true,
        guid: `gordiyeh-ep-${doc.id}`,
      },
      rssCom: {
        status: 'NOT_PUBLISHED',
      },
      youtube: {
        status: 'NOT_PUBLISHED',
        revisionPolicy: 'KEEP_PUBLIC',
      },
    },
    revisions: [],
    auditTrail: [
      {
        id: `paud_${Date.now()}`,
        timestamp: nowIso,
        actor,
        mode: 'MANUAL',
        stage: 'sync',
        action: 'EPISODE_INITIALIZED',
        details: `اپیزود شماره ${nextEpNumber} از مقاله «${doc.title}» ایجاد شد.`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return CommerceDB.savePodcastEpisode(episode) as PodcastEpisode;
}

export function evaluateAndRecordArticleSync(doc: UnifiedDocument, actor = 'cms-sync'): PodcastEpisode | null {
  if (!doc || doc.kind !== 'article') return null;
  const settings = getPodcastSettings();
  if (!settings.enabled || !settings.modules.autoSyncDetection) return null;

  const existing = CommerceDB.getPodcastEpisodeByArticleId(doc.id) as PodcastEpisode | null;
  if (!existing) {
    if (doc.status === 'PUBLISHED' && settings.modules.autoGenerateOnPublish) {
      return createEpisodeFromArticle(doc, actor);
    }
    return null;
  }

  const { evaluation, newSections, newFingerprint } = evaluateArticleSyncWithEpisode(doc, existing, settings);
  const nowIso = new Date().toISOString();

  // Level 0: metadata-only edit -> update articleSlug/articleVersion cleanly, ZERO regeneration or loop!
  if (evaluation.level === 0) {
    const updated: PodcastEpisode = {
      ...existing,
      articleSlug: doc.slug,
      articleVersion: doc.version || existing.articleVersion,
      syncEvaluation: evaluation,
      updatedAt: nowIso,
    };
    return CommerceDB.savePodcastEpisode(updated) as PodcastEpisode;
  }

  // Respect scriptLocked & MANUAL uploaded assets: mark STALE without destroying user edits!
  const changedSet = new Set(evaluation.changedSectionKeys);
  const nextSegments = existing.segments.map((seg) => {
    const matchedSection = newSections.find((s) => s.sectionKey === seg.sectionKey);
    if (!changedSet.has(seg.sectionKey)) {
      return seg;
    }
    const nextStatus = evaluation.level === 1 ? seg.status : ('STALE' as const);
    return {
      ...seg,
      sectionHash: matchedSection?.sectionHash || seg.sectionHash,
      // Only update scriptText if script isn't locked AND evaluation isn't minor
      scriptText: !existing.scriptLocked && evaluation.level >= 2 && matchedSection
        ? matchedSection.text
        : seg.scriptText,
      status: nextStatus,
      updatedAt: nowIso,
    };
  });

  // Add any brand-new sections appended to the article
  const existingKeys = new Set(nextSegments.map((s) => s.sectionKey));
  newSections.forEach((sec, idx) => {
    if (!existingKeys.has(sec.sectionKey)) {
      nextSegments.push({
        id: `seg_new_${Date.now()}_${idx}`,
        order: nextSegments.length,
        heading: sec.heading,
        sectionKey: sec.sectionKey,
        sectionHash: sec.sectionHash,
        scriptText: sec.text,
        estimatedSeconds: Math.max(15, Math.round((sec.text.split(/\s+/).length / 125) * 60)),
        actualSeconds: 0,
        status: 'PENDING',
        qaStatus: 'UNCHECKED',
        updatedAt: nowIso,
      });
    }
  });

  const auditEntry: PodcastEpisodeAuditEntry = {
    id: `paud_${Date.now()}`,
    timestamp: nowIso,
    actor,
    mode: 'SYSTEM',
    stage: 'sync',
    action: `ARTICLE_SYNC_LEVEL_${evaluation.level}`,
    details: evaluation.reason,
  };

  const updatedEp: PodcastEpisode = {
    ...existing,
    articleSlug: doc.slug,
    articleTitle: doc.title,
    articleVersion: doc.version || existing.articleVersion,
    contentFingerprint: newFingerprint,
    segments: nextSegments,
    syncEvaluation: evaluation,
    auditTrail: [auditEntry, ...existing.auditTrail].slice(0, 60),
    updatedAt: nowIso,
  };

  CommerceDB.appendPodcastAuditLog(actor, `SYNC_LEVEL_${evaluation.level}`, existing.id, {
    changedWords: evaluation.changedWords,
    changedPercent: evaluation.changedPercent,
    action: evaluation.recommendedAction,
  });

  return CommerceDB.savePodcastEpisode(updatedEp) as PodcastEpisode;
}

// ============================================================================
// 6. AI SCRIPT GENERATION & SEGMENT TTS (OPTIONAL, BUDGET-GUARDED)
// ============================================================================

export async function generateScriptForEpisode(
  episodeId: string,
  doc: UnifiedDocument | null,
  actor = 'admin'
): Promise<PodcastEpisode> {
  const episode = CommerceDB.getPodcastEpisodeById(episodeId) as PodcastEpisode | null;
  if (!episode) {
    throw new PodcastServiceError(404, 'اپیزود مورد نظر یافت نشد.', 'EPISODE_NOT_FOUND');
  }
  if (episode.scriptLocked) {
    throw new PodcastServiceError(
      409,
      'متن این اپیزود قفل تحریریه (Script Locked) دارد و امکان بازنویسی خودکار آن وجود ندارد.',
      'SCRIPT_LOCKED'
    );
  }
  if (episode.stageModes.script === 'MANUAL') {
    throw new PodcastServiceError(
      400,
      'حالت اجرای مرحله متن برای این اپیزود روی «دستی (MANUAL)» تنظیم شده است. برای تولید هوشمند، وضعیت مرحله را به API یا ترکیبی تغییر دهید.',
      'STAGE_MODE_MANUAL'
    );
  }

  const ai = getStudioAi();
  if (!ai) {
    throw new PodcastServiceError(
      503,
      'کلید سرویس هوش مصنوعی روی سرور تنظیم نشده است. می‌توانید سناریو را به‌صورت کامل در همین پنل به‌شکل دستی بنویسید.',
      'GEMINI_UNCONFIGURED'
    );
  }

  const sourceText = doc ? extractMeaningfulArticleSections(doc).fullText : episode.segments.map((s) => `${s.heading}\n${s.scriptText}`).join('\n\n');
  const settingsSnapshot = getPodcastSettings();
  const resolvedCfg = resolveEffectiveEpisodeConfig(episode, settingsSnapshot);
  const chosenModel = settingsSnapshot.budget.preferEconomyModel
    ? 'gemini-3.1-flash-lite'
    : settingsSnapshot.editorial.defaultScriptModel;
  const estCost = estimateModelCallCostUsd(chosenModel, sourceText.length, 4500);

  const settings = assertBudgetAndModuleAllowed('script', episode.id, estCost, actor);

  const sectionHeaders = episode.segments.map((s) => s.heading).filter(Boolean);
  const targetWordFloor = Math.max(400, Math.round(resolvedCfg.minMinutes * settings.editorial.wordsPerMinute * 0.25));
  const prompt = `تو نویسنده ارشد پادکست «${settings.editorial.showName}» هستی.
لحن و سبک: ${resolvedCfg.stylePrompt}
گوینده: ${resolvedCfg.narratorMode === 'single' ? 'تک‌گوینده حرفه‌ای فارسی‌زبان' : 'دو گوینده گفتگو‌محور'}
مدت هدف: ${resolvedCfg.targetMinutes} دقیقه (حداقل قابل قبول بدون حاشیه: ${targetWordFloor} کلمه کاربردی، بدون تکرار یا تبلیغ اغراق‌آمیز و بدون خواندن متادیتای سئو).

لطفاً برای بخش‌های زیر، متن روان و شنیدنی فارسی بنویس و خروجی را دقیقاً به‌صورت JSON آرایه‌ای برگردان:
[
  { "heading": "عنوان بخش", "scriptText": "متن گفتاری روان فارسی برای خواندن صوتی..." }
]

بخش‌های مقاله:
${sectionHeaders.join(' | ')}

متن مرجع مقاله «${episode.articleTitle}»:
${sourceText.slice(0, 14000)}`;

  const startedAt = Date.now();
  const result = await ai.models.generateContent({
    model: chosenModel,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
    },
  });

  const rawOut = String(result.text || '').trim();
  let parsed: Array<{ heading?: string; scriptText?: string }> = [];
  try {
    const cleanJson = rawOut.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const candidate = JSON.parse(cleanJson);
    if (Array.isArray(candidate)) parsed = candidate;
  } catch {
    parsed = [{ heading: episode.articleTitle, scriptText: rawOut }];
  }

  if (parsed.length === 0) {
    throw new PodcastServiceError(502, 'مدل خروجی اسکریپت معتبری بازنگرداند.', 'EMPTY_SCRIPT_OUTPUT');
  }

  recordPodcastApiUsage({
    episodeId: episode.id,
    articleId: episode.articleId,
    provider: 'google-gemini',
    model: chosenModel,
    task: 'GENERATE_SCRIPT',
    inputUnits: prompt.length,
    outputUnits: rawOut.length,
  });

  const nowIso = new Date().toISOString();
  const wpm = Math.max(80, settings.editorial.wordsPerMinute || 125);
  const nextSegments: PodcastSegment[] = parsed.map((item, idx) => {
    const existingSeg = episode.segments[idx];
    const cleanText = String(item.scriptText || '').trim();
    const words = cleanText.split(/\s+/).filter(Boolean).length;
    return {
      id: existingSeg?.id || `seg_ai_${idx + 1}_${Date.now()}`,
      order: idx,
      heading: String(item.heading || existingSeg?.heading || `بخش ${idx + 1}`).trim(),
      sectionKey: existingSeg?.sectionKey || `sec_${idx + 1}`,
      sectionHash: existingSeg?.sectionHash || sha256(cleanText),
      scriptText: cleanText,
      estimatedSeconds: Math.max(15, Math.round((words / wpm) * 60)),
      actualSeconds: 0,
      status: 'PENDING',
      qaStatus: 'UNCHECKED',
      updatedAt: nowIso,
    };
  });

  const transcript = nextSegments.map((s) => `## ${s.heading}\n${s.scriptText}`).join('\n\n');
  const updated: PodcastEpisode = {
    ...episode,
    segments: nextSegments,
    transcriptText: transcript,
    approvals: {
      ...episode.approvals,
      script: {
        status: episode.stageModes.script === 'API' ? 'APPROVED' : 'PENDING_REVIEW',
        updatedBy: actor,
        updatedAt: nowIso,
        notes: `تولید خودکار با ${chosenModel} در ${Date.now() - startedAt}ms`,
      },
    },
    auditTrail: [
      {
        id: `paud_${Date.now()}`,
        timestamp: nowIso,
        actor,
        mode: episode.stageModes.script,
        stage: 'script' as const,
        action: 'SCRIPT_GENERATED_AI',
        details: `${nextSegments.length} بخش اسکریپت با مدل ${chosenModel} تولید شد.`,
      },
      ...episode.auditTrail,
    ].slice(0, 60),
    updatedAt: nowIso,
  };

  CommerceDB.appendPodcastAuditLog(actor, 'SCRIPT_GENERATED', episode.id, {
    model: chosenModel,
    segmentCount: nextSegments.length,
  });

  return CommerceDB.savePodcastEpisode(updated) as PodcastEpisode;
}

// ============================================================================
// 7. PURE-NODE WAV PARSER, QA & SEGMENT TTS
// ============================================================================

export interface WavMetrics {
  isValidWav: boolean;
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  dataBytes: number;
  durationSeconds: number;
  peakAmplitude: number; // 0..1
  silenceRatio: number; // 0..1
}

export function parseWavMetrics(buffer: Buffer): WavMetrics {
  if (!buffer || buffer.length < 44) {
    return {
      isValidWav: false,
      sampleRate: 24000,
      numChannels: 1,
      bitsPerSample: 16,
      dataBytes: 0,
      durationSeconds: 0,
      peakAmplitude: 0,
      silenceRatio: 1,
    };
  }

  const riff = buffer.subarray(0, 4).toString('ascii');
  const wave = buffer.subarray(8, 12).toString('ascii');
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    return {
      isValidWav: false,
      sampleRate: 24000,
      numChannels: 1,
      bitsPerSample: 16,
      dataBytes: buffer.length,
      durationSeconds: 0,
      peakAmplitude: 0,
      silenceRatio: 0,
    };
  }

  const numChannels = buffer.readUInt16LE(22) || 1;
  const sampleRate = buffer.readUInt32LE(24) || 24000;
  const bitsPerSample = buffer.readUInt16LE(34) || 16;

  // Locate 'data' chunk robustly
  let offset = 12;
  let dataStart = 44;
  let dataBytes = buffer.length - 44;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      dataStart = offset + 8;
      dataBytes = Math.min(chunkSize, Math.max(0, buffer.length - dataStart));
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const bytesPerSecond = Math.max(1, sampleRate * numChannels * (bitsPerSample / 8));
  const durationSeconds = Number((dataBytes / bytesPerSecond).toFixed(2));

  let peak = 0;
  let silentSamples = 0;
  let totalSamples = 0;
  if (bitsPerSample === 16 && dataBytes >= 2) {
    const step = Math.max(2, Math.floor(dataBytes / 20000) * 2);
    for (let i = dataStart; i + 1 < dataStart + dataBytes; i += step) {
      const sample = Math.abs(buffer.readInt16LE(i)) / 32768;
      if (sample > peak) peak = sample;
      if (sample < 0.008) silentSamples += 1;
      totalSamples += 1;
    }
  }

  return {
    isValidWav: true,
    sampleRate,
    numChannels,
    bitsPerSample,
    dataBytes,
    durationSeconds,
    peakAmplitude: Number(peak.toFixed(4)),
    silenceRatio: totalSamples > 0 ? Number((silentSamples / totalSamples).toFixed(3)) : 0,
  };
}

export async function generateSegmentTts(
  episodeId: string,
  segmentId: string,
  actor = 'admin'
): Promise<PodcastEpisode> {
  const episode = CommerceDB.getPodcastEpisodeById(episodeId) as PodcastEpisode | null;
  if (!episode) {
    throw new PodcastServiceError(404, 'اپیزود مورد نظر یافت نشد.', 'EPISODE_NOT_FOUND');
  }
  const settingsSnapshot = getPodcastSettings();
  const resolvedCfg = resolveEffectiveEpisodeConfig(episode, settingsSnapshot);
  if (resolvedCfg.stageModes.audio === 'MANUAL') {
    throw new PodcastServiceError(
      400,
      'حالت اجرای مرحله صوت روی «دستی (MANUAL)» تنظیم شده است. لطفاً فایل صوتی را دستی آپلود کنید یا وضعیت را به API/ترکیبی تغییر دهید.',
      'STAGE_MODE_MANUAL'
    );
  }

  const seg = episode.segments.find((s) => s.id === segmentId);
  if (!seg) {
    throw new PodcastServiceError(404, 'بخش (سگمنت) مورد نظر یافت نشد.', 'SEGMENT_NOT_FOUND');
  }

  const chosenProvider = resolvedCfg.ttsProvider || 'GEMINI_TTS';
  const ttsModel =
    chosenProvider === 'ELEVENLABS'
      ? settingsSnapshot.editorial.elevenLabsModelId || 'eleven_multilingual_v2'
      : settingsSnapshot.budget.preferEconomyModel
      ? 'gemini-3.8-flash-lite-tts'
      : settingsSnapshot.editorial.defaultTtsModel;
  const estCost = estimateModelCallCostUsd(ttsModel, seg.scriptText.length, seg.scriptText.length * 2);
  const settings = assertBudgetAndModuleAllowed('tts', episode.id, estCost, actor);

  // Apply Persian Pronunciation Dictionary before sending to ANY TTS provider
  const { text: pronouncedText } = applyPronunciationDictionary(
    seg.scriptText,
    settings.pronunciationDictionary
  );

  const safeSlug = String(episode.articleSlug || 'episode')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '') || 'episode';
  const safeSegId = seg.id.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
  const baseResolved = path.resolve(podcastsDir);
  if (!fs.existsSync(baseResolved)) {
    fs.mkdirSync(baseResolved, { recursive: true });
  }

  let audioBuffer: Buffer;
  let audioExt: 'wav' | 'mp3' = 'wav';
  let audioMime = 'audio/wav';
  let providerSlug: 'google-gemini-tts' | 'elevenlabs' = 'google-gemini-tts';
  let segmentProviderTag: 'GEMINI_TTS' | 'ELEVENLABS_TTS' = 'GEMINI_TTS';
  let voiceUsed = resolvedCfg.defaultVoice;
  let durationSec = seg.estimatedSeconds;
  let sampleRate = 24000;
  let silenceRatio = 0;
  let peakAmplitude = 0.5;

  if (chosenProvider === 'ELEVENLABS') {
    const elResult = await synthesizeElevenLabsTts({
      text: pronouncedText,
      voiceId: settings.editorial.elevenLabsVoiceId,
      modelId: ttsModel,
    });
    audioBuffer = elResult.buffer;
    audioExt = elResult.ext;
    audioMime = elResult.mimeType;
    providerSlug = 'elevenlabs';
    segmentProviderTag = 'ELEVENLABS_TTS';
    voiceUsed = settings.editorial.elevenLabsVoiceId;
  } else {
    const ttsClient = getStudioTtsAi();
    if (!ttsClient) {
      throw new PodcastServiceError(
        503,
        'کلید سرویس صوتی Gemini در سرور تنظیم نشده است. می‌توانید فایل صوتی آماده را به‌صورت دستی برای این بخش بارگذاری کنید یا سرویس ElevenLabs را انتخاب کنید.',
        'TTS_UNCONFIGURED'
      );
    }
    const voiceName = ALLOWED_TTS_VOICES.has(resolvedCfg.defaultVoice)
      ? resolvedCfg.defaultVoice
      : 'Kore';
    voiceUsed = voiceName;

    const response = await ttsClient.models.generateContent({
      model: ttsModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: pronouncedText,
              speechMetadata: {
                style: `Native Iranian Persian (Farsi) narrator with natural Tehran pronunciation. ${resolvedCfg.stylePrompt}`,
              } as any,
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = (response as any)?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio || typeof base64Audio !== 'string') {
      throw new PodcastServiceError(502, 'مدل TTS خروجی صوتی بازنگرداند.', 'EMPTY_TTS_AUDIO');
    }

    audioBuffer = Buffer.from(base64Audio, 'base64');
    const metrics = parseWavMetrics(audioBuffer);
    durationSec = metrics.durationSeconds || seg.estimatedSeconds;
    sampleRate = metrics.sampleRate;
    silenceRatio = metrics.silenceRatio;
    peakAmplitude = metrics.peakAmplitude;
  }

  const filename = `seg_${safeSlug}_${safeSegId}_${Date.now()}.${audioExt}`;
  const targetPath = path.resolve(baseResolved, filename);
  if (!targetPath.startsWith(baseResolved + path.sep)) {
    throw new PodcastServiceError(400, 'مسیر ذخیره صوت نامعتبر است.', 'INVALID_PATH');
  }
  await withUploadsDirectoryLock(uploadsDir, () => fs.promises.writeFile(targetPath, audioBuffer));

  recordPodcastApiUsage({
    episodeId: episode.id,
    articleId: episode.articleId,
    provider: providerSlug,
    model: ttsModel,
    task: 'GENERATE_SEGMENT_TTS',
    inputUnits: pronouncedText.length,
    outputUnits: Math.max(100, Math.round(audioBuffer.length / 64)),
  });

  const nowIso = new Date().toISOString();
  const qaWarning =
    audioExt === 'wav' && silenceRatio > 0.85
      ? 'نسبت سکوت فایل بالاست؛ لطفاً بررسی شود.'
      : audioExt === 'wav' && peakAmplitude >= 0.99
      ? 'احتمال Clipping در پیک صدا وجود دارد.'
      : undefined;

  const updatedSegments = episode.segments.map((s) =>
    s.id === seg.id
      ? {
          ...s,
          audioUrl: `/uploads/podcasts/${filename}`,
          audioMime,
          audioBytes: audioBuffer.length,
          actualSeconds: durationSec,
          provider: segmentProviderTag,
          model: ttsModel,
          voiceName: voiceUsed,
          status: 'READY' as const,
          qaStatus: (qaWarning ? 'WARNING' : 'PASSED') as 'WARNING' | 'PASSED',
          qaNotes: qaWarning || `کیفیت تایید شد (${providerSlug} · ${sampleRate}Hz)`,
          lastError: undefined,
          updatedAt: nowIso,
        }
      : s
  );

  const updated: PodcastEpisode = {
    ...episode,
    segments: updatedSegments,
    auditTrail: [
      {
        id: `paud_${Date.now()}`,
        timestamp: nowIso,
        actor,
        mode: episode.stageModes.audio,
        stage: 'audio' as const,
        action: 'SEGMENT_TTS_GENERATED',
        details: `صوت بخش «${seg.heading}» (${durationSec} ثانیه) با ${providerSlug} (${ttsModel}) تولید شد.`,
      },
      ...episode.auditTrail,
    ].slice(0, 60),
    updatedAt: nowIso,
  };

  return CommerceDB.savePodcastEpisode(updated) as PodcastEpisode;
}

function buildSrtTimestamp(totalSeconds: number, separator = ','): string {
  const safe = Math.max(0, totalSeconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function generateTimingSubtitlesFromSegments(segments: PodcastSegment[]): {
  transcriptText: string;
  srtContent: string;
  vttContent: string;
} {
  let cursor = 0;
  const srtLines: string[] = [];
  const vttLines: string[] = ['WEBVTT', ''];
  const transcriptParts: string[] = [];

  segments.forEach((seg, idx) => {
    const dur = Math.max(1, seg.actualSeconds || seg.estimatedSeconds || 10);
    const start = cursor;
    const end = cursor + dur;
    cursor = end;

    const cleanText = seg.scriptText.replace(/\s+/g, ' ').trim();
    transcriptParts.push(`## ${seg.heading}\n${cleanText}`);

    srtLines.push(`${idx + 1}`);
    srtLines.push(`${buildSrtTimestamp(start, ',')} --> ${buildSrtTimestamp(end, ',')}`);
    srtLines.push(cleanText);
    srtLines.push('');

    vttLines.push(`${buildSrtTimestamp(start, '.')} --> ${buildSrtTimestamp(end, '.')}`);
    vttLines.push(cleanText);
    vttLines.push('');
  });

  return {
    transcriptText: transcriptParts.join('\n\n'),
    srtContent: srtLines.join('\n').trim(),
    vttContent: vttLines.join('\n').trim(),
  };
}

function buildWavHeader(dataLength: number, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataLength, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  header.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataLength, 40);
  return header;
}

function resolvePodcastFileFromUrl(url: string): string | null {
  if (!url || !url.startsWith('/uploads/podcasts/')) return null;
  const filename = url.replace('/uploads/podcasts/', '').trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const baseResolved = path.resolve(podcastsDir);
  const fullPath = path.resolve(baseResolved, filename);
  if (!fullPath.startsWith(baseResolved + path.sep)) return null;
  return fs.existsSync(fullPath) ? fullPath : null;
}

/**
 * Pure-Node 16-bit PCM DSP post-processing:
 * - Leading/trailing digital silence trimming
 * - Peak-safe loudness normalization
 * - Smooth fade-in and fade-out envelopes
 */
export function applyPureNodePcmPostProcess(
  pcmBuffer: Buffer,
  sampleRate: number,
  channels: number,
  opts: {
    trimSilence?: boolean;
    normalizeGain?: boolean;
    fadeInSec?: number;
    fadeOutSec?: number;
  }
): Buffer {
  if (pcmBuffer.length < 4) return pcmBuffer;
  const bytesPerFrame = Math.max(2, channels * 2);
  let startByte = 0;
  let endByte = pcmBuffer.length - (pcmBuffer.length % bytesPerFrame);

  // 1. Silence trimming (~ -44 dB threshold)
  if (opts.trimSilence) {
    const threshold = 220;
    while (startByte + bytesPerFrame <= endByte) {
      let maxAbs = 0;
      for (let c = 0; c < channels; c++) {
        maxAbs = Math.max(maxAbs, Math.abs(pcmBuffer.readInt16LE(startByte + c * 2)));
      }
      if (maxAbs > threshold) break;
      startByte += bytesPerFrame;
    }
    while (endByte - bytesPerFrame >= startByte) {
      let maxAbs = 0;
      for (let c = 0; c < channels; c++) {
        maxAbs = Math.max(maxAbs, Math.abs(pcmBuffer.readInt16LE(endByte - bytesPerFrame + c * 2)));
      }
      if (maxAbs > threshold) break;
      endByte -= bytesPerFrame;
    }
    // Keep at least 10% if file was completely quiet
    if (endByte <= startByte) {
      startByte = 0;
      endByte = pcmBuffer.length - (pcmBuffer.length % bytesPerFrame);
    }
  }

  const out = Buffer.from(pcmBuffer.subarray(startByte, endByte));
  const totalSamples = Math.floor(out.length / 2);
  if (totalSamples === 0) return out;

  // 2. Peak-safe loudness normalization (target ~89% / -1.0 dBFS headroom)
  let gain = 1;
  if (opts.normalizeGain) {
    let peak = 0;
    for (let i = 0; i < totalSamples; i++) {
      const v = Math.abs(out.readInt16LE(i * 2));
      if (v > peak) peak = v;
    }
    if (peak > 400 && peak < 28000) {
      gain = Math.min(3.5, 29000 / peak);
    }
  }

  const fadeInSamples = Math.min(
    Math.floor(totalSamples / 2),
    Math.max(0, Math.round((opts.fadeInSec || 0) * sampleRate * channels))
  );
  const fadeOutSamples = Math.min(
    Math.floor(totalSamples / 2),
    Math.max(0, Math.round((opts.fadeOutSec || 0) * sampleRate * channels))
  );

  for (let i = 0; i < totalSamples; i++) {
    let sample = out.readInt16LE(i * 2) * gain;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      sample *= i / fadeInSamples;
    }
    if (fadeOutSamples > 0 && i >= totalSamples - fadeOutSamples) {
      sample *= Math.max(0, (totalSamples - 1 - i) / fadeOutSamples);
    }
    const clamped = Math.max(-32768, Math.min(32767, Math.round(sample)));
    out.writeInt16LE(clamped, i * 2);
  }

  return out;
}

function buildPcmSilenceBuffer(durationMs: number, sampleRate: number, channels: number, bitsPerSample: number): Buffer {
  if (durationMs <= 0) return Buffer.alloc(0);
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frames = Math.max(0, Math.round((sampleRate * durationMs) / 1000));
  return Buffer.alloc(frames * channels * bytesPerSample, 0);
}

export async function assembleEpisodeAudio(
  episodeId: string,
  actor = 'admin'
): Promise<PodcastEpisode> {
  const episode = CommerceDB.getPodcastEpisodeById(episodeId) as PodcastEpisode | null;
  if (!episode) {
    throw new PodcastServiceError(404, 'اپیزود مورد نظر یافت نشد.', 'EPISODE_NOT_FOUND');
  }
  const settings = getPodcastSettings();
  const ap = settings.audioProduction;

  const ordered = [...episode.segments].sort((a, b) => a.order - b.order);
  const playableSegments = ordered.filter(
    (s) => (s.status === 'READY' || s.status === 'MANUAL') && Boolean(s.audioUrl)
  );

  if (playableSegments.length === 0) {
    throw new PodcastServiceError(
      400,
      'هیچ بخش صوتی آماده‌ای برای سرهم‌بندی وجود ندارد. ابتدا فایل صوتی بخش‌ها را تولید یا دستی آپلود کنید.',
      'NO_READY_SEGMENTS'
    );
  }

  const snapshot: PodcastEpisodeRevision = {
    version: episode.version,
    savedAt: new Date().toISOString(),
    actor,
    reason: 'پیش از سرهم‌بندی نسخه جدید صوتی',
    title: episode.title,
    audioUrl: episode.audioUrl,
    audioFormat: episode.audioFormat,
    durationSeconds: episode.durationSeconds,
    coverImageUrl: episode.coverImageUrl,
    transcriptText: episode.transcriptText,
    srtContent: episode.srtContent,
    vttContent: episode.vttContent,
    videoAsset: episode.videoAsset,
    segmentsSnapshot: episode.segments,
  };

  const pcmChunks: Buffer[] = [];
  let sampleRate: number = ap.sampleRateHz || 24000;
  let channels: number = ap.channels || 1;
  let bitsPerSample = 16;
  let totalFallbackDuration = 0;

  // Optional Intro Audio WAV prepending
  if (settings.editorial.introEnabled && ap.introAudioUrl) {
    const introFile = resolvePodcastFileFromUrl(ap.introAudioUrl);
    if (introFile) {
      const rawIntro = await fs.promises.readFile(introFile);
      const introMetrics = parseWavMetrics(rawIntro);
      if (introMetrics.isValidWav && rawIntro.length > 44) {
        const idx = rawIntro.indexOf(Buffer.from('data', 'ascii'), 12);
        const offset = idx >= 12 && idx + 8 <= rawIntro.length ? idx + 8 : 44;
        pcmChunks.push(rawIntro.subarray(offset));
        pcmChunks.push(buildPcmSilenceBuffer(ap.pauseDurationMs || 400, introMetrics.sampleRate, introMetrics.numChannels, introMetrics.bitsPerSample));
      }
    }
  }

  for (let sIdx = 0; sIdx < playableSegments.length; sIdx++) {
    const seg = playableSegments[sIdx];
    const filePath = resolvePodcastFileFromUrl(seg.audioUrl || '');
    if (!filePath) continue;
    const raw = await fs.promises.readFile(filePath);
    const metrics = parseWavMetrics(raw);
    if (metrics.isValidWav && raw.length > 44) {
      sampleRate = metrics.sampleRate;
      channels = metrics.numChannels;
      bitsPerSample = metrics.bitsPerSample;
      let dataOffset = 44;
      const idx = raw.indexOf(Buffer.from('data', 'ascii'), 12);
      if (idx >= 12 && idx + 8 <= raw.length) {
        dataOffset = idx + 8;
      }
      let segPcm = raw.subarray(dataOffset);
      if (settings.modules.audioPostProcessEnabled && bitsPerSample === 16) {
        segPcm = applyPureNodePcmPostProcess(segPcm, sampleRate, channels, {
          trimSilence: ap.silenceTrimming,
          normalizeGain: false,
          fadeInSec: sIdx === 0 ? ap.fadeInSec : 0.05,
          fadeOutSec: sIdx === playableSegments.length - 1 ? ap.fadeOutSec : 0.05,
        });
      }
      pcmChunks.push(segPcm);
      if (sIdx < playableSegments.length - 1 && (ap.pauseDurationMs || 0) > 0) {
        pcmChunks.push(buildPcmSilenceBuffer(ap.pauseDurationMs || 450, sampleRate, channels, bitsPerSample));
      }
      totalFallbackDuration += metrics.durationSeconds;
    } else if (seg.audioUrl?.toLowerCase().endsWith('.mp3') || playableSegments.length === 1) {
      const nextVersion = episode.version + 1;
      const safeSlug =
        episode.articleSlug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'episode';
      const ext = path.extname(filePath) || '.mp3';
      const outName = `ep_${safeSlug}_v${nextVersion}_${Date.now()}${ext}`;
      const outPath = path.resolve(podcastsDir, outName);
      if (!outPath.startsWith(path.resolve(podcastsDir) + path.sep)) {
        throw new PodcastServiceError(400, 'مسیر نامعتبر است.');
      }
      await withUploadsDirectoryLock(uploadsDir, () => fs.promises.copyFile(filePath, outPath));

      const mirrorRes = await mirrorLocalFileToObjectStorage(
        outPath,
        `podcasts/${outName}`,
        ext === '.mp3' ? 'audio/mpeg' : 'audio/wav',
        settings.objectStorage
      );

      const subtitles = generateTimingSubtitlesFromSegments(ordered);
      const nowIso = new Date().toISOString();
      const updatedEp: PodcastEpisode = {
        ...episode,
        version: nextVersion,
        audioUrl: `/uploads/podcasts/${outName}`,
        mirroredAudioUrl: mirrorRes.publicUrl || episode.mirroredAudioUrl,
        storageLocation: mirrorRes.uploaded ? settings.objectStorage.provider : 'LOCAL_DISK',
        audioFormat: (ext.replace('.', '') as any) || 'mp3',
        fileSizeBytes: raw.length,
        durationSeconds: playableSegments.reduce((sum, s) => sum + (s.actualSeconds || s.estimatedSeconds || 0), 0),
        audioQaStatus: 'PASSED',
        audioQaSummary: 'فایل صوتی آپلودی به نسخه جدید اپیزود متصل شد.',
        transcriptText: episode.transcriptText || subtitles.transcriptText,
        srtContent: episode.srtContent || subtitles.srtContent,
        vttContent: episode.vttContent || subtitles.vttContent,
        revisions: [snapshot, ...episode.revisions].slice(0, 12),
        auditTrail: [
          {
            id: `paud_${Date.now()}`,
            timestamp: nowIso,
            actor,
            mode: 'MANUAL' as const,
            stage: 'audio' as const,
            action: 'EPISODE_ASSEMBLED',
            details: `نسخه v${nextVersion} با فایل آپلودی (${outName}) تثبیت شد.`,
          },
          ...episode.auditTrail,
        ].slice(0, 60),
        updatedAt: nowIso,
      };
      return CommerceDB.savePodcastEpisode(updatedEp) as PodcastEpisode;
    }
  }

  // Optional Outro Audio WAV appending
  if (settings.editorial.outroEnabled && ap.outroAudioUrl) {
    const outroFile = resolvePodcastFileFromUrl(ap.outroAudioUrl);
    if (outroFile) {
      const rawOutro = await fs.promises.readFile(outroFile);
      const outroMetrics = parseWavMetrics(rawOutro);
      if (outroMetrics.isValidWav && rawOutro.length > 44) {
        const idx = rawOutro.indexOf(Buffer.from('data', 'ascii'), 12);
        const offset = idx >= 12 && idx + 8 <= rawOutro.length ? idx + 8 : 44;
        pcmChunks.push(buildPcmSilenceBuffer(ap.pauseDurationMs || 400, sampleRate, channels, bitsPerSample));
        pcmChunks.push(rawOutro.subarray(offset));
      }
    }
  }

  if (pcmChunks.length === 0) {
    throw new PodcastServiceError(
      400,
      'فایل‌های WAV بخش‌ها روی دیسک یافت نشدند یا قابل ادغام نبودند.',
      'AUDIO_FILES_MISSING'
    );
  }

  let combinedPcm = Buffer.concat(pcmChunks);
  if (settings.modules.audioPostProcessEnabled && bitsPerSample === 16) {
    combinedPcm = applyPureNodePcmPostProcess(combinedPcm, sampleRate, channels, {
      trimSilence: false,
      normalizeGain: ap.loudnessNormalization,
      fadeInSec: ap.fadeInSec,
      fadeOutSec: ap.fadeOutSec,
    });
  }

  const wavHeader = buildWavHeader(combinedPcm.length, sampleRate, channels, bitsPerSample);
  const fullWav = Buffer.concat([wavHeader, combinedPcm]);

  const nextVersion = episode.version + 1;
  const safeSlug =
    episode.articleSlug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'episode';
  const wavName = `ep_${safeSlug}_v${nextVersion}_${Date.now()}.wav`;
  const wavPath = path.resolve(podcastsDir, wavName);
  if (!wavPath.startsWith(path.resolve(podcastsDir) + path.sep)) {
    throw new PodcastServiceError(400, 'مسیر ذخیره صوت نامعتبر است.');
  }
  await withUploadsDirectoryLock(uploadsDir, () => fs.promises.writeFile(wavPath, fullWav));

  let finalAudioUrl = `/uploads/podcasts/${wavName}`;
  let finalFormat: 'wav' | 'mp3' = 'wav';
  let finalBytes = fullWav.length;
  let finalFilePath = wavPath;
  let finalFileName = wavName;

  // Optional ffmpeg post-processing: loudness normalization (-16 LUFS), background music mix & MP3 transcoding
  if (settings.modules.audioPostProcessEnabled && settings.editorial.outputFormat === 'mp3') {
    const mp3Name = wavName.replace(/\.wav$/i, '.mp3');
    const mp3Path = path.resolve(podcastsDir, mp3Name);
    const bitrate = `${ap.bitrateKbps || 128}k`;
    const targetLufs = ap.loudnessTargetLufs || -16;
    const bgMusicPath = ap.backgroundMusicUrl ? resolvePodcastFileFromUrl(ap.backgroundMusicUrl) : null;

    try {
      const ffArgs: string[] = ['-y', '-i', wavPath];
      if (bgMusicPath) {
        ffArgs.push('-stream_loop', '-1', '-i', bgMusicPath);
        const bgVol = Math.max(0.02, Math.min(0.5, Number(ap.backgroundVolume || 0.12)));
        const loudFilter = ap.loudnessNormalization
          ? `[0:a]loudnorm=I=${targetLufs}:TP=-1.5:LRA=11[voice];`
          : `[0:a]anull[voice];`;
        ffArgs.push(
          '-filter_complex',
          `${loudFilter}[1:a]volume=${bgVol}[bg];[voice][bg]amix=inputs=2:duration=first:dropout_transition=2[out]`,
          '-map',
          '[out]'
        );
      } else if (ap.loudnessNormalization) {
        ffArgs.push('-af', `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11`);
      }
      ffArgs.push('-ar', String(ap.sampleRateHz || sampleRate), '-codec:a', 'libmp3lame', '-b:a', bitrate, mp3Path);

      await withUploadsDirectoryLock(uploadsDir, () => execFileAsync('ffmpeg', ffArgs, { timeout: 60_000 }));
      const stat = await fs.promises.stat(mp3Path);
      if (stat.size > 0) {
        finalAudioUrl = `/uploads/podcasts/${mp3Name}`;
        finalFormat = 'mp3';
        finalBytes = stat.size;
        finalFilePath = mp3Path;
        finalFileName = mp3Name;
      }
    } catch {
      // Graceful fallback to WAV if ffmpeg is unavailable on container
    }
  }

  const mirrorRes = await mirrorLocalFileToObjectStorage(
    finalFilePath,
    `podcasts/${finalFileName}`,
    finalFormat === 'mp3' ? 'audio/mpeg' : 'audio/wav',
    settings.objectStorage
  );

  const wavMetrics = parseWavMetrics(fullWav);
  const actualDuration = wavMetrics.durationSeconds || totalFallbackDuration;
  const missingCount = ordered.length - playableSegments.length;
  const minRequiredSeconds = settings.editorial.minMinutes * 60;
  const failsMinDuration =
    settings.editorial.enforceMinDurationReview && actualDuration < minRequiredSeconds;

  const qaStatus: PodcastEpisode['audioQaStatus'] =
    missingCount > 0 || failsMinDuration || wavMetrics.silenceRatio > 0.85
      ? 'NEEDS_REVIEW'
      : 'PASSED';

  const qaReasons: string[] = [];
  if (missingCount > 0) qaReasons.push(`${missingCount} بخش هنوز صوت ندارد`);
  if (failsMinDuration)
    qaReasons.push(`مدت نهایی (${Math.round(actualDuration / 60)} دقیقه) کمتر از حداقل (${settings.editorial.minMinutes} دقیقه) است`);
  if (wavMetrics.silenceRatio > 0.85) qaReasons.push('نسبت سکوت فایل بالاست');
  const qaSummary =
    qaReasons.length > 0
      ? `نیازمند بازبینی: ${qaReasons.join(' · ')}`
      : `تایید کیفیت کامل · ${playableSegments.length} بخش · ${actualDuration} ثانیه (${wavMetrics.sampleRate}Hz${settings.modules.audioPostProcessEnabled ? ` · ${ap.loudnessTargetLufs} LUFS` : ''})`;

  const subtitles = settings.modules.subtitlesEnabled
    ? generateTimingSubtitlesFromSegments(ordered)
    : {
        transcriptText: episode.transcriptText || '',
        srtContent: episode.srtContent || '',
        vttContent: episode.vttContent || '',
      };

  const nowIso = new Date().toISOString();
  const updated: PodcastEpisode = {
    ...episode,
    version: nextVersion,
    audioUrl: finalAudioUrl,
    mirroredAudioUrl: mirrorRes.publicUrl || episode.mirroredAudioUrl,
    storageLocation: mirrorRes.uploaded ? settings.objectStorage.provider : 'LOCAL_DISK',
    audioFormat: finalFormat,
    durationSeconds: actualDuration,
    fileSizeBytes: finalBytes,
    audioQaStatus: qaStatus,
    audioQaSummary: qaSummary,
    transcriptText: subtitles.transcriptText,
    srtContent: subtitles.srtContent,
    vttContent: subtitles.vttContent,
    revisions: [snapshot, ...episode.revisions].slice(0, 12),
    approvals: {
      ...episode.approvals,
      audio: {
        status: qaStatus === 'PASSED' ? 'APPROVED' : 'PENDING_REVIEW',
        updatedBy: actor,
        updatedAt: nowIso,
        notes: qaSummary,
      },
    },
    auditTrail: [
      {
        id: `paud_${Date.now()}`,
        timestamp: nowIso,
        actor,
        mode: episode.stageModes.audio,
        stage: 'audio' as const,
        action: 'EPISODE_ASSEMBLED',
        details: `نسخه v${nextVersion} (${finalFormat.toUpperCase()}) · ${actualDuration} ثانیه · ${qaSummary}`,
      },
      ...episode.auditTrail,
    ].slice(0, 60),
    updatedAt: nowIso,
  };

  CommerceDB.appendPodcastAuditLog(actor, 'EPISODE_ASSEMBLED', episode.id, {
    version: nextVersion,
    durationSeconds: actualDuration,
    qaStatus,
    storageLocation: updated.storageLocation,
  });

  return CommerceDB.savePodcastEpisode(updated) as PodcastEpisode;
}

/**
 * Generates an Apple/Spotify compliant 1400x1400 WebP studio cover artwork using Sharp + Gordiyeh botanical Persian SVG composition.
 * Works 100% deterministically on server without external image generation paid-key dependencies.
 */
export async function generateBrandedEpisodeCover(
  episodeId: string,
  actor = 'admin'
): Promise<PodcastEpisode> {
  const episode = CommerceDB.getPodcastEpisodeById(episodeId) as PodcastEpisode | null;
  if (!episode) {
    throw new PodcastServiceError(404, 'اپیزود مورد نظر یافت نشد.', 'EPISODE_NOT_FOUND');
  }
  const settings = getPodcastSettings();
  if (!settings.modules.coverGenerationEnabled) {
    throw new PodcastServiceError(403, 'ماژول تولید کاور در تنظیمات غیرفعال است.', 'MODULE_COVER_DISABLED');
  }

  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const rawTitle = episode.title.trim().slice(0, 56);
  const mid = Math.ceil(rawTitle.length / 2);
  const splitIdx = rawTitle.lastIndexOf(' ', mid);
  const line1 = splitIdx > 8 ? rawTitle.slice(0, splitIdx) : rawTitle.slice(0, 28);
  const line2 = splitIdx > 8 ? rawTitle.slice(splitIdx + 1) : rawTitle.slice(28);
  const epLabel = `قسمت ${episode.episodeNumber} · فصل ${episode.seasonNumber}`;

  const svg = `
  <svg width="1400" height="1400" viewBox="0 0 1400 1400" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1E1813"/>
        <stop offset="55%" stop-color="#2D231A"/>
        <stop offset="100%" stop-color="#140F0B"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="38%" r="48%">
        <stop offset="0%" stop-color="#C98A4B" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#C98A4B" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1400" height="1400" fill="url(#bg)"/>
    <rect width="1400" height="1400" fill="url(#glow)"/>
    <rect x="64" y="64" width="1272" height="1272" rx="48" fill="none" stroke="#C98A4B" stroke-opacity="0.35" stroke-width="3"/>
    <path d="M460 660 C460 400, 940 400, 940 660" fill="none" stroke="#C98A4B" stroke-opacity="0.28" stroke-width="4"/>
    <circle cx="700" cy="480" r="110" fill="#C98A4B" fill-opacity="0.16" stroke="#C98A4B" stroke-width="3"/>
    <text x="700" y="502" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="78" font-weight="bold" fill="#F4EFE6">گُردیه</text>
    <text x="700" y="210" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="38" font-weight="bold" fill="#C98A4B">${esc(settings.editorial.showName)}</text>
    <text x="700" y="750" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="34" font-weight="bold" fill="#E5B980">${esc(epLabel)}</text>
    <text x="700" y="880" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="54" font-weight="bold" fill="#FAF6EE">${esc(line1)}</text>
    <text x="700" y="965" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="54" font-weight="bold" fill="#FAF6EE">${esc(line2)}</text>
    <text x="700" y="1210" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="28" fill="#B7A995">${esc(settings.editorial.authorName)} · Gordiyeh Media Hub</text>
  </svg>`;

  const baseResolved = path.resolve(podcastsDir);
  if (!fs.existsSync(baseResolved)) {
    fs.mkdirSync(baseResolved, { recursive: true });
  }
  const safeSlug = episode.articleSlug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'episode';
  const coverName = `cover_${safeSlug}_v${episode.version}_${Date.now()}.webp`;
  const coverPath = path.resolve(baseResolved, coverName);
  if (!coverPath.startsWith(baseResolved + path.sep)) {
    throw new PodcastServiceError(400, 'مسیر ذخیره کاور نامعتبر است.');
  }

  await withUploadsDirectoryLock(uploadsDir, () => sharp(Buffer.from(svg, 'utf8')).webp({ quality: 92 }).toFile(coverPath));
  const mirrorRes = await mirrorLocalFileToObjectStorage(
    coverPath,
    `podcasts/covers/${coverName}`,
    'image/webp',
    settings.objectStorage
  );

  const nowIso = new Date().toISOString();
  const updated: PodcastEpisode = {
    ...episode,
    coverImageUrl: `/uploads/podcasts/${coverName}`,
    mirroredCoverUrl: mirrorRes.publicUrl || episode.mirroredCoverUrl,
    auditTrail: [
      {
        id: `paud_${Date.now()}`,
        timestamp: nowIso,
        actor,
        mode: episode.stageModes.cover,
        stage: 'cover' as const,
        action: 'EPISODE_COVER_GENERATED',
        details: `کاور ۱۴۰۰×۱۴۰۰ استودیویی (${coverName}) تولید و ثبت شد.`,
      },
      ...episode.auditTrail,
    ].slice(0, 60),
    updatedAt: nowIso,
  };

  CommerceDB.appendPodcastAuditLog(actor, 'COVER_GENERATED', episode.id, { coverName });
  return CommerceDB.savePodcastEpisode(updated) as PodcastEpisode;
}

export function rollbackEpisodeRevision(
  episodeId: string,
  targetVersion: number,
  actor = 'admin'
): PodcastEpisode {
  const episode = CommerceDB.getPodcastEpisodeById(episodeId) as PodcastEpisode | null;
  if (!episode) {
    throw new PodcastServiceError(404, 'اپیزود مورد نظر یافت نشد.', 'EPISODE_NOT_FOUND');
  }
  const rev = episode.revisions.find((r) => r.version === targetVersion);
  if (!rev) {
    throw new PodcastServiceError(404, `نسخه v${targetVersion} در تاریخچه این اپیزود یافت نشد.`, 'REVISION_NOT_FOUND');
  }

  const nowIso = new Date().toISOString();
  const currentSnapshot: PodcastEpisodeRevision = {
    version: episode.version,
    savedAt: nowIso,
    actor,
    reason: `پیش از بازگشت به نسخه v${targetVersion}`,
    title: episode.title,
    audioUrl: episode.audioUrl,
    audioFormat: episode.audioFormat,
    durationSeconds: episode.durationSeconds,
    coverImageUrl: episode.coverImageUrl,
    transcriptText: episode.transcriptText,
    srtContent: episode.srtContent,
    vttContent: episode.vttContent,
    videoAsset: episode.videoAsset,
    segmentsSnapshot: episode.segments,
  };

  const nextVersion = episode.version + 1;
  const restored: PodcastEpisode = {
    ...episode,
    version: nextVersion,
    title: rev.title,
    audioUrl: rev.audioUrl,
    audioFormat: (rev.audioFormat as any) || episode.audioFormat,
    durationSeconds: rev.durationSeconds,
    coverImageUrl: rev.coverImageUrl,
    transcriptText: rev.transcriptText,
    srtContent: rev.srtContent,
    vttContent: rev.vttContent,
    videoAsset: rev.videoAsset || episode.videoAsset,
    segments: rev.segmentsSnapshot,
    revisions: [currentSnapshot, ...episode.revisions].slice(0, 12),
    auditTrail: [
      {
        id: `paud_${Date.now()}`,
        timestamp: nowIso,
        actor,
        mode: 'MANUAL' as const,
        stage: 'rollback' as const,
        action: 'EPISODE_ROLLBACK',
        details: `بازگشت به نسخه تاریخی v${targetVersion} و ثبت به‌عنوان نسخه v${nextVersion}.`,
      },
      ...episode.auditTrail,
    ].slice(0, 60),
    updatedAt: nowIso,
  };

  CommerceDB.appendPodcastAuditLog(actor, 'EPISODE_ROLLBACK', episode.id, {
    fromVersion: episode.version,
    restoredFromVersion: targetVersion,
    newVersion: nextVersion,
  });

  return CommerceDB.savePodcastEpisode(restored) as PodcastEpisode;
}

// ============================================================================
// 8. RSS 2.0 XML FEED, VALIDATOR & MANUAL PUBLISHING PACKAGE
// ============================================================================

function xmlEscape(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toAbsUrl(rawUrl: string | undefined, siteUrl: string): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const base = siteUrl.replace(/\/+$/, '');
  return `${base}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
}

export function buildPodcastRssXml(siteUrl: string): string {
  const settings = getPodcastSettings();
  const episodes = (CommerceDB.listPodcastEpisodes() as PodcastEpisode[]).filter(
    (ep) =>
      ep.approvals?.publish?.status === 'APPROVED' &&
      ep.publications?.rssFeed?.included &&
      Boolean(ep.audioUrl)
  );

  const channelLink = `${siteUrl.replace(/\/+$/, '')}/blog`;
  const artworkAbs = toAbsUrl(settings.editorial.showArtworkUrl, siteUrl);

  const itemsXml = episodes
    .map((ep) => {
      const audioAbs = toAbsUrl(ep.audioUrl, siteUrl);
      const mimeType = ep.audioFormat === 'mp3' ? 'audio/mpeg' : 'audio/wav';
      const pubDate = new Date(ep.publications.rssFeed.publishedAt || ep.updatedAt || ep.createdAt).toUTCString();
      const epLink = `${siteUrl.replace(/\/+$/, '')}/blog/${encodeURIComponent(ep.articleSlug)}`;
      const epCover = toAbsUrl(ep.coverImageUrl || settings.editorial.showArtworkUrl, siteUrl);
      const dur = Math.max(1, Math.round(ep.durationSeconds || 0));

      return `    <item>
      <title>${xmlEscape(ep.title)}</title>
      <description>${xmlEscape(ep.description || ep.showNotes || ep.title)}</description>
      <link>${xmlEscape(epLink)}</link>
      <guid isPermaLink="false">${xmlEscape(ep.publications.rssFeed.guid || ep.id)}</guid>
      <pubDate>${xmlEscape(pubDate)}</pubDate>
      <enclosure url="${xmlEscape(audioAbs)}" length="${Math.max(1024, ep.fileSizeBytes || 1024)}" type="${mimeType}" />
      <itunes:duration>${dur}</itunes:duration>
      <itunes:episode>${ep.episodeNumber || 1}</itunes:episode>
      <itunes:season>${ep.seasonNumber || 1}</itunes:season>
      <itunes:image href="${xmlEscape(epCover)}" />
      <itunes:explicit>false</itunes:explicit>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xmlEscape(settings.editorial.showName)}</title>
    <link>${xmlEscape(channelLink)}</link>
    <language>${xmlEscape(settings.editorial.language || 'fa')}</language>
    <description>${xmlEscape(settings.editorial.showDescription)}</description>
    <atom:link href="${xmlEscape(`${siteUrl.replace(/\/+$/, '')}/api/v1/podcast/rss.xml`)}" rel="self" type="application/rss+xml" />
    <itunes:author>${xmlEscape(settings.editorial.authorName)}</itunes:author>
    <itunes:category text="${xmlEscape(settings.editorial.category || 'Technology')}" />
    <itunes:explicit>false</itunes:explicit>
    <itunes:image href="${xmlEscape(artworkAbs)}" />
${itemsXml}
  </channel>
</rss>`;
}

export function validatePodcastRssFeed(siteUrl: string) {
  const settings = getPodcastSettings();
  const episodes = CommerceDB.listPodcastEpisodes() as PodcastEpisode[];
  const eligible = episodes.filter(
    (ep) => ep.approvals?.publish?.status === 'APPROVED' && ep.publications?.rssFeed?.included
  );

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!settings.modules.rssFeedEnabled) {
    warnings.push('انتشار فید RSS در تنظیمات ماژول‌ها خاموش است.');
  }
  if (!settings.editorial.showName.trim()) {
    errors.push('عنوان پادکست (Show Name) خالی است.');
  }
  if (!settings.editorial.showDescription.trim()) {
    errors.push('توضیحات پادکست خالی است.');
  }
  if (!settings.editorial.showArtworkUrl.trim()) {
    warnings.push('تصویر کاور اصلی پادکست تنظیم نشده است.');
  }
  if (eligible.length === 0) {
    warnings.push('هنوز هیچ اپیزود تاییدشده‌ای برای قرارگیری در خروجی RSS وجود ندارد.');
  }

  for (const ep of eligible) {
    if (!ep.audioUrl) {
      errors.push(`اپیزود «${ep.title}» تایید انتشار دارد اما فایل صوتی ندارد.`);
    }
    if (!ep.publications.rssFeed.guid) {
      errors.push(`اپیزود «${ep.title}» فاقد شناسه یکتای RSS (GUID) است.`);
    }
    if (!ep.durationSeconds || ep.durationSeconds <= 0) {
      warnings.push(`مدت زمان دقیق اپیزود «${ep.title}» ثبت نشده است.`);
    }
  }

  return {
    valid: errors.length === 0,
    feedUrl: `${siteUrl.replace(/\/+$/, '')}/api/v1/podcast/rss.xml`,
    publishedEpisodeCount: eligible.length,
    errors,
    warnings,
  };
}

export function buildManualPublishingPackage(episode: PodcastEpisode, siteUrl: string) {
  const settings = getPodcastSettings();
  const base = siteUrl.replace(/\/+$/, '');
  return {
    generatedAt: new Date().toISOString(),
    show: {
      name: settings.editorial.showName,
      author: settings.editorial.authorName,
      language: settings.editorial.language,
      category: settings.editorial.category,
      rssFeedUrl: `${base}/api/v1/podcast/rss.xml`,
    },
    episode: {
      id: episode.id,
      episodeNumber: episode.episodeNumber,
      seasonNumber: episode.seasonNumber,
      version: episode.version,
      title: episode.title,
      description: episode.description,
      showNotes: episode.showNotes,
      durationSeconds: episode.durationSeconds,
      guid: episode.publications.rssFeed.guid,
      articleUrl: `${base}/blog/${episode.articleSlug}`,
      audioDownloadUrl: toAbsUrl(episode.audioUrl, base),
      coverImageUrl: toAbsUrl(episode.coverImageUrl || settings.editorial.showArtworkUrl, base),
      videoUrl: episode.videoAsset?.videoUrl ? toAbsUrl(episode.videoAsset.videoUrl, base) : episode.videoAsset?.externalUrl || '',
      hasSrt: Boolean(episode.srtContent),
      hasVtt: Boolean(episode.vttContent),
    },
    rssComChecklist: [
      '۱. فایل صوتی اصلی را از لینک بالا دانلود و در پنل RSS.com آپلود کنید.',
      '۲. عنوان، توضیحات، شماره فصل و قسمت را مطابق مقادیر آماده کپی کنید.',
      '۳. لینک یا شناسه اپیزود ثبت‌شده در RSS.com را در بخش «ثبت انتشار دستی» ذخیره نمایید.',
    ],
    youtubeChecklist: [
      '۱. فایل ویدئوی رندرشده خارجی را در YouTube Studio بارگذاری کنید.',
      '۲. فایل زیرنویس SRT را ضمیمه کرده و توضیحات به همراه لینک مقاله را قرار دهید.',
      '۳. شناسه یا لینک ویدئو یوتیوب را در وضعیت انتشار اپیزود ثبت کنید.',
    ],
  };
}

// ============================================================================
// 9. BACKUP, RUNTIME CAPABILITIES & ANALYTICS
// ============================================================================

export function exportFullPodcastBackup() {
  const settings = getPodcastSettings();
  const episodes = CommerceDB.listPodcastEpisodes();
  const jobs = CommerceDB.listPodcastJobs(300);
  const auditLogs = CommerceDB.listPodcastAuditLogs(300);
  const usageLogs = CommerceDB.listPodcastUsageLogs(500);

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings,
    episodes,
    jobs,
    auditLogs,
    usageLogs,
  };
}

export function restorePodcastBackup(payload: any, actor = 'admin') {
  if (!payload || typeof payload !== 'object') {
    throw new PodcastServiceError(400, 'فایل پشتیبان نامعتبر است.', 'INVALID_BACKUP');
  }
  let restoredEpisodes = 0;
  if (payload.settings && typeof payload.settings === 'object') {
    savePodcastSettings(payload.settings, actor);
  }
  if (Array.isArray(payload.episodes)) {
    for (const ep of payload.episodes) {
      if (ep && ep.id && ep.articleId) {
        CommerceDB.savePodcastEpisode(ep);
        restoredEpisodes += 1;
      }
    }
  }
  CommerceDB.appendPodcastAuditLog(actor, 'BACKUP_RESTORED', null, { restoredEpisodes });
  return {
    success: true,
    restoredEpisodes,
    restoredAt: new Date().toISOString(),
  };
}

export async function getPodcastRuntimeCapabilities() {
  let ffmpegAvailable = false;
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 2500 });
    ffmpegAvailable = true;
  } catch {
    ffmpegAvailable = false;
  }

  let podcastStorageBytes = 0;
  let podcastFilesCount = 0;
  if (fs.existsSync(podcastsDir)) {
    const entries = await fs.promises.readdir(podcastsDir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (!e.isFile()) continue;
      const st = await fs.promises.stat(path.join(podcastsDir, e.name)).catch(() => null);
      if (st) {
        podcastStorageBytes += st.size;
        podcastFilesCount += 1;
      }
    }
  }

  const mem = process.memoryUsage();
  return {
    nodeVersion: process.version,
    platform: process.platform,
    totalRamMb: Math.round(os.totalmem() / 1024 / 1024),
    rssMemoryMb: Math.round(mem.rss / 1024 / 1024),
    ffmpegAvailable,
    localVideoRenderingAllowed: false,
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    podcastFilesCount,
    podcastStorageBytes,
    uploadsDir,
    podcastsDir,
  };
}

export async function getPodcastStudioAnalytics() {
  const episodes = CommerceDB.listPodcastEpisodes() as PodcastEpisode[];
  const jobs = CommerceDB.listPodcastJobs(200) as PodcastJobRecord[];
  const finances = getFinancesAndGovernanceOverview();
  const runtime = await getPodcastRuntimeCapabilities();

  const publishedEpisodes = episodes.filter((e) => e.approvals?.publish?.status === 'APPROVED').length;
  const outdatedEpisodes = episodes.filter(
    (e) => e.syncEvaluation && e.syncEvaluation.level >= 2 && e.syncEvaluation.overriddenAction !== 'IGNORED'
  ).length;
  const totalAudioSeconds = episodes.reduce((s, e) => s + Number(e.durationSeconds || 0), 0);

  return {
    summary: {
      totalEpisodes: episodes.length,
      publishedEpisodes,
      outdatedEpisodes,
      pendingJobs: jobs.filter((j) => j.status === 'PENDING' || j.status === 'PROCESSING' || j.status === 'WAITING_FOR_PROVIDER').length,
      failedJobs: jobs.filter((j) => j.status === 'FAILED').length,
      completedJobs: jobs.filter((j) => j.status === 'COMPLETED').length,
      totalAudioSeconds: Math.round(totalAudioSeconds),
    },
    finances,
    runtime,
  };
}

// ============================================================================
// 10. DURABLE ASYNCHRONOUS PODCAST JOB WORKER (Concurrency = 1)
// ============================================================================

let workerTimer: NodeJS.Timeout | null = null;
let workerBusy = false;

export function enqueuePodcastJob(opts: {
  episodeId: string;
  articleId: string;
  jobType: PodcastJobType;
  idempotencyKey?: string;
  priority?: number;
  maxAttempts?: number;
  payload?: Record<string, any>;
}): PodcastJobRecord {
  const idempotencyKey =
    opts.idempotencyKey || `${opts.jobType}:${opts.episodeId}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`;
  const existing = CommerceDB.getPodcastJobByIdempotencyKey(idempotencyKey) as PodcastJobRecord | null;
  if (existing && (existing.status === 'PENDING' || existing.status === 'PROCESSING')) {
    return existing;
  }
  const jobId = `pjob_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return CommerceDB.savePodcastJob({
    id: jobId,
    idempotencyKey,
    episodeId: opts.episodeId,
    articleId: opts.articleId,
    jobType: opts.jobType,
    status: 'PENDING',
    priority: typeof opts.priority === 'number' ? opts.priority : 5,
    stage: 'queued',
    progress: 5,
    attempts: 0,
    maxAttempts: opts.maxAttempts || 3,
    payload: opts.payload || {},
  }) as PodcastJobRecord;
}

export async function processNextPodcastJob(
  loadArticleFn?: (articleId: string, slug: string) => Promise<UnifiedDocument | null>
): Promise<PodcastJobRecord | null> {
  const claimed = CommerceDB.claimNextPendingPodcastJob() as PodcastJobRecord | null;
  if (!claimed) return null;

  const actor = String(claimed.payload?.actor || 'worker');
  const episode = CommerceDB.getPodcastEpisodeById(claimed.episodeId) as PodcastEpisode | null;

  try {
    if (!episode) {
      throw new PodcastServiceError(404, 'اپیزود مرتبط با کار یافت نشد.', 'EPISODE_NOT_FOUND');
    }

    if (claimed.jobType === 'GENERATE_SCRIPT') {
      const doc = loadArticleFn ? await loadArticleFn(episode.articleId, episode.articleSlug) : null;
      await generateScriptForEpisode(episode.id, doc, actor);
    } else if (claimed.jobType === 'GENERATE_SEGMENT_TTS') {
      const segId = String(claimed.payload?.segmentId || '');
      await generateSegmentTts(episode.id, segId, actor);
    } else if (claimed.jobType === 'ASSEMBLE_AUDIO') {
      await assembleEpisodeAudio(episode.id, actor);
    } else if (claimed.jobType === 'GENERATE_COVER') {
      await generateBrandedEpisodeCover(episode.id, actor);
    } else if (claimed.jobType === 'DISPATCH_VIDEO_API') {
      const settings = getPodcastSettings();
      const siteUrl = String(claimed.payload?.siteUrl || 'https://gordiyeh.ir');
      const callbackUrl = `${siteUrl.replace(/\/+$/, '')}/api/v1/podcast/webhooks/video`;
      const dispatched = await dispatchExternalVideoApiJob({
        episode,
        settings,
        callbackUrl,
        siteUrl,
      });
      const nowIso = new Date().toISOString();
      CommerceDB.savePodcastEpisode({
        ...episode,
        videoAsset: {
          ...episode.videoAsset,
          mode: 'EXTERNAL_API',
          status: 'WAITING_EXTERNAL',
          providerName: settings.externalProviders.videoApiProvider,
          externalJobId: dispatched.externalJobId,
          pollUrl: dispatched.pollUrl,
          updatedAt: nowIso,
        },
        updatedAt: nowIso,
      });
      return CommerceDB.savePodcastJob({
        ...claimed,
        status: 'WAITING_FOR_PROVIDER',
        stage: `waiting_external_${dispatched.externalJobId}`,
        progress: 65,
        updatedAt: nowIso,
      }) as PodcastJobRecord;
    } else if (claimed.jobType === 'SYNC_RSS_COM') {
      const settings = getPodcastSettings();
      const siteUrl = String(claimed.payload?.siteUrl || 'https://gordiyeh.ir');
      const res = await publishEpisodeToRssComApi({ episode, settings, siteUrl });
      const nowIso = new Date().toISOString();
      CommerceDB.savePodcastEpisode({
        ...episode,
        publications: {
          ...episode.publications,
          rssCom: {
            status: 'API_PUBLISHED',
            externalEpisodeId: res.externalEpisodeId,
            externalUrl: res.externalUrl,
            recordedAt: nowIso,
          },
        },
        updatedAt: nowIso,
      });
    } else if (claimed.jobType === 'UPLOAD_YOUTUBE') {
      const localPath = String(claimed.payload?.localVideoFilePath || '');
      const privacy = (claimed.payload?.privacyStatus || 'unlisted') as 'public' | 'unlisted' | 'private';
      const uploaded = await uploadEpisodeVideoToYouTube({
        episode,
        localVideoFilePath: localPath,
        privacyStatus: privacy,
      });
      const nowIso = new Date().toISOString();
      CommerceDB.savePodcastEpisode({
        ...episode,
        videoAsset: {
          ...episode.videoAsset,
          mode: 'EXTERNAL_URL',
          status: 'READY',
          externalUrl: uploaded.videoUrl,
          updatedAt: nowIso,
        },
        publications: {
          ...episode.publications,
          youtube: {
            ...episode.publications.youtube,
            status: 'API_PUBLISHED',
            videoId: uploaded.videoId,
            videoUrl: uploaded.videoUrl,
            recordedAt: nowIso,
          },
        },
        updatedAt: nowIso,
      });
    }

    return CommerceDB.savePodcastJob({
      ...claimed,
      status: 'COMPLETED',
      stage: 'done',
      progress: 100,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }) as PodcastJobRecord;
  } catch (err: any) {
    const canRetry =
      claimed.attempts < claimed.maxAttempts &&
      !(err instanceof PodcastServiceError && err.statusCode >= 400 && err.statusCode < 500);
    return CommerceDB.savePodcastJob({
      ...claimed,
      status: canRetry ? 'PENDING' : 'FAILED',
      stage: canRetry ? 'retry_scheduled' : 'failed',
      lastError: err?.message || 'Podcast job execution failed',
      updatedAt: new Date().toISOString(),
    }) as PodcastJobRecord;
  }
}

export function startPodcastWorkerLoop(
  loadArticleFn?: (articleId: string, slug: string) => Promise<UnifiedDocument | null>,
  intervalMs = 2500
): void {
  if (workerTimer || process.env.NODE_ENV === 'test') return;
  workerTimer = setInterval(() => {
    if (workerBusy) return;
    workerBusy = true;
    processNextPodcastJob(loadArticleFn)
      .catch((err) => {
        console.warn('[PodcastWorker] Tick error:', err?.message || err);
      })
      .finally(() => {
        workerBusy = false;
      });
  }, intervalMs);
}

export function stopPodcastWorkerLoop(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

