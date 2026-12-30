import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { CryptoVault } from "./server/cryptoVault";
import { ShippingDomainService, ensureShippingSchema } from "./server/services/shippingDomainService";

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON;");
db.exec(`
  CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    orderNumber TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
    data TEXT NOT NULL DEFAULT ''
  );
  INSERT INTO orders (id, orderNumber) VALUES
    ('order-shipping-1', 'ORD-SHIP-001'),
    ('order-shipping-2', 'ORD-SHIP-002'),
    ('order-shipping-3', 'ORD-SHIP-003'),
    ('order-shipping-4', 'ORD-SHIP-004');
`);
const encryptedOrderFixture = (items: Array<Record<string, unknown>>) => CryptoVault.encryptJson({
  customerName: "مشتری ارسال",
  phone: "09111222333",
  province: "اصفهان",
  city: "اصفهان",
  address: "اصفهان، خیابان نمونه ۱",
  postalCode: "1234567890",
  createdAt: new Date().toISOString(),
  items,
});
db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(
  "PENDING_PAYMENT",
  encryptedOrderFixture([
    { id: "order-item-1", title: "کالای سفارش اول", sku: "SKU-LEGACY", quantity: 2, unitPrice: 500_000 },
  ]),
  "order-shipping-1"
);
db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(
  "PAID",
  encryptedOrderFixture([
    { id: "order-2-item-a", title: "کالای الف", sku: "SKU-A", quantity: 3, unitPrice: 500_000 },
    { id: "order-2-item-b", title: "کالای ب", sku: "SKU-B", quantity: 2, unitPrice: 250_000 },
  ]),
  "order-shipping-2"
);
db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(
  "PAID",
  encryptedOrderFixture([
    { id: "order-3-item-a", title: "کالای تأمین‌کننده اول", sku: "SKU-3A", supplierId: "supplier-1", supplierName: "تأمین‌کننده اول", shippingOriginId: "origin-tehran-1", quantity: 3, unitPrice: 500_000 },
    { id: "order-3-item-b", title: "کالای تأمین‌کننده دوم", sku: "SKU-3B", supplierId: "supplier-2", supplierName: "تأمین‌کننده دوم", shippingOriginId: "origin-shipping-supplier-2", quantity: 2, unitPrice: 250_000 },
  ]),
  "order-shipping-3"
);
db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(
  "PAID",
  encryptedOrderFixture([
    { id: "order-4-item-a", title: "کالای بدون مبدأ در زمان خرید", sku: "SKU-4A", supplierId: "supplier-1", supplierName: "تأمین‌کننده اول", shippingOriginId: null, quantity: 1, unitPrice: 100_000 },
  ]),
  "order-shipping-4"
);

// Migration is additive and idempotent on an existing order database.
ensureShippingSchema(db);
ensureShippingSchema(db);
const service = new ShippingDomainService(db);

const origin = service.createOrigin({
  id: "origin-tehran-1",
  label: "انبار مرکزی",
  supplierId: "supplier-1",
  supplierName: "تأمین‌کننده نمونه",
  address: { province: "تهران", city: "تهران", street: "خیابان نمونه ۱۲", postalCode: "1111111111" },
  contact: { name: "انباردار نمونه", phone: "09123456789" },
});
assert.equal(origin.id, "origin-tehran-1");
assert.equal(origin.address.city, "تهران");
const supplierTwoOrigin = service.createOrigin({
  id: "origin-shipping-supplier-2",
  label: "مبدأ تأمین‌کننده دوم",
  supplierId: "supplier-2",
  supplierName: "تأمین‌کننده دوم",
  address: { province: "اصفهان", city: "اصفهان", street: "خیابان دوم", postalCode: "2222222222" },
  contact: { name: "مسئول دوم", phone: "09333333333" },
});
service.attachProviderAccount({ originId: supplierTwoOrigin.id, provider: "MANUAL", enabled: true });
// This order was checked out before any supplier default existed.
service.saveOrderOriginSnapshots("order-shipping-4", [
  { id: "order-4-item-a", supplierId: "supplier-1", shippingOriginId: null },
]);
service.setDefaultOrigin(origin.id);
service.setDefaultOrigin(supplierTwoOrigin.id);
assert.equal(service.getDefaultOriginForSupplier("supplier-1")?.id, origin.id);
assert.equal(service.getDefaultOriginForSupplier("supplier-2")?.id, supplierTwoOrigin.id);
assert.equal(service.getOrigin(origin.id)?.isDefaultForSupplier, true);
assert.equal(service.listOrigins(true).length, 2);
const rawOrigin = db.prepare("SELECT address_encrypted, contact_encrypted FROM shipping_origins WHERE id = ?").get(origin.id) as any;
assert.equal(String(rawOrigin.address_encrypted).includes("خیابان نمونه ۱۲"), false);
assert.equal(String(rawOrigin.contact_encrypted).includes("09123456789"), false);
assert.deepEqual(CryptoVault.decryptJson<Record<string, unknown>>(rawOrigin.address_encrypted, {}), origin.address);

const account = service.attachProviderAccount({
  originId: origin.id,
  provider: "TAPIN",
  externalShopId: "shop-123",
  settings: { apiVersion: "v2", defaultPackagingCode: "BOX" },
});
assert.equal(account.externalShopId, "shop-123");
assert.equal(account.enabled, false);
assert.equal(account.verificationStatus, "UNVERIFIED");
const supplierIsolationManualAccount = service.attachProviderAccount({
  originId: origin.id,
  provider: "MANUAL",
  enabled: true,
});
assert.equal(supplierIsolationManualAccount.enabled, true);
assert.equal(supplierIsolationManualAccount.verificationStatus, "NOT_REQUIRED");
service.saveOrderOriginSnapshots("order-shipping-3", [
  { id: "order-3-item-a", supplierId: "supplier-1", shippingOriginId: origin.id },
  { id: "order-3-item-b", supplierId: "supplier-2", shippingOriginId: supplierTwoOrigin.id },
]);
const originalOrderOriginSnapshot = service.getOrderOriginSnapshot("order-shipping-3", "order-3-item-a") as {
  address?: { street?: string };
  providers?: { tapin?: { shopId?: string } | null };
} | null;
assert.equal(originalOrderOriginSnapshot?.address?.street, "خیابان نمونه ۱۲");
assert.equal(originalOrderOriginSnapshot?.providers?.tapin?.shopId, "shop-123");

