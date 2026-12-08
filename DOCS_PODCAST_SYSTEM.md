# PART 22 — Gordiyeh Podcast, Audio, Video & Editorial RBAC System Documentation

## 1. Architecture Overview & Manual-First Philosophy

The Gordiyeh (**گُردیه**) Podcast & Media Studio transforms blog articles into production-ready Persian podcasts, subtitled audio episodes, studio cover artwork, RSS 2.0 feeds, and optional external video / YouTube / RSS.com distributions.

It is engineered around a **Manual-First + Optional Automation** paradigm:
- **Zero forced AI dependency on Day 1**: Every stage (`script`, `audio`, `subtitles`, `cover`, `video`, `publish`) can run in `MANUAL`, `HYBRID`, or `API` mode. Operators can upload pre-recorded WAV/MP3 files directly (per-segment or master audio), write or lock scripts, paste external video/RSS.com URLs, and publish cleanly even if no `GEMINI_API_KEY` or `ELEVENLABS_API_KEY` is configured.
- **No heavy local video rendering**: Per Liara Node.js container resource limits, heavy 1080p video rendering (`FFmpeg` video/image synthesis) is strictly externalized to `External Video API + Signed Webhook`.

---

## 2. Persistence & Dual Database Model

- **SQLite (`CommerceDB`, `COMERCE_DB_PATH` / `/data/commerce.db`)**:
  - `staff_users`: Editorial team accounts (`id`, `username`, `display_name`, `role`, `password_salt`, `password_hash` via `crypto.scryptSync`, `active`, login audit timestamps).
  - `podcast_episodes`: Full episode JSON state, segments, approvals, publications, revisions, and audit trail.
  - `podcast_jobs`: Durable priority queue (`PENDING`, `PROCESSING`, `WAITING_FOR_PROVIDER`, `COMPLETED`, `FAILED`, `CANCELLED`) with `idempotency_key` deduplication and crash recovery.
  - `podcast_usage_logs`: Per-call token/character counts and estimated USD spend for Budget Governance.
  - `podcast_audit_logs`: Immutable compliance trail of editorial decisions, credential updates, and rollbacks.
  - `kv_store`: Global `podcast_system_settings_v1`, `podcast_external_provider_secrets_v1` (AES-256-GCM via `CryptoVault`), and `podcast_object_storage_secrets_v1`.
- **PostgreSQL / CMS (`cmsDb.ts`)**: Reference articles (`UnifiedDocument` kind=`article`), article versions, and publishing triggers (`autoGenerateOnPublish`).

---

## 3. Multi-Role Editorial RBAC (`SUPER_ADMIN` | `PUBLISHER` | `EDITOR` | `AUTHOR`)

Authentication supports **Bearer Token (`ADMIN_SECRET_KEY`)**, **Admin Password**, and **per-staff username/password login** (`POST /api/v1/admin/login`) issuing an HMAC-signed `HttpOnly`, `SameSite=Lax` cookie containing `{ u, d, r, exp }`:

| Capability | `AUTHOR` | `EDITOR` | `PUBLISHER` | `SUPER_ADMIN` |
|---|---|---|---|---|
| View Studio, Episodes, RSS Validator, Finances | Yes | Yes | Yes | Yes |
| Edit episode script segments / upload segment audio | Yes | Yes | Yes | Yes |
| Submit stage status as `DRAFT` / `PENDING_REVIEW` | Yes | Yes | Yes | Yes |
| Approve (`APPROVED` / `REJECTED`) script, audio, video | **No (403)** | Yes | Yes | Yes |
| Trigger AI script / TTS / Cover / Assemble / Sync / Jobs | **No (403)** | Yes | Yes | Yes |
| Publish live on Website (`publish`), YouTube, RSS.com, Rollback | **No (403)** | **No (403)** | Yes | Yes |
| Manage Staff RBAC (`/admin/staff`), Budget Caps, Secrets Vault, Restore | **No (403)** | **No (403)** | **No (403)** | Yes |

