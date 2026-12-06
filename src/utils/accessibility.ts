export type A11yTextScale = 'normal' | 'large' | 'xlarge';

export interface AccessibilityPrefs {
  highContrast: boolean;
  largeText: boolean;
  textScale: A11yTextScale;
  reduceMotion: boolean;
  voiceReadout: boolean;
  highlightLinks: boolean;
  readableSpacing: boolean;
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
};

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
 * Converts numbers (0..999,999,999+) to natural Persian words so no English TTS engine
 * ever reads ASCII "0" as "zero".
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
 * Replaces numbers in text with Persian spoken words so screen readers and TTS speak pure Persian.
 */
export function preparePersianSpeechText(rawText: string): string {
  return rawText
    .replace(/[۰-۹0-9][۰-۹0-9,،]*/g, (match) => {
      const clean = match
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[,،]/g, '');
      if (!clean || clean.length > 12) return match;
      return numberToPersianWords(clean);
    })
    .replace(/\s+/g, ' ')
    .trim();
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeAbortCtrl: AbortController | null = null;

function dispatchSpeechStatus(status: 'idle' | 'loading' | 'speaking' | 'error', message?: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(A11Y_SPEECH_STATUS_EVENT, { detail: { status, message } }));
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

export function stopSpeaking(): void {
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

function tryNativeBrowserPersianVoice(spokenText: string, rate = 0.96): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const voices = window.speechSynthesis.getVoices();
    // STRICT: Only use browser Web Speech if a real Persian (fa) voice is installed!
    // Never fall back to English voices, which skip Persian characters and speak numbers like "0" as "zero".
    const persianVoice = voices.find((v) => v.lang.toLowerCase().startsWith('fa'));
    if (!persianVoice) return false;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.voice = persianVoice;
    utterance.lang = 'fa-IR';
    utterance.rate = Math.max(0.7, Math.min(1.6, rate));
    utterance.onend = () => dispatchSpeechStatus('idle');
    utterance.onerror = () => dispatchSpeechStatus('idle');
    dispatchSpeechStatus('speaking', 'خوانش صوتی با صدای فارسی سیستم');
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export async function speakPersianText(rawText: string, rate = 1): Promise<boolean> {
  const trimmed = rawText.trim();
  if (!trimmed || typeof window === 'undefined') return false;

  const normalizedRate = Math.max(0.7, Math.min(1.6, rate));
  const spokenText = preparePersianSpeechText(trimmed).slice(0, 1750);
  stopSpeaking();
  announceViaLiveRegion(spokenText);

  const ctrl = new AbortController();
  activeAbortCtrl = ctrl;
  dispatchSpeechStatus('loading', 'در حال آماده‌سازی صدای فارسی...');

  try {
    const resp = await fetch('/api/a11y/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: spokenText }),
      signal: ctrl.signal,
    });
    const data = await resp.json().catch(() => ({}));

    if (ctrl.signal.aborted) return false;

    if (resp.ok && data?.success && data?.audioBase64) {
      const mimeType = data.mimeType || 'audio/wav';
      const audio = new Audio(`data:${mimeType};base64,${data.audioBase64}`);
      audio.playbackRate = normalizedRate;
      activeAudioEl = audio;
      audio.onplay = () => dispatchSpeechStatus('speaking', 'در حال پخش صدای فارسی...');
      audio.onended = () => {
        activeAudioEl = null;
        dispatchSpeechStatus('idle');
      };
      audio.onerror = () => {
        activeAudioEl = null;
        if (!tryNativeBrowserPersianVoice(spokenText, normalizedRate)) {
          dispatchSpeechStatus('error', 'پخش فایل صوتی با خطا روبرو شد.');
        }
      };
      await audio.play();
      return true;
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return false;
  }

  // Only try OS WebSpeech if an authentic Persian voice is installed (no English fallback saying "zero")
  if (tryNativeBrowserPersianVoice(spokenText, normalizedRate)) {
    return true;
  }

  dispatchSpeechStatus('idle');
  return false;
}