assert.throws(
  () => service.attachProviderAccount({ originId: origin.id, provider: "TAPIN", externalShopId: "" }),
  /Shop ID واقعی/
);
assert.throws(
  () => service.attachProviderAccount({
    originId: origin.id,
    provider: "MANUAL",
    settings: { apiToken: "must-not-be-persisted" },
  }),
  /ذخیره Token و Secret/
);
const accountColumns = db.prepare("PRAGMA table_info(shipping_origin_accounts)").all() as Array<{ name: string }>;
assert.equal(accountColumns.some((column) => /token|secret|password|api_key/i.test(column.name)), false);

assert.throws(
  () => service.createQuote({
    originId: origin.id,
    provider: "TAPIN",
    amount: 125_000,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    request: {},
    response: {},
  }),
  /اتصال تاپین برای این مبدأ آماده نیست/
);
assert.throws(
  () => service.createShipment({
    orderId: "order-shipping-1",
    orderNumber: "ORD-SHIP-001",
    originId: origin.id,
    provider: "TAPIN",
    idempotencyKey: "tapin:blocked-unverified",
    recipient: { name: "گیرنده نمونه" },
    originSnapshot: origin.address,
    parcel: { weightGrams: 900 },
  }),
  /اتصال تاپین برای این مبدأ آماده نیست/
);

// This simulates a successful server-side Tapin validation response; no real Tapin API is called.
const verifiedAccount = service.recordProviderAccountVerification({
  originId: origin.id,
  provider: "TAPIN",
  validationReference: "mock-validation-reference-001",
  verifiedBy: "test-admin",
});
assert.equal(verifiedAccount.enabled, true);
assert.equal(verifiedAccount.verificationStatus, "VERIFIED");
assert.equal(verifiedAccount.hasVerificationReference, true);
const storedVerificationReference = (db.prepare("SELECT verification_reference FROM shipping_origin_accounts WHERE origin_id = ? AND provider = 'TAPIN'").get(origin.id) as any).verification_reference;
assert.notEqual(storedVerificationReference, "mock-validation-reference-001");

const quote1 = service.createQuote({
  id: "quote-shipping-1",
  orderId: "order-shipping-1",
  originId: origin.id,
  provider: "TAPIN",
  carrierCode: "POST",
  carrierName: "پست",
  serviceCode: "EXPRESS",
  serviceName: "پیشتاز",
  amount: 125_000,
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  request: { fromCity: "تهران", toCity: "اصفهان", weightGrams: 900 },
  response: { quoteReference: "mock-quote-1", amount: 125_000, currency: "IRT" },
});
assert.equal(quote1.amount, 125_000);
assert.equal(quote1.orderId, "order-shipping-1");
assert.equal(quote1.response.quoteReference, "mock-quote-1");
assert.throws(
  () => service.createQuote({
    originId: origin.id,
    provider: "TAPIN",
    amount: -1,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    request: {},
    response: {},
  }),
  /مبلغ استعلام/
);
assert.throws(
  () => service.createQuote({
    originId: origin.id,
    provider: "TAPIN",
    amount: 100,
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
    request: {},
    response: {},
  }),
  /زمان اعتبار/
);

const shipment1 = service.createShipment({
  orderId: "order-shipping-1",
  orderNumber: "ORD-SHIP-001",
  originId: origin.id,
  quoteId: quote1.id,
  provider: "TAPIN",
  idempotencyKey: "tapin:order-shipping-1:origin-tehran-1:parcel-1",
  carrierCode: "POST",
  carrierName: "پست",
  serviceCode: "EXPRESS",
  serviceName: "پیشتاز",
  recipient: { name: "گیرنده نمونه", phone: "09333333333", address: "اصفهان، خیابان نمونه" },
  originSnapshot: origin.address,
  parcel: { weightGrams: 900, lengthCm: 20, widthCm: 15, heightCm: 10 },
  items: [{
    orderItemKey: "order-item-1",
    productId: "product-1",
    quantity: 2,
    snapshot: { title: "محصول نمونه", unitPrice: 500_000 },
  }],
});
assert.equal(shipment1.status, "BOOKING_PENDING");
const sameShipment = service.createShipment({
  orderId: "order-shipping-1",
  orderNumber: "ORD-SHIP-001",
  originId: origin.id,
  quoteId: quote1.id,
  provider: "TAPIN",
  idempotencyKey: "tapin:order-shipping-1:origin-tehran-1:parcel-1",
  carrierCode: "POST",
  carrierName: "پست",
  serviceCode: "EXPRESS",
  serviceName: "پیشتاز",
  recipient: { name: "گیرنده نمونه", phone: "09333333333", address: "اصفهان، خیابان نمونه" },
  originSnapshot: origin.address,
  parcel: { weightGrams: 900, lengthCm: 20, widthCm: 15, heightCm: 10 },
  items: [{
    orderItemKey: "order-item-1",
    productId: "product-1",
    quantity: 2,
    snapshot: { title: "محصول نمونه", unitPrice: 500_000 },
  }],
});
assert.equal(sameShipment.id, shipment1.id, "Repeated identical booking request must return the original shipment.");
assert.throws(
  () => service.createShipment({
    orderId: "order-shipping-1",
    orderNumber: "ORD-SHIP-001",
    originId: origin.id,
    quoteId: quote1.id,
    provider: "TAPIN",
    idempotencyKey: "tapin:order-shipping-1:origin-tehran-1:parcel-1",
    carrierCode: "POST",
    carrierName: "پست",
    serviceCode: "EXPRESS",
    serviceName: "پیشتاز",
    recipient: { name: "گیرنده نمونه", phone: "09333333333", address: "اصفهان، خیابان نمونه" },
    originSnapshot: origin.address,
    parcel: { weightGrams: 901, lengthCm: 20, widthCm: 15, heightCm: 10 },
    items: [{
      orderItemKey: "order-item-1",
      productId: "product-1",
      quantity: 2,
      snapshot: { title: "محصول نمونه", unitPrice: 500_000 },
    }],
  }),
  /محتوای متفاوتی/
);
assert.throws(
  () => service.createShipment({
    orderId: "order-shipping-2",
    orderNumber: "ORD-SHIP-002",
    originId: origin.id,
    provider: "TAPIN",
    idempotencyKey: "tapin:order-shipping-1:origin-tehran-1:parcel-1",
    recipient: { name: "گیرنده دیگر" },
    originSnapshot: origin.address,
    parcel: { weightGrams: 900 },
  }),
  /کلید یکتای ثبت مرسوله/
);
assert.equal(service.getShipmentDetails(shipment1.id)!.items[0].quantity, 2);

