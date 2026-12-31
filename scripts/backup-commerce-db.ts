import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createConsistentBackup, getDatabaseConfig, verifyDatabaseIntegrity } from "../server/dbConfig";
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
  const backupPath = path.join(backupDir, backupFile);
  const db = new DatabaseSync(config.dbPath);
  try {
    createConsistentBackup(db, backupPath);
  } finally {
    db.close();
  }

  const integrity = verifyDatabaseIntegrity(backupPath, true);
  if (!integrity.ok) {
    try { fs.unlinkSync(backupPath); } catch {}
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
    integrity: "ok",
    retentionDays,
    storage: "LOCAL_PERSISTENT_DISK",
    offsiteStatus: offsiteSettings.error ? "FAILED" : "NOT_CONFIGURED",
    ...(offsiteSettings.error ? { offsiteError: offsiteSettings.error } : {}),
  };

  if (offsiteSettings.config) {
    const encryptedPath = backupPath + `.${crypto.randomUUID()}.offsite.enc`;
    try {
      const encrypted = await encryptBackupFile(backupPath, encryptedPath, String(process.env.BACKUP_ENCRYPTION_KEY || ""));
      const keyPrefix = new Date().toISOString().slice(0, 7);
      const objectKey = `${keyPrefix}/${backupFile}.enc`;
      const uploaded = await uploadFileToS3CompatibleStorage(offsiteSettings.config, encryptedPath, objectKey);
      manifest.offsiteStatus = "UPLOADED";
      manifest.offsiteKey = uploaded.objectKey;
      manifest.offsiteVersionId = uploaded.versionId;
      manifest.offsiteSha256 = encrypted.sha256;
      manifest.offsiteSizeBytes = encrypted.sizeBytes;
      manifest.encryption = "AES-256-GCM";
      writeSidecarAtomic(backupPath + ".json", manifest);
      await uploadFileToS3CompatibleStorage(offsiteSettings.config, backupPath + ".json", objectKey + ".json");
    } catch (error: any) {
      manifest.offsiteStatus = "FAILED";
      manifest.offsiteError = String(error?.message || error).replace(/\s+/g, " ").slice(0, 400);
    } finally {
      try { if (fs.existsSync(encryptedPath)) fs.unlinkSync(encryptedPath); } catch {}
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
          fs.unlinkSync(fullPath);
          const oldManifest = fullPath + ".json";
          if (fs.existsSync(oldManifest)) fs.unlinkSync(oldManifest);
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
