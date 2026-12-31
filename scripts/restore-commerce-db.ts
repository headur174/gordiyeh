import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDatabaseConfig, restoreDatabaseFromBackup, verifyDatabaseIntegrity } from "../server/dbConfig";
import { downloadFileFromS3CompatibleStorage, hashFileSha256, type S3CompatibleBackupConfig } from "../server/services/s3CompatibleBackupStorage";
import { decryptBackupFile } from "../server/services/backupFileEncryption";
import { restoreUploadsBackupArchive } from "../server/services/uploadsBackup";
import { pathsOverlap, resolveUploadsDir } from "../server/storagePaths";
import { assertBackupDiskCapacity, estimateBackupAdditionalBytes } from "../server/services/backupCapacity";

type RestoreSource = {
  databasePath: string;
  uploadsArchivePath: string;
  sourceType: "LOCAL" | "S3";
  manifest: Record<string, any>;
};

function getS3Config(): S3CompatibleBackupConfig {
  const config = {
    endpoint: String(process.env.BACKUP_S3_ENDPOINT || "").trim(),
    bucket: String(process.env.BACKUP_S3_BUCKET || "").trim(),
    accessKeyId: String(process.env.BACKUP_S3_ACCESS_KEY_ID || "").trim(),
    secretAccessKey: String(process.env.BACKUP_S3_SECRET_ACCESS_KEY || ""),
    region: String(process.env.BACKUP_S3_REGION || "us-east-1").trim(),
    prefix: String(process.env.BACKUP_S3_PREFIX || "gordiyeh/database-backups").trim(),
    serverSideEncryption: true,
  };
  if (!config.endpoint || !config.bucket || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error("Offsite restore requires the S3 endpoint, bucket and credentials in the secure runtime environment.");
  }
  return config;
}

function safeManifestBasename(value: unknown, label: string): string {
  if (typeof value !== "string" || !value || value !== path.basename(value) ||
      value.includes("\\") || value.includes("\0") || value === "." || value === "..") {
    throw new Error("Backup manifest contains an invalid " + label + " filename.");
  }
  return value;
}

async function verifyLocalFile(
  filePath: string,
  expectedSize: unknown,
  expectedHash: unknown,
  label: string
) {
  const stat = await fs.promises.lstat(filePath);
  if (!stat.isFile() || stat.isSymbolicLink() || !Number.isSafeInteger(Number(expectedSize)) ||
      stat.size !== Number(expectedSize) || !/^[a-f0-9]{64}$/.test(String(expectedHash || ""))) {
    throw new Error(label + " file metadata does not match the backup manifest.");
  }
  const actual = await hashFileSha256(filePath);
  if (actual !== expectedHash) throw new Error(label + " SHA-256 does not match the backup manifest.");
}

function validateCompleteManifest(manifest: Record<string, any>) {
  if (
    !manifest || manifest.status !== "SUCCESS" || manifest.integrity !== "ok" ||
    !/^[a-f0-9]{64}$/.test(String(manifest.sha256 || "")) ||
    !/^[a-f0-9]{64}$/.test(String(manifest.uploadsArchiveSha256 || "")) ||
    !Number.isSafeInteger(Number(manifest.sizeBytes)) || Number(manifest.sizeBytes) <= 0 ||
    !Number.isSafeInteger(Number(manifest.uploadsArchiveSizeBytes)) || Number(manifest.uploadsArchiveSizeBytes) <= 0 ||
    !Number.isSafeInteger(Number(manifest.uploadsFileCount)) || Number(manifest.uploadsFileCount) < 0 ||
    !Number.isSafeInteger(Number(manifest.uploadsTotalBytes)) || Number(manifest.uploadsTotalBytes) < 0
  ) {
    throw new Error("Backup manifest is incomplete or failed its integrity metadata checks.");
  }
  safeManifestBasename(manifest.backupFile, "database backup");
  safeManifestBasename(manifest.uploadsBackupFile, "uploads archive");
}

