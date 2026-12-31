import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Settings,
  Check,
  RotateCcw,
  RotateCw,
  ExternalLink,
  Tv,
} from 'lucide-react';
import { PLAYBACK_SPEED_OPTIONS } from '../../utils/podcastAudioMixer';

export type VideoPlatform = 'YOUTUBE' | 'APARAT' | 'INSTAGRAM' | 'TELEGRAM' | 'WEB' | 'DIRECT';

export interface YouTubeStylePlayerProps {
  src: string;
  embedUrl?: string;
  title: string;
  channelName?: string;
  platform?: VideoPlatform;
  poster?: string;
  aspectClassName?: string;
  className?: string;
}

export interface ResolvedVideoEmbed {
  externalUrl: string;
  embedUrl: string | null;
  platform: VideoPlatform;
  isDirectVideo: boolean;
}

export function extractIframeSrc(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().includes('<iframe')) {
    const match = trimmed.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (match?.[1]) return match[1].trim();
  }
  return trimmed;
}

export function resolveUniversalVideoEmbed(
  rawInput: string,
  explicitEmbedUrl?: string,
  preferredPlatform?: VideoPlatform
): ResolvedVideoEmbed {
  const cleanSrc = extractIframeSrc(rawInput);
  const cleanExplicit = explicitEmbedUrl ? extractIframeSrc(explicitEmbedUrl) : '';

  const isDirectVideo =
    /\.(mp4|webm|mov|m4v)(\?|$)/i.test(cleanSrc) || cleanSrc.startsWith('/uploads/');

  if (isDirectVideo) {
    return {
      externalUrl: cleanSrc,
      embedUrl: null,
      platform: 'DIRECT',
      isDirectVideo: true,
    };
  }

  const candidateUrl = cleanExplicit || cleanSrc;
  try {
    if (candidateUrl && /^https?:\/\//i.test(candidateUrl)) {
      const parsed = new URL(candidateUrl);
      const host = parsed.hostname.toLowerCase();

      if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
        const si = parsed.searchParams.get('si');
        const siQuery = si && /^[a-zA-Z0-9_-]{4,64}$/.test(si) ? `?si=${encodeURIComponent(si)}` : '';

        if (parsed.pathname.startsWith('/embed/')) {
          const eid = parsed.pathname.split('/')[2];
          if (eid && /^[a-zA-Z0-9_-]{6,24}$/.test(eid)) {
            return {
              externalUrl: cleanSrc.includes('/embed/')
                ? `https://www.youtube.com/watch?v=${encodeURIComponent(eid)}`
                : cleanSrc,
              embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(eid)}${siQuery}`,
              platform: 'YOUTUBE',
              isDirectVideo: false,
            };
          }
        }

        const v = parsed.searchParams.get('v');
        if (v && /^[a-zA-Z0-9_-]{6,24}$/.test(v)) {
          return {
            externalUrl: cleanSrc,
            embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(v)}${siQuery}`,
            platform: 'YOUTUBE',
            isDirectVideo: false,
          };
        }

        const pathMatch = parsed.pathname.match(/^\/(?:shorts|live)\/([a-zA-Z0-9_-]{6,24})/);
        if (pathMatch?.[1]) {
          return {
            externalUrl: cleanSrc,
            embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(pathMatch[1])}${siQuery}`,
            platform: 'YOUTUBE',
            isDirectVideo: false,
          };
        }
        return { externalUrl: cleanSrc, embedUrl: null, platform: 'YOUTUBE', isDirectVideo: false };
      }

      if (host === 'youtu.be') {
        const vid = parsed.pathname.replace(/^\//, '').split('/')[0];
        if (vid && /^[a-zA-Z0-9_-]{6,24}$/.test(vid)) {
          const si = parsed.searchParams.get('si');
          const siQuery = si && /^[a-zA-Z0-9_-]{4,64}$/.test(si) ? `?si=${encodeURIComponent(si)}` : '';
          return {
            externalUrl: cleanSrc,
            embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(vid)}${siQuery}`,
            platform: 'YOUTUBE',
            isDirectVideo: false,
          };
        }
        return { externalUrl: cleanSrc, embedUrl: null, platform: 'YOUTUBE', isDirectVideo: false };
      }

      if (host.includes('aparat.com')) {
        if (parsed.pathname.includes('/video/video/embed/')) {
          return {
            externalUrl: cleanSrc,
            embedUrl: candidateUrl,
            platform: 'APARAT',
            isDirectVideo: false,
          };
        }
        const match = parsed.pathname.match(/\/v\/([a-zA-Z0-9_-]+)/);
        if (match?.[1]) {
          return {
            externalUrl: cleanSrc,
            embedUrl: `https://www.aparat.com/video/video/embed/videohash/${encodeURIComponent(match[1])}/vt/frame`,
            platform: 'APARAT',
            isDirectVideo: false,
          };
        }
        return { externalUrl: cleanSrc, embedUrl: null, platform: 'APARAT', isDirectVideo: false };
      }

      if (host.includes('instagram.com')) {
        const igMatch = parsed.pathname.match(/^\/(p|reel|tv)\/([a-zA-Z0-9_-]+)/);
        if (igMatch?.[1] && igMatch?.[2]) {
          return {
            externalUrl: cleanSrc,
            embedUrl: `https://www.instagram.com/${igMatch[1]}/${encodeURIComponent(igMatch[2])}/embed`,
            platform: 'INSTAGRAM',
            isDirectVideo: false,
          };
        }
        return { externalUrl: cleanSrc, embedUrl: null, platform: 'INSTAGRAM', isDirectVideo: false };
      }

      if (host.includes('t.me') || host.includes('telegram.me')) {
        const tgMatch = parsed.pathname.match(/^\/([a-zA-Z0-9_]{3,64})\/(\d+)/);
        if (tgMatch?.[1] && tgMatch?.[2]) {
          return {
            externalUrl: cleanSrc,
            embedUrl: `https://t.me/${encodeURIComponent(tgMatch[1])}/${tgMatch[2]}?embed=1`,
            platform: 'TELEGRAM',
            isDirectVideo: false,
          };
        }
        return { externalUrl: cleanSrc, embedUrl: null, platform: 'TELEGRAM', isDirectVideo: false };
      }

      if (cleanExplicit) {
        return {
          externalUrl: cleanSrc,
          embedUrl: cleanExplicit,
          platform: preferredPlatform || 'WEB',
          isDirectVideo: false,
        };
      }
    }
  } catch {
    // fallback cleanly
  }

  return {
    externalUrl: cleanSrc,
    embedUrl: cleanExplicit || null,
    platform: preferredPlatform || 'WEB',
    isDirectVideo: false,
  };
}

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getPlatformMeta(platform?: VideoPlatform): { label: string; accent: string } {
  switch (platform) {
    case 'YOUTUBE':
      return { label: 'یوتیوب', accent: '#FF0033' };
    case 'APARAT':
      return { label: 'آپارات', accent: '#ED145B' };
    case 'INSTAGRAM':
      return { label: 'اینستاگرام', accent: '#E1306C' };
    case 'TELEGRAM':
      return { label: 'تلگرام', accent: '#26A5E4' };
    case 'DIRECT':
      return { label: 'پخش آنلاین', accent: '#10B981' };
    default:
      return { label: 'ویدیوی وب', accent: '#10B981' };
  }
}

