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
console.log("✅ Admin inbox per-user read state, dedupe, and provider-specific SMS template tests passed.");