Deactivating a staff account in `staff_users` invalidates existing session cookies on the very next HTTP request.

---

## 4. Asynchronous Worker & Crash Recovery (`PodcastJobWorker`)

- **Worker Loop (`server/services/podcastStudioService.ts`)**: Runs at `concurrency = 1` (single active job mutex in memory) started in `server.ts`.
- **Atomic Claim (`CommerceDB.claimNextPendingPodcastJob`)**: Claims the highest-priority `PENDING` job atomically inside a SQLite transaction.
- **Startup Recovery**: Any job left in `PROCESSING` after a container restart is automatically reverted to `PENDING` on `CommerceDB` initialization.
- **Async API Mode**: Adding `?async=true` (or `{ async: true }`) to `script/generate`, `segments/:segId/tts`, `assemble`, or `video/dispatch` returns `HTTP 202` immediately with `{ queued: true, job }`.
- **Auto-Enqueue on Article Publish**: When `settings.modules.autoGenerateOnPublish` is enabled, publishing an article in `cmsApi.ts` creates/syncs the linked episode and queues `GENERATE_SCRIPT` idempotently.

---

## 5. 3-Level Configuration Inheritance (`GLOBAL` -> `CATEGORY` -> `EPISODE`)

Resolved deterministically by `resolveEffectiveEpisodeConfig(episode, settings)`:
1. **Level 1 (`GLOBAL`)**: Default voice, narrator mode, TTS engine (`GEMINI_TTS` / `ELEVENLABS`), target duration, intro/outro text, stage modes, and background music.
2. **Level 2 (`CATEGORY`)**: Matched case-insensitively against `episode.articleCategory` when `useCategoryOverrides !== false`.
3. **Level 3 (`EPISODE`)**: Applied when `episode.inheritGlobal === false` using `episode.customOverrides` and `episode.stageModes`.
Every resolved field records provenance (`'GLOBAL' | 'CATEGORY' | 'EPISODE'`).

---

## 6. Persian Quality & Audio Post-Processing Pipeline

### A. Persian Pronunciation Dictionary (`PronunciationDictionaryTab`)
Applies longest-match regex replacement with ASCII word-boundary protection (`OLED`, `USB-C`, `ANC`, Persian brand names like `گُردیه` -> `گُردیِه`) prior to Gemini TTS or ElevenLabs synthesis, with live test preview.

### B. Deterministic Sync Diff Engine (4 Levels)
Evaluates semantic article changes while ignoring pure SEO title, slug, or cover image edits (`Level 0`). Critical technical/safety numbers (`ولتاژ`, `قیمت`, `گارانتی`, etc.) trigger `Level 3`.

### C. Pure-Node PCM + Optional FFmpeg Audio Pipeline
- **Pure-Node 16-bit PCM DSP (`applyPureNodePcmPostProcess`)**: Trims leading/trailing silence (`~ -44 dB`), applies peak-safe loudness gain normalization, applies smooth fade-in/out envelopes, inserts configurable inter-segment pauses (`pauseDurationMs`), and optionally prepends/appends WAV `introAudioUrl` / `outroAudioUrl`.
- **FFmpeg Post-Processing (Optional)**: When `audioPostProcessEnabled` is enabled and `ffmpeg` is available on `PATH`, normalizes audio to `-16 LUFS` (`loudnorm=I=-16:TP=-1.5:LRA=11`), optionally mixes ducked `backgroundMusicUrl`, and encodes MP3 at configured `bitrateKbps` (`128`/`192`/`256`) and `sampleRateHz`. Falls back seamlessly to Pure-Node WAV if `ffmpeg` is absent.
- **Zero-Compute Timing Subtitles**: Generates `transcriptText`, `.srt`, and `.vtt` directly from exact WAV/segment durations.

---

## 7. Studio Cover Artwork (Sharp 1400×1400 WebP)

