export type A11yTextScale = 'normal' | 'large' | 'xlarge';

export interface AccessibilityPrefs {
  highContrast: boolean;
  largeText: boolean;
  textScale: A11yTextScale;
  reduceMotion: boolean;
  voiceReadout: boolean;
  highlightLinks: boolean;
  readableSpacing: boolean;
  speechRate: number;
}

const A11Y_STORAGE_KEY = 'gordiyeh_a11y_prefs_v1';
export const A11Y_UPDATED_EVENT = 'gordiyeh_a11y_updated';
export const A11Y_SPEECH_STATUS_EVENT = 'gordiyeh_a11y_speech_status';

export const DEFAULT_A11Y_PREFS: AccessibilityPrefs = {
  highContrast: false,
  largeText: false,
  textScale: 'normal',
  reduceMotion: false,
  voiceReadout: false,
  highlightLinks: false,
  readableSpacing: false,
  speechRate: 1,
};

export function clampPlaybackRate(rate: number, max = 4): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(max, rate));
}

export function loadAccessibilityPrefs(): AccessibilityPrefs {
  if (typeof window === 'undefined') return DEFAULT_A11Y_PREFS;
  try {
    const raw = localStorage.getItem(A11Y_STORAGE_KEY);
    if (!raw) return DEFAULT_A11Y_PREFS;
    const parsed = JSON.parse(raw);
    const scale: A11yTextScale =
      parsed.textScale === 'xlarge'
        ? 'xlarge'
        : parsed.textScale === 'large' || parsed.largeText
        ? 'large'
        : 'normal';
    return {
      highContrast: Boolean(parsed.highContrast),
      largeText: scale !== 'normal',
      textScale: scale,
      reduceMotion: Boolean(parsed.reduceMotion),
      voiceReadout: Boolean(parsed.voiceReadout),
      highlightLinks: Boolean(parsed.highlightLinks),
      readableSpacing: Boolean(parsed.readableSpacing),
      speechRate: clampPlaybackRate(Number(parsed.speechRate || 1), 4),
    };
  } catch {
    return DEFAULT_A11Y_PREFS;
  }
}

export function applyAccessibilityPrefs(prefs: AccessibilityPrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (prefs.highContrast) {
    root.setAttribute('data-a11y-contrast', 'high');
  } else {
    root.removeAttribute('data-a11y-contrast');
  }

  const effectiveScale: A11yTextScale =
    prefs.textScale === 'xlarge'
      ? 'xlarge'
      : prefs.textScale === 'large' || prefs.largeText
      ? 'large'
      : 'normal';

  if (effectiveScale === 'normal') {
    root.removeAttribute('data-a11y-scale');
  } else {
    root.setAttribute('data-a11y-scale', effectiveScale);
  }

  if (prefs.reduceMotion) {
    root.setAttribute('data-a11y-motion', 'reduced');
  } else {
    root.removeAttribute('data-a11y-motion');
  }

  if (prefs.highlightLinks) {
    root.setAttribute('data-a11y-links', 'highlighted');
  } else {
    root.removeAttribute('data-a11y-links');
  }

  if (prefs.readableSpacing) {
    root.setAttribute('data-a11y-spacing', 'relaxed');
  } else {
    root.removeAttribute('data-a11y-spacing');
  }
}

export function saveAccessibilityPrefs(prefs: AccessibilityPrefs): void {
  if (typeof window === 'undefined') return;
  const normalized: AccessibilityPrefs = {
    ...prefs,
    largeText: prefs.textScale !== 'normal',
    speechRate: clampPlaybackRate(prefs.speechRate ?? 1, 4),
  };
  applyAccessibilityPrefs(normalized);
  try {
    localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(A11Y_UPDATED_EVENT, { detail: normalized }));
  } catch {
    // ignore storage errors
  }
}

/**
 * Converts numbers (0..999,999,999+) to natural Persian words so TTS speaks
 * crisp Persian numerals without mispronouncing digits or symbols.
 */
