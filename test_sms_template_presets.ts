import assert from "node:assert/strict";
import { NOTIFICATION_EVENT_CATALOG } from "./server/services/notificationEventCatalog";
import { getSmsTemplatePreset, SMS_TEMPLATE_PRESETS } from "./server/services/smsTemplatePresets";

assert.equal(Object.keys(SMS_TEMPLATE_PRESETS).length, NOTIFICATION_EVENT_CATALOG.length);
for (const event of NOTIFICATION_EVENT_CATALOG) {
  const customer = getSmsTemplatePreset(event.key, "CUSTOMER");
  const admin = getSmsTemplatePreset(event.key, "ADMIN");
  assert.ok(customer, "متن آماده مشتری برای " + event.key + " ثبت نشده است.");
  assert.ok(admin, "متن آماده مدیر برای " + event.key + " ثبت نشده است.");
  assert.ok(customer.templateTextFa.trim().length > 20, event.key + ": متن مشتری خیلی کوتاه است.");
  assert.ok(admin.templateTextFa.trim().length > 20, event.key + ": متن مدیریتی خیلی کوتاه است.");
  assert.ok(customer.templateTextFa.includes("فروشگاه") || customer.templateTextFa.includes("گُردیه"), event.key + ": متن فارسی آماده ناقص است.");
  assert.ok(customer.parameterNames.length > 0 && customer.parameterNames.length <= 3, event.key + ": تعداد پارامترها باید بین ۱ تا ۳ باشد.");
  assert.deepEqual(Object.keys(customer.exampleParameters), customer.parameterNames);
  assert.ok(Object.values(customer.exampleParameters).every((value) => value.trim().length > 0));
}
assert.ok(getSmsTemplatePreset("REFUND_UPDATED", "CUSTOMER"));

console.log("✅ " + NOTIFICATION_EVENT_CATALOG.length + " Persian SMS event templates and examples passed coverage checks.");
