import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { AdminNotificationService } from "./server/services/adminNotificationService";
import { CryptoVault } from "./server/cryptoVault";
import { OutboxProcessor } from "./server/core/outboxWorker";
import { SmsEventTemplateService } from "./server/services/smsEventTemplateService";
import { isSmsRecipientAssignedToAnyRole } from "./server/services/smsEventTemplateService";

assert.equal(isSmsRecipientAssignedToAnyRole(["OPERATOR"], ["SUPER_ADMIN", "ADMIN", "OPERATOR"]), true);
assert.equal(isSmsRecipientAssignedToAnyRole(["SUPPORT"], ["SUPER_ADMIN", "ADMIN", "OPERATOR"]), false);
assert.equal(isSmsRecipientAssignedToAnyRole(["ADMIN"], ["SUPER_ADMIN"]), false);
assert.equal(isSmsRecipientAssignedToAnyRole(["SUPER_ADMIN"], ["SUPER_ADMIN"]), true);
assert.equal(isSmsRecipientAssignedToAnyRole(["WAREHOUSE_LEAD"], ["WAREHOUSE_LEAD"]), true);
assert.equal(isSmsRecipientAssignedToAnyRole(["WAREHOUSE_LEAD"], ["EDITOR"]), false);

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE rbac_roles (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  );
  INSERT INTO rbac_roles (id, label) VALUES ('WAREHOUSE_LEAD', 'مسئول انبار');
  CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    data TEXT
  );
  CREATE TABLE outbox_events (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    next_retry_at TEXT NOT NULL,
    last_error TEXT,
    locked_at TEXT,
    locked_until TEXT,
    lease_token TEXT,
    created_at TEXT NOT NULL,
    delivered_at TEXT
  );

`);
const inbox = new AdminNotificationService(db);
const sms = new SmsEventTemplateService(db);

// Durable outbox refund events must reach the customer notification hook once with shared dedupe.
const refundedOrderId = "order-outbox-refund-001";
db.prepare("INSERT INTO orders (id, data) VALUES (?, ?)").run(
  refundedOrderId,
  CryptoVault.encryptJson({ phone: "09123456789", customerName: "مشتری آزمون" })
);
db.prepare(`
  INSERT INTO outbox_events (id, topic, schema_version, payload, status, attempt_count, max_attempts, next_retry_at, created_at)
  VALUES (?, 'order:refunded', 1, ?, 'PENDING', 0, 5, ?, ?)