// Supplier identity from the chosen offer is snapshotted at checkout and enforced at dispatch.
const supplierIsolationDispatchPreview = service.getOrderDispatchPreview("ORD-SHIP-003");
assert.equal(supplierIsolationDispatchPreview.items.find((item) => item.id === "order-3-item-a")?.supplierId, "supplier-1");
assert.equal(supplierIsolationDispatchPreview.items.find((item) => item.id === "order-3-item-b")?.supplierId, "supplier-2");
assert.equal(supplierIsolationDispatchPreview.items.find((item) => item.id === "order-3-item-a")?.shippingOriginId, origin.id);
assert.equal(supplierIsolationDispatchPreview.items.find((item) => item.id === "order-3-item-b")?.shippingOriginId, supplierTwoOrigin.id);
service.updateOrigin({
  id: origin.id,
  address: { province: "تهران", city: "تهران", street: "نشانی تازه انبار", postalCode: "1111111111" },
});
service.attachProviderAccount({ originId: origin.id, provider: "TAPIN", externalShopId: "shop-456" });
assert.equal(service.getOrderOriginSnapshot("order-shipping-3", "order-3-item-a")?.address?.street, "خیابان نمونه ۱۲");
assert.equal(service.getOrderOriginSnapshot("order-shipping-3", "order-3-item-a")?.providers?.tapin?.shopId, "shop-123");
const supplierOneReplacement = service.createOrigin({
  id: "origin-tehran-replacement",
  label: "انبار جایگزین تأمین‌کننده اول",
  supplierId: "supplier-1",
  supplierName: "تأمین‌کننده اول",
  address: { province: "تهران", city: "تهران", street: "خیابان جایگزین", postalCode: "3333333333" },
  contact: { name: "مسئول جایگزین", phone: "09111111111" },
});
service.setDefaultOrigin(supplierOneReplacement.id);
assert.equal(service.getDefaultOriginForSupplier("supplier-1")?.id, supplierOneReplacement.id);
assert.equal(service.getOrderDispatchPreview("ORD-SHIP-003").items.find((item) => item.id === "order-3-item-a")?.shippingOriginId, origin.id);
const supplierOneShipment = service.createShipmentFromOrder({
  orderIdOrNumber: "ORD-SHIP-003",
  originId: origin.id,
  idempotencyKey: "manual:order-shipping-3:supplier-1:parcel-1",
  parcel: { weightGrams: 800, lengthCm: 20, widthCm: 15, heightCm: 10 },
  items: [{ orderItemKey: "order-3-item-a", quantity: 1 }],
});
assert.equal(supplierOneShipment.status, "MANUAL_REQUIRED");
assert.equal(supplierOneShipment.items[0].snapshot.supplierId, "supplier-1");
assert.equal(supplierOneShipment.items[0].snapshot.shippingOriginId, origin.id);
const capturedShipmentOrigin = supplierOneShipment.origin as {
  address?: { street?: string };
  providers?: { tapin?: { shopId?: string } | null };
};
assert.equal(capturedShipmentOrigin.address?.street, "خیابان نمونه ۱۲");
assert.equal(capturedShipmentOrigin.providers?.tapin?.shopId, "shop-123");
assert.throws(
  () => service.createShipmentFromOrder({
    orderIdOrNumber: "ORD-SHIP-003",
    originId: supplierOneReplacement.id,
    idempotencyKey: "manual:order-shipping-3:supplier-1:wrong-snapshot",
    parcel: { weightGrams: 600 },
    items: [{ orderItemKey: "order-3-item-a", quantity: 1 }],
  }),
  /Snapshot زمان خرید/
);
const supplierTwoShipment = service.createShipmentFromOrder({
  orderIdOrNumber: "ORD-SHIP-003",
  originId: supplierTwoOrigin.id,
  idempotencyKey: "manual:order-shipping-3:supplier-2:parcel-1",
  parcel: { weightGrams: 650 },
  items: [{ orderItemKey: "order-3-item-b", quantity: 1 }],
});
assert.equal(supplierTwoShipment.items[0].snapshot.supplierId, "supplier-2");
assert.equal(supplierTwoShipment.items[0].snapshot.shippingOriginId, supplierTwoOrigin.id);

