import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CryptoVault } from "../cryptoVault";

export type CouponType = "PERCENTAGE" | "FIXED" | "FREE_SHIPPING";
export type CouponState = "RESERVED" | "REDEEMED" | "RELEASED";
export type WalletReservationState = "RESERVED" | "CAPTURED" | "RELEASED";

export interface CouponLine {
  productId: string;
  categoryId?: string;
  quantity: number;
  unitPrice: number;
}

export interface CouponQuote {
  valid: boolean;
  code: string;
  discountAmount: number;
  message: string;
  couponId?: string;
  discountType?: CouponType;
  eligibleSubtotal?: number;
}

export class CustomerCommerceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = "CUSTOMER_COMMERCE_ERROR"
  ) {
    super(message);
    this.name = "CustomerCommerceError";
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function normalizedCode(value: unknown): string {
  return String(value || "").trim().toUpperCase().replace(/\s+/g, "");
}

function parseJsonArray(value: unknown): string[] {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
  } catch {
    return [];
  }
}

function safeAmount(value: unknown, max = 1_000_000_000): number {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > max) {
    throw new CustomerCommerceError("مبلغ واردشده معتبر نیست.", 400, "INVALID_AMOUNT");
  }
  return amount;
}

export class CustomerCommerceService {
  constructor(private readonly db: DatabaseSync) {
    this.ensureSchema();
  }

