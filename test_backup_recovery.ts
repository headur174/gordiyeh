import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  createConsistentBackup,
  restoreDatabaseFromBackup,
  verifyDatabaseIntegrity,
} from "./server/dbConfig";
import { DatabaseBackupScheduler } from "./server/services/databaseBackupScheduler";
import { createHash } from "node:crypto";
import { downloadFileFromS3CompatibleStorage, hashFileSha256, uploadFileToS3CompatibleStorage } from "./server/services/s3CompatibleBackupStorage";
import { decryptBackupFile, encryptBackupFile } from "./server/services/backupFileEncryption";
import { createFullStoreBackup, createUploadsBackupArchive, restoreUploadsBackupArchive } from "./server/services/uploadsBackup";
import {
  assertBackupDiskBudget,
  assertUploadsFileWithinLimits,
  estimateBackupAdditionalBytes,
  readUploadsBackupLimits,
} from "./server/services/backupCapacity";

// Pure policy tests: disk reserve scales with the disk, and explicit media caps are configurable.
const diskPolicy = { minimumFreeBytes: 128 * 1024 * 1024, minimumFreePercent: 10 };
const acceptedDiskBudget = assertBackupDiskBudget(4 * 1024 ** 3, 20 * 1024 ** 3, 1024 ** 3, diskPolicy);
assert.equal(acceptedDiskBudget.reserveBytes, 2 * 1024 ** 3);
assert.ok(
  estimateBackupAdditionalBytes(0, 0, false, 100_000) >= 100_000 * 4 * 1024,
  "Disk estimate must include metadata overhead for many small/empty files."
);
assert.throws(
  () => assertBackupDiskBudget(2.5 * 1024 ** 3, 20 * 1024 ** 3, 1024 ** 3, diskPolicy),
  /Insufficient free disk space/
);
const configuredLimits = readUploadsBackupLimits({
  ...process.env,
  BACKUP_UPLOADS_MAX_FILES: "2",
  BACKUP_UPLOADS_MAX_FILE_BYTES: "128",
  BACKUP_UPLOADS_MAX_TOTAL_BYTES: "256",
});
const configuredCounts = { fileCount: 0, totalBytes: 0 };
assertUploadsFileWithinLimits("one.bin", 128, configuredCounts, configuredLimits);
assert.throws(
  () => assertUploadsFileWithinLimits("two.bin", 129, configuredCounts, configuredLimits),
  /BACKUP_UPLOADS_MAX_FILE_BYTES/
);
const totalOnlyCounts = { fileCount: 0, totalBytes: 0 };
const totalOnlyLimits = { maxFiles: 0, maxFileBytes: 0, maxTotalBytes: 128 };
assertUploadsFileWithinLimits("one.bin", 128, totalOnlyCounts, totalOnlyLimits);
assert.throws(
  () => assertUploadsFileWithinLimits("two.bin", 1, totalOnlyCounts, totalOnlyLimits),
  /BACKUP_UPLOADS_MAX_TOTAL_BYTES/
);
assert.throws(
  () => readUploadsBackupLimits({ ...process.env, BACKUP_UPLOADS_MAX_TOTAL_BYTES: "-1" }),
  /BACKUP_UPLOADS_MAX_TOTAL_BYTES/
);

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "gordiyeh-backup-recovery-"));
const sourcePath = path.join(testDir, "commerce-source.db");
const backupPath = path.join(testDir, "backups", "commerce-test.db");
const restorePath = path.join(testDir, "restore", "commerce-restored.db");

