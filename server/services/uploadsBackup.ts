import crypto from "node:crypto";
import fs, { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { createGzip, createGunzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import type { FileHandle } from "node:fs/promises";
import type { DatabaseSync } from "node:sqlite";
import { createConsistentBackup } from "../dbConfig";
import { withUploadsDirectoryLock } from "./uploadsDirectoryLock";
import {
  assertBackupDiskCapacity,
  assertFullStoreBackupDiskCapacity,
  assertUploadsFileWithinLimits,
  estimateBackupAdditionalBytes,
  hasOffsiteBackupConfigured,
  readUploadsBackupLimits,
  type UploadsBackupLimits,
} from "./backupCapacity";

const MAGIC = Buffer.from("GORDIYEH-UPLOADS-V1\n", "ascii");
const MAX_HEADER_BYTES = 64 * 1024;

export interface UploadsArchiveResult {
  archiveFile: string;
  archiveSizeBytes: number;
  archiveSha256: string;
  fileCount: number;
  totalBytes: number;
}

async function hashFile(filePath: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}
function syncFile(filePath: string) {
  const fd = fs.openSync(filePath, "r");
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function syncDirectory(directory: string) {
  try {
    const fd = fs.openSync(directory, "r");
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  } catch { /* Directory fsync is not supported on every platform. */ }
}

async function* walkFiles(
  directory: string,
  relative: string,
  counts: { fileCount: number; totalBytes: number },
  limits: UploadsBackupLimits
): AsyncGenerator<{ relativePath: string; fullPath: string; stat: fs.Stats }> {
  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, "en"));
  for (const entry of entries) {
    const relativePath = relative ? relative + "/" + entry.name : entry.name;
    if (!relativePath || relativePath.startsWith("/") || relativePath.includes("\\") ||
        relativePath.includes("\0") ||
        relativePath.split("/").some((part) => !part || part === "." || part === "..")) {
      throw new Error("Uploads contains a path that cannot be safely archived.");
    }
    const fullPath = path.join(directory, entry.name);
    const stat = await fs.promises.lstat(fullPath);
    if (stat.isSymbolicLink()) throw new Error("Uploads backup refuses symbolic links: " + relativePath);
    if (stat.isDirectory()) {
      yield* walkFiles(fullPath, relativePath, counts, limits);
      continue;
    }
    if (!stat.isFile()) throw new Error("Uploads backup refuses non-regular files: " + relativePath);
    assertUploadsFileWithinLimits(relativePath, stat.size, counts, limits);
    yield { relativePath, fullPath, stat };
  }
}

async function* buildArchive(
  uploadsDirectory: string,
  counts: { fileCount: number; totalBytes: number },
  limits: UploadsBackupLimits
): AsyncGenerator<Buffer> {
  yield MAGIC;
  for await (const entry of walkFiles(uploadsDirectory, "", counts, limits)) {
    const digest = await hashFile(entry.fullPath);
    const header = Buffer.from(JSON.stringify({
      path: entry.relativePath,
      size: entry.stat.size,
      sha256: digest,
      executable: (entry.stat.mode & 0o111) !== 0,
    }), "utf8");
    if (header.length > MAX_HEADER_BYTES) throw new Error("Uploads archive metadata header is too large.");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(header.length, 0);
    yield length;
    yield header;

    const streamedHash = crypto.createHash("sha256");
    let readBytes = 0;
    for await (const part of createReadStream(entry.fullPath)) {
      const chunk = Buffer.from(part as Buffer);
      readBytes += chunk.length;
      streamedHash.update(chunk);
      yield chunk;
    }
    if (readBytes !== entry.stat.size || streamedHash.digest("hex") !== digest) {
      throw new Error("Uploads file changed while being backed up: " + entry.relativePath);
    }
    const after = await fs.promises.lstat(entry.fullPath);
    if (after.isSymbolicLink() || !after.isFile() || after.dev !== entry.stat.dev ||
        after.ino !== entry.stat.ino || after.size !== entry.stat.size ||
        after.mtimeMs !== entry.stat.mtimeMs) {
      throw new Error("Uploads file changed during backup: " + entry.relativePath);
    }
  }
  yield Buffer.alloc(4);
}

async function createArchiveWithinLock(uploadsDirectory: string, archivePath: string): Promise<UploadsArchiveResult> {
  const root = path.resolve(uploadsDirectory);
  let stat: fs.Stats | null = null;
  try { stat = await fs.promises.lstat(root); } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }
  if (!stat) await fs.promises.mkdir(root, { recursive: true, mode: 0o700 });
  else if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("UPLOADS_DIR must be a real directory, not a symlink.");

  const destination = path.resolve(archivePath);
  if (destination.startsWith(root + path.sep)) throw new Error("Uploads archive must be stored outside UPLOADS_DIR.");
  const parent = path.dirname(destination);
  await fs.promises.mkdir(parent, { recursive: true, mode: 0o700 });
  try {
    await fs.promises.lstat(destination);
    throw new Error("Uploads backup target already exists; refusing to overwrite it.");
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }

  const temporary = path.join(parent, "." + path.basename(destination) + "." + crypto.randomUUID() + ".tmp");
  const limits = readUploadsBackupLimits();
  const scanned = { fileCount: 0, totalBytes: 0 };
  for await (const _entry of walkFiles(root, "", scanned, limits)) { /* Validate the complete input before writing. */ }
  await assertBackupDiskCapacity(parent, estimateBackupAdditionalBytes(0, scanned.totalBytes, false, scanned.fileCount));
  const counts = { fileCount: 0, totalBytes: 0 };
  try {
    await pipeline(Readable.from(buildArchive(root, counts, limits)), createGzip({ level: 6 }),
      createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
    if (counts.fileCount !== scanned.fileCount || counts.totalBytes !== scanned.totalBytes) {
      throw new Error("Uploads directory changed after disk-capacity preflight; retry the backup.");
    }
    await fs.promises.chmod(temporary, 0o600);
    syncFile(temporary);
    await fs.promises.link(temporary, destination);
    await fs.promises.unlink(temporary);
    syncDirectory(parent);
    const finalStat = await fs.promises.stat(destination);
    return {
      archiveFile: path.basename(destination),
      archiveSizeBytes: finalStat.size,
      archiveSha256: await hashFile(destination),
      fileCount: counts.fileCount,
      totalBytes: counts.totalBytes,
    };
  } catch (error: any) {
    try { if (fs.existsSync(temporary)) await fs.promises.unlink(temporary); } catch {}
    throw new Error("Uploads backup failed: " + String(error?.message || error).replace(/\s+/g, " ").slice(0, 700));
  }
}

export async function createUploadsBackupArchive(uploadsDirectory: string, archivePath: string): Promise<UploadsArchiveResult> {
  return withUploadsDirectoryLock(uploadsDirectory, () => createArchiveWithinLock(uploadsDirectory, archivePath));
}

export async function createFullStoreBackup(
  database: DatabaseSync,
  uploadsDirectory: string,
  databaseBackupPath: string,
  uploadsArchivePath: string
): Promise<UploadsArchiveResult> {
  const uploadsRoot = path.resolve(uploadsDirectory);
  for (const outputPath of [databaseBackupPath, uploadsArchivePath].map((value) => path.resolve(value))) {
    if (outputPath === uploadsRoot || outputPath.startsWith(uploadsRoot + path.sep) ||
        uploadsRoot.startsWith(outputPath + path.sep)) {
      throw new Error("Full-store backup files must be stored outside UPLOADS_DIR and its parent tree.");
    }
  }
  if (path.resolve(databaseBackupPath) === path.resolve(uploadsArchivePath)) {
    throw new Error("Database and uploads backup files must use separate paths.");
  }
  return withUploadsDirectoryLock(uploadsDirectory, async () => {
    let dbCreated = false;
    try {
      const uploadsRootStat = await fs.promises.lstat(uploadsRoot).catch((error: any) => {
        if (error?.code === "ENOENT") return null;
        throw error;
      });
      if (uploadsRootStat && (!uploadsRootStat.isDirectory() || uploadsRootStat.isSymbolicLink())) {
        throw new Error("UPLOADS_DIR must be a real directory, not a symlink.");
      }
      if (!uploadsRootStat) await fs.promises.mkdir(uploadsRoot, { recursive: true, mode: 0o700 });
      const limits = readUploadsBackupLimits();
      const scanned = { fileCount: 0, totalBytes: 0 };
      for await (const _entry of walkFiles(uploadsRoot, "", scanned, limits)) { /* Validate before creating the DB snapshot. */ }
      const pageCount = Number((database.prepare("PRAGMA page_count").get() as any)?.page_count || 0);
      const pageSize = Number((database.prepare("PRAGMA page_size").get() as any)?.page_size || 0);
      const databaseBytes = pageCount * pageSize;
      if (!Number.isSafeInteger(databaseBytes) || databaseBytes < 0) {
        throw new Error("Could not estimate the SQLite backup size safely.");
      }
      await assertFullStoreBackupDiskCapacity(
        databaseBackupPath,
        uploadsArchivePath,
        databaseBytes,
        scanned.totalBytes,
        hasOffsiteBackupConfigured(),
        scanned.fileCount
      );
      createConsistentBackup(database, databaseBackupPath);
      dbCreated = true;
      return await createArchiveWithinLock(uploadsDirectory, uploadsArchivePath);
    } catch (error) {
      if (dbCreated) {
        try { await fs.promises.unlink(databaseBackupPath); } catch {}
      }
      throw error;
    }
  });
}

class BufferReader {
  private iterator: AsyncIterator<Buffer>;
  private chunks: Buffer[] = [];
  private available = 0;
  private ended = false;
  constructor(stream: AsyncIterable<Buffer>) { this.iterator = stream[Symbol.asyncIterator](); }
  private async fill(size: number) {
    while (this.available < size && !this.ended) {
      const item = await this.iterator.next();
      if (item.done) { this.ended = true; break; }
      const chunk = Buffer.from(item.value);
      if (chunk.length) { this.chunks.push(chunk); this.available += chunk.length; }
    }
  }
  async readExactly(size: number): Promise<Buffer | null> {
    if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid archive read length.");
    await this.fill(size);
    if (this.available < size) {
      if (!this.available && this.ended) return null;
      throw new Error("Uploads archive is truncated.");
    }
    const output = Buffer.allocUnsafe(size);
    let offset = 0;
    while (offset < size) {
      const first = this.chunks[0];
      const take = Math.min(first.length, size - offset);
      first.copy(output, offset, 0, take);
      offset += take;
      this.available -= take;
      if (take === first.length) this.chunks.shift();
      else this.chunks[0] = first.subarray(take);
    }
    return output;
  }
}

function validateArchivePath(value: string): string {
  if (!value || value.includes("\0") || value.includes("\\") || value.startsWith("/") || /^[a-zA-Z]:/.test(value)) {
    throw new Error("Uploads archive contains an absolute or invalid path.");
  }
  const parts = value.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) {
    throw new Error("Uploads archive contains path traversal or an empty path component.");
  }
  return parts.join("/");
}
async function writeAll(handle: FileHandle, data: Buffer) {
  let offset = 0;
  while (offset < data.length) {
    const result = await handle.write(data, offset, data.length - offset, null);
    if (!result.bytesWritten) throw new Error("Unable to write restored upload file.");
    offset += result.bytesWritten;
  }
}