  public ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS customer_wallet_transactions (
        id TEXT PRIMARY KEY,
        customer_blind_index TEXT NOT NULL,
        entry_type TEXT NOT NULL CHECK(entry_type IN ('CREDIT','DEBIT','RESERVE','CAPTURE','RELEASE')),
        amount INTEGER NOT NULL CHECK(amount > 0),
        available_delta INTEGER NOT NULL,
        reserved_delta INTEGER NOT NULL,
        reference_type TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        description TEXT NOT NULL,
        actor TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(customer_blind_index, idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS idx_customer_wallet_owner_date
        ON customer_wallet_transactions(customer_blind_index, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_customer_wallet_reference
        ON customer_wallet_transactions(reference_type, reference_id);
      CREATE TRIGGER IF NOT EXISTS trg_customer_wallet_no_update
      BEFORE UPDATE ON customer_wallet_transactions
      BEGIN
        SELECT RAISE(ABORT, 'customer wallet ledger is append-only');
      END;
      CREATE TRIGGER IF NOT EXISTS trg_customer_wallet_no_delete
      BEFORE DELETE ON customer_wallet_transactions
      BEGIN
        SELECT RAISE(ABORT, 'customer wallet ledger is append-only');
      END;

      CREATE TABLE IF NOT EXISTS customer_wallet_reservations (
        id TEXT PRIMARY KEY,
        customer_blind_index TEXT NOT NULL,
        order_id TEXT NOT NULL UNIQUE,
        amount INTEGER NOT NULL CHECK(amount > 0),
        state TEXT NOT NULL CHECK(state IN ('RESERVED','CAPTURED','RELEASED')),
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_customer_wallet_reservation_owner
        ON customer_wallet_reservations(customer_blind_index, state);

      CREATE TABLE IF NOT EXISTS customer_wishlist_items (
        customer_blind_index TEXT NOT NULL,
        product_id TEXT NOT NULL,
        variant_id TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        PRIMARY KEY(customer_blind_index, product_id, variant_id)
      );
      CREATE INDEX IF NOT EXISTS idx_customer_wishlist_owner_date
        ON customer_wishlist_items(customer_blind_index, created_at DESC);

      CREATE TABLE IF NOT EXISTS customer_coupons (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        discount_type TEXT NOT NULL CHECK(discount_type IN ('PERCENTAGE','FIXED','FREE_SHIPPING')),
        discount_value INTEGER NOT NULL DEFAULT 0,
        max_discount_amount INTEGER,
        minimum_subtotal INTEGER NOT NULL DEFAULT 0,
        starts_at TEXT,
        ends_at TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        total_usage_limit INTEGER,
        per_customer_limit INTEGER,
        first_order_only INTEGER NOT NULL DEFAULT 0,
        included_products_json TEXT NOT NULL DEFAULT '[]',
        excluded_products_json TEXT NOT NULL DEFAULT '[]',
        included_categories_json TEXT NOT NULL DEFAULT '[]',
        excluded_categories_json TEXT NOT NULL DEFAULT '[]',
        usage_count INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL,
        updated_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_customer_coupons_enabled_dates
        ON customer_coupons(enabled, starts_at, ends_at);

      CREATE TABLE IF NOT EXISTS customer_coupon_redemptions (
        id TEXT PRIMARY KEY,
        coupon_id TEXT NOT NULL,
        code TEXT NOT NULL,
        customer_blind_index TEXT NOT NULL,
        order_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        subtotal INTEGER NOT NULL,
        discount_amount INTEGER NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('RESERVED','REDEEMED','RELEASED')),
        expires_at TEXT,
        created_at TEXT NOT NULL,
        redeemed_at TEXT,
        FOREIGN KEY(coupon_id) REFERENCES customer_coupons(id)
      );
      CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_usage
        ON customer_coupon_redemptions(coupon_id, state, expires_at);
      CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_customer
        ON customer_coupon_redemptions(coupon_id, customer_blind_index, state);
      CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_order
        ON customer_coupon_redemptions(order_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_coupon_redemptions_order_unique
        ON customer_coupon_redemptions(order_id);
    `);

    // Additive compatibility guard for a database created by an earlier draft build.
    const couponColumns = this.db.prepare("PRAGMA table_info(customer_coupons)").all() as Array<{ name: string }>;
    if (!couponColumns.some((column) => column.name === "updated_by")) {
      this.db.exec("ALTER TABLE customer_coupons ADD COLUMN updated_by TEXT NOT NULL DEFAULT 'admin'");
    }
  }

  public phoneBlindIndex(phone: string): string {
    const clean = String(phone || "").trim();
    if (!/^09\d{9}$/.test(clean)) {
      throw new CustomerCommerceError("شماره موبایل معتبر الزامی است.", 400, "INVALID_PHONE");
    }
    return CryptoVault.blindIndex(clean);
  }

  public getWalletSummary(phone: string, limit = 50) {
    const owner = this.phoneBlindIndex(phone);
    const balance = this.db.prepare(`
      SELECT
        COALESCE(SUM(available_delta), 0) AS available,
        COALESCE(SUM(reserved_delta), 0) AS reserved
      FROM customer_wallet_transactions
      WHERE customer_blind_index = ?
    `).get(owner) as { available: number; reserved: number };
    const rows = this.db.prepare(`
      SELECT id, entry_type, amount, available_delta, reserved_delta, reference_type, reference_id, description, actor, created_at
      FROM customer_wallet_transactions
      WHERE customer_blind_index = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `).all(owner, Math.max(1, Math.min(100, Math.trunc(limit)))) as any[];
    return {
      currency: "TOMAN",
      availableBalance: Math.max(0, Number(balance?.available || 0)),
      reservedBalance: Math.max(0, Number(balance?.reserved || 0)),
      history: rows.map((r) => ({
        id: r.id,
        type: r.entry_type,
        amount: Number(r.amount),
        availableDelta: Number(r.available_delta || 0),
        reservedDelta: Number(r.reserved_delta || 0),
        referenceType: r.reference_type,
        referenceId: r.reference_id,
        description: r.description,
        actor: r.actor,
        createdAt: r.created_at,
      })),
      fundingEnabled: false,
      fundingNotice: "شارژ نقدی کیف پول در این نسخه فعال نیست؛ اعتبار فقط از مسیرهای مجاز و ثبت‌شده ایجاد می‌شود.",
    };
  }

  public adjustWallet(input: {
    phone: string;
    direction: "CREDIT" | "DEBIT";
    amount: number;
    reason: string;
    actor: string;
    idempotencyKey: string;
    referenceId?: string;
  }) {
    const owner = this.phoneBlindIndex(input.phone);
    if (input.direction !== "CREDIT" && input.direction !== "DEBIT") {
      throw new CustomerCommerceError("نوع اصلاح کیف پول معتبر نیست.", 400, "INVALID_WALLET_DIRECTION");
    }
    const amount = safeAmount(input.amount);
    const reason = String(input.reason || "").trim().slice(0, 300);
    const actor = String(input.actor || "").trim().slice(0, 100);
    const idem = String(input.idempotencyKey || "").trim();
    if (amount <= 0 || reason.length < 4 || !actor || !/^[A-Za-z0-9:_-]{8,128}$/.test(idem)) {
      throw new CustomerCommerceError("مبلغ، دلیل، شناسه اپراتور یا کلید یکتای عملیات معتبر نیست.", 400, "INVALID_WALLET_ADJUSTMENT");
    }
    const now = nowIso();
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const prior = this.db.prepare(`
        SELECT * FROM customer_wallet_transactions
        WHERE customer_blind_index = ? AND idempotency_key = ? LIMIT 1
      `).get(owner, idem) as any;
      if (prior) {
        if (prior.entry_type !== input.direction || Number(prior.amount) !== amount) {
          throw new CustomerCommerceError("کلید تکراری کیف پول با عملیات متفاوت استفاده شده است.", 409, "WALLET_IDEMPOTENCY_CONFLICT");
        }
        this.db.exec("COMMIT;");
        return { alreadyProcessed: true, transactionId: prior.id, wallet: this.getWalletSummary(input.phone) };
      }
      const current = this.db.prepare(`
        SELECT COALESCE(SUM(available_delta),0) AS available
        FROM customer_wallet_transactions WHERE customer_blind_index = ?
      `).get(owner) as { available: number };
      if (input.direction === "DEBIT" && Number(current.available || 0) < amount) {
        throw new CustomerCommerceError("موجودی قابل استفاده کیف پول کافی نیست.", 409, "INSUFFICIENT_WALLET_BALANCE");
      }
      const id = `wtx_${crypto.randomUUID()}`;
      this.db.prepare(`
        INSERT INTO customer_wallet_transactions
        (id, customer_blind_index, entry_type, amount, available_delta, reserved_delta,
         reference_type, reference_id, idempotency_key, description, actor, created_at)
        VALUES (?, ?, ?, ?, ?, 0, 'ADMIN_ADJUSTMENT', ?, ?, ?, ?, ?)
      `).run(
        id, owner, input.direction, amount,
        input.direction === "CREDIT" ? amount : -amount,
        String(input.referenceId || "").slice(0, 120), idem, reason, actor, now
      );
      this.db.exec("COMMIT;");
      return { alreadyProcessed: false, transactionId: id, wallet: this.getWalletSummary(input.phone) };
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  public reserveWallet(input: {
    phone: string;
    orderId: string;
    amount: number;
    idempotencyKey: string;
  }) {
    const owner = this.phoneBlindIndex(input.phone);
    const amount = safeAmount(input.amount);
    const orderId = String(input.orderId || "").trim();
    const idem = String(input.idempotencyKey || "").trim();
    if (amount <= 0) return { reserved: false, amount: 0, orderId };
    if (!orderId || !/^[A-Za-z0-9:_-]{8,128}$/.test(idem)) {
      throw new CustomerCommerceError("شناسه سفارش یا کلید رزرو کیف پول نامعتبر است.", 400, "INVALID_WALLET_RESERVATION");
    }
    const now = nowIso();
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const prior = this.db.prepare(`
        SELECT * FROM customer_wallet_reservations WHERE idempotency_key = ? LIMIT 1
      `).get(idem) as any;
      if (prior) {
        if (prior.customer_blind_index !== owner || Number(prior.amount) !== amount) {
          throw new CustomerCommerceError("کلید یکتای رزرو کیف پول با اطلاعات جدید تطابق ندارد.", 409, "WALLET_IDEMPOTENCY_CONFLICT");
        }
        this.db.exec("COMMIT;");
        return { reserved: prior.state === "RESERVED", alreadyProcessed: true, amount: Number(prior.amount), orderId: prior.order_id, state: prior.state };
      }
      const orderPrior = this.db.prepare("SELECT * FROM customer_wallet_reservations WHERE order_id = ? LIMIT 1").get(orderId) as any;
      if (orderPrior) {
        if (orderPrior.customer_blind_index !== owner || Number(orderPrior.amount) !== amount) {
          throw new CustomerCommerceError("برای این سفارش قبلاً رزرو کیف پول متفاوتی ثبت شده است.", 409, "WALLET_RESERVATION_CONFLICT");
        }
        this.db.exec("COMMIT;");
        return { reserved: orderPrior.state === "RESERVED", alreadyProcessed: true, amount: Number(orderPrior.amount), orderId, state: orderPrior.state };
      }
      const balance = this.db.prepare(`
        SELECT COALESCE(SUM(available_delta),0) AS available
        FROM customer_wallet_transactions WHERE customer_blind_index = ?
      `).get(owner) as { available: number };
      if (Number(balance.available || 0) < amount) {
        throw new CustomerCommerceError("موجودی قابل استفاده کیف پول کافی نیست.", 409, "INSUFFICIENT_WALLET_BALANCE");
      }
      const reservationId = `wres_${crypto.randomUUID()}`;
      this.db.prepare(`
        INSERT INTO customer_wallet_reservations
        (id, customer_blind_index, order_id, amount, state, idempotency_key, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'RESERVED', ?, ?, ?)
      `).run(reservationId, owner, orderId, amount, idem, now, now);
      this.db.prepare(`
        INSERT INTO customer_wallet_transactions
        (id, customer_blind_index, entry_type, amount, available_delta, reserved_delta,
         reference_type, reference_id, idempotency_key, description, actor, created_at)
        VALUES (?, ?, 'RESERVE', ?, ?, ?, 'ORDER', ?, ?, ?, 'customer', ?)
      `).run(
        `wtx_${crypto.randomUUID()}`, owner, amount, -amount, amount, orderId,
        `wallet:reserve:${orderId}`, "رزرو اعتبار برای سفارش", now
      );
      this.db.exec("COMMIT;");
      return { reserved: true, alreadyProcessed: false, amount, orderId, state: "RESERVED" as const };
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  public static getReservedWalletAmount(db: DatabaseSync, orderId: string): number {
    try {
      const row = db.prepare(`
        SELECT amount FROM customer_wallet_reservations
        WHERE order_id = ? AND state = 'RESERVED' LIMIT 1
      `).get(orderId) as { amount: number } | undefined;
      return Math.max(0, Number(row?.amount || 0));
    } catch {
      return 0;
    }
  }

  /** Must be called inside the surrounding payment/order SQLite transaction. */
  public static settleWalletReservationInTransaction(
    db: DatabaseSync,
    orderId: string,
    action: "CAPTURE" | "RELEASE"
  ): number {
    let row: any;
    try {
      row = db.prepare(`
        SELECT * FROM customer_wallet_reservations WHERE order_id = ? LIMIT 1
      `).get(orderId);
    } catch {
      return 0;
    }
    if (!row || row.state !== "RESERVED") return 0;
    const now = nowIso();
    const type = action;
    const idem = `wallet:${action.toLowerCase()}:${orderId}`;
    db.prepare(`
      INSERT INTO customer_wallet_transactions
      (id, customer_blind_index, entry_type, amount, available_delta, reserved_delta,
       reference_type, reference_id, idempotency_key, description, actor, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'ORDER', ?, ?, ?, 'system', ?)
    `).run(
      `wtx_${crypto.randomUUID()}`, row.customer_blind_index, type, row.amount,
      action === 'RELEASE' ? Number(row.amount) : 0,
      -Number(row.amount),
      orderId, idem,
      action === 'CAPTURE' ? 'مصرف اعتبار کیف پول برای سفارش' : 'آزادسازی رزرو اعتبار سفارش',
      now
    );
    db.prepare("UPDATE customer_wallet_reservations SET state = ?, updated_at = ? WHERE id = ? AND state = 'RESERVED'")
      .run(action === "CAPTURE" ? "CAPTURED" : "RELEASED", now, row.id);
    return Number(row.amount);
  }

  /** Must be called inside the surrounding order/payment SQLite transaction. */
  public static settleCouponReservationInTransaction(db: DatabaseSync, orderId: string, action: "REDEEMED" | "RELEASED"): boolean {
    let row: any;
    try {
      row = db.prepare("SELECT * FROM customer_coupon_redemptions WHERE order_id = ? LIMIT 1").get(orderId);
    } catch {
      return false;
    }
    if (!row || row.state !== "RESERVED") return false;
    const now = nowIso();
    const update = db.prepare(`
      UPDATE customer_coupon_redemptions
      SET state = ?, redeemed_at = ?, expires_at = NULL
      WHERE id = ? AND state = 'RESERVED'
    `).run(action, action === "REDEEMED" ? now : null, row.id);
    if (Number(update.changes) > 0 && action === "REDEEMED") {
      db.prepare("UPDATE customer_coupons SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?").run(now, row.coupon_id);
    }
    return Number(update.changes) > 0;
  }

  public getWishlist(phone: string) {
    const owner = this.phoneBlindIndex(phone);
    return this.db.prepare(`
      SELECT product_id AS productId, variant_id AS variantId, created_at AS createdAt
      FROM customer_wishlist_items
      WHERE customer_blind_index = ?
      ORDER BY created_at DESC
    `).all(owner) as Array<{ productId: string; variantId: string; createdAt: string }>;
  }

  public addWishlistItem(phone: string, productId: string, variantId = "") {
    const owner = this.phoneBlindIndex(phone);
    const id = String(productId || "").trim().slice(0, 120);
    const variant = String(variantId || "").trim().slice(0, 120);
    if (!id) throw new CustomerCommerceError("شناسه کالا معتبر نیست.", 400, "INVALID_PRODUCT");
    const product = this.db.prepare("SELECT id, data FROM products WHERE id = ? LIMIT 1").get(id) as any;
    if (!product) throw new CustomerCommerceError("کالای موردنظر در کاتالوگ پیدا نشد.", 404, "PRODUCT_NOT_FOUND");
    try {
      const data = JSON.parse(product.data || "{}");
      if (data.status === "UNPUBLISHED" || data.status === "KILL_LIST") {
        throw new CustomerCommerceError("این کالا در حال حاضر قابل ذخیره نیست.", 409, "PRODUCT_UNAVAILABLE");
      }
    } catch (error) {
      if (error instanceof CustomerCommerceError) throw error;
      throw new CustomerCommerceError("اطلاعات کالا قابل بررسی نیست.", 409, "PRODUCT_DATA_INVALID");
    }
    const count = this.db.prepare("SELECT COUNT(*) AS count FROM customer_wishlist_items WHERE customer_blind_index = ?").get(owner) as { count: number };
    if (Number(count.count || 0) >= 500) throw new CustomerCommerceError("فهرست علاقه‌مندی شما به سقف ۵۰۰ کالا رسیده است.", 409, "WISHLIST_LIMIT");
    this.db.prepare(`
      INSERT OR IGNORE INTO customer_wishlist_items(customer_blind_index, product_id, variant_id, created_at)
      VALUES (?, ?, ?, ?)
    `).run(owner, id, variant, nowIso());
    return this.getWishlist(phone);
  }

  public removeWishlistItem(phone: string, productId: string, variantId = "") {
    const owner = this.phoneBlindIndex(phone);
    this.db.prepare(`
      DELETE FROM customer_wishlist_items
      WHERE customer_blind_index = ? AND product_id = ? AND variant_id = ?
    `).run(owner, String(productId || "").trim(), String(variantId || "").trim());
    return this.getWishlist(phone);
  }

  private calculateCoupon(row: any, input: {
    subtotal: number;
    shippingAmount: number;
    items: CouponLine[];
    customerBlindIndex: string;
    excludeOrderId?: string;
  }): CouponQuote {
    const code = String(row.code || "");
    const currentTime = nowIso();
    if (!row.enabled) return { valid: false, code, discountAmount: 0, message: "این کد تخفیف فعال نیست." };
    if (row.starts_at && currentTime < row.starts_at) return { valid: false, code, discountAmount: 0, message: "زمان استفاده از این کد هنوز شروع نشده است." };
    if (row.ends_at && currentTime > row.ends_at) return { valid: false, code, discountAmount: 0, message: "مهلت استفاده از این کد به پایان رسیده است." };
    if (input.subtotal < Number(row.minimum_subtotal || 0)) return { valid: false, code, discountAmount: 0, message: "مبلغ سبد خرید به حداقل لازم برای این کد نرسیده است." };

    const includedProducts = parseJsonArray(row.included_products_json);
    const excludedProducts = parseJsonArray(row.excluded_products_json);
    const includedCategories = parseJsonArray(row.included_categories_json);
    const excludedCategories = parseJsonArray(row.excluded_categories_json);
    const eligibleItems = input.items.filter((item) => {
      if (excludedProducts.includes(item.productId)) return false;
      if (item.categoryId && excludedCategories.includes(item.categoryId)) return false;
      const hasInclusions = includedProducts.length > 0 || includedCategories.length > 0;
      if (!hasInclusions) return true;
      return includedProducts.includes(item.productId) || Boolean(item.categoryId && includedCategories.includes(item.categoryId));
    });
    const eligibleSubtotal = eligibleItems.reduce((sum, item) => sum + safeAmount(item.unitPrice) * Math.max(1, Math.min(100, Math.trunc(item.quantity))), 0);
    if (eligibleSubtotal <= 0) return { valid: false, code, discountAmount: 0, message: "این کد شامل کالاهای سبد خرید شما نمی‌شود." };

    if (Number(row.first_order_only) === 1) {
      const previous = input.excludeOrderId
        ? this.db.prepare("SELECT COUNT(*) AS count FROM orders WHERE phone_blind_index = ? AND id <> ?").get(input.customerBlindIndex, input.excludeOrderId) as { count: number }
        : this.db.prepare("SELECT COUNT(*) AS count FROM orders WHERE phone_blind_index = ?").get(input.customerBlindIndex) as { count: number };
      if (Number(previous.count || 0) > 0) return { valid: false, code, discountAmount: 0, message: "این کد فقط برای اولین سفارش قابل استفاده است." };
    }

    let discount = 0;
    const type = row.discount_type as CouponType;
    if (type === "PERCENTAGE") {
      if (Number(row.discount_value) < 1 || Number(row.discount_value) > 100) return { valid: false, code, discountAmount: 0, message: "تنظیم درصد تخفیف معتبر نیست." };
      discount = Math.floor(eligibleSubtotal * Number(row.discount_value) / 100);
    } else if (type === "FIXED") {
      discount = Math.min(eligibleSubtotal, Number(row.discount_value || 0));
    } else if (type === "FREE_SHIPPING") {
      discount = Math.min(safeAmount(input.shippingAmount), Number(input.shippingAmount || 0));
    }
    if (row.max_discount_amount !== null && row.max_discount_amount !== undefined) {
      discount = Math.min(discount, Number(row.max_discount_amount));
    }
    discount = Math.max(0, Math.min(discount, input.subtotal + input.shippingAmount));
    if (discount <= 0) return { valid: false, code, discountAmount: 0, message: "مبلغ تخفیف این کد برای این سبد صفر است." };
    return {
      valid: true,
      code,
      couponId: row.id,
      discountType: type,
      eligibleSubtotal,
      discountAmount: Math.round(discount),
      message: `کد تخفیف اعمال شد؛ ${Math.round(discount).toLocaleString("fa-IR")} تومان تخفیف.`,
    };
  }

  public quoteCoupon(input: {
    code: string;
    phone: string;
    subtotal: number;
    shippingAmount: number;
    items: CouponLine[];
    excludeOrderId?: string;
  }): CouponQuote {
    const code = normalizedCode(input.code);
    if (!/^[A-Z0-9_-]{4,32}$/.test(code)) return { valid: false, code, discountAmount: 0, message: "فرمت کد تخفیف معتبر نیست." };
    const owner = this.phoneBlindIndex(input.phone);
    const row = this.db.prepare("SELECT * FROM customer_coupons WHERE code = ? LIMIT 1").get(code) as any;
    if (!row) return { valid: false, code, discountAmount: 0, message: "کد تخفیف پیدا نشد یا معتبر نیست." };

    const quote = this.calculateCoupon(row, {
      subtotal: safeAmount(input.subtotal),
      shippingAmount: safeAmount(input.shippingAmount),
      items: input.items,
      customerBlindIndex: owner,
      excludeOrderId: input.excludeOrderId,
    });
    if (!quote.valid) return quote;

    if (row.total_usage_limit !== null && row.total_usage_limit !== undefined) {
      const used = this.db.prepare(`
        SELECT COUNT(*) AS count FROM customer_coupon_redemptions
        WHERE coupon_id = ? AND (state = 'REDEEMED' OR (state = 'RESERVED' AND expires_at > ?))
      `).get(row.id, nowIso()) as { count: number };
      if (Number(used.count || 0) >= Number(row.total_usage_limit)) return { valid: false, code, discountAmount: 0, message: "ظرفیت استفاده از این کد تکمیل شده است." };
    }
    if (row.per_customer_limit !== null && row.per_customer_limit !== undefined) {
      const used = this.db.prepare(`
        SELECT COUNT(*) AS count FROM customer_coupon_redemptions
        WHERE coupon_id = ? AND customer_blind_index = ?
          AND (state = 'REDEEMED' OR (state = 'RESERVED' AND expires_at > ?))
      `).get(row.id, owner, nowIso()) as { count: number };
      if (Number(used.count || 0) >= Number(row.per_customer_limit)) return { valid: false, code, discountAmount: 0, message: "سقف استفاده شما از این کد تکمیل شده است." };
    }
    return quote;
  }

  public reserveCoupon(input: {
    code: string;
    phone: string;
    orderId: string;
    idempotencyKey: string;
    subtotal: number;
    shippingAmount: number;
    items: CouponLine[];
  }) {
    const code = normalizedCode(input.code);
    const owner = this.phoneBlindIndex(input.phone);
    const orderId = String(input.orderId || "").trim();
    const idem = String(input.idempotencyKey || "").trim();
    if (!orderId || !/^[A-Za-z0-9:_-]{8,128}$/.test(idem)) {
      throw new CustomerCommerceError("شناسه سفارش یا کلید یکتای رزرو تخفیف معتبر نیست.", 400, "INVALID_COUPON_RESERVATION");
    }
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const prior = this.db.prepare("SELECT * FROM customer_coupon_redemptions WHERE idempotency_key = ? LIMIT 1").get(idem) as any;
      if (prior) {
        if (prior.code !== code || prior.customer_blind_index !== owner) {
          throw new CustomerCommerceError("کلید یکتای کد تخفیف با اطلاعات جدید تطابق ندارد.", 409, "COUPON_IDEMPOTENCY_CONFLICT");
        }
        this.db.exec("COMMIT;");
        return { ...this.mapRedemption(prior), alreadyProcessed: true };
      }
      const quote = this.quoteCoupon({ ...input, excludeOrderId: orderId });
      if (!quote.valid || !quote.couponId) {
        throw new CustomerCommerceError(quote.message, 409, "COUPON_NOT_APPLICABLE");
      }
      const now = nowIso();
      const id = `cpn_red_${crypto.randomUUID()}`;
      this.db.prepare(`
        INSERT INTO customer_coupon_redemptions
        (id, coupon_id, code, customer_blind_index, order_id, idempotency_key, subtotal,
         discount_amount, state, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RESERVED', ?, ?)
      `).run(
        id, quote.couponId, code, owner, orderId, idem,
        safeAmount(input.subtotal), quote.discountAmount,
        new Date(Date.now() + 45 * 60 * 1000).toISOString(), now
      );
      this.db.exec("COMMIT;");
      return { id, code, orderId, discountAmount: quote.discountAmount, state: "RESERVED" as const, alreadyProcessed: false };
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  private mapRedemption(row: any) {
    return {
      id: row.id,
      code: row.code,
      orderId: row.order_id,
      discountAmount: Number(row.discount_amount),
      state: row.state,
    };
  }

  public settleCouponReservation(orderId: string, action: "REDEEMED" | "RELEASED") {
    const row = this.db.prepare("SELECT * FROM customer_coupon_redemptions WHERE order_id = ? LIMIT 1").get(orderId) as any;
    if (!row || row.state !== "RESERVED") return false;
    const now = nowIso();
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const update = this.db.prepare(`
        UPDATE customer_coupon_redemptions
        SET state = ?, redeemed_at = ?, expires_at = NULL
        WHERE id = ? AND state = 'RESERVED'
      `).run(action, action === "REDEEMED" ? now : null, row.id);
      if (Number(update.changes) > 0 && action === "REDEEMED") {
        this.db.prepare("UPDATE customer_coupons SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?").run(now, row.coupon_id);
      }
      this.db.exec("COMMIT;");
      return Number(update.changes) > 0;
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  public createCoupon(input: {
    code: string;
    title: string;
    description?: string;
    discountType: CouponType;
    discountValue?: number;
    maxDiscountAmount?: number | null;
    minimumSubtotal?: number;
    startsAt?: string | null;
    endsAt?: string | null;
    enabled?: boolean;
    totalUsageLimit?: number | null;
    perCustomerLimit?: number | null;
    firstOrderOnly?: boolean;
    includedProducts?: string[];
    excludedProducts?: string[];
    includedCategories?: string[];
    excludedCategories?: string[];
    actor: string;
  }) {
    const code = normalizedCode(input.code);
    const title = String(input.title || "").trim().slice(0, 120);
    const description = String(input.description || "").trim().slice(0, 500);
    if (!/^[A-Z0-9_-]{4,32}$/.test(code) || title.length < 2) {
      throw new CustomerCommerceError("کد یا عنوان تخفیف معتبر نیست.", 400, "INVALID_COUPON");
    }
    const type = input.discountType;
    if (!["PERCENTAGE", "FIXED", "FREE_SHIPPING"].includes(type)) throw new CustomerCommerceError("نوع تخفیف معتبر نیست.", 400, "INVALID_COUPON_TYPE");
    const value = safeAmount(input.discountValue ?? (type === "FREE_SHIPPING" ? 0 : 1));
    if (type === "PERCENTAGE" && (value < 1 || value > 100)) throw new CustomerCommerceError("درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.", 400, "INVALID_COUPON_VALUE");
    if (type === "FIXED" && value <= 0) throw new CustomerCommerceError("مبلغ تخفیف باید بزرگ‌تر از صفر باشد.", 400, "INVALID_COUPON_VALUE");
    const startsAt = input.startsAt ? new Date(input.startsAt).toISOString() : null;
    const endsAt = input.endsAt ? new Date(input.endsAt).toISOString() : null;
    if (startsAt && endsAt && endsAt <= startsAt) throw new CustomerCommerceError("پایان کمپین باید بعد از شروع آن باشد.", 400, "INVALID_COUPON_DATES");
    const positiveLimit = (v: unknown) => v === null || v === undefined || v === "" ? null : Math.max(1, Math.trunc(safeAmount(v, 1_000_000)));
    const id = `cpn_${crypto.randomUUID()}`;
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO customer_coupons (
        id, code, title, description, discount_type, discount_value, max_discount_amount,
        minimum_subtotal, starts_at, ends_at, enabled, total_usage_limit, per_customer_limit,
        first_order_only, included_products_json, excluded_products_json,
        included_categories_json, excluded_categories_json, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, code, title, description, type, value,
      input.maxDiscountAmount == null ? null : safeAmount(input.maxDiscountAmount),
      safeAmount(input.minimumSubtotal ?? 0), startsAt, endsAt, input.enabled === false ? 0 : 1,
      positiveLimit(input.totalUsageLimit), positiveLimit(input.perCustomerLimit),
      input.firstOrderOnly ? 1 : 0,
      JSON.stringify((input.includedProducts || []).slice(0, 500)),
      JSON.stringify((input.excludedProducts || []).slice(0, 500)),
      JSON.stringify((input.includedCategories || []).slice(0, 100)),
      JSON.stringify((input.excludedCategories || []).slice(0, 100)),
      String(input.actor || "admin").slice(0, 100), String(input.actor || "admin").slice(0, 100), now, now
    );
    return this.getCouponById(id);
  }

  public updateCoupon(
    id: string,
    input: {
      code?: string;
      title?: string;
      description?: string;
      discountType?: CouponType;
      discountValue?: number;
      maxDiscountAmount?: number | null;
      minimumSubtotal?: number;
      startsAt?: string | null;
      endsAt?: string | null;
      enabled?: boolean;
      totalUsageLimit?: number | null;
      perCustomerLimit?: number | null;
      firstOrderOnly?: boolean;
      includedProducts?: string[];
      excludedProducts?: string[];
      includedCategories?: string[];
      excludedCategories?: string[];
      actor: string;
    }
  ) {
    const current = this.db.prepare("SELECT * FROM customer_coupons WHERE id = ? LIMIT 1").get(id) as any;
    if (!current) throw new CustomerCommerceError("کد تخفیف پیدا نشد.", 404, "COUPON_NOT_FOUND");

    const code = input.code === undefined ? String(current.code) : normalizedCode(input.code);
    const title = input.title === undefined ? String(current.title) : String(input.title || "").trim().slice(0, 120);
    const description = input.description === undefined ? String(current.description || "") : String(input.description || "").trim().slice(0, 500);
    const type = input.discountType === undefined ? current.discount_type as CouponType : input.discountType;
    const value = input.discountValue === undefined ? Number(current.discount_value) : safeAmount(input.discountValue);
    if (!/^[A-Z0-9_-]{4,32}$/.test(code) || title.length < 2) {
      throw new CustomerCommerceError("کد یا عنوان تخفیف معتبر نیست.", 400, "INVALID_COUPON");
    }
    if (!["PERCENTAGE", "FIXED", "FREE_SHIPPING"].includes(type)) {
      throw new CustomerCommerceError("نوع تخفیف معتبر نیست.", 400, "INVALID_COUPON_TYPE");
    }
    if (type === "PERCENTAGE" && (value < 1 || value > 100)) {
      throw new CustomerCommerceError("درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.", 400, "INVALID_COUPON_VALUE");
    }
    if (type === "FIXED" && value <= 0) {
      throw new CustomerCommerceError("مبلغ تخفیف باید بزرگ‌تر از صفر باشد.", 400, "INVALID_COUPON_VALUE");
    }

    const asDate = (value: string | null | undefined, previous: string | null): string | null => {
      if (value === undefined) return previous;
      if (value === null || value === "") return null;
      const parsed = new Date(value);
      if (!Number.isFinite(parsed.getTime())) {
        throw new CustomerCommerceError("تاریخ کمپین معتبر نیست.", 400, "INVALID_COUPON_DATE");
      }
      return parsed.toISOString();
    };
    const startsAt = asDate(input.startsAt, current.starts_at);
    const endsAt = asDate(input.endsAt, current.ends_at);
    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new CustomerCommerceError("پایان کمپین باید بعد از شروع آن باشد.", 400, "INVALID_COUPON_DATES");
    }

    const positiveLimit = (value: unknown, previous: number | null) => {
      if (value === undefined) return previous;
      if (value === null || value === "") return null;
      const n = safeAmount(value, 1_000_000);
      if (n < 1) throw new CustomerCommerceError("محدودیت استفاده باید حداقل یک باشد.", 400, "INVALID_COUPON_LIMIT");
      return n;
    };
    const maxDiscount = input.maxDiscountAmount === undefined
      ? current.max_discount_amount
      : input.maxDiscountAmount === null ? null : safeAmount(input.maxDiscountAmount);
    const minimumSubtotal = input.minimumSubtotal === undefined
      ? Number(current.minimum_subtotal)
      : safeAmount(input.minimumSubtotal);
    const totalUsageLimit = positiveLimit(input.totalUsageLimit, current.total_usage_limit == null ? null : Number(current.total_usage_limit));
    const perCustomerLimit = positiveLimit(input.perCustomerLimit, current.per_customer_limit == null ? null : Number(current.per_customer_limit));
    const jsonValue = (value: string[] | undefined, previous: string, max: number) =>
      value === undefined ? previous : JSON.stringify(value.map((item) => String(item).trim()).filter(Boolean).slice(0, max));

    try {
      this.db.prepare(`
        UPDATE customer_coupons SET
          code = ?, title = ?, description = ?, discount_type = ?, discount_value = ?,
          max_discount_amount = ?, minimum_subtotal = ?, starts_at = ?, ends_at = ?,
          enabled = ?, total_usage_limit = ?, per_customer_limit = ?, first_order_only = ?,
          included_products_json = ?, excluded_products_json = ?,
          included_categories_json = ?, excluded_categories_json = ?,
          updated_by = ?, updated_at = ?
        WHERE id = ?
      `).run(
        code, title, description, type, value, maxDiscount, minimumSubtotal, startsAt, endsAt,
        input.enabled === undefined ? Number(current.enabled) : input.enabled ? 1 : 0,
        totalUsageLimit, perCustomerLimit,
        input.firstOrderOnly === undefined ? Number(current.first_order_only) : input.firstOrderOnly ? 1 : 0,
        jsonValue(input.includedProducts, current.included_products_json, 500),
        jsonValue(input.excludedProducts, current.excluded_products_json, 500),
        jsonValue(input.includedCategories, current.included_categories_json, 100),
        jsonValue(input.excludedCategories, current.excluded_categories_json, 100),
        String(input.actor || "admin").slice(0, 100), nowIso(), id
      );
    } catch (error: any) {
      if (String(error?.code || "").includes("CONSTRAINT")) {
        throw new CustomerCommerceError("این کد تخفیف قبلاً ثبت شده است.", 409, "COUPON_CODE_CONFLICT");
      }
      throw error;
    }
    return this.getCouponById(id);
  }

  public getCouponById(id: string) {
    const row = this.db.prepare("SELECT * FROM customer_coupons WHERE id = ? LIMIT 1").get(id) as any;
    return row ? this.mapCoupon(row) : null;
  }

  public listCoupons() {
    return (this.db.prepare("SELECT * FROM customer_coupons ORDER BY created_at DESC LIMIT 500").all() as any[]).map((r) => this.mapCoupon(r));
  }

  private mapCoupon(row: any) {
    return {
      id: row.id,
      code: row.code,
      title: row.title,
      description: row.description,
      discountType: row.discount_type,
      discountValue: Number(row.discount_value),
      maxDiscountAmount: row.max_discount_amount == null ? null : Number(row.max_discount_amount),
      minimumSubtotal: Number(row.minimum_subtotal),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      enabled: Number(row.enabled) === 1,
      totalUsageLimit: row.total_usage_limit == null ? null : Number(row.total_usage_limit),
      perCustomerLimit: row.per_customer_limit == null ? null : Number(row.per_customer_limit),
      firstOrderOnly: Number(row.first_order_only) === 1,
      includedProducts: parseJsonArray(row.included_products_json),
      excludedProducts: parseJsonArray(row.excluded_products_json),
      includedCategories: parseJsonArray(row.included_categories_json),
      excludedCategories: parseJsonArray(row.excluded_categories_json),
      usageCount: Number(row.usage_count || 0),
      createdBy: row.created_by,
      updatedBy: row.updated_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public setCouponEnabled(id: string, enabled: boolean, actor: string) {
    const row = this.db.prepare("SELECT id FROM customer_coupons WHERE id = ?").get(id);
    if (!row) throw new CustomerCommerceError("کد تخفیف پیدا نشد.", 404, "COUPON_NOT_FOUND");
    this.db.prepare("UPDATE customer_coupons SET enabled = ?, updated_by = ?, updated_at = ? WHERE id = ?")
      .run(enabled ? 1 : 0, String(actor || "admin").slice(0, 100), nowIso(), id);
    return this.getCouponById(id);
  }
}

/** Utility used by the payment state machine while it already owns BEGIN IMMEDIATE. */
export function settleWalletReservationInTransaction(db: DatabaseSync, orderId: string, action: "CAPTURE" | "RELEASE"): number {
  return CustomerCommerceService.settleWalletReservationInTransaction(db, orderId, action);
}

/** Must be called inside the payment/order transaction to atomically redeem or release a coupon. */
export function settleCouponReservationInTransaction(db: DatabaseSync, orderId: string, action: "REDEEMED" | "RELEASED"): boolean {
  return CustomerCommerceService.settleCouponReservationInTransaction(db, orderId, action);
}

/** Returns the amount reserved from a customer's wallet for an order, if any. */
export function getReservedWalletAmount(db: DatabaseSync, orderId: string): number {
  return CustomerCommerceService.getReservedWalletAmount(db, orderId);
}
