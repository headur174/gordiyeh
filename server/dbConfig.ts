import path from "node:path";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

export interface DatabaseConfig {
  dbPath: string;
  dataDir: string;
  isTest: boolean;
  isProduction: boolean;
}

export function getDatabaseConfig(): DatabaseConfig {
  const isTest = process.env.NODE_ENV === "test";
  const isProduction = process.env.NODE_ENV === "production";

  let dbPath: string;
  let dataDir: string;

  if (process.env.COMMERCE_DB_PATH) {
    dbPath = path.resolve(process.env.COMMERCE_DB_PATH);
    dataDir = path.dirname(dbPath);
  } else if (isTest) {
    dataDir = path.join(process.cwd(), "data", "test");
    dbPath = path.join(dataDir, `test_commerce_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.db`);
  } else {
    dataDir = path.join(process.cwd(), "data");
    dbPath = path.join(dataDir, "commerce.db");
  }

  // HARD SAFETY GUARD: Automated tests must NEVER run against production or primary dev database!
  if (isTest) {
    const defaultDevPath = path.resolve(path.join(process.cwd(), "data", "commerce.db"));
    if (path.resolve(dbPath) === defaultDevPath) {
      throw new Error(
        "CRITICAL DATABASE SAFETY GUARD TRIGGERED: Automated test execution was pointed at the production/development database path! Aborting to prevent data corruption."
      );
    }
  }

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  return {
    dbPath,
    dataDir,
    isTest,
    isProduction,
  };
}

// In-memory cache for PRAGMA integrity_check to protect against expensive DoS calls (Gate 6)
let cachedIntegrity: { path: string; timestamp: number; result: { ok: boolean; result: string } } | null = null;

/**
 * Creates an atomic, SQLite WAL-consistent backup using VACUUM INTO (Gate 7).
 * This guarantees capturing all committed transactions without stopping the server.
 */
export function createConsistentBackup(db: DatabaseSync, backupTargetFilePath: string): void {
  if (!backupTargetFilePath || typeof backupTargetFilePath !== "string") {
    throw new Error("Invalid backup target path: Must be a valid string path.");
  }
  if (backupTargetFilePath.includes("\0")) {
    throw new Error("Invalid backup target path: Null bytes detected.");
  }

  const resolved = path.resolve(backupTargetFilePath);
  const targetDir = path.dirname(resolved);
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
  if (fs.existsSync(resolved)) {
    throw new Error("Backup target already exists; refusing to overwrite the previous recovery point.");
  }

  const temporary = path.join(
    targetDir,
    `.${path.basename(resolved)}.${process.pid}.${randomUUID()}.tmp`
  );
  try {
    const escaped = temporary.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}';`);

    const integrity = verifyDatabaseIntegrity(temporary, true);
    if (!integrity.ok) {
      throw new Error(`Created backup failed integrity_check: ${integrity.result}`);
    }

    fs.chmodSync(temporary, 0o600);
    const fileDescriptor = fs.openSync(temporary, "r");
    try { fs.fsyncSync(fileDescriptor); } finally { fs.closeSync(fileDescriptor); }

    // The temp file lives beside the final path. Hard-link creation is atomic and
    // fails if another process has already created the destination.
    fs.linkSync(temporary, resolved);
    fs.unlinkSync(temporary);
    try {
      const directoryDescriptor = fs.openSync(targetDir, "r");
      try { fs.fsyncSync(directoryDescriptor); } finally { fs.closeSync(directoryDescriptor); }
    } catch {
      // Directory fsync is not supported on every filesystem; the file itself is synced.
    }
  } catch (error: any) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    throw new Error(`Consistent backup failed: ${error?.message || error}`);
  }
}

/**
 * Verifies SQLite database integrity using PRAGMA integrity_check.
 * Protects against disk exhaustion by caching the result for up to 30 seconds (Gate 6).
 */
