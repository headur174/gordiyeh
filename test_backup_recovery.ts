import assert from "node:assert/strict";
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
import { uploadFileToS3CompatibleStorage } from "./server/services/s3CompatibleBackupStorage";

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

  // Local persistent-disk scheduler: due interval, manifest, retention and process lock behavior.
  const scheduledBackupDir = path.join(testDir, "scheduled-backups");
  const schedulerLogs: Record<string, unknown>[] = [];
  let nestedRun: Promise<{ status: string }> | null = null;
  const scheduleNow = Date.now();
  let scheduler: DatabaseBackupScheduler;
  scheduler = new DatabaseBackupScheduler({
    dbPath: sourcePath,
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
  assert.equal(latestManifest.storage, "LOCAL_PERSISTENT_DISK");
  assert.equal(latestManifest.offsiteStatus, "NOT_CONFIGURED");
  assert.equal((await scheduler.runIfDue(scheduleNow + 60 * 60 * 1000)).status, "NOT_DUE");

  const secondScheduled = await scheduler.runIfDue(scheduleNow + 25 * 60 * 60 * 1000);
  assert.equal(secondScheduled.status, "SUCCESS");
  assert.equal(fs.existsSync(path.join(scheduledBackupDir, "latest.json")), true);
  assert.equal(schedulerLogs.filter((event) => event.status === "SUCCESS").length, 2);

  const disabledScheduler = new DatabaseBackupScheduler({
    dbPath: sourcePath,
    backupDir: path.join(testDir, "disabled-backups"),
    enabled: false,
  });
  assert.equal((await disabledScheduler.runIfDue()).status, "DISABLED");
  assert.equal(fs.existsSync(path.join(testDir, "disabled-backups")), false);

  // S3-compatible SigV4 upload contract is tested with a mock; no real bucket or credentials are used.
  let s3RequestUrl = "";
  let s3RequestInit: RequestInit | undefined;
  const mockS3Fetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    s3RequestUrl = String(input);
    s3RequestInit = init;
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
    }, backupPath, "forbidden.db", async () => new Response("mock-secret-key-not-real is invalid", { status: 403 })),
    (error: any) => {
      rejectedAuthorization = error.message;
      return /HTTP 403/.test(error.message) && !error.message.includes("mock-secret-key-not-real");
    }
  );

  console.log("✅ Backup/recovery tests passed: WAL snapshot, integrity, restrictive permissions, FK preservation, atomic no-overwrite, safe staging restore, corrupt-source rejection, opt-in scheduler, due interval, manifests, concurrency lock and mocked SigV4 S3 upload.");
} finally {
  try { source?.close(); } catch {}
  fs.rmSync(testDir, { recursive: true, force: true });
}
