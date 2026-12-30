import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CryptoVault } from "../cryptoVault";

export type ShippingProvider = "TAPIN" | "MANUAL";
export type ShipmentStatus =
  | "DRAFT" | "QUOTED" | "BOOKING_PENDING" | "BOOKED" | "LABEL_READY"
  | "PICKUP_PENDING" | "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY"
  | "DELIVERED" | "DELIVERY_FAILED" | "RETURN_INITIATED" | "RETURN_IN_TRANSIT"
  | "RETURNED" | "CANCEL_PENDING" | "CANCELLED" | "FAILED"
  | "MANUAL_REQUIRED" | "UNKNOWN";

const SHIPMENT_STATUSES = new Set<ShipmentStatus>([
  "DRAFT", "QUOTED", "BOOKING_PENDING", "BOOKED", "LABEL_READY",
  "PICKUP_PENDING", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY",
  "DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED", "RETURN_IN_TRANSIT",
  "RETURNED", "CANCEL_PENDING", "CANCELLED", "FAILED", "MANUAL_REQUIRED", "UNKNOWN",
]);

const ALLOWED_TRANSITIONS: Record<ShipmentStatus, ReadonlySet<ShipmentStatus>> = {
  DRAFT: new Set(["QUOTED", "BOOKING_PENDING", "CANCELLED", "FAILED"]),
  QUOTED: new Set(["BOOKING_PENDING", "CANCELLED", "FAILED"]),
  BOOKING_PENDING: new Set(["BOOKED", "FAILED", "MANUAL_REQUIRED", "UNKNOWN", "CANCEL_PENDING", "CANCELLED"]),
  BOOKED: new Set(["LABEL_READY", "PICKUP_PENDING", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "CANCEL_PENDING", "CANCELLED", "RETURN_INITIATED"]),
  LABEL_READY: new Set(["PICKUP_PENDING", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "CANCEL_PENDING", "CANCELLED", "RETURN_INITIATED"]),
  PICKUP_PENDING: new Set(["PICKED_UP", "IN_TRANSIT", "DELIVERY_FAILED", "CANCEL_PENDING"]),
  PICKED_UP: new Set(["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED"]),
  IN_TRANSIT: new Set(["OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED", "RETURN_IN_TRANSIT"]),
  OUT_FOR_DELIVERY: new Set(["DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED"]),
  DELIVERY_FAILED: new Set(["OUT_FOR_DELIVERY", "RETURN_INITIATED", "RETURN_IN_TRANSIT"]),
  RETURN_INITIATED: new Set(["RETURN_IN_TRANSIT", "RETURNED"]),
  RETURN_IN_TRANSIT: new Set(["RETURNED"]),
  CANCEL_PENDING: new Set(["CANCELLED", "BOOKED", "PICKED_UP", "IN_TRANSIT", "DELIVERY_FAILED"]),
  UNKNOWN: new Set(["BOOKED", "FAILED", "MANUAL_REQUIRED", "PICKED_UP", "IN_TRANSIT", "CANCELLED"]),
  MANUAL_REQUIRED: new Set(["BOOKED", "FAILED", "PICKED_UP", "IN_TRANSIT"]),
  FAILED: new Set(),
  CANCELLED: new Set(),
  DELIVERED: new Set(),
  RETURNED: new Set(),
};

function requiredText(value: unknown, label: string, max = 180): string {
  const result = String(value ?? "").trim();
  if (!result || result.length > max) throw new Error(`${label} معتبر نیست.`);
  return result;
}

function safeJsonSnapshot(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} باید یک شیء معتبر باشد.`);
  }
  return value as Record<string, unknown>;
}

const FULFILLMENT_ELIGIBLE_ORDER_STATUSES = new Set([
  "PAID", "PROCESSING", "FULFILLING", "READY_TO_SHIP", "PARTIALLY_SHIPPED", "SHIPPED",
]);

function getStableOrderItemKey(item: any, index: number): string {
  const key = String(item?.id || item?.orderItemId || item?.productId || item?.sku || "").trim();
  return key || `order-line-${index + 1}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => stableSerialize(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`).join(",")}}`;
}

function containsSecretKey(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsSecretKey);
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (/token|secret|password|authorization|api.?key/i.test(key)) return true;
    if (containsSecretKey(nested)) return true;
  }
  return false;
}

function mapQuote(row: any) {
  return row ? {
    id: String(row.id),
    orderId: row.order_id ? String(row.order_id) : null,
    originId: String(row.origin_id),
    provider: String(row.provider) as ShippingProvider,
    carrierCode: String(row.carrier_code || ""),
    carrierName: String(row.carrier_name || ""),
    serviceCode: String(row.service_code || ""),
    serviceName: String(row.service_name || ""),
    amount: Number(row.amount),
    currency: String(row.currency),
    expiresAt: String(row.expires_at),
    request: CryptoVault.decryptJson<Record<string, unknown>>(row.request_encrypted, {}),
    response: CryptoVault.decryptJson<Record<string, unknown>>(row.response_encrypted, {}),
    createdAt: String(row.created_at),
  } : null;
}

