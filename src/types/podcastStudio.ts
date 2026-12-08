export type PodcastExecutionMode = 'MANUAL' | 'API' | 'HYBRID';

export type PodcastStageKey =
  | 'script'
  | 'audio'
  | 'subtitles'
  | 'cover'
  | 'video'
  | 'publish';

export type PodcastApprovalStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export interface PodcastPronunciationEntry {
  id: string;
  term: string;
  spokenForm: string;
  notes?: string;
  enabled: boolean;
}

export interface PodcastCategoryOverride {
  category: string;
  stylePrompt?: string;
  narratorMode?: 'single' | 'dual';
  defaultVoice?: string;
  secondaryVoice?: string;
  ttsProvider?: 'GEMINI_TTS' | 'ELEVENLABS';
  minMinutes?: number;
  targetMinutes?: number;
  maxMinutes?: number;
  introText?: string;
  outroText?: string;
  backgroundMusicUrl?: string;
  defaultStageModes?: Partial<Record<PodcastStageKey, PodcastExecutionMode>>;
}

export interface PodcastAudioProductionSettings {
  bitrateKbps: 128 | 192 | 256;
  sampleRateHz: 24000 | 44100 | 48000;
  channels: 1 | 2;
  loudnessNormalization: boolean;
  loudnessTargetLufs: number;
  silenceTrimming: boolean;
  backgroundMusicUrl?: string;
  backgroundVolume: number;
  fadeInSec: number;
  fadeOutSec: number;
  introAudioUrl?: string;
  outroAudioUrl?: string;
  pauseDurationMs: number;
}

export interface PodcastObjectStorageConfig {
  provider: 'LOCAL_DISK' | 'LIARA_S3' | 'CLOUDFLARE_R2';
  endpoint: string;
  region: string;
  bucket: string;
  publicBaseUrl: string;
  mirrorUploads: boolean;
}

export interface PodcastSystemSettings {
  enabled: boolean;
  modules: {
    autoGenerateOnPublish: boolean;
    autoSyncDetection: boolean;
    aiScriptEnabled: boolean;
    ttsEnabled: boolean;
    audioPostProcessEnabled: boolean;
    subtitlesEnabled: boolean;
    coverGenerationEnabled: boolean;
    externalVideoApiEnabled: boolean;
    rssFeedEnabled: boolean;
    youtubeSyncEnabled: boolean;
    storefrontPlayerEnabled: boolean;
    orphanCleanupEnabled: boolean;
  };
  defaultStageModes: Record<PodcastStageKey, PodcastExecutionMode>;
  editorial: {
    showName: string;
    showDescription: string;
    showArtworkUrl: string;
    authorName: string;
    language: 'fa';
    category: string;
    narratorMode: 'single' | 'dual';
    ttsProvider: 'GEMINI_TTS' | 'ELEVENLABS';
    defaultVoice: string;
    secondaryVoice: string;
    defaultScriptModel: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
    defaultTtsModel: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
    elevenLabsVoiceId: string;
    elevenLabsModelId: string;
    stylePrompt: string;
    wordsPerMinute: number;
    minMinutes: number;
    targetMinutes: number;
    maxMinutes: number;
    enforceMinDurationReview: boolean;
    introEnabled: boolean;
    outroEnabled: boolean;
    introText: string;
    outroText: string;
    outputFormat: 'wav' | 'mp3';
  };
  audioProduction: PodcastAudioProductionSettings;
  categoryOverrides: Record<string, PodcastCategoryOverride>;
  objectStorage: PodcastObjectStorageConfig;
  pronunciationDictionary: PodcastPronunciationEntry[];
  syncThresholds: {
    level1MaxPercent: number;
    level1MaxWords: number;
    level2MaxPercent: number;
    level2MaxWords: number;
    criticalKeywords: string[];
  };
  budget: {
    dailyLimitUsd: number;
    monthlyLimitUsd: number;
    perEpisodeLimitUsd: number;
    warningPercent: number;
    hardStopOnLimit: boolean;
    preferEconomyModel: boolean;
    autoSuspended?: boolean;
    suspendedAt?: string;
    suspensionReason?: string;
  };
  externalProviders: {
    videoApiProvider: 'NONE' | 'CUSTOM_WEBHOOK' | 'EXTERNAL_REST';
    videoApiEndpoint: string;
    rssComPlanMode: 'MANUAL_PACKAGE' | 'RSS_2_LOCAL_FEED' | 'RSS_COM_API';
    rssComApiBaseUrl: string;
    rssComPodcastId: string;
    youtubeWorkflowMode: 'MANUAL_RECORD' | 'YOUTUBE_API';
    youtubeDefaultPrivacy: 'public' | 'unlisted' | 'private';
  };
  updatedAt: string;
}