export function numberToPersianWords(input: number | string): string {
  const normalized = String(input)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,،\s]/g, '');

  const num = Number.parseInt(normalized, 10);
  if (!Number.isFinite(num)) return String(input);
  if (num === 0) return 'صفر';
  if (num < 0) return `منفی ${numberToPersianWords(-num)}`;

  const ones = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
  const teens = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
  const tens = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
  const hundreds = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
  const scales = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

  const threeDigitsToWords = (n: number): string => {
    const parts: string[] = [];
    const h = Math.floor(n / 100);
    const rem = n % 100;
    if (h > 0) parts.push(hundreds[h]);
    if (rem >= 10 && rem <= 19) {
      parts.push(teens[rem - 10]);
    } else {
      const t = Math.floor(rem / 10);
      const o = rem % 10;
      if (t > 0) parts.push(tens[t]);
      if (o > 0) parts.push(ones[o]);
    }
    return parts.join(' و ');
  };

  let remaining = num;
  let scaleIdx = 0;
  const groups: string[] = [];

  while (remaining > 0) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const word = threeDigitsToWords(chunk);
      const scale = scales[scaleIdx] || '';
      groups.unshift(scale ? `${word} ${scale}` : word);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx++;
  }

  return groups.join(' و ');
}

/**
 * Normalizes Persian text, numerals, symbols, and common tech acronyms for clean
 * studio-grade Persian TTS pronunciation without glitches.
 */
