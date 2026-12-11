import { Router, Request, Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { requireAdminAuth } from './cmsApi';
import { validateWebhookUrlAsync } from './utils/ssrfGuard';
import { CommerceDB } from './db';

export const mediaRouter = Router();

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50MB
const MAX_AUDIO_BYTES = 60 * 1024 * 1024; // 60MB

function isAudioUpload(mimetype: string, originalname: string): boolean {
  if (AUDIO_MIMES.has(mimetype)) return true;
  if (mimetype === 'application/octet-stream' && /\.(wav|mp3|ogg|m4a|aac)$/i.test(originalname || '')) {
    return true;
  }
  return false;
}

// Memory storage for inspection, conversion, and validation
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (
      IMAGE_MIMES.has(file.mimetype) ||
      VIDEO_MIMES.has(file.mimetype) ||
      isAudioUpload(file.mimetype, file.originalname)
    ) {
      cb(null, true);
    } else {
      cb(new Error('InvalidFileType: Only JPEG, PNG, WebP images, MP4/WebM/MOV videos, or WAV/MP3/OGG/M4A audio files are permitted'));
    }
  },
});

function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) return path.resolve(process.env.UPLOADS_DIR);
  if ((process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') && process.env.COMMERCE_DB_PATH) {
    return path.join(path.dirname(path.resolve(process.env.COMMERCE_DB_PATH)), 'uploads');
  }
  return path.resolve(process.cwd(), 'public', 'uploads');
}

export const uploadsDir = resolveUploadsDir();
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
export const podcastsDir = path.join(uploadsDir, 'podcasts');
if (!fs.existsSync(podcastsDir)) {
  fs.mkdirSync(podcastsDir, { recursive: true });
}

function getVideoExtension(mimetype: string): string {
  if (mimetype === 'video/webm') return '.webm';
  if (mimetype === 'video/quicktime') return '.mov';
  return '.mp4';
}

function getAudioExtension(mimetype: string, originalname: string): string {
  if (mimetype.includes('mpeg') || mimetype.includes('mp3') || /\.mp3$/i.test(originalname)) return '.mp3';
  if (mimetype.includes('ogg') || /\.ogg$/i.test(originalname)) return '.ogg';
  if (mimetype.includes('m4a') || mimetype.includes('mp4') || /\.m4a$/i.test(originalname)) return '.m4a';
  if (mimetype.includes('aac') || /\.aac$/i.test(originalname)) return '.aac';
  return '.wav';
}

function validateMediaMagicBytes(
  buffer: Buffer,
  kind: 'image' | 'video' | 'audio',
  mimetype: string,
  originalname = ''
): boolean {
  if (!buffer || buffer.length < 4) return false;

  if (kind === 'image') {
    if (mimetype === 'image/jpeg') {
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimetype === 'image/png') {
      return (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    }
    if (mimetype === 'image/webp') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  }

  if (kind === 'video') {
    if (mimetype === 'video/webm') {
      return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    }
    if (mimetype === 'video/mp4' || mimetype === 'video/quicktime') {
      return buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    }
    return false;
  }

  const ext = getAudioExtension(mimetype, originalname);
  if (ext === '.wav') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    );
  }
  if (ext === '.ogg') {
    return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS';
  }
  if (ext === '.mp3') {
    const isId3 = buffer.subarray(0, 3).toString('ascii') === 'ID3';
    const isMpegSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
    return isId3 || isMpegSync;
  }
  if (ext === '.m4a') {
    return buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === '.aac') {
    const isAdts = buffer[0] === 0xff && (buffer[1] & 0xf0) === 0xf0;
    const isAdif = buffer.subarray(0, 4).toString('ascii') === 'ADIF';
    const isMp4 = buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    return isAdts || isAdif || isMp4;
  }
  return false;
}

export interface MediaAssetItem {
  filename: string;
  url: string;
  kind: 'image' | 'video' | 'audio';
  sizeBytes: number;
  updatedAt: string;
}

/**
 * Safely fetches an external reference-site image with strict SSRF validation on every hop,
 * streaming size enforcement, and sharp decoding.
 */
