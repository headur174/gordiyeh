import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CryptoVault } from "../cryptoVault";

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
  return {
    SMS_IR: "VERIFY",
    KAVENEGAR: "LOOKUP",
    MELIPAYAMAK: "BODY_ID",
    IPPANEL: "PATTERN",
    CUSTOM: "WEBHOOK",
  }[provider];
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
    return rows.some((row) => {
      const assigned = parseArray(row.roles_json);
      return normalized.some((role) => assigned.includes(role) || role === "SUPER_ADMIN");
    });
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
    if (!["SMS_IR", "KAVENEGAR", "MELIPAYAMAK", "IPPANEL", "CUSTOM"].includes(provider)) throw new Error("ارائه‌دهنده پیامک معتبر نیست.");
    if (input.templateType !== expectedType) throw new Error("نوع قالب با ارائه‌دهنده انتخاب‌شده سازگار نیست.");
    if (provider !== "CUSTOM" && !templateId) throw new Error("شناسه قالب الزامی است.");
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
    if ((provider === "SMS_IR" || provider === "IPPANEL") && !next.sender) {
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
      webhookHost: c.webhookUrl ? new URL(c.webhookUrl).host : "",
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
    const roles = [...new Set((input.roles || []).map((role) => String(role).toUpperCase()).filter((role) => /^[A-Z][A-Z0-9_]{1,39}$/.test(role)))];
    if (!roles.length) throw new Error("حداقل یک نقش مجاز برای دریافت پیامک مدیر لازم است.");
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
      return roles.includes(normalized) || normalized === "SUPER_ADMIN";
    }).map((row) => {
      try { return String((CryptoVault.decryptJson(row.phone_encrypted) as any)?.phone || ""); }
      catch { return ""; }
    }).filter(Boolean);
  }

  public async sendEvent(input: {
    eventKey: string;
    recipientType: SmsRecipientType;
    recipient: string;
    parameters: Record<string, unknown>;
    dedupeKey: string;
    targetRole?: string;
  }): Promise<SmsSendResult> {
    const eventKey = String(input.eventKey || "").toUpperCase();
    const recipient = normalizePhone(input.recipient);
    const recipientBlindIndex = CryptoVault.blindIndex(recipient);
    const dedupeKey = String(input.dedupeKey || "").trim().slice(0, 240);
    const prior = this.db.prepare(`
      SELECT provider, provider_message_id FROM sms_delivery_attempts
      WHERE dedupe_key = ? AND recipient_blind_index = ? AND status = 'SENT'
      ORDER BY created_at DESC LIMIT 1
    `).get(dedupeKey, recipientBlindIndex) as any;
    if (prior) return { success: true, status: "ALREADY_SENT", provider: prior.provider, messageId: prior.provider_message_id, attempts: [] };

    const bindings = this.db.prepare(`
      SELECT * FROM sms_event_template_bindings
      WHERE event_key = ? AND recipient_type = ? AND enabled = 1
      ORDER BY priority ASC, updated_at DESC
    `).all(eventKey, input.recipientType) as any[];
    if (!bindings.length) return { success: false, status: "SKIPPED", error: "برای این رویداد قالب فعال پیامکی تنظیم نشده است.", attempts: [] };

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
        attempts.push({ provider, status: "SENT", messageId });
        return { success: true, status: "SENT", provider, messageId, attempts };
      } catch (error: any) {
        const message = String(error?.message || "SMS provider request failed").slice(0, 400);
        this.recordAttempt({
          dedupeKey, eventKey, provider, recipient, recipientBlindIndex,
          recipientType: input.recipientType, status: "FAILED", error: message,
        });
        attempts.push({ provider, status: "FAILED", error: message });
      }
    }
    return { success: false, status: "FAILED", error: "ارسال پیامک از تمام ارائه‌دهندگان فعال ناموفق بود.", attempts };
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
      if (!roles.some((role) => assignedRoles.includes(role) || role === "SUPER_ADMIN")) continue;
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
    this.db.prepare(`
      INSERT OR IGNORE INTO sms_delivery_attempts
      (id, dedupe_key, event_key, provider, recipient_blind_index, recipient_masked,
       recipient_type, status, provider_message_id, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `smsatt_${crypto.randomUUID()}`, input.dedupeKey, input.eventKey, input.provider,
      input.recipientBlindIndex, masked, input.recipientType, input.status,
      String(input.messageId || "").slice(0, 150), input.error || null, now
    );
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
      body = { mobile: input.recipient, templateId: input.templateId, parameters: params };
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
      url = "https://api.ippanel.com/v1/messages/patterns/send";
      headers["apikey"] = credentials.apiKey;
      body = {
        pattern_code: input.templateId,
        originator: credentials.sender,
        recipient: input.recipient,
        values: Object.fromEntries(params.map((entry) => [entry.name, entry.value])),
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
    if (provider === "MELIPAYAMAK" && Number(data?.RetStatus) !== 1) throw new Error(String(data?.Value || data?.StrRetStatus || "ملی‌پیامک ارسال را تأیید نکرد."));
    if (provider === "KAVENEGAR" && Number(data?.return?.status) !== 200) throw new Error(String(data?.return?.message || "کاوه‌نگار ارسال را تأیید نکرد."));
    const messageId =
      String(data?.data?.messageId || data?.data?.message_id || data?.entries?.[0]?.messageid ||
        data?.Value || data?.messageId || data?.message_id || "");
    return { messageId };
  }
}
