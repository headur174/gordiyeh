import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import { CommerceDB } from "../db";
import {
  AccessActionType,
  AccessLevel,
  ALL_PERMISSION_KEYS,
  AdminRole,
  BUILTIN_ROLE_IDS,
  BuiltinAdminRole,
  DEFAULT_ROLE_PERMISSIONS,
  PermissionKey,
  VALID_ACCESS_ACTIONS,
} from "./permissionsCatalog";

export type { AdminRole, BuiltinAdminRole, AccessLevel, AccessActionType, PermissionKey };

export const VALID_ADMIN_ROLES: readonly BuiltinAdminRole[] = [
  "SUPER_ADMIN",
  "PUBLISHER",
  "EDITOR",
  "AUTHOR",
  "SUPPORT_AGENT",
];

export interface EffectivePermissionGrant {
  level: AccessLevel;
  actions: AccessActionType[];
  source: "DEFAULT" | "ROLE" | "USER";
  expiresAt?: string;
}

export interface AdminActor {
  username: string;
  displayName: string;
  role: AdminRole;
  via: "token" | "cookie" | "basic";
}

const SESSION_COOKIE = "gordiyeh_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MIN_SECRET_LENGTH = 24;
const MIN_PASSWORD_LENGTH = 12;
const STAFF_MIN_PASSWORD_LENGTH = 8;
const MAX_LOGIN_FAILURES = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const CLAIMED_ADMIN_KV_KEY = "claimed_admin_password_v1";

// Values that were published in earlier versions of the public repository.
// They are rejected in every environment.
const KNOWN_LEAKED_VALUES = new Set([
  "gordiyeh-supervisor-secure",
  "gordiyeh_supervisor_secret_token_2025",
  "gordiyeh_draft_secret_token_2026",
  "gordiyeh2026",
  "admin",
]);

let adminSecret = "";
let adminPassword = "";
let sessionKey: Buffer = Buffer.alloc(0);
let draftPreviewToken = "";
let initialised = false;

const isProduction = () => process.env.NODE_ENV === "production";
const isStrictProdEnv = () => process.env.STRICT_PRODUCTION_ENV === "true";

interface ClaimedAdminRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

function getClaimedAdminRecord(): ClaimedAdminRecord | null {
  try {
    const rec = CommerceDB.getKvJson(CLAIMED_ADMIN_KV_KEY, null) as ClaimedAdminRecord | null;
    if (rec && typeof rec.salt === "string" && typeof rec.hash === "string") {
      return rec;
    }
  } catch {
    // DB unavailable
  }
  return null;
}

export function hashScryptPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash: derived };
}

