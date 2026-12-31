import crypto from "node:crypto";
import fs, { createReadStream, createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";

export interface S3CompatibleBackupConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  prefix?: string;
  serverSideEncryption?: boolean;
}

export interface S3BackupUploadResult {
  objectKey: string;
  etag: string | null;
  versionId: string | null;
  sizeBytes: number;
  sha256: string;
}

function sha256Hex(value: string | Buffer) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hmac(key: crypto.BinaryLike, value: string, encoding?: "hex"): Buffer | string {
  const digest = crypto.createHmac("sha256", key).update(value, "utf8").digest();
  return encoding === "hex" ? digest.toString("hex") : digest;
}

function encodePathSegment(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    "%" + char.charCodeAt(0).toString(16).toUpperCase()
  );
}

async function waitForUploadStreamClose(stream: ReturnType<typeof createReadStream>): Promise<void> {
  if (!stream.closed) {
    await new Promise<void>((resolve) => stream.once("close", resolve));
  }
}

/**
 * A rejected HTTP response or a fast mock may stop consuming the request body
 * before Node has opened/read the file. Explicitly destroy and await close
 * before callers remove temporary encrypted backup files.
 */
async function disposeUploadStream(stream: ReturnType<typeof createReadStream>): Promise<void> {
  if (!stream.destroyed) stream.destroy();
  await waitForUploadStreamClose(stream);
}

function sanitizeProviderMessage(message: string, secrets: string[]) {
  let safe = message;
  for (const secret of secrets) {
    if (secret) safe = safe.split(secret).join("[REDACTED]");
  }
  return safe.replace(/\s+/g, " ").slice(0, 400);
}

export async function hashFileSha256(filePath: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

export async function uploadFileToS3CompatibleStorage(
  config: S3CompatibleBackupConfig,
  filePath: string,
  objectKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<S3BackupUploadResult> {
  const endpointText = String(config.endpoint || "").trim();
  const bucket = String(config.bucket || "").trim();
  const accessKeyId = String(config.accessKeyId || "").trim();
  const secretAccessKey = String(config.secretAccessKey || "");
  const region = String(config.region || "us-east-1").trim();
  const prefix = String(config.prefix || "").trim().replace(/^\/+|\/+$/g, "");
  const normalizedKey = String(objectKey || "").replace(/^\/+/, "");

  if (!endpointText || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Offsite backup configuration is incomplete.");
  }
  if (config.serverSideEncryption !== true) {
    throw new Error("S3 server-side encryption must be enabled before uploading database backups.");
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) || bucket.includes("..")) {
    throw new Error("S3 bucket name is invalid.");
  }
  if (!/^[a-z0-9-]{1,64}$/.test(region)) throw new Error("S3 region is invalid.");
  if (!normalizedKey || normalizedKey.includes("\0") || normalizedKey.split("/").some(part => part === "..")) {
    throw new Error("S3 object key is invalid.");
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error("Offsite backup source file does not exist.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(endpointText);
  } catch {
    throw new Error("S3 endpoint URL is invalid.");
  }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("S3 endpoint must be a public HTTPS base URL without embedded credentials, query, or fragment.");
  }
  if (endpoint.pathname !== "/" && endpoint.pathname !== "") {
    throw new Error("S3 endpoint must not contain a path prefix; configure the endpoint host only.");
  }

  const stat = fs.statSync(filePath);
  const payloadHash = await hashFileSha256(filePath);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const host = endpoint.host;
  const keySegments = (prefix ? prefix + "/" : "") + normalizedKey;
  const canonicalUri = "/" + bucket + "/" + keySegments.split("/").map(encodePathSegment).join("/");
  const url = new URL(endpoint.origin);
  url.pathname = canonicalUri;

  const encryptionHeader = config.serverSideEncryption ? "x-amz-server-side-encryption" : "";
  const canonicalHeaders = [
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
    ...(encryptionHeader ? [`${encryptionHeader}:AES256`] : []),
  ].join("\n") + "\n";
  const signedHeaders = [
    "host",
    "x-amz-content-sha256",
    "x-amz-date",
    ...(encryptionHeader ? [encryptionHeader] : []),
  ].join(";");
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const dateKey = hmac("AWS4" + secretAccessKey, dateStamp) as Buffer;
  const regionKey = hmac(dateKey, region) as Buffer;
  const serviceKey = hmac(regionKey, "s3") as Buffer;
  const signingKey = hmac(serviceKey, "aws4_request") as Buffer;
  const signature = hmac(signingKey, stringToSign, "hex") as string;
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    "Content-Length": String(stat.size),
    "Content-Type": "application/octet-stream",
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (encryptionHeader) headers[encryptionHeader] = "AES256";

  const uploadStream = createReadStream(filePath);
  // Attach immediately: if a caller tears down a temporary file during a failed
  // request, the stream must not emit a process-level unhandled error.
  uploadStream.on("error", () => {});
  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "PUT",
      headers,
      body: uploadStream as any,
      duplex: "half",
    } as RequestInit);
  } catch (error: any) {
    await disposeUploadStream(uploadStream);
    throw new Error(`Offsite backup upload failed: ${sanitizeProviderMessage(String(error?.message || error), [accessKeyId, secretAccessKey])}`);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    await disposeUploadStream(uploadStream);
    throw new Error(
      `Offsite backup upload rejected (HTTP ${response.status}): ${sanitizeProviderMessage(body || response.statusText, [accessKeyId, secretAccessKey])}`
    );
  }

  // fetch resolves only after it has accepted the request; require Node's file
  // stream to reach close before the caller can safely remove the source file.
  await waitForUploadStreamClose(uploadStream);
  if (!uploadStream.readableEnded) {
    throw new Error("Offsite backup upload request body did not finish streaming.");
  }

  return {
    objectKey: keySegments,
    etag: response.headers.get("etag"),
    versionId: response.headers.get("x-amz-version-id"),
    sizeBytes: stat.size,
    sha256: payloadHash,
  };
}


