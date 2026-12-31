import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDatabaseConfig, verifyDatabaseIntegrity } from "../server/dbConfig";
import { createFullStoreBackup } from "../server/services/uploadsBackup";
import { resolveUploadsDir } from "../server/storagePaths";
import { hashFileSha256, uploadFileToS3CompatibleStorage, type S3CompatibleBackupConfig } from "../server/services/s3CompatibleBackupStorage";
import { encryptBackupFile } from "../server/services/backupFileEncryption";

function requiredInteger(value: string | undefined, fallback: number, min: number, max: number, name: string) {
  const number = value === undefined || value === "" ? fallback : Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return number;
}

function readOffsiteConfig(): { config: S3CompatibleBackupConfig | null; error?: string } {
  const endpoint = String(process.env.BACKUP_S3_ENDPOINT || "").trim();
  const bucket = String(process.env.BACKUP_S3_BUCKET || "").trim();
  const accessKeyId = String(process.env.BACKUP_S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = String(process.env.BACKUP_S3_SECRET_ACCESS_KEY || "");
  const configured = [endpoint, bucket, accessKeyId, secretAccessKey].filter(Boolean).length;
  if (configured === 0) return { config: null };
  if (configured !== 4) {
    return { config: null, error: "Offsite S3 settings are partially configured; endpoint, bucket, access key and secret key are all required." };
  }
  if (!/^[a-f0-9]{64}$/i.test(String(process.env.BACKUP_ENCRYPTION_KEY || ""))) {
    return { config: null, error: "BACKUP_ENCRYPTION_KEY must be configured as a 64-character hex key before offsite backup is enabled." };
  }
  if (process.env.BACKUP_S3_SERVER_SIDE_ENCRYPTION === "false") {
    return { config: null, error: "S3 server-side encryption cannot be disabled for database backups." };
  }
  return {
    config: {
      endpoint,
      bucket,
      accessKeyId,
      secretAccessKey,
      region: String(process.env.BACKUP_S3_REGION || "us-east-1").trim(),
      prefix: String(process.env.BACKUP_S3_PREFIX || "gordiyeh/database-backups").trim(),
      serverSideEncryption: true,
    },
  };
}

function writeSidecarAtomic(targetPath: string, value: Record<string, unknown>) {
  const temporary = `${targetPath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  try {
    fs.renameSync(temporary, targetPath);
  } catch (error) {
    try { fs.unlinkSync(temporary); } catch {}
    throw error;
  }
}

async function main() {
  const config = getDatabaseConfig();
  if (config.isTest) throw new Error("Local backup command cannot run against a test DB.");
  if (!fs.existsSync(config.dbPath)) throw new Error("Configured commerce database does not exist.");

  const retentionDays = requiredInteger(process.env.BACKUP_RETENTION_DAYS, 14, 1, 365, "BACKUP_RETENTION_DAYS");
  const backupDir = path.resolve(process.env.BACKUP_LOCAL_DIR || path.join(config.dataDir, "backups"));
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(backupDir, 0o700);

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const backupFile = `commerce-${stamp}-${suffix}.db`;
  const uploadsBackupFile = backupFile.endsWith(".db") ? backupFile.slice(0, -3) + ".uploads.gz" : backupFile + ".uploads.gz";
  const backupPath = path.join(backupDir, backupFile);
  const uploadsArchivePath = path.join(backupDir, uploadsBackupFile);
  const db = new DatabaseSync(config.dbPath);
  let uploadsSnapshot: Awaited<ReturnType<typeof createFullStoreBackup>>;
  try {
    uploadsSnapshot = await createFullStoreBackup(db, resolveUploadsDir(), backupPath, uploadsArchivePath);
  } finally {
    db.close();
  }

  const integrity = verifyDatabaseIntegrity(backupPath, true);
  if (!integrity.ok) {
    try { fs.unlinkSync(backupPath); } catch {}
    try { fs.unlinkSync(uploadsArchivePath); } catch {}
    throw new Error(`Created backup failed integrity_check: ${integrity.result}`);
  }
  const stat = fs.statSync(backupPath);
  const sha256 = await hashFileSha256(backupPath);
  const offsiteSettings = readOffsiteConfig();
  const manifest: Record<string, unknown> = {
    status: "SUCCESS",
    backupFile,
    createdAt: new Date().toISOString(),
    sizeBytes: stat.size,
    sha256,
    uploadsBackupFile,
    uploadsArchiveSizeBytes: uploadsSnapshot.archiveSizeBytes,
    uploadsArchiveSha256: uploadsSnapshot.archiveSha256,
    uploadsFileCount: uploadsSnapshot.fileCount,
    uploadsTotalBytes: uploadsSnapshot.totalBytes,
    integrity: "ok",
    retentionDays,
    storage: "LOCAL_PERSISTENT_DISK",
    offsiteStatus: offsiteSettings.error ? "FAILED" : "NOT_CONFIGURED",
    ...(offsiteSettings.error ? { offsiteError: offsiteSettings.error } : {}),
  };

  if (offsiteSettings.config) {
    const encryptedDbPath = backupPath + "." + crypto.randomUUID() + ".offsite.enc";
    const encryptedUploadsPath = uploadsArchivePath + "." + crypto.randomUUID() + ".offsite.enc";
    try {
      const encryptedDb = await encryptBackupFile(backupPath, encryptedDbPath, String(process.env.BACKUP_ENCRYPTION_KEY || ""));
      const encryptedUploads = await encryptBackupFile(uploadsArchivePath, encryptedUploadsPath, String(process.env.BACKUP_ENCRYPTION_KEY || ""));
      const keyPrefix = new Date().toISOString().slice(0, 7);
      const objectKey = keyPrefix + "/" + backupFile + ".enc";
      const uploadsObjectKey = keyPrefix + "/" + uploadsBackupFile + ".enc";
      const uploadedDb = await uploadFileToS3CompatibleStorage(offsiteSettings.config, encryptedDbPath, objectKey);
      const uploadedUploads = await uploadFileToS3CompatibleStorage(offsiteSettings.config, encryptedUploadsPath, uploadsObjectKey);
      manifest.offsiteKey = uploadedDb.objectKey;
      manifest.offsiteVersionId = uploadedDb.versionId;
      manifest.offsiteSha256 = encryptedDb.sha256;
      manifest.offsiteSizeBytes = encryptedDb.sizeBytes;
      manifest.uploadsOffsiteKey = uploadedUploads.objectKey;
      manifest.uploadsOffsiteSha256 = encryptedUploads.sha256;
      manifest.uploadsOffsiteSizeBytes = encryptedUploads.sizeBytes;
      manifest.encryption = "AES-256-GCM";
      manifest.offsiteStatus = "UPLOADED";
      writeSidecarAtomic(backupPath + ".json", manifest);
      await uploadFileToS3CompatibleStorage(offsiteSettings.config, backupPath + ".json", objectKey + ".json");
    } catch (error: any) {
      manifest.offsiteStatus = "FAILED";
      manifest.offsiteError = String(error?.message || error).replace(/\\s+/g, " ").slice(0, 400);
    } finally {
      for (const encryptedPath of [encryptedDbPath, encryptedUploadsPath]) {
        try { if (fs.existsSync(encryptedPath)) fs.unlinkSync(encryptedPath); } catch {}
      }
    }
  }

  writeSidecarAtomic(backupPath + ".json", manifest);

  // Retention runs only after a verified local snapshot exists and offsite upload
  // has not failed. A failed offsite attempt must not delete older recovery points.
  if (manifest.offsiteStatus !== "FAILED") {
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    for (const entry of fs.readdirSync(backupDir, { withFileTypes: true })) {
      if (!entry.isFile() || !/^commerce-\d{8}T\d{6}Z(?:-[a-f0-9]{8})?\.db$/.test(entry.name)) continue;
      const fullPath = path.join(backupDir, entry.name);
      if (fullPath === backupPath) continue;
      try {
        if (fs.statSync(fullPath).mtimeMs < cutoff) {
          const oldManifest = fullPath + ".json";
          if (!fs.existsSync(oldManifest)) continue;
          const metadata = JSON.parse(fs.readFileSync(oldManifest, "utf8"));
          const oldUploads = path.resolve(backupDir, String(metadata.uploadsBackupFile || ""));
          if (!metadata.uploadsBackupFile || path.dirname(oldUploads) !== backupDir ||
              path.basename(metadata.uploadsBackupFile) !== metadata.uploadsBackupFile ||
              !fs.existsSync(oldUploads)) continue;
          fs.unlinkSync(fullPath);
          fs.unlinkSync(oldUploads);
          fs.unlinkSync(oldManifest);
        }
      } catch {
        // A file that cannot be inspected/deleted is retained for manual review.
      }
    }
  }

  console.log(JSON.stringify({
    ok: true,
    databasePath: config.dbPath,
    backupPath,
    manifestPath: backupPath + ".json",
    sizeBytes: stat.size,
    sha256,
    integrity: integrity.result,
    retentionDays,
    offsiteBackup: manifest.offsiteStatus,
    ...(manifest.offsiteError ? { offsiteError: manifest.offsiteError } : {}),
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  process.exitCode = 1;
});
