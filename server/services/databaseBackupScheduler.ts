import fs, { createReadStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createConsistentBackup, getDatabaseConfig, verifyDatabaseIntegrity } from "../dbConfig";
import { hashFileSha256, uploadFileToS3CompatibleStorage, type S3CompatibleBackupConfig } from "./s3CompatibleBackupStorage";
import { encryptBackupFile } from "./backupFileEncryption";

export type BackupRunResult =
  | { status: "DISABLED" | "NOT_DUE" | "LOCKED" }
  | { status: "SUCCESS"; backupPath: string; sizeBytes: number; manifestPath: string; offsiteStatus: "UPLOADED" | "NOT_CONFIGURED" | "FAILED" }
  | { status: "FAILED"; error: string };

export interface DatabaseBackupSchedulerOptions {
  dbPath: string;
  backupDir: string;
  intervalMs?: number;
  retentionDays?: number;
  lockStaleMs?: number;
  enabled?: boolean;
  onLog?: (event: Record<string, unknown>) => void;
  s3Fetch?: typeof fetch;
}

async function calculateBackupSha256(filePath: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

type BackupManifest = {
  status: "SUCCESS";
  backupFile: string;
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  integrity: "ok";
  retentionDays: number;
  storage: "LOCAL_PERSISTENT_DISK";
  offsiteStatus: "UPLOADED" | "NOT_CONFIGURED" | "FAILED";
  offsiteKey?: string;
  offsiteSha256?: string;
  offsiteSizeBytes?: number;
  encryption?: "AES-256-GCM";
  offsiteVersionId?: string | null;
  offsiteError?: string;
};

export class DatabaseBackupScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private readonly intervalMs: number;
  private readonly retentionDays: number;
  private readonly lockStaleMs: number;
  private readonly enabled: boolean;

  constructor(private readonly options: DatabaseBackupSchedulerOptions) {
    this.intervalMs = Math.max(60 * 60 * 1000, Math.trunc(options.intervalMs || 24 * 60 * 60 * 1000));
    this.retentionDays = Math.max(1, Math.min(365, Math.trunc(options.retentionDays || 14)));
    this.lockStaleMs = Math.max(this.intervalMs, Math.trunc(options.lockStaleMs || 6 * 60 * 60 * 1000));
    this.enabled = options.enabled === true;
  }

  private log(event: Record<string, unknown>) {
    const record = { at: new Date().toISOString(), ...event };
    try {
      fs.mkdirSync(this.options.backupDir, { recursive: true, mode: 0o700 });
      const historyPath = path.join(this.options.backupDir, "backup-history.jsonl");
      try { fs.chmodSync(this.options.backupDir, 0o700); } catch {}
      try {
        if (fs.existsSync(historyPath) && fs.statSync(historyPath).size > 2 * 1024 * 1024) {
          const rotatedPath = historyPath + ".1";
          try { if (fs.existsSync(rotatedPath)) fs.unlinkSync(rotatedPath); } catch {}
          fs.renameSync(historyPath, rotatedPath);
        }
        fs.appendFileSync(historyPath, JSON.stringify(record) + "\n", { mode: 0o600 });
        try { fs.chmodSync(historyPath, 0o600); } catch {}
      } catch (historyError: any) {
        console.error("[DatabaseBackup] Could not persist local backup history:", historyError?.message || historyError);
      }
    } catch (directoryError: any) {
      console.error("[DatabaseBackup] Could not create local backup directory:", directoryError?.message || directoryError);
    }
    if (this.options.onLog) this.options.onLog(record);
    else console.log("[DatabaseBackup]", JSON.stringify(record));
  }

  isEnabled() {
    return this.enabled;
  }

  async getOperationalStatus() {
    const latest = await this.readLatestManifest();
    const historyPath = path.join(this.options.backupDir, "backup-history.jsonl");
    let recentHistory: Record<string, unknown>[] = [];
    try {
      if (fs.existsSync(historyPath)) {
        const lines = fs.readFileSync(historyPath, "utf8").trim().split("\n").filter(Boolean);
        recentHistory = lines.slice(-20).flatMap((line) => {
          try { return [JSON.parse(line) as Record<string, unknown>]; } catch { return []; }
        });
      }
    } catch {}
    return {
      enabled: this.enabled,
      intervalHours: this.intervalMs / (60 * 60 * 1000),
      retentionDays: this.retentionDays,
      latest: latest ? {
        createdAt: latest.createdAt,
        sizeBytes: latest.sizeBytes,
        integrity: latest.integrity,
        sha256: latest.sha256,
        offsiteStatus: latest.offsiteStatus,
        offsiteKey: latest.offsiteKey || null,
        offsiteError: latest.offsiteError || null,
      } : null,
      recentHistory,
    };
  }

  private acquireLock(): string | null {
    fs.mkdirSync(this.options.backupDir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(this.options.backupDir, 0o700);
    } catch {}
    const lockPath = path.join(this.options.backupDir, ".scheduler.lock");
    const payload = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() });
    try {
      const descriptor = fs.openSync(lockPath, "wx", 0o600);
      try {
        fs.writeFileSync(descriptor, payload, "utf8");
        fs.fsyncSync(descriptor);
      } finally {
        fs.closeSync(descriptor);
      }
      return lockPath;
    } catch (error: any) {
      if (error?.code !== "EEXIST") throw error;
      try {
        const age = Date.now() - fs.statSync(lockPath).mtimeMs;
        if (age <= this.lockStaleMs) return null;
        fs.unlinkSync(lockPath);
        const descriptor = fs.openSync(lockPath, "wx", 0o600);
        try {
          fs.writeFileSync(descriptor, payload, "utf8");
          fs.fsyncSync(descriptor);
        } finally {
          fs.closeSync(descriptor);
        }
        return lockPath;
      } catch {
        return null;
      }
    }
  }

  private async readLatestManifest(): Promise<BackupManifest | null> {
    const latestPath = path.join(this.options.backupDir, "latest.json");
    if (!fs.existsSync(latestPath)) return null;
    try {
      const manifest = JSON.parse(fs.readFileSync(latestPath, "utf8")) as BackupManifest;
      if (
        manifest.status !== "SUCCESS" ||
        manifest.integrity !== "ok" ||
        !manifest.backupFile ||
        !Number.isFinite(Date.parse(manifest.createdAt)) ||
        !/^[a-f0-9]{64}$/.test(String(manifest.sha256 || "")) ||
        !Number.isSafeInteger(Number(manifest.sizeBytes)) ||
        Number(manifest.sizeBytes) <= 0
      ) return null;
      const backupDir = path.resolve(this.options.backupDir);
      const backupPath = path.resolve(backupDir, manifest.backupFile);
      if (path.dirname(backupPath) !== backupDir || !fs.existsSync(backupPath)) return null;
      const stat = fs.lstatSync(backupPath);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== Number(manifest.sizeBytes)) return null;
      const actualHash = await hashFileSha256(backupPath);
      if (actualHash !== manifest.sha256) return null;
      return manifest;
    } catch {
      // A stale/corrupt manifest must never suppress creation of a fresh recovery point.
      return null;
    }
  }

  private writeManifestAtomic(manifest: BackupManifest) {
    const latestPath = path.join(this.options.backupDir, "latest.json");
    const temporary = path.join(this.options.backupDir, `.latest.${randomUUID()}.tmp`);
    fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    const descriptor = fs.openSync(temporary, "r");
    try { fs.fsyncSync(descriptor); } finally { fs.closeSync(descriptor); }
    fs.renameSync(temporary, latestPath);
  }

  private getOffsiteConfig(): { config: S3CompatibleBackupConfig | null; error?: string } {
    const endpoint = String(process.env.BACKUP_S3_ENDPOINT || "").trim();
    const bucket = String(process.env.BACKUP_S3_BUCKET || "").trim();
    const accessKeyId = String(process.env.BACKUP_S3_ACCESS_KEY_ID || "").trim();
    const secretAccessKey = String(process.env.BACKUP_S3_SECRET_ACCESS_KEY || "");
    const configuredCount = [endpoint, bucket, accessKeyId, secretAccessKey].filter(Boolean).length;
    if (configuredCount === 0) return { config: null };
    if (configuredCount !== 4) {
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

  private writeBackupSidecar(backupPath: string, manifest: BackupManifest) {
    const sidecar = backupPath + ".json";
    const temporary = sidecar + "." + randomUUID() + ".tmp";
    fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    try {
      fs.renameSync(temporary, sidecar);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch {}
      throw error;
    }
  }

  private applyRetention(currentBackup: string, nowMs: number) {
    const cutoff = nowMs - this.retentionDays * 24 * 60 * 60 * 1000;
    for (const entry of fs.readdirSync(this.options.backupDir, { withFileTypes: true })) {
      if (!entry.isFile() || !/^commerce-\d{8}T\d{6}Z-[a-f0-9]{8}\.db$/.test(entry.name)) continue;
      const fullPath = path.join(this.options.backupDir, entry.name);
      if (fullPath === currentBackup) continue;
      try {
        if (fs.statSync(fullPath).mtimeMs < cutoff) {
          fs.unlinkSync(fullPath);
          const manifestPath = fullPath + ".json";
          if (fs.existsSync(manifestPath)) fs.unlinkSync(manifestPath);
        }
      } catch (error: any) {
        this.log({ status: "RETENTION_WARNING", message: error?.message || String(error) });
      }
    }
  }

  async runIfDue(nowMs = Date.now(), force = false): Promise<BackupRunResult> {
    if (!this.enabled && !force) return { status: "DISABLED" };
    if (this.running) return { status: "LOCKED" };
    this.running = true;
    let lockPath: string | null = null;
    try {
      const latest = await this.readLatestManifest();
      if (!force && latest && nowMs - Date.parse(latest.createdAt) < this.intervalMs) {
        return { status: "NOT_DUE" };
      }
      lockPath = this.acquireLock();
      if (!lockPath) return { status: "LOCKED" };

      const databasePath = path.resolve(this.options.dbPath);
      if (!fs.existsSync(databasePath)) throw new Error("Configured commerce database is missing.");
      const stamp = new Date(nowMs).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
      const suffix = randomUUID().replace(/-/g, "").slice(0, 8);
      const backupFile = `commerce-${stamp}-${suffix}.db`;
      const backupPath = path.join(this.options.backupDir, backupFile);

      const database = new DatabaseSync(databasePath);
      try {
        database.exec("PRAGMA busy_timeout = 10000;");
        createConsistentBackup(database, backupPath);
      } finally {
        database.close();
      }
      const integrity = verifyDatabaseIntegrity(backupPath, true);
      if (!integrity.ok) {
        try { fs.unlinkSync(backupPath); } catch {}
        throw new Error(`Backup integrity check failed: ${integrity.result}`);
      }

      const stat = fs.statSync(backupPath);
      const offsiteSettings = this.getOffsiteConfig();
      const manifest: BackupManifest = {
        status: "SUCCESS",
        backupFile,
        createdAt: new Date(nowMs).toISOString(),
        sizeBytes: stat.size,
        integrity: "ok",
        sha256: await hashFileSha256(backupPath),
        retentionDays: this.retentionDays,
        storage: "LOCAL_PERSISTENT_DISK",
        offsiteStatus: offsiteSettings.error ? "FAILED" : "NOT_CONFIGURED",
        ...(offsiteSettings.error ? { offsiteError: offsiteSettings.error } : {}),
      };

      if (offsiteSettings.config) {
        const encryptedPath = path.join(this.options.backupDir, `.offsite-${randomUUID()}.enc`);
        try {
          const encrypted = await encryptBackupFile(backupPath, encryptedPath, String(process.env.BACKUP_ENCRYPTION_KEY || ""));
          const keyPrefix = new Date(nowMs).toISOString().slice(0, 7);
          const objectKey = `${keyPrefix}/${backupFile}.enc`;
          const uploaded = await uploadFileToS3CompatibleStorage(offsiteSettings.config, encryptedPath, objectKey, this.options.s3Fetch);
          manifest.offsiteStatus = "UPLOADED";
          manifest.offsiteKey = uploaded.objectKey;
          manifest.offsiteVersionId = uploaded.versionId;
          manifest.offsiteSha256 = encrypted.sha256;
          manifest.offsiteSizeBytes = encrypted.sizeBytes;
          manifest.encryption = "AES-256-GCM";
          this.writeBackupSidecar(backupPath, manifest);
          await uploadFileToS3CompatibleStorage(offsiteSettings.config, backupPath + ".json", objectKey + ".json", this.options.s3Fetch);
        } catch (error: any) {
          manifest.offsiteStatus = "FAILED";
          manifest.offsiteError = String(error?.message || error).replace(/\s+/g, " ").slice(0, 400);
          this.log({ status: "OFFSITE_UPLOAD_FAILED", backupFile, error: manifest.offsiteError });
          this.writeBackupSidecar(backupPath, manifest);
        } finally {
          try { if (fs.existsSync(encryptedPath)) fs.unlinkSync(encryptedPath); } catch {}
        }
      } else {
        this.writeBackupSidecar(backupPath, manifest);
      }

      this.writeManifestAtomic(manifest);
      if (manifest.offsiteStatus !== "FAILED") this.applyRetention(backupPath, nowMs);
      this.log({
        status: "SUCCESS",
        backupFile,
        sizeBytes: stat.size,
        integrity: "ok",
        storage: "LOCAL_PERSISTENT_DISK",
        offsiteStatus: manifest.offsiteStatus,
        ...(manifest.offsiteKey ? { offsiteKey: manifest.offsiteKey } : {}),
      });
      return {
        status: "SUCCESS",
        backupPath,
        sizeBytes: stat.size,
        manifestPath: path.join(this.options.backupDir, "latest.json"),
        offsiteStatus: manifest.offsiteStatus,
      };
    } catch (error: any) {
      const message = String(error?.message || error).replace(/\s+/g, " ").slice(0, 500);
      this.log({ status: "FAILED", error: message });
      return { status: "FAILED", error: message };
    } finally {
      if (lockPath) {
        try { fs.unlinkSync(lockPath); } catch {}
      }
      this.running = false;
    }
  }

  runNow() {
    return this.runIfDue(Date.now(), true);
  }

  start() {
    if (!this.enabled || this.timer) return;
    void this.runIfDue();
    this.timer = setInterval(() => { void this.runIfDue(); }, 15 * 60 * 1000);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

export function startDatabaseBackupScheduler() {
  const config = getDatabaseConfig();
  const enabled = process.env.DB_BACKUP_ENABLED === "true";
  const parseBoundedInteger = (value: string | undefined, fallback: number, min: number, max: number, name: string) => {
    const parsed = value === undefined || value === "" ? fallback : Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
      throw new Error(`${name} must be an integer between ${min} and ${max}.`);
    }
    return parsed;
  };

  const intervalHours = parseBoundedInteger(process.env.BACKUP_INTERVAL_HOURS, 24, 1, 168, "BACKUP_INTERVAL_HOURS");
  const retentionDays = parseBoundedInteger(process.env.BACKUP_RETENTION_DAYS, 14, 1, 365, "BACKUP_RETENTION_DAYS");
  const backupDir = path.resolve(
    process.env.BACKUP_LOCAL_DIR || path.join(config.dataDir, "backups")
  );
  const scheduler = new DatabaseBackupScheduler({
    dbPath: config.dbPath,
    backupDir,
    intervalMs: intervalHours * 60 * 60 * 1000,
    retentionDays,
    enabled,
  });

  sharedDatabaseBackupScheduler = scheduler;

  if (config.isProduction && !enabled) {
    console.warn("[DatabaseBackup] Automatic local backups are DISABLED. Set DB_BACKUP_ENABLED=true only after confirming persistent disk capacity and an independent offsite backup policy.");
  } else if (enabled) {
    const offsiteConfigured = ["BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"]
      .every((key) => Boolean(String(process.env[key] || "").trim()));
    console.log("[DatabaseBackup] Local persistent-disk backup scheduler enabled; offsite settings: " + (offsiteConfigured ? "PRESENT (upload will be verified at runtime)." : "NOT CONFIGURED."));
    scheduler.start();
  }

  return scheduler;
}

let sharedDatabaseBackupScheduler: DatabaseBackupScheduler | null = null;

export function getDatabaseBackupScheduler() {
  return sharedDatabaseBackupScheduler;
}
