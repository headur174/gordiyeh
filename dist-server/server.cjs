var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express4 = __toESM(require("express"), 1);
var import_node_http = __toESM(require("node:http"), 1);
var import_path3 = __toESM(require("path"), 1);
var import_fs3 = __toESM(require("fs"), 1);
var import_node_zlib = __toESM(require("node:zlib"), 1);
var import_dotenv = __toESM(require("dotenv"), 1);
var import_vite = require("vite");

// server/routes/v1Router.ts
var import_express3 = __toESM(require("express"), 1);
var import_crypto = __toESM(require("crypto"), 1);
var import_fs2 = __toESM(require("fs"), 1);
var import_path2 = __toESM(require("path"), 1);

// server/db.ts
var import_node_sqlite2 = require("node:sqlite");

// server/cryptoVault.ts
var import_node_crypto = __toESM(require("node:crypto"), 1);
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var KEY_DIR = process.env.COMMERCE_DB_PATH ? import_node_path.default.dirname(import_node_path.default.resolve(process.env.COMMERCE_DB_PATH)) : import_node_path.default.join(process.cwd(), "data");
var KEY_FILE = import_node_path.default.join(KEY_DIR, ".master_vault.key");
var DEFAULT_LEGACY_SEED = "commerce_os_master_vault_key_2323ef3b_ed70_4301_a9a9_929b2fdef520_production_v1";
var BANNED_PRODUCTION_KEYS = /* @__PURE__ */ new Set([
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "0000000000000000000000000000000000000000000000000000000000000000",
  "1111111111111111111111111111111111111111111111111111111111111111",
  "your-secure-production-vault-encryption-key-min-32-chars",
  "commerce_os_master_vault_key_2323ef3b_ed70_4301_a9a9_929b2fdef520_production_v1",
  "01234567890123456789012345678901"
]);
function parseAndValidateKey(rawKey) {
  if (Buffer.isBuffer(rawKey)) {
    if (rawKey.length !== 32) {
      throw new Error(`Invalid encryption key: raw Buffer must be exactly 32 bytes (got ${rawKey.length} bytes).`);
    }
    return rawKey;
  }
  const trimmed = rawKey.trim();
  if (BANNED_PRODUCTION_KEYS.has(trimmed.toLowerCase())) {
    throw new Error(
      "SECURITY ERROR: The provided DB_ENCRYPTION_KEY is a known insecure placeholder/example key and is strictly banned."
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  if (trimmed.length >= 32) {
    return import_node_crypto.default.scryptSync(trimmed, "commerce_os_master_salt_2026", 32);
  }
  throw new Error(
    `Invalid DB_ENCRYPTION_KEY: Must be either a 64-character hex string (32 raw bytes generated via 'openssl rand -hex 32') or a high-entropy passphrase of at least 32 characters (got ${trimmed.length} characters).`
  );
}
function initKeyStore() {
  const keys = /* @__PURE__ */ new Map();
  let activeKid = "k1";
  const envKey = process.env.DB_ENCRYPTION_KEY?.trim();
  if (envKey) {
    const keyBuf = parseAndValidateKey(envKey);
    activeKid = process.env.DB_ENCRYPTION_KEY_ID || "k_env";
    keys.set(activeKid, keyBuf);
  }
  const envKeyring = process.env.DB_ENCRYPTION_KEYRING?.trim();
  if (envKeyring) {
    try {
      const parsedRing = JSON.parse(envKeyring);
      if (parsedRing && typeof parsedRing === "object") {
        for (const [kid, rawKey] of Object.entries(parsedRing)) {
          if (typeof rawKey === "string" && rawKey.trim() !== "") {
            keys.set(kid, parseAndValidateKey(rawKey));
          }
        }
      }
    } catch (err) {
      throw new Error(`Invalid DB_ENCRYPTION_KEYRING JSON: ${err?.message || err}`);
    }
  }
  const isProduction2 = process.env.NODE_ENV === "production";
  if (!import_node_fs.default.existsSync(KEY_DIR)) {
    try {
      import_node_fs.default.mkdirSync(KEY_DIR, { recursive: true });
    } catch {
    }
  }
  let fileKey = null;
  if (import_node_fs.default.existsSync(KEY_FILE)) {
    try {
      const raw = import_node_fs.default.readFileSync(KEY_FILE, "utf-8").trim();
      if (raw.length === 64 && /^[0-9a-fA-F]{64}$/.test(raw) && !BANNED_PRODUCTION_KEYS.has(raw.toLowerCase())) {
        const candidate = Buffer.from(raw, "hex");
        const legacyFallback = import_node_crypto.default.scryptSync(DEFAULT_LEGACY_SEED, "commerce_os_master_salt_2026", 32);
        if (!isProduction2 || !import_node_crypto.default.timingSafeEqual(candidate, legacyFallback)) {
          fileKey = candidate;
          if (!keys.has("k1")) {
            keys.set("k1", fileKey);
          }
        }
      }
    } catch {
    }
  }
  const persistKeyFile = (hexKey) => {
    try {
      import_node_fs.default.writeFileSync(KEY_FILE, hexKey, { mode: 384 });
      try {
        const rootStat = import_node_fs.default.statSync(process.cwd());
        if (typeof process.getuid === "function" && process.getuid() === 0 && rootStat.uid !== 0) {
          import_node_fs.default.chownSync(KEY_FILE, rootStat.uid, rootStat.gid);
        }
      } catch {
      }
    } catch {
    }
  };
  const resolvedDbPath = process.env.COMMERCE_DB_PATH ? import_node_path.default.resolve(process.env.COMMERCE_DB_PATH) : import_node_path.default.join(process.cwd(), "data", "commerce.db");
  const existingDbExists = import_node_fs.default.existsSync(resolvedDbPath);
  if (!envKey && keys.size === 0) {
    if (isProduction2) {
      console.warn(
        "[CryptoVault] DB_ENCRYPTION_KEY is not configured; generating a fresh 256-bit random encryption key. Set a persistent 64-char hex DB_ENCRYPTION_KEY in environment secrets to preserve encrypted records across Cloud Run revisions."
      );
      const randomProdKey = import_node_crypto.default.randomBytes(32);
      keys.set("k_auto", randomProdKey);
      if (!keys.has("k1")) {
        keys.set("k1", randomProdKey);
      }
      activeKid = "k_auto";
      persistKeyFile(randomProdKey.toString("hex"));
    } else {
      if (existingDbExists && process.env.NODE_ENV !== "test") {
        console.warn(
          "[CryptoVault] Existing database detected without DB_ENCRYPTION_KEY; refusing to auto-generate a random replacement key."
        );
      }
      const fallbackKey = import_node_crypto.default.scryptSync(DEFAULT_LEGACY_SEED, "commerce_os_master_salt_2026", 32);
      keys.set("k_fallback", fallbackKey);
      if (!keys.has("k1")) {
        keys.set("k1", fallbackKey);
      }
      if (!fileKey && !existingDbExists) {
        persistKeyFile(fallbackKey.toString("hex"));
      }
    }
  }
  if (!keys.has(activeKid)) {
    activeKid = keys.keys().next().value || "k1";
  }
  return { activeKid, keys };
}
var keyStore = initKeyStore();
var ACTIVE_KEY = keyStore.keys.get(keyStore.activeKid);
var BLIND_INDEX_SALT = import_node_crypto.default.scryptSync(ACTIVE_KEY, "blind_index_salt_v1", 32);
var DecryptionError = class extends Error {
  constructor(message, code = "AUTH_TAG_FAILED") {
    super(message);
    this.code = code;
    this.name = "DecryptionError";
  }
};
var CryptoVault = {
  /**
   * Returns current active Key ID
   */
  getActiveKeyId() {
    return keyStore.activeKid;
  },
  /**
   * Registers a secondary key in memory (e.g. for rotation or multi-key transition)
   */
  registerKey(kid, keyBufferOrSecret, makeActive = false) {
    const buf = parseAndValidateKey(keyBufferOrSecret);
    keyStore.keys.set(kid, buf);
    if (makeActive) {
      keyStore.activeKid = kid;
    }
  },
  /**
   * Encrypt arbitrary string with AES-256-GCM.
   * Format: enc:v2:<kid>:<iv_hex>:<auth_tag_hex>:<ciphertext_hex>
   */
  encryptString(plaintext) {
    if (!plaintext && plaintext !== "") return "";
    const iv = import_node_crypto.default.randomBytes(12);
    const activeKey = keyStore.keys.get(keyStore.activeKid) || ACTIVE_KEY;
    const cipher = import_node_crypto.default.createCipheriv("aes-256-gcm", activeKey, iv);
    let encrypted = cipher.update(plaintext, "utf8", "hex");
    encrypted += cipher.final("hex");
    const tag = cipher.getAuthTag();
    return `enc:v2:${keyStore.activeKid}:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted}`;
  },
  /**
   * Decrypt AES-256-GCM ciphertext payload.
   * Transparently handles:
   * - enc:v2:<kid>:<iv>:<tag>:<ciphertext>
   * - enc:v1:<iv>:<tag>:<ciphertext> (legacy format)
   * - Plaintext fallback
   */
  decryptString(ciphertextPayload) {
    if (!ciphertextPayload) return "";
    if (!ciphertextPayload.startsWith("enc:v1:") && !ciphertextPayload.startsWith("enc:v2:")) {
      return ciphertextPayload;
    }
    const parts = ciphertextPayload.split(":");
    let kid = "k1";
    let ivHex = "";
    let tagHex = "";
    let encryptedText = "";
    if (parts[1] === "v2" && parts.length === 6) {
      kid = parts[2];
      ivHex = parts[3];
      tagHex = parts[4];
      encryptedText = parts[5];
    } else if (parts[1] === "v1" && parts.length === 5) {
      ivHex = parts[2];
      tagHex = parts[3];
      encryptedText = parts[4];
    } else {
      return ciphertextPayload;
    }
    const key = keyStore.keys.get(kid) || ACTIVE_KEY;
    try {
      const iv = Buffer.from(ivHex, "hex");
      const tag = Buffer.from(tagHex, "hex");
      const decipher = import_node_crypto.default.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      let decrypted = decipher.update(encryptedText, "hex", "utf8");
      decrypted += decipher.final("utf8");
      return decrypted;
    } catch (err) {
      for (const [otherKid, otherKey] of keyStore.keys.entries()) {
        if (otherKid === kid) continue;
        try {
          const iv = Buffer.from(ivHex, "hex");
          const tag = Buffer.from(tagHex, "hex");
          const decipher = import_node_crypto.default.createDecipheriv("aes-256-gcm", otherKey, iv);
          decipher.setAuthTag(tag);
          let decrypted = decipher.update(encryptedText, "hex", "utf8");
          decrypted += decipher.final("utf8");
          return decrypted;
        } catch {
        }
      }
      throw new DecryptionError(`Failed to authenticate data with available keys for payload: ${err?.message || err}`);
    }
  },
  /**
   * Encrypt a full JSON object into a single ciphertext string
   */
  encryptJson(obj) {
    const raw = JSON.stringify(obj);
    return this.encryptString(raw);
  },
  /**
   * Decrypt a ciphertext string back into parsed JSON
   */
  decryptJson(ciphertextPayload, fallback) {
    if (!ciphertextPayload) return fallback ?? null;
    try {
      const decryptedStr = this.decryptString(ciphertextPayload);
      if (!decryptedStr) return fallback ?? null;
      return JSON.parse(decryptedStr);
    } catch (err) {
      if (fallback !== void 0) return fallback;
      throw err;
    }
  },
  /**
   * Generates a deterministic HMAC-SHA256 Blind Index for searchable queries
   */
  blindIndex(value) {
    if (!value) return "";
    const clean = value.trim().toLowerCase();
    return import_node_crypto.default.createHmac("sha256", BLIND_INDEX_SALT).update(clean).digest("hex");
  },
  /**
   * Masks sensitive information for UI display (e.g. 0912***4567)
   */
  maskPhone(phone) {
    if (!phone || phone.length < 7) return "***";
    return phone.slice(0, 4) + "****" + phone.slice(-3);
  },
  /**
   * Safe, resumable re-encryption of records during key rotation (Gate 1).
   * If a record is already encrypted with targetKid, it is safely skipped (idempotent / crash-proof).
   */
  reencryptBatch(records, targetKid) {
    const kid = targetKid || keyStore.activeKid;
    const prefix = `enc:v2:${kid}:`;
    const migrated = [];
    let skippedCount = 0;
    let failedCount = 0;
    for (const rec of records) {
      if (!rec.ciphertext || rec.ciphertext.startsWith(prefix)) {
        skippedCount++;
        continue;
      }
      try {
        const plain = this.decryptString(rec.ciphertext);
        const prevKid = keyStore.activeKid;
        keyStore.activeKid = kid;
        const newCiphertext = this.encryptString(plain);
        keyStore.activeKid = prevKid;
        migrated.push({ id: rec.id, newCiphertext });
      } catch {
        failedCount++;
      }
    }
    return { migrated, skippedCount, failedCount };
  }
};

// server/dbConfig.ts
var import_node_path2 = __toESM(require("node:path"), 1);
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_sqlite = require("node:sqlite");
function getDatabaseConfig() {
  const isTest = process.env.NODE_ENV === "test";
  const isProduction2 = process.env.NODE_ENV === "production";
  let dbPath;
  let dataDir;
  if (process.env.COMMERCE_DB_PATH) {
    dbPath = import_node_path2.default.resolve(process.env.COMMERCE_DB_PATH);
    dataDir = import_node_path2.default.dirname(dbPath);
  } else if (isTest) {
    dataDir = import_node_path2.default.join(process.cwd(), "data", "test");
    dbPath = import_node_path2.default.join(dataDir, `test_commerce_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.db`);
  } else {
    dataDir = import_node_path2.default.join(process.cwd(), "data");
    dbPath = import_node_path2.default.join(dataDir, "commerce.db");
  }
  if (isTest) {
    const defaultDevPath = import_node_path2.default.resolve(import_node_path2.default.join(process.cwd(), "data", "commerce.db"));
    if (import_node_path2.default.resolve(dbPath) === defaultDevPath) {
      throw new Error(
        "CRITICAL DATABASE SAFETY GUARD TRIGGERED: Automated test execution was pointed at the production/development database path! Aborting to prevent data corruption."
      );
    }
  }
  if (!import_node_fs2.default.existsSync(dataDir)) {
    import_node_fs2.default.mkdirSync(dataDir, { recursive: true });
  }
  return {
    dbPath,
    dataDir,
    isTest,
    isProduction: isProduction2
  };
}
var cachedIntegrity = null;
function verifyDatabaseIntegrity(targetDbPath, forceCheck = false) {
  if (!import_node_fs2.default.existsSync(targetDbPath)) {
    return { ok: false, result: "Database file does not exist on disk" };
  }
  const now = Date.now();
  if (!forceCheck && cachedIntegrity && cachedIntegrity.path === targetDbPath && now - cachedIntegrity.timestamp < 3e4) {
    return cachedIntegrity.result;
  }
  try {
    const tempDb = new import_node_sqlite.DatabaseSync(targetDbPath);
    const row = tempDb.prepare("PRAGMA integrity_check;").get();
    const checkResult = row && (row.integrity_check || row.result || Object.values(row)[0]);
    tempDb.close();
    const output = {
      ok: checkResult === "ok",
      result: checkResult || "unknown"
    };
    cachedIntegrity = { path: targetDbPath, timestamp: now, result: output };
    return output;
  } catch (err) {
    const errOutput = { ok: false, result: err?.message || String(err) };
    cachedIntegrity = { path: targetDbPath, timestamp: now, result: errOutput };
    return errOutput;
  }
}

// server/core/outboxWorker.ts
var import_node_crypto2 = __toESM(require("node:crypto"), 1);

// server/utils/ssrfGuard.ts
var import_node_url = require("node:url");
var import_node_dns = __toESM(require("node:dns"), 1);
var import_node_net = __toESM(require("node:net"), 1);
function isPrivateOrReservedIp(ip) {
  if (!ip) return { isPrivate: true, reason: "Empty IP address" };
  let cleanIp = ip.trim().toLowerCase();
  if (cleanIp.startsWith("[") && cleanIp.endsWith("]")) {
    cleanIp = cleanIp.slice(1, -1);
  }
  if (cleanIp.startsWith("::ffff:")) {
    const remainder = cleanIp.slice(7);
    if (import_node_net.default.isIPv4(remainder)) {
      return isPrivateOrReservedIp(remainder);
    }
    const hexParts = remainder.split(":");
    if (hexParts.length === 2) {
      const p1 = parseInt(hexParts[0], 16);
      const p2 = parseInt(hexParts[1], 16);
      if (!isNaN(p1) && !isNaN(p2)) {
        const b0 = p1 >> 8 & 255;
        const b1 = p1 & 255;
        const b2 = p2 >> 8 & 255;
        const b3 = p2 & 255;
        return isPrivateOrReservedIp(`${b0}.${b1}.${b2}.${b3}`);
      }
    }
  }
  if (import_node_net.default.isIPv6(cleanIp)) {
    if (cleanIp === "::1" || cleanIp === "0:0:0:0:0:0:0:1") {
      return { isPrivate: true, reason: "IPv6 loopback address (::1) is prohibited" };
    }
    if (cleanIp === "::" || cleanIp === "0:0:0:0:0:0:0:0") {
      return { isPrivate: true, reason: "IPv6 unspecified address (::) is prohibited" };
    }
    if (/^f[cd][0-9a-f]{2}:/i.test(cleanIp) || cleanIp.startsWith("fc00:") || cleanIp.startsWith("fd")) {
      return { isPrivate: true, reason: "IPv6 Unique-Local Address (fc00::/7) is prohibited" };
    }
    if (/^fe[89ab][0-9a-f]:/i.test(cleanIp) || cleanIp.startsWith("fe80:")) {
      return { isPrivate: true, reason: "IPv6 Link-Local Address (fe80::/10) is prohibited" };
    }
    if (cleanIp.startsWith("ff")) {
      return { isPrivate: true, reason: "IPv6 multicast address is prohibited" };
    }
    if (cleanIp.startsWith("64:ff9b:")) {
      return { isPrivate: true, reason: "IPv6 translation address (64:ff9b::/96) is prohibited" };
    }
    return { isPrivate: false };
  }
  if (import_node_net.default.isIPv4(cleanIp)) {
    const parts = cleanIp.split(".").map((p) => parseInt(p, 10));
    if (parts.length !== 4 || parts.some(isNaN)) {
      return { isPrivate: true, reason: "Malformed IPv4 representation" };
    }
    const [b0, b1] = parts;
    if (b0 === 0) return { isPrivate: true, reason: "IPv4 0.0.0.0/8 network is prohibited" };
    if (b0 === 10) return { isPrivate: true, reason: "RFC1918 10.0.0.0/8 private range is prohibited" };
    if (b0 === 100 && b1 >= 64 && b1 <= 127) {
      return { isPrivate: true, reason: "Carrier-Grade NAT 100.64.0.0/10 range is prohibited" };
    }
    if (b0 === 127) return { isPrivate: true, reason: "IPv4 127.0.0.0/8 loopback range is prohibited" };
    if (b0 === 169 && b1 === 254) {
      return { isPrivate: true, reason: "IPv4 169.254.0.0/16 link-local/cloud-metadata range is prohibited" };
    }
    if (b0 === 172 && b1 >= 16 && b1 <= 31) {
      return { isPrivate: true, reason: "RFC1918 172.16.0.0/12 private range is prohibited" };
    }
    if (b0 === 192 && b1 === 0 && parts[2] === 0) {
      return { isPrivate: true, reason: "192.0.0.0/24 reserved range is prohibited" };
    }
    if (b0 === 192 && b1 === 0 && parts[2] === 2) {
      return { isPrivate: true, reason: "192.0.2.0/24 documentation range is prohibited" };
    }
    if (b0 === 192 && b1 === 168) {
      return { isPrivate: true, reason: "RFC1918 192.168.0.0/16 private range is prohibited" };
    }
    if (b0 === 198 && (b1 === 18 || b1 === 19)) {
      return { isPrivate: true, reason: "198.18.0.0/15 benchmarking range is prohibited" };
    }
    if (b0 === 198 && b1 === 51 && parts[2] === 100) {
      return { isPrivate: true, reason: "198.51.100.0/24 documentation range is prohibited" };
    }
    if (b0 === 203 && b1 === 0 && parts[2] === 113) {
      return { isPrivate: true, reason: "203.0.113.0/24 documentation range is prohibited" };
    }
    if (b0 >= 224 && b0 <= 239) {
      return { isPrivate: true, reason: "IPv4 multicast range is prohibited" };
    }
    if (b0 >= 240) {
      return { isPrivate: true, reason: "IPv4 240.0.0.0/4 reserved/broadcast range is prohibited" };
    }
    return { isPrivate: false };
  }
  return { isPrivate: false };
}
function checkUnusualEncodings(hostname) {
  const clean = hostname.trim().toLowerCase();
  if (/^\d+$/.test(clean)) {
    return { isForbidden: true, reason: "Integer-encoded IP address is prohibited" };
  }
  if (/^0x[0-9a-f]+(\.0x[0-9a-f]+)*$/i.test(clean) || clean.startsWith("0x")) {
    return { isForbidden: true, reason: "Hexadecimal IP address representation is prohibited" };
  }
  if (/^0\d+(\.0\d+)*$/.test(clean) || /(\.0\d+)/.test(clean)) {
    return { isForbidden: true, reason: "Octal IP address representation is prohibited" };
  }
  const forbiddenHostnames = /* @__PURE__ */ new Set([
    "localhost",
    "metadata.google.internal",
    "metadata",
    "instance-data",
    "router",
    "gateway",
    "kubernetes.default"
  ]);
  if (forbiddenHostnames.has(clean)) {
    return { isForbidden: true, reason: `Targeting reserved hostname '${clean}' is prohibited` };
  }
  if (clean.endsWith(".internal") || clean.endsWith(".local") || clean.endsWith(".localhost") || clean.endsWith(".corp") || clean.endsWith(".lan") || clean.endsWith(".home")) {
    return { isForbidden: true, reason: "Targeting internal / local TLD is prohibited" };
  }
  return { isForbidden: false };
}
function validateWebhookUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { isSafe: false, reason: "Missing or invalid URL" };
  }
  try {
    const parsed = new import_node_url.URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        isSafe: false,
        reason: `Disallowed protocol '${parsed.protocol}'. Only http: and https: are permitted.`
      };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname) {
      return { isSafe: false, reason: "Empty hostname in URL" };
    }
    const cleanHost = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
    const encodingCheck = checkUnusualEncodings(cleanHost);
    if (encodingCheck.isForbidden) {
      return { isSafe: false, reason: encodingCheck.reason };
    }
    if (import_node_net.default.isIP(cleanHost)) {
      const ipCheck = isPrivateOrReservedIp(cleanHost);
      if (ipCheck.isPrivate) {
        return { isSafe: false, reason: ipCheck.reason };
      }
    }
    return { isSafe: true };
  } catch (err) {
    return { isSafe: false, reason: `Malformed URL: ${err?.message || err}` };
  }
}
async function validateWebhookUrlAsync(rawUrl) {
  const syncCheck = validateWebhookUrl(rawUrl);
  if (!syncCheck.isSafe) {
    return syncCheck;
  }
  try {
    const parsed = new import_node_url.URL(rawUrl.trim());
    const hostname = parsed.hostname.toLowerCase();
    const cleanHost = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
    if (import_node_net.default.isIP(cleanHost)) {
      return { isSafe: true, resolvedIps: [cleanHost] };
    }
    const lookupResults = await import_node_dns.default.promises.lookup(hostname, { all: true });
    if (!lookupResults || lookupResults.length === 0) {
      return { isSafe: false, reason: `DNS lookup failed: No records found for '${hostname}'` };
    }
    const resolvedIps = lookupResults.map((r) => r.address);
    for (const record of lookupResults) {
      const ipCheck = isPrivateOrReservedIp(record.address);
      if (ipCheck.isPrivate) {
        return {
          isSafe: false,
          reason: `DNS Rebinding / Mixed DNS Defense: Hostname '${hostname}' resolved to private/forbidden IP ${record.address} (${ipCheck.reason})`,
          resolvedIps
        };
      }
    }
    return { isSafe: true, resolvedIps };
  } catch (err) {
    return { isSafe: false, reason: `DNS resolution error: ${err?.message || err}` };
  }
}
async function safeFetchWebhook(rawUrl, options = {}) {
  const ssrf = await validateWebhookUrlAsync(rawUrl);
  if (!ssrf.isSafe) {
    throw new Error(`SSRF Blocked: ${ssrf.reason}`);
  }
  const timeoutMs = options.timeoutMs || 1e4;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(rawUrl, {
      method: options.method || "POST",
      headers: options.headers || { "Content-Type": "application/json" },
      body: options.body,
      redirect: "error",
      // NEVER follow redirects automatically
      signal: controller.signal
    });
    return response;
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Webhook dispatch timed out after ${timeoutMs}ms`);
    }
    if (err.message && err.message.toLowerCase().includes("redirect")) {
      throw new Error(`SSRF Defense: Webhook server attempted an unpermitted HTTP redirect (${err.message})`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

// server/core/eventBus.ts
var import_node_events = require("node:events");
var CommerceEventBus = class extends import_node_events.EventEmitter {
  constructor() {
    super();
    this.recentEvents = [];
    this.totalDispatched = 0;
    this.MAX_HISTORY = 100;
    this.setMaxListeners(50);
    this.registerCoreSubscribers();
  }
  publish(event, payload) {
    setImmediate(() => {
      try {
        this.totalDispatched++;
        this.recordMetric(event, "dispatched", { id: payload.orderId || payload.productId });
        this.emit(event, payload);
      } catch (err) {
        console.error(`[EventBus] Unhandled error during event '${event}':`, err?.message);
        this.recordMetric(event, "failed", { error: err?.message });
      }
    });
  }
  async dispatchSync(event, payload) {
    const listeners = this.listeners(event);
    this.totalDispatched++;
    try {
      for (const listener of listeners) {
        await Promise.resolve(listener.call(this, payload));
      }
      this.recordMetric(event, "dispatched", { id: payload?.orderId || payload?.productId });
    } catch (err) {
      this.recordMetric(event, "failed", { error: err?.message || String(err) });
      throw err;
    }
  }
  recordMetric(eventType, status, details) {
    this.recentEvents.unshift({
      eventType,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      status,
      details
    });
    if (this.recentEvents.length > this.MAX_HISTORY) {
      this.recentEvents.pop();
    }
  }
  getDiagnostics() {
    return {
      activeListenersCount: this.eventNames().reduce((sum, evt) => sum + this.listenerCount(evt), 0),
      totalDispatchedEvents: this.totalDispatched,
      registeredEvents: this.eventNames(),
      recentEvents: this.recentEvents.slice(0, 10)
    };
  }
  registerCoreSubscribers() {
    this.on("order:created", (payload) => {
      console.log(`[EventBus:SMS] Async dispatching SMS to ${payload.phone} for ${payload.orderNumber} (Status: ${payload.status})`);
    });
    this.on("order:high_risk", (payload) => {
      console.warn(`[EventBus:SupervisorAlert] High-Risk Order Detected! Order: ${payload.orderNumber}, Risk: ${payload.riskScore}, Reason: ${payload.reason}`);
      this.publish("supervisor:alert", {
        id: `srv_risk_${payload.orderNumber}`,
        dedupeKey: `high_risk_order:${payload.orderNumber}`,
        category: "HIGH_RISK_ORDER",
        severity: payload.riskScore >= 75 ? "CRITICAL" : "HIGH",
        title: `\u0633\u0641\u0627\u0631\u0634 \u067E\u0631\u0631\u06CC\u0633\u06A9 \u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u0628\u0631\u0631\u0633\u06CC \u0646\u0627\u0638\u0631 (#${payload.orderNumber})`,
        message: `${payload.reason} (\u0645\u0628\u0644\u063A: ${payload.totalAmount.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646)`,
        metrics: {
          orderNumber: payload.orderNumber,
          riskScore: payload.riskScore
        },
        recommendedActionLabel: "\u0628\u0631\u0631\u0633\u06CC \u062F\u0631 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F",
        targetTab: "approvals",
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    });
    this.on("webhook:dispatch", (payload) => {
      console.log(`[EventBus:Webhook] Async dispatching to ${payload.service} [${payload.event}]`);
    });
  }
};
var eventBus = new CommerceEventBus();

// server/core/outboxWorker.ts
var OutboxProcessor = class {
  constructor(getDb) {
    this.getDb = getDb;
    this.isProcessing = false;
    this.timer = null;
    this.defaultLeaseSeconds = 30;
  }
  start(pollIntervalMs = 2e3) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.processBatch().catch((err) => {
        console.error("[OutboxWorker] Error during batch processing:", err?.message || err);
      });
    }, pollIntervalMs);
  }
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
  /**
   * Extends the lease of an actively processing event (Gate 4: Lease Renewal).
   */
  renewLease(id, leaseToken, extensionSeconds = 30) {
    const db2 = this.getDb();
    const newExpiry = new Date(Date.now() + extensionSeconds * 1e3).toISOString();
    const stmt = db2.prepare(`
      UPDATE outbox_events
      SET locked_until = ?
      WHERE id = ? AND lease_token = ? AND status = 'PROCESSING'
    `);
    const result = stmt.run(newExpiry, id, leaseToken);
    return Number(result.changes) > 0;
  }
  /**
   * Processes a single batch of pending or expired-lease outbox events.
   * Can be invoked directly during tests or on-demand.
   * Guarantees atomic event claiming, unique ownership per lease token, and idempotent dispatch.
   */
  async processBatch(limit = 10) {
    if (this.isProcessing) return { processed: 0, succeeded: 0, failed: 0 };
    this.isProcessing = true;
    let processedCount = 0;
    let succeededCount = 0;
    let failedCount = 0;
    try {
      const db2 = this.getDb();
      db2.exec(`
        CREATE TABLE IF NOT EXISTS outbox_events (
          id TEXT PRIMARY KEY,
          topic TEXT NOT NULL,
          schema_version INTEGER NOT NULL DEFAULT 1,
          payload TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING',
          attempt_count INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 5,
          next_retry_at TEXT NOT NULL,
          last_error TEXT,
          locked_at TEXT,
          locked_until TEXT,
          lease_token TEXT,
          created_at TEXT NOT NULL,
          delivered_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_outbox_queue ON outbox_events(status, next_retry_at);
      `);
      const now = /* @__PURE__ */ new Date();
      const nowIso = now.toISOString();
      const leaseExpiry = new Date(now.getTime() + this.defaultLeaseSeconds * 1e3).toISOString();
      const selectStmt = db2.prepare(`
        SELECT * FROM outbox_events
        WHERE (status = 'PENDING' OR (status = 'PROCESSING' AND locked_until < ?))
          AND next_retry_at <= ?
        ORDER BY created_at ASC
        LIMIT ?
      `);
      const rows = selectStmt.all(nowIso, nowIso, limit);
      if (!rows.length) {
        return { processed: 0, succeeded: 0, failed: 0 };
      }
      for (const row of rows) {
        const leaseToken = `lease_${Date.now()}_${import_node_crypto2.default.randomUUID()}`;
        const lockStmt = db2.prepare(`
          UPDATE outbox_events
          SET status = 'PROCESSING',
              locked_at = ?,
              locked_until = ?,
              lease_token = ?
          WHERE id = ? AND (status = 'PENDING' OR (status = 'PROCESSING' AND locked_until < ?))
        `);
        const lockResult = lockStmt.run(nowIso, leaseExpiry, leaseToken, row.id, nowIso);
        if (Number(lockResult.changes) === 0) {
          continue;
        }
        processedCount++;
        try {
          await this.executeEventDelivery(row);
          const successStmt = db2.prepare(`
            UPDATE outbox_events
            SET status = 'DELIVERED',
                delivered_at = ?,
                locked_until = NULL,
                lease_token = NULL,
                last_error = NULL
            WHERE id = ? AND lease_token = ?
          `);
          const successResult = successStmt.run((/* @__PURE__ */ new Date()).toISOString(), row.id, leaseToken);
          if (Number(successResult.changes) > 0) {
            succeededCount++;
          } else {
            failedCount++;
          }
        } catch (err) {
          failedCount++;
          const attempts = (row.attempt_count || 0) + 1;
          const isDead = attempts >= (row.max_attempts || 5);
          const backoffSec = Math.min(60, Math.pow(2, attempts));
          const nextRetry = new Date(Date.now() + backoffSec * 1e3).toISOString();
          const failStmt = db2.prepare(`
            UPDATE outbox_events
            SET status = ?,
                attempt_count = ?,
                next_retry_at = ?,
                last_error = ?,
                locked_until = NULL,
                lease_token = NULL
            WHERE id = ? AND lease_token = ?
          `);
          failStmt.run(
            isDead ? "DEAD_LETTER" : "PENDING",
            attempts,
            nextRetry,
            (err?.message || String(err)).slice(0, 500),
            row.id,
            leaseToken
          );
        }
      }
    } finally {
      this.isProcessing = false;
    }
    return { processed: processedCount, succeeded: succeededCount, failed: failedCount };
  }
  async executeEventDelivery(row) {
    const payload = JSON.parse(row.payload);
    switch (row.topic) {
      case "order:created": {
        if (payload?.phoneEnc && !payload.phone) {
          payload.phone = CryptoVault.decryptString(payload.phoneEnc);
        }
        delete payload.phoneEnc;
        await eventBus.dispatchSync("order:created", payload);
        break;
      }
      case "order:high_risk": {
        await eventBus.dispatchSync("order:high_risk", payload);
        break;
      }
      case "order:paid":
      case "payment:success": {
        await eventBus.dispatchSync("order:paid", payload);
        break;
      }
      case "customer:memory_updated": {
        await eventBus.dispatchSync("customer:memory_updated", payload);
        break;
      }
      case "webhook:dispatch": {
        const { url, event, body } = payload;
        if (!url) throw new Error("Webhook URL is missing in outbox payload");
        const response = await safeFetchWebhook(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Commerce-Event": event || "outbox.event",
            "X-Outbox-Event-Id": row.id,
            "X-Delivery-Attempt": String((row.attempt_count || 0) + 1)
          },
          body: JSON.stringify({
            eventId: row.id,
            event: event || "outbox.event",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            data: body || payload
          }),
          timeoutMs: 1e4
        });
        if (!response.ok) {
          throw new Error(`Webhook endpoint returned HTTP error status ${response.status}`);
        }
        break;
      }
      default: {
        await eventBus.dispatchSync(row.topic, payload);
        break;
      }
    }
  }
  /**
   * Returns aggregated queue counts without leaking any sensitive payloads or customer data.
   */
  getOutboxStats() {
    const db2 = this.getDb();
    const rows = db2.prepare(`
      SELECT status, COUNT(*) as cnt
      FROM outbox_events
      GROUP BY status
    `).all();
    const stats = { pending: 0, processing: 0, delivered: 0, deadLetter: 0 };
    for (const r of rows) {
      if (r.status === "PENDING") stats.pending = r.cnt;
      if (r.status === "PROCESSING") stats.processing = r.cnt;
      if (r.status === "DELIVERED") stats.delivered = r.cnt;
      if (r.status === "DEAD_LETTER") stats.deadLetter = r.cnt;
    }
    return stats;
  }
};

// server/core/paymentService.ts
var import_node_crypto3 = __toESM(require("node:crypto"), 1);
var DEFAULT_SESSION_TTL_MS = 30 * 60 * 1e3;
var LIVE_BANK_PROVIDERS = /* @__PURE__ */ new Set(["zarinpal", "zibal", "idpay"]);
var schemaVerifiedDbs = /* @__PURE__ */ new WeakSet();
function buildInitialSummaryDefaults() {
  return {
    todayRevenue: 0,
    todayContributionProfit: 0,
    todayOrdersCount: 0,
    averageOrderValue: 0,
    profitMarginPercent: 0,
    winnersCount: 10,
    problemsCount: 0,
    stockIssuesCount: 0,
    priceOpportunitiesCount: 0,
    campaignOpportunitiesCount: 0,
    grossSales: 0,
    collectedPayments: 0,
    refunds: 0,
    netRevenue: 0,
    supplierCost: 0,
    shippingCost: 0,
    paymentFee: 0,
    contributionProfit: 0,
    pendingOrdersCount: 0,
    paidOrdersCount: 0,
    refundedOrdersCount: 0
  };
}
function ensurePaymentSchema(db2) {
  if (schemaVerifiedDbs.has(db2)) return;
  const orderCols = db2.prepare("PRAGMA table_info(orders)").all().map((c) => c.name);
  if (!orderCols.includes("created_at_iso")) {
    db2.exec("ALTER TABLE orders ADD COLUMN created_at_iso TEXT;");
  }
  if (!orderCols.includes("stock_released")) {
    db2.exec("ALTER TABLE orders ADD COLUMN stock_released INTEGER NOT NULL DEFAULT 0;");
  }
  if (!orderCols.includes("financial_settled")) {
    db2.exec("ALTER TABLE orders ADD COLUMN financial_settled INTEGER NOT NULL DEFAULT 0;");
  }
  const txCols = db2.prepare("PRAGMA table_info(payment_transactions)").all().map(
    (c) => c.name
  );
  if (!txCols.includes("expires_at")) {
    db2.exec("ALTER TABLE payment_transactions ADD COLUMN expires_at TEXT;");
  }
  db2.exec(`
    CREATE INDEX IF NOT EXISTS idx_payment_tx_order ON payment_transactions(order_id, status);
    CREATE INDEX IF NOT EXISTS idx_payment_tx_ref ON payment_transactions(provider_ref);
    CREATE TABLE IF NOT EXISTS stock_recovery_errors (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      error_message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  schemaVerifiedDbs.add(db2);
}
function recordStockRecoveryError(db2, orderId, stage, message) {
  try {
    db2.prepare(`
      INSERT INTO stock_recovery_errors (id, order_id, stage, error_message, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(`sre_${Date.now()}_${import_node_crypto3.default.randomUUID().slice(0, 6)}`, orderId, stage, message, (/* @__PURE__ */ new Date()).toISOString());
  } catch {
  }
}
var PaymentStateMachine = class {
  constructor(getDb) {
    this.getDb = getDb;
  }
  /**
   * Constant-time signature verification for payment gateway callbacks (Gate 3).
   */
  verifyCallbackSignature(payloadString, secret, providedSignatureHex) {
    if (!payloadString || !secret || !providedSignatureHex) return false;
    try {
      const computed = import_node_crypto3.default.createHmac("sha256", secret).update(payloadString).digest();
      const provided = Buffer.from(providedSignatureHex, "hex");
      if (computed.length !== provided.length) return false;
      return import_node_crypto3.default.timingSafeEqual(computed, provided);
    } catch {
      return false;
    }
  }
  /**
   * Atomically restores stock for an order back into the exact supplierOffer & aggregate product stock.
   * Never swallows decryption/corrupt payload errors when encrypted order data is present.
   */
  restockOrderItems(db2, orderId, encryptedOrJsonOrderData) {
    if (!encryptedOrJsonOrderData) return;
    let rawOrder = null;
    try {
      rawOrder = CryptoVault.decryptJson(encryptedOrJsonOrderData);
    } catch (err) {
      const msg = `Failed to decrypt order '${orderId}' during restock: ${err?.message || err}`;
      console.error("[InventoryRecovery]", msg);
      recordStockRecoveryError(db2, orderId, "DECRYPT", msg);
      throw new Error(msg);
    }
    if (!rawOrder || !Array.isArray(rawOrder.items)) {
      const msg = `Invalid order payload structure for '${orderId}' during restock`;
      console.error("[InventoryRecovery]", msg);
      recordStockRecoveryError(db2, orderId, "PARSE", msg);
      throw new Error(msg);
    }
    for (const it of rawOrder.items) {
      const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
      const prodRow = db2.prepare(`SELECT id, stock, data FROM products WHERE id = ?`).get(it.id || it.productId);
      if (!prodRow) continue;
      let nextData = prodRow.data;
      let nextStock = Math.max(0, Number(prodRow.stock || 0)) + qty;
      const prodObj = JSON.parse(prodRow.data);
      if (Array.isArray(prodObj?.supplierOffers) && prodObj.supplierOffers.length > 0) {
        const targetOfferId = it.offerId || prodObj.selectedOfferId || prodObj.supplierOffers[0].id;
        let matched = false;
        prodObj.supplierOffers = prodObj.supplierOffers.map((off) => {
          if (off.id === targetOfferId) {
            matched = true;
            return { ...off, stock: Math.max(0, Number(off.stock || 0)) + qty };
          }
          return off;
        });
        if (!matched) {
          prodObj.supplierOffers[0] = {
            ...prodObj.supplierOffers[0],
            stock: Math.max(0, Number(prodObj.supplierOffers[0].stock || 0)) + qty
          };
        }
        nextStock = prodObj.supplierOffers.reduce((sum, off) => sum + Math.max(0, Number(off.stock || 0)), 0);
        nextData = JSON.stringify(prodObj);
      }
      db2.prepare(`UPDATE products SET stock = ?, data = ? WHERE id = ?`).run(nextStock, nextData, prodRow.id);
    }
  }
  /**
   * Updates kv_store['financial_summary'] strictly on settled payments and refunds using real order figures.
   */
  settleOrderFinancialSummary(db2, orderRow, mode, refundAmount = 0) {
    let parsedOrder = null;
    if (orderRow.data) {
      try {
        parsedOrder = CryptoVault.decryptJson(orderRow.data, null);
      } catch {
        parsedOrder = null;
      }
    }
    const totalAmount = Number(orderRow.totalAmount ?? parsedOrder?.totalAmount ?? 0);
    const shippingCost = Number(parsedOrder?.shippingCost || 0);
    const paymentFee = Number(parsedOrder?.paymentFee || 0);
    const supplierCost = Number(parsedOrder?.supplierCost ?? 0);
    const contributionProfit = Number(
      parsedOrder?.contributionProfit ?? totalAmount - supplierCost - shippingCost - paymentFee
    );
    const sumRow = db2.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get();
    const current = {
      ...buildInitialSummaryDefaults(),
      ...sumRow ? JSON.parse(sumRow.value) : {}
    };
    if (mode === "PAID") {
      current.grossSales += totalAmount;
      current.collectedPayments += totalAmount;
      current.netRevenue = Math.max(0, current.collectedPayments - current.refunds);
      current.supplierCost += supplierCost;
      current.shippingCost += shippingCost;
      current.paymentFee += paymentFee;
      current.contributionProfit += contributionProfit;
      current.paidOrdersCount += 1;
      current.pendingOrdersCount = Math.max(0, Number(current.pendingOrdersCount || 0) - 1);
    } else {
      const ratio = totalAmount > 0 ? Math.min(1, Math.max(0, refundAmount) / totalAmount) : 1;
      current.refunds += Math.max(0, refundAmount);
      current.netRevenue = Math.max(0, current.collectedPayments - current.refunds);
      current.supplierCost = Math.max(0, current.supplierCost - Math.round(supplierCost * ratio));
      current.shippingCost = Math.max(0, current.shippingCost - Math.round(shippingCost * ratio));
      current.paymentFee = Math.max(0, current.paymentFee - Math.round(paymentFee * ratio));
      current.contributionProfit -= Math.round(contributionProfit * ratio);
      current.refundedOrdersCount += 1;
      current.paidOrdersCount = Math.max(0, Number(current.paidOrdersCount || 0) - 1);
    }
    current.todayRevenue = current.netRevenue;
    current.todayContributionProfit = current.contributionProfit;
    current.todayOrdersCount = current.paidOrdersCount;
    current.averageOrderValue = current.paidOrdersCount > 0 ? Math.round(current.netRevenue / current.paidOrdersCount) : 0;
    current.profitMarginPercent = current.netRevenue > 0 ? Math.round(current.contributionProfit / current.netRevenue * 1e3) / 10 : 0;
    db2.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('financial_summary', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(current));
  }
  /**
   * Cancels a single expired PENDING_PAYMENT order and restores its stock cleanly once.
   */
  cancelExpiredOrderInTx(db2, orderRow, reason = "Unpaid order reservation expired") {
    if (orderRow.status !== "PENDING_PAYMENT") return false;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const res = db2.prepare(`UPDATE orders SET status = 'CANCELLED' WHERE id = ? AND status = 'PENDING_PAYMENT'`).run(orderRow.id);
    if (Number(res.changes) === 0) return false;
    db2.prepare(`
      UPDATE payment_transactions
      SET status = 'FAILED', error_message = COALESCE(error_message, ?), updated_at = ?
      WHERE order_id = ? AND status = 'INITIATED'
    `).run(reason, now, orderRow.id);
    if (Number(orderRow.stock_released || 0) === 0) {
      this.restockOrderItems(db2, orderRow.id, orderRow.data);
      db2.prepare(`UPDATE orders SET stock_released = 1 WHERE id = ?`).run(orderRow.id);
    }
    const sumRow = db2.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get();
    if (sumRow) {
      const current = { ...buildInitialSummaryDefaults(), ...JSON.parse(sumRow.value) };
      current.pendingOrdersCount = Math.max(0, Number(current.pendingOrdersCount || 0) - 1);
      db2.prepare(`UPDATE kv_store SET value = ? WHERE key = 'financial_summary'`).run(JSON.stringify(current));
    }
    return true;
  }
  /**
   * Initiates or idempotently reuses an active payment session for PENDING_PAYMENT / HIGH_RISK_HOLD orders.
   */
  initiatePayment(params) {
    const db2 = this.getDb();
    ensurePaymentSchema(db2);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const ttlMs = params.ttlMs ?? DEFAULT_SESSION_TTL_MS;
    const requestedProvider = params.provider || "SHAPARAK_SANDBOX";
    db2.exec("BEGIN IMMEDIATE;");
    try {
      const orderRow = db2.prepare(
        `SELECT id, orderNumber, totalAmount, status, created_at_iso, stock_released, data
           FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1`
      ).get(params.orderId, params.orderId);
      if (!orderRow) {
        const err = new Error(`Order '${params.orderId}' not found for payment initiation`);
        err.statusCode = 404;
        throw err;
      }
      if (orderRow.status !== "PENDING_PAYMENT" && orderRow.status !== "HIGH_RISK_HOLD") {
        const err = new Error(`Order '${params.orderId}' cannot initiate payment from status '${orderRow.status}'`);
        err.statusCode = 409;
        throw err;
      }
      if (orderRow.status === "PENDING_PAYMENT" && orderRow.created_at_iso) {
        const createdMs = new Date(orderRow.created_at_iso).getTime();
        if (Number.isFinite(createdMs) && nowMs - createdMs > DEFAULT_SESSION_TTL_MS) {
          this.cancelExpiredOrderInTx(db2, orderRow, "Order payment reservation expired before initiation");
          db2.exec("COMMIT;");
          const err = new Error("\u0645\u0647\u0644\u062A \u067E\u0631\u062F\u0627\u062E\u062A \u0627\u06CC\u0646 \u0633\u0641\u0627\u0631\u0634 \u0628\u0647 \u067E\u0627\u06CC\u0627\u0646 \u0631\u0633\u06CC\u062F\u0647 \u0648 \u0631\u0632\u0631\u0648 \u0645\u0648\u062C\u0648\u062F\u06CC \u0622\u0632\u0627\u062F \u0634\u062F\u0647 \u0627\u0633\u062A.");
          err.statusCode = 409;
          throw err;
        }
      }
      const existingOpen = db2.prepare(
        `SELECT * FROM payment_transactions
           WHERE order_id = ? AND status = 'INITIATED'
           ORDER BY created_at DESC LIMIT 1`
      ).get(orderRow.id);
      if (existingOpen) {
        const expMs = existingOpen.expires_at ? new Date(existingOpen.expires_at).getTime() : nowMs + ttlMs;
        const notExpired = Number.isFinite(expMs) && expMs > nowMs;
        if (notExpired && existingOpen.amount === orderRow.totalAmount && (!params.provider || existingOpen.provider === requestedProvider)) {
          db2.exec("COMMIT;");
          return {
            transactionId: existingOpen.id,
            idempotencyKey: existingOpen.idempotency_key,
            orderId: orderRow.id,
            amount: existingOpen.amount,
            currency: existingOpen.currency || "IRT",
            gatewayUrl: `https://gateway.shaparak.ir/pay/${existingOpen.id}`,
            expiresAt: existingOpen.expires_at || new Date(expMs).toISOString(),
            reused: true
          };
        }
        db2.prepare(`
          UPDATE payment_transactions
          SET status = 'FAILED', error_message = 'Superseded or expired payment session', updated_at = ?
          WHERE order_id = ? AND status = 'INITIATED'
        `).run(nowIso, orderRow.id);
      }
      const txId = `tx_${nowMs}_${import_node_crypto3.default.randomUUID().slice(0, 8)}`;
      const idempotencyKey = `idemp_init_${orderRow.id}_${nowMs}`;
      const expiresAt = new Date(nowMs + ttlMs).toISOString();
      db2.prepare(`
        INSERT INTO payment_transactions (
          id, order_id, idempotency_key, provider, amount, currency, status, provider_ref, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'IRT', 'INITIATED', NULL, ?, ?, ?)
      `).run(txId, orderRow.id, idempotencyKey, requestedProvider, orderRow.totalAmount, expiresAt, nowIso, nowIso);
      db2.exec("COMMIT;");
      return {
        transactionId: txId,
        idempotencyKey,
        orderId: orderRow.id,
        amount: orderRow.totalAmount,
        currency: "IRT",
        gatewayUrl: `https://gateway.shaparak.ir/pay/${txId}`,
        expiresAt,
        reused: false
      };
    } catch (err) {
      try {
        db2.exec("ROLLBACK;");
      } catch {
      }
      throw err;
    }
  }
  /**
   * Persists the bank gateway authority / trackId on the initiated payment transaction.
   */
  attachProviderRef(transactionId, providerRef, provider) {
    const db2 = this.getDb();
    ensurePaymentSchema(db2);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (provider) {
      db2.prepare(`
        UPDATE payment_transactions
        SET provider_ref = ?, provider = ?, updated_at = ?
        WHERE id = ?
      `).run(providerRef, provider, now, transactionId);
    } else {
      db2.prepare(`
        UPDATE payment_transactions
        SET provider_ref = ?, updated_at = ?
        WHERE id = ?
      `).run(providerRef, now, transactionId);
    }
  }
  /**
   * Looks up a payment transaction & authoritative order total using orderId, txId, or provider authority.
   * Rejects mismatched cross-order identifiers (e.g. txId/orderId paired with another order's authority).
   */
  lookupPendingTransaction(params) {
    const db2 = this.getDb();
    ensurePaymentSchema(db2);
    const txById = params.txId ? db2.prepare(`SELECT * FROM payment_transactions WHERE id = ? LIMIT 1`).get(params.txId) : void 0;
    const txByAuth = params.authority ? db2.prepare(`SELECT * FROM payment_transactions WHERE provider_ref = ? ORDER BY created_at DESC LIMIT 1`).get(params.authority) : void 0;
    if (txById && txByAuth && txById.order_id !== txByAuth.order_id) {
      return null;
    }
    let txRow = txById || txByAuth;
    if (!txRow && params.orderId) {
      txRow = db2.prepare(`
          SELECT pt.* FROM payment_transactions pt
          JOIN orders o ON pt.order_id = o.id
          WHERE o.id = ? OR o.orderNumber = ?
          ORDER BY pt.created_at DESC LIMIT 1
        `).get(params.orderId, params.orderId);
    }
    const lookupOrderKey = txRow?.order_id || params.orderId;
    if (!lookupOrderKey) return null;
    const orderRow = db2.prepare(`SELECT id, orderNumber, totalAmount, status FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1`).get(lookupOrderKey, lookupOrderKey);
    if (!orderRow) return null;
    if (params.orderId && orderRow.id !== params.orderId && orderRow.orderNumber !== params.orderId) {
      return null;
    }
    return {
      transaction: txRow || null,
      orderId: orderRow.id,
      orderNumber: orderRow.orderNumber,
      amount: orderRow.totalAmount,
      orderStatus: orderRow.status,
      provider: txRow?.provider || "zarinpal",
      authority: params.authority || txRow?.provider_ref || ""
    };
  }
  /**
   * Idempotent & atomic payment callback processor inside BEGIN IMMEDIATE.
   */
  processCallback(params) {
    const db2 = this.getDb();
    ensurePaymentSchema(db2);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const nowMs = Date.now();
    const effectiveProvider = params.provider || "SHAPARAK_GATEWAY";
    const providerRef = String(params.providerRef || "").trim();
    db2.exec("BEGIN IMMEDIATE;");
    try {
      const existing = db2.prepare(`SELECT * FROM payment_transactions WHERE idempotency_key = ?`).get(params.idempotencyKey);
      if (existing) {
        const orderRow2 = db2.prepare(`SELECT status FROM orders WHERE id = ? OR orderNumber = ?`).get(params.orderId, params.orderId);
        db2.exec("COMMIT;");
        return {
          success: existing.status === "SUCCESS",
          alreadyProcessed: true,
          transaction: existing,
          orderStatus: orderRow2 ? orderRow2.status : existing.status === "SUCCESS" ? "PAID" : "PENDING_PAYMENT"
        };
      }
      const orderRow = db2.prepare(
        `SELECT id, orderNumber, totalAmount, status, financial_settled, stock_released, created_at_iso, data
           FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1`
      ).get(params.orderId, params.orderId);
      if (!orderRow) {
        const err = new Error(`Order '${params.orderId}' not found for payment callback`);
        err.statusCode = 404;
        throw err;
      }
      if (params.status === "SUCCESS" && providerRef && providerRef !== "cancelled") {
        const refTx = db2.prepare(`SELECT * FROM payment_transactions WHERE provider_ref = ? AND status = 'SUCCESS' LIMIT 1`).get(providerRef);
        if (refTx) {
          if (refTx.order_id !== orderRow.id) {
            const err = new Error(`Duplicate providerRef '${providerRef}' already used on another order`);
            err.statusCode = 409;
            throw err;
          }
          db2.exec("COMMIT;");
          return {
            success: true,
            alreadyProcessed: true,
            transaction: refTx,
            orderStatus: orderRow.status
          };
        }
      }
      if ((orderRow.status === "PAID" || orderRow.status === "REFUNDED") && params.status === "FAILED") {
        const noopTx = {
          id: `tx_noop_${nowMs}`,
          order_id: orderRow.id,
          idempotency_key: params.idempotencyKey,
          provider: effectiveProvider,
          amount: params.amount,
          currency: "IRT",
          status: "FAILED",
          provider_ref: providerRef || null,
          error_message: "Late failed callback rejected for already settled order",
          created_at: now,
          updated_at: now
        };
        db2.exec("COMMIT;");
        return {
          success: true,
          alreadyProcessed: true,
          transaction: noopTx,
          orderStatus: orderRow.status
        };
      }
      if (params.status === "SUCCESS") {
        if (orderRow.status === "CANCELLED" || orderRow.status === "REFUNDED") {
          const err = new Error(`Cannot confirm SUCCESS callback for ${orderRow.status} order '${orderRow.id}'`);
          err.statusCode = 409;
          throw err;
        }
        if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount !== orderRow.totalAmount) {
          const err = new Error(
            `Payment amount mismatch: Received ${params.amount}, expected ${orderRow.totalAmount}`
          );
          err.statusCode = 400;
          throw err;
        }
        if (orderRow.status === "PENDING_PAYMENT" && orderRow.created_at_iso) {
          const createdMs = new Date(orderRow.created_at_iso).getTime();
          if (Number.isFinite(createdMs) && nowMs - createdMs > DEFAULT_SESSION_TTL_MS) {
            this.cancelExpiredOrderInTx(db2, orderRow, "Late SUCCESS callback rejected: order reservation expired");
            db2.exec("COMMIT;");
            const err = new Error("\u0645\u0647\u0644\u062A \u067E\u0631\u062F\u0627\u062E\u062A \u0633\u0641\u0627\u0631\u0634 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0648 \u0627\u0645\u06A9\u0627\u0646 \u062A\u0627\u06CC\u06CC\u062F \u067E\u0631\u062F\u0627\u062E\u062A \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F.");
            err.statusCode = 409;
            throw err;
          }
        }
      }
      const txId = `tx_${nowMs}_${import_node_crypto3.default.randomUUID().slice(0, 8)}`;
      const txStatus = params.status === "SUCCESS" ? "SUCCESS" : "FAILED";
      db2.prepare(`
        UPDATE payment_transactions
        SET status = 'FAILED', error_message = COALESCE(error_message, 'Superseded by callback'), updated_at = ?
        WHERE order_id = ? AND status = 'INITIATED'
      `).run(now, orderRow.id);
      db2.prepare(`
        INSERT INTO payment_transactions (
          id, order_id, idempotency_key, provider, amount, currency, status, provider_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'IRT', ?, ?, ?, ?)
      `).run(
        txId,
        orderRow.id,
        params.idempotencyKey,
        effectiveProvider,
        params.amount,
        txStatus,
        providerRef || null,
        now,
        now
      );
      let targetOrderStatus = orderRow.status;
      if (params.status === "SUCCESS") {
        targetOrderStatus = orderRow.status === "HIGH_RISK_HOLD" ? "HIGH_RISK_HOLD" : "PAID";
        db2.prepare(`UPDATE orders SET status = ? WHERE id = ?`).run(targetOrderStatus, orderRow.id);
        if (Number(orderRow.financial_settled || 0) === 0) {
          this.settleOrderFinancialSummary(db2, orderRow, "PAID");
          db2.prepare(`UPDATE orders SET financial_settled = 1 WHERE id = ?`).run(orderRow.id);
        }
        db2.prepare(`
          INSERT INTO outbox_events (
            id, topic, schema_version, payload, status, next_retry_at, created_at
          ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
        `).run(
          `evt_pay_${nowMs}_${import_node_crypto3.default.randomUUID().slice(0, 6)}`,
          "payment:success",
          1,
          JSON.stringify({
            orderId: orderRow.id,
            orderNumber: orderRow.orderNumber,
            amount: params.amount,
            providerRef,
            status: targetOrderStatus
          }),
          now,
          now
        );
      } else {
        if (orderRow.status === "PENDING_PAYMENT") {
          targetOrderStatus = "CANCELLED";
          this.cancelExpiredOrderInTx(db2, orderRow, "Payment failed or cancelled by customer");
        }
      }
      db2.exec("COMMIT;");
      const savedTx = {
        id: txId,
        order_id: orderRow.id,
        idempotency_key: params.idempotencyKey,
        provider: effectiveProvider,
        amount: params.amount,
        currency: "IRT",
        status: txStatus,
        provider_ref: providerRef || null,
        error_message: null,
        created_at: now,
        updated_at: now
      };
      return {
        success: params.status === "SUCCESS",
        alreadyProcessed: false,
        transaction: savedTx,
        orderStatus: targetOrderStatus
      };
    } catch (err) {
      try {
        db2.exec("ROLLBACK;");
      } catch {
      }
      throw err;
    }
  }
  /**
   * Atomically processes a refund: validates amount, rejects duplicate/unsupported bank refunds,
   * restores stock once, reverses financial ledger, and emits outbox event.
   */
  processRefund(params) {
    const db2 = this.getDb();
    ensurePaymentSchema(db2);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db2.exec("BEGIN IMMEDIATE;");
    try {
      const existingRefund = db2.prepare(`SELECT * FROM payment_transactions WHERE idempotency_key = ? AND status = 'REFUNDED' LIMIT 1`).get(params.idempotencyKey);
      if (existingRefund) {
        const orderRow2 = db2.prepare(`SELECT status FROM orders WHERE id = ?`).get(existingRefund.order_id);
        db2.exec("COMMIT;");
        return {
          success: true,
          alreadyProcessed: true,
          orderStatus: orderRow2?.status || "REFUNDED",
          refundTransactionId: existingRefund.id,
          settlementMode: existingRefund.provider
        };
      }
      const orderRow = db2.prepare(
        `SELECT id, orderNumber, totalAmount, status, stock_released, financial_settled, data
           FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1`
      ).get(params.orderId, params.orderId);
      if (!orderRow) {
        const err = new Error(`Order '${params.orderId}' not found for refund`);
        err.statusCode = 404;
        throw err;
      }
      if (orderRow.status !== "PAID") {
        const err = new Error(`Only PAID orders can be refunded (current status: ${orderRow.status})`);
        err.statusCode = 409;
        throw err;
      }
      if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount > Number(orderRow.totalAmount || 0)) {
        const err = new Error(
          `Invalid refund amount ${params.amount}; must be > 0 and <= order total ${orderRow.totalAmount}`
        );
        err.statusCode = 400;
        throw err;
      }
      const refundedAgg = db2.prepare(
        `SELECT COALESCE(SUM(amount), 0) as totalRefunded FROM payment_transactions WHERE order_id = ? AND status = 'REFUNDED'`
      ).get(orderRow.id);
      if (Number(refundedAgg?.totalRefunded || 0) + params.amount > Number(orderRow.totalAmount || 0)) {
        const err = new Error("Refund amount exceeds remaining refundable balance for this order.");
        err.statusCode = 409;
        throw err;
      }
      const paidTx = db2.prepare(
        `SELECT provider FROM payment_transactions WHERE order_id = ? AND status = 'SUCCESS' ORDER BY created_at DESC LIMIT 1`
      ).get(orderRow.id);
      const paidProvider = String(paidTx?.provider || "").toLowerCase();
      const isLiveBankPaid = LIVE_BANK_PROVIDERS.has(paidProvider);
      if (isLiveBankPaid && !params.manualRefundConfirmed) {
        const err = new Error(
          `GATEWAY_REFUND_UNSUPPORTED: \u062F\u0631\u06AF\u0627\u0647 \xAB${paidProvider}\xBB \u0627\u0633\u062A\u0631\u062F\u0627\u062F \u062E\u0648\u062F\u06A9\u0627\u0631 \u0628\u0627\u0646\u06A9\u06CC \u0646\u062F\u0627\u0631\u062F. \u0628\u0631\u0627\u06CC \u062B\u0628\u062A \u0627\u0633\u062A\u0631\u062F\u0627\u062F \u062F\u0633\u062A\u06CC \u067E\u0633 \u0627\u0632 \u0639\u0648\u062F\u062A \u0628\u0627\u0646\u06A9\u06CC\u060C \u06AF\u0632\u06CC\u0646\u0647 \u062A\u0627\u06CC\u06CC\u062F \u0627\u0633\u062A\u0631\u062F\u0627\u062F \u062F\u0633\u062A\u06CC (manualRefundConfirmed) \u0631\u0627 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u06CC\u062F.`
        );
        err.statusCode = 400;
        throw err;
      }
      const refundSettlementMode = isLiveBankPaid || params.manualRefundConfirmed ? "MANUAL_SETTLEMENT" : "SANDBOX_REFUND";
      const txId = `tx_ref_${Date.now()}_${import_node_crypto3.default.randomUUID().slice(0, 6)}`;
      db2.prepare(`
        INSERT INTO payment_transactions (
          id, order_id, idempotency_key, provider, amount, currency, status, provider_ref, error_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'IRT', 'REFUNDED', ?, ?, ?, ?)
      `).run(
        txId,
        orderRow.id,
        params.idempotencyKey,
        refundSettlementMode,
        params.amount,
        `ref_${txId}`,
        params.reason || "Customer refund",
        now,
        now
      );
      db2.prepare(`UPDATE orders SET status = 'REFUNDED' WHERE id = ?`).run(orderRow.id);
      if (Number(orderRow.stock_released || 0) === 0) {
        this.restockOrderItems(db2, orderRow.id, orderRow.data);
        db2.prepare(`UPDATE orders SET stock_released = 1 WHERE id = ?`).run(orderRow.id);
      }
      if (Number(orderRow.financial_settled || 0) === 1) {
        this.settleOrderFinancialSummary(db2, orderRow, "REFUNDED", params.amount);
        db2.prepare(`UPDATE orders SET financial_settled = 0 WHERE id = ?`).run(orderRow.id);
      }
      db2.prepare(`
        INSERT INTO outbox_events (
          id, topic, schema_version, payload, status, next_retry_at, created_at
        ) VALUES (?, 'order:refunded', 1, ?, 'PENDING', ?, ?)
      `).run(
        `evt_ref_${Date.now()}_${import_node_crypto3.default.randomUUID().slice(0, 6)}`,
        JSON.stringify({
          orderId: orderRow.id,
          orderNumber: orderRow.orderNumber,
          refundAmount: params.amount,
          settlementMode: refundSettlementMode,
          reason: params.reason || "Customer refund"
        }),
        now,
        now
      );
      db2.exec("COMMIT;");
      return {
        success: true,
        orderStatus: "REFUNDED",
        refundTransactionId: txId,
        settlementMode: refundSettlementMode
      };
    } catch (err) {
      try {
        db2.exec("ROLLBACK;");
      } catch {
      }
      throw err;
    }
  }
};

// src/data/portedProducts.ts
var PORTED_PRODUCTS = [
  {
    id: "prod_ported_shaker",
    slug: "mini-shaker-blender",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0648 \u0645\u062E\u0644\u0648\u0637\u200C\u06A9\u0646 \u0634\u0627\u0631\u0698\u06CC \u067E\u0631\u062A\u0627\u0628\u0644 \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF",
    titleEn: "Portable USB Rechargeable 6-Blade Smoothie Mini Blender",
    seoTitle: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC \u0628\u0627 \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC SUS304\u060C \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u06CC \u0648 \u0634\u0627\u0631\u0698 Type-C \u0628\u0631\u0627\u06CC \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0648 \u0627\u0633\u0645\u0648\u062A\u06CC \u062F\u0631 \u0628\u0627\u0634\u06AF\u0627\u0647\u060C \u0645\u062D\u0644 \u06A9\u0627\u0631 \u0648 \u0633\u0641\u0631. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647.",
    description: "\u0634\u06CC\u06A9\u0631 \u0645\u0639\u0645\u0648\u0644\u06CC \u067E\u0648\u062F\u0631 \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0631\u0648 \u0631\u0627\u062D\u062A \u06AF\u0644\u0648\u0644\u0647 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0648 \u0628\u0639\u062F \u0627\u0632 \u062A\u0645\u0631\u06CC\u0646 \u06CC\u0627 \u0648\u0633\u0637 \u06A9\u0627\u0631 \u062D\u0648\u0635\u0644\u0647\u200C\u06CC \u062A\u06A9\u0648\u0646\u200C\u062F\u0627\u062F\u0646 \u0648 \u0634\u0633\u062A\u0646 \u0632\u06CC\u0627\u062F \u0646\u06CC\u0633\u062A. \u0627\u06CC\u0646 \u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC \u06A9\u0627\u0631 \u0647\u0645\u200C\u0632\u062F\u0646 \u0631\u0648 \u0628\u0647\u200C\u062C\u0627\u06CC \u062F\u0633\u062A \u0634\u0645\u0627 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u062F\u0647. \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF SUS304 \u0628\u0627 \u0645\u0648\u062A\u0648\u0631 \u0628\u0627\u062A\u0631\u06CC\u200C\u062F\u0627\u0631 \u0645\u06CC\u200C\u0686\u0631\u062E\u0646 \u0648 \u067E\u0648\u062F\u0631 \u0631\u0648 \u062A\u0648\u06CC \u0645\u0627\u06CC\u0639 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0646. \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u06CC \u062F\u0627\u0631\u0647 \u0648 \u0628\u0627 Type-C \u0634\u0627\u0631\u0698 \u0645\u06CC\u200C\u0634\u0647\u060C \u067E\u0633 \u0628\u0631\u0627\u06CC \u06A9\u0627\u0631 \u06A9\u0631\u062F\u0646\u0634 \u0628\u0647 \u067E\u0631\u06CC\u0632 \u0646\u06CC\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A.",
    sku: "SHK-USB-PORT-01",
    category: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    subCategory: "\u0634\u06CC\u06A9\u0631 \u0648 \u0628\u0644\u0646\u062F\u0631 \u0634\u0627\u0631\u0698\u06CC",
    brand: "FreshJuice",
    brandFa: "\u0641\u0631\u0634 \u062C\u0648\u0633",
    image: "https://images.unsplash.com/photo-1570831739435-6601aa3fa4fb?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1570831739435-6601aa3fa4fb?w=600&auto=format&fit=crop&q=75&fm=webp",
      "https://images.unsplash.com/photo-1553530666-ba11a7da3888?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 58e4,
    originalPrice: 75e4,
    discountPercent: 23,
    baseCost: 39e4,
    targetMargin: 28,
    minMargin: 18,
    status: "PUBLISHED",
    winnerScore: 91,
    confidenceScore: 94,
    warranty: "\u0636\u0645\u0627\u0646\u062A \u0633\u0644\u0627\u0645\u062A \u0641\u06CC\u0632\u06CC\u06A9\u06CC \u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062F\u0631\u062C\u200C\u0634\u062F\u0647 \u062F\u0631 \u0635\u0641\u062D\u0647\u200C\u06CC \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0635\u0648\u0631\u062A\u06CC \u0645\u0644\u0627\u06CC\u0645", hex: "#f472b6", inStock: true },
      { name: "\u0633\u0628\u0632 \u0646\u0639\u0646\u0627\u06CC\u06CC", hex: "#34d399", inStock: true },
      { name: "\u0633\u0641\u06CC\u062F \u0635\u062F\u0641\u06CC", hex: "#f8fafc", inStock: true }
    ],
    usageContexts: [
      { title: "\u0628\u0627\u0634\u06AF\u0627\u0647", description: "\u0628\u0639\u062F \u0627\u0632 \u062A\u0645\u0631\u06CC\u0646\u060C \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0631\u0648 \u0647\u0645\u0648\u0646\u200C\u062C\u0627 \u0622\u0645\u0627\u062F\u0647 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F \u0648 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u062A\u0627 \u062E\u0648\u0646\u0647 \u0635\u0628\u0631 \u06A9\u0646\u06CC\u062F." },
      { title: "\u0645\u062D\u0644 \u06A9\u0627\u0631", description: "\u06CC\u0647 \u0635\u0628\u062D\u0648\u0646\u0647 \u06CC\u0627 \u0645\u06CC\u0627\u0646\u200C\u0648\u0639\u062F\u0647\u200C\u06CC \u0645\u0627\u06CC\u0639\u060C \u0628\u062F\u0648\u0646 \u0631\u0641\u062A\u0646 \u0633\u0631\u0627\u063A \u0622\u0634\u067E\u0632\u062E\u0648\u0646\u0647." },
      { title: "\u0633\u0641\u0631 \u0628\u0631\u0648\u0646\u200C\u0634\u0647\u0631\u06CC", description: "\u062A\u0648\u06CC \u0645\u0627\u0634\u06CC\u0646 \u06CC\u0627 \u0627\u0642\u0627\u0645\u062A\u06AF\u0627\u0647 \u06A9\u0647 \u0628\u0631\u0642 \u0631\u0627\u062D\u062A \u0646\u06CC\u0633\u062A\u060C \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0627 \u0628\u0627\u062A\u0631\u06CC \u062E\u0648\u062F\u0634 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647." }
    ],
    keyFeatures: [
      "\u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF SUS304: \u067E\u0648\u062F\u0631 \u0631\u0648 \u062A\u0648\u06CC \u0645\u0627\u06CC\u0639 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0646.",
      "\u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u06CC: \u0628\u062F\u0648\u0646 \u067E\u0631\u06CC\u0632 \u0648 \u0633\u06CC\u0645 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
      "\u0634\u0627\u0631\u0698 Type-C: \u0628\u0627 \u06A9\u0627\u0628\u0644 \u0631\u0627\u06CC\u062C \u06AF\u0648\u0634\u06CC\u200C\u0647\u0627\u06CC \u0627\u0645\u0631\u0648\u0632\u06CC \u0634\u0627\u0631\u0698 \u0645\u06CC\u200C\u0634\u0647.",
      "\u0642\u0627\u0628\u0644 \u062D\u0645\u0644: \u062A\u0648\u06CC \u06A9\u06CC\u0641 \u06CC\u0627 \u0633\u0627\u06A9 \u0648\u0631\u0632\u0634\u06CC \u0628\u0627 \u062E\u0648\u062F\u062A\u0648\u0646 \u0645\u06CC\u200C\u0628\u0631\u06CC\u062F."
    ],
    suitableFor: "\u0648\u0631\u0632\u0634\u06A9\u0627\u0631\u0647\u0627\u060C \u06A9\u0633\u0627\u06CC\u06CC \u06A9\u0647 \u0633\u0631 \u06A9\u0627\u0631 \u06CC\u0627 \u0628\u06CC\u0631\u0648\u0646 \u0627\u0632 \u062E\u0648\u0646\u0647 \u0627\u0633\u0645\u0648\u062A\u06CC \u0648 \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0645\u06CC\u200C\u062E\u0648\u0631\u0646\u060C \u0648 \u0645\u0633\u0627\u0641\u0631\u0647\u0627.",
    notSuitableFor: "\u0627\u06AF\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0646\u062F \u0646\u0641\u0631 \u0648 \u062D\u062C\u0645 \u0632\u06CC\u0627\u062F \u0645\u062E\u0644\u0648\u0637 \u0622\u0645\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F\u060C \u0628\u0644\u0646\u062F\u0631 \u0631\u0648\u0645\u06CC\u0632\u06CC \u0645\u0646\u0627\u0633\u0628\u200C\u062A\u0631\u0647.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u0645\u0648\u062A\u0648\u0631\u060C \u0634\u0627\u0631\u0698\u062F\u0647\u06CC \u0628\u0627\u062A\u0631\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A \u062A\u06CC\u063A\u0647 \u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u0645\u062D\u0635\u0648\u0644.",
      notCovered: "\u0622\u0633\u06CC\u0628 \u0646\u0627\u0634\u06CC \u0627\u0632 \u0636\u0631\u0628\u0647\u200C\u06CC \u0634\u062F\u06CC\u062F\u060C \u0633\u0642\u0648\u0637 \u062F\u0631 \u0622\u0628 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0622\u062F\u0627\u067E\u062A\u0648\u0631 \u063A\u06CC\u0631\u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u0634\u0646\u0627\u062E\u062A\u0647\u200C\u0634\u062F\u0647",
        items: [
          { key: "\u062A\u06CC\u063A\u0647\u200C\u0647\u0627", value: "\u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF SUS304" },
          { key: "\u0646\u0648\u0639 \u0628\u0627\u062A\u0631\u06CC", value: "\u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u06CC \u0634\u0627\u0631\u0698\u06CC" },
          { key: "\u062F\u0631\u06AF\u0627\u0647 \u0634\u0627\u0631\u0698", value: "USB Type-C" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0628\u0631\u0627\u06CC \u0634\u06CC\u06A9 \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0648 \u0627\u0633\u0645\u0648\u062A\u06CC \u062A\u06A9\u200C\u0646\u0641\u0631\u0647 \u062F\u0631 \u0628\u0627\u0634\u06AF\u0627\u0647 \u0648 \u0633\u0641\u0631 \u0631\u0627\u062D\u062A\u0647\u060C \u0648\u0644\u06CC \u062C\u0627\u06CC \u0645\u062E\u0644\u0648\u0637\u200C\u06A9\u0646 \u062E\u0627\u0646\u06AF\u06CC \u0686\u0646\u062F\u0646\u0641\u0631\u0647 \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647.",
      pros: [
        "\u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u067E\u0631\u06CC\u0632 \u062F\u0631 \u0628\u0627\u0634\u06AF\u0627\u0647 \u0648 \u0633\u0641\u0631 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647",
        "\u0628\u0627 \u06A9\u0627\u0628\u0644 Type-C \u0631\u0627\u06CC\u062C \u0634\u0627\u0631\u0698 \u0645\u06CC\u200C\u0634\u0647",
        "\u062A\u06CC\u063A\u0647\u200C\u0647\u0627\u06CC \u06F6\u06AF\u0627\u0646\u0647 \u067E\u0648\u062F\u0631 \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0631\u0648 \u0633\u0631\u06CC\u0639\u200C\u062A\u0631 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0646"
      ],
      cons: [
        "\u0628\u0631\u0627\u06CC \u062D\u062C\u0645 \u0632\u06CC\u0627\u062F \u06CC\u0627 \u0686\u0646\u062F \u0646\u0641\u0631 \u0645\u0646\u0627\u0633\u0628 \u0646\u06CC\u0633\u062A"
      ],
      intro: "\u0634\u06CC\u06A9\u0631 \u0645\u0639\u0645\u0648\u0644\u06CC \u067E\u0648\u062F\u0631 \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0631\u0648 \u06AF\u0644\u0648\u0644\u0647 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u0627\u06CC\u0646 \u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0628\u0631\u0627\u06CC \u06CC\u06A9 \u0646\u0641\u0631 \u062F\u0631 \u0628\u0627\u0634\u06AF\u0627\u0647\u060C \u0645\u062D\u0644 \u06A9\u0627\u0631 \u06CC\u0627 \u062C\u0627\u062F\u0647 \u0637\u0631\u0627\u062D\u06CC \u0634\u062F\u0647.",
      verdict: "\u0627\u0646\u062A\u062E\u0627\u0628 \u062E\u0648\u0628 \u0628\u0631\u0627\u06CC \u06CC\u06A9 \u0646\u0641\u0631 \u0628\u06CC\u0631\u0648\u0646 \u0627\u0632 \u062E\u0648\u0646\u0647\u061B \u0646\u0647 \u0628\u0631\u0627\u06CC \u0622\u0634\u067E\u0632\u062E\u0627\u0646\u0647\u200C\u06CC \u067E\u0631\u062C\u0645\u0639\u06CC\u062A."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647", "\u0645\u0634\u062E\u0635\u0627\u062A \u067E\u0627\u06CC\u0647: \u062A\u06CC\u063A\u0647 SUS304 \u0648 \u067E\u0648\u0631\u062A Type-C"],
    supplierOffers: [
      {
        id: "off_shk_1",
        supplierId: "sup_shk_arzungardi",
        supplierName: "\u0627\u0631\u0632\u0648\u0646 \u06AF\u0631\u062F\u06CC (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 39e4,
        stock: 85,
        leadTimeHours: 4,
        reliabilityScore: 95,
        fulfillmentRate: 98,
        dispatchTimeHours: 4,
        returnRate: 1.2,
        complaintRate: 0.5,
        isActive: true
      },
      {
        id: "off_shk_2",
        supplierId: "sup_shk_gadgetboom",
        supplierName: "\u06AF\u062C\u062A \u0628\u0648\u0645 (\u067E\u0634\u062A\u06CC\u0628\u0627\u0646)",
        offerPrice: 41e4,
        stock: 50,
        leadTimeHours: 6,
        reliabilityScore: 92,
        fulfillmentRate: 95,
        dispatchTimeHours: 6,
        returnRate: 1.8,
        complaintRate: 0.9,
        isActive: false
      }
    ],
    selectedOfferId: "off_shk_1",
    dna: {
      demandScore: 92,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.2,
      currentMarginPercent: 32,
      supplierReliability: 95,
      returnRiskScore: 12,
      deliveryQuality: 96,
      seasonalityTrend: "UPWARD",
      customerSegment: "\u0648\u0631\u0632\u0634\u06A9\u0627\u0631\u0627\u0646\u060C \u06A9\u0627\u0631\u0645\u0646\u062F\u0627\u0646 \u0648 \u0645\u0633\u0627\u0641\u0631\u0627\u0646",
      eventAffinity: { yalda: 70, nowruz: 85, blackFriday: 95, valentine: 80 }
    },
    isFeatured: true,
    totalSold30d: 380,
    marketMedianPrice: 65e4
  },
  {
    id: "prod_ported_projector",
    slug: "portable-smart-projector",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0647\u0648\u0634\u0645\u0646\u062F \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9\u061B \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC\u060C \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 \u0648 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u062F\u0627\u062E\u0644\u06CC",
    titleEn: "Magcubic Portable Smart Projector WiFi Android 11",
    seoTitle: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9 \u0628\u0627 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9 \u0628\u0627 \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC\u060C \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0627\u0633\u062A\u0631\u06CC\u0648\u061B \u062A\u0635\u0648\u06CC\u0631 \u06F4\u06F0 \u062A\u0627 \u06F1\u06F3\u06F0 \u0627\u06CC\u0646\u0686 \u0628\u062F\u0648\u0646 \u0631\u0627\u06CC\u0627\u0646\u0647. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647.",
    description: "\u0627\u06AF\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0641\u06CC\u0644\u0645 \u06CC\u0627 \u0633\u0631\u06CC\u0627\u0644 \u0631\u0648 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0628\u0628\u06CC\u0646\u06CC\u062F \u0648\u0644\u06CC \u0646\u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0631\u0627\u06CC\u0627\u0646\u0647 \u0648 \u06A9\u0627\u0628\u0644 \u0648\u0635\u0644 \u06A9\u0646\u06CC\u062F\u060C \u0627\u06CC\u0646 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u06CC\u0647 \u0631\u0627\u0647 \u0633\u0627\u062F\u0647\u200C\u0633\u062A. \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 \u062F\u0627\u062E\u0644\u0634 \u0646\u0635\u0628\u0647 \u0648 \u0628\u0627 \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u06CC\u0627 \u0628\u0644\u0648\u062A\u0648\u062B \u0628\u0647 \u06AF\u0648\u0634\u06CC \u0648\u0635\u0644 \u0645\u06CC\u200C\u0634\u0647. \u062A\u0635\u0648\u06CC\u0631\u06CC \u0628\u06CC\u0646 \u06F4\u06F0 \u062A\u0627 \u06F1\u06F3\u06F0 \u0627\u06CC\u0646\u0686 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u06CC\u0627 \u0633\u0642\u0641 \u0645\u06CC\u200C\u0627\u0646\u062F\u0627\u0632\u0647.",
    sku: "PRJ-PORT-MINI-02",
    category: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    subCategory: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0647\u0648\u0634\u0645\u0646\u062F",
    brand: "Magcubic",
    brandFa: "\u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9",
    image: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 425e4,
    originalPrice: 49e5,
    discountPercent: 13,
    baseCost: 32e5,
    targetMargin: 24,
    minMargin: 15,
    status: "PUBLISHED",
    winnerScore: 96,
    confidenceScore: 95,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0633\u0641\u06CC\u062F \u0645\u0627\u062A", hex: "#f8fafc", inStock: true },
      { name: "\u0645\u0634\u06A9\u06CC \u06A9\u0631\u0628\u0646", hex: "#0f172a", inStock: true }
    ],
    usageContexts: [
      { title: "\u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628", description: "\u0628\u0627 \u0686\u0631\u062E\u0634 \u06F1\u06F8\u06F0 \u062F\u0631\u062C\u0647 \u0645\u06CC\u200C\u062A\u0648\u0646\u06CC\u062F \u062A\u0635\u0648\u06CC\u0631 \u0631\u0648 \u0631\u0648\u06CC \u0633\u0642\u0641 \u0647\u0645 \u0628\u0646\u062F\u0627\u0632\u06CC\u062F." },
      { title: "\u062E\u0648\u0646\u0647", description: "\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0647\u0627\u06CC\u06CC \u0645\u062B\u0644 \u06CC\u0648\u062A\u06CC\u0648\u0628 \u0648 \u0641\u06CC\u0644\u06CC\u0645\u0648 \u0631\u0648 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0631\u0648\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u0627\u062C\u0631\u0627 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F." },
      { title: "\u0633\u0641\u0631", description: "\u0642\u0627\u0628\u0644 \u062D\u0645\u0644\u0647 \u0648 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u062F\u0627\u062E\u0644\u06CC \u062F\u0627\u0631\u0647\u060C \u067E\u0633 \u0628\u0631\u0627\u06CC \u062F\u06CC\u062F\u0646 \u0641\u06CC\u0644\u0645 \u062A\u0648\u06CC \u0627\u0642\u0627\u0645\u062A\u06AF\u0627\u0647 \u0628\u0647 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u062C\u062F\u0627 \u0646\u06CC\u0627\u0632 \u0646\u062F\u0627\u0631\u06CC\u062F." }
    ],
    keyFeatures: [
      "\u0686\u0631\u062E\u0634 \u06F1\u06F8\u06F0 \u062F\u0631\u062C\u0647: \u0647\u0645 \u062F\u06CC\u0648\u0627\u0631\u060C \u0647\u0645 \u0633\u0642\u0641 \u0642\u0627\u0628\u0644 \u0627\u0633\u062A\u0641\u0627\u062F\u0647\u200C\u0646.",
      "\u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1: \u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0647\u0627 \u0628\u062F\u0648\u0646 \u0631\u0627\u06CC\u0627\u0646\u0647 \u0627\u062C\u0631\u0627 \u0645\u06CC\u200C\u0634\u0646.",
      "\u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u0648 \u0628\u0644\u0648\u062A\u0648\u062B: \u06AF\u0648\u0634\u06CC \u0622\u06CC\u0641\u0648\u0646 \u06CC\u0627 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u0631\u0648 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0648\u0635\u0644 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F.",
      "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0627\u0633\u062A\u0631\u06CC\u0648 \u062F\u0627\u062E\u0644\u06CC: \u0628\u0631\u0627\u06CC \u0634\u0631\u0648\u0639 \u0628\u0647 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u062C\u062F\u0627 \u0646\u06CC\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u062F\u06CC\u062F\u0646 \u0641\u06CC\u0644\u0645 \u0648 \u0633\u0631\u06CC\u0627\u0644 \u062F\u0631 \u0627\u062A\u0627\u0642 \u06A9\u0645\u200C\u0646\u0648\u0631.",
    notSuitableFor: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627\u06CC \u067E\u0631\u062A\u0627\u0628\u0644 \u06A9\u0648\u0686\u06CC\u06A9 \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0646\u0648\u0631 \u06A9\u0645\u06CC \u062F\u0627\u0631\u0646\u061B \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u0631\u0648\u0634\u0646 \u06CC\u0627 \u0632\u06CC\u0631 \u0646\u0648\u0631 \u0622\u0641\u062A\u0627\u0628 \u062A\u0635\u0648\u06CC\u0631 \u06A9\u0645\u0631\u0646\u06AF \u0645\u06CC\u200C\u0634\u0647. \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u0645\u0648\u0642\u0639\u06CC\u062A\u200C\u0647\u0627 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F\u0634 \u0646\u0645\u06CC\u200C\u06A9\u0646\u06CC\u0645.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0633\u0644\u0627\u0645\u062A \u062A\u0635\u0648\u06CC\u0631\u060C \u0627\u062A\u0635\u0627\u0644 \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u0648 \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0639\u0645\u0644\u06A9\u0631\u062F \u0627\u0633\u067E\u06CC\u06A9\u0631.",
      notCovered: "\u0636\u0631\u0628\u0647\u060C \u0622\u0628\u200C\u062E\u0648\u0631\u062F\u06AF\u06CC \u06CC\u0627 \u067E\u0648\u0634\u0627\u0646\u062F\u0646 \u062F\u0631\u06CC\u0686\u0647\u200C\u06CC \u0647\u0648\u0627 \u0647\u0646\u06AF\u0627\u0645 \u06A9\u0627\u0631."
    },
    specs: [
      {
        group: "\u062A\u0635\u0648\u06CC\u0631 \u0648 \u0627\u062A\u0635\u0627\u0644",
        items: [
          { key: "\u0627\u0628\u0639\u0627\u062F \u062A\u0635\u0648\u06CC\u0631", value: "\u06F4\u06F0 \u062A\u0627 \u06F1\u06F3\u06F0 \u0627\u06CC\u0646\u0686" },
          { key: "\u0633\u06CC\u0633\u062A\u0645\u200C\u0639\u0627\u0645\u0644", value: "\u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 \u062F\u0627\u062E\u0644\u06CC" },
          { key: "\u0627\u062A\u0635\u0627\u0644 \u0628\u06CC\u200C\u0633\u06CC\u0645", value: "\u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u0648 \u0628\u0644\u0648\u062A\u0648\u062B" },
          { key: "\u0627\u0633\u067E\u06CC\u06A9\u0631", value: "\u0627\u0633\u062A\u0631\u06CC\u0648 \u062F\u0627\u062E\u0644\u06CC" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0628\u0631\u0627\u06CC \u062A\u0645\u0627\u0634\u0627\u06CC \u0641\u06CC\u0644\u0645 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u06CC\u0627 \u0633\u0642\u0641 \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u062A\u0627\u0631\u06CC\u06A9 \u06CC\u0627 \u06A9\u0645\u200C\u0646\u0648\u0631 \u06AF\u0632\u06CC\u0646\u0647\u200C\u06CC \u0633\u0627\u062F\u0647 \u0648 \u0628\u06CC\u200C\u062F\u0631\u062F\u0633\u0631\u06CC\u0647\u061B \u0632\u06CC\u0631 \u0646\u0648\u0631 \u0631\u0648\u0632 \u062C\u0627\u06CC \u062A\u0644\u0648\u06CC\u0632\u06CC\u0648\u0646 \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647.",
      pros: [
        "\u0686\u0631\u062E\u0634 \u06F1\u06F8\u06F0 \u062F\u0631\u062C\u0647 \u0628\u0631\u0627\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0648 \u0633\u0642\u0641",
        "\u0627\u062C\u0631\u0627\u06CC \u0645\u0633\u062A\u0642\u06CC\u0645 \u0627\u067E\u200C\u0647\u0627 \u0628\u0627 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 \u0628\u062F\u0648\u0646 \u0631\u0627\u06CC\u0627\u0646\u0647",
        "\u0627\u062A\u0635\u0627\u0644 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0648 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0627\u0633\u062A\u0631\u06CC\u0648 \u062F\u0627\u062E\u0644\u06CC"
      ],
      cons: [
        "\u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u067E\u0631\u0646\u0648\u0631 \u06CC\u0627 \u0632\u06CC\u0631 \u0622\u0641\u062A\u0627\u0628 \u062A\u0635\u0648\u06CC\u0631 \u06A9\u0645\u0631\u0646\u06AF \u0645\u06CC\u200C\u0634\u0647"
      ],
      intro: "\u0628\u06CC\u0634\u062A\u0631 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627\u06CC \u06A9\u0648\u0686\u06CC\u06A9 \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u0631\u0648\u0634\u0646 \u062A\u0635\u0648\u06CC\u0631 \u06A9\u0645\u200C\u062C\u0627\u0646\u06CC \u062F\u0627\u0631\u0646\u061B \u0627\u06AF\u0647 \u0627\u062A\u0627\u0642 \u0631\u0648 \u062A\u0627\u0631\u06CC\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F\u060C \u0627\u06CC\u0646 \u0645\u062F\u0644 \u06A9\u0627\u0631\u062A\u0648\u0646 \u0631\u0648 \u0631\u0627\u0647 \u0645\u06CC\u200C\u0627\u0646\u062F\u0627\u0632\u0647.",
      verdict: "\u0645\u0646\u0627\u0633\u0628 \u0628\u0631\u0627\u06CC \u0634\u0628 \u0648 \u0627\u062A\u0627\u0642 \u06A9\u0645\u200C\u0646\u0648\u0631\u061B \u0646\u0627\u0645\u0646\u0627\u0633\u0628 \u0628\u0631\u0627\u06CC \u0645\u062D\u06CC\u0637\u200C\u0647\u0627\u06CC \u067E\u0631\u0646\u0648\u0631 \u0631\u0648\u0632."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_prj_1",
        supplierId: "sup_prj_shinyshope",
        supplierName: "\u0634\u0627\u06CC\u0646\u06CC \u0634\u0627\u067E (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 32e5,
        stock: 34,
        leadTimeHours: 6,
        reliabilityScore: 96,
        fulfillmentRate: 98,
        dispatchTimeHours: 6,
        returnRate: 0.8,
        complaintRate: 0.3,
        isActive: true
      },
      {
        id: "off_prj_2",
        supplierId: "sup_prj_trendiya",
        supplierName: "\u062A\u0631\u0646\u062F\u06CC\u0627 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062F\u0648\u0645)",
        offerPrice: 335e4,
        stock: 20,
        leadTimeHours: 12,
        reliabilityScore: 91,
        fulfillmentRate: 94,
        dispatchTimeHours: 12,
        returnRate: 1.5,
        complaintRate: 0.8,
        isActive: false
      }
    ],
    selectedOfferId: "off_prj_1",
    dna: {
      demandScore: 96,
      competitionDensity: "HIGH",
      priceElasticity: -0.9,
      currentMarginPercent: 25,
      supplierReliability: 96,
      returnRiskScore: 10,
      deliveryQuality: 98,
      seasonalityTrend: "UPWARD",
      customerSegment: "\u0639\u0644\u0627\u0642\u0647\u200C\u0645\u0646\u062F\u0627\u0646 \u0641\u06CC\u0644\u0645 \u0648 \u0633\u0631\u06CC\u0627\u0644 \u0648 \u0645\u0633\u0627\u0641\u0631\u0627\u0646",
      eventAffinity: { yalda: 90, nowruz: 90, blackFriday: 98, valentine: 85 }
    },
    isFeatured: true,
    totalSold30d: 145,
    marketMedianPrice: 46e5
  },
  {
    id: "prod_ported_action_cam",
    slug: "4k-action-camera",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0627\u06A9\u0634\u0646 \u0627\u06A9\u0646 4K \u0628\u0627 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u0648 \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647",
    titleEn: "Eken 4K Action Camera with Waterproof Case & Dual Screen",
    seoTitle: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0627\u06A9\u0646 4K \u0628\u0627 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u0648 \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0627\u06A9\u0646 4K \u0628\u0627 \u0632\u0627\u0648\u06CC\u0647 \u06F1\u06F7\u06F0 \u062F\u0631\u062C\u0647\u060C \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC\u060C \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 \u0648 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u062A\u0627 \u06F3\u06F0 \u0645\u062A\u0631 \u0628\u0631\u0627\u06CC \u0636\u0628\u0637 \u0633\u0641\u0631\u060C \u0631\u0627\u0646\u0646\u062F\u06AF\u06CC \u0648 \u0648\u0631\u0632\u0634\u200C\u0647\u0627\u06CC \u0622\u0628\u06CC.",
    description: "\u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0633\u0641\u0631\u060C \u0631\u0627\u0646\u0646\u062F\u06AF\u06CC \u06CC\u0627 \u0634\u0646\u0627 \u0631\u0648 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F \u0648\u0644\u06CC \u0646\u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u06AF\u0648\u0634\u06CC\u200C\u062A\u0648\u0646 \u0631\u0648 \u0633\u0631 \u0631\u0627\u0647 \u0622\u0628 \u0648 \u0636\u0631\u0628\u0647 \u0628\u0628\u0631\u06CC\u062F\u061F \u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0627\u06A9\u0646 \u0648\u06CC\u062F\u0626\u0648 \u0631\u0648 \u0628\u0627 \u06A9\u06CC\u0641\u06CC\u062A 4K \u0636\u0628\u0637 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0628\u0627 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u062A\u0627 \u0639\u0645\u0642 \u06F3\u06F0 \u0645\u062A\u0631 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
    sku: "CAM-ACT-4K-03",
    category: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    subCategory: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC",
    brand: "Eken",
    brandFa: "\u0627\u06A9\u0646",
    image: "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 245e4,
    originalPrice: 299e4,
    discountPercent: 18,
    baseCost: 175e4,
    targetMargin: 28,
    minMargin: 16,
    status: "PUBLISHED",
    winnerScore: 89,
    confidenceScore: 92,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0645\u0634\u06A9\u06CC \u0645\u0627\u062A", hex: "#000000", inStock: true },
      { name: "\u0646\u0642\u0631\u0647\u200C\u0627\u06CC", hex: "#94a3b8", inStock: true }
    ],
    usageContexts: [
      { title: "\u0633\u0641\u0631 \u0648 \u0645\u0627\u062C\u0631\u0627\u062C\u0648\u06CC\u06CC", description: "\u06A9\u0648\u0686\u06CC\u06A9 \u0648 \u0642\u0627\u0628\u0644 \u062D\u0645\u0644\u0647 \u0648 \u062A\u0648\u06CC \u06A9\u0648\u0644\u0647 \u062C\u0627\u06CC \u0632\u06CC\u0627\u062F\u06CC \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647." },
      { title: "\u0631\u0627\u0646\u0646\u062F\u06AF\u06CC", description: "\u0628\u0631\u0627\u06CC \u0636\u0628\u0637 \u0645\u0633\u06CC\u0631 \u0628\u062F\u0648\u0646 \u062F\u0631\u06AF\u06CC\u0631 \u06A9\u0631\u062F\u0646 \u06AF\u0648\u0634\u06CC." },
      { title: "\u0648\u0631\u0632\u0634\u200C\u0647\u0627\u06CC \u0622\u0628\u06CC", description: "\u0628\u0627 \u0642\u0631\u0627\u0631 \u06AF\u0631\u0641\u062A\u0646 \u062F\u0627\u062E\u0644 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628." }
    ],
    keyFeatures: [
      "\u0636\u0628\u0637 4K: \u062A\u0635\u0648\u06CC\u0631 \u0628\u0627 \u062C\u0632\u0626\u06CC\u0627\u062A \u0628\u06CC\u0634\u062A\u0631 \u0646\u0633\u0628\u062A \u0628\u0647 \u06A9\u06CC\u0641\u06CC\u062A\u200C\u0647\u0627\u06CC \u067E\u0627\u06CC\u06CC\u0646\u200C\u062A\u0631.",
      "\u0632\u0627\u0648\u06CC\u0647 \u062F\u06CC\u062F \u06F1\u06F7\u06F0 \u062F\u0631\u062C\u0647: \u0635\u062D\u0646\u0647\u200C\u06CC \u0628\u0627\u0632\u062A\u0631\u06CC \u062A\u0648\u06CC \u0642\u0627\u0628 \u0645\u06CC\u200C\u0622\u062F.",
      "\u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647: \u062E\u0648\u062F\u062A\u0648\u0646 \u0631\u0648 \u0647\u0645 \u0645\u0648\u0642\u0639 \u0636\u0628\u0637 \u0645\u06CC\u200C\u0628\u06CC\u0646\u06CC\u062F.",
      "\u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u062A\u0627 \u06F3\u06F0 \u0645\u062A\u0631: \u0628\u0631\u0627\u06CC \u0648\u0631\u0632\u0634\u200C\u0647\u0627\u06CC \u0622\u0628\u06CC.",
      "\u0648\u0627\u06CC\u200C\u0641\u0627\u06CC: \u0627\u062A\u0635\u0627\u0644 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0628\u0647 \u06AF\u0648\u0634\u06CC."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u062F \u0633\u0641\u0631\u060C \u0631\u0627\u0646\u0646\u062F\u06AF\u06CC \u06CC\u0627 \u0648\u0631\u0632\u0634 \u0622\u0628\u06CC \u0631\u0648 \u0636\u0628\u0637 \u06A9\u0646\u0647.",
    notSuitableFor: "\u0636\u062F\u0622\u0628 \u0628\u0648\u062F\u0646 \u0645\u062E\u0635\u0648\u0635 \u062D\u0627\u0644\u062A\u06CC\u0647 \u06A9\u0647 \u062F\u0648\u0631\u0628\u06CC\u0646 \u062A\u0648\u06CC \u06A9\u06CC\u0633 \u0628\u0627\u0634\u0647\u061B \u0628\u062F\u0648\u0646 \u06A9\u06CC\u0633 \u0632\u06CC\u0631 \u0622\u0628 \u0646\u0628\u0631\u06CC\u062F\u0634.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u0636\u0628\u0637 \u062A\u0635\u0648\u06CC\u0631\u060C \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 \u0648 \u0627\u062A\u0635\u0627\u0644 \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC.",
      notCovered: "\u0646\u0641\u0648\u0630 \u0622\u0628 \u0628\u0647 \u0628\u062F\u0646\u0647 \u062F\u0631 \u0635\u0648\u0631\u062A \u0628\u0633\u062A\u0647\u200C\u0646\u0628\u0648\u062F\u0646 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0628\u062F\u0648\u0646 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u062F\u0648\u0631\u0628\u06CC\u0646",
        items: [
          { key: "\u06A9\u06CC\u0641\u06CC\u062A \u0636\u0628\u0637", value: "4K" },
          { key: "\u0632\u0627\u0648\u06CC\u0647 \u062F\u06CC\u062F", value: "\u06F1\u06F7\u06F0 \u062F\u0631\u062C\u0647" },
          { key: "\u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628", value: "\u062A\u0627 \u0639\u0645\u0642 \u06F3\u06F0 \u0645\u062A\u0631 (\u0647\u0645\u0631\u0627\u0647 \u06A9\u06CC\u0633)" },
          { key: "\u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u0648 \u0627\u062A\u0635\u0627\u0644", value: "\u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 + \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0628\u0631\u0627\u06CC \u0636\u0628\u0637 \u0633\u0641\u0631\u060C \u0645\u0633\u06CC\u0631 \u0631\u0627\u0646\u0646\u062F\u06AF\u06CC \u0648 \u0648\u0631\u0632\u0634 \u0622\u0628\u06CC \u0628\u0627 \u06A9\u06CC\u0633 \u0645\u0646\u0627\u0633\u0628\u200C\u0647\u061B \u0648\u0644\u06CC \u0628\u062F\u0648\u0646 \u06A9\u06CC\u0633 \u0646\u0628\u0627\u06CC\u062F \u0632\u06CC\u0631 \u0622\u0628 \u0628\u0631\u0647.",
      pros: [
        "\u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 \u0628\u0631\u0627\u06CC \u062F\u06CC\u062F\u0646 \u06A9\u0627\u062F\u0631 \u062E\u0648\u062F\u062A\u0648\u0646",
        "\u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u062A\u0627 \u06F3\u06F0 \u0645\u062A\u0631",
        "\u0632\u0627\u0648\u06CC\u0647 \u062F\u06CC\u062F \u0639\u0631\u06CC\u0636 \u06F1\u06F7\u06F0 \u062F\u0631\u062C\u0647"
      ],
      cons: [
        "\u062E\u0648\u062F \u0628\u062F\u0646\u0647\u200C\u06CC \u062F\u0648\u0631\u0628\u06CC\u0646 \u0628\u062F\u0648\u0646 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u0646\u06CC\u0633\u062A"
      ],
      intro: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0628\u0627 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628\u060C \u06AF\u0648\u0634\u06CC \u0634\u0645\u0627 \u0631\u0648 \u0627\u0632 \u0622\u0628 \u0648 \u0636\u0631\u0628\u0647\u200C\u06CC \u062C\u0627\u062F\u0647 \u0648 \u0637\u0628\u06CC\u0639\u062A \u062F\u0648\u0631 \u0646\u06AF\u0647 \u0645\u06CC\u200C\u062F\u0627\u0631\u0647.",
      verdict: "\u0627\u06AF\u0647 \u062D\u0648\u0627\u0633\u062A\u0648\u0646 \u0628\u0647 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u06A9\u06CC\u0633 \u062A\u0648\u06CC \u0622\u0628 \u0647\u0633\u062A\u060C \u06AF\u0632\u06CC\u0646\u0647\u200C\u06CC \u062E\u0648\u0628\u06CC\u0647."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u0645\u0648\u062C\u06CC\u200C\u062A\u06A9"],
    supplierOffers: [
      {
        id: "off_cam_1",
        supplierId: "sup_cam_mojiitech",
        supplierName: "\u0645\u0648\u062C\u06CC \u062A\u06A9 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647)",
        offerPrice: 175e4,
        stock: 45,
        leadTimeHours: 6,
        reliabilityScore: 95,
        fulfillmentRate: 97,
        dispatchTimeHours: 5,
        returnRate: 1.1,
        complaintRate: 0.4,
        isActive: true
      }
    ],
    selectedOfferId: "off_cam_1",
    dna: {
      demandScore: 88,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.1,
      currentMarginPercent: 28,
      supplierReliability: 95,
      returnRiskScore: 14,
      deliveryQuality: 95,
      seasonalityTrend: "UPWARD",
      customerSegment: "\u0637\u0628\u06CC\u0639\u062A\u200C\u06AF\u0631\u062F\u0627\u0646 \u0648 \u0645\u0633\u0627\u0641\u0631\u0627\u0646",
      eventAffinity: { yalda: 65, nowruz: 95, blackFriday: 90, valentine: 70 }
    },
    isFeatured: false,
    totalSold30d: 92,
    marketMedianPrice: 28e5
  },
  {
    id: "prod_ported_robot_vacuum",
    slug: "robot-vacuum",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u0628\u0627 \u062A\u06CC\u200C\u06A9\u0634\u06CC \u0648 \u062D\u0633\u06AF\u0631 \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639",
    titleEn: "CleanBot Smart Robot Vacuum and Mop with Obstacle Sensor",
    seoTitle: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u0628\u0627 \u062A\u06CC\u200C\u06A9\u0634\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u0628\u0627 \u062A\u06CC\u200C\u06A9\u0634\u06CC\u060C \u062D\u0633\u06AF\u0631 \u0645\u0627\u0646\u0639 \u0648 \u062D\u0633\u06AF\u0631 \u0636\u062F\u0633\u0642\u0648\u0637 \u0628\u0631\u0627\u06CC \u0646\u0638\u0627\u0641\u062A \u0631\u0648\u0632\u0627\u0646\u0647\u200C\u06CC \u06A9\u0641 \u062E\u0648\u0646\u0647 \u0648 \u062F\u0641\u062A\u0631. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A.",
    description: "\u062C\u0627\u0631\u0648 \u0632\u062F\u0646 \u0648 \u062A\u06CC \u06A9\u0634\u06CC\u062F\u0646 \u0647\u0631 \u0631\u0648\u0632 \u0648\u0642\u062A \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647. \u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u062E\u0648\u062F\u0634 \u0645\u0633\u06CC\u0631\u0634 \u0631\u0648 \u067E\u06CC\u062F\u0627 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u06A9\u0641 \u0631\u0648 \u062C\u0627\u0631\u0648 \u0648 \u062A\u06CC \u0645\u06CC\u200C\u06A9\u0634\u0647. \u062D\u0633\u06AF\u0631 \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639 \u0648 \u062D\u0633\u06AF\u0631 \u0636\u062F\u0633\u0642\u0648\u0637 \u0647\u0645 \u062F\u0627\u0631\u0647.",
    sku: "VAC-ROBOT-XIA-04",
    category: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    subCategory: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F",
    brand: "CleanBot",
    brandFa: "\u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A",
    image: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 1485e4,
    originalPrice: 165e5,
    discountPercent: 10,
    baseCost: 122e5,
    targetMargin: 18,
    minMargin: 12,
    status: "PUBLISHED",
    winnerScore: 98,
    confidenceScore: 97,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0633\u0641\u06CC\u062F", hex: "#ffffff", inStock: true },
      { name: "\u0645\u0634\u06A9\u06CC", hex: "#0f172a", inStock: true }
    ],
    usageContexts: [
      { title: "\u062E\u0648\u0646\u0647", description: "\u0646\u0638\u0627\u0641\u062A \u0631\u0648\u0632\u0627\u0646\u0647\u200C\u06CC \u06A9\u0641 \u0628\u062F\u0648\u0646 \u0648\u0642\u062A \u06AF\u0630\u0627\u0634\u062A\u0646 \u0631\u0648\u0632\u0627\u0646\u0647." },
      { title: "\u062F\u0641\u062A\u0631 \u06A9\u0627\u0631", description: "\u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u062F\u062E\u0627\u0644\u062A \u0645\u062F\u0627\u0648\u0645 \u062F\u0633\u062A\u06CC." },
      { title: "\u0632\u06CC\u0631 \u0645\u0628\u0644\u0645\u0627\u0646", description: "\u062C\u0627\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u062C\u0627\u0631\u0648 \u062F\u0633\u062A\u06CC \u0633\u062E\u062A \u0628\u0647\u0634\u0648\u0646 \u0645\u06CC\u200C\u0631\u0633\u0647." }
    ],
    keyFeatures: [
      "\u0645\u06A9\u0634 \u062A\u0642\u0648\u06CC\u062A\u200C\u0634\u062F\u0647: \u0628\u0631\u0627\u06CC \u062C\u0645\u0639 \u06A9\u0631\u062F\u0646 \u06AF\u0631\u062F\u0648\u063A\u0628\u0627\u0631 \u0627\u0632 \u06A9\u0641.",
      "\u062A\u06CC\u200C\u06A9\u0634\u06CC: \u0639\u0644\u0627\u0648\u0647 \u0628\u0631 \u062C\u0627\u0631\u0648\u060C \u06A9\u0641 \u0631\u0648 \u062A\u0631 \u0647\u0645 \u062A\u0645\u06CC\u0632 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
      "\u062D\u0633\u06AF\u0631 \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639: \u0645\u0633\u06CC\u0631\u0634 \u0631\u0648 \u0628\u0627 \u0645\u0648\u0627\u0646\u0639 \u062A\u0637\u0628\u06CC\u0642 \u0645\u06CC\u200C\u062F\u0647.",
      "\u062D\u0633\u06AF\u0631 \u0636\u062F\u0633\u0642\u0648\u0637: \u0628\u0631\u0627\u06CC \u062C\u0644\u0648\u06AF\u06CC\u0631\u06CC \u0627\u0632 \u0627\u0641\u062A\u0627\u062F\u0646 \u0627\u0632 \u0644\u0628\u0647.",
      "\u0646\u0627\u0648\u0628\u0631\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631: \u0628\u062F\u0648\u0646 \u062F\u062E\u0627\u0644\u062A \u062F\u0633\u062A\u06CC \u062D\u0631\u06A9\u062A \u0645\u06CC\u200C\u06A9\u0646\u0647."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u0646\u0638\u0627\u0641\u062A \u0631\u0648\u0632\u0627\u0646\u0647\u200C\u06CC \u06A9\u0641 \u062E\u0648\u0646\u0647 \u06CC\u0627 \u062F\u0641\u062A\u0631.",
    notSuitableFor: "\u06AF\u0648\u0634\u0647\u200C\u0647\u0627 \u0648 \u0644\u0628\u0647\u200C\u06CC \u0645\u0628\u0644 \u0645\u0645\u06A9\u0646\u0647 \u06A9\u0627\u0645\u0644 \u062A\u0645\u06CC\u0632 \u0646\u0634\u0647\u061B \u0646\u0638\u0627\u0641\u062A \u062F\u0642\u06CC\u0642 \u06AF\u0627\u0647\u06CC \u0628\u0647 \u062C\u0627\u0631\u0648 \u062F\u0633\u062A\u06CC \u0647\u0645 \u0646\u06CC\u0627\u0632 \u062F\u0627\u0631\u0647.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u0645\u06A9\u0634\u060C \u062D\u0631\u06A9\u062A \u0648 \u062D\u0633\u06AF\u0631\u0647\u0627\u06CC \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639 \u0648 \u0633\u0642\u0648\u0637.",
      notCovered: "\u0636\u0631\u0628\u0647\u060C \u06A9\u0634\u06CC\u062F\u0646 \u0645\u0627\u06CC\u0639\u0627\u062A \u0632\u06CC\u0627\u062F \u06CC\u0627 \u0645\u0648\u0627\u0646\u0639 \u0633\u06CC\u0645\u06CC \u0648 \u0631\u0647\u0627\u200C\u0634\u062F\u0647 \u0631\u0648\u06CC \u06A9\u0641."
    },
    specs: [
      {
        group: "\u0639\u0645\u0644\u06A9\u0631\u062F \u0646\u0638\u0627\u0641\u062A",
        items: [
          { key: "\u0646\u0648\u0639 \u0646\u0638\u0627\u0641\u062A", value: "\u062C\u0627\u0631\u0648 \u0648 \u062A\u06CC\u200C\u06A9\u0634\u06CC" },
          { key: "\u062D\u0633\u06AF\u0631\u0647\u0627", value: "\u062D\u0633\u06AF\u0631 \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639 \u0648 \u0636\u062F\u0633\u0642\u0648\u0637" },
          { key: "\u0646\u0627\u0648\u0628\u0631\u06CC", value: "\u0645\u0633\u06CC\u0631\u200C\u06CC\u0627\u0628\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631" }
        ]
      }
    ],
    expertReview: {
      summary: "\u06A9\u0627\u0631 \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u06CC \u062C\u0627\u0631\u0648 \u0648 \u062A\u06CC \u06A9\u0634\u06CC\u062F\u0646 \u06A9\u0641 \u0631\u0648 \u0633\u0628\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u0647\u061B \u0648\u0644\u06CC \u0628\u0631\u0627\u06CC \u06AF\u0648\u0634\u0647\u200C\u0647\u0627\u06CC \u062A\u0646\u06AF \u0648 \u062A\u0645\u06CC\u0632\u06A9\u0627\u0631\u06CC \u0639\u0645\u06CC\u0642\u060C \u0647\u0646\u0648\u0632 \u06AF\u0627\u0647\u06CC \u0628\u0647 \u062C\u0627\u0631\u0648 \u062F\u0633\u062A\u06CC \u0646\u06CC\u0627\u0632 \u0645\u06CC\u200C\u0634\u0647.",
      pros: [
        "\u062A\u0631\u06A9\u06CC\u0628 \u062C\u0627\u0631\u0648 \u0648 \u062A\u06CC\u200C\u06A9\u0634\u06CC \u062F\u0631 \u062D\u0631\u06A9\u062A \u062E\u0648\u062F\u06A9\u0627\u0631",
        "\u062D\u0633\u06AF\u0631 \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639 \u0648 \u0636\u062F\u0633\u0642\u0648\u0637",
        "\u0631\u0633\u06CC\u062F\u0646 \u0631\u0627\u062D\u062A \u0628\u0647 \u0632\u06CC\u0631 \u0645\u0628\u0644 \u0648 \u062A\u062E\u062A"
      ],
      cons: [
        "\u06AF\u0648\u0634\u0647\u200C\u0647\u0627 \u0648 \u0644\u0628\u0647\u200C\u0647\u0627\u06CC \u062A\u0646\u06AF \u0645\u0628\u0644 \u0645\u0645\u06A9\u0646\u0647 \u06A9\u0627\u0645\u0644 \u062A\u0645\u06CC\u0632 \u0646\u0634\u0646"
      ],
      intro: "\u0627\u06AF\u0647 \u0647\u062F\u0641 \u06A9\u0645 \u06A9\u0631\u062F\u0646 \u0632\u062D\u0645\u062A \u0646\u0638\u0627\u0641\u062A \u0631\u0648\u0632\u0627\u0646\u0647\u200C\u06CC \u06A9\u0641\u0647\u060C \u0631\u0628\u0627\u062A \u0627\u06CC\u0646 \u06A9\u0627\u0631 \u0631\u0648 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u062F\u0647.",
      verdict: "\u06A9\u0645\u06A9 \u062E\u0648\u0628 \u0628\u0631\u0627\u06CC \u0646\u0638\u0627\u0641\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u060C \u0646\u0647 \u062C\u0627\u06CC\u06AF\u0632\u06CC\u0646 \u0635\u062F\u062F\u0631\u0635\u062F\u06CC \u062A\u0645\u06CC\u0632\u06A9\u0627\u0631\u06CC \u062F\u0642\u06CC\u0642 \u062F\u0633\u062A\u06CC."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_vac_1",
        supplierId: "sup_vac_mirobot",
        supplierName: "\u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 122e5,
        stock: 22,
        leadTimeHours: 4,
        reliabilityScore: 99,
        fulfillmentRate: 99,
        dispatchTimeHours: 4,
        returnRate: 0.4,
        complaintRate: 0.2,
        isActive: true
      }
    ],
    selectedOfferId: "off_vac_1",
    dna: {
      demandScore: 97,
      competitionDensity: "MEDIUM",
      priceElasticity: -0.7,
      currentMarginPercent: 18,
      supplierReliability: 99,
      returnRiskScore: 6,
      deliveryQuality: 99,
      seasonalityTrend: "STABLE",
      customerSegment: "\u062E\u0627\u0646\u0648\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0634\u0627\u063A\u0644 \u0648 \u062F\u0641\u0627\u062A\u0631 \u06A9\u0627\u0631",
      eventAffinity: { yalda: 85, nowruz: 99, blackFriday: 95, valentine: 60 }
    },
    isFeatured: true,
    totalSold30d: 56,
    marketMedianPrice: 159e5
  },
  {
    id: "prod_ported_g_lamp",
    slug: "g-lamp-smart-speaker",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0686\u0631\u0627\u063A \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 G-Lamp \u0628\u0627 \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0648 \u0631\u0642\u0635 \u0646\u0648\u0631",
    titleEn: "G-Lamp Bluetooth Speaker Wireless Charger & LED Night Lamp",
    seoTitle: "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0686\u0631\u0627\u063A G-Lamp \u0628\u0627 \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "G-Lamp \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B\u060C \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u06F1\u06F5 \u0648\u0627\u062A\u060C \u0631\u0642\u0635 \u0646\u0648\u0631 \u06F2\u06F5\u06F6 \u0631\u0646\u06AF\u060C \u0631\u0627\u062F\u06CC\u0648 FM \u0648 \u0633\u0627\u0639\u062A \u0632\u0646\u06AF\u200C\u062F\u0627\u0631 \u0631\u0648 \u062A\u0648\u06CC \u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0627\u06CC \u0645\u06CC\u0632 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u062C\u0645\u0639 \u06A9\u0631\u062F\u0647.",
    description: "\u06A9\u0627\u0628\u0644 \u0634\u0627\u0631\u0698\u060C \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0648 \u0686\u0631\u0627\u063A \u0634\u0628 \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0633\u0647 \u062C\u0627\u06CC \u0645\u062E\u062A\u0644\u0641 \u0645\u06CC\u0632 \u06CC\u0627 \u06A9\u0646\u0627\u0631 \u062A\u062E\u062A \u062C\u0627 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0646. G-Lamp \u0627\u06CC\u0646 \u0633\u0647 \u06A9\u0627\u0631 \u0631\u0648 \u062A\u0648\u06CC \u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u062C\u0645\u0639 \u06A9\u0631\u062F\u0647 \u062A\u0627 \u0641\u0636\u0627\u06CC \u06A9\u0645\u062A\u0631\u06CC \u0628\u06AF\u06CC\u0631\u0647.",
    sku: "LMP-GLAMP-RGB-05",
    category: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    subCategory: "\u0686\u0631\u0627\u063A \u0647\u0648\u0634\u0645\u0646\u062F \u0686\u0646\u062F\u06A9\u0627\u0631\u0647",
    brand: "Gordiyeh Audio",
    brandFa: "\u06AF\u064F\u0631\u062F\u06CC\u0647",
    image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 89e4,
    originalPrice: 125e4,
    discountPercent: 28,
    baseCost: 59e4,
    targetMargin: 34,
    minMargin: 20,
    status: "PUBLISHED",
    winnerScore: 95,
    confidenceScore: 96,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0633\u0641\u06CC\u062F", hex: "#ffffff", inStock: true },
      { name: "\u0645\u0634\u06A9\u06CC", hex: "#1e293b", inStock: true }
    ],
    usageContexts: [
      { title: "\u0645\u06CC\u0632 \u06A9\u0627\u0631", description: "\u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u06AF\u0648\u0634\u06CC \u0648 \u0645\u0648\u0633\u06CC\u0642\u06CC \u062A\u0648\u06CC \u06CC\u0647 \u062C\u0627." },
      { title: "\u06A9\u0646\u0627\u0631 \u062A\u062E\u062A", description: "\u0686\u0631\u0627\u063A\u060C \u0633\u0627\u0639\u062A \u0648 \u0632\u0646\u06AF \u0647\u0634\u062F\u0627\u0631 \u062A\u0648\u06CC \u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647." },
      { title: "\u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u06CC\u0627 \u0627\u062A\u0627\u0642 \u0646\u0634\u06CC\u0645\u0646 \u06A9\u0648\u0686\u06CC\u06A9", description: "\u0631\u0642\u0635 \u0646\u0648\u0631 \u0645\u0648\u0632\u06CC\u06A9\u0627\u0644 \u0628\u0631\u0627\u06CC \u0641\u0636\u0627\u06CC \u0634\u0628\u0627\u0646\u0647." }
    ],
    keyFeatures: [
      "\u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u06F1\u06F5 \u0648\u0627\u062A: \u06AF\u0648\u0634\u06CC\u200C\u0647\u0627\u06CC \u0645\u062C\u0647\u0632 \u0628\u0647 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0631\u0648 \u0628\u062F\u0648\u0646 \u06A9\u0627\u0628\u0644 \u0634\u0627\u0631\u0698 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
      "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B: \u0645\u0648\u0633\u06CC\u0642\u06CC \u06AF\u0648\u0634\u06CC \u0631\u0648 \u067E\u062E\u0634 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
      "\u0631\u0642\u0635 \u0646\u0648\u0631 \u0645\u0648\u0632\u06CC\u06A9\u0627\u0644 \u06F2\u06F5\u06F6 \u0631\u0646\u06AF: \u0646\u0648\u0631 \u0628\u0627 \u0645\u0648\u0633\u06CC\u0642\u06CC \u0647\u0645\u0627\u0647\u0646\u06AF \u0645\u06CC\u200C\u0634\u0647.",
      "\u0631\u0627\u062F\u06CC\u0648 FM \u0648 \u0633\u0627\u0639\u062A \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644: \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u06AF\u0648\u0634\u06CC \u0647\u0645 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0646.",
      "\u0632\u0646\u06AF \u0647\u0634\u062F\u0627\u0631: \u062C\u0627\u06CC \u0633\u0627\u0639\u062A \u0632\u0646\u06AF\u200C\u062F\u0627\u0631 \u0631\u0648 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u0645\u06CC\u0632 \u06A9\u0627\u0631 \u06CC\u0627 \u06A9\u0646\u0627\u0631 \u062A\u062E\u062A \u0631\u0648 \u0645\u0631\u062A\u0628\u200C\u062A\u0631 \u0645\u06CC\u200C\u062E\u0648\u0627\u062F.",
    notSuitableFor: "\u0627\u06AF\u0647 \u06AF\u0648\u0634\u06CC\u200C\u062A\u0648\u0646 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0646\u062F\u0627\u0631\u0647\u060C \u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u0647 \u06A9\u0627\u0631\u062A\u0648\u0646 \u0646\u0645\u06CC\u200C\u0622\u062F. G-Lamp \u0628\u0631\u0627\u06CC \u0645\u06CC\u0632 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u0637\u0631\u0627\u062D\u06CC \u0634\u062F\u0647\u060C \u0646\u0647 \u0628\u0631\u0627\u06CC \u0645\u0647\u0645\u0648\u0646\u06CC \u06CC\u0627 \u0641\u0636\u0627\u06CC \u0628\u0632\u0631\u06AF.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0627\u062A\u0635\u0627\u0644 \u0628\u0644\u0648\u062A\u0648\u062B\u060C \u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645\u060C \u0646\u0648\u0631\u067E\u0631\u062F\u0627\u0632\u06CC \u0648 \u0633\u0627\u0639\u062A \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644.",
      notCovered: "\u0636\u0631\u0628\u0647 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0622\u062F\u0627\u067E\u062A\u0648\u0631 \u063A\u06CC\u0631\u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F."
    },
    specs: [
      {
        group: "\u0627\u0645\u06A9\u0627\u0646\u0627\u062A \u062F\u0633\u062A\u06AF\u0627\u0647",
        items: [
          { key: "\u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645", value: "\u06F1\u06F5 \u0648\u0627\u062A (\u0641\u0642\u0637 \u06AF\u0648\u0634\u06CC\u200C\u0647\u0627\u06CC \u062F\u0627\u0631\u0627\u06CC \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645)" },
          { key: "\u0646\u0648\u0631\u067E\u0631\u062F\u0627\u0632\u06CC", value: "\u0631\u0642\u0635 \u0646\u0648\u0631 \u0645\u0648\u0632\u06CC\u06A9\u0627\u0644 \u06F2\u06F5\u06F6 \u0631\u0646\u06AF" },
          { key: "\u067E\u062E\u0634 \u0635\u062F\u0627", value: "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B + \u0631\u0627\u062F\u06CC\u0648 FM" },
          { key: "\u0633\u0627\u0639\u062A", value: "\u0633\u0627\u0639\u062A \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644 + \u0632\u0646\u06AF \u0647\u0634\u062F\u0627\u0631" }
        ]
      }
    ],
    expertReview: {
      summary: "\u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0627\u06CC \u062E\u0644\u0648\u062A \u06A9\u0631\u062F\u0646 \u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0648 \u06A9\u0646\u0627\u0631 \u062A\u062E\u062A\u061B \u0628\u0647 \u062F\u0631\u062F \u06A9\u0633\u0627\u06CC\u06CC \u06A9\u0647 \u06AF\u0648\u0634\u06CC \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0646\u062F\u0627\u0631\u0646 \u06CC\u0627 \u0635\u062F\u0627\u06CC \u0645\u0647\u0645\u0648\u0646\u06CC \u0645\u06CC\u200C\u062E\u0648\u0627\u0646 \u0646\u0645\u06CC\u200C\u062E\u0648\u0631\u0647.",
      pros: [
        "\u062A\u062C\u0645\u06CC\u0639 \u0627\u0633\u067E\u06CC\u06A9\u0631\u060C \u0686\u0631\u0627\u063A \u0648 \u0633\u0627\u0639\u062A \u0631\u0648\u06CC \u0645\u06CC\u0632",
        "\u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u06F1\u06F5 \u0648\u0627\u062A \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u06A9\u0627\u0628\u0644 \u0645\u062F\u0627\u0648\u0645 \u06AF\u0648\u0634\u06CC",
        "\u062F\u0627\u0631\u0627\u06CC \u0631\u0627\u062F\u06CC\u0648 FM \u0648 \u0633\u0627\u0639\u062A \u0632\u0646\u06AF\u200C\u062F\u0627\u0631 \u0645\u0633\u062A\u0642\u0644"
      ],
      cons: [
        "\u0628\u0631\u0627\u06CC \u06AF\u0648\u0634\u06CC\u200C\u0647\u0627\u06CC \u0628\u062F\u0648\u0646 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u067E\u062F\u0634 \u06A9\u0627\u0631 \u0646\u0645\u06CC\u200C\u06A9\u0646\u0647",
        "\u0635\u062F\u0627\u06CC \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0645\u062E\u0635\u0648\u0635 \u0645\u06CC\u0632 \u0648 \u0627\u062A\u0627\u0642\u0647\u060C \u0646\u0647 \u0641\u0636\u0627\u06CC \u0628\u0632\u0631\u06AF"
      ],
      intro: "\u0627\u06AF\u0647 \u0686\u0646\u062F \u062A\u0627 \u06A9\u0627\u0628\u0644 \u0631\u0648\u06CC \u0645\u06CC\u0632 \u062F\u0627\u0631\u06CC\u062F\u060C G-Lamp \u06A9\u0627\u0631 \u0633\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0631\u0648 \u06A9\u0646\u0627\u0631 \u0647\u0645 \u062C\u0645\u0639 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
      verdict: "\u062E\u0648\u0628 \u0628\u0631\u0627\u06CC \u0645\u06CC\u0632 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628\u060C \u0646\u0627\u06A9\u0627\u0641\u06CC \u0628\u0631\u0627\u06CC \u0645\u0647\u0645\u0648\u0646\u06CC."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0631\u062A\u0631\u06CC\u062C \u06A9\u0627\u0644\u0627"],
    supplierOffers: [
      {
        id: "off_glamp_1",
        supplierId: "sup_glamp_cartridge",
        supplierName: "\u06A9\u0627\u0631\u062A\u0631\u06CC\u062C \u06A9\u0627\u0644\u0627 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647)",
        offerPrice: 59e4,
        stock: 120,
        leadTimeHours: 4,
        reliabilityScore: 96,
        fulfillmentRate: 98,
        dispatchTimeHours: 4,
        returnRate: 1,
        complaintRate: 0.4,
        isActive: true
      }
    ],
    selectedOfferId: "off_glamp_1",
    dna: {
      demandScore: 95,
      competitionDensity: "HIGH",
      priceElasticity: -1.4,
      currentMarginPercent: 34,
      supplierReliability: 96,
      returnRiskScore: 11,
      deliveryQuality: 97,
      seasonalityTrend: "PEAK",
      customerSegment: "\u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628",
      eventAffinity: { yalda: 88, nowruz: 85, blackFriday: 99, valentine: 95 }
    },
    isFeatured: true,
    totalSold30d: 410,
    marketMedianPrice: 105e4
  },
  {
    id: "prod_ported_astronaut_lamp",
    slug: "astronaut-galaxy-lamp",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0637\u0631\u062D \u0641\u0636\u0627\u0646\u0648\u0631\u062F \u0628\u0627 \u06A9\u0646\u062A\u0631\u0644 \u0627\u0632 \u0631\u0627\u0647 \u062F\u0648\u0631",
    titleEn: "Astronaut Galaxy Star Projector Lamp with Remote Control",
    seoTitle: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0641\u0636\u0627\u0646\u0648\u0631\u062F \u0628\u0627 \u0631\u06CC\u0645\u0648\u062A | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0637\u0631\u062D \u0641\u0636\u0627\u0646\u0648\u0631\u062F \u0628\u0627 \u0631\u06CC\u0645\u0648\u062A\u060C \u0633\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06F3\u06F6\u06F0 \u062F\u0631\u062C\u0647 \u0648 \u062A\u0627\u06CC\u0645\u0631 \u062E\u0627\u0645\u0648\u0634\u06CC \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628. \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u0634 \u0631\u0648 \u0647\u0645 \u0646\u0648\u0634\u062A\u06CC\u0645.",
    description: "\u0627\u06AF\u0647 \u062F\u0648\u0633\u062A \u062F\u0627\u0631\u06CC\u062F \u0634\u0628\u200C\u0647\u0627 \u0628\u0627 \u0646\u0648\u0631 \u0645\u0644\u0627\u06CC\u0645 \u0648 \u0641\u0636\u0627\u06CC \u0622\u0631\u0648\u0645 \u0628\u062E\u0648\u0627\u0628\u06CC\u062F\u060C \u0627\u06CC\u0646 \u0686\u0631\u0627\u063A \u0622\u0633\u0645\u0648\u0646 \u067E\u0631\u0633\u062A\u0627\u0631\u0647 \u0648 \u0633\u062D\u0627\u0628\u06CC\u200C\u0647\u0627\u06CC \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0686\u0646\u062F\u0631\u0646\u06AF \u0631\u0648 \u0631\u0648\u06CC \u0633\u0642\u0641 \u0648 \u062F\u06CC\u0648\u0627\u0631 \u0645\u06CC\u200C\u0627\u0646\u062F\u0627\u0632\u0647.",
    sku: "LMP-ASTRO-GALAXY-06",
    category: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    subCategory: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC",
    brand: "Starry Sky",
    brandFa: "\u0627\u0633\u062A\u0627\u0631\u06CC \u0627\u0633\u06A9\u0627\u06CC",
    image: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 94e4,
    originalPrice: 135e4,
    discountPercent: 30,
    baseCost: 62e4,
    targetMargin: 34,
    minMargin: 20,
    status: "PUBLISHED",
    winnerScore: 97,
    confidenceScore: 98,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0633\u0641\u06CC\u062F", hex: "#ffffff", inStock: true }
    ],
    usageContexts: [
      { title: "\u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628", description: "\u0646\u0648\u0631 \u0634\u0628\u0627\u0646\u0647\u200C\u06CC \u0645\u0644\u0627\u06CC\u0645 \u0631\u0648\u06CC \u0633\u0642\u0641 \u0648 \u062F\u06CC\u0648\u0627\u0631." },
      { title: "\u0627\u062A\u0627\u0642 \u0646\u0634\u06CC\u0645\u0646", description: "\u062D\u0627\u0644\u200C\u0648\u0647\u0648\u0627\u06CC \u0634\u0628\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0641\u06CC\u0644\u0645 \u062F\u06CC\u062F\u0646 \u06CC\u0627 \u0627\u0633\u062A\u0631\u0627\u062D\u062A." },
      { title: "\u0647\u062F\u06CC\u0647", description: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u0686\u0631\u0627\u063A \u062F\u06A9\u0648\u0631\u06CC \u0648 \u0645\u062A\u0641\u0627\u0648\u062A \u062F\u0648\u0633\u062A \u062F\u0627\u0631\u0647." }
    ],
    keyFeatures: [
      "\u0633\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u0628\u0627 \u0686\u0631\u062E\u0634 \u06F3\u06F6\u06F0 \u062F\u0631\u062C\u0647: \u0632\u0627\u0648\u06CC\u0647\u200C\u06CC \u062A\u0627\u0628\u0634 \u0631\u0648 \u062E\u0648\u062F\u062A\u0648\u0646 \u062A\u0646\u0638\u06CC\u0645 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F.",
      "\u062A\u0627\u06CC\u0645\u0631 \u062E\u0627\u0645\u0648\u0634\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631: \u0634\u0628\u200C\u0647\u0627 \u062E\u0648\u062F\u0634 \u062E\u0627\u0645\u0648\u0634 \u0645\u06CC\u200C\u0634\u0647.",
      "\u06A9\u0646\u062A\u0631\u0644 \u0627\u0632 \u0631\u0627\u0647 \u062F\u0648\u0631: \u0628\u062F\u0648\u0646 \u0628\u0644\u0646\u062F \u0634\u062F\u0646 \u0627\u0632 \u062A\u062E\u062A \u062A\u0646\u0638\u06CC\u0645\u0634 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F.",
      "\u0646\u0648\u0631 \u0686\u0646\u062F\u0631\u0646\u06AF: \u0622\u0633\u0645\u0648\u0646 \u067E\u0631\u0633\u062A\u0627\u0631\u0647 \u0648 \u0633\u062D\u0627\u0628\u06CC\u200C\u0647\u0627."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u0646\u0648\u0631 \u062F\u06A9\u0648\u0631\u06CC \u0648 \u0645\u0644\u0627\u06CC\u0645 \u0645\u06CC\u200C\u062E\u0648\u0627\u062F.",
    notSuitableFor: "\u0628\u0631\u0627\u06CC \u0645\u0637\u0627\u0644\u0639\u0647 \u06CC\u0627 \u0631\u0648\u0634\u0646 \u06A9\u0631\u062F\u0646 \u0627\u062A\u0627\u0642 \u0637\u0631\u0627\u062D\u06CC \u0646\u0634\u062F\u0647\u061B \u0646\u0642\u0634\u0634 \u0633\u0627\u062E\u062A\u0646 \u0641\u0636\u0627\u06CC \u0634\u0628\u0627\u0646\u0647\u200C\u0633\u062A.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u062A\u0627\u0628\u0634 \u0646\u0648\u0631\u060C \u0631\u06CC\u0645\u0648\u062A \u06A9\u0646\u062A\u0631\u0644 \u0648 \u062A\u0627\u06CC\u0645\u0631.",
      notCovered: "\u0633\u0642\u0648\u0637 \u0627\u0632 \u0627\u0631\u062A\u0641\u0627\u0639 \u06CC\u0627 \u0636\u0631\u0628\u0647 \u0628\u0647 \u0644\u0646\u0632."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u0686\u0631\u0627\u063A",
        items: [
          { key: "\u0686\u0631\u062E\u0634 \u0633\u0631", value: "\u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06F3\u06F6\u06F0 \u062F\u0631\u062C\u0647" },
          { key: "\u06A9\u0646\u062A\u0631\u0644", value: "\u0631\u06CC\u0645\u0648\u062A \u06A9\u0646\u062A\u0631\u0644 \u0627\u0632 \u0631\u0627\u0647 \u062F\u0648\u0631" },
          { key: "\u062A\u0627\u06CC\u0645\u0631", value: "\u062A\u0627\u06CC\u0645\u0631 \u062E\u0627\u0645\u0648\u0634\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0686\u0631\u0627\u063A \u062F\u06A9\u0648\u0631\u06CC \u0622\u0631\u0627\u0645 \u0628\u0631\u0627\u06CC \u0633\u0642\u0641 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u0628\u0627 \u06A9\u0646\u062A\u0631\u0644 \u0627\u0632 \u0631\u0627\u0647 \u062F\u0648\u0631\u061B \u0646\u0648\u0631 \u0645\u0637\u0627\u0644\u0639\u0647 \u0646\u0645\u06CC\u200C\u062F\u0647.",
      pros: [
        "\u0686\u0631\u062E\u0634 \u06F3\u06F6\u06F0 \u062F\u0631\u062C\u0647\u200C\u06CC \u0633\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u0628\u0631\u0627\u06CC \u062C\u0647\u062A \u062F\u0644\u062E\u0648\u0627\u0647",
        "\u062A\u0627\u06CC\u0645\u0631 \u062E\u0627\u0645\u0648\u0634\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u0648 \u0631\u06CC\u0645\u0648\u062A \u06A9\u0646\u062A\u0631\u0644"
      ],
      cons: [
        "\u0628\u0631\u0627\u06CC \u0645\u0637\u0627\u0644\u0639\u0647 \u06CC\u0627 \u0631\u0648\u0634\u0646 \u06A9\u0631\u062F\u0646 \u06A9\u0627\u0645\u0644 \u0627\u062A\u0627\u0642 \u0633\u0627\u062E\u062A\u0647 \u0646\u0634\u062F\u0647"
      ],
      intro: "\u0628\u0631\u0627\u06CC \u0633\u0627\u062E\u062A\u0646 \u0641\u0636\u0627\u06CC \u0622\u0631\u0648\u0645 \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u0645\u0648\u0642\u0639 \u0634\u0628 \u0633\u0627\u062E\u062A\u0647 \u0634\u062F\u0647.",
      verdict: "\u0627\u0646\u062A\u062E\u0627\u0628 \u062E\u0648\u0628 \u0628\u0631\u0627\u06CC \u0646\u0648\u0631 \u0634\u0628\u0627\u0646\u0647 \u0648 \u0647\u062F\u06CC\u0647\u061B \u0646\u0647 \u0628\u0631\u0627\u06CC \u0686\u0631\u0627\u063A \u0645\u0637\u0627\u0644\u0639\u0647."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_astro_1",
        supplierId: "sup_astro_trendiya",
        supplierName: "\u062A\u0631\u0646\u062F\u06CC\u0627 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 62e4,
        stock: 95,
        leadTimeHours: 4,
        reliabilityScore: 98,
        fulfillmentRate: 98,
        dispatchTimeHours: 4,
        returnRate: 0.9,
        complaintRate: 0.3,
        isActive: true
      }
    ],
    selectedOfferId: "off_astro_1",
    dna: {
      demandScore: 98,
      competitionDensity: "HIGH",
      priceElasticity: -1.3,
      currentMarginPercent: 34,
      supplierReliability: 98,
      returnRiskScore: 9,
      deliveryQuality: 98,
      seasonalityTrend: "PEAK",
      customerSegment: "\u0647\u062F\u06CC\u0647 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628",
      eventAffinity: { yalda: 95, nowruz: 90, blackFriday: 99, valentine: 99 }
    },
    isFeatured: true,
    totalSold30d: 520,
    marketMedianPrice: 115e4
  },
  {
    id: "prod_ported_microderm",
    slug: "microderm-blackhead-remover",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0645\u0646\u0627\u0641\u0630 \u067E\u0648\u0633\u062A \u0635\u0648\u0631\u062A",
    titleEn: "InFace Pore Vacuum Blackhead Remover 3 Suction Levels",
    seoTitle: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 \u0648 \u06F4 \u0633\u0631 \u0645\u062C\u0632\u0627 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u062C\u0648\u0634\u200C\u0647\u0627\u06CC \u0633\u0631\u0633\u06CC\u0627\u0647. \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A\u061B \u0645\u0648\u0627\u0631\u062F \u0627\u062D\u062A\u06CC\u0627\u0637 \u0631\u0648 \u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u062E\u0648\u0646\u06CC\u062F.",
    description: "\u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u062C\u0648\u0634\u200C\u0647\u0627\u06CC \u0633\u0631\u0633\u06CC\u0627\u0647\u060C \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u0645\u06A9\u0634 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 \u0648 \u06F4 \u0633\u0631 \u0645\u062C\u0632\u0627 \u062F\u0627\u0631\u0647 \u062A\u0627 \u0634\u062F\u062A \u0648 \u0633\u0631 \u0631\u0648 \u062E\u0648\u062F\u062A\u0648\u0646 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F. \u0646\u062A\u06CC\u062C\u0647 \u0628\u0631\u0627\u06CC \u0647\u0631 \u067E\u0648\u0633\u062A\u06CC \u0641\u0631\u0642 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0627\u06CC\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A.",
    sku: "BEA-MICRODERM-07",
    category: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A",
    subCategory: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u062E\u0627\u0646\u06AF\u06CC",
    brand: "InFace",
    brandFa: "\u0627\u06CC\u0646\u200C\u0641\u06CC\u0633",
    image: "/assets/products/microderm.webp",
    gallery: [
      "/assets/products/microderm.webp"
    ],
    retailPrice: 49e4,
    originalPrice: 68e4,
    discountPercent: 27,
    baseCost: 31e4,
    targetMargin: 36,
    minMargin: 20,
    status: "PUBLISHED",
    winnerScore: 90,
    confidenceScore: 93,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0633\u0641\u06CC\u062F", hex: "#ffe4e6", inStock: true }
    ],
    usageContexts: [
      { title: "\u0645\u0631\u0627\u0642\u0628\u062A \u0647\u0641\u062A\u06AF\u06CC \u067E\u0648\u0633\u062A \u062F\u0631 \u062E\u0648\u0646\u0647", description: "\u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630." },
      { title: "\u0646\u0627\u062D\u06CC\u0647\u200C\u0647\u0627\u06CC \u067E\u0631\u0686\u0631\u0628 \u0635\u0648\u0631\u062A", description: "\u0628\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u0633\u0631 \u0645\u0646\u0627\u0633\u0628." }
    ],
    keyFeatures: [
      "\u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634: \u0634\u062F\u062A \u0631\u0648 \u062E\u0648\u062F\u062A\u0648\u0646 \u06A9\u0645 \u0648 \u0632\u06CC\u0627\u062F \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F.",
      "\u06F4 \u0633\u0631 \u0645\u062C\u0632\u0627: \u0628\u0631\u0627\u06CC \u0646\u0648\u0627\u062D\u06CC \u0648 \u0646\u06CC\u0627\u0632\u0647\u0627\u06CC \u0645\u062E\u062A\u0644\u0641 \u0635\u0648\u0631\u062A."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u062F \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0631\u0648 \u062E\u0648\u062F\u0634 \u062F\u0631 \u062E\u0648\u0646\u0647 \u0627\u0646\u062C\u0627\u0645 \u0628\u062F\u0647.",
    notSuitableFor: "\u0628\u0631\u0627\u06CC \u067E\u0648\u0633\u062A \u0645\u0644\u062A\u0647\u0628\u060C \u0632\u062E\u0645\u06CC \u06CC\u0627 \u0628\u06CC\u0645\u0627\u0631\u06CC \u067E\u0648\u0633\u062A\u06CC \u0628\u062F\u0648\u0646 \u0645\u0634\u0648\u0631\u062A \u067E\u0632\u0634\u06A9 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u0646\u0645\u06CC\u200C\u06A9\u0646\u06CC\u0645.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u0645\u0648\u062A\u0648\u0631 \u0645\u06A9\u0634 \u0648 \u0634\u0627\u0631\u0698 \u062F\u0633\u062A\u06AF\u0627\u0647 \u067E\u06CC\u0634 \u0627\u0632 \u062A\u0645\u0627\u0633 \u0628\u0627 \u067E\u0648\u0633\u062A.",
      notCovered: "\u0644\u0648\u0627\u0632\u0645 \u0628\u0647\u062F\u0627\u0634\u062A\u06CC \u067E\u0633 \u0627\u0632 \u0628\u0627\u0632 \u0634\u062F\u0646 \u067E\u0644\u0645\u067E \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0631\u0648\u06CC \u067E\u0648\u0633\u062A\u061B \u0636\u0631\u0628\u0647 \u0648 \u0631\u0637\u0648\u0628\u062A."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u062F\u0633\u062A\u06AF\u0627\u0647",
        items: [
          { key: "\u062A\u0646\u0638\u06CC\u0645 \u0645\u06A9\u0634", value: "\u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634" },
          { key: "\u0633\u0631\u06CC\u200C\u0647\u0627", value: "\u06F4 \u0633\u0631 \u0645\u062C\u0632\u0627" },
          { key: "\u0646\u0648\u0639 \u06A9\u0627\u0631\u0628\u0631\u06CC", value: "\u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u062F\u0631 \u0645\u0646\u0632\u0644 (\u063A\u06CC\u0631\u062F\u0631\u0645\u0627\u0646\u06CC)" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0627\u0628\u0632\u0627\u0631 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 \u0648 \u06F4 \u0633\u0631\u06CC\u061B \u0627\u0628\u0632\u0627\u0631 \u067E\u0632\u0634\u06A9\u06CC \u06CC\u0627 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A.",
      pros: [
        "\u0642\u0627\u0628\u0644\u06CC\u062A \u062A\u0646\u0638\u06CC\u0645 \u0634\u062F\u062A \u062F\u0631 \u06F3 \u0633\u0637\u062D",
        "\u06F4 \u0633\u0631\u06CC \u0645\u062E\u062A\u0644\u0641 \u0628\u0631\u0627\u06CC \u0646\u0648\u0627\u062D\u06CC \u0645\u062E\u062A\u0644\u0641 \u0635\u0648\u0631\u062A"
      ],
      cons: [
        "\u0628\u0631\u0627\u06CC \u067E\u0648\u0633\u062A \u0645\u0644\u062A\u0647\u0628\u060C \u0632\u062E\u0645\u06CC \u06CC\u0627 \u0628\u06CC\u0645\u0627\u0631\u06CC\u200C\u0647\u0627\u06CC \u067E\u0648\u0633\u062A\u06CC \u0628\u062F\u0648\u0646 \u0646\u0638\u0631 \u067E\u0632\u0634\u06A9 \u0645\u0646\u0627\u0633\u0628 \u0646\u06CC\u0633\u062A"
      ],
      intro: "\u0627\u06CC\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0627\u06CC \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647 \u062F\u0631 \u062E\u0648\u0646\u0647\u200C\u0633\u062A\u060C \u0646\u0647 \u062F\u0631\u0645\u0627\u0646 \u0645\u0634\u06A9\u0644\u0627\u062A \u067E\u0648\u0633\u062A\u06CC.",
      verdict: "\u0628\u0627 \u0634\u062F\u062A \u067E\u0627\u06CC\u06CC\u0646 \u0634\u0631\u0648\u0639 \u06A9\u0646\u06CC\u062F \u0648 \u062F\u0631 \u0635\u0648\u0631\u062A \u062D\u0633\u0627\u0633\u06CC\u062A \u067E\u0648\u0633\u062A\u06CC \u0627\u0632 \u067E\u0632\u0634\u06A9 \u0628\u067E\u0631\u0633\u06CC\u062F."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_mic_1",
        supplierId: "sup_mic_bazarhamrah",
        supplierName: "\u0628\u0627\u0632\u0627\u0631 \u0647\u0645\u0631\u0627\u0647 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647)",
        offerPrice: 31e4,
        stock: 70,
        leadTimeHours: 4,
        reliabilityScore: 96,
        fulfillmentRate: 98,
        dispatchTimeHours: 4,
        returnRate: 1.4,
        complaintRate: 0.6,
        isActive: true
      }
    ],
    selectedOfferId: "off_mic_1",
    dna: {
      demandScore: 91,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.3,
      currentMarginPercent: 36,
      supplierReliability: 96,
      returnRiskScore: 13,
      deliveryQuality: 96,
      seasonalityTrend: "UPWARD",
      customerSegment: "\u0645\u0631\u0627\u0642\u0628\u062A \u062E\u0627\u0646\u06AF\u06CC \u067E\u0648\u0633\u062A",
      eventAffinity: { yalda: 80, nowruz: 95, blackFriday: 90, valentine: 85 }
    },
    isFeatured: true,
    totalSold30d: 215,
    marketMedianPrice: 58e4
  },
  {
    id: "prod_ported_minipresso",
    slug: "minipresso-portable-espresso",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0648 \u067E\u0631\u062A\u0627\u0628\u0644 \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u0648\u0627\u06A9\u0627\u06A9\u0648 \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642 \u0648 \u0628\u0627\u062A\u0631\u06CC",
    titleEn: "Wacaco Minipresso GR Portable Handheld Travel Espresso Maker",
    seoTitle: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0648\u0627\u06A9\u0627\u06A9\u0648 \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0648\u0627\u06A9\u0627\u06A9\u0648\u060C \u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u062F\u0633\u062A\u06CC \u0648 \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642 \u06CC\u0627 \u0628\u0627\u062A\u0631\u06CC\u060C \u0645\u0646\u0627\u0633\u0628 \u0633\u0641\u0631\u060C \u06A9\u0645\u067E \u0648 \u0645\u0627\u0634\u06CC\u0646. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A.",
    description: "\u062A\u0648\u06CC \u0633\u0641\u0631 \u06CC\u0627 \u06A9\u0645\u067E\u060C \u0627\u0633\u067E\u0631\u0633\u0648 \u062F\u0645 \u06A9\u0631\u062F\u0646 \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u0633\u062E\u062A\u0647. \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0648\u0627\u06A9\u0627\u06A9\u0648 \u0628\u0627 \u067E\u0645\u067E \u0645\u06A9\u0627\u0646\u06CC\u06A9\u06CC \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0628\u0631\u0642 \u06CC\u0627 \u0628\u0627\u062A\u0631\u06CC \u0646\u0645\u06CC\u200C\u062E\u0648\u0627\u062F.",
    sku: "CMP-MINIPRESSO-08",
    category: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
    subCategory: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647",
    brand: "Wacaco",
    brandFa: "\u0648\u0627\u06A9\u0627\u06A9\u0648",
    image: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 285e4,
    originalPrice: 34e5,
    discountPercent: 16,
    baseCost: 215e4,
    targetMargin: 24,
    minMargin: 15,
    status: "PUBLISHED",
    winnerScore: 94,
    confidenceScore: 96,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0645\u0634\u06A9\u06CC", hex: "#0f172a", inStock: true }
    ],
    usageContexts: [
      { title: "\u0633\u0641\u0631", description: "\u0642\u0647\u0648\u0647\u200C\u06CC \u062E\u0648\u062F\u062A\u0648\u0646 \u0631\u0648 \u0628\u0627 \u062E\u0648\u062F\u062A\u0648\u0646 \u0645\u06CC\u200C\u0628\u0631\u06CC\u062F." },
      { title: "\u06A9\u0645\u067E", description: "\u0628\u062F\u0648\u0646 \u0645\u0646\u0628\u0639 \u0628\u0631\u0642." },
      { title: "\u062A\u0648\u06CC \u0645\u0627\u0634\u06CC\u0646", description: "\u0628\u0631\u0627\u06CC \u062A\u0648\u0642\u0641\u200C\u0647\u0627\u06CC \u062C\u0627\u062F\u0647." }
    ],
    keyFeatures: [
      "\u067E\u0645\u067E \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u062F\u0633\u062A\u06CC: \u0641\u0634\u0627\u0631 \u0631\u0648 \u062E\u0648\u062F\u062A\u0648\u0646 \u0628\u0627 \u062F\u0633\u062A \u0627\u06CC\u062C\u0627\u062F \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F.",
      "\u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u0648 \u0628\u0627\u062A\u0631\u06CC: \u0647\u06CC\u0686 \u0645\u0646\u0628\u0639 \u0627\u0646\u0631\u0698\u06CC \u062E\u0627\u0631\u062C\u06CC \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A.",
      "\u0642\u0627\u0628\u0644 \u062D\u0645\u0644: \u0628\u0631\u0627\u06CC \u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E \u0633\u0627\u062E\u062A\u0647 \u0634\u062F\u0647."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u0627\u0633\u067E\u0631\u0633\u0648 \u062F\u0648\u0633\u062A \u062F\u0627\u0631\u0647 \u0648 \u062A\u0648\u06CC \u0633\u0641\u0631 \u06CC\u0627 \u06A9\u0645\u067E \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u0645\u06CC\u200C\u062E\u0648\u0627\u062F.",
    notSuitableFor: "\u062F\u0633\u062A\u06CC\u200C\u0640\u0647: \u0647\u0631 \u0628\u0627\u0631 \u062E\u0648\u062F\u062A\u0648\u0646 \u067E\u0645\u067E \u0645\u06CC\u200C\u0632\u0646\u06CC\u062F \u0648 \u0628\u0627\u06CC\u062F \u0622\u0628 \u062F\u0627\u063A \u0622\u0645\u0627\u062F\u0647 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u06CC\u062F. \u0627\u06AF\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u062A\u0645\u0627\u0645\u200C\u062E\u0648\u062F\u06A9\u0627\u0631 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F\u060C \u0645\u0646\u0627\u0633\u0628 \u0646\u06CC\u0633\u062A.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0633\u0644\u0627\u0645\u062A \u0642\u0637\u0639\u0627\u062A \u0645\u06A9\u0627\u0646\u06CC\u06A9\u06CC \u0648 \u067E\u0645\u067E \u067E\u06CC\u0633\u062A\u0648\u0646 \u067E\u06CC\u0634 \u0627\u0632 \u0627\u0633\u062A\u0641\u0627\u062F\u0647.",
      notCovered: "\u0627\u0633\u062A\u0641\u0627\u062F\u0647\u200C\u06CC \u0646\u0627\u062F\u0631\u0633\u062A \u06CC\u0627 \u0634\u06A9\u0633\u062A\u06AF\u06CC \u0646\u0627\u0634\u06CC \u0627\u0632 \u0636\u0631\u0628\u0647."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u062F\u0633\u062A\u06AF\u0627\u0647",
        items: [
          { key: "\u0646\u062D\u0648\u0647 \u0639\u0645\u0644\u06A9\u0631\u062F", value: "\u067E\u0645\u067E \u0645\u06A9\u0627\u0646\u06CC\u06A9\u06CC \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u062F\u0633\u062A\u06CC" },
          { key: "\u0645\u0646\u0628\u0639 \u0627\u0646\u0631\u0698\u06CC", value: "\u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642 \u0648 \u0628\u0627\u062A\u0631\u06CC (\u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u0622\u0628 \u062F\u0627\u063A)" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0628\u0631\u0627\u06CC \u062F\u0645 \u06A9\u0631\u062F\u0646 \u0627\u0633\u067E\u0631\u0633\u0648 \u062F\u0631 \u062C\u0627\u062F\u0647 \u0648 \u0637\u0628\u06CC\u0639\u062A \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642 \u0639\u0627\u0644\u06CC\u0647\u060C \u0648\u0644\u06CC \u062E\u0648\u062F\u062A\u0648\u0646 \u0628\u0627\u06CC\u062F \u0622\u0628 \u062F\u0627\u063A \u0622\u0645\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F \u0648 \u062F\u0633\u062A\u06CC \u067E\u0645\u067E \u0628\u0632\u0646\u06CC\u062F.",
      pros: [
        "\u06A9\u0627\u0645\u0644\u0627\u064B \u0645\u0633\u062A\u0642\u0644 \u0627\u0632 \u0628\u0631\u0642 \u0648 \u0628\u0627\u062A\u0631\u06CC",
        "\u06A9\u0648\u0686\u06CC\u06A9 \u0648 \u0633\u0628\u06A9 \u0628\u0631\u0627\u06CC \u0633\u0627\u06A9 \u0633\u0641\u0631"
      ],
      cons: [
        "\u0622\u0628 \u0631\u0648 \u062F\u0627\u063A \u0646\u0645\u06CC\u200C\u06A9\u0646\u0647\u061B \u0628\u0627\u06CC\u062F \u0622\u0628 \u062C\u0648\u0634 \u062C\u062F\u0627 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u06CC\u062F",
        "\u062F\u0633\u062A\u06CC \u0627\u0633\u062A \u0648 \u0647\u0631 \u0634\u0627\u062A \u0631\u0648 \u0628\u0627 \u067E\u0645\u067E \u062F\u0633\u062A \u0645\u06CC\u200C\u06AF\u06CC\u0631\u06CC\u062F"
      ],
      intro: "\u0627\u06AF\u0647 \u062A\u0648\u06CC \u062C\u0627\u062F\u0647 \u06CC\u0627 \u06A9\u0645\u067E \u0647\u0648\u0633 \u0627\u0633\u067E\u0631\u0633\u0648 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F\u060C \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0628\u062F\u0648\u0646 \u067E\u0631\u06CC\u0632 \u06A9\u0627\u0631\u062A\u0648\u0646 \u0631\u0648 \u0631\u0627\u0647 \u0645\u06CC\u200C\u0627\u0646\u062F\u0627\u0632\u0647.",
      verdict: "\u0627\u0646\u062A\u062E\u0627\u0628 \u062E\u0648\u0628 \u0628\u0631\u0627\u06CC \u06A9\u0645\u067E \u0648 \u062C\u0627\u062F\u0647\u061B \u0627\u06AF\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0642\u06CC \u0627\u062A\u0648\u0645\u0627\u062A\u06CC\u06A9 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0646\u0647."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u0645\u0627\u0646 \u0627\u0633\u067E\u0631\u0633\u0648"],
    supplierOffers: [
      {
        id: "off_mini_1",
        supplierId: "sup_mini_monespresso",
        supplierName: "\u0645\u0627\u0646 \u0627\u0633\u067E\u0631\u0633\u0648 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 215e4,
        stock: 38,
        leadTimeHours: 6,
        reliabilityScore: 97,
        fulfillmentRate: 98,
        dispatchTimeHours: 5,
        returnRate: 0.6,
        complaintRate: 0.2,
        isActive: true
      }
    ],
    selectedOfferId: "off_mini_1",
    dna: {
      demandScore: 93,
      competitionDensity: "MEDIUM",
      priceElasticity: -0.9,
      currentMarginPercent: 24,
      supplierReliability: 97,
      returnRiskScore: 8,
      deliveryQuality: 98,
      seasonalityTrend: "UPWARD",
      customerSegment: "\u0645\u0633\u0627\u0641\u0631\u0627\u0646 \u0648 \u0639\u0644\u0627\u0642\u0647\u200C\u0645\u0646\u062F\u0627\u0646 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
      eventAffinity: { yalda: 75, nowruz: 98, blackFriday: 90, valentine: 85 }
    },
    isFeatured: true,
    totalSold30d: 88,
    marketMedianPrice: 31e5
  },
  {
    id: "prod_ported_air_mattress",
    slug: "car-air-mattress",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0633\u0641\u0631\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC \u0648 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC",
    titleEn: "TravelRest Car Rear Seat Air Mattress with 2 Pillows & 12V Pump",
    seoTitle: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u062A\u0631\u0627\u0648\u0644\u200C\u0631\u0633\u062A \u0628\u0631\u0627\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC \u0648 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC\u061B \u0628\u0631\u0627\u06CC \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u062F\u0631 \u0633\u0641\u0631\u0647\u0627\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC \u062C\u0627\u062F\u0647\u200C\u0627\u06CC. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u0634 \u0686\u06CC\u0647.",
    description: "\u062E\u0648\u0627\u0628\u06CC\u062F\u0646 \u0631\u0648\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u0645\u0627\u0634\u06CC\u0646 \u062A\u0648\u06CC \u0633\u0641\u0631 \u0637\u0648\u0644\u0627\u0646\u06CC \u06A9\u0645\u0631\u062A\u0648\u0646 \u0631\u0648 \u0627\u0630\u06CC\u062A \u0645\u06CC\u200C\u06A9\u0646\u0647\u061F \u0627\u06CC\u0646 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0631\u0648\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u067E\u0647\u0646 \u0645\u06CC\u200C\u0634\u0647 \u0648 \u0628\u0627 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC \u0628\u0627\u062F \u0645\u06CC\u200C\u0634\u0647. \u062F\u0648 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC \u0647\u0645 \u0647\u0645\u0631\u0627\u0647\u0634\u0647.",
    sku: "CMP-MATTRESS-1001-09",
    category: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
    subCategory: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u062E\u0648\u062F\u0631\u0648",
    brand: "TravelRest",
    brandFa: "\u062A\u0631\u0627\u0648\u0644\u200C\u0631\u0633\u062A",
    image: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 118e4,
    originalPrice: 155e4,
    discountPercent: 23,
    baseCost: 82e4,
    targetMargin: 30,
    minMargin: 18,
    status: "PUBLISHED",
    winnerScore: 92,
    confidenceScore: 95,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0645\u0634\u06A9\u06CC", hex: "#0f172a", inStock: true },
      { name: "\u0637\u0648\u0633\u06CC", hex: "#64748b", inStock: true },
      { name: "\u06A9\u0631\u0645", hex: "#fef3c7", inStock: true }
    ],
    usageContexts: [
      { title: "\u0633\u0641\u0631\u0647\u0627\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC \u062C\u0627\u062F\u0647\u200C\u0627\u06CC", description: "\u0627\u0633\u062A\u0631\u0627\u062D\u062A \u0628\u06CC\u0646 \u0645\u0633\u06CC\u0631 \u0631\u0648\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628." },
      { title: "\u062A\u0648\u0642\u0641\u200C\u0647\u0627\u06CC \u0634\u0628\u0627\u0646\u0647 \u062A\u0648\u06CC \u0645\u0627\u0634\u06CC\u0646", description: "\u0648\u0642\u062A\u06CC \u0627\u0642\u0627\u0645\u062A\u06AF\u0627\u0647 \u0646\u062F\u0627\u0631\u06CC\u062F." }
    ],
    keyFeatures: [
      "\u0645\u062E\u0635\u0648\u0635 \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648: \u0628\u0631\u0627\u06CC \u0641\u0636\u0627\u06CC \u062F\u0627\u062E\u0644 \u0645\u0627\u0634\u06CC\u0646 \u0637\u0631\u0627\u062D\u06CC \u0634\u062F\u0647.",
      "\u067E\u0645\u067E \u0628\u0627\u062F \u0641\u0646\u062F\u06A9\u06CC: \u0628\u0627\u062F \u06A9\u0631\u062F\u0646 \u0628\u062F\u0648\u0646 \u067E\u0645\u067E \u062F\u0633\u062A\u06CC.",
      "\u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC: \u0647\u0645\u0631\u0627\u0647 \u062A\u0634\u06A9 \u0639\u0631\u0636\u0647 \u0645\u06CC\u200C\u0634\u0647."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u06A9\u0633\u06CC \u06A9\u0647 \u062A\u0648\u06CC \u0633\u0641\u0631 \u062C\u0627\u062F\u0647\u200C\u0627\u06CC \u0645\u06CC\u200C\u062E\u0648\u0627\u062F \u067E\u0634\u062A \u0645\u0627\u0634\u06CC\u0646 \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u06A9\u0646\u0647.",
    notSuitableFor: "\u0645\u062E\u0635\u0648\u0635 \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648\u0626\u0647\u061B \u062C\u0627\u06CC \u062A\u0634\u06A9 \u06A9\u0645\u067E \u0631\u0648\u06CC \u0632\u0645\u06CC\u0646 \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u067E\u0645\u067E \u0628\u0627\u062F \u0641\u0646\u062F\u06A9\u06CC \u0648 \u0646\u0628\u0648\u062F \u0633\u0648\u0631\u0627\u062E \u067E\u06CC\u0634 \u0627\u0632 \u0627\u0633\u062A\u0641\u0627\u062F\u0647.",
      notCovered: "\u067E\u0627\u0631\u0647 \u0634\u062F\u0646 \u06CC\u0627 \u0633\u0648\u0631\u0627\u062E \u0634\u062F\u0646 \u062F\u0631 \u0627\u062B\u0631 \u062A\u0645\u0627\u0633 \u0628\u0627 \u0627\u0634\u06CC\u0627\u06CC \u062A\u06CC\u0632 \u06CC\u0627 \u0633\u0646\u06AF \u0648 \u062E\u0627\u06A9 \u0628\u06CC\u0631\u0648\u0646 \u0645\u0627\u0634\u06CC\u0646."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u0645\u062D\u0635\u0648\u0644",
        items: [
          { key: "\u0645\u062D\u0644 \u0627\u0633\u062A\u0641\u0627\u062F\u0647", value: "\u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648" },
          { key: "\u0627\u0642\u0644\u0627\u0645 \u0647\u0645\u0631\u0627\u0647", value: "\u067E\u0645\u067E \u0628\u0627\u062F \u0641\u0646\u062F\u06A9\u06CC + \u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0628\u0631\u0627\u06CC \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u0631\u0648\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u0645\u0627\u0634\u06CC\u0646 \u062F\u0631 \u0633\u0641\u0631\u0647\u0627\u06CC \u062C\u0627\u062F\u0647\u200C\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC\u0647\u061B \u0645\u062E\u0635\u0648\u0635 \u0632\u0645\u06CC\u0646 \u0648 \u0633\u0646\u06AF\u200C\u0644\u0627\u062E \u06A9\u0645\u067E\u06CC\u0646\u06AF \u0646\u06CC\u0633\u062A.",
      pros: [
        "\u0647\u0645\u0631\u0627\u0647 \u0628\u0627 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC \u0648 \u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC",
        "\u067E\u0631 \u06A9\u0631\u062F\u0646 \u0641\u0636\u0627\u06CC \u0628\u06CC\u0646 \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u0648 \u062C\u0644\u0648"
      ],
      cons: [
        "\u062C\u0627\u06CC\u06AF\u0632\u06CC\u0646 \u062A\u0634\u06A9 \u0636\u062E\u06CC\u0645 \u06A9\u0645\u067E \u0631\u0648\u06CC \u0632\u0645\u06CC\u0646 \u0646\u06CC\u0633\u062A"
      ],
      intro: "\u062A\u0648\u06CC \u0633\u0641\u0631\u0647\u0627\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC \u062C\u0627\u062F\u0647\u200C\u0627\u06CC\u060C \u06CC\u0647 \u062C\u0627\u06CC \u0635\u0627\u0641 \u067E\u0634\u062A \u0645\u0627\u0634\u06CC\u0646 \u0628\u0631\u0627\u06CC \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u0645\u06CC\u200C\u0633\u0627\u0632\u0647.",
      verdict: "\u062E\u0648\u0628 \u0628\u0631\u0627\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648\u060C \u0646\u0647 \u0628\u0631\u0627\u06CC \u067E\u0647\u0646 \u06A9\u0631\u062F\u0646 \u0631\u0648\u06CC \u0632\u0645\u06CC\u0646 \u06A9\u0645\u067E."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_mat_1",
        supplierId: "sup_mat_khanechador",
        supplierName: "\u062E\u0627\u0646\u0647 \u0686\u0627\u062F\u0631 \u06F2 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 82e4,
        stock: 55,
        leadTimeHours: 6,
        reliabilityScore: 96,
        fulfillmentRate: 97,
        dispatchTimeHours: 6,
        returnRate: 1,
        complaintRate: 0.4,
        isActive: true
      }
    ],
    selectedOfferId: "off_mat_1",
    dna: {
      demandScore: 92,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.2,
      currentMarginPercent: 30,
      supplierReliability: 96,
      returnRiskScore: 11,
      deliveryQuality: 96,
      seasonalityTrend: "UPWARD",
      customerSegment: "\u0645\u0633\u0627\u0641\u0631\u0627\u0646 \u062C\u0627\u062F\u0647\u200C\u0627\u06CC \u0648 \u062E\u0627\u0646\u0648\u0627\u062F\u0647\u200C\u0647\u0627",
      eventAffinity: { yalda: 60, nowruz: 99, blackFriday: 85, valentine: 50 }
    },
    isFeatured: true,
    totalSold30d: 180,
    marketMedianPrice: 139e4
  },
  {
    id: "prod_ported_tsco_gamepad",
    slug: "tsco-wireless-gamepad",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0634\u0648\u06A9\u200C\u062F\u0627\u0631 \u062A\u0633\u06A9\u0648 \u0633\u0627\u0632\u06AF\u0627\u0631 \u0628\u0627 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC",
    titleEn: "TSCO Wireless Dual Vibration Gamepad Controller",
    seoTitle: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0628\u0631\u0627\u06CC \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0628\u0627 \u062F\u0648 \u0645\u0648\u062A\u0648\u0631 \u0644\u0631\u0632\u0634\u060C \u0628\u0627\u062A\u0631\u06CC \u0634\u0627\u0631\u0698\u06CC \u0648 \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC. \u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0633\u0627\u0632\u06AF\u0627\u0631\u06CC \u0628\u0627\u0632\u06CC\u200C\u062A\u0648\u0646 \u0631\u0648 \u0686\u06A9 \u06A9\u0646\u06CC\u062F.",
    description: "\u0628\u0639\u0636\u06CC \u0628\u0627\u0632\u06CC\u200C\u0647\u0627 \u0628\u0627 \u062F\u0633\u062A\u0647 \u0631\u0627\u062D\u062A\u200C\u062A\u0631 \u0627\u0632 \u06A9\u06CC\u0628\u0648\u0631\u062F \u06CC\u0627 \u0635\u0641\u062D\u0647\u200C\u06CC \u0644\u0645\u0633\u06CC \u06A9\u0646\u062A\u0631\u0644 \u0645\u06CC\u200C\u0634\u0646. \u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0628\u0627 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u062F\u0648 \u0645\u0648\u062A\u0648\u0631 \u0644\u0631\u0632\u0634 \u0648 \u0628\u0627\u062A\u0631\u06CC \u0634\u0627\u0631\u0698\u06CC \u062F\u0627\u0631\u0647.",
    sku: "GAM-TSCO-TG140W-10",
    category: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    subCategory: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645",
    brand: "TSCO",
    brandFa: "\u062A\u0633\u06A9\u0648",
    image: "https://images.unsplash.com/photo-1600080972464-8e5f35f63d08?w=600&auto=format&fit=crop&q=75&fm=webp",
    gallery: [
      "https://images.unsplash.com/photo-1600080972464-8e5f35f63d08?w=600&auto=format&fit=crop&q=75&fm=webp"
    ],
    retailPrice: 78e4,
    originalPrice: 99e4,
    discountPercent: 21,
    baseCost: 54e4,
    targetMargin: 30,
    minMargin: 18,
    status: "PUBLISHED",
    winnerScore: 93,
    confidenceScore: 95,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0645\u0634\u06A9\u06CC", hex: "#0f172a", inStock: true }
    ],
    usageContexts: [
      { title: "\u0628\u0627\u0632\u06CC \u0631\u0648\u06CC \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631", description: "\u0628\u062F\u0648\u0646 \u06A9\u0627\u0628\u0644 \u0645\u0632\u0627\u062D\u0645." },
      { title: "\u0628\u0627\u0632\u06CC \u0631\u0648\u06CC \u06AF\u0648\u0634\u06CC", description: "\u0628\u0631\u0627\u06CC \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u062F\u0633\u062A\u0647 \u0631\u0648 \u0645\u06CC\u200C\u0634\u0646\u0627\u0633\u0646." }
    ],
    keyFeatures: [
      "\u0627\u062A\u0635\u0627\u0644 \u0628\u06CC\u200C\u0633\u06CC\u0645: \u0628\u062F\u0648\u0646 \u06A9\u0627\u0628\u0644 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
      "\u062F\u0648 \u0645\u0648\u062A\u0648\u0631 \u0644\u0631\u0632\u0634: \u0628\u0627\u0632\u062E\u0648\u0631\u062F \u0644\u0645\u0633\u06CC \u062F\u0631 \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u06CC\u200C\u06A9\u0646\u0646.",
      "\u0628\u0627\u062A\u0631\u06CC \u0634\u0627\u0631\u0698\u06CC: \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u0628\u0627\u062A\u0631\u06CC \u06CC\u06A9\u200C\u0628\u0627\u0631\u0645\u0635\u0631\u0641 \u0628\u062E\u0631\u06CC\u062F.",
      "\u0637\u0631\u0627\u062D\u06CC \u0627\u0631\u06AF\u0648\u0646\u0648\u0645\u06CC\u06A9: \u0628\u0631\u0627\u06CC \u0646\u06AF\u0647\u200C\u062F\u0627\u0634\u062A\u0646 \u0631\u0627\u062D\u062A\u200C\u062A\u0631 \u062F\u0631 \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u0628\u0627\u0632\u06CC \u0628\u0627 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC \u0628\u0627 \u062F\u0633\u062A\u0647.",
    notSuitableFor: "\u0647\u0645\u0647\u200C\u06CC \u0628\u0627\u0632\u06CC\u200C\u0647\u0627 \u0627\u0632 \u062F\u0633\u062A\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u06A9\u0646\u0646\u061B \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0645\u0637\u0645\u0626\u0646 \u0628\u0634\u06CC\u062F \u0628\u0627\u0632\u06CC\u200C\u062A\u0648\u0646 \u0627\u06CC\u0646 \u0642\u0627\u0628\u0644\u06CC\u062A \u0631\u0648 \u062F\u0627\u0631\u0647.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0627\u062A\u0635\u0627\u0644 \u0628\u06CC\u200C\u0633\u06CC\u0645\u060C \u0639\u0645\u0644\u06A9\u0631\u062F \u062F\u06A9\u0645\u0647\u200C\u0647\u0627 \u0648 \u0622\u0646\u0627\u0644\u0648\u06AF\u200C\u0647\u0627 \u0648 \u0645\u0648\u062A\u0648\u0631 \u0644\u0631\u0632\u0634.",
      notCovered: "\u0636\u0631\u0628\u0647\u060C \u0634\u06A9\u0633\u062A\u06AF\u06CC \u0622\u0646\u0627\u0644\u0648\u06AF \u06CC\u0627 \u0631\u0637\u0648\u0628\u062A."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u06AF\u06CC\u0645\u200C\u067E\u062F",
        items: [
          { key: "\u0627\u062A\u0635\u0627\u0644", value: "\u0628\u06CC\u200C\u0633\u06CC\u0645" },
          { key: "\u0644\u0631\u0632\u0634", value: "\u062F\u0648 \u0645\u0648\u062A\u0648\u0631 \u0648\u06CC\u0628\u0631\u0647" },
          { key: "\u0628\u0627\u062A\u0631\u06CC", value: "\u0628\u0627\u062A\u0631\u06CC \u0634\u0627\u0631\u0698\u06CC \u062F\u0627\u062E\u0644\u06CC" },
          { key: "\u0633\u0627\u0632\u06AF\u0627\u0631\u06CC", value: "\u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC (\u062F\u0631 \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646 \u0627\u0632 \u062F\u0633\u062A\u0647)" }
        ]
      }
    ],
    expertReview: {
      summary: "\u06A9\u0646\u062A\u0631\u0644 \u0631\u0627\u062D\u062A\u200C\u062A\u0631 \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC \u0633\u0627\u0632\u06AF\u0627\u0631 \u0631\u0648\u06CC \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC \u0628\u062F\u0648\u0646 \u06A9\u0627\u0628\u0644\u061B \u0641\u0642\u0637 \u0642\u0628\u0644 \u062E\u0631\u06CC\u062F \u0686\u06A9 \u06A9\u0646\u06CC\u062F \u0628\u0627\u0632\u06CC\u200C\u062A\u0648\u0646 \u062F\u0633\u062A\u0647 \u0631\u0648 \u0628\u0634\u0646\u0627\u0633\u0647.",
      pros: [
        "\u0628\u0627\u062A\u0631\u06CC \u0634\u0627\u0631\u0698\u06CC \u0648 \u062D\u0630\u0641 \u0647\u0632\u06CC\u0646\u0647\u200C\u06CC \u0628\u0627\u062A\u0631\u06CC \u0642\u0644\u0645\u06CC",
        "\u062F\u0648 \u0645\u0648\u062A\u0648\u0631 \u0644\u0631\u0632\u0634 \u062F\u0631 \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646"
      ],
      cons: [
        "\u0628\u0631\u062E\u06CC \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC \u0645\u0648\u0628\u0627\u06CC\u0644 \u06CC\u0627 \u062F\u0633\u06A9\u062A\u0627\u067E \u0627\u0632 \u062F\u0633\u062A\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u06A9\u0646\u0646"
      ],
      intro: "\u0627\u06AF\u0647 \u0628\u0627\u0632\u06CC\u200C\u0647\u0627\u06CC \u0648\u0631\u0632\u0634\u06CC \u06CC\u0627 \u067E\u0644\u062A\u0641\u0631\u0645\u0631 \u0628\u0627\u0632\u06CC \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F\u060C \u062F\u0633\u062A\u0647 \u0627\u0632 \u06A9\u06CC\u0628\u0648\u0631\u062F \u0648 \u062A\u0627\u0686 \u0631\u0627\u062D\u062A\u200C\u062A\u0631\u0647.",
      verdict: "\u0627\u06AF\u0647 \u0645\u0637\u0645\u0626\u0646\u06CC\u062F \u0628\u0627\u0632\u06CC\u200C\u062A\u0648\u0646 \u0627\u0632 \u06AF\u06CC\u0645\u200C\u067E\u062F \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u06AF\u0632\u06CC\u0646\u0647\u200C\u06CC \u062E\u0648\u0628\u06CC\u0647."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_tsco_1",
        supplierId: "sup_tsco_khoobtek",
        supplierName: "\u062E\u0648\u0628 \u062A\u06A9 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC)",
        offerPrice: 54e4,
        stock: 60,
        leadTimeHours: 4,
        reliabilityScore: 97,
        fulfillmentRate: 98,
        dispatchTimeHours: 4,
        returnRate: 0.8,
        complaintRate: 0.3,
        isActive: true
      }
    ],
    selectedOfferId: "off_tsco_1",
    dna: {
      demandScore: 93,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.2,
      currentMarginPercent: 30,
      supplierReliability: 97,
      returnRiskScore: 8,
      deliveryQuality: 98,
      seasonalityTrend: "STABLE",
      customerSegment: "\u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC",
      eventAffinity: { yalda: 85, nowruz: 90, blackFriday: 95, valentine: 75 }
    },
    isFeatured: true,
    totalSold30d: 290,
    marketMedianPrice: 89e4
  },
  {
    id: "prod_ported_massage",
    slug: "massage-gun",
    updatedAt: "2026-11-13T12:00:00Z",
    title: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0636\u0631\u0628\u0647\u200C\u0627\u06CC \u0628\u0648\u0633\u062A\u0631 \u0628\u0627 \u0633\u0631\u0647\u0627\u06CC \u062A\u0639\u0648\u06CC\u0636\u200C\u067E\u0630\u06CC\u0631 \u0648 \u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633",
    titleEn: "Booster Percussion Massage Gun with Brushless Motor",
    seoTitle: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0648\u0633\u062A\u0631 \u0628\u0627 \u0633\u0631\u0647\u0627\u06CC \u062A\u0639\u0648\u06CC\u0636\u200C\u067E\u0630\u06CC\u0631 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0648\u0633\u062A\u0631 \u0628\u0627 \u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633\u060C \u0686\u0646\u062F \u0633\u0631\u0639\u062A \u0648 \u0633\u0631\u0647\u0627\u06CC \u0642\u0627\u0628\u0644 \u062A\u0639\u0648\u06CC\u0636 \u0628\u0631\u0627\u06CC \u06A9\u0645 \u06A9\u0631\u062F\u0646 \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634 \u06CC\u0627 \u06A9\u0627\u0631 \u0637\u0648\u0644\u0627\u0646\u06CC\u061B \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A.",
    description: "\u0628\u0639\u062F \u0627\u0632 \u062A\u0645\u0631\u06CC\u0646 \u0633\u0646\u06AF\u06CC\u0646 \u06CC\u0627 \u0646\u0634\u0633\u062A\u0646 \u0637\u0648\u0644\u0627\u0646\u06CC\u060C \u0639\u0636\u0644\u0647\u200C\u0647\u0627 \u0633\u0641\u062A \u0645\u06CC\u200C\u0634\u0646. \u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0627 \u0636\u0631\u0628\u0647\u200C\u0647\u0627\u06CC \u0633\u0631\u06CC\u0639 \u0631\u0648\u06CC \u06CC\u0647 \u0646\u0642\u0637\u0647\u200C\u06CC \u0645\u0634\u062E\u0635 \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0633\u0641\u062A\u06CC \u0648 \u062E\u0633\u062A\u06AF\u06CC \u0631\u0648 \u06A9\u0645\u062A\u0631 \u062D\u0633 \u06A9\u0646\u06CC\u062F. \u0627\u06CC\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0627\u06CC \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u0633\u062A\u061B \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A \u0648 \u062C\u0627\u06CC \u067E\u0632\u0634\u06A9 \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647.",
    sku: "MSG-GUN-PRO-01",
    category: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A",
    subCategory: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631\u0647\u0627\u06CC \u0639\u0636\u0644\u0627\u0646\u06CC",
    brand: "Booster",
    brandFa: "\u0628\u0648\u0633\u062A\u0631",
    image: "/assets/products/massage-gun.webp",
    gallery: [
      "/assets/products/massage-gun.webp"
    ],
    retailPrice: 125e4,
    originalPrice: 169e4,
    discountPercent: 26,
    baseCost: 82e4,
    targetMargin: 34,
    minMargin: 20,
    status: "PUBLISHED",
    winnerScore: 94,
    confidenceScore: 96,
    warranty: "\u0645\u0637\u0627\u0628\u0642 \u0634\u0631\u0627\u06CC\u0637 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062C\u0639\u0628\u0647\u200C\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0645\u062D\u0635\u0648\u0644",
    colors: [
      { name: "\u0645\u0634\u06A9\u06CC", hex: "#0f172a", inStock: true },
      { name: "\u0646\u0642\u0631\u0647\u200C\u0627\u06CC", hex: "#64748b", inStock: true }
    ],
    usageContexts: [
      { title: "\u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634", description: "\u0628\u0631\u0627\u06CC \u0639\u0636\u0644\u0647\u200C\u0647\u0627\u06CC \u0633\u0641\u062A \u0628\u0639\u062F \u0627\u0632 \u062A\u0645\u0631\u06CC\u0646." },
      { title: "\u0628\u0639\u062F \u0627\u0632 \u06A9\u0627\u0631 \u067E\u0634\u062A \u0645\u06CC\u0632", description: "\u0628\u0631\u0627\u06CC \u06AF\u0631\u062F\u0646\u060C \u0634\u0648\u0646\u0647 \u0648 \u06A9\u0645\u0631 \u062E\u0633\u062A\u0647." },
      { title: "\u0628\u0639\u062F \u0627\u0632 \u0631\u0627\u0646\u0646\u062F\u06AF\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC", description: "\u0628\u0631\u0627\u06CC \u0639\u0636\u0644\u0647\u200C\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u0633\u0627\u0639\u062A\u200C\u0647\u0627 \u062A\u0648\u06CC \u06CC\u0647 \u062D\u0627\u0644\u062A \u0645\u0648\u0646\u062F\u0646." }
    ],
    keyFeatures: [
      "\u0686\u0646\u062F \u0633\u0631\u0639\u062A: \u0634\u062F\u062A \u0631\u0648 \u062E\u0648\u062F\u062A\u0648\u0646 \u062A\u0646\u0638\u06CC\u0645 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F.",
      "\u0633\u0631\u0647\u0627\u06CC \u0642\u0627\u0628\u0644 \u062A\u0639\u0648\u06CC\u0636: \u0628\u0631\u0627\u06CC \u0642\u0633\u0645\u062A\u200C\u0647\u0627\u06CC \u0645\u062E\u062A\u0644\u0641 \u0628\u062F\u0646.",
      "\u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633: \u0645\u0634\u062E\u0635\u0647\u200C\u06CC \u0645\u0648\u062A\u0648\u0631 \u0627\u06CC\u0646 \u0645\u062F\u0644\u0647."
    ],
    suitableFor: "\u0628\u0631\u0627\u06CC \u0627\u0641\u0631\u0627\u062F \u0633\u0627\u0644\u0645\u06CC \u06A9\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634 \u06CC\u0627 \u06A9\u0627\u0631 \u0637\u0648\u0644\u0627\u0646\u06CC \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u062F\u0627\u0631\u0646.",
    notSuitableFor: "\u0627\u06AF\u0647 \u062F\u0631\u062F \u0634\u062F\u06CC\u062F\u060C \u0622\u0633\u06CC\u0628\u200C\u062F\u06CC\u062F\u06AF\u06CC \u06CC\u0627 \u0628\u06CC\u0645\u0627\u0631\u06CC \u0639\u0636\u0644\u0627\u0646\u06CC \u062F\u0627\u0631\u06CC\u062F\u060C \u0642\u0628\u0644 \u0627\u0632 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0628\u0627 \u067E\u0632\u0634\u06A9 \u0645\u0634\u0648\u0631\u062A \u06A9\u0646\u06CC\u062F.",
    testExchangeBox: {
      testWindow: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u067E\u0633 \u0627\u0632 \u062A\u06A9\u0645\u06CC\u0644 \u06A9\u0627\u0631\u062A \u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647 (\u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u067E\u0631\u0633\u06CC\u062F).",
      covered: "\u0639\u0645\u0644\u06A9\u0631\u062F \u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633\u060C \u062A\u063A\u06CC\u06CC\u0631 \u0633\u0631\u0639\u062A\u200C\u0647\u0627 \u0648 \u0634\u0627\u0631\u0698 \u0628\u0627\u062A\u0631\u06CC.",
      notCovered: "\u0636\u0631\u0628\u0647\u060C \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0631\u0648\u06CC \u0646\u0648\u0627\u062D\u06CC \u0622\u0633\u06CC\u0628\u200C\u062F\u06CC\u062F\u0647 \u0648 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0622\u062F\u0627\u067E\u062A\u0648\u0631 \u063A\u06CC\u0631\u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F."
    },
    specs: [
      {
        group: "\u0645\u0634\u062E\u0635\u0627\u062A \u062F\u0633\u062A\u06AF\u0627\u0647",
        items: [
          { key: "\u0645\u0648\u062A\u0648\u0631", value: "\u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633" },
          { key: "\u062A\u0646\u0638\u06CC\u0645 \u0634\u062F\u062A", value: "\u0686\u0646\u062F \u0633\u0631\u0639\u062A\u0647" },
          { key: "\u0633\u0631\u06CC\u200C\u0647\u0627", value: "\u0633\u0631\u0647\u0627\u06CC \u0642\u0627\u0628\u0644 \u062A\u0639\u0648\u06CC\u0636" },
          { key: "\u06A9\u0627\u0631\u0628\u0631\u062F", value: "\u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u06CC \u0639\u0636\u0644\u0647 (\u063A\u06CC\u0631\u062F\u0631\u0645\u0627\u0646\u06CC)" }
        ]
      }
    ],
    expertReview: {
      summary: "\u0628\u0631\u0627\u06CC \u06A9\u0645 \u06A9\u0631\u062F\u0646 \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u0628\u0639\u062F \u0627\u0632 \u062A\u0645\u0631\u06CC\u0646 \u0648 \u0646\u0634\u0633\u062A\u0646 \u0637\u0648\u0644\u0627\u0646\u06CC \u0627\u0628\u0632\u0627\u0631 \u06A9\u0645\u06A9\u06CC \u062E\u0648\u0628\u06CC\u0647\u061B \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A \u0648 \u0631\u0648\u06CC \u0622\u0633\u06CC\u0628\u200C\u062F\u06CC\u062F\u06AF\u06CC \u0646\u0628\u0627\u06CC\u062F \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0628\u0634\u0647.",
      pros: [
        "\u0686\u0646\u062F \u0633\u0631\u0639\u062A \u0628\u0631\u0627\u06CC \u062A\u0646\u0638\u06CC\u0645 \u0641\u0634\u0627\u0631",
        "\u0633\u0631\u0647\u0627\u06CC \u062C\u062F\u0627 \u0628\u0631\u0627\u06CC \u0646\u0642\u0627\u0637 \u0645\u062E\u062A\u0644\u0641 \u0628\u062F\u0646"
      ],
      cons: [
        "\u062C\u0627\u06CC \u062F\u0631\u0645\u0627\u0646 \u06CC\u0627 \u0641\u06CC\u0632\u06CC\u0648\u062A\u0631\u0627\u067E\u06CC \u067E\u0632\u0634\u06A9\u06CC \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647"
      ],
      intro: "\u0627\u06CC\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0627\u06CC \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634 \u06CC\u0627 \u06A9\u0627\u0631 \u067E\u0634\u062A \u0645\u06CC\u0632\u0647\u060C \u0646\u0647 \u062F\u0631\u0645\u0627\u0646 \u062F\u0631\u062F\u0647\u0627\u06CC \u067E\u0627\u062A\u0648\u0644\u0648\u0698\u06CC\u06A9.",
      verdict: "\u0628\u0631\u0627\u06CC \u0627\u0641\u0631\u0627\u062F \u0633\u0627\u0644\u0645 \u0645\u0646\u0627\u0633\u0628\u0647\u061B \u062F\u0631 \u0635\u0648\u0631\u062A \u062F\u0631\u062F \u0634\u062F\u06CC\u062F \u06CC\u0627 \u0622\u0633\u06CC\u0628\u200C\u062F\u06CC\u062F\u06AF\u06CC \u0628\u0627 \u067E\u0632\u0634\u06A9 \u0645\u0634\u0648\u0631\u062A \u06A9\u0646\u06CC\u062F."
    },
    evidence: ["\u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"],
    supplierOffers: [
      {
        id: "off_msg_1",
        supplierId: "sup_msg_technoonee",
        supplierName: "\u062A\u06A9\u0646\u0648 \u0648\u0627\u0646 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647)",
        offerPrice: 82e4,
        stock: 55,
        leadTimeHours: 4,
        reliabilityScore: 97,
        fulfillmentRate: 98,
        dispatchTimeHours: 4,
        returnRate: 0.9,
        complaintRate: 0.4,
        isActive: true
      }
    ],
    selectedOfferId: "off_msg_1",
    dna: {
      demandScore: 94,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.1,
      currentMarginPercent: 34,
      supplierReliability: 97,
      returnRiskScore: 9,
      deliveryQuality: 98,
      seasonalityTrend: "STABLE",
      customerSegment: "\u0648\u0631\u0632\u0634\u06A9\u0627\u0631\u0627\u0646 \u0648 \u06A9\u0627\u0631\u0645\u0646\u062F\u0627\u0646 \u067E\u0634\u062A \u0645\u06CC\u0632",
      eventAffinity: { yalda: 80, nowruz: 88, blackFriday: 96, valentine: 85 }
    },
    isFeatured: true,
    totalSold30d: 210,
    marketMedianPrice: 145e4
  }
];

// src/mockData.ts
var INITIAL_RULES = [
  {
    id: "rule_min_margin",
    name: "Minimum Profit Margin",
    nameFa: "\u062D\u062F\u0627\u0642\u0644 \u062D\u0627\u0634\u06CC\u0647 \u0633\u0648\u062F \u0645\u062C\u0627\u0632",
    category: "PRICING",
    conditionDescription: "\u0627\u06AF\u0631 \u062D\u0627\u0634\u06CC\u0647 \u0633\u0648\u062F \u0646\u0627\u062E\u0627\u0644\u0635 \u06A9\u0645\u062A\u0631 \u0627\u0632 \u0645\u0642\u062F\u0627\u0631 \u062A\u0639\u06CC\u06CC\u0646 \u0634\u062F\u0647 \u0628\u0627\u0634\u062F\u060C \u0627\u0639\u0645\u0627\u0644 \u062A\u062E\u0641\u06CC\u0641 \u0648 \u062A\u0628\u0644\u06CC\u063A\u0627\u062A \u0645\u062A\u0648\u0642\u0641 \u0645\u06CC\u200C\u0634\u0648\u062F.",
    thresholdValue: 18,
    thresholdUnit: "%",
    action: "APPROVAL_QUEUE",
    actionFa: "\u0627\u0646\u062A\u0642\u0627\u0644 \u0628\u0647 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_max_auto_discount",
    name: "Max Automatic Discount",
    nameFa: "\u062D\u062F\u0627\u06A9\u062B\u0631 \u062A\u062E\u0641\u06CC\u0641 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0627\u062A\u0648\u067E\u0627\u06CC\u0644\u0648\u062A",
    category: "PRICING",
    conditionDescription: "\u062A\u062E\u0641\u06CC\u0641\u200C\u0647\u0627\u06CC \u0628\u0627\u0644\u0627\u062A\u0631 \u0627\u0632 \u0627\u06CC\u0646 \u0633\u0642\u0641 \u0647\u0631\u06AF\u0632 \u0628\u0647\u200C\u0637\u0648\u0631 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0627\u0639\u0645\u0627\u0644 \u0646\u0634\u062F\u0647 \u0648 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0627\u062C\u0627\u0632\u0647 \u0635\u0631\u06CC\u062D \u062F\u0627\u0631\u0646\u062F.",
    thresholdValue: 20,
    thresholdUnit: "%",
    action: "APPROVAL_QUEUE",
    actionFa: "\u0627\u0646\u062A\u0642\u0627\u0644 \u0628\u0647 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_max_price_change",
    name: "Max Auto Price Delta",
    nameFa: "\u062D\u062F\u0627\u06A9\u062B\u0631 \u0646\u0648\u0633\u0627\u0646 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0642\u06CC\u0645\u062A",
    category: "PRICING",
    conditionDescription: "\u062A\u063A\u06CC\u06CC\u0631\u0627\u062A \u0642\u06CC\u0645\u062A \u0646\u0627\u0634\u06CC \u0627\u0632 \u0646\u0648\u0633\u0627\u0646 \u0646\u0631\u062E \u0627\u0631\u0632 \u06CC\u0627 \u062A\u063A\u06CC\u06CC\u0631 \u0642\u06CC\u0645\u062A \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062F\u0631 \u0635\u0648\u0631\u062A\u06CC \u06A9\u0647 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0627\u06CC\u0646 \u062F\u0631\u0635\u062F \u0628\u0627\u0634\u062F \u0645\u062A\u0648\u0642\u0641 \u0645\u06CC\u200C\u0634\u0648\u062F.",
    thresholdValue: 15,
    thresholdUnit: "%",
    action: "APPROVAL_QUEUE",
    actionFa: "\u0627\u0646\u062A\u0642\u0627\u0644 \u0628\u0647 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_high_val_order",
    name: "High Value Order Limit",
    nameFa: "\u0633\u0642\u0641 \u0633\u0641\u0627\u0631\u0634 \u0639\u0627\u062F\u06CC \u0628\u062F\u0648\u0646 \u0628\u0631\u0631\u0633\u06CC",
    category: "ORDERS",
    conditionDescription: "\u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u0628\u0627 \u0645\u0628\u0644\u063A \u0628\u0627\u0644\u0627\u062A\u0631 \u0627\u0632 \u0627\u06CC\u0646 \u0622\u0633\u062A\u0627\u0646\u0647\u060C \u067E\u06CC\u0634 \u0627\u0632 \u0627\u0631\u0633\u0627\u0644 \u062C\u0647\u062A \u0628\u0631\u0631\u0633\u06CC \u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A \u0648 \u0631\u06CC\u0633\u06A9 \u0628\u0627\u0646\u06A9\u06CC \u0645\u0633\u062F\u0648\u062F \u0645\u06CC\u200C\u0634\u0648\u0646\u062F.",
    thresholdValue: 5e6,
    thresholdUnit: "\u062A\u0648\u0645\u0627\u0646",
    action: "APPROVAL_QUEUE",
    actionFa: "\u062A\u0623\u06CC\u06CC\u062F \u062F\u0633\u062A\u06CC \u0646\u0627\u0638\u0631",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_supplier_zero_stock",
    name: "Zero Stock Fallback / Unpublish",
    nameFa: "\u062A\u0648\u0642\u0641 \u062E\u0648\u062F\u06A9\u0627\u0631 \u062F\u0631 \u0632\u0645\u0627\u0646 \u0627\u062A\u0645\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC",
    category: "INVENTORY",
    conditionDescription: "\u0627\u06AF\u0631 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0635\u0644\u06CC \u0635\u0641\u0631 \u0634\u0648\u062F\u060C \u0627\u0628\u062A\u062F\u0627 \u0633\u0648\u0626\u06CC\u0686 \u0628\u0647 \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062F\u0648\u0645 \u0648 \u062F\u0631 \u063A\u06CC\u0631 \u0627\u06CC\u0646\u200C\u0635\u0648\u0631\u062A \u062A\u0648\u0642\u0641 \u0622\u0646\u06CC \u0641\u0631\u0648\u0634.",
    thresholdValue: 0,
    thresholdUnit: "\u0639\u062F\u062F",
    action: "AUTO_UNPUBLISH",
    actionFa: "\u0633\u0648\u0626\u06CC\u0686 \u062E\u0648\u062F\u06A9\u0627\u0631 \u06CC\u0627 \u062A\u0648\u0642\u0641 \u0627\u0646\u062A\u0634\u0627\u0631",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_product_risk_ceiling",
    name: "High Product Risk Threshold",
    nameFa: "\u0622\u0633\u062A\u0627\u0646\u0647 \u0647\u0634\u062F\u0627\u0631 \u0631\u06CC\u0633\u06A9 \u06A9\u0627\u0644\u0627",
    category: "RISK",
    conditionDescription: "\u06A9\u0627\u0644\u0627\u0647\u0627\u06CC\u06CC \u0628\u0627 \u0636\u0631\u06CC\u0628 \u0631\u06CC\u0633\u06A9 \u0628\u0627\u0644\u0627\u062A\u0631 \u0627\u0632 \u06F7\u06F0 (\u0634\u06A9\u0646\u0646\u062F\u06AF\u06CC\u060C \u0646\u0631\u062E \u0628\u0627\u0644\u0627\u06CC \u0645\u0631\u062C\u0648\u0639\u06CC \u06CC\u0627 \u0639\u062F\u0645 \u0642\u0637\u0639\u06CC\u062A \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647) \u0646\u06CC\u0627\u0632 \u0628\u0647 \u062A\u0623\u06CC\u06CC\u062F \u062F\u0627\u0631\u0646\u062F.",
    thresholdValue: 70,
    thresholdUnit: "\u0627\u0645\u062A\u06CC\u0627\u0632",
    action: "APPROVAL_QUEUE",
    actionFa: "\u062A\u0623\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631 \u0642\u0628\u0644 \u0627\u0632 \u0627\u0646\u062A\u0634\u0627\u0631",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_winner_score_auto_feature",
    name: "Auto Feature Winner Products",
    nameFa: "\u0628\u0631\u062C\u0633\u062A\u0647\u200C\u0633\u0627\u0632\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u0628\u0631\u0646\u062F\u0647",
    category: "PRICING",
    conditionDescription: "\u06A9\u0627\u0644\u0627\u0647\u0627\u06CC\u06CC \u0628\u0627 Winner Score \u0628\u0627\u0644\u0627\u06CC \u06F8\u06F5 \u0648 \u062D\u0627\u0634\u06CC\u0647 \u0633\u0648\u062F \u0628\u0627\u0644\u0627\u06CC \u06F2\u06F0\u066A \u0628\u0647 \u0637\u0648\u0631 \u062E\u0648\u062F\u06A9\u0627\u0631 \u062F\u0631 \u0635\u0641\u062D\u0647 \u0627\u0648\u0644 \u0648 \u06A9\u0645\u067E\u06CC\u0646 \u0642\u0631\u0627\u0631 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0646\u062F.",
    thresholdValue: 85,
    thresholdUnit: "\u0627\u0645\u062A\u06CC\u0627\u0632",
    action: "AUTO_FEATURE",
    actionFa: "\u0646\u0645\u0627\u06CC\u0634 \u0648\u06CC\u0698\u0647 \u0648 \u062F\u0631\u062C \u062F\u0631 \u06A9\u0645\u067E\u06CC\u0646",
    isEnabled: true,
    isSystemCore: false
  },
  {
    id: "rule_supplier_failure_limit",
    name: "Supplier Failure Tolerance",
    nameFa: "\u062D\u062F\u0627\u06A9\u062B\u0631 \u062E\u0637\u0627\u06CC \u0645\u062C\u0627\u0632 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647",
    category: "SUPPLIER",
    conditionDescription: "\u0627\u06AF\u0631 \u0646\u0631\u062E \u0639\u062F\u0645 \u0627\u0631\u0633\u0627\u0644 \u06CC\u0627 \u0644\u063A\u0648 \u0633\u0641\u0627\u0631\u0634 \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0632 \u06F8\u066A \u062A\u062C\u0627\u0648\u0632 \u06A9\u0646\u062F\u060C \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627 \u0628\u0644\u0627\u0641\u0627\u0635\u0644\u0647 \u0628\u0647 \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062C\u0627\u06CC\u06AF\u0632\u06CC\u0646 \u0647\u062F\u0627\u06CC\u062A \u0645\u06CC\u200C\u0634\u0648\u062F.",
    thresholdValue: 8,
    thresholdUnit: "%",
    action: "LIMIT_SUPPLIER",
    actionFa: "\u0645\u062D\u062F\u0648\u062F\u0633\u0627\u0632\u06CC \u0648 \u0627\u0646\u062A\u0642\u0627\u0644 \u0633\u0641\u0627\u0631\u0634\u0627\u062A",
    isEnabled: true,
    isSystemCore: true
  },
  {
    id: "rule_torob_compliance",
    name: "Torob Compliance Guard",
    nameFa: "\u067E\u0627\u06CC\u0634 \u0648 \u0627\u0646\u0637\u0628\u0627\u0642 \u0622\u06CC\u06CC\u0646\u200C\u0646\u0627\u0645\u0647 \u062A\u0631\u0628",
    category: "RISK",
    conditionDescription: "\u0628\u0631\u0631\u0633\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u0639\u0646\u0627\u0648\u06CC\u0646 \u0648 \u0645\u0634\u062E\u0635\u0627\u062A \u06A9\u0627\u0644\u0627 \u062F\u0631 \u0628\u0631\u0627\u0628\u0631 \u0644\u06CC\u0633\u062A \u0633\u06CC\u0627\u0647 \u0648 \u062E\u0637\u200C\u0645\u0634\u06CC \u062A\u0631\u0628 (\u0622\u06CC\u0641\u0648\u0646 \u06F1\u06F4/\u06F1\u06F5\u060C ESET\u060C \u0644\u062F\u0648\u0631\u0627\u060C \u062F\u062E\u0627\u0646\u06CC\u0627\u062A \u0648...) \u0648 \u0641\u06CC\u0644\u062A\u0631 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0627\u0632 \u0641\u06CC\u062F \u062A\u0631\u0628 \u062C\u0647\u062A \u0635\u06CC\u0627\u0646\u062A \u0627\u0632 \u062F\u0631\u06AF\u0627\u0647 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647.",
    thresholdValue: 100,
    thresholdUnit: "%",
    action: "APPROVAL_QUEUE",
    actionFa: "\u0641\u06CC\u0644\u062A\u0631 \u0627\u0632 \u0641\u06CC\u062F \u062A\u0631\u0628 \u0648 \u0647\u0634\u062F\u0627\u0631 \u0628\u0647 \u0646\u0627\u0638\u0631",
    isEnabled: true,
    isSystemCore: true
  }
];
var INITIAL_AUTOMATION_MATRIX = {
  pricing: "AUTOPILOT",
  inventorySync: "AUTOPILOT",
  orderRouting: "AUTOPILOT",
  supplierSwitching: "COPILOT",
  campaigns: "COPILOT",
  highValueRefunds: "MANUAL"
};
var INITIAL_PRODUCTS = [...PORTED_PRODUCTS];
var INITIAL_APPROVALS = [];
var INITIAL_DECISION_LOGS = [];
var INITIAL_CALENDAR_EVENTS = [
  {
    id: "evt_yalda",
    name: "Yalda Night 1405",
    nameFa: "\u0634\u0628 \u06CC\u0644\u062F\u0627 (\u0628\u0627\u0632\u0627\u0631 \u0627\u06CC\u0631\u0627\u0646)",
    dateStr: "\u06F3\u06F0 \u0622\u0630\u0631 \u06F1\u06F4\u06F0\u06F5",
    daysRemaining: 7,
    icon: "calendar",
    readinessScore: 100,
    missingItems: [],
    activeCampaignsCount: 0,
    targetRevenue: 0,
    suggestedAction: "\u0637\u0631\u0627\u062D\u06CC \u06A9\u0645\u067E\u06CC\u0646 \u0648\u06CC\u0698\u0647 \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0645\u0646\u062A\u062E\u0628 \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u06AF\u0627\u0646 \u0627\u0635\u0644\u06CC"
  },
  {
    id: "evt_black_friday",
    name: "Black Friday Global",
    nameFa: "\u062D\u0631\u0627\u062C \u062C\u0645\u0639\u0647 \u0633\u06CC\u0627\u0647 / \u0628\u0644\u06A9 \u0641\u0631\u0627\u06CC\u062F\u06CC",
    dateStr: "\u06F5 \u0622\u0630\u0631",
    daysRemaining: 72,
    icon: "tag",
    readinessScore: 100,
    missingItems: [],
    activeCampaignsCount: 0,
    targetRevenue: 0,
    suggestedAction: "\u0631\u0632\u0631\u0648 \u0633\u0647\u0645\u06CC\u0647 \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644 \u0628\u0627 \u062A\u062E\u0641\u06CC\u0641 \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647"
  },
  {
    id: "evt_nowruz",
    name: "Nowruz 1406",
    nameFa: "\u0639\u06CC\u062F \u0628\u0627\u0633\u062A\u0627\u0646\u06CC \u0646\u0648\u0631\u0648\u0632 (\u0628\u0627\u0632\u0627\u0631 \u0627\u06CC\u0631\u0627\u0646)",
    dateStr: "\u06F2\u06F9 \u0627\u0633\u0641\u0646\u062F \u06F1\u06F4\u06F0\u06F5",
    daysRemaining: 96,
    icon: "sparkles",
    readinessScore: 100,
    missingItems: [],
    activeCampaignsCount: 0,
    targetRevenue: 0,
    suggestedAction: "\u0647\u0645\u0627\u0647\u0646\u06AF\u06CC \u0632\u0646\u062C\u06CC\u0631\u0647 \u062A\u0627\u0645\u06CC\u0646 \u0648 \u0627\u0646\u0628\u0627\u0631\u062F\u0627\u0631\u06CC \u0648\u06CC\u0698\u0647 \u062A\u0639\u0637\u06CC\u0644\u0627\u062A \u0646\u0648\u0631\u0648\u0632"
  },
  {
    id: "evt_valentine",
    name: "Valentine Day",
    nameFa: "\u0645\u0646\u0627\u0633\u0628\u062A \u0628\u0647\u0645\u0646 / \u0631\u0648\u0632 \u0639\u0634\u0642",
    dateStr: "\u06F2\u06F5 \u0628\u0647\u0645\u0646",
    daysRemaining: 54,
    icon: "gift",
    readinessScore: 100,
    missingItems: [],
    activeCampaignsCount: 0,
    targetRevenue: 0,
    suggestedAction: "\u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0648 \u0628\u0627\u0646\u062F\u0644 \u0647\u062F\u06CC\u0647 \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0645\u0646\u062A\u062E\u0628"
  }
];
var INITIAL_FINANCIAL_SUMMARY = {
  todayRevenue: 0,
  todayContributionProfit: 0,
  todayOrdersCount: 0,
  averageOrderValue: 0,
  profitMarginPercent: 0,
  grossSales: 0,
  collectedPayments: 0,
  refunds: 0,
  netRevenue: 0,
  supplierCost: 0,
  shippingCost: 0,
  paymentFee: 0,
  contributionProfit: 0,
  pendingOrdersCount: 0,
  paidOrdersCount: 0,
  refundedOrdersCount: 0,
  winnersCount: 10,
  problemsCount: 0,
  stockIssuesCount: 0,
  priceOpportunitiesCount: 0,
  campaignOpportunitiesCount: 0
};
var INITIAL_MANUAL_TASKS = [];

// server/data/procurementSuppliers.ts
var INITIAL_SUPPLIERS = [
  {
    id: "sup_shk_arzungardi",
    name: "\u0627\u0631\u0632\u0648\u0646 \u06AF\u0631\u062F\u06CC (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0634\u06CC\u06A9\u0631 \u0648 \u0628\u0644\u0646\u062F\u0631 \u0634\u0627\u0631\u0698\u06CC)",
    code: "SUP-ARZ-01",
    rating: 4.8,
    fulfillmentRate: 98.5,
    stockAccuracy: 97,
    avgDispatchHours: 6,
    returnRate: 0.8,
    complaintRate: 0.3,
    priceCompetitiveness: 95,
    status: "ACTIVE",
    categories: ["\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", "\u0628\u0644\u0646\u062F\u0631 \u0648 \u0646\u0648\u0634\u06CC\u062F\u0646\u06CC\u200C\u0633\u0627\u0632"],
    phone: "09044462903",
    website: "https://arzungardi.com",
    failureRate: 0.8,
    notes: "\u0627\u0633\u062A\u062E\u0631\u0627\u062C\u200C\u0634\u062F\u0647 \u0627\u0632 \u062C\u062F\u0648\u0644 \u06F1 \u0633\u0646\u062F \u062A\u0623\u0645\u06CC\u0646\u061B \u0648\u0627\u0631\u062F\u06A9\u0646\u0646\u062F\u0647 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631\u0647\u0627\u06CC \u067E\u0631\u062A\u0627\u0628\u0644."
  },
  {
    id: "sup_prj_shinyshop",
    name: "\u0634\u0627\u06CC\u0646\u06CC \u0634\u0627\u067E (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0647\u0648\u0634\u0645\u0646\u062F)",
    code: "SUP-SHN-02",
    rating: 4.9,
    fulfillmentRate: 99.2,
    stockAccuracy: 98.4,
    avgDispatchHours: 4,
    returnRate: 0.4,
    complaintRate: 0.2,
    priceCompetitiveness: 93,
    status: "ACTIVE",
    categories: ["\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631"],
    phone: "09173656637",
    website: "https://shinyshope.ir/",
    failureRate: 0.5,
    notes: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627\u06CC \u0647\u0648\u0634\u0645\u0646\u062F \u0627\u0646\u062F\u0631\u0648\u06CC\u062F\u06CC \u0648 \u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u067E\u0631\u062A\u0627\u0628\u0644."
  },
  {
    id: "sup_cam_atrin",
    name: "\u0622\u062A\u0631\u06CC\u0646 \u06A9\u0627\u0644\u0627 (\u062F\u0648\u0631\u0628\u06CC\u0646\u200C\u0647\u0627\u06CC \u0648\u0631\u0632\u0634\u06CC \u0648 \u0627\u06A9\u0634\u0646)",
    code: "SUP-ATR-03",
    rating: 4.7,
    fulfillmentRate: 97.5,
    stockAccuracy: 96,
    avgDispatchHours: 8,
    returnRate: 1.1,
    complaintRate: 0.6,
    priceCompetitiveness: 91,
    status: "ACTIVE",
    categories: ["\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648 \u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u0639\u06A9\u0627\u0633\u06CC"],
    phone: "09183749442",
    website: "https://atrinkala.com/",
    failureRate: 1.2,
    notes: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062F\u0648\u0631\u0628\u06CC\u0646\u200C\u0647\u0627\u06CC \u0636\u062F\u0622\u0628 \u0648\u0631\u0632\u0634\u06CC 4K Ultra HD \u0628\u0627 \u06AF\u0648\u0627\u0647\u06CC \u0627\u0635\u0627\u0644\u062A."
  },
  {
    id: "sup_rbv_gadgetboom",
    name: "\u06AF\u062C\u062A \u0628\u0648\u0645 (\u0627\u06A9\u0648\u0633\u06CC\u0633\u062A\u0645 \u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0648 \u062E\u0627\u0646\u0647 \u0647\u0648\u0634\u0645\u0646\u062F)",
    code: "SUP-GBM-04",
    rating: 4.8,
    fulfillmentRate: 98,
    stockAccuracy: 97.5,
    avgDispatchHours: 5,
    returnRate: 0.7,
    complaintRate: 0.4,
    priceCompetitiveness: 94,
    status: "ACTIVE",
    categories: ["\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", "\u062C\u0627\u0631\u0648\u0628\u0631\u0642\u06CC \u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9"],
    phone: "09139527110",
    website: "https://Gadgetboom.ir",
    failureRate: 0.9,
    notes: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062A\u062E\u0635\u0635\u06CC \u062C\u0627\u0631\u0648\u0647\u0627\u06CC \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0645\u062C\u0647\u0632 \u0628\u0647 \u0646\u0627\u0648\u0628\u0631\u06CC \u0644\u06CC\u0632\u0631\u06CC LDS."
  },
  {
    id: "sup_glp_mobosood",
    name: "\u0645\u0648\u0628\u0648\u0633\u0648\u062F (\u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0646\u0648\u0631\u06CC\u060C \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628)",
    code: "SUP-MBO-05",
    rating: 4.7,
    fulfillmentRate: 96.8,
    stockAccuracy: 95.5,
    avgDispatchHours: 10,
    returnRate: 1.2,
    complaintRate: 0.7,
    priceCompetitiveness: 92,
    status: "ACTIVE",
    categories: ["\u062E\u0627\u0646\u0647 \u0647\u0648\u0634\u0645\u0646\u062F", "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628"],
    phone: "09033333333",
    website: "https://mobosood.com",
    failureRate: 1.4,
    notes: "\u0648\u0627\u0631\u062F\u06A9\u0646\u0646\u062F\u0647 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0686\u0631\u0627\u063A\u200C\u0647\u0627\u06CC \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 G-Lamp \u0628\u0627 \u0634\u0627\u0631\u0698\u0631 \u0648\u0627\u06CC\u0631\u0644\u0633 \u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC."
  },
  {
    id: "sup_esp_manespresso",
    name: "\u0645\u0627\u0646 \u0627\u0633\u067E\u0631\u0633\u0648 (\u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u062A\u062E\u0635\u0635\u06CC \u0642\u0647\u0648\u0647 \u0648 \u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632)",
    code: "SUP-MAN-06",
    rating: 4.9,
    fulfillmentRate: 99.4,
    stockAccuracy: 99,
    avgDispatchHours: 4,
    returnRate: 0.3,
    complaintRate: 0.1,
    priceCompetitiveness: 96,
    status: "ACTIVE",
    categories: ["\u062E\u0627\u0646\u0647 \u0648 \u0622\u0634\u067E\u0632\u062E\u0627\u0646\u0647", "\u06A9\u0645\u067E\u06CC\u0646\u06AF \u0648 \u0645\u0633\u0627\u0641\u0631\u062A\u06CC"],
    phone: "09172600204",
    website: "https://manespresso.ir/",
    failureRate: 0.4,
    notes: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0631\u0633\u0645\u06CC \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0648 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u067E\u0631\u062A\u0627\u0628\u0644 \u0642\u0647\u0648\u0647 \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642."
  },
  {
    id: "sup_mat_khanechador",
    name: "\u062E\u0627\u0646\u0647 \u0686\u0627\u062F\u0631 \u06F2 (\u062A\u0634\u06A9\u200C\u0647\u0627\u06CC \u0628\u0627\u062F\u06CC \u0648 \u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u06A9\u0645\u067E\u06CC\u0646\u06AF \u062E\u0648\u062F\u0631\u0648)",
    code: "SUP-CHD-07",
    rating: 4.6,
    fulfillmentRate: 95,
    stockAccuracy: 94,
    avgDispatchHours: 12,
    returnRate: 1.5,
    complaintRate: 0.9,
    priceCompetitiveness: 90,
    status: "ACTIVE",
    categories: ["\u062E\u0648\u062F\u0631\u0648 \u0648 \u0627\u0628\u0632\u0627\u0631", "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF"],
    phone: "09121111111",
    failureRate: 1.8,
    notes: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062A\u0634\u06A9\u200C\u0647\u0627\u06CC \u0628\u0627\u062F\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u067E\u0645\u067E \u0628\u0627\u062F \u0641\u0646\u062F\u06A9\u06CC."
  },
  {
    id: "sup_gmp_greykala",
    name: "\u06AF\u0631\u06CC \u06A9\u0627\u0644\u0627 (\u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u06AF\u06CC\u0645\u06CC\u0646\u06AF \u0648 \u062F\u0633\u062A\u0647\u200C\u0647\u0627\u06CC \u0628\u0627\u0632\u06CC)",
    code: "SUP-GRY-08",
    rating: 4.8,
    fulfillmentRate: 98.2,
    stockAccuracy: 97,
    avgDispatchHours: 6,
    returnRate: 0.9,
    complaintRate: 0.5,
    priceCompetitiveness: 94,
    status: "ACTIVE",
    categories: ["\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", "\u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u06AF\u06CC\u0645\u06CC\u0646\u06AF"],
    phone: "09308182869",
    website: "https://greykala.com/",
    failureRate: 1,
    notes: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062F\u0633\u062A\u0647\u200C\u0647\u0627\u06CC \u0628\u0627\u0632\u06CC \u0634\u0648\u06A9\u200C\u062F\u0627\u0631 \u062A\u0633\u06A9\u0648 \u0648 \u06A9\u0646\u0633\u0648\u0644\u200C\u0647\u0627\u06CC \u0647\u0645\u0631\u0627\u0647."
  }
];
var SOURCED_SUPPLIERS_DATA = [
  { row: 1, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0647\u0648\u0645 \u0634\u0627\u067E \u062D\u06CC\u062F\u0631\u06CC", phone: "09198592502" },
  { row: 2, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0627\u0631\u0632\u0648\u0646 \u06AF\u0631\u062F\u06CC", phone: "09044462903", website: "https://arzungardi.com" },
  { row: 3, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u06AF\u062C\u062A \u0628\u0648\u0645", phone: "09139527110", website: "https://Gadgetboom.ir" },
  { row: 4, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062C\u0627\u06CC\u0646\u0627 724", phone: "09389161600", website: "https://donyaedigitall.ir" },
  { row: 5, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0644\u0627\u0632\u0648", phone: "09378000244" },
  { row: 6, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062F\u0646\u06CC\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", phone: "09301304646", website: "https://donyaedigitall.ir" },
  { row: 7, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0627\u0631\u062A\u06CC\u0646 \u0645\u0648\u0628\u0627\u06CC\u0644", phone: "09923221191", website: "https://martinmobaile.ir" },
  { row: 8, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0647\u0631\u06CC\u0627\u0646\u0627", phone: "09134919236", website: "https://mehrianashop.ir" },
  { row: 9, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0634\u0627\u067E\u06CC\u0646\u0648\u0634\u0627\u067E", phone: "09303073730", website: "https://shopynoo.ir" },
  { row: 10, productName: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0630\u0627\u06A9\u0631 \u06AF\u062C\u062A", phone: "09382461841", website: "https://zakergadget.ir/" },
  { row: 1, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0634\u0627\u06CC\u0646\u06CC \u0634\u0627\u067E", phone: "09173656637", website: "https://shinyshope.ir/" },
  { row: 2, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062F\u0631\u0627\u06AF\u0648\u0646\u0627", phone: "09179150876", website: "https://dragona.ir" },
  { row: 3, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062A\u0631\u0646\u062F\u06CC\u0627", phone: "09397496121", website: "https://Trendiya.ir" },
  { row: 4, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0628\u0648\u0641 \u0633\u0627\u0646", phone: "09128892055", website: "https://buffsun.com/" },
  { row: 5, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u06AF\u062C\u062A \u0644\u0646\u062F \u0627\u0645\u06CC\u0631", phone: "09935760772", website: "https://amirgadget.ir/" },
  { row: 6, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0645\u0648\u062C\u06CC \u062A\u06A9", phone: "09931639549", website: "https://mojiitech.ir/" },
  { row: 7, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0630\u0627\u06A9\u0631 \u06AF\u062C\u062A", phone: "09382461841", website: "https://zakergadget.ir/" },
  { row: 8, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u06AF\u0631\u06CC \u06A9\u0627\u0644\u0627", phone: "09308182869", website: "https://greykala.com/" },
  { row: 9, productName: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062A\u06A9\u0648\u062C\u062A", phone: "09935468272" },
  { row: 1, productName: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0648\u0631\u0632\u0634\u06CC", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0645\u0648\u062C\u06CC \u062A\u06A9", phone: "09931639549", website: "https://mojiitech.ir" },
  { row: 2, productName: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0648\u0631\u0632\u0634\u06CC", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0622\u062F\u0627\u06A9\u0633 \u06AF\u062C\u062A", phone: "09121016566" },
  { row: 3, productName: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0648\u0631\u0632\u0634\u06CC", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062F\u0627\u0631\u0645\u0627 \u0645\u0627\u0631\u06A9\u062A", phone: "09367573438" },
  { row: 1, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0631\u0642\u06CC \u0633\u0631", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062A\u06A9\u0646\u0648 \u0648\u0627\u0646", phone: "09058559883", website: "https://technoonee.ir/" },
  { row: 2, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0631\u0642\u06CC \u0633\u0631", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062F\u06CC \u06AF\u062C\u062A", phone: "09901165597", website: "https://dubaigajet.ir/" },
  { row: 3, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0631\u0642\u06CC \u0633\u0631", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0632\u062F \u0627\u062C \u0627\u0633\u062A\u0648\u0631", phone: "09924796698", website: "https://zh-store.ir/" },
  { row: 4, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0631\u0642\u06CC \u0633\u0631", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0645\u0627\u0631\u06A9\u062A\u06CC\u0646\u0648", phone: "09901134110", website: "https://marketinow.com" },
  { row: 5, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0631\u0642\u06CC \u0633\u0631", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062F\u06A9\u062A\u0631 \u06AF\u0627\u0644\u0631\u06CC (\u0645\u0627\u0647 \u0686\u0648\u0628 10)", phone: "09126101047", website: "https://drgallery.ir/" },
  { row: 1, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0627 EMS", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u06CC\u0648\u062A\u0627 \u06A9\u0627\u0644\u0627", phone: "09999217674" },
  { row: 2, productName: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u0628\u0627 EMS", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062F\u06A9\u062A\u0631 \u06AF\u0627\u0644\u0631\u06CC", phone: "09126101047", website: "https://drgallery.ir/" },
  { row: 1, productName: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u06CC \u0631\u0648\u0628\u0648\u062A", phone: "09122385215", website: "https://mi-robot.ir/" },
  { row: 2, productName: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062D\u0627\u0645\u06CC \u062A\u0644", phone: "02166760460", website: "https://hamitell.com/" },
  { row: 3, productName: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0648\u0628\u0648\u0633\u0648\u062F \u067E\u0644\u0627\u0633", phone: "02166340721", website: "https://mobosoodplus.com/" },
  { row: 1, productName: "\u062C\u0627\u0631\u0648\u0639\u0635\u0627\u06CC\u06CC \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0628\u0647\u0632\u0627\u062F\u06CC \u0634\u0627\u067E", phone: "09386008638", website: "https://behzadishop.com" },
  { row: 2, productName: "\u062C\u0627\u0631\u0648\u0639\u0635\u0627\u06CC\u06CC \u0634\u0627\u0631\u0698\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u06AF\u0627\u0644\u0631\u06CC \u0627\u06A9\u0628\u0631\u06CC", phone: "09387672036", website: "https://galleryy-akbaari.ir" },
  { row: 1, productName: "\u0622\u06CC\u0646\u0647 \u0646\u0634\u06A9\u0646 \u062F\u06A9\u0648\u0631\u0627\u062A\u06CC\u0648", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0647\u0631\u0645\u0633 \u0645\u0627\u0631\u06A9\u062A", phone: "09220662165" },
  { row: 2, productName: "\u0622\u06CC\u0646\u0647 \u0646\u0634\u06A9\u0646 \u062F\u06A9\u0648\u0631\u0627\u062A\u06CC\u0648", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0639\u0644\u06CC \u0622\u0648\u0627", phone: "09222957903", website: "https://aliava.ir" },
  { row: 1, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u0633\u06CC\u0644\u06CC\u06A9\u0648\u0646\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u06A9\u06CC\u062A \u0647\u0648\u0645", phone: "09190969528" },
  { row: 2, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u0633\u06CC\u0644\u06CC\u06A9\u0648\u0646\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0641\u0633\u0642\u0644\u06CC \u062F\u0627\u062A \u0622\u06CC \u0622\u0631", phone: "09122904317" },
  { row: 1, productName: "\u06AF\u0631\u062F\u0646\u0628\u0646\u062F \u0633\u062A \u0622\u0645\u06CC\u062A\u06CC\u0633\u062A", productCategory: "\u0645\u062F \u0648 \u067E\u0648\u0634\u0627\u06A9", supplierName: "\u06AF\u0627\u0644\u0631\u06CC \u0622\u0645\u0648\u0646\u06CC\u062A", phone: "09335205984" },
  { row: 1, productName: "\u0622\u06CC\u0646\u0647 \u067E\u0644\u06A9\u0633\u06CC \u0645\u062F\u0631\u0646", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0622\u0645\u0627\u062A\u06CC\u0633 \u062F\u06A9\u0648\u0631", phone: "09305189744", website: "https://amatisdecor.ir/" },
  { row: 2, productName: "\u0622\u06CC\u0646\u0647 \u067E\u0644\u06A9\u0633\u06CC \u0645\u062F\u0631\u0646", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0628\u0644\u0645\u0648\u0646 \u0633\u0631\u0627", phone: "09124780957" },
  { row: 1, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u062C\u0648\u0627\u0646\u0633\u0627\u0632 \u067E\u0648\u0633\u062A", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062F\u0627\u0644\u06CC \u0634\u0627\u067E", phone: "09121963117", website: "https://daali.ir" },
  { row: 1, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0628\u0627\u0632\u0627\u0631 \u0647\u0645\u0631\u0627\u0647", phone: "02155002741", website: "https://bazar-hamrah.ir/" },
  { row: 2, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0627\u0631\u0632\u0627\u0646 \u0628\u0627\u0628\u0627 \u0627\u062D\u0645\u062F", phone: "09396179505", website: "https://arzanibabaahmad.com" },
  { row: 3, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u06AF\u0644\u0648\u06CC \u06AF\u0644\u0648\u06CC \u06A9\u0627\u0644\u0627", phone: "09393493894", website: "https://golehgolehkala.ir" },
  { row: 4, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0631\u0627\u062F\u0645\u0647\u0631", phone: "09388692009", website: "https://radmehrhom.ir" },
  { row: 5, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u067E\u06CC\u0646\u062F\u0648", phone: "021-61930200", website: "https://www.pindo.ir" },
  { row: 6, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u06A9\u06CC\u0627\u0646 \u06AF\u06CC\u0641\u062A", phone: "09051826083", website: "https://www.kiyangift.com/" },
  { row: 1, productName: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0645\u06A9\u0646\u062F\u0647 \u062C\u0648\u0634 \u0633\u0631\u0633\u06CC\u0627\u0647", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062F\u0627\u0644\u06CC \u0634\u0627\u067E", phone: "09121963117", website: "https://daali.ir" },
  { row: 2, productName: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0645\u06A9\u0646\u062F\u0647 \u062C\u0648\u0634 \u0633\u0631\u0633\u06CC\u0627\u0647", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0648\u0627\u0635\u0641", phone: "0911449515" },
  { row: 3, productName: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0645\u06A9\u0646\u062F\u0647 \u062C\u0648\u0634 \u0633\u0631\u0633\u06CC\u0627\u0647", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0628\u06CC\u0648\u062A\u06CC \u0622\u0646\u062F\u06CC\u0627", phone: "09175923238" },
  { row: 4, productName: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0645\u06A9\u0646\u062F\u0647 \u062C\u0648\u0634 \u0633\u0631\u0633\u06CC\u0627\u0647", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u062F\u06A9\u062A\u0631 \u06AF\u0627\u0644\u0631\u06CC", phone: "09126101047", website: "https://drgallery.ir/" },
  { row: 5, productName: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0645\u06A9\u0646\u062F\u0647 \u062C\u0648\u0634 \u0633\u0631\u0633\u06CC\u0627\u0647", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u06AF\u062C\u062A \u06CC\u0627\u0631", phone: "0913-7298373", website: "https://gadgetiar.ir" },
  { row: 1, productName: "\u0634\u06CC\u0634\u0647 \u067E\u0627\u06A9 \u06A9\u0646 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0627\u0631\u062A\u06CC\u0646 \u0645\u0648\u0628\u0627\u06CC\u0644", phone: "09923221191", website: "https://mehrianashop.ir/" },
  { row: 2, productName: "\u0634\u06CC\u0634\u0647 \u067E\u0627\u06A9 \u06A9\u0646 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0627\u0633\u062A\u0648\u0631 \u0645\u06AF\u0627\u0647\u0631\u062A\u0632", phone: "02186097038", website: "https://storemhz.ir/shop/" },
  { row: 3, productName: "\u0634\u06CC\u0634\u0647 \u067E\u0627\u06A9 \u06A9\u0646 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0647\u0645\u0627\u0646\u0646\u062F \u067E\u0644\u0627\u0633", phone: "09123461237" },
  { row: 1, productName: "\u0645\u0648\u0632\u0646 \u0628\u06CC\u0646\u06CC \u0648 \u0627\u0628\u0631\u0648", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0628\u0627\u0632\u0627\u0631 \u0627\u0698\u062F\u0647\u0627", phone: "09363955379", website: "https://dragon-market.ir/" },
  { row: 2, productName: "\u0645\u0648\u0632\u0646 \u0628\u06CC\u0646\u06CC \u0648 \u0627\u0628\u0631\u0648", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0641\u06CC\u0644\u06CC\u067E\u0633 \u0628\u0627\u0632\u0627\u0631", phone: "09179824818", website: "https://philipsbazar.ir" },
  { row: 3, productName: "\u0645\u0648\u0632\u0646 \u0628\u06CC\u0646\u06CC \u0648 \u0627\u0628\u0631\u0648", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0645\u0627\u0631\u06A9\u062A\u06CC\u0646\u0648", phone: "09901134110", website: "https://marketinow.com" },
  { row: 1, productName: "\u0634\u0627\u062A\u0631 \u0639\u06A9\u0627\u0633\u06CC \u0628\u0644\u0648\u062A\u0648\u062B\u06CC \u062A\u0633\u0644\u0633", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062F\u0628\u06CC \u062A\u062C\u0627\u0631\u062A", phone: "09170777618", website: "https://dubaitejarat.com" },
  { row: 2, productName: "\u0634\u0627\u062A\u0631 \u0639\u06A9\u0627\u0633\u06CC \u0628\u0644\u0648\u062A\u0648\u062B\u06CC \u062A\u0633\u0644\u0633", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062A\u06A9\u0646\u0648\u062A\u0627\u062C", phone: "09134393786" },
  { row: 3, productName: "\u0634\u0627\u062A\u0631 \u0639\u06A9\u0627\u0633\u06CC \u0628\u0644\u0648\u062A\u0648\u062B\u06CC \u062A\u0633\u0644\u0633", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u06A9\u06CC\u0627\u0646 \u0633\u0645\u0627", phone: "09134393786", website: "https://kiansama.com/" },
  { row: 1, productName: "\u0645\u06CC\u0646\u06CC \u067E\u0631\u06CC\u0646\u062A\u0631 \u062D\u0631\u0627\u0631\u062A\u06CC", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u06AF\u0631\u06CC\u0634 \u062F\u06CC \u0634\u0627\u067E", phone: "09221890543", website: "https://mslime.ir" },
  { row: 2, productName: "\u0645\u06CC\u0646\u06CC \u067E\u0631\u06CC\u0646\u062A\u0631 \u062D\u0631\u0627\u0631\u062A\u06CC", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0627\u0645 \u0627\u0633\u0644\u0627\u06CC\u0645 \u0627\u0633\u062A\u0648\u0631", phone: "09330683330", website: "https://donyaedigitall.ir/" },
  { row: 3, productName: "\u0645\u06CC\u0646\u06CC \u067E\u0631\u06CC\u0646\u062A\u0631 \u062D\u0631\u0627\u0631\u062A\u06CC", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062F\u0646\u06CC\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", phone: "09301304646" },
  { row: 1, productName: "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B\u06CC \u062C\u06CC \u0644\u0627\u0645\u067E (G-Lamp)", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u06A9\u0627\u0631\u062A\u0631\u06CC\u062C \u06A9\u0627\u0644\u0627", phone: "09366263372", website: "https://www.cartridgekala.ir/" },
  { row: 1, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0641\u0636\u0627\u0646\u0648\u0631\u062F", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062A\u0631\u0646\u062F\u06CC\u0627", phone: "09397496121", website: "https://www.trendiya.ir" },
  { row: 2, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0641\u0636\u0627\u0646\u0648\u0631\u062F", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u06AF\u062C\u062A \u0644\u0646\u062F \u0627\u0645\u06CC\u0631", phone: "09935760772", website: "https://amirgadget.ir/" },
  { row: 3, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0641\u0636\u0627\u0646\u0648\u0631\u062F", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0630\u0627\u06A9\u0631 \u06AF\u062C\u062A", phone: "09382461841", website: "https://zakergadget.ir/" },
  { row: 1, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u0633\u06CC\u0644\u06CC\u06A9\u0648\u0646\u06CC \u067E\u0627\u0646\u062F\u0627", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062F\u06A9\u0648 \u062A\u06CC\u06A9\u0648", phone: "09303528067", website: "https://decotico.ir" },
  { row: 1, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u0627\u0633\u06A9\u0627\u06CC \u0644\u0627\u06CC\u062A \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0628\u0644\u0645\u0627\u0646 \u0646\u0627\u0631\u0646\u062C\u06CC", phone: "09124780957", website: "https://narenjico.ir/" },
  { row: 2, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u0627\u0633\u06A9\u0627\u06CC \u0644\u0627\u06CC\u062A \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062A\u0631\u0646\u062F\u06CC\u0627", phone: "09397496121", website: "https://www.trendiya.ir/" },
  { row: 3, productName: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u0627\u0633\u06A9\u0627\u06CC \u0644\u0627\u06CC\u062A \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0634\u06CC\u0631\u062F\u0627\u0644", phone: "09005844727", website: "https://sheirdal.com/" },
  { row: 1, productName: "\u067E\u0631\u0632\u06AF\u06CC\u0631 \u0634\u0627\u0631\u0698\u06CC \u0644\u0628\u0627\u0633 \u0648 \u067E\u0627\u0631\u0686\u0647", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u06CC\u0627 \u06A9\u0627\u0644\u0627", phone: "0913-6000-552", website: "https://miyakala.com" },
  { row: 2, productName: "\u067E\u0631\u0632\u06AF\u06CC\u0631 \u0634\u0627\u0631\u0698\u06CC \u0644\u0628\u0627\u0633 \u0648 \u067E\u0627\u0631\u0686\u0647", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u062C\u0627\u0633\u062A \u0634\u06CC\u0627\u0626\u0648\u0645\u06CC", phone: "09120504881", website: "https://justxiaomi.com/" },
  { row: 1, productName: "\u0627\u062A\u0648 \u0635\u0648\u0631\u062A \u0627\u0644\u062A\u0631\u0627\u0633\u0648\u0646\u06CC\u06A9 \u062F\u0631\u0645\u0627 \u0627\u0641", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u067E\u0631\u06CC\u0627 \u0628\u06CC\u0648\u062A\u06CC \u06A9\u0627\u0644\u06A9\u0634\u0646", phone: "09938062573", website: "https://paryabeautycollection.ir" },
  { row: 1, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u062C\u0648\u0627\u0646\u0633\u0627\u0632 \u0635\u0648\u0631\u062A ESM", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0686\u06CC \u06AF\u062C\u062A", phone: "09221758356", website: "https://chigadget.ir/" },
  { row: 2, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u062C\u0648\u0627\u0646\u0633\u0627\u0632 \u0635\u0648\u0631\u062A ESM", productCategory: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A", supplierName: "\u0631\u0627\u06CC\u0627\u0646 \u0645\u062F\u06CC\u06A9\u0627", phone: "09393636885", website: "https://rayanmedica.com/" },
  { row: 1, productName: "\u0627\u062F\u0648\u06CC\u0647 \u0633\u0627\u0628 \u0628\u0631\u0642\u06CC \u0627\u062A\u0648\u0645\u0627\u062A\u06CC\u06A9 Grinder", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u06CC \u0631\u0648\u0628\u0648\u062A", phone: "02152380912", website: "https://mi-robot.ir/" },
  { row: 2, productName: "\u0627\u062F\u0648\u06CC\u0647 \u0633\u0627\u0628 \u0628\u0631\u0642\u06CC \u0627\u062A\u0648\u0645\u0627\u062A\u06CC\u06A9 Grinder", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0628\u0627\u06CC\u062A \u0627\u0633\u062A\u0648\u0631", phone: "09211853417", website: "https://bytestore.ir/" },
  { row: 1, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0698\u0627\u06A9 \u0645\u0627\u0631\u06A9\u062A", phone: "09180180096", website: "https://zhakmarket.com/" },
  { row: 2, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0628\u0627\u0632\u0627\u0631 \u0627\u0698\u062F\u0647\u0627", phone: "09363955379", website: "https://dragon-market.ir/" },
  { row: 3, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0628\u0627\u0631\u06CC\u0648", phone: "09184427092", website: "https://baryo.ir" },
  { row: 4, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0628\u0644\u0648\u06A9\u0627\u0644\u0627", phone: "02182805177", website: "https://blukalaa.com" },
  { row: 5, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062A\u0644\u06A9\u0633 \u0648\u0627\u0646", phone: "09179693185", website: "https://www.tellx1.com/" },
  { row: 6, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0622\u0631\u06CC\u0627\u06A9\u0627\u0644\u0627\u0645", phone: "09172981073", website: "https://www.ariyakalam.ir/" },
  { row: 7, productName: "\u0647\u0648\u0644\u062F\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06AF\u0648\u06CC\u06CC \u062E\u0648\u062F\u0631\u0648", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0628\u0627\u06CC\u062A \u0627\u0633\u062A\u0648\u0631", phone: "09211853417", website: "https://bytestore.ir" },
  { row: 1, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u062E\u0648\u0631 \u0633\u0631\u062F \u0627\u0648\u0644\u062A\u0631\u0627\u0633\u0648\u0646\u06CC\u06A9 \u0634\u06CC\u0627\u0626\u0648\u0645\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0641\u0648\u0646\u0648\u062A\u0644", phone: "09177990355", website: "https://fonootell.com" },
  { row: 2, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u062E\u0648\u0631 \u0633\u0631\u062F \u0627\u0648\u0644\u062A\u0631\u0627\u0633\u0648\u0646\u06CC\u06A9 \u0634\u06CC\u0627\u0626\u0648\u0645\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0645\u0648\u0628\u0648\u0633\u0648\u062F", phone: "02166340720", website: "https://mobosood.com" },
  { row: 3, productName: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u062E\u0648\u0631 \u0633\u0631\u062F \u0627\u0648\u0644\u062A\u0631\u0627\u0633\u0648\u0646\u06CC\u06A9 \u0634\u06CC\u0627\u0626\u0648\u0645\u06CC", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0628\u0627\u06CC\u062A \u0627\u0633\u062A\u0648\u0631", phone: "09211853417", website: "https://bytestore.ir/" },
  { row: 1, productName: "\u0642\u0647\u0648\u0647\u200C\u0633\u0627\u0632 \u067E\u0631\u062A\u0627\u0628\u0644 \u0647\u0645\u0631\u0627\u0647 \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u0645\u0627\u0646 \u0627\u0633\u067E\u0631\u0633\u0648", phone: "09130759864", website: "https://monespresso.ir" },
  { row: 2, productName: "\u0642\u0647\u0648\u0647\u200C\u0633\u0627\u0632 \u067E\u0631\u062A\u0627\u0628\u0644 \u0647\u0645\u0631\u0627\u0647 \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u0628\u0644\u0648\u06A9\u0627\u0644\u0627", phone: "02182805177", website: "https://blukalaa.com/" },
  { row: 1, productName: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0633\u0641\u0631\u06CC \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF \u062E\u0648\u062F\u0631\u0648 \u06A9\u062F 1001", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u062E\u0627\u0646\u0647 \u0686\u0627\u062F\u0631 2", phone: "09305944546", website: "https://khanechador2.ir/" },
  { row: 2, productName: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0633\u0641\u0631\u06CC \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF \u062E\u0648\u062F\u0631\u0648 \u06A9\u062F 1001", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u06AF\u062C\u062A \u06CC\u0627\u0631", phone: "0913-7298373", website: "https://gadgetiar.ir/" },
  { row: 3, productName: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0633\u0641\u0631\u06CC \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF \u062E\u0648\u062F\u0631\u0648 \u06A9\u062F 1001", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u06A9\u0648\u0644\u0647 \u0631\u0627\u0647", phone: "09395684494", website: "https://kulerah.ir/" },
  { row: 1, productName: "\u062F\u0648\u0634 \u0633\u0641\u0631\u06CC \u067E\u0631\u062A\u0627\u0628\u0644 \u06A9\u0645\u067E\u06CC\u0646\u06AF \u06F1\u06F2 \u0648\u0644\u062A", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u0632\u062F \u0627\u062C \u0627\u0633\u062A\u0648\u0631", phone: "09924796698", website: "https://zh-store.ir/" },
  { row: 1, productName: "\u0628\u062E\u0627\u0631\u06CC \u0633\u0641\u0631\u06CC \u0648 \u0645\u0633\u0627\u0641\u0631\u062A\u06CC \u06A9\u067E\u0633\u0648\u0644\u06CC", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u06AF\u062C\u062A \u06CC\u0627\u0631", phone: "0913-7298373", website: "https://gadgetiar.ir/" },
  { row: 2, productName: "\u0628\u062E\u0627\u0631\u06CC \u0633\u0641\u0631\u06CC \u0648 \u0645\u0633\u0627\u0641\u0631\u062A\u06CC \u06A9\u067E\u0633\u0648\u0644\u06CC", productCategory: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF", supplierName: "\u0634\u06CC\u0631\u0627\u0632 \u0627\u0633\u067E\u0631\u062A \u0622\u06CC \u0627\u0631", phone: "09364774650", website: "https://shirazsportss.ir/" },
  { row: 1, productName: "\u0622\u0628\u0627\u0698\u0648\u0631 \u0631\u0648\u0645\u06CC\u0632\u06CC \u0644\u0645\u0633\u06CC \u06A9\u0631\u06CC\u0633\u062A\u0627\u0644\u06CC RGB", productCategory: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F", supplierName: "\u0634\u0627\u06CC\u0646\u06CC \u0634\u0627\u067E", phone: "09173656637", website: "https://shinyshope.ir/" },
  { row: 1, productName: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0645\u062F\u0644 TG 140W", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062E\u0648\u0628 \u062A\u06A9", phone: "01732334141", website: "https://khoobtek.ir/" },
  { row: 2, productName: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0645\u062F\u0644 TG 140W", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u0648\u06CC\u0645\u0627\u0631\u06CC\u0646\u0648", phone: "09127947980", website: "https://wemarino.ir/" },
  { row: 3, productName: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0645\u062F\u0644 TG 140W", productCategory: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644", supplierName: "\u062A\u06A9\u0646\u0648 \u0648\u0627\u0646", phone: "09058559883", website: "https://technoonee.ir/" }
];

// src/utils/cmsStore.ts
var INITIAL_SITE_CONFIG = {
  announcementText: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u062E\u0648\u062F\u0634 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647\u061B \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0645\u06CC\u200C\u0628\u06CC\u0646\u06CC\u062F\u0634.",
  announcementEnabled: true,
  announcementBg: "from-[#1E4635] to-[#182B22]",
  siteName: "\u06AF\u064F\u0631\u062F\u06CC\u0647 (GORDIYEH)",
  storeName: "\u06AF\u064F\u0631\u062F\u06CC\u0647",
  siteSlogan: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647",
  heroHeadline: "\u06AF\u062C\u062A\u200C\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u06CC\u0647 \u06A9\u0627\u0631 \u0631\u0648\u0632\u0645\u0631\u0647 \u0631\u0648 \u0631\u0627\u062D\u062A\u200C\u062A\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0646",
  heroSubheadline: "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u06AF\u06CC\u0645 \u0686\u0647 \u0645\u0634\u06A9\u0644\u06CC \u0631\u0648 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0627\u0632 \u062F\u0633\u062A\u0634 \u0628\u0631\u0646\u0645\u06CC\u200C\u0622\u062F \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636\u0634 \u0686\u06CC\u0647.",
  heroBannerUrl: "https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=1400&q=75&fm=webp",
  promoBanner1: {
    title: "\u0633\u06CC\u0646\u0645\u0627\u06CC \u062E\u0648\u0646\u06AF\u06CC \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0648 \u0633\u0642\u0641",
    subtitle: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9 \u0628\u0627 \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u0648 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u06A9\u0645\u200C\u0646\u0648\u0631",
    badge: "\u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u0648 \u0633\u0641\u0631",
    imageUrl: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp",
    linkUrl: "/product/portable-smart-projector"
  },
  promoBanner2: {
    title: "\u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0647\u200C\u062C\u0627\u06CC \u0686\u0646\u062F \u06A9\u0627\u0628\u0644 \u0631\u0648\u06CC \u0645\u06CC\u0632",
    subtitle: "G-Lamp \u0628\u0627 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B\u060C \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u06F1\u06F5 \u0648\u0627\u062A \u0648 \u0633\u0627\u0639\u062A \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    badge: "\u0628\u0631\u0627\u06CC \u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628",
    imageUrl: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp",
    linkUrl: "/product/g-lamp-smart-speaker"
  },
  contactPhone: "\u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0",
  contactAddress: "\u062A\u0647\u0631\u0627\u0646\u060C \u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC",
  contactEmail: "support@gordiyeh.ir",
  supportHours: "\u0634\u0646\u0628\u0647 \u062A\u0627 \u0686\u0647\u0627\u0631\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F9\u060C \u067E\u0646\u062C\u200C\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F4",
  instagramHandle: "\u0628\u0647\u200C\u0632\u0648\u062F\u06CC",
  telegramHandle: "\u0628\u0647\u200C\u0632\u0648\u062F\u06CC",
  eitaaHandle: "\u0628\u0647\u200C\u0632\u0648\u062F\u06CC",
  footerAbout: "\u06AF\u064F\u0631\u062F\u06CC\u0647 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647\u0647. \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645 \u0686\u0647 \u0645\u0634\u06A9\u0644\u06CC \u0631\u0648 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0627\u0632 \u062F\u0633\u062A\u0634 \u0628\u0631\u0646\u0645\u06CC\u200C\u0622\u062F.",
  homepageSliders: {
    showDiscounts: true,
    showNewest: true,
    showBestsellers: false,
    deduplicateMode: "auto",
    discountProductIds: [],
    newestProductIds: [],
    bestsellerProductIds: []
  },
  trustPillars: [
    { title: "\u0627\u0631\u0633\u0627\u0644 \u0628\u0627 \u0631\u0647\u06AF\u06CC\u0631\u06CC", text: "\u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u062A\u0647\u0631\u0627\u0646 \u0628\u0627 \u067E\u06CC\u06A9 \u0648 \u0628\u0642\u06CC\u0647\u200C\u06CC \u0634\u0647\u0631\u0647\u0627 \u0628\u0627 \u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632 \u0648 \u06A9\u062F \u0631\u0647\u06AF\u06CC\u0631\u06CC \u0627\u0631\u0633\u0627\u0644 \u0645\u06CC\u200C\u0634\u0646.", enabled: true },
    { title: "\u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0634\u0641\u0627\u0641", text: "\u0645\u0647\u0644\u062A \u0648 \u0634\u0631\u0627\u06CC\u0637\u0634 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062C\u062F\u0627 \u0648 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u062E\u0648\u062F\u0634 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647.", enabled: true },
    { title: "\u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647", text: "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A.", enabled: true },
    { title: "\u067E\u0631\u062F\u0627\u062E\u062A \u0648 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC", text: "\u067E\u0631\u062F\u0627\u062E\u062A \u0627\u0632 \u062F\u0631\u06AF\u0627\u0647 \u0634\u0627\u067E\u0631\u06A9\u06CC \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0631\u0627\u0647\u0646\u0645\u0627\u06CC\u06CC \u0645\u06CC\u200C\u062A\u0648\u0646\u06CC\u062F \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u062A\u0645\u0627\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u062F.", enabled: true }
  ],
  trustLicenses: {
    enamadUrl: "",
    enamadCode: "",
    zarinpalUrl: "",
    samandehiUrl: "",
    unionTitle: "",
    unionUrl: ""
  },
  customSections: []
};
var INITIAL_BLOG_POSTS = [
  {
    id: "post_1",
    slug: "how-to-choose-a-real-mini-projector",
    title: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u062E\u0631\u06CC\u062F \u0645\u06CC\u0646\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631: \u0644\u0648\u0645\u0646 \u0648\u0627\u0642\u0639\u06CC (ANSI) \u0686\u06CC\u0647 \u0648 \u0686\u0642\u062F\u0631 \u0644\u0627\u0632\u0645\u0647\u061F",
    excerpt: "\u0686\u0631\u0627 \u0639\u062F\u062F\u0647\u0627\u06CC \u0631\u0648\u06CC \u062C\u0639\u0628\u0647\u200C\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627 \u0628\u0627 \u0647\u0645 \u0645\u0642\u0627\u06CC\u0633\u0647 \u0646\u0645\u06CC\u200C\u0634\u0646 \u0648 \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062A\u0627\u0631\u06CC\u06A9 \u06CC\u0627 \u0646\u06CC\u0645\u0647\u200C\u0631\u0648\u0634\u0646 \u0648\u0627\u0642\u0639\u0627\u064B \u0686\u0646\u062F ANSI \u0644\u0648\u0645\u0646 \u0644\u0627\u0632\u0645\u0647.",
    content: `\u0639\u062F\u062F \u0644\u0648\u0645\u0646 \u0631\u0648\u06CC \u062C\u0639\u0628\u0647\u200C\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627 \u0647\u0645\u06CC\u0634\u0647 \u06CC\u0647 \u0686\u06CC\u0632 \u0631\u0648 \u0646\u0645\u06CC\u200C\u0633\u0646\u062C\u0647. \u0641\u0642\u0637 ANSI \u0644\u0648\u0645\u0646 \u06CC\u0647 \u0631\u0648\u0634 \u0627\u0646\u062F\u0627\u0632\u0647\u200C\u06AF\u06CC\u0631\u06CC \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u062F\u0627\u0631\u0647 \u0648 \u0645\u0642\u0627\u06CC\u0633\u0647\u200C\u06CC \u062F\u0631\u0633\u062A \u0628\u0627 \u0647\u0645\u0648\u0646 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0647. \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u062A\u0627\u0631\u06CC\u06A9 \u06CC\u0627 \u06A9\u0645\u200C\u0646\u0648\u0631 \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0627\u0632 \u06F1\u06F0\u06F0 \u062A\u0627 \u0686\u0646\u062F \u0635\u062F ANSI \u0644\u0648\u0645\u0646 \u06A9\u0627\u0641\u06CC\u0647\u061B \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u0631\u0648\u0634\u0646\u200C\u062A\u0631 \u0628\u0627\u06CC\u062F \u0633\u0631\u0627\u063A \u0645\u062F\u0644\u200C\u0647\u0627\u06CC \u062E\u06CC\u0644\u06CC \u067E\u0631\u0646\u0648\u0631\u062A\u0631 \u0631\u0641\u062A.`,
    author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    category: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u062E\u0631\u06CC\u062F",
    coverImage: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp",
    publishedAt: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F8/\u06F2\u06F3",
    readingTimeMinutes: 4,
    tags: ["\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631", "\u0644\u0648\u0645\u0646_ANSI", "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC_\u062E\u0631\u06CC\u062F"],
    connectedProductId: "prod_ported_projector",
    isAIGenerated: false,
    delegationMode: "MANUAL",
    coverFrameEnabled: true,
    coverFrameVariant: "emerald-badge",
    coverThemePreset: "emerald-studio",
    podcastConfig: {
      speakerMode: "dual",
      voiceName: "Kore",
      secondaryVoiceName: "Puck",
      syntheticSoundProfile: "editorial",
      backgroundSpace: "deep-tech",
      ambientVolume: 0.16,
      playbackRate: 1,
      pace: "normal",
      stylePrompt: "\u06AF\u0648\u06CC\u0646\u062F\u0647 \u0645\u062C\u0644\u0647 \u062A\u062E\u0635\u0635\u06CC \u06AF\u062C\u062A \u06AF\u064F\u0631\u062F\u06CC\u0647\u060C \u0644\u062D\u0646 \u0645\u062A\u06CC\u0646\u060C \u0634\u0641\u0627\u0641 \u0648 \u0635\u0627\u062F\u0642\u0627\u0646\u0647",
      secondStylePrompt: "\u062A\u062D\u0644\u06CC\u0644\u06AF\u0631 \u0641\u0646\u06CC \u06A9\u0646\u062C\u06A9\u0627\u0648 \u0648 \u062F\u0642\u06CC\u0642",
      script: ""
    }
  },
  {
    id: "post_2",
    slug: "smart-lighting-and-desk-setup",
    title: "\u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0645\u0631\u062A\u0628\u200C\u062A\u0631: \u0686\u0637\u0648\u0631 \u06A9\u0627\u0628\u0644\u200C\u0647\u0627 \u0631\u0648 \u06A9\u0645 \u06A9\u0646\u06CC\u0645 \u0648 \u0646\u0648\u0631 \u0648 \u0635\u062F\u0627 \u0631\u0648 \u062C\u0645\u0639 \u06A9\u0646\u06CC\u0645\u061F",
    excerpt: "\u0686\u0637\u0648\u0631 \u0628\u0627 \u06CC\u0647 \u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0648 \u0627\u0646\u062A\u062E\u0627\u0628 \u062F\u0631\u0633\u062A \u0646\u0648\u0631 \u06A9\u0627\u0631 \u0648 \u0646\u0648\u0631 \u0634\u0628\u060C \u06A9\u0627\u0628\u0644\u200C\u0647\u0627\u06CC \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0631\u0648 \u06A9\u0645 \u06A9\u0646\u06CC\u062F \u0648 \u06A9\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 \u0628\u0631\u0627\u062A\u0648\u0646 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A.",
    content: `\u0645\u06CC\u0632 \u0634\u0644\u0648\u063A \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0627\u0632 \u0686\u0646\u062F \u062F\u0633\u062A\u06AF\u0627\u0647 \u062C\u062F\u0627 \u0645\u06CC\u200C\u0622\u062F: \u0634\u0627\u0631\u0698\u0631\u060C \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0648 \u0686\u0631\u0627\u063A. \u0627\u06AF\u0647 \u06AF\u0648\u0634\u06CC\u200C\u062A\u0648\u0646 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062F\u0627\u0631\u0647\u060C \u06CC\u0647 \u067E\u062F \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0648\u0635\u0644 \u0648 \u062C\u062F\u0627 \u06A9\u0631\u062F\u0646 \u0645\u062F\u0627\u0648\u0645 \u06A9\u0627\u0628\u0644 \u0631\u0648 \u062D\u0630\u0641 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u0646\u0648\u0631 \u0631\u0648 \u0647\u0645 \u0628\u0627 \u06A9\u0627\u0631 \u0645\u062A\u0646\u0627\u0633\u0628 \u06A9\u0646\u06CC\u062F: \u0631\u0648\u0634\u0646 \u0648 \u062E\u0646\u062B\u06CC \u0628\u0631\u0627\u06CC \u06A9\u0627\u0631\u060C \u0645\u0644\u0627\u06CC\u0645 \u0628\u0631\u0627\u06CC \u0634\u0628.`,
    author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    category: "\u0628\u0631\u0631\u0633\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F",
    coverImage: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp",
    publishedAt: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F8/\u06F2\u06F3",
    readingTimeMinutes: 3,
    tags: ["\u0645\u06CC\u0632_\u06A9\u0627\u0631", "\u0634\u0627\u0631\u0698_\u0628\u06CC\u200C\u0633\u06CC\u0645", "\u0646\u0648\u0631_\u0645\u06CC\u0632"],
    connectedProductId: "prod_ported_g_lamp",
    isAIGenerated: false,
    delegationMode: "MANUAL",
    coverFrameEnabled: true,
    coverFrameVariant: "split-banner",
    coverThemePreset: "botanical-dark",
    podcastConfig: {
      speakerMode: "single",
      voiceName: "Zephyr",
      syntheticSoundProfile: "warm-radio",
      backgroundSpace: "ambient-lofi",
      ambientVolume: 0.18,
      playbackRate: 1,
      pace: "normal",
      stylePrompt: "\u0645\u062C\u0631\u06CC \u067E\u0627\u062F\u06A9\u0633\u062A \u0628\u0627 \u0644\u062D\u0646 \u06AF\u0631\u0645\u060C \u0635\u0645\u06CC\u0645\u06CC \u0648 \u0628\u06CC\u0627\u0646 \u0645\u062D\u0627\u0648\u0631\u0647\u200C\u0627\u06CC \u0645\u0624\u062F\u0628\u0627\u0646\u0647",
      script: ""
    }
  },
  {
    id: "post_3",
    slug: "fast-charging-battery-health-myths",
    title: "\u0628\u0627\u0648\u0631\u0647\u0627\u06CC \u063A\u0644\u0637 \u062F\u0631\u0628\u0627\u0631\u0647 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC: \u0686\u06CC \u0648\u0627\u0642\u0639\u0627\u064B \u0639\u0645\u0631\u0634 \u0631\u0648 \u06A9\u0645 \u0645\u06CC\u200C\u06A9\u0646\u0647\u061F",
    excerpt: "\u0686\u0631\u0627 \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \u062D\u0627\u0641\u0638\u0647 \u0646\u062F\u0627\u0631\u0647\u060C \u0686\u0631\u0627 \u0646\u0628\u0627\u06CC\u062F \u062A\u0627 \u0635\u0641\u0631 \u062E\u0627\u0644\u06CC\u0634 \u06A9\u0631\u062F \u0648 \u06AF\u0631\u0645\u0627 \u0686\u0647 \u0628\u0644\u0627\u06CC\u06CC \u0633\u0631 \u0639\u0645\u0631 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC \u0645\u06CC\u200C\u0622\u0631\u0647.",
    content: `\u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \xAB\u062D\u0627\u0641\u0638\u0647\xBB \u0646\u062F\u0627\u0631\u0647 \u0648 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u0645\u0631\u062A\u0628 \u062A\u0627 \u0635\u0641\u0631 \u062E\u0627\u0644\u06CC \u0628\u0634\u0647. \u0686\u06CC\u0632\u06CC \u06A9\u0647 \u0639\u0645\u0631\u0634 \u0631\u0648 \u0628\u06CC\u0634\u062A\u0631 \u06A9\u0645 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u06AF\u0631\u0645\u0627 \u0648 \u0646\u06AF\u0647\u200C\u062F\u0627\u0634\u062A\u0646 \u062A\u0648\u06CC \u0634\u0627\u0631\u0698 \u06A9\u0627\u0645\u0644\u0647. \u0627\u06CC\u0646 \u0631\u0627\u0647\u0646\u0645\u0627 \u0628\u0631\u0627\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646\u200C\u0647\u0627\u06CC \u0631\u0627\u06CC\u062C\u0647\u061B \u0639\u0645\u0631 \u0648\u0627\u0642\u0639\u06CC \u0647\u0631 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0647 \u0638\u0631\u0641\u06CC\u062A \u0648 \u06A9\u06CC\u0641\u06CC\u062A \u0633\u0644\u0648\u0644\u200C\u0647\u0627\u0634 \u0628\u0633\u062A\u06AF\u06CC \u062F\u0627\u0631\u0647 \u0648 \u062F\u0641\u062A\u0631\u0686\u0647\u200C\u06CC \u0647\u0645\u0648\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u0642\u062F\u0645\u0647.`,
    author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    category: "\u0622\u0645\u0648\u0632\u0634 \u0648 \u0646\u06AF\u0647\u062F\u0627\u0631\u06CC",
    coverImage: "https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=800&q=75&fm=webp",
    publishedAt: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F8/\u06F2\u06F3",
    readingTimeMinutes: 4,
    tags: ["\u0628\u0627\u062A\u0631\u06CC", "\u06AF\u062C\u062A_\u0634\u0627\u0631\u0698\u06CC", "\u0646\u06AF\u0647\u062F\u0627\u0631\u06CC"],
    connectedProductId: "prod_ported_shaker",
    isAIGenerated: false,
    delegationMode: "MANUAL",
    coverFrameEnabled: true,
    coverFrameVariant: "spotlight",
    coverThemePreset: "botanical-gold",
    podcastConfig: {
      speakerMode: "single",
      voiceName: "Charon",
      syntheticSoundProfile: "storyteller",
      backgroundSpace: "warm-lounge",
      ambientVolume: 0.15,
      playbackRate: 1,
      pace: "normal",
      stylePrompt: "\u0631\u0627\u0648\u06CC \u0645\u0633\u062A\u0646\u062F \u0641\u0646\u0627\u0648\u0631\u06CC \u0628\u0627 \u0635\u062F\u0627\u06CC \u0628\u0645\u060C \u0622\u0631\u0627\u0645 \u0648 \u0639\u0645\u0642 \u0628\u06CC\u0627\u0646",
      script: ""
    }
  }
];
var INITIAL_STATIC_PAGES = [
  {
    id: "page_about",
    slug: "about-us",
    title: "\u062F\u0631\u0628\u0627\u0631\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    summary: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647\u061B \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644.",
    lastUpdated: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F8/\u06F2\u06F3",
    contentHtml: `\u062A\u0648\u06CC \u0628\u0627\u0632\u0627\u0631 \u06AF\u062C\u062A\u060C \u0639\u062F\u062F \u0648 \u0627\u062F\u0639\u0627\u06CC \u06CC\u0647 \u0645\u062F\u0644 \u0627\u0632 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647\u06CC \u0628\u0647 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u062F\u06CC\u06AF\u0647 \u062E\u06CC\u0644\u06CC \u0641\u0631\u0642 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627 \u06A9\u0645\u062A\u0631 \u06AF\u0641\u062A\u0647 \u0645\u06CC\u200C\u0634\u0646. \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0631\u0648 \u0628\u0627 \u06CC\u0647 \u0642\u0648\u0644 \u0633\u0627\u062F\u0647 \u0634\u0631\u0648\u0639 \u06A9\u0631\u062F\u06CC\u0645: \u0686\u06CC\u0632\u06CC \u0646\u0646\u0648\u06CC\u0633\u06CC\u0645 \u06A9\u0647 \u0646\u062A\u0648\u0646\u06CC\u0645 \u067E\u0634\u062A\u0634 \u0628\u0627\u06CC\u0633\u062A\u06CC\u0645.

\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0633\u0647 \u0686\u06CC\u0632 \u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645: \u0686\u0647 \u0645\u0634\u06A9\u0644\u06CC \u0631\u0648 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0628\u0647 \u0686\u0647 \u06A9\u0633\u06CC \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628 \u0646\u06CC\u0633\u062A. \u0627\u06AF\u0647 \u0639\u062F\u062F\u06CC \u0631\u0648 \u0646\u062A\u0648\u0646\u06CC\u0645 \u0646\u0634\u0648\u0646 \u0628\u062F\u06CC\u0645\u060C \u0646\u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645\u0634.

\u0633\u0647 \u062A\u0639\u0647\u062F \u0645\u0627:
\u06F1. \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647: \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0628\u062E\u0634 \xAB\u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A\xBB \u062F\u0627\u0631\u0647.
\u06F2. \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0634\u0641\u0627\u0641: \u0645\u0647\u0644\u062A \u0648 \u0634\u0631\u0627\u06CC\u0637 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062C\u062F\u0627 \u0646\u0648\u0634\u062A\u0647 \u0645\u06CC\u200C\u0634\u0647 \u0648 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0645\u06CC\u200C\u0628\u06CC\u0646\u06CC\u062F\u0634.
\u06F3. \u062D\u062F\u0627\u0642\u0644 \u0627\u0637\u0644\u0627\u0639\u0627\u062A: \u0641\u0642\u0637 \u0686\u06CC\u0632\u06CC \u0631\u0648 \u0646\u06AF\u0647 \u0645\u06CC\u200C\u062F\u0627\u0631\u06CC\u0645 \u06A9\u0647 \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0644\u0627\u0632\u0645\u0647 \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0634\u0645\u0627 \u0631\u0648 \u0628\u0647 \u0634\u062E\u0635 \u062B\u0627\u0644\u062B \u0646\u0645\u06CC\u200C\u062F\u06CC\u0645.

\u0646\u0627\u0645 \xAB\u06AF\u064F\u0631\u062F\u06CC\u0647\xBB \u0627\u0632 \u0631\u0648\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u06A9\u0647\u0646 \u0627\u06CC\u0631\u0627\u0646\u06CC \u06AF\u0631\u0641\u062A\u0647 \u0634\u062F\u0647 \u0648 \u06CC\u0627\u062F \u0628\u0627\u0646\u0648\u06CC\u06CC \u062F\u0644\u0627\u0648\u0631 \u0631\u0648 \u0632\u0646\u062F\u0647 \u0646\u06AF\u0647 \u0645\u06CC\u200C\u062F\u0627\u0631\u0647\u061B \u0646\u0634\u0648\u0646\u0647\u200C\u06CC \u0627\u0633\u062A\u0648\u0627\u0631\u06CC \u0648 \u0631\u0627\u0633\u062A\u06AF\u0648\u06CC\u06CC \u06A9\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u0645 \u062A\u0648\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u0648 \u0645\u0639\u0631\u0641\u06CC \u06A9\u0627\u0644\u0627 \u0647\u0645 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u06CC\u0645.`
  },
  {
    id: "page_faq",
    slug: "faq",
    title: "\u0642\u0648\u0627\u0646\u06CC\u0646 \u062E\u0631\u06CC\u062F \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644",
    summary: "\u0642\u0648\u0627\u0646\u06CC\u0646 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636\u060C \u062D\u0642\u0648\u0642 \u0645\u0635\u0631\u0641\u200C\u06A9\u0646\u0646\u062F\u0647 \u0645\u0637\u0627\u0628\u0642 \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 (\u0645\u0648\u0627\u062F \u06F3\u06F3\u060C \u06F3\u06F7\u060C \u06F3\u06F8 \u0648 \u06F4\u06F2)\u060C \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u06A9 \u0648 \u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632 \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644.",
    lastUpdated: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F9/\u06F1\u06F4",
    contentHtml: `\u06F1. \u0642\u0648\u0627\u0646\u06CC\u0646 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636
\u0645\u0647\u0644\u062A \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u0647\u0645\u0648\u0646 \u0645\u062D\u0635\u0648\u0644 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647. \u0627\u06AF\u0647 \u062A\u0648\u06CC \u0627\u0648\u0646 \u0645\u0647\u0644\u062A \u0646\u0642\u0635 \u0641\u0646\u06CC \u067E\u06CC\u062F\u0627 \u0634\u062F\u060C \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0627 \u06CC\u0647 \u06A9\u0627\u0644\u0627\u06CC \u0646\u0648 \u0648 \u0622\u06A9\u0628\u0646\u062F \u062A\u0639\u0648\u06CC\u0636 \u0645\u06CC\u200C\u0634\u0647. \u0622\u0633\u06CC\u0628 \u0646\u0627\u0634\u06CC \u0627\u0632 \u0636\u0631\u0628\u0647\u200C\u06CC \u0634\u062F\u06CC\u062F\u060C \u0633\u0642\u0648\u0637 \u062F\u0631 \u0622\u0628 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0622\u062F\u0627\u067E\u062A\u0648\u0631 \u0641\u0633\u062A\u200C\u0634\u0627\u0631\u0698 \u063A\u06CC\u0631\u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u0634\u0627\u0645\u0644 \u062A\u0639\u0648\u06CC\u0636 \u0646\u06CC\u0633\u062A.

\u06F2. \u062D\u0642\u0648\u0642 \u062E\u0631\u06CC\u062F\u0627\u0631 \u0628\u0631 \u0627\u0633\u0627\u0633 \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 (\u0645\u0635\u0648\u0628 \u06F1\u06F3\u06F8\u06F2)
\u2022 \u0634\u0641\u0627\u0641\u06CC\u062A \u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F (\u0645\u0648\u0627\u062F \u06F3\u06F3 \u0648 \u06F3\u06F4): \u0645\u0634\u062E\u0635\u0627\u062A \u0641\u0646\u06CC\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u060C \u0642\u06CC\u0645\u062A \u0646\u0647\u0627\u06CC\u06CC \u0648 \u0647\u0632\u06CC\u0646\u0647\u200C\u06CC \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0634 \u0627\u0632 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634 \u062F\u0631 \u0635\u0641\u062D\u0647\u200C\u06CC \u06A9\u0627\u0644\u0627 \u0646\u0645\u0627\u06CC\u0634 \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F.
\u2022 \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u06F7 \u0631\u0648\u0632\u0647 (\u0645\u0648\u0627\u062F \u06F3\u06F7 \u0648 \u06F3\u06F8): \u062F\u0631 \u062E\u0631\u06CC\u062F\u0647\u0627\u06CC \u063A\u06CC\u0631\u062D\u0636\u0648\u0631\u06CC\u060C \u0645\u0635\u0631\u0641\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0632 \u0632\u0645\u0627\u0646 \u062A\u062D\u0648\u06CC\u0644 \u06A9\u0627\u0644\u0627 \u062A\u0627 \u06F7 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u0627\u0645\u06A9\u0627\u0646 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u0631\u0627 \u062F\u0627\u0631\u062F\u061B \u062F\u0631 \u0635\u0648\u0631\u062A \u0627\u0646\u0635\u0631\u0627\u0641 \u0628\u062F\u0648\u0646 \u0627\u06CC\u0631\u0627\u062F \u06A9\u0627\u0644\u0627\u060C \u0639\u0648\u062F\u062A \u0648\u062C\u0647 \u0637\u0628\u0642 \u0642\u0627\u0646\u0648\u0646 \u0648 \u067E\u0633 \u0627\u0632 \u0628\u0627\u0632\u06AF\u0634\u062A \u06A9\u0627\u0644\u0627 \u0628\u0627 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0633\u0627\u0644\u0645 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.
\u2022 \u0645\u0648\u0627\u0631\u062F \u0627\u0633\u062A\u062B\u0646\u0627 (\u0645\u0627\u062F\u0647 \u06F4\u06F2): \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u0628\u0646\u0627 \u0628\u0647 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0645\u0634\u062A\u0631\u06CC \u0634\u062E\u0635\u06CC\u200C\u0633\u0627\u0632\u06CC \u0634\u062F\u0647\u200C\u0627\u0646\u062F \u06CC\u0627 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0628\u0647\u062F\u0627\u0634\u062A\u06CC \u0648 \u067E\u0644\u0645\u067E\u200C\u0634\u062F\u0647\u200C\u0627\u06CC \u062F\u0627\u0631\u0646\u062F \u06A9\u0647 \u067E\u0633 \u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u0628\u0627\u0632 \u0634\u062F\u0647 \u0628\u0627\u0634\u062F (\u0645\u0627\u0646\u0646\u062F \u0628\u0631\u062E\u06CC \u0633\u0631\u06CC\u200C\u0647\u0627\u06CC \u0628\u0647\u062F\u0627\u0634\u062A\u06CC \u06CC\u0627 \u0645\u0631\u0627\u0642\u0628\u062A \u067E\u0648\u0633\u062A\u06CC)\u060C \u0645\u0634\u0645\u0648\u0644 \u0627\u0633\u062A\u062B\u0646\u0627\u06CC \u0642\u0627\u0646\u0648\u0646\u06CC \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u0647\u0633\u062A\u0646\u062F.

\u06F3. \u0634\u0631\u0627\u06CC\u0637 \u0627\u0631\u0633\u0627\u0644 \u0648 \u0632\u0645\u0627\u0646 \u062A\u062D\u0648\u06CC\u0644
\u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u062A\u0647\u0631\u0627\u0646 \u0627\u06AF\u0647 \u062A\u0627 \u0633\u0627\u0639\u062A \u06F1\u06F5 \u062B\u0628\u062A \u0628\u0634\u0646\u060C \u0647\u0645\u0648\u0646 \u0631\u0648\u0632 \u06CC\u0627 \u062D\u062F\u0627\u06A9\u062B\u0631 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u0628\u0639\u062F \u0628\u0627 \u0647\u0645\u0627\u0647\u0646\u06AF\u06CC \u0648 \u067E\u06CC\u06A9 \u062A\u062D\u0648\u06CC\u0644 \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0646. \u0628\u0642\u06CC\u0647\u200C\u06CC \u0634\u0647\u0631\u0647\u0627 \u0638\u0631\u0641 \u06F2\u06F4 \u0633\u0627\u0639\u062A \u06A9\u0627\u0631\u06CC \u0628\u0627 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0686\u0646\u062F\u0644\u0627\u06CC\u0647 \u0648 \u0636\u0631\u0628\u0647\u200C\u06AF\u06CC\u0631 \u0628\u0647 \u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0646 \u0648 \u06A9\u062F \u0631\u0647\u06AF\u06CC\u0631\u06CC \u067E\u06CC\u0627\u0645\u06A9 \u0645\u06CC\u200C\u0634\u0647 (\u0645\u0639\u0645\u0648\u0644\u0627\u064B \u06F2 \u062A\u0627 \u06F4 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u0628\u0639\u062F \u0645\u06CC\u200C\u0631\u0633\u0646).

\u06F4. \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u062A\u0631\u0627\u06A9\u0646\u0634
\u067E\u0631\u062F\u0627\u062E\u062A \u0627\u0632 \u062F\u0631\u06AF\u0627\u0647 \u0634\u0627\u067E\u0631\u06A9\u06CC \u0648 \u0628\u0627 \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC TLS \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0647. \u0627\u06AF\u0647 \u0634\u0628\u06A9\u0647 \u06CC\u0627 \u062F\u0631\u06AF\u0627\u0647 \u0645\u0634\u06A9\u0644 \u062F\u0627\u0634\u062A\u060C \u0641\u06CC\u0634 \u06A9\u0627\u0631\u062A\u200C\u0628\u0647\u200C\u06A9\u0627\u0631\u062A \u0628\u0627 \u0646\u0638\u0627\u0631\u062A \u0627\u067E\u0631\u0627\u062A\u0648\u0631 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647.

\u06F5. \u0627\u0646\u0635\u0631\u0627\u0641 \u0642\u0628\u0644 \u0627\u0632 \u0627\u0631\u0633\u0627\u0644
\u0627\u06AF\u0647 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u0648\u062C \u0628\u0633\u062A\u0647 \u0627\u0632 \u0627\u0646\u0628\u0627\u0631 \u0645\u0646\u0635\u0631\u0641 \u0628\u0634\u06CC\u062F\u060C \u06A9\u0644 \u0645\u0628\u0644\u063A \u062D\u062F\u0627\u06A9\u062B\u0631 \u06F2\u06F4 \u0633\u0627\u0639\u062A \u06A9\u0627\u0631\u06CC \u0628\u0639\u062F \u0628\u0647 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u0634\u0628\u0627\u06CC \u0645\u0628\u062F\u0623 \u0628\u0631\u0645\u06CC\u200C\u06AF\u0631\u062F\u0647.

\u06F6. \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0628\u0647 \u0631\u0627\u06CC\u0627\u0646\u0647 \u0646\u06CC\u0627\u0632 \u062F\u0627\u0631\u0647\u061F
\u0646\u0647. \u0627\u0646\u062F\u0631\u0648\u06CC\u062F\u060C \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u0648 \u0628\u0644\u0648\u062A\u0648\u062B \u062F\u0627\u062E\u0644\u0634\u0647. \u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0647\u0627\u06CC\u06CC \u0645\u062B\u0644 \u06CC\u0648\u062A\u06CC\u0648\u0628 \u0648 \u0641\u06CC\u0644\u06CC\u0645\u0648 \u0631\u0648 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0631\u0648\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u0627\u062C\u0631\u0627 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0635\u0641\u062D\u0647\u200C\u06CC \u06AF\u0648\u0634\u06CC \u0631\u0648 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0645\u06CC\u200C\u0627\u0646\u062F\u0627\u0632\u06CC\u062F.

\u06F7. \u062A\u0645\u0627\u0633 \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0648 \u0646\u0634\u0627\u0646\u06CC
\u0628\u0627 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 (\u0634\u0646\u0628\u0647 \u062A\u0627 \u0686\u0647\u0627\u0631\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F9\u060C \u067E\u0646\u062C\u200C\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F4) \u062A\u0645\u0627\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u062F\u060C \u0628\u0647 support@gordiyeh.ir \u0627\u06CC\u0645\u06CC\u0644 \u0628\u0632\u0646\u06CC\u062F \u06CC\u0627 \u0627\u0632 \u0628\u0631\u06AF\u0647\u200C\u06CC \xAB\u062A\u0645\u0627\u0633 \u0628\u0627 \u0645\u0627\xBB \u067E\u06CC\u0627\u0645 \u0628\u0641\u0631\u0633\u062A\u06CC\u062F.`
  },
  {
    id: "page_contact",
    slug: "contact",
    title: "\u062A\u0645\u0627\u0633 \u0628\u0627 \u0645\u0627",
    summary: "\u062A\u0644\u0641\u0646 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0\u060C \u0646\u0634\u0627\u0646\u06CC \u062F\u0641\u062A\u0631 \u062A\u0647\u0631\u0627\u0646 (\u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC)\u060C \u0627\u06CC\u0645\u06CC\u0644 \u0648 \u0641\u0631\u0645 \u062A\u0645\u0627\u0633 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0628\u0627 \u06AF\u064F\u0631\u062F\u06CC\u0647.",
    lastUpdated: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F9/\u06F1\u06F4",
    contentHtml: `\u0633\u0624\u0627\u0644 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u062F\u0627\u0631\u06CC\u062F\u060C \u0633\u0641\u0627\u0631\u0634\u062A\u0648\u0646 \u0631\u0648 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0628\u0639\u062F \u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u0645\u0634\u06A9\u0644\u06CC \u067E\u06CC\u0634 \u0627\u0648\u0645\u062F\u0647\u061F \u0627\u0632 \u0631\u0627\u0647\u200C\u0647\u0627\u06CC \u0632\u06CC\u0631 \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u0628\u0627 \u0645\u0627 \u062F\u0631 \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627\u0634\u06CC\u062F:

\u2022 \u062A\u0644\u0641\u0646 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC: \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 (\u0634\u0646\u0628\u0647 \u062A\u0627 \u0686\u0647\u0627\u0631\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F9\u060C \u067E\u0646\u062C\u200C\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F4)
\u2022 \u0646\u0634\u0627\u0646\u06CC \u062F\u0641\u062A\u0631: \u062A\u0647\u0631\u0627\u0646\u060C \u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC
\u2022 \u0627\u06CC\u0645\u06CC\u0644 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC: support@gordiyeh.ir
\u2022 \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u0627\u062C\u062A\u0645\u0627\u0639\u06CC (\u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645\u060C \u062A\u0644\u06AF\u0631\u0627\u0645 \u0648 \u0627\u06CC\u062A\u0627): \u0628\u0647\u200C\u0632\u0648\u062F\u06CC (Coming Soon)`
  },
  {
    id: "page_privacy",
    slug: "privacy",
    title: "\u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A",
    summary: "\u0633\u06CC\u0627\u0633\u062A \u062D\u0641\u0627\u0638\u062A \u0627\u0632 \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0634\u062E\u0635\u06CC \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0628\u0631 \u0645\u0628\u0646\u0627\u06CC \u0634\u0641\u0627\u0641\u06CC\u062A \u06A9\u0627\u0645\u0644\u060C \u062D\u062F\u0627\u0642\u0644\u200C\u0633\u0627\u0632\u06CC \u062F\u0627\u062F\u0647 \u0648 \u0627\u0644\u0632\u0627\u0645\u0627\u062A \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0627\u06CC\u0631\u0627\u0646.",
    lastUpdated: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F9/\u06F1\u06F4",
    contentHtml: `\u06F1. \u0627\u0635\u0648\u0644 \u06A9\u0644\u06CC \u0648 \u062C\u0645\u0639\u200C\u0622\u0648\u0631\u06CC \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0647\u0648\u06CC\u062A\u06CC
\u06AF\u064F\u0631\u062F\u06CC\u0647 \u0628\u0627 \u062A\u0623\u06A9\u06CC\u062F \u0628\u0631 \u0627\u062D\u062A\u0631\u0627\u0645\u06CC \u06A9\u0647 \u0628\u0631\u0627\u06CC \u062D\u0631\u06CC\u0645 \u0634\u062E\u0635\u06CC \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0642\u0627\u0626\u0644 \u0627\u0633\u062A\u060C \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F\u060C \u062B\u0628\u062A \u062F\u06CC\u062F\u06AF\u0627\u0647 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0627\u0645\u06A9\u0627\u0646\u0627\u062A \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u062A\u0646\u0647\u0627 \u0627\u0637\u0644\u0627\u0639\u0627\u062A\u06CC \u0631\u0627 \u062F\u0631\u06CC\u0627\u0641\u062A \u0645\u06CC\u200C\u06A9\u0646\u062F \u06A9\u0647 \u0628\u0631\u0627\u06CC \u067E\u0631\u062F\u0627\u0632\u0634 \u0627\u06CC\u0645\u0646\u060C \u0635\u062F\u0648\u0631 \u0641\u0627\u06A9\u062A\u0648\u0631 \u0631\u0633\u0645\u06CC \u0648 \u0627\u0631\u0633\u0627\u0644 \u0633\u0641\u0627\u0631\u0634 \u0636\u0631\u0648\u0631\u06CC \u0627\u0633\u062A. \u062F\u0631\u062C \u0646\u0627\u0645\u060C \u06A9\u062F \u0645\u0644\u06CC\u060C \u0646\u0634\u0627\u0646\u06CC \u062F\u0642\u06CC\u0642\u060C \u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633 \u0648 \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0645\u0637\u0627\u0628\u0642 \u0628\u0627 \u0627\u0644\u0632\u0627\u0645\u0627\u062A \u0642\u0627\u0646\u0648\u0646\u06CC \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0648 \u062C\u0644\u0648\u06AF\u06CC\u0631\u06CC \u0627\u0632 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u063A\u06CC\u0631\u0648\u0627\u0642\u0639\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A \u0648 \u062A\u0645\u0627\u0645 \u0645\u06A9\u0627\u062A\u0628\u0627\u062A \u0631\u0633\u0645\u06CC \u0648 \u0627\u0637\u0644\u0627\u0639\u200C\u0631\u0633\u0627\u0646\u06CC \u0648\u0636\u0639 \u0633\u0641\u0627\u0631\u0634 \u0635\u0631\u0641\u0627\u064B \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0647\u0645\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647 \u062A\u0644\u0641\u0646 \u0648 \u0627\u06CC\u0645\u06CC\u0644 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u067E\u0631\u0648\u0641\u0627\u06CC\u0644 \u0634\u0645\u0627 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.

\u06F2. \u0627\u0631\u0633\u0627\u0644 \u0633\u0641\u0627\u0631\u0634 \u0628\u0631\u0627\u06CC \u0634\u062E\u0635 \u062B\u0627\u0644\u062B
\u062F\u0631\u062C \u0622\u062F\u0631\u0633\u060C \u0627\u06CC\u0645\u06CC\u0644 \u0648 \u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633\u200C\u0647\u0627\u06CC \u0647\u0645\u0631\u0627\u0647 \u0648 \u062B\u0627\u0628\u062A \u062A\u0648\u0633\u0637 \u06A9\u0627\u0631\u0628\u0631 \u0628\u0647 \u0645\u0646\u0632\u0644\u0647\u200C\u06CC \u062A\u0623\u06CC\u06CC\u062F \u0635\u062D\u062A \u0622\u0646\u200C\u0647\u0627\u0633\u062A. \u0647\u0645\u0686\u0646\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u0646\u0627\u0645\u060C \u0646\u0634\u0627\u0646\u06CC \u0648 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u0634\u062E\u0635 \u062F\u06CC\u06AF\u0631\u06CC \u0631\u0627 \u0635\u0631\u0641\u0627\u064B \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u06AF\u06CC\u0631\u0646\u062F\u0647\u200C\u06CC \u0645\u0631\u0633\u0648\u0644\u0647 \u062B\u0628\u062A \u06A9\u0646\u0646\u062F \u0648 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0627\u0632 \u0622\u0646 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0646\u0647\u0627 \u0628\u0631\u0627\u06CC \u062A\u062D\u0648\u06CC\u0644 \u0647\u0645\u0627\u0646 \u0633\u0641\u0627\u0631\u0634 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u062E\u0648\u0627\u0647\u062F \u06A9\u0631\u062F.

\u06F3. \u0627\u0646\u0637\u0628\u0627\u0642 \u0628\u0627 \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0627\u06CC\u0631\u0627\u0646 (\u0645\u0635\u0648\u0628 \u06F1\u06F3\u06F8\u06F2)
\u062A\u0645\u0627\u0645\u06CC \u0641\u0631\u0627\u06CC\u0646\u062F\u0647\u0627\u06CC \u062C\u0645\u0639\u200C\u0622\u0648\u0631\u06CC\u060C \u067E\u0631\u062F\u0627\u0632\u0634 \u0648 \u0646\u06AF\u0647\u062F\u0627\u0631\u06CC \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u062E\u0631\u06CC\u062F\u0627\u0631\u0627\u0646 \u062F\u0631 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u062A\u0627\u0628\u0639 \u0645\u0648\u0627\u062F \u0642\u0627\u0646\u0648\u0646\u06CC \u062D\u0627\u06A9\u0645 \u0628\u0631 \u0641\u0636\u0627\u06CC \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u06A9\u0634\u0648\u0631 \u0627\u0633\u062A:
\u2022 \u0627\u0637\u0644\u0627\u0639\u200C\u0631\u0633\u0627\u0646\u06CC \u0648 \u0634\u0641\u0627\u0641\u06CC\u062A \u067E\u06CC\u0634 \u0627\u0632 \u0645\u0639\u0627\u0645\u0644\u0647 (\u0645\u0648\u0627\u062F \u06F3\u06F3 \u0648 \u06F3\u06F4): \u067E\u06CC\u0634 \u0627\u0632 \u0646\u0647\u0627\u06CC\u06CC \u0634\u062F\u0646 \u0633\u0641\u0627\u0631\u0634\u060C \u0645\u0634\u062E\u0635\u0627\u062A \u0647\u0648\u06CC\u062A\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 (\u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 | \u062A\u0647\u0631\u0627\u0646\u060C \u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC | support@gordiyeh.ir)\u060C \u0642\u06CC\u0645\u062A \u0646\u0647\u0627\u06CC\u06CC\u060C \u0647\u0632\u06CC\u0646\u0647\u200C\u06CC \u0627\u0631\u0633\u0627\u0644 \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u06A9\u0627\u0644\u0627 \u0628\u0647\u200C\u0637\u0648\u0631 \u0631\u0648\u0634\u0646 \u0627\u0639\u0644\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.
\u2022 \u0645\u062D\u0631\u0645\u0627\u0646\u06AF\u06CC \u062F\u0627\u062F\u0647\u200C\u0647\u0627 \u0648 \u0639\u062F\u0645 \u0648\u0627\u06AF\u0630\u0627\u0631\u06CC (\u0645\u0648\u0627\u062F \u06F5\u06F8 \u0648 \u06F5\u06F9): \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0647\u0648\u06CC\u062A\u06CC\u060C \u062A\u0645\u0627\u0633 \u0648 \u0633\u0648\u0627\u0628\u0642 \u0633\u0641\u0627\u0631\u0634 \u0634\u0645\u0627 \u0631\u0627 \u0628\u0647 \u0647\u06CC\u0686 \u0634\u062E\u0635 \u06CC\u0627 \u0634\u0631\u06A9\u062A \u062B\u0627\u0644\u062B\u06CC\u060C \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u06CC\u0627 \u067E\u0646\u0644\u200C\u0647\u0627\u06CC \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0627\u0646\u0628\u0648\u0647 \u0648\u0627\u06AF\u0630\u0627\u0631 \u0646\u0645\u06CC\u200C\u06A9\u0646\u062F\u061B \u0645\u06AF\u0631 \u062F\u0631 \u0645\u0648\u0627\u0631\u062F \u0645\u062D\u062F\u0648\u062F\u06CC \u06A9\u0647 \u0642\u0627\u0646\u0648\u0646 \u06CC\u0627 \u0645\u0631\u062C\u0639 \u0635\u0627\u0644\u062D \u0642\u0636\u0627\u06CC\u06CC \u0645\u0637\u0627\u0628\u0642 \u0645\u0642\u0631\u0631\u0627\u062A \u0645\u0642\u0631\u0631 \u06A9\u0631\u062F\u0647 \u0628\u0627\u0634\u062F.
\u2022 \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u0642\u0627\u0646\u0648\u0646\u06CC \u0648 \u0627\u0633\u062A\u0631\u062F\u0627\u062F (\u0645\u0648\u0627\u062F \u06F3\u06F7\u060C \u06F3\u06F8 \u0648 \u06F4\u06F2): \u062D\u0641\u0638 \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0633\u0641\u0627\u0631\u0634 \u0628\u0631\u0627\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u06F7 \u0631\u0648\u0632\u0647 \u0648 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u06AF\u0627\u0631\u0627\u0646\u062A\u06CC \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.

\u06F4. \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0641\u0646\u06CC\u060C \u0628\u062F\u0648\u0646 \u0631\u062F\u06CC\u0627\u0628\u06CC \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u0648 \u0646\u0634\u0633\u062A\u200C\u0647\u0627\u06CC \u0627\u0645\u0646
\u0645\u0627 \u0627\u0632 \u0627\u0633\u06A9\u0631\u06CC\u067E\u062A\u200C\u0647\u0627\u06CC \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u0634\u062E\u0635 \u062B\u0627\u0644\u062B \u0628\u0631\u0627\u06CC \u0631\u062F\u06CC\u0627\u0628\u06CC \u0631\u0641\u062A\u0627\u0631 \u0634\u0645\u0627 \u062F\u0631 \u0648\u0628\u200C\u0633\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u062F\u06CC\u06AF\u0631 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0646\u0645\u06CC\u200C\u06A9\u0646\u06CC\u0645. \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0641\u0646\u06CC \u062D\u062F\u0627\u0642\u0644\u06CC (\u0645\u0627\u0646\u0646\u062F \u06AF\u0632\u0627\u0631\u0634 \u062E\u0637\u0627 \u0648 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062A\u0645 \u0646\u0645\u0627\u06CC\u0634) \u062A\u0646\u0647\u0627 \u0628\u0631\u0627\u06CC \u067E\u0627\u06CC\u062F\u0627\u0631\u06CC \u0633\u0627\u06CC\u062A \u0648 \u0628\u0647\u0628\u0648\u062F \u062A\u062C\u0631\u0628\u0647\u200C\u06CC \u06A9\u0627\u0631\u0628\u0631\u06CC \u067E\u0631\u062F\u0627\u0632\u0634 \u0645\u06CC\u200C\u0634\u0648\u062F. \u062A\u0648\u06A9\u0646\u200C\u0647\u0627\u06CC \u0648\u0631\u0648\u062F \u062A\u0627\u0631\u06CC\u062E \u0627\u0646\u0642\u0636\u0627 \u062F\u0627\u0631\u0646\u062F \u0648 \u0628\u0627 \u062E\u0631\u0648\u062C \u0627\u0632 \u062D\u0633\u0627\u0628 \u0628\u0627\u0637\u0644 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F.

\u06F5. \u0627\u0645\u0646\u06CC\u062A \u067E\u0631\u062F\u0627\u062E\u062A \u0628\u0627\u0646\u06A9\u06CC \u0648 \u0639\u062F\u0645 \u0630\u062E\u06CC\u0631\u0647\u200C\u0633\u0627\u0632\u06CC \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u062A
\u062A\u0631\u0627\u06A9\u0646\u0634\u200C\u0647\u0627\u06CC \u0645\u0627\u0644\u06CC \u0628\u0647\u200C\u0635\u0648\u0631\u062A \u0645\u0633\u062A\u0642\u06CC\u0645 \u0627\u0632 \u0637\u0631\u06CC\u0642 \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0628\u0627\u0646\u06A9\u06CC \u062F\u0627\u0631\u0627\u06CC \u06AF\u0648\u0627\u0647\u06CC SSL/TLS \u062A\u062D\u062A \u0634\u0628\u06A9\u0647\u200C\u06CC \u0634\u0627\u067E\u0631\u06A9 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F. \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0647\u06CC\u0686\u200C\u06AF\u0627\u0647 \u0631\u0645\u0632 \u062F\u0648\u0645\u060C CVV2\u060C \u062A\u0627\u0631\u06CC\u062E \u0627\u0646\u0642\u0636\u0627 \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u06A9\u0627\u0645\u0644 \u06A9\u0627\u0631\u062A \u0628\u0627\u0646\u06A9\u06CC \u0634\u0645\u0627 \u0631\u0627 \u062F\u0631\u06CC\u0627\u0641\u062A \u06CC\u0627 \u0630\u062E\u06CC\u0631\u0647 \u0646\u0645\u06CC\u200C\u06A9\u0646\u062F.

\u06F6. \u062D\u0642\u0648\u0642 \u06A9\u0627\u0631\u0628\u0631: \u0627\u0635\u0644\u0627\u062D\u060C \u062F\u0633\u062A\u0631\u0633\u06CC \u0648 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062D\u0630\u0641 \u062D\u0633\u0627\u0628
\u062F\u0631 \u0647\u0631 \u0632\u0645\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0628\u0627 \u0645\u0631\u0627\u062C\u0639\u0647 \u0628\u0647 \u067E\u0646\u0644 \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0645\u0627\u0633 \u0648 \u062F\u0641\u062A\u0631\u0686\u0647\u200C\u06CC \u0622\u062F\u0631\u0633 \u062E\u0648\u062F \u0631\u0627 \u0648\u06CC\u0631\u0627\u06CC\u0634 \u06CC\u0627 \u062D\u0630\u0641 \u06A9\u0646\u06CC\u062F. \u0647\u0645\u0686\u0646\u06CC\u0646 \u0628\u0631\u0627\u06CC \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062D\u0630\u0641 \u062F\u0627\u0626\u0645\u06CC \u0633\u0648\u0627\u0628\u0642 \u0627\u0631\u062A\u0628\u0627\u0637\u06CC (\u062C\u0632 \u0645\u0648\u0627\u0631\u062F\u06CC \u06A9\u0647 \u0646\u06AF\u0647\u062F\u0627\u0631\u06CC \u0622\u0646\u200C\u0647\u0627 \u0627\u0632 \u0646\u0638\u0631 \u0642\u0648\u0627\u0646\u06CC\u0646 \u0645\u0627\u0644\u06CC\u0627\u062A\u06CC \u06CC\u0627 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0633\u0641\u0627\u0631\u0634 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A) \u06A9\u0627\u0641\u06CC \u0627\u0633\u062A \u0628\u0627 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 \u06CC\u0627 \u0627\u06CC\u0645\u06CC\u0644 support@gordiyeh.ir \u062F\u0631 \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627\u0634\u06CC\u062F.`
  },
  {
    id: "page_licenses",
    slug: "licenses",
    title: "\u0645\u062C\u0648\u0632\u0647\u0627 \u0648 \u0646\u0645\u0627\u062F\u0647\u0627\u06CC \u0627\u0639\u062A\u0645\u0627\u062F",
    summary: "\u0645\u062D\u0644 \u062F\u0631\u062C \u0648 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0631\u0633\u0645\u06CC \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9\u06CC (\u0627\u06CC\u0646\u0645\u0627\u062F)\u060C \u06AF\u0648\u0627\u0647\u06CC \u067E\u0631\u062F\u0627\u062E\u062A \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644\u060C \u0646\u0634\u0627\u0646 \u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC \u0648 \u0627\u0635\u0627\u0644\u062A \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0628\u0627\u0646\u06A9\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647.",
    lastUpdated: "\u06F1\u06F4\u06F0\u06F5/\u06F0\u06F8/\u06F2\u06F3",
    noindex: true,
    nofollow: true,
    contentHtml: `\u06F1. \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9\u06CC (\u0627\u06CC\u0646\u0645\u0627\u062F) \u0648 \u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC
\u06A9\u062F \u0648 \u0644\u06CC\u0646\u06A9 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0631\u0633\u0645\u06CC \u0627\u06CC\u0646\u0645\u0627\u062F \u0648 \u0646\u0634\u0627\u0646 \u0645\u0644\u06CC \u062B\u0628\u062A \u0631\u0633\u0627\u0646\u0647\u200C\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644 (\u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC) \u067E\u0633 \u0627\u0632 \u062B\u0628\u062A \u0648 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0647\u0627\u06CC\u06CC \u062F\u0631 \u06A9\u0627\u062F\u0631\u0647\u0627\u06CC \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u0647\u0645\u06CC\u0646 \u0635\u0641\u062D\u0647 \u0642\u0631\u0627\u0631 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0646\u062F \u062A\u0627 \u0628\u0627 \u06CC\u06A9 \u06A9\u0644\u06CC\u06A9 \u0642\u0627\u0628\u0644 \u0628\u0631\u0631\u0633\u06CC \u0628\u0627\u0634\u0646\u062F.

\u06F2. \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9 \u0648 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644
\u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0647\u0627\u06CC \u0622\u0646\u0644\u0627\u06CC\u0646 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0627\u0632 \u0637\u0631\u06CC\u0642 \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u062F\u0627\u0631\u0627\u06CC \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC TLS \u0648 \u062A\u062D\u062A \u0634\u0628\u06A9\u0647 \u0634\u0627\u067E\u0631\u06A9 \u0648 \u0634\u062A\u0627\u0628 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u062A \u0628\u0627\u0646\u06A9\u06CC \u062F\u0631 \u0633\u0631\u0648\u0631\u0647\u0627\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0630\u062E\u06CC\u0631\u0647 \u0646\u0645\u06CC\u200C\u06AF\u0631\u062F\u062F.`
  }
];
var INITIAL_CATEGORIES = [
  {
    id: "cat_digital",
    name: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    slug: "digital",
    description: "\u0641\u06CC\u0644\u0645 \u0631\u0648 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0628\u0628\u06CC\u0646\u06CC\u062F\u060C \u0633\u0641\u0631\u062A\u0648\u0646 \u0631\u0648 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0628\u0627 \u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u06A9\u0646\u06CC\u062F.",
    icon: "Laptop",
    bannerUrl: "https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=800&q=75&fm=webp",
    itemCount: 4,
    subcategories: ["\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0647\u0648\u0634\u0645\u0646\u062F", "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC", "\u0686\u0631\u0627\u063A \u0647\u0648\u0634\u0645\u0646\u062F \u0686\u0646\u062F\u06A9\u0627\u0631\u0647", "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645"],
    seoTitle: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644: \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u060C \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0648 \u06AF\u06CC\u0645\u200C\u067E\u062F | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644\u060C \u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0648 \u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644. \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0647\u0631 \u06A9\u062F\u0648\u0645 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u062E\u0648\u062F\u0634 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647.",
    introText: "\u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0641\u06CC\u0644\u0645 \u0631\u0648 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0628\u0628\u06CC\u0646\u06CC\u062F\u060C \u0633\u0641\u0631\u062A\u0648\u0646 \u0631\u0648 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0628\u0627 \u06AF\u0648\u0634\u06CC \u0648 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0628\u0627\u0632\u06CC \u06A9\u0646\u06CC\u062F\u061F \u0627\u06CC\u0646 \u062F\u0633\u062A\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC\u06CC \u062F\u0627\u0631\u0647 \u06A9\u0647 \u0647\u0631 \u06A9\u062F\u0648\u0645 \u06CC\u0647 \u06A9\u0627\u0631 \u0645\u0634\u062E\u0635 \u0631\u0648 \u0631\u0627\u062D\u062A\u200C\u062A\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u0632\u06CC\u0631 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0646\u0648\u0634\u062A\u06CC\u0645 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A\u060C \u067E\u0633 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u0627\u0632 \u0631\u0648\u06CC \u0638\u0627\u0647\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F.",
    selectionCriteria: [
      { title: "\u0627\u062A\u0635\u0627\u0644", question: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0627 \u06AF\u0648\u0634\u06CC \u06CC\u0627 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0634\u0645\u0627 \u0633\u0627\u0632\u06AF\u0627\u0631\u0647\u061F" },
      { title: "\u0645\u062D\u0644 \u0627\u0633\u062A\u0641\u0627\u062F\u0647", question: "\u062F\u0627\u062E\u0644 \u062E\u0648\u0646\u0647\u060C \u0628\u06CC\u0631\u0648\u0646 \u06CC\u0627 \u062A\u0648\u06CC \u0622\u0628\u061F" },
      { title: "\u0628\u0627\u062A\u0631\u06CC \u0648 \u0634\u0627\u0631\u0698", question: "\u0628\u0627 \u0686\u0647 \u067E\u0648\u0631\u062A\u06CC \u0634\u0627\u0631\u0698 \u0645\u06CC\u200C\u0634\u0647 \u0648 \u0628\u0627 \u06CC\u06A9 \u0634\u0627\u0631\u0698 \u0686\u0642\u062F\u0631 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647\u061F" }
    ]
  },
  {
    id: "cat_smart_home",
    name: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    slug: "smart-home",
    description: "\u0646\u0638\u0627\u0641\u062A\u060C \u0627\u0633\u0645\u0648\u062A\u06CC \u0648 \u0646\u0648\u0631 \u0634\u0628\u0627\u0646\u0647 \u0628\u0627 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u06A9\u0648\u0686\u06CC\u06A9.",
    icon: "Sparkles",
    bannerUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=800&q=75&fm=webp",
    itemCount: 3,
    subcategories: ["\u0634\u06CC\u06A9\u0631 \u0648 \u0628\u0644\u0646\u062F\u0631 \u0634\u0627\u0631\u0698\u06CC", "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F", "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC"],
    seoTitle: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F: \u0634\u06CC\u06A9\u0631\u060C \u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC\u060C \u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0628\u0631\u0627\u06CC \u06A9\u0627\u0631\u0647\u0627\u06CC \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u06CC \u062E\u0648\u0646\u0647. \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645 \u0628\u0647 \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0646\u0645\u06CC\u200C\u062E\u0648\u0631\u0647.",
    introText: "\u0646\u0638\u0627\u0641\u062A \u06A9\u0641\u060C \u0622\u0645\u0627\u062F\u0647 \u06A9\u0631\u062F\u0646 \u0627\u0633\u0645\u0648\u062A\u06CC \u06CC\u0627 \u0633\u0627\u062E\u062A\u0646 \u0641\u0636\u0627\u06CC \u0622\u0631\u0648\u0645 \u0628\u0631\u0627\u06CC \u062E\u0648\u0627\u0628\u060C \u06A9\u0627\u0631\u0647\u0627\u06CC\u06CC\u200C\u0627\u0646 \u06A9\u0647 \u0647\u0631 \u0631\u0648\u0632 \u062A\u06A9\u0631\u0627\u0631 \u0645\u06CC\u200C\u0634\u0646. \u0627\u06CC\u0646 \u062F\u0633\u062A\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u06A9\u0648\u0686\u06CC\u06A9\u06CC \u062F\u0627\u0631\u0647 \u06A9\u0647 \u0647\u0631 \u06A9\u062F\u0648\u0645 \u06CC\u06A9\u06CC \u0627\u0632 \u0627\u06CC\u0646 \u06A9\u0627\u0631\u0647\u0627 \u0631\u0648 \u0633\u0628\u06A9\u200C\u062A\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u062A\u0648\u0636\u06CC\u062D \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u06AF\u0647 \u0628\u0647 \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0645\u06CC\u200C\u0622\u062F \u0648 \u0628\u0647 \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0646\u0645\u06CC\u200C\u062E\u0648\u0631\u0647.",
    selectionCriteria: [
      { title: "\u0627\u0646\u062F\u0627\u0632\u0647 \u0648 \u062C\u0627\u06CC \u0646\u06AF\u0647\u200C\u062F\u0627\u0631\u06CC", question: "\u062A\u0648\u06CC \u062E\u0648\u0646\u0647\u200C\u06CC \u0634\u0645\u0627 \u062C\u0627 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647\u061F" },
      { title: "\u0645\u0646\u0628\u0639 \u0627\u0646\u0631\u0698\u06CC", question: "\u0628\u0631\u0642 \u0645\u0633\u062A\u0642\u06CC\u0645 \u06CC\u0627 \u0628\u0627\u062A\u0631\u06CC\u061F" },
      { title: "\u0634\u0633\u062A\u0646 \u0648 \u0646\u06AF\u0647\u200C\u062F\u0627\u0631\u06CC", question: "\u0686\u0647 \u0628\u062E\u0634\u200C\u0647\u0627\u06CC\u06CC \u0631\u0648 \u0628\u0627\u06CC\u062F \u0645\u0631\u062A\u0628 \u062A\u0645\u06CC\u0632 \u06A9\u0646\u06CC\u062F\u061F" }
    ]
  },
  {
    id: "cat_travel",
    name: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
    slug: "travel-camping",
    description: "\u0642\u0647\u0648\u0647\u200C\u06CC \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u0648 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u0645\u0627\u0634\u06CC\u0646.",
    icon: "Coffee",
    bannerUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=75&fm=webp",
    itemCount: 2,
    subcategories: ["\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647", "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u062E\u0648\u062F\u0631\u0648"],
    seoTitle: "\u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF: \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0648 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u062E\u0648\u062F\u0631\u0648 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u0648 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0631\u0627\u06CC \u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u060C \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0631\u0648\u0634\u0646 \u062F\u0631\u0628\u0627\u0631\u0647\u200C\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u0647\u0631 \u06A9\u062F\u0648\u0645 \u0627\u0632 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627.",
    introText: "\u062A\u0648\u06CC \u0633\u0641\u0631 \u0648 \u062C\u0627\u062F\u0647\u060C \u067E\u0631\u06CC\u0632 \u0648 \u062A\u062E\u062A \u0631\u0627\u062D\u062A \u0647\u0645\u06CC\u0634\u0647 \u062F\u0645 \u062F\u0633\u062A \u0646\u06CC\u0633\u062A. \u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC\u060C \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u0645\u0627\u0634\u06CC\u0646 \u0631\u0648 \u0628\u0647 \u062C\u0627\u06CC \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u062A\u0628\u062F\u06CC\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u0647\u0631 \u062F\u0648 \u0631\u0648 \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0645\u0639\u0631\u0641\u06CC \u06A9\u0631\u062F\u06CC\u0645.",
    selectionCriteria: [
      { title: "\u0645\u0646\u0628\u0639 \u0627\u0646\u0631\u0698\u06CC", question: "\u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u06CC\u0627 \u0628\u0627 \u0641\u0646\u062F\u06A9\u06CC \u062E\u0648\u062F\u0631\u0648\u061F" },
      { title: "\u062D\u062C\u0645 \u0648 \u0648\u0632\u0646", question: "\u062A\u0648\u06CC \u0633\u0627\u06A9 \u06CC\u0627 \u0635\u0646\u062F\u0648\u0642 \u0639\u0642\u0628 \u062C\u0627 \u0645\u06CC\u200C\u0634\u0647\u061F" },
      { title: "\u0632\u0645\u0627\u0646 \u0622\u0645\u0627\u062F\u0647\u200C\u0633\u0627\u0632\u06CC", question: "\u0627\u0632 \u0644\u062D\u0638\u0647\u200C\u06CC \u0628\u06CC\u0631\u0648\u0646 \u0622\u0648\u0631\u062F\u0646 \u062A\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0686\u0642\u062F\u0631 \u0637\u0648\u0644 \u0645\u06CC\u200C\u06A9\u0634\u0647\u061F" }
    ]
  },
  {
    id: "cat_beauty",
    name: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A",
    slug: "beauty-health",
    description: "\u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u0645\u0627\u0633\u0627\u0698 \u0639\u0636\u0644\u0647\u061B \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u060C \u0646\u0647 \u062F\u0631\u0645\u0627\u0646.",
    icon: "Heart",
    bannerUrl: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=75&fm=webp",
    itemCount: 2,
    subcategories: ["\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u062E\u0627\u0646\u06AF\u06CC", "\u0645\u0627\u0633\u0627\u0698\u0648\u0631\u0647\u0627\u06CC \u0639\u0636\u0644\u0627\u0646\u06CC"],
    seoTitle: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A: \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0648 \u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    seoDescription: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0631\u0627\u06CC \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634. \u0627\u0628\u0632\u0627\u0631 \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u0646\u060C \u0646\u0647 \u062F\u0631\u0645\u0627\u0646\u061B \u0645\u0648\u0627\u0631\u062F \u0627\u062D\u062A\u06CC\u0627\u0637 \u0631\u0648 \u0628\u062E\u0648\u0646\u06CC\u062F.",
    introText: "\u0627\u06CC\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627 \u0628\u0631\u0627\u06CC \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u0646\u060C \u0646\u0647 \u062F\u0631\u0645\u0627\u0646. \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0631\u0627\u06CC \u06A9\u0645 \u06A9\u0631\u062F\u0646 \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634 \u06CC\u0627 \u06A9\u0627\u0631 \u0637\u0648\u0644\u0627\u0646\u06CC. \u0627\u06AF\u0647 \u0628\u06CC\u0645\u0627\u0631\u06CC \u067E\u0648\u0633\u062A\u06CC \u06CC\u0627 \u0639\u0636\u0644\u0627\u0646\u06CC \u062F\u0627\u0631\u06CC\u062F\u060C \u0642\u0628\u0644 \u0627\u0632 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0628\u0627 \u067E\u0632\u0634\u06A9 \u0645\u0634\u0648\u0631\u062A \u06A9\u0646\u06CC\u062F.",
    selectionCriteria: [
      { title: "\u062A\u0646\u0638\u06CC\u0645 \u0634\u062F\u062A", question: "\u0645\u06CC\u200C\u062A\u0648\u0646\u06CC\u062F \u0642\u062F\u0631\u062A \u0631\u0648 \u062E\u0648\u062F\u062A\u0648\u0646 \u06A9\u0645 \u0648 \u0632\u06CC\u0627\u062F \u06A9\u0646\u06CC\u062F\u061F" },
      { title: "\u0633\u0631\u0647\u0627\u06CC \u0642\u0627\u0628\u0644 \u062A\u0639\u0648\u06CC\u0636", question: "\u062A\u0645\u06CC\u0632 \u06A9\u0631\u062F\u0646 \u0648 \u062A\u0639\u0648\u06CC\u0636\u0634\u0648\u0646 \u0686\u0642\u062F\u0631 \u0631\u0627\u062D\u062A\u0647\u061F" },
      { title: "\u062F\u0641\u062A\u0631\u0686\u0647\u200C\u06CC \u0627\u06CC\u0645\u0646\u06CC", question: "\u0645\u0648\u0627\u0631\u062F \u0645\u0646\u0639 \u0645\u0635\u0631\u0641 \u062A\u0648\u0634 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647\u061F" }
    ]
  }
];

// server/db.ts
var dbConfig = getDatabaseConfig();
var db = new import_node_sqlite2.DatabaseSync(dbConfig.dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT,
      title TEXT,
      category TEXT,
      brand TEXT,
      retailPrice INTEGER,
      stock INTEGER,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT,
      code TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      name TEXT,
      category TEXT,
      isEnabled INTEGER,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      status TEXT,
      priority TEXT,
      createdAt TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS decision_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT,
      eventTrigger TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      date TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      orderNumber TEXT UNIQUE,
      customerName TEXT,
      phone TEXT,
      phone_blind_index TEXT,
      totalAmount INTEGER,
      status TEXT,
      riskScore INTEGER,
      createdAt TEXT,
      created_at_iso TEXT,
      stock_released INTEGER NOT NULL DEFAULT 0,
      financial_settled INTEGER NOT NULL DEFAULT 0,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS customer_memory (
      id TEXT PRIMARY KEY,
      customer_id TEXT,
      blind_hash TEXT,
      data TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS blog_posts (
      id TEXT PRIMARY KEY,
      slug TEXT,
      title TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS static_pages (
      id TEXT PRIMARY KEY,
      slug TEXT,
      title TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      slug TEXT,
      name TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS integrations (
      id TEXT PRIMARY KEY,
      provider TEXT,
      config TEXT,
      updatedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS webhooks (
      id TEXT PRIMARY KEY,
      name TEXT,
      url TEXT,
      enabled INTEGER,
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS manual_tasks (
      id TEXT PRIMARY KEY,
      category TEXT,
      priority TEXT,
      status TEXT,
      createdAt TEXT,
      data TEXT
    );

    /* Phase 5: Transactional Outbox for Durable Background Jobs */
    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      schema_version INTEGER NOT NULL DEFAULT 1,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempt_count INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      next_retry_at TEXT NOT NULL,
      last_error TEXT,
      locked_at TEXT,
      locked_until TEXT,
      lease_token TEXT,
      created_at TEXT NOT NULL,
      delivered_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_queue ON outbox_events(status, next_retry_at);

    /* Phase 4: Idempotent Payment Transactions */
    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      provider TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IRT',
      status TEXT NOT NULL,
      provider_ref TEXT,
      error_message TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payment_tx_order ON payment_transactions(order_id, status, updated_at);
    CREATE INDEX IF NOT EXISTS idx_payment_tx_ref ON payment_transactions(provider_ref);

    /* Stock restock anomaly log (never fail silently on corrupted order JSON) */
    CREATE TABLE IF NOT EXISTS stock_recovery_errors (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    /* Customer Accounts (Phone-Keyed Username & Profile, Zero-Plaintext Encrypted at Rest) */
    CREATE TABLE IF NOT EXISTS customer_accounts (
      phone_blind_index TEXT PRIMARY KEY,
      phone_encrypted TEXT NOT NULL,
      preferred_name_encrypted TEXT NOT NULL DEFAULT '',
      full_name_encrypted TEXT NOT NULL DEFAULT '',
      email_encrypted TEXT NOT NULL DEFAULT '',
      national_id_encrypted TEXT NOT NULL DEFAULT '',
      addresses_encrypted TEXT NOT NULL DEFAULT '',
      account_type TEXT NOT NULL DEFAULT 'GUEST_1Y',
      is_verified INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    /* SMS OTP Verification Challenges (Hashed OTP Only, Zero-Plaintext) */
    CREATE TABLE IF NOT EXISTS otp_verifications (
      phone_blind_index TEXT PRIMARY KEY,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_sent_at TEXT NOT NULL
    );

    /* Persistent Support Chat Sessions (Zero-Plaintext Encrypted at Rest) */
    CREATE TABLE IF NOT EXISTS support_sessions (
      id TEXT PRIMARY KEY,
      phone_blind_index TEXT NOT NULL,
      phone_encrypted TEXT NOT NULL,
      customer_name TEXT,
      title TEXT NOT NULL,
      active_flow TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      data_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_sessions_phone ON support_sessions(phone_blind_index, updated_at);

    /* Scheduled Social Auto-Publishing Queue (Encrypted Payloads) */
    CREATE TABLE IF NOT EXISTS scheduled_social_posts (
      id TEXT PRIMARY KEY,
      channels_json TEXT NOT NULL,
      payload_encrypted TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SCHEDULED',
      scheduled_at TEXT NOT NULL,
      published_at TEXT,
      results_json TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scheduled_social_due ON scheduled_social_posts(status, scheduled_at);
  `);
  try {
    db.exec("ALTER TABLE outbox_events ADD COLUMN lease_token TEXT;");
  } catch {
  }
  const customerAlterStatements = [
    "ALTER TABLE customer_accounts ADD COLUMN email_encrypted TEXT NOT NULL DEFAULT '';",
    "ALTER TABLE customer_accounts ADD COLUMN national_id_encrypted TEXT NOT NULL DEFAULT '';",
    "ALTER TABLE customer_accounts ADD COLUMN addresses_encrypted TEXT NOT NULL DEFAULT '';",
    "ALTER TABLE customer_accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'GUEST_1Y';",
    "ALTER TABLE customer_accounts ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE customer_accounts ADD COLUMN verified_at TEXT;",
    "ALTER TABLE customer_accounts ADD COLUMN expires_at TEXT;"
  ];
  for (const sql of customerAlterStatements) {
    try {
      db.exec(sql);
    } catch {
    }
  }
  ensurePaymentSchema(db);
}
initSchema();
function seedDatabaseIfNeeded() {
  try {
    const legacyImageFixes = [
      ["https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=600&auto=format&fit=crop&q=80", "/assets/products/massage-gun.webp"],
      ["https://images.unsplash.com/photo-1512290900672-1f55b991b585?w=600&auto=format&fit=crop&q=80", "/assets/products/microderm.webp"],
      ["/assets/products/massage-gun.jpg", "/assets/products/massage-gun.webp"],
      ["/assets/products/microderm.jpg", "/assets/products/microderm.webp"],
      ["&auto=format&fit=crop&q=80", "&auto=format&fit=crop&q=75&fm=webp"],
      ["?auto=format&fit=crop&w=800&q=80", "?auto=format&fit=crop&w=800&q=75&fm=webp"]
    ];
    const updateProdData = db.prepare("UPDATE products SET data = ? WHERE id = ?");
    const rows = db.prepare("SELECT id, data FROM products").all();
    for (const row of rows) {
      let updated = row.data;
      for (const [oldUrl, newUrl] of legacyImageFixes) {
        if (updated.includes(oldUrl)) {
          updated = updated.split(oldUrl).join(newUrl);
        }
      }
      if (updated !== row.data) {
        updateProdData.run(updated, row.id);
      }
    }
  } catch (e) {
    console.warn("Product image migration skipped:", e);
  }
  const prodCheck = db.prepare("SELECT COUNT(*) as count FROM products").get();
  if (prodCheck && prodCheck.count > 0) {
    return;
  }
  console.log("Seeding initial store data into SQLite database...");
  const insertProd = db.prepare(`
    INSERT INTO products (id, sku, title, category, brand, retailPrice, stock, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      sku = excluded.sku,
      title = excluded.title,
      retailPrice = excluded.retailPrice,
      stock = excluded.stock,
      data = excluded.data
  `);
  for (const p of INITIAL_PRODUCTS) {
    const totalStock = p.supplierOffers?.reduce((s, o) => s + (o.stock || 0), 0) || 0;
    insertProd.run(
      p.id,
      p.sku,
      p.title,
      p.category,
      p.brand || p.brandFa || "",
      p.retailPrice,
      totalStock,
      JSON.stringify(p)
    );
  }
  const insertSup = db.prepare(`
    INSERT INTO suppliers (id, name, code, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data
  `);
  for (const s of INITIAL_SUPPLIERS) {
    insertSup.run(s.id, s.name, s.code, JSON.stringify(s));
  }
  const insertRule = db.prepare(`
    INSERT INTO rules (id, name, category, isEnabled, data)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data
  `);
  for (const r of INITIAL_RULES) {
    insertRule.run(r.id, r.name, r.category, r.isEnabled ? 1 : 0, JSON.stringify(r));
  }
  const setKV = (k, v) => {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(k, JSON.stringify(v));
  };
  setKV("automation_matrix", INITIAL_AUTOMATION_MATRIX);
  setKV("financial_summary", INITIAL_FINANCIAL_SUMMARY);
  setKV("site_config", INITIAL_SITE_CONFIG);
  const insertAppr = db.prepare(`
    INSERT INTO approvals (id, status, priority, createdAt, data)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data
  `);
  for (const a of INITIAL_APPROVALS) {
    insertAppr.run(a.id, a.status, a.priority, a.createdAt, JSON.stringify(a));
  }
  const insertLog = db.prepare(`
    INSERT INTO decision_logs (id, timestamp, eventTrigger, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data
  `);
  for (const log of INITIAL_DECISION_LOGS) {
    insertLog.run(log.id, log.timestamp, log.eventTrigger, JSON.stringify(log));
  }
  const insertEvent = db.prepare(`
    INSERT INTO calendar_events (id, date, data)
    VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data
  `);
  for (const ev of INITIAL_CALENDAR_EVENTS) {
    insertEvent.run(ev.id, ev.dateStr || "", JSON.stringify(ev));
  }
  const insertBlog = db.prepare(`
    INSERT INTO blog_posts (id, slug, title, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, data = excluded.data
  `);
  for (const b of INITIAL_BLOG_POSTS) {
    insertBlog.run(b.id, b.slug, b.title, JSON.stringify(b));
  }
  const insertPage = db.prepare(`
    INSERT INTO static_pages (id, slug, title, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, data = excluded.data
  `);
  for (const p of INITIAL_STATIC_PAGES) {
    insertPage.run(p.id, p.slug, p.title, JSON.stringify(p));
  }
  const insertCategory = db.prepare(`
    INSERT INTO categories (id, slug, name, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data
  `);
  for (const c of INITIAL_CATEGORIES) {
    insertCategory.run(c.id, c.slug, c.name, JSON.stringify(c));
  }
  const insertTask = db.prepare(`
    INSERT INTO manual_tasks (id, category, priority, status, createdAt, data)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);
  for (const t of INITIAL_MANUAL_TASKS) {
    insertTask.run(t.id, t.category, t.priority, t.status, t.createdAt, JSON.stringify(t));
  }
  console.log("SQLite database seeded successfully.");
}
seedDatabaseIfNeeded();
var InsufficientStockError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "InsufficientStockError";
  }
};
var CommerceDB = {
  getRawDb() {
    return db;
  },
  getBootstrap() {
    const prodRows = db.prepare("SELECT data FROM products").all();
    const products = prodRows.map((r) => JSON.parse(r.data));
    const supRows = db.prepare("SELECT data FROM suppliers").all();
    const suppliers = supRows.map((r) => JSON.parse(r.data));
    const ruleRows = db.prepare("SELECT data FROM rules").all();
    const rules = ruleRows.map((r) => JSON.parse(r.data));
    const getKV = (k) => {
      const row = db.prepare("SELECT value FROM kv_store WHERE key = ?").get(k);
      return row ? JSON.parse(row.value) : null;
    };
    const automationMatrix = getKV("automation_matrix") || INITIAL_AUTOMATION_MATRIX;
    const rawSummary = getKV("financial_summary") || {};
    const summary = {
      ...INITIAL_FINANCIAL_SUMMARY,
      grossSales: 0,
      collectedPayments: 0,
      refunds: 0,
      netRevenue: 0,
      supplierCost: 0,
      shippingCost: 0,
      paymentFee: 0,
      contributionProfit: 0,
      pendingOrdersCount: 0,
      paidOrdersCount: 0,
      refundedOrdersCount: 0,
      ...rawSummary
    };
    const siteConfig = getKV("site_config") || INITIAL_SITE_CONFIG;
    const apprRows = db.prepare("SELECT data FROM approvals ORDER BY createdAt DESC").all();
    const approvals = apprRows.map((r) => JSON.parse(r.data));
    const logRows = db.prepare("SELECT data FROM decision_logs ORDER BY timestamp DESC LIMIT 50").all();
    const decisionLogs = logRows.map((r) => JSON.parse(r.data));
    const evRows = db.prepare("SELECT data FROM calendar_events").all();
    const events = evRows.map((r) => JSON.parse(r.data));
    const blogRows = db.prepare("SELECT data FROM blog_posts").all();
    const blogPosts = blogRows.map((r) => JSON.parse(r.data));
    const pageRows = db.prepare("SELECT data FROM static_pages").all();
    const staticPages = pageRows.map((r) => JSON.parse(r.data));
    const catRows = db.prepare("SELECT data FROM categories").all();
    const categories = catRows.map((r) => JSON.parse(r.data));
    const orderRows = db.prepare("SELECT data FROM orders ORDER BY createdAt DESC LIMIT 100").all();
    const orders = orderRows.map((r) => {
      try {
        return CryptoVault.decryptJson(r.data);
      } catch {
        return null;
      }
    }).filter(Boolean);
    const integRows = db.prepare("SELECT id, provider, config, updatedAt FROM integrations").all();
    const integrations = integRows.map((r) => ({
      id: r.id,
      provider: r.provider,
      config: CryptoVault.decryptJson(r.config, {}),
      updatedAt: r.updatedAt
    }));
    const webhookRows = db.prepare("SELECT id, name, url, enabled, createdAt FROM webhooks").all();
    let manualTasks = [];
    try {
      const taskRows = db.prepare("SELECT data FROM manual_tasks ORDER BY createdAt DESC").all();
      manualTasks = taskRows.map((r) => JSON.parse(r.data));
    } catch {
      manualTasks = INITIAL_MANUAL_TASKS;
    }
    return {
      products,
      suppliers,
      rules,
      automationMatrix,
      approvals,
      decisionLogs,
      events,
      summary,
      financialSummary: summary,
      siteConfig,
      blogPosts,
      staticPages,
      categories,
      orders,
      integrations,
      webhooks: webhookRows,
      manualTasks
    };
  },
  // Manual Tasks
  getManualTasks() {
    try {
      const rows = db.prepare("SELECT data FROM manual_tasks ORDER BY createdAt DESC").all();
      return rows.map((r) => JSON.parse(r.data));
    } catch {
      return INITIAL_MANUAL_TASKS;
    }
  },
  saveManualTask(task) {
    const stmt = db.prepare(`
      INSERT INTO manual_tasks (id, category, priority, status, createdAt, data)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        category = excluded.category,
        priority = excluded.priority,
        status = excluded.status,
        data = excluded.data
    `);
    stmt.run(task.id, task.category, task.priority, task.status, task.createdAt, JSON.stringify(task));
  },
  updateManualTaskStatus(id, status, note) {
    const row = db.prepare("SELECT data FROM manual_tasks WHERE id = ?").get(id);
    if (row) {
      const task = JSON.parse(row.data);
      task.status = status;
      if (note) task.completionNote = note;
      if (status === "COMPLETED") {
        task.completedAt = "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646";
      }
      this.saveManualTask(task);
    }
  },
  // Products & Stock
  getProducts() {
    const rows = db.prepare("SELECT data FROM products").all();
    return rows.map((r) => JSON.parse(r.data));
  },
  getProductById(id) {
    const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
    return row ? JSON.parse(row.data) : null;
  },
  saveProduct(prod) {
    const totalStock = prod.supplierOffers?.reduce((s, o) => s + (o.stock || 0), 0) || 0;
    const stmt = db.prepare(`
      INSERT INTO products (id, sku, title, category, brand, retailPrice, stock, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        sku = excluded.sku,
        title = excluded.title,
        category = excluded.category,
        brand = excluded.brand,
        retailPrice = excluded.retailPrice,
        stock = excluded.stock,
        data = excluded.data
    `);
    stmt.run(
      prod.id,
      prod.sku,
      prod.title,
      prod.category,
      prod.brand || prod.brandFa || "",
      prod.retailPrice,
      totalStock,
      JSON.stringify(prod)
    );
  },
  saveProductsBatch(products) {
    if (!Array.isArray(products) || products.length === 0) return;
    const stmt = db.prepare(`
      INSERT INTO products (id, sku, title, category, brand, retailPrice, stock, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        sku = excluded.sku,
        title = excluded.title,
        category = excluded.category,
        brand = excluded.brand,
        retailPrice = excluded.retailPrice,
        stock = excluded.stock,
        data = excluded.data
    `);
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const prod of products) {
        const totalStock = prod.supplierOffers?.reduce((s, o) => s + (o.stock || 0), 0) || 0;
        stmt.run(
          prod.id,
          prod.sku,
          prod.title,
          prod.category,
          prod.brand || prod.brandFa || "",
          prod.retailPrice,
          totalStock,
          JSON.stringify(prod)
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
      }
      throw err;
    }
  },
  searchProducts(query) {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return this.getProducts().slice(0, 5);
    const rows = db.prepare(`
      SELECT data FROM products
      WHERE LOWER(title) LIKE ? OR LOWER(category) LIKE ? OR LOWER(brand) LIKE ? OR LOWER(sku) LIKE ?
      LIMIT 10
    `).all(`%${trimmed}%`, `%${trimmed}%`, `%${trimmed}%`, `%${trimmed}%`);
    return rows.map((r) => JSON.parse(r.data));
  },
  // Orders
  getOrders() {
    const rows = db.prepare("SELECT data FROM orders ORDER BY createdAt DESC").all();
    return rows.map((r) => {
      try {
        return CryptoVault.decryptJson(r.data);
      } catch {
        return null;
      }
    }).filter(Boolean);
  },
  lookupOrder(query, opts) {
    const clean = query.trim();
    if (!clean) return null;
    const phoneBlind = CryptoVault.blindIndex(clean);
    const row = db.prepare(`
      SELECT data FROM orders
      WHERE orderNumber = ? OR id = ? OR phone_blind_index = ?
      LIMIT 1
    `).get(clean, clean, phoneBlind);
    if (row) {
      try {
        return CryptoVault.decryptJson(row.data);
      } catch {
        return null;
      }
    }
    const allowSubstring = Boolean(opts?.allowSubstring);
    const cleanUpper = clean.toUpperCase();
    const allRows = db.prepare("SELECT data FROM orders ORDER BY createdAt DESC LIMIT 100").all();
    for (const r of allRows) {
      try {
        const o = CryptoVault.decryptJson(r.data);
        if (!o) continue;
        const exactMatch = String(o.orderNumber || "").toUpperCase() === cleanUpper || String(o.trackingCode || "").toUpperCase() === cleanUpper || String(o.id || "") === clean;
        if (exactMatch) return o;
        if (allowSubstring && (o.orderNumber?.includes(clean) || o.phone?.includes(clean) || o.customerName?.includes(clean) || o.trackingCode?.includes(clean))) {
          return o;
        }
      } catch {
      }
    }
    return null;
  },
  /**
   * ATOMIC TRANSACTIONAL ORDER CREATION (Phase 3 & Phase 5)
   * Guaranteed:
   * - Order insert
   * - Conditional inventory decrement (checks for race-condition overselling)
   * - Financial summary update in kv_store
   * - Approvals and decision logs
   * - Outbox event record insertion
   * ALL COMMIT ATOMICALLY TOGETHER.
   * On ANY failure, full ROLLBACK is executed.
   */
  createOrder(order) {
    const createdIso = order.createdAtIso || (/* @__PURE__ */ new Date()).toISOString();
    order.createdAtIso = createdIso;
    db.exec("BEGIN IMMEDIATE;");
    try {
      if (Array.isArray(order.items)) {
        for (const item of order.items) {
          const prodRow = db.prepare("SELECT stock, data FROM products WHERE id = ?").get(item.id || item.productId);
          if (!prodRow) {
            throw new Error(`Product '${item.id || item.title}' not found in catalog.`);
          }
          const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
          const prodObj = JSON.parse(prodRow.data);
          if (prodObj.status === "UNPUBLISHED" || prodObj.status === "KILL_LIST") {
            throw new InsufficientStockError(`\u06A9\u0627\u0644\u0627\u06CC \xAB${prodObj.title}\xBB \u062F\u0631 \u062D\u0627\u0644 \u062D\u0627\u0636\u0631 \u063A\u06CC\u0631\u0641\u0639\u0627\u0644 \u06CC\u0627 \u0646\u0627\u0645\u0648\u062C\u0648\u062F \u0627\u0633\u062A.`);
          }
          const targetOfferId = item.offerId || prodObj.selectedOfferId || prodObj.supplierOffers?.[0]?.id;
          const targetOffer = prodObj.supplierOffers?.find((off) => off.id === targetOfferId);
          if (!targetOffer || targetOffer.isActive === false || Number(targetOffer.stock || 0) < qty) {
            throw new InsufficientStockError(
              `\u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0645\u0646\u062A\u062E\u0628 \u0628\u0631\u0627\u06CC \u06A9\u0627\u0644\u0627\u06CC \xAB${item.title || prodObj.title}\xBB \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A (\u0645\u0648\u062C\u0648\u062F\u06CC \u0641\u0639\u0644\u06CC: ${Number(targetOffer?.stock || 0)}\u060C \u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u06CC: ${qty}).`
            );
          }
          item.offerId = targetOffer.id;
          prodObj.supplierOffers = prodObj.supplierOffers.map(
            (off) => off.id === targetOffer.id ? { ...off, stock: Math.max(0, Number(off.stock || 0) - qty) } : off
          );
          const newTotalStock = prodObj.supplierOffers.reduce(
            (sum, off) => sum + Math.max(0, Number(off.stock || 0)),
            0
          );
          if (prodRow.stock < qty) {
            throw new InsufficientStockError(
              `\u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \xAB${item.title || item.sku}\xBB \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A (\u0645\u0648\u062C\u0648\u062F\u06CC \u0641\u0639\u0644\u06CC: ${prodRow.stock}\u060C \u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u06CC: ${qty}).`
            );
          }
          const updateStmt = db.prepare(`
            UPDATE products
            SET stock = ?, data = ?
            WHERE id = ? AND stock >= ?
          `);
          const res = updateStmt.run(newTotalStock, JSON.stringify(prodObj), prodObj.id, qty);
          if (res.changes === 0) {
            throw new InsufficientStockError(`\u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627 \u0647\u0645\u200C\u0632\u0645\u0627\u0646 \u0647\u0646\u06AF\u0627\u0645 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634 \u062A\u063A\u06CC\u06CC\u0631 \u06A9\u0631\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F.`);
          }
        }
      }
      const encryptedData = CryptoVault.encryptJson(order);
      const encryptedName = CryptoVault.encryptString(order.customerName || "");
      const encryptedPhone = CryptoVault.encryptString(order.phone || "");
      const phoneBlindIndex = CryptoVault.blindIndex(order.phone || "");
      const insertOrderStmt = db.prepare(`
        INSERT INTO orders (
          id, orderNumber, customerName, phone, phone_blind_index, totalAmount, status, riskScore, createdAt, created_at_iso, stock_released, financial_settled, data
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
      `);
      insertOrderStmt.run(
        order.id,
        order.orderNumber,
        encryptedName,
        encryptedPhone,
        phoneBlindIndex,
        order.totalAmount,
        order.status,
        order.riskScore || 0,
        order.createdAt,
        createdIso,
        encryptedData
      );
      const sumRow = db.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get();
      const currentSummary = {
        ...INITIAL_FINANCIAL_SUMMARY,
        pendingOrdersCount: 0,
        ...sumRow ? JSON.parse(sumRow.value) : {}
      };
      currentSummary.pendingOrdersCount = Number(currentSummary.pendingOrdersCount || 0) + 1;
      db.prepare(`
        INSERT INTO kv_store (key, value)
        VALUES ('financial_summary', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(JSON.stringify(currentSummary));
      if (order.requireApproval || order.status === "HIGH_RISK_HOLD") {
        const expectedProfit = Number(order.contributionProfit || 0);
        const approvalItem = {
          id: `appr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          priority: "HIGH",
          productTitle: `\u0633\u0641\u0627\u0631\u0634 \u062C\u062F\u06CC\u062F \u0645\u0634\u062A\u0631\u06CC: ${order.orderNumber} (\u0645\u0628\u0644\u063A: ${order.totalAmount.toLocaleString()} \u062A\u0648\u0645\u0627\u0646)`,
          category: "ORDERS",
          actionType: "\u062A\u0623\u06CC\u06CC\u062F \u0633\u0641\u0627\u0631\u0634 \u0645\u0628\u0644\u063A \u0628\u0627\u0644\u0627 \u0648 \u0627\u0639\u062A\u0628\u0627\u0631\u0633\u0646\u062C\u06CC \u0627\u0631\u0633\u0627\u0644",
          reason: order.approvalReason || `\u0627\u0631\u0632\u0634 \u0633\u0641\u0627\u0631\u0634 (${order.totalAmount.toLocaleString()} \u062A\u0648\u0645\u0627\u0646) \u0628\u0627\u0644\u0627\u062A\u0631 \u0627\u0632 \u0633\u0642\u0641 \u0645\u062C\u0627\u0632 \u062E\u0648\u062F\u06A9\u0627\u0631 \u06F5M \u062A\u0648\u0645\u0627\u0646 \u0627\u0633\u062A.`,
          evidence: [
            `\u0645\u0628\u0644\u063A \u06A9\u0644: ${order.totalAmount.toLocaleString()} \u062A\u0648\u0645\u0627\u0646`,
            `\u062E\u0631\u06CC\u062F\u0627\u0631: ${order.customerName} (${order.city || "\u062A\u0647\u0631\u0627\u0646"})`,
            `\u062A\u0639\u062F\u0627\u062F \u0627\u0642\u0644\u0627\u0645: ${order.items?.length || 1} \u0639\u062F\u062F`
          ],
          expectedImpact: `\u062F\u0631 \u0635\u0648\u0631\u062A \u062A\u0623\u06CC\u06CC\u062F: \u0627\u0631\u0633\u0627\u0644 \u0641\u0648\u0631\u06CC \u0648 \u0633\u0648\u062F \u062E\u0627\u0644\u0635 +${expectedProfit.toLocaleString()} \u062A\u0648\u0645\u0627\u0646`,
          riskScore: order.riskScore || 72,
          currentValue: "\u0648\u0636\u0639\u06CC\u062A: \u062F\u0631 \u0635\u0641 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631 (Hold)",
          proposedValue: "\u0627\u0642\u062F\u0627\u0645: \u062A\u0627\u06CC\u06CC\u062F \u0646\u0647\u0627\u06CC\u06CC \u0648 \u0635\u062F\u0648\u0631 \u062D\u0648\u0627\u0644\u0647 \u0627\u0646\u0628\u0627\u0631 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647",
          status: "PENDING",
          createdAt: "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646",
          ruleRefId: "rule_high_val_order"
        };
        db.prepare(`
          INSERT INTO approvals (id, status, priority, createdAt, data)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data
        `).run(approvalItem.id, approvalItem.status, approvalItem.priority, approvalItem.createdAt, JSON.stringify(approvalItem));
        db.prepare(`
          INSERT INTO decision_logs (id, timestamp, eventTrigger, data)
          VALUES (?, ?, ?, ?)
        `).run(
          `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646",
          `\u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634 \u0645\u0628\u0644\u063A \u0628\u0627\u0644\u0627: ${order.orderNumber}`,
          JSON.stringify({
            id: `log_${Date.now()}`,
            timestamp: "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646",
            eventTrigger: `\u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634 \u0645\u0628\u0644\u063A \u0628\u0627\u0644\u0627: ${order.orderNumber}`,
            decisionTaken: "\u062A\u0648\u0642\u0641 \u062F\u0631 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631 \u0637\u0628\u0642 Rule Engine",
            reason: "\u0633\u0641\u0627\u0631\u0634\u0627\u062A \u0628\u0627\u0644\u0627\u062A\u0631 \u0627\u0632 \u06F5 \u0645\u06CC\u0644\u06CC\u0648\u0646 \u062A\u0648\u0645\u0627\u0646 \u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u062A\u0627\u06CC\u06CC\u062F \u062F\u0633\u062A\u06CC \u0646\u0627\u0638\u0631 \u0647\u0633\u062A\u0646\u062F.",
            status: "APPROVED_BY_OPERATOR"
          })
        );
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const insertOutboxStmt = db.prepare(`
        INSERT INTO outbox_events (
          id, topic, schema_version, payload, status, next_retry_at, created_at
        ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
      `);
      insertOutboxStmt.run(
        `evt_ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        "order:created",
        1,
        JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          totalAmount: order.totalAmount,
          phoneEnc: order.phone ? CryptoVault.encryptString(String(order.phone)) : "",
          status: order.status,
          requireApproval: order.requireApproval,
          createdAt: order.createdAt
        }),
        nowIso,
        nowIso
      );
      if (order.requireApproval || order.status === "HIGH_RISK_HOLD") {
        insertOutboxStmt.run(
          `evt_risk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          "order:high_risk",
          1,
          JSON.stringify({
            orderId: order.id,
            orderNumber: order.orderNumber,
            totalAmount: order.totalAmount,
            riskScore: order.riskScore,
            reason: order.approvalReason
          }),
          nowIso,
          nowIso
        );
      }
      db.exec("COMMIT;");
      return order;
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },
  updateOrderStatus(id, status) {
    db.exec("BEGIN IMMEDIATE;");
    try {
      const row = db.prepare("SELECT id, data FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1").get(id, id);
      if (!row) {
        db.exec("ROLLBACK;");
        return false;
      }
      let nextEncrypted = row.data;
      if (row.data) {
        const decrypted = CryptoVault.decryptJson(row.data, null);
        if (decrypted && typeof decrypted === "object") {
          decrypted.status = status;
          nextEncrypted = CryptoVault.encryptJson(decrypted);
        }
      }
      db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(status, nextEncrypted, row.id);
      db.exec("COMMIT;");
      return true;
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },
  expireUnpaidOrders(ttlMinutes = 30) {
    const cutoffIso = new Date(Date.now() - ttlMinutes * 60 * 1e3).toISOString();
    const expiredRows = db.prepare(`
        SELECT id, status, stock_released, data
        FROM orders
        WHERE status = 'PENDING_PAYMENT'
          AND created_at_iso IS NOT NULL
          AND created_at_iso <= ?
      `).all(cutoffIso);
    if (expiredRows.length === 0) {
      return { cancelledCount: 0 };
    }
    let cancelledCount = 0;
    db.exec("BEGIN IMMEDIATE;");
    try {
      for (const row of expiredRows) {
        if (paymentStateMachine.cancelExpiredOrderInTx(db, row, "Unpaid order TTL expired")) {
          cancelledCount += 1;
        }
      }
      db.exec("COMMIT;");
      if (cancelledCount > 0) {
        console.log(`[OrderExpiry] Released stock & cancelled ${cancelledCount} expired unpaid order(s).`);
      }
      return { cancelledCount };
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },
  deleteOrderById(id) {
    db.exec("BEGIN IMMEDIATE;");
    try {
      const row = db.prepare("SELECT id, status, stock_released, financial_settled, data, totalAmount FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1").get(id, id);
      if (!row) {
        db.exec("ROLLBACK;");
        return false;
      }
      if ((row.status === "PENDING_PAYMENT" || row.status === "HIGH_RISK_HOLD") && Number(row.stock_released || 0) === 0) {
        paymentStateMachine.restockOrderItems(db, row.id, row.data);
        const sumRow = db.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get();
        if (sumRow) {
          const current = { ...INITIAL_FINANCIAL_SUMMARY, ...JSON.parse(sumRow.value) };
          current.pendingOrdersCount = Math.max(0, Number(current.pendingOrdersCount || 0) - 1);
          db.prepare("UPDATE kv_store SET value = ? WHERE key = 'financial_summary'").run(JSON.stringify(current));
        }
      }
      db.prepare("DELETE FROM payment_transactions WHERE order_id = ?").run(row.id);
      const res = db.prepare("DELETE FROM orders WHERE id = ?").run(row.id);
      db.exec("COMMIT;");
      return Number(res.changes) > 0;
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },
  // Rules & Matrix
  saveRules(rules) {
    const stmt = db.prepare(`
      INSERT INTO rules (id, name, category, isEnabled, data)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        isEnabled = excluded.isEnabled,
        data = excluded.data
    `);
    for (const r of rules) {
      stmt.run(r.id, r.name, r.category, r.isEnabled ? 1 : 0, JSON.stringify(r));
    }
  },
  updateRule(id, patch) {
    const row = db.prepare("SELECT data FROM rules WHERE id = ?").get(id);
    if (!row) return null;
    const rule2 = { ...JSON.parse(row.data), ...patch };
    db.prepare(`
      UPDATE rules SET name = ?, category = ?, isEnabled = ?, data = ? WHERE id = ?
    `).run(rule2.name, rule2.category, rule2.isEnabled ? 1 : 0, JSON.stringify(rule2), id);
    return rule2;
  },
  saveAutomationMatrix(matrix) {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('automation_matrix', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(matrix));
  },
  updateApprovalStatus(id, status, outcomeReason) {
    const row = db.prepare("SELECT data FROM approvals WHERE id = ?").get(id);
    if (row) {
      const item = JSON.parse(row.data);
      item.status = status;
      db.prepare(`UPDATE approvals SET status = ?, data = ? WHERE id = ?`).run(status, JSON.stringify(item), id);
      db.prepare(`
        INSERT INTO decision_logs (id, timestamp, eventTrigger, data)
        VALUES (?, ?, ?, ?)
      `).run(
        `log_${Date.now()}`,
        "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646",
        `\u062A\u0639\u06CC\u06CC\u0646 \u062A\u06A9\u0644\u06CC\u0641 \u0646\u0627\u0638\u0631 \u0628\u0631 \u0622\u06CC\u062A\u0645: ${item.actionType}`,
        JSON.stringify({
          id: `log_${Date.now()}`,
          timestamp: "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646",
          eventTrigger: `\u062A\u0639\u06CC\u06CC\u0646 \u062A\u06A9\u0644\u06CC\u0641 \u0646\u0627\u0638\u0631 \u0628\u0631 \u0622\u06CC\u062A\u0645: ${item.actionType}`,
          decisionTaken: status === "APPROVED" ? "\u062A\u0623\u06CC\u06CC\u062F \u0627\u0642\u062F\u0627\u0645 \u062A\u0648\u0633\u0637 \u0646\u0627\u0638\u0631 (Approved)" : "\u0631\u062F \u0627\u0642\u062F\u0627\u0645 \u062A\u0648\u0633\u0637 \u0646\u0627\u0638\u0631 (Rejected)",
          reason: outcomeReason || item.reason,
          status: status === "APPROVED" ? "APPROVED_BY_OPERATOR" : "REJECTED_BY_OPERATOR"
        })
      );
    }
  },
  // Site Config & CMS
  getSiteConfig() {
    const row = db.prepare("SELECT value FROM kv_store WHERE key = 'site_config'").get();
    return row ? JSON.parse(row.value) : INITIAL_SITE_CONFIG;
  },
  saveSiteConfig(config) {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('site_config', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(config));
  },
  saveBlogPost(post) {
    db.prepare(`
      INSERT INTO blog_posts (id, slug, title, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, data = excluded.data
    `).run(post.id, post.slug, post.title, JSON.stringify(post));
  },
  deleteBlogPost(id) {
    db.prepare("DELETE FROM blog_posts WHERE id = ?").run(id);
  },
  saveStaticPage(page) {
    db.prepare(`
      INSERT INTO static_pages (id, slug, title, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, data = excluded.data
    `).run(page.id, page.slug, page.title, JSON.stringify(page));
  },
  saveCategory(cat) {
    db.prepare(`
      INSERT INTO categories (id, slug, name, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, name = excluded.name, data = excluded.data
    `).run(cat.id, cat.slug, cat.name, JSON.stringify(cat));
  },
  // Customer Memory & Privacy Hub (Zero-Plaintext at Rest)
  getCustomerMemory(customerId) {
    const blind = CryptoVault.blindIndex(customerId);
    const row = db.prepare(`
      SELECT data FROM customer_memory
      WHERE blind_hash = ? OR id = ?
      LIMIT 1
    `).get(blind, customerId);
    if (!row) return null;
    return CryptoVault.decryptJson(row.data, null);
  },
  saveCustomerMemory(customerId, memory) {
    const blind = CryptoVault.blindIndex(customerId);
    const encryptedData = CryptoVault.encryptJson(memory);
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      INSERT INTO customer_memory (id, customer_id, blind_hash, data, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `).run(customerId, CryptoVault.encryptString(customerId), blind, encryptedData, updatedAt);
    return memory;
  },
  resetCustomerMemory(customerId) {
    const blind = CryptoVault.blindIndex(customerId);
    db.prepare(`
      DELETE FROM customer_memory WHERE blind_hash = ? OR id = ?
    `).run(blind, customerId);
    return { success: true, customerId };
  },
  // Webhooks
  getWebhooks() {
    return db.prepare("SELECT * FROM webhooks").all();
  },
  addWebhook(name, url) {
    const id = `wh_${Date.now()}`;
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      INSERT INTO webhooks (id, name, url, enabled, createdAt)
      VALUES (?, ?, ?, 1, ?)
    `).run(id, name, url, createdAt);
    return { id, name, url, enabled: 1, createdAt };
  },
  deleteWebhook(id) {
    db.prepare("DELETE FROM webhooks WHERE id = ?").run(id);
  },
  // Integrations
  getIntegration(provider) {
    const row = db.prepare("SELECT * FROM integrations WHERE provider = ?").get(provider);
    if (row) {
      return {
        id: row.id,
        provider: row.provider,
        config: CryptoVault.decryptJson(row.config, {}),
        updatedAt: row.updatedAt
      };
    }
    return null;
  },
  saveIntegration(provider, config) {
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const encryptedConfig = CryptoVault.encryptJson(config);
    db.prepare(`
      INSERT INTO integrations (id, provider, config, updatedAt)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET config = excluded.config, updatedAt = excluded.updatedAt
    `).run(provider, provider, encryptedConfig, updatedAt);
    return { provider, config, updatedAt };
  },
  // Generic KV Store helpers for structured integration configs
  getKvJson(key, fallback) {
    const row = db.prepare("SELECT value FROM kv_store WHERE key = ? LIMIT 1").get(key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value);
    } catch {
      return fallback;
    }
  },
  setKvJson(key, value) {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, JSON.stringify(value));
    return value;
  },
  // Scheduled Social Posts Queue (Encrypted Payload at Rest)
  createScheduledSocialPost(input) {
    const id = `soc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const encrypted = CryptoVault.encryptJson(input.payload);
    db.prepare(`
      INSERT INTO scheduled_social_posts (
        id, channels_json, payload_encrypted, status, scheduled_at, created_at
      ) VALUES (?, ?, ?, 'SCHEDULED', ?, ?)
    `).run(id, JSON.stringify(input.channels), encrypted, input.scheduledAt, nowIso);
    return {
      id,
      channels: input.channels,
      payload: input.payload,
      status: "SCHEDULED",
      scheduledAt: input.scheduledAt,
      publishedAt: null,
      results: null,
      lastError: null,
      createdAt: nowIso
    };
  },
  listScheduledSocialPosts(limit = 50) {
    const rows = db.prepare(`
      SELECT id, channels_json, payload_encrypted, status, scheduled_at, published_at, results_json, last_error, created_at
      FROM scheduled_social_posts
      ORDER BY created_at DESC
      LIMIT ?
    `).all(limit);
    return rows.map((row) => ({
      id: row.id,
      channels: (() => {
        try {
          return JSON.parse(row.channels_json);
        } catch {
          return [];
        }
      })(),
      payload: CryptoVault.decryptJson(row.payload_encrypted, {}),
      status: row.status,
      scheduledAt: row.scheduled_at,
      publishedAt: row.published_at || null,
      results: (() => {
        try {
          return row.results_json ? JSON.parse(row.results_json) : null;
        } catch {
          return null;
        }
      })(),
      lastError: row.last_error || null,
      createdAt: row.created_at
    }));
  },
  claimDueScheduledSocialPosts(nowIso, limit = 5) {
    const candidates = db.prepare(`
      SELECT id, channels_json, payload_encrypted, scheduled_at
      FROM scheduled_social_posts
      WHERE status = 'SCHEDULED' AND scheduled_at <= ?
      ORDER BY scheduled_at ASC
      LIMIT ?
    `).all(nowIso, limit);
    const claimed = [];
    for (const row of candidates) {
      const res = db.prepare(`
        UPDATE scheduled_social_posts
        SET status = 'PROCESSING'
        WHERE id = ? AND status = 'SCHEDULED'
      `).run(row.id);
      if (Number(res.changes) > 0) {
        claimed.push({
          id: row.id,
          channels: (() => {
            try {
              return JSON.parse(row.channels_json);
            } catch {
              return [];
            }
          })(),
          payload: CryptoVault.decryptJson(row.payload_encrypted, {}),
          scheduledAt: row.scheduled_at
        });
      }
    }
    return claimed;
  },
  completeScheduledSocialPost(id, status, results, lastError) {
    const nowIso = status === "PUBLISHED" ? (/* @__PURE__ */ new Date()).toISOString() : null;
    db.prepare(`
      UPDATE scheduled_social_posts
      SET status = ?,
          published_at = COALESCE(?, published_at),
          results_json = ?,
          last_error = ?
      WHERE id = ?
    `).run(status, nowIso, JSON.stringify(results ?? null), lastError || null, id);
  },
  deleteScheduledSocialPost(id) {
    const res = db.prepare(`
      DELETE FROM scheduled_social_posts WHERE id = ? AND status != 'PROCESSING'
    `).run(id);
    return Number(res.changes) > 0;
  },
  // Support Chat Sessions (Zero-Plaintext Encrypted per Phone)
  getSupportSessionsByPhone(phone) {
    const blind = CryptoVault.blindIndex(phone.trim());
    const rows = db.prepare(`
      SELECT data_encrypted, updated_at FROM support_sessions
      WHERE phone_blind_index = ?
      ORDER BY updated_at DESC
      LIMIT 50
    `).all(blind);
    return rows.map((row) => {
      try {
        return CryptoVault.decryptJson(row.data_encrypted, null);
      } catch {
        return null;
      }
    }).filter(Boolean);
  },
  getSupportSessionById(id) {
    const row = db.prepare(`
      SELECT data_encrypted FROM support_sessions WHERE id = ? LIMIT 1
    `).get(id);
    if (!row) return null;
    return CryptoVault.decryptJson(row.data_encrypted, null);
  },
  saveSupportSession(session) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const normalizedPhone = String(session.phone || "").trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const phoneEncrypted = CryptoVault.encryptString(normalizedPhone);
    const createdAt = session.createdAt || nowIso;
    const updatedAt = session.updatedAt || nowIso;
    const payload = {
      ...session,
      phone: normalizedPhone,
      createdAt,
      updatedAt
    };
    const encryptedData = CryptoVault.encryptJson(payload);
    db.prepare(`
      INSERT INTO support_sessions (
        id, phone_blind_index, phone_encrypted, customer_name, title, active_flow, status, data_encrypted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        phone_blind_index = excluded.phone_blind_index,
        phone_encrypted = excluded.phone_encrypted,
        customer_name = excluded.customer_name,
        title = excluded.title,
        active_flow = excluded.active_flow,
        status = excluded.status,
        data_encrypted = excluded.data_encrypted,
        updated_at = excluded.updated_at
    `).run(
      payload.id,
      blind,
      phoneEncrypted,
      payload.customerName || "",
      payload.title || "\u06AF\u0641\u062A\u06AF\u0648\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC",
      payload.flowState?.flow || null,
      payload.status || "ACTIVE",
      encryptedData,
      createdAt,
      updatedAt
    );
    return payload;
  },
  deleteSupportSessionsByPhone(phone) {
    const blind = CryptoVault.blindIndex(phone.trim());
    const result = db.prepare(`
      DELETE FROM support_sessions WHERE phone_blind_index = ?
    `).run(blind);
    return Number(result?.changes || 0);
  },
  // Admin Configurable Storefront / Profile Field Toggles
  getStoreFeatureSettings() {
    const defaults = {
      enableNationalId: true,
      requireNationalId: true,
      enableEmail: true,
      enablePostalCode: true,
      requirePostalCode: true
    };
    const row = db.prepare("SELECT value FROM kv_store WHERE key = 'store_feature_settings'").get();
    if (!row) return defaults;
    try {
      const parsed = JSON.parse(row.value);
      const isV2 = parsed && parsed.schemaVersion === 2;
      return {
        enableNationalId: typeof parsed.enableNationalId === "boolean" ? parsed.enableNationalId : defaults.enableNationalId,
        requireNationalId: isV2 && typeof parsed.requireNationalId === "boolean" ? parsed.requireNationalId : defaults.requireNationalId,
        enableEmail: typeof parsed.enableEmail === "boolean" ? parsed.enableEmail : defaults.enableEmail,
        enablePostalCode: typeof parsed.enablePostalCode === "boolean" ? parsed.enablePostalCode : defaults.enablePostalCode,
        requirePostalCode: typeof parsed.requirePostalCode === "boolean" ? parsed.requirePostalCode : defaults.requirePostalCode
      };
    } catch {
      return defaults;
    }
  },
  saveStoreFeatureSettings(patch) {
    const next = {
      ...this.getStoreFeatureSettings(),
      schemaVersion: 2,
      ...typeof patch.enableNationalId === "boolean" ? { enableNationalId: patch.enableNationalId } : {},
      ...typeof patch.requireNationalId === "boolean" ? { requireNationalId: patch.requireNationalId } : {},
      ...typeof patch.enableEmail === "boolean" ? { enableEmail: patch.enableEmail } : {},
      ...typeof patch.enablePostalCode === "boolean" ? { enablePostalCode: patch.enablePostalCode } : {},
      ...typeof patch.requirePostalCode === "boolean" ? { requirePostalCode: patch.requirePostalCode } : {}
    };
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('store_feature_settings', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(next));
    const { schemaVersion: _v, ...publicSettings } = next;
    return publicSettings;
  },
  // Customer Accounts (Phone-Keyed Username & Encrypted Profile, Zero-Plaintext at Rest)
  getCustomerAccountByPhone(phone) {
    const normalizedPhone = phone.trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const row = db.prepare(`
      SELECT phone_encrypted, preferred_name_encrypted, full_name_encrypted,
             email_encrypted, national_id_encrypted, addresses_encrypted,
             account_type, is_verified, verified_at, expires_at,
             created_at, updated_at
      FROM customer_accounts
      WHERE phone_blind_index = ?
      LIMIT 1
    `).get(blind);
    if (!row) return null;
    if (!row.is_verified && row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare("DELETE FROM customer_accounts WHERE phone_blind_index = ?").run(blind);
      return null;
    }
    const decryptedAddresses = row.addresses_encrypted ? CryptoVault.decryptJson(row.addresses_encrypted, []) : [];
    const accountPhone = CryptoVault.decryptString(row.phone_encrypted) || normalizedPhone;
    return {
      username: accountPhone,
      phone: accountPhone,
      preferredName: row.preferred_name_encrypted ? CryptoVault.decryptString(row.preferred_name_encrypted) : "",
      fullName: row.full_name_encrypted ? CryptoVault.decryptString(row.full_name_encrypted) : "",
      email: row.email_encrypted ? CryptoVault.decryptString(row.email_encrypted) : "",
      nationalId: row.national_id_encrypted ? CryptoVault.decryptString(row.national_id_encrypted) : "",
      addresses: Array.isArray(decryptedAddresses) ? decryptedAddresses : [],
      accountType: row.is_verified ? "VERIFIED" : "GUEST_1Y",
      isVerified: Boolean(row.is_verified),
      verifiedAt: row.verified_at || void 0,
      expiresAt: row.is_verified ? void 0 : row.expires_at || void 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  },
  identifyOrCreateCustomerAccount(phone) {
    const normalizedPhone = phone.trim();
    const existing = this.getCustomerAccountByPhone(normalizedPhone);
    if (existing) {
      return { isNew: false, account: existing };
    }
    let orderName = "";
    try {
      const priorOrder = this.lookupOrder(normalizedPhone);
      if (priorOrder?.customerName) {
        orderName = String(priorOrder.customerName).trim().slice(0, 80);
      }
    } catch {
    }
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const oneYearLaterIso = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1e3).toISOString();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const phoneEnc = CryptoVault.encryptString(normalizedPhone);
    const fullNameEnc = orderName ? CryptoVault.encryptString(orderName) : "";
    db.prepare(`
      INSERT INTO customer_accounts (
        phone_blind_index, phone_encrypted, preferred_name_encrypted, full_name_encrypted,
        email_encrypted, national_id_encrypted, addresses_encrypted,
        account_type, is_verified, verified_at, expires_at, created_at, updated_at
      ) VALUES (?, ?, '', ?, '', '', '', 'GUEST_1Y', 0, NULL, ?, ?, ?)
      ON CONFLICT(phone_blind_index) DO NOTHING
    `).run(blind, phoneEnc, fullNameEnc, oneYearLaterIso, nowIso, nowIso);
    return {
      isNew: true,
      account: {
        username: normalizedPhone,
        phone: normalizedPhone,
        preferredName: "",
        fullName: orderName,
        email: "",
        nationalId: "",
        addresses: [],
        accountType: "GUEST_1Y",
        isVerified: false,
        expiresAt: oneYearLaterIso,
        createdAt: nowIso,
        updatedAt: nowIso
      }
    };
  },
  updateCustomerAccountProfile(phone, updates) {
    const normalizedPhone = phone.trim();
    const current = this.identifyOrCreateCustomerAccount(normalizedPhone).account;
    const nextPreferred = typeof updates.preferredName === "string" ? updates.preferredName.trim().slice(0, 60) : current.preferredName;
    const nextFull = typeof updates.fullName === "string" ? updates.fullName.trim().slice(0, 80) : current.fullName || nextPreferred;
    const nextEmail = typeof updates.email === "string" ? updates.email.trim().toLowerCase().slice(0, 120) : current.email;
    const nextNationalId = typeof updates.nationalId === "string" ? updates.nationalId.trim().slice(0, 15) : current.nationalId;
    const nextAddresses = Array.isArray(updates.addresses) ? updates.addresses.slice(0, 15) : current.addresses;
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const nextExpiresAt = current.isVerified ? null : updates.keepOneYearGuest || !current.expiresAt ? new Date(now.getTime() + 365 * 24 * 60 * 60 * 1e3).toISOString() : current.expiresAt;
    const blind = CryptoVault.blindIndex(normalizedPhone);
    db.prepare(`
      UPDATE customer_accounts
      SET preferred_name_encrypted = ?,
          full_name_encrypted = ?,
          email_encrypted = ?,
          national_id_encrypted = ?,
          addresses_encrypted = ?,
          expires_at = ?,
          updated_at = ?
      WHERE phone_blind_index = ?
    `).run(
      nextPreferred ? CryptoVault.encryptString(nextPreferred) : "",
      nextFull ? CryptoVault.encryptString(nextFull) : "",
      nextEmail ? CryptoVault.encryptString(nextEmail) : "",
      nextNationalId ? CryptoVault.encryptString(nextNationalId) : "",
      nextAddresses.length > 0 ? CryptoVault.encryptJson(nextAddresses) : "",
      nextExpiresAt,
      nowIso,
      blind
    );
    return this.getCustomerAccountByPhone(normalizedPhone);
  },
  updateCustomerAccountName(phone, preferredName, fullName) {
    return this.updateCustomerAccountProfile(phone, { preferredName, fullName });
  },
  // OTP Challenge Management (Hashed OTP + Rate Cooldown + Attempt Cap)
  getOtpCooldownSeconds(phone) {
    const blind = CryptoVault.blindIndex(phone.trim());
    const row = db.prepare(`
      SELECT last_sent_at FROM otp_verifications WHERE phone_blind_index = ? LIMIT 1
    `).get(blind);
    if (!row?.last_sent_at) return 0;
    const elapsedSec = Math.floor((Date.now() - new Date(row.last_sent_at).getTime()) / 1e3);
    return elapsedSec < 60 ? 60 - elapsedSec : 0;
  },
  createOtpChallenge(phone, code) {
    const normalizedPhone = phone.trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const otpHash = CryptoVault.blindIndex(`otp:${normalizedPhone}:${code}`);
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 180 * 1e3).toISOString();
    db.prepare(`
      INSERT INTO otp_verifications (phone_blind_index, otp_hash, expires_at, attempts, last_sent_at)
      VALUES (?, ?, ?, 0, ?)
      ON CONFLICT(phone_blind_index) DO UPDATE SET
        otp_hash = excluded.otp_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        last_sent_at = excluded.last_sent_at
    `).run(blind, otpHash, expiresAt, nowIso);
    return { expiresAt };
  },
  verifyOtpChallenge(phone, code) {
    const normalizedPhone = phone.trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const row = db.prepare(`
      SELECT otp_hash, expires_at, attempts FROM otp_verifications WHERE phone_blind_index = ? LIMIT 1
    `).get(blind);
    if (!row) {
      return { ok: false, error: "\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F\u06CC \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647 \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F\u0647 \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A." };
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare("DELETE FROM otp_verifications WHERE phone_blind_index = ?").run(blind);
      return { ok: false, error: "\u0627\u0639\u062A\u0628\u0627\u0631 \u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u0628\u0647 \u067E\u0627\u06CC\u0627\u0646 \u0631\u0633\u06CC\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u06A9\u062F \u0628\u06AF\u06CC\u0631\u06CC\u062F." };
    }
    if (row.attempts >= 5) {
      return { ok: false, error: "\u062A\u0639\u062F\u0627\u062F \u062A\u0644\u0627\u0634\u200C\u0647\u0627\u06CC \u0627\u0634\u062A\u0628\u0627\u0647 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0628\u0648\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0645\u06CC \u0628\u0639\u062F \u06A9\u062F \u062C\u062F\u06CC\u062F \u0628\u06AF\u06CC\u0631\u06CC\u062F." };
    }
    const candidateHash = CryptoVault.blindIndex(`otp:${normalizedPhone}:${code.trim()}`);
    if (candidateHash !== row.otp_hash) {
      db.prepare("UPDATE otp_verifications SET attempts = attempts + 1 WHERE phone_blind_index = ?").run(blind);
      return { ok: false, error: "\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0635\u062D\u06CC\u062D \u0646\u06CC\u0633\u062A." };
    }
    db.prepare("DELETE FROM otp_verifications WHERE phone_blind_index = ?").run(blind);
    this.identifyOrCreateCustomerAccount(normalizedPhone);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      UPDATE customer_accounts
      SET account_type = 'VERIFIED',
          is_verified = 1,
          verified_at = ?,
          expires_at = NULL,
          updated_at = ?
      WHERE phone_blind_index = ?
    `).run(nowIso, nowIso, blind);
    return {
      ok: true,
      account: this.getCustomerAccountByPhone(normalizedPhone)
    };
  },
  // Suppliers & Calendar Campaigns CRUD
  getSuppliers() {
    const rows = db.prepare("SELECT data FROM suppliers").all();
    return rows.map((r) => JSON.parse(r.data));
  },
  saveSupplier(sup) {
    db.prepare(`
      INSERT INTO suppliers (id, name, code, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        code = excluded.code,
        data = excluded.data
    `).run(sup.id, sup.name, sup.code, JSON.stringify(sup));
  },
  getCalendarEvents() {
    const rows = db.prepare("SELECT data FROM calendar_events").all();
    return rows.map((r) => JSON.parse(r.data));
  },
  saveCalendarEvent(ev) {
    db.prepare(`
      INSERT INTO calendar_events (id, date, data)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        date = excluded.date,
        data = excluded.data
    `).run(ev.id, ev.dateStr || "", JSON.stringify(ev));
  }
};
var outboxProcessor = new OutboxProcessor(() => db);
var paymentStateMachine = new PaymentStateMachine(() => db);
if (process.env.NODE_ENV !== "test") {
  outboxProcessor.start(1500);
}

// server/core/repository.ts
var SqliteProductRepository = class {
  async getProducts() {
    return CommerceDB.getProducts();
  }
  async getProductById(id) {
    return CommerceDB.getProductById(id);
  }
  async saveProduct(product) {
    CommerceDB.saveProduct(product);
  }
  async deleteProduct(id) {
    if (CommerceDB.deleteProduct) {
      CommerceDB.deleteProduct(id);
    }
  }
};
var SqliteOrderRepository = class {
  async getOrders() {
    return CommerceDB.getOrders();
  }
  async lookupOrder(query, opts) {
    return CommerceDB.lookupOrder(query, opts);
  }
  async createOrder(order) {
    return CommerceDB.createOrder(order);
  }
  async updateOrderStatus(id, status) {
    CommerceDB.updateOrderStatus(id, status);
  }
};
var SqliteRuleRepository = class {
  async getRules() {
    return CommerceDB.getBootstrap().rules || [];
  }
  async saveRules(rules) {
    CommerceDB.saveRules(rules);
  }
  async updateRule(id, patch) {
    return CommerceDB.updateRule(id, patch);
  }
  async getAutomationMatrix() {
    return CommerceDB.getBootstrap().automationMatrix;
  }
  async saveAutomationMatrix(matrix) {
    CommerceDB.saveAutomationMatrix(matrix);
  }
  async getApprovals() {
    return CommerceDB.getBootstrap().approvals || [];
  }
  async updateApprovalStatus(id, status, reason) {
    CommerceDB.updateApprovalStatus(id, status, reason);
  }
  async getDecisionLogs() {
    return CommerceDB.getBootstrap().decisionLogs || [];
  }
  async addDecisionLog(log) {
    if (CommerceDB.addDecisionLog) {
      CommerceDB.addDecisionLog(log);
    }
  }
};
var SqliteCustomerMemoryRepository = class {
  async getCustomerMemory(customerId) {
    return CommerceDB.getCustomerMemory(customerId);
  }
  async saveCustomerMemory(customerId, data) {
    return CommerceDB.saveCustomerMemory(customerId, data);
  }
  async resetCustomerMemory(customerId) {
    return CommerceDB.resetCustomerMemory(customerId).success;
  }
};
var SqliteSiteConfigRepository = class {
  async getSiteConfig() {
    return CommerceDB.getSiteConfig();
  }
  async saveSiteConfig(config) {
    CommerceDB.saveSiteConfig(config);
  }
  async getBlogPosts() {
    return CommerceDB.getBootstrap().blogPosts || [];
  }
  async saveBlogPost(post) {
    CommerceDB.saveBlogPost(post);
  }
  async deleteBlogPost(id) {
    CommerceDB.deleteBlogPost(id);
  }
};
var SqliteManualTaskRepository = class {
  async getManualTasks() {
    return CommerceDB.getManualTasks();
  }
  async saveManualTask(task) {
    CommerceDB.saveManualTask(task);
  }
  async updateManualTaskStatus(id, status, note) {
    CommerceDB.updateManualTaskStatus(id, status, note);
  }
};
var SqliteIntegrationRepository = class {
  async getIntegrations() {
    return CommerceDB.getBootstrap().integrations || [];
  }
  async saveIntegration(item) {
    CommerceDB.saveIntegration(item.provider, item.config);
  }
  async deleteIntegration(id) {
    CommerceDB.deleteWebhook(id);
  }
};
var SqliteCommerceRepository = class {
  constructor() {
    this.products = new SqliteProductRepository();
    this.orders = new SqliteOrderRepository();
    this.rules = new SqliteRuleRepository();
    this.customerMemory = new SqliteCustomerMemoryRepository();
    this.siteConfig = new SqliteSiteConfigRepository();
    this.manualTasks = new SqliteManualTaskRepository();
    this.integrations = new SqliteIntegrationRepository();
  }
  async getBootstrap() {
    return CommerceDB.getBootstrap();
  }
};
var commerceRepo = new SqliteCommerceRepository();

// server/core/charter.ts
function getArchitectureCharterStatus() {
  return {
    architecturePattern: "Modular Monolith (Hexagonal / Clean Architecture)",
    storageEngine: {
      activeDriver: "SQLite WAL (node:sqlite)",
      encryption: "AES-256-GCM v2 Field-Level & Envelope Authenticated Encryption (Sensitive columns only; does not replace OS full-disk encryption)",
      isolation: "Asynchronous Hexagonal Repository Port (Promise-based ICommerceRepository)",
      deploymentTopology: "Single-Instance Local Storage with Consistent WAL Backups (VACUUM INTO)",
      pluggablePostgresReady: true,
      // Async repository contracts prepared; full PostgreSQL migration requires implementing a Postgres adapter and testing against live RDBMS instance
      postgresStatus: "Async repository contracts prepared; full PostgreSQL migration requires implementing a Postgres adapter and testing against live RDBMS instance.",
      postgresPrerequisites: [
        "Repository contracts are asynchronous (Promise<T>)",
        "Outbox schema maps conceptually to RDBMS outbox table",
        "Target database driver required (e.g. pg or postgres.js with connection pooling)",
        "PostgreSQL schema migration script replacing SQLite WAL and table declarations",
        "Live integration testing against PostgreSQL database instance"
      ]
    },
    apiVersioning: {
      activeVersion: "v1",
      primaryPrefix: "/api/v1",
      legacyAliasPrefix: "/api"
    },
    concurrencyAndReliability: {
      transactionalOrderAtomicity: true,
      transactionalOutboxEnabled: true,
      deliverySemantics: "At-Least-Once Delivery with Idempotent Consumer Contracts (Not Exactly-Once)",
      idempotentPaymentStateMachine: true,
      statelessBackendConstraints: "Single-host persistent filesystem. Multi-instance requires shared PostgreSQL + distributed queue.",
      multiInstanceSafe: false
      // Accurately reflects SQLite file-level lock reality
    },
    registeredModules: [
      { name: "Catalog & Products", domain: "catalog", status: "active", decoupled: true },
      { name: "Cart & Checkout", domain: "checkout", status: "active", decoupled: true },
      { name: "Orders & Fulfillment", domain: "orders", status: "active", decoupled: true },
      { name: "Payments & State Machine", domain: "payments", status: "active", decoupled: true },
      { name: "Transactional Outbox & Worker", domain: "messaging", status: "active", decoupled: true },
      { name: "Supervisor & Autonomous Rules", domain: "supervision", status: "active", decoupled: true },
      { name: "Customer Memory & Zero-Plaintext", domain: "customer", status: "active", decoupled: true },
      { name: "Iran Sovereign Resilience & Manual Queue", domain: "operations", status: "active", decoupled: true },
      { name: "Integrations & Webhooks (SSRF Guarded)", domain: "integrations", status: "active", decoupled: true },
      { name: "No-Code CMS & SEO Engine", domain: "cms", status: "active", decoupled: true }
    ],
    outboxBacklog: outboxProcessor.getOutboxStats(),
    eventBusDiagnostics: eventBus.getDiagnostics(),
    charterRulesCompliant: {
      businessLogicSeparatedFromDb: true,
      versionedApis: true,
      asyncProcessingDecoupled: true,
      statelessBackend: true,
      e2eTestCoverageAudited: true,
      testSuiteVerified: true
      // Passing automated test suites (formal line coverage percentage not instrumented)
    }
  };
}

// server/routes/v1Router.ts
var import_genai = require("@google/genai");

// server/mediaHandler.ts
var import_express2 = require("express");
var import_multer = __toESM(require("multer"), 1);
var import_sharp = __toESM(require("sharp"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_path = __toESM(require("path"), 1);

// server/cmsApi.ts
var import_express = require("express");

// server/db/cmsDb.ts
var import_pg = require("pg");

// src/types/cms.ts
var import_zod = require("zod");
var HeadingBlockSchema = import_zod.z.object({
  id: import_zod.z.string(),
  schemaVersion: import_zod.z.literal(1),
  type: import_zod.z.literal("heading"),
  level: import_zod.z.union([import_zod.z.literal(2), import_zod.z.literal(3), import_zod.z.literal(4)]),
  text: import_zod.z.string().min(1).max(300)
});
var ParagraphBlockSchema = import_zod.z.object({
  id: import_zod.z.string(),
  schemaVersion: import_zod.z.literal(1),
  type: import_zod.z.literal("paragraph"),
  html: import_zod.z.string().min(1).max(2e4),
  colorToken: import_zod.z.enum(["default", "accent", "secondary", "muted", "warning"]).optional()
});
var ListBlockSchema = import_zod.z.object({
  id: import_zod.z.string(),
  schemaVersion: import_zod.z.literal(1),
  type: import_zod.z.literal("list"),
  ordered: import_zod.z.boolean(),
  items: import_zod.z.array(import_zod.z.string().min(1).max(500)).min(1).max(50)
});
var ImageBlockSchema = import_zod.z.object({
  id: import_zod.z.string(),
  schemaVersion: import_zod.z.literal(1),
  type: import_zod.z.literal("image"),
  url: import_zod.z.string().min(1).max(2e3),
  alt: import_zod.z.string().min(1).max(300),
  width: import_zod.z.number().int().positive(),
  height: import_zod.z.number().int().positive(),
  caption: import_zod.z.string().max(500).optional()
});
var ProductCardBlockSchema = import_zod.z.object({
  id: import_zod.z.string(),
  schemaVersion: import_zod.z.literal(1),
  type: import_zod.z.literal("product_card"),
  productId: import_zod.z.string().min(1).max(100)
});
var CalloutBlockSchema = import_zod.z.object({
  id: import_zod.z.string(),
  schemaVersion: import_zod.z.literal(1),
  type: import_zod.z.literal("callout"),
  intent: import_zod.z.enum(["info", "warning", "tip"]),
  title: import_zod.z.string().max(200).optional(),
  text: import_zod.z.string().min(1).max(2e3)
});
var ContentBlockSchema = import_zod.z.discriminatedUnion("type", [
  HeadingBlockSchema,
  ParagraphBlockSchema,
  ListBlockSchema,
  ImageBlockSchema,
  ProductCardBlockSchema,
  CalloutBlockSchema
]);
var PodcastConfigSchema = import_zod.z.object({
  speakerMode: import_zod.z.enum(["single", "dual"]),
  voiceName: import_zod.z.string().min(1).max(60),
  secondaryVoiceName: import_zod.z.string().max(60).optional(),
  stylePrompt: import_zod.z.string().max(500).default(""),
  secondStylePrompt: import_zod.z.string().max(500).optional(),
  pace: import_zod.z.enum(["slow", "normal", "fast"]).optional(),
  playbackRate: import_zod.z.number().min(0.7).max(1.6).optional(),
  syntheticSoundProfile: import_zod.z.enum(["editorial", "warm-radio", "tech-brief", "storyteller", "analytical"]).optional(),
  backgroundSpace: import_zod.z.enum(["studio-dry", "warm-lounge", "ambient-lofi", "deep-tech", "airy-hall"]).optional(),
  ambientVolume: import_zod.z.number().min(0).max(0.6).optional(),
  script: import_zod.z.string().max(25e3).default("")
});
var DocumentInputSchema = import_zod.z.object({
  id: import_zod.z.string().optional(),
  kind: import_zod.z.enum(["article", "page"]),
  slug: import_zod.z.string().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must consist solely of lowercase English alphanumeric characters separated by single hyphens"),
  title: import_zod.z.string().min(2).max(250),
  status: import_zod.z.enum(["DRAFT", "PUBLISHED"]),
  version: import_zod.z.number().int().min(0).optional(),
  blocks: import_zod.z.array(ContentBlockSchema),
  seoTitle: import_zod.z.string().max(100).optional(),
  seoDescription: import_zod.z.string().max(300).optional(),
  author: import_zod.z.string().min(2).max(100).default("\u06AF\u064F\u0631\u062F\u06CC\u0647"),
  coverImage: import_zod.z.string().max(2e3).optional(),
  canonicalUrl: import_zod.z.string().url().max(1e3).optional().or(import_zod.z.literal("")),
  noindex: import_zod.z.boolean().default(false),
  podcastAudioUrl: import_zod.z.string().max(2e3).optional().or(import_zod.z.literal("")),
  podcastConfig: PodcastConfigSchema.optional(),
  coverFrameEnabled: import_zod.z.boolean().optional(),
  coverFrameVariant: import_zod.z.enum(["editorial", "spotlight", "minimal", "emerald-badge", "split-banner", "reference-clean"]).optional(),
  coverThemePreset: import_zod.z.enum(["botanical-dark", "cream-parchment", "emerald-studio", "botanical-gold"]).optional()
});
function normalizePersianText(input) {
  if (!input) return "";
  let normalized = input.replace(/\u064A/g, "\u06CC").replace(/\u0643/g, "\u06A9").replace(/\u0660/g, "\u06F0").replace(/\u0661/g, "\u06F1").replace(/\u0662/g, "\u06F2").replace(/\u0663/g, "\u06F3").replace(/\u0664/g, "\u06F4").replace(/\u0665/g, "\u06F5").replace(/\u0666/g, "\u06F6").replace(/\u0667/g, "\u06F7").replace(/\u0668/g, "\u06F8").replace(/\u0669/g, "\u06F9").replace(/[ \t]+/g, " ").replace(/\u200C+/g, "\u200C").replace(/(^\u200C|\u200C$)/g, "");
  return normalized.trim();
}
function sanitizeInlineHtml(rawHtml) {
  if (!rawHtml) return "";
  let clean = rawHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "").replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "").replace(/on\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, "").replace(/javascript:/gi, "");
  clean = clean.replace(/<a\b([^>]*)>(.*?)<\/a>/gi, (_match, attrs, content) => {
    const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawHref = hrefMatch ? hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || "" : "";
    const href = rawHref.replace(/[\u0000-\u001F\u007F"'<>]/g, "").trim();
    const isSafe = href.startsWith("/") && !href.startsWith("//") || href.startsWith("https://");
    if (!isSafe) {
      return content;
    }
    const isExternal = href.startsWith("https://");
    const relAttr = isExternal ? ' rel="noopener noreferrer" target="_blank"' : "";
    return `<a href="${href}"${relAttr} class="text-[var(--accent-primary)] hover:underline">${content}</a>`;
  });
  clean = clean.replace(/<strong\b[^>]*>/gi, "<strong>").replace(/<em\b[^>]*>/gi, "<em>").replace(/<bdi\b[^>]*>/gi, "<bdi>").replace(/<br\b[^>]*\/?>/gi, "<br />").replace(/<(?!\/?(strong|em|br|bdi|a)\b)[^>]+>/gi, "");
  return clean;
}
function derivePlainTextFromBlocks(blocks) {
  const parts = [];
  for (const block of blocks) {
    if (block.type === "heading") {
      parts.push(block.text);
    } else if (block.type === "paragraph") {
      const plain = block.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (plain) parts.push(plain);
    } else if (block.type === "list") {
      parts.push(block.items.join(". "));
    } else if (block.type === "callout") {
      if (block.title) parts.push(block.title);
      parts.push(block.text);
    } else if (block.type === "image" && block.alt) {
      parts.push(block.alt);
    }
  }
  return parts.join("\n\n").trim();
}

// server/db/cmsDb.ts
var databaseUrl = process.env.DATABASE_URL || process.env.LIARA_POSTGRES_URL || "";
var pool = null;
var isPgConnected = false;
if (databaseUrl && databaseUrl.trim()) {
  try {
    pool = new import_pg.Pool({
      connectionString: databaseUrl.trim(),
      ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      connectionTimeoutMillis: 5e3,
      idleTimeoutMillis: 3e4
    });
  } catch (err) {
    console.warn("[CMS:DB] Failed to initialize PostgreSQL pool:", err);
  }
}
var memoryDocuments = /* @__PURE__ */ new Map();
var memorySlugHistory = /* @__PURE__ */ new Map();
var memoryRevisions = [];
var latestMemoryTimestamp = (/* @__PURE__ */ new Date()).toISOString();
function requireProductionPostgres(operation) {
  if (process.env.NODE_ENV === "production" && (!pool || !isPgConnected)) {
    const err = new Error(
      `PostgreSQL is unavailable in production (${operation} aborted to prevent non-durable in-memory data loss).`
    );
    err.statusCode = 503;
    err.code = "CMS_PG_UNAVAILABLE";
    throw err;
  }
}
async function checkDbConnection() {
  if (!pool) {
    return {
      connected: false,
      driver: "memory",
      latencyMs: 0,
      error: "DATABASE_URL environment variable is not defined"
    };
  }
  const start = Date.now();
  try {
    const client = await pool.connect();
    try {
      await client.query("SELECT 1");
      const latencyMs = Date.now() - start;
      isPgConnected = true;
      return { connected: true, driver: "postgresql", latencyMs };
    } finally {
      client.release();
    }
  } catch (err) {
    isPgConnected = false;
    return {
      connected: false,
      driver: "memory",
      latencyMs: Date.now() - start,
      error: err.message || String(err)
    };
  }
}
async function initCmsDatabase() {
  const health = await checkDbConnection();
  if (health.connected && pool) {
    console.log(`[CMS:DB] Connected to PostgreSQL successfully (Latency: ${health.latencyMs}ms)`);
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS documents (
          id VARCHAR(100) PRIMARY KEY,
          kind VARCHAR(20) NOT NULL,
          slug VARCHAR(150) NOT NULL UNIQUE,
          title VARCHAR(300) NOT NULL,
          status VARCHAR(20) NOT NULL,
          version INT NOT NULL DEFAULT 1,
          blocks_json TEXT NOT NULL,
          derived_plain_text TEXT,
          seo_title VARCHAR(150),
          seo_description VARCHAR(400),
          author VARCHAR(100) NOT NULL,
          cover_image VARCHAR(1000),
          canonical_url VARCHAR(1000),
          noindex BOOLEAN NOT NULL DEFAULT FALSE,
          published_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          content_modified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS document_slug_history (
          old_slug VARCHAR(150) PRIMARY KEY,
          document_id VARCHAR(100) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS document_revisions (
          id VARCHAR(100) PRIMARY KEY,
          document_id VARCHAR(100) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          version INT NOT NULL,
          snapshot_json TEXT NOT NULL,
          saved_by VARCHAR(100) NOT NULL,
          saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_documents_kind_status ON documents(kind, status);
        CREATE INDEX IF NOT EXISTS idx_revisions_doc ON document_revisions(document_id, version DESC);

        ALTER TABLE documents ADD COLUMN IF NOT EXISTS meta_json TEXT;
      `);
      console.log("[CMS:DB] PostgreSQL tables verified and indexed");
    } catch (err) {
      console.error("[CMS:DB] Schema creation error:", err);
    }
  } else {
    if (process.env.NODE_ENV === "production") {
      console.error(
        `[CMS:DB] CRITICAL WARNING: PostgreSQL unavailable in production (${health.error}). CMS edits will NOT persist across restarts until DATABASE_URL is configured.`
      );
    } else {
      console.log("[CMS:DB] Operating with in-memory resilient mirror (Zero-cold-start ready)");
    }
  }
  await seedInitialDocuments();
}
async function seedInitialDocuments() {
  const existingDocs = await listAllDocuments("all", true, { allowUnconnectedSeed: true });
  const v3CutoffIso = "2026-12-04T20:00:00.000Z";
  const now = "2026-12-04T20:05:00.000Z";
  const initialDocs = [
    // 1. Article: Mini Projector
    {
      id: "doc_art_projector",
      kind: "article",
      slug: "how-to-choose-a-real-mini-projector",
      title: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u062E\u0631\u06CC\u062F \u0645\u06CC\u0646\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631: \u0644\u0648\u0645\u0646 \u0648\u0627\u0642\u0639\u06CC (ANSI) \u0686\u06CC\u0647 \u0648 \u0686\u0642\u062F\u0631 \u0644\u0627\u0632\u0645\u0647\u061F",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u062E\u0631\u06CC\u062F \u0645\u06CC\u0646\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631: \u0644\u0648\u0645\u0646 \u0648\u0627\u0642\u0639\u06CC ANSI \u0686\u06CC\u0647\u061F",
      seoDescription: "\u0686\u0631\u0627 \u0639\u062F\u062F\u0647\u0627\u06CC \u0631\u0648\u06CC \u062C\u0639\u0628\u0647\u200C\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627 \u0628\u0627 \u0647\u0645 \u0645\u0642\u0627\u06CC\u0633\u0647 \u0646\u0645\u06CC\u200C\u0634\u0646\u060C \u062A\u0641\u0627\u0648\u062A ANSI \u0648 LED \u0644\u0648\u0645\u0646 \u0686\u06CC\u0647 \u0648 \u0686\u0647 \u06A9\u0633\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0646\u062E\u0631\u0647.",
      coverImage: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp",
      coverFrameEnabled: true,
      coverFrameVariant: "emerald-badge",
      coverThemePreset: "emerald-studio",
      podcastConfig: {
        speakerMode: "dual",
        voiceName: "Kore",
        secondaryVoiceName: "Puck",
        syntheticSoundProfile: "editorial",
        backgroundSpace: "deep-tech",
        ambientVolume: 0.16,
        playbackRate: 1,
        pace: "normal",
        stylePrompt: "\u06AF\u0648\u06CC\u0646\u062F\u0647 \u0645\u062C\u0644\u0647 \u062A\u062E\u0635\u0635\u06CC \u06AF\u062C\u062A \u06AF\u064F\u0631\u062F\u06CC\u0647\u060C \u0644\u062D\u0646 \u0645\u062A\u06CC\u0646\u060C \u0634\u0641\u0627\u0641 \u0648 \u0635\u0627\u062F\u0642\u0627\u0646\u0647",
        secondStylePrompt: "\u062A\u062D\u0644\u06CC\u0644\u06AF\u0631 \u0641\u0646\u06CC \u06A9\u0646\u062C\u06A9\u0627\u0648 \u0648 \u062F\u0642\u06CC\u0642",
        script: ""
      },
      noindex: false,
      publishedAt: "2026-11-13T10:00:00.000Z",
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_p1",
          schemaVersion: 1,
          type: "paragraph",
          html: "<strong>\u067E\u0627\u0633\u062E \u06A9\u0648\u062A\u0627\u0647:</strong> \u0639\u062F\u062F \u0644\u0648\u0645\u0646 \u0631\u0648\u06CC \u062C\u0639\u0628\u0647\u200C\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627 \u0647\u0645\u06CC\u0634\u0647 \u06CC\u0647 \u0686\u06CC\u0632 \u0631\u0648 \u0646\u0645\u06CC\u200C\u0633\u0646\u062C\u0647. \u0641\u0642\u0637 ANSI \u0644\u0648\u0645\u0646 \u06CC\u0647 \u0631\u0648\u0634 \u0627\u0646\u062F\u0627\u0632\u0647\u200C\u06AF\u06CC\u0631\u06CC \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u062F\u0627\u0631\u0647 \u0648 \u0645\u0642\u0627\u06CC\u0633\u0647\u200C\u06CC \u062F\u0631\u0633\u062A \u0628\u0627 \u0647\u0645\u0648\u0646 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0647. \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u062A\u0627\u0631\u06CC\u06A9 \u06CC\u0627 \u06A9\u0645\u200C\u0646\u0648\u0631 \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0627\u0632 \u06F1\u06F0\u06F0 \u062A\u0627 \u0686\u0646\u062F \u0635\u062F ANSI \u0644\u0648\u0645\u0646 \u06A9\u0627\u0641\u06CC\u0647\u061B \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u0631\u0648\u0634\u0646\u200C\u062A\u0631 \u0628\u0627\u06CC\u062F \u0633\u0631\u0627\u063A \u0645\u062F\u0644\u200C\u0647\u0627\u06CC \u062E\u06CC\u0644\u06CC \u067E\u0631\u0646\u0648\u0631\u062A\u0631 \u0631\u0641\u062A.",
          colorToken: "default"
        },
        {
          id: "blk_h1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0686\u0631\u0627 \u0644\u0648\u0645\u0646\u200C\u0647\u0627\u06CC \u0631\u0648\u06CC \u062C\u0639\u0628\u0647\u200C\u0647\u0627 \u0628\u0627 \u0647\u0645 \u0645\u0642\u0627\u06CC\u0633\u0647 \u0646\u0645\u06CC\u200C\u0634\u0646\u061F"
        },
        {
          id: "blk_p2",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0633\u0647 \u0639\u062F\u062F \u0628\u0627 \u0627\u0633\u0645 \xAB\u0644\u0648\u0645\u0646\xBB \u0631\u0648\u06CC \u0628\u0627\u0632\u0627\u0631 \u0647\u0633\u062A \u0648 \u0647\u0631 \u06A9\u062F\u0648\u0645 \u0686\u06CC\u0632 \u062F\u06CC\u06AF\u0647\u200C\u0627\u06CC \u0645\u06CC\u200C\u0633\u0646\u062C\u0647. ANSI \u0644\u0648\u0645\u0646 \u0645\u06CC\u0627\u0646\u06AF\u06CC\u0646 \u0631\u0648\u0634\u0646\u0627\u06CC\u06CC \u0686\u0646\u062F \u0646\u0642\u0637\u0647 \u0627\u0632 \u062A\u0635\u0648\u06CC\u0631 \u0631\u0648\u06CC \u067E\u0631\u062F\u0647\u200C\u0633\u062A. \xAB\u0644\u0648\u0645\u0646 LED\xBB \u0631\u0648\u0634\u0646\u0627\u06CC\u06CC\u200C\u0627\u06CC \u0631\u0648 \u0645\u06CC\u200C\u06AF\u0647 \u06A9\u0647 \u0686\u0634\u0645 \u062D\u0633 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0648 \xAB\u0644\u0648\u0645\u0646 \u0645\u0646\u0628\u0639 \u0646\u0648\u0631\xBB \u0631\u0648\u0634\u0646\u0627\u06CC\u06CC \u062E\u0648\u062F \u0644\u0627\u0645\u067E \u067E\u06CC\u0634 \u0627\u0632 \u0631\u0633\u06CC\u062F\u0646 \u0628\u0647 \u0644\u0646\u0632\u0647. \u0637\u0628\u0642 \u062C\u062F\u0648\u0644 \u062A\u0628\u062F\u06CC\u0644 BenQ (\u06A9\u0647 \u062E\u0648\u062F\u0634 \u0633\u0627\u0632\u0646\u062F\u0647\u200C\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647)\u060C \u0647\u0632\u0627\u0631 \xAB\u0644\u0648\u0645\u0646 LED\xBB \u062A\u0642\u0631\u06CC\u0628\u0627\u064B \u0628\u0631\u0627\u0628\u0631 \u06F4\u06F1\u06F7 ANSI \u0644\u0648\u0645\u0646\u0647 \u0648 \u0647\u0632\u0627\u0631 \xAB\u0644\u0648\u0645\u0646 \u0645\u0646\u0628\u0639 \u0646\u0648\u0631\xBB \u062D\u062F\u0648\u062F \u06F6\u06F0 ANSI \u0644\u0648\u0645\u0646. \u0628\u0631\u0627\u06CC \u0647\u0645\u06CC\u0646 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u06CC \u06A9\u0647 \u06F2\u066C\u06F4\u06F0\u06F0 \xAB\u0644\u0648\u0645\u0646 LED\xBB \u0627\u062F\u0639\u0627 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0645\u06CC\u200C\u062A\u0648\u0646\u0647 \u0627\u0632 \u0646\u0638\u0631 \u0631\u0648\u0634\u0646\u0627\u06CC\u06CC \u0648\u0627\u0642\u0639\u06CC \u0628\u0627 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u06CC \u06A9\u0647 \u06F1\u066C\u06F0\u06F0\u06F0 ANSI \u0644\u0648\u0645\u0646 \u062F\u0627\u0631\u0647 \u0628\u0631\u0627\u0628\u0631 \u0628\u0627\u0634\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_h2",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u0645\u0646 \u0686\u0642\u062F\u0631 \u0646\u0648\u0631 \u0644\u0627\u0632\u0645\u0647\u061F"
        },
        {
          id: "blk_p2b",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0645\u0646\u0628\u0639\u200C\u0647\u0627 \u06CC\u06A9\u0633\u0627\u0646 \u0646\u0645\u06CC\u200C\u06AF\u0646. \u06CC\u0647 \u0633\u0627\u0632\u0646\u062F\u0647 \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062A\u0627\u0631\u06CC\u06A9 \u06F1\u06F0\u06F0 \u062A\u0627 \u06F2\u06F0\u06F0 ANSI \u0644\u0648\u0645\u0646 \u0631\u0648 \u06A9\u0627\u0641\u06CC \u0645\u06CC\u200C\u062F\u0648\u0646\u0647 \u0648 \u0633\u0627\u0632\u0646\u062F\u0647\u200C\u06CC \u062F\u06CC\u06AF\u0647 \u06F3\u06F0\u06F0 \u062A\u0627 \u06F6\u06F0\u06F0. \u0647\u0631\u0686\u0647 \u0627\u062A\u0627\u0642 \u0631\u0648\u0634\u0646\u200C\u062A\u0631 \u0628\u0627\u0634\u0647\u060C \u0646\u0648\u0631 \u0628\u06CC\u0634\u062A\u0631\u06CC \u0644\u0627\u0632\u0645\u0647. \u0646\u0642\u062F \u062A\u062E\u0635\u0635\u06CC Expert Reviews \u0645\u06CC\u200C\u06AF\u0647 \u0628\u0631\u0627\u06CC \u062A\u0635\u0648\u06CC\u0631 \u0642\u0627\u0628\u0644\u200C\u0642\u0628\u0648\u0644 \u0628\u06CC\u0646 \u0637\u0644\u0648\u0639 \u062A\u0627 \u063A\u0631\u0648\u0628 \u062D\u062F\u0648\u062F \u06F1\u06F5\u06F0\u06F0 \u0644\u0648\u0645\u0646 \u06CC\u0627 \u0628\u06CC\u0634\u062A\u0631 \u0644\u0627\u0632\u0645\u0647\u060C \u062F\u0631 \u062D\u0627\u0644\u06CC \u06A9\u0647 \u0628\u06CC\u0634\u062A\u0631 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627\u06CC \u0627\u0631\u0632\u0627\u0646 \u0648 \u067E\u0631\u062A\u0627\u0628\u0644 \u0628\u0627 \u0645\u0646\u0628\u0639 LED \u0628\u06CC\u0646 \u06F1\u06F0\u06F0 \u062A\u0627 \u06F5\u06F0\u06F0 \u0644\u0648\u0645\u0646 \u062F\u0627\u0631\u0646.",
          colorToken: "default"
        },
        {
          id: "blk_callout1",
          schemaVersion: 1,
          type: "callout",
          intent: "info",
          title: "\u0642\u0627\u0639\u062F\u0647\u200C\u06CC \u0639\u0645\u0644\u06CC",
          text: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u06A9\u0648\u0686\u06CC\u06A9 \u0631\u0648 \u0628\u0631\u0627\u06CC \u0634\u0628 \u06CC\u0627 \u0627\u062A\u0627\u0642\u06CC \u06A9\u0647 \u0645\u06CC\u200C\u062A\u0648\u0646\u06CC\u062F \u067E\u0631\u062F\u0647\u200C\u0647\u0627\u0634 \u0631\u0648 \u0628\u06A9\u0634\u06CC\u062F \u0628\u062E\u0631\u06CC\u062F\u060C \u0646\u0647 \u0628\u0631\u0627\u06CC \u062A\u0645\u0627\u0634\u0627 \u0632\u06CC\u0631 \u0646\u0648\u0631 \u0631\u0648\u0632."
        },
        {
          id: "blk_h3",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0631\u0648 \u0686\u0637\u0648\u0631 \u0646\u06AF\u0647 \u062F\u0627\u0631\u06CC\u0645\u061F"
        },
        {
          id: "blk_p2c",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0642\u0627\u0639\u062F\u0647\u200C\u06CC \u0639\u0645\u0648\u0645\u06CC \u0627\u06CC\u0646\u0647 \u06A9\u0647 \u062F\u0631\u06CC\u0686\u0647\u200C\u0647\u0627\u06CC \u0647\u0648\u0627 \u0622\u0632\u0627\u062F \u0628\u0645\u0648\u0646\u0646 \u0648 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0631\u0648\u0634\u0646 \u0644\u0627\u06CC \u067E\u062A\u0648\u060C \u06A9\u0648\u0633\u0646 \u06CC\u0627 \u062C\u0627\u06CC \u0628\u0633\u062A\u0647 \u0646\u0628\u0627\u0634\u0647. \u0641\u0627\u0635\u0644\u0647\u200C\u06CC \u062F\u0642\u06CC\u0642 \u0627\u0632 \u062F\u06CC\u0648\u0627\u0631 \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062F\u06CC\u06AF\u0647 \u0631\u0648 \u062F\u0641\u062A\u0631\u0686\u0647\u200C\u06CC \u0647\u0645\u0648\u0646 \u0645\u062F\u0644 \u0645\u06CC\u200C\u06AF\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_h4",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0686\u0647 \u06A9\u0633\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0646\u062E\u0631\u0647\u061F"
        },
        {
          id: "blk_p2d",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u06A9\u0633\u06CC \u06A9\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u062F \u062A\u0648\u06CC \u0627\u062A\u0627\u0642 \u0631\u0648\u0634\u0646\u060C \u0628\u062F\u0648\u0646 \u067E\u0631\u062F\u0647 \u0648 \u062F\u0631 \u0637\u0648\u0644 \u0631\u0648\u0632 \u0641\u06CC\u0644\u0645 \u0628\u0628\u06CC\u0646\u0647. \u0628\u0631\u0627\u06CC \u0627\u0648\u0646 \u0645\u0648\u0642\u0639\u06CC\u062A\u060C \u062A\u0644\u0648\u06CC\u0632\u06CC\u0648\u0646 \u06CC\u0627 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u062E\u06CC\u0644\u06CC \u067E\u0631\u0646\u0648\u0631\u062A\u0631 \u0645\u0646\u0627\u0633\u0628\u200C\u062A\u0631\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_prod1",
          schemaVersion: 1,
          type: "product_card",
          productId: "prod_ported_projector"
        },
        {
          id: "blk_list1",
          schemaVersion: 1,
          type: "list",
          ordered: false,
          items: [
            "\u0645\u0646\u0628\u0639: BenQ \u2014 ANSI Lumens vs LED Lumens vs Light Source Lumens (benq.com)",
            "\u0645\u0646\u0628\u0639: Expert Reviews \u2014 How many lumens does a projector need (expertreviews.co.uk)",
            "\u0645\u0646\u0628\u0639: Aurzen \u0648 Formovie \u2014 Projector & ANSI Lumens Guides"
          ]
        }
      ]
    },
    // 2. Article: G-Lamp & Desk Setup
    {
      id: "doc_art_glamp",
      kind: "article",
      slug: "smart-lighting-and-desk-setup",
      title: "\u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0645\u0631\u062A\u0628\u200C\u062A\u0631: \u0686\u0637\u0648\u0631 \u06A9\u0627\u0628\u0644\u200C\u0647\u0627 \u0631\u0648 \u06A9\u0645 \u06A9\u0646\u06CC\u0645 \u0648 \u0646\u0648\u0631 \u0648 \u0635\u062F\u0627 \u0631\u0648 \u062C\u0645\u0639 \u06A9\u0646\u06CC\u0645\u061F",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0645\u0631\u062A\u0628\u200C\u062A\u0631: \u06A9\u0627\u0647\u0634 \u06A9\u0627\u0628\u0644 \u0648 \u0627\u0646\u062A\u062E\u0627\u0628 \u0646\u0648\u0631 \u0648 \u0635\u062F\u0627",
      seoDescription: "\u06A9\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0628\u0647 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u0622\u062F\u060C \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0686\u0647 \u0686\u06CC\u0632\u06CC \u0631\u0648 \u0633\u0627\u062F\u0647 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0646\u0648\u0631 \u0645\u06CC\u0632 \u0628\u0631\u0627\u06CC \u06A9\u0627\u0631 \u0648 \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u0686\u0637\u0648\u0631 \u0628\u0627\u0634\u0647.",
      coverImage: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp",
      coverFrameEnabled: true,
      coverFrameVariant: "split-banner",
      coverThemePreset: "botanical-dark",
      podcastConfig: {
        speakerMode: "single",
        voiceName: "Zephyr",
        syntheticSoundProfile: "warm-radio",
        backgroundSpace: "ambient-lofi",
        ambientVolume: 0.18,
        playbackRate: 1,
        pace: "normal",
        stylePrompt: "\u0645\u062C\u0631\u06CC \u067E\u0627\u062F\u06A9\u0633\u062A \u0628\u0627 \u0644\u062D\u0646 \u06AF\u0631\u0645\u060C \u0635\u0645\u06CC\u0645\u06CC \u0648 \u0628\u06CC\u0627\u0646 \u0645\u062D\u0627\u0648\u0631\u0647\u200C\u0627\u06CC \u0645\u0624\u062F\u0628\u0627\u0646\u0647",
        script: ""
      },
      noindex: false,
      publishedAt: "2026-11-13T09:00:00.000Z",
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_p3",
          schemaVersion: 1,
          type: "paragraph",
          html: "<strong>\u067E\u0627\u0633\u062E \u06A9\u0648\u062A\u0627\u0647:</strong> \u0645\u06CC\u0632 \u0634\u0644\u0648\u063A \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0627\u0632 \u0686\u0646\u062F \u062F\u0633\u062A\u06AF\u0627\u0647 \u062C\u062F\u0627 \u0645\u06CC\u200C\u0622\u062F: \u0634\u0627\u0631\u0698\u0631\u060C \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0648 \u0686\u0631\u0627\u063A. \u0627\u06AF\u0647 \u06AF\u0648\u0634\u06CC\u200C\u062A\u0648\u0646 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062F\u0627\u0631\u0647\u060C \u06CC\u0647 \u067E\u062F \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0648\u0635\u0644 \u0648 \u062C\u062F\u0627 \u06A9\u0631\u062F\u0646 \u0645\u062F\u0627\u0648\u0645 \u06A9\u0627\u0628\u0644 \u0631\u0648 \u062D\u0630\u0641 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u0646\u0648\u0631 \u0631\u0648 \u0647\u0645 \u0628\u0627 \u06A9\u0627\u0631 \u0645\u062A\u0646\u0627\u0633\u0628 \u06A9\u0646\u06CC\u062F: \u0631\u0648\u0634\u0646 \u0648 \u062E\u0646\u062B\u06CC \u0628\u0631\u0627\u06CC \u06A9\u0627\u0631\u060C \u0645\u0644\u0627\u06CC\u0645 \u0628\u0631\u0627\u06CC \u0634\u0628.",
          colorToken: "default"
        },
        {
          id: "blk_glamp_h1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0686\u0647 \u0686\u06CC\u0632\u06CC \u0631\u0648 \u0633\u0627\u062F\u0647 \u0645\u06CC\u200C\u06A9\u0646\u0647\u061F"
        },
        {
          id: "blk_glamp_p2",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0628\u0627 \u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645\u060C \u06AF\u0648\u0634\u06CC \u0631\u0648 \u0641\u0642\u0637 \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0645\u06CC\u200C\u0630\u0627\u0631\u06CC\u062F \u0648 \u06A9\u0627\u0628\u0644\u06CC \u0648\u0635\u0644 \u0648 \u062C\u062F\u0627 \u0646\u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F. \u067E\u062F \u062E\u0648\u062F\u0634 \u0628\u0647 \u0645\u0646\u0628\u0639 \u0628\u0631\u0642 \u0648\u0635\u0644\u0647 \u0648 \u0641\u0642\u0637 \u06AF\u0648\u0634\u06CC\u200C\u0647\u0627\u06CC \u0645\u062C\u0647\u0632 \u0628\u0647 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0631\u0648\u0634 \u0634\u0627\u0631\u0698 \u0645\u06CC\u200C\u0634\u0646. \u0627\u06AF\u0647 \u06AF\u0648\u0634\u06CC\u200C\u062A\u0648\u0646 \u0627\u06CC\u0646 \u0642\u0627\u0628\u0644\u06CC\u062A \u0631\u0648 \u0646\u062F\u0627\u0631\u0647\u060C \u067E\u062F \u0628\u0647 \u06A9\u0627\u0631\u062A\u0648\u0646 \u0646\u0645\u06CC\u200C\u0622\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_glamp_h2",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0646\u0648\u0631 \u0645\u06CC\u0632 \u0631\u0648 \u0686\u0637\u0648\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u0645\u061F"
        },
        {
          id: "blk_glamp_p3",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0628\u0631\u0627\u06CC \u06A9\u0627\u0631 \u062F\u0642\u06CC\u0642 \u0645\u062B\u0644 \u0646\u0648\u0634\u062A\u0646 \u06CC\u0627 \u06A9\u062F\u0646\u0648\u06CC\u0633\u06CC\u060C \u0646\u0648\u0631 \u0631\u0648\u0634\u0646 \u0648 \u06CC\u06A9\u0646\u0648\u0627\u062E\u062A \u0628\u0647\u062A\u0631\u0647. \u0646\u0648\u0631 \u0631\u0646\u06AF\u06CC \u0648 \u0631\u0642\u0635 \u0646\u0648\u0631 \u0628\u0631\u0627\u06CC \u062D\u0627\u0644\u200C\u0648\u0647\u0648\u0627\u06CC \u0634\u0628\u0627\u0646\u0647\u200C\u0633\u062A \u0648 \u062C\u0627\u06CC \u0646\u0648\u0631 \u06A9\u0627\u0631 \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0647. \u0627\u06AF\u0647 \u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0647\u0645 \u0646\u0648\u0631 \u0631\u0646\u06AF\u06CC \u0648 \u0647\u0645 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u062F\u0627\u0631\u0647\u060C \u0628\u0647\u062A\u0631\u0647 \u0627\u0632 \u0627\u0648\u0646 \u0628\u0631\u0627\u06CC \u0633\u0627\u0639\u062A\u200C\u0647\u0627\u06CC \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_glamp_h3",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0627\u06CC\u0646 \u06A9\u06CC\u062A \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A\u061F"
        },
        {
          id: "blk_glamp_p4",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0627\u06AF\u0647 \u0645\u06CC\u0632\u062A\u0648\u0646 \u062E\u0644\u0648\u062A\u0647\u060C \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0642\u0648\u06CC \u062C\u062F\u0627 \u062F\u0627\u0631\u06CC\u062F \u06CC\u0627 \u06AF\u0648\u0634\u06CC\u200C\u062A\u0648\u0646 \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0646\u062F\u0627\u0631\u0647\u060C \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u062F\u0633\u062A\u06AF\u0627\u0647 \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 \u0628\u062E\u0631\u06CC\u062F. \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 \u0648\u0642\u062A\u06CC \u0628\u0647 \u06A9\u0627\u0631\u062A\u0648\u0646 \u0645\u06CC\u200C\u0622\u0646 \u06A9\u0647 \u0641\u0636\u0627\u06CC \u0645\u06CC\u0632 \u06A9\u0645\u0647 \u0648 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u062F \u0686\u0646\u062F \u06A9\u0627\u0631 \u0631\u0648 \u062A\u0648\u06CC \u06CC\u0647 \u062C\u0627 \u062C\u0645\u0639 \u06A9\u0646\u06CC\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_prod2",
          schemaVersion: 1,
          type: "product_card",
          productId: "prod_ported_g_lamp"
        }
      ]
    },
    // 3. Article: Fast Charging & Battery Health
    {
      id: "doc_art_battery",
      kind: "article",
      slug: "fast-charging-battery-health-myths",
      title: "\u0628\u0627\u0648\u0631\u0647\u0627\u06CC \u063A\u0644\u0637 \u062F\u0631\u0628\u0627\u0631\u0647 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC: \u0686\u06CC \u0648\u0627\u0642\u0639\u0627\u064B \u0639\u0645\u0631\u0634 \u0631\u0648 \u06A9\u0645 \u0645\u06CC\u200C\u06A9\u0646\u0647\u061F",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u0628\u0627\u0648\u0631\u0647\u0627\u06CC \u063A\u0644\u0637 \u062F\u0631\u0628\u0627\u0631\u0647 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC",
      seoDescription: "\u0622\u06CC\u0627 \u0628\u0627\u06CC\u062F \u0627\u0648\u0644\u06CC\u0646 \u0628\u0627\u0631 \u06F8 \u0633\u0627\u0639\u062A \u0634\u0627\u0631\u0698 \u06A9\u0631\u062F\u060C \u062A\u0627 \u0635\u0641\u0631 \u062E\u0627\u0644\u06CC \u06A9\u0631\u062F \u06CC\u0627 \u062A\u0627 \u06F1\u06F0\u06F0\u066A \u0646\u06AF\u0647 \u062F\u0627\u0634\u062A\u061F \u0646\u06A9\u062A\u0647\u200C\u0647\u0627\u06CC \u0639\u0645\u0644\u06CC \u0628\u0631\u0627\u06CC \u0646\u06AF\u0647\u062F\u0627\u0631\u06CC \u0627\u0632 \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646.",
      coverImage: "https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=800&q=75&fm=webp",
      coverFrameEnabled: true,
      coverFrameVariant: "spotlight",
      coverThemePreset: "botanical-gold",
      podcastConfig: {
        speakerMode: "single",
        voiceName: "Charon",
        syntheticSoundProfile: "storyteller",
        backgroundSpace: "warm-lounge",
        ambientVolume: 0.15,
        playbackRate: 1,
        pace: "normal",
        stylePrompt: "\u0631\u0627\u0648\u06CC \u0645\u0633\u062A\u0646\u062F \u0641\u0646\u0627\u0648\u0631\u06CC \u0628\u0627 \u0635\u062F\u0627\u06CC \u0628\u0645\u060C \u0622\u0631\u0627\u0645 \u0648 \u0639\u0645\u0642 \u0628\u06CC\u0627\u0646",
        script: ""
      },
      noindex: false,
      publishedAt: "2026-11-13T08:00:00.000Z",
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_p4",
          schemaVersion: 1,
          type: "paragraph",
          html: "<strong>\u067E\u0627\u0633\u062E \u06A9\u0648\u062A\u0627\u0647:</strong> \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \xAB\u062D\u0627\u0641\u0638\u0647\xBB \u0646\u062F\u0627\u0631\u0647 \u0648 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u0645\u0631\u062A\u0628 \u062A\u0627 \u0635\u0641\u0631 \u062E\u0627\u0644\u06CC \u0628\u0634\u0647. \u0686\u06CC\u0632\u06CC \u06A9\u0647 \u0639\u0645\u0631\u0634 \u0631\u0648 \u0628\u06CC\u0634\u062A\u0631 \u06A9\u0645 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u06AF\u0631\u0645\u0627 \u0648 \u0646\u06AF\u0647\u200C\u062F\u0627\u0634\u062A\u0646 \u062A\u0648\u06CC \u0634\u0627\u0631\u0698 \u06A9\u0627\u0645\u0644\u0647. \u0627\u06CC\u0646 \u0631\u0627\u0647\u0646\u0645\u0627 \u0628\u0631\u0627\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646\u200C\u0647\u0627\u06CC \u0631\u0627\u06CC\u062C\u0647\u061B \u0639\u0645\u0631 \u0648\u0627\u0642\u0639\u06CC \u0647\u0631 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0647 \u0638\u0631\u0641\u06CC\u062A \u0648 \u06A9\u06CC\u0641\u06CC\u062A \u0633\u0644\u0648\u0644\u200C\u0647\u0627\u0634 \u0628\u0633\u062A\u06AF\u06CC \u062F\u0627\u0631\u0647 \u0648 \u062F\u0641\u062A\u0631\u0686\u0647\u200C\u06CC \u0647\u0645\u0648\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u0642\u062F\u0645\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_bat_h1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0628\u0627\u06CC\u062F \u0627\u0648\u0644\u06CC\u0646 \u0628\u0627\u0631 \u0628\u0627\u062A\u0631\u06CC \u0631\u0648 \u06F8 \u0633\u0627\u0639\u062A \u0634\u0627\u0631\u0698 \u06A9\u0631\u062F\u061F"
        },
        {
          id: "blk_bat_p2",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0627\u06CC\u0646 \u0628\u0627\u0648\u0631 \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0627\u0632 \u0628\u0627\u062A\u0631\u06CC\u200C\u0647\u0627\u06CC \u0646\u06CC\u06A9\u0644\u06CC \u0642\u062F\u06CC\u0645\u06CC \u0627\u0648\u0645\u062F\u0647. \u0637\u0628\u0642 Battery University\u060C \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \u062D\u0627\u0641\u0638\u0647 \u0646\u062F\u0627\u0631\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC \u0634\u062F\u0646 \u0639\u0645\u0631\u0634 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u062F\u0648\u0631\u0647\u200C\u0627\u06CC \u062A\u0627 \u0622\u062E\u0631 \u062A\u062E\u0644\u06CC\u0647 \u0628\u0634\u0647. \u067E\u0633 \u0634\u0627\u0631\u0698 \u0637\u0648\u0644\u0627\u0646\u06CC \u0627\u0648\u0644\u06CC\u0647 \u0638\u0631\u0641\u06CC\u062A \u0631\u0648 \u0628\u06CC\u0634\u062A\u0631 \u0646\u0645\u06CC\u200C\u06A9\u0646\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_bat_h2",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0628\u0647\u062A\u0631\u0647 \u062A\u0627 \u0635\u0641\u0631 \u062E\u0627\u0644\u06CC \u06A9\u0646\u0645\u061F"
        },
        {
          id: "blk_bat_p3",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0646\u0647. \u062A\u0648\u0635\u06CC\u0647\u200C\u06CC Battery University \u0627\u06CC\u0646\u0647 \u06A9\u0647 \u062A\u062E\u0644\u06CC\u0647\u200C\u06CC \u06A9\u0627\u0645\u0644 \u0631\u0648 \u062A\u0627 \u062C\u0627\u06CC \u0645\u0645\u06A9\u0646 \u062F\u0648\u0631 \u0628\u0632\u0646\u06CC\u062F \u0648 \u0628\u06CC\u0634\u062A\u0631 \u0634\u0627\u0631\u0698 \u06A9\u0646\u06CC\u062F\u061B \u062A\u062E\u0644\u06CC\u0647\u200C\u06CC \u062C\u0632\u0626\u06CC \u0628\u0631\u0627\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \u0645\u0634\u06A9\u0644\u06CC \u0646\u062F\u0627\u0631\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_bat_h3",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0647\u0645\u06CC\u0634\u0647 \u062A\u0627 \u06F1\u06F0\u06F0\u066A \u0634\u0627\u0631\u0698 \u06A9\u0646\u0645\u061F"
        },
        {
          id: "blk_bat_p4",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0634\u0627\u0631\u0698 \u06A9\u0627\u0645\u0644 \u0628\u06CC\u0634\u062A\u0631\u06CC\u0646 \u0638\u0631\u0641\u06CC\u062A \u0631\u0648 \u0645\u06CC\u200C\u062F\u0647\u060C \u0648\u0644\u06CC \u0646\u06AF\u0647\u200C\u062F\u0627\u0634\u062A\u0646 \u0628\u0627\u062A\u0631\u06CC \u062A\u0648\u06CC \u0648\u0644\u062A\u0627\u0698 \u0628\u0627\u0644\u0627 \u0641\u0634\u0627\u0631 \u0628\u06CC\u0634\u062A\u0631\u06CC \u0628\u0647\u0634 \u0645\u06CC\u0627\u0631\u0647. \u062A\u0648\u06CC \u062C\u062F\u0648\u0644 Battery University\u060C \u0628\u0627\u062A\u0631\u06CC\u200C\u0627\u06CC \u06A9\u0647 \u06CC\u06A9 \u0633\u0627\u0644 \u062A\u0648\u06CC \u06F2\u06F5 \u062F\u0631\u062C\u0647 \u0628\u0627 \u0634\u0627\u0631\u0698 \u06F4\u06F0\u066A \u0646\u06AF\u0647\u200C\u062F\u0627\u0631\u06CC \u0634\u062F\u0647 \u062D\u062F\u0648\u062F \u06F9\u06F6\u066A \u0638\u0631\u0641\u06CC\u062A\u0634 \u0631\u0648 \u062D\u0641\u0638 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0628\u0627 \u0634\u0627\u0631\u0698 \u06F1\u06F0\u06F0\u066A \u062D\u062F\u0648\u062F \u06F8\u06F0\u066A. \xAB\u0642\u0627\u0639\u062F\u0647\u200C\u06CC \u06F2\u06F0 \u062A\u0627 \u06F8\u06F0 \u062F\u0631\u0635\u062F\xBB \u06CC\u0647 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0633\u0631\u0627\u0646\u06AF\u0634\u062A\u06CC\u0647 \u06A9\u0647 \u0627\u0632 \u0647\u0645\u06CC\u0646 \u0627\u0635\u0644 \u0645\u06CC\u200C\u0622\u062F. \u0641\u0642\u0637 \u06CC\u0627\u062F\u062A\u0648\u0646 \u0628\u0627\u0634\u0647 \u0634\u0627\u0631\u0698 \u062C\u0632\u0626\u06CC \u0638\u0631\u0641\u06CC\u062A \u0642\u0627\u0628\u0644\u200C\u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0631\u0648 \u0647\u0645 \u06A9\u0645 \u0645\u06CC\u200C\u06A9\u0646\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_bat_h4",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06AF\u0631\u0645\u0627 \u0686\u0642\u062F\u0631 \u0645\u0647\u0645\u0647\u061F"
        },
        {
          id: "blk_bat_p5",
          schemaVersion: 1,
          type: "paragraph",
          html: "Battery University \u062F\u0645\u0627\u06CC \u0628\u0627\u0644\u0627\u06CC \u06F3\u06F0 \u062F\u0631\u062C\u0647 \u0631\u0648 \u0628\u0631\u0627\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \xAB\u062F\u0645\u0627\u06CC \u0628\u0627\u0644\u0627\xBB \u062D\u0633\u0627\u0628 \u0645\u06CC\u200C\u06A9\u0646\u0647. \u0628\u0631\u0627\u06CC \u0647\u0645\u06CC\u0646 \u06AF\u062C\u062A \u0631\u0648 \u062A\u0648\u06CC \u062A\u0627\u0628\u0633\u062A\u0627\u0646 \u067E\u0634\u062A \u0634\u06CC\u0634\u0647\u200C\u06CC \u0645\u0627\u0634\u06CC\u0646 \u06CC\u0627 \u0632\u06CC\u0631 \u0622\u0641\u062A\u0627\u0628 \u062C\u0627 \u0646\u0630\u0627\u0631\u06CC\u062F\u060C \u0645\u062E\u0635\u0648\u0635\u0627\u064B \u0648\u0642\u062A\u06CC \u0634\u0627\u0631\u0698\u0634 \u06A9\u0627\u0645\u0644\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_bat_h5",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0634\u0627\u0631\u0698\u0631 \u0633\u0631\u06CC\u0639 \u06CC\u0627 \u0645\u0639\u0645\u0648\u0644\u06CC\u061F"
        },
        {
          id: "blk_bat_p6",
          schemaVersion: 1,
          type: "paragraph",
          html: "Battery University \u0627\u0634\u0627\u0631\u0647 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u062C\u0631\u06CC\u0627\u0646 \u0632\u06CC\u0627\u062F \u0647\u0645 \u0631\u0648\u06CC \u0639\u0645\u0631 \u0628\u0627\u062A\u0631\u06CC \u0627\u062B\u0631 \u0645\u06CC\u200C\u0630\u0627\u0631\u0647. \u0634\u0627\u0631\u0698\u0631 \u0648 \u06A9\u0627\u0628\u0644\u06CC \u0631\u0648 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F \u06A9\u0647 \u062F\u0641\u062A\u0631\u0686\u0647\u200C\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u0645\u06CC\u200C\u06A9\u0646\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_bat_callout",
          schemaVersion: 1,
          type: "callout",
          intent: "tip",
          title: "\u062E\u0644\u0627\u0635\u0647\u200C\u06CC \u0639\u0645\u0644\u06CC",
          text: "\u06AF\u062C\u062A \u0631\u0648 \u062E\u0646\u06A9 \u0646\u06AF\u0647 \u062F\u0627\u0631\u06CC\u062F\u060C \u062A\u0648\u06CC \u06AF\u0631\u0645\u0627 \u0634\u0627\u0631\u0698 \u06A9\u0627\u0645\u0644 \u0631\u0647\u0627 \u0646\u06A9\u0646\u06CC\u062F \u0648 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A \u0628\u0627\u062A\u0631\u06CC \u0631\u0648 \u062A\u0627 \u0635\u0641\u0631 \u0628\u06CC\u0627\u0631\u06CC\u062F. \u0627\u06CC\u0646 \u062A\u0648\u0635\u06CC\u0647\u200C\u0647\u0627 \u06A9\u0644\u06CC\u0647 \u0648 \u0639\u062F\u062F \u0686\u0631\u062E\u0647\u200C\u06CC \u0634\u0627\u0631\u0698 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0645\u0627 \u0631\u0648 \u0646\u0645\u06CC\u200C\u06AF\u0647."
        },
        {
          id: "blk_prod3",
          schemaVersion: 1,
          type: "product_card",
          productId: "prod_ported_shaker"
        },
        {
          id: "blk_bat_src",
          schemaVersion: 1,
          type: "list",
          ordered: false,
          items: [
            "\u0645\u0646\u0628\u0639: Battery University \u2014 BU-808: How to Prolong Lithium-based Batteries (batteryuniversity.com)"
          ]
        }
      ]
    },
    // 4. Static Page: About Us
    {
      id: "doc_page_about",
      kind: "page",
      slug: "about-us",
      title: "\u062F\u0631\u0628\u0627\u0631\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u062F\u0631\u0628\u0627\u0631\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 | \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647",
      seoDescription: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647\u061B \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0631\u0648\u0634\u0646.",
      noindex: false,
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_ab1",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u062A\u0648\u06CC \u0628\u0627\u0632\u0627\u0631 \u06AF\u062C\u062A\u060C \u0639\u062F\u062F \u0648 \u0627\u062F\u0639\u0627\u06CC \u06CC\u0647 \u0645\u062F\u0644 \u0627\u0632 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647\u06CC \u0628\u0647 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u062F\u06CC\u06AF\u0647 \u062E\u06CC\u0644\u06CC \u0641\u0631\u0642 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627 \u06A9\u0645\u062A\u0631 \u06AF\u0641\u062A\u0647 \u0645\u06CC\u200C\u0634\u0646. \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0631\u0648 \u0628\u0627 \u06CC\u0647 \u0642\u0648\u0644 \u0633\u0627\u062F\u0647 \u0634\u0631\u0648\u0639 \u06A9\u0631\u062F\u06CC\u0645: \u0686\u06CC\u0632\u06CC \u0646\u0646\u0648\u06CC\u0633\u06CC\u0645 \u06A9\u0647 \u0646\u062A\u0648\u0646\u06CC\u0645 \u067E\u0634\u062A\u0634 \u0628\u0627\u06CC\u0633\u062A\u06CC\u0645.",
          colorToken: "default"
        },
        {
          id: "blk_ab1b",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0633\u0647 \u0686\u06CC\u0632 \u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645: \u0686\u0647 \u0645\u0634\u06A9\u0644\u06CC \u0631\u0648 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0628\u0647 \u0686\u0647 \u06A9\u0633\u06CC \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628 \u0646\u06CC\u0633\u062A. \u0627\u06AF\u0647 \u0639\u062F\u062F\u06CC \u0631\u0648 \u0646\u062A\u0648\u0646\u06CC\u0645 \u0646\u0634\u0648\u0646 \u0628\u062F\u06CC\u0645\u060C \u0646\u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645\u0634.",
          colorToken: "default"
        },
        {
          id: "blk_ab_h1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u0633\u0647 \u062A\u0639\u0647\u062F \u0645\u0627"
        },
        {
          id: "blk_ab_list",
          schemaVersion: 1,
          type: "list",
          ordered: true,
          items: [
            "\u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647: \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0628\u062E\u0634 \xAB\u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A\xBB \u062F\u0627\u0631\u0647.",
            "\u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0634\u0641\u0627\u0641: \u0645\u0647\u0644\u062A \u0648 \u0634\u0631\u0627\u06CC\u0637 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062C\u062F\u0627 \u0646\u0648\u0634\u062A\u0647 \u0645\u06CC\u200C\u0634\u0647 \u0648 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0645\u06CC\u200C\u0628\u06CC\u0646\u06CC\u062F\u0634.",
            "\u062D\u062F\u0627\u0642\u0644 \u0627\u0637\u0644\u0627\u0639\u0627\u062A: \u0641\u0642\u0637 \u0686\u06CC\u0632\u06CC \u0631\u0648 \u0646\u06AF\u0647 \u0645\u06CC\u200C\u062F\u0627\u0631\u06CC\u0645 \u06A9\u0647 \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0644\u0627\u0632\u0645\u0647 \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0634\u0645\u0627 \u0631\u0648 \u0628\u0647 \u0634\u062E\u0635 \u062B\u0627\u0644\u062B \u0646\u0645\u06CC\u200C\u062F\u06CC\u0645."
          ]
        },
        {
          id: "blk_ab2",
          schemaVersion: 1,
          type: "callout",
          intent: "info",
          title: "\u0631\u06CC\u0634\u0647\u200C\u06CC \u0646\u0627\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
          text: "\u0646\u0627\u0645 \xAB\u06AF\u064F\u0631\u062F\u06CC\u0647\xBB \u0627\u0632 \u0631\u0648\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u06A9\u0647\u0646 \u0627\u06CC\u0631\u0627\u0646\u06CC \u06AF\u0631\u0641\u062A\u0647 \u0634\u062F\u0647 \u0648 \u06CC\u0627\u062F \u0628\u0627\u0646\u0648\u06CC\u06CC \u062F\u0644\u0627\u0648\u0631 \u0631\u0648 \u0632\u0646\u062F\u0647 \u0646\u06AF\u0647 \u0645\u06CC\u200C\u062F\u0627\u0631\u0647\u061B \u0646\u0634\u0648\u0646\u0647\u200C\u06CC \u0627\u0633\u062A\u0648\u0627\u0631\u06CC \u0648 \u0631\u0627\u0633\u062A\u06AF\u0648\u06CC\u06CC \u06A9\u0647 \u0645\u06CC\u200C\u062E\u0648\u0627\u06CC\u0645 \u062A\u0648\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u0648 \u0645\u0639\u0631\u0641\u06CC \u06A9\u0627\u0644\u0627 \u0647\u0645 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u06CC\u0645. \u0633\u0624\u0627\u0644 \u06CC\u0627 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F\u06CC \u062F\u0627\u0631\u06CC\u062F\u061F \u0627\u0632 \u0635\u0641\u062D\u0647\u200C\u06CC \u062A\u0645\u0627\u0633 \u0628\u0627 \u0645\u0627 \u067E\u06CC\u0627\u0645 \u0628\u062F\u06CC\u062F."
        }
      ]
    },
    // 5. Merged Static Page: Terms, Purchase Policy & FAQ
    {
      id: "doc_page_faq",
      kind: "page",
      slug: "faq",
      title: "\u0642\u0648\u0627\u0646\u06CC\u0646 \u062E\u0631\u06CC\u062F \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u0642\u0648\u0627\u0646\u06CC\u0646\u060C \u0634\u0631\u0627\u06CC\u0637 \u062E\u0631\u06CC\u062F \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoDescription: "\u0642\u0648\u0627\u0646\u06CC\u0646 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u06A9\u0627\u0644\u0627\u060C \u062D\u0642\u0648\u0642 \u062E\u0631\u06CC\u062F\u0627\u0631 \u0628\u0631 \u0627\u0633\u0627\u0633 \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 (\u0645\u0648\u0627\u062F \u06F3\u06F3\u060C \u06F3\u06F7\u060C \u06F3\u06F8 \u0648 \u06F4\u06F2)\u060C \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u06A9 \u0648 \u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632 \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644 \u06AF\u064F\u0631\u062F\u06CC\u0647.",
      noindex: false,
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_t1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F1. \u0642\u0648\u0627\u0646\u06CC\u0646 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636"
        },
        {
          id: "blk_t2",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0645\u0647\u0644\u062A \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u0647\u0645\u0648\u0646 \u0645\u062D\u0635\u0648\u0644 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647. \u0627\u06AF\u0647 \u062A\u0648\u06CC \u0627\u0648\u0646 \u0645\u0647\u0644\u062A \u0646\u0642\u0635 \u0641\u0646\u06CC \u067E\u06CC\u062F\u0627 \u0634\u062F\u060C \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0627 \u06CC\u0647 \u06A9\u0627\u0644\u0627\u06CC \u0646\u0648 \u0648 \u0622\u06A9\u0628\u0646\u062F \u062A\u0639\u0648\u06CC\u0636 \u0645\u06CC\u200C\u0634\u0647. \u0622\u0633\u06CC\u0628 \u0646\u0627\u0634\u06CC \u0627\u0632 \u0636\u0631\u0628\u0647\u200C\u06CC \u0634\u062F\u06CC\u062F\u060C \u0633\u0642\u0648\u0637 \u062F\u0631 \u0622\u0628 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0622\u062F\u0627\u067E\u062A\u0648\u0631 \u0641\u0633\u062A\u200C\u0634\u0627\u0631\u0698 \u063A\u06CC\u0631\u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u0634\u0627\u0645\u0644 \u062A\u0639\u0648\u06CC\u0636 \u0646\u06CC\u0633\u062A.",
          colorToken: "default"
        },
        {
          id: "blk_te1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F2. \u062D\u0642\u0648\u0642 \u0645\u0635\u0631\u0641\u200C\u06A9\u0646\u0646\u062F\u0647 \u0645\u0637\u0627\u0628\u0642 \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0627\u06CC\u0631\u0627\u0646 (\u0645\u0635\u0648\u0628 \u06F1\u06F3\u06F8\u06F2)"
        },
        {
          id: "blk_te2",
          schemaVersion: 1,
          type: "list",
          ordered: false,
          items: [
            "\u0634\u0641\u0627\u0641\u06CC\u062A \u067E\u06CC\u0634 \u0627\u0632 \u0645\u0639\u0627\u0645\u0644\u0647 (\u0645\u0648\u0627\u062F \u06F3\u06F3 \u0648 \u06F3\u06F4): \u0645\u0634\u062E\u0635\u0627\u062A \u0641\u0646\u06CC\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u060C \u0642\u06CC\u0645\u062A \u0646\u0647\u0627\u06CC\u06CC \u0648 \u0647\u0632\u06CC\u0646\u0647\u200C\u06CC \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0634 \u0627\u0632 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634 \u062F\u0631 \u0635\u0641\u062D\u0647\u200C\u06CC \u0645\u062D\u0635\u0648\u0644 \u0627\u0639\u0644\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.",
            "\u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u06F7 \u0631\u0648\u0632\u0647 (\u0645\u0648\u0627\u062F \u06F3\u06F7 \u0648 \u06F3\u06F8): \u062F\u0631 \u062E\u0631\u06CC\u062F\u0647\u0627\u06CC \u063A\u06CC\u0631\u062D\u0636\u0648\u0631\u06CC\u060C \u0645\u0635\u0631\u0641\u200C\u06A9\u0646\u0646\u062F\u0647 \u0627\u0632 \u0632\u0645\u0627\u0646 \u062A\u062D\u0648\u06CC\u0644 \u06A9\u0627\u0644\u0627 \u062A\u0627 \u06F7 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u0642\u0627\u0646\u0648\u0646\u06CC \u062F\u0627\u0631\u062F \u0648 \u067E\u0633 \u0627\u0632 \u0628\u0627\u0632\u06AF\u0634\u062A \u06A9\u0627\u0644\u0627 \u0628\u0627 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0633\u0627\u0644\u0645\u060C \u0645\u0628\u0644\u063A \u0639\u0648\u062F\u062A \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F.",
            "\u0645\u0648\u0627\u0631\u062F \u0627\u0633\u062A\u062B\u0646\u0627\u06CC \u0642\u0627\u0646\u0648\u0646\u06CC (\u0645\u0627\u062F\u0647 \u06F4\u06F2): \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u0634\u062E\u0635\u06CC\u200C\u0633\u0627\u0632\u06CC\u200C\u0634\u062F\u0647 \u06CC\u0627 \u0627\u0642\u0644\u0627\u0645 \u0628\u0647\u062F\u0627\u0634\u062A\u06CC \u0648 \u0645\u0631\u0627\u0642\u0628\u062A\u06CC \u067E\u0644\u0645\u067E\u200C\u0634\u062F\u0647 \u06A9\u0647 \u067E\u0633 \u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u0628\u0627\u0632 \u0634\u062F\u0647 \u0628\u0627\u0634\u0646\u062F\u060C \u0645\u0634\u0645\u0648\u0644 \u0627\u0633\u062A\u062B\u0646\u0627\u06CC \u0642\u0627\u0646\u0648\u0646\u06CC \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u0647\u0633\u062A\u0646\u062F."
          ]
        },
        {
          id: "blk_t3",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F3. \u0634\u0631\u0627\u06CC\u0637 \u0627\u0631\u0633\u0627\u0644 \u0648 \u0632\u0645\u0627\u0646 \u062A\u062D\u0648\u06CC\u0644"
        },
        {
          id: "blk_t4",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u062A\u0647\u0631\u0627\u0646 \u0627\u06AF\u0647 \u062A\u0627 \u0633\u0627\u0639\u062A \u06F1\u06F5 \u062B\u0628\u062A \u0628\u0634\u0646\u060C \u0647\u0645\u0648\u0646 \u0631\u0648\u0632 \u06CC\u0627 \u062D\u062F\u0627\u06A9\u062B\u0631 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u0628\u0639\u062F \u0628\u0627 \u0647\u0645\u0627\u0647\u0646\u06AF\u06CC \u0648 \u067E\u06CC\u06A9 \u062A\u062D\u0648\u06CC\u0644 \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0646. \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u0634\u0647\u0631\u0633\u062A\u0627\u0646 \u0638\u0631\u0641 \u06F2\u06F4 \u0633\u0627\u0639\u062A \u06A9\u0627\u0631\u06CC \u0628\u0627 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0686\u0646\u062F\u0644\u0627\u06CC\u0647 \u0628\u0647 \u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u0645\u06CC\u200C\u0634\u0646 \u0648 \u06A9\u062F \u0631\u0647\u06AF\u06CC\u0631\u06CC \u067E\u06CC\u0627\u0645\u06A9 \u0645\u06CC\u200C\u0634\u0647 (\u0645\u0639\u0645\u0648\u0644\u0627\u064B \u06F2 \u062A\u0627 \u06F4 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u0628\u0639\u062F \u0645\u06CC\u200C\u0631\u0633\u0646).",
          colorToken: "default"
        },
        {
          id: "blk_t5",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F4. \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u062A\u0631\u0627\u06A9\u0646\u0634"
        },
        {
          id: "blk_t6",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u067E\u0631\u062F\u0627\u062E\u062A \u0627\u0632 \u062F\u0631\u06AF\u0627\u0647 \u0634\u0627\u067E\u0631\u06A9\u06CC \u0648 \u0628\u0627 \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC TLS \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0647. \u0627\u06AF\u0647 \u0634\u0628\u06A9\u0647 \u06CC\u0627 \u062F\u0631\u06AF\u0627\u0647 \u0645\u0634\u06A9\u0644 \u062F\u0627\u0634\u062A\u060C \u0641\u06CC\u0634 \u06A9\u0627\u0631\u062A\u200C\u0628\u0647\u200C\u06A9\u0627\u0631\u062A \u0628\u0627 \u0646\u0638\u0627\u0631\u062A \u0627\u067E\u0631\u0627\u062A\u0648\u0631 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_t7",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F5. \u0627\u0646\u0635\u0631\u0627\u0641 \u0642\u0628\u0644 \u0627\u0632 \u0627\u0631\u0633\u0627\u0644"
        },
        {
          id: "blk_t8",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0627\u06AF\u0647 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u0648\u062C \u0628\u0633\u062A\u0647 \u0627\u0632 \u0627\u0646\u0628\u0627\u0631 \u0645\u0646\u0635\u0631\u0641 \u0628\u0634\u06CC\u062F\u060C \u06A9\u0644 \u0645\u0628\u0644\u063A \u062D\u062F\u0627\u06A9\u062B\u0631 \u06F2\u06F4 \u0633\u0627\u0639\u062A \u06A9\u0627\u0631\u06CC \u0628\u0639\u062F \u0628\u0647 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u0634\u0628\u0627\u06CC \u0645\u0628\u062F\u0623 \u0628\u0631\u0645\u06CC\u200C\u06AF\u0631\u062F\u0647.",
          colorToken: "default"
        },
        {
          id: "blk_f3",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F6. \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0628\u0647 \u0631\u0627\u06CC\u0627\u0646\u0647 \u0646\u06CC\u0627\u0632 \u062F\u0627\u0631\u0647\u061F"
        },
        {
          id: "blk_f3b",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0646\u0647. \u0627\u0646\u062F\u0631\u0648\u06CC\u062F\u060C \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC \u0648 \u0628\u0644\u0648\u062A\u0648\u062B \u062F\u0627\u062E\u0644\u0634\u0647. \u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0647\u0627\u06CC\u06CC \u0645\u062B\u0644 \u06CC\u0648\u062A\u06CC\u0648\u0628 \u0648 \u0641\u06CC\u0644\u06CC\u0645\u0648 \u0631\u0648 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0631\u0648\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u0627\u062C\u0631\u0627 \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0635\u0641\u062D\u0647\u200C\u06CC \u06AF\u0648\u0634\u06CC \u0631\u0648 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0631\u0648\u06CC \u062F\u06CC\u0648\u0627\u0631 \u0645\u06CC\u200C\u0627\u0646\u062F\u0627\u0632\u06CC\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_f4",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F7. \u062A\u0645\u0627\u0633 \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0648 \u0646\u0634\u0627\u0646\u06CC \u062F\u0641\u062A\u0631"
        },
        {
          id: "blk_f4b",
          schemaVersion: 1,
          type: "callout",
          intent: "tip",
          title: "\u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u0633\u062A\u0642\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
          text: "\u062A\u0644\u0641\u0646 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC: \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 (\u0634\u0646\u0628\u0647 \u062A\u0627 \u0686\u0647\u0627\u0631\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F9\u060C \u067E\u0646\u062C\u200C\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F4) | \u0627\u06CC\u0645\u06CC\u0644: support@gordiyeh.ir | \u0646\u0634\u0627\u0646\u06CC: \u062A\u0647\u0631\u0627\u0646\u060C \u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC"
        }
      ]
    },
    // 6. Static Page: Contact
    {
      id: "doc_page_contact",
      kind: "page",
      slug: "contact",
      title: "\u062A\u0645\u0627\u0633 \u0628\u0627 \u0645\u0627",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u062A\u0645\u0627\u0633 \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647 | \u062A\u0644\u0641\u0646\u060C \u0646\u0634\u0627\u0646\u06CC \u0648 \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645",
      seoDescription: "\u062A\u0644\u0641\u0646 \u062A\u0645\u0627\u0633 \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0\u060C \u0646\u0634\u0627\u0646\u06CC \u062F\u0641\u062A\u0631 \u062A\u0647\u0631\u0627\u0646 (\u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC)\u060C \u0627\u06CC\u0645\u06CC\u0644 \u0648 \u0641\u0631\u0645 \u062A\u0645\u0627\u0633 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647.",
      noindex: false,
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_c1",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0633\u0624\u0627\u0644 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u062F\u0627\u0631\u06CC\u062F\u060C \u0633\u0641\u0627\u0631\u0634\u062A\u0648\u0646 \u0631\u0648 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0645\u06CC\u200C\u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0628\u0639\u062F \u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u0645\u0634\u06A9\u0644\u06CC \u067E\u06CC\u0634 \u0627\u0648\u0645\u062F\u0647\u061F \u0627\u0632 \u0631\u0627\u0647\u200C\u0647\u0627\u06CC \u0632\u06CC\u0631 \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u0628\u0627 \u0645\u0627 \u062F\u0631 \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627\u0634\u06CC\u062F:",
          colorToken: "default"
        },
        {
          id: "blk_c2",
          schemaVersion: 1,
          type: "list",
          ordered: false,
          items: [
            "\u062A\u0644\u0641\u0646 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC: \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 (\u0634\u0646\u0628\u0647 \u062A\u0627 \u0686\u0647\u0627\u0631\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F9\u060C \u067E\u0646\u062C\u200C\u0634\u0646\u0628\u0647 \u06F9 \u062A\u0627 \u06F1\u06F4)",
            "\u0646\u0634\u0627\u0646\u06CC \u062F\u0641\u062A\u0631: \u062A\u0647\u0631\u0627\u0646\u060C \u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC",
            "\u0627\u06CC\u0645\u06CC\u0644: support@gordiyeh.ir",
            "\u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u0627\u062C\u062A\u0645\u0627\u0639\u06CC (\u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645\u060C \u062A\u0644\u06AF\u0631\u0627\u0645 \u0648 \u0627\u06CC\u062A\u0627): \u0628\u0647\u200C\u0632\u0648\u062F\u06CC (Coming Soon)"
          ]
        }
      ]
    },
    // 8. Static Page: Privacy
    {
      id: "doc_page_privacy",
      kind: "page",
      slug: "privacy",
      title: "\u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoDescription: "\u0633\u06CC\u0627\u0633\u062A \u062D\u0641\u0627\u0638\u062A \u0627\u0632 \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0634\u062E\u0635\u06CC \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0628\u0631 \u0645\u0628\u0646\u0627\u06CC \u0634\u0641\u0627\u0641\u06CC\u062A \u06A9\u0627\u0645\u0644\u060C \u062D\u062F\u0627\u0642\u0644\u200C\u0633\u0627\u0632\u06CC \u062F\u0627\u062F\u0647 \u0648 \u0627\u0644\u0632\u0627\u0645\u0627\u062A \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0627\u06CC\u0631\u0627\u0646 (\u0645\u0635\u0648\u0628 \u06F1\u06F3\u06F8\u06F2).",
      noindex: false,
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_pr1",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F1. \u0627\u0635\u0648\u0644 \u06A9\u0644\u06CC \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0645\u0648\u0631\u062F \u0646\u06CC\u0627\u0632 \u0628\u0631\u0627\u06CC \u067E\u0631\u062F\u0627\u0632\u0634 \u0633\u0641\u0627\u0631\u0634"
        },
        {
          id: "blk_pr2",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u06AF\u064F\u0631\u062F\u06CC\u0647 \u0628\u0627 \u062A\u0623\u06A9\u06CC\u062F \u0628\u0631 \u0627\u062D\u062A\u0631\u0627\u0645\u06CC \u06A9\u0647 \u0628\u0631\u0627\u06CC \u062D\u0631\u06CC\u0645 \u0634\u062E\u0635\u06CC \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0642\u0627\u0626\u0644 \u0627\u0633\u062A\u060C \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F\u060C \u062B\u0628\u062A \u062F\u06CC\u062F\u06AF\u0627\u0647 \u06CC\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0627\u0645\u06A9\u0627\u0646\u0627\u062A \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u062A\u0646\u0647\u0627 \u0627\u0637\u0644\u0627\u0639\u0627\u062A\u06CC \u0631\u0627 \u062F\u0631\u06CC\u0627\u0641\u062A \u0645\u06CC\u200C\u06A9\u0646\u062F \u06A9\u0647 \u0628\u0631\u0627\u06CC \u067E\u0631\u062F\u0627\u0632\u0634 \u0627\u06CC\u0645\u0646\u060C \u0635\u062F\u0648\u0631 \u0641\u0627\u06A9\u062A\u0648\u0631 \u0631\u0633\u0645\u06CC \u0648 \u0627\u0631\u0633\u0627\u0644 \u0633\u0641\u0627\u0631\u0634 \u0636\u0631\u0648\u0631\u06CC \u0627\u0633\u062A. \u062F\u0631\u062C \u0646\u0627\u0645\u060C \u06A9\u062F \u0645\u0644\u06CC\u060C \u0646\u0634\u0627\u0646\u06CC \u062F\u0642\u06CC\u0642\u060C \u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633 \u0648 \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0645\u0637\u0627\u0628\u0642 \u0628\u0627 \u0627\u0644\u0632\u0627\u0645\u0627\u062A \u0642\u0627\u0646\u0648\u0646\u06CC \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0648 \u062C\u0644\u0648\u06AF\u06CC\u0631\u06CC \u0627\u0632 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u063A\u06CC\u0631\u0648\u0627\u0642\u0639\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A \u0648 \u062A\u0645\u0627\u0645 \u0645\u06A9\u0627\u062A\u0628\u0627\u062A \u0631\u0633\u0645\u06CC \u0648 \u0627\u0637\u0644\u0627\u0639\u200C\u0631\u0633\u0627\u0646\u06CC \u0648\u0636\u0639 \u0633\u0641\u0627\u0631\u0634 \u0635\u0631\u0641\u0627\u064B \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0647\u0645\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647 \u062A\u0644\u0641\u0646 \u0648 \u0627\u06CC\u0645\u06CC\u0644 \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u067E\u0631\u0648\u0641\u0627\u06CC\u0644 \u0634\u0645\u0627 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_pr3",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F2. \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634 \u0628\u0631\u0627\u06CC \u062A\u062D\u0648\u06CC\u0644 \u0628\u0647 \u0634\u062E\u0635 \u062F\u06CC\u06AF\u0631"
        },
        {
          id: "blk_pr4",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u062F\u0631\u062C \u0622\u062F\u0631\u0633\u060C \u0627\u06CC\u0645\u06CC\u0644 \u0648 \u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633\u200C\u0647\u0627\u06CC \u0647\u0645\u0631\u0627\u0647 \u0648 \u062B\u0627\u0628\u062A \u062A\u0648\u0633\u0637 \u06A9\u0627\u0631\u0628\u0631 \u0628\u0647 \u0645\u0646\u0632\u0644\u0647\u200C\u06CC \u062A\u0623\u06CC\u06CC\u062F \u0635\u062D\u062A \u0622\u0646\u200C\u0647\u0627\u0633\u062A. \u0647\u0645\u0686\u0646\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u0646\u0627\u0645\u060C \u0646\u0634\u0627\u0646\u06CC \u0648 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u0634\u062E\u0635 \u062F\u06CC\u06AF\u0631\u06CC \u0631\u0627 \u0635\u0631\u0641\u0627\u064B \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u06AF\u06CC\u0631\u0646\u062F\u0647\u200C\u06CC \u0645\u0631\u0633\u0648\u0644\u0647 \u062B\u0628\u062A \u06A9\u0646\u0646\u062F \u0648 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0627\u0632 \u0622\u0646 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0646\u0647\u0627 \u0628\u0631\u0627\u06CC \u062A\u062D\u0648\u06CC\u0644 \u0647\u0645\u0627\u0646 \u0633\u0641\u0627\u0631\u0634 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u062E\u0648\u0627\u0647\u062F \u06A9\u0631\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_pr5",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F3. \u0627\u0646\u0637\u0628\u0627\u0642 \u0628\u0627 \u0642\u0627\u0646\u0648\u0646 \u062A\u062C\u0627\u0631\u062A \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 \u0627\u06CC\u0631\u0627\u0646 (\u0645\u0635\u0648\u0628 \u06F1\u06F3\u06F8\u06F2)"
        },
        {
          id: "blk_pr6",
          schemaVersion: 1,
          type: "list",
          ordered: false,
          items: [
            "\u0634\u0641\u0627\u0641\u06CC\u062A \u067E\u06CC\u0634 \u0627\u0632 \u0645\u0639\u0627\u0645\u0644\u0647 (\u0645\u0648\u0627\u062F \u06F3\u06F3 \u0648 \u06F3\u06F4): \u0645\u0634\u062E\u0635\u0627\u062A \u0647\u0648\u06CC\u062A\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 (\u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 | \u062A\u0647\u0631\u0627\u0646\u060C \u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC | support@gordiyeh.ir)\u060C \u0642\u06CC\u0645\u062A \u0646\u0647\u0627\u06CC\u06CC \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u06A9\u0627\u0644\u0627 \u067E\u06CC\u0634 \u0627\u0632 \u062A\u0623\u06CC\u06CC\u062F \u0633\u0641\u0627\u0631\u0634 \u0627\u0639\u0644\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.",
            "\u0645\u062D\u0631\u0645\u0627\u0646\u06AF\u06CC \u062F\u0627\u062F\u0647\u200C\u0647\u0627 \u0648 \u0639\u062F\u0645 \u0648\u0627\u06AF\u0630\u0627\u0631\u06CC (\u0645\u0648\u0627\u062F \u06F5\u06F8 \u0648 \u06F5\u06F9): \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0647\u0648\u06CC\u062A\u06CC \u0648 \u0633\u0648\u0627\u0628\u0642 \u0633\u0641\u0627\u0631\u0634 \u0634\u0645\u0627 \u0628\u0647 \u0647\u06CC\u0686 \u0634\u062E\u0635 \u06CC\u0627 \u0634\u0631\u06A9\u062A \u062B\u0627\u0644\u062B\u06CC\u060C \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u06CC\u0627 \u067E\u0646\u0644\u200C\u0647\u0627\u06CC \u067E\u06CC\u0627\u0645\u06A9 \u0627\u0646\u0628\u0648\u0647 \u0641\u0631\u0648\u062E\u062A\u0647 \u06CC\u0627 \u0648\u0627\u06AF\u0630\u0627\u0631 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F\u061B \u0645\u06AF\u0631 \u0628\u0647 \u062D\u06A9\u0645 \u0645\u0631\u062C\u0639 \u0635\u0627\u0644\u062D \u0642\u0636\u0627\u06CC\u06CC.",
            "\u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u0642\u0627\u0646\u0648\u0646\u06CC (\u0645\u0648\u0627\u062F \u06F3\u06F7\u060C \u06F3\u06F8 \u0648 \u06F4\u06F2): \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0631\u0627\u06A9\u0646\u0634 \u0648 \u062A\u062D\u0648\u06CC\u0644 \u0628\u0631\u0627\u06CC \u062A\u0636\u0645\u06CC\u0646 \u062D\u0642 \u0627\u0646\u0635\u0631\u0627\u0641 \u06F7 \u0631\u0648\u0632\u0647 (\u0628\u0647\u200C\u062C\u0632 \u0627\u0633\u062A\u062B\u0646\u0627\u0626\u0627\u062A \u0642\u0627\u0646\u0648\u0646\u06CC \u0645\u0627\u062F\u0647 \u06F4\u06F2 \u0646\u0638\u06CC\u0631 \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u0634\u062E\u0635\u06CC\u200C\u0633\u0627\u0632\u06CC\u200C\u0634\u062F\u0647 \u06CC\u0627 \u067E\u0644\u0645\u067E \u0628\u0647\u062F\u0627\u0634\u062A\u06CC \u0628\u0627\u0632\u0634\u062F\u0647) \u0648 \u062E\u062F\u0645\u0627\u062A \u067E\u0633 \u0627\u0632 \u0641\u0631\u0648\u0634 \u0646\u06AF\u0647\u062F\u0627\u0631\u06CC \u0645\u06CC\u200C\u0634\u0648\u062F."
          ]
        },
        {
          id: "blk_pr7",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F4. \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0641\u0646\u06CC\u060C \u0628\u062F\u0648\u0646 \u0631\u062F\u06CC\u0627\u0628\u06CC \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u0648 \u0646\u0634\u0633\u062A\u200C\u0647\u0627\u06CC \u0627\u0645\u0646"
        },
        {
          id: "blk_pr8",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0627\u0632 \u0627\u0633\u06A9\u0631\u06CC\u067E\u062A \u06CC\u0627 \u067E\u06CC\u06A9\u0633\u0644 \u0631\u062F\u06CC\u0627\u0628 \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u0634\u062E\u0635 \u062B\u0627\u0644\u062B \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0646\u0645\u06CC\u200C\u06A9\u0646\u06CC\u0645 \u0648 \u0631\u0641\u062A\u0627\u0631 \u0634\u0645\u0627 \u0631\u0627 \u062F\u0631 \u0648\u0628\u200C\u0633\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u062F\u06CC\u06AF\u0631 \u062F\u0646\u0628\u0627\u0644 \u0646\u0645\u06CC\u200C\u06A9\u0646\u06CC\u0645. \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0641\u0646\u06CC \u062D\u062F\u0627\u0642\u0644\u06CC (\u0645\u0627\u0646\u0646\u062F \u06AF\u0632\u0627\u0631\u0634 \u062E\u0637\u0627 \u0648 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0646\u0645\u0627\u06CC\u0634) \u062A\u0646\u0647\u0627 \u0628\u0631\u0627\u06CC \u0628\u0647\u0628\u0648\u062F \u067E\u0627\u06CC\u062F\u0627\u0631\u06CC \u0633\u0627\u06CC\u062A \u06A9\u0627\u0631\u0628\u0631\u062F \u062F\u0627\u0631\u062F \u0648 \u062A\u0648\u06A9\u0646\u200C\u0647\u0627\u06CC \u0648\u0631\u0648\u062F \u067E\u0633 \u0627\u0632 \u0627\u0646\u0642\u0636\u0627 \u06CC\u0627 \u062E\u0631\u0648\u062C \u0628\u0627\u0637\u0644 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_pr9",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F5. \u0627\u0645\u0646\u06CC\u062A \u067E\u0631\u062F\u0627\u062E\u062A \u0628\u0627\u0646\u06A9\u06CC (\u0634\u0627\u067E\u0631\u06A9) \u0648 \u0639\u062F\u0645 \u0630\u062E\u06CC\u0631\u0647 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u062A"
        },
        {
          id: "blk_pr10",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0647\u0627\u06CC \u0622\u0646\u0644\u0627\u06CC\u0646 \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u0627\u0632 \u0637\u0631\u06CC\u0642 \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0634\u0627\u067E\u0631\u06A9\u06CC \u0628\u0627 \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC SSL/TLS \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F. \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0631\u0645\u0632 \u062F\u0648\u0645\u060C CVV2\u060C \u062A\u0627\u0631\u06CC\u062E \u0627\u0646\u0642\u0636\u0627 \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u06A9\u0627\u0645\u0644 \u06A9\u0627\u0631\u062A \u0628\u0627\u0646\u06A9\u06CC \u0634\u0645\u0627 \u0631\u0627 \u062F\u0631\u06CC\u0627\u0641\u062A \u06CC\u0627 \u0630\u062E\u06CC\u0631\u0647 \u0646\u0645\u06CC\u200C\u06A9\u0646\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_pr11",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F6. \u062D\u0642\u0648\u0642 \u06A9\u0627\u0631\u0628\u0631: \u0627\u0635\u0644\u0627\u062D \u0648 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062D\u0630\u0641 \u0633\u0648\u0627\u0628\u0642"
        },
        {
          id: "blk_pr12",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u0647\u0631 \u0632\u0645\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0627\u0632 \u067E\u0646\u0644 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0645\u0627\u0633 \u0648 \u0622\u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u062E\u0648\u062F \u0631\u0627 \u0648\u06CC\u0631\u0627\u06CC\u0634 \u06CC\u0627 \u062D\u0630\u0641 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0627\u0632 \u0637\u0631\u06CC\u0642 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647 (\u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0 | support@gordiyeh.ir) \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062D\u0630\u0641 \u0633\u0648\u0627\u0628\u0642 \u0627\u0631\u062A\u0628\u0627\u0637\u06CC \u063A\u06CC\u0631\u0627\u0644\u0632\u0627\u0645\u06CC \u0631\u0627 \u062B\u0628\u062A \u0646\u0645\u0627\u06CC\u06CC\u062F.",
          colorToken: "default"
        }
      ]
    },
    // 9. Static Page: Licenses & Trust Seals (noindex, nofollow)
    {
      id: "doc_page_licenses",
      kind: "page",
      slug: "licenses",
      title: "\u0645\u062C\u0648\u0632\u0647\u0627 \u0648 \u0646\u0645\u0627\u062F\u0647\u0627\u06CC \u0627\u0639\u062A\u0645\u0627\u062F",
      status: "PUBLISHED",
      version: 1,
      author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoTitle: "\u0645\u062C\u0648\u0632\u0647\u0627 \u0648 \u0646\u0645\u0627\u062F\u0647\u0627\u06CC \u0627\u0639\u062A\u0645\u0627\u062F | \u06AF\u064F\u0631\u062F\u06CC\u0647",
      seoDescription: "\u0645\u062D\u0644 \u062F\u0631\u062C \u0648 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0631\u0633\u0645\u06CC \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9\u06CC (\u0627\u06CC\u0646\u0645\u0627\u062F)\u060C \u06AF\u0648\u0627\u0647\u06CC \u067E\u0631\u062F\u0627\u062E\u062A \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644\u060C \u0646\u0634\u0627\u0646 \u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC \u0648 \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0634\u0627\u067E\u0631\u06A9\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647.",
      noindex: true,
      updatedAt: now,
      contentModifiedAt: now,
      derivedPlainText: "",
      blocks: [
        {
          id: "blk_lic1",
          schemaVersion: 1,
          type: "callout",
          intent: "info",
          title: "\u0634\u0641\u0627\u0641\u06CC\u062A \u0627\u0635\u0627\u0644\u062A \u0648 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u062C\u0648\u0632\u0647\u0627",
          text: "\u0627\u06CC\u0646 \u0628\u0631\u06AF\u0647 \u0628\u0631\u0627\u06CC \u0646\u0645\u0627\u06CC\u0634 \u0648 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9\u06CC (\u0627\u06CC\u0646\u0645\u0627\u062F)\u060C \u06AF\u0648\u0627\u0647\u06CC \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644\u060C \u0646\u0634\u0627\u0646 \u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC \u0648 \u0645\u0634\u062E\u0635\u0627\u062A \u067E\u0631\u062F\u0627\u062E\u062A \u0631\u0633\u0645\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u062F\u0631 \u0646\u0638\u0631 \u06AF\u0631\u0641\u062A\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A."
        },
        {
          id: "blk_lic2",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F1. \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9\u06CC (\u0627\u06CC\u0646\u0645\u0627\u062F) \u0648 \u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC"
        },
        {
          id: "blk_lic3",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u06A9\u062F \u0648 \u0644\u06CC\u0646\u06A9 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0631\u0633\u0645\u06CC \u0627\u06CC\u0646\u0645\u0627\u062F \u0648 \u0646\u0634\u0627\u0646 \u0645\u0644\u06CC \u062B\u0628\u062A \u0631\u0633\u0627\u0646\u0647\u200C\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644 (\u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC) \u067E\u0633 \u0627\u0632 \u062B\u0628\u062A \u0648 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0647\u0627\u06CC\u06CC \u062F\u0631 \u06A9\u0627\u062F\u0631\u0647\u0627\u06CC \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u0647\u0645\u06CC\u0646 \u0635\u0641\u062D\u0647 \u0642\u0631\u0627\u0631 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0646\u062F \u062A\u0627 \u0628\u0627 \u06CC\u06A9 \u06A9\u0644\u06CC\u06A9 \u0642\u0627\u0628\u0644 \u0628\u0631\u0631\u0633\u06CC \u0628\u0627\u0634\u0646\u062F.",
          colorToken: "default"
        },
        {
          id: "blk_lic4",
          schemaVersion: 1,
          type: "heading",
          level: 2,
          text: "\u06F2. \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9 \u0648 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644"
        },
        {
          id: "blk_lic5",
          schemaVersion: 1,
          type: "paragraph",
          html: "\u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0647\u0627\u06CC \u0622\u0646\u0644\u0627\u06CC\u0646 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0627\u0632 \u0637\u0631\u06CC\u0642 \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u062F\u0627\u0631\u0627\u06CC \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC TLS \u0648 \u062A\u062D\u062A \u0634\u0628\u06A9\u0647 \u0634\u0627\u067E\u0631\u06A9 \u0648 \u0634\u062A\u0627\u0628 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u062A \u0628\u0627\u0646\u06A9\u06CC \u062F\u0631 \u0633\u0631\u0648\u0631\u0647\u0627\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0630\u062E\u06CC\u0631\u0647 \u0646\u0645\u06CC\u200C\u06AF\u0631\u062F\u062F.",
          colorToken: "default"
        }
      ]
    }
  ];
  if (existingDocs.length > 0) {
    const existingById = new Map(existingDocs.map((d) => [d.id, d]));
    let upgradedCount = 0;
    for (const doc of initialDocs) {
      doc.title = normalizePersianText(doc.title);
      doc.derivedPlainText = derivePlainTextFromBlocks(doc.blocks);
      const existing = existingById.get(doc.id);
      if (!existing) {
        memoryDocuments.set(doc.id, doc);
        upgradedCount++;
        if (pool && isPgConnected) {
          const seedMetaJson = JSON.stringify({
            podcastAudioUrl: doc.podcastAudioUrl,
            podcastConfig: doc.podcastConfig,
            coverFrameEnabled: doc.coverFrameEnabled,
            coverFrameVariant: doc.coverFrameVariant,
            coverThemePreset: doc.coverThemePreset
          });
          try {
            await pool.query(`
              INSERT INTO documents (
                id, kind, slug, title, status, version, blocks_json, derived_plain_text,
                seo_title, seo_description, author, cover_image, canonical_url, noindex,
                published_at, updated_at, content_modified_at, meta_json
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
              ON CONFLICT (id) DO NOTHING;
            `, [
              doc.id,
              doc.kind,
              doc.slug,
              doc.title,
              doc.status,
              doc.version,
              JSON.stringify(doc.blocks),
              doc.derivedPlainText,
              doc.seoTitle,
              doc.seoDescription,
              doc.author,
              doc.coverImage,
              doc.canonicalUrl,
              doc.noindex,
              doc.publishedAt,
              doc.updatedAt,
              doc.contentModifiedAt,
              seedMetaJson
            ]);
          } catch (err) {
            console.warn(`[CMS:DB] Failed to insert missing seed doc ${doc.slug}:`, err);
          }
        }
      } else if (existing.version === 1 && existing.contentModifiedAt < v3CutoffIso) {
        memoryDocuments.set(doc.id, doc);
        upgradedCount++;
        if (pool && isPgConnected) {
          const seedMetaJson = JSON.stringify({
            podcastAudioUrl: doc.podcastAudioUrl,
            podcastConfig: doc.podcastConfig,
            coverFrameEnabled: doc.coverFrameEnabled,
            coverFrameVariant: doc.coverFrameVariant,
            coverThemePreset: doc.coverThemePreset
          });
          try {
            await pool.query(`
              UPDATE documents SET
                slug = $2,
                title = $3,
                blocks_json = $4,
                derived_plain_text = $5,
                seo_title = $6,
                seo_description = $7,
                author = $8,
                cover_image = $9,
                published_at = $10,
                updated_at = $11,
                content_modified_at = $12,
                meta_json = $13
              WHERE id = $1 AND version = 1;
            `, [
              doc.id,
              doc.slug,
              doc.title,
              JSON.stringify(doc.blocks),
              doc.derivedPlainText,
              doc.seoTitle,
              doc.seoDescription,
              doc.author,
              doc.coverImage || null,
              doc.publishedAt || null,
              doc.updatedAt,
              doc.contentModifiedAt,
              seedMetaJson
            ]);
          } catch (err) {
            console.warn(`[CMS:DB] Failed v3 seed upgrade for ${doc.slug}:`, err);
          }
        }
      }
    }
    if (upgradedCount > 0) {
      latestMemoryTimestamp = now;
      console.log(`[CMS:DB] Upgraded/seeded ${upgradedCount} seed document(s) to v3.0`);
    }
    return;
  }
  console.log("[CMS:DB] Seeding initial 3 articles and 6 static pages (v3.0)...");
  for (const doc of initialDocs) {
    doc.title = normalizePersianText(doc.title);
    doc.derivedPlainText = derivePlainTextFromBlocks(doc.blocks);
    memoryDocuments.set(doc.id, doc);
    if (pool && isPgConnected) {
      const seedMetaJson = JSON.stringify({
        podcastAudioUrl: doc.podcastAudioUrl,
        podcastConfig: doc.podcastConfig,
        coverFrameEnabled: doc.coverFrameEnabled,
        coverFrameVariant: doc.coverFrameVariant,
        coverThemePreset: doc.coverThemePreset
      });
      try {
        await pool.query(`
          INSERT INTO documents (
            id, kind, slug, title, status, version, blocks_json, derived_plain_text,
            seo_title, seo_description, author, cover_image, canonical_url, noindex,
            published_at, updated_at, content_modified_at, meta_json
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
          ON CONFLICT (id) DO NOTHING;
        `, [
          doc.id,
          doc.kind,
          doc.slug,
          doc.title,
          doc.status,
          doc.version,
          JSON.stringify(doc.blocks),
          doc.derivedPlainText,
          doc.seoTitle,
          doc.seoDescription,
          doc.author,
          doc.coverImage,
          doc.canonicalUrl,
          doc.noindex,
          doc.publishedAt,
          doc.updatedAt,
          doc.contentModifiedAt,
          seedMetaJson
        ]);
      } catch (err) {
        console.warn(`[CMS:DB] Failed to seed doc ${doc.slug} to PG:`, err);
      }
    }
  }
  const initialHistory = [
    { oldSlug: "mechanical-keyboard-buying-guide", documentId: "doc_art_projector" },
    { oldSlug: "anc-headphones-noise-cancelling-science", documentId: "doc_art_glamp" },
    { oldSlug: "terms", documentId: "doc_page_faq" }
  ];
  for (const h of initialHistory) {
    memorySlugHistory.set(h.oldSlug, { oldSlug: h.oldSlug, documentId: h.documentId, createdAt: now });
    if (pool && isPgConnected) {
      try {
        await pool.query(`
          INSERT INTO document_slug_history (old_slug, document_id, created_at)
          VALUES ($1, $2, $3)
          ON CONFLICT (old_slug) DO NOTHING;
        `, [h.oldSlug, h.documentId, now]);
      } catch (err) {
      }
    }
  }
  latestMemoryTimestamp = now;
  console.log("[CMS:DB] Seeding completed successfully (8 v3.0 documents, 2 slug histories)");
}
async function listAllDocuments(kind = "all", includeDraft = false, options = {}) {
  if (includeDraft && !options.allowUnconnectedSeed) {
    requireProductionPostgres("list_admin_documents");
  }
  if (pool && isPgConnected) {
    try {
      let query = "SELECT * FROM documents WHERE 1=1";
      const params = [];
      if (kind !== "all") {
        params.push(kind);
        query += ` AND kind = $${params.length}`;
      }
      if (!includeDraft) {
        query += " AND status = 'PUBLISHED' AND noindex = FALSE";
      }
      query += " ORDER BY published_at DESC NULLS LAST, updated_at DESC";
      const res = await pool.query(query, params);
      return res.rows.map(mapRowToDocument);
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        const pgErr = new Error("PostgreSQL query failed while listing CMS documents.");
        pgErr.statusCode = 503;
        pgErr.code = "CMS_PG_UNAVAILABLE";
        throw pgErr;
      }
      console.warn("[CMS:DB] PG listAllDocuments error, falling back to memory:", err);
    }
  }
  const docs = Array.from(memoryDocuments.values());
  return docs.filter((d) => {
    if (kind !== "all" && d.kind !== kind) return false;
    if (!includeDraft && (d.status !== "PUBLISHED" || d.noindex)) return false;
    return true;
  }).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}
async function getDocumentBySlug(slug, kind, includeDraft = false) {
  const cleanSlug = slug.toLowerCase().trim();
  if (pool && isPgConnected) {
    try {
      let query = "SELECT * FROM documents WHERE slug = $1";
      const params = [cleanSlug];
      if (kind) {
        params.push(kind);
        query += ` AND kind = $${params.length}`;
      }
      if (!includeDraft) {
        query += " AND status = 'PUBLISHED'";
      }
      const res = await pool.query(query, params);
      if (res.rows.length > 0) {
        return mapRowToDocument(res.rows[0]);
      }
    } catch (err) {
      console.warn("[CMS:DB] PG getDocumentBySlug error, checking memory:", err);
    }
  }
  for (const doc of memoryDocuments.values()) {
    if (doc.slug.toLowerCase() === cleanSlug) {
      if (kind && doc.kind !== kind) continue;
      if (!includeDraft && doc.status !== "PUBLISHED") continue;
      return doc;
    }
  }
  return null;
}
async function resolveDirectSlugRedirect(oldSlug) {
  const cleanOld = oldSlug.toLowerCase().trim();
  if (pool && isPgConnected) {
    try {
      const res = await pool.query(`
        SELECT d.slug, d.kind
        FROM document_slug_history h
        JOIN documents d ON h.document_id = d.id
        WHERE h.old_slug = $1
      `, [cleanOld]);
      if (res.rows.length > 0) {
        const { slug, kind } = res.rows[0];
        return kind === "article" ? `/blog/${slug}` : `/page/${slug}`;
      }
    } catch (err) {
      console.warn("[CMS:DB] PG resolveDirectSlugRedirect error, checking memory:", err);
    }
  }
  const entry = memorySlugHistory.get(cleanOld);
  if (entry) {
    const doc = memoryDocuments.get(entry.documentId);
    if (doc) {
      return doc.kind === "article" ? `/blog/${doc.slug}` : `/page/${doc.slug}`;
    }
  }
  return null;
}
async function saveUnifiedDocument(doc, userRole, userIdentifier = "admin") {
  if (userRole !== "ADMIN") {
    const err = new Error("Unauthorized: Admin authorization role is required to modify CMS documents");
    err.statusCode = 403;
    throw err;
  }
  requireProductionPostgres("save_document");
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let existing = null;
  if (doc.id) {
    if (pool && isPgConnected) {
      const res = await pool.query("SELECT * FROM documents WHERE id = $1", [doc.id]);
      if (res.rows.length > 0) existing = mapRowToDocument(res.rows[0]);
    }
    if (!existing) {
      existing = memoryDocuments.get(doc.id) || null;
    }
  } else if (doc.slug) {
    existing = await getDocumentBySlug(doc.slug.toLowerCase().trim(), doc.kind, true);
  }
  if (existing && typeof doc.version === "number") {
    if (doc.version !== existing.version) {
      const conflictErr = new Error(`Conflict: Document version mismatch. Server has version ${existing.version}, but update provided version ${doc.version}`);
      conflictErr.statusCode = 409;
      throw conflictErr;
    }
  }
  const rawSlug = doc.slug || existing?.slug;
  if (!rawSlug) {
    const err = new Error("Slug is required for saving document");
    err.statusCode = 400;
    throw err;
  }
  const cleanSlug = rawSlug.toLowerCase().trim();
  const docKind = doc.kind || existing?.kind || "article";
  const docStatus = doc.status || existing?.status || "DRAFT";
  const docTitle = doc.title || existing?.title || "\u0628\u062F\u0648\u0646 \u0639\u0646\u0648\u0627\u0646";
  const docId = existing?.id || doc.id || `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  let historyOwner = memorySlugHistory.get(cleanSlug);
  if (!historyOwner && pool && isPgConnected) {
    const hRes = await pool.query("SELECT document_id FROM document_slug_history WHERE old_slug = $1", [cleanSlug]);
    if (hRes.rows.length > 0) {
      historyOwner = { documentId: hRes.rows[0].document_id };
    }
  }
  if (historyOwner && historyOwner.documentId !== docId) {
    const collErr = new Error(`Collision: Slug '${cleanSlug}' is currently reserved in history for another document`);
    collErr.statusCode = 400;
    throw collErr;
  }
  const normalizedTitle = normalizePersianText(docTitle);
  const blocks = doc.blocks || existing?.blocks || [];
  const derivedText = derivePlainTextFromBlocks(blocks);
  const newVersion = (existing?.version || 0) + 1;
  const metaJson = JSON.stringify({
    podcastAudioUrl: doc.podcastAudioUrl !== void 0 ? doc.podcastAudioUrl : existing?.podcastAudioUrl,
    podcastConfig: doc.podcastConfig !== void 0 ? doc.podcastConfig : existing?.podcastConfig,
    coverFrameEnabled: doc.coverFrameEnabled !== void 0 ? doc.coverFrameEnabled : existing?.coverFrameEnabled,
    coverFrameVariant: doc.coverFrameVariant !== void 0 ? doc.coverFrameVariant : existing?.coverFrameVariant,
    coverThemePreset: doc.coverThemePreset !== void 0 ? doc.coverThemePreset : existing?.coverThemePreset
  });
  const savedDoc = {
    id: docId,
    kind: docKind,
    slug: cleanSlug,
    title: normalizedTitle,
    status: docStatus,
    version: newVersion,
    blocks,
    derivedPlainText: derivedText,
    seoTitle: doc.seoTitle || existing?.seoTitle || normalizedTitle,
    seoDescription: doc.seoDescription || existing?.seoDescription || derivedText.substring(0, 160),
    author: doc.author || existing?.author || "\u06AF\u064F\u0631\u062F\u06CC\u0647",
    coverImage: doc.coverImage !== void 0 ? doc.coverImage : existing?.coverImage,
    canonicalUrl: doc.canonicalUrl !== void 0 ? doc.canonicalUrl : existing?.canonicalUrl,
    noindex: doc.noindex ?? existing?.noindex ?? false,
    publishedAt: docStatus === "PUBLISHED" ? existing?.publishedAt || now : void 0,
    updatedAt: now,
    contentModifiedAt: now,
    podcastAudioUrl: doc.podcastAudioUrl !== void 0 ? doc.podcastAudioUrl || void 0 : existing?.podcastAudioUrl,
    podcastConfig: doc.podcastConfig !== void 0 ? doc.podcastConfig : existing?.podcastConfig,
    coverFrameEnabled: doc.coverFrameEnabled !== void 0 ? doc.coverFrameEnabled : existing?.coverFrameEnabled,
    coverFrameVariant: doc.coverFrameVariant !== void 0 ? doc.coverFrameVariant : existing?.coverFrameVariant,
    coverThemePreset: doc.coverThemePreset !== void 0 ? doc.coverThemePreset : existing?.coverThemePreset
  };
  const revisionId = `rev_${docId}_${newVersion}`;
  const rev = {
    id: revisionId,
    documentId: docId,
    version: newVersion,
    snapshotJson: JSON.stringify(savedDoc),
    savedBy: userIdentifier,
    savedAt: now
  };
  if (pool && isPgConnected) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (existing && existing.slug !== cleanSlug) {
        await client.query(`
          INSERT INTO document_slug_history (old_slug, document_id, created_at)
          VALUES ($1, $2, $3)
          ON CONFLICT (old_slug) DO UPDATE SET document_id = $2;
        `, [existing.slug, docId, now]);
      }
      await client.query(`
        INSERT INTO documents (
          id, kind, slug, title, status, version, blocks_json, derived_plain_text,
          seo_title, seo_description, author, cover_image, canonical_url, noindex,
          published_at, updated_at, content_modified_at, meta_json
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
        ON CONFLICT (id) DO UPDATE SET
          slug = $3,
          title = $4,
          status = $5,
          version = $6,
          blocks_json = $7,
          derived_plain_text = $8,
          seo_title = $9,
          seo_description = $10,
          author = $11,
          cover_image = $12,
          canonical_url = $13,
          noindex = $14,
          published_at = $15,
          updated_at = $16,
          content_modified_at = $17,
          meta_json = $18;
      `, [
        savedDoc.id,
        savedDoc.kind,
        savedDoc.slug,
        savedDoc.title,
        savedDoc.status,
        savedDoc.version,
        JSON.stringify(savedDoc.blocks),
        savedDoc.derivedPlainText,
        savedDoc.seoTitle,
        savedDoc.seoDescription,
        savedDoc.author,
        savedDoc.coverImage,
        savedDoc.canonicalUrl,
        savedDoc.noindex,
        savedDoc.publishedAt,
        savedDoc.updatedAt,
        savedDoc.contentModifiedAt,
        metaJson
      ]);
      await client.query(`
        INSERT INTO document_revisions (id, document_id, version, snapshot_json, saved_by, saved_at)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO NOTHING;
      `, [rev.id, rev.documentId, rev.version, rev.snapshotJson, rev.savedBy, rev.savedAt]);
      await client.query(`
        DELETE FROM document_revisions
        WHERE document_id = $1 AND id NOT IN (
          SELECT id FROM document_revisions WHERE document_id = $1 ORDER BY version DESC LIMIT 10
        );
      `, [docId]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {
      });
      console.error("[CMS:DB] PG saveUnifiedDocument error:", err);
      const pgErr = new Error(err?.message || "Failed to persist CMS document to PostgreSQL");
      pgErr.statusCode = 503;
      pgErr.code = "CMS_PG_WRITE_FAILED";
      throw pgErr;
    } finally {
      client.release();
    }
  }
  if (existing && existing.slug !== cleanSlug) {
    memorySlugHistory.set(existing.slug, {
      oldSlug: existing.slug,
      documentId: docId,
      createdAt: now
    });
  }
  memoryDocuments.set(savedDoc.id, savedDoc);
  latestMemoryTimestamp = now;
  memoryRevisions.unshift(rev);
  return savedDoc;
}
async function rollbackUnifiedDocument(documentId, targetVersion, userRole) {
  if (userRole !== "ADMIN") {
    const err = new Error("Unauthorized");
    err.statusCode = 403;
    throw err;
  }
  requireProductionPostgres("rollback_document");
  let snapshotJson = null;
  if (pool && isPgConnected) {
    const res = await pool.query("SELECT snapshot_json FROM document_revisions WHERE document_id = $1 AND version = $2", [documentId, targetVersion]);
    if (res.rows.length > 0) {
      snapshotJson = res.rows[0].snapshot_json;
    }
  } else {
    const rev = memoryRevisions.find((r) => r.documentId === documentId && r.version === targetVersion);
    if (rev) snapshotJson = rev.snapshotJson;
  }
  if (!snapshotJson) {
    const notFound = new Error(`Revision ${targetVersion} not found for document ${documentId}`);
    notFound.statusCode = 404;
    throw notFound;
  }
  const restored = JSON.parse(snapshotJson);
  const current = memoryDocuments.get(documentId);
  const nextVersion = (current?.version || targetVersion) + 1;
  restored.version = nextVersion;
  restored.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  restored.contentModifiedAt = (/* @__PURE__ */ new Date()).toISOString();
  return saveUnifiedDocument(restored, "ADMIN", "admin_rollback");
}
async function getDocumentRevisions(documentId) {
  requireProductionPostgres("get_revisions");
  if (pool && isPgConnected) {
    const res = await pool.query(
      "SELECT * FROM document_revisions WHERE document_id = $1 ORDER BY version DESC",
      [documentId]
    );
    return res.rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      version: r.version,
      snapshotJson: r.snapshot_json,
      savedBy: r.saved_by,
      savedAt: r.saved_at
    }));
  }
  return memoryRevisions.filter((r) => r.documentId === documentId).sort((a, b) => b.version - a.version);
}
async function getLatestContentTimestamp() {
  if (pool && isPgConnected) {
    try {
      const res = await pool.query("SELECT MAX(updated_at) as latest FROM documents");
      if (res.rows[0]?.latest) {
        return new Date(res.rows[0].latest).toISOString();
      }
    } catch (err) {
    }
  }
  return latestMemoryTimestamp;
}
function mapRowToDocument(row) {
  let blocks = [];
  try {
    blocks = typeof row.blocks_json === "string" ? JSON.parse(row.blocks_json) : row.blocks_json || [];
  } catch (err) {
  }
  let meta = {};
  try {
    if (row.meta_json && typeof row.meta_json === "string") {
      meta = JSON.parse(row.meta_json) || {};
    }
  } catch (err) {
  }
  return {
    id: row.id,
    kind: row.kind,
    slug: row.slug,
    title: row.title,
    status: row.status,
    version: row.version,
    blocks,
    derivedPlainText: row.derived_plain_text || "",
    seoTitle: row.seo_title || row.title,
    seoDescription: row.seo_description || "",
    author: row.author,
    coverImage: row.cover_image || void 0,
    canonicalUrl: row.canonical_url || void 0,
    noindex: !!row.noindex,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : void 0,
    updatedAt: new Date(row.updated_at).toISOString(),
    contentModifiedAt: new Date(row.content_modified_at).toISOString(),
    podcastAudioUrl: meta.podcastAudioUrl || void 0,
    podcastConfig: meta.podcastConfig || void 0,
    coverFrameEnabled: typeof meta.coverFrameEnabled === "boolean" ? meta.coverFrameEnabled : void 0,
    coverFrameVariant: meta.coverFrameVariant || void 0,
    coverThemePreset: meta.coverThemePreset || void 0
  };
}

// server/security/adminAuth.ts
var import_node_crypto4 = __toESM(require("node:crypto"), 1);
var SESSION_COOKIE = "gordiyeh_admin_session";
var CLAIMED_ADMIN_KV_KEY = "admin_claimed_password_v1";
var SESSION_TTL_MS = 8 * 60 * 60 * 1e3;
var MIN_SECRET_LENGTH = 24;
var MIN_PASSWORD_LENGTH = 12;
var MAX_LOGIN_FAILURES = 10;
var LOGIN_WINDOW_MS = 15 * 60 * 1e3;
var KNOWN_LEAKED_VALUES = /* @__PURE__ */ new Set([
  "gordiyeh-supervisor-secure",
  "gordiyeh_supervisor_secret_token_2025",
  "gordiyeh_draft_secret_token_2026",
  "gordiyeh2026",
  "admin"
]);
var adminSecret = "";
var adminPassword = "";
var sessionKey = Buffer.alloc(0);
var draftPreviewToken = "";
var initialised = false;
var isProduction = () => process.env.NODE_ENV === "production";
function getClaimedAdminRecord() {
  try {
    const rec = CommerceDB.getKvJson(CLAIMED_ADMIN_KV_KEY, null);
    if (rec && typeof rec.salt === "string" && typeof rec.hash === "string") {
      return rec;
    }
  } catch {
  }
  return null;
}
function hashScryptPassword(password, saltHex) {
  return import_node_crypto4.default.scryptSync(password, saltHex, 64);
}
function verifyClaimedPassword(password, record) {
  try {
    const expected = Buffer.from(record.hash, "hex");
    const derived = hashScryptPassword(password, record.salt);
    if (expected.length !== derived.length) return false;
    return import_node_crypto4.default.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}
function resolveAdminSecret() {
  const raw = (process.env.ADMIN_SECRET_KEY || "").trim();
  if (raw) {
    if (KNOWN_LEAKED_VALUES.has(raw)) {
      throw new Error("[Security] ADMIN_SECRET_KEY equals a value that was published in the public repository. Generate a new one.");
    }
    if (raw.length < MIN_SECRET_LENGTH) {
      const msg = `[Security] ADMIN_SECRET_KEY must be at least ${MIN_SECRET_LENGTH} characters long.`;
      if (isProduction()) throw new Error(msg);
      console.warn(`${msg} (allowed outside production only)`);
    }
    return raw;
  }
  if (isProduction()) {
    console.warn("[Security] ADMIN_SECRET_KEY is not set in production. Generating an ephemeral 256-bit random signing key; set ADMIN_SECRET_KEY in environment secrets for persistence across revisions.");
  } else {
    console.warn("[Security] ADMIN_SECRET_KEY is not set. Using an ephemeral 256-bit random signing key for this process.");
  }
  return import_node_crypto4.default.randomBytes(32).toString("hex");
}
function resolveEnvAdminPassword() {
  const raw = (process.env.ADMIN_PASSWORD || "").trim();
  if (!raw) {
    return "";
  }
  if (KNOWN_LEAKED_VALUES.has(raw)) {
    throw new Error("[Security] ADMIN_PASSWORD equals a value that was published in the public repository. Generate a new one.");
  }
  if (raw.length < MIN_PASSWORD_LENGTH) {
    const msg = `[Security] ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
    if (isProduction()) throw new Error(msg);
    console.warn(`${msg} (allowed outside production only)`);
  }
  return raw;
}
function validateProductionPaymentSecret() {
  const raw = (process.env.PAYMENT_GATEWAY_SECRET || "").trim();
  if (raw) {
    if (KNOWN_LEAKED_VALUES.has(raw)) {
      throw new Error("[Security] PAYMENT_GATEWAY_SECRET equals a value that was published in the public repository.");
    }
    if (raw.length < MIN_SECRET_LENGTH && isProduction()) {
      throw new Error(`[Security] PAYMENT_GATEWAY_SECRET must be at least ${MIN_SECRET_LENGTH} characters long in production.`);
    }
    return;
  }
  if (isProduction()) {
    console.warn("[Security] PAYMENT_GATEWAY_SECRET is not set; signed payment webhooks remain disabled until configured.");
  }
}
function initAdminAuth() {
  if (initialised) return;
  adminSecret = resolveAdminSecret();
  adminPassword = resolveEnvAdminPassword();
  validateProductionPaymentSecret();
  if (!adminPassword && !getClaimedAdminRecord()) {
    console.warn("[Security] ADMIN_PASSWORD is not set and no admin password has been claimed yet. Visit /admin to claim the initial password or set ADMIN_PASSWORD in environment.");
  }
  sessionKey = import_node_crypto4.default.createHmac("sha256", adminSecret).update("gordiyeh-admin-session-v1").digest();
  const configuredPreview = (process.env.DRAFT_PREVIEW_TOKEN || "").trim();
  if (configuredPreview && KNOWN_LEAKED_VALUES.has(configuredPreview)) {
    throw new Error("[Security] DRAFT_PREVIEW_TOKEN equals a value that was published in the public repository.");
  }
  draftPreviewToken = configuredPreview || import_node_crypto4.default.createHmac("sha256", adminSecret).update("gordiyeh-draft-preview-v1").digest("hex").slice(0, 40);
  initialised = true;
}
function ensureInit() {
  if (!initialised) initAdminAuth();
}
function getAdminSigningSecret() {
  ensureInit();
  return adminSecret;
}
function getDraftPreviewToken() {
  ensureInit();
  return draftPreviewToken;
}
function safeEqual(a, b) {
  const ha = import_node_crypto4.default.createHash("sha256").update(a).digest();
  const hb = import_node_crypto4.default.createHash("sha256").update(b).digest();
  return import_node_crypto4.default.timingSafeEqual(ha, hb);
}
function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return void 0;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      return void 0;
    }
  }
  return void 0;
}
function signSession(expiresAt) {
  const payload = String(expiresAt);
  const sig = import_node_crypto4.default.createHmac("sha256", sessionKey).update(payload).digest("hex");
  return `${payload}.${sig}`;
}
function verifySession(value) {
  if (!value) return false;
  const [payload, sig] = value.split(".");
  if (!payload || !sig || !/^\d{10,16}$/.test(payload)) return false;
  if (Number(payload) < Date.now()) return false;
  const expected = import_node_crypto4.default.createHmac("sha256", sessionKey).update(payload).digest("hex");
  return safeEqual(sig, expected);
}
function presentedToken(req) {
  const headerToken = req.headers["x-admin-token"];
  if (typeof headerToken === "string" && headerToken) return headerToken;
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (m) return m[1].trim();
  }
  return null;
}
function isAdminRequest(req) {
  ensureInit();
  const token = presentedToken(req);
  if (token && safeEqual(token, adminSecret)) return true;
  return verifySession(readCookie(req, SESSION_COOKIE));
}
function hasInvalidCredentials(req) {
  return Boolean(presentedToken(req) || readCookie(req, SESSION_COOKIE));
}
function setSessionCookie(res) {
  res.cookie(SESSION_COOKIE, signSession(Date.now() + SESSION_TTL_MS), {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction(),
    path: "/",
    maxAge: SESSION_TTL_MS
  });
}
function clearAdminSession(res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction(),
    path: "/"
  });
}
function requireAdmin(req, res, next) {
  if (isAdminRequest(req)) return next();
  res.setHeader("Cache-Control", "no-store");
  if (hasInvalidCredentials(req)) {
    res.status(403).json({ error: "Forbidden: invalid or expired administrator credentials" });
    return;
  }
  res.status(401).json({ error: "Unauthorized: administrator authentication required" });
}
var loginFailures = /* @__PURE__ */ new Map();
function loginLimited(ip) {
  const entry = loginFailures.get(ip);
  if (!entry) return false;
  if (entry.resetAt < Date.now()) {
    loginFailures.delete(ip);
    return false;
  }
  return entry.count >= MAX_LOGIN_FAILURES;
}
function recordLoginFailure(ip) {
  const now = Date.now();
  if (loginFailures.size > 5e3) {
    for (const [key, value] of loginFailures) if (value.resetAt < now) loginFailures.delete(key);
    if (loginFailures.size > 5e3) loginFailures.clear();
  }
  const entry = loginFailures.get(ip);
  if (!entry || entry.resetAt < now) loginFailures.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  else entry.count += 1;
}
function basicCredentialsValid(req) {
  const auth = req.headers.authorization;
  if (typeof auth !== "string") return false;
  const m = /^Basic\s+(.+)$/i.exec(auth);
  if (!m) return false;
  const decoded = Buffer.from(m[1], "base64").toString("utf8");
  const idx = decoded.indexOf(":");
  if (idx < 0) return false;
  const userOk = safeEqual(decoded.slice(0, idx), "admin");
  const candidatePass = decoded.slice(idx + 1);
  if (adminPassword) {
    return userOk && safeEqual(candidatePass, adminPassword);
  }
  const claimed = getClaimedAdminRecord();
  if (!claimed) return false;
  return userOk && verifyClaimedPassword(candidatePass, claimed);
}
var FIRST_RUN_CLAIM_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>\u0631\u0627\u0647\u200C\u0627\u0646\u062F\u0627\u0632\u06CC \u0627\u0648\u0644\u06CC\u0647 \u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062F\u06CC\u0631\u06CC\u062A | \u06AF\u064F\u0631\u062F\u06CC\u0647</title>
  <style>
    body { font-family: Tahoma, sans-serif; background: #0f172a; color: #f8fafc; display: flex; min-height: 100vh; align-items: center; justify-content: center; margin: 0; padding: 1rem; }
    .card { width: 100%; max-width: 420px; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,.35); }
    h1 { font-size: 1.15rem; margin: 0 0 8px; }
    p { font-size: 0.85rem; color: #cbd5e1; line-height: 1.7; margin: 0 0 18px; }
    label { display: block; font-size: 0.8rem; margin-bottom: 6px; color: #e2e8f0; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid #475569; background: #0f172a; color: #fff; margin-bottom: 12px; font-size: 0.9rem; direction: ltr; }
    button { width: 100%; padding: 11px; border-radius: 10px; border: 0; background: #10b981; color: #06281e; font-weight: bold; cursor: pointer; font-size: 0.9rem; }
    button:disabled { opacity: .6; cursor: not-allowed; }
    .err { color: #fda4af; font-size: 0.8rem; margin-bottom: 12px; display: none; }
  </style>
</head>
<body>
  <div class="card">
    <h1>\u062A\u0646\u0638\u06CC\u0645 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u0648\u0644\u06CC\u0647 \u0645\u062F\u06CC\u0631</h1>
    <p>\u0645\u062A\u063A\u06CC\u0631 \u0645\u062D\u06CC\u0637\u06CC <code>ADMIN_PASSWORD</code> \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u06CC\u06A9 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0642\u0648\u06CC (\u062D\u062F\u0627\u0642\u0644 \u06F1\u06F2 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631) \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F \u062A\u0627 \u067E\u0646\u0644 \u0645\u062F\u06CC\u0631\u06CC\u062A \u0642\u0641\u0644 \u0648 \u0641\u0639\u0627\u0644 \u0634\u0648\u062F.</p>
    <div id="err" class="err"></div>
    <form id="f">
      <label>\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062C\u062F\u06CC\u062F \u0645\u062F\u06CC\u0631 (\u062D\u062F\u0627\u0642\u0644 \u06F1\u06F2 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631)</label>
      <input id="p1" type="password" minlength="12" required autocomplete="new-password" />
      <label>\u062A\u06A9\u0631\u0627\u0631 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631</label>
      <input id="p2" type="password" minlength="12" required autocomplete="new-password" />
      <button id="btn" type="submit">\u062B\u0628\u062A \u0631\u0645\u0632 \u0648 \u0648\u0631\u0648\u062F \u0628\u0647 \u067E\u0646\u0644</button>
    </form>
  </div>
  <script>
    document.getElementById('f').addEventListener('submit', async function (e) {
      e.preventDefault();
      var errEl = document.getElementById('err');
      var btn = document.getElementById('btn');
      var p1 = document.getElementById('p1').value;
      var p2 = document.getElementById('p2').value;
      errEl.style.display = 'none';
      if (p1 !== p2) {
        errEl.textContent = '\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0648 \u062A\u06A9\u0631\u0627\u0631 \u0622\u0646 \u06CC\u06A9\u0633\u0627\u0646 \u0646\u06CC\u0633\u062A.';
        errEl.style.display = 'block';
        return;
      }
      btn.disabled = true;
      try {
        var r = await fetch('/api/admin/bootstrap-claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: p1 })
        });
        var j = await r.json().catch(function(){ return {}; });
        if (!r.ok) {
          errEl.textContent = j.error || '\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u0631\u0645\u0632 \u0639\u0628\u0648\u0631.';
          errEl.style.display = 'block';
          btn.disabled = false;
          return;
        }
        window.location.reload();
      } catch (ex) {
        errEl.textContent = '\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u0631.';
        errEl.style.display = 'block';
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
function handleBootstrapClaim(req, res) {
  ensureInit();
  res.setHeader("Cache-Control", "no-store");
  if (adminPassword) {
    res.status(409).json({ error: "ADMIN_PASSWORD is already configured." });
    return;
  }
  const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    res.status(400).json({ error: `\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 ${MIN_PASSWORD_LENGTH} \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F.` });
    return;
  }
  if (KNOWN_LEAKED_VALUES.has(password)) {
    res.status(400).json({ error: "\u0627\u06CC\u0646 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u0627\u0633\u062A\u061B \u0644\u0637\u0641\u0627\u064B \u0631\u0645\u0632 \u062F\u06CC\u06AF\u0631\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  const salt = import_node_crypto4.default.randomBytes(16).toString("hex");
  const hash = hashScryptPassword(password, salt).toString("hex");
  const record = { salt, hash, claimedAt: (/* @__PURE__ */ new Date()).toISOString() };
  const db2 = CommerceDB.getRawDb();
  const insertRes = db2.prepare(`
    INSERT OR IGNORE INTO kv_store (key, value) VALUES (?, ?)
  `).run(CLAIMED_ADMIN_KV_KEY, JSON.stringify(record));
  if (Number(insertRes.changes) === 0) {
    res.status(409).json({ error: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0645\u062F\u06CC\u0631 \u0642\u0628\u0644\u0627\u064B \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A. \u0628\u0631\u0627\u06CC \u0648\u0631\u0648\u062F \u0627\u0632 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC admin \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  setSessionCookie(res);
  res.status(201).json({ success: true });
}
function adminPageGuard(req, res, next) {
  ensureInit();
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Cache-Control", "no-store");
  if (isAdminRequest(req)) return next();
  if (!adminPassword && !getClaimedAdminRecord()) {
    res.status(200).type("text/html; charset=utf-8").send(FIRST_RUN_CLAIM_HTML);
    return;
  }
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (loginLimited(ip)) {
    res.status(429).send("Too many failed login attempts. Try again later.");
    return;
  }
  if (basicCredentialsValid(req)) {
    loginFailures.delete(ip);
    setSessionCookie(res);
    return next();
  }
  if (typeof req.headers.authorization === "string") recordLoginFailure(ip);
  res.setHeader("WWW-Authenticate", 'Basic realm="Gordiyeh Admin", charset="UTF-8"');
  res.status(401).send("Authentication required.");
}
var SEG = "[^/]+";
var rule = (methods, path6) => ({ methods, pattern: new RegExp(`^${path6}$`, "i") });
var PUBLIC_RULES = [
  rule(["GET"], "/health"),
  rule(["GET"], "/bootstrap"),
  // handler returns a reduced payload to non-admins
  rule(["GET"], "/products"),
  rule(["GET"], `/products/${SEG}`),
  rule(["GET"], `/products/${SEG}/videos`),
  rule(["POST"], `/products/${SEG}/discover-media`),
  rule(["GET", "POST"], `/products/${SEG}/reviews`),
  rule(["POST"], "/a11y/tts"),
  rule(["GET"], `/orders/track/${SEG}`),
  rule(["GET"], "/settings/store-features"),
  rule(["GET"], "/site-config"),
  rule(["GET"], "/documents"),
  rule(["GET"], `/documents/${SEG}`),
  rule(["GET"], "/torob/feed"),
  rule(["GET"], "/torob/products"),
  rule(["GET"], "/integrations/torob/feed"),
  rule(["GET"], "/emalls/feed"),
  rule(["GET"], "/emalls/products"),
  rule(["GET"], "/integrations/emalls/feed"),
  rule(["GET", "POST", "DELETE"], "/support/sessions"),
  rule(["POST"], `/support/sessions/${SEG}/messages`),
  rule(["POST"], "/support/chat"),
  rule(["POST"], "/companion/recommend"),
  rule(["GET", "POST", "DELETE"], `/customer/memory/${SEG}`),
  rule(["GET"], "/customer/orders"),
  rule(["POST"], "/customer/account/identify"),
  rule(["PATCH"], "/customer/account"),
  rule(["POST"], "/auth/otp/send"),
  rule(["POST"], "/auth/otp/verify"),
  rule(["POST"], "/newsletter/subscribe"),
  rule(["POST"], "/contact"),
  rule(["GET"], `/contact/track/${SEG}`),
  rule(["POST"], "/orders"),
  rule(["POST"], "/payment/initiate"),
  rule(["POST"], "/payment/verify"),
  // verifies bank transaction server-to-server with gateway
  rule(["POST"], "/payment/callback"),
  // signature enforced inside the handler
  rule(["POST"], "/admin/bootstrap-claim")
  // atomically locks itself after first claim or when ADMIN_PASSWORD is set
];
function normaliseApiPath(rawPath) {
  let p = rawPath || "/";
  p = p.replace(/^\/v1(?=\/|$)/i, "");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p || "/";
}
function isPublicApiRoute(method, rawPath) {
  const m = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
  const p = normaliseApiPath(rawPath);
  return PUBLIC_RULES.some((r) => r.methods.includes(m) && r.pattern.test(p));
}
function apiAccessGuard(req, res, next) {
  if (req.method === "OPTIONS") return next();
  if (isPublicApiRoute(req.method, req.path)) return next();
  return requireAdmin(req, res, next);
}

// server/seoEngine.ts
var import_react = __toESM(require("react"), 1);
var import_server = require("react-dom/server");

// src/data/seoCatalog.ts
var SEO_PRODUCTS = [
  {
    id: "prod_ported_projector",
    slug: "portable-smart-projector",
    title: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0647\u0648\u0634\u0645\u0646\u062F \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9\u061B \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC\u060C \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 \u0648 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u062F\u0627\u062E\u0644\u06CC",
    seoTitle: "\u0648\u06CC\u062F\u0626\u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9 \u0628\u0627 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06F1\u06F1 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644 \u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9 \u0628\u0627 \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC\u060C \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0627\u0633\u062A\u0631\u06CC\u0648\u061B \u062A\u0635\u0648\u06CC\u0631 \u06F4\u06F0 \u062A\u0627 \u06F1\u06F3\u06F0 \u0627\u06CC\u0646\u0686 \u0628\u062F\u0648\u0646 \u0631\u0627\u06CC\u0627\u0646\u0647. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647.",
    categorySlug: "digital",
    categoryTitleFa: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    sku: "PRJ-PORT-MINI-02",
    brand: "Magcubic",
    brandFa: "\u0645\u06AF\u200C\u06A9\u06CC\u0648\u0628\u06CC\u06A9",
    image: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 425e4,
    retailPriceRial: 425e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_g_lamp",
    slug: "g-lamp-smart-speaker",
    title: "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0686\u0631\u0627\u063A \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 G-Lamp \u0628\u0627 \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0648 \u0631\u0642\u0635 \u0646\u0648\u0631",
    seoTitle: "\u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B \u0648 \u0686\u0631\u0627\u063A G-Lamp \u0628\u0627 \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "G-Lamp \u0627\u0633\u067E\u06CC\u06A9\u0631 \u0628\u0644\u0648\u062A\u0648\u062B\u060C \u0634\u0627\u0631\u0698\u0631 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u06F1\u06F5 \u0648\u0627\u062A\u060C \u0631\u0642\u0635 \u0646\u0648\u0631 \u06F2\u06F5\u06F6 \u0631\u0646\u06AF\u060C \u0631\u0627\u062F\u06CC\u0648 FM \u0648 \u0633\u0627\u0639\u062A \u0632\u0646\u06AF\u200C\u062F\u0627\u0631 \u0631\u0648 \u062A\u0648\u06CC \u06CC\u0647 \u062F\u0633\u062A\u06AF\u0627\u0647 \u0628\u0631\u0627\u06CC \u0645\u06CC\u0632 \u0648 \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628 \u062C\u0645\u0639 \u06A9\u0631\u062F\u0647.",
    categorySlug: "digital",
    categoryTitleFa: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    sku: "LMP-GLAMP-RGB-05",
    brand: "Gordiyeh Audio",
    brandFa: "\u06AF\u064F\u0631\u062F\u06CC\u0647",
    image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 89e4,
    retailPriceRial: 89e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_shaker",
    slug: "mini-shaker-blender",
    title: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0648 \u0645\u062E\u0644\u0648\u0637\u200C\u06A9\u0646 \u0634\u0627\u0631\u0698\u06CC \u067E\u0631\u062A\u0627\u0628\u0644 \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF",
    seoTitle: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC \u0636\u062F\u0632\u0646\u06AF | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC \u0628\u0627 \u06F6 \u062A\u06CC\u063A\u0647 \u0641\u0648\u0644\u0627\u062F\u06CC SUS304\u060C \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u06CC \u0648 \u0634\u0627\u0631\u0698 Type-C \u0628\u0631\u0627\u06CC \u067E\u0631\u0648\u062A\u0626\u06CC\u0646 \u0648 \u0627\u0633\u0645\u0648\u062A\u06CC \u062F\u0631 \u0628\u0627\u0634\u06AF\u0627\u0647\u060C \u0645\u062D\u0644 \u06A9\u0627\u0631 \u0648 \u0633\u0641\u0631. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647.",
    categorySlug: "smart-home",
    categoryTitleFa: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    sku: "SHK-USB-PORT-01",
    brand: "FreshJuice",
    brandFa: "\u0641\u0631\u0634 \u062C\u0648\u0633",
    image: "https://images.unsplash.com/photo-1570831739435-6601aa3fa4fb?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 58e4,
    retailPriceRial: 58e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_massage",
    slug: "massage-gun",
    title: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0636\u0631\u0628\u0647\u200C\u0627\u06CC \u0628\u0648\u0633\u062A\u0631 \u0628\u0627 \u0633\u0631\u0647\u0627\u06CC \u062A\u0639\u0648\u06CC\u0636\u200C\u067E\u0630\u06CC\u0631 \u0648 \u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633",
    seoTitle: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0648\u0633\u062A\u0631 \u0628\u0627 \u0633\u0631\u0647\u0627\u06CC \u062A\u0639\u0648\u06CC\u0636\u200C\u067E\u0630\u06CC\u0631 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0648\u0633\u062A\u0631 \u0628\u0627 \u0645\u0648\u062A\u0648\u0631 \u0628\u0631\u0627\u0634\u0644\u0633\u060C \u0686\u0646\u062F \u0633\u0631\u0639\u062A \u0648 \u0633\u0631\u0647\u0627\u06CC \u0642\u0627\u0628\u0644 \u062A\u0639\u0648\u06CC\u0636 \u0628\u0631\u0627\u06CC \u06A9\u0645 \u06A9\u0631\u062F\u0646 \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634 \u06CC\u0627 \u06A9\u0627\u0631 \u0637\u0648\u0644\u0627\u0646\u06CC\u061B \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A.",
    categorySlug: "beauty-health",
    categoryTitleFa: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A",
    sku: "MSG-GUN-PRO-01",
    brand: "Booster",
    brandFa: "\u0628\u0648\u0633\u062A\u0631",
    image: "/assets/products/massage-gun.webp",
    retailPriceToman: 125e4,
    retailPriceRial: 125e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_action_cam",
    slug: "4k-action-camera",
    title: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0627\u06A9\u0634\u0646 \u0627\u06A9\u0646 4K \u0628\u0627 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u0648 \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647",
    seoTitle: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0627\u06A9\u0646 4K \u0628\u0627 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u0648 \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0627\u06A9\u0646 4K \u0628\u0627 \u0632\u0627\u0648\u06CC\u0647 \u06F1\u06F7\u06F0 \u062F\u0631\u062C\u0647\u060C \u0648\u0627\u06CC\u200C\u0641\u0627\u06CC\u060C \u0646\u0645\u0627\u06CC\u0634\u06AF\u0631 \u062F\u0648\u0637\u0631\u0641\u0647 \u0648 \u06A9\u06CC\u0633 \u0636\u062F\u0622\u0628 \u062A\u0627 \u06F3\u06F0 \u0645\u062A\u0631 \u0628\u0631\u0627\u06CC \u0636\u0628\u0637 \u0633\u0641\u0631\u060C \u0631\u0627\u0646\u0646\u062F\u06AF\u06CC \u0648 \u0648\u0631\u0632\u0634\u200C\u0647\u0627\u06CC \u0622\u0628\u06CC.",
    categorySlug: "digital",
    categoryTitleFa: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    sku: "CAM-ACT-4K-03",
    brand: "Eken",
    brandFa: "\u0627\u06A9\u0646",
    image: "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 245e4,
    retailPriceRial: 245e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_robot_vacuum",
    slug: "robot-vacuum",
    title: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u0628\u0627 \u062A\u06CC\u200C\u06A9\u0634\u06CC \u0648 \u062D\u0633\u06AF\u0631 \u062A\u0634\u062E\u06CC\u0635 \u0645\u0627\u0646\u0639",
    seoTitle: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0647\u0648\u0634\u0645\u0646\u062F \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u0628\u0627 \u062A\u06CC\u200C\u06A9\u0634\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A \u0628\u0627 \u062A\u06CC\u200C\u06A9\u0634\u06CC\u060C \u062D\u0633\u06AF\u0631 \u0645\u0627\u0646\u0639 \u0648 \u062D\u0633\u06AF\u0631 \u0636\u062F\u0633\u0642\u0648\u0637 \u0628\u0631\u0627\u06CC \u0646\u0638\u0627\u0641\u062A \u0631\u0648\u0632\u0627\u0646\u0647\u200C\u06CC \u06A9\u0641 \u062E\u0648\u0646\u0647 \u0648 \u062F\u0641\u062A\u0631. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A.",
    categorySlug: "smart-home",
    categoryTitleFa: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    sku: "VAC-ROBOT-XIA-04",
    brand: "CleanBot",
    brandFa: "\u06A9\u0644\u06CC\u0646\u200C\u0628\u0627\u062A",
    image: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 1485e4,
    retailPriceRial: 1485e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_astronaut_lamp",
    slug: "astronaut-galaxy-lamp",
    title: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0637\u0631\u062D \u0641\u0636\u0627\u0646\u0648\u0631\u062F \u0628\u0627 \u06A9\u0646\u062A\u0631\u0644 \u0627\u0632 \u0631\u0627\u0647 \u062F\u0648\u0631",
    seoTitle: "\u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0641\u0636\u0627\u0646\u0648\u0631\u062F \u0628\u0627 \u0631\u06CC\u0645\u0648\u062A | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0637\u0631\u062D \u0641\u0636\u0627\u0646\u0648\u0631\u062F \u0628\u0627 \u0631\u06CC\u0645\u0648\u062A\u060C \u0633\u0631 \u0645\u063A\u0646\u0627\u0637\u06CC\u0633\u06CC \u06F3\u06F6\u06F0 \u062F\u0631\u062C\u0647 \u0648 \u062A\u0627\u06CC\u0645\u0631 \u062E\u0627\u0645\u0648\u0634\u06CC \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062E\u0648\u0627\u0628. \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u0634 \u0631\u0648 \u0647\u0645 \u0646\u0648\u0634\u062A\u06CC\u0645.",
    categorySlug: "smart-home",
    categoryTitleFa: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    sku: "LMP-ASTRO-GALAXY-06",
    brand: "Starry Sky",
    brandFa: "\u0627\u0633\u062A\u0627\u0631\u06CC \u0627\u0633\u06A9\u0627\u06CC",
    image: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 94e4,
    retailPriceRial: 94e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_minipresso",
    slug: "minipresso-portable-espresso",
    title: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0648 \u067E\u0631\u062A\u0627\u0628\u0644 \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u0648\u0627\u06A9\u0627\u06A9\u0648 \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642 \u0648 \u0628\u0627\u062A\u0631\u06CC",
    seoTitle: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0648\u0627\u06A9\u0627\u06A9\u0648 \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0648\u0627\u06A9\u0627\u06A9\u0648\u060C \u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u062F\u0633\u062A\u06CC \u0648 \u067E\u06CC\u0633\u062A\u0648\u0646\u06CC \u0628\u062F\u0648\u0646 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0631\u0642 \u06CC\u0627 \u0628\u0627\u062A\u0631\u06CC\u060C \u0645\u0646\u0627\u0633\u0628 \u0633\u0641\u0631\u060C \u06A9\u0645\u067E \u0648 \u0645\u0627\u0634\u06CC\u0646. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0645\u0646\u0627\u0633\u0628\u0647 \u0648 \u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A.",
    categorySlug: "travel-camping",
    categoryTitleFa: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
    sku: "CMP-MINIPRESSO-08",
    brand: "Wacaco",
    brandFa: "\u0648\u0627\u06A9\u0627\u06A9\u0648",
    image: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 285e4,
    retailPriceRial: 285e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_microderm",
    slug: "microderm-blackhead-remover",
    title: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0645\u0646\u0627\u0641\u0630 \u067E\u0648\u0633\u062A \u0635\u0648\u0631\u062A",
    seoTitle: "\u062F\u0633\u062A\u06AF\u0627\u0647 \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0627\u06CC\u0646\u200C\u0641\u06CC\u0633 \u0628\u0627 \u06F3 \u0633\u0637\u062D \u0645\u06A9\u0634 \u0648 \u06F4 \u0633\u0631 \u0645\u062C\u0632\u0627 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u062C\u0648\u0634\u200C\u0647\u0627\u06CC \u0633\u0631\u0633\u06CC\u0627\u0647. \u0627\u0628\u0632\u0627\u0631 \u062F\u0631\u0645\u0627\u0646\u06CC \u0646\u06CC\u0633\u062A\u061B \u0645\u0648\u0627\u0631\u062F \u0627\u062D\u062A\u06CC\u0627\u0637 \u0631\u0648 \u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u062E\u0648\u0646\u06CC\u062F.",
    categorySlug: "beauty-health",
    categoryTitleFa: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A",
    sku: "BEA-MICRODERM-07",
    brand: "InFace",
    brandFa: "\u0627\u06CC\u0646\u200C\u0641\u06CC\u0633",
    image: "/assets/products/microderm.webp",
    retailPriceToman: 49e4,
    retailPriceRial: 49e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_air_mattress",
    slug: "car-air-mattress",
    title: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0633\u0641\u0631\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC \u0648 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC",
    seoTitle: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u062A\u0631\u0627\u0648\u0644\u200C\u0631\u0633\u062A \u0628\u0631\u0627\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0627 \u06F2 \u0628\u0627\u0644\u0634 \u0628\u0627\u062F\u06CC \u0648 \u067E\u0645\u067E \u0641\u0646\u062F\u06A9\u06CC\u061B \u0628\u0631\u0627\u06CC \u0627\u0633\u062A\u0631\u0627\u062D\u062A \u062F\u0631 \u0633\u0641\u0631\u0647\u0627\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC \u062C\u0627\u062F\u0647\u200C\u0627\u06CC. \u0628\u0628\u06CC\u0646\u06CC\u062F \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u0634 \u0686\u06CC\u0647.",
    categorySlug: "travel-camping",
    categoryTitleFa: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
    sku: "CMP-MATTRESS-1001-09",
    brand: "TravelRest",
    brandFa: "\u062A\u0631\u0627\u0648\u0644\u200C\u0631\u0633\u062A",
    image: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 118e4,
    retailPriceRial: 118e5,
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    id: "prod_ported_tsco_gamepad",
    slug: "tsco-wireless-gamepad",
    title: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0634\u0648\u06A9\u200C\u062F\u0627\u0631 \u062A\u0633\u06A9\u0648 \u0633\u0627\u0632\u06AF\u0627\u0631 \u0628\u0627 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC",
    seoTitle: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0628\u0631\u0627\u06CC \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u062A\u0633\u06A9\u0648 \u0628\u0627 \u062F\u0648 \u0645\u0648\u062A\u0648\u0631 \u0644\u0631\u0632\u0634\u060C \u0628\u0627\u062A\u0631\u06CC \u0634\u0627\u0631\u0698\u06CC \u0648 \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u06A9\u0627\u0645\u067E\u06CC\u0648\u062A\u0631 \u0648 \u06AF\u0648\u0634\u06CC. \u067E\u06CC\u0634 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0633\u0627\u0632\u06AF\u0627\u0631\u06CC \u0628\u0627\u0632\u06CC\u200C\u062A\u0648\u0646 \u0631\u0648 \u0686\u06A9 \u06A9\u0646\u06CC\u062F.",
    categorySlug: "digital",
    categoryTitleFa: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    sku: "GAM-TSCO-TG140W-10",
    brand: "TSCO",
    brandFa: "\u062A\u0633\u06A9\u0648",
    image: "https://images.unsplash.com/photo-1600080972464-8e5f35f63d08?w=600&auto=format&fit=crop&q=75&fm=webp",
    retailPriceToman: 78e4,
    retailPriceRial: 78e5,
    updatedAt: "2026-11-13T12:00:00Z"
  }
];
var SEO_CATEGORIES = [
  {
    slug: "digital",
    title: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644: \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u060C \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648\u0631\u0632\u0634\u06CC \u0648 \u06AF\u06CC\u0645\u200C\u067E\u062F | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u067E\u0631\u062A\u0627\u0628\u0644\u060C \u062F\u0648\u0631\u0628\u06CC\u0646 \u0627\u06A9\u0634\u0646 \u0648 \u062F\u0633\u062A\u0647 \u0628\u0627\u0632\u06CC \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644. \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0647\u0631 \u06A9\u062F\u0648\u0645 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u062E\u0648\u062F\u0634 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647.",
    h1: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    slug: "smart-home",
    title: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F: \u0634\u06CC\u06A9\u0631\u060C \u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u06CC\u0646\u06CC \u0634\u06CC\u06A9\u0631 \u0634\u0627\u0631\u0698\u06CC\u060C \u062C\u0627\u0631\u0648 \u0631\u0628\u0627\u062A\u06CC\u06A9 \u0648 \u0686\u0631\u0627\u063A \u062E\u0648\u0627\u0628 \u06A9\u0647\u06A9\u0634\u0627\u0646\u06CC \u0628\u0631\u0627\u06CC \u06A9\u0627\u0631\u0647\u0627\u06CC \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u06CC \u062E\u0648\u0646\u0647. \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u0646\u0648\u06CC\u0633\u06CC\u0645 \u0628\u0647 \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0646\u0645\u06CC\u200C\u062E\u0648\u0631\u0647.",
    h1: "\u0644\u0648\u0627\u0632\u0645 \u062E\u0627\u0646\u06AF\u06CC \u0647\u0648\u0634\u0645\u0646\u062F",
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    slug: "travel-camping",
    title: "\u062A\u062C\u0647\u06CC\u0632\u0627\u062A \u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF: \u0645\u06CC\u0646\u06CC\u200C\u067E\u0631\u0633\u0648 \u0648 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u062E\u0648\u062F\u0631\u0648 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0627\u0633\u067E\u0631\u0633\u0648\u0633\u0627\u0632 \u0647\u0645\u0631\u0627\u0647 \u0628\u062F\u0648\u0646 \u0628\u0631\u0642 \u0648 \u062A\u0634\u06A9 \u0628\u0627\u062F\u06CC \u0635\u0646\u062F\u0644\u06CC \u0639\u0642\u0628 \u062E\u0648\u062F\u0631\u0648 \u0628\u0631\u0627\u06CC \u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u060C \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0631\u0648\u0634\u0646 \u062F\u0631\u0628\u0627\u0631\u0647\u200C\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u0647\u0631 \u06A9\u062F\u0648\u0645 \u0627\u0632 \u062F\u0633\u062A\u06AF\u0627\u0647\u200C\u0647\u0627.",
    h1: "\u0633\u0641\u0631 \u0648 \u06A9\u0645\u067E\u06CC\u0646\u06AF",
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    slug: "beauty-health",
    title: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A: \u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0648 \u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u06CC\u06A9\u0631\u0648\u062F\u0631\u0645 \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u0633\u0637\u062D\u06CC \u0645\u0646\u0627\u0641\u0630 \u0648 \u0645\u0627\u0633\u0627\u0698\u0648\u0631 \u062A\u0641\u0646\u06AF\u06CC \u0628\u0631\u0627\u06CC \u0633\u0641\u062A\u06CC \u0639\u0636\u0644\u0647 \u0628\u0639\u062F \u0627\u0632 \u0648\u0631\u0632\u0634. \u0627\u0628\u0632\u0627\u0631 \u0645\u0631\u0627\u0642\u0628\u062A \u0631\u0648\u0632\u0645\u0631\u0647\u200C\u0646\u060C \u0646\u0647 \u062F\u0631\u0645\u0627\u0646\u061B \u0645\u0648\u0627\u0631\u062F \u0627\u062D\u062A\u06CC\u0627\u0637 \u0631\u0648 \u0628\u062E\u0648\u0646\u06CC\u062F.",
    h1: "\u0632\u06CC\u0628\u0627\u06CC\u06CC \u0648 \u0633\u0644\u0627\u0645\u062A",
    updatedAt: "2026-11-13T12:00:00Z"
  }
];
var SEO_ARTICLES = [
  {
    slug: "how-to-choose-a-real-mini-projector",
    oldSlugs: ["mechanical-keyboard-buying-guide"],
    title: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u062E\u0631\u06CC\u062F \u0645\u06CC\u0646\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631: \u0644\u0648\u0645\u0646 \u0648\u0627\u0642\u0639\u06CC (ANSI) \u0686\u06CC\u0647 \u0648 \u0686\u0642\u062F\u0631 \u0644\u0627\u0632\u0645\u0647\u061F",
    seoTitle: "\u0644\u0648\u0645\u0646 \u0648\u0627\u0642\u0639\u06CC (ANSI) \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0686\u06CC\u0647 \u0648 \u0686\u0642\u062F\u0631 \u0644\u0627\u0632\u0645\u0647\u061F | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0686\u0631\u0627 \u0639\u062F\u062F\u0647\u0627\u06CC \u0631\u0648\u06CC \u062C\u0639\u0628\u0647\u200C\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631\u0647\u0627 \u0628\u0627 \u0647\u0645 \u0645\u0642\u0627\u06CC\u0633\u0647 \u0646\u0645\u06CC\u200C\u0634\u0646 \u0648 \u0628\u0631\u0627\u06CC \u0627\u062A\u0627\u0642 \u062A\u0627\u0631\u06CC\u06A9 \u06CC\u0627 \u0646\u06CC\u0645\u0647\u200C\u0631\u0648\u0634\u0646 \u0648\u0627\u0642\u0639\u0627\u064B \u0686\u0646\u062F ANSI \u0644\u0648\u0645\u0646 \u0644\u0627\u0632\u0645\u0647.",
    author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    coverImage: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp",
    updatedAt: "2026-11-13T12:00:00Z",
    connectedProductId: "prod_ported_projector"
  },
  {
    slug: "smart-lighting-and-desk-setup",
    oldSlugs: ["anc-headphones-noise-cancelling-science"],
    title: "\u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0645\u0631\u062A\u0628\u200C\u062A\u0631: \u0686\u0637\u0648\u0631 \u06A9\u0627\u0628\u0644\u200C\u0647\u0627 \u0631\u0648 \u06A9\u0645 \u06A9\u0646\u06CC\u0645 \u0648 \u0646\u0648\u0631 \u0648 \u0635\u062F\u0627 \u0631\u0648 \u062C\u0645\u0639 \u06A9\u0646\u06CC\u0645\u061F",
    seoTitle: "\u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0645\u0631\u062A\u0628\u200C\u062A\u0631: \u06A9\u0627\u0628\u0644 \u06A9\u0645\u062A\u0631\u060C \u0646\u0648\u0631 \u0648 \u0635\u062F\u0627 \u062A\u0648\u06CC \u06CC\u0647 \u062C\u0627 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0686\u0637\u0648\u0631 \u0628\u0627 \u06CC\u0647 \u067E\u062F \u0634\u0627\u0631\u0698 \u0628\u06CC\u200C\u0633\u06CC\u0645 \u0648 \u0627\u0646\u062A\u062E\u0627\u0628 \u062F\u0631\u0633\u062A \u0646\u0648\u0631 \u06A9\u0627\u0631 \u0648 \u0646\u0648\u0631 \u0634\u0628\u060C \u06A9\u0627\u0628\u0644\u200C\u0647\u0627\u06CC \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0631\u0648 \u06A9\u0645 \u06A9\u0646\u06CC\u062F \u0648 \u06A9\u06CC \u062F\u0633\u062A\u06AF\u0627\u0647 \u0686\u0646\u062F\u06A9\u0627\u0631\u0647 \u0628\u0631\u0627\u062A\u0648\u0646 \u0644\u0627\u0632\u0645 \u0646\u06CC\u0633\u062A.",
    author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    coverImage: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp",
    updatedAt: "2026-11-13T12:00:00Z",
    connectedProductId: "prod_ported_g_lamp"
  },
  {
    slug: "fast-charging-battery-health-myths",
    oldSlugs: [],
    title: "\u0628\u0627\u0648\u0631\u0647\u0627\u06CC \u063A\u0644\u0637 \u062F\u0631\u0628\u0627\u0631\u0647 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC: \u0686\u06CC \u0648\u0627\u0642\u0639\u0627\u064B \u0639\u0645\u0631\u0634 \u0631\u0648 \u06A9\u0645 \u0645\u06CC\u200C\u06A9\u0646\u0647\u061F",
    seoTitle: "\u0628\u0627\u0648\u0631\u0647\u0627\u06CC \u063A\u0644\u0637 \u062F\u0631\u0628\u0627\u0631\u0647 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0686\u0631\u0627 \u0628\u0627\u062A\u0631\u06CC \u0644\u06CC\u062A\u06CC\u0648\u0645\u200C\u06CC\u0648\u0646 \u062D\u0627\u0641\u0638\u0647 \u0646\u062F\u0627\u0631\u0647\u060C \u0686\u0631\u0627 \u0646\u0628\u0627\u06CC\u062F \u062A\u0627 \u0635\u0641\u0631 \u062E\u0627\u0644\u06CC\u0634 \u06A9\u0631\u062F \u0648 \u06AF\u0631\u0645\u0627 \u0686\u0647 \u0628\u0644\u0627\u06CC\u06CC \u0633\u0631 \u0639\u0645\u0631 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC \u0645\u06CC\u200C\u0622\u0631\u0647.",
    author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    coverImage: "https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=800&q=75&fm=webp",
    updatedAt: "2026-11-13T12:00:00Z",
    connectedProductId: "prod_ported_shaker"
  }
];
var SEO_STATIC_PAGES = [
  {
    slug: "about-us",
    title: "\u062F\u0631\u0628\u0627\u0631\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 | \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647",
    description: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647\u061B \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0648 \u0627\u0639\u0644\u0627\u0645 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F.",
    h1: "\u062F\u0631\u0628\u0627\u0631\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    slug: "faq",
    title: "\u0642\u0648\u0627\u0646\u06CC\u0646\u060C \u0634\u0631\u0627\u06CC\u0637 \u062E\u0631\u06CC\u062F \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0642\u0648\u0627\u0646\u06CC\u0646 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636\u060C \u062C\u0632\u0626\u06CC\u0627\u062A \u0627\u0631\u0633\u0627\u0644\u060C \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9\u06CC\u060C \u0627\u0646\u0635\u0631\u0627\u0641 \u0642\u0628\u0644 \u0627\u0632 \u0627\u0631\u0633\u0627\u0644 \u0648 \u067E\u0627\u0633\u062E \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644 \u0645\u0634\u062A\u0631\u06CC\u0627\u0646 \u06AF\u064F\u0631\u062F\u06CC\u0647.",
    h1: "\u0642\u0648\u0627\u0646\u06CC\u0646 \u062E\u0631\u06CC\u062F \u0648 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0645\u062A\u062F\u0627\u0648\u0644",
    updatedAt: "2026-12-04T12:00:00Z"
  },
  {
    slug: "contact",
    title: "\u062A\u0645\u0627\u0633 \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647 | \u062A\u0644\u0641\u0646\u060C \u0646\u0634\u0627\u0646\u06CC \u0648 \u067E\u06CC\u0627\u0645 \u0622\u0646\u0644\u0627\u06CC\u0646",
    description: "\u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633 \u06F0\u06F9\u06F9\u06F8\u06F1\u06F0\u06F6\u06F2\u06F1\u06F0\u060C \u0646\u0634\u0627\u0646\u06CC \u062F\u0641\u062A\u0631 \u062A\u0647\u0631\u0627\u0646 (\u0628\u0644\u0648\u0627\u0631 \u06A9\u0634\u0627\u0648\u0631\u0632\u060C \u062E\u06CC\u0627\u0628\u0627\u0646 \u0648\u0635\u0627\u0644 \u0634\u06CC\u0631\u0627\u0632\u06CC)\u060C \u0627\u06CC\u0645\u06CC\u0644 \u0648 \u0641\u0631\u0645 \u062A\u0645\u0627\u0633 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647.",
    h1: "\u062A\u0645\u0627\u0633 \u0628\u0627 \u0645\u0627",
    updatedAt: "2026-12-04T12:00:00Z"
  },
  {
    slug: "privacy",
    title: "\u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0641\u0642\u0637 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0644\u0627\u0632\u0645 \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0631\u0648 \u0646\u06AF\u0647 \u0645\u06CC\u200C\u062F\u0627\u0631\u06CC\u0645\u060C \u0631\u062F\u06CC\u0627\u0628 \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC \u0646\u062F\u0627\u0631\u06CC\u0645 \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0645\u0627\u0633 \u0648 \u0646\u0634\u0627\u0646\u06CC \u0634\u0645\u0627 \u0631\u0648 \u0628\u0647 \u06A9\u0633\u06CC \u0646\u0645\u06CC\u200C\u062F\u06CC\u0645.",
    h1: "\u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0648 \u0627\u0645\u0646\u06CC\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A",
    updatedAt: "2026-11-13T12:00:00Z"
  },
  {
    slug: "licenses",
    title: "\u0645\u062C\u0648\u0632\u0647\u0627 \u0648 \u0646\u0645\u0627\u062F\u0647\u0627\u06CC \u0627\u0639\u062A\u0645\u0627\u062F | \u06AF\u064F\u0631\u062F\u06CC\u0647",
    description: "\u0645\u062D\u0644 \u062F\u0631\u062C \u0648 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0631\u0633\u0645\u06CC \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9\u06CC (\u0627\u06CC\u0646\u0645\u0627\u062F)\u060C \u06AF\u0648\u0627\u0647\u06CC \u067E\u0631\u062F\u0627\u062E\u062A \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644\u060C \u0646\u0634\u0627\u0646 \u0633\u0627\u0645\u0627\u0646\u062F\u0647\u06CC \u0648 \u062F\u0631\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0634\u0627\u067E\u0631\u06A9\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647.",
    h1: "\u0645\u062C\u0648\u0632\u0647\u0627 \u0648 \u0646\u0645\u0627\u062F\u0647\u0627\u06CC \u0627\u0639\u062A\u0645\u0627\u062F",
    updatedAt: "2026-12-04T12:00:00Z",
    noindex: true
  }
];
var PRODUCT_BY_SLUG = new Map(
  SEO_PRODUCTS.map((p) => [p.slug, p])
);
var PRODUCT_BY_ID = new Map(
  SEO_PRODUCTS.map((p) => [p.id, p])
);
var CATEGORY_BY_SLUG = new Map(
  SEO_CATEGORIES.map((c) => [c.slug, c])
);
var ARTICLE_BY_SLUG = new Map(
  SEO_ARTICLES.map((a) => [a.slug, a])
);
var STATIC_PAGE_BY_SLUG = new Map(
  SEO_STATIC_PAGES.map((p) => [p.slug, p])
);
function resolve301Redirect(urlPath) {
  let raw = urlPath.split("?")[0].split("#")[0];
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
  }
  let clean = decoded.trim();
  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.slice(0, -1);
  }
  const lower = clean.toLowerCase();
  const exactMap = {
    "/digital": "/category/digital",
    "/smart": "/category/smart-home",
    "/travel": "/category/travel-camping",
    "/health": "/category/beauty-health",
    "/about": "/page/about-us",
    "/terms": "/page/faq",
    "/page/terms": "/page/faq",
    "/pro-beam": "/product/portable-smart-projector",
    "/g-lamp": "/product/g-lamp-smart-speaker",
    "/auto-shaker": "/product/mini-shaker-blender",
    "/massage-gun": "/product/massage-gun",
    "/blog/mechanical-keyboard-buying-guide": "/blog/how-to-choose-a-real-mini-projector",
    "/blog/anc-headphones-noise-cancelling-science": "/blog/smart-lighting-and-desk-setup"
  };
  if (exactMap[lower]) {
    return exactMap[lower];
  }
  for (const art of SEO_ARTICLES) {
    for (const old of art.oldSlugs) {
      if (lower === `/blog/${old}`) {
        return `/blog/${art.slug}`;
      }
    }
  }
  if (lower.startsWith("/product/")) {
    const segment = lower.replace("/product/", "");
    for (const prod of SEO_PRODUCTS) {
      if (segment === prod.id || segment.startsWith(`${prod.id}-`) || segment.startsWith(`${prod.id}_`)) {
        return `/product/${prod.slug}`;
      }
    }
  }
  if (raw !== lower) {
    return lower;
  }
  return null;
}

// src/utils/formatters.ts
function formatCurrency(amount, currency = "TOMAN") {
  if (currency === "TOMAN") {
    return new Intl.NumberFormat("fa-IR").format(amount) + " \u062A\u0648\u0645\u0627\u0646";
  } else {
    const usd = amount / 7e4;
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 1 }).format(usd);
  }
}

// src/gordiyehKit.ts
function toCanonicalProductUrl(idOrSlug) {
  const dictionary = {
    "prod_ported_projector": "portable-smart-projector",
    "pro-beam": "portable-smart-projector",
    "portable-smart-projector": "portable-smart-projector",
    "prod_ported_g_lamp": "g-lamp-smart-speaker",
    "g-lamp": "g-lamp-smart-speaker",
    "g-lamp-smart-speaker": "g-lamp-smart-speaker",
    "prod_ported_shaker": "mini-shaker-blender",
    "auto-shaker": "mini-shaker-blender",
    "mini-shaker-blender": "mini-shaker-blender",
    "prod_ported_massage": "massage-gun",
    "massage-gun": "massage-gun",
    "prod_ported_action_cam": "4k-action-camera",
    "4k-action-camera": "4k-action-camera",
    "prod_ported_robot_vacuum": "robot-vacuum",
    "robot-vacuum": "robot-vacuum",
    "prod_ported_astronaut_lamp": "astronaut-galaxy-lamp",
    "astronaut-galaxy-lamp": "astronaut-galaxy-lamp",
    "prod_ported_minipresso": "minipresso-portable-espresso",
    "minipresso-portable-espresso": "minipresso-portable-espresso",
    "prod_ported_microderm": "microderm-blackhead-remover",
    "microderm-blackhead-remover": "microderm-blackhead-remover",
    "prod_ported_air_mattress": "car-air-mattress",
    "car-air-mattress": "car-air-mattress",
    "prod_ported_tsco_gamepad": "tsco-wireless-gamepad",
    "tsco-wireless-gamepad": "tsco-wireless-gamepad"
  };
  const key = idOrSlug.toLowerCase().trim();
  if (dictionary[key]) {
    return `/product/${dictionary[key]}`;
  }
  return `/product/${key}`;
}

// src/components/cms/GordiyehCoverFrame.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var COVER_THEME_PRESETS = [
  {
    id: "emerald-studio",
    name: "\u0633\u0628\u0632 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0648 \u0628\u0631\u0646\u062C\u06CC",
    description: "\u0642\u0627\u0628 \u06AF\u0627\u0644\u0631\u06CC \u0628\u0627\u0632 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0628\u0627 \u0627\u0645\u0636\u0627\u06CC \u0628\u0627\u0644\u0627\u06CC\u06CC\u060C \u0646\u0634\u0627\u0646 \u0632\u0645\u0631\u062F\u06CC\u0646 \u067E\u0627\u06CC\u06CC\u0646 \u0648 \u062E\u0637 \u0638\u0631\u06CC\u0641 \u0628\u0631\u0646\u062C\u06CC",
    swatchPrimary: "#1E4635",
    swatchAccent: "#C9A75A",
    photoLineRgba: "rgba(216, 183, 104, 0.72)",
    photoInnerLineRgba: "rgba(110, 231, 183, 0.42)",
    photoTextHex: "#F7F3EA",
    photoCornerScrimRgba: "rgba(9, 20, 14, 0.48)",
    studioLineRgba: "rgba(30, 70, 53, 0.34)",
    studioTextHex: "#183528",
    accentBarHex: "#D8B768"
  },
  {
    id: "botanical-dark",
    name: "\u0632\u0645\u0631\u062F \u0631\u0648\u0634\u0646 \u0648 \u0634\u0628",
    description: "\u0642\u0627\u0628 \u06AF\u0627\u0644\u0631\u06CC \u0632\u0645\u0631\u062F\u06CC \u062F\u0631\u062E\u0634\u0627\u0646 \u0628\u0631\u0627\u06CC \u0639\u06A9\u0633\u200C\u0647\u0627\u06CC \u0634\u0628\u060C \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u062A\u06CC\u0631\u0647 \u0648 \u0628\u0631\u0631\u0633\u06CC\u200C\u0647\u0627\u06CC \u0641\u0646\u06CC",
    swatchPrimary: "#0E1D16",
    swatchAccent: "#34D399",
    photoLineRgba: "rgba(110, 231, 183, 0.68)",
    photoInnerLineRgba: "rgba(52, 211, 153, 0.36)",
    photoTextHex: "#ECFDF5",
    photoCornerScrimRgba: "rgba(8, 18, 13, 0.54)",
    studioLineRgba: "rgba(21, 94, 66, 0.38)",
    studioTextHex: "#123828",
    accentBarHex: "#34D399"
  },
  {
    id: "cream-parchment",
    name: "\u0639\u0627\u062C\u06CC \u0645\u06CC\u0646\u06CC\u0645\u0627\u0644 \u0645\u062C\u0644\u0647",
    description: "\u0638\u0631\u0627\u0641\u062A \u0639\u0627\u062C\u06CC \u0622\u0631\u0627\u0645 \u0645\u062E\u0635\u0648\u0635 \u0645\u0642\u0627\u0644\u0647\u200C\u0647\u0627\u06CC \u062A\u062D\u0631\u06CC\u0631\u06CC\u0647 \u0648 \u0639\u06A9\u0633\u200C\u0647\u0627\u06CC \u0641\u0636\u0627\u06CC \u0631\u0648\u0634\u0646",
    swatchPrimary: "#EFE8D8",
    swatchAccent: "#1E4635",
    photoLineRgba: "rgba(247, 243, 234, 0.72)",
    photoInnerLineRgba: "rgba(201, 167, 90, 0.42)",
    photoTextHex: "#F7F3EA",
    photoCornerScrimRgba: "rgba(12, 22, 17, 0.44)",
    studioLineRgba: "rgba(74, 88, 79, 0.32)",
    studioTextHex: "#1E2D25",
    accentBarHex: "#EFE8D8"
  },
  {
    id: "botanical-gold",
    name: "\u0637\u0644\u0627\u06CC\u06CC \u0628\u0631\u0646\u062C\u06CC \u06AF\u0627\u0644\u0631\u06CC",
    description: "\u0642\u0627\u0628 \u0637\u0644\u0627\u06CC\u06CC \u0628\u0631\u0646\u062C\u06CC \u0645\u062C\u0644\u0633\u06CC \u0628\u0631\u0627\u06CC \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0648\u06CC\u0698\u0647 \u0648 \u0631\u0627\u0647\u0646\u0645\u0627\u0647\u0627\u06CC \u0634\u0627\u062E\u0635",
    swatchPrimary: "#182B22",
    swatchAccent: "#D8B768",
    photoLineRgba: "rgba(226, 195, 122, 0.78)",
    photoInnerLineRgba: "rgba(226, 195, 122, 0.38)",
    photoTextHex: "#F8EED3",
    photoCornerScrimRgba: "rgba(10, 18, 14, 0.50)",
    studioLineRgba: "rgba(161, 125, 48, 0.40)",
    studioTextHex: "#5C4313",
    accentBarHex: "#D8B768"
  }
];
function resolveCoverThemePreset(preset) {
  return COVER_THEME_PRESETS.find((p) => p.id === preset) || COVER_THEME_PRESETS[0];
}
var GordiyehCoverFrame = ({
  imageUrl,
  alt,
  category,
  title,
  subtitle,
  watermarkText = "\u06AF\u064F\u0631\u062F\u06CC\u0647",
  enabled = true,
  variant = "editorial",
  themePreset = "emerald-studio",
  showWatermark = true,
  showDecorations = true,
  showTitleOverlay,
  compact = false,
  objectFit = "cover",
  imageClassName = "",
  aspectClassName = "aspect-[16/9]",
  className = "",
  onImageError,
  children
}) => {
  const theme = resolveCoverThemePreset(themePreset);
  const effectiveShowTitle = typeof showTitleOverlay === "boolean" ? showTitleOverlay : !compact && (variant === "spotlight" || variant === "split-banner");
  const isStudioLight = variant === "minimal" || objectFit === "contain";
  const strokeColor = isStudioLight ? theme.studioLineRgba : theme.photoLineRgba;
  const wordmarkColor = isStudioLight ? theme.studioTextHex : theme.photoTextHex;
  const fitClass = objectFit === "contain" ? "object-contain p-3 sm:p-5" : "object-cover";
  const sizeClass = aspectClassName ? "w-full h-full block" : "w-full h-auto block";
  if (!enabled) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
      "div",
      {
        className: `relative overflow-hidden rounded-2xl bg-[var(--bg-card)] ${aspectClassName} ${className}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "img",
            {
              src: imageUrl,
              alt,
              referrerPolicy: "no-referrer",
              onError: onImageError,
              className: `${sizeClass} ${fitClass} ${imageClassName}`
            }
          ),
          children
        ]
      }
    );
  }
  const renderSignatureGalleryOverlay = () => {
    const showArcFrame = showDecorations && variant !== "minimal";
    const shouldRenderSignature = showWatermark && !(compact && variant === "minimal");
    if (!showArcFrame && !shouldRenderSignature) return null;
    const insetClass = compact ? "inset-2" : "inset-3 sm:inset-3.5";
    const topRightGap = compact ? "4.75rem" : "6.25rem";
    const topRightSideGap = compact ? "2.1rem" : "2.75rem";
    const bottomLeftGap = compact ? "2.5rem" : "3.35rem";
    const bottomLeftSideGap = compact ? "2.35rem" : "3.15rem";
    const radiusPx = compact ? 10 : 14;
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      shouldRenderSignature && !isStudioLight && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            "aria-hidden": "true",
            className: "pointer-events-none absolute top-0 right-0 w-44 h-20 z-[7]",
            style: {
              background: `radial-gradient(ellipse at top right, ${theme.photoCornerScrimRgba} 0%, transparent 72%)`
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            "aria-hidden": "true",
            className: "pointer-events-none absolute bottom-0 left-0 w-28 h-24 z-[7]",
            style: {
              background: `radial-gradient(ellipse at bottom left, ${theme.photoCornerScrimRgba} 0%, transparent 70%)`
            }
          }
        )
      ] }),
      showArcFrame && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { "aria-hidden": "true", className: `pointer-events-none absolute ${insetClass} z-[8]`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: "absolute top-0 left-0 h-[1.5px]",
            style: {
              left: `${radiusPx}px`,
              right: shouldRenderSignature ? topRightGap : `${radiusPx}px`,
              background: `linear-gradient(to left, transparent 0%, ${strokeColor} 18%, ${strokeColor} 100%)`
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: "absolute top-0 left-0",
            style: {
              width: `${radiusPx}px`,
              height: `${radiusPx}px`,
              borderTop: `1.5px solid ${strokeColor}`,
              borderLeft: `1.5px solid ${strokeColor}`,
              borderTopLeftRadius: `${radiusPx}px`
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: "absolute left-0 w-[1.5px]",
            style: {
              top: `${radiusPx}px`,
              bottom: shouldRenderSignature ? bottomLeftSideGap : `${radiusPx}px`,
              background: `linear-gradient(to top, transparent 0%, ${strokeColor} 20%, ${strokeColor} 100%)`
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: "absolute bottom-0 h-[1.5px]",
            style: {
              right: `${radiusPx}px`,
              left: shouldRenderSignature ? bottomLeftGap : `${radiusPx}px`,
              background: `linear-gradient(to right, transparent 0%, ${strokeColor} 20%, ${strokeColor} 100%)`
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: "absolute bottom-0 right-0",
            style: {
              width: `${radiusPx}px`,
              height: `${radiusPx}px`,
              borderBottom: `1.5px solid ${strokeColor}`,
              borderRight: `1.5px solid ${strokeColor}`,
              borderBottomRightRadius: `${radiusPx}px`
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: "absolute right-0 w-[1.5px]",
            style: {
              bottom: `${radiusPx}px`,
              top: shouldRenderSignature ? topRightSideGap : `${radiusPx}px`,
              background: `linear-gradient(to bottom, transparent 0%, ${strokeColor} 20%, ${strokeColor} 100%)`
            }
          }
        ),
        variant === "emerald-badge" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "span",
            {
              className: "absolute top-1.5 left-1.5 w-1.5 h-1.5 rounded-full",
              style: { backgroundColor: theme.accentBarHex }
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "span",
            {
              className: "absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full",
              style: { backgroundColor: theme.accentBarHex }
            }
          )
        ] })
      ] }),
      shouldRenderSignature && watermarkText && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
        "div",
        {
          "aria-hidden": "true",
          dir: "rtl",
          className: `pointer-events-none absolute z-10 flex items-center select-none font-['Vazirmatn',sans-serif] ${compact ? "top-[5px] right-2.5 gap-1.5" : "top-2 sm:top-2.5 right-3.5 sm:right-4 gap-2"}`,
          children: [
            showDecorations && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "span",
              {
                className: `${compact ? "w-[2px] h-3" : "w-[2.5px] h-4"} rounded-full shrink-0`,
                style: { backgroundColor: theme.accentBarHex }
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "span",
              {
                className: `${compact ? "text-[11px]" : "text-[13px] sm:text-sm"} font-extrabold tracking-tight leading-none whitespace-nowrap`,
                style: {
                  color: wordmarkColor,
                  textShadow: isStudioLight ? "0 1px 4px rgba(255,255,255,0.92)" : "0 1px 8px rgba(0,0,0,0.8)"
                },
                children: watermarkText
              }
            )
          ]
        }
      ),
      shouldRenderSignature && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "div",
        {
          "aria-hidden": "true",
          className: `pointer-events-none absolute z-10 select-none flex items-center justify-center ${compact ? "bottom-1.5 left-2" : "bottom-2 sm:bottom-2.5 left-2.5 sm:left-3"}`,
          children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "img",
            {
              src: "/assets/gordiyeh-logo-emblem.webp?v=7",
              alt: "\u06AF\u064F\u0631\u062F\u06CC\u0647",
              className: `${compact ? "h-5" : "h-6 sm:h-7"} w-auto object-contain shrink-0 ${isStudioLight ? "drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]" : "drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"}`
            }
          )
        }
      )
    ] });
  };
  if (variant === "split-banner") {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
      "div",
      {
        dir: "rtl",
        className: `relative overflow-hidden rounded-2xl bg-[#122019] grid grid-cols-12 font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "col-span-5 relative flex flex-col justify-between p-4 sm:p-7 bg-gradient-to-b from-[#162B21] via-[#111E18] to-[#0B1510] text-[#F7F3EA] border-l border-white/10", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "relative z-10 flex items-center justify-between gap-2", children: [
              showWatermark && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold tracking-tight text-[#F7F3EA]", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                  "img",
                  {
                    src: "/assets/gordiyeh-logo-emblem.webp?v=7",
                    alt: "\u06AF\u064F\u0631\u062F\u06CC\u0647",
                    className: "h-5 w-auto object-contain"
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: watermarkText })
              ] }),
              category && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[10px] sm:text-[11px] font-medium text-[#A7D7C0] whitespace-nowrap", children: category })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "relative z-10 space-y-2.5 my-auto py-2", children: [
              showDecorations && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "div",
                {
                  className: "w-8 h-[2px] opacity-85 rounded-full",
                  style: { backgroundColor: theme.accentBarHex }
                }
              ),
              title && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "text-sm sm:text-lg lg:text-xl font-bold leading-[1.65] line-clamp-3 text-[#F7F3EA]", children: title }),
              subtitle && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "text-[11px] sm:text-xs text-[#CFDCD4] line-clamp-2 leading-[1.75]", children: subtitle })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "relative z-10 flex items-center justify-between text-[10px] tracking-widest text-[#A7D7C0]/75 font-mono", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "GORDIYEH" }) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "col-span-7 relative overflow-hidden bg-[#182B22]", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "img",
            {
              src: imageUrl,
              alt,
              referrerPolicy: "no-referrer",
              onError: onImageError,
              className: `${sizeClass} ${fitClass} ${imageClassName}`
            }
          ) }),
          children
        ]
      }
    );
  }
  if (variant === "reference-clean") {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
      "div",
      {
        dir: "rtl",
        className: `relative overflow-hidden rounded-2xl bg-[#111E18] font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "img",
            {
              src: imageUrl,
              alt: "",
              "aria-hidden": "true",
              referrerPolicy: "no-referrer",
              className: "absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-45"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "div",
            {
              "aria-hidden": "true",
              className: "pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0F1E17]/75 via-[#152B21]/60 to-[#09120E]/85"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "absolute inset-x-8 sm:inset-x-12 top-9 bottom-9 flex items-center justify-center", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "relative h-full w-full max-w-[80%] rounded-2xl overflow-hidden bg-white shadow-2xl flex items-center justify-center p-2.5", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "img",
            {
              src: imageUrl,
              alt,
              referrerPolicy: "no-referrer",
              onError: onImageError,
              className: `max-w-full max-h-full object-contain rounded-lg ${imageClassName}`
            }
          ) }) }),
          renderSignatureGalleryOverlay(),
          effectiveShowTitle && title && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 sm:px-8 pb-5 sm:pb-7 pt-10 bg-gradient-to-t from-[#09120E]/90 via-[#09120E]/45 to-transparent", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "max-w-2xl space-y-1.5 pr-2", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "div",
              {
                className: "w-8 h-[2px] rounded-full opacity-90",
                style: { backgroundColor: theme.accentBarHex }
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "text-sm sm:text-lg font-bold text-[#F7F3EA] line-clamp-2 leading-[1.6]", children: title })
          ] }) }),
          children
        ]
      }
    );
  }
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "div",
    {
      dir: "rtl",
      className: `relative overflow-hidden rounded-2xl bg-[var(--bg-card)] font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "img",
          {
            src: imageUrl,
            alt,
            referrerPolicy: "no-referrer",
            onError: onImageError,
            className: `${sizeClass} ${fitClass} ${imageClassName}`
          }
        ),
        effectiveShowTitle && title && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            "aria-hidden": "true",
            className: "pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#09120E]/90 via-[#09120E]/45 to-transparent z-[6]"
          }
        ),
        renderSignatureGalleryOverlay(),
        effectiveShowTitle && title && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 sm:px-8 pb-5 sm:pb-7 pt-10 pl-14", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "space-y-1.5 max-w-3xl", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "flex items-center gap-2.5", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "span",
              {
                className: "w-6 h-[2px] rounded-full shrink-0",
                style: { backgroundColor: theme.accentBarHex }
              }
            ),
            category && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "inline-block text-xs font-medium text-[#D1FAE5]", children: category })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "text-base sm:text-xl font-bold text-[#F7F3EA] line-clamp-2 leading-[1.65] drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]", children: title }),
          subtitle && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "text-xs sm:text-[13px] text-[#DCE6E0] line-clamp-1 leading-[1.7]", children: subtitle })
        ] }) }),
        children
      ]
    }
  );
};

// src/components/cms/BlockRenderer.tsx
var import_lucide_react = require("lucide-react");
var import_jsx_runtime2 = require("react/jsx-runtime");
var BlockRenderer = ({
  blocks,
  products = {},
  onAddToCart,
  onOpenProduct,
  className = ""
}) => {
  if (!blocks || blocks.length === 0) {
    return null;
  }
  const renderHeading = (block) => {
    const baseClasses = "font-black tracking-tight text-[var(--text-main)] scroll-mt-20 leading-snug";
    if (block.level === 2) {
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: `${baseClasses} text-xl sm:text-2xl mt-8 mb-4 pb-2 border-b border-[var(--border-color)]`, children: block.text }, block.id);
    }
    if (block.level === 3) {
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: `${baseClasses} text-lg sm:text-xl mt-6 mb-3`, children: block.text }, block.id);
    }
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { className: `${baseClasses} text-base sm:text-lg mt-5 mb-2`, children: block.text }, block.id);
  };
  const renderParagraph = (block) => {
    let colorClass = "text-[var(--text-main)]";
    if (block.colorToken === "accent") colorClass = "text-[var(--accent-primary)] font-semibold";
    else if (block.colorToken === "secondary") colorClass = "text-[var(--accent-secondary)] font-semibold";
    else if (block.colorToken === "muted") colorClass = "text-[var(--text-muted)]";
    else if (block.colorToken === "warning") colorClass = "text-amber-500 font-medium";
    const cleanHtml = sanitizeInlineHtml(block.html);
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      "p",
      {
        className: `leading-relaxed text-sm sm:text-base my-3.5 ${colorClass}`,
        dangerouslySetInnerHTML: { __html: cleanHtml }
      },
      block.id
    );
  };
  const renderList = (block) => {
    if (block.ordered) {
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ol", { className: "list-decimal list-inside space-y-1.5 my-4 text-sm sm:text-base text-[var(--text-main)] pr-2", children: block.items.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { className: "leading-relaxed", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: item }) }, idx)) }, block.id);
    }
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { className: "list-disc list-inside space-y-1.5 my-4 text-sm sm:text-base text-[var(--text-main)] pr-2", children: block.items.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { className: "leading-relaxed", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: item }) }, idx)) }, block.id);
  };
  const renderImage = (block) => {
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("figure", { className: "my-6 space-y-2", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        GordiyehCoverFrame,
        {
          imageUrl: block.url,
          alt: block.alt,
          variant: "editorial",
          themePreset: "emerald-studio",
          showTitleOverlay: false,
          showWatermark: true,
          showDecorations: true,
          aspectClassName: "",
          className: "rounded-2xl shadow-sm",
          imageClassName: "h-auto max-h-[560px] object-cover transition-transform duration-300"
        }
      ),
      block.caption && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("figcaption", { className: "text-center text-xs text-[var(--text-muted)] italic pt-1", children: block.caption })
    ] }, block.id);
  };
  const renderProductCard = (block) => {
    const product = products[block.productId];
    if (!product) {
      return null;
    }
    const canonicalUrl = toCanonicalProductUrl(product.id);
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
      "aside",
      {
        className: "my-7 p-4 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-active)] shadow-theme-glow relative overflow-hidden flex flex-col sm:flex-row items-center gap-5 transition-all",
        "aria-label": `\u0645\u0634\u0627\u0647\u062F\u0647 ${product.title}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "a",
            {
              href: canonicalUrl,
              onClick: (e) => {
                if (onOpenProduct) {
                  e.preventDefault();
                  onOpenProduct(product);
                }
              },
              className: "w-40 aspect-[4/3] rounded-xl overflow-hidden bg-[var(--bg-surface)] shrink-0 cursor-pointer",
              children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                "img",
                {
                  src: product.image,
                  alt: product.title,
                  referrerPolicy: "no-referrer",
                  className: "w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                }
              )
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "flex-1 min-w-0 space-y-2 w-full text-right", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "text-[11px] font-semibold text-[var(--accent-primary)] font-mono", children: [
              "\u0645\u062D\u0635\u0648\u0644 \u0645\u0631\u062A\u0628\u0637 \u2022 ",
              product.brandFa || product.brand || "\u06AF\u064F\u0631\u062F\u06CC\u0647"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "a",
              {
                href: canonicalUrl,
                onClick: (e) => {
                  if (onOpenProduct) {
                    e.preventDefault();
                    onOpenProduct(product);
                  }
                },
                className: "block text-sm sm:text-base font-bold text-[var(--text-main)] hover:text-[var(--accent-primary)] transition-colors line-clamp-2 leading-relaxed",
                children: product.title
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "text-base font-black text-[var(--text-main)] font-mono pt-1", children: formatCurrency(product.retailPrice, "TOMAN") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "flex items-center gap-2 pt-2", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                "a",
                {
                  href: canonicalUrl,
                  onClick: (e) => {
                    if (onOpenProduct) {
                      e.preventDefault();
                      onOpenProduct(product);
                    }
                  },
                  className: "px-3.5 py-1.5 rounded-xl text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] transition-colors flex items-center gap-1.5",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u0645\u0634\u0627\u0647\u062F\u0647 \u0645\u062D\u0635\u0648\u0644" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_lucide_react.ExternalLink, { className: "w-3 h-3 text-[var(--text-muted)]" })
                  ]
                }
              ),
              onAddToCart && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                "button",
                {
                  onClick: () => onAddToCart(product),
                  className: "px-4 py-1.5 rounded-xl text-xs font-bold text-white accent-gradient-bg hover:opacity-90 shadow-sm transition-all flex items-center gap-1.5 cursor-pointer",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_lucide_react.ShoppingBag, { className: "w-3.5 h-3.5" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u0627\u0641\u0632\u0648\u062F\u0646 \u0628\u0647 \u0633\u0628\u062F" })
                  ]
                }
              )
            ] })
          ] })
        ]
      },
      block.id
    );
  };
  const renderCallout = (block) => {
    let containerClass = "bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]";
    let icon = /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_lucide_react.Info, { className: "w-5 h-5 text-[var(--accent-text)] shrink-0" });
    if (block.intent === "warning") {
      containerClass = "bg-amber-500/10 border-amber-600/35 text-[var(--text-main)]";
      icon = /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_lucide_react.AlertTriangle, { className: "w-5 h-5 text-amber-500 shrink-0" });
    } else if (block.intent === "tip") {
      containerClass = "bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--text-main)]";
      icon = /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_lucide_react.Lightbulb, { className: "w-5 h-5 text-[var(--accent-text)] shrink-0" });
    }
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
      "div",
      {
        className: `my-5 p-4 rounded-xl border flex items-start gap-3 text-xs sm:text-sm leading-relaxed ${containerClass}`,
        children: [
          icon,
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "space-y-1 flex-1 min-w-0", children: [
            block.title && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "font-bold", children: block.title }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "whitespace-pre-line", children: block.text })
          ] })
        ]
      },
      block.id
    );
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: `prose-gordiyeh ${className}`, children: blocks.map((block) => {
    switch (block.type) {
      case "heading":
        return renderHeading(block);
      case "paragraph":
        return renderParagraph(block);
      case "list":
        return renderList(block);
      case "image":
        return renderImage(block);
      case "product_card":
        return renderProductCard(block);
      case "callout":
        return renderCallout(block);
      default:
        return null;
    }
  }) });
};

// server/seoEngine.ts
function toAbsoluteUrl(urlOrPath, cleanBase) {
  if (!urlOrPath) return `${cleanBase}/assets/gordiyeh-logo-emblem.webp`;
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  const normalized = urlOrPath.startsWith("/") ? urlOrPath : `/${urlOrPath}`;
  return `${cleanBase}${normalized}`;
}
function resolveWithLiveCatalog(seoProd, liveById) {
  const live = liveById.get(seoProd.id);
  if (!live) {
    return { ...seoProd, inStock: true };
  }
  const activeOffer = live.supplierOffers?.find((o) => o.id === live.selectedOfferId) || live.supplierOffers?.[0];
  const offerHasStock = activeOffer ? Number(activeOffer.stock || 0) > 0 : true;
  const statusAvailable = live.status !== "OUT_OF_STOCK" && live.status !== "KILL_LIST" && live.status !== "UNPUBLISHED";
  const livePriceToman = typeof live.retailPrice === "number" && live.retailPrice > 0 ? live.retailPrice : seoProd.retailPriceToman;
  return {
    ...seoProd,
    title: live.title || seoProd.title,
    seoTitle: live.seoTitle || seoProd.seoTitle,
    description: live.seoDescription || live.description || seoProd.description,
    sku: live.sku || seoProd.sku,
    brand: live.brand || seoProd.brand,
    brandFa: live.brandFa || seoProd.brandFa,
    image: live.image || seoProd.image,
    retailPriceToman: livePriceToman,
    retailPriceRial: livePriceToman * 10,
    updatedAt: live.updatedAt || seoProd.updatedAt,
    inStock: statusAvailable && offerHasStock
  };
}
function getLiveProductMap() {
  try {
    const products = CommerceDB.getProducts();
    return new Map(products.map((p) => [p.id, p]));
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
function formatToman(amount) {
  return new Intl.NumberFormat("fa-IR").format(amount);
}
function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function getSiteUrl(req) {
  if (process.env.SITE_URL && process.env.SITE_URL.trim()) {
    return process.env.SITE_URL.trim().replace(/\/+$/, "");
  }
  if (req) {
    const proto = req.get("x-forwarded-proto") || req.protocol || "https";
    const host = req.get("host") || "gordiyeh.ir";
    return `${proto}://${host}`;
  }
  return "https://gordiyeh.ir";
}
function getRobotsTxt(siteUrl) {
  return `User-agent: *
Disallow: /cart
Disallow: /checkout
Disallow: /receipt
Disallow: /login
Disallow: /orders
Disallow: /invoice
Disallow: /privacy-hub
Disallow: /tasks
Disallow: /admin
Disallow: /offline
Disallow: /search
Disallow: /compare
Allow: /

Sitemap: ${siteUrl}/sitemap.xml
`;
}
var cachedSitemapXml = "";
var cachedSitemapTimestamp = "";
var cachedSitemapSiteUrl = "";
async function getSitemapXmlAsync(siteUrl) {
  const cleanBase = siteUrl.replace(/\/+$/, "");
  const liveMap = getLiveProductMap();
  let latestProductTs = "";
  for (const p of liveMap.values()) {
    if (p.updatedAt && p.updatedAt > latestProductTs) latestProductTs = p.updatedAt;
  }
  const latestDbTs = `${await getLatestContentTimestamp()}|${latestProductTs}`;
  if (cachedSitemapXml && cachedSitemapTimestamp === latestDbTs && cachedSitemapSiteUrl === cleanBase) {
    return cachedSitemapXml;
  }
  const entries = [];
  entries.push({
    loc: `${cleanBase}/`,
    lastmod: "2026-11-09"
  });
  for (const cat of SEO_CATEGORIES) {
    entries.push({
      loc: `${cleanBase}/category/${cat.slug}`,
      lastmod: cat.updatedAt ? cat.updatedAt.split("T")[0] : void 0
    });
  }
  const seenSlugs = /* @__PURE__ */ new Set();
  for (const prod of SEO_PRODUCTS) {
    const live = liveMap.get(prod.id);
    if (live && live.status === "KILL_LIST") continue;
    const modTs = live?.updatedAt || prod.updatedAt;
    seenSlugs.add(prod.slug);
    entries.push({
      loc: `${cleanBase}/product/${prod.slug}`,
      lastmod: modTs ? modTs.split("T")[0] : void 0
    });
  }
  for (const live of liveMap.values()) {
    if (live.slug && !seenSlugs.has(live.slug) && live.status === "PUBLISHED") {
      seenSlugs.add(live.slug);
      entries.push({
        loc: `${cleanBase}/product/${live.slug}`,
        lastmod: live.updatedAt ? live.updatedAt.split("T")[0] : void 0
      });
    }
  }
  entries.push({
    loc: `${cleanBase}/blog`,
    lastmod: "2026-11-08"
  });
  const publishedDocs = await listAllDocuments("all", false);
  if (publishedDocs.length > 0) {
    for (const doc of publishedDocs) {
      if (doc.noindex || doc.status !== "PUBLISHED") continue;
      const pathPrefix = doc.kind === "article" ? "/blog/" : "/page/";
      entries.push({
        loc: `${cleanBase}${pathPrefix}${doc.slug}`,
        lastmod: doc.contentModifiedAt ? doc.contentModifiedAt.split("T")[0] : doc.updatedAt.split("T")[0]
      });
    }
  } else {
    for (const art of SEO_ARTICLES) {
      entries.push({
        loc: `${cleanBase}/blog/${art.slug}`,
        lastmod: art.updatedAt ? art.updatedAt.split("T")[0] : void 0
      });
    }
    for (const page of SEO_STATIC_PAGES) {
      entries.push({
        loc: `${cleanBase}/page/${page.slug}`,
        lastmod: page.updatedAt ? page.updatedAt.split("T")[0] : void 0
      });
    }
  }
  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;
  for (const entry of entries) {
    xml += `
  <url>
    <loc>${escapeXml(entry.loc)}</loc>`;
    if (entry.lastmod) {
      xml += `
    <lastmod>${entry.lastmod}</lastmod>`;
    }
    xml += `
  </url>`;
  }
  xml += `
</urlset>`;
  cachedSitemapXml = xml;
  cachedSitemapTimestamp = latestDbTs;
  cachedSitemapSiteUrl = cleanBase;
  return xml;
}
function getSitemapXml(siteUrl) {
  if (cachedSitemapXml) return cachedSitemapXml;
  return getSitemapXmlStaticSync(siteUrl);
}
function getSitemapXmlStaticSync(siteUrl) {
  const cleanBase = siteUrl.replace(/\/+$/, "");
  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;
  const entries = [
    { loc: `${cleanBase}/`, lastmod: "2026-11-09" },
    ...SEO_CATEGORIES.map((c) => ({ loc: `${cleanBase}/category/${c.slug}`, lastmod: c.updatedAt?.split("T")[0] })),
    ...SEO_PRODUCTS.map((p) => ({ loc: `${cleanBase}/product/${p.slug}`, lastmod: p.updatedAt?.split("T")[0] })),
    { loc: `${cleanBase}/blog`, lastmod: "2026-11-08" },
    ...SEO_ARTICLES.map((a) => ({ loc: `${cleanBase}/blog/${a.slug}`, lastmod: a.updatedAt?.split("T")[0] })),
    ...SEO_STATIC_PAGES.map((p) => ({ loc: `${cleanBase}/page/${p.slug}`, lastmod: p.updatedAt?.split("T")[0] }))
  ];
  for (const entry of entries) {
    xml += `
  <url>
    <loc>${escapeXml(entry.loc)}</loc>`;
    if (entry.lastmod) xml += `
    <lastmod>${entry.lastmod}</lastmod>`;
    xml += `
  </url>`;
  }
  xml += `
</urlset>`;
  return xml;
}
async function renderStorefrontSeoPageAsync(urlPath, query, siteUrl, rawHtmlTemplate) {
  const cleanBase = siteUrl.replace(/\/+$/, "");
  const legacyRedirect = resolve301Redirect(urlPath);
  if (legacyRedirect) {
    return {
      status: 301,
      isNoindex: false,
      html: "",
      redirectUrl: legacyRedirect
    };
  }
  let cleanPath = urlPath.trim();
  if (cleanPath.length > 1 && cleanPath.endsWith("/")) {
    cleanPath = cleanPath.slice(0, -1);
  }
  const slugPart = cleanPath.replace(/^\/(?:blog|page)\//, "");
  if (slugPart) {
    const historicalRedirect = await resolveDirectSlugRedirect(slugPart);
    if (historicalRedirect) {
      return {
        status: 301,
        isNoindex: false,
        html: "",
        redirectUrl: historicalRedirect
      };
    }
  }
  let statusCode = 200;
  let isNoindex = false;
  let isNofollow = false;
  let title = "\u06AF\u064F\u0631\u062F\u06CC\u0647 | \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647";
  let description = "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u06AF\u06CC\u0645 \u0686\u0647 \u0645\u0634\u06A9\u0644\u06CC \u0631\u0648 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0627\u0632 \u062F\u0633\u062A\u0634 \u0628\u0631\u0646\u0645\u06CC\u200C\u0622\u062F \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636\u0634 \u0686\u06CC\u0647. \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647.";
  let canonicalUrl = `${cleanBase}${cleanPath}`;
  let ogImage = `${cleanBase}/assets/gordiyeh-logo-emblem.webp`;
  let ogType = "website";
  let h1Text = "";
  let bodyContent = "";
  let initialDataScript = "";
  const jsonLdList = [];
  const orgSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "\u06AF\u064F\u0631\u062F\u06CC\u0647 (GORDIYEH)",
    "url": `${cleanBase}/`,
    "logo": `${cleanBase}/assets/gordiyeh-logo-emblem.webp`,
    "sameAs": []
  };
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "\u06AF\u064F\u0631\u062F\u06CC\u0647",
    "url": `${cleanBase}/`,
    "potentialAction": {
      "@type": "SearchAction",
      "target": `${cleanBase}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string"
    }
  };
  const breadcrumbItems = [
    { name: "\u062E\u0627\u0646\u0647", url: `${cleanBase}/` }
  ];
  if (cleanPath === "/" || cleanPath === "") {
    canonicalUrl = `${cleanBase}/`;
    title = "\u06AF\u064F\u0631\u062F\u06CC\u0647 | \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0648\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647";
    description = "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u0645\u06CC\u200C\u06AF\u06CC\u0645 \u0686\u0647 \u0645\u0634\u06A9\u0644\u06CC \u0631\u0648 \u062D\u0644 \u0645\u06CC\u200C\u06A9\u0646\u0647\u060C \u0686\u0647 \u06A9\u0627\u0631\u06CC \u0627\u0632 \u062F\u0633\u062A\u0634 \u0628\u0631\u0646\u0645\u06CC\u200C\u0622\u062F \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636\u0634 \u0686\u06CC\u0647. \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647.";
    h1Text = "\u06AF\u062C\u062A\u200C\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u06CC\u0647 \u06A9\u0627\u0631 \u0631\u0648\u0632\u0645\u0631\u0647 \u0631\u0648 \u0631\u0627\u062D\u062A\u200C\u062A\u0631 \u0645\u06CC\u200C\u06A9\u0646\u0646";
    jsonLdList.push(orgSchema);
    jsonLdList.push(websiteSchema);
    bodyContent = `
      <div class="ssr-page">
        <h1>${h1Text}</h1>
        <p>${description}</p>
        <div class="ssr-categories">
          ${SEO_CATEGORIES.map((c) => `<a href="/category/${c.slug}">${c.h1}</a>`).join(" \u2022 ")}
        </div>
      </div>
    `;
  } else if (cleanPath.startsWith("/category/")) {
    const catSlug = cleanPath.replace(/^\/category\//, "").split("/")[0];
    const category = CATEGORY_BY_SLUG.get(catSlug);
    if (!category) {
      statusCode = 404;
      isNoindex = true;
      title = "\u062F\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u06F4\u06F0\u06F4 | \u06AF\u064F\u0631\u062F\u06CC\u0647";
      description = "\u0627\u06CC\u0646 \u062F\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u062A\u0648\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F.";
      h1Text = "\u062F\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F4";
      bodyContent = `<h1>${h1Text}</h1><p>${description}</p>`;
    } else {
      canonicalUrl = `${cleanBase}/category/${category.slug}`;
      title = category.title;
      description = category.description;
      h1Text = category.h1;
      breadcrumbItems.push({ name: category.h1, url: canonicalUrl });
      const liveMap = getLiveProductMap();
      const catProducts = SEO_PRODUCTS.filter((p) => p.categorySlug === category.slug).map(
        (p) => resolveWithLiveCatalog(p, liveMap)
      );
      bodyContent = `
        <div class="ssr-category-page">
          <nav aria-label="Breadcrumb">
            ${breadcrumbItems.map((b) => `<a href="${b.url}">${b.name}</a>`).join(" / ")}
          </nav>
          <h1>${h1Text}</h1>
          <p>${description}</p>
          <div class="ssr-product-grid">
            ${catProducts.map((p) => `
              <div class="ssr-product-card">
                <a href="/product/${p.slug}">
                  <h2>${p.title}</h2>
                  <span class="price">${formatToman(p.retailPriceToman)} \u062A\u0648\u0645\u0627\u0646</span>
                </a>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }
  } else if (cleanPath.startsWith("/product/")) {
    const prodSlug = cleanPath.replace(/^\/product\//, "").split("/")[0];
    const liveMap = getLiveProductMap();
    const baseProduct = PRODUCT_BY_SLUG.get(prodSlug);
    let product = baseProduct ? resolveWithLiveCatalog(baseProduct, liveMap) : void 0;
    if (!product) {
      for (const lp of liveMap.values()) {
        if (lp.slug === prodSlug && lp.status !== "KILL_LIST") {
          const matchedCat = SEO_CATEGORIES.find((c) => c.h1 === lp.category || c.slug === lp.category) || SEO_CATEGORIES[0];
          const activeOffer = lp.supplierOffers?.find((o) => o.id === lp.selectedOfferId) || lp.supplierOffers?.[0];
          const offerHasStock = activeOffer ? Number(activeOffer.stock || 0) > 0 : true;
          product = {
            id: lp.id,
            slug: lp.slug,
            title: lp.title,
            seoTitle: lp.seoTitle,
            description: lp.seoDescription || lp.description || lp.title,
            categorySlug: matchedCat.slug,
            categoryTitleFa: matchedCat.h1,
            sku: lp.sku,
            brand: lp.brand || "Gordiyeh",
            brandFa: lp.brandFa || lp.brand || "\u06AF\u064F\u0631\u062F\u06CC\u0647",
            image: lp.image,
            retailPriceToman: lp.retailPrice,
            retailPriceRial: lp.retailPrice * 10,
            updatedAt: lp.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
            inStock: lp.status !== "OUT_OF_STOCK" && lp.status !== "UNPUBLISHED" && offerHasStock
          };
          break;
        }
      }
    }
    if (!product) {
      statusCode = 404;
      isNoindex = true;
      title = "\u0645\u062D\u0635\u0648\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u06F4\u06F0\u06F4 | \u06AF\u064F\u0631\u062F\u06CC\u0647";
      description = "\u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u062A\u0648\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F.";
      h1Text = "\u0645\u062D\u0635\u0648\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F4";
      bodyContent = `<h1>${h1Text}</h1><p>${description}</p>`;
    } else {
      canonicalUrl = `${cleanBase}/product/${product.slug}`;
      const rawTitle = product.seoTitle || `${product.title} | \u06AF\u064F\u0631\u062F\u06CC\u0647`;
      title = rawTitle.length > 60 ? rawTitle.slice(0, 58) + "\u2026" : rawTitle;
      const rawDesc = product.description;
      description = rawDesc.length > 160 ? rawDesc.slice(0, 158) + "\u2026" : rawDesc;
      h1Text = product.title;
      ogImage = toAbsoluteUrl(product.image, cleanBase);
      ogType = "product";
      const cat = CATEGORY_BY_SLUG.get(product.categorySlug);
      if (cat) {
        breadcrumbItems.push({ name: cat.h1, url: `${cleanBase}/category/${cat.slug}` });
      }
      breadcrumbItems.push({ name: product.title, url: canonicalUrl });
      jsonLdList.push({
        "@context": "https://schema.org",
        "@type": "Product",
        "name": product.title,
        "image": ogImage,
        "description": product.description,
        "sku": product.sku,
        "brand": {
          "@type": "Brand",
          "name": product.brandFa || product.brand
        },
        "offers": {
          "@type": "Offer",
          "url": canonicalUrl,
          "price": product.retailPriceRial,
          "priceCurrency": "IRR",
          "priceSpecification": {
            "@type": "UnitPriceSpecification",
            "price": product.retailPriceToman,
            "priceCurrency": "TOMAN"
          },
          "itemCondition": "https://schema.org/NewCondition",
          "availability": product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
        }
      });
      bodyContent = `
        <div class="ssr-product-page">
          <nav aria-label="Breadcrumb">
            ${breadcrumbItems.map((b) => `<a href="${b.url}">${b.name}</a>`).join(" / ")}
          </nav>
          <h1>${h1Text}</h1>
          <div class="ssr-price-box">
            <span class="ssr-price">${formatToman(product.retailPriceToman)} \u062A\u0648\u0645\u0627\u0646</span>
            <span class="ssr-availability">${product.inStock ? "\u0645\u0648\u062C\u0648\u062F \u062F\u0631 \u0627\u0646\u0628\u0627\u0631" : "\u0646\u0627\u0645\u0648\u062C\u0648\u062F"}</span>
          </div>
          <div class="ssr-description">
            <p>${product.description}</p>
          </div>
        </div>
      `;
    }
  } else if (cleanPath === "/blog") {
    canonicalUrl = `${cleanBase}/blog`;
    title = "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u06AF\u062C\u062A\u200C\u0647\u0627 \u0648 \u0645\u062C\u0644\u0647 | \u06AF\u064F\u0631\u062F\u06CC\u0647";
    description = "\u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0628\u062E\u0648\u0646\u06CC\u062F: \u062A\u0641\u0627\u0648\u062A \u0644\u0648\u0645\u0646 \u0648\u0627\u0642\u0639\u06CC ANSI\u060C \u0645\u0631\u062A\u0628 \u06A9\u0631\u062F\u0646 \u0645\u06CC\u0632 \u06A9\u0627\u0631 \u0648 \u0628\u0627\u0648\u0631\u0647\u0627\u06CC \u063A\u0644\u0637 \u062F\u0631\u0628\u0627\u0631\u0647 \u0628\u0627\u062A\u0631\u06CC \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u0634\u0627\u0631\u0698\u06CC.";
    h1Text = "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u0648 \u0645\u062C\u0644\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647";
    breadcrumbItems.push({ name: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628", url: canonicalUrl });
    const publishedArticles = await listAllDocuments("article", false);
    bodyContent = `
      <div class="ssr-blog-list">
        <h1>${h1Text}</h1>
        <p>${description}</p>
        <ul>
          ${publishedArticles.map((a) => `<li><a href="/blog/${a.slug}">${a.title}</a></li>`).join("")}
        </ul>
      </div>
    `;
  } else if (cleanPath.startsWith("/blog/") || cleanPath.startsWith("/page/")) {
    const isBlog = cleanPath.startsWith("/blog/");
    const docKind = isBlog ? "article" : "page";
    const slug = cleanPath.replace(/^\/(?:blog|page)\//, "").split("/")[0];
    const isPreview = Boolean(query.preview_token) && query.preview_token === getDraftPreviewToken();
    let document2 = await getDocumentBySlug(slug, docKind, isPreview);
    if (!document2) {
      if (isBlog) {
        const seedArt = ARTICLE_BY_SLUG.get(slug);
        if (seedArt) {
          document2 = {
            id: `art_${seedArt.slug}`,
            kind: "article",
            slug: seedArt.slug,
            title: seedArt.title,
            seoTitle: seedArt.seoTitle || seedArt.title,
            seoDescription: seedArt.description,
            derivedPlainText: seedArt.description,
            author: seedArt.author || "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
            coverImage: seedArt.coverImage || "",
            status: "PUBLISHED",
            noindex: false,
            updatedAt: seedArt.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
            publishedAt: seedArt.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
            blocks: [{ id: "seed_p1", type: "paragraph", text: seedArt.description }]
          };
        }
      } else {
        const seedPage = STATIC_PAGE_BY_SLUG.get(slug);
        if (seedPage) {
          document2 = {
            id: `page_${seedPage.slug}`,
            kind: "page",
            slug: seedPage.slug,
            title: seedPage.title,
            seoTitle: seedPage.title,
            seoDescription: seedPage.description,
            derivedPlainText: seedPage.description,
            author: "\u062A\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
            status: "PUBLISHED",
            noindex: Boolean(seedPage.noindex),
            updatedAt: seedPage.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
            publishedAt: seedPage.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
            blocks: [{ id: "seed_p1", type: "paragraph", text: seedPage.description }]
          };
        }
      }
    }
    if (!document2) {
      statusCode = 404;
      isNoindex = true;
      title = "\u0635\u0641\u062D\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u06F4\u06F0\u06F4 | \u06AF\u064F\u0631\u062F\u06CC\u0647";
      description = "\u0627\u06CC\u0646 \u0635\u0641\u062D\u0647 \u062A\u0648\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F.";
      h1Text = "\u0635\u0641\u062D\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F4";
      bodyContent = `<h1>${h1Text}</h1><p>${description}</p>`;
    } else {
      canonicalUrl = document2.canonicalUrl || `${cleanBase}/${docKind === "article" ? "blog" : "page"}/${document2.slug}`;
      const baseDocTitle = document2.seoTitle || document2.title;
      title = baseDocTitle.includes("\u06AF\u064F\u0631\u062F\u06CC\u0647") ? baseDocTitle : `${baseDocTitle} | \u06AF\u064F\u0631\u062F\u06CC\u0647`;
      description = document2.seoDescription || document2.derivedPlainText.substring(0, 160);
      h1Text = document2.title;
      isNoindex = document2.noindex || document2.slug === "licenses";
      isNofollow = document2.slug === "licenses";
      ogImage = document2.coverImage || ogImage;
      ogType = isBlog ? "article" : "website";
      if (isBlog) {
        breadcrumbItems.push({ name: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628", url: `${cleanBase}/blog` });
      }
      breadcrumbItems.push({ name: document2.title, url: canonicalUrl });
      if (isBlog) {
        jsonLdList.push({
          "@context": "https://schema.org",
          "@type": "Article",
          "headline": document2.title,
          "description": description,
          "image": ogImage,
          "datePublished": document2.publishedAt || document2.updatedAt,
          "dateModified": document2.contentModifiedAt || document2.updatedAt,
          "author": {
            "@type": "Person",
            "name": document2.author
          },
          "publisher": {
            "@type": "Organization",
            "name": "\u06AF\u064F\u0631\u062F\u06CC\u0647 (GORDIYEH)",
            "logo": {
              "@type": "ImageObject",
              "url": `${cleanBase}/assets/gordiyeh-logo-emblem.webp`
            }
          }
        });
      }
      const productIds = document2.blocks.filter((b) => b.type === "product_card").map((b) => b.productId);
      const productMap = {};
      for (const pid of productIds) {
        const prod = CommerceDB.getProductById(pid) || PORTED_PRODUCTS.find((p) => p.id === pid);
        if (prod) productMap[pid] = prod;
      }
      const renderedBlocks = (0, import_server.renderToString)(
        import_react.default.createElement(BlockRenderer, {
          blocks: document2.blocks,
          products: productMap
        })
      );
      bodyContent = `
        <article class="ssr-document ssr-${docKind}">
          <nav aria-label="Breadcrumb">
            ${breadcrumbItems.map((b) => `<a href="${b.url}">${b.name}</a>`).join(" / ")}
          </nav>
          <h1>${h1Text}</h1>
          <div class="ssr-blocks">${renderedBlocks}</div>
        </article>
      `;
      const initialPayload = JSON.stringify({ document: document2, products: productMap }).replace(/</g, "\\u003c");
      initialDataScript = `<script>window.__INITIAL_DATA__ = ${initialPayload};</script>`;
    }
  } else if (cleanPath === "/catalog") {
    canonicalUrl = `${cleanBase}/catalog`;
    title = "\u0622\u0631\u0634\u06CC\u0648 \u0648 \u0641\u0647\u0631\u0633\u062A \u06A9\u0627\u0645\u0644 \u0645\u062D\u0635\u0648\u0644\u0627\u062A | \u06AF\u064F\u0631\u062F\u06CC\u0647";
    description = "\u0645\u0634\u0627\u0647\u062F\u0647 \u0648 \u0641\u06CC\u0644\u062A\u0631 \u0647\u0645\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u0628\u0627 \u0645\u0634\u062E\u0635\u0627\u062A \u0648\u0627\u0642\u0639\u06CC \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636.";
    h1Text = "\u0647\u0645\u0647\u200C\u06CC \u0645\u062D\u0635\u0648\u0644\u200C\u0647\u0627\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647";
    bodyContent = `<h1>${h1Text}</h1><p>${description}</p>`;
  } else if (cleanPath === "/help" || cleanPath === "/faq") {
    canonicalUrl = `${cleanBase}${cleanPath}`;
    title = "\u0631\u0627\u0647\u0646\u0645\u0627 \u0648 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u0634\u062A\u0631\u06CC\u0627\u0646 | \u06AF\u064F\u0631\u062F\u06CC\u0647";
    description = "\u067E\u0627\u0633\u062E \u0633\u0648\u0627\u0644\u0627\u062A \u0645\u062A\u062F\u0627\u0648\u0644\u060C \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0633\u0641\u0627\u0631\u0634 \u0648 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u06A9\u0627\u0644\u0627 \u062F\u0631 \u06AF\u064F\u0631\u062F\u06CC\u0647.";
    h1Text = "\u0645\u0631\u06A9\u0632 \u0631\u0627\u0647\u0646\u0645\u0627 \u0648 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647";
    bodyContent = `<h1>${h1Text}</h1><p>${description}</p>`;
  } else if (cleanPath === "/cart" || cleanPath === "/checkout" || cleanPath === "/receipt" || cleanPath === "/login" || cleanPath === "/orders" || cleanPath === "/account" || cleanPath === "/dashboard" || cleanPath === "/profile" || cleanPath === "/invoice" || cleanPath === "/privacy-hub" || cleanPath === "/tasks" || cleanPath === "/admin" || cleanPath === "/offline" || cleanPath === "/search" || cleanPath === "/compare") {
    isNoindex = true;
    title = cleanPath === "/account" || cleanPath === "/orders" || cleanPath === "/login" ? "\u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0648 \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u0645\u0646 | \u06AF\u064F\u0631\u062F\u06CC\u0647" : "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647";
    h1Text = title;
    bodyContent = `<h1>${h1Text}</h1>`;
  } else {
    statusCode = 404;
    isNoindex = true;
    title = "\u0635\u0641\u062D\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F4 | \u06AF\u064F\u0631\u062F\u06CC\u0647";
    description = "\u0627\u06CC\u0646 \u0635\u0641\u062D\u0647 \u062A\u0648\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F.";
    h1Text = "\u0635\u0641\u062D\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F - \u062E\u0637\u0627\u06CC \u06F4\u06F0\u06F4";
    bodyContent = `<h1>${h1Text}</h1><p>${description}</p>`;
  }
  let metaTags = `
    <title>${escapeXml(title)}</title>
    <meta name="description" content="${escapeXml(description)}" />
    <link rel="canonical" href="${escapeXml(canonicalUrl)}" />
    <meta property="og:title" content="${escapeXml(title)}" />
    <meta property="og:description" content="${escapeXml(description)}" />
    <meta property="og:image" content="${escapeXml(ogImage)}" />
    <meta property="og:url" content="${escapeXml(canonicalUrl)}" />
    <meta property="og:type" content="${escapeXml(ogType)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeXml(title)}" />
    <meta name="twitter:description" content="${escapeXml(description)}" />
    <meta name="twitter:image" content="${escapeXml(ogImage)}" />
  `;
  if (isNoindex) {
    metaTags += `
    <meta name="robots" content="${isNofollow ? "noindex, nofollow" : "noindex, follow"}" />`;
  }
  for (const schema of jsonLdList) {
    metaTags += `
    <script type="application/ld+json">${JSON.stringify(schema)}</script>`;
  }
  if (initialDataScript) {
    metaTags += `
    ${initialDataScript}`;
  }
  let finalHtml = rawHtmlTemplate;
  if (!finalHtml.includes('dir="rtl"')) {
    finalHtml = finalHtml.replace(/<html[^>]*>/i, '<html lang="fa" dir="rtl">');
  }
  finalHtml = finalHtml.replace(/<title>.*?<\/title>/is, metaTags);
  finalHtml = finalHtml.replace('<div id="root"></div>', `<div id="root">${bodyContent}</div>`);
  return {
    status: statusCode,
    isNoindex,
    isNofollow,
    html: finalHtml
  };
}

// server/services/socialPublishService.ts
function maskSecret(secret) {
  const s = (secret || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  return `${s.slice(0, 4)}\u2022\u2022\u2022\u2022\u2022\u2022${s.slice(-4)}`;
}
function escapeHtml(text) {
  return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function getEffectiveConfig() {
  const saved = CommerceDB.getIntegration("social_channels")?.config || {};
  const envTgToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const envTgChat = (process.env.TELEGRAM_CHAT_ID || "").trim();
  const envBaleToken = (process.env.BALE_BOT_TOKEN || "").trim();
  const envBaleChat = (process.env.BALE_CHAT_ID || "").trim();
  const envEitaaToken = (process.env.EITAA_API_TOKEN || "").trim();
  const envEitaaChat = (process.env.EITAA_CHAT_ID || "").trim();
  const envIgToken = (process.env.INSTAGRAM_ACCESS_TOKEN || "").trim();
  const envIgUser = (process.env.INSTAGRAM_IG_USER_ID || "").trim();
  return {
    autoPublishBlogToSocial: Boolean(saved.autoPublishBlogToSocial),
    telegram: {
      enabled: typeof saved.telegram?.enabled === "boolean" ? saved.telegram.enabled : Boolean(envTgToken && envTgChat),
      botToken: (saved.telegram?.botToken || envTgToken || "").trim(),
      chatId: (saved.telegram?.chatId || envTgChat || "").trim()
    },
    bale: {
      enabled: typeof saved.bale?.enabled === "boolean" ? saved.bale.enabled : Boolean(envBaleToken && envBaleChat),
      botToken: (saved.bale?.botToken || envBaleToken || "").trim(),
      chatId: (saved.bale?.chatId || envBaleChat || "").trim()
    },
    eitaa: {
      enabled: typeof saved.eitaa?.enabled === "boolean" ? saved.eitaa.enabled : Boolean(envEitaaToken && envEitaaChat),
      apiToken: (saved.eitaa?.apiToken || envEitaaToken || "").trim(),
      chatId: (saved.eitaa?.chatId || envEitaaChat || "").trim()
    },
    instagram: {
      enabled: typeof saved.instagram?.enabled === "boolean" ? saved.instagram.enabled : Boolean(envIgToken && envIgUser),
      accessToken: (saved.instagram?.accessToken || envIgToken || "").trim(),
      igUserId: (saved.instagram?.igUserId || envIgUser || "").trim()
    },
    webhook: {
      enabled: typeof saved.webhook?.enabled === "boolean" ? saved.webhook.enabled : true
    }
  };
}
function getSocialChannelsPublicStatus() {
  const saved = CommerceDB.getIntegration("social_channels")?.config || {};
  const eff = getEffectiveConfig();
  const hooks = CommerceDB.getWebhooks().filter((w) => w.enabled);
  return {
    autoPublishBlogToSocial: eff.autoPublishBlogToSocial,
    telegram: {
      enabled: eff.telegram.enabled,
      hasToken: Boolean(eff.telegram.botToken),
      maskedToken: maskSecret(eff.telegram.botToken),
      chatId: eff.telegram.chatId,
      source: saved.telegram?.botToken ? "database" : process.env.TELEGRAM_BOT_TOKEN ? "env" : "unconfigured"
    },
    bale: {
      enabled: eff.bale.enabled,
      hasToken: Boolean(eff.bale.botToken),
      maskedToken: maskSecret(eff.bale.botToken),
      chatId: eff.bale.chatId,
      source: saved.bale?.botToken ? "database" : process.env.BALE_BOT_TOKEN ? "env" : "unconfigured"
    },
    eitaa: {
      enabled: eff.eitaa.enabled,
      hasToken: Boolean(eff.eitaa.apiToken),
      maskedToken: maskSecret(eff.eitaa.apiToken),
      chatId: eff.eitaa.chatId,
      source: saved.eitaa?.apiToken ? "database" : process.env.EITAA_API_TOKEN ? "env" : "unconfigured"
    },
    instagram: {
      enabled: eff.instagram.enabled,
      hasToken: Boolean(eff.instagram.accessToken),
      maskedToken: maskSecret(eff.instagram.accessToken),
      igUserId: eff.instagram.igUserId,
      source: saved.instagram?.accessToken ? "database" : process.env.INSTAGRAM_ACCESS_TOKEN ? "env" : "unconfigured"
    },
    webhook: {
      enabled: eff.webhook.enabled,
      activeHooksCount: hooks.length
    }
  };
}
function saveSocialChannelsConfig(patch) {
  const current = CommerceDB.getIntegration("social_channels")?.config || {};
  const nextToken = (incoming, existing) => {
    if (typeof incoming !== "string") return existing || "";
    const trimmed = incoming.trim();
    if (!trimmed || trimmed.includes("\u2022\u2022\u2022\u2022")) return existing || "";
    return trimmed;
  };
  const nextConfig = {
    autoPublishBlogToSocial: typeof patch?.autoPublishBlogToSocial === "boolean" ? patch.autoPublishBlogToSocial : Boolean(current.autoPublishBlogToSocial),
    telegram: {
      enabled: typeof patch?.telegram?.enabled === "boolean" ? patch.telegram.enabled : Boolean(current.telegram?.enabled),
      botToken: nextToken(patch?.telegram?.botToken, current.telegram?.botToken),
      chatId: typeof patch?.telegram?.chatId === "string" ? patch.telegram.chatId.trim() : current.telegram?.chatId || ""
    },
    bale: {
      enabled: typeof patch?.bale?.enabled === "boolean" ? patch.bale.enabled : Boolean(current.bale?.enabled),
      botToken: nextToken(patch?.bale?.botToken, current.bale?.botToken),
      chatId: typeof patch?.bale?.chatId === "string" ? patch.bale.chatId.trim() : current.bale?.chatId || ""
    },
    eitaa: {
      enabled: typeof patch?.eitaa?.enabled === "boolean" ? patch.eitaa.enabled : Boolean(current.eitaa?.enabled),
      apiToken: nextToken(patch?.eitaa?.apiToken, current.eitaa?.apiToken),
      chatId: typeof patch?.eitaa?.chatId === "string" ? patch.eitaa.chatId.trim() : current.eitaa?.chatId || ""
    },
    instagram: {
      enabled: typeof patch?.instagram?.enabled === "boolean" ? patch.instagram.enabled : Boolean(current.instagram?.enabled),
      accessToken: nextToken(patch?.instagram?.accessToken, current.instagram?.accessToken),
      igUserId: typeof patch?.instagram?.igUserId === "string" ? patch.instagram.igUserId.trim() : current.instagram?.igUserId || ""
    },
    webhook: {
      enabled: typeof patch?.webhook?.enabled === "boolean" ? patch.webhook.enabled : typeof current.webhook?.enabled === "boolean" ? current.webhook.enabled : true
    }
  };
  CommerceDB.saveIntegration("social_channels", nextConfig);
  return getSocialChannelsPublicStatus();
}
function isPublicHttpsUrl(raw) {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return false;
    return validateWebhookUrl(raw.trim()).isSafe;
  } catch {
    return false;
  }
}
async function fetchJsonWithTimeout(url, init, timeoutMs = 12e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, redirect: "error" });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text.slice(0, 300) };
    }
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}
function buildMessengerHtmlCaption(payload) {
  const lines = [];
  if (payload.title) {
    lines.push(`<b>${escapeHtml(payload.title)}</b>`);
    lines.push("");
  }
  lines.push(escapeHtml(payload.caption));
  if (payload.targetUrl && validateWebhookUrl(payload.targetUrl).isSafe) {
    lines.push("");
    lines.push(`<a href="${escapeHtml(payload.targetUrl)}">\u0645\u0634\u0627\u0647\u062F\u0647 \u0648 \u062E\u0631\u06CC\u062F \u0622\u0646\u0644\u0627\u06CC\u0646 \u062F\u0631 \u06AF\u064F\u0631\u062F\u06CC\u0647</a>`);
  }
  return lines.join("\n").slice(0, 4e3);
}
async function publishTelegram(cfg, payload) {
  if (!cfg.enabled || !cfg.botToken || !cfg.chatId) {
    return { channel: "telegram", ok: false, error: "\u06A9\u0627\u0646\u0627\u0644 \u062A\u0644\u06AF\u0631\u0627\u0645 \u0641\u0639\u0627\u0644 \u06CC\u0627 \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A (\u062A\u0648\u06A9\u0646 \u0631\u0628\u0627\u062A \u06CC\u0627 \u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0646\u0627\u0644 \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647)." };
  }
  const base = `https://api.telegram.org/bot${cfg.botToken}`;
  const htmlCaption = buildMessengerHtmlCaption(payload);
  const inlineKeyboard = payload.targetUrl && isPublicHttpsUrl(payload.targetUrl) ? { inline_keyboard: [[{ text: "\u{1F6CD} \u0645\u0634\u0627\u0647\u062F\u0647 \u0648 \u062E\u0631\u06CC\u062F \u0622\u0646\u0644\u0627\u06CC\u0646", url: payload.targetUrl }]] } : void 0;
  try {
    if (isPublicHttpsUrl(payload.imageUrl) && htmlCaption.length <= 1024) {
      const { status: status2, data: data2 } = await fetchJsonWithTimeout(`${base}/sendPhoto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: cfg.chatId,
          photo: payload.imageUrl,
          caption: htmlCaption,
          parse_mode: "HTML",
          ...inlineKeyboard ? { reply_markup: inlineKeyboard } : {}
        })
      });
      if (status2 >= 200 && status2 < 300 && data2?.ok) {
        return { channel: "telegram", ok: true, messageId: String(data2.result?.message_id || "") };
      }
      return { channel: "telegram", ok: false, error: data2?.description || `\u062E\u0637\u0627\u06CC \u062A\u0644\u06AF\u0631\u0627\u0645 (HTTP ${status2})` };
    }
    const { status, data } = await fetchJsonWithTimeout(`${base}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: cfg.chatId,
        text: htmlCaption,
        parse_mode: "HTML",
        disable_web_page_preview: false,
        ...inlineKeyboard ? { reply_markup: inlineKeyboard } : {}
      })
    });
    if (status >= 200 && status < 300 && data?.ok) {
      return { channel: "telegram", ok: true, messageId: String(data.result?.message_id || "") };
    }
    return { channel: "telegram", ok: false, error: data?.description || `\u062E\u0637\u0627\u06CC \u062A\u0644\u06AF\u0631\u0627\u0645 (HTTP ${status})` };
  } catch (err) {
    return { channel: "telegram", ok: false, error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 API \u062A\u0644\u06AF\u0631\u0627\u0645" };
  }
}
async function publishBale(cfg, payload) {
  if (!cfg.enabled || !cfg.botToken || !cfg.chatId) {
    return { channel: "bale", ok: false, error: "\u06A9\u0627\u0646\u0627\u0644 \u0628\u0644\u0647 \u0641\u0639\u0627\u0644 \u06CC\u0627 \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A (\u062A\u0648\u06A9\u0646 \u0628\u0627\u0632\u0648\u06CC \u0628\u0644\u0647 \u06CC\u0627 \u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0646\u0627\u0644 \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647)." };
  }
  const base = `https://tapi.bale.ai/bot${cfg.botToken}`;
  const textParts = [payload.title ? `${payload.title}
` : "", payload.caption, payload.targetUrl ? `

\u0645\u0634\u0627\u0647\u062F\u0647 \u062F\u0631 \u0633\u0627\u06CC\u062A:
${payload.targetUrl}` : ""].filter(Boolean).join("");
  try {
    if (isPublicHttpsUrl(payload.imageUrl) && textParts.length <= 1024) {
      const { status: status2, data: data2 } = await fetchJsonWithTimeout(`${base}/sendPhoto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: cfg.chatId,
          photo: payload.imageUrl,
          caption: textParts
        })
      });
      if (status2 >= 200 && status2 < 300 && data2?.ok) {
        return { channel: "bale", ok: true, messageId: String(data2.result?.message_id || "") };
      }
      return { channel: "bale", ok: false, error: data2?.description || `\u062E\u0637\u0627\u06CC \u0628\u0644\u0647 (HTTP ${status2})` };
    }
    const { status, data } = await fetchJsonWithTimeout(`${base}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: cfg.chatId,
        text: textParts.slice(0, 4e3)
      })
    });
    if (status >= 200 && status < 300 && data?.ok) {
      return { channel: "bale", ok: true, messageId: String(data.result?.message_id || "") };
    }
    return { channel: "bale", ok: false, error: data?.description || `\u062E\u0637\u0627\u06CC \u0628\u0644\u0647 (HTTP ${status})` };
  } catch {
    return { channel: "bale", ok: false, error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 API \u0628\u0644\u0647" };
  }
}
async function publishEitaa(cfg, payload) {
  if (!cfg.enabled || !cfg.apiToken || !cfg.chatId) {
    return { channel: "eitaa", ok: false, error: "\u06A9\u0627\u0646\u0627\u0644 \u0627\u06CC\u062A\u0627 \u0641\u0639\u0627\u0644 \u06CC\u0627 \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A (\u062A\u0648\u06A9\u0646 \u0627\u06CC\u062A\u0627\u06CC\u0627\u0631 \u06CC\u0627 \u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0646\u0627\u0644 \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647)." };
  }
  const text = [payload.title ? `${payload.title}
` : "", payload.caption, payload.targetUrl ? `

${payload.targetUrl}` : ""].filter(Boolean).join("").slice(0, 4e3);
  try {
    const form = new URLSearchParams();
    form.set("chat_id", cfg.chatId);
    form.set("text", text);
    form.set("pin", "0");
    form.set("disable_notification", "0");
    const { status, data } = await fetchJsonWithTimeout(`https://eitaayar.ir/api/${cfg.apiToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString()
    });
    if (status >= 200 && status < 300 && data?.ok) {
      return { channel: "eitaa", ok: true, messageId: String(data.result?.message_id || "") };
    }
    return { channel: "eitaa", ok: false, error: data?.description || data?.message || `\u062E\u0637\u0627\u06CC \u0627\u06CC\u062A\u0627 (HTTP ${status})` };
  } catch {
    return { channel: "eitaa", ok: false, error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633 \u0627\u06CC\u062A\u0627\u06CC\u0627\u0631" };
  }
}
async function publishInstagram(cfg, payload) {
  if (!cfg.enabled || !cfg.accessToken || !cfg.igUserId) {
    return { channel: "instagram", ok: false, error: "\u062D\u0633\u0627\u0628 \u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645 \u0641\u0639\u0627\u0644 \u06CC\u0627 \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A (Access Token \u06CC\u0627 IG User ID \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647)." };
  }
  if (!isPublicHttpsUrl(payload.imageUrl)) {
    return { channel: "instagram", ok: false, error: "\u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645 Graph API \u0628\u0631\u0627\u06CC \u0627\u0646\u062A\u0634\u0627\u0631 \u067E\u0633\u062A \u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u0622\u062F\u0631\u0633 \u062A\u0635\u0648\u06CC\u0631 \u0639\u0645\u0648\u0645\u06CC \u0628\u0627 \u067E\u0631\u0648\u062A\u06A9\u0644 HTTPS \u0627\u0633\u062A." };
  }
  const fullCaption = [payload.title, payload.caption, payload.targetUrl ? `\u{1F517} \u0644\u06CC\u0646\u06A9 \u0645\u062D\u0635\u0648\u0644: ${payload.targetUrl}` : ""].filter(Boolean).join("\n\n").slice(0, 2200);
  const graphBase = `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.igUserId)}`;
  try {
    const createBody = new URLSearchParams();
    createBody.set("image_url", String(payload.imageUrl));
    createBody.set("caption", fullCaption);
    createBody.set("access_token", cfg.accessToken);
    const containerRes = await fetchJsonWithTimeout(`${graphBase}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: createBody.toString()
    });
    if (containerRes.status < 200 || containerRes.status >= 300 || !containerRes.data?.id) {
      return {
        channel: "instagram",
        ok: false,
        error: containerRes.data?.error?.message || `\u062E\u0637\u0627 \u062F\u0631 \u0633\u0627\u062E\u062A \u0645\u062F\u06CC\u0627 \u06A9\u0627\u0646\u062A\u06CC\u0646\u0631 \u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645 (HTTP ${containerRes.status})`
      };
    }
    const pubBody = new URLSearchParams();
    pubBody.set("creation_id", String(containerRes.data.id));
    pubBody.set("access_token", cfg.accessToken);
    const publishRes = await fetchJsonWithTimeout(`${graphBase}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: pubBody.toString()
    });
    if (publishRes.status >= 200 && publishRes.status < 300 && publishRes.data?.id) {
      return { channel: "instagram", ok: true, messageId: String(publishRes.data.id) };
    }
    return {
      channel: "instagram",
      ok: false,
      error: publishRes.data?.error?.message || `\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u0634\u0627\u0631 \u0646\u0647\u0627\u06CC\u06CC \u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645 (HTTP ${publishRes.status})`
    };
  } catch {
    return { channel: "instagram", ok: false, error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 Meta Graph API" };
  }
}
function enqueueSocialWebhooks(payload) {
  const hooks = CommerceDB.getWebhooks().filter((h) => h.enabled);
  if (hooks.length === 0) {
    return { channel: "webhook", ok: false, error: "\u0647\u06CC\u0686 \u0648\u0628\u200C\u0647\u0648\u06A9 \u0641\u0639\u0627\u0644\u06CC (n8n / Make) \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." };
  }
  const db2 = CommerceDB.getRawDb();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  let queuedCount = 0;
  for (const hook of hooks) {
    const ssrf = validateWebhookUrl(hook.url);
    if (!ssrf.isSafe) continue;
    db2.prepare(`
      INSERT INTO outbox_events (
        id, topic, schema_version, payload, status, next_retry_at, created_at
      ) VALUES (?, 'webhook:dispatch', 1, ?, 'PENDING', ?, ?)
    `).run(
      `evt_socwh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      JSON.stringify({
        url: hook.url,
        event: "social.publish",
        body: {
          ...payload,
          publishedAt: nowIso
        }
      }),
      nowIso,
      nowIso
    );
    queuedCount++;
  }
  if (queuedCount === 0) {
    return { channel: "webhook", ok: false, error: "\u0648\u0628\u200C\u0647\u0648\u06A9\u200C\u0647\u0627\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u0628\u0647 \u062F\u0644\u06CC\u0644 \u0642\u0648\u0627\u0646\u06CC\u0646 \u0627\u0645\u0646\u06CC\u062A\u06CC \u0645\u0633\u062F\u0648\u062F \u06CC\u0627 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0647\u0633\u062A\u0646\u062F." };
  }
  return { channel: "webhook", ok: true, queued: true, messageId: `queued:${queuedCount}` };
}
async function publishToSocialChannels(channels, payload) {
  const cfg = getEffectiveConfig();
  let selected = Array.isArray(channels) && channels.length > 0 ? channels : [];
  if (selected.length === 0) {
    if (cfg.telegram.enabled) selected.push("telegram");
    if (cfg.bale.enabled) selected.push("bale");
    if (cfg.eitaa.enabled) selected.push("eitaa");
    if (cfg.instagram.enabled) selected.push("instagram");
    if (cfg.webhook.enabled && CommerceDB.getWebhooks().some((w) => w.enabled)) selected.push("webhook");
  }
  if (selected.length === 0) {
    return [{ channel: "telegram", ok: false, error: "\u0647\u06CC\u0686 \u06A9\u0627\u0646\u0627\u0644 \u0641\u0639\u0627\u0644\u06CC \u0628\u0631\u0627\u06CC \u0627\u0646\u062A\u0634\u0627\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u06CC\u0627 \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." }];
  }
  const results = [];
  for (const ch of selected) {
    if (ch === "telegram") results.push(await publishTelegram(cfg.telegram, payload));
    else if (ch === "bale") results.push(await publishBale(cfg.bale, payload));
    else if (ch === "eitaa") results.push(await publishEitaa(cfg.eitaa, payload));
    else if (ch === "instagram") results.push(await publishInstagram(cfg.instagram, payload));
    else if (ch === "webhook") results.push(enqueueSocialWebhooks(payload));
  }
  return results;
}
async function processDueScheduledSocialPosts() {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const due = CommerceDB.claimDueScheduledSocialPosts(nowIso, 5);
  let published = 0;
  let failed = 0;
  for (const job of due) {
    try {
      const results = await publishToSocialChannels(job.channels, job.payload);
      const anySuccess = results.some((r) => r.ok);
      if (anySuccess) {
        published++;
        CommerceDB.completeScheduledSocialPost(job.id, "PUBLISHED", results, null);
      } else {
        failed++;
        const firstErr = results.find((r) => r.error)?.error || "\u0627\u0646\u062A\u0634\u0627\u0631 \u062F\u0631 \u06A9\u0627\u0646\u0627\u0644\u200C\u0647\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F.";
        CommerceDB.completeScheduledSocialPost(job.id, "FAILED", results, firstErr);
      }
    } catch (err) {
      failed++;
      CommerceDB.completeScheduledSocialPost(job.id, "FAILED", [], err?.message || "Unexpected scheduler error");
    }
  }
  return { processed: due.length, published, failed };
}
async function maybeAutoPublishCmsDocument(doc, siteUrl) {
  if (!doc || doc.status !== "PUBLISHED" || doc.noindex) return;
  const cfg = getEffectiveConfig();
  if (!cfg.autoPublishBlogToSocial) return;
  const dedupeKey = `cms_social_autopublished:${doc.id}`;
  const already = CommerceDB.getKvJson(dedupeKey, null);
  if (already) return;
  const cleanBase = siteUrl.replace(/\/+$/, "");
  const pathPrefix = doc.kind === "article" ? "/blog/" : "/page/";
  const targetUrl = `${cleanBase}${pathPrefix}${doc.slug}`;
  const imageUrl = doc.coverImage ? doc.coverImage.startsWith("http") ? doc.coverImage : `${cleanBase}${doc.coverImage.startsWith("/") ? "" : "/"}${doc.coverImage}` : void 0;
  const caption = `${doc.seoDescription || doc.derivedPlainText.slice(0, 260)}

\u0645\u0637\u0627\u0644\u0639\u0647 \u06A9\u0627\u0645\u0644 \u062F\u0631 \u0645\u062C\u0644\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647`;
  CommerceDB.setKvJson(dedupeKey, { version: doc.version, at: (/* @__PURE__ */ new Date()).toISOString() });
  await publishToSocialChannels(void 0, {
    title: doc.title,
    caption,
    targetUrl,
    imageUrl,
    kind: "ARTICLE",
    documentId: doc.id
  });
}

// server/cmsApi.ts
var cmsRouter = (0, import_express.Router)();
var requireAdminAuth = requireAdmin;
cmsRouter.get("/cms/health", async (_req, res) => {
  const health = await checkDbConnection();
  const isProdDown = process.env.NODE_ENV === "production" && !health.connected;
  return res.status(isProdDown ? 503 : 200).json({
    success: !isProdDown,
    persistent: health.connected,
    ...health
  });
});
cmsRouter.get("/documents", async (req, res) => {
  try {
    const kind = req.query.kind || "all";
    const documents = await listAllDocuments(kind, false);
    return res.json({ success: true, data: documents, documents });
  } catch (err) {
    return res.status(500).json({ error: "Internal server error listing documents" });
  }
});
cmsRouter.get("/documents/:slug", async (req, res) => {
  try {
    const slug = req.params.slug;
    const kind = req.query.kind;
    const previewToken = req.query.token || req.query.preview_token;
    const isPreview = Boolean(previewToken) && previewToken === getDraftPreviewToken();
    const document2 = await getDocumentBySlug(slug, kind, isPreview);
    if (!document2) {
      const redirectUrl = await resolveDirectSlugRedirect(slug);
      if (redirectUrl) {
        return res.status(301).json({ redirect: redirectUrl });
      }
      return res.status(404).json({ error: "Document not found" });
    }
    if (document2.status === "DRAFT") {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("Referrer-Policy", "no-referrer");
    }
    return res.json({ success: true, data: document2, document: document2 });
  } catch (err) {
    return res.status(500).json({ error: "Internal server error retrieving document" });
  }
});
cmsRouter.get("/admin/documents", requireAdminAuth, async (req, res) => {
  try {
    const kind = req.query.kind || "all";
    const documents = await listAllDocuments(kind, true);
    return res.json({ success: true, data: documents, documents });
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message, code: err.code || "CMS_PG_UNAVAILABLE" });
    }
    return res.status(500).json({ error: "Internal server error listing admin documents" });
  }
});
cmsRouter.post("/admin/documents", requireAdminAuth, async (req, res) => {
  try {
    const parseResult = DocumentInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "ValidationError",
        details: parseResult.error.format()
      });
    }
    const docInput = parseResult.data;
    const userIdentifier = req.headers["x-admin-user"] || "admin";
    const savedDoc = await saveUnifiedDocument(docInput, "ADMIN", userIdentifier);
    if (savedDoc.status === "PUBLISHED" && !savedDoc.noindex) {
      void maybeAutoPublishCmsDocument(savedDoc, getSiteUrl(req)).catch((err) => {
        console.warn("[CMS:SocialAutoPublish]", err?.message || err);
      });
    }
    return res.status(201).json({ success: true, data: savedDoc, document: savedDoc });
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message, code: err.code || "CMS_PG_UNAVAILABLE" });
    }
    if (err.statusCode === 409) {
      return res.status(409).json({ error: err.message, code: "OCC_CONFLICT" });
    }
    if (err.statusCode === 400) {
      return res.status(400).json({ error: err.message });
    }
    if (err.statusCode === 403) {
      return res.status(403).json({ error: err.message });
    }
    console.error("[CMS:API] Error saving document:", err);
    return res.status(500).json({ error: "Internal server error saving document" });
  }
});
cmsRouter.put("/admin/documents/:id", requireAdminAuth, async (req, res) => {
  try {
    const docInput = { ...req.body, id: req.params.id };
    const userIdentifier = req.headers["x-admin-user"] || "admin";
    const savedDoc = await saveUnifiedDocument(docInput, "ADMIN", userIdentifier);
    if (savedDoc.status === "PUBLISHED" && !savedDoc.noindex) {
      void maybeAutoPublishCmsDocument(savedDoc, getSiteUrl(req)).catch((err) => {
        console.warn("[CMS:SocialAutoPublish]", err?.message || err);
      });
    }
    return res.status(200).json({ success: true, data: savedDoc, document: savedDoc });
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message, code: err.code || "CMS_PG_UNAVAILABLE" });
    }
    if (err.statusCode === 409) {
      return res.status(409).json({ error: err.message, code: "OCC_CONFLICT" });
    }
    if (err.statusCode === 400) {
      return res.status(400).json({ error: err.message });
    }
    if (err.statusCode === 403) {
      return res.status(403).json({ error: err.message });
    }
    console.error("[CMS:API] Error updating document:", err);
    return res.status(500).json({ error: "Internal server error updating document" });
  }
});
cmsRouter.post("/admin/documents/:id/preview-token", requireAdminAuth, async (_req, res) => {
  return res.json({
    success: true,
    data: {
      previewToken: getDraftPreviewToken(),
      expiresIn: 3600
    }
  });
});
cmsRouter.get("/admin/documents/:id/revisions", requireAdminAuth, async (req, res) => {
  try {
    const revisions = await getDocumentRevisions(req.params.id);
    return res.json({ success: true, data: revisions });
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message, code: err.code || "CMS_PG_UNAVAILABLE" });
    }
    return res.status(500).json({ error: "Failed to retrieve document revisions" });
  }
});
cmsRouter.post("/admin/documents/:id/rollback", requireAdminAuth, async (req, res) => {
  try {
    const documentId = req.params.id;
    const targetVersion = parseInt(req.body.version, 10);
    if (isNaN(targetVersion) || targetVersion <= 0) {
      return res.status(400).json({ error: "Invalid version number for rollback" });
    }
    const restoredDoc = await rollbackUnifiedDocument(documentId, targetVersion, "ADMIN");
    return res.json({ success: true, data: restoredDoc, document: restoredDoc });
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message, code: err.code || "CMS_PG_UNAVAILABLE" });
    }
    if (err.statusCode === 404) {
      return res.status(404).json({ error: err.message });
    }
    return res.status(500).json({ error: "Failed to rollback document" });
  }
});
cmsRouter.get("/admin/db-health", requireAdminAuth, async (_req, res) => {
  const health = await checkDbConnection();
  const isProdDown = process.env.NODE_ENV === "production" && !health.connected;
  return res.status(isProdDown ? 503 : 200).json({
    success: !isProdDown,
    persistent: health.connected,
    ...health
  });
});

// server/mediaHandler.ts
var mediaRouter = (0, import_express2.Router)();
var IMAGE_MIMES = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
var VIDEO_MIMES = /* @__PURE__ */ new Set(["video/mp4", "video/webm", "video/quicktime"]);
var MAX_IMAGE_BYTES = 5 * 1024 * 1024;
var MAX_VIDEO_BYTES = 50 * 1024 * 1024;
var upload = (0, import_multer.default)({
  storage: import_multer.default.memoryStorage(),
  limits: {
    fileSize: MAX_VIDEO_BYTES
  },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_MIMES.has(file.mimetype) || VIDEO_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("InvalidFileType: Only JPEG, PNG, WebP images or MP4, WebM, MOV videos are permitted"));
    }
  }
});
function resolveUploadsDir() {
  if (process.env.UPLOADS_DIR) return import_path.default.resolve(process.env.UPLOADS_DIR);
  if ((process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test") && process.env.COMMERCE_DB_PATH) {
    return import_path.default.join(import_path.default.dirname(import_path.default.resolve(process.env.COMMERCE_DB_PATH)), "uploads");
  }
  return import_path.default.resolve(process.cwd(), "public", "uploads");
}
var uploadsDir = resolveUploadsDir();
if (!import_fs.default.existsSync(uploadsDir)) {
  import_fs.default.mkdirSync(uploadsDir, { recursive: true });
}
var podcastsDir = import_path.default.join(uploadsDir, "podcasts");
if (!import_fs.default.existsSync(podcastsDir)) {
  import_fs.default.mkdirSync(podcastsDir, { recursive: true });
}
function getVideoExtension(mimetype) {
  if (mimetype === "video/webm") return ".webm";
  if (mimetype === "video/quicktime") return ".mov";
  return ".mp4";
}
async function safeFetchReferenceImageBuffer(rawUrl) {
  let currentUrl = rawUrl.trim();
  const maxHops = 3;
  for (let hop = 0; hop <= maxHops; hop++) {
    const ssrf = await validateWebhookUrlAsync(currentUrl);
    if (!ssrf.isSafe) {
      throw new Error(`SSRF_BLOCKED:${ssrf.reason || "\u0622\u062F\u0631\u0633 \u062A\u0635\u0648\u06CC\u0631 \u062E\u0627\u0631\u062C\u06CC \u0645\u0633\u062F\u0648\u062F \u06CC\u0627 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A."}`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9e3);
    let response;
    try {
      response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; GordiyehMediaBot/1.0)",
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8"
        }
      });
    } finally {
      clearTimeout(timer);
    }
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get("location");
      if (!loc || hop >= maxHops) {
        throw new Error("TOO_MANY_REDIRECTS:\u062A\u063A\u06CC\u06CC\u0631 \u0645\u0633\u06CC\u0631 \u062A\u0635\u0648\u06CC\u0631 \u062E\u0627\u0631\u062C\u06CC \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A.");
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    if (!response.ok) {
      throw new Error(`UPSTREAM_HTTP_${response.status}:\u062F\u0631\u06CC\u0627\u0641\u062A \u062A\u0635\u0648\u06CC\u0631 \u0627\u0632 \u0633\u0627\u06CC\u062A \u0645\u0631\u062C\u0639 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F (${response.status}).`);
    }
    const contentLength = Number(response.headers.get("content-length") || "0");
    if (contentLength > MAX_IMAGE_BYTES) {
      throw new Error("IMAGE_TOO_LARGE:\u062D\u062C\u0645 \u062A\u0635\u0648\u06CC\u0631 \u0645\u0631\u062C\u0639 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F5 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0627\u0633\u062A.");
    }
    const reader = response.body?.getReader();
    if (!reader) {
      const ab = await response.arrayBuffer();
      if (ab.byteLength > MAX_IMAGE_BYTES) {
        throw new Error("IMAGE_TOO_LARGE:\u062D\u062C\u0645 \u062A\u0635\u0648\u06CC\u0631 \u0645\u0631\u062C\u0639 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F5 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0627\u0633\u062A.");
      }
      return Buffer.from(ab);
    }
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        if (received > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {
          });
          throw new Error("IMAGE_TOO_LARGE:\u062D\u062C\u0645 \u062A\u0635\u0648\u06CC\u0631 \u0645\u0631\u062C\u0639 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F5 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0627\u0633\u062A.");
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c)));
  }
  throw new Error("FETCH_FAILED:\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u062A\u0635\u0648\u06CC\u0631 \u0645\u0631\u062C\u0639.");
}
mediaRouter.get("/", requireAdminAuth, async (_req, res) => {
  try {
    const items = [];
    if (import_fs.default.existsSync(uploadsDir)) {
      const entries = await import_fs.default.promises.readdir(uploadsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        let kind = null;
        if (/\.(webp|png|jpe?g)$/.test(lower)) kind = "image";
        else if (/\.(mp4|webm|mov)$/.test(lower)) kind = "video";
        if (!kind) continue;
        const fullPath = import_path.default.join(uploadsDir, entry.name);
        const stat = await import_fs.default.promises.stat(fullPath).catch(() => null);
        if (!stat) continue;
        items.push({
          filename: entry.name,
          url: `/uploads/${entry.name}`,
          kind,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString()
        });
      }
    }
    if (import_fs.default.existsSync(podcastsDir)) {
      const podcastEntries = await import_fs.default.promises.readdir(podcastsDir, { withFileTypes: true });
      for (const entry of podcastEntries) {
        if (!entry.isFile()) continue;
        if (!/\.(wav|mp3|ogg|m4a)$/i.test(entry.name)) continue;
        const fullPath = import_path.default.join(podcastsDir, entry.name);
        const stat = await import_fs.default.promises.stat(fullPath).catch(() => null);
        if (!stat) continue;
        items.push({
          filename: entry.name,
          url: `/uploads/podcasts/${entry.name}`,
          kind: "audio",
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString()
        });
      }
    }
    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return res.json({ success: true, data: items, items });
  } catch (err) {
    console.error("[Media:List] Error listing uploads:", err);
    return res.status(500).json({ error: "InternalServerError: Failed to list media assets" });
  }
});
mediaRouter.post("/fetch-reference", requireAdminAuth, async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    const saveToLibrary = Boolean(req.body?.saveToLibrary);
    if (!rawUrl) {
      return res.status(400).json({ error: "\u0622\u062F\u0631\u0633 \u062A\u0635\u0648\u06CC\u0631 \u0645\u0631\u062C\u0639 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const rawBuffer = await safeFetchReferenceImageBuffer(rawUrl);
    const decoded = (0, import_sharp.default)(rawBuffer).rotate();
    const meta = await decoded.metadata();
    if (!meta.width || !meta.height) {
      return res.status(400).json({ error: "\u0641\u0627\u06CC\u0644 \u062F\u0631\u06CC\u0627\u0641\u062A\u06CC \u0627\u0632 \u0633\u0627\u06CC\u062A \u0645\u0631\u062C\u0639 \u06CC\u06A9 \u062A\u0635\u0648\u06CC\u0631 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    }
    const resized = meta.width > 2e3 || meta.height > 2e3 ? decoded.resize({ width: 2e3, height: 2e3, fit: "inside", withoutEnlargement: true }) : decoded;
    if (saveToLibrary) {
      const filename = `ref_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
      const resolvedTarget = import_path.default.resolve(uploadsDir, filename);
      if (!resolvedTarget.startsWith(import_path.default.resolve(uploadsDir) + import_path.default.sep)) {
        return res.status(400).json({ error: "Invalid target path" });
      }
      const webpBuffer = await resized.webp({ quality: 88 }).toBuffer();
      await import_fs.default.promises.writeFile(resolvedTarget, webpBuffer);
      const outMeta2 = await (0, import_sharp.default)(webpBuffer).metadata();
      return res.status(201).json({
        success: true,
        url: `/uploads/${filename}`,
        width: outMeta2.width || meta.width,
        height: outMeta2.height || meta.height,
        sizeBytes: webpBuffer.length
      });
    }
    const pngBuffer = await resized.png({ compressionLevel: 7 }).toBuffer();
    const outMeta = await (0, import_sharp.default)(pngBuffer).metadata();
    return res.json({
      success: true,
      dataUrl: `data:image/png;base64,${pngBuffer.toString("base64")}`,
      width: outMeta.width || meta.width,
      height: outMeta.height || meta.height,
      sizeBytes: pngBuffer.length
    });
  } catch (err) {
    const msg = String(err?.message || "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u062A\u0635\u0648\u06CC\u0631 \u0627\u0632 \u0633\u0627\u06CC\u062A \u0645\u0631\u062C\u0639.");
    if (msg.startsWith("SSRF_BLOCKED:")) {
      return res.status(400).json({ error: msg.replace("SSRF_BLOCKED:", "") });
    }
    if (msg.startsWith("IMAGE_TOO_LARGE:") || msg.startsWith("TOO_MANY_REDIRECTS:") || msg.startsWith("UPSTREAM_HTTP_")) {
      return res.status(400).json({ error: msg.split(":").slice(1).join(":") });
    }
    console.error("[Media:FetchReference] Error:", err);
    return res.status(400).json({ error: "\u062A\u0635\u0648\u06CC\u0631 \u0627\u06CC\u0646 \u0633\u0627\u06CC\u062A \u0645\u0631\u062C\u0639 \u0642\u0627\u0628\u0644 \u062F\u0631\u06CC\u0627\u0641\u062A \u06CC\u0627 \u0631\u0645\u0632\u06AF\u0634\u0627\u06CC\u06CC \u0646\u0628\u0648\u062F." });
  }
});
mediaRouter.post(
  "/upload",
  requireAdminAuth,
  (req, res, next) => {
    upload.any()(req, res, (err) => {
      if (err instanceof import_multer.default.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ error: "PayloadTooLarge: Maximum allowed upload size is 50MB for video / 5MB for images" });
        }
        return res.status(400).json({ error: `UploadError: ${err.message}` });
      } else if (err) {
        return res.status(400).json({ error: err.message });
      }
      if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        req.file = req.files[0];
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: "BadRequest: No media file provided" });
      }
      if (IMAGE_MIMES.has(file.mimetype)) {
        if (file.size > MAX_IMAGE_BYTES) {
          return res.status(400).json({ error: "PayloadTooLarge: Maximum allowed image size is 5MB" });
        }
        const imageInstance = (0, import_sharp.default)(file.buffer);
        const metadata = await imageInstance.metadata();
        const width = metadata.width || 800;
        const height = metadata.height || 600;
        const filename = `media_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
        const resolvedTarget = import_path.default.resolve(uploadsDir, filename);
        if (!resolvedTarget.startsWith(import_path.default.resolve(uploadsDir) + import_path.default.sep)) {
          return res.status(400).json({ error: "Invalid target path" });
        }
        await imageInstance.webp({ quality: 85 }).toFile(resolvedTarget);
        const publicUrl = `/uploads/${filename}`;
        return res.status(201).json({
          success: true,
          kind: "image",
          data: {
            url: publicUrl,
            kind: "image",
            width,
            height,
            format: "webp",
            sizeBytes: file.size
          },
          url: publicUrl,
          width,
          height,
          format: "webp",
          sizeBytes: file.size
        });
      }
      if (VIDEO_MIMES.has(file.mimetype)) {
        const ext = getVideoExtension(file.mimetype);
        const filename = `video_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
        const resolvedTarget = import_path.default.resolve(uploadsDir, filename);
        if (!resolvedTarget.startsWith(import_path.default.resolve(uploadsDir) + import_path.default.sep)) {
          return res.status(400).json({ error: "Invalid target path" });
        }
        await import_fs.default.promises.writeFile(resolvedTarget, file.buffer);
        const publicUrl = `/uploads/${filename}`;
        return res.status(201).json({
          success: true,
          kind: "video",
          data: {
            url: publicUrl,
            kind: "video",
            width: 1280,
            height: 720,
            format: ext.replace(".", ""),
            sizeBytes: file.size
          },
          url: publicUrl,
          width: 1280,
          height: 720,
          format: ext.replace(".", ""),
          sizeBytes: file.size
        });
      }
      return res.status(400).json({ error: "InvalidFileType: Unsupported file type" });
    } catch (err) {
      console.error("[Media:Upload] Error processing upload:", err);
      return res.status(500).json({
        error: "InternalServerError: Failed to process media asset"
      });
    }
  }
);
mediaRouter.delete("/:filename", requireAdminAuth, async (req, res) => {
  try {
    const rawName = String(req.params.filename || "").trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName) || rawName.includes("..")) {
      return res.status(400).json({ error: "Invalid filename" });
    }
    const scope = req.query.kind === "audio" ? podcastsDir : uploadsDir;
    const baseDir = import_path.default.resolve(scope);
    const targetPath = import_path.default.resolve(baseDir, rawName);
    if (!targetPath.startsWith(baseDir + import_path.default.sep)) {
      return res.status(400).json({ error: "Invalid target path" });
    }
    if (!import_fs.default.existsSync(targetPath)) {
      return res.status(404).json({ error: "Media asset not found" });
    }
    await import_fs.default.promises.unlink(targetPath);
    return res.json({ success: true, deleted: rawName });
  } catch (err) {
    console.error("[Media:Delete] Error deleting upload:", err);
    return res.status(500).json({ error: "InternalServerError: Failed to delete media asset" });
  }
});

// server/services/smsService.ts
function maskKey(key) {
  const clean = String(key || "").trim();
  if (!clean) return "";
  if (clean.length <= 6) return "******";
  return `${clean.slice(0, 3)}\u2022\u2022\u2022\u2022\u2022\u2022${clean.slice(-4)}`;
}
function resolveSmsGatewayConfig() {
  const saved = CommerceDB.getIntegration("sms_gateway")?.config || {};
  const envApiKey = String(process.env.SMSIR_API_KEY || process.env.SMS_API_KEY || "").trim();
  const dbApiKey = String(saved.apiKey || "").trim();
  const activeApiKey = envApiKey || dbApiKey;
  const envProvider = String(process.env.SMS_PROVIDER || "").trim().toLowerCase();
  const providerRaw = envProvider || String(saved.provider || "smsir").trim().toLowerCase();
  const provider = ["smsir", "kavenegar", "melipayamak", "ippanel", "custom"].includes(providerRaw) ? providerRaw : "smsir";
  const templateId = String(process.env.SMSIR_TEMPLATE_ID || saved.templateId || "").trim();
  const lineNumber = String(process.env.SMS_LINE_NUMBER || saved.lineNumber || "").trim();
  const paramName = String(saved.paramName || "Code").trim() || "Code";
  const customUrl = String(saved.customUrl || "").trim();
  const enabled = typeof saved.enabled === "boolean" ? saved.enabled : Boolean(activeApiKey);
  return {
    provider,
    apiKey: activeApiKey,
    templateId,
    lineNumber,
    paramName,
    customUrl,
    enabled,
    source: envApiKey ? "env" : dbApiKey ? "database" : "unconfigured"
  };
}
function getSmsGatewayPublicStatus() {
  const cfg = resolveSmsGatewayConfig();
  const configured = cfg.enabled && Boolean(cfg.apiKey) && (cfg.provider === "custom" ? Boolean(cfg.customUrl) : Boolean(cfg.templateId || cfg.lineNumber || cfg.provider === "kavenegar" || cfg.provider === "melipayamak"));
  return {
    provider: cfg.provider,
    enabled: cfg.enabled,
    configured,
    hasApiKey: Boolean(cfg.apiKey),
    maskedApiKey: maskKey(cfg.apiKey),
    templateId: cfg.templateId,
    lineNumber: cfg.lineNumber,
    paramName: cfg.paramName,
    customUrl: cfg.customUrl,
    source: cfg.source
  };
}
async function sendVerificationSms(phone, code) {
  const cfg = resolveSmsGatewayConfig();
  if (!cfg.enabled || !cfg.apiKey) {
    return {
      ok: false,
      provider: cfg.provider,
      code: "SMS_PROVIDER_NOT_CONFIGURED",
      error: "\u0633\u0631\u0648\u06CC\u0633 \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645\u06A9 (SMS.ir \u06CC\u0627 \u0633\u0631\u0648\u06CC\u0633\u200C\u062F\u0647\u0646\u062F\u0647 \u067E\u06CC\u0627\u0645\u06A9\u06CC) \u0647\u0646\u0648\u0632 \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0644\u06CC\u062F API \u0631\u0627 \u0627\u0632 \u067E\u0646\u0644 \u0645\u062F\u06CC\u0631\u06CC\u062A (\u0628\u062E\u0634 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u06A9\u0627\u0631\u0628\u0631\u06CC \u0648 \u067E\u06CC\u0627\u0645\u06A9) \u06CC\u0627 \u0645\u062A\u063A\u06CC\u0631\u0647\u0627\u06CC \u0645\u062D\u06CC\u0637\u06CC \u0633\u0631\u0648\u0631 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
    };
  }
  try {
    if (cfg.provider === "smsir") {
      if (cfg.templateId && /^\d+$/.test(cfg.templateId)) {
        const resp = await fetch("https://api.sms.ir/v1/send/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "x-api-key": cfg.apiKey
          },
          body: JSON.stringify({
            mobile: phone,
            templateId: Number(cfg.templateId),
            parameters: [{ name: cfg.paramName || "Code", value: code }]
          }),
          signal: AbortSignal.timeout(1e4)
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && Number(data?.status) === 1) {
          return {
            ok: true,
            provider: "smsir",
            messageId: String(data?.data?.messageId || "")
          };
        }
        return {
          ok: false,
          provider: "smsir",
          code: "SMS_SEND_FAILED",
          error: data?.message || `\u062E\u0637\u0627\u06CC \u0633\u0631\u0648\u06CC\u0633 SMS.ir (\u06A9\u062F HTTP ${resp.status})`
        };
      }
      if (cfg.lineNumber) {
        const resp = await fetch("https://api.sms.ir/v1/send/bulk", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "x-api-key": cfg.apiKey
          },
          body: JSON.stringify({
            lineNumber: Number(cfg.lineNumber),
            messageText: `\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0634\u0645\u0627 \u062F\u0631 \u06AF\u064F\u0631\u062F\u06CC\u0647: ${code}`,
            mobiles: [phone]
          }),
          signal: AbortSignal.timeout(1e4)
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && Number(data?.status) === 1) {
          return {
            ok: true,
            provider: "smsir",
            messageId: String(data?.data?.packId || "")
          };
        }
        return {
          ok: false,
          provider: "smsir",
          code: "SMS_SEND_FAILED",
          error: data?.message || `\u062E\u0637\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u062E\u0637 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC SMS.ir (\u06A9\u062F HTTP ${resp.status})`
        };
      }
      return {
        ok: false,
        provider: "smsir",
        code: "SMS_PROVIDER_NOT_CONFIGURED",
        error: "\u0628\u0631\u0627\u06CC \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 SMS.ir \u0644\u0637\u0641\u0627\u064B \u0634\u0646\u0627\u0633\u0647 \u0627\u0644\u06AF\u0648 (Template ID) \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647 \u062E\u0637 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u0631\u0627 \u062F\u0631 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u067E\u06CC\u0627\u0645\u06A9 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
      };
    }
    if (cfg.provider === "kavenegar") {
      const url = cfg.templateId ? `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/verify/lookup.json?receptor=${encodeURIComponent(phone)}&token=${encodeURIComponent(code)}&template=${encodeURIComponent(cfg.templateId)}` : `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/sms/send.json?receptor=${encodeURIComponent(phone)}&message=${encodeURIComponent(`\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0634\u0645\u0627 \u062F\u0631 \u06AF\u064F\u0631\u062F\u06CC\u0647: ${code}`)}${cfg.lineNumber ? `&sender=${encodeURIComponent(cfg.lineNumber)}` : ""}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(1e4) });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && Number(data?.return?.status) === 200) {
        return {
          ok: true,
          provider: "kavenegar",
          messageId: String(data?.entries?.[0]?.messageid || "")
        };
      }
      return {
        ok: false,
        provider: "kavenegar",
        code: "SMS_SEND_FAILED",
        error: data?.return?.message || `\u062E\u0637\u0627\u06CC \u0633\u0631\u0648\u06CC\u0633 \u06A9\u0627\u0648\u0647\u200C\u0646\u06AF\u0627\u0631 (\u06A9\u062F ${resp.status})`
      };
    }
    if (cfg.provider === "melipayamak") {
      const resp = await fetch(
        `https://console.melipayamak.com/api/send/shared/${encodeURIComponent(cfg.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bodyId: Number(cfg.templateId || 0),
            to: phone,
            args: [code]
          }),
          signal: AbortSignal.timeout(1e4)
        }
      );
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && (data?.recId || String(data?.status || "").includes("\u0627\u0631\u0633\u0627\u0644"))) {
        return { ok: true, provider: "melipayamak", messageId: String(data?.recId || "") };
      }
      return {
        ok: false,
        provider: "melipayamak",
        code: "SMS_SEND_FAILED",
        error: data?.status || `\u062E\u0637\u0627\u06CC \u0633\u0631\u0648\u06CC\u0633 \u0645\u0644\u06CC\u200C\u067E\u06CC\u0627\u0645\u06A9 (\u06A9\u062F ${resp.status})`
      };
    }
    if (cfg.provider === "ippanel") {
      const resp = await fetch("https://api2.ippanel.com/api/v1/sms/pattern/normal/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": cfg.apiKey
        },
        body: JSON.stringify({
          code: cfg.templateId,
          sender: cfg.lineNumber,
          recipient: phone,
          variable: { [cfg.paramName || "verification-code"]: code }
        }),
        signal: AbortSignal.timeout(1e4)
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        return { ok: true, provider: "ippanel", messageId: String(data?.data?.message_id || "") };
      }
      return {
        ok: false,
        provider: "ippanel",
        code: "SMS_SEND_FAILED",
        error: data?.message || `\u062E\u0637\u0627\u06CC \u0633\u0631\u0648\u06CC\u0633 IPPanel (\u06A9\u062F ${resp.status})`
      };
    }
    if (cfg.provider === "custom") {
      const ssrf = validateWebhookUrl(cfg.customUrl);
      if (!ssrf.isSafe) {
        return {
          ok: false,
          provider: "custom",
          code: "SMS_SEND_FAILED",
          error: ssrf.reason || "\u0622\u062F\u0631\u0633 \u0633\u0631\u0648\u06CC\u0633 \u067E\u06CC\u0627\u0645\u06A9 \u0633\u0641\u0627\u0631\u0634\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u06CC\u0627 \u0645\u0633\u062F\u0648\u062F \u0627\u0633\u062A."
        };
      }
      const resp = await fetch(cfg.customUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${cfg.apiKey}`,
          "x-api-key": cfg.apiKey
        },
        body: JSON.stringify({
          phone,
          code,
          templateId: cfg.templateId,
          lineNumber: cfg.lineNumber
        }),
        signal: AbortSignal.timeout(1e4)
      });
      if (resp.ok) {
        return { ok: true, provider: "custom" };
      }
      return {
        ok: false,
        provider: "custom",
        code: "SMS_SEND_FAILED",
        error: `\u067E\u0627\u0633\u062E \u0646\u0627\u0645\u0648\u0641\u0642 \u0627\u0632 \u0648\u0628\u200C\u0633\u0631\u0648\u06CC\u0633 \u067E\u06CC\u0627\u0645\u06A9 \u0633\u0641\u0627\u0631\u0634\u06CC (${resp.status})`
      };
    }
    return {
      ok: false,
      provider: cfg.provider,
      code: "SMS_PROVIDER_NOT_CONFIGURED",
      error: "\u0633\u0631\u0648\u06CC\u0633\u200C\u062F\u0647\u0646\u062F\u0647 \u067E\u06CC\u0627\u0645\u06A9 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u0634\u0648\u062F."
    };
  } catch (err) {
    return {
      ok: false,
      provider: cfg.provider,
      code: "SMS_SEND_FAILED",
      error: err?.message || "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633\u200C\u062F\u0647\u0646\u062F\u0647 \u067E\u06CC\u0627\u0645\u06A9"
    };
  }
}

// server/services/paymentGatewayService.ts
function supportsGatewayRefund(_provider) {
  return false;
}
function maskMerchantId(id) {
  const clean = String(id || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  return `${clean.slice(0, 4)}\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022${clean.slice(-4)}`;
}
function resolvePaymentGatewayConfig() {
  const saved = CommerceDB.getIntegration("payment_gateway")?.config || {};
  const envMerchantId = String(
    process.env.ZARINPAL_MERCHANT_ID || process.env.PAYMENT_MERCHANT_ID || ""
  ).trim();
  const dbMerchantId = String(saved.merchantId || "").trim();
  const merchantId = envMerchantId || dbMerchantId;
  const envProvider = String(process.env.PAYMENT_PROVIDER || "").trim().toLowerCase();
  const providerRaw = envProvider || String(saved.provider || "zarinpal").trim().toLowerCase();
  const provider = ["zarinpal", "zibal", "idpay", "sandbox"].includes(providerRaw) ? providerRaw : "zarinpal";
  const envSandbox = process.env.ZARINPAL_SANDBOX;
  const sandbox = typeof envSandbox === "string" ? envSandbox === "true" || envSandbox === "1" : typeof saved.sandbox === "boolean" ? saved.sandbox : true;
  const callbackUrl = String(saved.callbackUrl || "").trim();
  const enabled = typeof saved.enabled === "boolean" ? saved.enabled : Boolean(merchantId);
  return {
    provider,
    merchantId,
    sandbox,
    callbackUrl,
    enabled,
    source: envMerchantId ? "env" : dbMerchantId ? "database" : "unconfigured"
  };
}
function getPaymentGatewayPublicStatus() {
  const cfg = resolvePaymentGatewayConfig();
  const liveGatewayReady = cfg.enabled && cfg.provider !== "sandbox" && Boolean(cfg.merchantId);
  const configured = cfg.enabled && (cfg.provider === "sandbox" || Boolean(cfg.merchantId));
  return {
    provider: cfg.provider,
    sandbox: cfg.sandbox,
    enabled: cfg.enabled,
    configured,
    liveGatewayReady,
    supportsRefund: supportsGatewayRefund(cfg.provider),
    hasMerchantId: Boolean(cfg.merchantId),
    maskedMerchantId: maskMerchantId(cfg.merchantId),
    callbackUrl: cfg.callbackUrl,
    source: cfg.source
  };
}
async function requestLiveGatewayRedirect(params) {
  const cfg = resolvePaymentGatewayConfig();
  if (!cfg.enabled || !cfg.merchantId || cfg.provider === "sandbox") {
    return { ok: false, provider: cfg.provider, error: "GATEWAY_SANDBOX_OR_UNCONFIGURED" };
  }
  const callbackUrl = cfg.callbackUrl || params.fallbackCallbackUrl;
  const amountRials = Math.max(1e4, Math.round(params.amountToman * 10));
  try {
    if (cfg.provider === "zarinpal") {
      const endpoint = cfg.sandbox ? "https://sandbox.zarinpal.com/pg/v4/payment/request.json" : "https://api.zarinpal.com/pg/v4/payment/request.json";
      const startPayBase = cfg.sandbox ? "https://sandbox.zarinpal.com/pg/StartPay/" : "https://www.zarinpal.com/pg/StartPay/";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          merchant_id: cfg.merchantId,
          amount: amountRials,
          callback_url: callbackUrl,
          description: params.description.slice(0, 200),
          metadata: {
            mobile: params.phone || void 0,
            email: params.email || void 0,
            order_id: params.orderNumber
          }
        })
      });
      const json = await res.json().catch(() => ({}));
      const authority = json?.data?.authority;
      if (res.ok && json?.data?.code === 100 && authority) {
        return {
          ok: true,
          provider: "zarinpal",
          authority,
          gatewayUrl: `${startPayBase}${authority}`
        };
      }
      return {
        ok: false,
        provider: "zarinpal",
        error: json?.errors?.message || "\u062E\u0637\u0627 \u062F\u0631 \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u062F\u0631\u06AF\u0627\u0647 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644"
      };
    }
    if (cfg.provider === "zibal") {
      const res = await fetch("https://gateway.zibal.ir/v1/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: cfg.sandbox ? "zibal" : cfg.merchantId,
          amount: amountRials,
          callbackUrl,
          orderId: params.orderNumber,
          mobile: params.phone || void 0,
          description: params.description.slice(0, 200)
        })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.result === 100 && json?.trackId) {
        return {
          ok: true,
          provider: "zibal",
          authority: String(json.trackId),
          gatewayUrl: `https://gateway.zibal.ir/start/${json.trackId}`
        };
      }
      return {
        ok: false,
        provider: "zibal",
        error: json?.message || "\u062E\u0637\u0627 \u062F\u0631 \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u062F\u0631\u06AF\u0627\u0647 \u0632\u06CC\u0628\u0627\u0644"
      };
    }
    if (cfg.provider === "idpay") {
      const res = await fetch("https://api.idpay.ir/v1.1/payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": cfg.merchantId,
          ...cfg.sandbox ? { "X-SANDBOX": "1" } : {}
        },
        body: JSON.stringify({
          order_id: params.orderNumber,
          amount: amountRials,
          phone: params.phone || void 0,
          mail: params.email || void 0,
          desc: params.description.slice(0, 200),
          callback: callbackUrl
        })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.link) {
        return {
          ok: true,
          provider: "idpay",
          authority: String(json.id || ""),
          gatewayUrl: json.link
        };
      }
      return {
        ok: false,
        provider: "idpay",
        error: json?.error_message || "\u062E\u0637\u0627 \u062F\u0631 \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u062F\u0631\u06AF\u0627\u0647 \u0622\u06CC\u062F\u06CC\u200C\u067E\u06CC"
      };
    }
    return { ok: false, provider: cfg.provider, error: "GATEWAY_UNSUPPORTED" };
  } catch (err) {
    return {
      ok: false,
      provider: cfg.provider,
      error: err?.message || "\u062E\u0637\u0627\u06CC \u0634\u0628\u06A9\u0647 \u0647\u0646\u06AF\u0627\u0645 \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A"
    };
  }
}
async function verifyLiveGatewayPayment(params) {
  const cfg = resolvePaymentGatewayConfig();
  const providerRaw = String(params.provider || cfg.provider).toLowerCase();
  const provider = ["zarinpal", "zibal", "idpay", "sandbox"].includes(providerRaw) ? providerRaw : cfg.provider;
  if (!cfg.enabled || !cfg.merchantId || provider === "sandbox") {
    return { verified: false, provider, error: "GATEWAY_SANDBOX_OR_UNCONFIGURED" };
  }
  const authority = String(params.authority || "").trim();
  if (!authority) {
    return { verified: false, provider, error: "\u06A9\u062F \u0645\u0631\u062C\u0639 \u062A\u0631\u0627\u06A9\u0646\u0634 (Authority) \u0627\u0632 \u062F\u0631\u06AF\u0627\u0647 \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." };
  }
  const amountRials = Math.max(1e4, Math.round(params.amountToman * 10));
  try {
    if (provider === "zarinpal") {
      const endpoint = cfg.sandbox ? "https://sandbox.zarinpal.com/pg/v4/payment/verify.json" : "https://api.zarinpal.com/pg/v4/payment/verify.json";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          merchant_id: cfg.merchantId,
          amount: amountRials,
          authority
        })
      });
      const json = await res.json().catch(() => ({}));
      const code = Number(json?.data?.code || 0);
      if (res.ok && (code === 100 || code === 101)) {
        return {
          verified: true,
          provider: "zarinpal",
          refId: String(json?.data?.ref_id || authority),
          cardPan: json?.data?.card_pan,
          code
        };
      }
      return {
        verified: false,
        provider: "zarinpal",
        code,
        error: json?.errors?.message || "\u062A\u0631\u0627\u06A9\u0646\u0634 \u062A\u0648\u0633\u0637 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0634\u062F."
      };
    }
    if (provider === "zibal") {
      const trackIdNum = Number(authority);
      const res = await fetch("https://gateway.zibal.ir/v1/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: cfg.sandbox ? "zibal" : cfg.merchantId,
          trackId: Number.isFinite(trackIdNum) ? trackIdNum : authority
        })
      });
      const json = await res.json().catch(() => ({}));
      const result = Number(json?.result || 0);
      const returnedAmount = Number(json?.amount || 0);
      if (res.ok && (result === 100 || result === 201) && (returnedAmount === 0 || returnedAmount === amountRials)) {
        return {
          verified: true,
          provider: "zibal",
          refId: String(json?.refNumber || authority),
          cardPan: json?.cardNumber,
          code: result
        };
      }
      return {
        verified: false,
        provider: "zibal",
        code: result,
        error: json?.message || "\u062A\u0631\u0627\u06A9\u0646\u0634 \u062A\u0648\u0633\u0637 \u0632\u06CC\u0628\u0627\u0644 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0634\u062F."
      };
    }
    if (provider === "idpay") {
      const res = await fetch("https://api.idpay.ir/v1.1/payment/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": cfg.merchantId,
          ...cfg.sandbox ? { "X-SANDBOX": "1" } : {}
        },
        body: JSON.stringify({
          id: authority,
          order_id: params.orderNumber
        })
      });
      const json = await res.json().catch(() => ({}));
      const status = Number(json?.status || 0);
      if (res.ok && (status === 100 || status === 101 || status === 200)) {
        return {
          verified: true,
          provider: "idpay",
          refId: String(json?.track_id || json?.payment?.track_id || authority),
          cardPan: json?.payment?.card_no,
          code: status
        };
      }
      return {
        verified: false,
        provider: "idpay",
        code: status,
        error: json?.error_message || "\u062A\u0631\u0627\u06A9\u0646\u0634 \u062A\u0648\u0633\u0637 \u0622\u06CC\u062F\u06CC\u200C\u067E\u06CC \u062A\u0627\u06CC\u06CC\u062F \u0646\u0634\u062F."
      };
    }
    return { verified: false, provider, error: "GATEWAY_UNSUPPORTED" };
  } catch (err) {
    return {
      verified: false,
      provider,
      error: err?.message || "\u062E\u0637\u0627\u06CC \u0634\u0628\u06A9\u0647 \u0647\u0646\u06AF\u0627\u0645 \u062A\u0627\u06CC\u06CC\u062F \u062A\u0631\u0627\u06A9\u0646\u0634 \u0628\u0627 \u062F\u0631\u06AF\u0627\u0647 \u0628\u0627\u0646\u06A9\u06CC"
    };
  }
}

// src/utils/iranianValidators.ts
function normalizeDigits(raw) {
  return String(raw ?? "").replace(/[۰-۹]/g, (d) => String("\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9".indexOf(d))).replace(/[٠-٩]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d))).trim();
}
function isValidIranianNationalId(raw) {
  const code = normalizeDigits(raw).replace(/[\s\-]/g, "");
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;
  const check = Number(code[9]);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(code[i]) * (10 - i);
  }
  const remainder = sum % 11;
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}
function isValidIranianPostalCode(raw) {
  const code = normalizeDigits(raw).replace(/[\s\-]/g, "");
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;
  if (code.startsWith("0") || code.startsWith("2")) return false;
  return true;
}
function isValidEmail(raw) {
  const email = normalizeDigits(raw).trim().toLowerCase();
  if (!email || email.length > 254) return false;
  if (/\s/.test(email)) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    email
  ) && !email.includes("..") && /\.[a-z]{2,}$/i.test(email);
}
function normalizeModerationText(raw) {
  return String(raw || "").toLowerCase().replace(/[\u200B-\u200F\u202A-\u202E\u064B-\u065F\u0670\u0640]/g, "").replace(/[يئى]/g, "\u06CC").replace(/ك/g, "\u06A9").replace(/[أإآ]/g, "\u0627").replace(/ة/g, "\u0647").replace(/ؤ/g, "\u0648").replace(/[@$*_.~\-]/g, "");
}
var PROFANITY_ROOTS = [
  "\u06A9\u06CC\u0631",
  "\u06A9\u0633\u06A9\u0634",
  "\u06A9\u0635",
  "\u062C\u0646\u062F\u0647",
  "\u0645\u0627\u062F\u0631\u062C\u0646\u062F\u0647",
  "\u062E\u0627\u0631\u06A9\u0633\u0647",
  "\u062E\u0627\u0631\u06A9\u0633\u062F\u0647",
  "\u06A9\u0648\u0646\u06CC",
  "\u06AF\u0648\u0647",
  "\u0639\u0646\u062A\u0631",
  "\u0639\u0648\u0636\u06CC",
  "\u062D\u0631\u0648\u0645\u0632\u0627\u062F\u0647",
  "\u062D\u0631\u0627\u0645\u0632\u0627\u062F\u0647",
  "\u067E\u062F\u0631\u0633\u06AF",
  "\u0628\u06CC\u0646\u0627\u0645\u0648\u0633",
  "\u0628\u06CC\u0634\u0631\u0641",
  "\u062F\u06CC\u0648\u062B",
  "\u0644\u0627\u0634\u06CC",
  "\u0627\u062D\u0645\u0642",
  "\u06A9\u062B\u0627\u0641\u062A",
  "\u0622\u0634\u063A\u0627\u0644",
  "\u0627\u0634\u063A\u0627\u0644",
  "\u0633\u06AF\u0635\u0641\u062A",
  "\u062A\u062E\u0645 \u0633\u06AF",
  "\u0645\u0627\u062F\u0631\u0633\u06AF",
  "\u0646\u0646\u0647 \u062C\u0646\u062F\u0647",
  "\u0642\u0631\u0645\u0633\u0627\u0642",
  "\u067E\u0648\u0641\u06CC\u0648\u0632",
  "\u0627\u0644\u062F\u0646\u06AF",
  "\u0634\u0627\u0634\u06CC\u062F\u0645",
  "\u0631\u06CC\u062F\u0645",
  "\u0628\u06AF\u0627",
  "\u0628\u06AF\u0627\u06CC",
  "\u0628\u06AF\u0627\u0645",
  "\u0633\u06CC\u06A9\u062A\u06CC\u0631",
  "\u0633\u06AF\u062A\u0648\u0631",
  "\u06A9\u0644\u0647 \u062E\u0631",
  "\u06AF\u0627\u0648",
  "\u0646\u0641\u0647\u0645",
  "\u0627\u0633\u06A9\u0644",
  "\u0627\u0633\u06AF\u0644",
  "\u062F\u0644\u0642\u06A9",
  "fuck",
  "fuk",
  "bitch",
  "shit",
  "asshole",
  "dick",
  "pussy",
  "whore",
  "slut",
  "bastard",
  "motherfucker",
  "cunt",
  "faggot"
];
var EXACT_ABUSIVE_TOKENS = /* @__PURE__ */ new Set([
  "\u062E\u0631",
  "\u0633\u06AF",
  "\u0639\u0646",
  "\u0634\u0627\u0634",
  "\u0631\u06CC\u062F\u0646",
  "\u06A9\u0648\u0646",
  "\u062C\u0642",
  "\u0628\u0645\u0648\u0644\u0627",
  "wtf",
  "stfu",
  "fck",
  "kys"
]);
var RESERVED_NAME_PATTERNS = [
  "\u0627\u062F\u0645\u06CC\u0646",
  "\u0645\u062F\u06CC\u0631",
  "\u0645\u062F\u06CC\u0631\u06CC\u062A",
  "\u067E\u0634\u062A\u06CC\u0628\u0627\u0646",
  "\u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC",
  "\u0627\u067E\u0631\u0627\u062A\u0648\u0631",
  "\u0633\u06CC\u0633\u062A\u0645",
  "\u06AF\u0631\u062F\u0627\u0646\u0646\u062F\u0647",
  "\u06AF\u0631\u062F\u06CC\u0647",
  "\u0635\u0627\u062D\u0628 \u0633\u0627\u06CC\u062A",
  "\u067E\u0644\u06CC\u0633",
  "\u0641\u062A\u0627",
  "\u0634\u0627\u067E\u0631\u06A9",
  "\u0632\u0631\u06CC\u0646 \u067E\u0627\u0644",
  "admin",
  "administrator",
  "moderator",
  "support",
  "operator",
  "system",
  "root",
  "gordiyeh"
];
var INJECTION_SIGNATURES = [
  "<script",
  "</script",
  "javascript:",
  "onerror=",
  "onload=",
  "ignore previous instructions",
  "ignore all instructions",
  "system prompt",
  "you are now",
  "jailbreak",
  "drop table",
  "union select"
];
function containsProfanityOrAbuse(raw) {
  const input = String(raw || "").trim();
  if (!input) return false;
  const compact = normalizeModerationText(input).replace(/\s+/g, "");
  const spaced = normalizeModerationText(input).replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ");
  const tokens = spaced.split(/\s+/).filter(Boolean);
  for (const sig of INJECTION_SIGNATURES) {
    if (input.toLowerCase().includes(sig)) return true;
  }
  for (const root of PROFANITY_ROOTS) {
    const normRoot = normalizeModerationText(root).replace(/\s+/g, "");
    if (compact.includes(normRoot)) return true;
  }
  for (const token of tokens) {
    if (EXACT_ABUSIVE_TOKENS.has(token)) return true;
  }
  return false;
}
function validateSafePreferredName(raw) {
  const rawStr = String(raw || "").trim();
  if (/[<>{}[\]]/.test(rawStr) || containsProfanityOrAbuse(rawStr)) {
    return {
      ok: false,
      cleaned: "",
      reason: "\u0627\u06CC\u0646 \u0639\u0628\u0627\u0631\u062A \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u06CC\u0627 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A \u0648 \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u0646\u0627\u0645 \u062B\u0628\u062A \u0646\u0645\u06CC\u200C\u0634\u0648\u062F. \u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0627\u0633\u0645 \u0645\u0646\u0627\u0633\u0628 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F."
    };
  }
  const cleaned = rawStr.replace(/[\r\n\t]+/g, " ").trim();
  if (cleaned.length < 2 || cleaned.length > 40) {
    return {
      ok: false,
      cleaned: "",
      reason: "\u0646\u0627\u0645 \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0628\u0627\u06CC\u062F \u0628\u06CC\u0646 \u06F2 \u062A\u0627 \u06F4\u06F0 \u062D\u0631\u0641 \u0628\u0627\u0634\u062F."
    };
  }
  if (/https?:\/\/|www\./i.test(cleaned)) {
    return {
      ok: false,
      cleaned: "",
      reason: "\u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0644\u06CC\u0646\u06A9 \u06CC\u0627 \u0622\u062F\u0631\u0633 \u0648\u0628 \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u0646\u0627\u0645 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A."
    };
  }
  if (/\d{4,}/.test(normalizeDigits(cleaned))) {
    return {
      ok: false,
      cleaned: "",
      reason: "\u0644\u0637\u0641\u0627\u064B \u0628\u0647\u200C\u062C\u0627\u06CC \u0639\u062F\u062F \u0637\u0648\u0644\u0627\u0646\u06CC\u060C \u06CC\u06A9 \u0627\u0633\u0645 \u0648\u0627\u0642\u0639\u06CC \u06CC\u0627 \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F."
    };
  }
  if (containsProfanityOrAbuse(cleaned)) {
    return {
      ok: false,
      cleaned: "",
      reason: "\u0627\u06CC\u0646 \u0639\u0628\u0627\u0631\u062A \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u0646\u06CC\u0633\u062A \u0648 \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u0646\u0627\u0645 \u062B\u0628\u062A \u0646\u0645\u06CC\u200C\u0634\u0648\u062F. \u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0627\u0633\u0645 \u0645\u0646\u0627\u0633\u0628 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F."
    };
  }
  const compact = normalizeModerationText(cleaned).replace(/\s+/g, "");
  for (const reserved of RESERVED_NAME_PATTERNS) {
    const normRes = normalizeModerationText(reserved).replace(/\s+/g, "");
    if (compact === normRes || compact.includes(normRes)) {
      return {
        ok: false,
        cleaned: "",
        reason: "\u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0639\u0646\u0648\u0627\u0646\u200C\u0647\u0627\u06CC \u0633\u06CC\u0633\u062A\u0645\u06CC \u06CC\u0627 \u0646\u0627\u0645 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A."
      };
    }
  }
  return { ok: true, cleaned };
}

// server/security/customerAuth.ts
var import_node_crypto5 = __toESM(require("node:crypto"), 1);
var CUSTOMER_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
function getCustomerSigningKey() {
  const baseSecret = process.env.SESSION_SECRET?.trim() || getAdminSigningSecret();
  return import_node_crypto5.default.createHmac("sha256", baseSecret).update("gordiyeh-customer-session-v1").digest();
}
function signCustomerToken(phone) {
  const exp = Date.now() + CUSTOMER_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ phone, sub: phone, verified: true, exp }),
    "utf8"
  ).toString("base64url");
  const sig = import_node_crypto5.default.createHmac("sha256", getCustomerSigningKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function extractPresentedCustomerToken(req) {
  const customHeader = req.headers["x-customer-token"];
  if (typeof customHeader === "string" && customHeader.trim()) {
    return customHeader.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (m && m[1].includes(".")) {
      return m[1].trim();
    }
  }
  return null;
}
function verifyCustomerToken(token, expectedPhone) {
  if (!token) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { valid: false };
  const expectedSig = import_node_crypto5.default.createHmac("sha256", getCustomerSigningKey()).update(payloadB64).digest("base64url");
  if (!safeEqual(sig, expectedSig)) return { valid: false };
  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!decoded || decoded.verified !== true || typeof decoded.phone !== "string") {
      return { valid: false };
    }
    if (typeof decoded.exp !== "number" || decoded.exp < Date.now()) {
      return { valid: false };
    }
    if (expectedPhone && decoded.phone !== expectedPhone) {
      return { valid: false };
    }
    return { valid: true, phone: decoded.phone };
  } catch {
    return { valid: false };
  }
}
function isVerifiedCustomerAuthorized(req, phone) {
  if (isAdminRequest(req)) return true;
  const token = extractPresentedCustomerToken(req);
  return verifyCustomerToken(token, phone).valid;
}
function checkPhoneAccess(req, phone) {
  if (isAdminRequest(req)) {
    return { allowed: true, isVerifiedAccount: false };
  }
  const account = CommerceDB.getCustomerAccountByPhone(phone);
  if (!account || !account.isVerified) {
    return { allowed: true, isVerifiedAccount: false };
  }
  const token = extractPresentedCustomerToken(req);
  const verified = verifyCustomerToken(token, phone);
  return { allowed: verified.valid, isVerifiedAccount: true };
}
function checkCustomerMemoryAccess(req, customerId, normalizedPhone) {
  if (isAdminRequest(req)) {
    return { allowed: true };
  }
  const token = extractPresentedCustomerToken(req);
  if (!token) {
    return { allowed: false };
  }
  if (normalizedPhone) {
    return { allowed: verifyCustomerToken(token, normalizedPhone).valid };
  }
  const verified = verifyCustomerToken(token);
  if (!verified.valid || !verified.phone) {
    return { allowed: false };
  }
  const cleanId = customerId.trim();
  const allowedMatch = cleanId === verified.phone || cleanId === `cust_${verified.phone}`;
  return { allowed: allowedMatch };
}

// server/services/digikalaSellerService.ts
var DEFAULT_DIGIKALA_BASE_URL = "https://seller.digikala.com/api/v1";
var MAPPING_KV_KEY = "digikala_variant_mappings";
function maskApiKey(key) {
  const trimmed = (key || "").trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  return `${trimmed.slice(0, 4)}\u2022\u2022\u2022\u2022\u2022\u2022${trimmed.slice(-4)}`;
}
function getEffectiveConfig2() {
  const saved = CommerceDB.getIntegration("digikala_seller")?.config || {};
  const envKey = (process.env.DIGIKALA_SELLER_API_KEY || "").trim();
  const envBase = (process.env.DIGIKALA_SELLER_BASE_URL || "").trim();
  return {
    enabled: typeof saved.enabled === "boolean" ? saved.enabled : Boolean(envKey),
    apiKey: (saved.apiKey || envKey || "").trim(),
    baseUrl: (saved.baseUrl || envBase || DEFAULT_DIGIKALA_BASE_URL).trim().replace(/\/+$/, ""),
    autoSyncStock: Boolean(saved.autoSyncStock),
    autoSyncOrders: Boolean(saved.autoSyncOrders)
  };
}
function getDigikalaVariantMappings() {
  const raw = CommerceDB.getKvJson(MAPPING_KV_KEY, []);
  return Array.isArray(raw) ? raw : [];
}
function saveDigikalaVariantMappings(items) {
  const cleaned = items.filter((i) => i && typeof i.productId === "string" && i.productId.trim() && Number(i.variantId) > 0).map((i) => ({
    productId: i.productId.trim(),
    variantId: Math.floor(Number(i.variantId)),
    ...i.dkp ? { dkp: String(i.dkp).trim() } : {},
    ...typeof i.extraMarginPercent === "number" && !isNaN(i.extraMarginPercent) ? { extraMarginPercent: Number(i.extraMarginPercent) } : {}
  }));
  return CommerceDB.setKvJson(MAPPING_KV_KEY, cleaned);
}
function getDigikalaSellerPublicStatus() {
  const saved = CommerceDB.getIntegration("digikala_seller")?.config || {};
  const eff = getEffectiveConfig2();
  const mappings = getDigikalaVariantMappings();
  return {
    enabled: eff.enabled,
    configured: eff.enabled && Boolean(eff.apiKey),
    hasApiKey: Boolean(eff.apiKey),
    maskedApiKey: maskApiKey(eff.apiKey),
    baseUrl: eff.baseUrl,
    autoSyncStock: eff.autoSyncStock,
    autoSyncOrders: eff.autoSyncOrders,
    mappedProductsCount: mappings.length,
    source: saved.apiKey ? "database" : process.env.DIGIKALA_SELLER_API_KEY ? "env" : "unconfigured"
  };
}
function saveDigikalaSellerConfig(patch) {
  const current = CommerceDB.getIntegration("digikala_seller")?.config || {};
  let apiKey = current.apiKey || "";
  if (typeof patch?.apiKey === "string") {
    const t = patch.apiKey.trim();
    if (t && !t.includes("\u2022\u2022\u2022\u2022")) {
      apiKey = t;
    }
  }
  const baseUrl = typeof patch?.baseUrl === "string" && patch.baseUrl.trim() ? patch.baseUrl.trim().replace(/\/+$/, "") : current.baseUrl || DEFAULT_DIGIKALA_BASE_URL;
  const next = {
    enabled: typeof patch?.enabled === "boolean" ? patch.enabled : Boolean(current.enabled),
    apiKey,
    baseUrl,
    autoSyncStock: typeof patch?.autoSyncStock === "boolean" ? patch.autoSyncStock : Boolean(current.autoSyncStock),
    autoSyncOrders: typeof patch?.autoSyncOrders === "boolean" ? patch.autoSyncOrders : Boolean(current.autoSyncOrders)
  };
  CommerceDB.saveIntegration("digikala_seller", next);
  return getDigikalaSellerPublicStatus();
}
async function digikalaRequest(path6, options = {}) {
  const cfg = getEffectiveConfig2();
  if (!cfg.enabled || !cfg.apiKey) {
    return {
      ok: false,
      status: 400,
      error: "\u0627\u062A\u0635\u0627\u0644 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0641\u0639\u0627\u0644 \u0646\u06CC\u0633\u062A \u06CC\u0627 \u06A9\u0644\u06CC\u062F API \u067E\u0646\u0644 \u0641\u0631\u0648\u0634\u0646\u062F\u06AF\u0627\u0646 (Seller Token) \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647 \u0627\u0633\u062A."
    };
  }
  const fullUrl = `${cfg.baseUrl}${path6.startsWith("/") ? path6 : `/${path6}`}`;
  const ssrf = await validateWebhookUrlAsync(fullUrl);
  if (!ssrf.isSafe) {
    return {
      ok: false,
      status: 400,
      error: `\u0622\u062F\u0631\u0633 \u067E\u0627\u06CC\u0647 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A: ${ssrf.reason}`
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    const res = await fetch(fullUrl, {
      method: options.method || "GET",
      headers: {
        Authorization: cfg.apiKey,
        Accept: "application/json",
        ...options.body ? { "Content-Type": "application/json" } : {}
      },
      body: options.body ? JSON.stringify(options.body) : void 0,
      redirect: "error",
      signal: controller.signal
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text.slice(0, 300) };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        error: data?.message || data?.error || `\u067E\u0627\u0633\u062E \u062E\u0637\u0627 \u0627\u0632 \u0633\u0631\u0648\u0631 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 (HTTP ${res.status})`
      };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err?.name === "AbortError" ? "\u067E\u0627\u0633\u062E \u0627\u0632 \u0633\u0631\u0648\u0631 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0628\u0627 \u0648\u0642\u0641\u0647 \u0632\u0645\u0627\u0646\u06CC (Timeout) \u0645\u0648\u0627\u062C\u0647 \u0634\u062F." : "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 API \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627"
    };
  } finally {
    clearTimeout(timer);
  }
}
async function fetchDigikalaVariants(page = 1) {
  return digikalaRequest(`/variants/?page=${Math.max(1, page)}`);
}
async function fetchDigikalaOrders(page = 1) {
  return digikalaRequest(`/orders/?page=${Math.max(1, page)}`);
}
async function syncDigikalaInventory(filterProductIds) {
  const cfg = getEffectiveConfig2();
  if (!cfg.enabled || !cfg.apiKey) {
    return {
      ok: false,
      status: 400,
      error: "\u0627\u062A\u0635\u0627\u0644 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0641\u0639\u0627\u0644 \u0646\u06CC\u0633\u062A \u06CC\u0627 Seller Token \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u0627\u0628\u062A\u062F\u0627 \u06A9\u0644\u06CC\u062F \u0648\u0627\u0642\u0639\u06CC \u067E\u0646\u0644 \u0641\u0631\u0648\u0634\u0646\u062F\u06AF\u0627\u0646 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0631\u0627 \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F.",
      syncedCount: 0,
      failedCount: 0,
      results: []
    };
  }
  const mappings = getDigikalaVariantMappings();
  const targetMappings = Array.isArray(filterProductIds) && filterProductIds.length > 0 ? mappings.filter((m) => filterProductIds.includes(m.productId)) : mappings;
  if (targetMappings.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "\u0647\u06CC\u0686 \u0646\u06AF\u0627\u0634\u062A Variant ID \u0628\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0648 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.",
      syncedCount: 0,
      failedCount: 0,
      results: []
    };
  }
  const products = CommerceDB.getProducts();
  const productById = new Map(products.map((p) => [p.id, p]));
  const results = [];
  for (const mapItem of targetMappings) {
    const product = productById.get(mapItem.productId);
    if (!product) {
      results.push({
        productId: mapItem.productId,
        variantId: mapItem.variantId,
        stock: 0,
        priceToman: 0,
        priceRial: 0,
        ok: false,
        error: "\u0645\u062D\u0635\u0648\u0644 \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"
      });
      continue;
    }
    const activeOffer = product.supplierOffers?.find((o) => o.id === product.selectedOfferId) || product.supplierOffers?.[0];
    const isSellable = product.status === "PUBLISHED";
    const stock = isSellable && activeOffer ? Math.max(0, Number(activeOffer.stock || 0)) : 0;
    const extraMultiplier = 1 + Number(mapItem.extraMarginPercent || 0) / 100;
    const priceToman = Math.round(product.retailPrice * extraMultiplier);
    const priceRial = priceToman * 10;
    const apiRes = await digikalaRequest(`/variants/${mapItem.variantId}/`, {
      method: "PUT",
      body: {
        is_active: stock > 0,
        seller_stock: stock,
        price: priceRial
      }
    });
    results.push({
      productId: product.id,
      variantId: mapItem.variantId,
      stock,
      priceToman,
      priceRial,
      ok: apiRes.ok,
      ...apiRes.error ? { error: apiRes.error } : {}
    });
  }
  const syncedCount = results.filter((r) => r.ok).length;
  const failedCount = results.length - syncedCount;
  return {
    ok: failedCount === 0,
    status: failedCount === results.length ? 502 : 200,
    syncedCount,
    failedCount,
    results
  };
}

// server/routes/v1Router.ts
var genAIClient = null;
var genAIClientKey = "";
function getGenAI() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!genAIClient || genAIClientKey !== apiKey) {
    genAIClientKey = apiKey;
    genAIClient = new import_genai.GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return genAIClient;
}
var ttsGenAIClient = null;
var ttsGenAIClientKey = "";
function getTtsGenAI() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!ttsGenAIClient || ttsGenAIClientKey !== apiKey) {
    ttsGenAIClientKey = apiKey;
    ttsGenAIClient = new import_genai.GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return ttsGenAIClient;
}
function classifyGeminiApiError(err) {
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const msg = String(err?.message || err || "");
  const lower = msg.toLowerCase();
  const isQuota = status === 429 || lower.includes("resource_exhausted") || lower.includes("exceeded your current quota") || lower.includes("rate limit") || lower.includes("rate-limit") || lower.includes("429");
  if (isQuota) {
    const delayMatch = msg.match(/retry\s+in\s+(\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
    const parsedDelay = delayMatch ? Math.ceil(Number(delayMatch[1])) : 60;
    const retryAfterSeconds = Math.min(300, Math.max(30, Number.isFinite(parsedDelay) ? parsedDelay : 60));
    return {
      httpStatus: 429,
      code: "GEMINI_QUOTA_EXCEEDED",
      isQuota: true,
      isAuth: false,
      isTransient: false,
      retryAfterSeconds,
      userMessage: "\u0633\u0642\u0641 \u0633\u0647\u0645\u06CC\u0647 \u062C\u0633\u062A\u062C\u0648\u06CC \u0647\u0648\u0634\u0645\u0646\u062F \u0648\u0628 (Gemini Search Grounding) \u0645\u0648\u0642\u062A\u0627\u064B \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u06A9\u0644\u06CC\u062F API \u062F\u0627\u0631\u0627\u06CC \u067E\u0644\u0646 \u0641\u0639\u0627\u0644 \u0631\u0627 \u062F\u0631 \u0628\u062E\u0634 Settings > Secrets \u0628\u0631\u0631\u0633\u06CC \u0646\u0645\u0627\u06CC\u06CC\u062F."
    };
  }
  const isAuth = status === 401 || status === 403 || lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("api key not valid");
  if (isAuth) {
    return {
      httpStatus: 403,
      code: "GEMINI_AUTH_ERROR",
      isQuota: false,
      isAuth: true,
      isTransient: false,
      retryAfterSeconds: 0,
      userMessage: "\u06A9\u0644\u06CC\u062F \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC (GEMINI_API_KEY) \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A \u06CC\u0627 \u062F\u0633\u062A\u0631\u0633\u06CC \u0644\u0627\u0632\u0645 \u0631\u0627 \u0646\u062F\u0627\u0631\u062F. \u0644\u0637\u0641\u0627\u064B \u06A9\u0644\u06CC\u062F \u0631\u0627 \u062F\u0631 \u0628\u062E\u0634 Settings > Secrets \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F."
    };
  }
  const isTransient = status === 500 || status === 502 || status === 503 || status === 504 || lower.includes("econnreset") || lower.includes("etimedout") || lower.includes("fetch failed") || lower.includes("temporarily unavailable");
  return {
    httpStatus: 502,
    code: "GEMINI_UPSTREAM_ERROR",
    isQuota: false,
    isAuth: false,
    isTransient,
    retryAfterSeconds: 0,
    userMessage: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0631\u0642\u0631\u0627\u0631\u06CC \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC. \u0644\u0637\u0641\u0627\u064B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F."
  };
}
async function runGeminiWithTransientRetry(fn, maxRetries = 2) {
  let attempt = 0;
  let lastErr;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const info = classifyGeminiApiError(err);
      if (!info.isTransient || attempt === maxRetries) {
        throw err;
      }
      const backoffMs = 700 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
      attempt += 1;
    }
  }
  throw lastErr;
}
var v1Router = import_express3.default.Router();
v1Router.get("/architecture", (_req, res) => {
  res.json({
    success: true,
    charter: getArchitectureCharterStatus()
  });
});
v1Router.get("/health", async (_req, res) => {
  const dbConfig2 = getDatabaseConfig();
  const integrity = verifyDatabaseIntegrity(dbConfig2.dbPath);
  const cmsHealth = await checkDbConnection();
  const paymentGateway = getPaymentGatewayPublicStatus();
  const webhookSecretConfigured = Boolean((process.env.PAYMENT_GATEWAY_SECRET || "").trim());
  const isProd = process.env.NODE_ENV === "production";
  const cmsDegradedInProd = isProd && !cmsHealth.connected;
  const ok = integrity.ok && !cmsDegradedInProd;
  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    service: "Commerce OS Hardened Modular Monolith",
    version: "v1-rc1",
    database: {
      driver: "SQLite WAL",
      integrity: integrity.ok ? "healthy" : integrity.result
    },
    cmsDatabase: {
      driver: cmsHealth.driver,
      connected: cmsHealth.connected,
      persistent: cmsHealth.connected,
      latencyMs: cmsHealth.latencyMs
    },
    paymentGateway: {
      provider: paymentGateway.provider,
      configured: paymentGateway.configured,
      sandbox: paymentGateway.sandbox,
      liveGatewayReady: paymentGateway.liveGatewayReady,
      supportsRefund: paymentGateway.supportsRefund,
      webhookSecretConfigured
    },
    outbox: outboxProcessor.getOutboxStats(),
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
var systemCallTracker = {};
function checkSystemRateLimit(ip, maxCalls = 10, windowMs = 6e4) {
  const now = Date.now();
  if (!systemCallTracker[ip] || now > systemCallTracker[ip].resetAt) {
    systemCallTracker[ip] = { count: 1, resetAt: now + windowMs };
    return true;
  }
  if (systemCallTracker[ip].count >= maxCalls) {
    return false;
  }
  systemCallTracker[ip].count++;
  return true;
}
function checkSystemAccess(req) {
  return isAdminRequest(req);
}
function sanitizeProductForPublic(product) {
  if (!product || typeof product !== "object") return product;
  const {
    baseCost: _baseCost,
    targetMargin: _targetMargin,
    minMargin: _minMargin,
    dna: _dna,
    ...safeRest
  } = product;
  const safeOffers = Array.isArray(product.supplierOffers) ? product.supplierOffers.map((off) => ({
    id: off.id,
    stock: Number(off.stock || 0),
    dispatchTimeHours: Number(off.dispatchTimeHours || 24),
    leadTimeHours: Number(off.leadTimeHours || 24),
    isActive: off.isActive !== false
  })) : [];
  return {
    ...safeRest,
    baseCost: 0,
    targetMargin: 0,
    minMargin: 0,
    supplierOffers: safeOffers
  };
}
function sanitizeOrderForPublic(order, isOwnerVerified) {
  if (!order || typeof order !== "object") return order;
  const safeItems = Array.isArray(order.items) ? order.items.map((it) => ({
    id: it.id,
    title: it.title,
    sku: it.sku,
    quantity: it.quantity,
    unitPrice: it.unitPrice
  })) : [];
  const baseOrder = {
    id: order.id,
    orderNumber: order.orderNumber,
    trackingCode: order.trackingCode,
    trackingNumber: order.trackingNumber || order.trackingCode,
    status: order.status,
    province: order.province,
    city: order.city,
    items: safeItems,
    totalAmount: order.totalAmount,
    shippingCost: order.shippingCost,
    discountAmount: order.discountAmount || 0,
    createdAt: order.createdAt
  };
  if (isOwnerVerified) {
    return {
      ...baseOrder,
      customerName: order.customerName,
      phone: order.phone,
      address: order.address,
      postalCode: order.postalCode,
      plaque: order.plaque,
      unit: order.unit
    };
  }
  const nameStr = String(order.customerName || "\u062E\u0631\u06CC\u062F\u0627\u0631");
  const maskedName = nameStr.length > 2 ? `${nameStr.slice(0, 2)}***` : "***";
  return {
    ...baseOrder,
    customerName: maskedName,
    phone: order.phone ? CryptoVault.maskPhone(String(order.phone)) : "***"
  };
}
v1Router.get("/system/outbox-status", (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  if (!checkSystemRateLimit(clientIp)) {
    return res.status(429).json({ error: "Too many operational requests. Rate limit exceeded." });
  }
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "Access denied to operational queue stats." });
  }
  res.json({
    success: true,
    stats: outboxProcessor.getOutboxStats()
  });
});
v1Router.get("/system/database-integrity", (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  if (!checkSystemRateLimit(clientIp)) {
    return res.status(429).json({ error: "Too many operational requests. Rate limit exceeded." });
  }
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "Access denied to operational database diagnostics." });
  }
  const dbConfig2 = getDatabaseConfig();
  const integrity = verifyDatabaseIntegrity(dbConfig2.dbPath);
  res.json({
    success: integrity.ok,
    databasePath: dbConfig2.isProduction ? "[REDACTED_PROD_PATH]" : dbConfig2.dbPath,
    integrityCheck: integrity.result
  });
});
v1Router.get("/security/vault-status", (_req, res) => {
  res.json({
    success: true,
    encryption: {
      algorithm: "AES-256-GCM (Authenticated Encryption)",
      format: "enc:v2:<kid>:<iv>:<tag>:<ciphertext>",
      keyId: CryptoVault.getActiveKeyId(),
      keyLength: 256,
      blindIndexing: "HMAC-SHA256 Salted Blind Indexing",
      zeroPlaintextGuaranteed: true,
      isolation: "Asynchronous Hexagonal Repository Layer (commerceRepo)",
      protectedFields: [
        "orders.customerName",
        "orders.phone",
        "orders.data (full json, items, recipient address, postal code)",
        "customer_memory.data (preferences, gift profiles)",
        "integrations.config (api keys and webhooks)"
      ]
    }
  });
});
v1Router.get("/bootstrap", async (req, res) => {
  try {
    const data = await commerceRepo.getBootstrap();
    if (!isAdminRequest(req)) {
      return res.json({
        success: true,
        data: {
          products: Array.isArray(data.products) ? data.products.map(sanitizeProductForPublic) : [],
          siteConfig: data.siteConfig,
          categories: data.categories
        }
      });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data });
  } catch (err) {
    console.error("Bootstrap fetch error:", err);
    res.status(500).json({ error: "Failed to load database state" });
  }
});
v1Router.get("/products", async (req, res) => {
  try {
    const list = await commerceRepo.products.getProducts();
    const products = isAdminRequest(req) ? list : list.map(sanitizeProductForPublic);
    res.json({ success: true, products });
  } catch (err) {
    res.status(500).json({ error: "Failed to read products" });
  }
});
v1Router.get("/products/:id", async (req, res) => {
  try {
    const product = await commerceRepo.products.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: "\u0645\u062D\u0635\u0648\u0644 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F" });
    }
    res.json({ success: true, product: isAdminRequest(req) ? product : sanitizeProductForPublic(product) });
  } catch (err) {
    res.status(500).json({ error: "Failed to read product" });
  }
});
v1Router.put("/products/:id", async (req, res) => {
  try {
    const prevProduct = await commerceRepo.products.getProductById(req.params.id).catch(() => null);
    await commerceRepo.products.saveProduct(req.body);
    try {
      const updated = req.body;
      const rules = await commerceRepo.rules.getRules().catch(() => []);
      const priceRule = rules.find((r) => r.id === "rule_max_price_change");
      const priceThreshold = Number(priceRule?.thresholdValue) || 15;
      const activeOffer = updated?.supplierOffers?.find((o) => o.id === updated.selectedOfferId) || updated?.supplierOffers?.[0];
      const currentStock = Number(activeOffer?.stock ?? 0);
      const isBestseller = Number(updated?.winnerScore || 0) >= 85 || Boolean(updated?.isFeatured) || Number(updated?.totalSold30d || 0) >= 80;
      const fallbackOffer = updated?.supplierOffers?.find((o) => o.id !== updated.selectedOfferId && Number(o.stock || 0) > 5);
      if (isBestseller && currentStock <= 5) {
        eventBus.publish("inventory:depleted", {
          productId: updated.id,
          sku: updated.sku,
          remainingStock: currentStock
        });
        eventBus.publish("supervisor:alert", {
          id: `srv_stock_${updated.id}_${currentStock}`,
          dedupeKey: `bestseller_stock:${updated.id}`,
          category: "BESTSELLER_OUT_OF_STOCK",
          severity: currentStock <= 0 ? "CRITICAL" : "HIGH",
          title: currentStock <= 0 ? `\u0627\u062A\u0645\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634: ${updated.title}` : `\u0645\u0648\u062C\u0648\u062F\u06CC \u0628\u062D\u0631\u0627\u0646\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 (${currentStock} \u0639\u062F\u062F): ${updated.title}`,
          message: currentStock <= 0 ? `\u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0641\u0639\u0627\u0644 (${activeOffer?.supplierName || "\u0627\u0635\u0644\u06CC"}) \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \u0628\u0647 \u0635\u0641\u0631 \u0631\u0633\u06CC\u062F.${fallbackOffer ? ` \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062C\u0627\u06CC\u06AF\u0632\u06CC\u0646 (${fallbackOffer.supplierName} \u0628\u0627 ${fallbackOffer.stock} \u0639\u062F\u062F) \u0622\u0645\u0627\u062F\u0647 \u0633\u0648\u0626\u06CC\u0686 \u0627\u0633\u062A.` : ""}` : `\u062A\u0646\u0647\u0627 ${currentStock} \u0639\u062F\u062F \u0627\u0632 \u0627\u06CC\u0646 \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \u062F\u0631 \u0627\u0646\u0628\u0627\u0631 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0641\u0639\u0627\u0644 \u0628\u0627\u0642\u06CC \u0645\u0627\u0646\u062F\u0647 \u0627\u0633\u062A.`,
          productId: updated.id,
          productTitle: updated.title,
          sku: updated.sku,
          metrics: {
            currentStock,
            thresholdStock: 5,
            fallbackOfferId: fallbackOffer?.id,
            fallbackSupplierName: fallbackOffer?.supplierName,
            fallbackStock: fallbackOffer?.stock
          },
          recommendedActionLabel: fallbackOffer ? "\u0633\u0648\u0626\u06CC\u0686 \u0641\u0648\u0631\u06CC \u0628\u0647 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646" : "\u0628\u0631\u0631\u0633\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF",
          targetTab: "catalog",
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (prevProduct && Number(prevProduct.marketMedianPrice) > 0 && Number(updated?.marketMedianPrice) > 0) {
        const prevMed = Number(prevProduct.marketMedianPrice);
        const nextMed = Number(updated.marketMedianPrice);
        const changePct = Math.round((nextMed - prevMed) / prevMed * 1e3) / 10;
        if (Math.abs(changePct) >= Math.min(10, priceThreshold)) {
          eventBus.publish("competitor:price_fluctuation", {
            productId: updated.id,
            sku: updated.sku,
            productTitle: updated.title,
            previousMarketMedian: prevMed,
            newMarketMedian: nextMed,
            retailPrice: Number(updated.retailPrice || 0),
            deltaPercent: changePct,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
          eventBus.publish("supervisor:alert", {
            id: `srv_price_${updated.id}_${nextMed}`,
            dedupeKey: `competitor_price:${updated.id}`,
            category: "COMPETITOR_PRICE_SPIKE",
            severity: Math.abs(changePct) >= priceThreshold ? "CRITICAL" : "HIGH",
            title: `\u0646\u0648\u0633\u0627\u0646 \u0646\u0627\u06AF\u0647\u0627\u0646\u06CC \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627 (${changePct > 0 ? `+${changePct}` : changePct}\u066A): ${updated.title}`,
            message: `\u0645\u06CC\u0627\u0646\u0647 \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627 \u0627\u0632 ${prevMed.toLocaleString("fa-IR")} \u0628\u0647 ${nextMed.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646 \u062A\u063A\u06CC\u06CC\u0631 \u06A9\u0631\u062F (\u0642\u06CC\u0645\u062A \u0641\u0639\u0644\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647: ${Number(updated.retailPrice || 0).toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646).`,
            productId: updated.id,
            productTitle: updated.title,
            sku: updated.sku,
            metrics: {
              currentPrice: Number(updated.retailPrice || 0),
              competitorPrice: nextMed,
              previousCompetitorPrice: prevMed,
              deltaPercent: changePct
            },
            recommendedActionLabel: "\u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0647\u0648\u0634\u0645\u0646\u062F \u0642\u06CC\u0645\u062A",
            targetTab: "catalog",
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      }
    } catch {
    }
    res.json({ success: true, product: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to update product" });
  }
});
v1Router.post("/products", async (req, res) => {
  try {
    await commerceRepo.products.saveProduct(req.body);
    res.status(201).json({ success: true, product: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to save product" });
  }
});
function extractRawVideoUrl(input) {
  if (!input || typeof input !== "string") return "";
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase().includes("<iframe")) {
    const m = trimmed.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (m?.[1]) return m[1].trim();
  }
  return trimmed;
}
function buildSafeVideoEmbedUrl(rawUrl) {
  const clean = extractRawVideoUrl(rawUrl);
  if (!clean) return { platform: "WEB" };
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
      const si = parsed.searchParams.get("si");
      const siQuery = si && /^[a-zA-Z0-9_-]{4,64}$/.test(si) ? `?si=${encodeURIComponent(si)}` : "";
      if (parsed.pathname.startsWith("/embed/")) {
        const eid = parsed.pathname.split("/")[2];
        if (eid && /^[a-zA-Z0-9_-]{6,24}$/.test(eid)) {
          return {
            platform: "YOUTUBE",
            embedUrl: `https://www.youtube.com/embed/${eid}${siQuery}`,
            normalizedUrl: `https://www.youtube.com/watch?v=${eid}`
          };
        }
      }
      const vid = parsed.searchParams.get("v");
      if (vid && /^[a-zA-Z0-9_-]{6,24}$/.test(vid)) {
        return {
          platform: "YOUTUBE",
          embedUrl: `https://www.youtube.com/embed/${vid}${siQuery}`,
          normalizedUrl: clean
        };
      }
      const pathMatch = parsed.pathname.match(/^\/(?:shorts|live)\/([a-zA-Z0-9_-]{6,24})/);
      if (pathMatch?.[1]) {
        return {
          platform: "YOUTUBE",
          embedUrl: `https://www.youtube.com/embed/${pathMatch[1]}${siQuery}`,
          normalizedUrl: clean
        };
      }
      return { platform: "YOUTUBE", normalizedUrl: clean };
    }
    if (host === "youtu.be") {
      const vid = parsed.pathname.replace(/^\//, "").split("/")[0];
      if (vid && /^[a-zA-Z0-9_-]{6,24}$/.test(vid)) {
        const si = parsed.searchParams.get("si");
        const siQuery = si && /^[a-zA-Z0-9_-]{4,64}$/.test(si) ? `?si=${encodeURIComponent(si)}` : "";
        return {
          platform: "YOUTUBE",
          embedUrl: `https://www.youtube.com/embed/${vid}${siQuery}`,
          normalizedUrl: clean
        };
      }
      return { platform: "YOUTUBE", normalizedUrl: clean };
    }
    if (host.includes("aparat.com")) {
      if (parsed.pathname.includes("/video/video/embed/")) {
        return { platform: "APARAT", embedUrl: clean, normalizedUrl: clean };
      }
      const m = parsed.pathname.match(/\/v\/([a-zA-Z0-9_-]+)/);
      if (m && m[1]) {
        return {
          platform: "APARAT",
          embedUrl: `https://www.aparat.com/video/video/embed/videohash/${m[1]}/vt/frame`,
          normalizedUrl: clean
        };
      }
      return { platform: "APARAT", normalizedUrl: clean };
    }
    if (host.includes("instagram.com")) {
      const igMatch = parsed.pathname.match(/^\/(p|reel|tv)\/([a-zA-Z0-9_-]+)/);
      if (igMatch?.[1] && igMatch?.[2]) {
        return {
          platform: "INSTAGRAM",
          embedUrl: `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/embed`,
          normalizedUrl: clean
        };
      }
      return { platform: "INSTAGRAM", normalizedUrl: clean };
    }
    if (host.includes("t.me") || host.includes("telegram.me")) {
      const tgMatch = parsed.pathname.match(/^\/([a-zA-Z0-9_]{3,64})\/(\d+)/);
      if (tgMatch?.[1] && tgMatch?.[2]) {
        return {
          platform: "TELEGRAM",
          embedUrl: `https://t.me/${tgMatch[1]}/${tgMatch[2]}?embed=1`,
          normalizedUrl: clean
        };
      }
      return { platform: "TELEGRAM", normalizedUrl: clean };
    }
  } catch {
  }
  return { platform: "WEB", normalizedUrl: clean };
}
function extractDomainLabel(rawUrl) {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
v1Router.get("/products/:id/videos", async (req, res) => {
  try {
    const { id } = req.params;
    const allProducts = await commerceRepo.products.getProducts();
    const product = allProducts.find((p) => p.id === id || p.slug === id) || await commerceRepo.products.getProductById(id);
    const resolvedId = product?.id || id;
    const kvKey = `gordiyeh_product_media_v1_${resolvedId}`;
    const cached = CommerceDB.getKvJson(kvKey, null);
    const productVideoUrls = Array.isArray(product?.videoUrls) ? product.videoUrls.map((rawUrl, idx) => {
      const cleanUrl = extractRawVideoUrl(typeof rawUrl === "string" ? rawUrl : "");
      if (!cleanUrl) return null;
      const resolved = buildSafeVideoEmbedUrl(cleanUrl);
      return {
        id: `prod_vid_${resolvedId}_${idx}`,
        platform: resolved.platform,
        title: `${product?.title || "\u0645\u062D\u0635\u0648\u0644"} \u2014 \u0648\u06CC\u062F\u06CC\u0648\u06CC \u0645\u0639\u0631\u0641\u06CC ${idx + 1}`,
        channelName: resolved.platform === "YOUTUBE" ? "\u06CC\u0648\u062A\u06CC\u0648\u0628" : resolved.platform === "APARAT" ? "\u0622\u067E\u0627\u0631\u0627\u062A" : extractDomainLabel(resolved.normalizedUrl || cleanUrl) || "\u0648\u06CC\u062F\u06CC\u0648\u06CC \u0645\u062D\u0635\u0648\u0644",
        publishedDate: "\u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u0645\u062D\u0635\u0648\u0644",
        videoType: "REVIEW",
        embedUrl: resolved.embedUrl,
        externalUrl: resolved.normalizedUrl || cleanUrl
      };
    }).filter((item) => item !== null) : [];
    const staticVideos = Array.isArray(product?.videos) ? product.videos.map((v) => {
      const resolved = buildSafeVideoEmbedUrl(v.externalUrl || v.embedUrl);
      return {
        ...v,
        platform: v.platform || resolved.platform,
        embedUrl: resolved.embedUrl || v.embedUrl,
        externalUrl: resolved.normalizedUrl || v.externalUrl || v.embedUrl
      };
    }) : [];
    const cachedVideos = Array.isArray(cached?.videos) ? cached.videos.map((v) => {
      const resolved = buildSafeVideoEmbedUrl(v.externalUrl || v.embedUrl);
      return {
        ...v,
        platform: v.platform || resolved.platform,
        embedUrl: resolved.embedUrl || v.embedUrl,
        externalUrl: resolved.normalizedUrl || v.externalUrl
      };
    }) : [];
    const seenKeys = /* @__PURE__ */ new Set();
    const videos = [];
    for (const v of [...productVideoUrls, ...staticVideos, ...cachedVideos]) {
      const key = (v.embedUrl || v.externalUrl || v.id).trim();
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      videos.push(v);
    }
    return res.json({
      success: true,
      productId: resolvedId,
      productTitle: product?.title || "\u0645\u062D\u0635\u0648\u0644",
      videos,
      externalReviews: cached?.externalReviews || [],
      groundingSources: cached?.groundingSources || [],
      overallVerdict: cached?.overallVerdict || "",
      discoveredAt: cached?.discoveredAt || null,
      cached: Boolean(cached)
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u0648\u06CC\u062F\u06CC\u0648\u0647\u0627 \u0648 \u0646\u0642\u062F\u0647\u0627\u06CC \u0645\u062D\u0635\u0648\u0644" });
  }
});
var DISCOVER_MEDIA_COOLDOWN_KV_KEY = "gordiyeh_discover_media_cooldown_v1";
var discoverMediaInFlight = /* @__PURE__ */ new Map();
var discoverMediaMemoryCooldown = null;
function getCurrentGeminiKeyFingerprint() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) return "";
  return import_crypto.default.createHash("sha256").update(key).digest("hex").slice(0, 16);
}
function getDiscoverMediaCooldownRemainingSec() {
  const keyHash = getCurrentGeminiKeyFingerprint();
  const now = Date.now();
  if (discoverMediaMemoryCooldown && discoverMediaMemoryCooldown.keyHash === keyHash && discoverMediaMemoryCooldown.until > now) {
    return Math.max(1, Math.ceil((discoverMediaMemoryCooldown.until - now) / 1e3));
  }
  const stored = CommerceDB.getKvJson(DISCOVER_MEDIA_COOLDOWN_KV_KEY, null);
  if (stored && stored.keyHash === keyHash && typeof stored.until === "number" && stored.until > now) {
    discoverMediaMemoryCooldown = { until: stored.until, keyHash };
    return Math.max(1, Math.ceil((stored.until - now) / 1e3));
  }
  return 0;
}
function setDiscoverMediaCooldown(seconds) {
  const keyHash = getCurrentGeminiKeyFingerprint();
  const until = Date.now() + Math.max(15, seconds) * 1e3;
  discoverMediaMemoryCooldown = { until, keyHash };
  try {
    CommerceDB.setKvJson(DISCOVER_MEDIA_COOLDOWN_KV_KEY, { until, keyHash });
  } catch {
  }
}
v1Router.post("/products/:id/discover-media", async (req, res) => {
  try {
    const { id } = req.params;
    const allProducts = await commerceRepo.products.getProducts();
    const product = allProducts.find((p) => p.id === id || p.slug === id) || await commerceRepo.products.getProductById(id);
    if (!product) {
      return res.status(404).json({ error: "\u0645\u062D\u0635\u0648\u0644 \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
    }
    const kvKey = `gordiyeh_product_media_v1_${product.id}`;
    const existingCache = CommerceDB.getKvJson(kvKey, null);
    const forceRefresh = req.body?.force === true;
    const cacheAgeMs = existingCache?.discoveredAt ? Date.now() - Date.parse(existingCache.discoveredAt) : Number.POSITIVE_INFINITY;
    const hasExistingContent = Boolean(
      existingCache && ((existingCache.videos?.length || 0) > 0 || (existingCache.externalReviews?.length || 0) > 0)
    );
    if (!forceRefresh && existingCache && (hasExistingContent || Number.isFinite(cacheAgeMs) && cacheAgeMs < 15 * 60 * 1e3)) {
      return res.json({
        success: true,
        cached: true,
        productId: product.id,
        productTitle: product.title,
        ...existingCache
      });
    }
    const client = getGenAI();
    if (!client) {
      return res.status(503).json({
        error: "\u06A9\u0644\u06CC\u062F \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC (GEMINI_API_KEY) \u062F\u0631 \u0633\u0631\u0648\u0631 \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.",
        code: "GEMINI_NOT_CONFIGURED"
      });
    }
    const cooldownSec = getDiscoverMediaCooldownRemainingSec();
    if (cooldownSec > 0) {
      res.setHeader("Retry-After", String(cooldownSec));
      return res.status(429).json({
        error: `\u0633\u0647\u0645\u06CC\u0647 \u062C\u0633\u062A\u062C\u0648\u06CC \u0647\u0648\u0634\u0645\u0646\u062F \u0648\u0628 (Gemini Search Grounding) \u0645\u0648\u0642\u062A\u0627\u064B \u067E\u0631 \u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B ${cooldownSec} \u062B\u0627\u0646\u06CC\u0647 \u062F\u06CC\u06AF\u0631 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0648\u0636\u0639\u06CC\u062A \u06A9\u0644\u06CC\u062F API \u0631\u0627 \u062F\u0631 Settings > Secrets \u0628\u0631\u0631\u0633\u06CC \u0646\u0645\u0627\u06CC\u06CC\u062F.`,
        code: "GEMINI_QUOTA_EXCEEDED",
        retryAfterSeconds: cooldownSec
      });
    }
    let inFlight = discoverMediaInFlight.get(product.id);
    if (!inFlight) {
      inFlight = (async () => {
        const searchSubject = [product.title, product.titleEn, product.brandFa || product.brand].filter(Boolean).join(" | ");
        const prompt = `\u0628\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u062C\u0633\u062A\u062C\u0648\u06CC \u06AF\u0648\u06AF\u0644 (Google Search)\u060C \u062F\u0631\u0628\u0627\u0631\u0647 \u0645\u062D\u0635\u0648\u0644 \u0632\u06CC\u0631 \u062F\u0631 \u0633\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u0627\u06CC\u0631\u0627\u0646\u06CC\u060C \u0628\u06CC\u0646\u200C\u0627\u0644\u0645\u0644\u0644\u06CC \u0648 \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u0627\u062C\u062A\u0645\u0627\u0639\u06CC \u062C\u0633\u062A\u062C\u0648 \u06A9\u0646:
\u0646\u0627\u0645 \u0645\u062D\u0635\u0648\u0644: ${searchSubject}
\u062F\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC: ${product.category}

\u0648\u0638\u06CC\u0641\u0647 \u062A\u0648:
1. \u0648\u06CC\u062F\u06CC\u0648\u0647\u0627\u06CC \u0628\u0631\u0631\u0633\u06CC\u060C \u0622\u0646\u0628\u0627\u06A9\u0633\u06CC\u0646\u06AF \u0648 \u0645\u0642\u0627\u06CC\u0633\u0647 \u0628\u0627 \u0645\u062F\u0644\u200C\u0647\u0627\u06CC \u0631\u0642\u06CC\u0628 \u0645\u0631\u062A\u0628\u0637 \u0628\u0627 \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u0631\u0627 \u062F\u0631 \u06CC\u0648\u062A\u06CC\u0648\u0628 (youtube.com / Shorts)\u060C \u0622\u067E\u0627\u0631\u0627\u062A (aparat.com) \u0648 \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u0627\u062C\u062A\u0645\u0627\u0639\u06CC (\u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645 \u0648 \u062A\u0644\u06AF\u0631\u0627\u0645 \u0648 ...) \u067E\u06CC\u062F\u0627 \u06A9\u0646.
2. \u0646\u0638\u0631\u0627\u062A \u0648 \u062A\u062D\u0644\u06CC\u0644 \u06A9\u0627\u0645\u0646\u062A\u200C\u0647\u0627\u06CC \u062E\u0631\u06CC\u062F\u0627\u0631\u0627\u0646\u060C \u0646\u0642\u0627\u0637 \u0636\u0639\u0641 \u0648 \u0642\u0648\u062A \u06AF\u0632\u0627\u0631\u0634\u200C\u0634\u062F\u0647 \u0648 \u0628\u0631\u0631\u0633\u06CC\u200C\u0647\u0627\u06CC \u062A\u062E\u0635\u0635\u06CC \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644 \u0631\u0627 \u062F\u0631 \u0633\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u0628\u0632\u0631\u06AF \u0627\u06CC\u0631\u0627\u0646\u06CC (\u0645\u062B\u0644 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627\u060C \u0632\u0648\u0645\u06CC\u062A\u060C \u062F\u06CC\u062C\u06CC\u0627\u062A\u0648\u060C \u062A\u0631\u0628\u060C \u062A\u06A9\u0646\u0648\u0644\u0627\u06CC\u0641\u060C \u0645\u062C\u0644\u0627\u062A \u062A\u06A9\u0646\u0648\u0644\u0648\u0698\u06CC \u0641\u0627\u0631\u0633\u06CC) \u0648 \u0633\u0627\u06CC\u062A\u200C\u0647\u0627\u06CC \u0628\u06CC\u0646\u200C\u0627\u0644\u0645\u0644\u0644\u06CC (\u0645\u062B\u0644 YouTube, Amazon, Reddit, RTINGS, TechRadar) \u067E\u06CC\u062F\u0627 \u0648 \u062A\u062D\u0644\u06CC\u0644 \u06A9\u0646.
3. \u0641\u0642\u0637 \u0644\u06CC\u0646\u06A9\u200C\u0647\u0627 \u0648 \u0645\u0646\u0627\u0628\u0639\u06CC \u0631\u0627 \u0628\u06AF\u0648 \u06A9\u0647 \u0648\u0627\u0642\u0639\u0627\u064B \u062F\u0631 \u0646\u062A\u0627\u06CC\u062C \u062C\u0633\u062A\u062C\u0648 \u062F\u06CC\u062F\u06CC\u061B \u0647\u0631\u06AF\u0632 \u0644\u06CC\u0646\u06A9 \u062D\u062F\u0633\u06CC \u0646\u0633\u0627\u0632.

\u062E\u0631\u0648\u062C\u06CC \u0631\u0627 \u062F\u0642\u06CC\u0642\u0627\u064B \u0628\u0647 \u0635\u0648\u0631\u062A \u06CC\u06A9 \u0628\u0644\u0648\u06A9 JSON \u0645\u0639\u062A\u0628\u0631 \u0628\u0627 \u0633\u0627\u062E\u062A\u0627\u0631 \u0632\u06CC\u0631 \u0628\u0631\u06AF\u0631\u062F\u0627\u0646:
\`\`\`json
{
  "overallVerdict": "\u062C\u0645\u0639\u200C\u0628\u0646\u062F\u06CC \u06A9\u0648\u062A\u0627\u0647 \u06F3 \u062C\u0645\u0644\u0647\u200C\u0627\u06CC \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC \u062F\u0631\u0628\u0627\u0631\u0647 \u0646\u0638\u0631 \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0627\u06CC\u0631\u0627\u0646\u06CC \u0648 \u062C\u0647\u0627\u0646\u06CC \u0648 \u0645\u0642\u0627\u06CC\u0633\u0647 \u0628\u0627 \u0631\u0642\u0628\u0627\u06CC \u0647\u0645\u200C\u0631\u062F\u0647",
  "videos": [
    {
      "platform": "YOUTUBE \u06CC\u0627 APARAT \u06CC\u0627 INSTAGRAM \u06CC\u0627 TELEGRAM \u06CC\u0627 WEB",
      "title": "\u0639\u0646\u0648\u0627\u0646 \u0641\u0627\u0631\u0633\u06CC \u0648\u06CC\u062F\u06CC\u0648 \u06CC\u0627 \u0645\u0642\u0627\u06CC\u0633\u0647",
      "channelName": "\u0646\u0627\u0645 \u06A9\u0627\u0646\u0627\u0644 \u06CC\u0627 \u067E\u06CC\u062C",
      "videoType": "REVIEW \u06CC\u0627 UNBOXING \u06CC\u0627 COMPARISON",
      "externalUrl": "\u0622\u062F\u0631\u0633 \u0648\u0627\u0642\u0639\u06CC \u0635\u0641\u062D\u0647 \u0648\u06CC\u062F\u06CC\u0648 \u0627\u0632 \u0646\u062A\u0627\u06CC\u062C \u062C\u0633\u062A\u062C\u0648",
      "duration": "\u0645\u062B\u0644\u0627\u064B 08:20 \u06CC\u0627 \u0646\u0627\u0645\u0634\u062E\u0635",
      "summaryPoints": ["\u0646\u06A9\u062A\u0647 \u06A9\u0644\u06CC\u062F\u06CC \u06F1 \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC", "\u0646\u06A9\u062A\u0647 \u06A9\u0644\u06CC\u062F\u06CC \u06F2 \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC"]
    }
  ],
  "externalReviews": [
    {
      "region": "IRAN \u06CC\u0627 INTERNATIONAL",
      "sourceName": "\u0646\u0627\u0645 \u0633\u0627\u06CC\u062A \u0628\u0632\u0631\u06AF (\u0645\u062B\u0644\u0627\u064B \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627\u060C \u0632\u0648\u0645\u06CC\u062A\u060C Amazon\u060C Reddit)",
      "rating": "\u0645\u062B\u0644\u0627\u064B 4.2 \u0627\u0632 5 \u06CC\u0627 \u062E\u0644\u0627\u0635\u0647 \u0646\u0638\u0631 \u062E\u0631\u06CC\u062F\u0627\u0631\u0627\u0646",
      "sentiment": "POSITIVE \u06CC\u0627 MIXED \u06CC\u0627 NEGATIVE",
      "summary": "\u062A\u062D\u0644\u06CC\u0644 \u0648\u0627\u0642\u0639\u06CC \u06A9\u0627\u0645\u0646\u062A\u200C\u0647\u0627 \u0648 \u0628\u0627\u0632\u062E\u0648\u0631\u062F \u062E\u0631\u06CC\u062F\u0627\u0631\u0627\u0646 \u06CC\u0627 \u0628\u0631\u0631\u0633\u06CC \u062A\u062E\u0635\u0635\u06CC \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC \u0631\u0648\u0627\u0646 (\u06F2 \u062A\u0627 \u06F3 \u062C\u0645\u0644\u0647)",
      "pros": ["\u0645\u0632\u06CC\u062A \u0648\u0627\u0642\u0639\u06CC \u06F1", "\u0645\u0632\u06CC\u062A \u0648\u0627\u0642\u0639\u06CC \u06F2"],
      "cons": ["\u0646\u0642\u0637\u0647 \u0636\u0639\u0641 \u06CC\u0627 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u06AF\u0632\u0627\u0631\u0634\u200C\u0634\u062F\u0647 \u06F1"],
      "sourceUrl": "\u0622\u062F\u0631\u0633 \u0635\u0641\u062D\u0647 \u0645\u0646\u0628\u0639 \u0627\u0632 \u0646\u062A\u0627\u06CC\u062C \u062C\u0633\u062A\u062C\u0648"
    }
  ]
}
\`\`\``;
        const response = await runGeminiWithTransientRetry(
          () => client.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            config: {
              tools: [{ googleSearch: {} }]
            }
          }),
          2
        );
        const rawText = response.text || "";
        const groundingChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const groundingSources = [];
        const seenUrls = /* @__PURE__ */ new Set();
        for (const chunk of groundingChunks) {
          const uri = chunk?.web?.uri;
          if (typeof uri === "string" && uri.startsWith("http") && !seenUrls.has(uri)) {
            seenUrls.add(uri);
            groundingSources.push({
              title: String(chunk?.web?.title || extractDomainLabel(uri) || "\u0645\u0646\u0628\u0639 \u0648\u0628"),
              url: uri
            });
          }
        }
        let parsedJson = {};
        try {
          const fenced = rawText.match(/```json\s*([\s\S]*?)\s*```/i) || rawText.match(/(\{[\s\S]*\})/);
          const candidate = fenced ? fenced[1] : rawText;
          parsedJson = JSON.parse(candidate);
        } catch {
          parsedJson = {};
        }
        const rawVideos = Array.isArray(parsedJson?.videos) ? parsedJson.videos : [];
        const videos = rawVideos.filter((v) => v && typeof v.title === "string" && typeof v.externalUrl === "string" && v.externalUrl.startsWith("http")).slice(0, 8).map((v, idx) => {
          const resolved = buildSafeVideoEmbedUrl(v.externalUrl);
          const validPlatforms = ["APARAT", "YOUTUBE", "INSTAGRAM", "TELEGRAM"];
          return {
            id: `vid_${product.id}_${idx}`,
            platform: validPlatforms.includes(v.platform) ? v.platform : resolved.platform,
            title: String(v.title).trim(),
            channelName: String(v.channelName || extractDomainLabel(v.externalUrl) || "\u0628\u0631\u0631\u0633\u06CC \u0648\u06CC\u062F\u06CC\u0648\u06CC\u06CC"),
            publishedDate: "\u062C\u0633\u062A\u062C\u0648\u06CC \u0648\u0628",
            videoType: v.videoType === "UNBOXING" || v.videoType === "COMPARISON" ? v.videoType : "REVIEW",
            embedUrl: resolved.embedUrl,
            externalUrl: String(v.externalUrl).trim(),
            duration: v.duration ? String(v.duration) : void 0,
            summaryPoints: Array.isArray(v.summaryPoints) ? v.summaryPoints.map((s) => String(s)).slice(0, 4) : []
          };
        });
        for (const src of groundingSources) {
          if (videos.some((v) => v.externalUrl === src.url)) continue;
          const lower = src.url.toLowerCase();
          if (lower.includes("youtube.com/watch") || lower.includes("youtube.com/shorts") || lower.includes("youtu.be/") || lower.includes("aparat.com/v/") || lower.includes("instagram.com/reel") || lower.includes("instagram.com/p/")) {
            const resolved = buildSafeVideoEmbedUrl(src.url);
            videos.push({
              id: `vid_ground_${product.id}_${videos.length}`,
              platform: resolved.platform,
              title: src.title,
              channelName: extractDomainLabel(src.url) || "\u0648\u06CC\u062F\u06CC\u0648\u06CC \u0628\u0631\u0631\u0633\u06CC",
              publishedDate: "\u062C\u0633\u062A\u062C\u0648\u06CC \u0648\u0628",
              videoType: "REVIEW",
              embedUrl: resolved.embedUrl,
              externalUrl: src.url,
              summaryPoints: []
            });
          }
        }
        const rawReviews = Array.isArray(parsedJson?.externalReviews) ? parsedJson.externalReviews : [];
        const externalReviews = rawReviews.filter((r) => r && typeof r.summary === "string" && r.summary.trim().length > 0).slice(0, 10).map((r, idx) => {
          const url = typeof r.sourceUrl === "string" && r.sourceUrl.startsWith("http") ? r.sourceUrl : void 0;
          return {
            id: `rev_${product.id}_${idx}`,
            region: r.region === "INTERNATIONAL" ? "INTERNATIONAL" : "IRAN",
            sourceName: String(r.sourceName || extractDomainLabel(url) || "\u0628\u0631\u0631\u0633\u06CC \u0648\u0628"),
            sourceDomain: extractDomainLabel(url),
            rating: r.rating ? String(r.rating) : void 0,
            sentiment: r.sentiment === "NEGATIVE" || r.sentiment === "MIXED" ? r.sentiment : "POSITIVE",
            summary: String(r.summary).trim(),
            pros: Array.isArray(r.pros) ? r.pros.map((x) => String(x)).slice(0, 4) : [],
            cons: Array.isArray(r.cons) ? r.cons.map((x) => String(x)).slice(0, 4) : [],
            sourceUrl: url
          };
        });
        if (externalReviews.length === 0 && rawText.trim().length > 20) {
          externalReviews.push({
            id: `rev_${product.id}_summary`,
            region: "INTERNATIONAL",
            sourceName: "\u062E\u0644\u0627\u0635\u0647 \u0646\u062A\u0627\u06CC\u062C \u062C\u0633\u062A\u062C\u0648\u06CC \u0648\u0628",
            sentiment: "MIXED",
            summary: rawText.replace(/```[\s\S]*?```/g, "").trim().slice(0, 700),
            sourceUrl: groundingSources[0]?.url
          });
        }
        const payload2 = {
          videos,
          externalReviews,
          groundingSources,
          overallVerdict: typeof parsedJson?.overallVerdict === "string" && parsedJson.overallVerdict.trim() ? parsedJson.overallVerdict.trim() : void 0,
          discoveredAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        CommerceDB.setKvJson(kvKey, payload2);
        return payload2;
      })().finally(() => {
        discoverMediaInFlight.delete(product.id);
      });
      discoverMediaInFlight.set(product.id, inFlight);
    }
    const payload = await inFlight;
    return res.json({
      success: true,
      productId: product.id,
      productTitle: product.title,
      ...payload
    });
  } catch (err) {
    const info = classifyGeminiApiError(err);
    if (info.isQuota) {
      setDiscoverMediaCooldown(info.retryAfterSeconds);
      console.warn(
        `[discover-media] Gemini Search Grounding quota exhausted (cooldown ${info.retryAfterSeconds}s).`
      );
      res.setHeader("Retry-After", String(info.retryAfterSeconds));
      return res.status(429).json({
        error: info.userMessage,
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds
      });
    }
    if (info.isAuth) {
      console.warn("[discover-media] Gemini API key/permission error.");
      return res.status(403).json({
        error: info.userMessage,
        code: info.code
      });
    }
    console.error("[discover-media] Gemini Search Grounding error:", err?.message || err);
    return res.status(502).json({
      error: "\u062E\u0637\u0627 \u062F\u0631 \u062C\u0633\u062A\u062C\u0648\u06CC \u0647\u0648\u0634\u0645\u0646\u062F \u0646\u0642\u062F\u0647\u0627 \u0648 \u0648\u06CC\u062F\u06CC\u0648\u0647\u0627 \u0627\u0632 \u0648\u0628. \u0644\u0637\u0641\u0627\u064B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F.",
      code: info.code
    });
  }
});
v1Router.post("/a11y/tts", async (req, res) => {
  try {
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!rawText) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u0628\u0631\u0627\u06CC \u062E\u0648\u0627\u0646\u0634 \u0635\u0648\u062A\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    if (rawText.length > 1800) {
      return res.status(400).json({ error: "\u0637\u0648\u0644 \u0645\u062A\u0646 \u0627\u0631\u0633\u0627\u0644\u06CC \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 (\u06F1\u06F8\u06F0\u06F0 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631) \u0627\u0633\u062A." });
    }
    const ttsClient = getTtsGenAI();
    if (!ttsClient) {
      return res.status(503).json({
        error: "\u06A9\u0644\u06CC\u062F \u0633\u0631\u0648\u06CC\u0633 \u0635\u0648\u062A\u06CC \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC (GEMINI_API_KEY) \u062F\u0631 \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A."
      });
    }
    const response = await runGeminiWithTransientRetry(
      () => ttsClient.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: rawText,
                speechMetadata: {
                  style: "\u06AF\u0648\u06CC\u0646\u062F\u0647 \u0645\u062C\u0644\u0647 \u062A\u062E\u0635\u0635\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647\u060C \u0644\u062D\u0646 \u06AF\u0631\u0645\u060C \u0634\u0645\u0631\u062F\u0647\u060C \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u0648 \u06A9\u0627\u0645\u0644\u0627\u064B \u0641\u0627\u0631\u0633\u06CC \u0648 \u0648\u0627\u0636\u062D (\u0645\u0646\u0627\u0633\u0628 \u062F\u0633\u062A\u0631\u0633\u200C\u067E\u0630\u06CC\u0631\u06CC)"
                }
              }
            ]
          }
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Kore"
              }
            }
          }
        }
      }),
      1
    );
    const inlineAudio = response?.candidates?.[0]?.content?.parts?.find(
      (p) => p?.inlineData?.data
    )?.inlineData;
    if (!inlineAudio?.data) {
      return res.status(502).json({
        error: "\u067E\u0627\u0633\u062E \u0635\u0648\u062A\u06CC \u0627\u0632 \u0645\u062F\u0644 \u062F\u0631\u06CC\u0627\u0641\u062A \u0646\u0634\u062F."
      });
    }
    return res.json({
      success: true,
      mimeType: inlineAudio.mimeType || "audio/wav",
      audioBase64: inlineAudio.data
    });
  } catch (err) {
    const info = classifyGeminiApiError(err);
    if (info.isQuota) {
      res.setHeader("Retry-After", String(info.retryAfterSeconds));
      return res.status(429).json({
        error: "\u0633\u0647\u0645\u06CC\u0647 \u0633\u0631\u0648\u06CC\u0633 \u0635\u062F\u0627\u06CC \u0641\u0627\u0631\u0633\u06CC \u0645\u0648\u0642\u062A\u0627\u064B \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0645\u06CC \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F.",
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds
      });
    }
    if (info.isAuth) {
      return res.status(403).json({ error: info.userMessage, code: info.code });
    }
    console.error("[a11y/tts] Gemini TTS error:", err?.message || err);
    return res.status(502).json({
      error: "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0648\u0644\u06CC\u062F \u0635\u062F\u0627\u06CC \u0641\u0627\u0631\u0633\u06CC \u0627\u0632 \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634\u0645\u0646\u062F."
    });
  }
});
v1Router.get("/orders", async (_req, res) => {
  try {
    res.json({ success: true, orders: await commerceRepo.orders.getOrders() });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch orders" });
  }
});
v1Router.get("/orders/track/:query", async (req, res) => {
  try {
    const isAdmin = isAdminRequest(req);
    const rawQuery = String(req.params.query || "").trim();
    if (!rawQuery) {
      return res.status(400).json({ error: "\u06A9\u062F \u0633\u0641\u0627\u0631\u0634 \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const queriedPhone = normalizeSupportPhone(rawQuery);
    if (!isAdmin && queriedPhone) {
      const access = checkPhoneAccess(req, queriedPhone);
      if (!access.allowed) {
        return res.status(401).json({
          error: "\u0628\u0631\u0627\u06CC \u0645\u0634\u0627\u0647\u062F\u0647 \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u0627\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647 \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647\u060C \u0627\u0628\u062A\u062F\u0627 \u0648\u0627\u0631\u062F \u062D\u0633\u0627\u0628 \u062E\u0648\u062F \u0634\u0648\u06CC\u062F.",
          code: "CUSTOMER_AUTH_REQUIRED"
        });
      }
    }
    const order = await commerceRepo.orders.lookupOrder(rawQuery, { allowSubstring: isAdmin });
    if (!order) {
      return res.status(404).json({ error: "\u0633\u0641\u0627\u0631\u0634\u06CC \u0628\u0627 \u0627\u06CC\u0646 \u0645\u0634\u062E\u0635\u0627\u062A \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    }
    if (isAdmin) {
      return res.json({ success: true, order });
    }
    const isVerifiedOwner = Boolean(order.phone && isVerifiedCustomerAuthorized(req, order.phone));
    res.json({ success: true, order: sanitizeOrderForPublic(order, isVerifiedOwner) });
  } catch (err) {
    res.status(500).json({ error: "Failed to track order" });
  }
});
v1Router.post("/orders", async (req, res) => {
  try {
    const { items, customer, discountAmount = 0 } = req.body;
    if (!items || !items.length) {
      return res.status(400).json({ error: "\u0633\u0628\u062F \u062E\u0631\u06CC\u062F \u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062E\u0627\u0644\u06CC \u0628\u0627\u0634\u062F." });
    }
    if (!customer || !customer.fullName || !customer.phone) {
      return res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0645\u0634\u062A\u0631\u06CC \u0648 \u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    if (containsProfanityOrAbuse(String(customer.fullName))) {
      return res.status(400).json({ error: "\u0646\u0627\u0645 \u062A\u062D\u0648\u06CC\u0644\u200C\u06AF\u06CC\u0631\u0646\u062F\u0647 \u062D\u0627\u0648\u06CC \u0639\u0628\u0627\u0631\u0627\u062A \u0646\u0627\u0645\u0646\u0627\u0633\u0628 \u06CC\u0627 \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u0627\u0633\u062A." });
    }
    if (customer.email && !isValidEmail(String(customer.email))) {
      return res.status(400).json({ error: "\u0641\u0631\u0645\u062A \u0627\u06CC\u0645\u06CC\u0644 \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    }
    const features = CommerceDB.getStoreFeatureSettings();
    const trimmedNid = customer.nationalId ? normalizeDigits(String(customer.nationalId)).replace(/[\s\-]/g, "") : "";
    if (features.enableNationalId && features.requireNationalId && !trimmedNid) {
      return res.status(400).json({ error: "\u062A\u06A9\u0645\u06CC\u0644 \u0641\u06CC\u0644\u062F \u06A9\u062F \u0645\u0644\u06CC \u06F1\u06F0 \u0631\u0642\u0645\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    if (trimmedNid && !isValidIranianNationalId(trimmedNid)) {
      return res.status(400).json({ error: "\u06A9\u062F \u0645\u0644\u06CC \u06F1\u06F0 \u0631\u0642\u0645\u06CC \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    }
    if (customer.postalCode && !isValidIranianPostalCode(String(customer.postalCode))) {
      return res.status(400).json({ error: "\u06A9\u062F \u067E\u0633\u062A\u06CC \u0628\u0627\u06CC\u062F \u06F1\u06F0 \u0631\u0642\u0645 \u0645\u0639\u062A\u0628\u0631 \u0628\u062F\u0648\u0646 \u062E\u0637 \u062A\u06CC\u0631\u0647 \u0628\u0627\u0634\u062F." });
    }
    const rawDiscount = discountAmount === void 0 || discountAmount === null ? 0 : Number(discountAmount);
    if (!Number.isFinite(rawDiscount) || rawDiscount !== 0) {
      return res.status(400).json({
        error: "\u06A9\u062F \u06CC\u0627 \u0645\u0628\u0644\u063A \u062A\u062E\u0641\u06CC\u0641 \u0627\u0631\u0633\u0627\u0644\u06CC \u0627\u0632 \u0633\u0645\u062A \u06A9\u0644\u0627\u06CC\u0646\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A\u061B \u062A\u062E\u0641\u06CC\u0641 \u0628\u0627\u06CC\u062F \u062A\u0648\u0633\u0637 \u0633\u0631\u0648\u0631 \u062A\u0627\u06CC\u06CC\u062F \u0634\u0648\u062F.",
        code: "INVALID_CLIENT_DISCOUNT"
      });
    }
    const dbProducts = await commerceRepo.products.getProducts();
    let totalItemsPrice = 0;
    const verifiedItems = [];
    for (const clientItem of items) {
      const dbProd = dbProducts.find((p) => p.id === clientItem.id || p.sku === clientItem.sku);
      if (!dbProd) {
        return res.status(400).json({
          error: `\u06A9\u0627\u0644\u0627\u06CC \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u06CC (${clientItem.id || clientItem.title || "\u0646\u0627\u0645\u0634\u062E\u0635"}) \u062F\u0631 \u067E\u0627\u06CC\u06AF\u0627\u0647 \u062F\u0627\u062F\u0647 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F.`
        });
      }
      if (clientItem.quantity !== void 0 && !Number.isFinite(Number(clientItem.quantity))) {
        return res.status(400).json({ error: "\u062A\u0639\u062F\u0627\u062F \u06A9\u0627\u0644\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
      }
      const parsedQty = Math.trunc(Number(clientItem.quantity ?? 1));
      const qty = Math.min(100, Math.max(1, Number.isFinite(parsedQty) ? parsedQty : 1));
      const unitPrice = dbProd.retailPrice;
      totalItemsPrice += unitPrice * qty;
      verifiedItems.push({
        id: dbProd.id,
        title: dbProd.title,
        sku: dbProd.sku,
        offerId: typeof clientItem.offerId === "string" && clientItem.offerId.trim() ? clientItem.offerId.trim() : void 0,
        quantity: qty,
        unitPrice,
        unitCost: dbProd.baseCost || Math.round(unitPrice * 0.75)
      });
    }
    const shippingCost = totalItemsPrice > 2e6 ? 0 : 45e3;
    const paymentFee = 0;
    const verifiedDiscount = 0;
    const totalAmount = Math.max(0, totalItemsPrice + shippingCost - verifiedDiscount);
    const supplierCost = verifiedItems.reduce(
      (sum, item) => sum + item.unitCost * item.quantity,
      0
    );
    const contributionProfit = totalAmount - supplierCost - shippingCost - paymentFee;
    const isHighValue = totalAmount > 5e6;
    const isHighRisk = isHighValue;
    const orderNumber = `ORD-${import_crypto.default.randomInt(1e4, 1e5)}`;
    const trackingCode = `SHP-${import_crypto.default.randomInt(1e5, 1e6)}`;
    const initialStatus = isHighRisk ? "HIGH_RISK_HOLD" : "PENDING_PAYMENT";
    const orderData = {
      id: `ord_${Date.now()}_${import_crypto.default.randomUUID().slice(0, 8)}`,
      orderNumber,
      trackingCode,
      customerName: customer.fullName.slice(0, 100),
      phone: customer.phone.slice(0, 25),
      email: customer.email ? String(customer.email).trim().slice(0, 120) : void 0,
      nationalId: customer.nationalId ? normalizeDigits(customer.nationalId).slice(0, 12) : void 0,
      province: (customer.province || "\u062A\u0647\u0631\u0627\u0646").slice(0, 50),
      city: (customer.city || "\u062A\u0647\u0631\u0627\u0646").slice(0, 50),
      address: (customer.address || "\u062A\u0647\u0631\u0627\u0646").slice(0, 300),
      postalCode: customer.postalCode ? normalizeDigits(customer.postalCode).slice(0, 12) : void 0,
      plaque: customer.plaque ? String(customer.plaque).trim().slice(0, 20) : void 0,
      unit: customer.unit ? String(customer.unit).trim().slice(0, 20) : void 0,
      items: verifiedItems,
      totalAmount,
      shippingCost,
      paymentFee,
      discountAmount: verifiedDiscount,
      supplierCost,
      contributionProfit,
      marginPercent: totalAmount > 0 ? contributionProfit / totalAmount * 100 : 0,
      status: initialStatus,
      riskScore: isHighRisk ? 72 : 18,
      routingSupplier: isHighRisk ? "\u062F\u0631 \u0627\u0646\u062A\u0638\u0627\u0631 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631" : "\u0627\u0646\u0628\u0627\u0631 \u0645\u0631\u06A9\u0632\u06CC \u062A\u0647\u0631\u0627\u0646 (\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 A)",
      requireApproval: isHighRisk,
      approvalReason: isHighRisk ? `\u0633\u0641\u0627\u0631\u0634 \u0628\u0647 \u0627\u0631\u0632\u0634 ${totalAmount.toLocaleString()} \u062A\u0648\u0645\u0627\u0646 \u0641\u0631\u0627\u062A\u0631 \u0627\u0632 \u0633\u0642\u0641 \u0645\u062C\u0627\u0632 \u062E\u0648\u062F\u06A9\u0627\u0631 (\u06F5M \u062A\u0648\u0645\u0627\u0646) \u0627\u0633\u062A.` : null,
      createdAt: (/* @__PURE__ */ new Date()).toLocaleString("fa-IR")
    };
    await commerceRepo.orders.createOrder(orderData);
    try {
      const updatedProducts = await commerceRepo.products.getProducts();
      for (const orderedItem of verifiedItems) {
        const prod = updatedProducts.find((p) => p.id === orderedItem.id || p.sku === orderedItem.sku);
        if (!prod) continue;
        const activeOffer = prod.supplierOffers?.find((o) => o.id === prod.selectedOfferId) || prod.supplierOffers?.[0];
        const remaining = Number(activeOffer?.stock ?? 0);
        const isBestseller = Number(prod.winnerScore || 0) >= 85 || Boolean(prod.isFeatured) || Number(prod.totalSold30d || 0) >= 80;
        if (isBestseller && remaining <= 5) {
          const fallbackOffer = prod.supplierOffers?.find((o) => o.id !== prod.selectedOfferId && Number(o.stock || 0) > 5);
          eventBus.publish("inventory:depleted", {
            productId: prod.id,
            sku: prod.sku,
            remainingStock: remaining
          });
          eventBus.publish("supervisor:alert", {
            id: `srv_stock_${prod.id}_${remaining}`,
            dedupeKey: `bestseller_stock:${prod.id}`,
            category: "BESTSELLER_OUT_OF_STOCK",
            severity: remaining <= 0 ? "CRITICAL" : "HIGH",
            title: remaining <= 0 ? `\u0627\u062A\u0645\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \u067E\u0633 \u0627\u0632 \u0633\u0641\u0627\u0631\u0634 #${orderNumber}` : `\u06A9\u0627\u0647\u0634 \u0634\u062F\u06CC\u062F \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 (${remaining} \u0639\u062F\u062F \u0628\u0627\u0642\u06CC\u200C\u0645\u0627\u0646\u062F\u0647)`,
            message: `\u06A9\u0627\u0644\u0627\u06CC \xAB${prod.title}\xBB \u0628\u0627 \u0641\u0631\u0648\u0634 \u0628\u0627\u0644\u0627 \u0628\u0647 \u0645\u0648\u062C\u0648\u062F\u06CC ${remaining} \u0639\u062F\u062F \u0631\u0633\u06CC\u062F.${fallbackOffer ? ` \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u062C\u0627\u06CC\u06AF\u0632\u06CC\u0646 (${fallbackOffer.supplierName}) \u0645\u0648\u062C\u0648\u062F\u06CC ${fallbackOffer.stock} \u0639\u062F\u062F \u062F\u0627\u0631\u062F.` : ""}`,
            productId: prod.id,
            productTitle: prod.title,
            sku: prod.sku,
            metrics: {
              currentStock: remaining,
              thresholdStock: 5,
              orderNumber,
              fallbackOfferId: fallbackOffer?.id,
              fallbackSupplierName: fallbackOffer?.supplierName,
              fallbackStock: fallbackOffer?.stock
            },
            recommendedActionLabel: fallbackOffer ? "\u0633\u0648\u0626\u06CC\u0686 \u0641\u0648\u0631\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647" : "\u0645\u0634\u0627\u0647\u062F\u0647 \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF",
            targetTab: "catalog",
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      }
    } catch {
    }
    const responseOrder = isAdminRequest(req) ? orderData : (() => {
      const { supplierCost: _sc, contributionProfit: _cp, marginPercent: _mp, ...rest } = orderData;
      return {
        ...rest,
        items: rest.items.map(({ unitCost: _uc, ...safeItem }) => safeItem)
      };
    })();
    return res.status(201).json({
      success: true,
      order: responseOrder,
      message: isHighRisk ? "\u0633\u0641\u0627\u0631\u0634 \u062B\u0628\u062A \u0634\u062F \u0648 \u0628\u0647 \u062F\u0644\u06CC\u0644 \u0645\u0628\u0644\u063A \u0628\u0627\u0644\u0627 \u062C\u0647\u062A \u0628\u0631\u0631\u0633\u06CC \u0627\u0645\u0646\u06CC\u062A\u06CC \u0628\u0647 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F \u0646\u0627\u0638\u0631 \u0627\u0631\u0633\u0627\u0644 \u0634\u062F." : "\u0633\u0641\u0627\u0631\u0634 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062B\u0628\u062A \u0634\u062F \u0648 \u062F\u0631 \u0627\u0646\u062A\u0638\u0627\u0631 \u067E\u0631\u062F\u0627\u062E\u062A \u06CC\u0627 \u062A\u0627\u06CC\u06CC\u062F \u062F\u0631\u06AF\u0627\u0647 \u0628\u0627\u0646\u06A9\u06CC \u0642\u0631\u0627\u0631 \u062F\u0627\u0631\u062F."
    });
  } catch (err) {
    console.error("Order creation error:", err);
    const isStockError = err?.name === "InsufficientStockError" || err?.statusCode === 409;
    return res.status(isStockError ? 409 : 500).json({
      error: err?.message || "\u062E\u0637\u0627 \u062F\u0631 \u067E\u0631\u062F\u0627\u0632\u0634 \u0633\u0641\u0627\u0631\u0634",
      code: isStockError ? "INSUFFICIENT_STOCK" : "ORDER_CREATION_FAILED"
    });
  }
});
v1Router.delete("/orders/:id", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  try {
    const deleted = CommerceDB.deleteOrderById(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "\u0633\u0641\u0627\u0631\u0634 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062D\u0630\u0641 \u0633\u0641\u0627\u0631\u0634" });
  }
});
v1Router.post("/payment/initiate", async (req, res) => {
  try {
    const { orderId, provider, phone, email } = req.body || {};
    if (!orderId) {
      return res.status(400).json({ error: "Missing required orderId" });
    }
    const gatewayStatus = getPaymentGatewayPublicStatus();
    const session = paymentStateMachine.initiatePayment({
      orderId,
      provider: provider || gatewayStatus.provider
    });
    const siteBase = getSiteUrl(req);
    const fallbackCallbackUrl = `${siteBase}/?payment_callback=1&orderId=${encodeURIComponent(
      session.orderId
    )}&txId=${encodeURIComponent(session.transactionId)}`;
    const liveResult = await requestLiveGatewayRedirect({
      amountToman: session.amount,
      orderNumber: session.orderId,
      description: `\u067E\u0631\u062F\u0627\u062E\u062A \u0633\u0641\u0627\u0631\u0634 ${session.orderId} \u062F\u0631 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647`,
      phone: typeof phone === "string" ? phone : void 0,
      email: typeof email === "string" ? email : void 0,
      fallbackCallbackUrl
    });
    if (liveResult.ok && liveResult.authority) {
      paymentStateMachine.attachProviderRef(session.transactionId, liveResult.authority, liveResult.provider);
    }
    res.json({
      success: true,
      session: {
        ...session,
        provider: liveResult.provider || gatewayStatus.provider,
        liveGateway: Boolean(liveResult.ok && liveResult.gatewayUrl),
        gatewayUrl: liveResult.ok && liveResult.gatewayUrl ? liveResult.gatewayUrl : session.gatewayUrl,
        authority: liveResult.authority,
        gatewayNotice: !liveResult.ok && gatewayStatus.configured && gatewayStatus.provider !== "sandbox" ? liveResult.error : void 0
      }
    });
  } catch (err) {
    const status = Number(err?.statusCode) || 400;
    res.status(status).json({ error: err?.message || "Payment initiation failed", code: err?.code });
  }
});
v1Router.post("/payment/verify", async (req, res) => {
  try {
    const body = req.body || {};
    const authorityRaw = String(body.authority || body.Authority || body.trackId || body.id || "").trim();
    const statusParam = String(body.status || body.Status || "").trim();
    const zibalSuccess = body.success !== void 0 ? String(body.success) : void 0;
    const orderIdRaw = typeof body.orderId === "string" ? body.orderId.trim() : void 0;
    const txIdRaw = typeof body.txId === "string" ? body.txId.trim() : void 0;
    const pending = paymentStateMachine.lookupPendingTransaction({
      orderId: orderIdRaw,
      txId: txIdRaw,
      authority: authorityRaw || void 0
    });
    if (!pending) {
      return res.status(404).json({ success: false, error: "\u062A\u0631\u0627\u06A9\u0646\u0634 \u06CC\u0627 \u0633\u0641\u0627\u0631\u0634 \u0645\u062A\u0646\u0627\u0638\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    }
    if (pending.orderStatus === "PAID") {
      return res.json({
        success: true,
        alreadyVerified: true,
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        orderStatus: "PAID",
        refId: pending.transaction?.provider_ref || pending.authority,
        amount: pending.amount
      });
    }
    const explicitlyCancelled = statusParam && statusParam.toUpperCase() === "NOK" || zibalSuccess === "0" || pending.provider === "idpay" && statusParam && Number(statusParam) < 10;
    const authority = authorityRaw || pending.authority;
    const idempotencyKey = `live_${pending.provider}_${authority || pending.transaction?.id || Date.now()}`;
    if (explicitlyCancelled) {
      const failResult = paymentStateMachine.processCallback({
        orderId: pending.orderId,
        idempotencyKey,
        status: "FAILED",
        providerRef: authority || "cancelled",
        amount: pending.amount,
        provider: pending.provider
      });
      return res.json({
        success: false,
        cancelled: true,
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        orderStatus: failResult.orderStatus,
        message: "\u067E\u0631\u062F\u0627\u062E\u062A \u062F\u0631 \u062F\u0631\u06AF\u0627\u0647 \u0628\u0627\u0646\u06A9\u06CC \u0644\u063A\u0648 \u0634\u062F \u06CC\u0627 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F \u0648 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627 \u0622\u0632\u0627\u062F \u0634\u062F."
      });
    }
    if (!authority) {
      return res.status(400).json({ success: false, error: "\u0634\u0646\u0627\u0633\u0647 \u0645\u0631\u062C\u0639 \u062F\u0631\u06AF\u0627\u0647 (Authority) \u0645\u0648\u062C\u0648\u062F \u0646\u06CC\u0633\u062A." });
    }
    const verifyRes = await verifyLiveGatewayPayment({
      provider: pending.provider,
      authority,
      amountToman: pending.amount,
      orderNumber: pending.orderId
    });
    if (!verifyRes.verified) {
      const failResult = paymentStateMachine.processCallback({
        orderId: pending.orderId,
        idempotencyKey: `${idempotencyKey}_fail`,
        status: "FAILED",
        providerRef: authority,
        amount: pending.amount,
        provider: verifyRes.provider || pending.provider
      });
      return res.status(400).json({
        success: false,
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        orderStatus: failResult.orderStatus,
        error: verifyRes.error || "\u062A\u0627\u06CC\u06CC\u062F \u062A\u0631\u0627\u06A9\u0646\u0634 \u0627\u0632 \u0633\u0645\u062A \u062F\u0631\u06AF\u0627\u0647 \u0628\u0627\u0646\u06A9\u06CC \u0627\u0646\u062C\u0627\u0645 \u0646\u0634\u062F."
      });
    }
    const finalRef = verifyRes.refId || authority;
    const paidResult = paymentStateMachine.processCallback({
      orderId: pending.orderId,
      idempotencyKey,
      status: "SUCCESS",
      providerRef: finalRef,
      amount: pending.amount,
      provider: verifyRes.provider || pending.provider
    });
    return res.json({
      success: true,
      orderId: pending.orderId,
      orderNumber: pending.orderNumber,
      orderStatus: paidResult.orderStatus,
      refId: finalRef,
      cardPan: verifyRes.cardPan,
      amount: pending.amount
    });
  } catch (err) {
    console.error("Live payment verify error:", err);
    const status = Number(err?.statusCode) || 500;
    return res.status(status).json({
      success: false,
      error: err?.message || "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0627\u06CC\u06CC\u062F \u0646\u0647\u0627\u06CC\u06CC \u067E\u0631\u062F\u0627\u062E\u062A",
      code: err?.code
    });
  }
});
v1Router.post("/payment/callback", (req, res) => {
  try {
    const { orderId, idempotencyKey, status, providerRef, amount, signature, provider } = req.body;
    if (!orderId || !idempotencyKey) {
      return res.status(400).json({ error: "Missing required orderId or idempotencyKey" });
    }
    const headerSig = req.headers["x-payment-signature"] || signature;
    const gatewaySecret = process.env.PAYMENT_GATEWAY_SECRET;
    if (!gatewaySecret) {
      if (process.env.NODE_ENV === "production") {
        return res.status(503).json({ error: "Payment callback is disabled: PAYMENT_GATEWAY_SECRET is not configured." });
      }
    } else {
      if (!headerSig) {
        return res.status(401).json({ error: "Unauthorized: payment gateway signature is required." });
      }
      const isValid = paymentStateMachine.verifyCallbackSignature(
        JSON.stringify({ orderId, idempotencyKey, status, amount: parseInt(amount, 10) || 0 }),
        gatewaySecret,
        String(headerSig)
      );
      if (!isValid) {
        return res.status(401).json({ error: "Unauthorized: Invalid payment gateway HMAC signature." });
      }
    }
    const result = paymentStateMachine.processCallback({
      orderId,
      idempotencyKey,
      status: status === "FAILED" ? "FAILED" : "SUCCESS",
      providerRef: providerRef || `ref_${Date.now()}`,
      amount: parseInt(amount, 10) || 0,
      provider: provider || "SHAPARAK_GATEWAY"
    });
    res.json({
      success: result.success,
      alreadyProcessed: result.alreadyProcessed,
      transactionId: result.transaction.id,
      orderStatus: result.orderStatus
    });
  } catch (err) {
    console.error("Payment callback error:", err);
    const status = Number(err?.statusCode) || 400;
    res.status(status).json({ error: err?.message || "Payment callback processing error", code: err?.code });
  }
});
v1Router.post("/payment/refund", (req, res) => {
  try {
    const { orderId, idempotencyKey, amount, reason, manualRefundConfirmed } = req.body;
    if (!orderId || !idempotencyKey) {
      return res.status(400).json({ error: "Missing orderId or idempotencyKey for refund" });
    }
    const result = paymentStateMachine.processRefund({
      orderId,
      idempotencyKey,
      amount: parseInt(amount, 10) || 0,
      reason,
      manualRefundConfirmed: Boolean(manualRefundConfirmed)
    });
    res.json({ success: true, ...result });
  } catch (err) {
    const status = Number(err?.statusCode) || 400;
    res.status(status).json({ error: err?.message || "Refund processing failed", code: err?.code });
  }
});
v1Router.put("/rules", async (req, res) => {
  try {
    await commerceRepo.rules.saveRules(req.body.rules);
    res.json({ success: true, rules: req.body.rules });
  } catch (err) {
    res.status(500).json({ error: "Failed to update rules" });
  }
});
v1Router.put("/rules/:id", async (req, res) => {
  try {
    const updated = await commerceRepo.rules.updateRule(req.params.id, req.body);
    res.json({ success: true, rule: updated });
  } catch (err) {
    res.status(500).json({ error: "Failed to update rule" });
  }
});
v1Router.put("/automation-matrix", async (req, res) => {
  try {
    await commerceRepo.rules.saveAutomationMatrix(req.body);
    res.json({ success: true, matrix: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to update automation matrix" });
  }
});
v1Router.put("/approvals/:id", async (req, res) => {
  try {
    const { status, reason } = req.body;
    await commerceRepo.rules.updateApprovalStatus(req.params.id, status, reason);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to update approval" });
  }
});
v1Router.get("/customer/memory/:customerId", async (req, res) => {
  try {
    const phoneInId = normalizeSupportPhone(req.params.customerId.replace(/^cust_/, "")) || "";
    const access = checkCustomerMemoryAccess(req, req.params.customerId, phoneInId);
    if (!access.allowed) {
      return res.status(401).json({ error: "\u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A \u0628\u0631\u0627\u06CC \u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u062D\u0627\u0641\u0638\u0647 \u0645\u0634\u062A\u0631\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    const memory = await commerceRepo.customerMemory.getCustomerMemory(req.params.customerId);
    res.json({ success: true, memory });
  } catch (err) {
    res.status(500).json({ error: "Failed to read customer memory" });
  }
});
v1Router.post("/customer/memory/:customerId", async (req, res) => {
  try {
    const phoneInId = normalizeSupportPhone(req.params.customerId.replace(/^cust_/, "")) || "";
    const access = checkCustomerMemoryAccess(req, req.params.customerId, phoneInId);
    if (!access.allowed) {
      return res.status(401).json({ error: "\u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A \u0628\u0631\u0627\u06CC \u0648\u06CC\u0631\u0627\u06CC\u0634 \u062D\u0627\u0641\u0638\u0647 \u0645\u0634\u062A\u0631\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    const memory = await commerceRepo.customerMemory.saveCustomerMemory(req.params.customerId, req.body);
    eventBus.publish("customer:memory_updated", {
      customerId: req.params.customerId,
      action: "save"
    });
    res.json({ success: true, memory });
  } catch (err) {
    res.status(500).json({ error: "Failed to save customer memory" });
  }
});
v1Router.delete("/customer/memory/:customerId", async (req, res) => {
  try {
    const phoneInId = normalizeSupportPhone(req.params.customerId.replace(/^cust_/, "")) || "";
    const access = checkCustomerMemoryAccess(req, req.params.customerId, phoneInId);
    if (!access.allowed) {
      return res.status(401).json({ error: "\u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A \u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u062D\u0627\u0641\u0638\u0647 \u0645\u0634\u062A\u0631\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    const result = await commerceRepo.customerMemory.resetCustomerMemory(req.params.customerId);
    eventBus.publish("customer:memory_updated", {
      customerId: req.params.customerId,
      action: "reset"
    });
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ error: "Failed to reset customer memory" });
  }
});
v1Router.get("/manual-tasks", async (_req, res) => {
  try {
    res.json({ success: true, tasks: await commerceRepo.manualTasks.getManualTasks() });
  } catch (err) {
    res.status(500).json({ error: "Failed to load manual tasks" });
  }
});
v1Router.post("/manual-tasks", async (req, res) => {
  try {
    const task = req.body;
    if (!task.id) task.id = `task_${Date.now()}`;
    if (!task.createdAt) task.createdAt = "\u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646";
    if (!task.status) task.status = "PENDING";
    await commerceRepo.manualTasks.saveManualTask(task);
    res.status(201).json({ success: true, task });
  } catch (err) {
    res.status(500).json({ error: "Failed to create manual task" });
  }
});
v1Router.put("/manual-tasks/:id", async (req, res) => {
  try {
    const { status, note } = req.body;
    await commerceRepo.manualTasks.updateManualTaskStatus(req.params.id, status, note);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to update manual task" });
  }
});
v1Router.get("/site-config", async (_req, res) => {
  try {
    res.json({ success: true, config: await commerceRepo.siteConfig.getSiteConfig() });
  } catch (err) {
    res.status(500).json({ error: "Failed to get site config" });
  }
});
v1Router.put("/site-config", async (req, res) => {
  try {
    await commerceRepo.siteConfig.saveSiteConfig(req.body);
    res.json({ success: true, config: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to save site config" });
  }
});
v1Router.post("/blog-posts", async (req, res) => {
  try {
    await commerceRepo.siteConfig.saveBlogPost(req.body);
    res.json({ success: true, post: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to save blog post" });
  }
});
v1Router.delete("/blog-posts/:id", async (req, res) => {
  try {
    await commerceRepo.siteConfig.deleteBlogPost(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete blog post" });
  }
});
v1Router.post("/static-pages", async (req, res) => {
  try {
    CommerceDB.saveStaticPage(req.body);
    res.json({ success: true, page: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to save static page" });
  }
});
v1Router.post("/categories", async (req, res) => {
  try {
    CommerceDB.saveCategory(req.body);
    res.json({ success: true, category: req.body });
  } catch (err) {
    res.status(500).json({ error: "Failed to save category" });
  }
});
v1Router.get("/integrations", async (_req, res) => {
  try {
    const b = await commerceRepo.getBootstrap();
    res.json({ success: true, integrations: b.integrations, webhooks: b.webhooks });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch integrations" });
  }
});
v1Router.post("/integrations/woocommerce/config", (req, res) => {
  try {
    const { storeUrl, consumerKey, consumerSecret } = req.body;
    const current = CommerceDB.getIntegration("woocommerce")?.config || {};
    const updated = {
      ...current,
      storeUrl: storeUrl || current.storeUrl,
      consumerKey: consumerKey || current.consumerKey,
      consumerSecret: consumerSecret ? "***" : current.consumerSecret,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    CommerceDB.saveIntegration("woocommerce", updated);
    res.json({ success: true, config: updated, message: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0627\u062A\u0635\u0627\u0644 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633 \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F." });
  } catch (err) {
    res.status(500).json({ error: "Failed to save WooCommerce config" });
  }
});
v1Router.post("/integrations/woocommerce/sync", async (req, res) => {
  try {
    const { storeUrl, consumerKey, consumerSecret } = req.body;
    const savedConfig = CommerceDB.getIntegration("woocommerce")?.config || {};
    const targetUrl = storeUrl || savedConfig.storeUrl;
    const targetKey = consumerKey || savedConfig.consumerKey;
    if (!targetUrl) {
      return res.status(400).json({
        error: "\u0622\u062F\u0631\u0633 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633 \u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647. \u0644\u0637\u0641\u0627\u064B \u0627\u0648\u0644 \u0622\u062F\u0631\u0633 \u0633\u0627\u06CC\u062A \u0631\u0648 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
      });
    }
    if (targetKey && targetKey !== "***") {
      try {
        const authHeader = "Basic " + Buffer.from(`${targetKey}:${consumerSecret || ""}`).toString("base64");
        const apiUrl = targetUrl.replace(/\/+$/, "") + "/wp-json/wc/v3/products?per_page=20";
        const wcRes = await fetch(apiUrl, {
          headers: { Authorization: authHeader }
        });
        if (wcRes.ok) {
          const wcProducts = await wcRes.json();
          let importedCount = 0;
          for (const item of wcProducts) {
            const canonical = {
              id: `wc_${item.id}`,
              sku: item.sku || `WC-${item.id}`,
              title: item.name,
              titleEn: item.slug,
              category: item.categories?.[0]?.name || "\u0639\u0645\u0648\u0645\u06CC",
              brand: "\u062A\u0623\u0645\u06CC\u0646\u062A\u0648 / \u0648\u0648\u06A9\u0627\u0645\u0631\u0633",
              brandFa: "\u062A\u0623\u0645\u06CC\u0646\u062A\u0648",
              image: item.images?.[0]?.src || "https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=800&q=75&fm=webp",
              retailPrice: parseInt(item.regular_price || item.price || "0", 10),
              baseCost: Math.round(parseInt(item.price || "0", 10) * 0.75),
              targetMargin: 25,
              minMargin: 18,
              status: item.status === "publish" ? "PUBLISHED" : "UNPUBLISHED",
              winnerScore: 80,
              selectedOfferId: `off_wc_${item.id}`,
              supplierOffers: [
                {
                  id: `off_wc_${item.id}`,
                  supplierId: "sup_taminto",
                  supplierName: "\u0627\u0646\u0628\u0627\u0631 \u0645\u0631\u06A9\u0632\u06CC \u062A\u0623\u0645\u06CC\u0646\u062A\u0648",
                  offerPrice: Math.round(parseInt(item.price || "0", 10) * 0.75),
                  stock: item.stock_quantity || 15,
                  leadTimeHours: 24,
                  reliabilityScore: 92,
                  fulfillmentRate: 95,
                  dispatchTimeHours: 12,
                  returnRate: 2.1,
                  complaintRate: 0.8,
                  isActive: true
                }
              ],
              keyFeatures: [item.short_description?.replace(/<[^>]*>/g, "") || "\u06A9\u06CC\u0641\u06CC\u062A \u062A\u0636\u0645\u06CC\u0646\u200C\u0634\u062F\u0647"]
            };
            await commerceRepo.products.saveProduct(canonical);
            importedCount++;
          }
          CommerceDB.saveIntegration("woocommerce", {
            ...savedConfig,
            lastSyncTime: (/* @__PURE__ */ new Date()).toISOString(),
            syncStatus: "SUCCESS",
            importedProductsCount: importedCount
          });
          return res.json({
            success: true,
            importedCount,
            message: `\u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0645\u0648\u0641\u0642: \u062A\u0639\u062F\u0627\u062F ${importedCount} \u0645\u062D\u0635\u0648\u0644 \u0627\u0632 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633 / \u062A\u0623\u0645\u06CC\u0646\u062A\u0648 \u0648\u0627\u0631\u062F \u062F\u06CC\u062A\u0627\u0628\u06CC\u0633 \u0634\u062F.`
          });
        }
      } catch (fetchErr) {
        console.warn("Live WC fetch error:", fetchErr.message);
      }
    }
    const sampleTaminetoProduct = {
      id: `wc_sample_${Date.now()}`,
      sku: `TAM-${Math.floor(1e3 + Math.random() * 9e3)}`,
      title: "\u06A9\u0627\u0644\u0627\u06CC \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC \u062A\u0623\u0645\u06CC\u0646\u062A\u0648 (\u0647\u0645\u06AF\u0627\u0645\u200C\u0634\u062F\u0647 \u0627\u0632 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633)",
      titleEn: "Tamineto Synced Sample Product",
      category: "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644",
      brand: "\u062A\u0623\u0645\u06CC\u0646\u062A\u0648",
      brandFa: "\u062A\u0623\u0645\u06CC\u0646\u062A\u0648",
      image: "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=800&q=75&fm=webp",
      retailPrice: 185e4,
      baseCost: 135e4,
      targetMargin: 27,
      minMargin: 18,
      status: "PUBLISHED",
      winnerScore: 88,
      selectedOfferId: "off_tam_demo",
      supplierOffers: [
        {
          id: "off_tam_demo",
          supplierId: "sup_taminto",
          supplierName: "\u0627\u0646\u0628\u0627\u0631 \u0645\u0631\u06A9\u0632\u06CC \u062A\u0623\u0645\u06CC\u0646\u062A\u0648",
          offerPrice: 135e4,
          stock: 24,
          leadTimeHours: 24,
          reliabilityScore: 94,
          fulfillmentRate: 98,
          dispatchTimeHours: 12,
          returnRate: 1.4,
          complaintRate: 0.5,
          isActive: true
        }
      ],
      keyFeatures: ["\u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0627\u0632 \u0627\u0641\u0632\u0648\u0646\u0647 \u062A\u0623\u0645\u06CC\u0646\u062A\u0648", "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0627\u0631\u0633\u0627\u0644 \u0648 \u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0637\u0628\u0642 \u0635\u0641\u062D\u0647\u200C\u06CC \u0645\u062D\u0635\u0648\u0644"]
    };
    await commerceRepo.products.saveProduct(sampleTaminetoProduct);
    CommerceDB.saveIntegration("woocommerce", {
      ...savedConfig,
      storeUrl: targetUrl,
      lastSyncTime: (/* @__PURE__ */ new Date()).toISOString(),
      syncStatus: "CONNECTED",
      importedProductsCount: (savedConfig.importedProductsCount || 0) + 1
    });
    return res.json({
      success: true,
      importedCount: 1,
      message: "\u0627\u062A\u0635\u0627\u0644 \u0628\u0631\u0642\u0631\u0627\u0631 \u0634\u062F \u0648 \u06CC\u06A9 \u06A9\u0627\u0644\u0627\u06CC \u0646\u0645\u0648\u0646\u0647 \u0627\u0632 \u062C\u0631\u06CC\u0627\u0646 \u062A\u0623\u0645\u06CC\u0646\u062A\u0648 / \u0648\u0648\u06A9\u0627\u0645\u0631\u0633 \u062F\u0631 \u062F\u06CC\u062A\u0627\u0628\u06CC\u0633 \u062B\u0628\u062A \u0634\u062F."
    });
  } catch (err) {
    console.error("WooCommerce sync error:", err);
    res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0628\u0627 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633", details: err?.message });
  }
});
v1Router.get("/social/webhooks", (_req, res) => {
  try {
    res.json({ success: true, webhooks: CommerceDB.getWebhooks() });
  } catch (err) {
    res.status(500).json({ error: "Failed to get webhooks" });
  }
});
v1Router.post("/social/webhooks", (req, res) => {
  try {
    const { name, url } = req.body;
    if (!url) return res.status(400).json({ error: "Webhook URL is required" });
    const ssrf = validateWebhookUrl(url);
    if (!ssrf.isSafe) {
      return res.status(400).json({ error: ssrf.reason || "\u0622\u062F\u0631\u0633 \u0648\u0628\u200C\u0647\u0648\u06A9 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A \u06CC\u0627 \u062F\u0631 \u0645\u062D\u062F\u0648\u062F\u0647\u200C\u06CC \u0634\u0628\u06A9\u0647\u200C\u06CC \u0645\u062D\u0644\u06CC \u0645\u0633\u062F\u0648\u062F \u0634\u062F\u0647." });
    }
    const hook = CommerceDB.addWebhook(name || "n8n Outgoing Webhook", url);
    res.status(201).json({ success: true, webhook: hook });
  } catch (err) {
    res.status(500).json({ error: "Failed to add webhook" });
  }
});
v1Router.delete("/social/webhooks/:id", (req, res) => {
  try {
    CommerceDB.deleteWebhook(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete webhook" });
  }
});
v1Router.post("/social/webhook-publish", async (req, res) => {
  try {
    const { webhookUrl, payload } = req.body;
    const targetUrl = webhookUrl || CommerceDB.getWebhooks().find((h) => h.enabled)?.url;
    if (!targetUrl) {
      return res.status(400).json({
        error: "\u0647\u06CC\u0686 \u0622\u062F\u0631\u0633 \u0648\u0628\u200C\u0647\u0648\u06A9\u06CC \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0645\u0634\u062E\u0635 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0622\u062F\u0631\u0633 \u0648\u0628\u200C\u0647\u0648\u06A9 n8n \u06CC\u0627 \u0633\u0631\u0648\u06CC\u0633 \u062E\u0648\u062F \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F."
      });
    }
    const ssrf = validateWebhookUrl(targetUrl);
    if (!ssrf.isSafe) {
      return res.status(400).json({ error: ssrf.reason });
    }
    const postBody = {
      event: "social.publish",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      payload: payload || req.body
    };
    const db2 = CommerceDB.getRawDb();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db2.prepare(`
      INSERT INTO outbox_events (
        id, topic, schema_version, payload, status, next_retry_at, created_at
      ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
    `).run(
      `evt_wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      "webhook:dispatch",
      1,
      JSON.stringify({ url: targetUrl, event: "social.publish", body: postBody }),
      nowIso,
      nowIso
    );
    return res.json({
      success: true,
      message: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0648\u0628\u200C\u0647\u0648\u06A9 \u062F\u0631 \u0635\u0641 \u0645\u0637\u0645\u0626\u0646 Transactional Outbox \u0642\u0631\u0627\u0631 \u06AF\u0631\u0641\u062A \u0648 \u0628\u0647 \u0635\u0648\u0631\u062A \u067E\u0633\u200C\u0632\u0645\u06CC\u0646\u0647 \u0627\u0631\u0633\u0627\u0644 \u0645\u06CC\u200C\u0634\u0648\u062F."
    });
  } catch (err) {
    console.error("Webhook publish error:", err);
    return res.status(500).json({
      error: "\u0627\u0631\u0633\u0627\u0644 \u0628\u0647 \u0648\u0628\u200C\u0647\u0648\u06A9 \u0628\u0627 \u062E\u0637\u0627 \u0645\u0648\u0627\u062C\u0647 \u0634\u062F.",
      details: err?.message
    });
  }
});
var TOROB_BLACKLIST_KEYWORDS = [
  "\u0622\u06CC\u0641\u0648\u0646 14",
  "iphone 14",
  "\u0622\u06CC\u0641\u0648\u0646 15",
  "iphone 15",
  "bm10",
  "eset",
  "\u0644\u062F\u0648\u0631\u0627",
  "ldora",
  "\u0627\u0644\u06CC\u06A9\u0633",
  "ellix",
  "\u062F\u0627\u06CC\u0644\u06A9\u0633",
  "\u0647\u0644\u062B \u0646\u0648\u0634\u0646",
  "health notion",
  "\u0644\u0627\u0631\u0627",
  "\u0648\u0644\u0646\u0633",
  "\u0644\u0646\u062F\u0631",
  "\u06A9\u0648\u0628\u06A9\u0648",
  "\u0648\u0648\u062F\u0644\u0627\u06CC\u06A9",
  "\u0646\u0632\u062A\u06A9",
  "\u0642\u0645\u0647",
  "\u0642\u062F\u0627\u0631\u0647",
  "\u0633\u06CC\u06AF\u0627\u0631",
  "\u062A\u0646\u0628\u0627\u06A9\u0648",
  "\u0642\u0644\u06CC\u0627\u0646",
  "\u0648\u06CC\u067E",
  "\u067E\u0627\u062F \u0633\u06CC\u0633\u062A\u0645",
  "\u062C\u0648\u06CC\u0633",
  "vape",
  "vape pod",
  "\u0634\u0627\u0647\u062F\u0627\u0646\u0647",
  "\u062A\u0631\u06CC\u0627\u06A9",
  "\u0645\u0627\u0631\u06CC\u0627\u0646\u0627",
  "\u0634\u06CC\u0627\u0641 \u0645\u0627\u0631\u06CC\u0627\u0646\u0627",
  "\u062E\u0631\u0627\u0637\u06CC\u0646",
  "\u0631\u0648\u063A\u0646 \u062E\u0631\u0627\u0637\u06CC\u0646",
  "\u067E\u0647\u067E\u0627\u062F",
  "\u06A9\u0648\u0627\u062F\u06A9\u0648\u067E\u062A\u0631",
  "\u0628\u06CC\u0633\u06CC\u0645",
  "\u0648\u0627\u06A9\u06CC \u062A\u0627\u06A9\u06CC",
  "\u0634\u0646\u0648\u062F",
  "\u0631\u062F\u06CC\u0627\u0628 \u0634\u062E\u0635\u06CC",
  "\u062F\u0648\u0631\u0628\u06CC\u0646 \u0645\u062E\u0641\u06CC",
  "\u0647\u062F\u0641\u0648\u0646 \u0646\u0627\u0645\u0631\u0626\u06CC",
  "\u067E\u0627\u0633\u0648\u0631",
  "\u0642\u0645\u0627\u0631",
  "\u0648\u06CC\u0633\u06A9\u06CC",
  "\u0634\u0627\u0645\u067E\u0627\u06CC\u0646",
  "\u0634\u06CC\u0631 \u062E\u0634\u06A9",
  "\u06AF\u0627\u0631\u062F\u0627\u0633\u06CC\u0644"
];
function resolveCanonicalSlug(product) {
  if (product?.slug && typeof product.slug === "string") return product.slug.trim();
  const seoEntry = product?.id ? PRODUCT_BY_ID.get(product.id) : void 0;
  return seoEntry?.slug || product?.id || "";
}
function toAbsoluteMediaUrl(rawPath, baseUrl) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  if (!rawPath) return `${cleanBase}/assets/gordiyeh-logo-emblem.webp`;
  if (/^https?:\/\//i.test(rawPath)) return rawPath;
  return `${cleanBase}${rawPath.startsWith("/") ? "" : "/"}${rawPath}`;
}
function evaluateMarketplaceCompliance(product) {
  const textToCheck = `${product.title || ""} ${product.titleEn || ""} ${product.brand || ""} ${product.brandFa || ""} ${product.category || ""}`.toLowerCase();
  for (const kw of TOROB_BLACKLIST_KEYWORDS) {
    if (textToCheck.includes(kw.toLowerCase())) {
      return {
        isCompliant: false,
        violationReason: `\u062D\u0627\u0648\u06CC \u06A9\u0644\u0645\u0647 \u06CC\u0627 \u0628\u0631\u0646\u062F \u0645\u0645\u0646\u0648\u0639\u0647 \u062A\u0631\u0628/\u0627\u06CC\u0645\u0627\u0644\u0632: \xAB${kw}\xBB (\u0637\u0628\u0642 \u0622\u06CC\u06CC\u0646\u200C\u0646\u0627\u0645\u0647 \u0631\u0633\u0645\u06CC \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u063A\u06CC\u0631\u0645\u062C\u0627\u0632)`
      };
    }
  }
  return { isCompliant: true };
}
v1Router.get(["/integrations/torob/feed", "/torob/feed", "/torob/products"], async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || "100"), 10) || 100));
    const eligibleProducts = [];
    const excludedProducts = [];
    for (const p of allProducts) {
      if (p.status === "KILL_LIST" || p.status === "UNPUBLISHED") {
        excludedProducts.push({
          id: p.id,
          title: p.title,
          reason: "\u0648\u0636\u0639\u06CC\u062A \u0645\u062D\u0635\u0648\u0644 \u063A\u06CC\u0631\u0641\u0639\u0627\u0644 \u06CC\u0627 \u062F\u0631 \u0644\u06CC\u0633\u062A \u0633\u06CC\u0627\u0647 \u0627\u0633\u062A"
        });
        continue;
      }
      const compliance = evaluateMarketplaceCompliance(p);
      if (!compliance.isCompliant) {
        excludedProducts.push({
          id: p.id,
          title: p.title,
          reason: compliance.violationReason
        });
        continue;
      }
      const activeOffer = p.supplierOffers?.find((o) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
      const inStock = p.status !== "OUT_OF_STOCK" && (activeOffer ? Number(activeOffer.stock || 0) > 0 : true);
      const slug = resolveCanonicalSlug(p);
      const canonicalProductUrl = `${baseUrl}/product/${slug}`;
      const mainImage = toAbsoluteMediaUrl(p.image, baseUrl);
      const galleryImages = Array.isArray(p.gallery) && p.gallery.length > 0 ? p.gallery.map((g) => toAbsoluteMediaUrl(g, baseUrl)) : [];
      const allImages = Array.from(/* @__PURE__ */ new Set([mainImage, ...galleryImages]));
      eligibleProducts.push({
        page_unique: p.id,
        product_id: p.id,
        page_url: canonicalProductUrl,
        title: p.title,
        subtitle: p.titleEn || "",
        current_price: p.retailPrice,
        price: p.retailPrice,
        old_price: p.originalPrice || p.retailPrice,
        availability: inStock ? "instock" : "outofstock",
        category_name: p.category,
        image_link: mainImage,
        image_links: allImages,
        short_desc: (p.seoDescription || p.description || "").slice(0, 300),
        brand: p.brandFa || p.brand || "\u0639\u0645\u0648\u0645\u06CC",
        guarantee: p.warranty || "\u0636\u0645\u0627\u0646\u062A \u0627\u0635\u0627\u0644\u062A \u0648 \u0633\u0644\u0627\u0645\u062A \u0641\u06CC\u0632\u06CC\u06A9\u06CC \u06A9\u0627\u0644\u0627",
        delivery_time: "\u0622\u0645\u0627\u062F\u0647\u200C\u0633\u0627\u0632\u06CC \u0648 \u0627\u0631\u0633\u0627\u0644 \u062D\u062F\u0627\u06A9\u062B\u0631 \u0638\u0631\u0641 \u06F3 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC",
        spec: {
          sku: p.sku,
          dispatch_time_hours: activeOffer?.dispatchTimeHours || 24,
          key_features: p.keyFeatures || []
        }
      });
    }
    const totalCount = eligibleProducts.length;
    const maxPages = Math.max(1, Math.ceil(totalCount / limit));
    const offset = (page - 1) * limit;
    const pagedProducts = eligibleProducts.slice(offset, offset + limit);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.json({
      title: "\u0641\u06CC\u062F \u0631\u0633\u0645\u06CC \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u062C\u0647\u062A \u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u0645\u0648\u062A\u0648\u0631 \u062C\u0633\u062A\u062C\u0648\u06CC \u062A\u0631\u0628",
      currency: "IRT",
      generated_at: (/* @__PURE__ */ new Date()).toISOString(),
      count: totalCount,
      max_pages: maxPages,
      current_page: page,
      total_eligible: totalCount,
      total_excluded_for_compliance: excludedProducts.length,
      excluded_summary: excludedProducts,
      products: pagedProducts
    });
  } catch (err) {
    console.error("Torob feed error:", err);
    res.status(500).json({ error: "Failed to generate Torob feed", details: err?.message });
  }
});
v1Router.get("/integrations/torob/status", async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const feedUrl = `${baseUrl}/api/v1/integrations/torob/feed`;
    const eligible = [];
    const excluded = [];
    for (const p of allProducts) {
      const comp = evaluateMarketplaceCompliance(p);
      if (comp.isCompliant && p.status !== "KILL_LIST" && p.status !== "UNPUBLISHED") {
        eligible.push(p);
      } else {
        excluded.push({
          id: p.id,
          title: p.title,
          reason: comp.violationReason || "\u0642\u0631\u0627\u0631 \u062F\u0627\u0634\u062A\u0646 \u062F\u0631 \u0644\u06CC\u0633\u062A \u0633\u06CC\u0627\u0647 \u06CC\u0627 \u063A\u06CC\u0631\u0641\u0639\u0627\u0644 \u0628\u0648\u062F\u0646 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF"
        });
      }
    }
    return res.json({
      success: true,
      feedUrl,
      totalProducts: allProducts.length,
      eligibleCount: eligible.length,
      excludedCount: excluded.length,
      excludedList: excluded,
      complianceRules: [
        { key: "enamad", title: "\u0627\u0644\u0632\u0627\u0645 \u0628\u0647 \u0646\u0645\u0627\u062F \u0627\u0639\u062A\u0645\u0627\u062F \u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9 (\u0627\u06CC\u0646\u0645\u0627\u062F)", status: "COMPLIANT", note: "\u0622\u0645\u0627\u062F\u0647 \u0627\u062D\u0631\u0627\u0632 \u062A\u0648\u0633\u0637 \u06A9\u0627\u0631\u0634\u0646\u0627\u0633\u0627\u0646 \u062A\u0631\u0628" },
        { key: "direct_checkout", title: "\u0645\u0645\u0646\u0648\u0639\u06CC\u062A \u0631\u06CC\u062F\u0627\u06CC\u0631\u06A9\u062A \u0648\u0627\u0633\u0637\u0647\u200C\u0627\u06CC \u0628\u0647 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0648 \u0633\u0627\u06CC\u0631 \u0633\u0627\u06CC\u062A\u200C\u0647\u0627", status: "COMPLIANT", note: "\u062A\u0645\u0627\u0645 \u062E\u0631\u06CC\u062F\u0647\u0627 \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u062F\u0631 \u062F\u0631\u06AF\u0627\u0647 \u0634\u0627\u067E\u0631\u06A9 \u0633\u0627\u06CC\u062A \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F" },
        { key: "canonical_ssr_sync", title: "\u062A\u0637\u0627\u0628\u0642 \u06CC\u06A9\u067E\u0627\u0631\u0686\u0647 \u0642\u06CC\u0645\u062A \u0648 \u0645\u0648\u062C\u0648\u062F\u06CC \u0641\u06CC\u062F \u0628\u0627 \u0635\u0641\u062D\u0627\u062A SSR \u0645\u062D\u0635\u0648\u0644", status: "COMPLIANT", note: "\u0635\u0641\u062D\u0627\u062A /product/:slug \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u0627\u0632 SQLite \u0642\u06CC\u0645\u062A \u0648 \u0645\u0648\u062C\u0648\u062F\u06CC \u0632\u0646\u062F\u0647 \u0631\u0627 \u0645\u06CC\u200C\u062E\u0648\u0627\u0646\u0646\u062F" },
        { key: "dispatch_sla", title: "\u0632\u0645\u0627\u0646 \u0627\u0631\u0633\u0627\u0644 \u062D\u062F\u0627\u06A9\u062B\u0631 \u06F3 \u062A\u0627 \u06F5 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC", status: "COMPLIANT", note: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u06AF\u0627\u0646 \u0641\u0639\u0627\u0644 \u0645\u0642\u06CC\u062F \u0628\u0647 \u0628\u0627\u0632\u0647 \u0627\u0631\u0633\u0627\u0644 \u0632\u06CC\u0631 \u06F3 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC \u0647\u0633\u062A\u0646\u062F" },
        { key: "blacklist_guard", title: "\u0633\u067E\u0631 \u0645\u062D\u0627\u0641\u0638\u062A \u0627\u0632 \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u0645\u0645\u0646\u0648\u0639\u0647 \u062A\u0631\u0628", status: "ACTIVE", note: "\u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0627\u0632 \u0641\u06CC\u062F \u062D\u0630\u0641 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F \u062A\u0627 \u0627\u06A9\u0627\u0646\u062A \u0645\u0633\u062F\u0648\u062F \u0646\u0634\u0648\u062F" }
      ]
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch Torob status", details: err?.message });
  }
});
v1Router.get(["/integrations/emalls/feed", "/emalls/feed", "/emalls/products"], async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const perPage = Math.min(200, Math.max(1, parseInt(String(req.query.item_per_page || req.query.limit || "100"), 10) || 100));
    const eligibleProducts = [];
    for (const p of allProducts) {
      if (p.status === "KILL_LIST" || p.status === "UNPUBLISHED") continue;
      if (!evaluateMarketplaceCompliance(p).isCompliant) continue;
      const activeOffer = p.supplierOffers?.find((o) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
      const isAvailable = p.status !== "OUT_OF_STOCK" && (activeOffer ? Number(activeOffer.stock || 0) > 0 : true);
      const slug = resolveCanonicalSlug(p);
      const mainImage = toAbsoluteMediaUrl(p.image, baseUrl);
      const otherImages = Array.isArray(p.gallery) ? p.gallery.map((g) => toAbsoluteMediaUrl(g, baseUrl)).filter((img) => img !== mainImage) : [];
      eligibleProducts.push({
        id: p.id,
        title: p.title,
        subtitle: p.titleEn || "",
        price: p.retailPrice,
        old_price: p.originalPrice || p.retailPrice,
        is_available: isAvailable,
        url: `${baseUrl}/product/${slug}`,
        image: mainImage,
        other_images: otherImages,
        category: p.category,
        brand: p.brandFa || p.brand || "\u0639\u0645\u0648\u0645\u06CC",
        guarantee: p.warranty || "\u0636\u0645\u0627\u0646\u062A \u0627\u0635\u0627\u0644\u062A \u0648 \u0633\u0644\u0627\u0645\u062A \u0641\u06CC\u0632\u06CC\u06A9\u06CC \u06A9\u0627\u0644\u0627"
      });
    }
    const totalItems = eligibleProducts.length;
    const pagesCount = Math.max(1, Math.ceil(totalItems / perPage));
    const offset = (page - 1) * perPage;
    const pagedProducts = eligibleProducts.slice(offset, offset + perPage);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.json({
      success: true,
      currency: "IRT",
      generated_at: (/* @__PURE__ */ new Date()).toISOString(),
      total_items: totalItems,
      pages_count: pagesCount,
      current_page: page,
      products: pagedProducts
    });
  } catch (err) {
    console.error("Emalls feed error:", err);
    res.status(500).json({ error: "Failed to generate Emalls feed", details: err?.message });
  }
});
v1Router.get("/integrations/emalls/status", async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const feedUrl = `${baseUrl}/api/v1/integrations/emalls/feed`;
    let eligibleCount = 0;
    const excludedList = [];
    for (const p of allProducts) {
      const comp = evaluateMarketplaceCompliance(p);
      if (comp.isCompliant && p.status !== "KILL_LIST" && p.status !== "UNPUBLISHED") {
        eligibleCount++;
      } else {
        excludedList.push({
          id: p.id,
          title: p.title,
          reason: comp.violationReason || "\u063A\u06CC\u0631\u0641\u0639\u0627\u0644 \u06CC\u0627 \u0644\u06CC\u0633\u062A \u0633\u06CC\u0627\u0647"
        });
      }
    }
    return res.json({
      success: true,
      feedUrl,
      totalProducts: allProducts.length,
      eligibleCount,
      excludedCount: excludedList.length,
      excludedList,
      complianceRules: [
        { key: "emalls_schema", title: "\u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F JSON \u0635\u0641\u062D\u0647\u200C\u0628\u0646\u062F\u06CC\u200C\u0634\u062F\u0647 \u0627\u06CC\u0645\u0627\u0644\u0632 (total_items / pages_count)", status: "COMPLIANT" },
        { key: "canonical_urls", title: "\u0622\u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u06A9\u0627\u0646\u0648\u0646\u06CC\u06A9\u0627\u0644 /product/:slug \u0647\u0645\u06AF\u0627\u0645 \u0628\u0627 SSR \u0648 Schema.org", status: "COMPLIANT" },
        { key: "live_stock", title: "\u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0644\u062D\u0638\u0647\u200C\u0627\u06CC is_available \u0648 \u0642\u06CC\u0645\u062A \u062A\u0648\u0645\u0627\u0646 \u0627\u0632 SQLite", status: "COMPLIANT" }
      ]
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch Emalls status", details: err?.message });
  }
});
v1Router.get("/admin/integrations/social", (_req, res) => {
  try {
    return res.json({ success: true, config: getSocialChannelsPublicStatus() });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062E\u0648\u0627\u0646\u062F\u0646 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u0627\u062C\u062A\u0645\u0627\u0639\u06CC" });
  }
});
v1Router.put("/admin/integrations/social", (req, res) => {
  try {
    const config = saveSocialChannelsConfig(req.body || {});
    return res.json({ success: true, config });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0634\u0628\u06A9\u0647\u200C\u0647\u0627\u06CC \u0627\u062C\u062A\u0645\u0627\u0639\u06CC" });
  }
});
v1Router.post("/social/publish", async (req, res) => {
  try {
    const { channels, title, caption, targetUrl, imageUrl, kind, productId, documentId } = req.body || {};
    if (!caption || typeof caption !== "string" || !caption.trim()) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u06CC\u0627 \u06A9\u067E\u0634\u0646 \u067E\u0633\u062A \u0628\u0631\u0627\u06CC \u0627\u0646\u062A\u0634\u0627\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const baseUrl = getSiteUrl(req);
    const resolvedTarget = targetUrl ? /^https?:\/\//i.test(targetUrl) ? targetUrl : `${baseUrl}${targetUrl.startsWith("/") ? "" : "/"}${targetUrl}` : void 0;
    const resolvedImage = imageUrl ? toAbsoluteMediaUrl(imageUrl, baseUrl) : void 0;
    const results = await publishToSocialChannels(
      Array.isArray(channels) ? channels : void 0,
      {
        title: typeof title === "string" ? title.trim() : void 0,
        caption: caption.trim(),
        targetUrl: resolvedTarget,
        imageUrl: resolvedImage,
        kind: kind || "CUSTOM",
        productId,
        documentId
      }
    );
    const anyOk = results.some((r) => r.ok);
    return res.json({
      success: anyOk,
      results
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u0634\u0627\u0631 \u062E\u0648\u062F\u06A9\u0627\u0631 \u067E\u0633\u062A", details: err?.message });
  }
});
v1Router.get("/social/schedule", (_req, res) => {
  try {
    return res.json({ success: true, items: CommerceDB.listScheduledSocialPosts(50) });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u0635\u0641 \u0627\u0646\u062A\u0634\u0627\u0631 \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC\u200C\u0634\u062F\u0647" });
  }
});
v1Router.post("/social/schedule", (req, res) => {
  try {
    const { channels, scheduledAt, title, caption, targetUrl, imageUrl, kind, productId } = req.body || {};
    if (!caption || typeof caption !== "string" || !caption.trim()) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u0633\u062A \u0628\u0631\u0627\u06CC \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    if (!scheduledAt || isNaN(Date.parse(String(scheduledAt)))) {
      return res.status(400).json({ error: "\u062A\u0627\u0631\u06CC\u062E \u0648 \u0633\u0627\u0639\u062A \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A (ISO 8601)." });
    }
    const validChannels = Array.isArray(channels) && channels.length > 0 ? channels : ["telegram"];
    const baseUrl = getSiteUrl(req);
    const resolvedTarget = targetUrl ? /^https?:\/\//i.test(targetUrl) ? targetUrl : `${baseUrl}${targetUrl.startsWith("/") ? "" : "/"}${targetUrl}` : void 0;
    const resolvedImage = imageUrl ? toAbsoluteMediaUrl(imageUrl, baseUrl) : void 0;
    const item = CommerceDB.createScheduledSocialPost({
      channels: validChannels,
      scheduledAt: new Date(String(scheduledAt)).toISOString(),
      payload: {
        title: typeof title === "string" ? title.trim() : void 0,
        caption: caption.trim(),
        targetUrl: resolvedTarget,
        imageUrl: resolvedImage,
        kind: kind || "CUSTOM",
        productId
      }
    });
    return res.status(201).json({ success: true, item });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u067E\u0633\u062A \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC\u200C\u0634\u062F\u0647" });
  }
});
v1Router.delete("/social/schedule/:id", (req, res) => {
  try {
    const deleted = CommerceDB.deleteScheduledSocialPost(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "\u0622\u06CC\u062A\u0645 \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC\u200C\u0634\u062F\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F \u06CC\u0627 \u062F\u0631 \u062D\u0627\u0644 \u067E\u0631\u062F\u0627\u0632\u0634 \u0627\u0633\u062A." });
    }
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062D\u0630\u0641 \u0622\u06CC\u062A\u0645 \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC\u200C\u0634\u062F\u0647" });
  }
});
v1Router.post("/social/schedule/run-due", async (_req, res) => {
  try {
    const summary = await processDueScheduledSocialPosts();
    return res.json({ success: true, ...summary });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0627\u062C\u0631\u0627\u06CC \u0635\u0641 \u0627\u0646\u062A\u0634\u0627\u0631 \u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC\u200C\u0634\u062F\u0647" });
  }
});
v1Router.get("/admin/integrations/digikala", (_req, res) => {
  try {
    return res.json({
      success: true,
      config: getDigikalaSellerPublicStatus(),
      mappings: getDigikalaVariantMappings()
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062E\u0648\u0627\u0646\u062F\u0646 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u067E\u0646\u0644 \u0641\u0631\u0648\u0634\u0646\u062F\u06AF\u0627\u0646 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627" });
  }
});
v1Router.put("/admin/integrations/digikala", (req, res) => {
  try {
    const body = req.body || {};
    if (body.baseUrl && typeof body.baseUrl === "string" && body.baseUrl.trim()) {
      const ssrf = validateWebhookUrl(body.baseUrl.trim());
      if (!ssrf.isSafe) {
        return res.status(400).json({ error: ssrf.reason || "\u0622\u062F\u0631\u0633 \u067E\u0627\u06CC\u0647 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      }
    }
    const config = saveDigikalaSellerConfig(body);
    return res.json({ success: true, config });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627" });
  }
});
v1Router.put("/admin/integrations/digikala/mappings", (req, res) => {
  try {
    const items = Array.isArray(req.body?.mappings) ? req.body.mappings : [];
    const saved = saveDigikalaVariantMappings(items);
    return res.json({ success: true, mappings: saved });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u0646\u06AF\u0627\u0634\u062A \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627" });
  }
});
v1Router.get("/integrations/digikala/variants", async (req, res) => {
  try {
    const page = parseInt(String(req.query.page || "1"), 10) || 1;
    const result = await fetchDigikalaVariants(page);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error, details: result.data });
    }
    return res.json({ success: true, data: result.data });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u062A\u0646\u0648\u0639\u200C\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627", details: err?.message });
  }
});
v1Router.post("/integrations/digikala/sync-inventory", async (req, res) => {
  try {
    const productIds = Array.isArray(req.body?.productIds) ? req.body.productIds : void 0;
    const syncRes = await syncDigikalaInventory(productIds);
    if (!syncRes.ok && syncRes.results.length === 0) {
      return res.status(syncRes.status || 400).json({ error: syncRes.error });
    }
    return res.status(syncRes.status || 200).json({
      success: syncRes.ok,
      syncedCount: syncRes.syncedCount,
      failedCount: syncRes.failedCount,
      results: syncRes.results
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u0648 \u0642\u06CC\u0645\u062A \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627", details: err?.message });
  }
});
v1Router.post("/integrations/digikala/sync-orders", async (req, res) => {
  try {
    const page = parseInt(String(req.body?.page || req.query.page || "1"), 10) || 1;
    const result = await fetchDigikalaOrders(page);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error, details: result.data });
    }
    return res.json({ success: true, orders: result.data?.data?.items || result.data?.items || result.data });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627", details: err?.message });
  }
});
v1Router.post("/ask-commerce", async (req, res) => {
  try {
    const { query, persona = "CRO_PRICING", storeContext, networkMode } = req.body;
    if (!query) {
      return res.status(400).json({ error: "Query is required" });
    }
    const prompt = `You are a specialized autonomous commerce analyst operating under role "${persona}" for a high-performance eCommerce business running on "Commerce OS".
The user asked: "${query}"

Here is the current operational state of Commerce OS:
- Role/Persona: ${persona}
- Market: 100% Iran Domestic Market (Toman), Direct Supplier Dropshipping Pipeline (\u062A\u0623\u0645\u06CC\u0646\u062A\u0648\u060C \u0628\u0627\u0632\u0627\u0631 \u062A\u0647\u0631\u0627\u0646\u060C \u0645\u0634\u0647\u062F)
- Today Revenue: ${storeContext?.todayRevenue || "24.8M Toman"}
- Contribution Profit: ${storeContext?.contributionProfit || "6.7M Toman"}
- Orders: ${storeContext?.ordersCount || 42}
- Autopilot Status: ${storeContext?.autopilotStatus || "ACTIVE"}
- Active Rules & Limits: Min Margin 18%, Max Auto Discount 20%, High Value Approval > 5,000,000 Toman.
- Pending Approvals: ${storeContext?.pendingApprovalsCount || 3}
- Current High-Risk Alerts: ${JSON.stringify(storeContext?.alerts || [])}
- Product Winners: ${JSON.stringify(storeContext?.winners || [])}

Core Principles:
1. Adhere strictly to business rules (Min margin 18%, discount ceiling 20%).
2. Back every claim with concrete figures, unit economics, and risk rating.
3. Recommend specific actionable operational steps (e.g. adjust price within rule limits, switch supplier offer, launch event campaign bundle, restock winner item).
4. Answer in fluent, authoritative, professional Persian (\u0641\u0627\u0631\u0633\u06CC \u0631\u0648\u0627\u0646 \u0648 \u0645\u062F\u06CC\u0631\u06CC\u062A\u06CC).
Structure with clear headings, bullet points, and specific numbers.`;
    const { config: aiConfig } = getAiRoutingSnapshot();
    const enabledSet = new Set(aiConfig.enabledProviderIds);
    const taskChain = aiConfig.taskRouting.chat.filter((id) => enabledSet.has(id));
    const orderedCandidates = Array.from(
      /* @__PURE__ */ new Set([...taskChain, ...aiConfig.priorityOrder.filter((id) => enabledSet.has(id))])
    );
    for (const providerId of orderedCandidates) {
      if ((networkMode === "INTRANET" || networkMode === "AIRGAP_OFFLINE") && providerId !== "local_openai") {
        continue;
      }
      const modelName = aiConfig.selectedModels[providerId];
      if (providerId === "gemini") {
        const client = getGenAI();
        if (!client) continue;
        try {
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Network timeout")), 5500));
          const response = await Promise.race([
            client.models.generateContent({
              model: modelName || "gemini-4-hydrogen",
              contents: prompt
            }),
            timeoutPromise
          ]);
          if (response?.text) {
            return res.json({ reply: response.text, source: `gemini:${modelName || "gemini-4-hydrogen"}`, persona });
          }
        } catch (err) {
          console.warn("[MultiAI] Gemini failed, trying next provider:", err?.message);
        }
      } else if (providerId === "openai" && process.env.OPENAI_API_KEY) {
        try {
          const apiRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
            },
            body: JSON.stringify({
              model: modelName || "gpt-4o-mini",
              messages: [{ role: "user", content: prompt }]
            }),
            signal: AbortSignal.timeout(6e3)
          });
          const data = await apiRes.json().catch(() => ({}));
          const text = data?.choices?.[0]?.message?.content;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `openai:${modelName || "gpt-4o-mini"}`, persona });
          }
        } catch (err) {
          console.warn("[MultiAI] OpenAI failed, trying next provider:", err?.message);
        }
      } else if (providerId === "openrouter" && process.env.OPENROUTER_API_KEY) {
        try {
          const apiRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`
            },
            body: JSON.stringify({
              model: modelName || "google/gemini-2.5-flash",
              messages: [{ role: "user", content: prompt }]
            }),
            signal: AbortSignal.timeout(6e3)
          });
          const data = await apiRes.json().catch(() => ({}));
          const text = data?.choices?.[0]?.message?.content;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `openrouter:${modelName || "google/gemini-2.5-flash"}`, persona });
          }
        } catch (err) {
          console.warn("[MultiAI] OpenRouter failed, trying next provider:", err?.message);
        }
      } else if (providerId === "anthropic" && process.env.ANTHROPIC_API_KEY) {
        try {
          const apiRes = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": process.env.ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01"
            },
            body: JSON.stringify({
              model: modelName || "claude-3-7-sonnet-latest",
              max_tokens: 1024,
              messages: [{ role: "user", content: prompt }]
            }),
            signal: AbortSignal.timeout(6e3)
          });
          const data = await apiRes.json().catch(() => ({}));
          const text = data?.content?.[0]?.text;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `anthropic:${modelName || "claude-3-7-sonnet-latest"}`, persona });
          }
        } catch (err) {
          console.warn("[MultiAI] Anthropic failed, trying next provider:", err?.message);
        }
      } else if (providerId === "local_openai" && process.env.LOCAL_AI_BASE_URL) {
        try {
          const base = new URL(process.env.LOCAL_AI_BASE_URL).toString().replace(/\/+$/, "");
          const apiRes = await fetch(`${base}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: modelName || "qwen2.5:14b",
              messages: [{ role: "user", content: prompt }]
            }),
            signal: AbortSignal.timeout(8e3)
          });
          const data = await apiRes.json().catch(() => ({}));
          const text = data?.choices?.[0]?.message?.content;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `local_ai:${modelName || "qwen2.5:14b"}`, persona });
          }
        } catch (err) {
          console.warn("[MultiAI] Local AI failed, trying next provider:", err?.message);
        }
      }
    }
    let simulatedReply = "";
    const lowerQ = query.toLowerCase();
    if (query.includes("\u0627\u0631\u0632") || query.includes("\u062F\u0644\u0627\u0631") || lowerQ.includes("fx") || lowerQ.includes("dollar")) {
      simulatedReply = `\u{1F4B5} **\u06AF\u0632\u0627\u0631\u0634 \u0627\u0633\u062A\u0631\u0633\u200C\u062A\u0633\u062A \u062C\u0647\u0634 \u06F2\u06F0\u066A \u0646\u0631\u062E \u0627\u0631\u0632 \u0648 \u0647\u0632\u06CC\u0646\u0647 \u062E\u0631\u06CC\u062F \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF**:
\u2022 **\u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u062F\u0631 \u0645\u0639\u0631\u0636 \u0631\u06CC\u0633\u06A9 \u0642\u0631\u0645\u0632 (\u0632\u06CC\u0631 \u06F1\u06F8\u066A \u0645\u0627\u0631\u062C\u06CC\u0646)**: \u06F3 \u0645\u062D\u0635\u0648\u0644 \u067E\u0631\u0641\u0631\u0648\u0634 \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644 \u062F\u0631 \u0635\u0648\u0631\u062A \u0627\u0641\u0632\u0627\u06CC\u0634 \u06F2\u06F0\u066A \u0642\u06CC\u0645\u062A \u062E\u0631\u06CC\u062F \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647\u060C \u0645\u0627\u0631\u062C\u06CC\u0646 \u0641\u0639\u0644\u06CC\u200C\u0634\u0627\u0646 \u0627\u0632 \u06F2\u06F5\u066A \u0628\u0647 \u06F1\u06F2.\u06F4\u066A \u0633\u0642\u0648\u0637 \u062E\u0648\u0627\u0647\u062F \u06A9\u0631\u062F \u06A9\u0647 \u0646\u0642\u0636 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0642\u0627\u0646\u0648\u0646 \u062D\u062F\u0627\u0642\u0644 \u0645\u0627\u0631\u062C\u06CC\u0646 \u0627\u0633\u062A.
\u2022 **\u062A\u062D\u0644\u06CC\u0644 \u062A\u0627\u0628\u200C\u0622\u0648\u0631\u06CC**: \u062F\u0631 \u0635\u0648\u0631\u062A\u06CC \u06A9\u0647 \u0642\u06CC\u0645\u062A \u0641\u0631\u0648\u0634 \u0631\u0627 \u062A\u0646\u0647\u0627 \u06F9.\u06F5\u066A \u0627\u0641\u0632\u0627\u06CC\u0634 \u062F\u0647\u06CC\u0645 \u0648 \u0647\u0632\u06CC\u0646\u0647 \u0627\u0631\u0633\u0627\u0644 \u0631\u0627 \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0628\u0627\u0646\u062F\u0644\u06CC\u0646\u06AF \u0633\u0631\u0634\u06A9\u0646 \u06A9\u0646\u06CC\u0645\u060C \u0645\u0627\u0631\u062C\u06CC\u0646 \u0631\u0648\u06CC \u06F1\u06F9.\u06F2\u066A \u062A\u062B\u0628\u06CC\u062A \u0634\u062F\u0647 \u0648 \u062A\u0642\u0627\u0636\u0627 \u06A9\u0645\u062A\u0631 \u0627\u0632 \u06F6\u066A \u06A9\u0627\u0647\u0634 \u0645\u06CC\u200C\u06CC\u0627\u0628\u062F.
\u2022 **\u0627\u0642\u062F\u0627\u0645 \u0627\u062C\u0631\u0627\u06CC\u06CC \u067E\u06CC\u0634\u0646\u0647\u0627\u062F\u06CC**: \u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u0628\u0627\u0632\u0642\u06CC\u0645\u062A\u200C\u06AF\u0630\u0627\u0631\u06CC \u062A\u062F\u0631\u06CC\u062C\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u062F\u0631 \u062F\u0648 \u067E\u0644\u0647 \u0648 \u062A\u063A\u06CC\u06CC\u0631 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0641\u0639\u0627\u0644 \u0628\u0631\u0627\u06CC \u0647\u062F\u0641\u0648\u0646 \u0628\u0647 \u0627\u0646\u0628\u0627\u0631 \u0645\u0634\u0647\u062F \u0628\u0627 \u0646\u0631\u062E \u062E\u0631\u06CC\u062F \u067E\u0627\u06CC\u06CC\u0646\u200C\u062A\u0631.`;
    } else if (query.includes("\u0631\u0647\u0627") || query.includes("\u0633\u0628\u062F") || query.includes("\u06F5 \u0645\u06CC\u0644\u06CC\u0648\u0646") || query.includes("5")) {
      simulatedReply = `\u{1F6D2} **\u06A9\u0627\u0644\u0628\u062F\u0634\u06A9\u0627\u0641\u06CC \u062A\u0648\u0642\u0641 \u0633\u0628\u062F\u0647\u0627\u06CC \u0628\u0627 \u0627\u0631\u0632\u0634 \u0628\u0627\u0644\u0627\u06CC \u06F5 \u0645\u06CC\u0644\u06CC\u0648\u0646 \u062A\u0648\u0645\u0627\u0646**:
\u2022 **\u06CC\u0627\u0641\u062A\u0647 \u062A\u062D\u0644\u06CC\u0644\u06CC**: \u06F4\u06F4\u066A \u0627\u0632 \u0633\u0628\u062F\u0647\u0627\u06CC \u0628\u0627\u0644\u0627\u06CC \u06F5M \u062F\u0631 \u0645\u0631\u062D\u0644\u0647 \u0627\u0646\u062A\u062E\u0627\u0628 \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u06CC\u0627 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 \u0622\u062F\u0631\u0633 \u0645\u062A\u0648\u0642\u0641 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F.
\u2022 **\u0631\u0627\u0647\u06A9\u0627\u0631 CRO**: \u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u0646\u0634\u0627\u0646 \xAB\u0636\u0645\u0627\u0646\u062A \u0627\u0633\u062A\u0631\u062F\u0627\u062F \u06F1\u06F0\u06F0\u066A \u0648\u062C\u0647 \u0634\u0627\u067E\u0631\u06A9\xBB \u0648 \u0627\u0641\u0632\u0648\u062F\u0646 \u0627\u0645\u06A9\u0627\u0646 \u067E\u06CC\u0634\u200C\u067E\u0631\u062F\u0627\u062E\u062A \u06F3\u06F0\u066A + \u062A\u0633\u0648\u06CC\u0647 \u062F\u0631\u0628 \u0645\u0646\u0632\u0644 \u0628\u0631\u0627\u06CC \u0645\u0634\u062A\u0631\u06CC\u0627\u0646 \u0627\u062D\u0631\u0627\u0632\u0634\u062F\u0647 \u062F\u0631 \u062A\u0647\u0631\u0627\u0646.
\u2022 **\u0627\u062B\u0631 \u0645\u0627\u0644\u06CC**: \u0628\u0627\u0632\u06AF\u0631\u062F\u0627\u0646\u062F\u0646 \u062D\u062F\u0627\u0642\u0644 \u06F3 \u0633\u0628\u062F \u062F\u0631 \u0631\u0648\u0632\u060C \u0645\u0639\u0627\u062F\u0644 \u0633\u0648\u062F \u062E\u0627\u0644\u0635 \u0633\u0647\u0645\u200C\u0622\u0648\u0631 \u0631\u0648\u0632\u0627\u0646\u0647 \u06F4.\u06F8 \u0645\u06CC\u0644\u06CC\u0648\u0646 \u062A\u0648\u0645\u0627\u0646.`;
    } else {
      simulatedReply = `\u{1F9E0} **\u062A\u062D\u0644\u06CC\u0644 \u0647\u0648\u0634\u0645\u0646\u062F \u0628\u0631 \u0645\u0628\u0646\u0627\u06CC \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0639\u0645\u0644\u06CC\u0627\u062A\u06CC Commerce OS**:
\u2022 **\u0634\u0627\u062E\u0635 \u0633\u0648\u062F \u0648\u0627\u0642\u0639\u06CC (Contribution Profit)**: \u062D\u0627\u0634\u06CC\u0647 \u0633\u0648\u062F \u062E\u0627\u0644\u0635 \u0627\u0645\u0631\u0648\u0632 \u062F\u0631 \u0645\u062D\u062F\u0648\u062F\u0647 \u0645\u0637\u0644\u0648\u0628 \u06F2\u06F7\u066A \u0642\u0631\u0627\u0631 \u062F\u0627\u0631\u062F.
\u2022 **\u0627\u0642\u062F\u0627\u0645\u0627\u062A \u0645\u0639\u0648\u0642 \u062F\u0631 \u0635\u0641 \u062A\u0623\u06CC\u06CC\u062F**: \u06F3 \u0645\u0648\u0631\u062F \u0646\u06CC\u0627\u0632 \u0628\u0647 \u062A\u0623\u06CC\u06CC\u062F \u0641\u0648\u0631\u06CC \u062F\u0627\u0631\u0646\u062F.
\u2022 **\u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u0633\u06CC\u0633\u062A\u0645**: \u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u0627\u062A\u0648\u067E\u0627\u06CC\u0644\u0648\u062A \u0628\u0631\u0627\u06CC \u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0627\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u06AF\u0627\u0646 \u0633\u0637\u062D A.`;
    }
    return res.json({
      reply: simulatedReply,
      source: "rule-brain-engine",
      persona
    });
  } catch (err) {
    console.error("Ask Commerce error:", err);
    return res.status(500).json({ error: "Failed to process query", details: err?.message });
  }
});
v1Router.post("/content/generate", async (req, res) => {
  try {
    const {
      targetType = "PRODUCT",
      productTitle = "\u0645\u062D\u0635\u0648\u0644 \u0646\u0645\u0648\u0646\u0647",
      category = "\u0639\u0645\u0648\u0645\u06CC",
      brand = "",
      features = [],
      price = 0,
      delegation = {
        seoTitle: true,
        review: true,
        prosCons: true,
        specs: true,
        metaDescription: true,
        retargetingSms: true,
        socialPost: true
      },
      customPrompt = "",
      customVoice = "\u062D\u0631\u0641\u0647\u200C\u0627\u06CC\u060C \u062A\u0631\u063A\u06CC\u0628\u200C\u06A9\u0646\u0646\u062F\u0647 \u0648 \u0645\u062A\u0645\u0631\u06A9\u0632 \u0628\u0631 \u0627\u0631\u0632\u0634 \u062E\u0631\u06CC\u062F"
    } = req.body;
    const client = getGenAI();
    if (client) {
      const prompt = `\u0634\u0645\u0627 \u0628\u0647 \u0639\u0646\u0648\u0627\u0646 \u0645\u062F\u06CC\u0631 \u0627\u0631\u0634\u062F \u062A\u0648\u0644\u06CC\u062F \u0645\u062D\u062A\u0648\u0627 \u0648 \u0628\u0647\u06CC\u0646\u0647\u200C\u0633\u0627\u0632\u06CC \u0646\u0631\u062E \u062A\u0628\u062F\u06CC\u0644 (CRO) \u0648 \u0633\u0626\u0648\u06CC \u06CC\u06A9 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0627\u06CC\u0646\u062A\u0631\u0646\u062A\u06CC \u062A\u0631\u0627\u0632 \u0627\u0648\u0644 \u0627\u06CC\u0631\u0627\u0646\u06CC \u0647\u0633\u062A\u06CC\u062F.
\u0646\u0648\u0639 \u0622\u06CC\u062A\u0645: ${targetType}
\u0639\u0646\u0648\u0627\u0646 \u06CC\u0627 \u0645\u062D\u0635\u0648\u0644: ${productTitle}
\u062F\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC: ${category}
\u0628\u0631\u0646\u062F: ${brand}
\u0642\u06CC\u0645\u062A: ${price ? price.toLocaleString() + " \u062A\u0648\u0645\u0627\u0646" : "\u0646\u0627\u0645\u0634\u062E\u0635"}
\u0648\u06CC\u0698\u06AF\u06CC\u200C\u0647\u0627\u06CC \u06A9\u0644\u06CC\u062F\u06CC \u0648\u0631\u0648\u062F\u06CC: ${features.join(" - ")}
\u0644\u062D\u0646 \u0648 \u0632\u0627\u0648\u06CC\u0647 \u0628\u0631\u0646\u062F: ${customVoice}
\u062F\u0633\u062A\u0648\u0631 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u06A9\u0627\u0631\u0628\u0631: ${customPrompt || "\u0646\u062F\u0627\u0631\u062F"}

\u067E\u0627\u0633\u062E \u0631\u0627 \u062F\u0642\u06CC\u0642\u0627 \u062F\u0631 \u0641\u0631\u0645\u062A JSON \u0645\u0639\u062A\u0628\u0631 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u06CC\u062F:
{
  "seoTitle": "...",
  "shortPitch": "...",
  "expertReview": "...",
  "pros": ["...", "..."],
  "cons": ["...", "..."],
  "metaDescription": "...",
  "retargetingSms": "...",
  "socialCaption": "...",
  "tags": ["...", "..."]
}`;
      const response = await client.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });
      let parsed = {};
      try {
        parsed = JSON.parse(response.text || "{}");
      } catch {
        parsed = { expertReview: response.text };
      }
      return res.json({
        success: true,
        data: parsed,
        delegation,
        source: "gemini-4-hydrogen"
      });
    }
    const fallbackData = {
      seoTitle: `\u0628\u0631\u0631\u0633\u06CC\u060C \u0645\u0634\u062E\u0635\u0627\u062A \u0641\u0646\u06CC \u0648 \u0642\u06CC\u0645\u062A \u062E\u0631\u06CC\u062F ${productTitle} | \u0636\u0645\u0627\u0646\u062A \u0627\u0635\u0627\u0644\u062A \u0648 \u0627\u0631\u0633\u0627\u0644 \u0627\u06A9\u0633\u067E\u0631\u0633`,
      shortPitch: `${productTitle} \u0628\u0627 \u06A9\u06CC\u0641\u06CC\u062A \u0633\u0627\u062E\u062A \u0645\u0647\u0646\u062F\u0633\u06CC\u060C \u0639\u0645\u0644\u06A9\u0631\u062F \u06A9\u0645\u200C\u0646\u0638\u06CC\u0631 \u0648 \u0642\u06CC\u0645\u062A \u0631\u0642\u0627\u0628\u062A\u06CC\u060C \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0628\u06CC\u200C\u0631\u0642\u06CC\u0628 \u062F\u0631 \u062F\u0633\u062A\u0647 ${category} \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F\u0627\u0631\u0627\u0646 \u062D\u0631\u0641\u0647\u200C\u0627\u06CC \u0627\u0633\u062A.`,
      expertReview: `\u062F\u0631 \u0628\u0631\u0631\u0633\u06CC \u062A\u062E\u0635\u0635\u06CC \u0627\u06CC\u0646 \u0645\u062D\u0635\u0648\u0644\u060C \u0637\u0631\u0627\u062D\u06CC \u0627\u0631\u06AF\u0648\u0646\u0648\u0645\u06CC\u06A9\u060C \u067E\u0627\u06CC\u062F\u0627\u0631\u06CC \u0639\u0645\u0644\u06A9\u0631\u062F \u062F\u0631 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0637\u0648\u0644\u0627\u0646\u06CC\u200C\u0645\u062F\u062A \u0648 \u0628\u0647\u0631\u0647\u200C\u06AF\u06CC\u0631\u06CC \u0627\u0632 \u0645\u062A\u0631\u06CC\u0627\u0644 \u0628\u0627\u06A9\u06CC\u0641\u06CC\u062A \u0628\u0647 \u0639\u0646\u0648\u0627\u0646 \u0646\u0642\u0627\u0637 \u0628\u0631\u062C\u0633\u062A\u0647 \u062E\u0648\u062F\u0646\u0645\u0627\u06CC\u06CC \u0645\u06CC\u200C\u06A9\u0646\u0646\u062F.`,
      pros: [
        "\u0628\u0627\u0632\u062F\u0647\u06CC \u0648 \u0631\u0627\u0646\u062F\u0645\u0627\u0646 \u0628\u0627\u0644\u0627 \u0645\u0646\u0637\u0628\u0642 \u0628\u0631 \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F\u0647\u0627\u06CC \u062C\u0647\u0627\u0646\u06CC",
        "\u0637\u0631\u0627\u062D\u06CC \u0627\u0631\u06AF\u0648\u0646\u0648\u0645\u06CC\u06A9 \u0648 \u0633\u0628\u06A9 \u0628\u0647 \u0647\u0645\u0631\u0627\u0647 \u062F\u0648\u0627\u0645 \u0637\u0648\u0644\u0627\u0646\u06CC",
        "\u0628\u0647\u062A\u0631\u06CC\u0646 \u0627\u0631\u0632\u0634 \u062E\u0631\u06CC\u062F \u062F\u0631 \u0628\u0631\u0627\u0628\u0631 \u0631\u0642\u0628\u0627\u06CC \u0647\u0645\u200C\u0631\u062F\u0647"
      ],
      cons: [
        "\u0639\u062F\u0645 \u0648\u062C\u0648\u062F \u0634\u0627\u0631\u0698\u0631 \u0633\u0631\u06CC\u0639 \u062F\u0631\u0648\u0646 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u067E\u06CC\u0634\u200C\u0641\u0631\u0636"
      ],
      metaDescription: `\u062E\u0631\u06CC\u062F \u0627\u06CC\u0646\u062A\u0631\u0646\u062A\u06CC ${productTitle} \u0628\u0627 \u0628\u0647\u062A\u0631\u06CC\u0646 \u0642\u06CC\u0645\u062A \u0628\u0627\u0632\u0627\u0631\u060C \u062A\u062D\u0648\u06CC\u0644 \u0641\u0648\u0631\u06CC \u0648 \u0636\u0645\u0627\u0646\u062A \u06F7 \u0631\u0648\u0632\u0647 \u0628\u0627\u0632\u06AF\u0634\u062A \u0648\u062C\u0647 \u062F\u0631 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0622\u0646\u0644\u0627\u06CC\u0646.`,
      retargetingSms: `\u062A\u062E\u0641\u06CC\u0641 \u0648\u06CC\u0698\u0647 \u0633\u0641\u0627\u0631\u0634 ${productTitle}! \u0641\u0642\u0637 \u062A\u0627 \u067E\u0627\u06CC\u0627\u0646 \u0627\u0645\u0634\u0628 \u0628\u0627 \u0627\u0631\u0633\u0627\u0644 \u0627\u06A9\u0633\u067E\u0631\u0633 \u0631\u0627\u06CC\u06AF\u0627\u0646 \u0647\u062F\u06CC\u0647 \u0628\u06AF\u06CC\u0631\u06CC\u062F.`,
      socialCaption: `\u{1F525} \u062C\u062F\u06CC\u062F\u062A\u0631\u06CC\u0646 \u0627\u0646\u062A\u062E\u0627\u0628 \u062D\u0631\u0641\u0647\u200C\u0627\u06CC\u200C\u0647\u0627 \u0631\u0633\u06CC\u062F!

${productTitle} \u062F\u0631 \u062F\u0633\u062A\u0647 ${category} \u0645\u0648\u062C\u0648\u062F \u0634\u062F.`,
      tags: [category, brand || "\u0627\u0635\u0644\u06CC", "\u06AF\u0627\u0631\u0627\u0646\u062A\u06CC_\u0645\u0639\u062A\u0628\u0631"]
    };
    return res.json({
      success: true,
      data: fallbackData,
      delegation,
      source: "rule-brain-engine"
    });
  } catch (err) {
    console.error("Content generation error:", err);
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0648\u0644\u06CC\u062F \u0647\u0648\u0634\u0645\u0646\u062F \u0645\u062D\u062A\u0648\u0627", details: err?.message });
  }
});
v1Router.post("/social/publish-preview", async (req, res) => {
  try {
    const { channel, format, product, customOffer } = req.body;
    const baseUrl = getSiteUrl(req);
    const slug = resolveCanonicalSlug(product);
    const targetUrl = `${baseUrl}/product/${slug || "mini-shaker-blender"}`;
    const imageUrl = toAbsoluteMediaUrl(product?.image, baseUrl);
    const title = product?.title || "\u06A9\u0627\u0644\u0627\u06CC \u0648\u06CC\u0698\u0647";
    const sellPrice = product?.retailPrice || product?.sellPrice || 0;
    const price = sellPrice ? Number(sellPrice).toLocaleString("fa-IR") + " \u062A\u0648\u0645\u0627\u0646" : "\u062A\u0645\u0627\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u062F";
    const formattedContent = {
      channel,
      format,
      timestamp: (/* @__PURE__ */ new Date()).toLocaleTimeString("fa-IR"),
      status: "READY_TO_PUBLISH",
      payload: {
        title,
        price,
        targetUrl,
        imageUrl,
        cta: "\u062E\u0631\u06CC\u062F \u0622\u0646\u0644\u0627\u06CC\u0646 \u0627\u0632 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647",
        formattedText: ""
      }
    };
    if (channel === "INSTAGRAM") {
      formattedContent.payload.formattedText = `\u{1F31F} \u0645\u0639\u0631\u0641\u06CC \u0645\u062D\u0635\u0648\u0644: ${title}

\u{1F4B5} \u0642\u06CC\u0645\u062A \u0627\u0645\u0631\u0648\u0632: ${price}
${customOffer || "\u{1F381} \u06AF\u0627\u0631\u0627\u0646\u062A\u06CC \u0627\u0635\u0627\u0644\u062A \u0648 \u0645\u0647\u0644\u062A \u062A\u0633\u062A \u06A9\u0627\u0644\u0627"}

\u{1F6D2} \u062E\u0631\u06CC\u062F \u0627\u0632 \u0644\u06CC\u0646\u06A9 \u0628\u06CC\u0648:
${targetUrl}`;
      formattedContent.aspectRatio = "1:1";
    } else if (channel === "TELEGRAM" || channel === "BALE" || channel === "EITAA") {
      formattedContent.payload.formattedText = `\u{1F525} <b>${title}</b>

\u{1F539} \u0642\u06CC\u0645\u062A \u0648\u06CC\u0698\u0647: <b>${price}</b>
\u{1F539} \u0648\u0636\u0639\u06CC\u062A: \u0645\u0648\u062C\u0648\u062F \u062F\u0631 \u0627\u0646\u0628\u0627\u0631

\u{1F6CD} ${targetUrl}`;
      formattedContent.buttons = [
        [{ text: "\u{1F6CD} \u0645\u0634\u0627\u0647\u062F\u0647 \u0648 \u062E\u0631\u06CC\u062F \u0622\u0646\u0644\u0627\u06CC\u0646", url: targetUrl }]
      ];
    } else {
      formattedContent.payload.formattedText = `\u{1F680} \u0645\u0648\u062C\u0648\u062F \u0634\u062F: ${title} \u0628\u0627 \u0642\u06CC\u0645\u062A ${price}.
\u062E\u0631\u06CC\u062F \u0645\u0633\u062A\u0642\u06CC\u0645: ${targetUrl}`;
    }
    return res.json({ success: true, preview: formattedContent });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0633\u0627\u062E\u062A \u067E\u06CC\u0634\u200C\u0646\u0645\u0627\u06CC\u0634 \u0634\u0628\u06A9\u0647 \u0627\u062C\u062A\u0645\u0627\u0639\u06CC" });
  }
});
function normalizeSupportPhone(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  let normalized = String(raw).replace(/[۰-۹]/g, (d) => String("\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9".indexOf(d))).replace(/[٠-٩]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d))).replace(/[\s\-().]/g, "");
  if (normalized.startsWith("0098")) {
    normalized = "0" + normalized.slice(4);
  } else if (normalized.startsWith("+98")) {
    normalized = "0" + normalized.slice(3);
  } else if (normalized.startsWith("98") && normalized.length === 12) {
    normalized = "0" + normalized.slice(2);
  } else if (/^9\d{9}$/.test(normalized)) {
    normalized = "0" + normalized;
  }
  return /^09\d{9}$/.test(normalized) ? normalized : null;
}
v1Router.get("/settings/store-features", (_req, res) => {
  try {
    const features = CommerceDB.getStoreFeatureSettings();
    const smsStatus = getSmsGatewayPublicStatus();
    const paymentStatus = getPaymentGatewayPublicStatus();
    return res.json({
      success: true,
      settings: {
        ...features,
        smsConfigured: smsStatus.configured,
        smsProvider: smsStatus.provider,
        paymentConfigured: paymentStatus.configured,
        paymentProvider: paymentStatus.provider
      }
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062E\u0648\u0627\u0646\u062F\u0646 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0641\u0631\u0648\u0634\u06AF\u0627\u0647" });
  }
});
v1Router.put("/admin/settings/store-features", (req, res) => {
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u0628\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0645\u062F\u06CC\u0631\u06CC\u062A" });
  }
  try {
    const body = req.body || {};
    const saved = CommerceDB.saveStoreFeatureSettings({
      enableNationalId: typeof body.enableNationalId === "boolean" ? body.enableNationalId : void 0,
      requireNationalId: typeof body.requireNationalId === "boolean" ? body.requireNationalId : void 0,
      enableEmail: typeof body.enableEmail === "boolean" ? body.enableEmail : void 0,
      enablePostalCode: typeof body.enablePostalCode === "boolean" ? body.enablePostalCode : void 0,
      requirePostalCode: typeof body.requirePostalCode === "boolean" ? body.requirePostalCode : void 0
    });
    const smsStatus = getSmsGatewayPublicStatus();
    const paymentStatus = getPaymentGatewayPublicStatus();
    return res.json({
      success: true,
      settings: {
        ...saved,
        smsConfigured: smsStatus.configured,
        smsProvider: smsStatus.provider,
        paymentConfigured: paymentStatus.configured,
        paymentProvider: paymentStatus.provider
      }
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0641\u06CC\u0644\u062F\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u06CC" });
  }
});
v1Router.get("/admin/integrations/payment", (req, res) => {
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  try {
    return res.json({ success: true, config: getPaymentGatewayPublicStatus() });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A" });
  }
});
v1Router.put("/admin/integrations/payment", (req, res) => {
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  try {
    const body = req.body || {};
    const existing = CommerceDB.getIntegration("payment_gateway")?.config || {};
    const providerRaw = String(body.provider || existing.provider || "zarinpal").trim().toLowerCase();
    const provider = ["zarinpal", "zibal", "idpay", "sandbox"].includes(providerRaw) ? providerRaw : "zarinpal";
    const incomingMerchant = typeof body.merchantId === "string" ? body.merchantId.trim() : "";
    const keepExistingMerchant = !incomingMerchant || incomingMerchant.includes("\u2022\u2022\u2022\u2022") || incomingMerchant === "******";
    const nextMerchantId = keepExistingMerchant ? String(existing.merchantId || "") : incomingMerchant;
    const callbackUrl = typeof body.callbackUrl === "string" ? body.callbackUrl.trim() : String(existing.callbackUrl || "");
    if (callbackUrl) {
      const ssrf = validateWebhookUrl(callbackUrl);
      if (!ssrf.isSafe) {
        return res.status(400).json({
          error: ssrf.reason || "\u0622\u062F\u0631\u0633 \u0628\u0627\u0632\u06AF\u0634\u062A \u062F\u0631\u06AF\u0627\u0647 (Callback URL) \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u06CC\u0627 \u0646\u0627\u0627\u0645\u0646 \u0627\u0633\u062A."
        });
      }
    }
    const updated = {
      provider,
      merchantId: nextMerchantId,
      sandbox: typeof body.sandbox === "boolean" ? body.sandbox : Boolean(existing.sandbox ?? true),
      callbackUrl,
      enabled: typeof body.enabled === "boolean" ? body.enabled : Boolean(existing.enabled ?? true)
    };
    CommerceDB.saveIntegration("payment_gateway", updated);
    return res.json({
      success: true,
      config: getPaymentGatewayPublicStatus(),
      message: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u0628\u0647\u200C\u0635\u0648\u0631\u062A \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC\u200C\u0634\u062F\u0647 \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F."
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A" });
  }
});
v1Router.get("/admin/integrations/sms", (req, res) => {
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  try {
    return res.json({ success: true, config: getSmsGatewayPublicStatus() });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u067E\u06CC\u0627\u0645\u06A9" });
  }
});
v1Router.put("/admin/integrations/sms", (req, res) => {
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  try {
    const body = req.body || {};
    const existing = CommerceDB.getIntegration("sms_gateway")?.config || {};
    const providerRaw = String(body.provider || existing.provider || "smsir").trim().toLowerCase();
    const provider = ["smsir", "kavenegar", "melipayamak", "ippanel", "custom"].includes(providerRaw) ? providerRaw : "smsir";
    const incomingKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const keepExistingKey = !incomingKey || incomingKey.includes("\u2022\u2022\u2022\u2022") || incomingKey === "******";
    const nextApiKey = keepExistingKey ? String(existing.apiKey || "") : incomingKey;
    const customUrl = typeof body.customUrl === "string" ? body.customUrl.trim() : String(existing.customUrl || "");
    if (provider === "custom" && customUrl) {
      const ssrf = validateWebhookUrl(customUrl);
      if (!ssrf.isSafe) {
        return res.status(400).json({ error: ssrf.reason || "\u0622\u062F\u0631\u0633 \u0633\u0631\u0648\u06CC\u0633 \u067E\u06CC\u0627\u0645\u06A9 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      }
    }
    const updated = {
      provider,
      apiKey: nextApiKey,
      templateId: typeof body.templateId === "string" ? body.templateId.trim() : String(existing.templateId || ""),
      lineNumber: typeof body.lineNumber === "string" ? body.lineNumber.trim() : String(existing.lineNumber || ""),
      paramName: typeof body.paramName === "string" && body.paramName.trim() ? body.paramName.trim() : String(existing.paramName || "Code"),
      customUrl,
      enabled: typeof body.enabled === "boolean" ? body.enabled : Boolean(existing.enabled ?? true)
    };
    CommerceDB.saveIntegration("sms_gateway", updated);
    return res.json({
      success: true,
      config: getSmsGatewayPublicStatus(),
      message: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u06AF\u0627\u0647 \u067E\u06CC\u0627\u0645\u06A9 \u0628\u0647\u200C\u0635\u0648\u0631\u062A \u0631\u0645\u0632\u0646\u06AF\u0627\u0631\u06CC\u200C\u0634\u062F\u0647 \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F."
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u067E\u06CC\u0627\u0645\u06A9" });
  }
});
v1Router.post("/admin/integrations/sms/test", async (req, res) => {
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const phone = normalizeSupportPhone(req.body?.phone);
  if (!phone) {
    return res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u06F1\u06F1 \u0631\u0642\u0645\u06CC (\u0645\u0627\u0646\u0646\u062F 09123456789) \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
  }
  const testCode = String(import_crypto.default.randomInt(1e5, 999999));
  const result = await sendVerificationSms(phone, testCode);
  if (!result.ok) {
    return res.status(result.code === "SMS_PROVIDER_NOT_CONFIGURED" ? 503 : 502).json({
      success: false,
      error: result.error,
      code: result.code
    });
  }
  return res.json({
    success: true,
    provider: result.provider,
    messageId: result.messageId,
    message: `\u067E\u06CC\u0627\u0645\u06A9 \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u0627\u0632 \u0637\u0631\u06CC\u0642 ${result.provider} \u0627\u0631\u0633\u0627\u0644 \u0634\u062F.`
  });
});
v1Router.post("/customer/account/identify", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 (\u0645\u0627\u0646\u0646\u062F 09123456789) \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const result = CommerceDB.identifyOrCreateCustomerAccount(phone);
    const isAuthorized = isVerifiedCustomerAuthorized(req, phone) || isAdminRequest(req);
    if (!isAuthorized) {
      return res.json({
        success: true,
        isNew: result.isNew,
        requiresOtpReauth: Boolean(result.account.isVerified),
        account: {
          username: result.account.username,
          phone: result.account.phone,
          preferredName: result.account.preferredName || "",
          accountType: result.account.accountType,
          isVerified: Boolean(result.account.isVerified),
          requiresOtpReauth: Boolean(result.account.isVerified)
        }
      });
    }
    return res.json({
      success: true,
      isNew: result.isNew,
      account: result.account
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0627\u06CC\u062C\u0627\u062F \u06CC\u0627 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC" });
  }
});
v1Router.patch("/customer/account", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return res.status(401).json({
        error: "\u0628\u0631\u0627\u06CC \u0648\u06CC\u0631\u0627\u06CC\u0634 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0627\u06CC\u0646 \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647\u060C \u0644\u0637\u0641\u0627\u064B \u0627\u0628\u062A\u062F\u0627 \u06A9\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0631\u0627 \u062A\u0627\u06CC\u06CC\u062F \u06A9\u0646\u06CC\u062F.",
        code: "CUSTOMER_AUTH_REQUIRED"
      });
    }
    const body = req.body || {};
    const features = CommerceDB.getStoreFeatureSettings();
    let rawPreferred = typeof body.preferredName === "string" ? body.preferredName.trim() : void 0;
    if (typeof rawPreferred === "string" && rawPreferred.length > 0) {
      const prefCheck = validateSafePreferredName(rawPreferred);
      if (!prefCheck.ok) {
        return res.status(400).json({
          error: prefCheck.reason || "\u0646\u0627\u0645 \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0645\u0639\u062A\u0628\u0631 \u06CC\u0627 \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u0646\u06CC\u0633\u062A."
        });
      }
      rawPreferred = prefCheck.cleaned;
    }
    const rawFull = typeof body.fullName === "string" ? body.fullName.trim() : void 0;
    if (typeof rawFull === "string" && rawFull.length > 0 && containsProfanityOrAbuse(rawFull)) {
      return res.status(400).json({
        error: "\u0646\u0627\u0645 \u0648 \u0646\u0627\u0645 \u062E\u0627\u0646\u0648\u0627\u062F\u06AF\u06CC \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u062D\u0627\u0648\u06CC \u0639\u0628\u0627\u0631\u0627\u062A \u0646\u0627\u0645\u0646\u0627\u0633\u0628 \u06CC\u0627 \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u0627\u0633\u062A."
      });
    }
    let cleanEmail = void 0;
    if (typeof body.email === "string") {
      const trimmedEmail = body.email.trim();
      if (trimmedEmail.length > 0 && !isValidEmail(trimmedEmail)) {
        return res.status(400).json({ error: "\u0641\u0631\u0645\u062A \u0622\u062F\u0631\u0633 \u0627\u06CC\u0645\u06CC\u0644 \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
      }
      cleanEmail = trimmedEmail.toLowerCase();
    }
    let cleanNationalId = void 0;
    if (typeof body.nationalId === "string") {
      const trimmedNid = normalizeDigits(body.nationalId).replace(/[\s\-]/g, "");
      if (trimmedNid.length > 0 && !isValidIranianNationalId(trimmedNid)) {
        return res.status(400).json({ error: "\u06A9\u062F \u0645\u0644\u06CC \u0628\u0627\u06CC\u062F \u06F1\u06F0 \u0631\u0642\u0645 \u0648 \u0645\u0637\u0627\u0628\u0642 \u0627\u0644\u06AF\u0648\u0631\u06CC\u062A\u0645 \u0635\u062D\u062A\u200C\u0633\u0646\u062C\u06CC \u0631\u0633\u0645\u06CC \u0628\u0627\u0634\u062F." });
      }
      if (features.enableNationalId && features.requireNationalId && !trimmedNid) {
        return res.status(400).json({ error: "\u062A\u06A9\u0645\u06CC\u0644 \u0641\u06CC\u0644\u062F \u06A9\u062F \u0645\u0644\u06CC \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
      }
      cleanNationalId = trimmedNid;
    }
    let cleanAddresses = void 0;
    if (Array.isArray(body.addresses)) {
      cleanAddresses = [];
      for (const addr of body.addresses.slice(0, 15)) {
        if (!addr || typeof addr !== "object") continue;
        const postalDigits = normalizeDigits(addr.postalCode || "").replace(/[\s\-]/g, "");
        if (features.requirePostalCode && !isValidIranianPostalCode(postalDigits)) {
          return res.status(400).json({
            error: `\u06A9\u062F \u067E\u0633\u062A\u06CC \u0622\u062F\u0631\u0633 \xAB${addr.label || "\u062B\u0628\u062A\u06CC"}\xBB \u0628\u0627\u06CC\u062F \u06F1\u06F0 \u0631\u0642\u0645 \u0645\u0639\u062A\u0628\u0631 \u0628\u062F\u0648\u0646 \u062E\u0637 \u062A\u06CC\u0631\u0647 \u0628\u0627\u0634\u062F.`
          });
        }
        const recPhoneRaw = addr.recipientPhone ? normalizeSupportPhone(addr.recipientPhone) : phone;
        if (!recPhoneRaw) {
          return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u062A\u062D\u0648\u06CC\u0644\u200C\u06AF\u06CC\u0631\u0646\u062F\u0647 \u062F\u0631 \u0622\u062F\u0631\u0633 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
        }
        const addrLine = String(addr.addressLine || "").trim();
        if (!addrLine || addrLine.length < 5) {
          return res.status(400).json({ error: "\u0646\u0634\u0627\u0646\u06CC \u06A9\u0627\u0645\u0644 \u0622\u062F\u0631\u0633 \u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062E\u0627\u0644\u06CC \u06CC\u0627 \u062E\u06CC\u0644\u06CC \u06A9\u0648\u062A\u0627\u0647 \u0628\u0627\u0634\u062F." });
        }
        cleanAddresses.push({
          id: typeof addr.id === "string" && addr.id.trim() ? addr.id.trim().slice(0, 60) : `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: String(addr.label || "\u0622\u062F\u0631\u0633 \u0645\u0646").trim().slice(0, 40),
          recipientName: String(addr.recipientName || "").trim().slice(0, 80),
          recipientPhone: recPhoneRaw,
          province: String(addr.province || "\u062A\u0647\u0631\u0627\u0646").trim().slice(0, 40),
          city: String(addr.city || "\u062A\u0647\u0631\u0627\u0646").trim().slice(0, 40),
          addressLine: addrLine.slice(0, 300),
          postalCode: postalDigits,
          plaque: String(addr.plaque || "").trim().slice(0, 20),
          unit: String(addr.unit || "").trim().slice(0, 20),
          isDefault: Boolean(addr.isDefault)
        });
      }
      if (cleanAddresses.length > 0 && !cleanAddresses.some((a) => a.isDefault)) {
        cleanAddresses[0].isDefault = true;
      }
    }
    const account = CommerceDB.updateCustomerAccountProfile(phone, {
      preferredName: rawPreferred,
      fullName: rawFull,
      email: cleanEmail,
      nationalId: cleanNationalId,
      addresses: cleanAddresses,
      keepOneYearGuest: Boolean(body.keepOneYearGuest)
    });
    return res.json({ success: true, account });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC" });
  }
});
v1Router.post("/auth/otp/send", async (req, res) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkSystemRateLimit(`otp_ip:${clientIp}`, 12, 6e4)) {
      return res.status(429).json({ error: "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u06A9\u062F \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u062F\u0642\u06CC\u0642\u0647 \u0635\u0628\u0631 \u06A9\u0646\u06CC\u062F." });
    }
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u06F1\u06F1 \u0631\u0642\u0645\u06CC (\u0645\u0627\u0646\u0646\u062F 09123456789) \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const cooldown = CommerceDB.getOtpCooldownSeconds(phone);
    if (cooldown > 0) {
      return res.status(429).json({
        error: `\u0644\u0637\u0641\u0627\u064B ${cooldown} \u062B\u0627\u0646\u06CC\u0647 \u062F\u06CC\u06AF\u0631 \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0645\u062C\u062F\u062F \u06A9\u062F \u0635\u0628\u0631 \u06A9\u0646\u06CC\u062F.`,
        retryAfterSeconds: cooldown
      });
    }
    const otpCode = String(import_crypto.default.randomInt(1e5, 999999));
    const sendResult = await sendVerificationSms(phone, otpCode);
    if (!sendResult.ok) {
      return res.status(sendResult.code === "SMS_PROVIDER_NOT_CONFIGURED" ? 503 : 502).json({
        success: false,
        error: sendResult.error,
        code: sendResult.code
      });
    }
    CommerceDB.identifyOrCreateCustomerAccount(phone);
    CommerceDB.createOtpChallenge(phone, otpCode);
    return res.json({
      success: true,
      provider: sendResult.provider,
      expiresInSeconds: 180,
      message: `\u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u0628\u0647 \u0634\u0645\u0627\u0631\u0647 ${phone} \u0627\u0631\u0633\u0627\u0644 \u0634\u062F.`
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0631\u0633\u0627\u0644 \u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC" });
  }
});
v1Router.post("/auth/otp/verify", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    const code = normalizeDigits(req.body?.code || "");
    if (!phone || !/^\d{4,8}$/.test(code)) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0648 \u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0645\u0639\u062A\u0628\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const verification = CommerceDB.verifyOtpChallenge(phone, code);
    if (!verification.ok || !verification.account) {
      return res.status(400).json({ success: false, error: verification.error });
    }
    const sessionToken = signCustomerToken(phone);
    return res.json({
      success: true,
      account: verification.account,
      sessionToken,
      message: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0634\u0645\u0627 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062A\u0627\u06CC\u06CC\u062F \u0634\u062F."
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0627\u06CC\u06CC\u062F \u06A9\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC" });
  }
});
v1Router.get("/support/sessions", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.query.phone);
    if (!phone) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 (\u0645\u0627\u0646\u0646\u062F 09123456789) \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return res.status(401).json({
        error: "\u0628\u0631\u0627\u06CC \u0645\u0634\u0627\u0647\u062F\u0647 \u06AF\u0641\u062A\u06AF\u0648\u0647\u0627\u06CC \u0627\u06CC\u0646 \u062D\u0633\u0627\u0628 \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647\u060C \u0627\u0628\u062A\u062F\u0627 \u0628\u0627 \u06A9\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F.",
        code: "CUSTOMER_AUTH_REQUIRED"
      });
    }
    const sessions = CommerceDB.getSupportSessionsByPhone(phone);
    return res.json({ success: true, phone, sessions });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u062A\u0627\u0631\u06CC\u062E\u0686\u0647 \u06AF\u0641\u062A\u06AF\u0648\u0647\u0627\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC" });
  }
});
v1Router.post("/support/sessions", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "\u0628\u0631\u0627\u06CC \u0630\u062E\u06CC\u0631\u0647 \u06AF\u0641\u062A\u06AF\u0648\u060C \u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return res.status(401).json({
        error: "\u0628\u0631\u0627\u06CC \u0630\u062E\u06CC\u0631\u0647 \u06AF\u0641\u062A\u06AF\u0648 \u062F\u0631 \u062D\u0633\u0627\u0628 \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647\u060C \u0627\u0628\u062A\u062F\u0627 \u0628\u0627 \u06A9\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F.",
        code: "CUSTOMER_AUTH_REQUIRED"
      });
    }
    const rawId = typeof req.body?.id === "string" ? req.body.id.trim() : "";
    if (!rawId || rawId.length > 100) {
      return res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u06AF\u0641\u062A\u06AF\u0648 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
    }
    const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-150) : [];
    const statusRaw = String(req.body?.status || "ACTIVE");
    const status = ["ACTIVE", "OPERATOR_REQUESTED", "RESOLVED"].includes(statusRaw) ? statusRaw : "ACTIVE";
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const saved = CommerceDB.saveSupportSession({
      id: rawId,
      phone,
      customerName: typeof req.body?.customerName === "string" ? req.body.customerName.slice(0, 120) : "",
      title: typeof req.body?.title === "string" && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : "\u06AF\u0641\u062A\u06AF\u0648\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC",
      status,
      flowState: req.body?.flowState && typeof req.body.flowState === "object" ? req.body.flowState : { flow: null, step: 0, data: {} },
      messages,
      createdAt: typeof req.body?.createdAt === "string" ? req.body.createdAt : nowIso,
      updatedAt: nowIso
    });
    return res.json({ success: true, session: saved });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647\u200C\u0633\u0627\u0632\u06CC \u06AF\u0641\u062A\u06AF\u0648\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC" });
  }
});
v1Router.post("/support/sessions/:id/messages", (req, res) => {
  try {
    const sessionId = String(req.params.id || "").trim();
    const phone = normalizeSupportPhone(req.body?.phone);
    const message = req.body?.message;
    if (!sessionId || !phone || !message || typeof message.text !== "string") {
      return res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u067E\u06CC\u0627\u0645 \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u06A9\u0627\u0645\u0644 \u0646\u06CC\u0633\u062A." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return res.status(401).json({
        error: "\u0628\u0631\u0627\u06CC \u0627\u062F\u0627\u0645\u0647 \u06AF\u0641\u062A\u06AF\u0648\u06CC \u0627\u06CC\u0646 \u062D\u0633\u0627\u0628 \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647\u060C \u0627\u0628\u062A\u062F\u0627 \u0628\u0627 \u06A9\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F.",
        code: "CUSTOMER_AUTH_REQUIRED"
      });
    }
    const existing = CommerceDB.getSupportSessionById(sessionId);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (existing && existing.phone !== phone) {
      return res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0627\u06CC\u0646 \u06AF\u0641\u062A\u06AF\u0648 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
    }
    const nextMessages = [...existing?.messages || [], message].slice(-150);
    const saved = CommerceDB.saveSupportSession({
      id: sessionId,
      phone,
      customerName: existing?.customerName || req.body?.customerName || "",
      title: existing?.title || (message.sender === "user" ? message.text.slice(0, 48) : "\u06AF\u0641\u062A\u06AF\u0648\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC"),
      status: req.body?.status || existing?.status || "ACTIVE",
      flowState: req.body?.flowState || existing?.flowState || { flow: null, step: 0, data: {} },
      messages: nextMessages,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    });
    return res.json({ success: true, session: saved });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u067E\u06CC\u0627\u0645 \u06AF\u0641\u062A\u06AF\u0648" });
  }
});
v1Router.delete("/support/sessions", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.query.phone || req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return res.status(401).json({
        error: "\u0628\u0631\u0627\u06CC \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u06AF\u0641\u062A\u06AF\u0648\u0647\u0627\u06CC \u0627\u06CC\u0646 \u062D\u0633\u0627\u0628 \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647\u060C \u0627\u0628\u062A\u062F\u0627 \u0628\u0627 \u06A9\u062F \u067E\u06CC\u0627\u0645\u06A9\u06CC \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F.",
        code: "CUSTOMER_AUTH_REQUIRED"
      });
    }
    const deletedCount = CommerceDB.deleteSupportSessionsByPhone(phone);
    return res.json({ success: true, deletedCount });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u067E\u0627\u06A9\u0633\u0627\u0632\u06CC \u062A\u0627\u0631\u06CC\u062E\u0686\u0647 \u06AF\u0641\u062A\u06AF\u0648\u0647\u0627" });
  }
});
function stripMarkdownSymbols(text) {
  return String(text || "").replace(/\*\*(.*?)\*\*/g, "$1").replace(/__(.*?)__/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/`{1,3}/g, "").trim();
}
v1Router.post("/support/chat", async (req, res) => {
  try {
    const {
      message,
      phone: rawPhone = "",
      preferredName = "",
      chatHistory = [],
      activeIntent = null,
      activeOrderId = ""
    } = req.body || {};
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u06CC\u0627\u0645 \u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062E\u0627\u0644\u06CC \u0628\u0627\u0634\u062F." });
    }
    const normalizedText = message.trim();
    if (containsProfanityOrAbuse(normalizedText)) {
      return res.json({
        success: true,
        moderated: true,
        reply: "\u0644\u0637\u0641\u0627\u064B \u062F\u0631 \u06AF\u0641\u062A\u06AF\u0648 \u0627\u0632 \u0627\u0644\u0641\u0627\u0638 \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u0648 \u0645\u0646\u0627\u0633\u0628 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F \u062A\u0627 \u0628\u062A\u0648\u0646\u0645 \u0628\u0627 \u06A9\u0645\u0627\u0644 \u0645\u06CC\u0644 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC\u06CC\u062A\u0648\u0646 \u06A9\u0646\u0645.",
        source: "moderation-guard",
        dbOrderFact: false,
        dbProductFact: false,
        recommendedProducts: [],
        operatorRequested: false
      });
    }
    const normalizedPhone = normalizeSupportPhone(rawPhone);
    const savedAccount = normalizedPhone ? CommerceDB.getCustomerAccountByPhone(normalizedPhone) : null;
    const rawCandidateName = String(preferredName || savedAccount?.preferredName || "").trim();
    const safeNameCheck = rawCandidateName ? validateSafePreferredName(rawCandidateName) : null;
    const customerPreferredName = safeNameCheck?.ok ? safeNameCheck.cleaned : "";
    let foundOrder = null;
    const orderMatch = normalizedText.match(/ORD-?\d+/i) || normalizedText.match(/SHP-?\d+/i) || normalizedText.match(/09\d{9}/) || normalizedText.match(/\b\d{5,8}\b/);
    const queryKey = orderMatch ? orderMatch[0].toUpperCase() : activeOrderId || normalizedPhone || "";
    if (queryKey) {
      const phoneInQuery = normalizeSupportPhone(queryKey);
      if (phoneInQuery) {
        const phoneAccess = checkPhoneAccess(req, phoneInQuery);
        if (isAdminRequest(req) || phoneAccess.allowed) {
          foundOrder = await commerceRepo.orders.lookupOrder(queryKey);
        }
      } else {
        foundOrder = await commerceRepo.orders.lookupOrder(queryKey);
      }
    }
    const allProducts = await commerceRepo.products.getProducts();
    const publishedProducts = allProducts.filter((p) => p.status !== "KILL_LIST");
    const catalogContext = publishedProducts.map((p) => {
      const activeOffer = p.supplierOffers?.find((o) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
      const stock = Number(activeOffer?.stock ?? 0);
      return {
        id: p.id,
        title: p.title,
        category: p.category,
        priceToman: p.retailPrice,
        originalPriceToman: p.originalPrice || p.retailPrice,
        inStock: stock > 0,
        stockCount: stock,
        keyFeatures: (p.keyFeatures || []).slice(0, 4),
        whoItIsNotFor: p.whoItIsNotFor || p.honestLimitations || "",
        testWindow: p.warranty || "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u062F\u0631\u062C\u200C\u0634\u062F\u0647 \u062F\u0631 \u0635\u0641\u062D\u0647 \u0645\u062D\u0635\u0648\u0644"
      };
    });
    const client = getGenAI();
    const isOrderOwner = foundOrder ? isAdminRequest(req) || Boolean(foundOrder.phone && isVerifiedCustomerAuthorized(req, foundOrder.phone)) : false;
    const safeOrderForChatPre = foundOrder ? sanitizeOrderForPublic(foundOrder, isOrderOwner) : void 0;
    if (!client) {
      return res.status(503).json({
        error: "\u06A9\u0644\u06CC\u062F \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC (GEMINI_API_KEY) \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0622\u0646 \u0631\u0627 \u062F\u0631 \u0645\u062A\u063A\u06CC\u0631\u0647\u0627\u06CC \u0645\u062D\u06CC\u0637\u06CC \u0633\u0631\u0648\u0631 \u0642\u0631\u0627\u0631 \u062F\u0647\u06CC\u062F.",
        code: "GEMINI_API_KEY_MISSING",
        order: safeOrderForChatPre
      });
    }
    const sanitizedHistory = Array.isArray(chatHistory) ? chatHistory.slice(-14).filter((m) => m && typeof m.text === "string" && m.text.trim()).map((m) => ({
      role: m.sender === "user" ? "user" : "model",
      parts: [{ text: m.text.trim().slice(0, 1200) }]
    })) : [];
    const maskedOrderRecipient = foundOrder ? isOrderOwner ? foundOrder.customerName || customerPreferredName || "\u062B\u0628\u062A\u200C\u0634\u062F\u0647" : safeOrderForChatPre?.customerName || "\u0645\u0634\u062A\u0631\u06CC \u06AF\u0631\u0627\u0645\u06CC" : "\u0645\u0634\u062A\u0631\u06CC \u06AF\u0631\u0627\u0645\u06CC";
    const orderFactBlock = foundOrder ? `\u0633\u0641\u0627\u0631\u0634 \u0648\u0627\u0642\u0639\u06CC \u06CC\u0627\u0641\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u062F\u06CC\u062A\u0627\u0628\u06CC\u0633 \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u06AF\u0641\u062A\u06AF\u0648:
- \u0634\u0645\u0627\u0631\u0647 \u0633\u0641\u0627\u0631\u0634: ${foundOrder.orderNumber}
- \u0646\u0627\u0645 \u06AF\u06CC\u0631\u0646\u062F\u0647: ${maskedOrderRecipient}
- \u0648\u0636\u0639\u06CC\u062A \u0641\u0639\u0644\u06CC: ${foundOrder.status}
- \u06A9\u062F \u0631\u0647\u06AF\u06CC\u0631\u06CC \u067E\u0633\u062A\u06CC: ${foundOrder.trackingCode || "\u062F\u0631 \u062D\u0627\u0644 \u0622\u0645\u0627\u062F\u0647\u200C\u0633\u0627\u0632\u06CC \u0648 \u0627\u0631\u0633\u0627\u0644"}
- \u0645\u0628\u0644\u063A \u06A9\u0644: ${Number(foundOrder.totalAmount || 0).toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646
- \u0627\u0642\u0644\u0627\u0645: ${(foundOrder.items || []).map((i) => `${i.title} (${i.quantity || 1} \u0639\u062F\u062F)`).join("\u060C ")}` : "\u0647\u06CC\u0686 \u0633\u0641\u0627\u0631\u0634\u06CC \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647 \u06CC\u0627 \u06A9\u062F \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u062F\u0631 \u062F\u06CC\u062A\u0627\u0628\u06CC\u0633 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F (\u0627\u06AF\u0631 \u0645\u0634\u062A\u0631\u06CC \u062F\u0631\u0628\u0627\u0631\u0647 \u0633\u0641\u0627\u0631\u0634 \u067E\u0631\u0633\u06CC\u062F \u0648 \u0647\u0646\u0648\u0632 \u06A9\u062F\u06CC \u0646\u062F\u0627\u062F\u060C \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u06AF\u0648 \u0633\u0641\u0627\u0631\u0634\u06CC \u0628\u0627 \u0627\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647 \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0648 \u0634\u0645\u0627\u0631\u0647 \u0633\u0641\u0627\u0631\u0634 \u0645\u062B\u0644 ORD-12345 \u0631\u0648 \u0628\u067E\u0631\u0633).";
    const systemInstruction = `\u0634\u0645\u0627 \u062F\u0633\u062A\u06CC\u0627\u0631 \u0647\u0648\u0634\u0645\u0646\u062F \u0648 \u0635\u0627\u062F\u0642 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0627\u06CC\u0646\u062A\u0631\u0646\u062A\u06CC \xAB\u06AF\u064F\u0631\u062F\u06CC\u0647\xBB \u0647\u0633\u062A\u06CC\u062F.

\u0647\u0648\u06CC\u062A \u0648 \u0644\u062D\u0646 \u06AF\u0641\u062A\u06AF\u0648:
- \u0646\u0627\u0645 \u062E\u0637\u0627\u0628 \u0645\u0634\u062A\u0631\u06CC: ${customerPreferredName ? customerPreferredName : "\u0647\u0646\u0648\u0632 \u067E\u0631\u0633\u06CC\u062F\u0647 \u0646\u0634\u062F\u0647 / \u0645\u0634\u062E\u0635 \u0646\u06CC\u0633\u062A"}. \u062F\u0631 \u0635\u0648\u0631\u062A \u062F\u0627\u0634\u062A\u0646 \u0646\u0627\u0645\u060C \u062F\u0631 \u06AF\u0641\u062A\u06AF\u0648 \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u0648 \u0635\u0645\u06CC\u0645\u06CC \u0627\u0632 \u0646\u0627\u0645\u0634 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646 (\u0627\u0645\u0627 \u062F\u0631 \u0647\u0631 \u062C\u0645\u0644\u0647 \u062A\u06A9\u0631\u0627\u0631\u06CC \u0646\u0634\u0648\u062F).
- \u06A9\u0627\u0645\u0644\u0627\u064B \u0637\u0628\u06CC\u0639\u06CC\u060C \u0627\u0646\u0633\u0627\u0646\u06CC\u060C \u06A9\u0648\u062A\u0627\u0647\u060C \u0645\u062D\u062A\u0631\u0645\u0627\u0646\u0647 \u0648 \u0641\u0627\u0631\u0633\u06CC \u0631\u0648\u0627\u0646 \u0635\u062D\u0628\u062A \u06A9\u0646\u061B \u062F\u0642\u06CC\u0642\u0627\u064B \u0645\u062B\u0644 \u06CC\u06A9 \u0645\u0634\u0627\u0648\u0631 \u0648\u0627\u0642\u0639\u06CC \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0646\u0647 \u06CC\u06A9 \u0631\u0628\u0627\u062A \u0641\u0631\u0645\u06CC.
- \u0647\u0631\u06AF\u0632 \u0627\u0632 \u062C\u0645\u0644\u0627\u062A \u06A9\u0644\u06CC\u0634\u0647\u200C\u0627\u06CC \u0648 \u0642\u0627\u0644\u0628\u06CC \u0645\u062B\u0644 \xAB\u062D\u062A\u0645\u0627\u064B! \u0628\u062F\u0648\u0646 \u0647\u06CC\u0686 \u0641\u0631\u0645\u06CC\u060C \u0628\u0627 \u06F3 \u062A\u0627 \u0633\u0624\u0627\u0644 \u06A9\u0648\u062A\u0627\u0647...\xBB \u06CC\u0627 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u067E\u0631\u0633\u0634\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u0634\u0645\u0627\u0631\u0647\u200C\u062F\u0627\u0631 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0646\u06A9\u0646.
- \u0647\u0631\u06AF\u0632 \u0627\u0632 \u0646\u0634\u0627\u0646\u0647\u200C\u0647\u0627\u06CC \u0645\u0627\u0631\u06A9\u200C\u062F\u0627\u0648\u0646 \u0645\u062B\u0644 \u0633\u062A\u0627\u0631\u0647 \u062C\u0641\u062A (**\u0645\u062A\u0646**)\u060C \u0647\u0634\u062A\u06AF (#) \u06CC\u0627 \u0628\u0648\u0644\u062A\u200C\u0647\u0627\u06CC \u0641\u0631\u0645\u0627\u0644 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0646\u06A9\u0646. \u0645\u062A\u0646 \u06A9\u0627\u0645\u0644\u0627\u064B \u0633\u0627\u062F\u0647\u060C \u062A\u0645\u06CC\u0632 \u0648 \u062E\u0648\u0627\u0646\u0627 \u0628\u0627\u0634\u062F.
- \u0647\u0631\u06AF\u0632 \u06A9\u0644\u06CC\u062F\u0647\u0627\u06CC \u0622\u0645\u0627\u062F\u0647 \u06CC\u0627 \u0644\u06CC\u0633\u062A \u06AF\u0632\u06CC\u0646\u0647\u200C\u0647\u0627\u06CC \u062F\u06A9\u0645\u0647\u200C\u0627\u06CC \u062F\u0631 \u0645\u062A\u0646 \u0646\u0633\u0627\u0632.
- \u0627\u06AF\u0631 \u0645\u0634\u062A\u0631\u06CC \u0642\u0635\u062F \u062E\u0627\u0635\u06CC \u0628\u0627 \u0627\u0633\u0644\u0634 \u0641\u0631\u0633\u062A\u0627\u062F\u0647 \u0627\u0633\u062A (${activeIntent || "\u06AF\u0641\u062A\u06AF\u0648\u06CC \u0622\u0632\u0627\u062F"}):
  - /\u0647\u062F\u06CC\u0647: \u0645\u062B\u0644 \u06CC\u06A9 \u0631\u0641\u06CC\u0642 \u0648\u0627\u0631\u062F \u06CC\u0627 \u0641\u0631\u0648\u0634\u0646\u062F\u0647 \u062F\u0644\u0633\u0648\u0632\u060C \u062E\u06CC\u0644\u06CC \u06A9\u0648\u062A\u0627\u0647 \u0628\u067E\u0631\u0633 \u0628\u0647 \u062F\u0646\u0628\u0627\u0644 \u0686\u0647 \u062C\u0648\u0631 \u0647\u062F\u06CC\u0647 \u06CC\u0627 \u06AF\u062C\u062A\u06CC \u0647\u0633\u062A \u0648 \u062D\u062F\u0648\u062F \u0628\u0648\u062F\u062C\u0647\u200C\u0627\u0634 \u0686\u0642\u062F\u0631\u0647\u060C \u06CC\u0627 \u0627\u06AF\u0631 \u062E\u0648\u062F\u0634 \u062A\u0648\u0636\u06CC\u062D \u062F\u0627\u062F\u0647 \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u0627\u0632 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0648\u0627\u0642\u0639\u06CC \u0632\u06CC\u0631 \u06F2 \u062A\u0627 \u06F3 \u06AF\u0632\u06CC\u0646\u0647 \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u0628\u062F\u0647 \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u0647\u0631 \u06A9\u062F\u0648\u0645 \u0631\u0648 \u0647\u0645 \u0628\u06AF\u0648.
  - /\u067E\u06CC\u06AF\u06CC\u0631\u06CC: \u0628\u0631 \u0627\u0633\u0627\u0633 \u0628\u062E\u0634 \xAB\u0648\u0636\u0639\u06CC\u062A \u0633\u0641\u0627\u0631\u0634 \u0648\u0627\u0642\u0639\u06CC \u062F\u0631 \u062F\u06CC\u062A\u0627\u0628\u06CC\u0633\xBB \u067E\u0627\u06CC\u06CC\u0646 \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u06AF\u0632\u0627\u0631\u0634 \u0628\u062F\u0647\u061B \u0627\u06AF\u0631 \u0633\u0641\u0627\u0631\u0634 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F \u0634\u0645\u0627\u0631\u0647 \u0633\u0641\u0627\u0631\u0634 \u0631\u0648 \u0628\u062E\u0648\u0627\u0647.
  - /\u0627\u067E\u0631\u0627\u062A\u0648\u0631: \u0627\u06AF\u0631 \u0645\u0648\u0636\u0648\u0639 \u0648 \u0628\u0627\u0632\u0647 \u0645\u0646\u0627\u0633\u0628\u0634 \u0631\u0648 \u06AF\u0641\u062A\u0647\u060C \u062B\u0628\u062A\u0634 \u0631\u0648 \u062A\u0627\u06CC\u06CC\u062F \u06A9\u0646 \u0648 \u0634\u0645\u0627\u0631\u0647 \u062A\u0645\u0627\u0633 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC (\u06F0\u06F2\u06F1-\u06F8\u06F8\u06F2\u06F9\u06F9\u06F0\u06F4\u06F0) \u0631\u0648 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u06A9\u0646 \u0648 operatorRequested \u0631\u0627 true \u0628\u0631\u06AF\u0631\u062F\u0627\u0646. \u0627\u06AF\u0631 \u0647\u0646\u0648\u0632 \u0646\u06AF\u0641\u062A\u0647\u060C \u06A9\u0648\u062A\u0627\u0647 \u0628\u067E\u0631\u0633 \u062F\u0631\u0628\u0627\u0631\u0647 \u0686\u06CC\u0647 \u0648 \u06A9\u06CC \u062A\u0645\u0627\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u0645.
  - /\u0633\u0648\u0627\u0644: \u0645\u0633\u062A\u0642\u06CC\u0645 \u0648 \u062F\u0642\u06CC\u0642 \u0628\u0631 \u0627\u0633\u0627\u0633 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0648\u0627\u0642\u0639\u06CC \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0648 \u0633\u06CC\u0627\u0633\u062A \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 (\u0627\u0631\u0633\u0627\u0644 \u062A\u0647\u0631\u0627\u0646 \u06F1-\u06F2 \u0631\u0648\u0632 \u06A9\u0627\u0631\u06CC\u060C \u0634\u0647\u0631\u0633\u062A\u0627\u0646 \u06F2-\u06F4 \u0631\u0648\u0632 \u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632/\u062A\u06CC\u067E\u0627\u06A9\u0633\u060C \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9\u060C \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u0647\u0631 \u06A9\u0627\u0644\u0627 \u062F\u0631 \u0635\u0641\u062D\u0647\u200C\u06CC \u062E\u0648\u062F\u0634) \u062C\u0648\u0627\u0628 \u0628\u062F\u0647.
- \u062A\u0645\u0627\u0645 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F\u0647\u0627\u06CC \u0645\u062D\u0635\u0648\u0644 \u0641\u0642\u0637 \u0628\u0627\u06CC\u062F \u0627\u0632 ID\u0647\u0627\u06CC \u0645\u0648\u062C\u0648\u062F \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0648\u0627\u0642\u0639\u06CC \u0632\u06CC\u0631 \u0628\u0627\u0634\u062F \u0648 \u0642\u06CC\u0645\u062A \u06CC\u0627 \u0648\u06CC\u0698\u06AF\u06CC \u063A\u0644\u0637 \u0646\u06AF\u0648.

${orderFactBlock}

\u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0648\u0627\u0642\u0639\u06CC \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0641\u0639\u0627\u0644 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 (JSON):
${JSON.stringify(catalogContext)}`;
    const contents = [
      ...sanitizedHistory,
      { role: "user", parts: [{ text: normalizedText }] }
    ];
    const modelsToTry = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
    let aiResponse = null;
    let usedModel = modelsToTry[0];
    let lastAiErr = null;
    for (const modelName of modelsToTry) {
      try {
        usedModel = modelName;
        aiResponse = await client.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: import_genai.Type.OBJECT,
              properties: {
                reply: {
                  type: import_genai.Type.STRING,
                  description: "\u067E\u0627\u0633\u062E \u0637\u0628\u06CC\u0639\u06CC\u060C \u0635\u0645\u06CC\u0645\u06CC \u0648 \u0628\u062F\u0648\u0646 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631\u0647\u0627\u06CC ** \u0628\u0647 \u0632\u0628\u0627\u0646 \u0641\u0627\u0631\u0633\u06CC"
                },
                recommendedProductIds: {
                  type: import_genai.Type.ARRAY,
                  items: { type: import_genai.Type.STRING },
                  description: "\u0634\u0646\u0627\u0633\u0647 \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0645\u0631\u062A\u0628\u0637 \u0627\u0632 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0648\u0627\u0642\u0639\u06CC (\u062D\u062F\u0627\u06A9\u062B\u0631 \u06F3 \u0645\u0648\u0631\u062F\u060C \u062F\u0631 \u0635\u0648\u0631\u062A \u0646\u06CC\u0627\u0632 \u0646\u0628\u0648\u062F\u0646 \u0622\u0631\u0627\u06CC\u0647 \u062E\u0627\u0644\u06CC)"
                },
                operatorRequested: {
                  type: import_genai.Type.BOOLEAN,
                  description: "\u0622\u06CC\u0627 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062A\u0645\u0627\u0633 \u06CC\u0627 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0628\u0627 \u0627\u067E\u0631\u0627\u062A\u0648\u0631 \u0627\u0646\u0633\u0627\u0646\u06CC \u0646\u0647\u0627\u06CC\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A\u061F"
                },
                operatorTopic: {
                  type: import_genai.Type.STRING,
                  description: "\u062E\u0644\u0627\u0635\u0647 \u0645\u0648\u0636\u0648\u0639 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062A\u0645\u0627\u0633 \u062F\u0631 \u0635\u0648\u0631\u062A true \u0628\u0648\u062F\u0646 operatorRequested"
                },
                suggestedSessionTitle: {
                  type: import_genai.Type.STRING,
                  description: "\u0639\u0646\u0648\u0627\u0646 \u06A9\u0648\u062A\u0627\u0647 \u0641\u0627\u0631\u0633\u06CC \u06F3 \u062A\u0627 \u06F5 \u06A9\u0644\u0645\u0647\u200C\u0627\u06CC \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u06AF\u0641\u062A\u06AF\u0648"
                }
              },
              required: ["reply", "recommendedProductIds", "operatorRequested"]
            }
          }
        });
        break;
      } catch (err) {
        lastAiErr = err;
        const status = Number(err?.status) || 0;
        const msg = String(err?.message || "");
        if (status === 503 || status === 429 || msg.includes("UNAVAILABLE") || msg.includes("high demand")) {
          continue;
        }
        throw err;
      }
    }
    if (!aiResponse) {
      throw lastAiErr || new Error("Gemini service unavailable");
    }
    const rawText = aiResponse.text || "{}";
    let parsed = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { reply: rawText, recommendedProductIds: [], operatorRequested: false };
    }
    const cleanReply = stripMarkdownSymbols(parsed.reply || "\u0628\u0641\u0631\u0645\u0627\u06CC\u06CC\u062F\u060C \u062F\u0631 \u062E\u062F\u0645\u062A\u0645.");
    const recIds = Array.isArray(parsed.recommendedProductIds) ? parsed.recommendedProductIds.slice(0, 3) : [];
    const recommendedProducts = recIds.map((id) => publishedProducts.find((p) => p.id === id)).filter(Boolean).map(sanitizeProductForPublic);
    const safeOrderForChat = foundOrder ? sanitizeOrderForPublic(
      foundOrder,
      isAdminRequest(req) || Boolean(foundOrder.phone && isVerifiedCustomerAuthorized(req, foundOrder.phone))
    ) : void 0;
    return res.json({
      success: true,
      reply: cleanReply,
      source: usedModel,
      dbOrderFact: !!foundOrder,
      dbProductFact: recommendedProducts.length > 0,
      order: safeOrderForChat,
      matchedProduct: recommendedProducts[0] || void 0,
      recommendedProducts,
      operatorRequested: Boolean(parsed.operatorRequested),
      operatorTopic: parsed.operatorTopic ? stripMarkdownSymbols(parsed.operatorTopic) : "",
      suggestedSessionTitle: parsed.suggestedSessionTitle ? stripMarkdownSymbols(parsed.suggestedSessionTitle).slice(0, 48) : ""
    });
  } catch (err) {
    const status = Number(err?.status) || 502;
    console.error("Support Chat Gemini error:", err?.message || err);
    return res.status(status >= 400 && status < 600 ? status : 502).json({
      error: "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u0648\u0642\u062A\u0627\u064B \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u0644\u062D\u0638\u0627\u062A\u06CC \u062F\u06CC\u06AF\u0631 \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F.",
      code: "GEMINI_API_ERROR",
      details: err?.message
    });
  }
});
v1Router.post("/companion/recommend", async (req, res) => {
  try {
    const { recipient, style, budgetMax, occasion } = req.body;
    const allProducts = await commerceRepo.products.getProducts();
    let candidateProducts = allProducts.filter((p) => p.status === "PUBLISHED");
    if (budgetMax && Number(budgetMax) > 0) {
      candidateProducts = candidateProducts.filter((p) => p.retailPrice <= Number(budgetMax) * 1.15);
    }
    if (candidateProducts.length === 0) {
      candidateProducts = allProducts.slice(0, 5);
    }
    const scored = candidateProducts.map((p) => {
      let score = 50;
      if (style && p.title.toLowerCase().includes(style.toLowerCase())) score += 25;
      if (p.rating && p.rating >= 4.5) score += 15;
      if (budgetMax && p.retailPrice <= Number(budgetMax)) score += 20;
      return { product: p, score };
    }).sort((a, b) => b.score - a.score).slice(0, 3);
    return res.json({
      success: true,
      source: "rule-companion-engine",
      companionVerdict: `\u0628\u0631\u0627\u06CC ${recipient || "\u0634\u0645\u0627"} \u0628\u0627 \u0633\u0628\u06A9 \xAB${style || "\u06A9\u0627\u0631\u0628\u0631\u062F\u06CC"}\xBB \u0648 \u0645\u0648\u0642\u0639\u06CC\u062A ${occasion || "\u0631\u0648\u0632\u0645\u0631\u0647"}\u060C \u0627\u06CC\u0646 \u0633\u0647 \u06AF\u062C\u062A \u0628\u0627 \u0645\u062D\u062F\u0648\u062F\u0647\u200C\u06CC \u0628\u0648\u062F\u062C\u0647 \u0647\u0645\u0627\u0647\u0646\u06AF\u200C\u062A\u0631\u0646.`,
      honestAdvice: "\u0634\u0631\u0627\u06CC\u0637 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0647\u0631 \u0645\u062D\u0635\u0648\u0644 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u0647\u0645\u0648\u0646 \u0645\u062D\u0635\u0648\u0644 \u0646\u0648\u0634\u062A\u0647 \u0634\u062F\u0647 \u0648 \u0642\u0628\u0644 \u0627\u0632 \u062E\u0631\u06CC\u062F \u0645\u06CC\u200C\u062A\u0648\u0646\u06CC\u062F \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u0634 \u0631\u0648 \u0647\u0645 \u0628\u0628\u06CC\u0646\u06CC\u062F.",
      recommendations: scored.map((s) => ({
        productId: s.product.id,
        product: isAdminRequest(req) ? s.product : sanitizeProductForPublic(s.product),
        matchReason: `\u0647\u0645\u0627\u0647\u0646\u06AF \u0628\u0627 \u0627\u0633\u062A\u0641\u0627\u062F\u0647\u200C\u06CC ${style || "\u06A9\u0627\u0631\u0628\u0631\u062F\u06CC"} \u0648 \u0628\u0648\u062F\u062C\u0647\u200C\u06CC \u0645\u0634\u062E\u0635\u200C\u0634\u062F\u0647`,
        prosForRecipient: "\u06A9\u0627\u0631\u0628\u0631\u06CC \u0633\u0627\u062F\u0647 \u0648 \u0645\u0634\u062E\u0635\u0627\u062A \u0631\u0648\u0634\u0646 \u0628\u062F\u0648\u0646 \u0627\u062F\u0639\u0627\u06CC \u0627\u0636\u0627\u0641\u0647",
        watchOut: "\u0642\u0628\u0644 \u0627\u0632 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634\u060C \u0628\u062E\u0634 \xAB\u0628\u0631\u0627\u06CC \u0686\u0647 \u06A9\u0633\u06CC \u0646\u06CC\u0633\u062A\xBB \u0631\u0648 \u062A\u0648\u06CC \u0635\u0641\u062D\u0647\u200C\u06CC \u0645\u062D\u0635\u0648\u0644 \u0628\u062E\u0648\u0646\u06CC\u062F."
      })),
      alternativeAlternative: "\u0627\u06AF\u0647 \u0645\u0637\u0645\u0626\u0646 \u0646\u06CC\u0633\u062A\u06CC\u062F\u060C \u0645\u06CC\u200C\u062A\u0648\u0646\u06CC\u062F \u0628\u0627 \u06F0\u06F2\u06F1-\u06F8\u06F8\u06F2\u06F9\u06F9\u06F0\u06F4\u06F0 \u062A\u0645\u0627\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u062F."
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u06AF\u062C\u062A" });
  }
});
v1Router.get("/dropshipping/dispatch-slip/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await commerceRepo.orders.lookupOrder(orderId, { allowSubstring: true });
    const slipData = {
      slipNumber: `DS-IR-${order ? order.orderNumber : Date.now()}`,
      generatedAt: (/* @__PURE__ */ new Date()).toLocaleDateString("fa-IR") + " " + (/* @__PURE__ */ new Date()).toLocaleTimeString("fa-IR"),
      storeBrand: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 (\u0627\u0631\u0633\u0627\u0644 \u0645\u0633\u062A\u0642\u06CC\u0645)",
      fulfillmentNotice: "\u062D\u0648\u0627\u0644\u0647 \u0627\u0631\u0633\u0627\u0644 \u0645\u0633\u062A\u0642\u06CC\u0645 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u2022 \u0644\u0637\u0641\u0627\u064B \u0628\u0633\u062A\u0647 \u0631\u0648 \u0628\u0627 \u0628\u0633\u062A\u0647\u200C\u0628\u0646\u062F\u06CC \u0636\u0631\u0628\u0647\u200C\u06AF\u06CC\u0631 \u0628\u0647 \u0646\u0634\u0627\u0646\u06CC \u06AF\u06CC\u0631\u0646\u062F\u0647 \u0628\u0641\u0631\u0633\u062A\u06CC\u062F.",
      orderId: order?.id || orderId,
      orderNumber: order?.orderNumber || `ORD-${orderId.slice(-6)}`,
      customer: {
        fullName: order?.customerName || "\u06AF\u06CC\u0631\u0646\u062F\u0647 \u0646\u0627\u0645\u0634\u062E\u0635",
        phone: order?.phone || "\u062B\u0628\u062A \u0646\u0634\u062F\u0647",
        province: order?.province || "\u062A\u0647\u0631\u0627\u0646",
        city: order?.city || "\u062A\u0647\u0631\u0627\u0646",
        address: order?.address || "\u0646\u0634\u0627\u0646\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u062F\u0631 \u0633\u0641\u0627\u0631\u0634",
        postalCode: order?.postalCode || "\u062B\u0628\u062A \u0646\u0634\u062F\u0647"
      },
      shippingProvider: "\u067E\u0633\u062A \u067E\u06CC\u0634\u062A\u0627\u0632 / \u067E\u06CC\u06A9",
      trackingNumber: order?.trackingCode || "\u062F\u0631 \u0627\u0646\u062A\u0638\u0627\u0631 \u062B\u0628\u062A \u06A9\u062F \u0631\u0647\u06AF\u06CC\u0631\u06CC",
      items: order?.items || [
        { sku: "SKU-TECH-101", title: "\u06A9\u0627\u0644\u0627\u06CC \u0633\u0641\u0627\u0631\u0634 \u062F\u0627\u062F\u0647 \u0634\u062F\u0647", quantity: 1 }
      ],
      specialInstructions: "\u062A\u062D\u0648\u06CC\u0644 \u0628\u0647 \u06AF\u06CC\u0631\u0646\u062F\u0647\u200C\u06CC \u0633\u0641\u0627\u0631\u0634 \u2022 \u067E\u06CC\u0634 \u0627\u0632 \u062A\u062D\u0648\u06CC\u0644 \u0628\u0627 \u0634\u0645\u0627\u0631\u0647\u200C\u06CC \u062A\u0645\u0627\u0633 \u06AF\u06CC\u0631\u0646\u062F\u0647 \u0647\u0645\u0627\u0647\u0646\u06AF \u0628\u0634\u0647."
    };
    return res.json({ success: true, slip: slipData });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0648\u0644\u06CC\u062F \u062D\u0648\u0627\u0644\u0647 \u0627\u0631\u0633\u0627\u0644 \u0645\u0633\u062A\u0642\u06CC\u0645" });
  }
});
async function evaluateCatalogAndRulesAlerts() {
  const [allProducts, allRules] = await Promise.all([
    commerceRepo.products.getProducts(),
    commerceRepo.rules.getRules().catch(() => [])
  ]);
  const priceRule = allRules.find((r) => r.id === "rule_max_price_change");
  const priceThresholdPct = Number(priceRule?.thresholdValue) || 15;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const alerts = [];
  for (const prod of allProducts) {
    const activeOffer = prod.supplierOffers?.find((o) => o.id === prod.selectedOfferId) || prod.supplierOffers?.[0];
    const currentStock = Number(activeOffer?.stock ?? 0);
    const isBestseller = Number(prod.winnerScore || 0) >= 85 || Boolean(prod.isFeatured) || Number(prod.totalSold30d || 0) >= 80;
    const fallbackOffer = prod.supplierOffers?.find((o) => o.id !== prod.selectedOfferId && Number(o.stock || 0) > 5);
    if (isBestseller && currentStock <= 5 && prod.status !== "KILL_LIST") {
      alerts.push({
        id: `scan_stock_${prod.id}_${currentStock}`,
        dedupeKey: `bestseller_stock:${prod.id}`,
        category: "BESTSELLER_OUT_OF_STOCK",
        severity: currentStock <= 0 ? "CRITICAL" : "HIGH",
        title: currentStock <= 0 ? `\u0627\u062A\u0645\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634: ${prod.title}` : `\u0622\u0633\u062A\u0627\u0646\u0647 \u0628\u062D\u0631\u0627\u0646\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 (${currentStock} \u0639\u062F\u062F)`,
        message: currentStock <= 0 ? `\u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0641\u0639\u0627\u0644 (${activeOffer?.supplierName || "\u0627\u0635\u0644\u06CC"}) \u0628\u0631\u0627\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \xAB${prod.title}\xBB \u0628\u0647 \u0635\u0641\u0631 \u0631\u0633\u06CC\u062F\u0647 \u0627\u0633\u062A.` : `\u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \xAB${prod.title}\xBB \u0628\u0647 ${currentStock} \u0639\u062F\u062F \u06A9\u0627\u0647\u0634 \u06CC\u0627\u0641\u062A\u0647 \u0648 \u062F\u0631 \u0622\u0633\u062A\u0627\u0646\u0647 \u0627\u062A\u0645\u0627\u0645 \u0627\u0633\u062A.`,
        productId: prod.id,
        productTitle: prod.title,
        sku: prod.sku,
        metrics: {
          currentStock,
          thresholdStock: 5,
          fallbackOfferId: fallbackOffer?.id,
          fallbackSupplierName: fallbackOffer?.supplierName,
          fallbackStock: fallbackOffer?.stock
        },
        recommendedActionLabel: fallbackOffer ? "\u0633\u0648\u0626\u06CC\u0686 \u0641\u0648\u0631\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647" : "\u0628\u0631\u0631\u0633\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF",
        targetTab: "catalog",
        timestamp: nowIso
      });
    }
    const median = Number(prod.marketMedianPrice || 0);
    const retail = Number(prod.retailPrice || 0);
    if (median > 0 && retail > 0 && prod.status === "PUBLISHED") {
      const gapPct = Math.round((median - retail) / retail * 1e3) / 10;
      if (Math.abs(gapPct) >= priceThresholdPct) {
        alerts.push({
          id: `scan_price_${prod.id}_${median}`,
          dedupeKey: `competitor_price:${prod.id}`,
          category: "COMPETITOR_PRICE_SPIKE",
          severity: Math.abs(gapPct) >= priceThresholdPct + 5 ? "CRITICAL" : "HIGH",
          title: gapPct > 0 ? `\u062C\u0647\u0634 \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627 (+${gapPct}\u066A \u0628\u0627\u0644\u0627\u062A\u0631 \u0627\u0632 \u06AF\u064F\u0631\u062F\u06CC\u0647): ${prod.title}` : `\u06A9\u0627\u0647\u0634 \u0634\u062F\u06CC\u062F \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627 (${gapPct}\u066A \u067E\u0627\u06CC\u06CC\u0646\u200C\u062A\u0631 \u0627\u0632 \u06AF\u064F\u0631\u062F\u06CC\u0647): ${prod.title}`,
          message: `\u0645\u06CC\u0627\u0646\u0647 \u0642\u06CC\u0645\u062A \u0628\u0627\u0632\u0627\u0631 \u0631\u0642\u0628\u0627 (${median.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646) \u0627\u062E\u062A\u0644\u0627\u0641 ${Math.abs(gapPct)}\u066A \u0628\u0627 \u0642\u06CC\u0645\u062A \u0641\u0639\u0644\u06CC \u0634\u0645\u0627 (${retail.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646) \u062F\u0627\u0631\u062F.`,
          productId: prod.id,
          productTitle: prod.title,
          sku: prod.sku,
          metrics: {
            currentPrice: retail,
            competitorPrice: median,
            deltaPercent: gapPct
          },
          recommendedActionLabel: "\u062A\u0639\u062F\u06CC\u0644 \u0647\u0648\u0634\u0645\u0646\u062F \u0642\u06CC\u0645\u062A",
          targetTab: "catalog",
          timestamp: nowIso
        });
      }
    }
  }
  return alerts;
}
v1Router.get("/supervisor/notifications/stream", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const sendEvent = (eventName, data) => {
    try {
      res.write(`event: ${eventName}
`);
      res.write(`data: ${JSON.stringify(data)}

`);
    } catch {
    }
  };
  sendEvent("connected", { status: "live", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  try {
    const initialAlerts = await evaluateCatalogAndRulesAlerts();
    if (initialAlerts.length > 0) {
      sendEvent("supervisor-batch", { alerts: initialAlerts });
    }
  } catch {
  }
  const onSupervisorAlert = (payload) => {
    sendEvent("supervisor-alert", payload);
  };
  eventBus.on("supervisor:alert", onSupervisorAlert);
  const heartbeat = setInterval(() => {
    try {
      res.write(`: keepalive ${Date.now()}

`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 25e3);
  req.on("close", () => {
    clearInterval(heartbeat);
    eventBus.off("supervisor:alert", onSupervisorAlert);
    res.end();
  });
});
v1Router.post("/supervisor/alerts/scan", async (_req, res) => {
  try {
    const alerts = await evaluateCatalogAndRulesAlerts();
    for (const alert of alerts) {
      eventBus.publish("supervisor:alert", alert);
    }
    return res.json({
      success: true,
      scannedAt: (/* @__PURE__ */ new Date()).toISOString(),
      alertsCount: alerts.length,
      alerts
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u067E\u0627\u06CC\u0634 \u0644\u062D\u0638\u0647\u200C\u0627\u06CC \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0648 \u0631\u0642\u0628\u0627" });
  }
});
v1Router.post("/supervisor/products/:id/competitor-price", async (req, res) => {
  try {
    const { id } = req.params;
    const newMarketMedian = Number(req.body?.marketMedianPrice);
    if (!Number.isFinite(newMarketMedian) || newMarketMedian <= 0) {
      return res.status(400).json({ error: "\u0642\u06CC\u0645\u062A \u0645\u06CC\u0627\u0646\u0647 \u0631\u0642\u0628\u0627 \u0628\u0627\u06CC\u062F \u0639\u062F\u062F \u0645\u0639\u062A\u0628\u0631 \u0645\u062B\u0628\u062A \u0628\u0627\u0634\u062F." });
    }
    const product = await commerceRepo.products.getProductById(id);
    if (!product) {
      return res.status(404).json({ error: "\u0645\u062D\u0635\u0648\u0644 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    }
    const previousMarketMedian = Number(product.marketMedianPrice || product.retailPrice);
    const updatedProduct = {
      ...product,
      marketMedianPrice: Math.round(newMarketMedian),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await commerceRepo.products.saveProduct(updatedProduct);
    const deltaPct = previousMarketMedian > 0 ? Math.round((newMarketMedian - previousMarketMedian) / previousMarketMedian * 1e3) / 10 : 0;
    const retailGapPct = product.retailPrice > 0 ? Math.round((newMarketMedian - product.retailPrice) / product.retailPrice * 1e3) / 10 : 0;
    eventBus.publish("competitor:price_fluctuation", {
      productId: product.id,
      sku: product.sku,
      productTitle: product.title,
      previousMarketMedian,
      newMarketMedian: updatedProduct.marketMedianPrice,
      retailPrice: product.retailPrice,
      deltaPercent: deltaPct,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (Math.abs(deltaPct) >= 10 || Math.abs(retailGapPct) >= 15) {
      const alertPayload = {
        id: `srv_comp_${product.id}_${Date.now()}`,
        dedupeKey: `competitor_price:${product.id}`,
        category: "COMPETITOR_PRICE_SPIKE",
        severity: Math.abs(deltaPct) >= 15 || Math.abs(retailGapPct) >= 18 ? "CRITICAL" : "HIGH",
        title: `\u0646\u0648\u0633\u0627\u0646 \u0646\u0627\u06AF\u0647\u0627\u0646\u06CC \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627 (${deltaPct > 0 ? `+${deltaPct}` : deltaPct}\u066A): ${product.title}`,
        message: `\u0645\u06CC\u0627\u0646\u0647 \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627 \u0627\u0632 ${previousMarketMedian.toLocaleString("fa-IR")} \u0628\u0647 ${updatedProduct.marketMedianPrice.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646 \u062A\u063A\u06CC\u06CC\u0631 \u06A9\u0631\u062F (\u0627\u062E\u062A\u0644\u0627\u0641 \u0628\u0627 \u0642\u06CC\u0645\u062A \u0641\u0631\u0648\u0634 \u06AF\u064F\u0631\u062F\u06CC\u0647: ${retailGapPct > 0 ? `+${retailGapPct}` : retailGapPct}\u066A).`,
        productId: product.id,
        productTitle: product.title,
        sku: product.sku,
        metrics: {
          currentPrice: product.retailPrice,
          competitorPrice: updatedProduct.marketMedianPrice,
          previousCompetitorPrice: previousMarketMedian,
          deltaPercent: deltaPct
        },
        recommendedActionLabel: "\u062A\u0639\u062F\u06CC\u0644 \u0647\u0648\u0634\u0645\u0646\u062F \u0642\u06CC\u0645\u062A",
        targetTab: "catalog",
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      };
      eventBus.publish("supervisor:alert", alertPayload);
    }
    return res.json({
      success: true,
      product: updatedProduct,
      deltaPercent: deltaPct,
      retailGapPercent: retailGapPct
    });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u0646\u0648\u0633\u0627\u0646 \u0642\u06CC\u0645\u062A \u0631\u0642\u0628\u0627" });
  }
});
v1Router.post("/supervisor/products/:id/stock-adjust", async (req, res) => {
  try {
    const { id } = req.params;
    const nextStock = Math.max(0, Math.floor(Number(req.body?.stock)));
    if (!Number.isFinite(nextStock)) {
      return res.status(400).json({ error: "\u0645\u0642\u062F\u0627\u0631 \u0645\u0648\u062C\u0648\u062F\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
    }
    const product = await commerceRepo.products.getProductById(id);
    if (!product) {
      return res.status(404).json({ error: "\u0645\u062D\u0635\u0648\u0644 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    }
    const updatedOffers = (product.supplierOffers || []).map(
      (offer) => offer.id === product.selectedOfferId ? { ...offer, stock: nextStock } : offer
    );
    const updatedProduct = {
      ...product,
      supplierOffers: updatedOffers,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await commerceRepo.products.saveProduct(updatedProduct);
    const activeOffer = updatedOffers.find((o) => o.id === product.selectedOfferId) || updatedOffers[0];
    const fallbackOffer = updatedOffers.find((o) => o.id !== product.selectedOfferId && Number(o.stock || 0) > 5);
    const isBestseller = Number(product.winnerScore || 0) >= 85 || Boolean(product.isFeatured) || Number(product.totalSold30d || 0) >= 80;
    if (isBestseller && nextStock <= 5) {
      eventBus.publish("inventory:depleted", {
        productId: product.id,
        sku: product.sku,
        remainingStock: nextStock
      });
      eventBus.publish("supervisor:alert", {
        id: `srv_stock_${product.id}_${Date.now()}`,
        dedupeKey: `bestseller_stock:${product.id}`,
        category: "BESTSELLER_OUT_OF_STOCK",
        severity: nextStock <= 0 ? "CRITICAL" : "HIGH",
        title: nextStock <= 0 ? `\u0627\u062A\u0645\u0627\u0645 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634: ${product.title}` : `\u0622\u0633\u062A\u0627\u0646\u0647 \u0628\u062D\u0631\u0627\u0646\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 (${nextStock} \u0639\u062F\u062F): ${product.title}`,
        message: nextStock <= 0 ? `\u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0641\u0639\u0627\u0644 (${activeOffer?.supplierName || "\u0627\u0635\u0644\u06CC"}) \u0635\u0641\u0631 \u0634\u062F.${fallbackOffer ? ` \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646 (${fallbackOffer.supplierName}) ${fallbackOffer.stock} \u0639\u062F\u062F \u0645\u0648\u062C\u0648\u062F\u06CC \u062F\u0627\u0631\u062F.` : ""}` : `\u0645\u0648\u062C\u0648\u062F\u06CC \u0641\u0639\u0644\u06CC \u06A9\u0627\u0644\u0627\u06CC \u067E\u0631\u0641\u0631\u0648\u0634 \xAB${product.title}\xBB \u062A\u0646\u0647\u0627 ${nextStock} \u0639\u062F\u062F \u0627\u0633\u062A.`,
        productId: product.id,
        productTitle: product.title,
        sku: product.sku,
        metrics: {
          currentStock: nextStock,
          thresholdStock: 5,
          fallbackOfferId: fallbackOffer?.id,
          fallbackSupplierName: fallbackOffer?.supplierName,
          fallbackStock: fallbackOffer?.stock
        },
        recommendedActionLabel: fallbackOffer ? "\u0633\u0648\u0626\u06CC\u0686 \u0641\u0648\u0631\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647" : "\u0645\u0634\u0627\u0647\u062F\u0647 \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF",
        targetTab: "catalog",
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return res.json({ success: true, product: updatedProduct });
  } catch (err) {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0628\u0647\u200C\u0631\u0648\u0632\u0631\u0633\u0627\u0646\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647" });
  }
});
var CODE_STUDIO_KV_KEY = "gordiyeh_code_studio_requests_v1";
v1Router.get("/admin/code-studio/requests", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const items = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []);
  return res.json({ requests: items });
});
v1Router.delete("/admin/code-studio/requests/:id", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const id = String(req.params.id || "").trim();
  const existing = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []);
  const next = existing.filter((r) => r.id !== id);
  CommerceDB.setKvJson(CODE_STUDIO_KV_KEY, next);
  return res.json({ success: true, requests: next });
});
v1Router.patch("/admin/code-studio/requests/:id", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const id = String(req.params.id || "").trim();
  const status = req.body?.status === "APPLIED" ? "APPLIED" : "OPEN";
  const existing = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []);
  const next = existing.map((r) => r.id === id ? { ...r, status } : r);
  CommerceDB.setKvJson(CODE_STUDIO_KV_KEY, next);
  return res.json({ success: true, requests: next });
});
v1Router.post("/admin/code-studio/generate", async (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const rawPrompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const targetArea = typeof req.body?.targetArea === "string" ? req.body.targetArea.trim().slice(0, 80) : "storefront";
  const actionType = req.body?.actionType === "REMOVE" || req.body?.actionType === "MODIFY" ? req.body.actionType : "ADD";
  if (rawPrompt.length < 5 || rawPrompt.length > 3e3) {
    return res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u062A\u0648\u0636\u06CC\u062D \u062A\u063A\u06CC\u06CC\u0631 \u06CC\u0627 \u0628\u062E\u0634 \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u0631\u0627 \u0628\u06CC\u0646 \u06F5 \u062A\u0627 \u06F3\u06F0\u06F0\u06F0 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F." });
  }
  const areaFileMap = {
    storefront: ["src/components/StorefrontView.tsx", "src/components/storefront/StorefrontHeader.tsx", "src/utils/cmsStore.ts"],
    product: ["src/components/storefront/ProductDetailPage.tsx", "src/components/storefront/ProductCard.tsx"],
    checkout: ["src/components/storefront/CartAndCheckoutModal.tsx", "server/routes/v1Router.ts"],
    campaigns: ["src/components/CampaignSimulatorView.tsx", "src/mockData.ts"],
    suppliers: ["src/components/SuppliersView.tsx", "server/data/procurementSuppliers.ts"],
    cms: ["src/components/admin/VisualCmsStudio.tsx", "server/cmsApi.ts"],
    admin: ["src/components/Navigation.tsx", "src/App.tsx", "src/components/DailyBriefing.tsx"]
  };
  const suggestedFiles = areaFileMap[targetArea] || ["src/components/StorefrontView.tsx"];
  const client = getGenAI();
  let generated = null;
  if (client) {
    const sysInstruction = `\u0634\u0645\u0627 \u0645\u0639\u0645\u0627\u0631 \u0627\u0631\u0634\u062F React + TypeScript + Express \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0627\u06CC\u0646\u062A\u0631\u0646\u062A\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647 (GORDIYEH) \u0647\u0633\u062A\u06CC\u062F.
\u0633\u0627\u062E\u062A\u0627\u0631 \u0641\u0627\u06CC\u0644\u200C\u0647\u0627\u06CC \u0627\u0635\u0644\u06CC \u067E\u0631\u0648\u0698\u0647:
- \u0648\u06CC\u062A\u0631\u06CC\u0646 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647: src/components/StorefrontView.tsx, src/components/storefront/StorefrontHeader.tsx, src/components/storefront/ProductCard.tsx
- \u0635\u0641\u062D\u0647 \u0645\u062D\u0635\u0648\u0644 \u0648 \u0633\u0628\u062F \u062E\u0631\u06CC\u062F: src/components/storefront/ProductDetailPage.tsx, src/components/storefront/CartAndCheckoutModal.tsx
- \u067E\u0646\u0644 \u0645\u062F\u06CC\u0631\u06CC\u062A \u0648\u0631\u062F\u067E\u0631\u0633\u06CC (/admin): src/components/Navigation.tsx, src/App.tsx, src/components/DailyBriefing.tsx, src/components/admin/VisualCmsStudio.tsx
- \u0628\u062E\u0634\u200C\u0647\u0627\u06CC \u0639\u0645\u0644\u06CC\u0627\u062A: src/components/CampaignSimulatorView.tsx, src/components/SuppliersView.tsx, src/components/CatalogBrainView.tsx
- \u0627\u0633\u062A\u0627\u06CC\u0644 \u0648 \u062A\u0645: src/index.css (\u062A\u0648\u06A9\u0646\u200C\u0647\u0627\u06CC --bg-main, --bg-surface, --bg-card, --text-main, --text-muted, --accent-primary, --border-color \u0648 Tailwind v4 RTL)
- \u0628\u06A9\u200C\u0627\u0646\u062F: server/routes/v1Router.ts, server/cmsApi.ts

\u06A9\u0627\u0631\u0628\u0631 \u0645\u062F\u06CC\u0631 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u062A\u0648\u0636\u06CC\u062D \u062F\u0627\u062F\u0647 \u06A9\u0647 \u0686\u0647 \u0686\u06CC\u0632\u06CC \u0628\u0627\u06CC\u062F \u0628\u0647 \u0633\u0627\u06CC\u062A \u06CC\u0627 \u067E\u0646\u0644 \xAB\u0627\u0636\u0627\u0641\u0647\xBB\u060C \xAB\u06A9\u0645/\u062D\u0630\u0641\xBB \u06CC\u0627 \xAB\u0627\u0635\u0644\u0627\u062D\xBB \u0634\u0648\u062F.
\u0628\u0627\u06CC\u062F:
1) \u06CC\u06A9 \u062E\u0644\u0627\u0635\u0647 \u0641\u0646\u06CC \u062F\u0642\u06CC\u0642 \u0648 \u0634\u0641\u0627\u0641 \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC (summaryFa) \u0628\u062F\u0647\u06CC.
2) \u0641\u0627\u06CC\u0644\u200C\u0647\u0627\u06CC \u0645\u0631\u062A\u0628\u0637 (affectedFiles) \u0648 \u0645\u0631\u0627\u062D\u0644 \u067E\u06CC\u0627\u062F\u0647\u200C\u0633\u0627\u0632\u06CC (implementationSteps) \u0631\u0627 \u0644\u06CC\u0633\u062A \u06A9\u0646\u06CC.
3) \u06CC\u06A9 \u0642\u0637\u0639\u0647 \u06A9\u062F \u062A\u0645\u06CC\u0632 \u0648 \u0648\u0627\u0642\u0639\u06CC React/TypeScript (codeSnippet) \u0645\u0646\u0637\u0628\u0642 \u0628\u0631 \u062A\u0648\u06A9\u0646\u200C\u0647\u0627\u06CC CSS \u06AF\u064F\u0631\u062F\u06CC\u0647\u060C RTL \u0648 \u062F\u0633\u062A\u0631\u0633\u200C\u067E\u0630\u06CC\u0631\u06CC (ARIA) \u062A\u0648\u0644\u06CC\u062F \u06A9\u0646\u06CC.
4) \u0627\u06AF\u0631 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0645\u0631\u0628\u0648\u0637 \u0628\u0647 \u0627\u0641\u0632\u0648\u062F\u0646/\u062A\u063A\u06CC\u06CC\u0631 \u06CC\u06A9 \u0628\u062E\u0634 \u062F\u06CC\u062F\u0627\u0631\u06CC \u062F\u0631 \u0648\u06CC\u062A\u0631\u06CC\u0646 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0627\u0633\u062A\u060C \u062F\u0631 \u0641\u06CC\u0644\u062F liveSectionProposal \u06CC\u06A9 \u0633\u0627\u062E\u062A\u0627\u0631 \u0622\u0645\u0627\u062F\u0647 (title, subtitle, kind \u0627\u0632 \u0628\u06CC\u0646 callout|cards|checklist \u0648 items \u0628\u0627 2 \u062A\u0627 4 \u0645\u0648\u0631\u062F) \u0628\u0631\u06AF\u0631\u062F\u0627\u0646 \u062A\u0627 \u0645\u062F\u06CC\u0631 \u0628\u062A\u0648\u0627\u0646\u062F \u0628\u062F\u0648\u0646 \u06A9\u062F\u0646\u0648\u06CC\u0633\u06CC \u0648 \u0628\u0627 \u06CC\u06A9 \u06A9\u0644\u06CC\u06A9 \u0622\u0646 \u0631\u0627 \u0632\u0646\u062F\u0647 \u0631\u0648\u06CC \u0633\u0627\u06CC\u062A \u0645\u0646\u062A\u0634\u0631 \u06A9\u0646\u062F (\u0648\u06AF\u0631\u0646\u0647 liveSectionProposal \u0631\u0627 null \u0628\u06AF\u0630\u0627\u0631).`;
    for (const modelName of ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]) {
      try {
        const aiRes = await client.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `\u0646\u0627\u062D\u06CC\u0647 \u0647\u062F\u0641: ${targetArea}
\u0646\u0648\u0639 \u0627\u0642\u062F\u0627\u0645: ${actionType}
\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0645\u062F\u06CC\u0631:
${rawPrompt}`
                }
              ]
            }
          ],
          config: {
            systemInstruction: sysInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: import_genai.Type.OBJECT,
              properties: {
                summaryFa: { type: import_genai.Type.STRING },
                affectedFiles: { type: import_genai.Type.ARRAY, items: { type: import_genai.Type.STRING } },
                implementationSteps: { type: import_genai.Type.ARRAY, items: { type: import_genai.Type.STRING } },
                codeSnippet: { type: import_genai.Type.STRING },
                hasLiveSectionProposal: { type: import_genai.Type.BOOLEAN },
                liveSectionTitle: { type: import_genai.Type.STRING },
                liveSectionSubtitle: { type: import_genai.Type.STRING },
                liveSectionKind: { type: import_genai.Type.STRING },
                liveSectionCtaLabel: { type: import_genai.Type.STRING },
                liveSectionItems: {
                  type: import_genai.Type.ARRAY,
                  items: {
                    type: import_genai.Type.OBJECT,
                    properties: {
                      title: { type: import_genai.Type.STRING },
                      text: { type: import_genai.Type.STRING }
                    }
                  }
                }
              },
              required: ["summaryFa", "affectedFiles", "implementationSteps", "codeSnippet"]
            }
          }
        });
        const parsed = JSON.parse(aiRes.text || "{}");
        const kindVal = parsed.liveSectionKind === "cards" || parsed.liveSectionKind === "checklist" ? parsed.liveSectionKind : "callout";
        const liveProposal = parsed.hasLiveSectionProposal && parsed.liveSectionTitle ? {
          title: String(parsed.liveSectionTitle).slice(0, 120),
          subtitle: String(parsed.liveSectionSubtitle || "").slice(0, 240),
          kind: kindVal,
          ctaLabel: parsed.liveSectionCtaLabel ? String(parsed.liveSectionCtaLabel).slice(0, 60) : void 0,
          ctaUrl: "/catalog",
          items: Array.isArray(parsed.liveSectionItems) ? parsed.liveSectionItems.slice(0, 6).map((it) => ({
            title: String(it?.title || "\u0645\u0648\u0631\u062F"),
            text: String(it?.text || "")
          })) : []
        } : null;
        generated = {
          summaryFa: String(parsed.summaryFa || "\u0637\u0631\u062D \u067E\u06CC\u0627\u062F\u0647\u200C\u0633\u0627\u0632\u06CC \u0622\u0645\u0627\u062F\u0647 \u0634\u062F."),
          affectedFiles: Array.isArray(parsed.affectedFiles) && parsed.affectedFiles.length ? parsed.affectedFiles.map(String).slice(0, 8) : suggestedFiles,
          implementationSteps: Array.isArray(parsed.implementationSteps) ? parsed.implementationSteps.map(String).slice(0, 8) : [],
          codeSnippet: String(parsed.codeSnippet || ""),
          liveSectionProposal: liveProposal,
          source: modelName
        };
        break;
      } catch (err) {
        console.warn(`[CodeStudio] Model ${modelName} failed:`, err?.message || err);
      }
    }
  }
  if (!generated) {
    const cleanTitle = rawPrompt.split(/[\n.،]/)[0].trim().slice(0, 70) || "\u0628\u062E\u0634 \u0633\u0641\u0627\u0631\u0634\u06CC \u062C\u062F\u06CC\u062F";
    generated = {
      summaryFa: `\u0637\u0631\u062D ${actionType === "REMOVE" ? "\u062D\u0630\u0641/\u0633\u0627\u062F\u0647\u200C\u0633\u0627\u0632\u06CC" : actionType === "MODIFY" ? "\u0627\u0635\u0644\u0627\u062D" : "\u0627\u0641\u0632\u0648\u062F\u0646"} \u0628\u062E\u0634 \u0628\u0631\u0627\u06CC \u0646\u0627\u062D\u06CC\u0647 \xAB${targetArea}\xBB \u0622\u0645\u0627\u062F\u0647 \u0634\u062F. \u0627\u06AF\u0631 \u062A\u063A\u06CC\u06CC\u0631 \u0645\u0631\u0628\u0648\u0637 \u0628\u0647 \u0646\u0645\u0627\u06CC\u0634 \u062F\u0631 \u0648\u06CC\u062A\u0631\u06CC\u0646 \u0627\u0633\u062A \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0645\u0633\u062A\u0642\u06CC\u0645\u0627\u064B \u0628\u0627 \u062F\u06A9\u0645\u0647 \xAB\u0627\u0646\u062A\u0634\u0627\u0631 \u0632\u0646\u062F\u0647 \u0631\u0648\u06CC \u0648\u06CC\u062A\u0631\u06CC\u0646\xBB \u0641\u0639\u0627\u0644\u0634 \u06A9\u0646\u06CC\u062F\u060C \u06CC\u0627 \u06A9\u062F \u0622\u0645\u0627\u062F\u0647 \u0631\u0627 \u0628\u0631\u0627\u06CC \u0627\u0639\u0645\u0627\u0644 \u062F\u0627\u0626\u0645\u06CC \u062F\u0631 \u0633\u0648\u0631\u0633 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0646\u0645\u0627\u06CC\u06CC\u062F.`,
      affectedFiles: suggestedFiles,
      implementationSteps: [
        `\u0628\u0631\u0631\u0633\u06CC \u0648 \u0648\u06CC\u0631\u0627\u06CC\u0634 ${suggestedFiles[0]} \u0628\u0631 \u0627\u0633\u0627\u0633 \u0646\u06CC\u0627\u0632 \u0628\u06CC\u0627\u0646\u200C\u0634\u062F\u0647`,
        "\u0631\u0639\u0627\u06CC\u062A \u0645\u062A\u063A\u06CC\u0631\u0647\u0627\u06CC \u0631\u0646\u06AF\u06CC (--bg-surface, --text-main, --accent-primary) \u0648 \u0628\u0631\u0686\u0633\u0628\u200C\u0647\u0627\u06CC ARIA \u0628\u0631\u0627\u06CC \u062F\u0633\u062A\u0631\u0633\u200C\u067E\u0630\u06CC\u0631\u06CC",
        "\u0628\u0631\u0631\u0633\u06CC \u0628\u06CC\u0644\u062F (npm run build) \u0648 \u062A\u0627\u06CC\u067E\u200C\u0627\u0633\u06A9\u0631\u06CC\u067E\u062A (npm run lint)"
      ],
      codeSnippet: `// \u0646\u0645\u0648\u0646\u0647 \u0628\u062E\u0634 \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u06AF\u064F\u0631\u062F\u06CC\u0647 (RTL + \u062F\u0633\u062A\u0631\u0633\u200C\u067E\u0630\u06CC\u0631)
export function CustomFeatureSection() {
  return (
    <section
      aria-label="${cleanTitle.replace(/"/g, "'")}"
      className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-6 space-y-3 text-right"
    >
      <h2 className="text-lg font-bold text-[var(--text-main)]">${cleanTitle}</h2>
      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
        ${rawPrompt.slice(0, 220).replace(/\n/g, " ")}
      </p>
    </section>
  );
}`,
      liveSectionProposal: targetArea === "storefront" && actionType !== "REMOVE" ? {
        title: cleanTitle,
        subtitle: rawPrompt.slice(0, 180),
        kind: "callout",
        ctaLabel: "\u0645\u0634\u0627\u0647\u062F\u0647 \u0645\u062D\u0635\u0648\u0644\u0627\u062A",
        ctaUrl: "/catalog",
        items: [
          { title: "\u062A\u0648\u0636\u06CC\u062D \u0634\u0641\u0627\u0641", text: rawPrompt.slice(0, 140) }
        ]
      } : null,
      source: "sovereign-blueprint"
    };
  }
  const record = {
    id: `req_${Date.now()}_${import_crypto.default.randomBytes(3).toString("hex")}`,
    targetArea,
    actionType,
    prompt: rawPrompt,
    status: "OPEN",
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    ...generated
  };
  const existing = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []);
  const updatedList = [record, ...existing].slice(0, 40);
  CommerceDB.setKvJson(CODE_STUDIO_KV_KEY, updatedList);
  return res.json({ request: record, requests: updatedList });
});
var PLUGINS_KV_KEY = "gordiyeh_wp_plugins_v1";
var DEFAULT_WP_PLUGINS = [
  {
    id: "woocommerce-core",
    name: "WooCommerce Store Engine",
    nameFa: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633 \u06AF\u064F\u0631\u062F\u06CC\u0647 (\u0645\u062F\u06CC\u0631\u06CC\u062A \u06A9\u0627\u0644\u0627 \u0648 \u0627\u0646\u0628\u0627\u0631)",
    category: "STORE",
    version: "9.4.0",
    author: "\u062A\u06CC\u0645 \u0647\u0633\u062A\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u06CC\u06A9\u067E\u0627\u0631\u0686\u0647 \u0645\u062D\u0635\u0648\u0644\u0627\u062A\u060C \u0642\u06CC\u0645\u062A\u200C\u06AF\u0630\u0627\u0631\u06CC\u060C \u0645\u0648\u062C\u0648\u062F\u06CC\u060C \u0644\u06CC\u0633\u062A \u062A\u0648\u0642\u0641 \u0641\u0631\u0648\u0634 (Kill List) \u0648 \u0622\u0641\u0631\u0647\u0627\u06CC \u0686\u0646\u062F\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0628\u0627 \u0633\u0627\u062E\u062A\u0627\u0631 \u0648\u0648\u06A9\u0627\u0645\u0631\u0633.",
    enabled: true,
    settingsTab: "catalog"
  },
  {
    id: "elementor-builder",
    name: "Elementor Live Visual Builder",
    nameFa: "\u0635\u0641\u062D\u0647\u200C\u0633\u0627\u0632 \u062F\u06CC\u062F\u0627\u0631\u06CC \u0627\u0644\u0645\u0646\u062A\u0648\u0631",
    category: "BUILDER",
    version: "3.25.0",
    author: "\u062A\u06CC\u0645 \u0637\u0631\u0627\u062D\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u0648\u06CC\u0631\u0627\u06CC\u0634\u06AF\u0631 \u06A9\u0634\u06CC\u062F\u0646 \u0648 \u0686\u06CC\u062F\u0646 \u0648\u06CC\u062C\u062A\u200C\u0647\u0627 \u0628\u0627 \u067E\u06CC\u0634\u200C\u0646\u0645\u0627\u06CC\u0634 \u0632\u0646\u062F\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644\u060C \u062A\u0628\u0644\u062A \u0648 \u062F\u0633\u06A9\u062A\u0627\u067E \u0648 \u0627\u0646\u062A\u0634\u0627\u0631 \u0645\u0633\u062A\u0642\u06CC\u0645 \u062F\u0631 \u0648\u06CC\u062A\u0631\u06CC\u0646 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647.",
    enabled: true,
    settingsTab: "elementor"
  },
  {
    id: "rank-math-seo",
    name: "Rank Math SEO Pro",
    nameFa: "\u0627\u0641\u0632\u0648\u0646\u0647 \u0633\u0626\u0648 \u0631\u0646\u06A9 \u0645\u062B (Rank Math)",
    category: "SEO",
    version: "1.0.232",
    author: "\u062A\u06CC\u0645 \u0633\u0626\u0648 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u062A\u062D\u0644\u06CC\u0644 \u0644\u062D\u0638\u0647\u200C\u0627\u06CC \u06F1\u06F0\u06F0 \u0627\u0645\u062A\u06CC\u0627\u0632\u06CC \u0633\u0626\u0648\u060C \u0627\u0633\u06A9\u06CC\u0645\u0627 (Product/Article/FAQ)\u060C \u0646\u0642\u0634\u0647 \u0633\u0627\u06CC\u062A XML\u060C \u062A\u063A\u06CC\u06CC\u0631\u0645\u0633\u06CC\u0631 \u06F3\u06F0\u06F1 \u0648 \u067E\u06CC\u0634\u200C\u0646\u0645\u0627\u06CC\u0634 SERP \u06AF\u0648\u06AF\u0644.",
    enabled: true,
    settingsTab: "rank_math"
  },
  {
    id: "blind-accessibility",
    name: "Gordiyeh Blind & Screen-Reader A11y",
    nameFa: "\u062F\u0633\u062A\u0631\u0633\u200C\u067E\u0630\u06CC\u0631\u06CC \u0646\u0627\u0628\u06CC\u0646\u0627\u06CC\u0627\u0646 \u0648 \u06A9\u0645\u200C\u0628\u06CC\u0646\u0627\u06CC\u0627\u0646 (WCAG 2.1 + \u062E\u0648\u0627\u0646\u0634\u06AF\u0631 \u0635\u0648\u062A\u06CC)",
    category: "ACCESSIBILITY",
    version: "2.1.0",
    author: "\u062A\u06CC\u0645 \u062F\u0633\u062A\u0631\u0633\u200C\u067E\u0630\u06CC\u0631\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u0646\u0627\u0648\u0628\u0631\u06CC \u0635\u0641\u062D\u0647\u200C\u06A9\u0644\u06CC\u062F (Alt+A)\u060C \u062D\u0627\u0644\u062A \u06A9\u0646\u062A\u0631\u0627\u0633\u062A \u0628\u0627\u0644\u0627\u060C \u062F\u0631\u0634\u062A\u200C\u0646\u0645\u0627\u06CC\u06CC \u0645\u062A\u0646\u060C \u0628\u0631\u0686\u0633\u0628\u200C\u0647\u0627\u06CC \u06A9\u0627\u0645\u0644 \u0635\u0641\u062D\u0647\u200C\u062E\u0648\u0627\u0646 \u0648 \u062E\u0648\u0627\u0646\u0634\u06AF\u0631 \u0635\u0648\u062A\u06CC \u0641\u0627\u0631\u0633\u06CC.",
    enabled: true,
    settingsTab: "cms_appearance"
  },
  {
    id: "multi-ai-router",
    name: "Multi-Provider AI Router",
    nameFa: "\u0631\u0648\u062A\u0631 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u0686\u0646\u062F\u06AF\u0627\u0646\u0647 (Gemini / OpenAI / Claude / OpenRouter / Local)",
    category: "AI",
    version: "2.0.0",
    author: "\u0647\u0633\u062A\u0647 \u0647\u0648\u0634\u0645\u0646\u062F \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u0627\u0646\u062A\u062E\u0627\u0628 \u0647\u0645\u200C\u0632\u0645\u0627\u0646 \u0686\u0646\u062F \u0645\u0648\u062A\u0648\u0631 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC\u060C \u062A\u0639\u06CC\u06CC\u0646 \u0627\u0648\u0644\u0648\u06CC\u062A \u067E\u0634\u062A\u06CC\u0628\u0627\u0646 (Fallback) \u0648 \u062A\u062E\u0635\u06CC\u0635 \u0645\u0648\u062A\u0648\u0631 \u0645\u062C\u0632\u0627 \u0628\u0631\u0627\u06CC \u06AF\u0641\u062A\u06AF\u0648\u060C \u0633\u0626\u0648 \u0648 \u062A\u0648\u0644\u06CC\u062F \u06A9\u062F.",
    enabled: true,
    settingsTab: "settings"
  },
  {
    id: "autopilot-engine",
    name: "Autopilot & Policy Guardrails",
    nameFa: "\u0645\u0648\u062A\u0648\u0631 \u0627\u062A\u0648\u067E\u0627\u06CC\u0644\u0648\u062A \u0648 \u06AF\u0627\u0631\u062F\u0631\u06CC\u0644 \u0642\u0648\u0627\u0646\u06CC\u0646",
    category: "OPERATIONS",
    version: "3.1.0",
    author: "Commerce OS Core",
    descriptionFa: "\u0627\u062C\u0631\u0627\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u062A\u0635\u0645\u06CC\u0645\u200C\u0647\u0627\u06CC \u06A9\u0645\u200C\u0631\u06CC\u0633\u06A9 (\u062A\u063A\u06CC\u06CC\u0631 \u0642\u06CC\u0645\u062A \u062F\u0631 \u0645\u062D\u062F\u0648\u062F\u0647 \u0645\u062C\u0627\u0632\u060C \u0645\u0633\u06CC\u0631\u06CC\u0627\u0628\u06CC \u0627\u0646\u0628\u0627\u0631\u060C \u0633\u0648\u0626\u06CC\u0686 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646) \u0628\u0627 \u062A\u0648\u0642\u0641 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0645\u0648\u0627\u0631\u062F \u067E\u0631\u0631\u06CC\u0633\u06A9 \u062F\u0631 \u0635\u0641 \u0646\u0627\u0638\u0631.",
    enabled: true,
    settingsTab: "rules"
  },
  {
    id: "digikala-seller",
    name: "Digikala Seller Center Bridge",
    nameFa: "\u0627\u062A\u0635\u0627\u0644 \u067E\u0646\u0644 \u0641\u0631\u0648\u0634\u0646\u062F\u06AF\u0627\u0646 \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627",
    category: "MARKETPLACE",
    version: "1.4.2",
    author: "\u06AF\u064F\u0631\u062F\u06CC\u0647 \u0645\u0627\u0631\u06A9\u062A\u200C\u067E\u0644\u06CC\u0633",
    descriptionFa: "\u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC\u060C \u0646\u06AF\u0627\u0634\u062A \u062A\u0646\u0648\u0639 \u06A9\u0627\u0644\u0627 (Variant Mapping) \u0648 \u062F\u0631\u06CC\u0627\u0641\u062A \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u200C\u06A9\u0627\u0644\u0627.",
    enabled: true,
    requiredEnvVars: ["DIGIKALA_SELLER_API_KEY"],
    settingsTab: "settings"
  },
  {
    id: "torob-emalls-feed",
    name: "Torob & Emalls Price Feed",
    nameFa: "\u062E\u0648\u0631\u0627\u06A9 \u0642\u06CC\u0645\u062A \u0632\u0646\u062F\u0647 \u062A\u0631\u0628 \u0648 \u0627\u06CC\u0645\u0627\u0644\u0632",
    category: "MARKETPLACE",
    version: "1.8.0",
    author: "\u06AF\u064F\u0631\u062F\u06CC\u0647 \u0645\u0627\u0631\u06A9\u062A\u200C\u067E\u0644\u06CC\u0633",
    descriptionFa: "\u062A\u0648\u0644\u06CC\u062F \u062E\u0648\u0631\u0627\u06A9 \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0648 \u067E\u0627\u06CC\u0634 \u0627\u062E\u062A\u0644\u0627\u0641 \u0642\u06CC\u0645\u062A \u0628\u0627 \u0645\u06CC\u0627\u0646\u0647 \u0628\u0627\u0632\u0627\u0631 \u062A\u0631\u0628.",
    enabled: true,
    settingsTab: "settings"
  },
  {
    id: "sms-gateway",
    name: "Iranian SMS OTP Gateway",
    nameFa: "\u062F\u0631\u06AF\u0627\u0647 \u067E\u06CC\u0627\u0645\u06A9 \u0627\u062D\u0631\u0627\u0632 \u0647\u0648\u06CC\u062A (SMS.ir / \u06A9\u0627\u0648\u0647\u200C\u0646\u06AF\u0627\u0631 / \u0645\u0644\u06CC\u200C\u067E\u06CC\u0627\u0645\u06A9)",
    category: "OPERATIONS",
    version: "2.3.0",
    author: "\u0647\u0633\u062A\u0647 \u0627\u0631\u062A\u0628\u0627\u0637\u0627\u062A \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u0627\u0631\u0633\u0627\u0644 \u06A9\u062F \u062A\u0627\u06CC\u06CC\u062F \u0648\u0631\u0648\u062F\u060C \u0627\u0637\u0644\u0627\u0639\u200C\u0631\u0633\u0627\u0646\u06CC \u0648\u0636\u0639\u06CC\u062A \u0633\u0641\u0627\u0631\u0634 \u0648 \u067E\u06CC\u0627\u0645\u06A9\u200C\u0647\u0627\u06CC \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0633\u0628\u062F \u062E\u0631\u06CC\u062F.",
    enabled: true,
    requiredEnvVars: ["SMSIR_API_KEY"],
    settingsTab: "settings"
  },
  {
    id: "payment-gateway",
    name: "Shaparak Payment Gateway",
    nameFa: "\u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u0627\u067E\u0631\u06A9\u06CC (\u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 / \u0632\u06CC\u0628\u0627\u0644 / \u0622\u06CC\u062F\u06CC\u200C\u067E\u06CC)",
    category: "STORE",
    version: "2.6.0",
    author: "\u0647\u0633\u062A\u0647 \u0645\u0627\u0644\u06CC \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u062A\u0627\u06CC\u06CC\u062F \u0627\u0645\u0646 \u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0647\u0627\u06CC \u0628\u0627\u0646\u06A9\u06CC \u0628\u0627 \u0628\u0631\u0631\u0633\u06CC \u0627\u0645\u0636\u0627\u06CC \u0633\u0631\u0648\u0631 \u0648 \u06A9\u0644\u06CC\u062F \u06CC\u06A9\u062A\u0627\u06CC \u062C\u0644\u0648\u06AF\u06CC\u0631\u06CC \u0627\u0632 \u062A\u0631\u0627\u06A9\u0646\u0634 \u062A\u06A9\u0631\u0627\u0631\u06CC.",
    enabled: true,
    requiredEnvVars: ["ZARINPAL_MERCHANT_ID"],
    settingsTab: "settings"
  },
  {
    id: "social-autopublish",
    name: "Social Channels Auto-Publisher",
    nameFa: "\u0627\u0646\u062A\u0634\u0627\u0631 \u062E\u0648\u062F\u06A9\u0627\u0631 \u062F\u0631 \u062A\u0644\u06AF\u0631\u0627\u0645\u060C \u0628\u0644\u0647\u060C \u0627\u06CC\u062A\u0627 \u0648 \u0627\u06CC\u0646\u0633\u062A\u0627\u06AF\u0631\u0627\u0645",
    category: "MARKETPLACE",
    version: "1.5.0",
    author: "\u062A\u06CC\u0645 \u0645\u062D\u062A\u0648\u0627 \u06AF\u064F\u0631\u062F\u06CC\u0647",
    descriptionFa: "\u0632\u0645\u0627\u0646\u200C\u0628\u0646\u062F\u06CC \u0648 \u0627\u0631\u0633\u0627\u0644 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0646\u0648\u0634\u062A\u0647\u200C\u0647\u0627\u06CC \u062A\u0627\u0632\u0647 \u0648 \u0645\u0639\u0631\u0641\u06CC \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0628\u0647 \u06A9\u0627\u0646\u0627\u0644\u200C\u0647\u0627\u06CC \u067E\u06CC\u0627\u0645\u200C\u0631\u0633\u0627\u0646.",
    enabled: true,
    settingsTab: "settings"
  }
];
function getPluginsWithServerFlags() {
  const saved = CommerceDB.getKvJson(PLUGINS_KV_KEY, []);
  const savedMap = new Map(saved.map((p) => [p.id, Boolean(p.enabled)]));
  return DEFAULT_WP_PLUGINS.map((def) => ({
    ...def,
    enabled: savedMap.has(def.id) ? Boolean(savedMap.get(def.id)) : def.enabled
  }));
}
v1Router.get("/admin/plugins", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const plugins = getPluginsWithServerFlags().map((p) => ({
    ...p,
    envConfigured: p.requiredEnvVars ? p.requiredEnvVars.every((key) => Boolean(process.env[key] && String(process.env[key]).trim())) : true
  }));
  return res.json({ plugins });
});
v1Router.put("/admin/plugins", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const current = getPluginsWithServerFlags();
  const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
  const bulkList = Array.isArray(req.body?.plugins) ? req.body.plugins : null;
  let next = current;
  if (bulkList) {
    const map = /* @__PURE__ */ new Map();
    for (const item of bulkList) {
      if (item && typeof item.id === "string") {
        map.set(item.id, Boolean(item.enabled));
      }
    }
    next = current.map((p) => map.has(p.id) ? { ...p, enabled: Boolean(map.get(p.id)) } : p);
  } else if (id) {
    const enabled = Boolean(req.body?.enabled);
    next = current.map((p) => p.id === id ? { ...p, enabled } : p);
  }
  CommerceDB.setKvJson(
    PLUGINS_KV_KEY,
    next.map((p) => ({ id: p.id, enabled: p.enabled }))
  );
  return res.json({
    success: true,
    plugins: next.map((p) => ({
      ...p,
      envConfigured: p.requiredEnvVars ? p.requiredEnvVars.every((key) => Boolean(process.env[key] && String(process.env[key]).trim())) : true
    }))
  });
});
var AI_PROVIDERS_KV_KEY = "gordiyeh_ai_providers_v1";
var AI_PROVIDER_CATALOG = [
  {
    id: "gemini",
    name: "Google Gemini",
    nameFa: "\u06AF\u0648\u06AF\u0644 \u062C\u0645\u06CC\u0646\u0627\u06CC (Gemini)",
    envVarName: "GEMINI_API_KEY",
    models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"],
    defaultModel: "gemini-4-hydrogen",
    regionNote: "\u0633\u0631\u06CC\u0639 \u0628\u0631\u0627\u06CC \u062A\u062D\u0644\u06CC\u0644 \u0641\u0627\u0631\u0633\u06CC\u060C \u062A\u0648\u0644\u06CC\u062F \u06A9\u062F \u0648 JSON \u0633\u0627\u062E\u062A\u0627\u0631\u06CC\u0627\u0641\u062A\u0647 (\u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u0627\u06CC\u0646\u062A\u0631\u0646\u062A \u0628\u06CC\u0646\u200C\u0627\u0644\u0645\u0644\u0644)"
  },
  {
    id: "openai",
    name: "OpenAI GPT",
    nameFa: "\u0627\u0648\u067E\u0646\u200C\u0627\u06CC\u200C\u0622\u06CC (GPT-4o / GPT-4.1)",
    envVarName: "OPENAI_API_KEY",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
    defaultModel: "gpt-4o-mini",
    regionNote: "\u0645\u0646\u0627\u0633\u0628 \u0646\u06AF\u0627\u0631\u0634 \u0645\u062D\u0635\u0648\u0644\u060C \u0628\u0627\u0632\u0627\u0631\u06CC\u0627\u0628\u06CC \u0648 \u0627\u0633\u062A\u062F\u0644\u0627\u0644 \u0686\u0646\u062F\u0645\u0631\u062D\u0644\u0647\u200C\u0627\u06CC"
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    nameFa: "\u06A9\u0644\u0648\u062F (Claude Sonnet / Haiku)",
    envVarName: "ANTHROPIC_API_KEY",
    models: ["claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
    defaultModel: "claude-3-7-sonnet-latest",
    regionNote: "\u0644\u062D\u0646 \u0637\u0628\u06CC\u0639\u06CC \u0641\u0627\u0631\u0633\u06CC \u0648 \u0648\u06CC\u0631\u0627\u06CC\u0634 \u062F\u0642\u06CC\u0642 \u06A9\u062F\u0647\u0627\u06CC React/TypeScript"
  },
  {
    id: "openrouter",
    name: "OpenRouter Hub",
    nameFa: "\u0627\u0648\u067E\u0646\u200C\u0631\u0648\u062A\u0631 (\u062F\u0633\u062A\u0631\u0633\u06CC \u06CC\u06A9\u062C\u0627 \u0628\u0647 \u0686\u0646\u062F \u0645\u062F\u0644)",
    envVarName: "OPENROUTER_API_KEY",
    models: ["google/gemini-2.5-flash", "openai/gpt-4o-mini", "anthropic/claude-3.5-sonnet"],
    defaultModel: "google/gemini-2.5-flash",
    regionNote: "\u0645\u0633\u06CC\u0631 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646 \u0628\u0631\u0627\u06CC \u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0635\u062F\u0647\u0627 \u0645\u062F\u0644 \u0628\u0627 \u06CC\u06A9 \u06A9\u0644\u06CC\u062F \u0633\u0631\u0648\u0631\u06CC"
  },
  {
    id: "local_openai",
    name: "Local / National AI (Ollama / vLLM)",
    nameFa: "\u0645\u062F\u0644 \u0645\u062D\u0644\u06CC / \u0634\u0628\u06A9\u0647 \u0645\u0644\u06CC (Ollama / \u0633\u0631\u0648\u0631 \u062F\u0627\u062E\u0644\u06CC)",
    envVarName: "LOCAL_AI_BASE_URL",
    models: ["qwen2.5:14b", "llama3.3", "gemma3:12b"],
    defaultModel: "qwen2.5:14b",
    regionNote: "\u0627\u062C\u0631\u0627\u06CC \u06F1\u06F0\u06F0\u066A \u062F\u0631\u0648\u0646 \u0634\u0628\u06A9\u0647 \u0645\u0644\u06CC \u06CC\u0627 \u0633\u0631\u0648\u0631 \u0634\u062E\u0635\u06CC \u0628\u062F\u0648\u0646 \u0648\u0627\u0628\u0633\u062A\u06AF\u06CC \u0628\u0647 \u0627\u06CC\u0646\u062A\u0631\u0646\u062A \u0628\u06CC\u0646\u200C\u0627\u0644\u0645\u0644\u0644"
  }
];
var DEFAULT_AI_ROUTING = {
  enabledProviderIds: ["gemini", "openai", "local_openai"],
  priorityOrder: ["gemini", "openai", "anthropic", "openrouter", "local_openai"],
  selectedModels: {
    gemini: "gemini-4-hydrogen",
    openai: "gpt-4o-mini",
    anthropic: "claude-3-7-sonnet-latest",
    openrouter: "google/gemini-2.5-flash",
    local_openai: "qwen2.5:14b"
  },
  taskRouting: {
    chat: ["gemini", "openai", "local_openai"],
    content: ["gemini", "anthropic", "openai"],
    seo: ["gemini", "openai"],
    code_studio: ["gemini", "anthropic", "openai"]
  },
  fallbackToLocalHeuristic: true
};
function getAiRoutingSnapshot() {
  const validIds = new Set(AI_PROVIDER_CATALOG.map((p) => p.id));
  const saved = CommerceDB.getKvJson(AI_PROVIDERS_KV_KEY, DEFAULT_AI_ROUTING);
  const priorityOrder = Array.isArray(saved.priorityOrder) ? [
    ...saved.priorityOrder.filter((id) => validIds.has(id)),
    ...AI_PROVIDER_CATALOG.map((p) => p.id).filter((id) => !saved.priorityOrder?.includes(id))
  ] : DEFAULT_AI_ROUTING.priorityOrder;
  const enabledProviderIds = Array.isArray(saved.enabledProviderIds) ? saved.enabledProviderIds.filter((id) => validIds.has(id)) : DEFAULT_AI_ROUTING.enabledProviderIds;
  const selectedModels = { ...DEFAULT_AI_ROUTING.selectedModels };
  if (saved.selectedModels && typeof saved.selectedModels === "object") {
    for (const def of AI_PROVIDER_CATALOG) {
      const m = saved.selectedModels[def.id];
      if (typeof m === "string" && def.models.includes(m)) {
        selectedModels[def.id] = m;
      }
    }
  }
  const normalizeTaskList = (raw, fallback) => Array.isArray(raw) ? raw.filter((id) => typeof id === "string" && validIds.has(id)) : fallback;
  const config = {
    enabledProviderIds,
    priorityOrder,
    selectedModels,
    taskRouting: {
      chat: normalizeTaskList(saved.taskRouting?.chat, DEFAULT_AI_ROUTING.taskRouting.chat),
      content: normalizeTaskList(saved.taskRouting?.content, DEFAULT_AI_ROUTING.taskRouting.content),
      seo: normalizeTaskList(saved.taskRouting?.seo, DEFAULT_AI_ROUTING.taskRouting.seo),
      code_studio: normalizeTaskList(saved.taskRouting?.code_studio, DEFAULT_AI_ROUTING.taskRouting.code_studio)
    },
    fallbackToLocalHeuristic: typeof saved.fallbackToLocalHeuristic === "boolean" ? saved.fallbackToLocalHeuristic : DEFAULT_AI_ROUTING.fallbackToLocalHeuristic
  };
  const providers = priorityOrder.map((id) => {
    const def = AI_PROVIDER_CATALOG.find((p) => p.id === id);
    const configured = Boolean(process.env[def.envVarName] && String(process.env[def.envVarName]).trim());
    return {
      ...def,
      configured,
      enabled: config.enabledProviderIds.includes(def.id),
      selectedModel: config.selectedModels[def.id] || def.defaultModel
    };
  });
  return { config, providers };
}
v1Router.get("/admin/ai-providers", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  return res.json(getAiRoutingSnapshot());
});
v1Router.put("/admin/ai-providers", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const validIds = new Set(AI_PROVIDER_CATALOG.map((p) => p.id));
  const body = req.body || {};
  const enabledProviderIds = Array.isArray(body.enabledProviderIds) ? Array.from(
    new Set(
      body.enabledProviderIds.filter((id) => typeof id === "string" && validIds.has(id))
    )
  ) : DEFAULT_AI_ROUTING.enabledProviderIds;
  const rawPriority = Array.isArray(body.priorityOrder) ? body.priorityOrder.filter((id) => typeof id === "string" && validIds.has(id)) : DEFAULT_AI_ROUTING.priorityOrder;
  const priorityOrder = Array.from(
    /* @__PURE__ */ new Set([...rawPriority, ...AI_PROVIDER_CATALOG.map((p) => p.id)])
  );
  const selectedModels = { ...DEFAULT_AI_ROUTING.selectedModels };
  if (body.selectedModels && typeof body.selectedModels === "object") {
    for (const def of AI_PROVIDER_CATALOG) {
      const m = body.selectedModels[def.id];
      if (typeof m === "string" && def.models.includes(m)) {
        selectedModels[def.id] = m;
      }
    }
  }
  const normalizeTaskList = (raw, fallback) => Array.isArray(raw) ? Array.from(new Set(raw.filter((id) => typeof id === "string" && validIds.has(id)))) : fallback;
  const nextConfig = {
    enabledProviderIds,
    priorityOrder,
    selectedModels,
    taskRouting: {
      chat: normalizeTaskList(body.taskRouting?.chat, DEFAULT_AI_ROUTING.taskRouting.chat),
      content: normalizeTaskList(body.taskRouting?.content, DEFAULT_AI_ROUTING.taskRouting.content),
      seo: normalizeTaskList(body.taskRouting?.seo, DEFAULT_AI_ROUTING.taskRouting.seo),
      code_studio: normalizeTaskList(body.taskRouting?.code_studio, DEFAULT_AI_ROUTING.taskRouting.code_studio)
    },
    fallbackToLocalHeuristic: typeof body.fallbackToLocalHeuristic === "boolean" ? body.fallbackToLocalHeuristic : true
  };
  CommerceDB.setKvJson(AI_PROVIDERS_KV_KEY, nextConfig);
  return res.json({ success: true, ...getAiRoutingSnapshot() });
});
var RANK_MATH_KV_KEY = "gordiyeh_rank_math_v1";
var DEFAULT_RANK_MATH_CONFIG = {
  modules: {
    sitemap: true,
    productSchema: true,
    articleSchema: true,
    redirections: true,
    imageSeo: true,
    instantIndexing: true,
    breadcrumbs: true,
    monitor404: true
  },
  titlesMeta: {
    separator: "|",
    siteTitle: "\u06AF\u064F\u0631\u062F\u06CC\u0647",
    homepageSeoTitle: "\u06AF\u064F\u0631\u062F\u06CC\u0647 | \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0631\u0627\u06CC \u062E\u0627\u0646\u0647\u060C \u0633\u0641\u0631 \u0648 \u0628\u0627\u0634\u06AF\u0627\u0647",
    homepageMetaDescription: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06AF\u062C\u062A\u200C\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u0628\u0627 \u062A\u0648\u0636\u06CC\u062D \u0635\u0627\u062F\u0642\u0627\u0646\u0647\u060C \u062C\u062F\u0648\u0644 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u06A9\u0627\u0631\u0628\u0631\u062F \u0648 \u0634\u0631\u0627\u06CC\u0637 \u0634\u0641\u0627\u0641 \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u062D\u0635\u0648\u0644.",
    defaultNoindexArchives: true,
    addTrailingSlash: false,
    autoAltFromTitle: true
  },
  redirects: [
    {
      id: "rm_redir_1",
      source: "/shop",
      target: "/catalog",
      statusCode: 301,
      enabled: true,
      hits: 42
    },
    {
      id: "rm_redir_2",
      source: "/mag",
      target: "/blog",
      statusCode: 301,
      enabled: true,
      hits: 19
    }
  ]
};
v1Router.get("/admin/rank-math", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const saved = CommerceDB.getKvJson(RANK_MATH_KV_KEY, DEFAULT_RANK_MATH_CONFIG);
  const config = {
    modules: { ...DEFAULT_RANK_MATH_CONFIG.modules, ...saved.modules || {} },
    titlesMeta: { ...DEFAULT_RANK_MATH_CONFIG.titlesMeta, ...saved.titlesMeta || {} },
    redirects: Array.isArray(saved.redirects) ? saved.redirects : DEFAULT_RANK_MATH_CONFIG.redirects
  };
  return res.json({ config });
});
v1Router.put("/admin/rank-math", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const current = CommerceDB.getKvJson(RANK_MATH_KV_KEY, DEFAULT_RANK_MATH_CONFIG);
  const body = req.body || {};
  const next = {
    modules: {
      ...DEFAULT_RANK_MATH_CONFIG.modules,
      ...current.modules || {},
      ...body.modules && typeof body.modules === "object" ? body.modules : {}
    },
    titlesMeta: {
      ...DEFAULT_RANK_MATH_CONFIG.titlesMeta,
      ...current.titlesMeta || {},
      ...body.titlesMeta && typeof body.titlesMeta === "object" ? body.titlesMeta : {}
    },
    redirects: Array.isArray(body.redirects) ? body.redirects.filter((r) => r && typeof r.source === "string" && typeof r.target === "string").slice(0, 100).map((r) => ({
      id: String(r.id || `rm_${Date.now()}_${import_crypto.default.randomBytes(2).toString("hex")}`),
      source: r.source.startsWith("/") ? r.source.trim() : `/${r.source.trim()}`,
      target: r.target.startsWith("/") || r.target.startsWith("https://") ? r.target.trim() : `/${r.target.trim()}`,
      statusCode: r.statusCode === 302 || r.statusCode === 307 ? r.statusCode : 301,
      enabled: Boolean(r.enabled ?? true),
      hits: Number(r.hits || 0)
    })) : Array.isArray(current.redirects) ? current.redirects : DEFAULT_RANK_MATH_CONFIG.redirects
  };
  CommerceDB.setKvJson(RANK_MATH_KV_KEY, next);
  return res.json({ success: true, config: next });
});
v1Router.post("/admin/suppliers", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const body = req.body || {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2) {
    return res.status(400).json({ error: "\u0646\u0627\u0645 \u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F2 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F." });
  }
  const supplier = {
    id: typeof body.id === "string" && body.id.trim() ? body.id.trim() : `sup_${Date.now()}`,
    name,
    code: typeof body.code === "string" && body.code.trim() ? body.code.trim().toUpperCase() : `SUP-${Math.floor(100 + Math.random() * 900)}`,
    rating: Number(body.rating) || 4.5,
    fulfillmentRate: Number(body.fulfillmentRate) || 95,
    stockAccuracy: Number(body.stockAccuracy) || 94,
    avgDispatchHours: Number(body.avgDispatchHours) || 12,
    returnRate: Number(body.returnRate) || 2,
    complaintRate: Number(body.complaintRate) || 1,
    priceCompetitiveness: Number(body.priceCompetitiveness) || 85,
    status: body.status === "LIMITED" || body.status === "BLACK_LISTED" ? body.status : "ACTIVE",
    categories: Array.isArray(body.categories) ? body.categories.map(String) : ["\u0639\u0645\u0648\u0645\u06CC"],
    failureRate: Number(body.failureRate) || 2,
    phone: typeof body.phone === "string" ? body.phone.trim() : "",
    website: typeof body.website === "string" ? body.website.trim() : "",
    notes: typeof body.notes === "string" ? body.notes.trim() : ""
  };
  CommerceDB.saveSupplier(supplier);
  return res.status(201).json({ success: true, supplier, suppliers: CommerceDB.getSuppliers() });
});
v1Router.put("/admin/suppliers/:id", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const existing = CommerceDB.getSuppliers().find((s) => s.id === req.params.id);
  if (!existing) {
    return res.status(404).json({ error: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
  }
  const updated = { ...existing, ...req.body, id: existing.id };
  CommerceDB.saveSupplier(updated);
  return res.json({ success: true, supplier: updated });
});
v1Router.post("/admin/campaigns", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const body = req.body || {};
  const nameFa = typeof body.nameFa === "string" ? body.nameFa.trim() : "";
  if (nameFa.length < 2) {
    return res.status(400).json({ error: "\u0639\u0646\u0648\u0627\u0646 \u06A9\u0645\u067E\u06CC\u0646 \u06CC\u0627 \u0631\u0648\u06CC\u062F\u0627\u062F \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
  }
  const event = {
    id: typeof body.id === "string" && body.id.trim() ? body.id.trim() : `evt_${Date.now()}`,
    name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : nameFa,
    nameFa,
    dateStr: typeof body.dateStr === "string" && body.dateStr.trim() ? body.dateStr.trim() : "\u06F1\u06F4\u06F0\u06F5/\u06F1\u06F0/\u06F0\u06F1",
    daysRemaining: Number.isFinite(Number(body.daysRemaining)) ? Number(body.daysRemaining) : 14,
    icon: typeof body.icon === "string" && body.icon.trim() ? body.icon.trim() : "\u2605",
    readinessScore: Math.min(100, Math.max(0, Number(body.readinessScore) || 70)),
    missingItems: Array.isArray(body.missingItems) ? body.missingItems.map(String).filter(Boolean) : ["\u0628\u0631\u0631\u0633\u06CC \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0644\u0627\u0647\u0627\u06CC \u0628\u0631\u0646\u062F\u0647 \u067E\u06CC\u0634 \u0627\u0632 \u0634\u0631\u0648\u0639 \u06A9\u0645\u067E\u06CC\u0646"],
    activeCampaignsCount: Number(body.activeCampaignsCount) || 1,
    targetRevenue: Number(body.targetRevenue) || 5e7,
    suggestedAction: typeof body.suggestedAction === "string" && body.suggestedAction.trim() ? body.suggestedAction.trim() : "\u0627\u062C\u0631\u0627\u06CC \u062A\u062E\u0641\u06CC\u0641 \u067E\u0644\u0647\u200C\u0627\u06CC \u06CC\u0627 \u0628\u0627\u0646\u062F\u0644 \u0647\u0648\u0634\u0645\u0646\u062F \u0628\u0627 \u062D\u0641\u0638 \u06A9\u0641 \u0645\u0627\u0631\u062C\u06CC\u0646 \u06F1\u06F8\u066A"
  };
  CommerceDB.saveCalendarEvent(event);
  return res.status(201).json({ success: true, event, events: CommerceDB.getCalendarEvents() });
});
v1Router.get("/customer/orders", async (req, res) => {
  try {
    const rawPhone = String(req.query.phone || "").trim();
    const phone = normalizeSupportPhone(rawPhone);
    if (!phone) {
      return res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0645\u0648\u0628\u0627\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const isAdmin = isAdminRequest(req);
    if (!isAdmin) {
      const access = checkPhoneAccess(req, phone);
      if (!access.allowed) {
        return res.status(401).json({
          error: "\u0628\u0631\u0627\u06CC \u0645\u0634\u0627\u0647\u062F\u0647 \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627\u06CC \u0627\u06CC\u0646 \u0634\u0645\u0627\u0631\u0647\u060C \u0627\u0628\u062A\u062F\u0627 \u0648\u0627\u0631\u062F \u062D\u0633\u0627\u0628 \u062E\u0648\u062F \u0634\u0648\u06CC\u062F.",
          code: "CUSTOMER_AUTH_REQUIRED"
        });
      }
    }
    const allOrders = await commerceRepo.orders.getOrders();
    const isVerified = isAdmin || isVerifiedCustomerAuthorized(req, phone);
    const matching = allOrders.filter((o) => normalizeSupportPhone(String(o.phone || "")) === phone).map((o) => isAdmin ? o : sanitizeOrderForPublic(o, isVerified));
    return res.json({ success: true, orders: matching });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u0644\u06CC\u0633\u062A \u0633\u0641\u0627\u0631\u0634\u200C\u0647\u0627" });
  }
});
v1Router.post("/newsletter/subscribe", (req, res) => {
  try {
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!rawEmail || !isValidEmail(rawEmail)) {
      return res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0646\u0634\u0627\u0646\u06CC \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
    }
    const list = CommerceDB.getKvJson("newsletter_subscribers_v1", []);
    const exists = Array.isArray(list) && list.some((entry) => entry.email === rawEmail);
    if (!exists) {
      const next = [
        ...(Array.isArray(list) ? list : []).slice(-999),
        { email: rawEmail, subscribedAt: (/* @__PURE__ */ new Date()).toISOString() }
      ];
      CommerceDB.setKvJson("newsletter_subscribers_v1", next);
    }
    return res.status(201).json({
      success: true,
      alreadySubscribed: exists,
      message: exists ? "\u0627\u06CC\u0645\u06CC\u0644 \u0634\u0645\u0627 \u067E\u06CC\u0634\u200C\u062A\u0631 \u062F\u0631 \u062E\u0628\u0631\u0646\u0627\u0645\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A." : "\u0627\u06CC\u0645\u06CC\u0644 \u0634\u0645\u0627 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062F\u0631 \u062E\u0628\u0631\u0646\u0627\u0645\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647 \u062B\u0628\u062A \u0634\u062F."
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u0627\u06CC\u0645\u06CC\u0644 \u062E\u0628\u0631\u0646\u0627\u0645\u0647" });
  }
});
v1Router.post("/contact", (req, res) => {
  try {
    const body = req.body || {};
    const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 120) : "";
    const department = typeof body.department === "string" ? body.department.trim().slice(0, 40) : "general";
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2e3) : "";
    const contact = typeof body.contact === "string" ? body.contact.trim().slice(0, 120) : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (subject.length < 2) {
      return res.status(400).json({ error: "\u0645\u0648\u0636\u0648\u0639 \u067E\u06CC\u0627\u0645 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F2 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F." });
    }
    if (message.length < 5) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u06CC\u0627\u0645 \u0628\u0633\u06CC\u0627\u0631 \u06A9\u0648\u062A\u0627\u0647 \u0627\u0633\u062A\u061B \u0644\u0637\u0641\u0627\u064B \u062C\u0632\u0626\u06CC\u0627\u062A \u0628\u06CC\u0634\u062A\u0631\u06CC \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F." });
    }
    if (containsProfanityOrAbuse(`${subject} ${message} ${name}`)) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u062D\u0627\u0648\u06CC \u0639\u0628\u0627\u0631\u0627\u062A \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u0627\u0633\u062A." });
    }
    if (contact && contact.includes("@") && !isValidEmail(contact)) {
      return res.status(400).json({ error: "\u0641\u0631\u0645\u062A \u0627\u06CC\u0645\u06CC\u0644 \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    }
    const ticketNumber = `TKT-${import_crypto.default.randomInt(1e4, 1e5)}`;
    const ticket = {
      id: `tkt_${Date.now()}_${import_crypto.default.randomUUID().slice(0, 6)}`,
      ticketNumber,
      department,
      subject,
      message,
      contact: contact || void 0,
      name: name || void 0,
      status: "OPEN",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const existing = CommerceDB.getKvJson("contact_tickets_v1", []);
    const next = [ticket, ...Array.isArray(existing) ? existing : []].slice(0, 500);
    CommerceDB.setKvJson("contact_tickets_v1", next);
    return res.status(201).json({
      success: true,
      ticketNumber,
      ticket,
      message: `\u067E\u06CC\u0627\u0645 \u0634\u0645\u0627 \u0628\u0627 \u06A9\u062F \u067E\u06CC\u06AF\u06CC\u0631\u06CC ${ticketNumber} \u062B\u0628\u062A \u0634\u062F \u0648 \u062F\u0631 \u0633\u0627\u0639\u0627\u062A \u06A9\u0627\u0631\u06CC \u0628\u0631\u0631\u0633\u06CC \u0645\u06CC\u200C\u0634\u0648\u062F.`
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u067E\u06CC\u0627\u0645 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC" });
  }
});
v1Router.get("/admin/suppliers/sourced", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  return res.json({ success: true, items: SOURCED_SUPPLIERS_DATA });
});
v1Router.get("/admin/tickets", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const tickets = CommerceDB.getKvJson("contact_tickets_v1", []);
  return res.json({ success: true, tickets: Array.isArray(tickets) ? tickets : [] });
});
v1Router.patch("/admin/tickets/:id", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const ticketId = String(req.params.id || "").trim();
  const body = req.body || {};
  const allowedStatuses = /* @__PURE__ */ new Set(["OPEN", "IN_PROGRESS", "RESOLVED"]);
  const nextStatus = typeof body.status === "string" && allowedStatuses.has(body.status) ? body.status : void 0;
  const adminReply = typeof body.adminReply === "string" ? body.adminReply.trim().slice(0, 1500) : void 0;
  const existing = CommerceDB.getKvJson("contact_tickets_v1", []);
  const list = Array.isArray(existing) ? existing : [];
  const idx = list.findIndex((t) => t.id === ticketId || t.ticketNumber === ticketId);
  if (idx === -1) {
    return res.status(404).json({ error: "\u062A\u06CC\u06A9\u062A \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
  }
  const updated = {
    ...list[idx],
    ...nextStatus ? { status: nextStatus } : {},
    ...adminReply !== void 0 ? { adminReply, repliedAt: (/* @__PURE__ */ new Date()).toISOString() } : {}
  };
  const nextList = [...list];
  nextList[idx] = updated;
  CommerceDB.setKvJson("contact_tickets_v1", nextList);
  return res.json({ success: true, ticket: updated });
});
v1Router.get("/contact/track/:ticketNumber", (req, res) => {
  const code = String(req.params.ticketNumber || "").trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ error: "\u06A9\u062F \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
  }
  const existing = CommerceDB.getKvJson("contact_tickets_v1", []);
  const found = Array.isArray(existing) ? existing.find((t) => String(t.ticketNumber || "").toUpperCase() === code) : null;
  if (!found) {
    return res.status(404).json({ error: "\u062A\u06CC\u06A9\u062A\u06CC \u0628\u0627 \u0627\u06CC\u0646 \u06A9\u062F \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
  }
  return res.json({
    success: true,
    ticket: {
      ticketNumber: found.ticketNumber,
      department: found.department,
      subject: found.subject,
      status: found.status || "OPEN",
      adminReply: found.adminReply || null,
      repliedAt: found.repliedAt || null,
      createdAt: found.createdAt
    }
  });
});
v1Router.get("/admin/newsletter", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const list = CommerceDB.getKvJson("newsletter_subscribers_v1", []);
  return res.json({ success: true, subscribers: Array.isArray(list) ? list : [] });
});
v1Router.get("/products/:id/reviews", (req, res) => {
  const productId = String(req.params.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!productId) {
    return res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0644\u0627 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
  }
  const key = `product_reviews_v1_${productId}`;
  const raw = CommerceDB.getKvJson(key, []);
  const reviews = Array.isArray(raw) ? raw : [];
  const count = reviews.length;
  const averageRating = count > 0 ? Number((reviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / count).toFixed(1)) : 0;
  return res.json({ success: true, reviews, averageRating, count });
});
v1Router.post("/products/:id/reviews", (req, res) => {
  try {
    const productId = String(req.params.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!productId) {
      return res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0644\u0627 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    }
    const body = req.body || {};
    const authorName = typeof body.authorName === "string" ? body.authorName.trim().slice(0, 60) : "";
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1e3) : "";
    const ratingNum = Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)));
    const recommended = body.recommended !== false;
    if (authorName.length < 2) {
      return res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u0646\u0627\u0645 \u062E\u0648\u062F \u0631\u0627 (\u062D\u062F\u0627\u0642\u0644 \u06F2 \u062D\u0631\u0641) \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
    }
    if (comment.length < 5) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u062F\u06CC\u062F\u06AF\u0627\u0647 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F5 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F." });
    }
    if (containsProfanityOrAbuse(`${authorName} ${comment}`)) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u062F\u06CC\u062F\u06AF\u0627\u0647 \u062D\u0627\u0648\u06CC \u0639\u0628\u0627\u0631\u0627\u062A \u063A\u06CC\u0631\u0645\u062C\u0627\u0632 \u0627\u0633\u062A." });
    }
    const key = `product_reviews_v1_${productId}`;
    const existing = CommerceDB.getKvJson(key, []);
    const list = Array.isArray(existing) ? existing : [];
    const newReview = {
      id: `rev_${Date.now()}_${import_crypto.default.randomUUID().slice(0, 6)}`,
      authorName,
      rating: ratingNum,
      comment,
      recommended,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const next = [newReview, ...list].slice(0, 200);
    CommerceDB.setKvJson(key, next);
    const count = next.length;
    const averageRating = Number((next.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / count).toFixed(1));
    return res.status(201).json({
      success: true,
      review: newReview,
      reviews: next,
      averageRating,
      count,
      message: "\u062F\u06CC\u062F\u06AF\u0627\u0647 \u0634\u0645\u0627 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062B\u0628\u062A \u0648 \u0645\u0646\u062A\u0634\u0631 \u0634\u062F."
    });
  } catch {
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u062F\u06CC\u062F\u06AF\u0627\u0647 \u0645\u062D\u0635\u0648\u0644" });
  }
});
v1Router.post("/admin/products/import", (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632: \u0646\u0634\u0633\u062A \u0645\u062F\u06CC\u0631\u06CC\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
  }
  try {
    const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rawRows.length === 0) {
      return res.status(400).json({ error: "\u0647\u06CC\u0686 \u0631\u062F\u06CC\u0641 \u0645\u062D\u0635\u0648\u0644\u06CC \u0628\u0631\u0627\u06CC \u0648\u0631\u0648\u062F \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
    }
    if (rawRows.length > 500) {
      return res.status(400).json({ error: "\u062D\u062F\u0627\u06A9\u062B\u0631 \u06F5\u06F0\u06F0 \u0645\u062D\u0635\u0648\u0644 \u062F\u0631 \u0647\u0631 \u0645\u0631\u062D\u0644\u0647 \u0642\u0627\u0628\u0644 \u0648\u0631\u0648\u062F \u0627\u0633\u062A." });
    }
    const existingList = CommerceDB.getProducts();
    const byId = new Map(existingList.map((p) => [String(p.id), p]));
    const bySku = new Map(existingList.map((p) => [String(p.sku || "").trim().toUpperCase(), p]));
    let createdCount = 0;
    let updatedCount = 0;
    const processedProducts = [];
    const errors = [];
    const parsePipeOrCommaList = (val) => {
      if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
      if (typeof val !== "string") return [];
      return val.split(/[|،,\n]+/).map((s) => s.trim()).filter((s) => Boolean(s) && (s.startsWith("/") || s.startsWith("https://") || s.startsWith("http://")));
    };
    for (let i = 0; i < rawRows.length; i++) {
      const r = rawRows[i] || {};
      const title = String(r.title || r["\u0639\u0646\u0648\u0627\u0646"] || "").trim().slice(0, 200);
      if (title.length < 2) {
        errors.push(`\u0631\u062F\u06CC\u0641 ${i + 1}: \u0639\u0646\u0648\u0627\u0646 \u0645\u062D\u0635\u0648\u0644 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A.`);
        continue;
      }
      const rawId = String(r.id || "").trim();
      const rawSku = String(r.sku || r["\u06A9\u062F \u06A9\u0627\u0644\u0627"] || "").trim();
      const existing = rawId && byId.get(rawId) || rawSku && bySku.get(rawSku.toUpperCase()) || void 0;
      const sku = (rawSku || existing?.sku || `GRD-${Date.now().toString().slice(-4)}-${i + 1}`).slice(0, 60);
      const id = existing?.id || (rawId && /^[a-zA-Z0-9_-]{3,80}$/.test(rawId) ? rawId : `prod_${Date.now()}_${import_crypto.default.randomUUID().slice(0, 6)}`);
      const retailPrice = Math.max(0, Math.round(Number(r.retailPrice ?? r["\u0642\u06CC\u0645\u062A \u0641\u0631\u0648\u0634"] ?? existing?.retailPrice ?? 0) || 0));
      const baseCost = Math.max(0, Math.round(Number(r.baseCost ?? r["\u0642\u06CC\u0645\u062A \u062E\u0631\u06CC\u062F"] ?? existing?.baseCost ?? Math.round(retailPrice * 0.72)) || 0));
      const originalPriceRaw = Number(r.originalPrice ?? r["\u0642\u06CC\u0645\u062A \u062E\u0637\u200C\u062E\u0648\u0631\u062F\u0647"] ?? existing?.originalPrice ?? 0) || 0;
      const stockNum = Math.max(0, Math.round(Number(r.stock ?? r["\u0645\u0648\u062C\u0648\u062F\u06CC"] ?? (existing?.supplierOffers?.[0]?.stock ?? 10)) || 0));
      const imageInput = String(r.image || r["\u062A\u0635\u0648\u06CC\u0631 \u0627\u0635\u0644\u06CC"] || existing?.image || "").trim();
      const safeImage = imageInput.startsWith("/") || imageInput.startsWith("https://") || imageInput.startsWith("http://") ? imageInput : "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp";
      const parsedGallery = parsePipeOrCommaList(r.gallery ?? r["\u06AF\u0627\u0644\u0631\u06CC \u062A\u0635\u0627\u0648\u06CC\u0631"]);
      const gallery = parsedGallery.length > 0 ? parsedGallery : existing?.gallery || [];
      const parsedVideos = parsePipeOrCommaList(r.videoUrls ?? r["\u0648\u06CC\u062F\u06CC\u0648\u0647\u0627"]);
      const videoUrls = parsedVideos.length > 0 ? parsedVideos : existing?.videoUrls || [];
      const category = String(r.category || r["\u062F\u0633\u062A\u0647"] || existing?.category || "\u06A9\u0627\u0644\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644").trim().slice(0, 80);
      const brandFa = String(r.brandFa || r["\u0628\u0631\u0646\u062F"] || existing?.brandFa || existing?.brand || "\u0645\u062A\u0641\u0631\u0642\u0647").trim().slice(0, 60);
      const titleEn = String(r.titleEn || r["\u0639\u0646\u0648\u0627\u0646 \u0627\u0646\u06AF\u0644\u06CC\u0633\u06CC"] || existing?.titleEn || title).trim().slice(0, 160);
      const slugInput = String(r.slug || r["\u0627\u0633\u0644\u0627\u06AF"] || existing?.slug || `product-${sku.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
      const targetMargin = retailPrice > 0 ? Number(((retailPrice - baseCost) / retailPrice * 100).toFixed(1)) : 20;
      const existingOffers = Array.isArray(existing?.supplierOffers) && existing.supplierOffers.length > 0 ? existing.supplierOffers.map(
        (off, idx) => idx === 0 ? { ...off, offerPrice: retailPrice, costPrice: baseCost, stock: stockNum, isActive: stockNum > 0 } : off
      ) : [
        {
          id: `off_imp_${id}`,
          supplierId: "sup_default",
          supplierName: "\u062A\u0623\u0645\u06CC\u0646\u200C\u06A9\u0646\u0646\u062F\u0647 \u0645\u0633\u062A\u0642\u06CC\u0645 \u06AF\u064F\u0631\u062F\u06CC\u0647",
          offerPrice: retailPrice,
          costPrice: baseCost,
          stock: stockNum,
          leadTimeHours: 24,
          reliabilityScore: 95,
          fulfillmentRate: 98,
          dispatchTimeHours: 24,
          returnRate: 0.5,
          complaintRate: 0.2,
          isActive: stockNum > 0
        }
      ];
      const statusRaw = String(r.status || existing?.status || (stockNum > 0 ? "PUBLISHED" : "OUT_OF_STOCK")).toUpperCase();
      const status = ["PUBLISHED", "UNPUBLISHED", "OUT_OF_STOCK", "KILL_LIST"].includes(statusRaw) ? statusRaw : stockNum > 0 ? "PUBLISHED" : "OUT_OF_STOCK";
      const mergedProduct = {
        ...existing || {},
        id,
        sku,
        slug: slugInput || id,
        title,
        titleEn,
        category,
        brand: String(r.brand || existing?.brand || brandFa).trim().slice(0, 60),
        brandFa,
        image: safeImage,
        gallery,
        videoUrls,
        retailPrice,
        originalPrice: originalPriceRaw > retailPrice ? Math.round(originalPriceRaw) : existing?.originalPrice,
        baseCost,
        targetMargin,
        minMargin: existing?.minMargin ?? 12,
        status,
        warranty: String(r.warranty || r["\u0636\u0645\u0627\u0646\u062A"] || existing?.warranty || "\u06F7 \u0631\u0648\u0632 \u0645\u0647\u0644\u062A \u062A\u0633\u062A \u0648 \u062A\u0639\u0648\u06CC\u0636 \u0634\u0641\u0627\u0641 \u06AF\u064F\u0631\u062F\u06CC\u0647").trim().slice(0, 120),
        suitableFor: String(r.suitableFor || r["\u0645\u0646\u0627\u0633\u0628 \u0628\u0631\u0627\u06CC"] || existing?.suitableFor || "").trim().slice(0, 400) || void 0,
        notSuitableFor: String(r.notSuitableFor || r["\u0646\u0627\u0645\u0646\u0627\u0633\u0628 \u0628\u0631\u0627\u06CC"] || existing?.notSuitableFor || "").trim().slice(0, 400) || void 0,
        description: String(r.description || r["\u062A\u0648\u0636\u06CC\u062D\u0627\u062A"] || existing?.description || "").trim().slice(0, 2e3) || void 0,
        winnerScore: existing?.winnerScore ?? 85,
        confidenceScore: existing?.confidenceScore ?? 88,
        rating: existing?.rating ?? 4.7,
        ratingCount: existing?.ratingCount ?? 1,
        evidence: existing?.evidence || ["\u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0627\u0632 \u0641\u0627\u06CC\u0644 \u0627\u06A9\u0633\u0644 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF"],
        supplierOffers: existingOffers,
        selectedOfferId: existing?.selectedOfferId || existingOffers[0].id,
        dna: existing?.dna || {
          demandScore: 80,
          competitionDensity: "LOW",
          priceElasticity: -1.1,
          currentMarginPercent: targetMargin,
          supplierReliability: 95,
          returnRiskScore: 10,
          deliveryQuality: 96,
          seasonalityTrend: "STABLE",
          customerSegment: category,
          eventAffinity: { yalda: 50, nowruz: 50, blackFriday: 50, valentine: 50 }
        },
        isFeatured: existing?.isFeatured ?? false,
        totalSold30d: existing?.totalSold30d ?? 0,
        marketMedianPrice: existing?.marketMedianPrice || retailPrice,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      if (existing) updatedCount++;
      else createdCount++;
      processedProducts.push(mergedProduct);
    }
    if (processedProducts.length === 0) {
      return res.status(400).json({ error: errors[0] || "\u0647\u06CC\u0686 \u0645\u062D\u0635\u0648\u0644 \u0645\u0639\u062A\u0628\u0631\u06CC \u062F\u0631 \u0641\u0627\u06CC\u0644 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F.", details: errors });
    }
    CommerceDB.saveProductsBatch(processedProducts);
    return res.json({
      success: true,
      importedCount: processedProducts.length,
      createdCount,
      updatedCount,
      skippedErrors: errors,
      products: processedProducts
    });
  } catch (err) {
    console.error("[Catalog:ExcelImport] Error:", err);
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0630\u062E\u06CC\u0631\u0647\u200C\u0633\u0627\u0632\u06CC \u06AF\u0631\u0648\u0647\u06CC \u0645\u062D\u0635\u0648\u0644\u0627\u062A \u0627\u06A9\u0633\u0644." });
  }
});
var ALLOWED_TTS_VOICES = /* @__PURE__ */ new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
v1Router.post("/admin/cms/podcast/script", async (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const ai = getGenAI();
  if (!ai) {
    return res.status(503).json({ error: "\u06A9\u0644\u06CC\u062F Gemini \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
  }
  try {
    const title = String(req.body?.title || "").trim().slice(0, 250);
    const plainText = String(req.body?.plainText || req.body?.content || "").trim().slice(0, 12e3);
    const speakerMode = req.body?.speakerMode === "dual" ? "dual" : "single";
    const stylePrompt = String(req.body?.stylePrompt || "\u0644\u062D\u0646 \u0635\u0645\u06CC\u0645\u06CC\u060C \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0648 \u0631\u0648\u0627\u0646 \u0645\u062B\u0644 \u0631\u0627\u062F\u06CC\u0648\u06CC \u062A\u062E\u0635\u0635\u06CC \u062A\u06A9\u0646\u0648\u0644\u0648\u0698\u06CC").trim().slice(0, 300);
    if (!title && !plainText) {
      return res.status(400).json({ error: "\u0639\u0646\u0648\u0627\u0646 \u06CC\u0627 \u0645\u062A\u0646 \u0645\u0642\u0627\u0644\u0647 \u0628\u0631\u0627\u06CC \u062A\u0646\u0638\u06CC\u0645 \u0645\u062A\u0646 \u067E\u0627\u062F\u06A9\u0633\u062A \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    }
    const promptText = speakerMode === "dual" ? `\u062A\u0648 \u0646\u0648\u06CC\u0633\u0646\u062F\u0647\u200C\u06CC \u067E\u0627\u062F\u06A9\u0633\u062A \u0645\u062C\u0644\u0647\u200C\u06CC \xAB\u06AF\u064F\u0631\u062F\u06CC\u0647\xBB \u0647\u0633\u062A\u06CC. \u0628\u0631 \u0627\u0633\u0627\u0633 \u0645\u0642\u0627\u0644\u0647\u200C\u06CC \u0632\u06CC\u0631\u060C \u06CC\u06A9 \u06AF\u0641\u062A\u06AF\u0648\u06CC \u062F\u0648\u200C\u0646\u0641\u0631\u0647 \u0648 \u0637\u0628\u06CC\u0639\u06CC \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC \u0645\u062D\u0627\u0648\u0631\u0647\u200C\u0627\u06CC\u0650 \u0645\u0624\u062F\u0628\u0627\u0646\u0647 \u0628\u06CC\u0646 \xAB\u0645\u0647\u0631\u0633\u0627\xBB (\u0645\u062C\u0631\u06CC \u0648 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u062E\u0631\u06CC\u062F) \u0648 \xAB\u06A9\u06CC\u0627\u0646\xBB (\u062A\u062D\u0644\u06CC\u0644\u06AF\u0631 \u0641\u0646\u06CC \u06AF\u062C\u062A) \u0628\u0646\u0648\u06CC\u0633.
\u0647\u0631 \u0646\u0648\u0628\u062A \u0635\u062D\u0628\u062A \u062F\u0642\u06CC\u0642\u0627\u064B \u0628\u0627 \u0646\u0627\u0645 \u06AF\u0648\u06CC\u0646\u062F\u0647 \u0634\u0631\u0648\u0639 \u0634\u0648\u062F: \xAB\u0645\u0647\u0631\u0633\u0627: ...\xBB \u0648 \u062F\u0631 \u062E\u0637 \u0628\u0639\u062F\u06CC \xAB\u06A9\u06CC\u0627\u0646: ...\xBB.
\u0637\u0648\u0644 \u06AF\u0641\u062A\u06AF\u0648 \u062D\u062F\u0648\u062F \u06F2\u06F2\u06F0 \u062A\u0627 \u06F3\u06F0\u06F0 \u06A9\u0644\u0645\u0647 (\u062D\u062F\u0648\u062F \u06F1.\u06F5 \u062A\u0627 \u06F2 \u062F\u0642\u06CC\u0642\u0647 \u0635\u062F\u0627) \u0628\u0627\u0634\u062F\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627 \u0648 \u06A9\u0627\u0631\u0628\u0631\u062F \u0648\u0627\u0642\u0639\u06CC \u06A9\u0627\u0644\u0627 \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u06CC\u0627\u0646 \u0634\u0648\u062F\u060C \u0628\u062F\u0648\u0646 \u0627\u063A\u0631\u0627\u0642 \u062A\u0628\u0644\u06CC\u063A\u0627\u062A\u06CC. \u0644\u062D\u0646: ${stylePrompt}.

\u0639\u0646\u0648\u0627\u0646 \u0645\u0642\u0627\u0644\u0647: ${title}
\u0645\u062A\u0646 \u0645\u0642\u0627\u0644\u0647:
${plainText}` : `\u062A\u0648 \u06AF\u0648\u06CC\u0646\u062F\u0647\u200C\u06CC \u067E\u0627\u062F\u06A9\u0633\u062A \u0645\u062C\u0644\u0647\u200C\u06CC \xAB\u06AF\u064F\u0631\u062F\u06CC\u0647\xBB \u0647\u0633\u062A\u06CC. \u0628\u0631 \u0627\u0633\u0627\u0633 \u0645\u0642\u0627\u0644\u0647\u200C\u06CC \u0632\u06CC\u0631\u060C \u06CC\u06A9 \u0645\u062A\u0646 \u0631\u0648\u0627\u0646 \u0648 \u0634\u0646\u06CC\u062F\u0646\u06CC \u062A\u06A9\u200C\u0646\u0641\u0631\u0647 \u0628\u0631\u0627\u06CC \u062E\u0648\u0627\u0646\u062F\u0646 \u0635\u0648\u062A\u06CC \u0628\u0647 \u0641\u0627\u0631\u0633\u06CC \u0637\u0628\u06CC\u0639\u06CC \u0628\u0646\u0648\u06CC\u0633 (\u062D\u062F\u0648\u062F \u06F1\u06F8\u06F0 \u062A\u0627 \u06F2\u06F6\u06F0 \u06A9\u0644\u0645\u0647\u060C \u0628\u062F\u0648\u0646 \u062A\u06CC\u062A\u0631 \u06CC\u0627 \u0646\u0634\u0627\u0646\u0647\u200C\u06CC \u0645\u0627\u0631\u06A9\u200C\u062F\u0627\u0648\u0646). \u0646\u06A9\u0627\u062A \u0639\u0645\u0644\u06CC\u060C \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627 \u0648\u0627\u0636\u062D \u06AF\u0641\u062A\u0647 \u0634\u0648\u0646\u062F. \u0644\u062D\u0646: ${stylePrompt}.

\u0639\u0646\u0648\u0627\u0646 \u0645\u0642\u0627\u0644\u0647: ${title}
\u0645\u062A\u0646 \u0645\u0642\u0627\u0644\u0647:
${plainText}`;
    const result = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: promptText
    });
    const script = (result.text || "").trim();
    if (!script) {
      return res.status(502).json({ error: "\u062E\u0631\u0648\u062C\u06CC \u0645\u062A\u0646 \u0627\u0632 \u0645\u062F\u0644 \u062F\u0631\u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    }
    return res.json({ success: true, script });
  } catch (err) {
    console.error("[Podcast:Script] Error:", err);
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0648\u0644\u06CC\u062F \u062E\u0648\u062F\u06A9\u0627\u0631 \u0645\u062A\u0646 \u067E\u0627\u062F\u06A9\u0633\u062A." });
  }
});
v1Router.post("/admin/cms/podcast/generate", async (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u063A\u06CC\u0631\u0645\u062C\u0627\u0632" });
  }
  const ttsClient = getTtsGenAI();
  if (!ttsClient) {
    return res.status(503).json({ error: "\u0633\u0631\u0648\u06CC\u0633 \u0633\u0627\u062E\u062A \u0635\u062F\u0627\u06CC Gemini \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
  }
  try {
    const body = req.body || {};
    const speakerMode = body.speakerMode === "dual" ? "dual" : "single";
    const voiceName = ALLOWED_TTS_VOICES.has(String(body.voiceName)) ? String(body.voiceName) : "Kore";
    const secondaryVoiceName = ALLOWED_TTS_VOICES.has(String(body.secondaryVoiceName)) ? String(body.secondaryVoiceName) : "Puck";
    const stylePrompt = String(body.stylePrompt || "\u06AF\u0648\u06CC\u0646\u062F\u0647 \u0645\u062C\u0644\u0647 \u062A\u06A9\u0646\u0648\u0644\u0648\u0698\u06CC\u060C \u06AF\u0631\u0645\u060C \u0634\u0641\u0627\u0641 \u0648 \u0635\u0627\u062F\u0642\u0627\u0646\u0647 \u0628\u0647 \u0632\u0628\u0627\u0646 \u0641\u0627\u0631\u0633\u06CC").trim().slice(0, 350);
    const secondStylePrompt = String(body.secondStylePrompt || "\u062A\u062D\u0644\u06CC\u0644\u06AF\u0631 \u06A9\u0646\u062C\u06A9\u0627\u0648 \u0648 \u062F\u0642\u06CC\u0642 \u0628\u0647 \u0632\u0628\u0627\u0646 \u0641\u0627\u0631\u0633\u06CC").trim().slice(0, 350);
    const pace = body.pace === "slow" ? "\u0622\u0631\u0627\u0645 \u0648 \u0634\u0645\u0631\u062F\u0647" : body.pace === "fast" ? "\u06A9\u0645\u06CC \u0633\u0631\u06CC\u0639 \u0648 \u067E\u0631\u0627\u0646\u0631\u0698\u06CC" : "\u0631\u06CC\u062A\u0645 \u0637\u0628\u06CC\u0639\u06CC";
    const rawScript = String(body.script || "").trim();
    const rawSlug = String(body.slug || "article").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "article";
    if (rawScript.length < 10) {
      return res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u0627\u062F\u06A9\u0633\u062A \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F1\u06F0 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F." });
    }
    if (rawScript.length > 15e3) {
      return res.status(400).json({ error: "\u0637\u0648\u0644 \u0645\u062A\u0646 \u067E\u0627\u062F\u06A9\u0633\u062A \u0646\u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F1\u06F5\u066C\u06F0\u06F0\u06F0 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F." });
    }
    let response;
    if (speakerMode === "dual") {
      const speaker1 = "Mehrsa";
      const speaker2 = "Kian";
      const lines = rawScript.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const parts = [];
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        const cleanLine = line.replace(/^(مهرسا|گوینده\s*۱|Host\s*1|Mehrsa)\s*[:：]\s*/i, "").replace(/^(کیان|گوینده\s*۲|Host\s*2|Kian)\s*[:：]\s*/i, "");
        const isSecond = /^(کیان|گوینده\s*۲|Host\s*2|Kian)\s*[:：]/i.test(line) || !/^(مهرسا|گوینده\s*۱|Host\s*1|Mehrsa)\s*[:：]/i.test(line) && idx % 2 === 1;
        const speaker = isSecond ? speaker2 : speaker1;
        const style = `${isSecond ? secondStylePrompt : stylePrompt} (${pace})`;
        if (cleanLine) {
          parts.push({
            text: `${speaker}: ${cleanLine}`,
            speechMetadata: { speaker, style }
          });
        }
      }
      if (parts.length < 2) {
        parts.push({
          text: `${speaker2}: \u0633\u0644\u0627\u0645 \u0648 \u062F\u0631\u0648\u062F \u0628\u0647 \u0647\u0645\u0647\u200C\u06CC \u0647\u0645\u0631\u0627\u0647\u0627\u0646 \u0645\u062C\u0644\u0647 \u06AF\u064F\u0631\u062F\u06CC\u0647!`,
          speechMetadata: { speaker: speaker2, style: `${secondStylePrompt} (${pace})` }
        });
      }
      response = await ttsClient.models.generateContent({
        model: "gemini-3.8-flash-tts",
        contents: [{ role: "user", parts }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                { speaker: speaker1, voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
                { speaker: speaker2, voiceConfig: { prebuiltVoiceConfig: { voiceName: secondaryVoiceName } } }
              ]
            }
          }
        }
      });
    } else {
      response = await ttsClient.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: rawScript,
                speechMetadata: {
                  style: `${stylePrompt} (${pace})`
                }
              }
            ]
          }
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName }
            }
          }
        }
      });
    }
    const base64Audio = response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio || typeof base64Audio !== "string") {
      return res.status(502).json({ error: "\u0645\u062F\u0644 \u062E\u0631\u0648\u062C\u06CC \u0635\u0648\u062A\u06CC \u0628\u0627\u0632\u0646\u06AF\u0631\u062F\u0627\u0646\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
    }
    if (!import_fs2.default.existsSync(podcastsDir)) {
      import_fs2.default.mkdirSync(podcastsDir, { recursive: true });
    }
    const filename = `podcast_${rawSlug}_${Date.now()}.wav`;
    const baseResolved = import_path2.default.resolve(podcastsDir);
    const targetPath = import_path2.default.resolve(baseResolved, filename);
    if (!targetPath.startsWith(baseResolved + import_path2.default.sep)) {
      return res.status(400).json({ error: "\u0645\u0633\u06CC\u0631 \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
    }
    const wavBuffer = Buffer.from(base64Audio, "base64");
    await import_fs2.default.promises.writeFile(targetPath, wavBuffer);
    return res.status(201).json({
      success: true,
      audioUrl: `/uploads/podcasts/${filename}`,
      sizeBytes: wavBuffer.length
    });
  } catch (err) {
    console.error("[Podcast:Generate] TTS Error:", err);
    return res.status(500).json({ error: "\u062E\u0637\u0627 \u062F\u0631 \u0633\u0627\u062E\u062A \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u067E\u0627\u062F\u06A9\u0633\u062A." });
  }
});

// server/security/rateLimit.ts
var TEN_MIN = 10 * 60 * 1e3;
var LIMITS = [
  { id: "otp-send", method: "POST", pattern: /^\/auth\/otp\/send$/i, max: 5, windowMs: TEN_MIN },
  { id: "otp-verify", method: "POST", pattern: /^\/auth\/otp\/verify$/i, max: 10, windowMs: TEN_MIN },
  { id: "ai", method: "POST", pattern: /^\/(support\/chat|companion\/recommend)$/i, max: 40, windowMs: TEN_MIN },
  { id: "a11y-tts", method: "POST", pattern: /^\/a11y\/tts$/i, max: 60, windowMs: TEN_MIN },
  { id: "discover-media", method: "POST", pattern: /^\/products\/[^/]+\/discover-media$/i, max: 20, windowMs: TEN_MIN },
  { id: "orders", method: "POST", pattern: /^\/orders$/i, max: 20, windowMs: TEN_MIN },
  { id: "pay-init", method: "POST", pattern: /^\/payment\/initiate$/i, max: 20, windowMs: TEN_MIN },
  { id: "pay-verify", method: "POST", pattern: /^\/payment\/verify$/i, max: 30, windowMs: TEN_MIN },
  { id: "track", method: "GET", pattern: /^\/orders\/track\/[^/]+$/i, max: 30, windowMs: TEN_MIN }
];
var hits = /* @__PURE__ */ new Map();
function publicRateLimiter(req, res, next) {
  const method = req.method.toUpperCase();
  const path6 = normaliseApiPath(req.path);
  const limit = LIMITS.find((l) => l.method === method && l.pattern.test(path6));
  if (!limit || isAdminRequest(req)) return next();
  const now = Date.now();
  if (hits.size > 2e4) {
    for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
    if (hits.size > 2e4) hits.clear();
  }
  const key = `${limit.id}:${req.ip || req.socket.remoteAddress || "unknown"}`;
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + limit.windowMs });
    return next();
  }
  entry.count += 1;
  if (entry.count > limit.max) {
    res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1e3)));
    res.status(429).json({ error: "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0645\u06CC \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  next();
}

// server.ts
import_dotenv.default.config();
async function startServer() {
  initAdminAuth();
  await initCmsDatabase();
  const app = (0, import_express4.default)();
  app.disable("x-powered-by");
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));
  const server = import_node_http.default.createServer(app);
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3e3;
  app.use(import_express4.default.json({ limit: "10mb" }));
  app.use((req, res, next) => {
    if (req.path.includes("/notifications/stream")) {
      return next();
    }
    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    if (!acceptEncoding.includes("gzip")) {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = (body) => {
      try {
        const jsonStr = JSON.stringify(body);
        if (jsonStr.length < 1024) {
          return origJson(body);
        }
        const compressed = import_node_zlib.default.gzipSync(Buffer.from(jsonStr, "utf-8"));
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        return res.send(compressed);
      } catch {
        return origJson(body);
      }
    };
    next();
  });
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (process.env.NODE_ENV === "production") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    if (/^\/assets\/.*-[a-zA-Z0-9_-]{6,}\.(js|css|webp|woff2|svg|png|jpg)$/i.test(req.path)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else if (/\.(webp|woff2|svg)$/i.test(req.path)) {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }
    next();
  });
  app.use("/uploads", import_express4.default.static(uploadsDir, { maxAge: "30d", index: false }));
  app.use("/api", (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      return next();
    }
    if (isPublicApiRoute(method, req.path)) {
      return next();
    }
    const usesHeaderToken = Boolean(req.headers.authorization || req.headers["x-admin-token"]);
    if (!usesHeaderToken && req.headers.cookie?.includes("gordiyeh_admin_session=")) {
      const sourceOrigin = req.headers.origin || req.headers.referer;
      const host = req.get("host");
      if (sourceOrigin && host) {
        try {
          if (new URL(String(sourceOrigin)).host !== host) {
            return res.status(403).json({ error: "CSRF validation failed: origin mismatch" });
          }
        } catch {
          return res.status(403).json({ error: "CSRF validation failed: invalid origin header" });
        }
      }
    }
    next();
  });
  app.use("/api", apiAccessGuard);
  app.use("/api", publicRateLimiter);
  app.post("/api/admin/bootstrap-claim", handleBootstrapClaim);
  app.post("/api/admin/logout", (_req, res) => {
    clearAdminSession(res);
    res.json({ success: true });
  });
  app.use("/api/v1", v1Router);
  app.use("/api", v1Router);
  app.use("/api/admin/media", mediaRouter);
  app.use("/api/v1/admin/media", mediaRouter);
  app.use("/api", cmsRouter);
  app.use("/api/v1", cmsRouter);
  app.get("/robots.txt", (req, res) => {
    const siteUrl = getSiteUrl(req);
    res.type("text/plain; charset=utf-8").send(getRobotsTxt(siteUrl));
  });
  app.get("/sitemap.xml", async (req, res) => {
    try {
      const siteUrl = getSiteUrl(req);
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400");
      const sitemapXml = await getSitemapXmlAsync(siteUrl);
      res.send(sitemapXml);
    } catch (err) {
      const fallbackUrl = getSiteUrl(req);
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400");
      res.send(getSitemapXml(fallbackUrl));
    }
  });
  let vite = null;
  if (process.env.NODE_ENV !== "production") {
    vite = await (0, import_vite.createServer)({
      server: {
        middlewareMode: true,
        hmr: { server }
      },
      appType: "custom"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path3.default.join(process.cwd(), "dist");
    app.use(
      import_express4.default.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (/[/\\]assets[/\\].*-[a-zA-Z0-9_-]{6,}\.(js|css|woff2|webp|svg|png|jpg)$/i.test(filePath)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "public, max-age=86400");
          }
        }
      })
    );
  }
  app.use(["/admin", "/tasks"], adminPageGuard);
  app.get("*", async (req, res, next) => {
    const url = req.originalUrl;
    if (url.startsWith("/api") || url.startsWith("/@") || url.includes(".") && !url.endsWith(".html")) {
      return next();
    }
    try {
      const baseUrl = getSiteUrl(req);
      const urlPath = req.path;
      if (urlPath.startsWith("/admin")) {
        const templatePath = process.env.NODE_ENV === "production" ? import_path3.default.join(process.cwd(), "dist", "index.html") : import_path3.default.join(process.cwd(), "index.html");
        let template = import_fs3.default.readFileSync(templatePath, "utf-8");
        if (vite) {
          template = await vite.transformIndexHtml(url, template);
        }
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        return res.status(200).send(template);
      }
      const rawTemplatePath = process.env.NODE_ENV === "production" ? import_path3.default.join(process.cwd(), "dist", "index.html") : import_path3.default.join(process.cwd(), "index.html");
      let rawTemplate = import_fs3.default.readFileSync(rawTemplatePath, "utf-8");
      const seoResult = await renderStorefrontSeoPageAsync(urlPath, req.query, baseUrl, rawTemplate);
      if (seoResult.status === 301 && seoResult.redirectUrl) {
        return res.redirect(301, seoResult.redirectUrl);
      }
      if (seoResult.isNoindex || seoResult.status === 404) {
        res.setHeader("X-Robots-Tag", seoResult.status === 404 ? "noindex, follow" : "noindex, nofollow");
      }
      let finalHtml = seoResult.html;
      if (vite) {
        finalHtml = await vite.transformIndexHtml(url, finalHtml);
      }
      return res.status(seoResult.status).send(finalHtml);
    } catch (err) {
      console.error("SSR rendering error:", err);
      return res.status(500).send("Server Error");
    }
  });
  outboxProcessor.start(3e3);
  const socialSchedulerTimer = setInterval(() => {
    processDueScheduledSocialPosts().catch((err) => {
      console.error("[SocialScheduler] Tick error:", err?.message || err);
    });
  }, 3e4);
  try {
    CommerceDB.expireUnpaidOrders(30);
  } catch (err) {
    console.error("[OrderExpiry] Initial sweep error:", err?.message || err);
  }
  const orderExpiryTimer = setInterval(() => {
    try {
      CommerceDB.expireUnpaidOrders(30);
    } catch (err) {
      console.error("[OrderExpiry] Tick error:", err?.message || err);
    }
  }, 6e4);
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Commerce OS Brain server listening on http://0.0.0.0:${PORT}`);
  });
  const shutdown = () => {
    console.log("Initiating graceful shutdown: stopping outbox worker and closing server...");
    clearInterval(socialSchedulerTimer);
    clearInterval(orderExpiryTimer);
    outboxProcessor.stop();
    const forceExit = setTimeout(() => {
      console.warn("Graceful shutdown timed out; exiting.");
      process.exit(0);
    }, 5e3);
    forceExit.unref();
    server.close(() => {
      console.log("Server stopped successfully.");
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
startServer();
//# sourceMappingURL=server.cjs.map