async function resolveBackupSource(sourceArg: string, workDirectory: string): Promise<RestoreSource> {
  if (!sourceArg.startsWith("s3://")) {
    const databasePath = path.resolve(sourceArg);
    const databaseName = path.basename(databasePath);
    const manifestPath = databasePath + ".json";
    const manifestStat = await fs.promises.lstat(manifestPath);
    if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) {
      throw new Error("Local backup manifest is missing or is not a regular file.");
    }
    const manifest = JSON.parse(await fs.promises.readFile(manifestPath, "utf8")) as Record<string, any>;
    validateCompleteManifest(manifest);
    if (manifest.backupFile !== databaseName) {
      throw new Error("Local database backup filename does not match its manifest.");
    }
    const uploadsName = safeManifestBasename(manifest.uploadsBackupFile, "uploads archive");
    const uploadsArchivePath = path.join(path.dirname(databasePath), uploadsName);
    await verifyLocalFile(databasePath, manifest.sizeBytes, manifest.sha256, "Database backup");
    await verifyLocalFile(uploadsArchivePath, manifest.uploadsArchiveSizeBytes, manifest.uploadsArchiveSha256, "Uploads archive");
    return { databasePath, uploadsArchivePath, sourceType: "LOCAL", manifest };
  }

  let parsed: URL;
  try { parsed = new URL(sourceArg); } catch {
    throw new Error("Offsite source must use s3://bucket/exact-database-object-key.enc.");
  }
  if (parsed.protocol !== "s3:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Offsite source must use s3://bucket/exact-object-key without credentials, query or fragment.");
  }
  const bucket = parsed.hostname;
  const objectKey = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (!objectKey || objectKey.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Offsite database object key is invalid.");
  }

  const s3 = getS3Config();
  if (bucket !== s3.bucket) throw new Error("Requested bucket does not match the configured private backup bucket.");
  const databaseEncrypted = path.join(workDirectory, "source-database.enc");
  const uploadsEncrypted = path.join(workDirectory, "source-uploads.enc");
  const manifestPath = path.join(workDirectory, "source-manifest.json");
  const databasePath = path.join(workDirectory, "commerce.db");
  const uploadsArchivePath = path.join(workDirectory, "uploads.archive.gz");

  const downloadedDatabase = await downloadFileFromS3CompatibleStorage(s3, objectKey, databaseEncrypted);
  await downloadFileFromS3CompatibleStorage(s3, objectKey + ".json", manifestPath);
  const manifest = JSON.parse(await fs.promises.readFile(manifestPath, "utf8")) as Record<string, any>;
  validateCompleteManifest(manifest);

  const uploadsObjectKey = String(manifest.uploadsOffsiteKey || "");
  if (
    manifest.offsiteStatus !== "UPLOADED" ||
    manifest.encryption !== "AES-256-GCM" ||
    manifest.offsiteKey !== objectKey ||
    manifest.offsiteSha256 !== downloadedDatabase.sha256 ||
    Number(manifest.offsiteSizeBytes) !== downloadedDatabase.sizeBytes ||
    manifest.backupFile !== path.posix.basename(objectKey).replace(/\.enc$/, "") ||
    !uploadsObjectKey ||
    uploadsObjectKey.split("/").some((part) => !part || part === "." || part === "..") ||
    manifest.uploadsBackupFile !== path.posix.basename(uploadsObjectKey).replace(/\.enc$/, "")
  ) {
    throw new Error("Offsite manifest, database ciphertext or uploads object reference failed validation.");
  }

  const downloadedUploads = await downloadFileFromS3CompatibleStorage(s3, uploadsObjectKey, uploadsEncrypted);
  if (
    manifest.uploadsOffsiteSha256 !== downloadedUploads.sha256 ||
    Number(manifest.uploadsOffsiteSizeBytes) !== downloadedUploads.sizeBytes
  ) {
    throw new Error("Offsite uploads ciphertext SHA-256 or size does not match the manifest.");
  }

  const key = String(process.env.BACKUP_ENCRYPTION_KEY || "");
  await decryptBackupFile(databaseEncrypted, databasePath, key);
  await decryptBackupFile(uploadsEncrypted, uploadsArchivePath, key);
  await verifyLocalFile(databasePath, manifest.sizeBytes, manifest.sha256, "Decrypted database backup");
  await verifyLocalFile(uploadsArchivePath, manifest.uploadsArchiveSizeBytes, manifest.uploadsArchiveSha256, "Decrypted uploads archive");
  return { databasePath, uploadsArchivePath, sourceType: "S3", manifest };
}

