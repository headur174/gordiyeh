import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

type LockRecord = { pid: number; host: string; token: string; createdAt: string };

function pause(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error: any) {
    return error?.code === "EPERM";
  }
}

/**
 * Serializes every mutation inside UPLOADS_DIR with the full-store snapshot.
 * The lock lives beside the directory, so it is never included in the archive.
 * A lock is reclaimed only when its owning process is confirmed dead.
 */
export async function withUploadsDirectoryLock<T>(
  uploadsDirectory: string,
  operation: () => Promise<T> | T,
  options: { waitTimeoutMs?: number; retryMs?: number } = {}
): Promise<T> {
  const root = path.resolve(uploadsDirectory);
  const lockPath = root + ".gordiyeh-write.lock";
  const token = crypto.randomUUID();
  const timeoutMs = Math.max(1_000, options.waitTimeoutMs ?? 30 * 60 * 1000);
  const retryMs = Math.max(10, options.retryMs ?? 40);
  const deadline = Date.now() + timeoutMs;
  let descriptor: number | null = null;

  fs.mkdirSync(path.dirname(root), { recursive: true, mode: 0o700 });

  while (descriptor === null) {
    try {
      descriptor = fs.openSync(lockPath, "wx", 0o600);
      const record: LockRecord = { pid: process.pid, host: os.hostname(), token, createdAt: new Date().toISOString() };
      fs.writeFileSync(descriptor, JSON.stringify(record), "utf8");
      fs.fsyncSync(descriptor);
    } catch (error: any) {
      if (descriptor !== null) {
        try { fs.closeSync(descriptor); } catch {}
        descriptor = null;
        try { fs.unlinkSync(lockPath); } catch {}
      }
      if (error?.code !== "EEXIST") throw error;

      let stale = false;
      let observed = "";
      try {
        observed = fs.readFileSync(lockPath, "utf8");
        const record = JSON.parse(observed) as Partial<LockRecord>;
        const ageMs = Date.now() - Date.parse(String(record.createdAt || ""));
        if (record.host === os.hostname() && Number.isSafeInteger(record.pid) && Number(record.pid) > 0) {
          stale = !processIsAlive(Number(record.pid));
        } else {
          // A PID from another Liara container is in a different PID namespace.
          // Reclaim a foreign-host/malformed lock only after a conservative 24h lease.
          const stat = fs.statSync(lockPath);
          stale = Date.now() - stat.mtimeMs > 6 * 60 * 60 * 1000 ||
            (Number.isFinite(ageMs) && ageMs > 6 * 60 * 60 * 1000);
        }
      } catch {
        try { stale = Date.now() - fs.statSync(lockPath).mtimeMs > 60 * 60 * 1000; } catch {}
      }

      if (stale) {
        try {
          if (fs.readFileSync(lockPath, "utf8") === observed) fs.unlinkSync(lockPath);
        } catch {}
        continue;
      }

      if (Date.now() >= deadline) {
        throw new Error("Uploads are busy with another write or backup operation; retry after it completes.");
      }
      await pause(retryMs);
    }
  }

  const heartbeat = setInterval(() => {
    try {
      const current = JSON.parse(fs.readFileSync(lockPath, "utf8")) as Partial<LockRecord>;
      if (current.token === token && current.pid === process.pid && current.host === os.hostname()) {
        const now = new Date();
        fs.utimesSync(lockPath, now, now);
      }
    } catch {}
  }, 60 * 1000);
  heartbeat.unref?.();

  try {
    return await operation();
  } finally {
    clearInterval(heartbeat);
    if (descriptor !== null) {
      try { fs.closeSync(descriptor); } catch {}
    }
    try {
      const current = JSON.parse(fs.readFileSync(lockPath, "utf8")) as Partial<LockRecord>;
      if (current.token === token && current.pid === process.pid && current.host === os.hostname()) fs.unlinkSync(lockPath);
    } catch {}
  }
}
