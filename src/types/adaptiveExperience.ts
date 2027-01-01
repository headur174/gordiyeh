export type ExperiencePurpose = "commerce" | "display" | "kiosk";
export type AdaptiveMediaType = "image" | "video";
export interface AdaptivePlaylistItem { id: string; title: string; mediaUrl: string; mediaType: AdaptiveMediaType; durationSeconds: number; enabled: boolean; startsAt?: string; endsAt?: string; }
export interface AdaptiveExperienceConfig {
  schemaVersion: 1;
  defaultPurpose: ExperiencePurpose;
  display: { enabled: boolean; playlist: AdaptivePlaylistItem[] };
  kiosk: { enabled: boolean; inactivityTimeoutSeconds: number; warningSeconds: number; resetOnIdle: boolean };
}