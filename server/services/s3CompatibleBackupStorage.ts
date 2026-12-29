import crypto from "node:crypto";
import fs, { createReadStream } from "node:fs";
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

function sanitizeProviderMessage(message: string, secrets: string[]) {
  let safe = message;
  for (const secret of secrets) {
    if (secret) safe = safe.split(secret).join("[REDACTED]");
  }
  return safe.replace(/\s+/g, " ").slice(0, 400);
}

async function hashFile(filePath: string): Promise<string> {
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
  const payloadHash = await hashFile(filePath);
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

  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "PUT",
      headers,
      body: createReadStream(filePath) as any,
      duplex: "half",
    } as RequestInit);
  } catch (error: any) {
    throw new Error(`Offsite backup upload failed: ${sanitizeProviderMessage(String(error?.message || error), [accessKeyId, secretAccessKey])}`);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Offsite backup upload rejected (HTTP ${response.status}): ${sanitizeProviderMessage(body || response.statusText, [accessKeyId, secretAccessKey])}`
    );
  }

  return {
    objectKey: keySegments,
    etag: response.headers.get("etag"),
    versionId: response.headers.get("x-amz-version-id"),
    sizeBytes: stat.size,
  };
}
