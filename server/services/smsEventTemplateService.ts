import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CryptoVault } from "../cryptoVault";
import { BUILTIN_ROLE_IDS } from "../security/permissionsCatalog";
import { getNotificationEventDefinition } from "./notificationEventCatalog";

export type SmsProviderKey = "SMS_IR" | "KAVENEGAR" | "MELIPAYAMAK" | "IPPANEL" | "CUSTOM";
export type SmsRecipientType = "CUSTOMER" | "ADMIN";
export type SmsTemplateType = "VERIFY" | "LOOKUP" | "BODY_ID" | "PATTERN" | "WEBHOOK";

export interface SmsTemplateBindingInput {
  eventKey: string;
  provider: SmsProviderKey;
  templateId: string;
  templateType: SmsTemplateType;
  parameterNames: string[];
  recipientType: SmsRecipientType;
  priority?: number;
  enabled: boolean;
}

export interface SmsProviderCredentials {
  apiKey?: string;
  sender?: string;
  username?: string;
  password?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  allowedHosts?: string[];
}

export interface SmsSendResult {
  success: boolean;
  status: "SENT" | "FAILED" | "SKIPPED" | "ALREADY_SENT";
  provider?: SmsProviderKey;
  messageId?: string;
  error?: string;
  attempts: Array<{ provider: SmsProviderKey; status: "SENT" | "FAILED"; messageId?: string; error?: string }>;
  recipientMasked?: string;
}


function isValidAdminRoleId(db: DatabaseSync, value: string): boolean {
  const role = String(value || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,31}$/.test(role)) return false;
  if (BUILTIN_ROLE_IDS.has(role)) return true;
  try {
    return Boolean(db.prepare("SELECT 1 AS found FROM rbac_roles WHERE id = ? LIMIT 1").get(role));
  } catch {
    return false;
  }
}

export function isSmsRecipientAssignedToAnyRole(assignedRoles: string[], targetRoles: string[]): boolean {
  const assigned = new Set(assignedRoles.map((role) => String(role).trim().toUpperCase()));
  return targetRoles.some((role) => assigned.has(String(role).trim().toUpperCase()));
}

function sanitizeSmsError(value: unknown): string {
  return String(value instanceof Error ? value.message : value || "خطای نامشخص سرویس پیامک")
    .replace(/09\d{9}/g, "09*********")
    .replace(/(api[_-]?key|authorization|password|secret|token)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
    .slice(0, 400);
}

function isAmbiguousSmsTransportError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : "";
  const message = String(error instanceof Error ? error.message : error || "").toLowerCase();
  return name === "AbortError" || name === "TimeoutError" ||
    /timeout|timed out|abort|econnreset|socket hang up|fetch failed|network error|econnrefused|http\s+(408|5\d\d)\b/.test(message);
}

function nowIso(): string { return new Date().toISOString(); }
function maskPhone(phone: string): string { return phone.replace(/^(\d{3})\d{5}(\d{2})$/, "$1*****$2"); }
function normalizePhone(phone: string): string {
  const clean = String(phone || "").replace(/[\s()-]/g, "");
  if (!/^09\d{9}$/.test(clean)) throw new Error("شماره موبایل باید با فرمت 09xxxxxxxxx وارد شود.");
  return clean;
}
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function parseArray(value: unknown): string[] {
  try {
    const data = JSON.parse(String(value || "[]"));
    return Array.isArray(data) ? data.map((item) => String(item)) : [];
  } catch { return []; }
}
function providerTemplateType(provider: SmsProviderKey): SmsTemplateType {
  const templateTypes: Record<SmsProviderKey, SmsTemplateType> = {
    SMS_IR: "VERIFY",
    KAVENEGAR: "LOOKUP",
    MELIPAYAMAK: "BODY_ID",
    IPPANEL: "PATTERN",
    CUSTOM: "WEBHOOK",
  };
  return templateTypes[provider];
}
function assertSafeCustomUrl(value: string, allowedHosts: string[]): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443") {
    throw new Error("Webhook سفارشی باید HTTPS و بدون اطلاعات ورود یا پورت غیرمعمول باشد.");
  }
  const host = url.hostname.toLowerCase();
  if (!allowedHosts.map((item) => item.toLowerCase()).includes(host)) {
    throw new Error("دامنه Webhook باید دقیقاً در فهرست مجاز ثبت شده باشد.");
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) {
    throw new Error("نشانی داخلی یا خصوصی برای Webhook مجاز نیست.");
  }
  return url;
}

