import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { AdminNotificationService } from "./server/services/adminNotificationService";
import { SmsEventTemplateService } from "./server/services/smsEventTemplateService";
import { isSmsRecipientAssignedToAnyRole } from "./server/services/smsEventTemplateService";

assert.equal(isSmsRecipientAssignedToAnyRole(["OPERATOR"], ["SUPER_ADMIN", "ADMIN", "OPERATOR"]), true);
assert.equal(isSmsRecipientAssignedToAnyRole(["SUPPORT"], ["SUPER_ADMIN", "ADMIN", "OPERATOR"]), false);
assert.equal(isSmsRecipientAssignedToAnyRole(["ADMIN"], ["SUPER_ADMIN"]), false);
assert.equal(isSmsRecipientAssignedToAnyRole(["SUPER_ADMIN"], ["SUPER_ADMIN"]), true);

const db = new DatabaseSync(":memory:");
const inbox = new AdminNotificationService(db);
const sms = new SmsEventTemplateService(db);

// Notification creation is durable and deduplicated.
const created = inbox.create({
  dedupeKey: "test:order:1001",
  eventKey: "ORDER_REQUIRES_REVIEW",
  severity: "CRITICAL",
  title: "سفارش نیازمند بررسی",
  message: "یک سفارش در صف بررسی قرار گرفت.",
  targetRoles: ["ADMIN", "FINANCE"],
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
const repeated = inbox.create({
  dedupeKey: "test:order:1001",
  eventKey: "ORDER_REQUIRES_REVIEW",
  severity: "CRITICAL",
  title: "سفارش تکراری",
  message: "نباید اعلان دوم ساخته شود.",
  targetRoles: ["ADMIN"],
});
assert.equal((repeated as any).isNew, false);

// Read state belongs to each staff identity, not to the notification globally.
assert.equal(inbox.listForActor({ actorId: "operator-a", role: "ADMIN" }).unreadCount, 1);
assert.equal(inbox.listForActor({ actorId: "operator-b", role: "ADMIN" }).unreadCount, 1);
assert.equal(inbox.listForActor({ actorId: "finance-a", role: "FINANCE" }).items.length, 1);
assert.equal(inbox.listForActor({ actorId: "support-a", role: "SUPPORT" }).items.length, 0);
assert.equal(inbox.markRead(created!.id, "operator-a", "ADMIN"), true);
assert.equal(inbox.listForActor({ actorId: "operator-a", role: "ADMIN" }).unreadCount, 0);
assert.equal(inbox.listForActor({ actorId: "operator-b", role: "ADMIN" }).unreadCount, 1);
assert.equal(inbox.markAllRead("operator-b", "ADMIN"), 1);
assert.equal(inbox.listForActor({ actorId: "operator-b", role: "ADMIN" }).unreadCount, 0);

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
mockedSms.addAdminRecipient({ label: "اپراتور آزمون", phone: "09111111111", roles: ["OPERATOR"] }, "test-admin");
mockedSms.addAdminRecipient({ label: "پشتیبان آزمون", phone: "09222222222", roles: ["SUPPORT"] }, "test-admin");
const adminSends = await mockedSms.sendToAdminRoles({
  eventKey: "ORDER_REQUIRES_REVIEW",
  targetRoles: ["SUPER_ADMIN", "ADMIN", "OPERATOR"],
  parameters: { EventLabel: "سفارش نیازمند بررسی" },
  dedupeKey: "test:admin-role-delivery",
});
assert.equal(adminSends.length, 1);
assert.deepEqual(capturedRecipients.slice(1), ["09111111111"]);
assert.equal(mockedSms.listDeliveryEvents(10).length, 2);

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
assert.equal(sms.listBindings().length, 1);

db.close();
console.log("✅ Admin inbox role isolation, provider-specific templates, durable SMS claims, and mocked send tests passed.");