export function verifyDatabaseIntegrity(targetDbPath: string, forceCheck: boolean = false): { ok: boolean; result: string } {
  if (!targetDbPath || typeof targetDbPath !== "string" || targetDbPath.includes("\0")) {
    return { ok: false, result: "Invalid database path" };
  }
  if (!fs.existsSync(targetDbPath)) {
    return { ok: false, result: "Database file does not exist on disk" };
  }

  const resolved = path.resolve(targetDbPath);
  const now = Date.now();
  if (!forceCheck && cachedIntegrity && cachedIntegrity.path === resolved && (now - cachedIntegrity.timestamp) < 30000) {
    return cachedIntegrity.result;
  }

  let tempDb: DatabaseSync | null = null;
  try {
    tempDb = new DatabaseSync(resolved);
    const row = tempDb.prepare("PRAGMA integrity_check;").get() as { integrity_check?: string; result?: string } | undefined;
    const checkResult = (row && (row.integrity_check || row.result || Object.values(row)[0])) as string;
    const output = {
      ok: checkResult === "ok",
      result: checkResult || "unknown",
    };
    cachedIntegrity = { path: resolved, timestamp: now, result: output };
    return output;
  } catch (err: any) {
    const errOutput = { ok: false, result: err?.message || String(err) };
    cachedIntegrity = { path: resolved, timestamp: now, result: errOutput };
    return errOutput;
  } finally {
    try { tempDb?.close(); } catch {}
  }
}

/**
 * Safely restores a backup after verifying its integrity on a disposable test connection (Gate 7).
 */
export function restoreDatabaseFromBackup(backupFilePath: string, destinationDbPath: string): { ok: boolean; error?: string } {
  if (!backupFilePath || !destinationDbPath || backupFilePath.includes("\0") || destinationDbPath.includes("\0")) {
    return { ok: false, error: "Backup and destination paths must be valid non-empty paths." };
  }

  const backupPath = path.resolve(backupFilePath);
  const destinationPath = path.resolve(destinationDbPath);
  if (backupPath === destinationPath) {
    return { ok: false, error: "Backup source and restore destination must be different files." };
  }
  if (!fs.existsSync(backupPath) || !fs.statSync(backupPath).isFile()) {
    return { ok: false, error: "Backup source file does not exist." };
  }

  // This helper only creates a new staging database. It never replaces a live DB
  // or deletes a destination WAL/SHM file.
  const walPath = `${destinationPath}-wal`;
  const shmPath = `${destinationPath}-shm`;
  if (fs.existsSync(destinationPath) || fs.existsSync(walPath) || fs.existsSync(shmPath)) {
    return { ok: false, error: "Restore destination or its WAL/SHM sidecars already exist; stop the app and choose a new staging path." };
  }

  const destinationDir = path.dirname(destinationPath);
  try {
    fs.mkdirSync(destinationDir, { recursive: true });
  } catch (err: any) {
    return { ok: false, error: `Could not create restore destination directory: ${err?.message || err}` };
  }

  const temporary = path.join(
    destinationDir,
    `.${path.basename(destinationPath)}.${process.pid}.${randomUUID()}.restore.tmp`
  );
  try {
    const sourceIntegrity = verifyDatabaseIntegrity(backupPath, true);
    if (!sourceIntegrity.ok) {
      return { ok: false, error: `Backup integrity check failed: ${sourceIntegrity.result}` };
    }

    fs.copyFileSync(backupPath, temporary, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(temporary, 0o600);
    const restoredIntegrity = verifyDatabaseIntegrity(temporary, true);
    if (!restoredIntegrity.ok) {
      throw new Error(`Restored staging file failed integrity_check: ${restoredIntegrity.result}`);
    }

    const fileDescriptor = fs.openSync(temporary, "r");
    try { fs.fsyncSync(fileDescriptor); } finally { fs.closeSync(fileDescriptor); }
    fs.linkSync(temporary, destinationPath);
    fs.unlinkSync(temporary);
    try {
      const directoryDescriptor = fs.openSync(destinationDir, "r");
      try { fs.fsyncSync(directoryDescriptor); } finally { fs.closeSync(directoryDescriptor); }
    } catch {
      // Directory fsync is not supported on every filesystem.
    }
    return { ok: true };
  } catch (err: any) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    return { ok: false, error: err?.message || String(err) };
  }
}