export const YouTubeStylePlayer: React.FC<YouTubeStylePlayerProps> = ({
  src,
  embedUrl,
  title,
  channelName,
  platform = 'WEB',
  poster,
  aspectClassName = 'aspect-video',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [transientHud, setTransientHud] = useState<'play' | 'pause' | null>(null);

  const resolved = useMemo(
    () => resolveUniversalVideoEmbed(src, embedUrl, platform),
    [src, embedUrl, platform]
  );

  const isDirectVideo = resolved.isDirectVideo;
  const finalEmbedUrl = resolved.embedUrl;
  const finalExternalUrl = resolved.externalUrl || src;
  const platformMeta = getPlatformMeta(resolved.platform);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!showSpeedMenu) return;
    const closeMenu = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSpeedMenu(false);
      }
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, [showSpeedMenu]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
  }, [src, embedUrl]);

  const showTransient = (state: 'play' | 'pause') => {
    setTransientHud(state);
    window.setTimeout(() => setTransientHud(null), 550);
  };

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.playbackRate = playbackSpeed;
      void vid
        .play()
        .then(() => {
          setIsPlaying(true);
          showTransient('play');
        })
        .catch(() => {});
    } else {
      vid.pause();
      setIsPlaying(false);
      showTransient('pause');
    }
  };

  const seekBy = (delta: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + delta));
  };

  const handleSpeedSelect = (spd: number) => {
    setPlaybackSpeed(spd);
    setShowSpeedMenu(false);
    if (videoRef.current) {
      videoRef.current.playbackRate = spd;
    }
  };

  const toggleMute = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const next = !isMuted;
    vid.muted = next;
    setIsMuted(next);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isDirectVideo) return;
    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekBy(10);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-10);
    }
  };

  // Embedded iframe player (YouTube / Aparat / Instagram / Telegram — zero download, direct inline playback)
  if (!isDirectVideo && finalEmbedUrl) {
    return (
      <div
        ref={containerRef}
        className={`relative rounded-2xl overflow-hidden bg-[#0F0F0F] text-white shadow-xl border border-white/10 ${className}`}
      >
        <div
          dir="rtl"
          className="px-3.5 py-2.5 bg-[#141414] border-b border-white/10 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white shrink-0"
              style={{ backgroundColor: platformMeta.accent }}
            >
              {platformMeta.label}
            </span>
            <span className="font-bold text-white/95 truncate">{title}</span>
            {channelName && (
              <span className="hidden sm:inline text-[11px] text-white/55 truncate">
                · {channelName}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={finalExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white flex items-center gap-1 transition-colors"
            >
              <span>تماشا در {platformMeta.label}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="تمام‌صفحه"
              title="تمام‌صفحه"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className={`${aspectClassName} w-full bg-black`}>
          <iframe
            key={finalEmbedUrl}
            src={finalEmbedUrl}
            title={title || 'YouTube video player'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            loading="lazy"
            className="w-full h-full border-0"
          />
        </div>
      </div>
    );
  }

  // Fallback card for unembeddable external pages (never presents as file download)
  if (!isDirectVideo && !finalEmbedUrl) {
    return (
      <div
        className={`relative rounded-2xl overflow-hidden bg-[#0F0F0F] text-white shadow-xl border border-white/10 ${aspectClassName} flex flex-col justify-between p-5 ${className}`}
      >
        {poster && (
          <img
            src={poster}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-25 blur-sm scale-105"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/75"
        />

        <div dir="rtl" className="relative z-10 flex items-center justify-between gap-2 text-xs">
          <span
            className="px-2.5 py-1 rounded-md text-[11px] font-bold text-white"
            style={{ backgroundColor: platformMeta.accent }}
          >
            {platformMeta.label}
          </span>
          {channelName && <span className="text-white/75 font-medium">{channelName}</span>}
        </div>

        <div className="relative z-10 flex flex-col items-center justify-center text-center gap-3 my-auto px-4">
          <a
            href={finalExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-16 h-11 rounded-2xl flex items-center justify-center text-white shadow-xl transition-transform hover:scale-105"
            style={{ backgroundColor: platformMeta.accent }}
            aria-label={`پخش ${title} در ${platformMeta.label}`}
          >
            <Play className="w-6 h-6 fill-current ml-0.5" />
          </a>
          <p className="text-xs sm:text-sm font-bold text-white max-w-md line-clamp-2 leading-[1.7]">
            {title}
          </p>
          <a
            href={finalExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <span>تماشا در {platformMeta.label}</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        <div
          dir="rtl"
          className="relative z-10 flex items-center justify-between text-[11px] text-white/55 border-t border-white/10 pt-2.5"
        >
          <span className="inline-flex items-center gap-1">
            <Tv className="w-3.5 h-3.5" />
            <span>نمایش تئاتری گُردیه</span>
          </span>
          <span>پخش مستقیم از مرجع</span>
        </div>
      </div>
    );
  }

  // Native Direct Video Player (streamed inline with nodownload)
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`group relative rounded-2xl overflow-hidden bg-[#0B0D0C] text-white shadow-xl select-none outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${aspectClassName} ${className}`}
    >
      <video
        ref={videoRef}
        src={finalExternalUrl}
        poster={poster}
        playsInline
        preload="metadata"
        controlsList="nodownload"
        onClick={togglePlay}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          if (el.buffered.length > 0) {
            setBufferedEnd(el.buffered.end(el.buffered.length - 1));
          }
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          e.currentTarget.volume = volume;
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        className="w-full h-full object-contain cursor-pointer bg-black"
      />

      <div
        dir="rtl"
        className={`pointer-events-none absolute inset-x-0 top-0 px-4 py-3 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between gap-2 transition-opacity duration-200 ${
          !isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold text-white truncate">{title}</div>
          {channelName && <div className="text-[11px] text-white/70 truncate">{channelName}</div>}
        </div>
        <span className="px-2 py-0.5 rounded bg-white/15 backdrop-blur-sm text-[10px] font-mono">
          {playbackSpeed}x
        </span>
      </div>

      {!isPlaying && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={`پخش ویدیو ${title}`}
          className="absolute inset-0 m-auto w-16 h-11 rounded-2xl bg-[#FF0033]/95 hover:bg-[#FF0033] text-white flex items-center justify-center shadow-2xl transition-transform hover:scale-105 cursor-pointer z-10"
        >
          <Play className="w-6 h-6 fill-current ml-0.5" />
        </button>
      )}

      {transientHud && (
        <div className="pointer-events-none absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/65 backdrop-blur-sm flex items-center justify-center text-white z-20 animate-ping">
          {transientHud === 'play' ? <Play className="w-7 h-7 fill-current" /> : <Pause className="w-7 h-7" />}
        </div>
      )}

      <div
        dir="ltr"
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 pt-6 pb-2.5 space-y-2 transition-opacity duration-200 ${
          !isPlaying || showSpeedMenu ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <div
          role="slider"
          aria-label="موقعیت پخش ویدیو"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={Math.max(duration, 0)}
          aria-valuenow={Math.min(currentTime, duration || 0)}
          aria-valuetext={`${formatVideoTime(currentTime)} از ${formatVideoTime(duration)}`}
          tabIndex={duration > 0 ? 0 : -1}
          onKeyDown={(event) => {
            if (duration <= 0) return;
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              seekBy(-5);
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              seekBy(5);
            } else if (event.key === 'Home') {
              event.preventDefault();
              if (videoRef.current) videoRef.current.currentTime = 0;
            } else if (event.key === 'End') {
              event.preventDefault();
              if (videoRef.current) videoRef.current.currentTime = duration;
            }
          }}
          className="relative h-1.5 group/bar hover:h-2.5 transition-all rounded-full bg-white/25 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            if (videoRef.current && duration > 0) {
              videoRef.current.currentTime = ratio * duration;
            }
          }}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white/35 pointer-events-none"
            style={{ width: `${bufferedPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[#FF0033] pointer-events-none flex items-center justify-end"
            style={{ width: `${progressPct}%` }}
          >
            <span className="w-3 h-3 rounded-full bg-[#FF0033] shadow-md -mr-1.5 opacity-0 group-hover/bar:opacity-100 transition-opacity" />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'مکث' : 'پخش'}
              className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="۱۰ ثانیه عقب"
              title="۱۰ ثانیه عقب"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="۱۰ ثانیه جلو"
              title="۱۰ ثانیه جلو"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1.5 group/vol">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'وصل صدا' : 'بی‌صدا'}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  setIsMuted(val === 0);
                  if (videoRef.current) {
                    videoRef.current.volume = val;
                    videoRef.current.muted = val === 0;
                  }
                }}
                aria-label="تنظیم بلندی صدا"
                className="w-0 group-hover/vol:w-16 transition-all duration-200 accent-white cursor-pointer overflow-hidden"
              />
            </div>

            <span className="font-mono text-[11px] tabular-nums text-white/85 pl-1">
              {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative" ref={settingsRef}>
              <button
                type="button"
                onClick={() => setShowSpeedMenu((prev) => !prev)}
                aria-label="تنظیمات سرعت پخش"
                className="px-2 py-1 rounded-lg hover:bg-white/15 text-white text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
              >
                <Settings className={`w-3.5 h-3.5 transition-transform ${showSpeedMenu ? 'rotate-45' : ''}`} />
                <span>{playbackSpeed}x</span>
              </button>

              {showSpeedMenu && (
                <div
                  dir="rtl"
                  className="absolute bottom-full right-0 mb-2 w-40 rounded-xl bg-[#161817]/95 border border-white/15 shadow-2xl py-1.5 z-30 backdrop-blur-md"
                >
                  <div className="px-3 py-1 text-[10px] font-bold text-white/60 border-b border-white/10">
                    سرعت پخش (0.5x – 4x)
                  </div>
                  <div className="max-h-52 overflow-y-auto py-0.5">
                    {PLAYBACK_SPEED_OPTIONS.map((spd) => {
                      const active = playbackSpeed === spd;
                      return (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => handleSpeedSelect(spd)}
                          className={`w-full px-3 py-1.5 text-xs flex items-center justify-between cursor-pointer ${
                            active ? 'bg-white/15 text-emerald-300 font-bold' : 'text-white/90 hover:bg-white/10'
                          }`}
                        >
                          <span className="font-mono tabular-nums" dir="ltr">
                            {spd === 1 ? '1x (عادی)' : `${spd}x`}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="تمام‌صفحه"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