let source: DatabaseSync | null = null;
try {
  source = new DatabaseSync(sourcePath);
  source.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      amount INTEGER NOT NULL
    );
    CREATE TABLE shipments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      tracking_code TEXT
    );
    CREATE TABLE shipment_events (
      id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL REFERENCES shipments(id),
      status TEXT NOT NULL
    );
    CREATE TABLE wallet_transactions (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      amount INTEGER NOT NULL
    );
  `);
  source.exec("BEGIN IMMEDIATE;");
  try {
    source.prepare("INSERT INTO orders (id, order_number, amount) VALUES (?, ?, ?)").run("ord-1", "ORD-1", 250_000);
    source.prepare("INSERT INTO shipments (id, order_id, tracking_code) VALUES (?, ?, ?)").run("ship-1", "ord-1", "TRACK-1");
    source.prepare("INSERT INTO shipment_events (id, shipment_id, status) VALUES (?, ?, ?)").run("event-1", "ship-1", "IN_TRANSIT");
    source.prepare("INSERT INTO wallet_transactions (id, order_id, amount) VALUES (?, ?, ?)").run("wallet-1", "ord-1", 100_000);
    source.exec("COMMIT;");
  } catch (error) {
    source.exec("ROLLBACK;");
    throw error;
  }

  // The committed WAL contents must be included in the standalone backup.
  createConsistentBackup(source, backupPath);
  assert.equal(fs.existsSync(backupPath), true);
  assert.equal(verifyDatabaseIntegrity(backupPath, true).ok, true);
  const permissions = fs.statSync(backupPath).mode & 0o777;
  assert.equal(permissions & 0o077, 0, "Backup file must not be world/group readable.");

  const backedUp = new DatabaseSync(backupPath);
  assert.equal((backedUp.prepare("SELECT COUNT(*) AS count FROM orders").get() as any).count, 1);
  assert.equal((backedUp.prepare("SELECT COUNT(*) AS count FROM shipment_events").get() as any).count, 1);
  assert.equal((backedUp.prepare("SELECT COUNT(*) AS count FROM wallet_transactions").get() as any).count, 1);
  assert.equal((backedUp.prepare("PRAGMA foreign_key_check").all() as any[]).length, 0);
  backedUp.close();

  // Restore is a new, verified staging file; it never replaces the source DB.
  const restored = restoreDatabaseFromBackup(backupPath, restorePath);
  assert.equal(restored.ok, true);
  assert.equal(verifyDatabaseIntegrity(restorePath, true).ok, true);
  const restoredDb = new DatabaseSync(restorePath);
  assert.equal((restoredDb.prepare("SELECT amount FROM orders WHERE id = 'ord-1'").get() as any).amount, 250_000);
  assert.equal((restoredDb.prepare("SELECT tracking_code FROM shipments WHERE id = 'ship-1'").get() as any).tracking_code, "TRACK-1");
  assert.equal((restoredDb.prepare("SELECT status FROM shipment_events WHERE id = 'event-1'").get() as any).status, "IN_TRANSIT");
  assert.equal((restoredDb.prepare("SELECT amount FROM wallet_transactions WHERE id = 'wallet-1'").get() as any).amount, 100_000);
  assert.equal((restoredDb.prepare("PRAGMA foreign_key_check").all() as any[]).length, 0);
  restoredDb.close();

  // Existing backup target must never be deleted or replaced on a failed/new backup.
  const protectedTarget = path.join(testDir, "protected-backup.db");
  fs.writeFileSync(protectedTarget, "keep-previous-recovery-point", { mode: 0o600 });
  assert.throws(() => createConsistentBackup(source, protectedTarget), /already exists/);
  assert.equal(fs.readFileSync(protectedTarget, "utf8"), "keep-previous-recovery-point");

  // Restore must never overwrite an existing DB or remove its live WAL/SHM sidecars.
  const protectedDestination = path.join(testDir, "protected-destination.db");
  fs.writeFileSync(protectedDestination, "live-database-placeholder", { mode: 0o600 });
  const blockedRestore = restoreDatabaseFromBackup(backupPath, protectedDestination);
  assert.equal(blockedRestore.ok, false);
  assert.equal(fs.readFileSync(protectedDestination, "utf8"), "live-database-placeholder");

  const walDestination = path.join(testDir, "wal-protected.db");
  fs.writeFileSync(walDestination + "-wal", "active-wal-marker", { mode: 0o600 });
  const walBlocked = restoreDatabaseFromBackup(backupPath, walDestination);
  assert.equal(walBlocked.ok, false);
  assert.equal(fs.readFileSync(walDestination + "-wal", "utf8"), "active-wal-marker");

  // Corrupt backups are rejected before creating any restore destination.
  const corruptBackup = path.join(testDir, "corrupt.db");
  fs.writeFileSync(corruptBackup, "not a SQLite database", { mode: 0o600 });
  const corruptRestore = restoreDatabaseFromBackup(corruptBackup, path.join(testDir, "corrupt-restore.db"));
  assert.equal(corruptRestore.ok, false);
  assert.equal(fs.existsSync(path.join(testDir, "corrupt-restore.db")), false);

  // AES-256-GCM offsite encryption is authenticated and rejects altered ciphertext.
  const backupEncryptionKey = Buffer.alloc(32, 7).toString("hex");
  const encryptedBackupPath = path.join(testDir, "encrypted", "commerce-test.db.enc");
  const decryptedBackupPath = path.join(testDir, "decrypted", "commerce-test.db");
  const encryptedInfo = await encryptBackupFile(backupPath, encryptedBackupPath, backupEncryptionKey);
  assert.equal(fs.statSync(encryptedBackupPath).size, encryptedInfo.sizeBytes);
  assert.equal(encryptedInfo.sha256, crypto.createHash("sha256").update(fs.readFileSync(encryptedBackupPath)).digest("hex"));
  await decryptBackupFile(encryptedBackupPath, decryptedBackupPath, backupEncryptionKey);
  assert.equal(fs.readFileSync(decryptedBackupPath).equals(fs.readFileSync(backupPath)), true);
  await assert.rejects(
    () => decryptBackupFile(encryptedBackupPath, path.join(testDir, "wrong-key", "commerce.db"), Buffer.alloc(32, 8).toString("hex")),
    /authentication failed/
  );
  const tamperedPath = path.join(testDir, "tampered.db.enc");
  const tamperedBytes = fs.readFileSync(encryptedBackupPath);
  tamperedBytes[tamperedBytes.length - 1] ^= 0x01;
  fs.writeFileSync(tamperedPath, tamperedBytes, { mode: 0o600 });
  await assert.rejects(
    () => decryptBackupFile(tamperedPath, path.join(testDir, "tampered-output", "commerce.db"), backupEncryptionKey),
    /authentication failed/
  );

  // UPLOADS_DIR is a first-class, content-verified part of the same recovery point.
  const mediaSourceDir = path.join(testDir, "uploads-source");
  const mediaImagePath = path.join(mediaSourceDir, "images", "product-1.webp");
  const mediaPodcastPath = path.join(mediaSourceDir, "podcasts", "episode-1.mp3");
  const mediaUnicodePath = path.join(mediaSourceDir, "user-content", "تصویر-۱.png");
  await fs.promises.mkdir(path.dirname(mediaImagePath), { recursive: true });
  await fs.promises.mkdir(path.dirname(mediaPodcastPath), { recursive: true });
  await fs.promises.mkdir(path.dirname(mediaUnicodePath), { recursive: true });
  const mediaImageBytes = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x01, 0x02, 0x03]);
  const mediaPodcastBytes = Buffer.from("podcast audio fixture bytes");
  const mediaUnicodeBytes = Buffer.from("unicode upload fixture bytes");
  await fs.promises.writeFile(mediaImagePath, mediaImageBytes);
  await fs.promises.writeFile(mediaPodcastPath, mediaPodcastBytes);
  await fs.promises.writeFile(mediaUnicodePath, mediaUnicodeBytes);

  // Configured count limits are enforced before an archive is opened.
  const previousMaxFiles = process.env.BACKUP_UPLOADS_MAX_FILES;
  process.env.BACKUP_UPLOADS_MAX_FILES = "2";
  const limitedArchivePath = path.join(testDir, "uploads-limit-rejected.gz");
  await assert.rejects(
    () => createUploadsBackupArchive(mediaSourceDir, limitedArchivePath),
    /BACKUP_UPLOADS_MAX_FILES/
  );
  assert.equal(fs.existsSync(limitedArchivePath), false);
  if (previousMaxFiles === undefined) delete process.env.BACKUP_UPLOADS_MAX_FILES;
  else process.env.BACKUP_UPLOADS_MAX_FILES = previousMaxFiles;

  // Disk preflight must fail closed before creating even the database half of a paired recovery point.
  const previousMinimumFree = process.env.BACKUP_MIN_FREE_BYTES;
  process.env.BACKUP_MIN_FREE_BYTES = "4000000000000000";
  const diskBlockedDatabase = path.join(testDir, "disk-blocked-commerce.db");
  await assert.rejects(
    () => createFullStoreBackup(source!, mediaSourceDir, diskBlockedDatabase, path.join(testDir, "disk-blocked-uploads.gz")),
    /Insufficient free disk space/
  );
  assert.equal(fs.existsSync(diskBlockedDatabase), false);
  if (previousMinimumFree === undefined) delete process.env.BACKUP_MIN_FREE_BYTES;
  else process.env.BACKUP_MIN_FREE_BYTES = previousMinimumFree;
  const mediaArchivePath = path.join(testDir, "uploads-source.archive.gz");
  const mediaSnapshot = await createUploadsBackupArchive(mediaSourceDir, mediaArchivePath);
  const protectedArchivePath = path.join(testDir, "protected-uploads.archive.gz");
  await fs.promises.writeFile(protectedArchivePath, "keep-previous-uploads-recovery");
  await assert.rejects(
    () => createUploadsBackupArchive(mediaSourceDir, protectedArchivePath),
    /already exists/
  );
  assert.equal(await fs.promises.readFile(protectedArchivePath, "utf8"), "keep-previous-uploads-recovery");
  assert.equal(mediaSnapshot.fileCount, 3);
  assert.equal(mediaSnapshot.totalBytes, mediaImageBytes.length + mediaPodcastBytes.length + mediaUnicodeBytes.length);
  assert.match(mediaSnapshot.archiveSha256, /^[a-f0-9]{64}$/);
  assert.equal(fs.statSync(mediaArchivePath).mode & 0o077, 0);

  const mediaRestoreDir = path.join(testDir, "uploads-restored");
  const mediaRestored = await restoreUploadsBackupArchive(mediaArchivePath, mediaRestoreDir, {
    fileCount: mediaSnapshot.fileCount,
    totalBytes: mediaSnapshot.totalBytes,
  });
  assert.equal(mediaRestored.fileCount, 3);
  assert.equal((await fs.promises.readFile(path.join(mediaRestoreDir, "images", "product-1.webp"))).equals(mediaImageBytes), true);
  assert.equal((await fs.promises.readFile(path.join(mediaRestoreDir, "podcasts", "episode-1.mp3"))).equals(mediaPodcastBytes), true);
  assert.equal((await fs.promises.readFile(path.join(mediaRestoreDir, "user-content", "تصویر-۱.png"))).equals(mediaUnicodeBytes), true);

  // Existing uploads restore destinations are never merged into or overwritten.
  const protectedMediaRestore = path.join(testDir, "uploads-restore-protected");
  await fs.promises.mkdir(protectedMediaRestore, { recursive: true });
  await fs.promises.writeFile(path.join(protectedMediaRestore, "keep.txt"), "keep-existing");
  await assert.rejects(
    () => restoreUploadsBackupArchive(mediaArchivePath, protectedMediaRestore),
    /already exists|EEXIST/
  );
  assert.equal(await fs.promises.readFile(path.join(protectedMediaRestore, "keep.txt"), "utf8"), "keep-existing");

  // Symlinks are refused, even if they point at a readable file outside UPLOADS_DIR.
  const symlinkUploadsDir = path.join(testDir, "uploads-with-symlink");
  await fs.promises.mkdir(symlinkUploadsDir, { recursive: true });
  const symlinkTarget = path.join(testDir, "outside-upload.txt");
  await fs.promises.writeFile(symlinkTarget, "must-not-be-followed");
  await fs.promises.symlink(symlinkTarget, path.join(symlinkUploadsDir, "outside-link"));
  await assert.rejects(
    () => createUploadsBackupArchive(symlinkUploadsDir, path.join(testDir, "symlink-archive.gz")),
    /symbolic links/
  );
  const failedPairedDatabase = path.join(testDir, "failed-paired-commerce.db");
  const failedPairedArchive = path.join(testDir, "failed-paired-uploads.gz");
  await assert.rejects(
    () => createFullStoreBackup(source, symlinkUploadsDir, failedPairedDatabase, failedPairedArchive),
    /symbolic links/
  );
  assert.equal(fs.existsSync(failedPairedDatabase), false, "A failed media snapshot must roll back the newly-created database snapshot.");
  assert.equal(fs.existsSync(failedPairedArchive), false);

  // The database and uploads archive are created under one shared write lock.
  const pairedDatabasePath = path.join(testDir, "paired-commerce.db");
  const pairedUploadsArchivePath = path.join(testDir, "paired-commerce.uploads.gz");
  const pairedSnapshot = await createFullStoreBackup(source, mediaSourceDir, pairedDatabasePath, pairedUploadsArchivePath);
  assert.equal(verifyDatabaseIntegrity(pairedDatabasePath, true).ok, true);
  await assert.rejects(
    () => createFullStoreBackup(
      source,
      mediaSourceDir,
      path.join(mediaSourceDir, "unsafe-commerce.db"),
      path.join(testDir, "unsafe-uploads.gz")
    ),
    /outside UPLOADS_DIR/
  );
  assert.equal(fs.existsSync(path.join(mediaSourceDir, "unsafe-commerce.db")), false);
  assert.equal(pairedSnapshot.fileCount, 3);
  assert.equal(fs.existsSync(pairedUploadsArchivePath), true);
  const pairedRestoredMedia = path.join(testDir, "paired-uploads-restored");
  await restoreUploadsBackupArchive(pairedUploadsArchivePath, pairedRestoredMedia, {
    fileCount: pairedSnapshot.fileCount,
    totalBytes: pairedSnapshot.totalBytes,
  });
  assert.equal((await fs.promises.readFile(path.join(pairedRestoredMedia, "podcasts", "episode-1.mp3"))).equals(mediaPodcastBytes), true);

  // Local persistent-disk scheduler: due interval, manifest, retention and process lock behavior.
  const scheduledBackupDir = path.join(testDir, "scheduled-backups");
  const schedulerLogs: Record<string, unknown>[] = [];
  let nestedRun: Promise<{ status: string }> | null = null;
  const scheduleNow = Date.now();
  let scheduler: DatabaseBackupScheduler;
  scheduler = new DatabaseBackupScheduler({
    dbPath: sourcePath,
    uploadsDir: mediaSourceDir,
    backupDir: scheduledBackupDir,
    intervalMs: 24 * 60 * 60 * 1000,
    retentionDays: 14,
    enabled: true,
    onLog: (event) => {
      schedulerLogs.push(event);
      if (event.status === "SUCCESS") {
        nestedRun = scheduler.runIfDue(scheduleNow + 1) as Promise<{ status: string }>;
      }
    },
  });
  const firstScheduled = await scheduler.runIfDue(scheduleNow);
  assert.equal(firstScheduled.status, "SUCCESS");
  assert.equal((await nestedRun)?.status, "LOCKED", "Re-entrant/concurrent scheduler call must not start another backup.");
  assert.equal(fs.existsSync(path.join(scheduledBackupDir, "latest.json")), true);
  const latestManifest = JSON.parse(fs.readFileSync(path.join(scheduledBackupDir, "latest.json"), "utf8"));
  assert.equal(latestManifest.status, "SUCCESS");
  assert.equal(latestManifest.integrity, "ok");
  assert.equal(
    latestManifest.sha256,
    createHash("sha256").update(fs.readFileSync(firstScheduled.backupPath)).digest("hex"),
    "Manifest SHA-256 must match the exact backup file bytes."
  );
  assert.equal(latestManifest.storage, "LOCAL_PERSISTENT_DISK");
  assert.equal(latestManifest.offsiteStatus, "NOT_CONFIGURED");
  assert.equal(latestManifest.uploadsFileCount, 3);
  assert.equal(latestManifest.uploadsBackupFile.endsWith(".uploads.gz"), true);
  assert.equal(
    await hashFileSha256(path.join(scheduledBackupDir, latestManifest.uploadsBackupFile)),
    latestManifest.uploadsArchiveSha256,
    "Manifest uploads SHA-256 must match the paired archive bytes."
  );
  assert.match(latestManifest.sha256, /^[a-f0-9]{64}$/);
  const operationalStatus = await scheduler.getOperationalStatus();
  assert.match(String(operationalStatus.latest?.sha256 || ""), /^[a-f0-9]{64}$/);
  assert.equal(operationalStatus.latest?.integrity, "ok");
  assert.equal((await scheduler.runIfDue(scheduleNow + 60 * 60 * 1000)).status, "NOT_DUE");

  const secondScheduled = await scheduler.runIfDue(scheduleNow + 25 * 60 * 60 * 1000);
  assert.equal(secondScheduled.status, "SUCCESS");
  assert.equal(fs.existsSync(path.join(scheduledBackupDir, "latest.json")), true);
  assert.equal(schedulerLogs.filter((event) => event.status === "SUCCESS").length, 2);
  const localHistoryPath = path.join(scheduledBackupDir, "backup-history.jsonl");
  const historyLines = fs.readFileSync(localHistoryPath, "utf8").trim().split("\n").filter(Boolean);
  assert.ok(historyLines.length >= 2, "Backup execution history must use real newline-delimited JSON records.");
  assert.equal(historyLines.map((line) => JSON.parse(line).status).filter((status) => status === "SUCCESS").length, 2);
  const finalOperationalStatus = await scheduler.getOperationalStatus();
  assert.equal(finalOperationalStatus.latest?.integrity, "ok");
  assert.equal(finalOperationalStatus.recentHistory.filter((event) => event.status === "SUCCESS").length, 2);

  const disabledScheduler = new DatabaseBackupScheduler({
    dbPath: sourcePath,
    backupDir: path.join(testDir, "disabled-backups"),
    enabled: false,
  });
  assert.equal((await disabledScheduler.runIfDue()).status, "DISABLED");
  assert.equal(fs.existsSync(path.join(testDir, "disabled-backups")), false);

  // Scheduler must persist a checksum manifest, upload both DB and sidecar, and only then prune old snapshots.
  const envBackupKeys = [
    "BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_ACCESS_KEY_ID",
    "BACKUP_S3_SECRET_ACCESS_KEY", "BACKUP_S3_REGION", "BACKUP_S3_PREFIX", "BACKUP_ENCRYPTION_KEY",
    "BACKUP_S3_SERVER_SIDE_ENCRYPTION",
  ] as const;
  const previousBackupEnv = Object.fromEntries(envBackupKeys.map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries({
    BACKUP_S3_ENDPOINT: "https://s3.example.test",
    BACKUP_S3_BUCKET: "gordiyeh-backups-test",
    BACKUP_S3_ACCESS_KEY_ID: "mock-access-key",
    BACKUP_S3_SECRET_ACCESS_KEY: "mock-secret-key-not-real",
    BACKUP_ENCRYPTION_KEY: backupEncryptionKey,
    BACKUP_S3_REGION: "us-east-1",
    BACKUP_S3_PREFIX: "gordiyeh/database-backups",
    BACKUP_S3_SERVER_SIDE_ENCRYPTION: "true",
  })) process.env[key] = value;

  const offsiteBackupDir = path.join(testDir, "scheduler-offsite");
  fs.mkdirSync(offsiteBackupDir, { recursive: true });
  const retainedCandidate = path.join(offsiteBackupDir, "commerce-20200101T000000Z-deadbeef.db");
  const retainedUploads = path.join(offsiteBackupDir, "commerce-20200101T000000Z-deadbeef.uploads.gz");
  fs.writeFileSync(retainedCandidate, "old recovery point", { mode: 0o600 });
  fs.writeFileSync(retainedUploads, "old uploads recovery point", { mode: 0o600 });
  const oldTime = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  fs.utimesSync(retainedCandidate, oldTime, oldTime);
  fs.writeFileSync(retainedCandidate + ".json", JSON.stringify({
    backupFile: path.basename(retainedCandidate),
    uploadsBackupFile: path.basename(retainedUploads),
  }), { mode: 0o600 });
  const uploadedKeys: string[] = [];
  const uploadedObjects = new Map<string, Buffer>();
  const mockSchedulerS3Fetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    uploadedKeys.push(url);
    const body = init?.body as any;
    const chunks: Buffer[] = [];
    if (body && typeof body[Symbol.asyncIterator] === "function") {
      for await (const chunk of body) chunks.push(Buffer.from(chunk));
    }
    uploadedObjects.set(url, Buffer.concat(chunks));
    return new Response("", {
      status: 200,
      headers: { ETag: '"mock-scheduler-etag"', "x-amz-version-id": "mock-scheduler-version" },
    });
  };
  const offsiteScheduler = new DatabaseBackupScheduler({
    dbPath: sourcePath,
    uploadsDir: mediaSourceDir,
    backupDir: offsiteBackupDir,
    intervalMs: 60 * 60 * 1000,
    retentionDays: 1,
    enabled: true,
    s3Fetch: mockSchedulerS3Fetch,
  });
  const offsiteRun = await offsiteScheduler.runIfDue(Date.now() + 4 * 24 * 60 * 60 * 1000);
  assert.equal(offsiteRun.status, "SUCCESS");
  if (offsiteRun.status !== "SUCCESS") throw new Error("Offsite scheduler did not create its local snapshot.");
  assert.equal(offsiteRun.offsiteStatus, "UPLOADED");
  assert.equal(uploadedKeys.length, 3, "Both encrypted recovery objects and the shared manifest must be uploaded.");
  assert.equal(fs.existsSync(retainedCandidate), false, "Retention can prune stale DB backups after verified offsite success.");
  assert.equal(fs.existsSync(retainedUploads), false, "Retention prunes the paired uploads archive together with its DB.");

  const offsiteManifest = JSON.parse(fs.readFileSync(path.join(offsiteBackupDir, "latest.json"), "utf8"));
  assert.equal(offsiteManifest.offsiteStatus, "UPLOADED");
  assert.match(offsiteManifest.sha256, /^[a-f0-9]{64}$/);
  assert.ok(offsiteManifest.offsiteKey);
  assert.ok(offsiteManifest.uploadsOffsiteKey);
  assert.equal(offsiteManifest.uploadsFileCount, 3);
  assert.equal(offsiteManifest.uploadsTotalBytes, mediaImageBytes.length + mediaPodcastBytes.length + mediaUnicodeBytes.length);
  assert.match(offsiteManifest.uploadsArchiveSha256, /^[a-f0-9]{64}$/);

  // Exercise an end-to-end mocked S3 restore: exact manifest key, sidecar checksum and SQLite integrity.
  const testS3Config = {
    endpoint: "https://s3.example.test",
    bucket: "gordiyeh-backups-test",
    accessKeyId: "mock-access-key",
    secretAccessKey: "mock-secret-key-not-real",
    region: "us-east-1",
  };
  const remoteEncryptedPath = path.join(testDir, "s3-restored-source", "commerce.db.enc");
  const remoteBackupPath = path.join(testDir, "s3-restored-source-decrypted", "commerce.db");
  const remoteManifestPath = remoteEncryptedPath + ".json";
  const mockS3DownloadFetch: typeof fetch = async (input: RequestInfo | URL) => {
    const bytes = uploadedObjects.get(String(input));
    if (!bytes) return new Response("No such mock object", { status: 404 });
    return new Response(bytes, { status: 200, headers: { "Content-Length": String(bytes.length) } });
  };
  const remoteObject = await downloadFileFromS3CompatibleStorage(
    testS3Config,
    String(offsiteManifest.offsiteKey),
    remoteEncryptedPath,
    mockS3DownloadFetch
  );
  const remoteSidecar = await downloadFileFromS3CompatibleStorage(
    testS3Config,
    String(offsiteManifest.offsiteKey) + ".json",
    remoteManifestPath,
    mockS3DownloadFetch
  );
  const downloadedManifest = JSON.parse(fs.readFileSync(remoteManifestPath, "utf8"));
  assert.equal(downloadedManifest.status, "SUCCESS");
  assert.equal(downloadedManifest.offsiteStatus, "UPLOADED");
  assert.equal(downloadedManifest.offsiteKey, offsiteManifest.offsiteKey);
  assert.equal(downloadedManifest.encryption, "AES-256-GCM");
  assert.equal(remoteObject.sha256, downloadedManifest.offsiteSha256);
  assert.equal(remoteObject.sizeBytes, downloadedManifest.offsiteSizeBytes);
  assert.equal(remoteSidecar.sha256, crypto.createHash("sha256").update(fs.readFileSync(remoteManifestPath)).digest("hex"));
  await decryptBackupFile(remoteEncryptedPath, remoteBackupPath, backupEncryptionKey);
  assert.equal(crypto.createHash("sha256").update(fs.readFileSync(remoteBackupPath)).digest("hex"), downloadedManifest.sha256);
  assert.equal(fs.statSync(remoteBackupPath).size, downloadedManifest.sizeBytes);
  const remoteStagingPath = path.join(testDir, "s3-restored-staging", "commerce.db");
  assert.equal(restoreDatabaseFromBackup(remoteBackupPath, remoteStagingPath).ok, true);
  assert.equal(verifyDatabaseIntegrity(remoteStagingPath, true).ok, true);
  const remoteDb = new DatabaseSync(remoteStagingPath);
  assert.equal((remoteDb.prepare("SELECT COUNT(*) AS count FROM orders").get() as any).count, 1);
  remoteDb.close();

  const remoteUploadsEncryptedPath = path.join(testDir, "s3-restored-source", "uploads.enc");
  const remoteUploadsArchivePath = path.join(testDir, "s3-restored-source-decrypted", "uploads.archive.gz");
  const remoteUploadsObject = await downloadFileFromS3CompatibleStorage(
    testS3Config,
    String(offsiteManifest.uploadsOffsiteKey),
    remoteUploadsEncryptedPath,
    mockS3DownloadFetch
  );
  assert.equal(remoteUploadsObject.sha256, offsiteManifest.uploadsOffsiteSha256);
  assert.equal(remoteUploadsObject.sizeBytes, offsiteManifest.uploadsOffsiteSizeBytes);
  await decryptBackupFile(remoteUploadsEncryptedPath, remoteUploadsArchivePath, backupEncryptionKey);
  assert.equal(await hashFileSha256(remoteUploadsArchivePath), offsiteManifest.uploadsArchiveSha256);
  const remoteMediaStagingPath = path.join(testDir, "s3-restored-staging", "uploads");
  const s3MediaRestored = await restoreUploadsBackupArchive(remoteUploadsArchivePath, remoteMediaStagingPath, {
    fileCount: offsiteManifest.uploadsFileCount,
    totalBytes: offsiteManifest.uploadsTotalBytes,
  });
  assert.equal(s3MediaRestored.fileCount, 3);
  assert.equal((await fs.promises.readFile(path.join(remoteMediaStagingPath, "images", "product-1.webp"))).equals(mediaImageBytes), true);
  assert.equal((await fs.promises.readFile(path.join(remoteMediaStagingPath, "podcasts", "episode-1.mp3"))).equals(mediaPodcastBytes), true);
  assert.equal((await fs.promises.readFile(path.join(remoteMediaStagingPath, "user-content", "تصویر-۱.png"))).equals(mediaUnicodeBytes), true);

  // Failed offsite upload must be visible and must preserve older local recovery points.
  const failedOffsiteDir = path.join(testDir, "scheduler-offsite-failed");
  fs.mkdirSync(failedOffsiteDir, { recursive: true });
  const preservedCandidate = path.join(failedOffsiteDir, "commerce-20200101T000000Z-cafebeef.db");
  const preservedUploads = path.join(failedOffsiteDir, "commerce-20200101T000000Z-cafebeef.uploads.gz");
  fs.writeFileSync(preservedCandidate, "preserve after remote failure", { mode: 0o600 });
  fs.writeFileSync(preservedUploads, "preserve paired uploads after remote failure", { mode: 0o600 });
  fs.utimesSync(preservedCandidate, oldTime, oldTime);
  fs.writeFileSync(preservedCandidate + ".json", JSON.stringify({
    backupFile: path.basename(preservedCandidate),
    uploadsBackupFile: path.basename(preservedUploads),
  }), { mode: 0o600 });
  const failedScheduler = new DatabaseBackupScheduler({
    dbPath: sourcePath,
    uploadsDir: mediaSourceDir,
    backupDir: failedOffsiteDir,
    intervalMs: 60 * 60 * 1000,
    retentionDays: 1,
    enabled: true,
    s3Fetch: async () => new Response("mock-secret-key-not-real rejected", { status: 403 }),
  });
  const failedOffsiteRun = await failedScheduler.runIfDue(Date.now() + 5 * 24 * 60 * 60 * 1000);
  assert.equal(failedOffsiteRun.status, "SUCCESS", "A verified local snapshot remains usable when offsite upload fails.");
  if (failedOffsiteRun.status !== "SUCCESS") throw new Error("Expected local snapshot despite offsite failure.");
  assert.equal(failedOffsiteRun.offsiteStatus, "FAILED");
  assert.equal(fs.existsSync(preservedCandidate), true, "Remote failure must not prune older local DB snapshots.");
  assert.equal(fs.existsSync(preservedUploads), true, "Remote failure must preserve the paired uploads archive too.");
  const failedManifest = JSON.parse(fs.readFileSync(path.join(failedOffsiteDir, "latest.json"), "utf8"));
  assert.equal(failedManifest.offsiteStatus, "FAILED");
  assert.equal(String(failedManifest.offsiteError).includes("mock-secret-key-not-real"), false);

  for (const key of envBackupKeys) {
    if (previousBackupEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousBackupEnv[key]!;
  }

  // S3-compatible SigV4 upload contract is tested with a mock; no real bucket or credentials are used.
  let s3RequestUrl = "";
  let s3RequestInit: RequestInit | undefined;
  const consumeMockBody = async (body: BodyInit | null | undefined) => {
    if (body && typeof (body as any)[Symbol.asyncIterator] === "function") {
      for await (const _chunk of body as any) {
        // Consume the stream exactly as a successful HTTP client would.
      }
    }
  };
  const mockS3Fetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    s3RequestUrl = String(input);
    s3RequestInit = init;
    await consumeMockBody(init?.body);
    return new Response("", {
      status: 200,
      headers: { ETag: '"mock-etag"', "x-amz-version-id": "mock-version-1" },
    });
  };
  const upload = await uploadFileToS3CompatibleStorage({
    endpoint: "https://s3.example.test",
    bucket: "gordiyeh-backups-test",
    accessKeyId: "mock-access-key",
    secretAccessKey: "mock-secret-key-not-real",
    region: "us-east-1",
    prefix: "gordiyeh/database-backups",
    serverSideEncryption: true,
  }, backupPath, "2026/12/commerce-test.db", mockS3Fetch);
  assert.match(s3RequestUrl, /^https:\/\/s3\.example\.test\/gordiyeh-backups-test\/gordiyeh\/database-backups\/2026\/12\/commerce-test\.db$/);
  const s3Headers = new Headers(s3RequestInit?.headers);
  assert.match(s3Headers.get("authorization") || "", /^AWS4-HMAC-SHA256 Credential=mock-access-key\//);
  assert.equal(s3Headers.get("x-amz-server-side-encryption"), "AES256");
  assert.equal(s3Headers.get("content-length"), String(fs.statSync(backupPath).size));
  assert.equal(upload.etag, '"mock-etag"');
  assert.equal(upload.versionId, "mock-version-1");

  // Download uses the exact manifest key, verifies Content-Length, and creates a restrictive atomic staging file.
  const offsiteDownloadPath = path.join(testDir, "offsite-download", "commerce-downloaded.db");
  let getRequestUrl = "";
  let getRequestInit: RequestInit | undefined;
  const downloaded = await downloadFileFromS3CompatibleStorage({
    endpoint: "https://s3.example.test",
    bucket: "gordiyeh-backups-test",
    accessKeyId: "mock-access-key",
    secretAccessKey: "mock-secret-key-not-real",
    region: "us-east-1",
  }, upload.objectKey, offsiteDownloadPath, async (input: RequestInfo | URL, init?: RequestInit) => {
    getRequestUrl = String(input);
    getRequestInit = init;
    const bytes = fs.readFileSync(backupPath);
    return new Response(bytes, {
      status: 200,
      headers: { "Content-Length": String(bytes.length) },
    });
  });
  assert.equal(getRequestInit?.method, "GET");
  assert.match(getRequestUrl, /gordiyeh-backups-test\/gordiyeh\/database-backups\/2026\/12\/commerce-test\.db$/);
  assert.match(new Headers(getRequestInit?.headers).get("authorization") || "", /^AWS4-HMAC-SHA256 Credential=mock-access-key\//);
  assert.equal(downloaded.objectKey, upload.objectKey);
  assert.equal(downloaded.sizeBytes, upload.sizeBytes);
  assert.equal(downloaded.sha256, upload.sha256);
  assert.equal(fs.readFileSync(offsiteDownloadPath).equals(fs.readFileSync(backupPath)), true);
  assert.equal(fs.statSync(offsiteDownloadPath).mode & 0o077, 0);
  const remoteRestorePath = path.join(testDir, "remote-restore", "commerce-restored.db");
  assert.equal(restoreDatabaseFromBackup(offsiteDownloadPath, remoteRestorePath).ok, true);
  assert.equal(verifyDatabaseIntegrity(remoteRestorePath, true).ok, true);

  await assert.rejects(
    () => uploadFileToS3CompatibleStorage({
      endpoint: "http://s3.example.test",
      bucket: "gordiyeh-backups-test",
      accessKeyId: "mock-access-key",
      secretAccessKey: "mock-secret-key-not-real",
    }, backupPath, "bad.db", mockS3Fetch),
    /HTTPS/
  );
  let rejectedAuthorization = "";
  await assert.rejects(
    () => uploadFileToS3CompatibleStorage({
      endpoint: "https://s3.example.test",
      bucket: "gordiyeh-backups-test",
      accessKeyId: "mock-access-key",
      secretAccessKey: "mock-secret-key-not-real",
      serverSideEncryption: true,
    }, backupPath, "forbidden.db", async (_input, init) => {
      await consumeMockBody(init?.body);
      return new Response("mock-secret-key-not-real is invalid", { status: 403 });
    }),
    (error: any) => {
      rejectedAuthorization = error.message;
      return /HTTP 403/.test(error.message) && !error.message.includes("mock-secret-key-not-real");
    }
  );

  console.log("✅ Backup/recovery tests passed: SQLite WAL and media snapshots, shared write lock, recursive Unicode media archive, per-file SHA-256, symlink/path traversal rejection, pair rollback, local and S3 staging restore, no-overwrite, retention safety, opt-in scheduler and mocked SigV4 S3 upload.");
} finally {
  try { source?.close(); } catch {}
  fs.rmSync(testDir, { recursive: true, force: true });
}