async function safeFetchReferenceImageBuffer(rawUrl: string): Promise<Buffer> {
  let currentUrl = rawUrl.trim();
  const maxHops = 3;

  for (let hop = 0; hop <= maxHops; hop++) {
    const ssrf = await validateWebhookUrlAsync(currentUrl);
    if (!ssrf.isSafe) {
      throw new Error(`SSRF_BLOCKED:${ssrf.reason || 'آدرس تصویر خارجی مسدود یا نامعتبر است.'}`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    let response: globalThis.Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; GordiyehMediaBot/1.0)',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc || hop >= maxHops) {
        throw new Error('TOO_MANY_REDIRECTS:تغییر مسیر تصویر خارجی بیش از حد مجاز است.');
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`UPSTREAM_HTTP_${response.status}:دریافت تصویر از سایت مرجع ناموفق بود (${response.status}).`);
    }

    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_IMAGE_BYTES) {
      throw new Error('IMAGE_TOO_LARGE:حجم تصویر مرجع بیشتر از ۵ مگابایت است.');
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const ab = await response.arrayBuffer();
      if (ab.byteLength > MAX_IMAGE_BYTES) {
        throw new Error('IMAGE_TOO_LARGE:حجم تصویر مرجع بیشتر از ۵ مگابایت است.');
      }
      return Buffer.from(ab);
    }

    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        if (received > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error('IMAGE_TOO_LARGE:حجم تصویر مرجع بیشتر از ۵ مگابایت است.');
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c)));
  }

  throw new Error('FETCH_FAILED:خطا در دریافت تصویر مرجع.');
}

/**
 * GET /api/admin/media
 * Lists uploaded image, video, and podcast audio assets (admin-only)
 */
