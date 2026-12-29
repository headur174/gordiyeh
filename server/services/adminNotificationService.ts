import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { BUILTIN_ROLE_IDS } from "../security/permissionsCatalog";

export type AdminNotificationSeverity = "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";
export type AdminNotificationRole = string;

export interface CreateAdminNotificationInput {
  dedupeKey: string;
  eventKey: string;
  severity?: AdminNotificationSeverity;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  targetRoles?: AdminNotificationRole[];
  route?: string;
  createdBy?: string;
}

function safeJsonArray(value: unknown): string[] {
  try {
    const data = JSON.parse(String(value || "[]"));
    return Array.isArray(data) ? data.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

function validRole(db: DatabaseSync, value: string): value is AdminNotificationRole {
  const role = String(value || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,31}$/.test(role)) return false;
  if (BUILTIN_ROLE_IDS.has(role)) return true;
  try {
    return Boolean(db.prepare("SELECT 1 AS found FROM rbac_roles WHERE id = ? LIMIT 1").get(role));
  } catch {
    return false;
  }
}

export class AdminNotificationService {
  constructor(private readonly db: DatabaseSync) {
    this.ensureSchema();
  }

  public ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS admin_notification_inbox (
        id TEXT PRIMARY KEY,
        dedupe_key TEXT NOT NULL UNIQUE,
        event_key TEXT NOT NULL,
        severity TEXT NOT NULL CHECK(severity IN ('INFO','SUCCESS','WARNING','CRITICAL')),
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        entity_type TEXT NOT NULL DEFAULT '',
        entity_id TEXT NOT NULL DEFAULT '',
        target_roles_json TEXT NOT NULL DEFAULT '[]',
        route TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT 'system',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_admin_notification_inbox_created
        ON admin_notification_inbox(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_notification_inbox_event
        ON admin_notification_inbox(event_key, created_at DESC);
      CREATE TABLE IF NOT EXISTS admin_notification_reads (
        notification_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        read_at TEXT NOT NULL,
        PRIMARY KEY(notification_id, actor_id),
        FOREIGN KEY(notification_id) REFERENCES admin_notification_inbox(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_admin_notification_reads_actor
        ON admin_notification_reads(actor_id, read_at DESC);
      CREATE TABLE IF NOT EXISTS admin_notification_deliveries (
        id TEXT PRIMARY KEY,
        notification_id TEXT NOT NULL,
        channel TEXT NOT NULL CHECK(channel IN ('PANEL','SMS','EMAIL','WEBHOOK')),
        recipient_masked TEXT NOT NULL DEFAULT '',
        provider TEXT NOT NULL DEFAULT '',
        provider_message_id TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK(status IN ('QUEUED','SENT','FAILED','MANUAL_REQUIRED','SKIPPED')),
        attempt_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        attempted_at TEXT,
        delivered_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(notification_id) REFERENCES admin_notification_inbox(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_admin_notification_deliveries_notification
        ON admin_notification_deliveries(notification_id, created_at DESC);
      -- Retry events are append-only; do not make a delivery recipient/attempt tuple unique.
      DROP INDEX IF EXISTS idx_admin_notification_sms_delivery_attempt;
      CREATE INDEX IF NOT EXISTS idx_admin_notification_sms_delivery_attempt
        ON admin_notification_deliveries(notification_id, channel, created_at DESC);
    `);
  }

  public create(input: CreateAdminNotificationInput) {
    const dedupeKey = String(input.dedupeKey || "").trim().slice(0, 240);
    const eventKey = String(input.eventKey || "").trim().toUpperCase().slice(0, 80);
    const title = String(input.title || "").trim().slice(0, 180);
    const message = String(input.message || "").trim().slice(0, 1200);
    if (!dedupeKey || !eventKey || !title || !message) {
      throw new Error("اطلاعات اعلان مدیریتی کامل نیست.");
    }
    const now = new Date().toISOString();
    const id = `aninbox_${crypto.randomUUID()}`;
    const requestedRoles = input.targetRoles ?? ["SUPER_ADMIN"];
    const normalizedRoles = [...new Set(requestedRoles.map((role) => String(role).trim().toUpperCase()))];
    if (!normalizedRoles.length || !normalizedRoles.every((role) => validRole(this.db, role))) {
      throw new Error("نقش‌های گیرنده اعلان مدیریتی معتبر نیستند.");
    }
    const roles = normalizedRoles as AdminNotificationRole[];
    const severity = input.severity || "INFO";
    const inserted = this.db.prepare(`
      INSERT OR IGNORE INTO admin_notification_inbox
      (id, dedupe_key, event_key, severity, title, message, entity_type, entity_id,
       target_roles_json, route, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, dedupeKey, eventKey, severity, title, message,
      String(input.entityType || "").slice(0, 60),
      String(input.entityId || "").slice(0, 160),
      JSON.stringify([...new Set(roles)]),
      String(input.route || "").slice(0, 240),
      String(input.createdBy || "system").slice(0, 80),
      now
    );
    const row = this.db.prepare("SELECT * FROM admin_notification_inbox WHERE dedupe_key = ? LIMIT 1").get(dedupeKey) as any;
    return row ? { ...this.mapRow(row, null), isNew: Number(inserted.changes || 0) > 0 } : null;
  }

  private mapRow(row: any, readAt: string | null) {
    return {
      id: String(row.id),
      eventKey: String(row.event_key),
      severity: String(row.severity),
      title: String(row.title),
      message: String(row.message),
      entityType: String(row.entity_type || ""),
      entityId: String(row.entity_id || ""),
      targetRoles: safeJsonArray(row.target_roles_json),
      route: String(row.route || ""),
      createdBy: String(row.created_by || "system"),
      createdAt: String(row.created_at),
      readAt,
      isRead: Boolean(readAt),
    };
  }

  public listForActor(input: {
    actorId: string;
    role: string;
    unreadOnly?: boolean;
    limit?: number;
    before?: string;
  }) {
    const actorId = String(input.actorId || "").trim().slice(0, 120);
    const role = String(input.role || "").trim().toUpperCase();
    if (!actorId || !validRole(this.db, role)) throw new Error("هویت یا نقش مدیر معتبر نیست.");
    const limit = Math.max(1, Math.min(100, Math.trunc(Number(input.limit) || 50)));
    const cursor = String(input.before || "").trim();
    const [cursorCreatedAt = "", cursorId = ""] = cursor.includes("|") ? cursor.split("|", 2) : [cursor, ""];
    const visibleToRole = `(
      ? = 'SUPER_ADMIN'
      OR EXISTS (
        SELECT 1 FROM json_each(
          CASE WHEN json_valid(n.target_roles_json) THEN n.target_roles_json ELSE '[]' END
        ) AS role_item
        WHERE upper(CAST(role_item.value AS TEXT)) = ?
      )
    )`;

    const unreadCountRow = this.db.prepare(`
      SELECT COUNT(*) AS count
      FROM admin_notification_inbox n
      LEFT JOIN admin_notification_reads r
        ON r.notification_id = n.id AND r.actor_id = ?
      WHERE ${visibleToRole} AND r.read_at IS NULL
    `).get(actorId, role, role) as any;

    const rows = this.db.prepare(`
      SELECT n.*, r.read_at
      FROM admin_notification_inbox n
      LEFT JOIN admin_notification_reads r
        ON r.notification_id = n.id AND r.actor_id = ?
      WHERE ${visibleToRole}
        AND (
          ? = ''
          OR n.created_at < ?
          OR (n.created_at = ? AND n.id < ?)
        )
        AND (? = 0 OR r.read_at IS NULL)
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT ?
    `).all(
      actorId, role, role, cursorCreatedAt, cursorCreatedAt, cursorCreatedAt, cursorId,
      input.unreadOnly ? 1 : 0, limit + 1
    ) as any[];

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map((row) => this.mapRow(row, row.read_at || null)),
      unreadCount: Number(unreadCountRow?.count || 0),
      hasMore,
      nextCursor: hasMore
        ? `${String(page[page.length - 1]?.created_at || "")}|${String(page[page.length - 1]?.id || "")}`
        : null,
    };
  }

  public markRead(notificationId: string, actorId: string, role: string): boolean {
    const id = String(notificationId || "").trim();
    const actor = String(actorId || "").trim();
    if (!id || !actor || !validRole(this.db, String(role || "").toUpperCase())) return false;
    const row = this.db.prepare("SELECT target_roles_json FROM admin_notification_inbox WHERE id = ?").get(id) as any;
    if (!row) return false;
    const roles = safeJsonArray(row.target_roles_json);
    const normalizedRole = String(role).toUpperCase();
    if (normalizedRole !== "SUPER_ADMIN" && !roles.includes(normalizedRole)) return false;
    this.db.prepare(`
      INSERT INTO admin_notification_reads(notification_id, actor_id, read_at)
      VALUES (?, ?, ?)
      ON CONFLICT(notification_id, actor_id) DO UPDATE SET read_at = excluded.read_at
    `).run(id, actor, new Date().toISOString());
    return true;
  }

  public markAllRead(actorId: string, role: string): number {
    const actor = String(actorId || "").trim();
    const normalizedRole = String(role || "").toUpperCase();
    if (!actor || !validRole(this.db, normalizedRole)) return 0;
    const rows = this.db.prepare("SELECT id, target_roles_json FROM admin_notification_inbox").all() as any[];
    const now = new Date().toISOString();
    let changes = 0;
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const insert = this.db.prepare(`
        INSERT OR IGNORE INTO admin_notification_reads(notification_id, actor_id, read_at)
        VALUES (?, ?, ?)
      `);
      for (const row of rows) {
        const roles = safeJsonArray(row.target_roles_json);
        if (normalizedRole !== "SUPER_ADMIN" && !roles.includes(normalizedRole)) continue;
        changes += Number(insert.run(row.id, actor, now).changes || 0);
      }
      this.db.exec("COMMIT;");
      return changes;
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  public recordDelivery(input: {
    notificationId: string;
    channel: "PANEL" | "SMS" | "EMAIL" | "WEBHOOK";
    recipientMasked?: string;
    provider?: string;
    providerMessageId?: string;
    status: "QUEUED" | "SENT" | "FAILED" | "MANUAL_REQUIRED" | "SKIPPED";
    attemptCount?: number;
    errorMessage?: string | null;
  }) {
    const now = new Date().toISOString();
    const id = `andelivery_${crypto.randomUUID()}`;
    this.db.prepare(`
      INSERT INTO admin_notification_deliveries
      (id, notification_id, channel, recipient_masked, provider, provider_message_id,
       status, attempt_count, error_message, attempted_at, delivered_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.notificationId, input.channel, String(input.recipientMasked || "").slice(0, 40),
      String(input.provider || "").slice(0, 40), String(input.providerMessageId || "").slice(0, 120),
      input.status, Math.max(0, Math.trunc(input.attemptCount || 0)),
      input.errorMessage ? String(input.errorMessage).slice(0, 500) : null,
      now, input.status === "SENT" ? now : null, now
    );
    return id;
  }
}
