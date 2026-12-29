import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  CustomerCommerceError,
  CustomerCommerceService,
  getReservedWalletAmount,
  settleWalletReservationInTransaction,
} from "./server/services/customerCommerceService";
import { PaymentStateMachine } from "./server/core/paymentService";
import { CryptoVault } from "./server/cryptoVault";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE products (id TEXT PRIMARY KEY, data TEXT NOT NULL, stock INTEGER DEFAULT 0);
  CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    orderNumber TEXT UNIQUE,
    phone_blind_index TEXT,
    totalAmount INTEGER,
    status TEXT,
    stock_released INTEGER NOT NULL DEFAULT 0,
    financial_settled INTEGER NOT NULL DEFAULT 0,
    created_at_iso TEXT,
    data TEXT
  );
  CREATE TABLE payment_transactions (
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
  CREATE TABLE outbox_events (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    next_retry_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  INSERT INTO products(id, data) VALUES
    ('p-1', '{"id":"p-1","status":"ACTIVE"}'),
    ('p-2', '{"id":"p-2","status":"UNPUBLISHED"}');
`);

const service = new CustomerCommerceService(db);
const phone = "09123456789";

// Wallet credits are append-only and idempotent.
const credit = service.adjustWallet({
  phone,
  direction: "CREDIT",
  amount: 100_000,
  reason: "اعتبار جبرانی تست",
  actor: "test-admin",
  idempotencyKey: "wallet-credit-test-001",
});
assert.equal(credit.wallet.availableBalance, 100_000);
const repeatedCredit = service.adjustWallet({
  phone,
  direction: "CREDIT",
  amount: 100_000,
  reason: "اعتبار جبرانی تست",
  actor: "test-admin",
  idempotencyKey: "wallet-credit-test-001",
});
assert.equal(repeatedCredit.alreadyProcessed, true);
assert.equal(repeatedCredit.wallet.availableBalance, 100_000);

// Reserve/capture and reserve/release keep available and reserved balances consistent.
const reservation = service.reserveWallet({
  phone,
  orderId: "order-wallet-test-001",
  amount: 30_000,
  idempotencyKey: "wallet-reserve-test-001",
});
assert.equal(reservation.reserved, true);
assert.equal(getReservedWalletAmount(db, "order-wallet-test-001"), 30_000);
let wallet = service.getWalletSummary(phone);
assert.equal(wallet.availableBalance, 70_000);
assert.equal(wallet.reservedBalance, 30_000);
db.exec("BEGIN IMMEDIATE;");
settleWalletReservationInTransaction(db, "order-wallet-test-001", "CAPTURE");
db.exec("COMMIT;");
wallet = service.getWalletSummary(phone);
assert.equal(wallet.availableBalance, 70_000);
assert.equal(wallet.reservedBalance, 0);
assert.equal(getReservedWalletAmount(db, "order-wallet-test-001"), 0);

service.reserveWallet({
  phone,
  orderId: "order-wallet-test-002",
  amount: 20_000,
  idempotencyKey: "wallet-reserve-test-002",
});
db.exec("BEGIN IMMEDIATE;");
settleWalletReservationInTransaction(db, "order-wallet-test-002", "RELEASE");
db.exec("COMMIT;");
wallet = service.getWalletSummary(phone);
assert.equal(wallet.availableBalance, 70_000);
assert.equal(wallet.reservedBalance, 0);
assert.throws(
  () => db.prepare("UPDATE customer_wallet_transactions SET amount = amount + 1 WHERE idempotency_key = ?").run("wallet:reserve:order-wallet-test-001"),
  /append-only/
);
assert.throws(
  () => db.prepare("DELETE FROM customer_wallet_transactions WHERE idempotency_key = ?").run("wallet:reserve:order-wallet-test-001"),
  /append-only/
);
assert.throws(
  () => service.adjustWallet({
    phone,
    direction: "INVALID" as any,
    amount: 1,
    reason: "نوع نامعتبر",
    actor: "test-admin",
    idempotencyKey: "wallet-invalid-direction-001",
  }),
  (error: unknown) => error instanceof CustomerCommerceError && error.code === "INVALID_WALLET_DIRECTION"
);
assert.throws(
  () => service.adjustWallet({
    phone,
    direction: "DEBIT",
    amount: 80_000,
    reason: "برداشت بیش از موجودی",
    actor: "test-admin",
    idempotencyKey: "wallet-debit-test-001",
  }),
  (error: unknown) => error instanceof CustomerCommerceError && error.code === "INSUFFICIENT_WALLET_BALANCE"
);

// Wishlist is account-scoped, deduplicated and rejects hidden products.
assert.equal(service.addWishlistItem(phone, "p-1").length, 1);
assert.equal(service.addWishlistItem(phone, "p-1").length, 1);
assert.equal(service.getWishlist(phone).length, 1);
assert.throws(
  () => service.addWishlistItem(phone, "p-2"),
  (error: unknown) => error instanceof CustomerCommerceError && error.code === "PRODUCT_UNAVAILABLE"
);
assert.equal(service.removeWishlistItem(phone, "p-1").length, 0);

// Coupon percentage calculation, usage limits, and redemption are server-side.
const coupon = service.createCoupon({
  code: "SAVE10",
  title: "ده درصد تست",
  discountType: "PERCENTAGE",
  discountValue: 10,
  maxDiscountAmount: 50_000,
  minimumSubtotal: 100_000,
  perCustomerLimit: 1,
  actor: "test-admin",
});
assert.equal(coupon?.code, "SAVE10");
assert.equal(coupon?.updatedBy, "test-admin");
const editedCoupon = service.updateCoupon(coupon!.id, {
  title: "ده درصد تست ویرایش‌شده",
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  includedProducts: ["p-1"],
  actor: "test-editor",
});
assert.equal(editedCoupon?.title, "ده درصد تست ویرایش‌شده");
assert.equal(editedCoupon?.updatedBy, "test-editor");
assert.deepEqual(editedCoupon?.includedProducts, ["p-1"]);
assert.throws(
  () => service.updateCoupon(coupon!.id, {
    startsAt: new Date(Date.now() + 60_000).toISOString(),
    endsAt: new Date(Date.now() - 60_000).toISOString(),
    actor: "test-editor",
  }),
  (error: unknown) => error instanceof CustomerCommerceError && error.code === "INVALID_COUPON_DATES"
);

const lines = [{ productId: "p-1", quantity: 2, unitPrice: 100_000 }];
const quote = service.quoteCoupon({
  code: "save10",
  phone,
  subtotal: 200_000,
  shippingAmount: 45_000,
  items: lines,
});
assert.equal(quote.valid, true);
assert.equal(quote.discountAmount, 20_000);

const redemption = service.reserveCoupon({
  code: "SAVE10",
  phone,
  orderId: "order-coupon-test-001",
  idempotencyKey: "coupon-reserve-test-001",
  subtotal: 200_000,
  shippingAmount: 45_000,
  items: lines,
});
assert.equal(redemption.discountAmount, 20_000);
assert.equal(service.settleCouponReservation("order-coupon-test-001", "REDEEMED"), true);
const exhausted = service.quoteCoupon({
  code: "SAVE10",
  phone,
  subtotal: 200_000,
  shippingAmount: 45_000,
  items: lines,
});
assert.equal(exhausted.valid, false);
assert.match(exhausted.message, /سقف استفاده|ظرفیت/);

service.setCouponEnabled(coupon!.id, false, "test-admin");
assert.equal(service.quoteCoupon({
  code: "SAVE10",
  phone,
  subtotal: 200_000,
  shippingAmount: 45_000,
  items: lines,
}).valid, false);

// Refund must atomically restore captured wallet funding and preserve idempotency.
const paymentStateMachine = new PaymentStateMachine(() => db);
const walletRefundOrderId = "order-wallet-test-001";
db.prepare(`
  INSERT INTO orders (id, orderNumber, phone_blind_index, totalAmount, status, stock_released, financial_settled, data)
  VALUES (?, ?, ?, ?, 'PAID', 1, 0, ?)
`).run(
  walletRefundOrderId,
  "ORD-WALLET-REFUND-001",
  CryptoVault.blindIndex(phone),
  30_000,
  CryptoVault.encryptJson({ walletAppliedAmount: 30_000, items: [] })
);
db.prepare(`
  INSERT INTO payment_transactions
  (id, order_id, idempotency_key, provider, amount, currency, status, provider_ref, created_at, updated_at)
  VALUES (?, ?, ?, 'INTERNAL_WALLET', 0, 'IRT', 'SUCCESS', ?, ?, ?)
`).run("tx-wallet-refund-source", walletRefundOrderId, "source-wallet-order-001", "internal:wallet", new Date().toISOString(), new Date().toISOString());

const walletRefund = paymentStateMachine.processRefund({
  orderId: walletRefundOrderId,
  idempotencyKey: "wallet-refund-idem-001",
  amount: 30_000,
  reason: "بازپرداخت آزمایشی کیف پول",
});
assert.equal(walletRefund.success, true);
assert.equal(service.getWalletSummary(phone).availableBalance, 100_000);
assert.equal((db.prepare("SELECT status FROM orders WHERE id = ?").get(walletRefundOrderId) as any)?.status, "REFUNDED");
const repeatedWalletRefund = paymentStateMachine.processRefund({
  orderId: walletRefundOrderId,
  idempotencyKey: "wallet-refund-idem-001",
  amount: 30_000,
  reason: "تکرار امن بازپرداخت",
});
assert.equal(repeatedWalletRefund.alreadyProcessed, true);
assert.equal(service.getWalletSummary(phone).availableBalance, 100_000);

// Inconsistent order metadata must not be refunded if the captured wallet ledger is missing.
const missingWalletReservationOrderId = "order-wallet-ledger-missing";
db.prepare(`
  INSERT INTO orders (id, orderNumber, phone_blind_index, totalAmount, status, stock_released, financial_settled, data)
  VALUES (?, ?, ?, ?, 'PAID', 1, 0, ?)
`).run(
  missingWalletReservationOrderId,
  "ORD-WALLET-MISSING-001",
  CryptoVault.blindIndex(phone),
  15_000,
  CryptoVault.encryptJson({ walletAppliedAmount: 15_000, items: [] })
);
db.prepare(`
  INSERT INTO payment_transactions
  (id, order_id, idempotency_key, provider, amount, currency, status, provider_ref, created_at, updated_at)
  VALUES (?, ?, ?, 'INTERNAL_WALLET', 0, 'IRT', 'SUCCESS', ?, ?, ?)
`).run("tx-wallet-missing-source", missingWalletReservationOrderId, "source-wallet-missing-001", "internal:wallet:missing", new Date().toISOString(), new Date().toISOString());
assert.throws(
  () => paymentStateMachine.processRefund({
    orderId: missingWalletReservationOrderId,
    idempotencyKey: "wallet-refund-missing-ledger-001",
    amount: 15_000,
  }),
  (error: any) => error?.code === "WALLET_REFUND_LEDGER_MISMATCH"
);
assert.equal((db.prepare("SELECT status FROM orders WHERE id = ?").get(missingWalletReservationOrderId) as any)?.status, "PAID");
assert.equal((db.prepare("SELECT COUNT(*) AS count FROM payment_transactions WHERE idempotency_key = ?").get("wallet-refund-missing-ledger-001") as any)?.count, 0);

db.close();

// Existing pre-audit draft schema receives the additive updated_by migration.
const legacyDb = new DatabaseSync(":memory:");
legacyDb.exec(`
  CREATE TABLE customer_coupons (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 1,
    starts_at TEXT,
    ends_at TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);
new CustomerCommerceService(legacyDb);
const couponColumns = legacyDb.prepare("PRAGMA table_info(customer_coupons)").all() as Array<{ name: string; dflt_value: unknown }>;
const updatedByColumn = couponColumns.find((column) => column.name === "updated_by");
assert.ok(updatedByColumn, "existing coupon table should gain updated_by column");
assert.equal(String(updatedByColumn?.dflt_value), "'admin'");
legacyDb.close();

console.log("✅ Customer commerce ledger, wishlist, coupon, and schema-upgrade tests passed.");
