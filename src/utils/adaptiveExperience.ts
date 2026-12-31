import type { AdaptiveExperienceConfig, AdaptivePlaylistItem, ExperiencePurpose } from "../types/adaptiveExperience";
export const ADAPTIVE_EXPERIENCE_STORAGE_KEY = "adaptive_experience_v1";
export const DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG: AdaptiveExperienceConfig = {
  schemaVersion: 1, defaultPurpose: "commerce", display: { enabled: false, playlist: [] },
  kiosk: { enabled: false, inactivityTimeoutSeconds: 300, warningSeconds: 20, resetOnIdle: true },
};
function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value); return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
}
function normalizeDate(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const time = Date.parse(value); return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}
export function isSafeAdaptiveMediaUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const value = raw.trim();
  if (!value || value.length > 2000 || value.startsWith("//") || value.includes("\\")) return false;
  if (value.startsWith("/uploads/")) {
    try { const decoded = decodeURIComponent(value); return !decoded.includes("..") && !decoded.includes("\\") && !/[\u0000-\u001f]/.test(decoded); }
    catch { return false; }
  }
  try { const parsed = new URL(value); return parsed.protocol === "https:" && Boolean(parsed.hostname) && !parsed.username && !parsed.password; }
  catch { return false; }
}
export function normalizeAdaptiveExperienceConfig(raw: unknown): AdaptiveExperienceConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG, display: { enabled: false, playlist: [] }, kiosk: { ...DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG.kiosk } };
  }
  const value = raw as Record<string, any>;
  const display = value.display && typeof value.display === "object" ? value.display : {};
  const kiosk = value.kiosk && typeof value.kiosk === "object" ? value.kiosk : {};
  const playlist: AdaptivePlaylistItem[] = (Array.isArray(display.playlist) ? display.playlist.slice(0, 24) : [])
    .filter((item: unknown) => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item: any, index: number) => {
      const url = typeof item.mediaUrl === "string" ? item.mediaUrl.trim().slice(0, 2000) : "";
      return {
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 80) : `adaptive_ad_${index + 1}`,
        title: typeof item.title === "string" ? item.title.trim().slice(0, 160) : "",
        mediaUrl: url,
        mediaType: item.mediaType === "video" ? "video" : item.mediaType === "image" ? "image" : /\.(mp4|webm|mov)(?:[?#]|$)/i.test(url) ? "video" : "image",
        durationSeconds: boundedInteger(item.durationSeconds, 15, 8, 300),
        enabled: item.enabled !== false, startsAt: normalizeDate(item.startsAt), endsAt: normalizeDate(item.endsAt),
      };
    });
  const defaultPurpose: ExperiencePurpose =
    value.defaultPurpose === "display" || value.defaultPurpose === "kiosk" || value.defaultPurpose === "commerce" ? value.defaultPurpose : "commerce";
  const inactivityTimeoutSeconds = boundedInteger(kiosk.inactivityTimeoutSeconds, 300, 60, 3600);
  return {
    schemaVersion: 1, defaultPurpose, display: { enabled: display.enabled === true, playlist },
    kiosk: { enabled: kiosk.enabled === true, inactivityTimeoutSeconds,
      warningSeconds: boundedInteger(kiosk.warningSeconds, 20, 5, Math.min(120, inactivityTimeoutSeconds - 1)),
      resetOnIdle: kiosk.resetOnIdle !== false },
  };
}
export function validateAdaptiveExperienceConfig(config: AdaptiveExperienceConfig): string | null {
  if (!config || config.schemaVersion !== 1) return "نسخه تنظیمات تجربه تطبیقی معتبر نیست.";
  if (!["commerce", "display", "kiosk"].includes(config.defaultPurpose)) return "هدف استفاده معتبر نیست.";
  if (config.display.playlist.length > 24) return "حداکثر ۲۴ محتوای تبلیغاتی می‌توانید تعریف کنید.";
  for (const item of config.display.playlist) {
    if (!item.enabled) continue;
    if (!item.title.trim()) return "برای هر محتوای فعال، عنوان لازم است.";
    if (!isSafeAdaptiveMediaUrl(item.mediaUrl)) return "نشانی رسانه باید HTTPS یا مسیر داخلی /uploads/ باشد.";
    if (item.startsAt && !Number.isFinite(Date.parse(item.startsAt))) return "زمان شروع یکی از محتواها معتبر نیست.";
    if (item.endsAt && !Number.isFinite(Date.parse(item.endsAt))) return "زمان پایان یکی از محتواها معتبر نیست.";
    if (item.startsAt && item.endsAt && Date.parse(item.endsAt) <= Date.parse(item.startsAt)) return "زمان پایان هر محتوا باید بعد از زمان شروع آن باشد.";
    if (!Number.isInteger(item.durationSeconds) || item.durationSeconds < 8 || item.durationSeconds > 300) return "مدت نمایش هر محتوا باید بین ۸ تا ۳۰۰ ثانیه باشد.";
  }
  if (config.defaultPurpose === "display" && (!config.display.enabled || !config.display.playlist.some((item) => item.enabled && item.title.trim() && isSafeAdaptiveMediaUrl(item.mediaUrl)))) return "برای فعال‌کردن نمایش تبلیغاتی، دست‌کم یک محتوای معتبر و فعال لازم است.";
  if (config.defaultPurpose === "kiosk" && !config.kiosk.enabled) return "برای انتخاب حالت کیوسک، ابتدا حالت کیوسک عمومی را فعال کنید.";
  if (config.kiosk.warningSeconds >= config.kiosk.inactivityTimeoutSeconds) return "زمان هشدار باید از زمان بی‌فعالیتی کمتر باشد.";
  return null;
}
export function isAdaptivePlaylistItemActive(item: AdaptivePlaylistItem, now = Date.now()): boolean {
  if (!item.enabled || !item.title.trim() || !isSafeAdaptiveMediaUrl(item.mediaUrl)) return false;
  if (item.startsAt && Date.parse(item.startsAt) > now) return false;
  if (item.endsAt && Date.parse(item.endsAt) <= now) return false;
  return true;
}
export function getActiveAdaptivePlaylist(config: AdaptiveExperienceConfig, now = Date.now()): AdaptivePlaylistItem[] {
  return config.display.enabled ? config.display.playlist.filter((item) => isAdaptivePlaylistItemActive(item, now)) : [];
}
export function resolveAdaptivePurpose(config: AdaptiveExperienceConfig, search: string): ExperiencePurpose {
  const params = new URLSearchParams(search), hasOverride = params.has("experience"), override = params.get("experience");
  if (hasOverride && !["commerce", "display", "kiosk"].includes(String(override))) return "commerce";
  const requested = (hasOverride ? override : config.defaultPurpose) as ExperiencePurpose;
  if (requested === "display") return config.display.enabled && getActiveAdaptivePlaylist(config).length > 0 ? "display" : "commerce";
  if (requested === "kiosk") return config.kiosk.enabled ? "kiosk" : "commerce";
  return "commerce";
}