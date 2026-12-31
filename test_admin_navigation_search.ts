import assert from "node:assert/strict";
import { filterAdminNavigationItems, normalizeAdminSearchText } from "./src/utils/adminNavigationSearch";

const items = [
  { id: "hybrid_ops", label: "عملیات سفارش هیبریدی", keywords: ["تاپین", "ارسال", "مرسوله"], category: "فروش و عملیات" },
  { id: "settings", label: "تنظیمات", keywords: ["پیامک", "قالب پیامک", "اتصال"], category: "تنظیمات" },
  { id: "catalog", label: "محصولات", keywords: ["کالا", "موجودی", "sku"], category: "فروش و عملیات" },
  { id: "security", label: "امنیت و دسترسی", keywords: ["کاربر", "نقش"], category: "سیستم" },
];

assert.equal(normalizeAdminSearchText("يک كالا ۱۲۳"), "یک کالا 123");
assert.deepEqual(filterAdminNavigationItems(items, "تاپین").map((item) => item.id), ["hybrid_ops"]);
assert.deepEqual(filterAdminNavigationItems(items, "قالب پیامک").map((item) => item.id), ["settings"]);
assert.deepEqual(filterAdminNavigationItems(items, "موجودی کالا").map((item) => item.id), ["catalog"]);
assert.equal(filterAdminNavigationItems(items, "چیزی که وجود ندارد").length, 0);
assert.equal(filterAdminNavigationItems(items, "").length, items.length);

console.log("✅ Admin navigation search normalization, keyword matching, and filtering passed.");