export interface PodcastStageApproval {
  status: PodcastApprovalStatus;
  updatedBy: string;
  updatedAt: string;
  notes?: string;
}

export interface PodcastSegment {
  id: string;
  order: number;
  heading: string;
  sectionKey: string;
  sectionHash: string;
  scriptText: string;
  estimatedSeconds: number;
  actualSeconds: number;
  audioUrl?: string;
  audioMime?: string;
  audioBytes?: number;
  provider?: 'MANUAL_UPLOAD' | 'GEMINI_TTS' | 'ELEVENLABS_TTS';
  model?: string;
  voiceName?: string;
  status: 'PENDING' | 'READY' | 'FAILED' | 'STALE' | 'MANUAL';
  qaStatus?: 'UNCHECKED' | 'PASSED' | 'WARNING';
  qaNotes?: string;
  lastError?: string;
  updatedAt: string;
}

export interface PodcastVideoAsset {
  mode: 'NONE' | 'MANUAL_UPLOAD' | 'EXTERNAL_URL' | 'EXTERNAL_API';
  status: 'NOT_STARTED' | 'WAITING_EXTERNAL' | 'READY' | 'FAILED';
  videoUrl?: string;
  externalUrl?: string;
  providerName?: string;
  externalJobId?: string;
  pollUrl?: string;
  durationSeconds?: number;
  notes?: string;
  updatedAt?: string;
}

export interface PodcastSyncEvaluation {
  previousFingerprint: string;
  newFingerprint: string;
  previousArticleVersion: number;
  newArticleVersion: number;
  changedWords: number;
  changedPercent: number;
  changedSectionKeys: string[];
  criticalKeywordTriggered?: string;
  level: 0 | 1 | 2 | 3;
  recommendedAction: 'NO_ACTION' | 'METADATA_ONLY' | 'PARTIAL_SEGMENTS' | 'FULL_REBUILD';
  reason: string;
  overriddenAction?: 'IGNORED' | 'PARTIAL_APPLIED' | 'FULL_REBUILD' | 'APPROVED_AS_IS';
  evaluatedAt: string;
}

export interface PodcastEpisodeRevision {
  version: number;
  savedAt: string;
  actor: string;
  reason: string;
  title: string;
  audioUrl?: string;
  audioFormat?: string;
  durationSeconds: number;
  coverImageUrl?: string;
  transcriptText?: string;
  srtContent?: string;
  vttContent?: string;
  videoAsset?: PodcastVideoAsset;
  segmentsSnapshot: PodcastSegment[];
}

export interface PodcastEpisodeAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  mode: PodcastExecutionMode | 'SYSTEM';
  stage: PodcastStageKey | 'sync' | 'rollback' | 'budget';
  action: string;
  details?: string;
}

export interface PodcastResolvedEpisodeConfig {
  category: string;
  stylePrompt: string;
  narratorMode: 'single' | 'dual';
  ttsProvider: 'GEMINI_TTS' | 'ELEVENLABS';
  defaultVoice: string;
  secondaryVoice: string;
  minMinutes: number;
  targetMinutes: number;
  maxMinutes: number;
  introText: string;
  outroText: string;
  backgroundMusicUrl?: string;
  stageModes: Record<PodcastStageKey, PodcastExecutionMode>;
  sources: Record<string, 'GLOBAL' | 'CATEGORY' | 'EPISODE'>;
}