async function extractArchive(archivePath: string, destination: string, limits: UploadsBackupLimits): Promise<{ fileCount: number; totalBytes: number }> {
  const gunzip = createGunzip();
  const source = createReadStream(archivePath);
  source.pipe(gunzip);
  const reader = new BufferReader(gunzip as AsyncIterable<Buffer>);
  const seen = new Set<string>();
  let fileCount = 0;
  let totalBytes = 0;
  try {
    const magic = await reader.readExactly(MAGIC.length);
    if (!magic?.equals(MAGIC)) throw new Error("Uploads archive format/version is not supported.");
    while (true) {
      const lengthBytes = await reader.readExactly(4);
      if (!lengthBytes) throw new Error("Uploads archive is missing its end marker.");
      const headerLength = lengthBytes.readUInt32BE(0);
      if (headerLength === 0) break;
      if (headerLength > MAX_HEADER_BYTES) throw new Error("Uploads archive metadata header is too large.");
      const header = await reader.readExactly(headerLength);
      if (!header) throw new Error("Uploads archive metadata is truncated.");
      let record: any;
      try { record = JSON.parse(header.toString("utf8")); } catch {
        throw new Error("Uploads archive metadata is invalid.");
      }
      if (!record || typeof record.path !== "string" ||
          !Number.isSafeInteger(record.size) || record.size < 0 ||
          !/^[a-f0-9]{64}$/.test(String(record.sha256 || "")) ||
          typeof record.executable !== "boolean") {
        throw new Error("Uploads archive contains an invalid file record.");
      }
      const relativePath = validateArchivePath(record.path);
      if (seen.has(relativePath)) throw new Error("Uploads archive contains a duplicate path.");
      seen.add(relativePath);
      const counts = { fileCount, totalBytes };
      assertUploadsFileWithinLimits(relativePath, record.size, counts, limits);
      fileCount = counts.fileCount;
      totalBytes = counts.totalBytes;
      const target = path.resolve(destination, ...relativePath.split("/"));
      if (!target.startsWith(path.resolve(destination) + path.sep)) throw new Error("Uploads archive entry escaped the staging directory.");
      await fs.promises.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      const handle = await fs.promises.open(target, "wx", record.executable ? 0o700 : 0o600);
      const digest = crypto.createHash("sha256");
      try {
        let remaining = record.size;
        while (remaining > 0) {
          const chunk = await reader.readExactly(Math.min(64 * 1024, remaining));
          if (!chunk) throw new Error("Uploads archive file payload is truncated.");
          digest.update(chunk);
          await writeAll(handle, chunk);
          remaining -= chunk.length;
        }
        await handle.sync();
      } finally { await handle.close(); }
      if (digest.digest("hex") !== record.sha256) throw new Error("Uploads archive file SHA-256 mismatch: " + relativePath);
    }
    if (await reader.readExactly(1)) throw new Error("Uploads archive has unexpected trailing data.");
    return { fileCount, totalBytes };
  } catch (error) {
    source.destroy();
    gunzip.destroy();
    throw error;
  }
}