export function verifyScryptHash(password: string, saltHex: string, hashHex: string): boolean {
  try {
    const expected = Buffer.from(hashHex, "hex");
    const derived = crypto.scryptSync(password, saltHex, 64);
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

function verifyClaimedPassword(password: string, record: ClaimedAdminRecord): boolean {
  return verifyScryptHash(password, record.salt, record.hash);
}

function resolveSecretKeyFilePath(): string {
  const dir = process.env.COMMERCE_DB_PATH
    ? path.dirname(path.resolve(process.env.COMMERCE_DB_PATH))
    : path.join(process.cwd(), "data");
  return path.join(dir, ".admin_signing.key");
}

function resolveAdminSecret(): string {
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

  if (isProduction() && isStrictProdEnv()) {
    throw new Error(
      "[Security] FATAL: ADMIN_SECRET_KEY is required in production when STRICT_PRODUCTION_ENV=true (minimum 24 characters)."
    );
  }

  if (process.env.NODE_ENV !== "test") {
    const keyFile = resolveSecretKeyFilePath();
    try {
      if (fs.existsSync(keyFile)) {
        const persisted = fs.readFileSync(keyFile, "utf-8").trim();
        if (persisted.length >= MIN_SECRET_LENGTH && !KNOWN_LEAKED_VALUES.has(persisted)) {
          return persisted;
        }
      }
    } catch {
      // Ignore unreadable key file and generate a fresh secret
    }

    const generated = crypto.randomBytes(32).toString("hex");
    try {
      const dir = path.dirname(keyFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(keyFile, generated, { mode: 0o600 });
    } catch {
      // Read-only filesystem: keep CSPRNG key in memory for this instance
    }
    console.warn("[Security] ADMIN_SECRET_KEY is not set. Using a locally generated 256-bit CSPRNG signing key; set ADMIN_SECRET_KEY in production for multi-instance session continuity.");
    return generated;
  }

  console.warn("[Security] ADMIN_SECRET_KEY is not set. Using an ephemeral 256-bit random signing key for this process.");
  return crypto.randomBytes(32).toString("hex");
}

function resolveEnvAdminPassword(): string {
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

function validateProductionPaymentSecret(): void {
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
    if (isStrictProdEnv()) {
      throw new Error(
        "[Security] FATAL: PAYMENT_GATEWAY_SECRET is required in production when STRICT_PRODUCTION_ENV=true (minimum 24 characters)."
      );
    }
    console.warn("[Security] PAYMENT_GATEWAY_SECRET is not set. Signed webhook callbacks (/api/payment/callback) remain disabled (503) in production until configured.");
  }
}

/** Validates credentials and prepares signing keys. Call once at startup so misconfigured secrets never pass silently. */
export function initAdminAuth(): void {
  if (initialised) return;
  adminSecret = resolveAdminSecret();
  adminPassword = resolveEnvAdminPassword();
  validateProductionPaymentSecret();
  if (isProduction() && isStrictProdEnv() && !adminPassword) {
    throw new Error(
      "[Security] FATAL: ADMIN_PASSWORD is required in production when STRICT_PRODUCTION_ENV=true (minimum 12 characters)."
    );
  }
  if (!adminPassword && !getClaimedAdminRecord()) {
    console.warn("[Security] ADMIN_PASSWORD is not set and no admin password has been claimed yet. Visit /admin to claim the initial password or set ADMIN_PASSWORD in environment.");
  }
  sessionKey = crypto.createHmac("sha256", adminSecret).update("gordiyeh-admin-session-v1").digest();

  const configuredPreview = (process.env.DRAFT_PREVIEW_TOKEN || "").trim();
  if (configuredPreview && KNOWN_LEAKED_VALUES.has(configuredPreview)) {
    throw new Error("[Security] DRAFT_PREVIEW_TOKEN equals a value that was published in the public repository.");
  }
  draftPreviewToken =
    configuredPreview ||
    crypto.createHmac("sha256", adminSecret).update("gordiyeh-draft-preview-v1").digest("hex").slice(0, 40);
  initialised = true;
}

function ensureInit(): void {
  if (!initialised) initAdminAuth();
}

/** Signing secret available for session tokens once initialized. */
export function getAdminSigningSecret(): string {
  ensureInit();
  return adminSecret;
}

/** Token used to preview unpublished CMS drafts. Derived from ADMIN_SECRET_KEY unless DRAFT_PREVIEW_TOKEN is set. */
export function getDraftPreviewToken(): string {
  ensureInit();
  return draftPreviewToken;
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function isValidRoleIdFormat(val: unknown): boolean {
  if (typeof val !== "string") return false;
  const clean = val.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,31}$/.test(clean)) return false;
  if (clean === "ADMIN" || clean === "GUEST" || clean === "PUBLIC" || clean === "__PROTO__" || clean === "CONSTRUCTOR") {
    return false;
  }
  return true;
}

export function isAdminRole(val: unknown): val is AdminRole {
  if (typeof val !== "string") return false;
  const upper = val.trim().toUpperCase();
  if (BUILTIN_ROLE_IDS.has(upper)) return true;
  try {
    return Boolean(CommerceDB.getCustomRole(upper));
  } catch {
    return false;
  }
}

function signSession(expiresAt: number, actor: { username: string; displayName: string; role: AdminRole }): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: actor.username,
      d: actor.displayName,
      r: actor.role,
      exp: expiresAt,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", sessionKey).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

function parseVerifiedSession(value: string | undefined): AdminActor | null {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", sessionKey).update(payload).digest("hex");
  if (!safeEqual(sig, expected)) return null;

  // Backward compatibility with numeric-timestamp session cookies
  if (/^\d{10,16}$/.test(payload)) {
    if (Number(payload) < Date.now()) return null;
    return {
      username: "admin",
      displayName: "مدیر کل",
      role: "SUPER_ADMIN",
      via: "cookie",
    };
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded || typeof decoded.exp !== "number" || decoded.exp < Date.now()) {
      return null;
    }
    const rawRole = String(decoded.r || "").trim().toUpperCase();
    const role: AdminRole = isAdminRole(rawRole) ? rawRole : "AUTHOR";
    return {
      username: String(decoded.u || "admin"),
      displayName: String(decoded.d || decoded.u || "admin"),
      role,
      via: "cookie",
    };
  } catch {
    return null;
  }
}

function presentedToken(req: Request): string | null {
  const headerToken = req.headers["x-admin-token"];
  if (typeof headerToken === "string" && headerToken) return headerToken;
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (m) return m[1].trim();
  }
  return null;
}

