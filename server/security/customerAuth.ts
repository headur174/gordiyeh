import crypto from "node:crypto";
import type { Request } from "express";
import { getAdminSigningSecret, isAdminRequest, safeEqual } from "./adminAuth";
import { CommerceDB } from "../db";

const CUSTOMER_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function getCustomerSigningKey(): Buffer {
  const baseSecret = process.env.SESSION_SECRET?.trim() || getAdminSigningSecret();
  return crypto.createHmac("sha256", baseSecret).update("gordiyeh-customer-session-v1").digest();
}

export function signCustomerToken(
  phone: string,
  metadata?: { userAgent?: string; ipHash?: string }
): string {
  const exp = Date.now() + CUSTOMER_TTL_MS;
  const sessionId = crypto.randomUUID();
  CommerceDB.createCustomerSession({
    phone,
    sessionId,
    userAgent: metadata?.userAgent,
    ipHash: metadata?.ipHash,
    expiresAt: new Date(exp).toISOString(),
  });
  const payload = Buffer.from(
    JSON.stringify({ phone, sub: phone, verified: true, exp, sid: sessionId }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", getCustomerSigningKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function extractPresentedCustomerToken(req: Request): string | null {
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
  return readCookieValue(req, "gordiyeh_customer_session");
}

export function verifyCustomerToken(token: string | null | undefined, expectedPhone?: string): { valid: boolean; phone?: string } {
  if (!token) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { valid: false };

  const expectedSig = crypto
    .createHmac("sha256", getCustomerSigningKey())
    .update(payloadB64)
    .digest("base64url");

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
    if (typeof decoded.sid !== "string" || !CommerceDB.isCustomerSessionActive(decoded.sid, decoded.phone)) {
      return { valid: false };
    }
    return { valid: true, phone: decoded.phone };
  } catch {
    return { valid: false };
  }
}

export function revokeCustomerToken(token: string | null | undefined): boolean {
  const verified = verifyCustomerToken(token);
  if (!verified.valid || !verified.phone || !token) return false;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
    return typeof payload.sid === "string" && CommerceDB.revokeCustomerSession(payload.sid, verified.phone);
  } catch {
    return false;
  }
}

export function signGuestPhoneToken(phone: string): string {
  const exp = Date.now() + CUSTOMER_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ phone, sub: phone, guest: true, exp }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", getCustomerSigningKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGuestPhoneToken(
  token: string | null | undefined,
  expectedPhone?: string
): { valid: boolean; phone?: string } {
  if (!token) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { valid: false };

  const expectedSig = crypto
    .createHmac("sha256", getCustomerSigningKey())
    .update(payloadB64)
    .digest("base64url");

  if (!safeEqual(sig, expectedSig)) return { valid: false };

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!decoded || decoded.guest !== true || typeof decoded.phone !== "string") {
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

export function signPaymentVerifyToken(orderNumber: string, phone?: string): string {
  const exp = Date.now() + 2 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ kind: "pay_verify", orderNumber, phone: phone || "", exp }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", getCustomerSigningKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyPaymentVerifyToken(
  token: string | null | undefined,
  expectedOrderNumber: string,
  expectedPhone?: string
): boolean {
  if (!token || !expectedOrderNumber) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getCustomerSigningKey())
    .update(payloadB64)
    .digest("base64url");

  if (!safeEqual(sig, expectedSig)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!decoded || decoded.kind !== "pay_verify" || decoded.orderNumber !== expectedOrderNumber) {
      return false;
    }
    if (typeof decoded.exp !== "number" || decoded.exp < Date.now()) {
      return false;
    }
    if (expectedPhone && decoded.phone && decoded.phone !== expectedPhone) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function readCookieValue(req: Request, cookieName: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() !== cookieName) continue;
    try {
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      return val || null;
    } catch {
      return null;
    }
  }
  return null;
}

export function extractPresentedGuestToken(req: Request): string | null {
  const customHeader = req.headers["x-guest-token"];
  if (typeof customHeader === "string" && customHeader.trim()) {
    return customHeader.trim();
  }
  return readCookieValue(req, "gordiyeh_guest_session");
}