`POST /api/v1/podcast/admin/episodes/:id/cover/generate` renders an Apple Podcasts & Spotify compliant `1400×1400` Persian typographic cover in WebP via `sharp` + SVG without requiring external paid image API keys, and optionally mirrors it to Cloud Object Storage.

---

## 8. External Integrations & Encrypted Vault (`AES-256-GCM`)

All third-party credentials are stored in `CryptoVault` (`DB_ENCRYPTION_KEY`) or environment variables. Admin status endpoints return masked keys only (zero plaintext leakage).

- **ElevenLabs TTS**: Uses `xi-api-key` + configurable `voiceId` and `elevenLabsModelId` (`eleven_multilingual_v2`).
- **External Video API & Signed Webhook**:
  - Dispatch sends episode audio/SRT/cover metadata and callback URL `/api/v1/podcast/webhooks/video` after strict **SSRF DNS/IP validation** (`validateWebhookUrlAsync`).
  - Incoming webhook verifies `X-Webhook-Signature` / `X-Signature-256` HMAC-SHA256 (`crypto.timingSafeEqual`) against `videoWebhookSecret`.
- **YouTube OAuth 2.0 & Data API v3**:
  - Uses popup OAuth 2.0 flow with HMAC-signed `state` parameter (`createSignedYouTubeOAuthState`) and refreshes expired tokens automatically.
  - Supports uploading local episode MP4s (`multipart/related`) and updating revision privacy policy (`public` | `unlisted` | `private`).
  - Authorized Redirect URI on Google Cloud Console:
    - Production / Dev origin + `/api/v1/podcast/oauth/youtube/callback`
- **RSS 2.0 & RSS.com API**:
  - Standard public RSS 2.0 + iTunes feed at `GET /api/v1/podcast/rss.xml` with built-in validator (`GET /api/v1/podcast/admin/rss/validate`).
  - Direct REST publish adapter (`POST /api/v1/podcast/admin/episodes/:id/publish/rss-com`) when `rssComApiKey` and `rssComPodcastId` are configured.
- **Cloud Object Storage (S3 SigV4)**:
  - Pure-Node AWS Signature Version 4 client supporting `LOCAL_DISK`, **Liara Object Storage (`LIARA_S3`)**, and **Cloudflare R2 (`CLOUDFLARE_R2`)**, with optional automatic mirroring of master audio & covers (`mirrorUploads: true`).

---

## 9. Environment Variables Reference

See `.env.example` Section 10:
- `ELEVENLABS_API_KEY`
- `VIDEO_API_KEY`, `VIDEO_API_WEBHOOK_SECRET`
- `RSS_COM_API_KEY`
- `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`
- `OBJECT_STORAGE_ACCESS_KEY`, `OBJECT_STORAGE_SECRET_KEY`
- Core platform secrets: `ADMIN_SECRET_KEY`, `ADMIN_PASSWORD`, `DB_ENCRYPTION_KEY`, `GEMINI_API_KEY`, `APP_URL`, `COMMERCE_DB_PATH`, `DATABASE_URL`

---

## 10. Manual-First Day-1 Operations & Troubleshooting

1. **No API Keys Set**: Sync blog articles (`همگام‌سازی با مقالات وبلاگ`), upload WAV/MP3 per segment or master audio, generate Sharp `1400×1400` cover, preview SRT subtitles, approve, and publish to Storefront + RSS 2.0 immediately.
2. **YouTube OAuth `redirect_uri_mismatch`**: Copy exact callback URL `${APP_URL}/api/v1/podcast/oauth/youtube/callback` into Google Cloud Console -> Authorized Redirect URIs.
3. **Budget Auto-Suspension Triggered**: Open `Finances & Governance` (`حاکمیت مالی و بودجه`) as `SUPER_ADMIN`, adjust daily/monthly limits or click Resume Suspension. Manual uploads and RSS continue working uninterrupted during AI budget suspension.