/** Returns authenticated actor derived ONLY from cryptographically verified tokens or signed cookies. */
export function getRequestAuthActor(req: Request): AdminActor | null {
  ensureInit();
  const token = presentedToken(req);
  if (token && safeEqual(token, adminSecret)) {
    const optionalDisplay =
      typeof req.headers["x-admin-user"] === "string" && req.headers["x-admin-user"].trim()
        ? req.headers["x-admin-user"].trim().slice(0, 60)
        : "admin";
    return {
      username: optionalDisplay,
      displayName: optionalDisplay === "admin" ? "مدیر کل" : optionalDisplay,
      role: "SUPER_ADMIN",
      via: "token",
    };
  }
  const cookieActor = parseVerifiedSession(readCookie(req, SESSION_COOKIE));
  if (cookieActor) {
    // Re-check active status for non-master staff accounts against DB so deactivated staff lose access immediately
    if (cookieActor.username !== "admin") {
      try {
        const dbUser = CommerceDB.getStaffUserByUsername(cookieActor.username);
        if (!dbUser || !dbUser.active) return null;
        const dbRoleUpper = String(dbUser.role || "").trim().toUpperCase();
        return {
          username: dbUser.username,
          displayName: dbUser.displayName,
          role: isAdminRole(dbRoleUpper) ? dbRoleUpper : "AUTHOR",
          via: "cookie",
        };
      } catch {
        return null;
      }
    }
    return cookieActor;
  }
  return null;
}

/** True only for a valid admin Bearer/x-admin-token or a valid signed session cookie. */
export function isAdminRequest(req: Request): boolean {
  return Boolean(getRequestAuthActor(req));
}

function hasInvalidCredentials(req: Request): boolean {
  return Boolean(presentedToken(req) || readCookie(req, SESSION_COOKIE));
}

export function setAdminSessionCookie(
  res: Response,
  actor: { username: string; displayName: string; role: AdminRole } = {
    username: "admin",
    displayName: "مدیر کل",
    role: "SUPER_ADMIN",
  }
): void {
  ensureInit();
  res.cookie(SESSION_COOKIE, signSession(Date.now() + SESSION_TTL_MS, actor), {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction(),
    path: "/",
    maxAge: SESSION_TTL_MS,
  });
}

export function clearAdminSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction(),
    path: "/",
  });
}

