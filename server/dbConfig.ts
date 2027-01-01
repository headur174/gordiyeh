import path from "node:path";
import crypto from "node:crypto";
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
  if (isTest) {
    const defaultDevPath = path.resolve(path.join(process.cwd(), "data", "commerce.db"));
    if (path.resolve(dbPath) === defaultDevPath) {
      throw new Error("CRITICAL DATABASE SAFETY GUARD TRIGGERED: Automated test execution was pointed at the production/development database path! Aborting to prevent data corruption.");
    }
  }
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return { dbPath, dataDir, isTest, isProduction };
}
function syncFile(filePath: string) {
  const fd = fs.openSync(filePath, "r");
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function syncDirectory(dir: string) {
  try {
    const fd = fs.openSync(dir, "r");
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  } catch { /* Not supported on every filesystem. */ }
}
export function verifyDatabaseIntegrity(targetDbPath: string, _forceCheck = false): { ok: boolean; result: string } {
  if (!targetDbPath || typeof targetDbPath !== "string" || targetDbPath.includes("\0")) return { ok: false, result: "Invalid database path" };
  let database: DatabaseSync | null = null;
  try {
    const resolved = path.resolve(targetDbPath);
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) return { ok: false, result: "Database path must be a regular file, not a symlink" };
    database = new DatabaseSync(resolved);
    const rows = database.prepare("PRAGMA integrity_check;").all() as Array<Record<string, unknown>>;
    const messages = rows.map((row) => String(Object.values(row)[0] ?? "")).filter(Boolean);
    const ok = messages.length === 1 && messages[0] === "ok";
    return { ok, result: ok ? "ok" : (messages.join("; ").slice(0, 1200) || "unknown") };
  } catch (error: any) {
    return { ok: false, result: String(error?.message || error).replace(/\s+/g, " ").slice(0, 1200) };
  } finally {
    try { database?.close(); } catch {}
  }
}
export function createConsistentBackup(db: DatabaseSync, backupTargetFilePath: string): void {
  if (typeof backupTargetFilePath !== "string" || !backupTargetFilePath.trim()) throw new Error("Backup target must be a valid string path.");
  if (backupTargetFilePath.includes("\0")) throw new Error("Null bytes detected in backup path.");
  const resolved = path.resolve(backupTargetFilePath), targetDir = path.dirname(resolved);
  fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
  try {
    fs.lstatSync(resolved);
    throw new Error("Backup target already exists; refusing to overwrite the previous recovery point.");
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }
  const temporary = path.join(targetDir, `.${path.basename(resolved)}.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    db.exec(`VACUUM INTO '${temporary.replace(/'/g, "''")}';`);
    const integrity = verifyDatabaseIntegrity(temporary, true);
    if (!integrity.ok) throw new Error(`Created backup failed integrity_check: ${integrity.result}`);
    fs.chmodSync(temporary, 0o600);
    syncFile(temporary);
    fs.linkSync(temporary, resolved);
    try { fs.unlinkSync(temporary); } catch {}
    syncDirectory(targetDir);
  } catch (error: any) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    throw new Error(`Consistent backup failed: ${error?.message || error}`);
  }
}
export function restoreDatabaseFromBackup(backupFilePath: string, destinationDbPath: string): { ok: boolean; error?: string } {
  if (!backupFilePath || !destinationDbPath || backupFilePath.includes("\0") || destinationDbPath.includes("\0")) {
    return { ok: false, error: "Backup and destination paths must be valid non-empty paths." };
  }
  const backupPath = path.resolve(backupFilePath), destinationPath = path.resolve(destinationDbPath);
  if (backupPath === destinationPath) return { ok: false, error: "Backup source and restore destination must be different files." };
  const configuredDbPath = process.env.COMMERCE_DB_PATH
    ? path.resolve(process.env.COMMERCE_DB_PATH)
    : path.resolve(path.join(process.cwd(), "data", "commerce.db"));
  if (destinationPath === configuredDbPath) return { ok: false, error: "Refusing to restore over the configured Commerce database. Choose a new staging path." };
  try {
    const stat = fs.lstatSync(backupPath);
    if (!stat.isFile() || stat.isSymbolicLink()) return { ok: false, error: "Backup source must be a regular file, not a symlink." };
  } catch { return { ok: false, error: "Backup source file does not exist." }; }
  for (const candidate of [destinationPath, destinationPath + "-wal", destinationPath + "-shm"]) {
    try {
      fs.lstatSync(candidate);
      return { ok: false, error: "Restore destination or its WAL/SHM sidecars already exist; choose a new staging path." };
    } catch (error: any) {
      if (error?.code !== "ENOENT") return { ok: false, error: "Could not safely inspect the restore destination." };
    }
  }
  const directory = path.dirname(destinationPath);
  try { fs.mkdirSync(directory, { recursive: true, mode: 0o700 }); }
  catch (error: any) { return { ok: false, error: `Could not create restore destination directory: ${error?.message || error}` }; }
  const temporary = path.join(directory, `.${path.basename(destinationPath)}.${process.pid}.${crypto.randomUUID()}.restore.tmp`);
  try {
    const integrity = verifyDatabaseIntegrity(backupPath, true);
    if (!integrity.ok) return { ok: false, error: `Backup integrity check failed: ${integrity.result}` };
    fs.copyFileSync(backupPath, temporary, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(temporary, 0o600);
    const restoredIntegrity = verifyDatabaseIntegrity(temporary, true);
    if (!restoredIntegrity.ok) throw new Error(`Restored staging file failed integrity_check: ${restoredIntegrity.result}`);
    syncFile(temporary);
    fs.linkSync(temporary, destinationPath);
    try { fs.unlinkSync(temporary); } catch {}
    syncDirectory(directory);
    return { ok: true };
  } catch (error: any) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    return { ok: false, error: String(error?.message || error).replace(/\s+/g, " ").slice(0, 1200) };
  }
}