`).run(
  "evt-refund-notification-001",
  JSON.stringify({ orderId: refundedOrderId, orderNumber: "ORD-OUTBOX-REFUND-001", refundAmount: 21_000, reason: "بازپرداخت کامل" }),
  new Date(Date.now() - 1000).toISOString(),
  new Date(Date.now() - 1000).toISOString()
);
const capturedOutboxNotifications: any[] = [];
const refundOutbox = new OutboxProcessor(() => db);
refundOutbox.setNotificationHook(async (input) => {
  capturedOutboxNotifications.push(input);
  return { notification: null };
});
const refundOutboxResult = await refundOutbox.processBatch(5);
assert.equal(refundOutboxResult.succeeded, 1);
assert.equal(capturedOutboxNotifications.length, 1);
assert.equal(capturedOutboxNotifications[0].eventType, "REFUND_EXECUTED");
assert.equal(capturedOutboxNotifications[0].recipientPhone, "09123456789");
assert.equal(capturedOutboxNotifications[0].customerName, "مشتری آزمون");
assert.equal(capturedOutboxNotifications[0].dedupeKeyOverride, `${refundedOrderId}:REFUND_EXECUTED`);
assert.equal((db.prepare("SELECT status FROM outbox_events WHERE id = ?").get("evt-refund-notification-001") as any)?.status, "DELIVERED");

// Unknown event keys cannot create templates or be sent as non-marketing notifications.
assert.throws(
  () => sms.upsertBinding({
    eventKey: "TYPO_OR_UNREGISTERED_EVENT",
    provider: "SMS_IR",
    templateId: "12345",
    templateType: "VERIFY",
    parameterNames: ["OrderNumber"],
    recipientType: "CUSTOMER",
    priority: 1,
    enabled: true,
  }, "test-admin"),
  /کاتالوگ رسمی/
);

// Notification creation is durable and deduplicated.
const created = inbox.create({
  dedupeKey: "test:order:1001",
  eventKey: "ORDER_REQUIRES_REVIEW",
  severity: "CRITICAL",
  title: "سفارش نیازمند بررسی",
  message: "یک سفارش در صف بررسی قرار گرفت.",
  targetRoles: ["EDITOR", "PUBLISHER"],
  entityType: "ORDER",
  entityId: "1001",
});
assert.ok(created);
assert.equal((created as any).isNew, true);
assert.throws(() => inbox.create({
  dedupeKey: "test:invalid-role",
  eventKey: "ORDER_REQUIRES_REVIEW",
  title: "نباید ثبت شود",
  message: "نقش ناشناخته نباید ساخته شود.",
  targetRoles: ["UNRECOGNIZED_ROLE" as any],
}), /نقش‌های گیرنده/);
assert.throws(() => inbox.create({
  dedupeKey: "test:no-role",
  eventKey: "ORDER_REQUIRES_REVIEW",
  title: "نباید ثبت شود",
  message: "فهرست خالی نقش‌ها نباید اعلان عمومی بسازد.",
  targetRoles: [],
}), /نقش‌های گیرنده/);
const customRoleNotice = inbox.create({
  dedupeKey: "test:custom-role",
  eventKey: "ORDER_REQUIRES_REVIEW",
  title: "اعلان برای مسئول انبار",
  message: "این اعلان فقط برای نقش سفارشی است.",
  targetRoles: ["WAREHOUSE_LEAD"],
});
assert.ok(customRoleNotice);
assert.equal(inbox.listForActor({ actorId: "warehouse-a", role: "WAREHOUSE_LEAD" }).unreadCount, 1);
assert.equal(inbox.listForActor({ actorId: "operator-a", role: "EDITOR" }).items.length, 1);

const repeated = inbox.create({
  dedupeKey: "test:order:1001",
  eventKey: "ORDER_REQUIRES_REVIEW",
  severity: "CRITICAL",
  title: "سفارش تکراری",
  message: "نباید اعلان دوم ساخته شود.",
  targetRoles: ["EDITOR"],
});
assert.equal((repeated as any).isNew, false);

// Read state belongs to each staff identity, not to the notification globally.
assert.equal(inbox.listForActor({ actorId: "operator-a", role: "EDITOR" }).unreadCount, 1);
assert.equal(inbox.listForActor({ actorId: "operator-b", role: "EDITOR" }).unreadCount, 1);
assert.equal(inbox.listForActor({ actorId: "finance-a", role: "PUBLISHER" }).items.length, 1);
assert.equal(inbox.listForActor({ actorId: "support-a", role: "SUPPORT_AGENT" }).items.length, 0);
assert.equal(inbox.markRead(created!.id, "operator-a", "EDITOR"), true);
assert.equal(inbox.listForActor({ actorId: "operator-a", role: "EDITOR" }).unreadCount, 0);
assert.equal(inbox.listForActor({ actorId: "operator-b", role: "EDITOR" }).unreadCount, 1);
assert.equal(inbox.markAllRead("operator-b", "EDITOR"), 1);
assert.equal(inbox.listForActor({ actorId: "operator-b", role: "EDITOR" }).unreadCount, 0);

// Delivery attempts are append-only, including identical retry attempt numbers.
inbox.recordDelivery({
  notificationId: created!.id,
  channel: "SMS",
  recipientMasked: "091*****89",
  provider: "SMS_IR",
  status: "FAILED",
  attemptCount: 1,
  errorMessage: "mock failure",
});
inbox.recordDelivery({
  notificationId: created!.id,
  channel: "SMS",
  recipientMasked: "091*****89",
  provider: "SMS_IR",
  status: "SENT",
  attemptCount: 1,
});
assert.equal(
  db.prepare("SELECT COUNT(*) AS count FROM admin_notification_deliveries WHERE notification_id = ? AND channel = 'SMS'").get(created!.id)?.count,
  2,
);

// Real provider integration is never contacted by this suite; the injected fetcher is deterministic.
let providerCalls = 0;
const capturedRecipients: string[] = [];
const mockedSms = new SmsEventTemplateService(db, async (input: RequestInfo | URL, init?: RequestInit) => {
  providerCalls += 1;
  const url = String(input);
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  capturedRecipients.push(String(body.mobile || body.recipient || ""));
  assert.ok(url.startsWith("https://api.sms.ir/"), "Mock must only observe the expected SMS.ir host.");
  return new Response(JSON.stringify({ status: 1, data: { messageId: `mock-${providerCalls}` } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
mockedSms.saveProviderCredentials("SMS_IR", { apiKey: "test-only-api-key", sender: "test-sender" }, "test-admin");
mockedSms.upsertBinding({
  eventKey: "PAYMENT_CONFIRMED",
  provider: "SMS_IR",
  templateId: "12345",
  templateType: "VERIFY",
  parameterNames: ["OrderNumber", "CustomerName", "Amount"],
  recipientType: "CUSTOMER",
  priority: 1,
  enabled: true,
}, "test-admin");
const sendInput = {
  eventKey: "PAYMENT_CONFIRMED",
  recipientType: "CUSTOMER" as const,
  recipient: "09123456789",
  parameters: { OrderNumber: "1001", CustomerName: "آزمایش", Amount: "250000" },
  dedupeKey: "test:payment-confirmed:once",
};
const sentOnce = await mockedSms.sendEvent(sendInput);
assert.equal(sentOnce.status, "SENT");
const sentAgain = await mockedSms.sendEvent(sendInput);
assert.equal(sentAgain.status, "ALREADY_SENT");
assert.equal(providerCalls, 1, "A sent SMS must not be sent twice for the same recipient/dedupe key.");
assert.equal(mockedSms.listDeliveryEvents(10).length, 1);

// SMS.ir must validate the provider body, not only HTTP 200.
const smsIrRejected = new SmsEventTemplateService(db, async () =>
  new Response(JSON.stringify({ status: 0, message: "شناسه الگو نامعتبر است", data: null }), {
    status: 200, headers: { "Content-Type": "application/json" },
  })
);
smsIrRejected.saveProviderCredentials("SMS_IR", { apiKey: "test-smsir-key", sender: "test" }, "test-admin");
smsIrRejected.upsertBinding({
  eventKey: "PAYMENT_FAILED",
  provider: "SMS_IR",
  templateId: "999999",
  templateType: "VERIFY",
  parameterNames: ["OrderNumber"],
  recipientType: "CUSTOMER",
  priority: 1,
  enabled: true,
}, "test-admin");
const smsIrRejectedResult = await smsIrRejected.sendEvent({
  eventKey: "PAYMENT_FAILED",
  recipientType: "CUSTOMER",
  recipient: "09123456789",
  parameters: { OrderNumber: "1003" },
  dedupeKey: "test:smsir:rejected",
});
assert.equal(smsIrRejectedResult.status, "FAILED");
assert.match(smsIrRejectedResult.error || "", /شناسه الگو نامعتبر است/);

// Kavenegar Lookup success response may return entries as a single object, not an array.
let kavenegarUrl = "";
const kavenegarSms = new SmsEventTemplateService(db, async (input: RequestInfo | URL) => {
  kavenegarUrl = String(input);
  return new Response(JSON.stringify({
    return: { status: 200, message: "تایید شد" },
    entries: { messageid: 554433, status: 5, statustext: "ارسال به مخابرات" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
});
kavenegarSms.saveProviderCredentials("KAVENEGAR", { apiKey: "test-kavenegar-key" }, "test-admin");
kavenegarSms.upsertBinding({
  eventKey: "CUSTOMER_ACCOUNT_CREATED",
  provider: "KAVENEGAR",
  templateId: "registerverify",
  templateType: "LOOKUP",
  parameterNames: ["OrderNumber"],
  recipientType: "CUSTOMER",
  priority: 1,
  enabled: true,
}, "test-admin");
const kavenegarResult = await kavenegarSms.sendEvent({
  eventKey: "CUSTOMER_ACCOUNT_CREATED",
  recipientType: "CUSTOMER",
  recipient: "09123456789",
  parameters: { OrderNumber: "1004" },
  dedupeKey: "test:kavenegar:lookup",
});
assert.equal(kavenegarResult.status, "SENT");
assert.equal(kavenegarResult.messageId, "554433");
assert.match(kavenegarUrl, /verify\/lookup\.json/);
assert.match(kavenegarUrl, /token=1004/);

// Role-targeted delivery must exclude unrelated recipients, even when SUPER_ADMIN is among target roles.
mockedSms.upsertBinding({
  eventKey: "ORDER_REQUIRES_REVIEW",
  provider: "SMS_IR",
  templateId: "12346",
  templateType: "VERIFY",
  parameterNames: ["EventLabel"],
  recipientType: "ADMIN",
  priority: 1,
  enabled: true,
}, "test-admin");
mockedSms.addAdminRecipient({ label: "اپراتور آزمون", phone: "09111111111", roles: ["EDITOR"] }, "test-admin");
mockedSms.addAdminRecipient({ label: "پشتیبان آزمون", phone: "09222222222", roles: ["SUPPORT_AGENT"] }, "test-admin");
const adminSends = await mockedSms.sendToAdminRoles({
  eventKey: "ORDER_REQUIRES_REVIEW",
  targetRoles: ["SUPER_ADMIN", "PUBLISHER", "EDITOR"],
  parameters: { EventLabel: "سفارش نیازمند بررسی" },
  dedupeKey: "test:admin-role-delivery",
});
assert.equal(adminSends.length, 1);
assert.deepEqual(capturedRecipients.slice(1), ["09111111111"]);
assert.equal(
  db.prepare("SELECT COUNT(*) AS count FROM sms_delivery_events WHERE dedupe_key LIKE ?").get("test:admin-role-delivery:ADMIN:%")?.count,
  1
);

// IPPanel adapter follows the current Edge Pattern contract and validates provider-level success.
let ipPanelRequest: { url: string; headers: HeadersInit; body: any } | null = null;
const ipPanelSms = new SmsEventTemplateService(db, async (input: RequestInfo | URL, init?: RequestInit) => {
  ipPanelRequest = {
    url: String(input),
    headers: init?.headers || {},
    body: typeof init?.body === "string" ? JSON.parse(init.body) : {},
  };
  return new Response(JSON.stringify({
    data: { message_outbox_ids: [987654321] },
    meta: { status: true, message: "انجام شد", message_code: "200-1" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
});
ipPanelSms.saveProviderCredentials("IPPANEL", { apiKey: "test-ip-panel-key", sender: "+983000505" }, "test-admin");
ipPanelSms.upsertBinding({
  eventKey: "ORDER_TRACKING_UPDATED",
  provider: "IPPANEL",
  templateId: "pattern-code-123",
  templateType: "PATTERN",
  parameterNames: ["OrderNumber", "TrackingCode"],
  recipientType: "CUSTOMER",
  priority: 1,
  enabled: true,
}, "test-admin");
const ipPanelResult = await ipPanelSms.sendEvent({
  eventKey: "ORDER_TRACKING_UPDATED",
  recipientType: "CUSTOMER",
  recipient: "09123456789",
  parameters: { OrderNumber: "1002", TrackingCode: "TRK-123" },
  dedupeKey: "test:ippanel:tracking:1",
});
assert.equal(ipPanelResult.status, "SENT");
assert.equal(ipPanelResult.messageId, "987654321");
assert.equal(ipPanelRequest?.url, "https://edge.ippanel.com/v1/api/send");
assert.equal((ipPanelRequest?.headers as Record<string, string>)?.Authorization, "test-ip-panel-key");
assert.deepEqual(ipPanelRequest?.body, {
  sending_type: "pattern",
  from_number: "+983000505",
  code: "pattern-code-123",
  recipients: ["+989123456789"],
  params: { OrderNumber: "1002", TrackingCode: "TRK-123" },
});

const ipPanelRejected = new SmsEventTemplateService(db, async () =>
  new Response(JSON.stringify({
    data: null, meta: { status: false, message: "الگو یافت نشد", message_code: "404-1" },
  }), { status: 200, headers: { "Content-Type": "application/json" } })
);
ipPanelRejected.saveProviderCredentials("IPPANEL", { apiKey: "test-ip-panel-key", sender: "+983000505" }, "test-admin");
ipPanelRejected.upsertBinding({
  eventKey: "ORDER_TRACKING_UPDATED",
  provider: "IPPANEL",
  templateId: "missing-pattern",
  templateType: "PATTERN",
  parameterNames: ["TrackingCode"],
  recipientType: "CUSTOMER",
  priority: 1,
  enabled: true,
}, "test-admin");
const ipPanelRejectedResult = await ipPanelRejected.sendEvent({
  eventKey: "ORDER_TRACKING_UPDATED",
  recipientType: "CUSTOMER",
  recipient: "09123456789",
  parameters: { TrackingCode: "TRK-404" },
  dedupeKey: "test:ippanel:tracking:rejected",
});
assert.equal(ipPanelRejectedResult.status, "FAILED");
assert.match(ipPanelRejectedResult.error || "", /الگو یافت نشد/);

// SMS bindings are provider-specific and keep one configuration per event/provider/recipient.
const lookup = sms.upsertBinding({
  eventKey: "ORDER_CREATED",
  provider: "KAVENEGAR",
  templateId: "order_created",
  templateType: "LOOKUP",
  parameterNames: ["orderNumber", "customerName"],
  recipientType: "CUSTOMER",
  priority: 10,
  enabled: true,
}, "test-admin");
assert.equal(lookup?.provider, "KAVENEGAR");
assert.equal(sms.hasEnabledBindings("ORDER_CREATED", "CUSTOMER"), true);
assert.equal(sms.hasEnabledBindings("ORDER_CREATED", "ADMIN"), false);
assert.throws(
  () => sms.upsertBinding({
    eventKey: "ORDER_CREATED",
    provider: "KAVENEGAR",
    templateId: "order_created",
    templateType: "PATTERN",
    parameterNames: [],
    recipientType: "CUSTOMER",
    enabled: true,
  }, "test-admin"),
  /نوع قالب/
);
assert.throws(
  () => sms.upsertBinding({
    eventKey: "ORDER_CREATED",
    provider: "KAVENEGAR",
    templateId: "order_created",
    templateType: "LOOKUP",
    parameterNames: ["a", "b", "c", "d"],
    recipientType: "CUSTOMER",
    enabled: true,
  }, "test-admin"),
  /حداکثر سه/
);
sms.upsertBinding({
  eventKey: "ORDER_CREATED",
  provider: "KAVENEGAR",
  templateId: "order_created",
  templateType: "LOOKUP",
  parameterNames: ["orderNumber", "customerName"],
  recipientType: "CUSTOMER",
  priority: 10,
  enabled: false,
}, "test-admin");
assert.equal(sms.hasEnabledBindings("ORDER_CREATED", "CUSTOMER"), false);
assert.equal(sms.listBindings().filter((binding) => binding.eventKey === "ORDER_CREATED").length, 1);
sms.addAdminRecipient({ label: "مسئول انبار آزمون", phone: "09333333333", roles: ["WAREHOUSE_LEAD"] }, "test-admin");
assert.throws(
  () => sms.addAdminRecipient({ label: "نقش جعلی", phone: "09444444444", roles: ["NOT_A_REAL_ROLE"] }, "test-admin"),
  /شناسه نقش گیرنده/
);
assert.ok(sms.listAdminRecipients().some((recipient) => recipient.roles.includes("WAREHOUSE_LEAD")));

db.close();
console.log("✅ Admin inbox role isolation, provider-specific templates, durable SMS claims, and mocked send tests passed.");