export async function restoreUploadsBackupArchive(
  archivePath: string,
  destinationDirectory: string,
  expected?: { fileCount?: number; totalBytes?: number }
): Promise<{ fileCount: number; totalBytes: number }> {
  const source = path.resolve(archivePath);
  const destination = path.resolve(destinationDirectory);
  if (source === destination || destination.startsWith(source + path.sep)) throw new Error("Uploads archive and restore destination must be separate paths.");
  const sourceStat = await fs.promises.lstat(source);
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) throw new Error("Uploads archive source must be a regular file.");
  const parent = path.dirname(destination);
  await fs.promises.mkdir(parent, { recursive: true, mode: 0o700 });
  if (expected?.totalBytes !== undefined) {
    await assertBackupDiskCapacity(parent, estimateBackupAdditionalBytes(0, expected.totalBytes, false, expected.fileCount || 0));
  }
  const temporary = path.join(parent, "." + path.basename(destination) + "." + crypto.randomUUID() + ".extract");
  await fs.promises.mkdir(temporary, { recursive: false, mode: 0o700 });
  try {
    const restored = await extractArchive(source, temporary, readUploadsBackupLimits());
    if ((expected?.fileCount !== undefined && restored.fileCount !== expected.fileCount) ||
        (expected?.totalBytes !== undefined && restored.totalBytes !== expected.totalBytes)) {
      throw new Error("Restored uploads file count/size does not match the backup manifest.");
    }
    await fs.promises.mkdir(destination, { recursive: false, mode: 0o700 });
    try {
      for (const entry of await fs.promises.readdir(temporary)) {
        await fs.promises.rename(path.join(temporary, entry), path.join(destination, entry));
      }
      await fs.promises.rmdir(temporary);
      syncDirectory(parent);
    } catch (error) {
      await fs.promises.rm(destination, { recursive: true, force: true });
      throw error;
    }
    return restored;
  } catch (error) {
    await fs.promises.rm(temporary, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

export async function sha256UploadsArchive(filePath: string): Promise<string> {
  return hashFile(filePath);
}