// A later default must not retroactively bind an order that had no source at checkout.
assert.throws(
  () => service.createShipmentFromOrder({
    orderIdOrNumber: "ORD-SHIP-004",
    originId: origin.id,
    idempotencyKey: "manual:order-shipping-4:late-default-must-not-be-used",
    parcel: { weightGrams: 500 },
    items: [{ orderItemKey: "order-4-item-a", quantity: 1 }],
  }),
  /در زمان خرید برای این قلم مبدأ ارسال پیش‌فرض معتبری ثبت نشده است/
);
const explicitAssignment = service.resolveOrderOriginSnapshot({
  orderIdOrNumber: "ORD-SHIP-004",
  originId: origin.id,
  orderItemKeys: ["order-4-item-a"],
  reason: "مبدأ انبار تأمین‌کننده پس از خرید به‌صورت کتبی تأیید شد.",
  actor: "admin-test",
});
assert.equal(explicitAssignment.assignedAfterCheckout, true);
assert.equal(explicitAssignment.originId, origin.id);
assert.equal(service.getOrderOriginSnapshot("order-shipping-4", "order-4-item-a")?.assignedAfterCheckout, true);
assert.equal(service.getOrderOriginSnapshot("order-shipping-4", "order-4-item-a")?.assignment?.assignedBy, "admin-test");
assert.equal(service.getOrderOriginSnapshot("order-shipping-4", "order-4-item-a")?.assignment?.reason, "مبدأ انبار تأمین‌کننده پس از خرید به‌صورت کتبی تأیید شد.");
assert.equal(service.getOrderDispatchPreview("ORD-SHIP-004").items[0].shippingOriginId, origin.id);
assert.throws(
  () => service.resolveOrderOriginSnapshot({
    orderIdOrNumber: "ORD-SHIP-004",
    originId: supplierOneReplacement.id,
    orderItemKeys: ["order-4-item-a"],
    reason: "تلاش برای تغییر منبع معتبر قبلی",
    actor: "admin-test",
  }),
  /Snapshot مبدأ این قلم قبلاً پیکربندی شده/
);
const explicitlyResolvedShipment = service.createShipmentFromOrder({
  orderIdOrNumber: "ORD-SHIP-004",
  originId: origin.id,
  idempotencyKey: "manual:order-shipping-4:explicit-origin-resolution",
  parcel: { weightGrams: 500 },
  items: [{ orderItemKey: "order-4-item-a", quantity: 1 }],
});
assert.equal(explicitlyResolvedShipment.status, "MANUAL_REQUIRED");
assert.equal(explicitlyResolvedShipment.items[0].snapshot.shippingOriginId, origin.id);

const booking = service.recordBookingResult({
  shipmentId: shipment1.id,
  providerShipmentId: "tapin-booking-001",
  barcode: "12345678901234",
  trackingCode: "POST-TRACK-001",
  labelReference: "private-labels/tapin-booking-001.pdf",
});
assert.equal(booking.status, "LABEL_READY");
assert.equal(booking.trackingCode, "POST-TRACK-001");
assert.throws(
  () => service.recordBookingResult({
    shipmentId: shipment1.id,
    providerShipmentId: "another-booking",
    barcode: "12345678901234",
  }),
  /شناسه خارجی/
);

const firstEvent = service.appendShipmentEvent({
  shipmentId: shipment1.id,
  source: "TAPIN",
  dedupeKey: "tapin-event-1",
  providerEventId: "provider-event-1",
  rawStatus: "IN_TRANSIT",
  canonicalStatus: "IN_TRANSIT",
  payload: { location: "مرکز مبادله اصفهان" },
  occurredAt: new Date(Date.now() + 1_000).toISOString(),
});
assert.equal(firstEvent.inserted, true);
assert.equal(firstEvent.shipment.status, "IN_TRANSIT");
const duplicateEvent = service.appendShipmentEvent({
  shipmentId: shipment1.id,
  source: "TAPIN",
  dedupeKey: "tapin-event-1",
  providerEventId: "provider-event-1",
  rawStatus: "IN_TRANSIT",
  canonicalStatus: "IN_TRANSIT",
  payload: { location: "مرکز مبادله اصفهان" },
});
assert.equal(duplicateEvent.inserted, false);

const lateEvent = service.appendShipmentEvent({
  shipmentId: shipment1.id,
  source: "TAPIN",
  dedupeKey: "tapin-event-late",
  rawStatus: "OUT_FOR_DELIVERY",
  canonicalStatus: "OUT_FOR_DELIVERY",
  occurredAt: new Date(Date.now() - 20_000).toISOString(),
});
assert.equal(lateEvent.inserted, true);
assert.equal(lateEvent.shipment.status, "IN_TRANSIT", "An older/out-of-order status must not roll a shipment backwards.");
const delivered = service.appendShipmentEvent({
  shipmentId: shipment1.id,
  source: "TAPIN",
  dedupeKey: "tapin-event-delivered",
  rawStatus: "DELIVERED",
  canonicalStatus: "DELIVERED",
  occurredAt: new Date(Date.now() + 2_000).toISOString(),
});
assert.equal(delivered.shipment.status, "DELIVERED");
assert.equal(service.getShipmentDetails(shipment1.id)!.events.length, 4);