export interface S3BackupDownloadResult {
  objectKey: string;
  sizeBytes: number;
  sha256: string;
}

/**
 * Downloads an object using the exact key stored in the backup manifest.
 * The destination is created atomically and is never overwritten.
 */
export async function downloadFileFromS3CompatibleStorage(
  config: S3CompatibleBackupConfig,
  objectKey: string,
  destinationPath: string,
  fetchImpl: typeof fetch = fetch
): Promise<S3BackupDownloadResult> {
  const endpointText = String(config.endpoint || "").trim();
  const bucket = String(config.bucket || "").trim();
  const accessKeyId = String(config.accessKeyId || "").trim();
  const secretAccessKey = String(config.secretAccessKey || "");
  const region = String(config.region || "us-east-1").trim();
  const key = String(objectKey || "").replace(/^\/+/, "");

  if (!endpointText || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Offsite backup configuration is incomplete.");
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) || bucket.includes("..")) {
    throw new Error("S3 bucket name is invalid.");
  }
  if (!/^[a-z0-9-]{1,64}$/.test(region)) throw new Error("S3 region is invalid.");
  if (!key || key.includes("\0") || key.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("S3 object key is invalid.");
  }
  if (!destinationPath || destinationPath.includes("\0")) throw new Error("Download destination path is invalid.");
  const destination = path.resolve(destinationPath);
  if (fs.existsSync(destination) || fs.existsSync(destination + "-wal") || fs.existsSync(destination + "-shm")) {
    throw new Error("Download destination or SQLite sidecar already exists; refusing to overwrite it.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(endpointText);
  } catch {
    throw new Error("S3 endpoint URL is invalid.");
  }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("S3 endpoint must be a public HTTPS base URL without embedded credentials, query, or fragment.");
  }
  if (endpoint.pathname !== "/" && endpoint.pathname !== "") {
    throw new Error("S3 endpoint must not contain a path prefix; configure the endpoint host only.");
  }

  const host = endpoint.host;
  const canonicalUri = "/" + bucket + "/" + key.split("/").map(encodePathSegment).join("/");
  const url = new URL(endpoint.origin);
  url.pathname = canonicalUri;
  const emptyPayloadHash = sha256Hex("");
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const canonicalHeaders = [
    `host:${host}`,
    `x-amz-content-sha256:${emptyPayloadHash}`,
    `x-amz-date:${amzDate}`,
  ].join("\n") + "\n";
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "GET",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    emptyPayloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const dateKey = hmac("AWS4" + secretAccessKey, dateStamp) as Buffer;
  const regionKey = hmac(dateKey, region) as Buffer;
  const serviceKey = hmac(regionKey, "s3") as Buffer;
  const signingKey = hmac(serviceKey, "aws4_request") as Buffer;
  const signature = hmac(signingKey, stringToSign, "hex") as string;
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: {
        Authorization: authorization,
        "x-amz-content-sha256": emptyPayloadHash,
        "x-amz-date": amzDate,
      },
    });
  } catch (error: any) {
    throw new Error(`Offsite backup download failed: ${sanitizeProviderMessage(String(error?.message || error), [accessKeyId, secretAccessKey])}`);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Offsite backup download rejected (HTTP ${response.status}): ${sanitizeProviderMessage(body || response.statusText, [accessKeyId, secretAccessKey])}`
    );
  }
  if (!response.body) throw new Error("Offsite backup download returned an empty response body.");

  const directory = path.dirname(destination);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${path.basename(destination)}.${crypto.randomUUID()}.download.tmp`);
  try {
    await pipeline(
      Readable.fromWeb(response.body as any),
      createWriteStream(temporary, { flags: "wx", mode: 0o600 })
    );
    const stat = fs.statSync(temporary);
    const contentLength = response.headers.get("content-length");
    if (contentLength && Number(contentLength) !== stat.size) {
      throw new Error("Offsite backup download size does not match Content-Length.");
    }
    const sha256 = await hashFileSha256(temporary);
    fs.linkSync(temporary, destination);
    fs.unlinkSync(temporary);
    return { objectKey: key, sizeBytes: stat.size, sha256 };
  } catch (error) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    throw error;
  }
}