export class SmsEventTemplateService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly fetcher: typeof fetch = fetch
  ) {
    this.ensureSchema();
  }

  public ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sms_event_template_bindings (
        event_key TEXT NOT NULL,
        provider TEXT NOT NULL CHECK(provider IN ('SMS_IR','KAVENEGAR','MELIPAYAMAK','IPPANEL','CUSTOM')),
        template_id TEXT NOT NULL,
        template_type TEXT NOT NULL CHECK(template_type IN ('VERIFY','LOOKUP','BODY_ID','PATTERN','WEBHOOK')),
        parameter_names_json TEXT NOT NULL DEFAULT '[]',
        recipient_type TEXT NOT NULL CHECK(recipient_type IN ('CUSTOMER','ADMIN')),
        priority INTEGER NOT NULL DEFAULT 100,
        enabled INTEGER NOT NULL DEFAULT 0,
        updated_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(event_key, provider, recipient_type)
      );
      CREATE INDEX IF NOT EXISTS idx_sms_template_event_enabled
        ON sms_event_template_bindings(event_key, recipient_type, enabled, priority);

      CREATE TABLE IF NOT EXISTS sms_provider_credentials (
        provider TEXT PRIMARY KEY CHECK(provider IN ('SMS_IR','KAVENEGAR','MELIPAYAMAK','IPPANEL','CUSTOM')),
        credentials_encrypted TEXT NOT NULL,
        updated_by TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sms_delivery_attempts (
        id TEXT PRIMARY KEY,
        dedupe_key TEXT NOT NULL,
        event_key TEXT NOT NULL,
        provider TEXT NOT NULL,
        recipient_blind_index TEXT NOT NULL,
        recipient_masked TEXT NOT NULL,
        recipient_type TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('SENT','FAILED','SKIPPED')),
        provider_message_id TEXT NOT NULL DEFAULT '',
        error_message TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(dedupe_key, provider, recipient_blind_index)
      );
      CREATE INDEX IF NOT EXISTS idx_sms_delivery_attempt_event
        ON sms_delivery_attempts(event_key, created_at DESC);

      CREATE TABLE IF NOT EXISTS sms_delivery_events (
        id TEXT PRIMARY KEY,
        dedupe_key TEXT NOT NULL,
        event_key TEXT NOT NULL,
        provider TEXT NOT NULL,
        recipient_blind_index TEXT NOT NULL,
        recipient_masked TEXT NOT NULL,
        recipient_type TEXT NOT NULL CHECK(recipient_type IN ('CUSTOMER','ADMIN')),
        status TEXT NOT NULL CHECK(status IN ('SENT','FAILED')),
        provider_message_id TEXT NOT NULL DEFAULT '',
        error_message TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sms_delivery_events_recent
        ON sms_delivery_events(event_key, created_at DESC);

      CREATE TABLE IF NOT EXISTS sms_delivery_claims (
        dedupe_key TEXT NOT NULL,
        recipient_blind_index TEXT NOT NULL,
        event_key TEXT NOT NULL,
        recipient_type TEXT NOT NULL CHECK(recipient_type IN ('CUSTOMER','ADMIN')),
        status TEXT NOT NULL CHECK(status IN ('PROCESSING','SENT','FAILED','UNKNOWN')),
        lease_until TEXT NOT NULL DEFAULT '',
        provider TEXT NOT NULL DEFAULT '',
        provider_message_id TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        PRIMARY KEY(dedupe_key, recipient_blind_index)
      );

      CREATE TABLE IF NOT EXISTS admin_sms_recipients (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        phone_blind_index TEXT NOT NULL UNIQUE,
        phone_encrypted TEXT NOT NULL,
        roles_json TEXT NOT NULL DEFAULT '[]',
        phone_masked TEXT NOT NULL DEFAULT '•••••••••••',
        enabled INTEGER NOT NULL DEFAULT 1,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  public hasEnabledBindings(eventKey: string, recipientType: SmsRecipientType): boolean {
    const row = this.db.prepare(`
      SELECT 1 AS found FROM sms_event_template_bindings
      WHERE event_key = ? AND recipient_type = ? AND enabled = 1 LIMIT 1
    `).get(String(eventKey || "").toUpperCase(), recipientType);
    return Boolean(row);
  }

  public hasAdminRecipients(roles: string[]): boolean {
    const normalized = roles.map((role) => String(role).toUpperCase());
    const rows = this.db.prepare("SELECT roles_json FROM admin_sms_recipients WHERE enabled = 1").all() as any[];
    return rows.some((row) => isSmsRecipientAssignedToAnyRole(parseArray(row.roles_json), normalized));
  }

  public listBindings() {
    const rows = this.db.prepare("SELECT * FROM sms_event_template_bindings ORDER BY event_key, recipient_type, priority, provider").all() as any[];
    return rows.map((row) => ({
      eventKey: row.event_key,
      provider: row.provider,
      templateId: row.template_id,
      templateType: row.template_type,
      parameterNames: parseArray(row.parameter_names_json),
      recipientType: row.recipient_type,
      priority: Number(row.priority),
      enabled: Number(row.enabled) === 1,
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    }));
  }

  public upsertBinding(input: SmsTemplateBindingInput, actor: string) {
    const eventKey = String(input.eventKey || "").trim().toUpperCase();
    const provider = input.provider;
    const recipientType = input.recipientType;
    const expectedType = providerTemplateType(provider);
    const templateId = String(input.templateId || "").trim().slice(0, 120);
    const names = (input.parameterNames || []).map((name) => String(name).trim()).filter(Boolean).slice(0, 10);
    if (!/^[A-Z][A-Z0-9_.-]{1,79}$/.test(eventKey)) throw new Error("کلید رویداد پیامک معتبر نیست.");
    if (!getNotificationEventDefinition(eventKey)) {
      throw new Error("این رویداد در کاتالوگ رسمی اعلان‌های گوردیه تعریف نشده است.");
    }
    if (!["SMS_IR", "KAVENEGAR", "MELIPAYAMAK", "IPPANEL", "CUSTOM"].includes(provider)) throw new Error("ارائه‌دهنده پیامک معتبر نیست.");
    if (input.templateType !== expectedType) throw new Error("نوع قالب با ارائه‌دهنده انتخاب‌شده سازگار نیست.");
    if (provider !== "CUSTOM" && !templateId) throw new Error("شناسه قالب الزامی است.");
    if ((provider === "SMS_IR" || provider === "MELIPAYAMAK") && !/^[1-9]\d{0,14}$/.test(templateId)) {
      throw new Error("شناسه قالب SMS.ir و Body ID ملی‌پیامک باید عدد صحیح مثبت باشد.");
    }
    if (names.length > 10 || names.some((name) => !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name))) {
      throw new Error("نام پارامترهای قالب نامعتبر است؛ حداکثر ۱۰ نام انگلیسی معتبر مجاز است.");
    }
    if (provider === "KAVENEGAR" && names.length > 3) throw new Error("الگوی Lookup کاوه‌نگار حداکثر سه پارامتر توکن دارد.");
    if (!["CUSTOMER", "ADMIN"].includes(recipientType)) throw new Error("نوع گیرنده معتبر نیست.");
    if (new Set(names).size !== names.length) throw new Error("نام پارامترهای قالب نباید تکراری باشد.");
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO sms_event_template_bindings
      (event_key, provider, template_id, template_type, parameter_names_json, recipient_type,
       priority, enabled, updated_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(event_key, provider, recipient_type) DO UPDATE SET
        template_id = excluded.template_id,
        template_type = excluded.template_type,
        parameter_names_json = excluded.parameter_names_json,
        priority = excluded.priority,
        enabled = excluded.enabled,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).run(
      eventKey, provider, templateId, expectedType, JSON.stringify(names), recipientType,
      Math.max(1, Math.min(1000, Math.trunc(Number(input.priority) || 100))),
      input.enabled ? 1 : 0, String(actor || "admin").slice(0, 100), now, now
    );
    return this.listBindings().find((row) =>
      row.eventKey === eventKey && row.provider === provider && row.recipientType === recipientType
    ) || null;
  }

  public async saveProviderCredentials(provider: SmsProviderKey, credentials: SmsProviderCredentials, actor: string) {
    const current = this.getProviderCredentials(provider);
    const next: SmsProviderCredentials = { ...current };
    for (const key of ["apiKey", "sender", "username", "password", "webhookUrl", "webhookSecret"] as const) {
      const value = credentials[key];
      if (value !== undefined && String(value).trim() !== "") next[key] = String(value).trim();
    }
    if (credentials.allowedHosts !== undefined) {
      next.allowedHosts = credentials.allowedHosts.map((host) => String(host).trim().toLowerCase()).filter(Boolean).slice(0, 20);
    }
    if (provider === "CUSTOM" && next.webhookUrl) {
      assertSafeCustomUrl(next.webhookUrl, next.allowedHosts || []);
      if (!next.webhookSecret || next.webhookSecret.length < 24) throw new Error("Secret وب‌هوک سفارشی باید حداقل ۲۴ نویسه باشد.");
    }
    if (provider === "MELIPAYAMAK" && (!next.username || !next.password)) {
      throw new Error("برای ملی‌پیامک نام کاربری و رمز عبور API الزامی است.");
    }
    if (provider !== "CUSTOM" && provider !== "MELIPAYAMAK" && !next.apiKey) {
      throw new Error("API Key این ارائه‌دهنده ثبت نشده است.");
    }
    if (provider === "IPPANEL" && !next.sender) {
      throw new Error("شماره/خط ارسال برای این ارائه‌دهنده الزامی است.");
    }
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO sms_provider_credentials(provider, credentials_encrypted, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(provider) DO UPDATE SET
        credentials_encrypted = excluded.credentials_encrypted,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).run(provider, CryptoVault.encryptJson(next), String(actor || "admin").slice(0, 100), now);
    return this.getProviderCredentialStatus(provider);
  }

  public getProviderCredentials(provider: SmsProviderKey): SmsProviderCredentials {
    const row = this.db.prepare("SELECT credentials_encrypted FROM sms_provider_credentials WHERE provider = ?").get(provider) as any;
    if (!row?.credentials_encrypted) return {};
    try {
      return (CryptoVault.decryptJson(row.credentials_encrypted) as SmsProviderCredentials) || {};
    } catch {
      return {};
    }
  }

  public getProviderCredentialStatus(provider: SmsProviderKey) {
    const c = this.getProviderCredentials(provider);
    const mask = (value?: string) => value ? value.length < 8 ? "••••••" : `${value.slice(0, 3)}••••••${value.slice(-2)}` : "";
    return {
      provider,
      configured: provider === "MELIPAYAMAK" ? Boolean(c.username && c.password) :
        provider === "CUSTOM" ? Boolean(c.webhookUrl && c.webhookSecret) : Boolean(c.apiKey),
      apiKeyMasked: mask(c.apiKey),
      usernameMasked: mask(c.username),
      sender: c.sender || "",
      webhookHost: (() => { try { return c.webhookUrl ? new URL(c.webhookUrl).host : ""; } catch { return ""; } })(),
      hasWebhookSecret: Boolean(c.webhookSecret),
      updatedAt: (this.db.prepare("SELECT updated_at FROM sms_provider_credentials WHERE provider = ?").get(provider) as any)?.updated_at || null,
    };
  }

  public listProviderCredentialStatus() {
    return (["SMS_IR", "KAVENEGAR", "MELIPAYAMAK", "IPPANEL", "CUSTOM"] as SmsProviderKey[]).map((provider) => this.getProviderCredentialStatus(provider));
  }

  public addAdminRecipient(input: { label: string; phone: string; roles: string[] }, actor: string) {
    const phone = normalizePhone(input.phone);
    const id = `smsadmin_${crypto.randomUUID()}`;
    const requestedRoles = [...new Set((input.roles || []).map((role) => String(role).trim().toUpperCase()))];
    const roles = requestedRoles.filter((role) => isValidAdminRoleId(this.db, role));
    if (!roles.length || roles.length !== requestedRoles.length) {
      throw new Error("شناسه نقش گیرنده پیامک معتبر نیست.");
    }
    const blindIndex = CryptoVault.blindIndex(phone);
    this.db.prepare(`
      INSERT INTO admin_sms_recipients
      (id, label, phone_blind_index, phone_encrypted, roles_json, phone_masked, enabled, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT(phone_blind_index) DO UPDATE SET
        label = excluded.label, phone_encrypted = excluded.phone_encrypted,
        roles_json = excluded.roles_json, phone_masked = excluded.phone_masked, enabled = 1, updated_at = excluded.updated_at
    `).run(
      id, String(input.label || "مدیر").trim().slice(0, 80) || "مدیر",
      blindIndex, CryptoVault.encryptJson({ phone }), JSON.stringify(roles), maskPhone(phone),
      String(actor || "admin").slice(0, 100), nowIso(), nowIso()
    );
    return this.listAdminRecipients();
  }

  public listAdminRecipients() {
    return (this.db.prepare("SELECT id, label, phone_masked, roles_json, enabled, created_by, created_at, updated_at FROM admin_sms_recipients ORDER BY created_at DESC").all() as any[]).map((row) => ({
      id: row.id,
      label: row.label,
      phoneMasked: row.phone_masked,
      roles: parseArray(row.roles_json),
      enabled: Number(row.enabled) === 1,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  public setAdminRecipientEnabled(id: string, enabled: boolean) {
    this.db.prepare("UPDATE admin_sms_recipients SET enabled = ?, updated_at = ? WHERE id = ?")
      .run(enabled ? 1 : 0, nowIso(), id);
    return this.listAdminRecipients();
  }

  private getAdminPhonesForRole(role: string): string[] {
    const rows = this.db.prepare("SELECT phone_encrypted, roles_json FROM admin_sms_recipients WHERE enabled = 1").all() as any[];
    const normalized = String(role || "").toUpperCase();
    return rows.filter((row) => {
      const roles = parseArray(row.roles_json);
      return isSmsRecipientAssignedToAnyRole(roles, [normalized]);
    }).map((row) => {
      try { return String((CryptoVault.decryptJson(row.phone_encrypted) as any)?.phone || ""); }
      catch { return ""; }
    }).filter(Boolean);
  }

  private claimDelivery(input: {
    dedupeKey: string;
    recipientBlindIndex: string;
    eventKey: string;
    recipientType: SmsRecipientType;
  }): { status: "CLAIMED" | "SENT" | "IN_PROGRESS" | "UNKNOWN"; provider?: string; messageId?: string } {
    const now = nowIso();
    const leaseUntil = new Date(Date.now() + 60_000).toISOString();
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const current = this.db.prepare(`
        SELECT status, lease_until, provider, provider_message_id
        FROM sms_delivery_claims WHERE dedupe_key = ? AND recipient_blind_index = ? LIMIT 1
      `).get(input.dedupeKey, input.recipientBlindIndex) as any;

      if (current?.status === "SENT") {
        this.db.exec("COMMIT;");
        return { status: "SENT", provider: current.provider, messageId: current.provider_message_id };
      }
      if (current?.status === "UNKNOWN") {
        this.db.exec("COMMIT;");
        return { status: "UNKNOWN", provider: current.provider, messageId: current.provider_message_id };
      }
      if (current?.status === "PROCESSING") {
        if (String(current.lease_until || "") > now) {
          this.db.exec("COMMIT;");
          return { status: "IN_PROGRESS" };
        }
        // An expired lease may mean the provider accepted the message but the process died
        // before persisting the response. Never resend automatically in this ambiguous state.
        this.db.prepare(`
          UPDATE sms_delivery_claims SET status = 'UNKNOWN', updated_at = ?
          WHERE dedupe_key = ? AND recipient_blind_index = ? AND status = 'PROCESSING'
        `).run(now, input.dedupeKey, input.recipientBlindIndex);
        this.db.exec("COMMIT;");
        return { status: "UNKNOWN" };
      }

      this.db.prepare(`
        INSERT INTO sms_delivery_claims
          (dedupe_key, recipient_blind_index, event_key, recipient_type, status, lease_until, updated_at)
        VALUES (?, ?, ?, ?, 'PROCESSING', ?, ?)
        ON CONFLICT(dedupe_key, recipient_blind_index) DO UPDATE SET
          event_key = excluded.event_key,
          recipient_type = excluded.recipient_type,
          status = 'PROCESSING',
          lease_until = excluded.lease_until,
          provider = '',
          provider_message_id = '',
          updated_at = excluded.updated_at
      `).run(input.dedupeKey, input.recipientBlindIndex, input.eventKey, input.recipientType, leaseUntil, now);
      this.db.exec("COMMIT;");
      return { status: "CLAIMED" };
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  private finishClaim(
    dedupeKey: string,
    recipientBlindIndex: string,
    status: "SENT" | "FAILED" | "UNKNOWN",
    provider = "",
    messageId = ""
  ): void {
    this.db.prepare(`
      UPDATE sms_delivery_claims
      SET status = ?, lease_until = '', provider = ?, provider_message_id = ?, updated_at = ?
      WHERE dedupe_key = ? AND recipient_blind_index = ?
    `).run(status, provider, messageId, nowIso(), dedupeKey, recipientBlindIndex);
  }

  public async sendEvent(input: {
    eventKey: string;
    recipientType: SmsRecipientType;
    recipient: string;
    parameters: Record<string, unknown>;
    dedupeKey: string;
    targetRole?: string;
  }): Promise<SmsSendResult> {
    const eventKey = String(input.eventKey || "").trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_.-]{1,79}$/.test(eventKey) || !getNotificationEventDefinition(eventKey)) {
      throw new Error("کلید رویداد پیامک در کاتالوگ رسمی گوردیه معتبر نیست.");
    }
    const recipient = normalizePhone(input.recipient);
    const recipientBlindIndex = CryptoVault.blindIndex(recipient);
    const dedupeKey = String(input.dedupeKey || "").trim().slice(0, 240);
    if (!dedupeKey) throw new Error("کلید جلوگیری از ارسال تکراری الزامی است.");

    const bindings = this.db.prepare(`
      SELECT * FROM sms_event_template_bindings
      WHERE event_key = ? AND recipient_type = ? AND enabled = 1
      ORDER BY priority ASC, updated_at DESC
    `).all(eventKey, input.recipientType) as any[];
    if (!bindings.length) {
      return { success: false, status: "SKIPPED", error: "برای این رویداد و نوع گیرنده قالب فعال پیامکی تنظیم نشده است.", attempts: [] };
    }

    const claim = this.claimDelivery({ dedupeKey, recipientBlindIndex, eventKey, recipientType: input.recipientType });
    if (claim.status === "SENT") {
      return { success: true, status: "ALREADY_SENT", provider: claim.provider as SmsProviderKey, messageId: claim.messageId, attempts: [] };
    }
    if (claim.status === "IN_PROGRESS") {
      return { success: false, status: "SKIPPED", error: "ارسال همین پیامک در حال انجام است؛ درخواست تکراری اجرا نشد.", attempts: [] };
    }
    if (claim.status === "UNKNOWN") {
      return { success: false, status: "SKIPPED", error: "نتیجه ارسال قبلی مبهم است؛ برای جلوگیری از پیامک تکراری، ارسال خودکار متوقف شد و بررسی دستی لازم است.", attempts: [] };
    }

    const attempts: SmsSendResult["attempts"] = [];
    for (const binding of bindings) {
      const provider = binding.provider as SmsProviderKey;
      const credentials = this.getProviderCredentials(provider);
      try {
        const response = await this.sendViaProvider(provider, credentials, {
          recipient,
          templateId: String(binding.template_id || ""),
          parameterNames: parseArray(binding.parameter_names_json),
          parameters: input.parameters,
          eventKey,
        });
        const messageId = response.messageId || "";
        this.recordAttempt({
          dedupeKey, eventKey, provider, recipient, recipientBlindIndex,
          recipientType: input.recipientType, status: "SENT", messageId,
        });
        this.finishClaim(dedupeKey, recipientBlindIndex, "SENT", provider, messageId);
        attempts.push({ provider, status: "SENT", messageId });
        return { success: true, status: "SENT", provider, messageId, attempts };
      } catch (error: any) {
        const message = sanitizeSmsError(error);
        this.recordAttempt({
          dedupeKey, eventKey, provider, recipient, recipientBlindIndex,
          recipientType: input.recipientType, status: "FAILED", error: message,
        });
        attempts.push({ provider, status: "FAILED", error: message });
        if (isAmbiguousSmsTransportError(error)) {
          this.finishClaim(dedupeKey, recipientBlindIndex, "UNKNOWN", provider);
          return {
            success: false,
            status: "FAILED",
            error: "نتیجه ارسال از سرویس‌دهنده قطعی نیست؛ برای جلوگیری از ارسال تکراری، تلاش خودکار بعدی مسدود شد.",
            attempts,
          };
        }
      }
    }
    this.finishClaim(dedupeKey, recipientBlindIndex, "FAILED");
    const providerErrors = attempts
      .filter((attempt) => attempt.status === "FAILED" && attempt.error)
      .map((attempt) => `${attempt.provider}: ${attempt.error}`);
    return {
      success: false,
      status: "FAILED",
      error: providerErrors.length ? providerErrors.join(" | ").slice(0, 700) : "ارسال پیامک از تمام ارائه‌دهندگان فعال ناموفق بود.",
      attempts,
    };
  }

  public async sendToAdminRoles(input: {
    eventKey: string;
    targetRoles: string[];
    parameters: Record<string, unknown>;
    dedupeKey: string;
  }): Promise<SmsSendResult[]> {
    const result: SmsSendResult[] = [];
    const roles = [...new Set(input.targetRoles.map((item) => String(item).toUpperCase()))];
    const rows = this.db.prepare("SELECT phone_encrypted, roles_json FROM admin_sms_recipients WHERE enabled = 1").all() as any[];
    const uniquePhones = new Map<string, string>();
    for (const row of rows) {
      const assignedRoles = parseArray(row.roles_json);
      if (!isSmsRecipientAssignedToAnyRole(assignedRoles, roles)) continue;
      try {
        const phone = String((CryptoVault.decryptJson(row.phone_encrypted) as any)?.phone || "");
        if (phone) uniquePhones.set(CryptoVault.blindIndex(phone), phone);
      } catch {
        // A recipient whose encrypted number cannot be decrypted is skipped safely.
      }
    }
    for (const [blindIndex, phone] of uniquePhones) {
      const sendResult = await this.sendEvent({
        eventKey: input.eventKey,
        recipientType: "ADMIN",
        recipient: phone,
        parameters: input.parameters,
        dedupeKey: `${input.dedupeKey}:ADMIN:${blindIndex}`,
      });
      result.push({ ...sendResult, recipientMasked: maskPhone(phone) });
    }
    return result;
  }

  private recordAttempt(input: {
    dedupeKey: string; eventKey: string; provider: SmsProviderKey; recipient: string;
    recipientBlindIndex: string; recipientType: SmsRecipientType; status: "SENT" | "FAILED";
    messageId?: string; error?: string;
  }) {
    const now = nowIso();
    const masked = maskPhone(input.recipient);
    const safeError = input.error
      ? String(input.error)
          .replace(/09\d{9}/g, "09*********")
          .replace(/(api[_-]?key|authorization|password|secret|token)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
          .slice(0, 400)
      : null;

    // Append-only event history keeps every actual provider attempt, including retries.
    this.db.prepare(`
      INSERT INTO sms_delivery_events
      (id, dedupe_key, event_key, provider, recipient_blind_index, recipient_masked,
       recipient_type, status, provider_message_id, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `smsevent_${crypto.randomUUID()}`, input.dedupeKey, input.eventKey, input.provider,
      input.recipientBlindIndex, masked, input.recipientType, input.status,
      String(input.messageId || "").slice(0, 150), safeError, now
    );

    // This table remains a compact latest-state index for diagnostics and compatibility.
    this.db.prepare(`
      INSERT INTO sms_delivery_attempts
      (id, dedupe_key, event_key, provider, recipient_blind_index, recipient_masked,
       recipient_type, status, provider_message_id, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(dedupe_key, provider, recipient_blind_index) DO UPDATE SET
        status = excluded.status,
        provider_message_id = excluded.provider_message_id,
        error_message = excluded.error_message,
        created_at = excluded.created_at
    `).run(
      `smsatt_${crypto.randomUUID()}`, input.dedupeKey, input.eventKey, input.provider,
      input.recipientBlindIndex, masked, input.recipientType, input.status,
      String(input.messageId || "").slice(0, 150), safeError, now
    );
  }

  public listDeliveryEvents(limit = 100) {
    const safeLimit = Math.max(1, Math.min(250, Math.trunc(Number(limit) || 100)));
    return (this.db.prepare(`
      SELECT id, dedupe_key, event_key, provider, recipient_masked, recipient_type,
             status, provider_message_id, error_message, created_at
      FROM sms_delivery_events
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `).all(safeLimit) as any[]).map((row) => ({
      id: String(row.id),
      dedupeKey: String(row.dedupe_key),
      eventKey: String(row.event_key),
      provider: String(row.provider),
      recipientMasked: String(row.recipient_masked),
      recipientType: String(row.recipient_type),
      status: String(row.status),
      providerMessageId: String(row.provider_message_id || ""),
      errorMessage: row.error_message ? String(row.error_message) : null,
      createdAt: String(row.created_at),
    }));
  }

  private async sendViaProvider(
    provider: SmsProviderKey,
    credentials: SmsProviderCredentials,
    input: { recipient: string; templateId: string; parameterNames: string[]; parameters: Record<string, unknown>; eventKey: string }
  ): Promise<{ messageId?: string }> {
    const params = input.parameterNames.map((name) => ({
      name,
      value: String(input.parameters[name] ?? ""),
    }));
    if (params.some((entry) => !entry.value)) throw new Error("یکی از پارامترهای قالب پیامک خالی است.");

    let url = "";
    let headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    let body: Record<string, unknown> | string = {};
    if (provider === "SMS_IR") {
      if (!credentials.apiKey) throw new Error("کلید API پیامک SMS.ir ثبت نشده است.");
      url = "https://api.sms.ir/v1/send/verify";
      headers["X-API-KEY"] = credentials.apiKey;
      body = { mobile: input.recipient, templateId: Number(input.templateId), parameters: params };
    } else if (provider === "KAVENEGAR") {
      if (!credentials.apiKey) throw new Error("کلید API کاوه‌نگار ثبت نشده است.");
      const tokenValues = input.parameterNames.map((name) => String(input.parameters[name] ?? ""));
      const query = new URLSearchParams({
        receptor: input.recipient,
        template: input.templateId,
        token: tokenValues[0] || "",
        ...(tokenValues[1] ? { token2: tokenValues[1] } : {}),
        ...(tokenValues[2] ? { token3: tokenValues[2] } : {}),
      });
      url = `https://api.kavenegar.com/v1/${encodeURIComponent(credentials.apiKey)}/verify/lookup.json?${query.toString()}`;
      body = "";
      headers = { Accept: "application/json" };
    } else if (provider === "MELIPAYAMAK") {
      if (!credentials.username || !credentials.password) throw new Error("اطلاعات API ملی‌پیامک کامل نیست.");
      url = "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber";
      body = {
        username: credentials.username,
        password: credentials.password,
        text: input.parameterNames.map((name) => String(input.parameters[name] ?? "")).join(";"),
        to: input.recipient,
        bodyId: Number(input.templateId),
      };
    } else if (provider === "IPPANEL") {
      if (!credentials.apiKey || !credentials.sender) throw new Error("کلید API یا خط ارسال IPPanel ثبت نشده است.");
      const fromNumber = String(credentials.sender).trim();
      if (!/^\+98\d{5,13}$/.test(fromNumber)) {
        throw new Error("خط ارسال IPPanel باید با فرمت E.164 و با +98 ثبت شود.");
      }
      const recipientE164 = `+98${input.recipient.slice(1)}`;
      url = "https://edge.ippanel.com/v1/api/send";
      headers["Authorization"] = credentials.apiKey;
      body = {
        sending_type: "pattern",
        from_number: fromNumber,
        code: input.templateId,
        recipients: [recipientE164],
        params: Object.fromEntries(params.map((entry) => [entry.name, entry.value])),
      };
    } else {
      if (!credentials.webhookUrl || !credentials.webhookSecret) throw new Error("Webhook سفارشی پیکربندی نشده است.");
      const allowedHosts = credentials.allowedHosts || [];
      const safeUrl = assertSafeCustomUrl(credentials.webhookUrl, allowedHosts);
      url = safeUrl.toString();
      const payload = JSON.stringify({
        eventKey: input.eventKey,
        recipient: input.recipient,
        templateId: input.templateId,
        parameters: Object.fromEntries(params.map((entry) => [entry.name, entry.value])),
      });
      const timestamp = String(Date.now());
      const signature = crypto.createHmac("sha256", credentials.webhookSecret).update(`${timestamp}.${payload}`).digest("hex");
      headers["X-Gordiyeh-Timestamp"] = timestamp;
      headers["X-Gordiyeh-Signature"] = signature;
      headers["Accept"] = "application/json";
      body = payload;
    }

    const response = await this.fetcher(url, {
      method: provider === "KAVENEGAR" ? "GET" : "POST",
      headers,
      body: typeof body === "string" && !body ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json().catch(() => ({})) as any;
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${String(data?.message || data?.meta?.message || "provider rejected request")}`);
    if (provider === "SMS_IR" && Number(data?.status) !== 1) {
      throw new Error(String(data?.message || "SMS.ir ارسال الگو را تأیید نکرد."));
    }
    if (provider === "MELIPAYAMAK" && Number(data?.RetStatus) !== 1) throw new Error(String(data?.Value || data?.StrRetStatus || "ملی‌پیامک ارسال را تأیید نکرد."));
    if (provider === "KAVENEGAR" && Number(data?.return?.status) !== 200) throw new Error(String(data?.return?.message || "کاوه‌نگار ارسال را تأیید نکرد."));
    if (provider === "IPPANEL" && data?.meta?.status !== true) {
      throw new Error(String(data?.meta?.message || "IPPanel درخواست Pattern را تأیید نکرد."));
    }
    const kavenegarEntry = Array.isArray(data?.entries) ? data.entries[0] : data?.entries;
    const messageId =
      String(
        (provider === "IPPANEL" ? data?.data?.message_outbox_ids?.[0] : undefined) ||
        data?.data?.messageId || data?.data?.message_id || kavenegarEntry?.messageid ||
        data?.Value || data?.messageId || data?.message_id || ""
      );
    return { messageId };
  }
}