const finance = service.addShipmentFinancialEntry({
  shipmentId: shipment1.id,
  orderId: "order-shipping-1",
  entryType: "PROVIDER_DEBIT",
  direction: "DEBIT",
  amount: 125_000,
  idempotencyKey: "tapin:shipment-1:provider-debit",
  externalReference: "provider-charge-001",
});
const sameFinance = service.addShipmentFinancialEntry({
  shipmentId: shipment1.id,
  orderId: "order-shipping-1",
  entryType: "PROVIDER_DEBIT",
  direction: "DEBIT",
  amount: 125_000,
  idempotencyKey: "tapin:shipment-1:provider-debit",
});
assert.equal(sameFinance.id, finance.id);
assert.throws(
  () => service.addShipmentFinancialEntry({
    shipmentId: shipment1.id,
    orderId: "order-shipping-1",
    entryType: "PROVIDER_DEBIT",
    direction: "DEBIT",
    amount: -10,
    idempotencyKey: "tapin:shipment-1:invalid",
  }),
  /عدد صحیح مثبت/
);
assert.equal(service.getShipmentDetails(shipment1.id)!.financialEntries.length, 1);

// Updating an origin never rewrites the address snapshot already stored on a shipment.
const storedOriginSnapshot = service.getShipment(shipment1.id)!.origin;
service.updateOrigin({
  id: origin.id,
  address: { province: "تهران", city: "تهران جدید", street: "نشانی به‌روزشده", postalCode: "1111111111" },
});
assert.equal(service.getOrigin(origin.id)!.address.city, "تهران جدید");
assert.equal(service.getShipment(shipment1.id)!.origin.city, storedOriginSnapshot.city);
assert.equal(service.getShipment(shipment1.id)!.origin.city, "تهران");

// Disabling an origin blocks new shipments but does not rewrite existing snapshots or break idempotent reads.
service.updateOrigin({ id: origin.id, active: false });
assert.equal(service.getOrigin(origin.id)!.active, false);
assert.equal(service.getShipment(shipment1.id)!.origin.city, "تهران");
assert.throws(
  () => service.createShipment({
    orderId: "order-shipping-2",
    orderNumber: "ORD-SHIP-002",
    originId: origin.id,
    provider: "TAPIN",
    idempotencyKey: "tapin:disabled-origin:new-parcel",
    recipient: { name: "گیرنده نمونه" },
    originSnapshot: origin.address,
    parcel: { weightGrams: 500 },
  }),
  /مبدأ ارسال وجود ندارد یا غیرفعال است/
);
// The exact original idempotent request still returns the stored shipment after deactivation.
assert.equal(service.createShipment({
  orderId: "order-shipping-1",
  orderNumber: "ORD-SHIP-001",
  originId: origin.id,
  quoteId: quote1.id,
  provider: "TAPIN",
  idempotencyKey: "tapin:order-shipping-1:origin-tehran-1:parcel-1",
  carrierCode: "POST",
  carrierName: "پست",
  serviceCode: "EXPRESS",
  serviceName: "پیشتاز",
  recipient: { name: "گیرنده نمونه", phone: "09333333333", address: "اصفهان، خیابان نمونه" },
  originSnapshot: origin.address,
  parcel: { weightGrams: 900, lengthCm: 20, widthCm: 15, heightCm: 10 },
  items: [{
    orderItemKey: "order-item-1",
    productId: "product-1",
    quantity: 2,
    snapshot: { title: "محصول نمونه", unitPrice: 500_000 },
  }],
}).id, shipment1.id);

// A second parcel from another origin can belong to the same order.
const secondOrigin = service.createOrigin({
  id: "origin-isfahan-1",
  label: "انبار اصفهان",
  address: { province: "اصفهان", city: "اصفهان", street: "خیابان دوم", postalCode: "2222222222" },
  contact: { name: "مسئول انبار اصفهان", phone: "03112345678" },
});
const manualAccount = service.attachProviderAccount({
  originId: secondOrigin.id,
  provider: "MANUAL",
  enabled: true,
});
assert.equal(manualAccount.enabled, true);
assert.equal(manualAccount.verificationStatus, "NOT_REQUIRED");

