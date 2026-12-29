import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDatabaseConfig, restoreDatabaseFromBackup, verifyDatabaseIntegrity } from "../server/dbConfig";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Staging restore is disabled in production. Stop the service and follow the approved disaster-recovery runbook.");
  }
  if (process.env.RESTORE_CONFIRM !== "YES") {
    throw new Error("Set RESTORE_CONFIRM=YES after confirming that the destination is a disposable staging path.");
  }

  const backupPathArg = process.argv[2];
  const destinationPathArg = process.argv[3];
  if (!backupPathArg || !destinationPathArg) {
    throw new Error("Usage: RESTORE_CONFIRM=YES npm run restore:staging -- <backup.db> <new-staging.db>");
  }

  const config = getDatabaseConfig();
  const backupPath = path.resolve(backupPathArg);
  const destinationPath = path.resolve(destinationPathArg);
  if (destinationPath === path.resolve(config.dbPath)) {
    throw new Error("Refusing to restore over COMMERCE_DB_PATH. Use a new staging filename and follow the offline replacement runbook.");
  }

  const result = restoreDatabaseFromBackup(backupPath, destinationPath);
  if (!result.ok) throw new Error(result.error || "Restore failed.");

  const integrity = verifyDatabaseIntegrity(destinationPath, true);
  if (!integrity.ok) throw new Error(`Restored staging DB failed integrity_check: ${integrity.result}`);
  const restored = new DatabaseSync(destinationPath);
  try {
    const foreignKeyProblems = restored.prepare("PRAGMA foreign_key_check").all() as unknown[];
    if (foreignKeyProblems.length) {
      throw new Error(`Restored staging DB has ${foreignKeyProblems.length} foreign-key violations.`);
    }
  } finally {
    restored.close();
  }

  console.log(JSON.stringify({
    ok: true,
    backupPath,
    stagingPath: destinationPath,
    integrity: integrity.result,
    foreignKeyViolations: 0,
    productionDatabaseTouched: false,
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  process.exitCode = 1;
});
