import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createConsistentBackup, getDatabaseConfig, verifyDatabaseIntegrity } from "../dbConfig";

export type BackupRunResult =
  | { status: "DISABLED" | "NOT_DUE" | "LOCKED" }
  | { status: "SUCCESS"; backupPath: string; sizeBytes: number; manifestPath: string }
  | { status: "FAILED"; error: string };

export interface DatabaseBackupSchedulerOptions {
  dbPath: string;
  backupDir: string;
  intervalMs?: number;
  retentionDays?: number;
  lockStaleMs?: number;
  enabled?: boolean;
  onLog?: (event: Record<string, unknown>) => void;
}

type BackupManifest = {
  status: "SUCCESS";
  backupFile: string;
  createdAt: string;
  sizeBytes: number;
  integrity: "ok";
  retentionDays: number;
  storage: "LOCAL_PERSISTENT_DISK";
  offsiteStatus: "NOT_CONFIGURED";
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
    if (this.options.onLog) this.options.onLog(event);
    else console.log("[DatabaseBackup]", JSON.stringify(event));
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

  private readLatestManifest(): BackupManifest | null {
    const latestPath = path.join(this.options.backupDir, "latest.json");
    if (!fs.existsSync(latestPath)) return null;
    try {
      const manifest = JSON.parse(fs.readFileSync(latestPath, "utf8")) as BackupManifest;
      if (
        manifest.status !== "SUCCESS" ||
        manifest.integrity !== "ok" ||
        !manifest.backupFile ||
        !Number.isFinite(Date.parse(manifest.createdAt))
      ) return null;
      const backupPath = path.resolve(this.options.backupDir, manifest.backupFile);
      if (path.dirname(backupPath) !== path.resolve(this.options.backupDir) || !fs.existsSync(backupPath)) return null;
      return manifest;
    } catch {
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

  runIfDue(nowMs = Date.now()): BackupRunResult {
    if (!this.enabled) return { status: "DISABLED" };
    if (this.running) return { status: "LOCKED" };
    this.running = true;
    let lockPath: string | null = null;
    try {
      const latest = this.readLatestManifest();
      if (latest && nowMs - Date.parse(latest.createdAt) < this.intervalMs) {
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
      const manifest: BackupManifest = {
        status: "SUCCESS",
        backupFile,
        createdAt: new Date(nowMs).toISOString(),
        sizeBytes: stat.size,
        integrity: "ok",
        retentionDays: this.retentionDays,
        storage: "LOCAL_PERSISTENT_DISK",
        offsiteStatus: "NOT_CONFIGURED",
      };
      fs.writeFileSync(backupPath + ".json", JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
      this.writeManifestAtomic(manifest);
      this.applyRetention(backupPath, nowMs);
      this.log({ status: "SUCCESS", backupFile, sizeBytes: stat.size, integrity: "ok", storage: "LOCAL_PERSISTENT_DISK", offsiteStatus: "NOT_CONFIGURED" });
      return { status: "SUCCESS", backupPath, sizeBytes: stat.size, manifestPath: path.join(this.options.backupDir, "latest.json") };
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

  start() {
    if (!this.enabled || this.timer) return;
    this.runIfDue();
    this.timer = setInterval(() => { this.runIfDue(); }, 15 * 60 * 1000);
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

  if (config.isProduction && !enabled) {
    console.warn("[DatabaseBackup] Automatic local backups are DISABLED. Set DB_BACKUP_ENABLED=true only after confirming persistent disk capacity and an independent offsite backup policy.");
  } else if (enabled) {
    console.log("[DatabaseBackup] Local persistent-disk backup scheduler enabled; offsite backup remains NOT CONFIGURED.");
    scheduler.start();
  }

  return scheduler;
}