// Paid-order dispatch preview and manual parcel creation allocate only unshipped quantities.
const orderPreview = service.getOrderDispatchPreview("ORD-SHIP-002");
assert.equal(orderPreview.items[0].availableQuantity, 3);
assert.equal(orderPreview.items[1].availableQuantity, 2);
assert.throws(
  () => service.getOrderDispatchPreview("ORD-SHIP-001"),
  /فقط سفارش پرداخت‌شده/
);
const orderParcelInput = {
  orderIdOrNumber: "ORD-SHIP-002",
  originId: secondOrigin.id,
  idempotencyKey: "manual:order-shipping-2:parcel-1",
  parcel: { weightGrams: 650, lengthCm: 20, widthCm: 15, heightCm: 10 },
  items: [{ orderItemKey: "order-2-item-a", quantity: 2 }],
  carrierName: "پست",
  serviceName: "پیشتاز",
};
assert.throws(
  () => service.createShipmentFromOrder({
    ...orderParcelInput,
    idempotencyKey: "manual:order-shipping-2:over-allocation",
    items: [{ orderItemKey: "order-2-item-a", quantity: 4 }],
  }),
  /مقدار قابل ارسال/
);
assert.throws(
  () => service.createShipmentFromOrder({
    ...orderParcelInput,
    idempotencyKey: "manual:order-shipping-2:foreign-item",
    items: [{ orderItemKey: "order-from-another-order", quantity: 1 }],
  }),
  /متعلق به سفارش/
);
const orderShipment1 = service.createShipmentFromOrder(orderParcelInput);
assert.equal(orderShipment1.orderId, "order-shipping-2");
assert.equal(orderShipment1.status, "MANUAL_REQUIRED");
assert.equal(orderShipment1.recipient.phone, "09111222333");
assert.equal(service.getShipmentDetails(orderShipment1.id)!.items[0].quantity, 2);
const replayedOrderShipment = service.createShipmentFromOrder(orderParcelInput);
assert.equal(replayedOrderShipment.id, orderShipment1.id, "An identical idempotency key must return the original order shipment.");
const partialPreview = service.getOrderDispatchPreview("ORD-SHIP-002");
assert.equal(partialPreview.items[0].allocatedQuantity, 2);
assert.equal(partialPreview.items[0].availableQuantity, 1);
assert.throws(
  () => service.createShipmentFromOrder({
    ...orderParcelInput,
    idempotencyKey: "manual:order-shipping-2:over-allocation-after-first",
    items: [{ orderItemKey: "order-2-item-a", quantity: 2 }],
  }),
  /مقدار قابل ارسال/
);
const orderShipment2 = service.createShipmentFromOrder({
  ...orderParcelInput,
  idempotencyKey: "manual:order-shipping-2:parcel-2",
  items: [
    { orderItemKey: "order-2-item-a", quantity: 1 },
    { orderItemKey: "order-2-item-b", quantity: 1 },
  ],
  parcel: { weightGrams: 800, lengthCm: 25, widthCm: 20, heightCm: 12 },
});
assert.notEqual(orderShipment2.id, orderShipment1.id);
const customerTrackingBooking = service.recordManualShipmentTracking({
  shipmentId: orderShipment1.id,
  carrierName: "پست",
  serviceName: "پیشتاز",
  trackingCode: "CUSTOMER-TRACK-ORDER-2",
  note: "ثبت کد رهگیری برای تست خروجی مشتری",
  actor: "warehouse-admin",
});
assert.equal(customerTrackingBooking.shipment.status, "BOOKED");
service.appendShipmentEvent({
  shipmentId: orderShipment1.id,
  source: "MANUAL",
  dedupeKey: "customer-tracking-in-transit",
  rawStatus: "IN_TRANSIT",
  canonicalStatus: "IN_TRANSIT",
  occurredAt: new Date(Date.now() + 3_000).toISOString(),
});
const customerTracking = service.getCustomerTrackingForOrder("order-shipping-2");
assert.equal(customerTracking.length, 2);
const customerVisibleShipment = customerTracking.find((shipment: any) => shipment?.shipmentId === orderShipment1.id) as any;
assert.equal(customerVisibleShipment.status, "IN_TRANSIT");
assert.equal(customerVisibleShipment.trackingCode, "CUSTOMER-TRACK-ORDER-2");
assert.equal(customerVisibleShipment.items[0].title, "کالای الف");
assert.equal(customerVisibleShipment.items[0].quantity, 2);
assert.equal(customerVisibleShipment.events.some((event: any) => event.status === "IN_TRANSIT"), true);
for (const forbidden of ["recipient", "origin", "parcel", "financialEntries", "quote", "providerShipmentId", "labelReference"]) {
  assert.equal(Object.prototype.hasOwnProperty.call(customerVisibleShipment, forbidden), false, `Public customer tracking must not expose ${forbidden}.`);
}
assert.equal(JSON.stringify(customerTracking).includes("09111222333"), false);
assert.equal(JSON.stringify(customerTracking).includes("1234567890"), false);
assert.equal(JSON.stringify(customerTracking).includes("اصفهان، خیابان نمونه ۱"), false);

const finalPreview = service.getOrderDispatchPreview("ORD-SHIP-002");
assert.equal(finalPreview.items[0].availableQuantity, 0);
assert.equal(finalPreview.items[1].availableQuantity, 1);
db.prepare("UPDATE orders SET status = 'DELIVERED' WHERE id = ?").run("order-shipping-2");
const replayAfterDelivery = service.createShipmentFromOrder(orderParcelInput);
assert.equal(replayAfterDelivery.id, orderShipment1.id, "A retry after order delivery must resolve to the original shipment.");
assert.throws(
  () => service.getOrderDispatchPreview("ORD-SHIP-002"),
  /فقط سفارش پرداخت‌شده/
);