export interface PodcastEpisode {
  id: string;
  articleId: string;
  articleSlug: string;
  articleTitle: string;
  articleCategory?: string;
  articleVersion: number;
  contentFingerprint: string;
  episodeNumber: number;
  seasonNumber: number;
  version: number;
  title: string;
  description: string;
  showNotes: string;
  inheritGlobal: boolean;
  useCategoryOverrides?: boolean;
  scriptLocked: boolean;
  stageModes: Record<PodcastStageKey, PodcastExecutionMode>;
  customOverrides?: Partial<{
    stylePrompt: string;
    narratorMode: 'single' | 'dual';
    ttsProvider: 'GEMINI_TTS' | 'ELEVENLABS';
    defaultVoice: string;
    secondaryVoice: string;
  }>;
  approvals: {
    script: PodcastStageApproval;
    audio: PodcastStageApproval;
    video: PodcastStageApproval;
    publish: PodcastStageApproval;
  };
  scheduledPublishAt?: string;
  segments: PodcastSegment[];
  audioUrl?: string;
  mirroredAudioUrl?: string;
  storageLocation?: 'LOCAL_DISK' | 'LIARA_S3' | 'CLOUDFLARE_R2';
  audioFormat?: 'wav' | 'mp3' | 'm4a' | 'ogg';
  durationSeconds: number;
  fileSizeBytes: number;
  audioQaStatus?: 'UNCHECKED' | 'PASSED' | 'NEEDS_REVIEW';
  audioQaSummary?: string;
  coverImageUrl?: string;
  mirroredCoverUrl?: string;
  transcriptText?: string;
  srtContent?: string;
  vttContent?: string;
  videoAsset: PodcastVideoAsset;
  publications: {
    website: {
      enabled: boolean;
      status: 'DRAFT' | 'PUBLISHED';
      publishedAt?: string;
    };
    rssFeed: {
      included: boolean;
      guid: string;
      publishedAt?: string;
    };
    rssCom: {
      status: 'NOT_PUBLISHED' | 'PACKAGE_READY' | 'MANUAL_RECORDED' | 'API_PUBLISHED';
      externalEpisodeId?: string;
      externalUrl?: string;
      recordedAt?: string;
    };
    youtube: {
      status: 'NOT_PUBLISHED' | 'MANUAL_RECORDED' | 'API_PUBLISHED';
      videoId?: string;
      videoUrl?: string;
      channelTitle?: string;
      revisionPolicy: 'KEEP_PUBLIC' | 'UNLIST' | 'PRIVATE';
      recordedAt?: string;
    };
  };
  syncEvaluation?: PodcastSyncEvaluation;
  revisions: PodcastEpisodeRevision[];
  auditTrail: PodcastEpisodeAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export type PodcastJobStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'WAITING_FOR_PROVIDER'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export type PodcastJobType =
  | 'GENERATE_SCRIPT'
  | 'GENERATE_SEGMENT_TTS'
  | 'ASSEMBLE_AUDIO'
  | 'SYNC_ARTICLE'
  | 'GENERATE_SUBTITLES'
  | 'GENERATE_COVER'
  | 'DISPATCH_VIDEO_API'
  | 'UPLOAD_YOUTUBE'
  | 'SYNC_RSS_COM';

export interface PodcastJobRecord {
  id: string;
  idempotencyKey: string;
  episodeId: string;
  articleId: string;
  jobType: PodcastJobType;
  status: PodcastJobStatus;
  priority: number;
  stage: string;
  progress: number;
  attempts: number;
  maxAttempts: number;
  payload: Record<string, any>;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface PodcastUsageLogEntry {
  id: string;
  episodeId: string;
  articleId: string;
  provider: string;
  model: string;
  task: string;
  inputUnits: number;
  outputUnits: number;
  estimatedCostUsd: number;
  isEstimate: boolean;
  createdAt: string;
}

export interface PodcastProviderCostBreakdown {
  provider: string;
  callCount: number;
  inputUnits: number;
  outputUnits: number;
  estimatedCostUsd: number;
  lastUsedAt?: string;
}

export interface PodcastModelCostBreakdown {
  provider: string;
  model: string;
  callCount: number;
  inputUnits: number;
  outputUnits: number;
  estimatedCostUsd: number;
}

export interface PodcastDailyCostPoint {
  date: string;
  callCount: number;
  estimatedCostUsd: number;
}

export interface PodcastFinancesOverview {
  spend: {
    dailyUsd: number;
    monthlyUsd: number;
    totalAllTimeUsd: number;
    totalCalls: number;
  };
  budget: PodcastSystemSettings['budget'];
  dailyPercent: number;
  monthlyPercent: number;
  warningActive: boolean;
  autoSuspended: boolean;
  byProvider: PodcastProviderCostBreakdown[];
  byModel: PodcastModelCostBreakdown[];
  dailyTrend: PodcastDailyCostPoint[];
  recentLogs: PodcastUsageLogEntry[];
  isEstimateNotice: string;
}