export function setGuestSessionCookie(res: { setHeader: (name: string, val: string | string[]) => any; getHeader: (name: string) => any }, token: string, req?: Request): void {
  const isHttps =
    process.env.NODE_ENV === "production" ||
    Boolean(req && (req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https")));
  const parts = [
    `gordiyeh_guest_session=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(CUSTOMER_TTL_MS / 1000)}`,
  ];
  if (isHttps) parts.push("Secure");
  const prev = res.getHeader("Set-Cookie");
  const nextCookie = parts.join("; ");
  if (Array.isArray(prev)) {
    res.setHeader("Set-Cookie", [...prev, nextCookie]);
  } else if (typeof prev === "string" && prev) {
    res.setHeader("Set-Cookie", [prev, nextCookie]);
  } else {
    res.setHeader("Set-Cookie", nextCookie);
  }
}

export function setCustomerSessionCookie(
  res: { setHeader: (name: string, value: string | string[]) => any; getHeader: (name: string) => any },
  token: string,
  req?: Request
): void {
  const isHttps = process.env.NODE_ENV === "production" || Boolean(req && (req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https")));
  const parts = [
    `gordiyeh_customer_session=${encodeURIComponent(token)}`,
    "Path=/", "HttpOnly", "SameSite=Lax",
    `Max-Age=${Math.floor(CUSTOMER_TTL_MS / 1000)}`,
  ];
  if (isHttps) parts.push("Secure");
  const cookie = parts.join("; ");
  const previous = res.getHeader("Set-Cookie");
  if (Array.isArray(previous)) res.setHeader("Set-Cookie", [...previous, cookie]);
  else if (typeof previous === "string" && previous) res.setHeader("Set-Cookie", [previous, cookie]);
  else res.setHeader("Set-Cookie", cookie);
}

export function clearCustomerSessionCookie(
  res: { setHeader: (name: string, value: string | string[]) => any; getHeader: (name: string) => any },
  req?: Request
): void {
  const isHttps = process.env.NODE_ENV === "production" || Boolean(req && (req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https")));
  const parts = [
    "gordiyeh_customer_session=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (isHttps) parts.push("Secure");
  const cookie = parts.join("; ");
  const previous = res.getHeader("Set-Cookie");
  if (Array.isArray(previous)) res.setHeader("Set-Cookie", [...previous, cookie]);
  else if (typeof previous === "string" && previous) res.setHeader("Set-Cookie", [previous, cookie]);
  else res.setHeader("Set-Cookie", cookie);
}


export function clearGuestSessionCookie(
  res: { setHeader: (name: string, value: string | string[]) => any; getHeader: (name: string) => any },
  req?: Request
): void {
  const isHttps = process.env.NODE_ENV === "production" || Boolean(req && (req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https")));
  const parts = [
    "gordiyeh_guest_session=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (isHttps) parts.push("Secure");
  const cookie = parts.join("; ");
  const previous = res.getHeader("Set-Cookie");
  if (Array.isArray(previous)) res.setHeader("Set-Cookie", [...previous, cookie]);
  else if (typeof previous === "string" && previous) res.setHeader("Set-Cookie", [previous, cookie]);
  else res.setHeader("Set-Cookie", cookie);
}

export function isVerifiedCustomerAuthorized(req: Request, phone: string): boolean {
  if (isAdminRequest(req)) return true;
  const token = extractPresentedCustomerToken(req);
  return verifyCustomerToken(token, phone).valid;
}

/**
 * Checks whether access to a phone-scoped resource is permitted:
 *  - Administrators are always permitted.
 *  - OTP-verified accounts require a valid signed customer session token matching that phone.
 *  - Unverified guest accounts require either a valid OTP customer token OR an HMAC-signed guest session token
 *    minted when that browser created its order or initialized a fresh guest session.
 */
export function checkPhoneAccess(req: Request, phone: string): { allowed: boolean; isVerifiedAccount: boolean } {
  if (isAdminRequest(req)) {
    return { allowed: true, isVerifiedAccount: false };
  }
  const account = CommerceDB.getCustomerAccountByPhone(phone);
  const customerToken = extractPresentedCustomerToken(req);
  if (verifyCustomerToken(customerToken, phone).valid) {
    return { allowed: true, isVerifiedAccount: Boolean(account?.isVerified) };
  }
  if (!account || !account.isVerified) {
    const guestToken = extractPresentedGuestToken(req);
    if (verifyGuestPhoneToken(guestToken, phone).valid) {
      return { allowed: true, isVerifiedAccount: false };
    }
    return { allowed: false, isVerifiedAccount: false };
  }
  return { allowed: false, isVerifiedAccount: true };
}

/**
 * Strict authorization check for /customer/memory/:customerId.
 * Never skips non-phone IDs (e.g. cust_guest_me): requires either an authenticated administrator
 * OR a valid signed customer token matching the customer ID / phone.
 */
export function checkCustomerMemoryAccess(
  req: Request,
  customerId: string,
  normalizedPhone: string
): { allowed: boolean } {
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