function mapShipment(row: any) {
  return row ? {
    id: String(row.id),
    orderId: String(row.order_id),
    orderNumber: String(row.order_number),
    originId: String(row.origin_id),
    quoteId: row.quote_id ? String(row.quote_id) : null,
    provider: String(row.provider) as ShippingProvider,
    providerShipmentId: row.provider_shipment_id ? String(row.provider_shipment_id) : null,
    carrierCode: String(row.carrier_code || ""),
    carrierName: String(row.carrier_name || ""),
    serviceCode: String(row.service_code || ""),
    serviceName: String(row.service_name || ""),
    status: String(row.status) as ShipmentStatus,
    barcode: row.barcode ? String(row.barcode) : null,
    trackingCode: row.tracking_code ? String(row.tracking_code) : null,
    labelReference: row.label_reference ? String(row.label_reference) : null,
    recipient: CryptoVault.decryptJson<Record<string, unknown>>(row.recipient_snapshot_encrypted, {}),
    origin: CryptoVault.decryptJson<Record<string, unknown>>(row.origin_snapshot_encrypted, {}),
    parcel: CryptoVault.decryptJson<Record<string, unknown>>(row.parcel_snapshot_encrypted, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  } : null;
}

/**
 * Additive, idempotent local shipping schema. It deliberately contains no provider token
 * column: Tapin credentials belong in the runtime secret store, never in SQLite.
 */
export function ensureShippingSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shipping_origins (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      supplier_id TEXT NOT NULL DEFAULT '',
      supplier_name TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      address_encrypted TEXT NOT NULL,
      contact_encrypted TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_origins_active
      ON shipping_origins(active, label);

    -- One explicit default pickup origin per supplier; an empty key represents Gordiyeh's warehouse.
    CREATE TABLE IF NOT EXISTS shipping_supplier_origin_defaults (
      supplier_id TEXT PRIMARY KEY NOT NULL CHECK(length(supplier_id) <= 100),
      origin_id TEXT NOT NULL UNIQUE REFERENCES shipping_origins(id) ON DELETE RESTRICT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shipping_order_origin_snapshots (
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_item_key TEXT NOT NULL,
      origin_id TEXT REFERENCES shipping_origins(id) ON DELETE RESTRICT,
      snapshot_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(order_id, order_item_key)
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_order_origin_snapshots_origin
      ON shipping_order_origin_snapshots(origin_id, created_at);

    CREATE TABLE IF NOT EXISTS shipping_origin_accounts (
      id TEXT PRIMARY KEY,
      origin_id TEXT NOT NULL REFERENCES shipping_origins(id) ON DELETE RESTRICT,
      provider TEXT NOT NULL CHECK(provider IN ('TAPIN', 'MANUAL')),
      external_shop_id TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
      verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK(verification_status IN ('UNVERIFIED','VERIFIED','REJECTED','NOT_REQUIRED')),
      verified_at TEXT,
      verified_by TEXT,
      verification_reference TEXT,
      settings_encrypted TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(origin_id, provider)
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_origin_accounts_provider
      ON shipping_origin_accounts(provider, enabled);

    CREATE TABLE IF NOT EXISTS shipping_quotes (
      id TEXT PRIMARY KEY,
      order_id TEXT REFERENCES orders(id) ON DELETE RESTRICT,
      origin_id TEXT NOT NULL REFERENCES shipping_origins(id) ON DELETE RESTRICT,
      provider TEXT NOT NULL CHECK(provider IN ('TAPIN', 'MANUAL')),
      carrier_code TEXT NOT NULL DEFAULT '',
      carrier_name TEXT NOT NULL DEFAULT '',
      service_code TEXT NOT NULL DEFAULT '',
      service_name TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL CHECK(amount >= 0),
      currency TEXT NOT NULL DEFAULT 'IRT' CHECK(currency = 'IRT'),
      expires_at TEXT NOT NULL,
      request_encrypted TEXT NOT NULL,
      response_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_quotes_order
      ON shipping_quotes(order_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shipping_quotes_route
      ON shipping_quotes(origin_id, provider, expires_at);

    CREATE TABLE IF NOT EXISTS shipping_shipments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
      order_number TEXT NOT NULL,
      origin_id TEXT NOT NULL REFERENCES shipping_origins(id) ON DELETE RESTRICT,
      quote_id TEXT REFERENCES shipping_quotes(id) ON DELETE RESTRICT,
      provider TEXT NOT NULL CHECK(provider IN ('TAPIN', 'MANUAL')),
      provider_shipment_id TEXT,
      carrier_code TEXT NOT NULL DEFAULT '',
      carrier_name TEXT NOT NULL DEFAULT '',
      service_code TEXT NOT NULL DEFAULT '',
      service_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN (
        'DRAFT','QUOTED','BOOKING_PENDING','BOOKED','LABEL_READY','PICKUP_PENDING',
        'PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED',
        'RETURN_INITIATED','RETURN_IN_TRANSIT','RETURNED','CANCEL_PENDING',
        'CANCELLED','FAILED','MANUAL_REQUIRED','UNKNOWN'
      )),
      idempotency_key TEXT NOT NULL UNIQUE,
      request_fingerprint TEXT NOT NULL DEFAULT '',
      barcode TEXT,
      tracking_code TEXT,
      label_reference TEXT,
      recipient_snapshot_encrypted TEXT NOT NULL,
      origin_snapshot_encrypted TEXT NOT NULL,
      parcel_snapshot_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_shipments_order
      ON shipping_shipments(order_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_shipping_shipments_status
      ON shipping_shipments(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shipping_shipments_tracking
      ON shipping_shipments(tracking_code);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shipping_shipments_provider_ref
      ON shipping_shipments(provider, provider_shipment_id)
      WHERE provider_shipment_id IS NOT NULL AND provider_shipment_id <> '';

    CREATE TABLE IF NOT EXISTS shipping_shipment_items (
      id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL REFERENCES shipping_shipments(id) ON DELETE RESTRICT,
      order_item_key TEXT NOT NULL,
      product_id TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      item_snapshot_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(shipment_id, order_item_key)
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_shipment_items_shipment
      ON shipping_shipment_items(shipment_id);

    CREATE TABLE IF NOT EXISTS shipping_shipment_events (
      id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL REFERENCES shipping_shipments(id) ON DELETE RESTRICT,
      source TEXT NOT NULL CHECK(source IN ('TAPIN', 'MANUAL', 'SYSTEM')),
      dedupe_key TEXT NOT NULL,
      provider_event_id TEXT NOT NULL DEFAULT '',
      raw_status TEXT NOT NULL DEFAULT '',
      canonical_status TEXT NOT NULL DEFAULT '',
      payload_encrypted TEXT NOT NULL DEFAULT '',
      occurred_at TEXT NOT NULL,
      received_at TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT '',
      UNIQUE(shipment_id, dedupe_key)
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_shipment_events_timeline
      ON shipping_shipment_events(shipment_id, occurred_at, received_at);

    CREATE TABLE IF NOT EXISTS shipping_financial_entries (
      id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL REFERENCES shipping_shipments(id) ON DELETE RESTRICT,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
      entry_type TEXT NOT NULL CHECK(entry_type IN (
        'QUOTE', 'CUSTOMER_CHARGE', 'PROVIDER_DEBIT', 'PROVIDER_CREDIT',
        'ADJUSTMENT', 'REFUND', 'RECONCILIATION_DIFFERENCE'
      )),
      direction TEXT NOT NULL CHECK(direction IN ('DEBIT', 'CREDIT')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      currency TEXT NOT NULL DEFAULT 'IRT' CHECK(currency = 'IRT'),
      external_reference TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT NOT NULL UNIQUE,
      note TEXT NOT NULL DEFAULT '',
      actor TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shipping_financial_order
      ON shipping_financial_entries(order_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shipping_financial_shipment
      ON shipping_financial_entries(shipment_id, created_at DESC);
  `);

  // Forward-compatible additions for databases created by an earlier draft of this schema.
  const accountColumns = new Set(
    (db.prepare("PRAGMA table_info(shipping_origin_accounts)").all() as Array<{ name: string }>).map((column) => column.name)
  );
  if (!accountColumns.has("verification_status")) {
    db.exec("ALTER TABLE shipping_origin_accounts ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'");
  }
  if (!accountColumns.has("verified_at")) {
    db.exec("ALTER TABLE shipping_origin_accounts ADD COLUMN verified_at TEXT");
  }
  if (!accountColumns.has("verified_by")) {
    db.exec("ALTER TABLE shipping_origin_accounts ADD COLUMN verified_by TEXT");
  }
  if (!accountColumns.has("verification_reference")) {
    db.exec("ALTER TABLE shipping_origin_accounts ADD COLUMN verification_reference TEXT");
  }
  const shipmentColumns = new Set(
    (db.prepare("PRAGMA table_info(shipping_shipments)").all() as Array<{ name: string }>).map((column) => column.name)
  );
  if (!shipmentColumns.has("request_fingerprint")) {
    db.exec("ALTER TABLE shipping_shipments ADD COLUMN request_fingerprint TEXT NOT NULL DEFAULT ''");
  }
}

export class ShippingDomainService {
  constructor(private readonly db: DatabaseSync) {
    ensureShippingSchema(db);
  }

  private validateOriginAddress(address: Record<string, unknown>) {
    const province = requiredText(address.province, "استان مبدأ", 100);
    const city = requiredText(address.city, "شهر مبدأ", 100);
    const street = requiredText(address.street, "نشانی مبدأ", 500);
    const postalCode = String(address.postalCode || "").replace(/\D/g, "");
    if (!/^\d{10}$/.test(postalCode)) throw new Error("کدپستی مبدأ باید دقیقاً ۱۰ رقم باشد.");
    return { ...address, province, city, street, postalCode };
  }

  private validateOriginContact(contact: Record<string, unknown>) {
    const name = requiredText(contact.name, "نام مسئول ارسال", 120);
    const phone = requiredText(contact.phone, "شماره تماس مسئول ارسال", 40);
    const normalizedPhone = phone.trim().replace(/[\s\-\(\)]/g, "");
    if (!/^\+?\d{8,15}$/.test(normalizedPhone)) throw new Error("شماره تماس مسئول ارسال معتبر نیست.");
    return { ...contact, name, phone: normalizedPhone };
  }

  createOrigin(input: {
    id?: string;
    label: string;
    supplierId?: string;
    supplierName?: string;
    address: Record<string, unknown>;
    contact?: Record<string, unknown>;
    active?: boolean;
  }) {
    const id = input.id ? requiredText(input.id, "شناسه مبدأ", 100) : `origin_${crypto.randomUUID()}`;
    const now = nowIso();
    const address = this.validateOriginAddress(safeJsonSnapshot(input.address, "نشانی مبدأ"));
    const contact = this.validateOriginContact(input.contact ? safeJsonSnapshot(input.contact, "اطلاعات تماس مبدأ") : {});
    this.db.prepare(`
      INSERT INTO shipping_origins
        (id, label, supplier_id, supplier_name, active, address_encrypted, contact_encrypted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      requiredText(input.label, "عنوان مبدأ"),
      String(input.supplierId || "").slice(0, 100),
      String(input.supplierName || "").slice(0, 180),
      input.active === false ? 0 : 1,
      CryptoVault.encryptJson(address),
      CryptoVault.encryptJson(contact),
      now,
      now
    );
    return this.getOrigin(id)!;
  }

  updateOrigin(input: {
    id: string;
    label?: string;
    supplierId?: string;
    supplierName?: string;
    address?: Record<string, unknown>;
    contact?: Record<string, unknown>;
    active?: boolean;
  }) {
    const current = this.getOrigin(requiredText(input.id, "شناسه مبدأ", 100));
    if (!current) throw new Error("مبدأ ارسال پیدا نشد.");
    const address = this.validateOriginAddress(
      input.address ? safeJsonSnapshot(input.address, "نشانی مبدأ") : current.address
    );
    const contact = this.validateOriginContact(input.contact ? safeJsonSnapshot(input.contact, "اطلاعات تماس مبدأ") : current.contact);
    const updatedAt = nowIso();
    const nextSupplierId = input.supplierId === undefined
      ? current.supplierId
      : String(input.supplierId).slice(0, 100).trim();
    this.db.prepare(`
      UPDATE shipping_origins
      SET label = ?, supplier_id = ?, supplier_name = ?, active = ?,
          address_encrypted = ?, contact_encrypted = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.label === undefined ? current.label : requiredText(input.label, "عنوان مبدأ"),
      nextSupplierId,
      input.supplierName === undefined ? current.supplierName : String(input.supplierName).slice(0, 180),
      input.active === undefined ? (current.active ? 1 : 0) : (input.active ? 1 : 0),
      CryptoVault.encryptJson(address),
      CryptoVault.encryptJson(contact),
      updatedAt,
      input.id
    );
    // Changing source ownership invalidates the old default mapping; never reassign it silently.
    if (nextSupplierId !== current.supplierId) {
      this.db.prepare("DELETE FROM shipping_supplier_origin_defaults WHERE origin_id = ? AND supplier_id = ?")
        .run(input.id, current.supplierId);
    }
    return this.getOrigin(input.id)!;
  }

  getDefaultOriginForSupplier(supplierId: string) {
    const key = requiredText(supplierId, "شناسه تأمین‌کننده", 100);
    const row = this.db.prepare(
      "SELECT origin_id FROM shipping_supplier_origin_defaults WHERE supplier_id = ? LIMIT 1"
    ).get(key) as { origin_id: string } | undefined;
    if (!row) return null;
    const origin = this.getOrigin(String(row.origin_id));
    if (!origin || !origin.active || origin.supplierId !== key) return null;
    return origin;
  }

  getDefaultWarehouseOrigin() {
    const row = this.db.prepare(
      "SELECT origin_id FROM shipping_supplier_origin_defaults WHERE supplier_id = '' LIMIT 1"
    ).get() as { origin_id: string } | undefined;
    if (!row) return null;
    const origin = this.getOrigin(String(row.origin_id));
    if (!origin || !origin.active || origin.supplierId) return null;
    return origin;
  }

  setDefaultOrigin(originId: string) {
    const origin = this.getOrigin(requiredText(originId, "شناسه مبدأ", 100));
    if (!origin || !origin.active) throw new Error("برای تعیین مبدأ پیش‌فرض، یک مبدأ فعال لازم است.");
    const supplierKey = String(origin.supplierId || "").trim();
    const updatedAt = nowIso();
    this.db.prepare(`
      INSERT INTO shipping_supplier_origin_defaults (supplier_id, origin_id, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(supplier_id) DO UPDATE SET
        origin_id = excluded.origin_id,
        updated_at = excluded.updated_at
    `).run(supplierKey, origin.id, updatedAt);
    return this.getOrigin(origin.id)!;
  }

  /**
   * Capture the source location and provider mapping at checkout in a separate encrypted table.
   * This avoids exposing pickup addresses or Shop IDs through customer-facing order JSON.
   * Call inside CommerceDB.createOrderIdempotent's transaction so order and snapshots commit together.
   */
  saveOrderOriginSnapshots(orderId: string, items: Array<Record<string, any>>) {
    const id = requiredText(orderId, "شناسه سفارش", 120);
    const insert = this.db.prepare(`
      INSERT INTO shipping_order_origin_snapshots
        (order_id, order_item_key, origin_id, snapshot_encrypted, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const capturedAt = nowIso();
    for (const [index, item] of (Array.isArray(items) ? items : []).entries()) {
      const itemKey = requiredText(getStableOrderItemKey(item, index), "شناسه قلم سفارش", 160);
      const originId = String(item.shippingOriginId || "").trim();
      const supplierId = String(item.supplierId || "").trim();
      if (!originId) {
        insert.run(
          id,
          itemKey,
          null,
          CryptoVault.encryptJson({
            configured: false,
            originId: null,
            supplierId,
            capturedAt,
            reason: "NO_DEFAULT_ORIGIN_AT_CHECKOUT",
          }),
          capturedAt
        );
        continue;
      }
      const origin = this.getOrigin(originId);
      if (!origin || !origin.active) {
        throw new Error("مبدأ پیش‌فرض ثبت‌شده برای سفارش در زمان Checkout دیگر فعال یا قابل دسترسی نیست؛ سفارش بدون Snapshot مبدأ ذخیره نشد.");
      }
      if (supplierId !== String(origin.supplierId || "").trim()) {
        throw new Error("مبدأ پیش‌فرض سفارش با تأمین‌کننده Offer منتخب مطابقت ندارد؛ ثبت سفارش متوقف شد.");
      }
      const tapinAccount = this.db.prepare(`
        SELECT external_shop_id, enabled, verification_status, verified_at
        FROM shipping_origin_accounts
        WHERE origin_id = ? AND provider = 'TAPIN'
        LIMIT 1
      `).get(originId) as { external_shop_id: string; enabled: number; verification_status: string; verified_at: string | null } | undefined;
      const manualAccount = this.db.prepare(`
        SELECT enabled, verification_status
        FROM shipping_origin_accounts
        WHERE origin_id = ? AND provider = 'MANUAL'
        LIMIT 1
      `).get(originId) as { enabled: number; verification_status: string } | undefined;
      const snapshot = {
        configured: true,
        originId: origin.id,
        label: origin.label,
        supplierId: origin.supplierId,
        supplierName: origin.supplierName,
        address: origin.address,
        contact: origin.contact,
        providers: {
          tapin: tapinAccount ? {
            shopId: String(tapinAccount.external_shop_id || ""),
            enabled: Number(tapinAccount.enabled) === 1,
            verificationStatus: String(tapinAccount.verification_status || "UNVERIFIED"),
            verifiedAt: tapinAccount.verified_at ? String(tapinAccount.verified_at) : null,
            provinceCode: Number((this.listProviderAccounts(originId).find((account) => account.provider === "TAPIN")?.settings || {}).provinceCode || 0) || null,
            cityCode: Number((this.listProviderAccounts(originId).find((account) => account.provider === "TAPIN")?.settings || {}).cityCode || 0) || null,
          } : null,
          manual: manualAccount ? {
            enabled: Number(manualAccount.enabled) === 1,
            verificationStatus: String(manualAccount.verification_status || "UNVERIFIED"),
          } : null,
        },
        capturedAt,
      };
      insert.run(id, itemKey, originId, CryptoVault.encryptJson(snapshot), capturedAt);
    }
  }

  getOrderOriginSnapshot(orderId: string, orderItemKey: string) {
    const row = this.db.prepare(`
      SELECT snapshot_encrypted
      FROM shipping_order_origin_snapshots
      WHERE order_id = ? AND order_item_key = ?
      LIMIT 1
    `).get(orderId, orderItemKey) as { snapshot_encrypted: string } | undefined;
    if (!row) return null;
    return CryptoVault.decryptJson<Record<string, any>>(row.snapshot_encrypted, {});
  }

  /**
   * Explicit, audited-after-checkout resolution for an order item that had no
   * usable default source at checkout (or predates source snapshots).
   * A valid checkout snapshot is immutable and cannot be reassigned here.
   */
  resolveOrderOriginSnapshot(input: {
    orderIdOrNumber: string;
    originId: string;
    orderItemKeys: string[];
    reason: string;
    actor: string;
  }) {
    const orderKey = requiredText(input.orderIdOrNumber, "شماره یا شناسه سفارش", 120);
    const originId = requiredText(input.originId, "شناسه مبدأ", 100);
    const reason = requiredText(input.reason, "دلیل تخصیص مبدأ پس از خرید", 500);
    const actor = requiredText(input.actor, "کاربر مسئول تخصیص مبدأ", 120);
    if (!Array.isArray(input.orderItemKeys) || input.orderItemKeys.length < 1 || input.orderItemKeys.length > 50) {
      throw new Error("برای تخصیص مبدأ، بین ۱ تا ۵۰ قلم سفارش لازم است.");
    }
    const requestedKeys = input.orderItemKeys.map((key) => requiredText(key, "شناسه قلم سفارش", 160));
    if (new Set(requestedKeys).size !== requestedKeys.length) {
      throw new Error("شناسه قلم تکراری در درخواست تخصیص مبدأ وجود دارد.");
    }

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const row = this.db.prepare(`
        SELECT id, orderNumber, status, data
        FROM orders
        WHERE id = ? OR orderNumber = ?
        LIMIT 1
      `).get(orderKey, orderKey) as { id: string; orderNumber: string; status: string; data: string } | undefined;
      if (!row?.data) throw new Error("سفارش پیدا نشد یا داده آن قابل خواندن نیست.");
      const order = CryptoVault.decryptJson<Record<string, any>>(row.data, {});
      const orderStatus = String(row.status || order.status || "");
      if (!FULFILLMENT_ELIGIBLE_ORDER_STATUSES.has(orderStatus)) {
        throw new Error("فقط سفارش پرداخت‌شده یا در حال آماده‌سازی/ارسال امکان تخصیص مبدأ پس از خرید دارد.");
      }
      const orderItems = Array.isArray(order.items) ? order.items : [];
      const itemByKey = new Map<string, Record<string, any>>();
      orderItems.forEach((item: any, index: number) => {
        itemByKey.set(getStableOrderItemKey(item, index), item);
      });

      const origin = this.getOrigin(originId);
      if (!origin || !origin.active) throw new Error("مبدأ انتخاب‌شده وجود ندارد یا غیرفعال است.");
      const address = this.validateOriginAddress(origin.address);
      const contact = this.validateOriginContact(origin.contact);

      const tapinAccount = this.db.prepare(`
        SELECT external_shop_id, enabled, verification_status, verified_at
        FROM shipping_origin_accounts
        WHERE origin_id = ? AND provider = 'TAPIN'
        LIMIT 1
      `).get(originId) as { external_shop_id: string; enabled: number; verification_status: string; verified_at: string | null } | undefined;
      const manualAccount = this.db.prepare(`
        SELECT enabled, verification_status
        FROM shipping_origin_accounts
        WHERE origin_id = ? AND provider = 'MANUAL'
        LIMIT 1
      `).get(originId) as { enabled: number; verification_status: string } | undefined;

      const assignedAt = nowIso();
      for (const itemKey of requestedKeys) {
        const item = itemByKey.get(itemKey);
        if (!item) throw new Error("قلم انتخاب‌شده متعلق به این سفارش نیست.");
        if (Number(item.quantity) <= 0) throw new Error("تعداد قلم سفارش برای تخصیص مبدأ معتبر نیست.");

        const itemSupplierId = String(item.supplierId || "").trim();
        if (itemSupplierId !== String(origin.supplierId || "").trim()) {
          throw new Error("مبدأ انتخاب‌شده با تأمین‌کننده قلم سفارش مطابقت ندارد؛ برای هر تأمین‌کننده مبدأ متناظر لازم است.");
        }
        const priorSnapshot = this.getOrderOriginSnapshot(String(row.id), itemKey);
        if (priorSnapshot && priorSnapshot.configured !== false) {
          throw new Error("Snapshot مبدأ این قلم قبلاً پیکربندی شده و قابل بازنویسی نیست.");
        }
        if (String(item.shippingOriginId || "").trim()) {
          throw new Error("این قلم قبلاً Snapshot مبدأ داشته و تخصیص مجدد آن بدون فرایند اصلاح مرسوله مجاز نیست.");
        }
        const priorShipment = this.db.prepare(`
          SELECT COUNT(*) AS count
          FROM shipping_shipment_items si
          INNER JOIN shipping_shipments s ON s.id = si.shipment_id
          WHERE s.order_id = ? AND si.order_item_key = ?
        `).get(row.id, itemKey) as { count: number };
        if (Number(priorShipment.count) > 0) {
          throw new Error("برای این قلم قبلاً مرسوله ثبت شده است؛ تغییر مبدأ پس از ایجاد سابقه مرسوله مجاز نیست.");
        }

        const snapshot = {
          configured: true,
          originId: origin.id,
          label: origin.label,
          supplierId: origin.supplierId,
          supplierName: origin.supplierName,
          address,
          contact,
          providers: {
            tapin: tapinAccount ? {
              shopId: String(tapinAccount.external_shop_id || ""),
              enabled: Number(tapinAccount.enabled) === 1,
              verificationStatus: String(tapinAccount.verification_status || "UNVERIFIED"),
              verifiedAt: tapinAccount.verified_at ? String(tapinAccount.verified_at) : null,
            } : null,
            manual: manualAccount ? {
              enabled: Number(manualAccount.enabled) === 1,
              verificationStatus: String(manualAccount.verification_status || "UNVERIFIED"),
            } : null,
          },
          capturedAt: assignedAt,
          assignedAfterCheckout: true,
          assignment: {
            assignedAt,
            assignedBy: actor,
            reason,
            previousConfiguration: priorSnapshot?.reason || "LEGACY_ORIGIN_NOT_CAPTURED",
          },
        };

        item.shippingOriginId = origin.id;
        this.db.prepare(`
          INSERT INTO shipping_order_origin_snapshots
            (order_id, order_item_key, origin_id, snapshot_encrypted, created_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(order_id, order_item_key) DO UPDATE SET
            origin_id = excluded.origin_id,
            snapshot_encrypted = excluded.snapshot_encrypted,
            created_at = excluded.created_at
        `).run(
          row.id,
          itemKey,
          origin.id,
          CryptoVault.encryptJson(snapshot),
          assignedAt
        );
      }

      const updated = this.db.prepare("UPDATE orders SET data = ? WHERE id = ?")
        .run(CryptoVault.encryptJson(order), row.id);
      if (Number(updated.changes) !== 1) throw new Error("ذخیره Snapshot مبدأ سفارش ناموفق بود.");
      this.db.exec("COMMIT;");
      return {
        orderId: String(row.id),
        orderNumber: String(row.orderNumber),
        originId: origin.id,
        originLabel: origin.label,
        supplierId: origin.supplierId,
        orderItemKeys: requestedKeys,
        assignedAfterCheckout: true,
        assignedAt,
        assignedBy: actor,
        reason,
      };
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  getOrigin(id: string) {
    const row = this.db.prepare("SELECT * FROM shipping_origins WHERE id = ? LIMIT 1").get(id) as any;
    if (!row) return null;
    const defaultMapping = this.db.prepare(
      "SELECT supplier_id FROM shipping_supplier_origin_defaults WHERE origin_id = ? LIMIT 1"
    ).get(id) as { supplier_id: string } | undefined;
    const supplierId = String(row.supplier_id || "");
    return {
      id: String(row.id),
      label: String(row.label),
      supplierId,
      supplierName: String(row.supplier_name || ""),
      active: Number(row.active) === 1,
      isDefaultForSupplier: Boolean(supplierId && defaultMapping?.supplier_id === supplierId),
      isDefaultWarehouse: Boolean(!supplierId && defaultMapping && defaultMapping.supplier_id === ""),
      address: CryptoVault.decryptJson<Record<string, unknown>>(row.address_encrypted, {}),
      contact: CryptoVault.decryptJson<Record<string, unknown>>(row.contact_encrypted, {}),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  listOrigins(activeOnly = false) {
    const rows = this.db.prepare(
      activeOnly
        ? "SELECT id FROM shipping_origins WHERE active = 1 ORDER BY label"
        : "SELECT id FROM shipping_origins ORDER BY label"
    ).all() as Array<{ id: string }>;
    return rows.map((row) => this.getOrigin(String(row.id))).filter(Boolean);
  }

  private assertProviderReady(originId: string, provider: ShippingProvider) {
    const origin = this.getOrigin(originId);
    if (!origin || !origin.active) {
      throw new Error("مبدأ ارسال وجود ندارد یا غیرفعال است؛ هیچ مبدأ جایگزینی به‌صورت خودکار انتخاب نمی‌شود.");
    }
    this.validateOriginAddress(origin.address);
    this.validateOriginContact(origin.contact);
    const account = this.db.prepare(`
      SELECT enabled, verification_status, external_shop_id, verification_reference
      FROM shipping_origin_accounts
      WHERE origin_id = ? AND provider = ?
      LIMIT 1
    `).get(originId, provider) as { enabled: number; verification_status: string; external_shop_id: string; verification_reference: string } | undefined;
    if (provider === "TAPIN") {
      if (
        !account ||
        Number(account.enabled) !== 1 ||
        String(account.verification_status) !== "VERIFIED" ||
        !String(account.external_shop_id || "").trim() ||
        !String(account.verification_reference || "").trim()
      ) {
        throw new Error("اتصال تاپین برای این مبدأ آماده نیست: Shop ID هنوز از سمت سرور تأیید نشده یا اتصال غیرفعال است.");
      }
      return account;
    }
    if (!account || Number(account.enabled) !== 1 || String(account.verification_status) !== "NOT_REQUIRED") {
      throw new Error("مسیر ثبت دستی برای این مبدأ فعال نشده است.");
    }
    return account;
  }

  listProviderAccounts(originId?: string) {
    const rows = originId
      ? this.db.prepare("SELECT * FROM shipping_origin_accounts WHERE origin_id = ? ORDER BY provider").all(originId)
      : this.db.prepare("SELECT * FROM shipping_origin_accounts ORDER BY origin_id, provider").all();
    return (rows as any[]).map((row) => ({
      id: String(row.id),
      originId: String(row.origin_id),
      provider: String(row.provider) as ShippingProvider,
      externalShopId: String(row.external_shop_id || ""),
      enabled: Number(row.enabled) === 1,
      verificationStatus: String(row.verification_status || "UNVERIFIED"),
      verifiedAt: row.verified_at ? String(row.verified_at) : null,
      verifiedBy: row.verified_by ? String(row.verified_by) : null,
      hasVerificationReference: Boolean(row.verification_reference),
      settings: CryptoVault.decryptJson<Record<string, unknown>>(row.settings_encrypted, {}),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
  }

  recordProviderAccountVerification(input: {
    originId: string;
    provider: "TAPIN";
    validationReference: string;
    verifiedBy: string;
    settings?: Record<string, unknown>;
  }) {
    const validationReference = requiredText(input.validationReference, "مرجع پاسخ اعتبارسنجی", 180);
    const validationReferenceHash = CryptoVault.blindIndex(validationReference);
    const verifiedBy = requiredText(input.verifiedBy, "کاربر اعتبارسنج", 120);
    const incomingSettings = input.settings ? safeJsonSnapshot(input.settings, "جزئیات تأیید تاپین") : {};
    if (containsSecretKey(incomingSettings)) {
      throw new Error("جزئیات اعتبارسنجی تاپین نباید حاوی Token یا Secret باشد.");
    }
    const existingAccount = this.db.prepare(
      "SELECT settings_encrypted FROM shipping_origin_accounts WHERE origin_id = ? AND provider = 'TAPIN' LIMIT 1"
    ).get(input.originId) as { settings_encrypted: string } | undefined;
    if (!existingAccount) throw new Error("اتصال تاپین برای این مبدأ وجود ندارد.");
    const existingSettings = CryptoVault.decryptJson<Record<string, unknown>>(existingAccount.settings_encrypted, {});
    const mergedSettings = { ...existingSettings, ...incomingSettings };
    const now = nowIso();
    const result = this.db.prepare(`
      UPDATE shipping_origin_accounts
      SET verification_status = 'VERIFIED', enabled = 1, verified_at = ?, verified_by = ?,
          verification_reference = ?, settings_encrypted = ?, updated_at = ?
      WHERE origin_id = ? AND provider = 'TAPIN' AND external_shop_id <> ''
    `).run(now, verifiedBy, validationReferenceHash, CryptoVault.encryptJson(mergedSettings), now, input.originId);
    if (Number(result.changes) !== 1) {
      throw new Error("اتصال تاپین برای این مبدأ وجود ندارد یا Shop ID ثبت نشده است.");
    }
    return {
      ...this.listProviderAccounts(input.originId).find((account) => account.provider === "TAPIN")!,
      validationReference,
    };
  }

  updateProviderAccountSettings(input: {
    originId: string;
    provider: "TAPIN";
    checkoutPackagingWeightGrams: number;
  }) {
    const originId = requiredText(input.originId, "مبدأ", 120);
    const weight = Number(input.checkoutPackagingWeightGrams);
    if (!Number.isSafeInteger(weight) || weight < 0 || weight > 10000) {
      throw new Error("وزن اضافه بسته‌بندی باید عدد صحیح بین صفر تا ۱۰٬۰۰۰ گرم باشد.");
    }
    const row = this.db.prepare(
      "SELECT enabled, verification_status, settings_encrypted FROM shipping_origin_accounts WHERE origin_id = ? AND provider = 'TAPIN' LIMIT 1"
    ).get(originId) as { enabled: number; verification_status: string; settings_encrypted: string } | undefined;
    if (!row || Number(row.enabled) !== 1 || String(row.verification_status) !== "VERIFIED") {
      throw new Error("تنظیم وزن بسته‌بندی فقط برای حساب تاپینِ تأییدشده و فعال مجاز است.");
    }
    const current = CryptoVault.decryptJson<Record<string, unknown>>(row.settings_encrypted, {});
    const next = { ...current, checkoutPackagingWeightGrams: weight };
    if (containsSecretKey(next)) throw new Error("تنظیمات اتصال نباید حاوی Token یا Secret باشد.");
    const now = nowIso();
    const result = this.db.prepare(
      "UPDATE shipping_origin_accounts SET settings_encrypted = ?, updated_at = ? WHERE origin_id = ? AND provider = 'TAPIN' AND enabled = 1 AND verification_status = 'VERIFIED'"
    ).run(CryptoVault.encryptJson(next), now, originId);
    if (Number(result.changes) !== 1) throw new Error("تنظیم وزن بسته‌بندی ذخیره نشد؛ وضعیت اتصال تاپین تغییر کرده است.");
    return this.listProviderAccounts(originId).find((account) => account.provider === "TAPIN")!;
  }

  attachProviderAccount(input: {
    originId: string;
    provider: ShippingProvider;
    externalShopId?: string;
    settings?: Record<string, unknown>;
    enabled?: boolean;
  }) {
    const origin = this.getOrigin(requiredText(input.originId, "مبدأ", 120));
    if (!origin) throw new Error("مبدأ انتخاب‌شده وجود ندارد.");
    const settings = input.settings ? safeJsonSnapshot(input.settings, "تنظیمات اتصال") : {};
    if (containsSecretKey(settings)) {
      throw new Error("ذخیره Token و Secret سرویس حمل در دیتابیس مجاز نیست؛ از Secret محیط اجرا استفاده کنید.");
    }
    const rawShopId = String(input.externalShopId || "").trim();
    if (rawShopId.length > 120) throw new Error("Shop ID بیش از طول مجاز است.");
    const externalShopId = rawShopId;
    if (input.provider === "TAPIN" && !externalShopId) {
      throw new Error("Shop ID واقعی تاپین برای این مبدأ الزامی است؛ مبدأ پیش‌فرض یا حدسی پذیرفته نیست.");
    }
    const id = `shipacct_${crypto.randomUUID()}`;
    const now = nowIso();
    const verificationStatus = input.provider === "MANUAL" ? "NOT_REQUIRED" : "UNVERIFIED";
    // Tapin accounts remain disabled until a future server-side validation step confirms the Shop ID.
    const enabled = input.provider === "TAPIN" ? false : input.enabled !== false;
    this.db.prepare(`
      INSERT INTO shipping_origin_accounts
        (id, origin_id, provider, external_shop_id, enabled, verification_status,
         verified_at, verified_by, settings_encrypted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
      ON CONFLICT(origin_id, provider) DO UPDATE SET
        external_shop_id = excluded.external_shop_id,
        enabled = excluded.enabled,
        verification_status = excluded.verification_status,
        verified_at = NULL,
        verified_by = NULL,
        verification_reference = NULL,
        settings_encrypted = excluded.settings_encrypted,
        updated_at = excluded.updated_at
    `).run(
      id,
      input.originId,
      input.provider,
      externalShopId,
      enabled ? 1 : 0,
      verificationStatus,
      CryptoVault.encryptJson(settings),
      now,
      now
    );
    return this.listProviderAccounts(input.originId).find((account) => account.provider === input.provider)!;
  }

  createQuote(input: {
    id?: string;
    orderId?: string | null;
    originId: string;
    provider: ShippingProvider;
    carrierCode?: string;
    carrierName?: string;
    serviceCode?: string;
    serviceName?: string;
    amount: number;
    currency?: "IRT" | "TAPIN_RAW";
    expiresAt: string;
    request: Record<string, unknown>;
    response: Record<string, unknown>;
  }) {
    if (input.provider !== "TAPIN") {
      throw new Error("استعلام قیمت خودکار فقط از Provider معتبر پشتیبانی می‌شود؛ مسیر دستی نرخ ساختگی ایجاد نمی‌کند.");
    }
    this.assertProviderReady(input.originId, input.provider);
    const amount = Number(input.amount);
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("مبلغ استعلام حمل معتبر نیست.");
    if (input.currency && !["IRT", "TAPIN_RAW"].includes(input.currency)) throw new Error("واحد پول استعلام حمل معتبر نیست.");
    const expiresAt = new Date(input.expiresAt);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw new Error("زمان اعتبار نرخ حمل باید در آینده باشد.");
    }
    const id = input.id ? requiredText(input.id, "شناسه استعلام", 120) : `quote_${crypto.randomUUID()}`;
    this.db.prepare(`
      INSERT INTO shipping_quotes
        (id, order_id, origin_id, provider, carrier_code, carrier_name, service_code, service_name,
         amount, currency, expires_at, request_encrypted, response_encrypted, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.orderId || null,
      requiredText(input.originId, "مبدأ"),
      input.provider,
      String(input.carrierCode || "").slice(0, 100),
      String(input.carrierName || "").slice(0, 160),
      String(input.serviceCode || "").slice(0, 100),
      String(input.serviceName || "").slice(0, 160),
      amount,
      input.currency || "IRT",
      expiresAt.toISOString(),
      CryptoVault.encryptJson(safeJsonSnapshot(input.request, "درخواست استعلام")),
      CryptoVault.encryptJson(safeJsonSnapshot(input.response, "پاسخ استعلام")),
      nowIso()
    );
    return this.getQuote(id)!;
  }

  getQuote(id: string) {
    const row = this.db.prepare("SELECT * FROM shipping_quotes WHERE id = ? LIMIT 1").get(id) as any;
    return mapQuote(row);
  }

  attachQuoteToOrder(quoteId: string, orderId: string) {
    const cleanQuoteId = requiredText(quoteId, "شناسه استعلام", 120);
    const cleanOrderId = requiredText(orderId, "شناسه سفارش", 120);
    const quote = this.getQuote(cleanQuoteId);
    if (!quote || quote.provider !== "TAPIN") throw new Error("استعلام تاپین موردنظر پیدا نشد.");
    if (new Date(quote.expiresAt).getTime() <= Date.now()) throw new Error("استعلام تاپین منقضی شده و قابل اتصال به سفارش نیست.");
    if (quote.orderId && quote.orderId !== cleanOrderId) throw new Error("این استعلام قبلاً به سفارش دیگری متصل شده است.");
    if (!quote.orderId) {
      const request = { ...quote.request, gordiyeh: { ...((quote.request?.gordiyeh || {}) as Record<string, unknown>), orderId: cleanOrderId } };
      const result = this.db.prepare("UPDATE shipping_quotes SET order_id = ?, request_encrypted = ? WHERE id = ? AND (order_id IS NULL OR order_id = ?) AND expires_at > ?").run(cleanOrderId, CryptoVault.encryptJson(safeJsonSnapshot(request, "Snapshot اتصال استعلام")), cleanQuoteId, cleanOrderId, nowIso());
      if (Number(result.changes) !== 1) {
        const afterRace = this.getQuote(cleanQuoteId);
        if (!afterRace || afterRace.orderId !== cleanOrderId) throw new Error("اتصال استعلام تاپین به سفارش ناموفق بود؛ استعلام را دوباره بررسی کن.");
      }
    }
    return this.getQuote(cleanQuoteId)!;
  }

  listOrderShippingQuotes(orderId: string) {
    const cleanOrderId = requiredText(orderId, "شناسه سفارش", 120);
    const rows = this.db.prepare("SELECT id FROM shipping_quotes WHERE order_id = ? AND provider = 'TAPIN' ORDER BY created_at ASC, id ASC").all(cleanOrderId) as Array<{ id: string }>;
    return rows.map((row) => {
      const quote = this.getQuote(String(row.id));
      const gordiyeh = (quote?.request?.gordiyeh || {}) as Record<string, any>;
      const tapin = (quote?.request?.tapin || {}) as Record<string, any>;
      return quote ? {
        quoteId: quote.id, originId: quote.originId, amount: quote.amount, currency: quote.currency, expiresAt: quote.expiresAt,
        items: Array.isArray(gordiyeh.items) ? gordiyeh.items.map((item: any) => ({ orderItemKey: String(item.orderItemKey || ""), quantity: Number(item.quantity), weightGrams: Number(item.weightGrams) })) : [],
        packageWeightGrams: Number(tapin.package_weight || 0), boxId: Number(tapin.box_id || 0),
      } : null;
    }).filter(Boolean);
  }

  getOrderDispatchPreview(orderIdOrNumber: string, allowExistingShipmentReplay = false) {
    const key = requiredText(orderIdOrNumber, "شماره یا شناسه سفارش", 120);
    const row = this.db.prepare(`
      SELECT id, orderNumber, status, data
      FROM orders
      WHERE id = ? OR orderNumber = ?
      LIMIT 1
    `).get(key, key) as { id: string; orderNumber: string; status: string; data: string } | undefined;
    if (!row?.data) throw new Error("سفارش پیدا نشد یا داده آن قابل خواندن نیست.");
    const order = CryptoVault.decryptJson<Record<string, any>>(row.data, {});
    const status = String(row.status || order.status || "");
    if (!allowExistingShipmentReplay && !FULFILLMENT_ELIGIBLE_ORDER_STATUSES.has(status)) {
      throw new Error("فقط سفارش پرداخت‌شده یا تأییدشده برای آماده‌سازی/ارسال می‌تواند مرسوله جدید داشته باشد.");
    }
    const orderItems = Array.isArray(order.items) ? order.items : [];
    if (!orderItems.length) throw new Error("اقلام سفارش برای ساخت مرسوله پیدا نشد.");
    // The full commerce database has products; small isolated shipment-domain test DBs may not.
    // Missing catalog schema means no product shipping profile is available, never a guessed profile.
    let productRows: Array<{ id: string; sku: string; data: string }> = [];
    try {
      productRows = this.db.prepare("SELECT id, sku, data FROM products").all() as Array<{ id: string; sku: string; data: string }>;
    } catch {
      productRows = [];
    }
    const productById = new Map<string, Record<string, any>>();
    const productBySku = new Map<string, Record<string, any>>();
    for (const productRow of productRows) {
      try {
        const product = JSON.parse(productRow.data) as Record<string, any>;
        productById.set(String(productRow.id), product);
        if (productRow.sku) productBySku.set(String(productRow.sku), product);
      } catch {
        // A malformed product snapshot is treated as missing shipping data, never guessed.
      }
    }
    const allocatedRows = this.db.prepare(`
      SELECT si.order_item_key AS item_key, COALESCE(SUM(si.quantity), 0) AS allocated
      FROM shipping_shipment_items si
      INNER JOIN shipping_shipments s ON s.id = si.shipment_id
      WHERE s.order_id = ? AND s.status <> 'CANCELLED'
      GROUP BY si.order_item_key
    `).all(row.id) as Array<{ item_key: string; allocated: number }>;
    const allocated = new Map(allocatedRows.map((entry) => [String(entry.item_key), Number(entry.allocated)]));
    return {
      orderId: String(row.id),
      orderNumber: String(row.orderNumber),
      status,
      createdAt: String(order.createdAt || ""),
      shippingQuotes: this.listOrderShippingQuotes(String(row.id)),
      items: orderItems.map((item: any, index: number) => {
        const itemId = requiredText(getStableOrderItemKey(item, index), "شناسه قلم سفارش", 160);
        const ordered = Number(item.quantity);
        if (!Number.isSafeInteger(ordered) || ordered <= 0) {
          throw new Error(`تعداد قلم سفارش ${itemId} نامعتبر است.`);
        }
        const alreadyAllocated = allocated.get(itemId) || 0;
        const product = productById.get(String(item.id || item.productId || "")) ||
          productBySku.get(String(item.sku || ""));
        const shippingProfile = product?.shippingProfile && typeof product.shippingProfile === "object"
          ? product.shippingProfile as Record<string, unknown>
          : null;
        const shippingProfileEnabled = shippingProfile?.enabled === true;
        const profileNumber = (key: string) => {
          const value = Number(shippingProfile?.[key]);
          return shippingProfileEnabled && Number.isSafeInteger(value) && value > 0 ? value : null;
        };
        return {
          id: itemId,
          shippingProfileEnabled,
          weightGrams: profileNumber("weightGrams"),
          lengthCm: profileNumber("lengthCm"),
          widthCm: profileNumber("widthCm"),
          heightCm: profileNumber("heightCm"),
          title: String(item.title || "کالای سفارش"),
          sku: String(item.sku || ""),
          supplierId: String(item.supplierId || ""),
          supplierName: String(item.supplierName || ""),
          shippingOriginId: String(item.shippingOriginId || ""),
          shippingOriginLabel: String(this.getOrderOriginSnapshot(String(row.id), itemId)?.label || ""),
          quantity: ordered,
          allocatedQuantity: alreadyAllocated,
          availableQuantity: Math.max(0, ordered - alreadyAllocated),
          unitPrice: Number(item.unitPrice || 0),
        };
      }),
    };
  }

  private assertOrderItemAllocationAvailable(orderId: string, selectedItems: Array<{ orderItemKey: string; quantity: number }>) {
    const row = this.db.prepare("SELECT status, data FROM orders WHERE id = ? LIMIT 1").get(orderId) as { status: string; data: string } | undefined;
    if (!row?.data) throw new Error("سفارش برای بررسی تخصیص اقلام پیدا نشد.");
    const order = CryptoVault.decryptJson<Record<string, any>>(row.data, {});
    const status = String(row.status || order.status || "");
    if (!FULFILLMENT_ELIGIBLE_ORDER_STATUSES.has(status)) {
      throw new Error("وضعیت سفارش اجازه ساخت مرسوله جدید نمی‌دهد.");
    }
    const items = Array.isArray(order.items) ? order.items : [];
    const sourceById = new Map(items.map((item: any, index: number) => [getStableOrderItemKey(item, index), item]));
    const allocations = new Map<string, number>();
    for (const item of selectedItems) {
      const key = requiredText(item.orderItemKey, "شناسه قلم سفارش", 160);
      if (allocations.has(key)) throw new Error("یک قلم سفارش در درخواست مرسوله تکرار شده است.");
      const quantity = Number(item.quantity);
      if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("تعداد قلم مرسوله باید عدد صحیح مثبت باشد.");
      allocations.set(key, quantity);
      if (!sourceById.has(key)) throw new Error("قلم انتخاب‌شده متعلق به این سفارش نیست.");
    }
    const allocatedRows = this.db.prepare(`
      SELECT si.order_item_key AS item_key, COALESCE(SUM(si.quantity), 0) AS allocated
      FROM shipping_shipment_items si
      INNER JOIN shipping_shipments s ON s.id = si.shipment_id
      WHERE s.order_id = ? AND s.status <> 'CANCELLED'
      GROUP BY si.order_item_key
    `).all(orderId) as Array<{ item_key: string; allocated: number }>;
    const currentAllocation = new Map(allocatedRows.map((entry) => [String(entry.item_key), Number(entry.allocated)]));
    for (const [itemId, newQuantity] of allocations) {
      const sourceItem = sourceById.get(itemId) as any;
      const orderedQuantity = Number(sourceItem.quantity);
      const allocatedQuantity = currentAllocation.get(itemId) || 0;
      if (!Number.isSafeInteger(orderedQuantity) || orderedQuantity <= 0 || allocatedQuantity + newQuantity > orderedQuantity) {
        throw new Error(`مقدار قابل ارسال قلم ${itemId} کافی نیست؛ احتمال تخصیص تکراری وجود دارد.`);
      }
    }
  }

  createShipmentFromOrder(input: {
    orderIdOrNumber: string;
    originId: string;
    idempotencyKey: string;
    parcel: Record<string, unknown>;
    items: Array<{ orderItemKey: string; quantity: number }>;
    provider?: ShippingProvider;
    quoteId?: string | null;
    carrierName?: string;
    serviceName?: string;
  }) {
    const idempotencyKey = requiredText(input.idempotencyKey, "کلید یکتای ساخت مرسوله", 240);
    const previousAttempt = this.db.prepare(
      "SELECT id FROM shipping_shipments WHERE idempotency_key = ? LIMIT 1"
    ).get(idempotencyKey);
    const preview = this.getOrderDispatchPreview(input.orderIdOrNumber, Boolean(previousAttempt));
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("برای ساخت مرسوله حداقل یک قلم سفارش انتخاب کن.");
    }
    const orderRow = this.db.prepare("SELECT data FROM orders WHERE id = ? LIMIT 1").get(preview.orderId) as { data: string } | undefined;
    if (!orderRow?.data) throw new Error("اطلاعات سفارش برای ساخت مرسوله پیدا نشد.");
    const order = CryptoVault.decryptJson<Record<string, any>>(orderRow.data, {});
    const sourceItems = new Map((Array.isArray(order.items) ? order.items : []).map((item: any, index: number) => [getStableOrderItemKey(item, index), item]));
    const sourceOriginSnapshots = new Map<string, Record<string, any>>();
    const selected = input.items.map((selectedItem) => {
      const key = requiredText(selectedItem.orderItemKey, "شناسه قلم سفارش", 160);
      const sourceItem = sourceItems.get(key) as any;
      if (!sourceItem) throw new Error("قلم انتخاب‌شده متعلق به سفارش نیست.");
      const savedOriginSnapshot = this.getOrderOriginSnapshot(preview.orderId, key);
      const hasOriginCapture = Boolean(savedOriginSnapshot);
      if (hasOriginCapture) {
        if (!savedOriginSnapshot?.configured || !savedOriginSnapshot.originId) {
          throw new Error("در زمان خرید برای این قلم مبدأ ارسال پیش‌فرض معتبری ثبت نشده است؛ برای جلوگیری از ارسال از مبدأ حدسی، ابتدا مبدأ این سفارش را به‌صورت صریح و حسابرسی‌شده تعیین کنید.");
        }
        if (String(sourceItem.shippingOriginId || "") !== String(savedOriginSnapshot.originId)) {
          throw new Error("شناسه مبدأ سفارش با Snapshot رمزنگاری‌شده زمان خرید مطابقت ندارد.");
        }
        sourceOriginSnapshots.set(key, savedOriginSnapshot);
      } else if (Object.prototype.hasOwnProperty.call(sourceItem, "shippingOriginId")) {
        throw new Error("Snapshot رمزنگاری‌شده مبدأ این سفارش پیدا نشد؛ برای جلوگیری از تغییر نشانی یا Shop ID سفارش قدیمی، ارسال متوقف شد.");
      }
      const quantity = Number(selectedItem.quantity);
      if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("تعداد قلم مرسوله معتبر نیست.");
      return {
        orderItemKey: key,
        productId: String(sourceItem.sku || ""),
        quantity,
        snapshot: {
          title: String(sourceItem.title || "کالای سفارش"),
          sku: String(sourceItem.sku || ""),
          supplierId: String(sourceItem.supplierId || ""),
          supplierName: String(sourceItem.supplierName || ""),
          shippingOriginId: String(sourceItem.shippingOriginId || ""),
          shippingOriginSnapshot: savedOriginSnapshot || null,
          unitPrice: Number(sourceItem.unitPrice ?? sourceItem.price ?? 0),
        },
      };
    });
    const origin = this.getOrigin(input.originId);
    if (!origin || !origin.active) throw new Error("مبدأ ارسال انتخاب‌شده وجود ندارد یا غیرفعال است.");
    const originSupplierId = String(origin.supplierId || "").trim();
    for (const item of selected) {
      const itemSupplierId = String(item.snapshot.supplierId || "").trim();
      const itemOriginId = String(item.snapshot.shippingOriginId || "").trim();
      if (itemOriginId && itemOriginId !== origin.id) {
        throw new Error("مبدأ انتخاب‌شده با Snapshot زمان خرید این قلم مطابقت ندارد؛ تغییر مبدأ سفارش‌های قبلی نیازمند اصلاح صریح و حسابرسی‌شده است.");
      }
      const capturedOrigin = sourceOriginSnapshots.get(item.orderItemKey);
      if (capturedOrigin && String(capturedOrigin.originId) !== origin.id) {
        throw new Error("مبدأ انتخاب‌شده با Snapshot زمان خرید این قلم مطابقت ندارد؛ تغییر مبدأ سفارش‌های قبلی نیازمند اصلاح صریح و حسابرسی‌شده است.");
      }
      if (itemSupplierId && itemSupplierId !== originSupplierId) {
        throw new Error("مبدأ انتخاب‌شده با تأمین‌کننده قلم سفارش مطابقت ندارد؛ برای هر تأمین‌کننده باید مرسوله و مبدأ مستقل انتخاب شود.");
      }
      if (!itemSupplierId && originSupplierId) {
        throw new Error("مبدأ تأمین‌کننده برای قلم قدیمیِ فاقد snapshot تأمین‌کننده قابل استفاده نیست؛ ابتدا منشأ کالا را به‌صورت معتبر مشخص کنید.");
      }
    }
    const customer = order.customer && typeof order.customer === "object"
      ? order.customer as Record<string, unknown>
      : {};
    const shippingAddress = order.shippingAddress && typeof order.shippingAddress === "object"
      ? order.shippingAddress
      : {};
    const recipient = {
      name: String(order.customerName || order.fullName || order.recipientName || customer.fullName || customer.name || "").trim(),
      phone: String(order.customerPhone || order.phone || order.mobile || customer.phone || customer.mobile || "").trim(),
      province: String(order.shippingProvince || order.province || shippingAddress.province || customer.province || "").trim(),
      city: String(order.shippingCity || order.city || shippingAddress.city || customer.city || "").trim(),
      address: String(order.shippingAddressText || order.address || shippingAddress.address || shippingAddress.street || customer.address || "").trim(),
      postalCode: String(order.shippingPostalCode || order.postalCode || shippingAddress.postalCode || customer.postalCode || "").trim(),
    };
    requiredText(recipient.name, "نام گیرنده");
    requiredText(recipient.phone, "شماره تماس گیرنده", 40);
    requiredText(recipient.province, "استان گیرنده", 100);
    requiredText(recipient.city, "شهر گیرنده", 100);
    requiredText(recipient.address, "نشانی گیرنده", 500);
    const parcel = safeJsonSnapshot(input.parcel, "مشخصات بسته");
    const weightGrams = Number(parcel.weightGrams);
    if (!Number.isSafeInteger(weightGrams) || weightGrams <= 0) throw new Error("وزن بسته باید عدد صحیح مثبت بر حسب گرم باشد.");
    for (const dimension of ["lengthCm", "widthCm", "heightCm"]) {
      if (parcel[dimension] !== undefined && parcel[dimension] !== null && parcel[dimension] !== "") {
        const value = Number(parcel[dimension]);
        if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`اندازه ${dimension} باید عدد صحیح مثبت باشد.`);
      }
    }
    const created = this.createShipment({
      orderId: preview.orderId,
      orderNumber: preview.orderNumber,
      originId: input.originId,
      provider: input.provider === "TAPIN" ? "TAPIN" : "MANUAL",
      quoteId: input.quoteId || null,
      idempotencyKey,
      carrierName: String(input.carrierName || (input.provider === "TAPIN" ? "پست از طریق تاپین" : "")).slice(0, 160),
      serviceName: String(input.serviceName || "").slice(0, 160),
      recipient,
      originSnapshot: (() => {
        const captured = sourceOriginSnapshots.get(selected[0].orderItemKey);
        return captured
          ? {
              label: captured.label,
              supplierId: captured.supplierId,
              supplierName: captured.supplierName,
              address: captured.address,
              contact: captured.contact,
              providers: captured.providers,
              capturedAt: captured.capturedAt,
            }
          : {
              label: origin.label,
              supplierId: origin.supplierId,
              supplierName: origin.supplierName,
              address: origin.address,
              contact: origin.contact,
            };
      })(),
      parcel,
      items: selected,
      validateOrderItems: true,
    });
    return this.getShipmentDetails(created.id)!;
  }

  createShipment(input: {
    id?: string;
    orderId: string;
    orderNumber: string;
    originId: string;
    quoteId?: string | null;
    provider: ShippingProvider;
    idempotencyKey: string;
    carrierCode?: string;
    carrierName?: string;
    serviceCode?: string;
    serviceName?: string;
    recipient: Record<string, unknown>;
    originSnapshot: Record<string, unknown>;
    parcel: Record<string, unknown>;
    items?: Array<{ orderItemKey: string; productId?: string; quantity: number; snapshot: Record<string, unknown> }>;
    validateOrderItems?: boolean;
  }) {
    const idempotencyKey = requiredText(input.idempotencyKey, "کلید یکتای ثبت مرسوله", 240);
    const requestFingerprint = CryptoVault.blindIndex(stableSerialize({
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      originId: input.originId,
      quoteId: input.quoteId || null,
      provider: input.provider,
      carrierCode: String(input.carrierCode || ""),
      carrierName: String(input.carrierName || ""),
      serviceCode: String(input.serviceCode || ""),
      serviceName: String(input.serviceName || ""),
      recipient: input.recipient,
      originSnapshot: input.originSnapshot,
      parcel: input.parcel,
      items: input.items || [],
    }));
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const existing = this.db.prepare("SELECT * FROM shipping_shipments WHERE idempotency_key = ? LIMIT 1").get(idempotencyKey) as any;
      if (existing) {
        if (String(existing.order_id) !== input.orderId || String(existing.origin_id) !== input.originId) {
          throw new Error("کلید یکتای ثبت مرسوله قبلاً برای سفارش یا مبدأ دیگری استفاده شده است.");
        }
        if (String(existing.request_fingerprint || "") && String(existing.request_fingerprint) !== requestFingerprint) {
          throw new Error("کلید یکتای ثبت مرسوله با محتوای متفاوتی دوباره استفاده شده است.");
        }
        this.db.exec("COMMIT;");
        return mapShipment(existing);
      }

      if (input.validateOrderItems) this.assertOrderItemAllocationAvailable(input.orderId, input.items || []);
      this.assertProviderReady(input.originId, input.provider);
      const initialStatus: ShipmentStatus = input.provider === "MANUAL" ? "MANUAL_REQUIRED" : "BOOKING_PENDING";

      if (input.quoteId) {
        const quote = this.getQuote(input.quoteId);
        if (!quote) throw new Error("استعلام حمل موردنظر پیدا نشد.");
        if (quote.orderId && quote.orderId !== input.orderId) throw new Error("استعلام حمل متعلق به سفارش دیگری است.");
        if (quote.originId !== input.originId || quote.provider !== input.provider) {
          throw new Error("استعلام حمل با مبدأ یا سرویس‌دهنده مرسوله مطابقت ندارد.");
        }
        if (new Date(quote.expiresAt).getTime() <= Date.now()) throw new Error("اعتبار استعلام حمل منقضی شده است؛ استعلام جدید لازم است.");
      }

      const id = input.id ? requiredText(input.id, "شناسه مرسوله", 120) : `shipment_${crypto.randomUUID()}`;
      const now = nowIso();
      this.db.prepare(`
        INSERT INTO shipping_shipments
          (id, order_id, order_number, origin_id, quote_id, provider, carrier_code, carrier_name,
           service_code, service_name, status, idempotency_key, request_fingerprint, recipient_snapshot_encrypted,
           origin_snapshot_encrypted, parcel_snapshot_encrypted, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        requiredText(input.orderId, "سفارش", 120),
        requiredText(input.orderNumber, "شماره سفارش", 80),
        requiredText(input.originId, "مبدأ", 120),
        input.quoteId || null,
        input.provider,
        String(input.carrierCode || "").slice(0, 100),
        String(input.carrierName || "").slice(0, 160),
        String(input.serviceCode || "").slice(0, 100),
        String(input.serviceName || "").slice(0, 160),
        initialStatus,
        idempotencyKey,
        requestFingerprint,
        CryptoVault.encryptJson(safeJsonSnapshot(input.recipient, "اطلاعات گیرنده")),
        CryptoVault.encryptJson(safeJsonSnapshot(input.originSnapshot, "تصویر مبدأ")),
        CryptoVault.encryptJson(safeJsonSnapshot(input.parcel, "مشخصات بسته")),
        now,
        now
      );
      const insertItem = this.db.prepare(`
        INSERT INTO shipping_shipment_items
          (id, shipment_id, order_item_key, product_id, quantity, item_snapshot_encrypted, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of input.items || []) {
        const quantity = Number(item.quantity);
        if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("تعداد کالای مرسوله معتبر نیست.");
        insertItem.run(
          `shipitem_${crypto.randomUUID()}`,
          id,
          requiredText(item.orderItemKey, "شناسه قلم سفارش", 160),
          String(item.productId || "").slice(0, 120),
          quantity,
          CryptoVault.encryptJson(safeJsonSnapshot(item.snapshot, "تصویر قلم کالا")),
          now
        );
      }
      this.db.exec("COMMIT;");
      return this.getShipment(id)!;
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  recordBookingResult(input: {
    shipmentId: string;
    providerShipmentId?: string;
    barcode?: string;
    trackingCode?: string;
    labelReference?: string;
  }) {
    const shipment = this.getShipment(input.shipmentId);
    if (!shipment) throw new Error("مرسوله پیدا نشد.");
    const nextExternalId = String(input.providerShipmentId || "").trim();
    const nextBarcode = String(input.barcode || "").trim();
    const nextTrackingCode = String(input.trackingCode || "").trim();
    const nextLabelReference = String(input.labelReference || "").trim();
    if (!nextExternalId && !nextBarcode && !nextTrackingCode) {
      throw new Error("پاسخ ثبت مرسوله باید حداقل شناسه خارجی، بارکد یا کد رهگیری داشته باشد.");
    }
    if (shipment.providerShipmentId && nextExternalId && shipment.providerShipmentId !== nextExternalId) {
      throw new Error("شناسه خارجی مرسوله پس از ثبت قابل تغییر نیست.");
    }
    if (shipment.barcode && nextBarcode && shipment.barcode !== nextBarcode) {
      throw new Error("بارکد مرسوله پس از ثبت قابل تغییر نیست.");
    }
    if (shipment.trackingCode && nextTrackingCode && shipment.trackingCode !== nextTrackingCode) {
      throw new Error("کد رهگیری مرسوله پس از ثبت قابل تغییر نیست.");
    }
    const now = nowIso();
    const nextStatus: ShipmentStatus = shipment.status === "LABEL_READY"
      ? "LABEL_READY"
      : (nextBarcode || nextLabelReference ? "LABEL_READY" : "BOOKED");
    const updated = this.db.prepare(`
      UPDATE shipping_shipments
      SET provider_shipment_id = COALESCE(NULLIF(provider_shipment_id, ''), NULLIF(?, '')),
          barcode = COALESCE(NULLIF(barcode, ''), NULLIF(?, '')),
          tracking_code = COALESCE(NULLIF(tracking_code, ''), NULLIF(?, '')),
          label_reference = COALESCE(NULLIF(label_reference, ''), NULLIF(?, '')),
          status = ?,
          updated_at = ?
      WHERE id = ? AND status IN ('BOOKING_PENDING','UNKNOWN','MANUAL_REQUIRED','BOOKED','LABEL_READY')
    `).run(nextExternalId, nextBarcode, nextTrackingCode, nextLabelReference, nextStatus, now, input.shipmentId);
    if (Number(updated.changes) === 0 && !["BOOKED", "LABEL_READY"].includes(shipment.status)) {
      throw new Error("وضعیت فعلی مرسوله اجازه ثبت نتیجه Booking را نمی‌دهد.");
    }
    const current = this.getShipment(input.shipmentId);
    if (current && (current.status === "BOOKED" || current.status === "LABEL_READY")) {
      this.appendShipmentEvent({
        shipmentId: input.shipmentId,
        source: "SYSTEM",
        dedupeKey: `booking-confirmed:${current.providerShipmentId || current.trackingCode || current.barcode}`,
        rawStatus: "BOOKING_CONFIRMED",
        canonicalStatus: current.status,
        payload: {
          providerShipmentId: current.providerShipmentId,
          barcode: current.barcode,
          trackingCode: current.trackingCode,
          labelReference: current.labelReference,
        },
        occurredAt: now,
        actor: "system",
      });
    }
    return this.getShipment(input.shipmentId)!;
  }

  appendShipmentEvent(input: {
    id?: string;
    shipmentId: string;
    source: "TAPIN" | "MANUAL" | "SYSTEM";
    dedupeKey: string;
    providerEventId?: string;
    rawStatus: string;
    canonicalStatus: ShipmentStatus;
    payload?: Record<string, unknown>;
    occurredAt?: string;
    actor?: string;
    rejectInvalidTransition?: boolean;
  }) {
    const canonicalStatus = input.canonicalStatus;
    if (!SHIPMENT_STATUSES.has(canonicalStatus)) throw new Error("وضعیت مرسوله نامعتبر است.");
    const dedupeKey = requiredText(input.dedupeKey, "کلید یکتای رویداد", 240);
    const occurred = input.occurredAt ? new Date(input.occurredAt) : new Date();
    if (!Number.isFinite(occurred.getTime())) throw new Error("زمان رخداد مرسوله معتبر نیست.");
    const now = nowIso();
    const id = input.id ? requiredText(input.id, "شناسه رخداد", 120) : `shipevent_${crypto.randomUUID()}`;
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const shipmentRow = this.db.prepare("SELECT status FROM shipping_shipments WHERE id = ? LIMIT 1").get(input.shipmentId) as { status: ShipmentStatus } | undefined;
      if (!shipmentRow) throw new Error("مرسوله پیدا نشد.");
      const inserted = this.db.prepare(`
        INSERT INTO shipping_shipment_events
          (id, shipment_id, source, dedupe_key, provider_event_id, raw_status, canonical_status,
           payload_encrypted, occurred_at, received_at, actor)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shipment_id, dedupe_key) DO NOTHING
      `).run(
        id,
        input.shipmentId,
        input.source,
        dedupeKey,
        String(input.providerEventId || "").slice(0, 180),
        String(input.rawStatus || "").slice(0, 180),
        canonicalStatus,
        CryptoVault.encryptJson(input.payload || {}),
        occurred.toISOString(),
        now,
        String(input.actor || "system").slice(0, 120)
      );
      if (Number(inserted.changes) === 0) {
        this.db.exec("COMMIT;");
        return { inserted: false, shipment: this.getShipment(input.shipmentId)! };
      }

      const latestEvent = this.db.prepare(`
        SELECT occurred_at FROM shipping_shipment_events
        WHERE shipment_id = ? AND id <> ?
        ORDER BY occurred_at DESC, received_at DESC, id DESC
        LIMIT 1
      `).get(input.shipmentId, id) as { occurred_at: string } | undefined;
      const isChronologicallyCurrent = !latestEvent || occurred.getTime() >= new Date(latestEvent.occurred_at).getTime();
      const currentStatus = shipmentRow.status;
      const transitionAllowed = currentStatus === canonicalStatus || Boolean(ALLOWED_TRANSITIONS[currentStatus]?.has(canonicalStatus));
      if (input.rejectInvalidTransition && (!isChronologicallyCurrent || !transitionAllowed)) {
        throw new Error(
          !isChronologicallyCurrent
            ? "رخداد دستی قدیمی‌تر از آخرین وضعیت ثبت‌شده است."
            : `انتقال وضعیت از ${currentStatus} به ${canonicalStatus} مجاز نیست.`
        );
      }
      if (isChronologicallyCurrent && currentStatus !== canonicalStatus && transitionAllowed) {
        this.db.prepare("UPDATE shipping_shipments SET status = ?, updated_at = ? WHERE id = ?")
          .run(canonicalStatus, now, input.shipmentId);
      }
      this.db.exec("COMMIT;");
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
    return { inserted: true, shipment: this.getShipment(input.shipmentId)! };
  }

  listShipmentsFiltered(input: {
    orderId?: string;
    originId?: string;
    provider?: ShippingProvider;
    status?: ShipmentStatus;
    supplierId?: string;
    createdFrom?: string;
    createdTo?: string;
    limit?: number;
  } = {}) {
    const where: string[] = [];
    const params: Array<string | number | null> = [];
    if (input.orderId) {
      where.push("order_id = ?");
      params.push(String(input.orderId).slice(0, 120));
    }
    if (input.originId) {
      where.push("origin_id = ?");
      params.push(String(input.originId).slice(0, 120));
    }
    if (input.provider) {
      if (input.provider !== "TAPIN" && input.provider !== "MANUAL") throw new Error("Provider فیلتر ارسال معتبر نیست.");
      where.push("provider = ?");
      params.push(input.provider);
    }
    if (input.status) {
      if (!SHIPMENT_STATUSES.has(input.status)) throw new Error("وضعیت فیلتر ارسال معتبر نیست.");
      where.push("status = ?");
      params.push(input.status);
    }
    if (input.supplierId) {
      where.push("origin_id IN (SELECT id FROM shipping_origins WHERE supplier_id = ?)");
      params.push(String(input.supplierId).slice(0, 100));
    }
    if (input.createdFrom) {
      const createdFrom = new Date(input.createdFrom);
      if (!Number.isFinite(createdFrom.getTime())) throw new Error("تاریخ شروع فیلتر ارسال معتبر نیست.");
      where.push("created_at >= ?");
      params.push(createdFrom.toISOString());
    }
    if (input.createdTo) {
      const createdTo = new Date(input.createdTo);
      if (!Number.isFinite(createdTo.getTime())) throw new Error("تاریخ پایان فیلتر ارسال معتبر نیست.");
      where.push("created_at <= ?");
      params.push(createdTo.toISOString());
    }
    if (input.createdFrom && input.createdTo && new Date(input.createdFrom).getTime() > new Date(input.createdTo).getTime()) {
      throw new Error("بازه زمانی فیلتر ارسال نامعتبر است.");
    }
    const limit = Math.max(1, Math.min(500, Math.trunc(Number(input.limit) || 100)));
    const query = `
      SELECT * FROM shipping_shipments
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY updated_at DESC, created_at DESC, id DESC
      LIMIT ?
    `;
    params.push(limit);
    return (this.db.prepare(query).all(...params) as any[]).map((row) => mapShipment(row));
  }

  recordManualShipmentTracking(input: {
    shipmentId: string;
    carrierName: string;
    serviceName?: string;
    trackingCode: string;
    barcode?: string;
    note: string;
    actor: string;
  }) {
    const shipmentId = requiredText(input.shipmentId, "شناسه مرسوله", 120);
    const carrierName = requiredText(input.carrierName, "نام شرکت حمل", 160);
    const trackingCode = requiredText(input.trackingCode, "کد رهگیری", 160);
    const note = requiredText(input.note, "دلیل ثبت دستی", 500);
    const actor = requiredText(input.actor, "کاربر ثبت‌کننده", 120);
    const barcode = String(input.barcode || "").trim();
    const serviceName = String(input.serviceName || "").trim();
    const now = nowIso();
    const dedupeKey = `manual-booking:${trackingCode}`;
    const eventId = `shipevent_${crypto.randomUUID()}`;

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const row = this.db.prepare("SELECT * FROM shipping_shipments WHERE id = ? LIMIT 1").get(shipmentId) as any;
      const shipment = mapShipment(row);
      if (!shipment) throw new Error("مرسوله پیدا نشد.");
      if (shipment.provider !== "MANUAL") {
        throw new Error("ثبت دستی رهگیری فقط برای Shipmentهای مسیر MANUAL مجاز است.");
      }
      if (!["MANUAL_REQUIRED", "BOOKED", "LABEL_READY"].includes(shipment.status)) {
        throw new Error("وضعیت فعلی مرسوله اجازه ثبت یا اصلاح اطلاعات رهگیری را نمی‌دهد.");
      }
      if (shipment.serviceName && serviceName && shipment.serviceName !== serviceName) {
        throw new Error("نوع سرویس این مرسوله قبلاً ثبت شده و قابل جایگزینی خاموش نیست.");
      }
      if (shipment.trackingCode && shipment.trackingCode !== trackingCode) {
        throw new Error("کد رهگیری این مرسوله قبلاً ثبت شده و برای تغییر آن باید رویداد اصلاحی مجاز تعریف شود.");
      }
      if (shipment.carrierName && shipment.carrierName !== carrierName) {
        throw new Error("شرکت حمل این مرسوله قبلاً ثبت شده و قابل جایگزینی خاموش نیست.");
      }
      if (shipment.barcode && barcode && shipment.barcode !== barcode) {
        throw new Error("بارکد مرسوله پس از ثبت قابل تغییر نیست.");
      }

      const nextStatus: ShipmentStatus = shipment.status === "MANUAL_REQUIRED" ? "BOOKED" : shipment.status;
      const updated = this.db.prepare(`
        UPDATE shipping_shipments
        SET carrier_name = COALESCE(NULLIF(carrier_name, ''), ?),
            service_name = COALESCE(NULLIF(service_name, ''), NULLIF(?, '')),
            tracking_code = COALESCE(NULLIF(tracking_code, ''), ?),
            barcode = COALESCE(NULLIF(barcode, ''), NULLIF(?, '')),
            status = ?,
            updated_at = ?
        WHERE id = ? AND provider = 'MANUAL'
          AND status = ?
          AND (COALESCE(tracking_code, '') = '' OR tracking_code = ?)
          AND (COALESCE(barcode, '') = '' OR ? = '' OR barcode = ?)
          AND (COALESCE(carrier_name, '') = '' OR carrier_name = ?)
          AND (COALESCE(service_name, '') = '' OR ? = '' OR service_name = ?)
      `).run(
        carrierName,
        serviceName,
        trackingCode,
        barcode,
        nextStatus,
        now,
        shipmentId,
        shipment.status,
        trackingCode,
        barcode,
        barcode,
        carrierName,
        serviceName,
        serviceName
      );
      if (Number(updated.changes) !== 1) {
        throw new Error("اطلاعات مرسوله هم‌زمان تغییر کرده است؛ فهرست را تازه‌سازی و دوباره بررسی کنید.");
      }

      const event = this.db.prepare(`
        INSERT INTO shipping_shipment_events
          (id, shipment_id, source, dedupe_key, provider_event_id, raw_status, canonical_status,
           payload_encrypted, occurred_at, received_at, actor)
        VALUES (?, ?, 'MANUAL', ?, '', 'MANUAL_TRACKING_RECORDED', ?, ?, ?, ?, ?)
        ON CONFLICT(shipment_id, dedupe_key) DO NOTHING
      `).run(
        eventId,
        shipmentId,
        dedupeKey,
        nextStatus,
        CryptoVault.encryptJson({ carrierName, serviceName, trackingCode, barcode, note }),
        now,
        now,
        actor
      );
      this.db.exec("COMMIT;");
      return {
        shipment: this.getShipment(shipmentId)!,
        event: { inserted: Number(event.changes) === 1 },
      };
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  setManualShipmentStatus(input: {
    shipmentId: string;
    status: ShipmentStatus;
    dedupeKey: string;
    note: string;
    occurredAt?: string;
    actor: string;
  }) {
    const shipment = this.getShipment(requiredText(input.shipmentId, "شناسه مرسوله", 120));
    if (!shipment) throw new Error("مرسوله پیدا نشد.");
    if (shipment.provider !== "MANUAL") {
      throw new Error("تغییر دستی وضعیت فقط برای Shipmentهای مسیر MANUAL مجاز است.");
    }
    if (!SHIPMENT_STATUSES.has(input.status)) throw new Error("وضعیت مرسوله نامعتبر است.");
    const note = requiredText(input.note, "دلیل تغییر وضعیت", 500);
    const actor = requiredText(input.actor, "کاربر ثبت‌کننده", 120);
    const dedupeKey = requiredText(input.dedupeKey, "کلید یکتای رویداد دستی", 240);
    if (shipment.status !== input.status && !ALLOWED_TRANSITIONS[shipment.status]?.has(input.status)) {
      throw new Error(`انتقال وضعیت از ${shipment.status} به ${input.status} مجاز نیست.`);
    }
    return this.appendShipmentEvent({
      shipmentId: shipment.id,
      source: "MANUAL",
      dedupeKey,
      rawStatus: input.status,
      canonicalStatus: input.status,
      payload: { note, manuallyChanged: true },
      occurredAt: input.occurredAt,
      actor,
      rejectInvalidTransition: true,
    });
  }

  addShipmentFinancialEntry(input: {
    id?: string;
    shipmentId: string;
    orderId: string;
    entryType: "QUOTE" | "CUSTOMER_CHARGE" | "PROVIDER_DEBIT" | "PROVIDER_CREDIT" | "ADJUSTMENT" | "REFUND" | "RECONCILIATION_DIFFERENCE";
    direction: "DEBIT" | "CREDIT";
    amount: number;
    currency?: "IRT";
    externalReference?: string;
    idempotencyKey: string;
    note?: string;
    actor?: string;
  }) {
    const amount = Number(input.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("مبلغ سند مالی حمل باید عدد صحیح مثبت باشد.");
    if (input.currency && input.currency !== "IRT") throw new Error("واحد پول سند مالی حمل باید IRT باشد.");
    const idempotencyKey = requiredText(input.idempotencyKey, "کلید یکتای سند مالی", 240);
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const existing = this.db.prepare("SELECT * FROM shipping_financial_entries WHERE idempotency_key = ? LIMIT 1").get(idempotencyKey) as any;
      if (existing) {
        if (
          String(existing.shipment_id) !== input.shipmentId ||
          String(existing.order_id) !== input.orderId ||
          Number(existing.amount) !== amount ||
          String(existing.direction) !== input.direction ||
          String(existing.entry_type) !== input.entryType
        ) throw new Error("کلید یکتای مالی قبلاً برای سند متفاوتی مصرف شده است.");
        this.db.exec("COMMIT;");
        return this.mapFinancialEntry(existing);
      }
      const id = input.id ? requiredText(input.id, "شناسه سند مالی", 120) : `shipfin_${crypto.randomUUID()}`;
      const now = nowIso();
      this.db.prepare(`
        INSERT INTO shipping_financial_entries
          (id, shipment_id, order_id, entry_type, direction, amount, currency, external_reference,
           idempotency_key, note, actor, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'IRT', ?, ?, ?, ?, ?)
      `).run(
        id,
        requiredText(input.shipmentId, "مرسوله", 120),
        requiredText(input.orderId, "سفارش", 120),
        input.entryType,
        input.direction,
        amount,
        String(input.externalReference || "").slice(0, 180),
        idempotencyKey,
        String(input.note || "").slice(0, 500),
        String(input.actor || "system").slice(0, 120),
        now
      );
      const inserted = this.db.prepare("SELECT * FROM shipping_financial_entries WHERE id = ?").get(id);
      this.db.exec("COMMIT;");
      return this.mapFinancialEntry(inserted);
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  private mapFinancialEntry(row: any) {
    return {
      id: String(row.id),
      shipmentId: String(row.shipment_id),
      orderId: String(row.order_id),
      entryType: String(row.entry_type),
      direction: String(row.direction),
      amount: Number(row.amount),
      currency: String(row.currency),
      externalReference: String(row.external_reference || ""),
      idempotencyKey: String(row.idempotency_key),
      note: String(row.note || ""),
      actor: String(row.actor || ""),
      createdAt: String(row.created_at),
    };
  }

  getShipment(id: string) {
    const row = this.db.prepare("SELECT * FROM shipping_shipments WHERE id = ? LIMIT 1").get(id) as any;
    return mapShipment(row);
  }

  getShipmentDetails(id: string) {
    const shipment = this.getShipment(id);
    if (!shipment) return null;
    const items = this.db.prepare("SELECT * FROM shipping_shipment_items WHERE shipment_id = ? ORDER BY created_at, id").all(id) as any[];
    const events = this.db.prepare("SELECT * FROM shipping_shipment_events WHERE shipment_id = ? ORDER BY occurred_at, received_at, id").all(id) as any[];
    const finances = this.db.prepare("SELECT * FROM shipping_financial_entries WHERE shipment_id = ? ORDER BY created_at, id").all(id) as any[];
    return {
      ...shipment,
      items: items.map((item) => ({
        id: String(item.id),
        orderItemKey: String(item.order_item_key),
        productId: String(item.product_id || ""),
        quantity: Number(item.quantity),
        snapshot: CryptoVault.decryptJson<Record<string, unknown>>(item.item_snapshot_encrypted, {}),
      })),
      events: events.map((event) => ({
        id: String(event.id),
        source: String(event.source),
        dedupeKey: String(event.dedupe_key),
        providerEventId: String(event.provider_event_id || ""),
        rawStatus: String(event.raw_status || ""),
        canonicalStatus: String(event.canonical_status || ""),
        payload: CryptoVault.decryptJson(event.payload_encrypted, {}),
        occurredAt: String(event.occurred_at),
        receivedAt: String(event.received_at),
        actor: String(event.actor || ""),
      })),
      financialEntries: finances.map((entry) => this.mapFinancialEntry(entry)),
      quote: shipment.quoteId ? (() => {
        const quote = this.getQuote(shipment.quoteId!);
        return quote ? {
          id: quote.id,
          provider: quote.provider,
          carrierCode: quote.carrierCode,
          carrierName: quote.carrierName,
          serviceCode: quote.serviceCode,
          serviceName: quote.serviceName,
          amount: quote.amount,
          currency: quote.currency,
          expiresAt: quote.expiresAt,
          createdAt: quote.createdAt,
        } : null;
      })() : null,
    };
  }

  /**
   * Public tracking projection for an order owner. Never returns recipient/origin snapshots,
   * raw provider payloads, internal IDs, quote costs or the shipment finance ledger.
   */
  getCustomerTrackingForOrder(orderId: string) {
    const rows = this.db.prepare(
      "SELECT id FROM shipping_shipments WHERE order_id = ? ORDER BY created_at, id"
    ).all(requiredText(orderId, "شناسه سفارش", 120)) as Array<{ id: string }>;
    return rows.map(({ id }) => {
      const details = this.getShipmentDetails(String(id));
      if (!details) return null;
      return {
        shipmentId: details.id,
        orderNumber: details.orderNumber,
        provider: details.provider,
        carrierName: details.carrierName,
        serviceName: details.serviceName,
        status: details.status,
        trackingCode: details.trackingCode,
        createdAt: details.createdAt,
        updatedAt: details.updatedAt,
        items: details.items.map((item) => ({
          title: String(item.snapshot?.title || "کالای سفارش"),
          quantity: Number(item.quantity),
        })),
        events: details.events.map((event) => ({
          source: event.source,
          status: event.canonicalStatus,
          occurredAt: event.occurredAt,
        })),
      };
    }).filter(Boolean);
  }

  listShipments(orderId?: string) {
    const rows = orderId
      ? this.db.prepare("SELECT * FROM shipping_shipments WHERE order_id = ? ORDER BY created_at, id").all(orderId)
      : this.db.prepare("SELECT * FROM shipping_shipments ORDER BY created_at DESC LIMIT 500").all();
    return (rows as any[]).map((row) => mapShipment(row));
  }
}
