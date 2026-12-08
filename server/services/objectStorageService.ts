import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CommerceDB } from '../db';
import { CryptoVault } from '../cryptoVault';
import { validateWebhookUrlAsync } from '../utils/ssrfGuard';
import type { PodcastObjectStorageConfig } from '../../src/types/podcastStudio';

const S3_SECRETS_KV_KEY = 'podcast_object_storage_secrets_v1';

interface ObjectStorageSecretPayload {
  accessKeyId?: string;
  secretAccessKey?: string;
}

export function getObjectStorageSecrets(): ObjectStorageSecretPayload {
  const envAccess = (process.env.OBJECT_STORAGE_ACCESS_KEY || '').trim();
  const envSecret = (process.env.OBJECT_STORAGE_SECRET_KEY || '').trim();

  let dbSecrets: ObjectStorageSecretPayload = {};
  try {
    const raw = CommerceDB.getKvJson(S3_SECRETS_KV_KEY, null) as { ciphertext?: string } | null;
    if (raw?.ciphertext) {
      dbSecrets = CryptoVault.decryptJson<ObjectStorageSecretPayload>(raw.ciphertext, {});
    }
  } catch {
    dbSecrets = {};
  }

  return {
    accessKeyId: envAccess || dbSecrets.accessKeyId || '',
    secretAccessKey: envSecret || dbSecrets.secretAccessKey || '',
  };
}

export function saveObjectStorageSecrets(patch: ObjectStorageSecretPayload): void {
  const current = getObjectStorageSecrets();
  const next: ObjectStorageSecretPayload = {
    accessKeyId: typeof patch.accessKeyId === 'string' && patch.accessKeyId.trim()
      ? patch.accessKeyId.trim()
      : current.accessKeyId,
    secretAccessKey: typeof patch.secretAccessKey === 'string' && patch.secretAccessKey.trim()
      ? patch.secretAccessKey.trim()
      : current.secretAccessKey,
  };
  const ciphertext = CryptoVault.encryptJson(next);
  CommerceDB.setKvJson(S3_SECRETS_KV_KEY, {
    ciphertext,
    updatedAt: new Date().toISOString(),
  });
}

export function maskSecret(val?: string): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 3)}••••••${s.slice(-3)}`;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Pure-Node AWS Signature Version 4 request signer for S3-compatible object storage
 * (Liara Object Storage, Cloudflare R2, AWS S3, MinIO).
 */
async function signedS3Request(opts: {
  method: 'PUT' | 'HEAD' | 'GET' | 'DELETE';
  config: PodcastObjectStorageConfig;
  objectKey?: string;
  body?: Buffer;
  contentType?: string;
}): Promise<Response> {
  const endpointRaw = String(opts.config.endpoint || '').trim().replace(/\/+$/, '');
  const bucket = String(opts.config.bucket || '').trim();
  const region = String(opts.config.region || 'auto').trim() || 'auto';
  if (!endpointRaw || !bucket) {
    throw new Error('آدرس Endpoint و نام Bucket فضای ابری تنظیم نشده است.');
  }

  const secrets = getObjectStorageSecrets();
  if (!secrets.accessKeyId || !secrets.secretAccessKey) {
    throw new Error('کلیدهای دسترسی (Access Key / Secret Key) فضای ابری ثبت نشده است.');
  }

  const ssrf = await validateWebhookUrlAsync(endpointRaw);
  if (!ssrf.isSafe) {
    throw new Error(`آدرس فضای ابری نامعتبر یا مسدودشده است: ${ssrf.reason}`);
  }

  const parsed = new URL(endpointRaw);
  const keyPath = opts.objectKey ? `/${encodeS3Key(opts.objectKey)}` : '';
  const canonicalUri = `${parsed.pathname.replace(/\/+$/, '')}/${encodeURIComponent(bucket)}${keyPath}`;
  const targetUrl = `${parsed.origin}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payload = opts.body ?? Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);

  const headers: Record<string, string> = {
    host: parsed.host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  };
  if (opts.contentType) {
    headers['content-type'] = opts.contentType;
  }

  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    opts.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secrets.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${secrets.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders: Record<string, string> = {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: authorization,
  };
  if (opts.contentType) {
    fetchHeaders['Content-Type'] = opts.contentType;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(targetUrl, {
      method: opts.method,
      headers: fetchHeaders,
      body: opts.method === 'PUT' ? (payload as any) : undefined,
      redirect: 'error',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function testObjectStorageConnection(
  config: PodcastObjectStorageConfig
): Promise<{ ok: boolean; message: string; statusCode?: number }> {
  if (config.provider === 'LOCAL_DISK') {
    return { ok: true, message: 'ذخیره‌سازی محلی روی دیسک ماندگار (/data/uploads) فعال است.' };
  }
  try {
    const resp = await signedS3Request({
      method: 'HEAD',
      config,
    });
    if (resp.ok) {
      return {
        ok: true,
        statusCode: resp.status,
        message: `اتصال به سطل «${config.bucket}» (${config.provider}) با موفقیت تأیید شد.`,
      };
    }
    return {
      ok: false,
      statusCode: resp.status,
      message: `پاسخ خطا از سرور فضای ابری (کد ${resp.status}). دسترسی Bucket و کلیدها را بررسی کنید.`,
    };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'خطا در تست اتصال به فضای ابری.' };
  }
}

export async function mirrorLocalFileToObjectStorage(
  localFilePath: string,
  objectKey: string,
  contentType: string,
  config: PodcastObjectStorageConfig
): Promise<{ uploaded: boolean; publicUrl?: string; error?: string }> {
  if (config.provider === 'LOCAL_DISK' || !config.mirrorUploads) {
    return { uploaded: false };
  }
  try {
    const resolved = path.resolve(localFilePath);
    const buffer = await fs.promises.readFile(resolved);
    const resp = await signedS3Request({
      method: 'PUT',
      config,
      objectKey,
      body: buffer,
      contentType,
    });
    if (!resp.ok) {
      return { uploaded: false, error: `S3 upload failed with HTTP ${resp.status}` };
    }
    const base = String(config.publicBaseUrl || '').trim().replace(/\/+$/, '');
    const cleanKey = objectKey.replace(/^\/+/, '');
    const publicUrl = base
      ? `${base}/${cleanKey}`
      : `${String(config.endpoint || '').replace(/\/+$/, '')}/${config.bucket}/${cleanKey}`;
    return { uploaded: true, publicUrl };
  } catch (err: any) {
    return { uploaded: false, error: err?.message || 'S3 upload failed' };
  }
}