/** API middleware: 401 without credentials, 403 with credentials that are not valid. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (isAdminRequest(req)) return next();
  res.setHeader("Cache-Control", "no-store");
  if (hasInvalidCredentials(req)) {
    res.status(403).json({ error: "Forbidden: invalid or expired administrator credentials" });
    return;
  }
  res.status(401).json({ error: "Unauthorized: administrator authentication required" });
}

/** Role-Based Access Control middleware restricting sensitive mutations to authorized roles. */
export function requireRole(...allowedRoles: AdminRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const actor = getRequestAuthActor(req);
    if (!actor) {
      res.setHeader("Cache-Control", "no-store");
      if (hasInvalidCredentials(req)) {
        res.status(403).json({ error: "Forbidden: invalid or expired administrator credentials" });
        return;
      }
      res.status(401).json({ error: "Unauthorized: administrator authentication required" });
      return;
    }
    if (!allowedRoles.includes(actor.role)) {
      res.setHeader("Cache-Control", "no-store");
      res.status(403).json({
        error: `نقش کاربری شما (${actor.role}) مجوز انجام این عملیات را ندارد.`,
        code: "RBAC_FORBIDDEN",
        currentRole: actor.role,
        requiredRoles: allowedRoles,
      });
      return;
    }
    next();
  };
}

/** Resolve baseline + dynamic overrides for a Role. */
export function resolveRoleEffectiveGrants(
  roleId: string
): Record<PermissionKey, EffectivePermissionGrant> {
  const cleanRole = String(roleId || "").trim().toUpperCase();
  const result = {} as Record<PermissionKey, EffectivePermissionGrant>;

  if (cleanRole === "SUPER_ADMIN") {
    for (const key of ALL_PERMISSION_KEYS) {
      result[key] = {
        level: "FULL",
        actions: [...VALID_ACCESS_ACTIONS],
        source: "DEFAULT",
      };
    }
    return result;
  }

  const defaults = new Set<PermissionKey>(
    BUILTIN_ROLE_IDS.has(cleanRole) ? DEFAULT_ROLE_PERMISSIONS[cleanRole as BuiltinAdminRole] || [] : []
  );

  for (const key of ALL_PERMISSION_KEYS) {
    if (defaults.has(key)) {
      result[key] = {
        level: "FULL",
        actions: [...VALID_ACCESS_ACTIONS],
        source: "DEFAULT",
      };
    } else {
      result[key] = {
        level: "NONE",
        actions: [],
        source: "DEFAULT",
      };
    }
  }

  try {
    const roleOverrides = CommerceDB.listPermissionOverrides({ targetType: "ROLE", targetId: cleanRole });
    for (const ov of roleOverrides) {
      if (ov.isExpired) continue;
      if (ov.permissionKey in result) {
        const key = ov.permissionKey as PermissionKey;
        result[key] = {
          level: ov.level,
          actions: ov.level === "NONE" ? [] : ov.actions,
          source: "ROLE",
          expiresAt: ov.expiresAt,
        };
      }
    }
  } catch {
    // DB fallback to static defaults
  }

  return result;
}

/** Resolve effective permission grants for an actor (Role grants + individual User overrides). */
export function resolveActorPermissionGrants(actor: {
  username: string;
  role: string;
}): Record<PermissionKey, EffectivePermissionGrant> {
  const cleanRole = String(actor.role || "").trim().toUpperCase();
  const base = resolveRoleEffectiveGrants(cleanRole);
  if (cleanRole === "SUPER_ADMIN") {
    return base;
  }
  const cleanUser = String(actor.username || "").trim().toLowerCase();
  if (!cleanUser || cleanUser === "admin") {
    return base;
  }
  try {
    const userOverrides = CommerceDB.listPermissionOverrides({ targetType: "USER", targetId: cleanUser });
    for (const ov of userOverrides) {
      if (ov.isExpired) continue;
      if (ov.permissionKey in base) {
        const key = ov.permissionKey as PermissionKey;
        base[key] = {
          level: ov.level,
          actions: ov.level === "NONE" ? [] : ov.actions,
          source: "USER",
          expiresAt: ov.expiresAt,
        };
      }
    }
  } catch {
    // fallback
  }
  return base;
}

export function resolveActorPermissions(actor: { username: string; role: string }): PermissionKey[] {
  const grants = resolveActorPermissionGrants(actor);
  return ALL_PERMISSION_KEYS.filter((k) => grants[k].level !== "NONE" && grants[k].actions.length > 0);
}

