import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Mic,
  Sparkles,
  Volume2,
  Play,
  Pause,
  RefreshCw,
  Headphones,
  Gauge,
  Radio,
  Waves,
  Save,
  Sliders,
} from 'lucide-react';
import type {
  UnifiedDocument,
  PodcastConfig,
  PodcastBackgroundSpace,
  SyntheticSoundProfile,
} from '../../../types/cms';
import { derivePlainTextFromBlocks } from '../../../types/cms';
import {
  SYNTHETIC_SOUND_PROFILES,
  BACKGROUND_SPACES,
  PLAYBACK_SPEED_OPTIONS,
  PodcastAudioSpaceEngine,
} from '../../../utils/podcastAudioMixer';
import { useModalAccessibility } from '../../../hooks/useModalAccessibility';

interface ArticleAudioStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: UnifiedDocument;
  onApplyAudioToDocument: (patch: {
    podcastAudioUrl?: string;
    podcastConfig: PodcastConfig;
  }) => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

const VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore — گرم، متین و تحریریه' },
  { id: 'Zephyr', label: 'Zephyr — روشن، روان و ملایم' },
  { id: 'Puck', label: 'Puck — صمیمی و پرانرژی' },
  { id: 'Charon', label: 'Charon — عمیق و مستند' },
  { id: 'Fenrir', label: 'Fenrir — جدی و تحلیلی' },
];

