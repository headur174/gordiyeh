import fs from "node:fs";
import path from "node:path";

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

export interface UploadsBackupLimits {
  /** Zero disables the explicit entry-count ceiling. */
  maxFiles: number;
  /** Zero disables the explicit per-file byte ceiling. */
  maxFileBytes: number;
  /** Zero disables the explicit total-content byte ceiling. */
  maxTotalBytes: number;
}

export interface BackupDiskPolicy {
  minimumFreeBytes: number;
  minimumFreePercent: number;
}

export interface BackupDiskBudget {
  availableBytes: number;
  totalBytes: number;
  estimatedAdditionalBytes: number;
  reserveBytes: number;
  requiredBytes: number;
}

function readNonNegativeInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number
): number {
  const raw = env[name];
  const value = raw === undefined || raw.trim() === "" ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative safe integer; use 0 to disable this explicit limit.`);
  }
  return value;
}

export function readUploadsBackupLimits(env: NodeJS.ProcessEnv = process.env): UploadsBackupLimits {
  return {
    maxFiles: readNonNegativeInteger(env, "BACKUP_UPLOADS_MAX_FILES", 100_000),
    maxFileBytes: readNonNegativeInteger(env, "BACKUP_UPLOADS_MAX_FILE_BYTES", 0),
    maxTotalBytes: readNonNegativeInteger(env, "BACKUP_UPLOADS_MAX_TOTAL_BYTES", 0),
  };
}

export function readBackupDiskPolicy(env: NodeJS.ProcessEnv = process.env): BackupDiskPolicy {
  const minimumFreeBytes = readNonNegativeInteger(env, "BACKUP_MIN_FREE_BYTES", 512 * MIB);
  const minimumFreePercent = readNonNegativeInteger(env, "BACKUP_MIN_FREE_PERCENT", 10);
  if (minimumFreePercent > 90) {
    throw new Error("BACKUP_MIN_FREE_PERCENT must be between 0 and 90.");
  }
  return { minimumFreeBytes, minimumFreePercent };
}

export function assertUploadsFileWithinLimits(
  relativePath: string,
  fileBytes: number,
  counts: { fileCount: number; totalBytes: number },
  limits: UploadsBackupLimits = readUploadsBackupLimits()
): void {
  if (limits.maxFileBytes > 0 && fileBytes > limits.maxFileBytes) {
    throw new Error(`Uploads file exceeds BACKUP_UPLOADS_MAX_FILE_BYTES: ${relativePath}`);
  }
  counts.fileCount += 1;
  counts.totalBytes += fileBytes;
  if (!Number.isSafeInteger(counts.totalBytes)) {
    throw new Error("Uploads total size exceeds the safe accounting range.");
  }
  if (limits.maxFiles > 0 && counts.fileCount > limits.maxFiles) {
    throw new Error("Uploads directory exceeds BACKUP_UPLOADS_MAX_FILES.");
  }
  if (limits.maxTotalBytes > 0 && counts.totalBytes > limits.maxTotalBytes) {
    throw new Error("Uploads directory exceeds BACKUP_UPLOADS_MAX_TOTAL_BYTES.");
  }
}

/**
 * Conservative upper bound: an archive can be close to the uncompressed
 * source size, and S3 encryption temporarily writes another copy beside it.
 */
export function estimateBackupAdditionalBytes(
  databaseBytes: number,
  mediaBytes: number,
  includeTemporaryOffsiteCopy = false,
  mediaFileCount = 0
): number {
  const baseBytes = databaseBytes + mediaBytes;
  if (![databaseBytes, mediaBytes, baseBytes, mediaFileCount].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    throw new Error("Backup size estimate is outside the safe integer range.");
  }
  const copies = includeTemporaryOffsiteCopy ? 2 : 1;
  const payloadBytes = baseBytes * copies;
  if (!Number.isSafeInteger(payloadBytes)) throw new Error("Backup size estimate is too large.");
  // Include a conservative allowance for each path/metadata record, including empty files.
  const metadataBytes = mediaFileCount * 4 * 1024 * copies;
  if (!Number.isSafeInteger(metadataBytes)) throw new Error("Backup metadata estimate is too large.");
  const overheadBytes = Math.max(16 * MIB, Math.ceil(payloadBytes * 0.02), metadataBytes);
  const result = payloadBytes + overheadBytes;
  if (!Number.isSafeInteger(result)) throw new Error("Backup size estimate is too large.");
  return result;
}

export function hasOffsiteBackupConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const configured = [
    env.BACKUP_S3_ENDPOINT,
    env.BACKUP_S3_BUCKET,
    env.BACKUP_S3_ACCESS_KEY_ID,
    env.BACKUP_S3_SECRET_ACCESS_KEY,
  ].every((value) => Boolean(String(value || "").trim()));
  return configured && /^[a-f0-9]{64}$/i.test(String(env.BACKUP_ENCRYPTION_KEY || ""));
}

export function assertBackupDiskBudget(
  availableBytes: number,
  totalBytes: number,
  estimatedAdditionalBytes: number,
  policy: BackupDiskPolicy = readBackupDiskPolicy()
): BackupDiskBudget {
  if (![availableBytes, totalBytes, estimatedAdditionalBytes].every(
    (value) => Number.isFinite(value) && value >= 0
  ) || totalBytes <= 0) {
    throw new Error("Could not determine a valid backup-destination disk capacity; refusing to write a backup.");
  }
  const reserveBytes = Math.max(
    policy.minimumFreeBytes,
    Math.ceil(totalBytes * policy.minimumFreePercent / 100)
  );
  const requiredBytes = estimatedAdditionalBytes + reserveBytes;
  if (!Number.isSafeInteger(requiredBytes)) throw new Error("Required backup disk budget exceeds the safe integer range.");
  if (availableBytes < requiredBytes) {
    const gib = (bytes: number) => (bytes / GIB).toFixed(2) + " GiB";
    throw new Error(
      `Insufficient free disk space for a safe backup: ${gib(availableBytes)} available; ` +
      `${gib(estimatedAdditionalBytes)} estimated backup output plus ${gib(reserveBytes)} reserved free space required.`
    );
  }
  return { availableBytes, totalBytes, estimatedAdditionalBytes, reserveBytes, requiredBytes };
}

export async function assertBackupDiskCapacity(
  directory: string,
  estimatedAdditionalBytes: number,
  policy: BackupDiskPolicy = readBackupDiskPolicy()
): Promise<BackupDiskBudget> {
  let stats: Awaited<ReturnType<typeof fs.promises.statfs>>;
  try {
    stats = await fs.promises.statfs(directory);
  } catch {
    throw new Error("Unable to inspect the backup destination disk capacity; refusing to write a backup.");
  }
  const availableBytes = Number(stats.bavail) * Number(stats.bsize);
  const totalBytes = Number(stats.blocks) * Number(stats.bsize);
  return assertBackupDiskBudget(availableBytes, totalBytes, estimatedAdditionalBytes, policy);
}

export async function assertFullStoreBackupDiskCapacity(
  databaseBackupPath: string,
  uploadsArchivePath: string,
  databaseBytes: number,
  mediaBytes: number,
  includeTemporaryOffsiteCopy = false,
  mediaFileCount = 0
): Promise<void> {
  const databaseDirectory = path.dirname(path.resolve(databaseBackupPath));
  const uploadsDirectory = path.dirname(path.resolve(uploadsArchivePath));
  await fs.promises.mkdir(databaseDirectory, { recursive: true, mode: 0o700 });
  await fs.promises.mkdir(uploadsDirectory, { recursive: true, mode: 0o700 });

  const databaseDevice = fs.statSync(databaseDirectory).dev;
  const uploadsDevice = fs.statSync(uploadsDirectory).dev;
  if (databaseDevice === uploadsDevice) {
    await assertBackupDiskCapacity(
      databaseDirectory,
      estimateBackupAdditionalBytes(databaseBytes, mediaBytes, includeTemporaryOffsiteCopy, mediaFileCount)
    );
    return;
  }

  const copies = includeTemporaryOffsiteCopy ? 2 : 1;
  await assertBackupDiskCapacity(
    databaseDirectory,
    estimateBackupAdditionalBytes(databaseBytes * copies, 0)
  );
  await assertBackupDiskCapacity(
    uploadsDirectory,
    estimateBackupAdditionalBytes(0, mediaBytes * copies, false, mediaFileCount * copies)
  );
}
