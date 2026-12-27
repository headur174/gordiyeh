import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  CustomerCommerceError,
  CustomerCommerceService,
  getReservedWalletAmount,
  settleWalletReservationInTransaction,
} from "./server/services/customerCommerceService";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE products (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE orders (id TEXT PRIMARY KEY, phone_blind_index TEXT, data TEXT);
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
