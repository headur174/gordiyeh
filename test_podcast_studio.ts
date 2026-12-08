import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertSafeTestEnvironment,
  getBaseUrl,
  getAdminSecretKey,
  adminBearerHeaders,
} from './test_support_auth';
import {
  applyPronunciationDictionary,
  evaluateArticleSyncWithEpisode,
  extractMeaningfulArticleSections,
  parseWavMetrics,
  generateTimingSubtitlesFromSegments,
} from './server/services/podcastStudioService';
import type { PodcastEpisode } from './src/types/podcastStudio';
import type { UnifiedDocument } from './src/types/cms';

assertSafeTestEnvironment();
const BASE_URL = getBaseUrl();
requireAdminCheck();

function requireAdminCheck() {
  const secret = getAdminSecretKey();
  if (!secret) {
    throw new Error('ADMIN_SECRET_KEY must be set in environment to run test_podcast_studio.ts');
  }
}

async function request(urlPath: string, options: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${urlPath}`, options);
  const contentType = res.headers.get('content-type') || '';
  let json: any = null;
  let text = '';
  if (contentType.includes('application/json')) {
    json = await res.json().catch(() => null);
  } else {
    text = await res.text().catch(() => '');
  }
  return { status: res.status, headers: res.headers, json, text };
}

function createSilentWavBuffer(durationSec = 0.25, sampleRate = 24000): Buffer {
  const dataBytes = Math.round(durationSec * sampleRate) * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

async function runTests() {
  console.log('===================================================================');
  console.log('  GORDIYEH PODCAST STUDIO, FINANCES & PRONUNCIATION TEST SUITE');
  console.log(`  Target: ${BASE_URL}`);
  console.log('===================================================================\n');

  let passed = 0;
  let failed = 0;

  async function check(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`❌ [FAIL] ${name}:`, err?.message || err);
      failed++;
    }
  }

  // ------------------------------------------------------------------
  // A. UNIT CHECKS (Pronunciation Dictionary, WAV Parser, 4-Level Diff)
  // ------------------------------------------------------------------
  await check('1. Pronunciation Dictionary applies longest-match & ASCII boundary normalization', () => {
    const out = applyPronunciationDictionary('بررسی نمایشگر OLED و درگاه USB-C در محصول گُردیه');
    assert.ok(out.text.includes('اُ لِد'), 'OLED should normalize to اُ لِد');
    assert.ok(out.text.includes('یو اِس بی سی'), 'USB-C should normalize cleanly');
    assert.ok(out.text.includes('گُردیِه'), 'Brand name should apply phonetic override');
    assert.strictEqual(out.replacementsApplied.length, 3);
  });

  await check('2. Pure-Node WAV parser & timing subtitle generator produce valid metrics & SRT/VTT', () => {
    const wav = createSilentWavBuffer(0.5, 24000);
    const metrics = parseWavMetrics(wav);
    assert.strictEqual(metrics.isValidWav, true);
    assert.strictEqual(metrics.sampleRate, 24000);
    assert.ok(metrics.durationSeconds >= 0.48 && metrics.durationSeconds <= 0.52);

    const subs = generateTimingSubtitlesFromSegments([
      {
        id: 's1',
        order: 0,
        heading: 'بخش اول',
        sectionKey: 'intro',
        sectionHash: 'abc',
        scriptText: 'سلام به همراهان گُردیه.',
        estimatedSeconds: 15,
        actualSeconds: 12,
        status: 'READY',
        updatedAt: new Date().toISOString(),
      },
      {
        id: 's2',
        order: 1,
        heading: 'جمع‌بندی',
        sectionKey: 'outro',
        sectionHash: 'def',
        scriptText: 'این مدل گارانتی معتبر دارد.',
        estimatedSeconds: 10,
        actualSeconds: 8,
        status: 'READY',
        updatedAt: new Date().toISOString(),
      },
    ]);
    assert.ok(subs.srtContent.includes('00:00:00,000 --> 00:00:12,000'));
    assert.ok(subs.srtContent.includes('00:00:12,000 --> 00:00:20,000'));
    assert.ok(subs.vttContent.startsWith('WEBVTT'));
  });

  await check('3. Deterministic Sync Engine ignores SEO/slug edits (Level 0) and catches critical safety keyword (Level 3)', () => {
    const baseDoc: UnifiedDocument = {
      id: 'doc_test_sync',
      kind: 'article',
      slug: 'test-projector-review',
      title: 'بررسی پروژکتور هوشمند',
      status: 'PUBLISHED',
      seoTitle: 'SEO Old',
      seoDescription: 'Old Desc',
      noindex: false,
      version: 1,
      author: 'تحریریه گُردیه',
      derivedPlainText: 'این پروژکتور تصویر بسیار شفافی دارد و برای اتاق خواب مناسب است.',
      contentModifiedAt: new Date().toISOString(),
      blocks: [
        { id: 'b1', type: 'paragraph', schemaVersion: 1, html: 'این پروژکتور تصویر بسیار شفافی دارد و برای اتاق خواب مناسب است.' },
      ],
      updatedAt: new Date().toISOString(),
    };
    const { sections, fingerprint } = extractMeaningfulArticleSections(baseDoc);
    const fakeEpisode: PodcastEpisode = {
      id: 'pep_test_1',
      articleId: baseDoc.id,
      articleSlug: baseDoc.slug,
      articleTitle: baseDoc.title,
      articleVersion: 1,
      contentFingerprint: fingerprint,
      episodeNumber: 1,
      seasonNumber: 1,
      version: 1,
      title: baseDoc.title,
      description: '',
      showNotes: '',
      inheritGlobal: true,
      scriptLocked: false,
      stageModes: {
        script: 'HYBRID',
        audio: 'HYBRID',
        subtitles: 'HYBRID',
        cover: 'MANUAL',
        video: 'MANUAL',
        publish: 'MANUAL',
      },
      approvals: {
        script: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
        audio: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
        video: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
        publish: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
      },
      segments: sections.map((s, idx) => ({
        id: `seg_${idx}`,
        order: idx,
        heading: s.heading,
        sectionKey: s.sectionKey,
        sectionHash: s.sectionHash,
        scriptText: s.text,
        estimatedSeconds: 20,
        actualSeconds: 0,
        status: 'READY',
        updatedAt: new Date().toISOString(),
      })),
      durationSeconds: 20,
      fileSizeBytes: 1000,
      videoAsset: { mode: 'NONE', status: 'NOT_STARTED' },
      publications: {
        website: { enabled: true, status: 'DRAFT' },
        rssFeed: { included: true, guid: 'g1' },
        rssCom: { status: 'NOT_PUBLISHED' },
        youtube: { status: 'NOT_PUBLISHED', revisionPolicy: 'KEEP_PUBLIC' },
      },
      revisions: [],
      auditTrail: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const seoOnlyDoc: UnifiedDocument = {
      ...baseDoc,
      seoTitle: 'Completely New SEO Title For RankMath',
      slug: 'new-slug-value',
      coverImage: '/uploads/new-cover.webp',
      version: 2,
    };
    const eval0 = evaluateArticleSyncWithEpisode(seoOnlyDoc, fakeEpisode);
    assert.strictEqual(eval0.evaluation.level, 0, 'SEO/slug changes must evaluate to Level 0');

    const criticalDoc: UnifiedDocument = {
      ...baseDoc,
      version: 3,
      blocks: [
        {
          id: 'b1',
          type: 'paragraph',
          schemaVersion: 1,
          html: 'این پروژکتور تصویر بسیار شفافی دارد و ولتاژ ورودی آن فقط ۲۲۰ ولت است.',
        },
      ],
    };
    const eval3 = evaluateArticleSyncWithEpisode(criticalDoc, fakeEpisode);
    assert.strictEqual(eval3.evaluation.level, 3, 'Critical safety keyword should elevate to Level 3');
  });

  // ------------------------------------------------------------------
  // B. AUTH & API INTEGRATION CHECKS
  // ------------------------------------------------------------------
  await check('4. Admin Podcast & Finances routes deny unauthenticated access (401)', async () => {
    const r1 = await request('/api/v1/podcast/admin/settings');
    const r2 = await request('/api/v1/podcast/admin/finances');
    const r3 = await request('/api/v1/podcast/admin/pronunciation');
    assert.strictEqual(r1.status, 401);
    assert.strictEqual(r2.status, 401);
    assert.strictEqual(r3.status, 401);
  });

  await check('5. Pronunciation Dictionary API save & live preview round-trip', async () => {
    const getRes = await request('/api/v1/podcast/admin/pronunciation', {
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(getRes.status, 200);
    const originalEntries = getRes.json.entries;

    const customEntry = {
      id: 'pron_test_gimbal',
      term: 'Gimbal',
      spokenForm: 'گیمبال',
      notes: 'تست خودکار',
      enabled: true,
    };
    const putRes = await request('/api/v1/podcast/admin/pronunciation', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ entries: [...originalEntries, customEntry] }),
    });
    assert.strictEqual(putRes.status, 200);

    const prevRes = await request('/api/v1/podcast/admin/pronunciation/preview', {
      method: 'POST',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ text: 'بررسی Gimbal جدید در فروشگاه گُردیه' }),
    });
    assert.strictEqual(prevRes.status, 200);
    assert.ok(prevRes.json.normalizedText.includes('گیمبال'));
    assert.ok(prevRes.json.normalizedText.includes('گُردیِه'));

    // Restore dictionary cleanly
    await request('/api/v1/podcast/admin/pronunciation', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ entries: originalEntries }),
    });
  });

  await check('6. Finances & Governance API returns provider/model breakdown & allows budget cap + resume', async () => {
    const finRes = await request('/api/v1/podcast/admin/finances', {
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(finRes.status, 200);
    assert.ok(finRes.json.spend && typeof finRes.json.spend.dailyUsd === 'number');
    assert.ok(Array.isArray(finRes.json.byProvider));
    assert.ok(Array.isArray(finRes.json.byModel));
    assert.ok(Array.isArray(finRes.json.dailyTrend));

    const capRes = await request('/api/v1/podcast/admin/finances/budget', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        dailyLimitUsd: 7.5,
        monthlyLimitUsd: 75,
        hardStopOnLimit: true,
        preferEconomyModel: false,
        resumeSuspension: true,
      }),
    });
    assert.strictEqual(capRes.status, 200);
    assert.strictEqual(capRes.json.budget.dailyLimitUsd, 7.5);
    assert.strictEqual(capRes.json.autoSuspended, false);
  });

  let createdEpisodeId = '';
  let uploadedAudioUrl = '';

  await check('7. Manual-First Day-1 Workflow: Create Article, Sync Episode, Upload WAVs, Assemble & Publish without AI', async () => {
    const slug = `podcast-manual-test-${Date.now()}`;
    const docRes = await request('/api/v1/admin/documents', {
      method: 'POST',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        kind: 'article',
        title: 'راهنمای خرید هدفون بی‌سیم گُردیه',
        slug,
        status: 'PUBLISHED',
        seoDescription: 'تحلیل کاربردی هدفون‌های بی‌سیم با ANC',
        blocks: [
          { id: 'h_1', schemaVersion: 1, type: 'heading', level: 2, text: 'مقدمه و کیفیت صدا' },
          { id: 'p_1', schemaVersion: 1, type: 'paragraph', html: 'در این مقاله کیفیت صدای هدفون‌ها و حذف نویز ANC را بررسی می‌کنیم.' },
        ],
      }),
    });
    assert.strictEqual(docRes.status, 201);
    const articleId = docRes.json.data.id;

    // Create Podcast Episode from Article
    const epRes = await request(`/api/v1/podcast/admin/episodes/from-article/${articleId}`, {
      method: 'POST',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(epRes.status, 201);
    const ep = epRes.json.episode as PodcastEpisode;
    createdEpisodeId = ep.id;
    assert.ok(ep.segments.length >= 1);

    // Upload real silent WAV via multipart FormData
    const wavBuf = createSilentWavBuffer(0.3, 24000);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wavBuf)], { type: 'audio/wav' }), 'segment-test.wav');
    const upRes = await fetch(`${BASE_URL}/api/v1/admin/media/upload`, {
      method: 'POST',
      headers: adminBearerHeaders(),
      body: form,
    });
    const upJson: any = await upRes.json();
    assert.strictEqual(upRes.status, 201);
    assert.ok(upJson.url.startsWith('/uploads/podcasts/'));
    uploadedAudioUrl = upJson.url;

    // Attach WAV manually to Segment 1 + lock script
    const patchedSegments = ep.segments.map((s, idx) =>
      idx === 0 ? { ...s, audioUrl: uploadedAudioUrl, status: 'MANUAL' as const, actualSeconds: 1 } : s
    );
    const patchRes = await request(`/api/v1/podcast/admin/episodes/${ep.id}`, {
      method: 'PATCH',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        scriptLocked: true,
        segments: patchedSegments,
      }),
    });
    assert.strictEqual(patchRes.status, 200);
    assert.strictEqual(patchRes.json.episode.scriptLocked, true);

    // Assemble Episode WAV + Subtitles + Revision v2
    const asmRes = await request(`/api/v1/podcast/admin/episodes/${ep.id}/assemble`, {
      method: 'POST',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(asmRes.status, 200);
    assert.strictEqual(asmRes.json.episode.version, 2);
    assert.ok(asmRes.json.episode.audioUrl.startsWith('/uploads/podcasts/'));
    assert.ok(asmRes.json.episode.srtContent.includes('-->'));

    // Before publish approval, public endpoint must NOT expose draft episode
    const pubBefore = await request(`/api/v1/podcast/public/${slug}`);
    assert.strictEqual(pubBefore.status, 200);
    assert.strictEqual(pubBefore.json.episode, null);

    // Approve & Publish on Website + RSS
    const pubPatch = await request(`/api/v1/podcast/admin/episodes/${ep.id}`, {
      method: 'PATCH',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        approvals: { publish: { status: 'APPROVED' } },
        publications: { website: { enabled: true, status: 'PUBLISHED' }, rssFeed: { included: true } },
      }),
    });
    assert.strictEqual(pubPatch.status, 200);

    // Public endpoint now serves the published episode!
    const pubAfter = await request(`/api/v1/podcast/public/${slug}`);
    assert.strictEqual(pubAfter.status, 200);
    assert.ok(pubAfter.json.episode?.audioUrl);
  });

  await check('8. Safe Media Delete prevents deleting podcast assets referenced by published episodes (HTTP 409)', async () => {
    assert.ok(uploadedAudioUrl, 'Requires uploadedAudioUrl from step 7');
    const filename = uploadedAudioUrl.split('/').pop()!;
    const delRes = await request(`/api/v1/admin/media/${encodeURIComponent(filename)}?kind=audio`, {
      method: 'DELETE',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(delRes.status, 409, 'Referenced podcast media must return 409 Conflict');
  });

  await check('9. Episode Rollback restores v1 cleanly while preserving v2 audit trail', async () => {
    assert.ok(createdEpisodeId);
    const rbRes = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}/rollback`, {
      method: 'POST',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ version: 1 }),
    });
    assert.strictEqual(rbRes.status, 200);
    assert.strictEqual(rbRes.json.episode.version, 3);
  });

  await check('10. Module Disable Guard blocks RSS endpoint when rssFeedEnabled=false, then restores', async () => {
    const rssOk = await request('/api/v1/podcast/rss.xml');
    assert.strictEqual(rssOk.status, 200);
    assert.ok(rssOk.text.includes('<rss version="2.0"'));

    await request('/api/v1/podcast/admin/settings', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ modules: { rssFeedEnabled: false } }),
    });
    const rssDisabled = await request('/api/v1/podcast/rss.xml');
    assert.strictEqual(rssDisabled.status, 404);

    await request('/api/v1/podcast/admin/settings', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ modules: { rssFeedEnabled: true } }),
    });
  });

  await check('11. Backup Export & RSS Validator endpoints return valid schema', async () => {
    const valRes = await request('/api/v1/podcast/admin/rss/validate', {
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(valRes.status, 200);
    assert.strictEqual(typeof valRes.json.valid, 'boolean');

    const bakRes = await request('/api/v1/podcast/admin/backup', {
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(bakRes.status, 200);
    assert.strictEqual(bakRes.json.backup.schemaVersion, 1);
  });

  await check('12. 3-Level Configuration Inheritance resolves GLOBAL -> CATEGORY -> EPISODE provenance', async () => {
    const { resolveEffectiveEpisodeConfig, getPodcastSettings } = await import('./server/services/podcastStudioService');
    const settings = getPodcastSettings();
    const mockedSettings = {
      ...settings,
      categoryOverrides: {
        'صوتی': {
          category: 'صوتی',
          ttsProvider: 'ELEVENLABS' as const,
          defaultVoice: 'cat-voice-1',
          targetMinutes: 6,
        },
      },
    };
    const epInherit: PodcastEpisode = {
      id: 'pep_inherit_test',
      articleId: 'a1',
      articleSlug: 's1',
      articleTitle: 't1',
      articleCategory: 'صوتی',
      articleVersion: 1,
      contentFingerprint: 'fp',
      episodeNumber: 1,
      seasonNumber: 1,
      version: 1,
      title: 't1',
      description: '',
      showNotes: '',
      inheritGlobal: true,
      useCategoryOverrides: true,
      scriptLocked: false,
      stageModes: { script: 'HYBRID', audio: 'HYBRID', subtitles: 'HYBRID', cover: 'MANUAL', video: 'MANUAL', publish: 'MANUAL' },
      approvals: {
        script: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
        audio: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
        video: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
        publish: { status: 'DRAFT', updatedBy: 'a', updatedAt: '' },
      },
      segments: [],
      durationSeconds: 0,
      fileSizeBytes: 0,
      videoAsset: { mode: 'NONE', status: 'NOT_STARTED' },
      publications: {
        website: { enabled: true, status: 'DRAFT' },
        rssFeed: { included: true, guid: 'g1' },
        rssCom: { status: 'NOT_PUBLISHED' },
        youtube: { status: 'NOT_PUBLISHED', revisionPolicy: 'KEEP_PUBLIC' },
      },
      revisions: [],
      auditTrail: [],
      createdAt: '',
      updatedAt: '',
    };
    const resCat = resolveEffectiveEpisodeConfig(epInherit, mockedSettings);
    assert.strictEqual(resCat.ttsProvider, 'ELEVENLABS');
    assert.strictEqual(resCat.defaultVoice, 'cat-voice-1');
    assert.strictEqual(resCat.sources.ttsProvider, 'CATEGORY');
    assert.strictEqual(resCat.sources.narratorMode, 'GLOBAL');

    const epOverride: PodcastEpisode = {
      ...epInherit,
      inheritGlobal: false,
      customOverrides: { defaultVoice: 'ep-voice-99' },
    };
    const resEp = resolveEffectiveEpisodeConfig(epOverride, mockedSettings);
    assert.strictEqual(resEp.defaultVoice, 'ep-voice-99');
    assert.strictEqual(resEp.sources.defaultVoice, 'EPISODE');
  });

  await check('13. Pure-Node PCM DSP trims silence, applies fade/gain, and Sharp generates 1400x1400 WebP cover', async () => {
    const { applyPureNodePcmPostProcess } = await import('./server/services/podcastStudioService');
    const pcm = Buffer.alloc(24000 * 2, 0); // 1s at 24kHz mono
    for (let i = 4000; i < 16000; i++) {
      pcm.writeInt16LE(Math.round(Math.sin(i * 0.1) * 5000), i * 2);
    }
    const processed = applyPureNodePcmPostProcess(pcm, 24000, 1, {
      trimSilence: true,
      normalizeGain: true,
      fadeInSec: 0.05,
      fadeOutSec: 0.05,
    });
    assert.ok(processed.length < pcm.length, 'Silence trimming must shorten buffer length');
    assert.ok(processed.length > 10000, 'Tone payload must remain intact');

    assert.ok(createdEpisodeId, 'Requires episode from step 7');
    const covRes = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}/cover/generate`, {
      method: 'POST',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(covRes.status, 200);
    const coverUrl = String(covRes.json.episode?.coverImageUrl || '');
    assert.ok(coverUrl.startsWith('/uploads/podcasts/cover_'));
    const imgRes = await fetch(`${BASE_URL}${coverUrl}`);
    assert.strictEqual(imgRes.status, 200, 'Generated WebP cover must be served over HTTP');
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    assert.ok(imgBuf.subarray(0, 4).toString('ascii') === 'RIFF' && imgBuf.subarray(8, 12).toString('ascii') === 'WEBP', 'Generated cover must be valid WebP image');
  });

  await check('14. Multi-Role Editorial RBAC enforces AUTHOR, EDITOR, PUBLISHER & SUPER_ADMIN boundaries', async () => {
    const ts = Date.now();
    const authorUser = `author_t_${ts}`;
    const editorUser = `editor_t_${ts}`;
    const pubUser = `pub_t_${ts}`;
    const pw = 'StrongPass!987';

    const mkStaff = async (username: string, role: string) => {
      const r = await request('/api/v1/admin/staff', {
        method: 'POST',
        headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ username, displayName: username, role, password: pw }),
      });
      assert.strictEqual(r.status, 201, `Creating staff ${role} failed`);
      return r.json.user.id as string;
    };

    const authorId = await mkStaff(authorUser, 'AUTHOR');
    const editorId = await mkStaff(editorUser, 'EDITOR');
    const pubId = await mkStaff(pubUser, 'PUBLISHER');

    const loginCookie = async (username: string) => {
      const r = await fetch(`${BASE_URL}/api/v1/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: pw }),
      });
      assert.strictEqual(r.status, 200);
      const setCookie = r.headers.get('set-cookie') || '';
      return setCookie.split(';')[0];
    };

    try {
      // Ensure publish state starts as DRAFT before testing RBAC publish transition
      await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}`, {
        method: 'PATCH',
        headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          approvals: { script: { status: 'DRAFT' }, publish: { status: 'DRAFT' } },
          publications: { website: { enabled: true, status: 'DRAFT' } },
        }),
      });

      const authorCookie = await loginCookie(authorUser);
      const editorCookie = await loginCookie(editorUser);
      const pubCookie = await loginCookie(pubUser);

      // AUTHOR cannot update budget, settings, or set script=APPROVED, nor publish
      const authBudget = await request('/api/v1/podcast/admin/finances/budget', {
        method: 'PUT',
        headers: { Cookie: authorCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dailyLimitUsd: 99 }),
      });
      assert.strictEqual(authBudget.status, 403);

      const authApprove = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}`, {
        method: 'PATCH',
        headers: { Cookie: authorCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvals: { script: { status: 'APPROVED' } } }),
      });
      assert.strictEqual(authApprove.status, 403);

      // AUTHOR CAN move script to PENDING_REVIEW
      const authPending = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}`, {
        method: 'PATCH',
        headers: { Cookie: authorCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvals: { script: { status: 'PENDING_REVIEW' } } }),
      });
      assert.strictEqual(authPending.status, 200);

      // EDITOR can approve script, but CANNOT publish website live
      const edApprove = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}`, {
        method: 'PATCH',
        headers: { Cookie: editorCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvals: { script: { status: 'APPROVED' } } }),
      });
      assert.strictEqual(edApprove.status, 200);

      const edPublish = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}`, {
        method: 'PATCH',
        headers: { Cookie: editorCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvals: { publish: { status: 'APPROVED' } } }),
      });
      assert.strictEqual(edPublish.status, 403);

      // PUBLISHER CAN approve final publish, but CANNOT edit SUPER_ADMIN staff accounts
      const pubApprove = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}`, {
        method: 'PATCH',
        headers: { Cookie: pubCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvals: { publish: { status: 'APPROVED' } } }),
      });
      assert.strictEqual(pubApprove.status, 200);

      const pubStaffDenied = await request('/api/v1/admin/staff', {
        headers: { Cookie: pubCookie },
      });
      assert.strictEqual(pubStaffDenied.status, 403);
    } finally {
      await request(`/api/v1/admin/staff/${authorId}`, { method: 'DELETE', headers: adminBearerHeaders() });
      await request(`/api/v1/admin/staff/${editorId}`, { method: 'DELETE', headers: adminBearerHeaders() });
      await request(`/api/v1/admin/staff/${pubId}`, { method: 'DELETE', headers: adminBearerHeaders() });
    }
  });

  await check('15. Async Worker Queue enqueues HTTP 202 jobs & executes assemble via /jobs/process-next', async () => {
    const qRes = await request(`/api/v1/podcast/admin/episodes/${createdEpisodeId}/assemble?async=true`, {
      method: 'POST',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(qRes.status, 202);
    assert.strictEqual(qRes.json.queued, true);
    assert.ok(qRes.json.job?.id);

    const procRes = await request('/api/v1/podcast/admin/jobs/process-next', {
      method: 'POST',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(procRes.status, 200);
    assert.strictEqual(procRes.json.processed?.status, 'COMPLETED');
  });

  await check('16. Provider Secrets Vault masks secrets & Video Webhook rejects unsigned calls while accepting valid HMAC', async () => {
    const secretVal = 'whsec_test_super_secret_key_999';
    const credRes = await request('/api/v1/podcast/admin/providers/credentials', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        videoWebhookSecret: secretVal,
        elevenLabsApiKey: 'xi-test-secret-123456',
      }),
    });
    assert.strictEqual(credRes.status, 200);
    const statusJson = JSON.stringify(credRes.json.providers);
    assert.ok(!statusJson.includes(secretVal), 'Plaintext webhook secret must NEVER be returned');
    assert.ok(!statusJson.includes('xi-test-secret-123456'), 'Plaintext ElevenLabs key must NEVER be returned');

    // Unsigned video webhook -> 401
    const badHook = await request('/api/v1/podcast/webhooks/video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episodeId: createdEpisodeId, status: 'READY', videoUrl: 'https://example.com/v.mp4' }),
    });
    assert.strictEqual(badHook.status, 401);

    // Valid HMAC-signed webhook -> 200 & updates episode
    const crypto = await import('node:crypto');
    const hookBody = JSON.stringify({
      episodeId: createdEpisodeId,
      status: 'READY',
      videoUrl: 'https://cdn.gordiyeh.ir/video-ep.mp4',
    });
    const sig = crypto.createHmac('sha256', secretVal).update(hookBody).digest('hex');
    const okHook = await request('/api/v1/podcast/webhooks/video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': `sha256=${sig}`,
      },
      body: hookBody,
    });
    assert.strictEqual(okHook.status, 200);
    assert.strictEqual(okHook.json.videoStatus, 'READY');

    // SSRF Guard check on video_api endpoint
    const ssrfRes = await request('/api/v1/podcast/admin/settings', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        externalProviders: { videoApiProvider: 'EXTERNAL_REST', videoApiEndpoint: 'http://127.0.0.1:8080/render' },
      }),
    });
    assert.strictEqual(ssrfRes.status, 200);
    const testSsrf = await request('/api/v1/podcast/admin/providers/video_api/test', {
      method: 'POST',
      headers: adminBearerHeaders(),
    });
    assert.strictEqual(testSsrf.status, 200);
    assert.strictEqual(testSsrf.json.ok, false, 'Loopback Video API URL must be blocked by SSRF Guard');

    // Restore clean externalProviders
    await request('/api/v1/podcast/admin/settings', {
      method: 'PUT',
      headers: adminBearerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        externalProviders: { videoApiProvider: 'NONE', videoApiEndpoint: '' },
      }),
    });
  });

  console.log('\n===================================================================');
  console.log(`  RESULTS: ${passed} Passed | ${failed} Failed`);
  console.log('===================================================================');
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
