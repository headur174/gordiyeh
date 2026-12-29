import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createConsistentBackup, getDatabaseConfig, verifyDatabaseIntegrity } from "../server/dbConfig";

function requiredInteger(value: string | undefined, fallback: number, min: number, max: number, name: string) {
  const number = value === undefined || value === "" ? fallback : Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return number;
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
  const backupPath = path.join(backupDir, `commerce-${stamp}.db`);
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

  // Retention runs only after a new verified snapshot has been committed.
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const entry of fs.readdirSync(backupDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^commerce-\d{8}T\d{6}Z\.db$/.test(entry.name)) continue;
    const fullPath = path.join(backupDir, entry.name);
    if (fullPath === backupPath) continue;
    try {
      if (fs.statSync(fullPath).mtimeMs < cutoff) {
        fs.unlinkSync(fullPath);
        removed += 1;
      }
    } catch {
      // A file that cannot be inspected/deleted is retained for manual review.
    }
  }

  console.log(JSON.stringify({
    ok: true,
    databasePath: config.dbPath,
    backupPath,
    sizeBytes: stat.size,
    integrity: integrity.result,
    retentionDays,
    removedOldBackups: removed,
    offsiteConfigured: Boolean(process.env.BACKUP_S3_ENDPOINT && process.env.BACKUP_S3_BUCKET),
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  process.exitCode = 1;
});