export const ArticleAudioStudioModal: React.FC<ArticleAudioStudioModalProps> = ({
  isOpen,
  onClose,
  document: doc,
  onApplyAudioToDocument,
  onNotify,
}) => {
  const defaultCfg: PodcastConfig = doc.podcastConfig || {
    speakerMode: 'single',
    voiceName: 'Kore',
    secondaryVoiceName: 'Puck',
    stylePrompt: 'گوینده مجله تخصصی گجت، لحن گرم، متین و صادقانه',
    secondStylePrompt: 'تحلیلگر فنی کنجکاو و دقیق',
    pace: 'normal',
    playbackRate: 1,
    syntheticSoundProfile: 'editorial',
    backgroundSpace: 'warm-lounge',
    ambientVolume: 0.16,
    script: '',
  };

  const [config, setConfig] = useState<PodcastConfig>(defaultCfg);
  const [audioUrl, setAudioUrl] = useState<string>(doc.podcastAudioUrl || '');
  const [scriptLoading, setScriptLoading] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);

  // Playback & live acoustic space preview
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const engineRef = useRef<PodcastAudioSpaceEngine | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isTestingSpace, setIsTestingSpace] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConfig({
        ...defaultCfg,
        ...(doc.podcastConfig || {}),
        backgroundSpace: doc.podcastConfig?.backgroundSpace || 'warm-lounge',
        syntheticSoundProfile: doc.podcastConfig?.syntheticSoundProfile || 'editorial',
        ambientVolume: doc.podcastConfig?.ambientVolume ?? 0.16,
        playbackRate: doc.podcastConfig?.playbackRate ?? 1,
      });
      setAudioUrl(doc.podcastAudioUrl || '');
    } else {
      engineRef.current?.stopAmbientBed();
      setIsPlayingAudio(false);
      setIsTestingSpace(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, doc.id]);

  useEffect(() => {
    if (!engineRef.current) {
      engineRef.current = new PodcastAudioSpaceEngine();
    }
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync live acoustic space & speed while playing
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = config.playbackRate || 1;
    }
    if (isPlayingAudio || isTestingSpace) {
      engineRef.current?.configure(
        config.backgroundSpace || 'warm-lounge',
        config.ambientVolume ?? 0.16,
        audioRef.current
      );
    }
  }, [
    config.backgroundSpace,
    config.ambientVolume,
    config.playbackRate,
    isPlayingAudio,
    isTestingSpace,
  ]);

  const audioStudioDialogRef = useModalAccessibility<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  const updateCfg = (patch: Partial<PodcastConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const applySoundProfile = (profileId: SyntheticSoundProfile) => {
    const preset = SYNTHETIC_SOUND_PROFILES.find((p) => p.id === profileId);
    if (!preset) return;
    updateCfg({
      syntheticSoundProfile: profileId,
      voiceName: preset.defaultVoice,
      secondaryVoiceName: preset.secondaryVoice,
      stylePrompt: preset.stylePrompt,
      secondStylePrompt: preset.secondStylePrompt,
    });
  };

  const handleGenerateScript = async () => {
    setScriptLoading(true);
    try {
      const plainText = derivePlainTextFromBlocks(doc.blocks);
      const res = await fetch('/api/v1/admin/cms/podcast/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: doc.title,
          plainText,
          speakerMode: config.speakerMode,
          stylePrompt: config.stylePrompt,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify?.('error', json.error || 'تولید خودکار متن پادکست ناموفق بود.');
        return;
      }
      updateCfg({ script: json.script || '' });
      onNotify?.('success', 'متن پادکست مقاله توسط هوش مصنوعی آماده شد.');
    } catch {
      onNotify?.('error', 'خطا در برقراری ارتباط با سرویس تنظیم متن.');
    } finally {
      setScriptLoading(false);
    }
  };

  const handleGenerateAudio = async () => {
    const scriptText = (config.script || derivePlainTextFromBlocks(doc.blocks)).trim();
    if (scriptText.length < 10) {
      onNotify?.('error', 'ابتدا متن پادکست را بنویسید یا دکمه‌ی تنظیم خودکار را بزنید.');
      return;
    }
    setAudioLoading(true);
    try {
      const res = await fetch('/api/v1/admin/cms/podcast/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...config,
          script: scriptText,
          slug: doc.slug,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify?.('error', json.error || 'تولید فایل صوتی پادکست ناموفق بود.');
        return;
      }
      const nextUrl = json.audioUrl || '';
      setAudioUrl(nextUrl);
      const updatedCfg = { ...config, script: scriptText };
      setConfig(updatedCfg);
      onApplyAudioToDocument({ podcastAudioUrl: nextUrl, podcastConfig: updatedCfg });
      onNotify?.('success', 'فایل صوتی پادکست ساخته شد و به مقاله متصل گردید.');
    } catch {
      onNotify?.('error', 'خطا در ساخت فایل صوتی پادکست.');
    } finally {
      setAudioLoading(false);
    }
  };

  const togglePlayPreview = async () => {
    if (!audioUrl || !audioRef.current) return;
    if (isPlayingAudio) {
      audioRef.current.pause();
      engineRef.current?.stopAmbientBed();
      setIsPlayingAudio(false);
      return;
    }
    setIsTestingSpace(false);
    audioRef.current.playbackRate = config.playbackRate || 1;
    await engineRef.current?.startAmbientBed(
      config.backgroundSpace || 'warm-lounge',
      config.ambientVolume ?? 0.16,
      audioRef.current
    );
    await audioRef.current.play().catch(() => {});
    setIsPlayingAudio(true);
  };

  const toggleTestBackgroundSpace = async () => {
    if (isTestingSpace) {
      engineRef.current?.stopAmbientBed();
      setIsTestingSpace(false);
      return;
    }
    if (isPlayingAudio && audioRef.current) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    }
    await engineRef.current?.startAmbientBed(
      config.backgroundSpace || 'warm-lounge',
      Math.max(0.22, config.ambientVolume ?? 0.16),
      audioRef.current
    );
    setIsTestingSpace(true);
  };

  const handleSaveSettingsOnly = () => {
    onApplyAudioToDocument({ podcastAudioUrl: audioUrl, podcastConfig: config });
    onNotify?.('success', 'تنظیمات صدای مصنوعی، سرعت و فضای پس‌زمینه روی مقاله ذخیره شد.');
    onClose();
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 font-sans"
    >
      <div ref={audioStudioDialogRef} role="dialog" aria-modal="true" aria-labelledby="article-audio-modal-title" className="w-full max-w-5xl max-h-[92vh] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-right">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <h2 id="article-audio-modal-title" className="text-sm sm:text-base font-bold text-[var(--text-main)]">
                استودیوی هوشمند تبدیل مقاله به پادکست صوتی
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] line-clamp-1">
                شخصی‌سازی صدای مصنوعی گوینده، سرعت پخش و فضای آکوستیک پس‌زمینه برای: {doc.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* Right Column (7 cols): Synthetic Sound Presets, Voice Config & Background Space */}
          <div className="lg:col-span-7 space-y-4">
            {/* 1. Synthetic Sound Profile Cards */}
            <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <Radio className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>۱. انتخاب پروفیل صدای مصنوعی و سبک اجرا</span>
                </span>
                <div className="inline-flex rounded-lg border border-[var(--border-color)] overflow-hidden">
                  {[
                    { id: 'single' as const, label: 'تک‌گوینده' },
                    { id: 'dual' as const, label: 'گفتگوی دوتایی' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateCfg({ speakerMode: m.id })}
                      className={`px-3 py-1 text-[11px] font-bold cursor-pointer ${
                        config.speakerMode === m.id
                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SYNTHETIC_SOUND_PROFILES.map((prof) => {
                  const active = (config.syntheticSoundProfile || 'editorial') === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => applySoundProfile(prof.id)}
                      className={`p-2.5 rounded-xl border text-right cursor-pointer transition-all space-y-0.5 ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                      }`}
                    >
                      <div className="font-bold text-[var(--text-main)]">{prof.label}</div>
                      <div className="text-[10px] text-[var(--text-muted)] leading-relaxed">
                        {prof.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    {config.speakerMode === 'dual' ? 'صدای گوینده اول (مهرسا)' : 'موتور صدای مصنوعی'}
                  </label>
                  <select
                    value={config.voiceName}
                    onChange={(e) => updateCfg({ voiceName: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                {config.speakerMode === 'dual' && (
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      صدای گوینده دوم (کیان)
                    </label>
                    <select
                      value={config.secondaryVoiceName || 'Puck'}
                      onChange={(e) => updateCfg({ secondaryVoiceName: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* 2. Background Acoustic Space & Ambient Synth Bed */}
            <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <Waves className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>۲. فضای پس‌زمینه و آکوستیک پادکست</span>
                </span>
                <button
                  type="button"
                  onClick={() => void toggleTestBackgroundSpace()}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                    isTestingSpace
                      ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300'
                      : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-main)]'
                  }`}
                >
                  {isTestingSpace ? <Pause className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{isTestingSpace ? 'توقف تست فضا' : 'شنیدن صدای فضا'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {BACKGROUND_SPACES.map((sp) => {
                  const active = (config.backgroundSpace || 'warm-lounge') === sp.id;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() =>
                        updateCfg({ backgroundSpace: sp.id as PodcastBackgroundSpace })
                      }
                      className={`p-2.5 rounded-xl border text-right cursor-pointer transition-all space-y-0.5 ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                      }`}
                    >
                      <div className="font-bold text-[var(--text-main)]">{sp.label}</div>
                      <div className="text-[10px] text-[var(--text-muted)] leading-relaxed">
                        {sp.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Ambient Volume Slider */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-muted)] flex items-center gap-1">
                      <Sliders className="w-3 h-3" />
                      <span>بلندی صدای فضای پس‌زمینه</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[var(--text-main)]">
                      {Math.round(((config.ambientVolume ?? 0.16) / 0.4) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.02}
                    value={config.ambientVolume ?? 0.16}
                    onChange={(e) => updateCfg({ ambientVolume: Number(e.target.value) })}
                    className="w-full accent-[var(--accent-primary)] cursor-pointer"
                  />
                </div>

                {/* Playback Speed Control */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-muted)] flex items-center gap-1">
                      <Gauge className="w-3 h-3" />
                      <span>سرعت پخش پیش‌فرض</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[var(--text-main)]">
                      {config.playbackRate || 1}x
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {PLAYBACK_SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() =>
                          updateCfg({
                            playbackRate: spd,
                            pace: spd < 0.95 ? 'slow' : spd > 1.1 ? 'fast' : 'normal',
                          })
                        }
                        className={`px-2 py-1 rounded text-[11px] font-bold tabular-nums cursor-pointer ${
                          (config.playbackRate || 1) === spd
                            ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                            : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)]'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Left Column (5 cols): AI Script Generation + Audio Synthesis + Mixed Player */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2.5 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-[var(--text-main)]">
                  ۳. متن و کارگردانی پادکست مقاله
                </label>
                <button
                  type="button"
                  disabled={scriptLoading}
                  onClick={() => void handleGenerateScript()}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {scriptLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>تنظیم خودکار از مقاله</span>
                </button>
              </div>

              <input
                type="text"
                value={config.stylePrompt}
                onChange={(e) => updateCfg({ stylePrompt: e.target.value })}
                placeholder="لحن دلخواه گوینده..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] text-[var(--text-main)]"
              />

              <textarea
                rows={9}
                value={config.script}
                onChange={(e) => updateCfg({ script: e.target.value })}
                placeholder={
                  config.speakerMode === 'dual'
                    ? 'مهرسا: سلام به همه...\nکیان: سلام، امروز درباره...'
                    : 'متن پادکست را اینجا بنویسید یا با هوش مصنوعی از مقاله بسازید...'
                }
                className="w-full flex-1 px-3 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs leading-relaxed text-[var(--text-main)]"
              />

              <button
                type="button"
                disabled={audioLoading}
                onClick={() => void handleGenerateAudio()}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {audioLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
                <span>
                  {audioLoading
                    ? 'در حال تولید صدای هوش مصنوعی...'
                    : 'تولید پادکست صوتی هوش مصنوعی'}
                </span>
              </button>
            </div>

            {/* Live Mixed Playback Card */}
            {audioUrl && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-active)]/40 space-y-2.5">
                <audio
                  ref={audioRef}
                  src={audioUrl}
                  onEnded={() => {
                    engineRef.current?.stopAmbientBed();
                    setIsPlayingAudio(false);
                  }}
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void togglePlayPreview()}
                      className="w-9 h-9 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center cursor-pointer shrink-0"
                    >
                      {isPlayingAudio ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 mr-0.5" />
                      )}
                    </button>
                    <div>
                      <div className="font-bold text-[var(--text-main)]">
                        پخش زنده با میکس فضای پس‌زمینه
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        فضا:{' '}
                        {BACKGROUND_SPACES.find((s) => s.id === config.backgroundSpace)?.shortLabel ||
                          'رادیویی گرم'}{' '}
                        · سرعت {config.playbackRate || 1}x
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-muted)]">
            تنظیمات صدای مصنوعی، سرعت پخش و فضای پس‌زمینه روی مقاله ذخیره و در پلیر مجله پخش می‌شوند.
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] cursor-pointer"
            >
              بستن
            </button>
            <button
              type="button"
              onClick={handleSaveSettingsOnly}
              className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>اعمال تنظیمات روی مقاله</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