export function preparePersianSpeechText(rawText: string): string {
  return rawText
    .replace(/<[^>]+>/g, ' ')
    .replace(/\bmAh\b/gi, ' میلی‌آمپر ساعت ')
    .replace(/\bUSB-C\b|\bType-C\b/gi, ' یو اس بی تایپ سی ')
    .replace(/\bRGB\b/gi, ' آر جی بی ')
    .replace(/\bANSI\b/gi, ' انسی ')
    .replace(/\bHD\b/gi, ' اچ دی ')
    .replace(/\bFull\s*HD\b/gi, ' فول اچ دی ')
    .replace(/\b4K\b/gi, ' فورکی ')
    .replace(/\bGB\b/gi, ' گیگابایت ')
    .replace(/\bMB\b/gi, ' مگابایت ')
    .replace(/\bTB\b/gi, ' ترابایت ')
    .replace(/\bHz\b/gi, ' هرتز ')
    .replace(/\bWi-Fi\b|\bWiFi\b/gi, ' وای‌فای ')
    .replace(/\bBluetooth\b/gi, ' بلوتوث ')
    .replace(/\bG-Lamp\b/gi, ' جی‌لمپ ')
    .replace(/(\d+)\s*W\b/gi, '$1 وات')
    .replace(/([۰-۹0-9]+)[./]([۰-۹0-9]+)/g, '$1 ممیز $2')
    .replace(/(\d+)\s*[%٪]/g, '$1 درصد')
    .replace(/([۰-۹]+)\s*[%٪]/g, '$1 درصد')
    .replace(/[۰-۹0-9][۰-۹0-9,،]*/g, (match) => {
      const clean = match
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[,،]/g, '');
      if (!clean || clean.length > 12) return match;
      return numberToPersianWords(clean);
    })
    .replace(/[•·|–—]/g, '، ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitPersianTtsChunks(text: string, maxChars = 1350): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.split(/(?<=[.!؟؛\n])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if ((buf + ' ' + s).trim().length <= maxChars) {
      buf = buf ? `${buf} ${s}` : s;
    } else {
      if (buf) chunks.push(buf);
      if (s.length <= maxChars) {
        buf = s;
      } else {
        const words = s.split(' ');
        let sub = '';
        for (const w of words) {
          if ((sub + ' ' + w).trim().length <= maxChars) {
            sub = sub ? `${sub} ${w}` : w;
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        buf = sub;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeAbortCtrl: AbortController | null = null;
let activePlaybackRunId = 0;
let activePlaybackRate = 1;

function dispatchSpeechStatus(
  status: 'idle' | 'loading' | 'speaking' | 'paused' | 'error',
  message?: string,
  chunkIndex?: number,
  totalChunks?: number
) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(A11Y_SPEECH_STATUS_EVENT, {
      detail: { status, message, chunkIndex, totalChunks },
    })
  );
}

function announceViaLiveRegion(text: string) {
  if (typeof document === 'undefined') return;
  const liveEl = document.getElementById('gordiyeh-a11y-live-region');
  if (liveEl) {
    liveEl.textContent = '';
    window.setTimeout(() => {
      liveEl.textContent = text;
    }, 30);
  }
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined';
}

export function setActiveSpeechPlaybackRate(rate: number): void {
  const clamped = clampPlaybackRate(rate, 4);
  activePlaybackRate = clamped;
  if (activeAudioEl) {
    try {
      activeAudioEl.playbackRate = clamped;
    } catch {}
  }
}

export function pauseSpeakingAudio(): boolean {
  if (activeAudioEl && !activeAudioEl.paused) {
    try {
      activeAudioEl.pause();
      dispatchSpeechStatus('paused', 'توقف موقت خوانش');
      return true;
    } catch {}
  }
  return false;
}

export async function resumeSpeakingAudio(): Promise<boolean> {
  if (activeAudioEl && activeAudioEl.paused) {
    try {
      activeAudioEl.playbackRate = activePlaybackRate;
      await activeAudioEl.play();
      dispatchSpeechStatus('speaking', 'در حال پخش صدای فارسی گُردیه');
      return true;
    } catch {}
  }
  return false;
}

export function stopSpeaking(): void {
  activePlaybackRunId += 1;
  if (activeAbortCtrl) {
    try {
      activeAbortCtrl.abort();
    } catch {}
    activeAbortCtrl = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {}
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  dispatchSpeechStatus('idle');
}

function tryNativeBrowserPersianVoice(spokenText: string, rate = 1): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const voices = window.speechSynthesis.getVoices();
    const persianVoice = voices.find((v) => v.lang.toLowerCase().startsWith('fa'));
    if (!persianVoice) return false;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.voice = persianVoice;
    utterance.lang = 'fa-IR';
    utterance.rate = clampPlaybackRate(rate, 2);
    utterance.onend = () => dispatchSpeechStatus('idle');
    utterance.onerror = () => dispatchSpeechStatus('idle');
    dispatchSpeechStatus('speaking', 'خوانش صوتی با صدای فارسی سیستم');
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/**
 * Unified Podcast-Grade Persian Narrator used across both Accessibility (Blind/Low-Vision)
 * and PodcastEngine via Studio narrator voice ("Kore") with seamless multi-chunk playback.
 */
export async function speakPersianText(rawText: string, rate?: number): Promise<boolean> {
  const trimmed = rawText.trim();
  if (!trimmed || typeof window === 'undefined') return false;

  const preferredRate =
    typeof rate === 'number' ? rate : loadAccessibilityPrefs().speechRate || 1;
  const normalizedRate = clampPlaybackRate(preferredRate, 4);
  const prepared = preparePersianSpeechText(trimmed);
  const chunks = splitPersianTtsChunks(prepared, 1350);
  if (chunks.length === 0) return false;

  stopSpeaking();
  activePlaybackRate = normalizedRate;
  const runId = ++activePlaybackRunId;
  announceViaLiveRegion(chunks[0]);

  const fetchChunkAudio = async (textChunk: string, signal: AbortSignal) => {
    const resp = await fetch('/api/a11y/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: textChunk }),
      signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.success || !data?.audioBase64) {
      throw new Error(data?.error || 'TTS failed');
    }
    return {
      mimeType: data.mimeType || 'audio/wav',
      audioBase64: data.audioBase64 as string,
    };
  };

  try {
    dispatchSpeechStatus('loading', 'در حال آماده‌سازی صدای فارسی...', 0, chunks.length);
    const ctrl = new AbortController();
    activeAbortCtrl = ctrl;

    let nextFetchPromise: Promise<{ mimeType: string; audioBase64: string }> | null =
      fetchChunkAudio(chunks[0], ctrl.signal);

    for (let idx = 0; idx < chunks.length; idx++) {
      if (activePlaybackRunId !== runId || ctrl.signal.aborted) return false;

      const currentAudioData = await nextFetchPromise!;
      if (activePlaybackRunId !== runId || ctrl.signal.aborted) return false;

      // Prefetch next chunk cleanly while current chunk plays
      if (idx + 1 < chunks.length) {
        nextFetchPromise = fetchChunkAudio(chunks[idx + 1], ctrl.signal).catch(() => null as any);
      } else {
        nextFetchPromise = null;
      }

      const audio = new Audio(`data:${currentAudioData.mimeType};base64,${currentAudioData.audioBase64}`);
      audio.playbackRate = activePlaybackRate;
      activeAudioEl = audio;

      await new Promise<void>((resolve, reject) => {
        audio.onplay = () => {
          if (activePlaybackRunId === runId) {
            dispatchSpeechStatus('speaking', 'در حال پخش صدای فارسی گُردیه', idx, chunks.length);
          }
        };
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('Audio element playback failed'));
        audio.play().catch(reject);
      });
    }

    if (activePlaybackRunId === runId) {
      activeAudioEl = null;
      dispatchSpeechStatus('idle');
    }
    return true;
  } catch (err: any) {
    if (err?.name === 'AbortError' || activePlaybackRunId !== runId) return false;
  }

  if (tryNativeBrowserPersianVoice(chunks[0], normalizedRate)) {
    return true;
  }

  dispatchSpeechStatus('error', 'سرویس صدای فارسی موقتاً در دسترس نیست.');
  return false;
}
