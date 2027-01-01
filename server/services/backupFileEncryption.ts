import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MAGIC = Buffer.from("GORDIYEH1", "ascii");
const IV_BYTES = 12, TAG_BYTES = 16, HEADER_BYTES = MAGIC.length + IV_BYTES;
function parseKey(value: string): Buffer {
  if (!/^[a-f0-9]{64}$/i.test(String(value || ""))) throw new Error("BACKUP_ENCRYPTION_KEY must be a 64-character hexadecimal AES-256 key.");
  return Buffer.from(value, "hex");
}
function syncFile(file: string) {
  const fd = fs.openSync(file, "r");
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
async function hashFile(file: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}
export async function encryptBackupFile(sourcePath: string, destinationPath: string, keyHex: string): Promise<{ sizeBytes: number; sha256: string }> {
  const key = parseKey(keyHex), source = path.resolve(sourcePath), destination = path.resolve(destinationPath);
  if (source === destination) throw new Error("Backup encryption source and destination must differ.");
  const sourceStat = fs.lstatSync(source);
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) throw new Error("Backup encryption source must be a regular file.");
  try {
    fs.lstatSync(destination);
    throw new Error("Encrypted backup destination already exists; refusing to overwrite.");
  } catch (error: any) { if (error?.code !== "ENOENT") throw error; }
  const directory = path.dirname(destination);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${path.basename(destination)}.${crypto.randomUUID()}.tmp`);
  const iv = crypto.randomBytes(IV_BYTES), cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  async function* chunks() {
    yield Buffer.concat([MAGIC, iv]);
    for await (const chunk of fs.createReadStream(source)) {
      const encrypted = cipher.update(chunk as Buffer);
      if (encrypted.length) yield encrypted;
    }
    const final = cipher.final();
    if (final.length) yield final;
    yield cipher.getAuthTag();
  }
  try {
    await pipeline(Readable.from(chunks()), fs.createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
    fs.chmodSync(temporary, 0o600);
    syncFile(temporary);
    fs.linkSync(temporary, destination);
    try { fs.unlinkSync(temporary); } catch {}
    return { sizeBytes: fs.statSync(destination).size, sha256: await hashFile(destination) };
  } catch (error: any) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    throw new Error(`Backup encryption failed: ${String(error?.message || error).replace(/\s+/g, " ").slice(0, 500)}`);
  }
}
export async function decryptBackupFile(encryptedPath: string, destinationPath: string, keyHex: string): Promise<void> {
  const key = parseKey(keyHex), source = path.resolve(encryptedPath), destination = path.resolve(destinationPath);
  if (source === destination) throw new Error("Encrypted backup source and destination must differ.");
  const sourceStat = fs.lstatSync(source);
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink() || sourceStat.size < HEADER_BYTES + TAG_BYTES) throw new Error("Encrypted backup is missing or has an invalid file format.");
  try {
    fs.lstatSync(destination);
    throw new Error("Decrypted backup destination already exists; refusing to overwrite.");
  } catch (error: any) { if (error?.code !== "ENOENT") throw error; }
  const handle = await fs.promises.open(source, "r");
  const header = Buffer.alloc(HEADER_BYTES), tag = Buffer.alloc(TAG_BYTES);
  try {
    const h = await handle.read(header, 0, HEADER_BYTES, 0);
    const t = await handle.read(tag, 0, TAG_BYTES, sourceStat.size - TAG_BYTES);
    if (h.bytesRead !== HEADER_BYTES || t.bytesRead !== TAG_BYTES || !header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Encrypted backup header is invalid.");
  } finally { await handle.close(); }
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, header.subarray(MAGIC.length));
  decipher.setAuthTag(tag);
  const directory = path.dirname(destination);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${path.basename(destination)}.${crypto.randomUUID()}.tmp`);
  async function* chunks() {
    if (sourceStat.size > HEADER_BYTES + TAG_BYTES) {
      for await (const chunk of fs.createReadStream(source, { start: HEADER_BYTES, end: sourceStat.size - TAG_BYTES - 1 })) {
        const plain = decipher.update(chunk as Buffer);
        if (plain.length) yield plain;
      }
    }
    const final = decipher.final();
    if (final.length) yield final;
  }
  try {
    await pipeline(Readable.from(chunks()), fs.createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
    fs.chmodSync(temporary, 0o600);
    syncFile(temporary);
    fs.linkSync(temporary, destination);
    try { fs.unlinkSync(temporary); } catch {}
  } catch (error: any) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch {}
    throw new Error(`Backup decryption/authentication failed: ${String(error?.message || error).replace(/\s+/g, " ").slice(0, 500)}`);
  }
}
