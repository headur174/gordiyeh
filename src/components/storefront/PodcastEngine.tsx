import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Headphones,
  Play,
  Pause,
  Square,
  Gauge,
  Mic,
  ChevronDown,
  Check,
  Loader2,
} from 'lucide-react';
import type { PodcastConfig } from '../../types/cms';
import {
  A11Y_SPEECH_STATUS_EVENT,
  pauseSpeakingAudio,
  resumeSpeakingAudio,
  setActiveSpeechPlaybackRate,
  speakPersianText,
  stopSpeaking,
} from '../../utils/accessibility';
import { PLAYBACK_SPEED_OPTIONS } from '../../utils/podcastAudioMixer';

export interface PodcastEngineProps {
  articleId: string;
  title: string;
  contentText: string;
  podcastAudioUrl?: string;
  podcastConfig?: PodcastConfig;
  className?: string;
}

const STUDIO_WAV_ID = '__gordiyeh_studio_wav__';
const SMART_PERSIAN_ID = '__gordiyeh_smart_persian__';

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function splitFallbackChunks(rawText: string, maxLen = 220): string[] {
  const clean = rawText.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!؟\n؛])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let buffer = '';
  for (const s of sentences) {
    if ((buffer + ' ' + s).trim().length <= maxLen) {
      buffer = buffer ? `${buffer} ${s}` : s;
    } else {
      if (buffer) chunks.push(buffer);
      buffer = s.slice(0, maxLen);
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

export const PodcastEngine: React.FC<PodcastEngineProps> = ({
  articleId,
  title,
  contentText,
  podcastAudioUrl,
  podcastConfig,
  className = '',
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeRunIdRef = useRef(0);
  const speedMenuRef = useRef<HTMLDivElement | null>(null);
  const voiceMenuRef = useRef<HTMLDivElement | null>(null);

  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() =>
    podcastAudioUrl ? STUDIO_WAV_ID : SMART_PERSIAN_ID
  );

  const [playbackState, setPlaybackState] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle');
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(podcastConfig?.playbackRate || 1);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);
  const [showVoiceMenu, setShowVoiceMenu] = useState<boolean>(false);

  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [chunkProgress, setChunkProgress] = useState<{ index: number; total: number } | null>(null);

  const fullNarrationText = useMemo(() => `${title}. ${contentText || ''}`.trim(), [title, contentText]);
  const fallbackChunks = useMemo(() => splitFallbackChunks(fullNarrationText), [fullNarrationText]);
  const persianVoices = useMemo(
    () => browserVoices.filter((v) => v.lang.toLowerCase().startsWith('fa')),
    [browserVoices]
  );

  useEffect(() => {
    if (!showSpeedMenu && !showVoiceMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setShowSpeedMenu(false);
      }
      if (voiceMenuRef.current && !voiceMenuRef.current.contains(e.target as Node)) {
        setShowVoiceMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSpeedMenu(false);
        setShowVoiceMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showSpeedMenu, showVoiceMenu]);

  useEffect(() => {
    const onSpeechStatus = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (selectedVoiceId !== SMART_PERSIAN_ID) return;
      if (detail?.status === 'loading') {
        setPlaybackState('loading');
      } else if (detail?.status === 'speaking') {
        setPlaybackState('playing');
      } else if (detail?.status === 'paused') {
        setPlaybackState('paused');
      } else if (detail?.status === 'idle' || detail?.status === 'error') {
        setPlaybackState('idle');
        setChunkProgress(null);
      }
      if (typeof detail?.chunkIndex === 'number' && typeof detail?.totalChunks === 'number') {
        setChunkProgress({ index: detail.chunkIndex, total: detail.totalChunks });
      }
    };
    window.addEventListener(A11Y_SPEECH_STATUS_EVENT, onSpeechStatus);
    return () => window.removeEventListener(A11Y_SPEECH_STATUS_EVENT, onSpeechStatus);
  }, [selectedVoiceId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => setBrowserVoices(window.speechSynthesis.getVoices() || []);
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
  }, []);

  const stopAllPlayback = useCallback(() => {
    activeRunIdRef.current += 1;
    stopSpeaking();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
    }
    setPlaybackState('idle');
    setAudioCurrentTime(0);
    setChunkProgress(null);
  }, []);

  useEffect(() => {
    stopAllPlayback();
    setAudioDuration(0);
    setPlaybackSpeed(podcastConfig?.playbackRate || 1);
    setSelectedVoiceId(podcastAudioUrl ? STUDIO_WAV_ID : SMART_PERSIAN_ID);
  }, [articleId, podcastAudioUrl, podcastConfig?.playbackRate, stopAllPlayback]);

  useEffect(() => {
    return () => stopAllPlayback();
  }, [stopAllPlayback]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
    setActiveSpeechPlaybackRate(playbackSpeed);
  }, [playbackSpeed]);

  const speakWebSpeechChunk = useCallback(
    (startIdx: number, voiceUri: string, rate: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || fallbackChunks.length === 0) {
        setPlaybackState('idle');
        return;
      }
      const runId = ++activeRunIdRef.current;
      window.speechSynthesis.cancel();
      const chosenVoice =
        browserVoices.find((v) => v.voiceURI === voiceUri) || persianVoices[0] || browserVoices[0] || null;

      const speakNext = (idx: number) => {
        if (activeRunIdRef.current !== runId) return;
        if (idx >= fallbackChunks.length) {
          setPlaybackState('idle');
          setChunkProgress(null);
          return;
        }
        setChunkProgress({ index: idx, total: fallbackChunks.length });
        const utterance = new SpeechSynthesisUtterance(fallbackChunks[idx]);
        if (chosenVoice) {
          utterance.voice = chosenVoice;
          utterance.lang = chosenVoice.lang || 'fa-IR';
        } else {
          utterance.lang = 'fa-IR';
        }
        utterance.rate = Math.max(0.5, Math.min(2.0, rate));
        utterance.onend = () => {
          if (activeRunIdRef.current === runId) speakNext(idx + 1);
        };
        utterance.onerror = () => {
          if (activeRunIdRef.current === runId) setPlaybackState('idle');
        };
        window.speechSynthesis.speak(utterance);
      };
      speakNext(startIdx);
    },
    [fallbackChunks, browserVoices, persianVoices]
  );

  const handlePlayPause = async () => {
    if (selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl && audioRef.current) {
      if (playbackState === 'playing') {
        audioRef.current.pause();
        setPlaybackState('paused');
        return;
      }
      audioRef.current.playbackRate = playbackSpeed;
      await audioRef.current.play().then(() => setPlaybackState('playing')).catch(() => {});
      return;
    }

    if (selectedVoiceId === SMART_PERSIAN_ID) {
      if (playbackState === 'playing') {
        if (pauseSpeakingAudio()) {
          setPlaybackState('paused');
        } else {
          stopAllPlayback();
        }
        return;
      }
      if (playbackState === 'paused') {
        const resumed = await resumeSpeakingAudio();
        if (resumed) {
          setPlaybackState('playing');
          return;
        }
      }
      setPlaybackState('loading');
      const ok = await speakPersianText(fullNarrationText, playbackSpeed);
      if (!ok) {
        setPlaybackState('idle');
      }
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (playbackState === 'playing') {
        window.speechSynthesis.pause();
        setPlaybackState('paused');
        return;
      }
      if (playbackState === 'paused' && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setPlaybackState('playing');
        return;
      }
      setPlaybackState('playing');
      speakWebSpeechChunk(chunkProgress?.index || 0, selectedVoiceId, playbackSpeed);
    }
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setPlaybackSpeed(nextSpeed);
    setShowSpeedMenu(false);
    if (
      playbackState === 'playing' &&
      selectedVoiceId !== STUDIO_WAV_ID &&
      selectedVoiceId !== SMART_PERSIAN_ID
    ) {
      speakWebSpeechChunk(chunkProgress?.index || 0, selectedVoiceId, nextSpeed);
    }
  };

  const handleVoiceChange = (nextVoiceId: string) => {
    stopAllPlayback();
    setSelectedVoiceId(nextVoiceId);
    setShowVoiceMenu(false);
  };

  const statusText = useMemo(() => {
    if (playbackState === 'loading') return 'در حال آماده‌سازی صدا...';
    if (selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl) {
      return audioDuration > 0
        ? `${formatAudioSeconds(audioCurrentTime)} / ${formatAudioSeconds(audioDuration)}`
        : 'پادکست صوتی مقاله';
    }
    if (chunkProgress && chunkProgress.total > 1 && playbackState !== 'idle') {
      return `بخش ${(chunkProgress.index + 1).toLocaleString('fa-IR')} از ${chunkProgress.total.toLocaleString('fa-IR')}`;
    }
    return playbackState === 'playing'
      ? 'در حال پخش نسخه صوتی'
      : playbackState === 'paused'
      ? 'متوقف‌شده'
      : 'شنیدن نسخه صوتی فارسی';
  }, [playbackState, selectedVoiceId, podcastAudioUrl, audioCurrentTime, audioDuration, chunkProgress]);

  const progressPct =
    selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl && audioDuration > 0
      ? Math.min(100, Math.round((audioCurrentTime / audioDuration) * 100))
      : chunkProgress && chunkProgress.total > 0
      ? Math.min(100, Math.round(((chunkProgress.index + 1) / chunkProgress.total) * 100))
      : 0;

  return (
    <section
      dir="rtl"
      aria-label="نسخه صوتی مقاله"
      className={`px-4 py-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xs text-right ${className}`}
    >
      {podcastAudioUrl && (
        <audio
          ref={audioRef}
          src={podcastAudioUrl}
          preload="metadata"
          onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || 0)}
          onEnded={() => {
            setPlaybackState('idle');
            setAudioCurrentTime(0);
          }}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Right side: Play/Pause + Clean Title & Time */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => void handlePlayPause()}
            aria-label={playbackState === 'playing' ? 'توقف موقت' : 'پخش پادکست مقاله'}
            className="w-10 h-10 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {playbackState === 'loading' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : playbackState === 'playing' ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 mr-0.5" />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-main)]">
              <Headphones className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl
                  ? 'پادکست صوتی مقاله'
                  : 'دستیار روخوانی صوتی مقاله'}
              </span>
              <span className="text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
                · {statusText}
              </span>
            </div>

            {selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl ? (
              <input
                type="range"
                min={0}
                max={audioDuration || 100}
                step={0.5}
                value={Math.min(audioCurrentTime, audioDuration || 100)}
                onChange={(e) => {
                  const nextTime = Number(e.target.value);
                  setAudioCurrentTime(nextTime);
                  if (audioRef.current) audioRef.current.currentTime = nextTime;
                }}
                className="w-full accent-[var(--accent-primary)] cursor-pointer h-1 block"
                aria-label="نوار زمان پادکست مقاله"
              />
            ) : playbackState !== 'idle' && progressPct > 0 ? (
              <div className="w-full h-1 rounded-full bg-[var(--bg-card)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* Left side: Minimal Speed Dropdown + Voice Switch + Stop */}
        <div className="flex items-center gap-1.5 shrink-0">
          {playbackState !== 'idle' && (
            <button
              type="button"
              onClick={stopAllPlayback}
              className="p-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:border-rose-500/40 text-rose-500 cursor-pointer transition-colors"
              aria-label="توقف کامل پخش"
              title="توقف"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          )}

          {/* Compact Speed Dropdown (0.5x to 4x) */}
          <div className="relative" ref={speedMenuRef}>
            <button
              type="button"
              onClick={() => setShowSpeedMenu((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={showSpeedMenu}
              aria-label={`سرعت پخش ${playbackSpeed}x`}
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                showSpeedMenu || playbackSpeed !== 1
                  ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums font-mono" dir="ltr">
                {playbackSpeed}x
              </span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${showSpeedMenu ? 'rotate-180' : ''}`}
              />
            </button>

            {showSpeedMenu && (
              <div
                role="menu"
                aria-label="سرعت پخش"
                className="absolute left-0 mt-2 w-40 rounded-2xl bg-[#161B18]/98 text-[#F7F3EA] border border-white/15 shadow-2xl py-1.5 z-40 backdrop-blur-md"
              >
                <div className="max-h-60 overflow-y-auto py-0.5">
                  {PLAYBACK_SPEED_OPTIONS.map((spd) => {
                    const active = playbackSpeed === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => handleSpeedChange(spd)}
                        className={`w-full px-3 py-1.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                            : 'text-white/90 hover:bg-white/10'
                        }`}
                      >
                        <span className="font-mono tabular-nums" dir="ltr">
                          {spd === 1 ? '1x (عادی)' : `${spd}x`}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Optional Compact Voice Selector Menu */}
          {(podcastAudioUrl || persianVoices.length > 0) && (
            <div className="relative" ref={voiceMenuRef}>
              <button
                type="button"
                onClick={() => setShowVoiceMenu((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={showVoiceMenu}
                aria-label="انتخاب صدای گوینده"
                title="انتخاب گوینده"
                className={`p-2 rounded-xl border cursor-pointer transition-colors ${
                  showVoiceMenu
                    ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
              </button>

              {showVoiceMenu && (
                <div
                  role="menu"
                  aria-label="گوینده"
                  className="absolute left-0 mt-2 w-56 rounded-2xl bg-[#161B18]/98 text-[#F7F3EA] border border-white/15 shadow-2xl py-1.5 z-40 backdrop-blur-md text-right"
                >
                  {podcastAudioUrl && (
                    <button
                      type="button"
                      onClick={() => handleVoiceChange(STUDIO_WAV_ID)}
                      className={`w-full px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        selectedVoiceId === STUDIO_WAV_ID
                          ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                          : 'text-white/90 hover:bg-white/10'
                      }`}
                    >
                      <span>پادکست ضبط‌شده مقاله</span>
                      {selectedVoiceId === STUDIO_WAV_ID && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleVoiceChange(SMART_PERSIAN_ID)}
                    className={`w-full px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                      selectedVoiceId === SMART_PERSIAN_ID
                        ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                        : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    <span>صدای استودیویی فارسی گُردیه</span>
                    {selectedVoiceId === SMART_PERSIAN_ID && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                  {persianVoices.map((v) => (
                    <button
                      key={v.voiceURI}
                      type="button"
                      onClick={() => handleVoiceChange(v.voiceURI)}
                      className={`w-full px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        selectedVoiceId === v.voiceURI
                          ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                          : 'text-white/90 hover:bg-white/10'
                      }`}
                    >
                      <span className="truncate">{v.name}</span>
                      {selectedVoiceId === v.voiceURI && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
