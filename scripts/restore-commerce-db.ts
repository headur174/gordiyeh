import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDatabaseConfig, restoreDatabaseFromBackup, verifyDatabaseIntegrity } from "../server/dbConfig";
import { downloadFileFromS3CompatibleStorage, hashFileSha256, type S3CompatibleBackupConfig } from "../server/services/s3CompatibleBackupStorage";
import { decryptBackupFile } from "../server/services/backupFileEncryption";

function getS3Config(): S3CompatibleBackupConfig {
  const config = {
    endpoint: String(process.env.BACKUP_S3_ENDPOINT || "").trim(),
    bucket: String(process.env.BACKUP_S3_BUCKET || "").trim(),
    accessKeyId: String(process.env.BACKUP_S3_ACCESS_KEY_ID || "").trim(),
    secretAccessKey: String(process.env.BACKUP_S3_SECRET_ACCESS_KEY || ""),
    region: String(process.env.BACKUP_S3_REGION || "us-east-1").trim(),
    prefix: String(process.env.BACKUP_S3_PREFIX || "gordiyeh/database-backups").trim(),
    serverSideEncryption: process.env.BACKUP_S3_SERVER_SIDE_ENCRYPTION === "true",
  };
  if (!config.endpoint || !config.bucket || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error("Offsite restore requires BACKUP_S3_ENDPOINT, BUCKET, ACCESS_KEY_ID and SECRET_ACCESS_KEY in the secure runtime environment.");
  }
  return config;
}

async function resolveBackupSource(
  sourceArg: string,
  destinationPath: string
): Promise<{ backupPath: string; sourceType: "LOCAL" | "S3"; cleanup: string[] }> {
  if (!sourceArg.startsWith("s3://")) {
    const localPath = path.resolve(sourceArg);
    const sidecarPath = localPath + ".json";
    if (fs.existsSync(sidecarPath)) {
      const manifest = JSON.parse(fs.readFileSync(sidecarPath, "utf8"));
      if (
        manifest.status !== "SUCCESS" ||
        manifest.integrity !== "ok" ||
        manifest.backupFile !== path.basename(localPath)
      ) {
        throw new Error("Local backup sidecar is not a successful manifest for this file.");
      }
      if (!/^[a-f0-9]{64}$/.test(String(manifest.sha256 || ""))) {
        throw new Error("Local backup sidecar is missing a valid SHA-256 digest.");
      }
      const actualHash = await hashFileSha256(localPath);
      const actualSize = fs.statSync(localPath).size;
      if (actualHash !== manifest.sha256 || actualSize !== Number(manifest.sizeBytes)) {
        throw new Error("Local backup does not match its sidecar SHA-256/size manifest.");
      }
    }
    return { backupPath: localPath, sourceType: "LOCAL", cleanup: [] };
  }

  let parsed: URL;
  try {
    parsed = new URL(sourceArg);
  } catch {
    throw new Error("Offsite source must use s3://bucket/exact-object-key.");
  }
  if (parsed.protocol !== "s3:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Offsite source must use s3://bucket/exact-object-key without credentials, query or fragment.");
  }
  const bucket = parsed.hostname;
  const objectKey = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (!objectKey || objectKey.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Offsite object key is invalid.");
  }

  const s3 = getS3Config();
  if (bucket !== s3.bucket) throw new Error("Requested S3 bucket does not match the configured private backup bucket.");
  const directory = path.dirname(path.resolve(destinationPath));
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${path.basename(destinationPath)}.${crypto.randomUUID()}.offsite.enc`);
  const decryptedTemporary = path.join(directory, `.${path.basename(destinationPath)}.${crypto.randomUUID()}.decrypted.db`);
  const manifestTemporary = temporary + ".json";
  const cleanup = [temporary, decryptedTemporary, manifestTemporary];
  try {
    const downloaded = await downloadFileFromS3CompatibleStorage(s3, objectKey, temporary);
    await downloadFileFromS3CompatibleStorage(s3, objectKey + ".json", manifestTemporary);
    const manifest = JSON.parse(fs.readFileSync(manifestTemporary, "utf8")) as Record<string, unknown>;
    if (
      manifest.status !== "SUCCESS" ||
      manifest.integrity !== "ok" ||
      manifest.offsiteStatus !== "UPLOADED" ||
      manifest.offsiteKey !== objectKey ||
      manifest.encryption !== "AES-256-GCM" ||
      manifest.offsiteSha256 !== downloaded.sha256 ||
      Number(manifest.offsiteSizeBytes) !== downloaded.sizeBytes ||
      manifest.backupFile !== path.basename(objectKey).replace(/\.enc$/, "") ||
      !/^[a-f0-9]{64}$/.test(String(manifest.sha256 || "")) ||
      !Number.isSafeInteger(Number(manifest.sizeBytes))
    ) {
      throw new Error("Offsite backup manifest, ciphertext digest, object key or size verification failed.");
    }
    await decryptBackupFile(temporary, decryptedTemporary, String(process.env.BACKUP_ENCRYPTION_KEY || ""));
    const plaintextHash = await hashFileSha256(decryptedTemporary);
    const plaintextSize = fs.statSync(decryptedTemporary).size;
    if (plaintextHash !== manifest.sha256 || plaintextSize !== Number(manifest.sizeBytes)) {
      throw new Error("Decrypted backup does not match its plaintext SHA-256/size manifest.");
    }
    return { backupPath: decryptedTemporary, sourceType: "S3", cleanup };
  } catch (error) {
    for (const file of cleanup) {
      try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch {}
    }
    throw error;
  }
}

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
    throw new Error("Usage: RESTORE_CONFIRM=YES npm run restore:staging -- <backup.db|s3://bucket/key> <new-staging.db>");
  }

  const config = getDatabaseConfig();
  const destinationPath = path.resolve(destinationPathArg);
  if (destinationPath === path.resolve(config.dbPath)) {
    throw new Error("Refusing to restore over COMMERCE_DB_PATH. Use a new staging filename and follow the offline replacement runbook.");
  }

  let source: { backupPath: string; sourceType: "LOCAL" | "S3"; cleanup: string[] } | null = null;
  try {
    source = await resolveBackupSource(backupPathArg, destinationPath);
    const result = restoreDatabaseFromBackup(source.backupPath, destinationPath);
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
      sourceType: source.sourceType,
      backupPath: source.sourceType === "S3" ? backupPathArg : source.backupPath,
      stagingPath: destinationPath,
      integrity: integrity.result,
      foreignKeyViolations: 0,
      productionDatabaseTouched: false,
    }));
  } finally {
    for (const file of source?.cleanup || []) {
      try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch {}
    }
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  process.exitCode = 1;
});