assert.equal(manualAccount.verificationStatus, "NOT_REQUIRED");
const shipment2 = service.createShipment({
  orderId: "order-shipping-1",
  orderNumber: "ORD-SHIP-001",
  originId: secondOrigin.id,
  provider: "MANUAL",
  idempotencyKey: "manual:order-shipping-1:origin-isfahan-1:parcel-2",
  recipient: { name: "گیرنده نمونه" },
  originSnapshot: secondOrigin.address,
  parcel: { weightGrams: 300 },
});
assert.equal(service.listShipments("order-shipping-1").length, 2);
assert.equal(service.listShipmentsFiltered({ supplierId: "supplier-1", orderId: "order-shipping-1" }).length, 1);
assert.equal(service.listShipmentsFiltered({ provider: "MANUAL", orderId: "order-shipping-1" }).length, 1);
assert.equal(service.listShipmentsFiltered({
  createdFrom: new Date(Date.now() - 60_000).toISOString(),
  createdTo: new Date(Date.now() + 60_000).toISOString(),
}).length, 7);
assert.throws(
  () => service.listShipmentsFiltered({ createdFrom: "not-a-date" }),
  /تاریخ شروع/
);
assert.throws(
  () => service.listShipmentsFiltered({
    createdFrom: new Date(Date.now() + 60_000).toISOString(),
    createdTo: new Date(Date.now() - 60_000).toISOString(),
  }),
  /بازه زمانی/
);
assert.equal(service.getShipmentDetails(shipment1.id)!.quote?.amount, 125_000);
assert.equal(shipment2.status, "MANUAL_REQUIRED");
assert.equal(service.listShipmentsFiltered({ provider: "MANUAL" }).length, 6);
const manualBooking = service.recordManualShipmentTracking({
  shipmentId: shipment2.id,
  carrierName: "پست",
  serviceName: "پیشتاز",
  trackingCode: "MANUAL-TRACK-001",
  note: "ثبت دستی رهگیری برای آزمون",
  actor: "warehouse-admin",
});
assert.equal(manualBooking.shipment.status, "BOOKED");
assert.equal(manualBooking.shipment.trackingCode, "MANUAL-TRACK-001");
assert.equal(manualBooking.event.inserted, true);
const repeatedManualBooking = service.recordManualShipmentTracking({
  shipmentId: shipment2.id,
  carrierName: "پست",
  serviceName: "پیشتاز",
  trackingCode: "MANUAL-TRACK-001",
  note: "تکرار ایمن ثبت رهگیری",
  actor: "warehouse-admin",
});
assert.equal(repeatedManualBooking.event.inserted, false);
assert.throws(
  () => service.recordManualShipmentTracking({
    shipmentId: shipment2.id,
    carrierName: "شرکت حمل دیگر",
    trackingCode: "MANUAL-TRACK-001",
    note: "نباید شرکت حمل عوض شود",
    actor: "warehouse-admin",
  }),
  /شرکت حمل/
);
assert.throws(
  () => service.recordManualShipmentTracking({
    shipmentId: shipment2.id,
    carrierName: "پست",
    trackingCode: "MANUAL-TRACK-002",
    note: "نباید کد رهگیری عوض شود",
    actor: "warehouse-admin",
  }),
  /کد رهگیری/
);
const manualInTransit = service.setManualShipmentStatus({
  shipmentId: shipment2.id,
  status: "IN_TRANSIT",
  dedupeKey: "manual:shipment-2:in-transit-001",
  note: "تحویل به حامل ثبت شد",
  actor: "warehouse-admin",
});
assert.equal(manualInTransit.shipment.status, "IN_TRANSIT");
assert.equal(manualInTransit.inserted, true);
const repeatedManualStatus = service.setManualShipmentStatus({
  shipmentId: shipment2.id,
  status: "IN_TRANSIT",
  dedupeKey: "manual:shipment-2:in-transit-001",
  note: "تکرار همان رویداد",
  actor: "warehouse-admin",
});
assert.equal(repeatedManualStatus.inserted, false);
assert.throws(
  () => service.setManualShipmentStatus({
    shipmentId: shipment1.id,
    status: "IN_TRANSIT",
    dedupeKey: "manual:tapin-shipment:forbidden",
    note: "نباید وضعیت تاپین دستی تغییر کند",
    actor: "warehouse-admin",
  }),
  /فقط برای Shipmentهای مسیر MANUAL/
);
assert.throws(
  () => service.setManualShipmentStatus({
    shipmentId: shipment2.id,
    status: "RETURNED",
    dedupeKey: "manual:shipment-2:invalid-return",
    note: "انتقال نامعتبر",
    actor: "warehouse-admin",
  }),
  /انتقال وضعیت/
);

// Migration upgrades a database created by the earlier draft schema without dropping rows.
const legacyDb = new DatabaseSync(":memory:");
legacyDb.exec(`
  CREATE TABLE orders (id TEXT PRIMARY KEY, orderNumber TEXT);
  CREATE TABLE shipping_origins (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, supplier_id TEXT NOT NULL DEFAULT '',
    supplier_name TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
    address_encrypted TEXT NOT NULL, contact_encrypted TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE shipping_origin_accounts (
    id TEXT PRIMARY KEY, origin_id TEXT NOT NULL, provider TEXT NOT NULL,
    external_shop_id TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1,
    settings_encrypted TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE shipping_shipments (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL, order_number TEXT NOT NULL, origin_id TEXT NOT NULL,
    quote_id TEXT, provider TEXT NOT NULL, provider_shipment_id TEXT, carrier_code TEXT NOT NULL DEFAULT '',
    carrier_name TEXT NOT NULL DEFAULT '', service_code TEXT NOT NULL DEFAULT '', service_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, barcode TEXT, tracking_code TEXT,
    label_reference TEXT, recipient_snapshot_encrypted TEXT NOT NULL, origin_snapshot_encrypted TEXT NOT NULL,
    parcel_snapshot_encrypted TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  INSERT INTO shipping_origins
    (id, label, address_encrypted, created_at, updated_at)
    VALUES ('legacy-origin', 'مبدأ قدیمی', 'encrypted', '2026-01-01', '2026-01-01');
`);
ensureShippingSchema(legacyDb);
ensureShippingSchema(legacyDb);
const legacyAccountColumns = new Set((legacyDb.prepare("PRAGMA table_info(shipping_origin_accounts)").all() as any[]).map((row) => row.name));
const legacyShipmentColumns = new Set((legacyDb.prepare("PRAGMA table_info(shipping_shipments)").all() as any[]).map((row) => row.name));
assert.equal(legacyAccountColumns.has("verification_status"), true);
assert.equal(legacyAccountColumns.has("verification_reference"), true);
assert.equal(legacyShipmentColumns.has("request_fingerprint"), true);
assert.equal((legacyDb.prepare("SELECT COUNT(*) AS count FROM shipping_origins WHERE id = 'legacy-origin'").get() as any).count, 1);
legacyDb.close();

// Creating shipments from an existing paid order reads PII/items from the order DB and enforces allocation.
const dispatchOrderId = "order-shipping-dispatch-001";
db.prepare("INSERT INTO orders (id, orderNumber, status, data) VALUES (?, ?, ?, ?)").run(
  dispatchOrderId,
  "ORD-SHIP-DISPATCH-001",
  "PAID",
  CryptoVault.encryptJson({
    customerName: "مشتری سفارش",
    phone: "09112223344",
    province: "تهران",
    city: "تهران",
    address: "تهران، خیابان نمونه، پلاک ۱۰",
    postalCode: "1111111111",
    items: [
      { id: "order-item-a", title: "کالای الف", sku: "SKU-A", quantity: 3, unitPrice: 200_000 },
      { id: "order-item-b", title: "کالای ب", sku: "SKU-B", quantity: 1, unitPrice: 100_000 },
    ],
  })
);
const dispatchPreview = service.getOrderDispatchPreview("ORD-SHIP-DISPATCH-001");
assert.equal(dispatchPreview.orderId, dispatchOrderId);
assert.equal(dispatchPreview.items.find((item) => item.id === "order-item-a")?.availableQuantity, 3);