mediaRouter.get('/', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const items: MediaAssetItem[] = [];

    if (fs.existsSync(uploadsDir)) {
      const entries = await fs.promises.readdir(uploadsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        let kind: 'image' | 'video' | null = null;
        if (/\.(webp|png|jpe?g)$/.test(lower)) kind = 'image';
        else if (/\.(mp4|webm|mov)$/.test(lower)) kind = 'video';
        if (!kind) continue;

        const fullPath = path.join(uploadsDir, entry.name);
        const stat = await fs.promises.stat(fullPath).catch(() => null);
        if (!stat) continue;
        items.push({
          filename: entry.name,
          url: `/uploads/${entry.name}`,
          kind,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }

    if (fs.existsSync(podcastsDir)) {
      const podcastEntries = await fs.promises.readdir(podcastsDir, { withFileTypes: true });
      for (const entry of podcastEntries) {
        if (!entry.isFile()) continue;
        if (!/\.(wav|mp3|ogg|m4a)$/i.test(entry.name)) continue;
        const fullPath = path.join(podcastsDir, entry.name);
        const stat = await fs.promises.stat(fullPath).catch(() => null);
        if (!stat) continue;
        items.push({
          filename: entry.name,
          url: `/uploads/podcasts/${entry.name}`,
          kind: 'audio',
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }

    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return res.json({ success: true, data: items, items });
  } catch (err: any) {
    console.error('[Media:List] Error listing uploads:', err);
    return res.status(500).json({ error: 'InternalServerError: Failed to list media assets' });
  }
});

/**
 * POST /api/admin/media/fetch-reference
 * SSRF-safe server proxy & importer for external product-reference-site images.
 * Decodes via sharp to strip untrusted metadata/payloads and returns a clean CORS-free PNG Data URI
 * (or saves directly to /uploads/*.webp when saveToLibrary=true).
 */
mediaRouter.post('/fetch-reference', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    const saveToLibrary = Boolean(req.body?.saveToLibrary);

    if (!rawUrl) {
      return res.status(400).json({ error: 'آدرس تصویر مرجع الزامی است.' });
    }

    const rawBuffer = await safeFetchReferenceImageBuffer(rawUrl);
    const decoded = sharp(rawBuffer).rotate();
    const meta = await decoded.metadata();

    if (!meta.width || !meta.height) {
      return res.status(400).json({ error: 'فایل دریافتی از سایت مرجع یک تصویر معتبر نیست.' });
    }

    // Limit extreme dimensions safely while keeping full cover quality
    const resized =
      meta.width > 2000 || meta.height > 2000
        ? decoded.resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        : decoded;

    if (saveToLibrary) {
      const filename = `ref_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
      const resolvedTarget = path.resolve(uploadsDir, filename);
      if (!resolvedTarget.startsWith(path.resolve(uploadsDir) + path.sep)) {
        return res.status(400).json({ error: 'Invalid target path' });
      }
      const webpBuffer = await resized.webp({ quality: 88 }).toBuffer();
      await fs.promises.writeFile(resolvedTarget, webpBuffer);
      const outMeta = await sharp(webpBuffer).metadata();
      return res.status(201).json({
        success: true,
        url: `/uploads/${filename}`,
        width: outMeta.width || meta.width,
        height: outMeta.height || meta.height,
        sizeBytes: webpBuffer.length,
      });
    }

    const pngBuffer = await resized.png({ compressionLevel: 7 }).toBuffer();
    const outMeta = await sharp(pngBuffer).metadata();
    return res.json({
      success: true,
      dataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
      width: outMeta.width || meta.width,
      height: outMeta.height || meta.height,
      sizeBytes: pngBuffer.length,
    });
  } catch (err: any) {
    const msg = String(err?.message || 'خطا در دریافت تصویر از سایت مرجع.');
    if (msg.startsWith('SSRF_BLOCKED:')) {
      return res.status(400).json({ error: msg.replace('SSRF_BLOCKED:', '') });
    }
    if (msg.startsWith('IMAGE_TOO_LARGE:') || msg.startsWith('TOO_MANY_REDIRECTS:') || msg.startsWith('UPSTREAM_HTTP_')) {
      return res.status(400).json({ error: msg.split(':').slice(1).join(':') });
    }
    console.error('[Media:FetchReference] Error:', err);
    return res.status(400).json({ error: 'تصویر این سایت مرجع قابل دریافت یا رمزگشایی نبود.' });
  }
});

/**
 * POST /api/admin/media/upload
 * Requires Admin Role; Converts images to WebP (<=5MB) or writes safe MP4/WebM/MOV videos (<=50MB)
 */
mediaRouter.post(
  '/upload',
  requireAdminAuth,
  (req: Request, res: Response, next) => {
    upload.any()(req, res, (err: any) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'PayloadTooLarge: Maximum allowed upload size is 50MB for video / 5MB for images' });
        }
        return res.status(400).json({ error: `UploadError: ${err.message}` });
      } else if (err) {
        return res.status(400).json({ error: err.message });
      }

      if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        req.file = req.files[0];
      }
      next();
    });
  },
  async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'BadRequest: No media file provided' });
      }

      if (IMAGE_MIMES.has(file.mimetype)) {
        if (file.size > MAX_IMAGE_BYTES) {
          return res.status(400).json({ error: 'PayloadTooLarge: Maximum allowed image size is 5MB' });
        }
        if (!validateMediaMagicBytes(file.buffer, 'image', file.mimetype, file.originalname)) {
          return res.status(400).json({ error: 'InvalidMediaSignature: Uploaded image bytes do not match declared format' });
        }

        const filename = `media_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
        const resolvedTarget = path.resolve(uploadsDir, filename);
        if (!resolvedTarget.startsWith(path.resolve(uploadsDir) + path.sep)) {
          return res.status(400).json({ error: 'Invalid target path' });
        }

        let width = 800;
        let height = 600;
        try {
          const imageInstance = sharp(file.buffer);
          const metadata = await imageInstance.metadata();
          if (!metadata.width || !metadata.height) {
            return res.status(400).json({ error: 'InvalidImageFile: Could not decode image dimensions' });
          }
          width = metadata.width;
          height = metadata.height;
          await imageInstance.webp({ quality: 85 }).toFile(resolvedTarget);
        } catch {
          return res.status(400).json({ error: 'InvalidImageFile: Corrupted or unsupported image payload' });
        }

        const publicUrl = `/uploads/${filename}`;

        return res.status(201).json({
          success: true,
          kind: 'image',
          data: {
            url: publicUrl,
            kind: 'image',
            width,
            height,
            format: 'webp',
            sizeBytes: file.size,
          },
          url: publicUrl,
          width,
          height,
          format: 'webp',
          sizeBytes: file.size,
        });
      }

      if (VIDEO_MIMES.has(file.mimetype)) {
        if (file.size > MAX_VIDEO_BYTES) {
          return res.status(400).json({ error: 'PayloadTooLarge: Maximum allowed video size is 50MB' });
        }
        if (!validateMediaMagicBytes(file.buffer, 'video', file.mimetype, file.originalname)) {
          return res.status(400).json({ error: 'InvalidMediaSignature: Uploaded video signature does not match declared format' });
        }
        const ext = getVideoExtension(file.mimetype);
        const filename = `video_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
        const resolvedTarget = path.resolve(uploadsDir, filename);
        if (!resolvedTarget.startsWith(path.resolve(uploadsDir) + path.sep)) {
          return res.status(400).json({ error: 'Invalid target path' });
        }

        await fs.promises.writeFile(resolvedTarget, file.buffer);
        const publicUrl = `/uploads/${filename}`;

        return res.status(201).json({
          success: true,
          kind: 'video',
          data: {
            url: publicUrl,
            kind: 'video',
            width: 1280,
            height: 720,
            format: ext.replace('.', ''),
            sizeBytes: file.size,
          },
          url: publicUrl,
          width: 1280,
          height: 720,
          format: ext.replace('.', ''),
          sizeBytes: file.size,
        });
      }

      if (isAudioUpload(file.mimetype, file.originalname)) {
        if (file.size > MAX_AUDIO_BYTES) {
          return res.status(400).json({ error: 'PayloadTooLarge: Maximum allowed audio size is 60MB' });
        }
        if (!validateMediaMagicBytes(file.buffer, 'audio', file.mimetype, file.originalname)) {
          return res.status(400).json({ error: 'InvalidMediaSignature: Uploaded audio signature does not match declared format' });
        }
        const ext = getAudioExtension(file.mimetype, file.originalname);
        const filename = `manual_audio_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
        const resolvedTarget = path.resolve(podcastsDir, filename);
        if (!resolvedTarget.startsWith(path.resolve(podcastsDir) + path.sep)) {
          return res.status(400).json({ error: 'Invalid target path' });
        }

        await fs.promises.writeFile(resolvedTarget, file.buffer);
        const publicUrl = `/uploads/podcasts/${filename}`;

        return res.status(201).json({
          success: true,
          kind: 'audio',
          data: {
            url: publicUrl,
            kind: 'audio',
            format: ext.replace('.', ''),
            sizeBytes: file.size,
          },
          url: publicUrl,
          format: ext.replace('.', ''),
          sizeBytes: file.size,
        });
      }

      return res.status(400).json({ error: 'InvalidFileType: Unsupported file type' });
    } catch (err: any) {
      console.error('[Media:Upload] Error processing upload:', err);
      return res.status(500).json({
        error: 'InternalServerError: Failed to process media asset',
      });
    }
  }
);

/**
 * DELETE /api/admin/media/:filename
 * Safely removes an uploaded asset from uploadsDir or podcastsDir unless referenced by an episode/revision
 */
mediaRouter.delete('/:filename', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const rawName = String(req.params.filename || '').trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName) || rawName.includes('..')) {
      return res.status(400).json({ error: 'Invalid filename' });
    }

    const isAudio = req.query.kind === 'audio' || /\.(wav|mp3|ogg|m4a|aac)$/i.test(rawName);
    const scope = isAudio ? podcastsDir : uploadsDir;
    const baseDir = path.resolve(scope);
    const targetPath = path.resolve(baseDir, rawName);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid target path' });
    }

    const candidateUrl = isAudio ? `/uploads/podcasts/${rawName}` : `/uploads/${rawName}`;
    const referencedUrls = CommerceDB.getReferencedPodcastMediaUrls();
    if (referencedUrls.has(candidateUrl)) {
      return res.status(409).json({
        error: 'این فایل توسط یک اپیزود منتشرشده یا تاریخچه نسخه‌های پادکست در حال استفاده است و امکان حذف آن وجود ندارد.',
        code: 'MEDIA_IN_USE_BY_PODCAST',
      });
    }

    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Media asset not found' });
    }

    await fs.promises.unlink(targetPath);
    return res.json({ success: true, deleted: rawName });
  } catch (err: any) {
    console.error('[Media:Delete] Error deleting upload:', err);
    return res.status(500).json({ error: 'InternalServerError: Failed to delete media asset' });
  }
});