async function ensurePathDoesNotExist(target: string) {
  try {
    await fs.promises.lstat(target);
    throw new Error("Staging destination already exists; choose a new, empty directory.");
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Staging restore is disabled in production. Follow a separately approved disaster-recovery procedure.");
  }
  if (process.env.RESTORE_CONFIRM !== "YES") {
    throw new Error("Set RESTORE_CONFIRM=YES after confirming that the destination is a new, disposable staging directory.");
  }

  const backupSource = process.argv[2];
  const destinationArg = process.argv[3];
  if (!backupSource || !destinationArg) {
    throw new Error("Usage: RESTORE_CONFIRM=YES npm run restore:staging -- <database.db|s3://bucket/database-key.enc> <new-staging-directory>");
  }

  const config = getDatabaseConfig();
  const productionUploadsDirectory = resolveUploadsDir();
  const destinationRoot = path.resolve(destinationArg);
  if (pathsOverlap(destinationRoot, config.dbPath) || pathsOverlap(destinationRoot, productionUploadsDirectory)) {
    throw new Error("Staging directory overlaps the configured Commerce database or production UPLOADS_DIR.");
  }
  await ensurePathDoesNotExist(destinationRoot);
  const parent = path.dirname(destinationRoot);
  await fs.promises.mkdir(parent, { recursive: true, mode: 0o700 });
  const workDirectory = await fs.promises.mkdtemp(path.join(parent, "." + path.basename(destinationRoot) + ".restore-"));
  let published = false;

  try {
    const source = await resolveBackupSource(backupSource, workDirectory);
    const expectedDatabaseBytes = Number(source.manifest.sizeBytes);
    const expectedMediaBytes = Number(source.manifest.uploadsTotalBytes);
    const expectedMediaFiles = Number(source.manifest.uploadsFileCount);
    const estimatedRestoreBytes = estimateBackupAdditionalBytes(
      expectedDatabaseBytes * 2,
      expectedMediaBytes,
      false,
      expectedMediaFiles
    );
    await assertBackupDiskCapacity(workDirectory, estimatedRestoreBytes);
    const stagingDatabase = path.join(workDirectory, "commerce.db");
    const stagingUploads = path.join(workDirectory, "uploads");
    const databaseCopy = path.join(workDirectory, "source-for-restore.db");
    await fs.promises.copyFile(source.databasePath, databaseCopy, fs.constants.COPYFILE_EXCL);
    const restoreResult = restoreDatabaseFromBackup(databaseCopy, stagingDatabase);
    if (!restoreResult.ok) throw new Error(restoreResult.error || "Staging database restore failed.");

    const integrity = verifyDatabaseIntegrity(stagingDatabase, true);
    if (!integrity.ok) throw new Error("Restored staging database failed integrity_check: " + integrity.result);
    const restoredDatabase = new DatabaseSync(stagingDatabase);
    try {
      const violations = restoredDatabase.prepare("PRAGMA foreign_key_check").all() as unknown[];
      if (violations.length) throw new Error("Restored staging database has " + violations.length + " foreign-key violations.");
    } finally {
      restoredDatabase.close();
    }

    const uploadsResult = await restoreUploadsBackupArchive(source.uploadsArchivePath, stagingUploads, {
      fileCount: Number(source.manifest.uploadsFileCount),
      totalBytes: Number(source.manifest.uploadsTotalBytes),
    });

    await ensurePathDoesNotExist(destinationRoot);
    await fs.promises.mkdir(destinationRoot, { recursive: false, mode: 0o700 });
    published = true;
    await fs.promises.rename(stagingDatabase, path.join(destinationRoot, "commerce.db"));
    await fs.promises.rename(stagingUploads, path.join(destinationRoot, "uploads"));

    console.log(JSON.stringify({
      ok: true,
      sourceType: source.sourceType,
      stagingRoot: destinationRoot,
      databasePath: path.join(destinationRoot, "commerce.db"),
      uploadsPath: path.join(destinationRoot, "uploads"),
      integrity: integrity.result,
      uploadsFileCount: uploadsResult.fileCount,
      uploadsTotalBytes: uploadsResult.totalBytes,
      productionDatabaseTouched: false,
      productionUploadsTouched: false,
    }));
  } catch (error) {
    if (published) await fs.promises.rm(destinationRoot, { recursive: true, force: true }).catch(() => {});
    throw error;
  } finally {
    await fs.promises.rm(workDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  process.exitCode = 1;
});