const orderShipmentA = service.createShipmentFromOrder({
  orderIdOrNumber: dispatchOrderId,
  originId: secondOrigin.id,
  idempotencyKey: "manual:order-shipping-dispatch-001:parcel-a",
  parcel: { weightGrams: 1_200, lengthCm: 25, widthCm: 20, heightCm: 10 },
  items: [{ orderItemKey: "order-item-a", quantity: 2 }],
});
assert.equal(orderShipmentA.status, "MANUAL_REQUIRED");
assert.equal(orderShipmentA.recipient.phone, "09112223344");
assert.equal(orderShipmentA.recipient.address, "تهران، خیابان نمونه، پلاک ۱۰");
assert.equal(orderShipmentA.items[0].quantity, 2);
assert.equal(orderShipmentA.items[0].snapshot.title, "کالای الف");

const dispatchPreviewAfterFirst = service.getOrderDispatchPreview(dispatchOrderId);
assert.equal(dispatchPreviewAfterFirst.items.find((item) => item.id === "order-item-a")?.allocatedQuantity, 2);
assert.equal(dispatchPreviewAfterFirst.items.find((item) => item.id === "order-item-a")?.availableQuantity, 1);

// Same idempotency key and same item/parcel payload returns the original shipment.
const orderShipmentARetry = service.createShipmentFromOrder({
  orderIdOrNumber: dispatchOrderId,
  originId: secondOrigin.id,
  idempotencyKey: "manual:order-shipping-dispatch-001:parcel-a",
  parcel: { weightGrams: 1_200, lengthCm: 25, widthCm: 20, heightCm: 10 },
  items: [{ orderItemKey: "order-item-a", quantity: 2 }],
});
assert.equal(orderShipmentARetry.id, orderShipmentA.id);

// The remaining quantity can be dispatched in a second parcel; over-allocation is rejected.
const orderShipmentB = service.createShipmentFromOrder({
  orderIdOrNumber: dispatchOrderId,
  originId: secondOrigin.id,
  idempotencyKey: "manual:order-shipping-dispatch-001:parcel-b",
  parcel: { weightGrams: 500 },
  items: [{ orderItemKey: "order-item-a", quantity: 1 }, { orderItemKey: "order-item-b", quantity: 1 }],
});
assert.equal(orderShipmentB.status, "MANUAL_REQUIRED");
assert.equal(service.getOrderDispatchPreview(dispatchOrderId).items.every((item) => item.availableQuantity === 0), true);
assert.throws(
  () => service.createShipmentFromOrder({
    orderIdOrNumber: dispatchOrderId,
    originId: secondOrigin.id,
    idempotencyKey: "manual:order-shipping-dispatch-001:over-allocation",
    parcel: { weightGrams: 300 },
    items: [{ orderItemKey: "order-item-a", quantity: 1 }],
  }),
  /مقدار قابل ارسال/
);

// Payment state and order ownership are checked server-side.
db.prepare("UPDATE orders SET status = 'PENDING_PAYMENT' WHERE id = ?").run(dispatchOrderId);
assert.throws(
  () => service.createShipmentFromOrder({
    orderIdOrNumber: dispatchOrderId,
    originId: secondOrigin.id,
    idempotencyKey: "manual:order-shipping-dispatch-001:pending",
    parcel: { weightGrams: 300 },
    items: [{ orderItemKey: "order-item-b", quantity: 1 }],
  }),
  /فقط سفارش پرداخت‌شده/
);

// Alternate order shape: Processing status, productId-only item key and nested shipping address.
const alternateOrderId = "order-shipping-alt-001";
db.prepare("INSERT INTO orders (id, orderNumber, status, data) VALUES (?, ?, ?, ?)").run(
  alternateOrderId,
  "ORD-SHIP-ALT-001",
  "PROCESSING",
  CryptoVault.encryptJson({
    recipientName: "گیرنده جایگزین",
    mobile: "09115556677",
    shippingAddress: {
      province: "البرز",
      city: "کرج",
      street: "کرج، بلوار نمونه",
      postalCode: "3333333333",
    },
    items: [{ productId: "product-without-line-id", title: "کالای بدون شناسه ردیف", sku: "ALT-SKU", quantity: 1, price: 99_000 }],
  })
);
const alternatePreview = service.getOrderDispatchPreview(alternateOrderId);
assert.equal(alternatePreview.status, "PROCESSING");
assert.equal(alternatePreview.items[0].id, "product-without-line-id");
const alternateShipment = service.createShipmentFromOrder({
  orderIdOrNumber: alternateOrderId,
  originId: secondOrigin.id,
  idempotencyKey: "manual:order-shipping-alt-001:parcel-1",
  parcel: { weightGrams: 250 },
  items: [{ orderItemKey: "product-without-line-id", quantity: 1 }],
});
assert.equal(alternateShipment.recipient.name, "گیرنده جایگزین");
assert.equal(alternateShipment.recipient.phone, "09115556677");
assert.equal(alternateShipment.recipient.city, "کرج");
assert.equal(alternateShipment.recipient.address, "کرج، بلوار نمونه");
assert.equal(alternateShipment.items[0].snapshot.unitPrice, 99_000);

console.log("✅ Shipping origin RBAC prerequisites, verified-Shop gate, manual fallback, encrypted snapshots, idempotency, multi-parcel orders, append-only tracking, and shipping ledger tests passed.");
db.close();
