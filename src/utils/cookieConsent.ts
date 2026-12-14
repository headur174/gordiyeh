// Cookie & browser storage consent utility with script execution gating

export interface CookieConsentPreferences {
  version: string;
  essential: true;
  analytics: boolean;
  advertising: boolean;
  decided: boolean;
  updatedAt: string;
}

export const COOKIE_CONSENT_STORAGE_KEY = 'gordiyeh_cookie_consent_v1';
export const COOKIE_CONSENT_VERSION = '1.0.0';
export const OPEN_COOKIE_MODAL_EVENT = 'gordiyeh_open_cookie_consent_modal';
export const COOKIE_CONSENT_UPDATED_EVENT = 'gordiyeh_cookie_consent_updated';

const DEFAULT_COOKIE_CONSENT: CookieConsentPreferences = {
  version: COOKIE_CONSENT_VERSION,
  essential: true,
  analytics: false,
  advertising: false,
  decided: false,
  updatedAt: '',
};

type GatedCategory = 'analytics' | 'advertising';
interface GatedScriptEntry {
  id: string;
  category: GatedCategory;
  loader: () => void;
  executed: boolean;
}

const gatedRegistry = new Map<string, GatedScriptEntry>();

export function getCookieConsent(): CookieConsentPreferences {
  if (typeof window === 'undefined') return DEFAULT_COOKIE_CONSENT;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return DEFAULT_COOKIE_CONSENT;
    const parsed = JSON.parse(raw);
    return {
      version: typeof parsed?.version === 'string' ? parsed.version : COOKIE_CONSENT_VERSION,
      essential: true,
      analytics: Boolean(parsed?.analytics),
      advertising: Boolean(parsed?.advertising),
      decided: Boolean(parsed?.decided),
      updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return DEFAULT_COOKIE_CONSENT;
  }
}

export function hasCookieConsent(category: 'essential' | 'analytics' | 'advertising'): boolean {
  if (category === 'essential') return true;
  const prefs = getCookieConsent();
  if (!prefs.decided) return false;
  return Boolean(prefs[category]);
}

function flushConsentedScripts(prefs: CookieConsentPreferences) {
  if (!prefs.decided || typeof window === 'undefined') return;
  for (const entry of gatedRegistry.values()) {
    if (entry.executed) continue;
    if (prefs[entry.category]) {
      entry.executed = true;
      try {
        entry.loader();
      } catch {
        // Ignore loader failure cleanly
      }
    }
  }
}

export function registerConsentGatedScript(
  category: GatedCategory,
  id: string,
  loader: () => void
): void {
  const existing = gatedRegistry.get(id);
  if (existing?.executed) return;
  gatedRegistry.set(id, { id, category, loader, executed: false });
  const prefs = getCookieConsent();
  if (prefs.decided && prefs[category]) {
    flushConsentedScripts(prefs);
  }
}

export async function saveCookieConsent(params: {
  analytics: boolean;
  advertising: boolean;
  visitorId?: string;
  phone?: string;
}): Promise<CookieConsentPreferences> {
  const next: CookieConsentPreferences = {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    analytics: Boolean(params.analytics),
    advertising: Boolean(params.advertising),
    decided: true,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_UPDATED_EVENT, { detail: next }));
    } catch {
      // ignore storage failure
    }
  }

  flushConsentedScripts(next);

  try {
    let visitorId = params.visitorId;
    if (!visitorId && typeof window !== 'undefined') {
      visitorId = localStorage.getItem('gordiyeh_support_visitor_id') || undefined;
    }
    await fetch('/api/v1/privacy/cookie-consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        analytics: next.analytics,
        advertising: next.advertising,
        ...(visitorId ? { visitorId } : {}),
        ...(params.phone ? { phone: params.phone } : {}),
      }),
    });
  } catch {
    // Offline/network errors must not block UI preference storage
  }

  return next;
}

export function openCookieConsentModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_MODAL_EVENT));
}