export function resolveActorPermissionDetails(actor: { username: string; role: string }) {
  const grants = resolveActorPermissionGrants(actor);
  const details: Record<string, EffectivePermissionGrant> = {};
  for (const k of ALL_PERMISSION_KEYS) {
    if (grants[k].level !== "NONE" && grants[k].actions.length > 0) {
      details[k] = grants[k];
    }
  }
  return details;
}

export function actorHasPermission(
  actor: AdminActor | null | undefined,
  allowedPermissions: PermissionKey | PermissionKey[],
  requiredAction: AccessActionType = "VIEW"
): boolean {
  if (!actor) return false;
  if (String(actor.role).toUpperCase() === "SUPER_ADMIN") return true;
  const keys = Array.isArray(allowedPermissions) ? allowedPermissions : [allowedPermissions];
  const grants = resolveActorPermissionGrants(actor);
  return keys.some((k) => {
    const g = grants[k];
    return Boolean(g && g.level !== "NONE" && g.actions.includes(requiredAction));
  });
}

/** Dynamic section-level + action-type RBAC middleware. */
export function requirePermission(
  allowedPermissions: PermissionKey | PermissionKey[],
  requiredAction: AccessActionType = "VIEW"
) {
  const keys = Array.isArray(allowedPermissions) ? allowedPermissions : [allowedPermissions];
  return (req: Request, res: Response, next: NextFunction): void => {
    const actor = getRequestAuthActor(req);
    if (!actor) {
      res.setHeader("Cache-Control", "no-store");
      if (hasInvalidCredentials(req)) {
        res.status(403).json({ error: "Forbidden: invalid or expired administrator credentials" });
        return;
      }
      res.status(401).json({ error: "Unauthorized: administrator authentication required" });
      return;
    }
    if (!actorHasPermission(actor, keys, requiredAction)) {
      res.setHeader("Cache-Control", "no-store");
      res.status(403).json({
        error: `نقش یا حساب کاربری شما (${actor.role}) مجوز «${requiredAction}» در این بخش را ندارد.`,
        code: requiredAction === "VIEW" ? "RBAC_FORBIDDEN" : "RBAC_ACTION_FORBIDDEN",
        currentRole: actor.role,
        requiredPermissions: keys,
        requiredAction,
      });
      return;
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Browser login for /admin and /tasks (HTTP Basic -> signed session cookie)
// ---------------------------------------------------------------------------

const loginFailures = new Map<string, { count: number; resetAt: number }>();

function loginLimited(ip: string): boolean {
  const entry = loginFailures.get(ip);
  if (!entry) return false;
  if (entry.resetAt < Date.now()) {
    loginFailures.delete(ip);
    return false;
  }
  return entry.count >= MAX_LOGIN_FAILURES;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  if (loginFailures.size > 5000) {
    for (const [key, value] of loginFailures) if (value.resetAt < now) loginFailures.delete(key);
    if (loginFailures.size > 5000) loginFailures.clear();
  }
  const entry = loginFailures.get(ip);
  if (!entry || entry.resetAt < now) loginFailures.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  else entry.count += 1;
}

export function verifyUsernamePassword(
  usernameRaw: string,
  passwordRaw: string
): { username: string; displayName: string; role: AdminRole } | null {
  ensureInit();
  const username = String(usernameRaw || "").trim();
  const password = String(passwordRaw || "");
  if (!username || !password) return null;

  if (safeEqual(username.toLowerCase(), "admin")) {
    if (adminPassword) {
      if (safeEqual(password, adminPassword)) {
        return { username: "admin", displayName: "مدیر کل", role: "SUPER_ADMIN" };
      }
      return null;
    }
    const claimed = getClaimedAdminRecord();
    if (claimed && verifyClaimedPassword(password, claimed)) {
      return { username: "admin", displayName: "مدیر کل", role: "SUPER_ADMIN" };
    }
    return null;
  }

  try {
    const staff = CommerceDB.getStaffUserByUsername(username);
    if (!staff || !staff.active) return null;
    if (!verifyScryptHash(password, staff.passwordSalt, staff.passwordHash)) return null;
    CommerceDB.touchStaffLastLogin(staff.username);
    return {
      username: staff.username,
      displayName: staff.displayName,
      role: isAdminRole(staff.role) ? staff.role : "AUTHOR",
    };
  } catch {
    return null;
  }
}

export function handleStaffLoginAttempt(req: Request, res: Response): void {
  ensureInit();
  res.setHeader("Cache-Control", "no-store");
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (loginLimited(ip)) {
    res.status(429).json({ error: "تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً دقایقی دیگر تلاش کنید." });
    return;
  }
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const verified = verifyUsernamePassword(username, password);
  if (!verified) {
    recordLoginFailure(ip);
    res.status(401).json({ error: "نام کاربری یا رمز عبور نادرست است." });
    return;
  }
  loginFailures.delete(ip);
  setAdminSessionCookie(res, verified);
  res.json({ success: true, actor: verified });
}

export function isValidStaffPassword(password: string): boolean {
  return typeof password === "string" && password.length >= STAFF_MIN_PASSWORD_LENGTH && !KNOWN_LEAKED_VALUES.has(password);
}

function basicCredentialsValid(req: Request): { username: string; displayName: string; role: AdminRole } | null {
  const auth = req.headers.authorization;
  if (typeof auth !== "string") return null;
  const m = /^Basic\s+(.+)$/i.exec(auth);
  if (!m) return null;
  const decoded = Buffer.from(m[1], "base64").toString("utf8");
  const idx = decoded.indexOf(":");
  if (idx < 0) return null;
  return verifyUsernamePassword(decoded.slice(0, idx), decoded.slice(idx + 1));
}

const FIRST_RUN_CLAIM_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>راه‌اندازی اولیه دسترسی مدیریت | گُردیه</title>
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
    <h1>تنظیم رمز عبور اولیه مدیر</h1>
    <p>متغیر محیطی <code>ADMIN_PASSWORD</code> تنظیم نشده است. یک رمز عبور قوی (حداقل ۱۲ کاراکتر) انتخاب کنید تا پنل مدیریت قفل و فعال شود.</p>
    <div id="err" class="err"></div>
    <form id="f">
      <label>رمز عبور جدید مدیر (حداقل ۱۲ کاراکتر)</label>
      <input id="p1" type="password" minlength="12" required autocomplete="new-password" />
      <label>تکرار رمز عبور</label>
      <input id="p2" type="password" minlength="12" required autocomplete="new-password" />
      <button id="btn" type="submit">ثبت رمز و ورود به پنل</button>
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
        errEl.textContent = 'رمز عبور و تکرار آن یکسان نیست.';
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
          errEl.textContent = j.error || 'خطا در ثبت رمز عبور.';
          errEl.style.display = 'block';
          btn.disabled = false;
          return;
        }
        window.location.reload();
      } catch (ex) {
        errEl.textContent = 'خطا در برقراری ارتباط با سرور.';
        errEl.style.display = 'block';
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;

export function handleBootstrapClaim(req: Request, res: Response): void {
  ensureInit();
  res.setHeader("Cache-Control", "no-store");
  if (isProduction() && isStrictProdEnv()) {
    res.status(403).json({ error: "Bootstrap claim is disabled when STRICT_PRODUCTION_ENV=true; configure ADMIN_PASSWORD in environment." });
    return;
  }
  if (adminPassword) {
    res.status(409).json({ error: "ADMIN_PASSWORD is already configured." });
    return;
  }
  const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    res.status(400).json({ error: `رمز عبور باید حداقل ${MIN_PASSWORD_LENGTH} کاراکتر باشد.` });
    return;
  }
  if (KNOWN_LEAKED_VALUES.has(password)) {
    res.status(400).json({ error: "این رمز عبور غیرمجاز است؛ لطفاً رمز دیگری انتخاب کنید." });
    return;
  }

  // Atomic one-time claim inside SQLite (INSERT OR IGNORE fails closed on race)
  const { salt, hash } = hashScryptPassword(password);
  const record: ClaimedAdminRecord = { salt, hash, claimedAt: new Date().toISOString() };
  const db = CommerceDB.getRawDb();
  const insertRes = db.prepare(`
    INSERT OR IGNORE INTO kv_store (key, value) VALUES (?, ?)
  `).run(CLAIMED_ADMIN_KV_KEY, JSON.stringify(record));

  if (Number(insertRes.changes) === 0) {
    res.status(409).json({ error: "رمز عبور مدیر قبلاً ثبت شده است. برای ورود از نام کاربری admin استفاده کنید." });
    return;
  }

  setAdminSessionCookie(res, { username: "admin", displayName: "مدیر کل", role: "SUPER_ADMIN" });
  res.status(201).json({ success: true });
}

export function adminPageGuard(req: Request, res: Response, next: NextFunction): void {
  ensureInit();
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Cache-Control", "no-store");
  if (isAdminRequest(req)) return next();

  // First-run claim UI allowed unless STRICT_PRODUCTION_ENV=true or a password/claimed hash already exists (locks atomically on claim)
  if (!(isProduction() && isStrictProdEnv()) && !adminPassword && !getClaimedAdminRecord()) {
    res.status(200).type("text/html; charset=utf-8").send(FIRST_RUN_CLAIM_HTML);
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (loginLimited(ip)) {
    res.status(429).send("Too many failed login attempts. Try again later.");
    return;
  }
  const matchedActor = basicCredentialsValid(req);
  if (matchedActor) {
    loginFailures.delete(ip);
    setAdminSessionCookie(res, matchedActor);
    return next();
  }

  // The /admin route serves only the public SPA shell. Every privileged view
  // is gated by React session verification and every admin API is still
  // protected by apiAccessGuard + server-side RBAC. This allows the dedicated
  // rate-limited POST /api/v1/admin/login form to be reachable without HTTP
  // Basic's browser-native challenge. /tasks remains Basic-protected.
  const pagePath = (req.originalUrl || req.url).split("?")[0].replace(/\/+$/, "") || "/";
  if (pagePath === "/admin" && (req.method === "GET" || req.method === "HEAD")) {
    return next();
  }

  if (typeof req.headers.authorization === "string") recordLoginFailure(ip);
  res.setHeader("WWW-Authenticate", 'Basic realm="Gordiyeh Admin", charset="UTF-8"');
  res.status(401).send("Authentication required.");
}

// ---------------------------------------------------------------------------
// Deny-by-default API policy
// ---------------------------------------------------------------------------

const SEG = "[^/]+";
type Rule = { methods: readonly string[]; pattern: RegExp };
const rule = (methods: readonly string[], path: string): Rule => ({ methods, pattern: new RegExp(`^${path}$`, "i") });

/**
 * Routes the public storefront needs. Everything else under /api requires an administrator.
 * Paths are relative to /api with the optional /v1 prefix removed.
 */
export const PUBLIC_RULES: readonly Rule[] = [
  rule(["GET"], "/health"),
  rule(["GET"], "/bootstrap"), // handler returns a reduced payload to non-admins
  rule(["GET"], "/products"),
  rule(["GET"], `/products/${SEG}`),
  rule(["GET"], `/products/${SEG}/videos`),
  rule(["POST"], `/products/${SEG}/discover-media`),
  rule(["GET", "POST"], `/products/${SEG}/reviews`),
  rule(["POST"], `/products/${SEG}/stock-alert`),
  rule(["POST"], "/a11y/tts"),
  rule(["GET"], "/podcast/rss.xml"),
  rule(["GET"], "/podcast/public"),
  rule(["GET"], `/podcast/public/${SEG}`),
  rule(["POST"], "/podcast/webhooks/video"), // signature verified via HMAC / webhook secret inside handler
  rule(["GET"], "/podcast/oauth/youtube/callback"), // Google OAuth callback; verified via signed HMAC state
  rule(["GET"], `/orders/track/${SEG}`),
  rule(["GET"], "/customer/commerce/wallet"),
  rule(["GET", "POST"], "/customer/commerce/wishlist"),
  rule(["DELETE"], `/customer/commerce/wishlist/${SEG}`),
  rule(["POST"], "/customer/commerce/coupon/quote"),
  rule(["GET"], "/settings/store-features"),
  rule(["GET"], "/site-config"),
  rule(["GET"], "/adaptive-experience"),
  rule(["GET"], "/documents"),
  rule(["GET"], `/documents/${SEG}`),
  rule(["GET"], "/torob/feed"),
  rule(["GET"], "/torob/products"),
  rule(["GET"], "/integrations/torob/feed"),
  rule(["GET"], "/emalls/feed"),
  rule(["GET"], "/emalls/products"),
  rule(["GET"], "/integrations/emalls/feed"),
  rule(["GET", "POST", "DELETE"], "/support/sessions"),
  rule(["GET"], `/support/sessions/${SEG}`),
  rule(["POST"], `/support/sessions/${SEG}/messages`),
  rule(["POST"], "/support/chat"),
  rule(["POST"], "/support/attachments"),
  rule(["GET"], `/support/attachments/${SEG}`),
  rule(["GET"], "/support/availability"),
  rule(["GET"], "/support/config/public"),
  rule(["POST"], "/support/reports"),
  rule(["GET", "POST"], "/support/tickets"),
  rule(["GET"], `/support/tickets/${SEG}`),
  rule(["POST"], `/support/tickets/${SEG}/messages`),
  rule(["POST"], "/support/sourcing-requests"),
  rule(["POST"], "/companion/recommend"),
  rule(["GET", "POST", "DELETE"], `/customer/memory/${SEG}`),
  rule(["GET"], "/customer/orders"),
  rule(["POST"], "/customer/account/identify"),
  rule(["POST"], "/customer/register"),
  rule(["GET", "PUT"], "/customer/consents"),
  rule(["PATCH"], "/customer/account"),
  rule(["GET"], "/legal/documents"),
  rule(["GET"], `/legal/documents/${SEG}`),
  rule(["POST"], "/privacy/cookie-consent"),
  rule(["POST"], "/auth/otp/send"),
  rule(["POST"], "/auth/otp/verify"),
  rule(["GET"], "/auth/session"),
  rule(["POST"], "/auth/session/logout"),
  rule(["POST"], "/auth/session/logout-all"),
  rule(["POST"], "/newsletter/subscribe"),
  rule(["POST"], "/contact"),
  rule(["GET"], `/contact/track/${SEG}`),
  rule(["POST"], "/orders"),
  rule(["POST"], "/shipping/tapin/checkout-options"),
  rule(["POST"], "/shipping/tapin/checkout-quote"),
  rule(["POST"], `/orders/${SEG}/retry-payment`),
  rule(["GET", "POST"], `/customer/orders/${SEG}/refund-requests`),
  rule(["GET"], `/customer/orders/${SEG}/shipments`), // customer/guest token ownership is verified by the route handler
  rule(["POST"], `/customer/orders/${SEG}/refund-request`),
  rule(["POST"], "/payment/initiate"),
  rule(["POST"], "/payment/verify"),   // verifies bank transaction server-to-server with gateway
  rule(["POST"], "/payment/callback"), // signature enforced inside the handler
  rule(["POST"], "/admin/bootstrap-claim"), // atomically locks itself after first claim or when ADMIN_PASSWORD is set
  rule(["POST"], "/admin/login"), // rate-limited scrypt staff login issuing HttpOnly role cookie
  rule(["POST"], "/admin/logout"),
];

export function normaliseApiPath(rawPath: string): string {
  let p = rawPath || "/";
  p = p.replace(/^\/v1(?=\/|$)/i, "");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p || "/";
}

export function isPublicApiRoute(method: string, rawPath: string): boolean {
  const m = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
  const p = normaliseApiPath(rawPath);
  return PUBLIC_RULES.some((r) => r.methods.includes(m) && r.pattern.test(p));
}

/** Mount with app.use("/api", apiAccessGuard) BEFORE any /api router. */
export function apiAccessGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "OPTIONS") return next();
  if (isPublicApiRoute(req.method, req.path)) return next();
  return requireAdmin(req, res, next);
}
