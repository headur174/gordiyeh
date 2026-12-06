import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Headphones,
  Play,
  Pause,
  Square,
  Volume2,
  Waves,
  SlidersHorizontal,
  Gauge,
  Mic,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { PodcastConfig, PodcastBackgroundSpace } from '../../types/cms';
import { speakPersianText, stopSpeaking } from '../../utils/accessibility';
import {
  BACKGROUND_SPACES,
  PLAYBACK_SPEED_OPTIONS,
  SYNTHETIC_SOUND_PROFILES,
  PodcastAudioSpaceEngine,
} from '../../utils/podcastAudioMixer';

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

function splitIntoSpeechChunks(rawText: string, maxLen = 220): string[] {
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
      if (s.length <= maxLen) {
        buffer = s;
      } else {
        // Split very long sentence by words
        const words = s.split(' ');
        let sub = '';
        for (const w of words) {
          if ((sub + ' ' + w).trim().length <= maxLen) {
            sub = sub ? `${sub} ${w}` : w;
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        buffer = sub;
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
  const spaceEngineRef = useRef<PodcastAudioSpaceEngine | null>(null);
  const activeRunIdRef = useRef(0);

  // Web Speech API discovered browser voices
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() =>
    podcastAudioUrl ? STUDIO_WAV_ID : SMART_PERSIAN_ID
  );

  // Playback & customization state
  const [playbackState, setPlaybackState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(
    podcastConfig?.playbackRate || 1
  );
  const [backgroundSpace, setBackgroundSpace] = useState<PodcastBackgroundSpace>(
    podcastConfig?.backgroundSpace || 'warm-lounge'
  );
  const [ambientVolume, setAmbientVolume] = useState<number>(
    podcastConfig?.ambientVolume ?? 0.16
  );
  const [showControls, setShowControls] = useState<boolean>(false);

  // Progress state (audio file time or Web Speech chunk index)
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [currentChunkIdx, setCurrentChunkIdx] = useState(0);

  const chunks = useMemo(() => {
    const fullText = `${title}. ${contentText || ''}`.trim();
    return splitIntoSpeechChunks(fullText);
  }, [title, contentText]);

  const persianVoices = useMemo(
    () => browserVoices.filter((v) => v.lang.toLowerCase().startsWith('fa')),
    [browserVoices]
  );

  // Discover Web Speech API voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setBrowserVoices(list);
      // Automatically pick native Persian Web Speech voice if present and no Studio WAV exists
      if (!podcastAudioUrl) {
        const nativeFa = list.find((v) => v.lang.toLowerCase().startsWith('fa'));
        if (nativeFa) {
          setSelectedVoiceId((prev) =>
            prev === SMART_PERSIAN_ID ? nativeFa.voiceURI : prev
          );
        }
      }
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [podcastAudioUrl]);

  // Initialize PodcastAudioSpaceEngine
  useEffect(() => {
    if (!spaceEngineRef.current) {
      spaceEngineRef.current = new PodcastAudioSpaceEngine();
    }
    return () => {
      spaceEngineRef.current?.dispose();
      spaceEngineRef.current = null;
    };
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
    spaceEngineRef.current?.stopAmbientBed();
    setPlaybackState('idle');
    setAudioCurrentTime(0);
    setCurrentChunkIdx(0);
  }, []);

  // Sync defaults & stop previous article narration cleanly when articleId changes
  useEffect(() => {
    stopAllPlayback();
    setAudioDuration(0);
    setPlaybackSpeed(podcastConfig?.playbackRate || 1);
    setBackgroundSpace(podcastConfig?.backgroundSpace || 'warm-lounge');
    setAmbientVolume(podcastConfig?.ambientVolume ?? 0.16);
    setSelectedVoiceId((prev) => {
      if (podcastAudioUrl) return STUDIO_WAV_ID;
      if (prev === STUDIO_WAV_ID) {
        return persianVoices[0]?.voiceURI || SMART_PERSIAN_ID;
      }
      return prev;
    });
  }, [
    articleId,
    podcastAudioUrl,
    podcastConfig?.playbackRate,
    podcastConfig?.backgroundSpace,
    podcastConfig?.ambientVolume,
    stopAllPlayback,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAllPlayback();
    };
  }, [stopAllPlayback]);

  // Live update speed & background ambient sound bed while active
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
    if (playbackState === 'playing') {
      spaceEngineRef.current?.configure(
        backgroundSpace,
        ambientVolume,
        selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl ? audioRef.current : null
      );
    }
  }, [
    playbackSpeed,
    backgroundSpace,
    ambientVolume,
    playbackState,
    selectedVoiceId,
    podcastAudioUrl,
  ]);

  const speakWebSpeechChunk = useCallback(
    (startIdx: number, voiceUri: string, rate: number) => {
      if (
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        chunks.length === 0
      ) {
        setPlaybackState('idle');
        spaceEngineRef.current?.stopAmbientBed();
        return;
      }

      const runId = ++activeRunIdRef.current;
      window.speechSynthesis.cancel();

      const chosenVoice =
        browserVoices.find((v) => v.voiceURI === voiceUri) ||
        persianVoices[0] ||
        browserVoices[0] ||
        null;

      const speakNext = (idx: number) => {
        if (activeRunIdRef.current !== runId) return;
        if (idx >= chunks.length) {
          setPlaybackState('idle');
          setCurrentChunkIdx(0);
          spaceEngineRef.current?.stopAmbientBed();
          return;
        }

        setCurrentChunkIdx(idx);
        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        if (chosenVoice) {
          utterance.voice = chosenVoice;
          utterance.lang = chosenVoice.lang || 'fa-IR';
        } else {
          utterance.lang = 'fa-IR';
        }
        utterance.rate = Math.max(0.7, Math.min(1.6, rate));
        utterance.pitch = 1;

        utterance.onend = () => {
          if (activeRunIdRef.current !== runId) return;
          speakNext(idx + 1);
        };
        utterance.onerror = () => {
          if (activeRunIdRef.current !== runId) return;
          // Move gracefully or reset if stopped
          setPlaybackState('idle');
          spaceEngineRef.current?.stopAmbientBed();
        };

        window.speechSynthesis.speak(utterance);
      };

      speakNext(startIdx);
    },
    [chunks, browserVoices, persianVoices]
  );

  const handlePlayPause = async () => {
    // 1. Pre-generated Studio WAV track
    if (selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl && audioRef.current) {
      if (playbackState === 'playing') {
        audioRef.current.pause();
        spaceEngineRef.current?.stopAmbientBed();
        setPlaybackState('paused');
        return;
      }
      audioRef.current.playbackRate = playbackSpeed;
      await spaceEngineRef.current?.startAmbientBed(
        backgroundSpace,
        ambientVolume,
        audioRef.current
      );
      await audioRef.current
        .play()
        .then(() => setPlaybackState('playing'))
        .catch(() => {});
      return;
    }

    // 2. Smart Gordiyeh Persian Voice (Server TTS + OS Persian fallback)
    if (selectedVoiceId === SMART_PERSIAN_ID) {
      if (playbackState === 'playing') {
        stopAllPlayback();
        return;
      }
      await spaceEngineRef.current?.startAmbientBed(
        backgroundSpace,
        ambientVolume,
        null
      );
      setPlaybackState('playing');
      const ok = await speakPersianText(`${title}. ${contentText}`, playbackSpeed);
      if (!ok) {
        // Fallback smoothly to Web Speech API chunk reader if server TTS unavailable
        speakWebSpeechChunk(0, persianVoices[0]?.voiceURI || '', playbackSpeed);
      }
      return;
    }

    // 3. Direct Web Speech API Voice Playback
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (playbackState === 'playing') {
        window.speechSynthesis.pause();
        spaceEngineRef.current?.stopAmbientBed();
        setPlaybackState('paused');
        return;
      }
      if (playbackState === 'paused' && window.speechSynthesis.paused) {
        await spaceEngineRef.current?.startAmbientBed(
          backgroundSpace,
          ambientVolume,
          null
        );
        window.speechSynthesis.resume();
        setPlaybackState('playing');
        return;
      }
      await spaceEngineRef.current?.startAmbientBed(
        backgroundSpace,
        ambientVolume,
        null
      );
      setPlaybackState('playing');
      speakWebSpeechChunk(currentChunkIdx, selectedVoiceId, playbackSpeed);
    }
  };

  const handleVoiceChange = (nextVoiceId: string) => {
    const wasPlaying = playbackState === 'playing';
    stopAllPlayback();
    setSelectedVoiceId(nextVoiceId);
    if (wasPlaying) {
      setTimeout(() => {
        if (nextVoiceId !== STUDIO_WAV_ID && nextVoiceId !== SMART_PERSIAN_ID) {
          void spaceEngineRef.current?.startAmbientBed(backgroundSpace, ambientVolume, null);
          setPlaybackState('playing');
          speakWebSpeechChunk(0, nextVoiceId, playbackSpeed);
        }
      }, 60);
    }
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setPlaybackSpeed(nextSpeed);
    if (
      playbackState === 'playing' &&
      selectedVoiceId !== STUDIO_WAV_ID &&
      selectedVoiceId !== SMART_PERSIAN_ID
    ) {
      speakWebSpeechChunk(currentChunkIdx, selectedVoiceId, nextSpeed);
    }
  };

  const profileLabel = podcastConfig?.syntheticSoundProfile
    ? SYNTHETIC_SOUND_PROFILES.find((p) => p.id === podcastConfig.syntheticSoundProfile)?.label
    : undefined;

  const activeSpacePreset =
    BACKGROUND_SPACES.find((sp) => sp.id === backgroundSpace) || BACKGROUND_SPACES[1];

  return (
    <section
      dir="rtl"
      aria-label="پخش‌کننده صوتی مقاله گُردیه"
      className={`p-4 sm:p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-sm space-y-3.5 text-right ${className}`}
    >
      {podcastAudioUrl && (
        <audio
          ref={audioRef}
          src={podcastAudioUrl}
          preload="metadata"
          onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || 0)}
          onEnded={() => {
            spaceEngineRef.current?.stopAmbientBed();
            setPlaybackState('idle');
            setAudioCurrentTime(0);
          }}
        />
      )}

      {/* Primary Player Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => void handlePlayPause()}
            aria-label={
              playbackState === 'playing' ? 'مکث خوانش صوتی مقاله' : 'شروع خوانش صوتی مقاله'
            }
            className="w-11 h-11 rounded-2xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-sm"
          >
            {playbackState === 'playing' ? (
              <Pause className="w-5 h-5" />
            ) : (
              <Play className="w-5 h-5 mr-0.5" />
            )}
          </button>

          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <Headphones className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span>
                {selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl
                  ? 'پادکست صوتی اختصاصی مقاله'
                  : 'موتور خوانش صوتی مقاله (Podcast Engine)'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate flex items-center gap-1.5 mt-0.5">
              <span>
                {profileLabel
                  ? `${profileLabel} · ${activeSpacePreset.shortLabel}`
                  : `فضای پس‌زمینه: ${activeSpacePreset.shortLabel}`}
              </span>
              {playbackState !== 'idle' &&
                selectedVoiceId !== STUDIO_WAV_ID &&
                selectedVoiceId !== SMART_PERSIAN_ID &&
                chunks.length > 0 && (
                  <span className="tabular-nums text-[var(--accent-text)] font-bold">
                    · بخش {(currentChunkIdx + 1).toLocaleString('fa-IR')} از{' '}
                    {chunks.length.toLocaleString('fa-IR')}
                  </span>
                )}
            </div>
          </div>
        </div>

        {/* Speed Pills + Stop + Customizer Toggle */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="hidden sm:flex items-center gap-1 bg-[var(--bg-card)] p-1 rounded-xl border border-[var(--border-color)]">
            {PLAYBACK_SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleSpeedChange(spd)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                  playbackSpeed === spd
                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          {playbackState !== 'idle' && (
            <button
              type="button"
              onClick={stopAllPlayback}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-rose-500/40 text-xs font-bold text-rose-500 flex items-center gap-1 cursor-pointer"
              aria-label="توقف کامل پخش"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>توقف</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowControls((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
              showControls
                ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-primary)]'
                : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>انتخاب صدا، سرعت و فضای زمینه</span>
            {showControls ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Voice, Speed & Background Ambient Sound Interface */}
      {showControls && (
        <div className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-3.5 text-xs">
          {/* Voice Selection (Web Speech API Voices + Gordiyeh Studio) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-bold text-[var(--text-main)] text-[11px] flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>انتخاب صدای گوینده (Web Speech API و استودیو)</span>
              </label>
              <select
                value={selectedVoiceId}
                onChange={(e) => handleVoiceChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--accent-primary)]"
              >
                {podcastAudioUrl && (
                  <option value={STUDIO_WAV_ID}>
                    پادکست ضبط‌شده استودیوی گُردیه (کیفیت تحریریه)
                  </option>
                )}
                <option value={SMART_PERSIAN_ID}>
                  صدای هوشمند فارسی گُردیه (خوانش روان مقاله)
                </option>
                {persianVoices.length > 0 && (
                  <optgroup label="صداهای فارسی Web Speech API مرورگر">
                    {persianVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
                {browserVoices.filter((v) => !v.lang.toLowerCase().startsWith('fa')).length > 0 && (
                  <optgroup label="صداهای سیستمی Web Speech API">
                    {browserVoices
                      .filter((v) => !v.lang.toLowerCase().startsWith('fa'))
                      .slice(0, 20)
                      .map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>

            {/* Playback Speed Control (Mobile + Desktop Full Picker) */}
            <div className="space-y-1.5">
              <label className="font-bold text-[var(--text-main)] text-[11px] flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>سرعت پخش ({playbackSpeed}x)</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PLAYBACK_SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => handleSpeedChange(spd)}
                    className={`flex-1 min-w-[46px] py-1.5 rounded-xl text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                      playbackSpeed === spd
                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                        : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Background Ambient Sounds & Volume */}
          <div className="pt-2.5 border-t border-[var(--border-color)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--text-main)] text-[11px] flex items-center gap-1.5">
                <Waves className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>صدای محیطی و فضای پس‌زمینه پادکست</span>
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span className="text-[var(--text-muted)]">سطح صدای زمینه:</span>
                <input
                  type="range"
                  min={0}
                  max={0.4}
                  step={0.02}
                  value={ambientVolume}
                  onChange={(e) => setAmbientVolume(Number(e.target.value))}
                  className="w-24 accent-[var(--accent-primary)] cursor-pointer"
                  aria-label="بلندی صدای محیطی پس‌زمینه"
                />
                <span className="font-mono tabular-nums text-[var(--text-muted)] w-8">
                  {Math.round(ambientVolume * 250)}%
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BACKGROUND_SPACES.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setBackgroundSpace(sp.id)}
                  title={sp.description}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors ${
                    backgroundSpace === sp.id
                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {sp.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Progress Scrubber (Studio WAV) or Web Speech Chunk Progress Bar */}
      {selectedVoiceId === STUDIO_WAV_ID && podcastAudioUrl ? (
        <div className="flex items-center gap-3 pt-0.5">
          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
            {formatAudioSeconds(audioCurrentTime)}
          </span>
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
            className="flex-1 accent-[var(--accent-primary)] cursor-pointer h-1.5"
            aria-label="نوار زمان پادکست مقاله"
          />
          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
            {formatAudioSeconds(audioDuration)}
          </span>
        </div>
      ) : (
        playbackState !== 'idle' &&
        selectedVoiceId !== SMART_PERSIAN_ID &&
        chunks.length > 1 && (
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent-primary)] transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.round(((currentChunkIdx + 1) / chunks.length) * 100))}%`,
              }}
            />
          </div>
        )
      )}
    </section>
  );
};
