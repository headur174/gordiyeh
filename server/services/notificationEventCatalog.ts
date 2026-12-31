/**
 * Canonical notification catalog.
 *
 * This registry describes supported business events and their delivery policy.
 * Producers must emit an event only after the corresponding business transition
 * has been persisted successfully. Marketing events are always consent-gated.
 */
export type NotificationChannel = "SMS" | "ADMIN_PANEL";
export type NotificationAudience = "CUSTOMER" | "ADMIN" | "BOTH";
export type NotificationCategory = "ACCOUNT" | "ORDER" | "PAYMENT" | "FULFILLMENT" | "REFUND" | "SUPPORT" | "INVENTORY" | "MARKETING" | "SECURITY";

export type NotificationEventKey =
  | "CUSTOMER_ACCOUNT_CREATED"
  | "CUSTOMER_PHONE_CHANGED"
  | "CUSTOMER_LOGIN_NEW_DEVICE"
  | "CUSTOMER_LOGIN_SUSPICIOUS"
  | "CUSTOMER_LOGOUT_ALL"
  | "ORDER_CREATED"
  | "ORDER_AWAITING_PAYMENT"
  | "PAYMENT_CONFIRMED"
  | "PAYMENT_FAILED"
  | "PAYMENT_CANCELLED"
  | "ORDER_REQUIRES_REVIEW"
  | "ORDER_CONFIRMED"
  | "ORDER_REJECTED"
  | "ORDER_FULFILLING"
  | "ORDER_STOCK_UNAVAILABLE"
  | "ORDER_CANCEL_REQUESTED"
  | "ORDER_CANCELLED"
  | "ORDER_SHIPPED"
  | "ORDER_TRACKING_UPDATED"
  | "ORDER_OUT_FOR_DELIVERY"
  | "ORDER_DELIVERY_DELAYED"
  | "ORDER_DELIVERED"
  | "ORDER_DELIVERY_FAILED"
  | "ORDER_RETURNED"
  | "REFUND_REQUESTED"
  | "REFUND_APPROVED"
  | "REFUND_REJECTED"
  | "REFUND_EXECUTED"
  | "REFUND_VERIFIED"
  | "REFUND_UPDATED"
  | "RETURN_REQUESTED"
  | "RETURN_RECEIVED"
  | "RETURN_APPROVED"
  | "RETURN_REJECTED"
  | "SUPPORT_TICKET_CREATED"
  | "SUPPORT_CUSTOMER_MESSAGE"
  | "SUPPORT_ADMIN_REPLY"
  | "SUPPORT_TICKET_CLOSED"
  | "INVENTORY_LOW"
  | "PRODUCT_BACK_IN_STOCK"
  | "CART_ABANDONED"
  | "MARKETING_CAMPAIGN";

export interface NotificationEventDefinition {
  key: NotificationEventKey;
  category: NotificationCategory;
  audience: NotificationAudience;
  labelFa: string;
  defaultEnabled: boolean;
  optional: boolean;
  marketingConsentRequired: boolean;
  descriptionFa: string;
}

const definitions: NotificationEventDefinition[] = [
  { key: "CUSTOMER_ACCOUNT_CREATED", category: "ACCOUNT", audience: "CUSTOMER", labelFa: "ایجاد حساب مشتری", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ایجاد حساب با OTP معتبر." },
  { key: "CUSTOMER_PHONE_CHANGED", category: "ACCOUNT", audience: "CUSTOMER", labelFa: "تغییر شماره موبایل", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تأیید مالکیت شماره جدید؛ اطلاع به شماره قبلی و جدید باید جداگانه انجام شود." },
  { key: "CUSTOMER_LOGIN_NEW_DEVICE", category: "SECURITY", audience: "CUSTOMER", labelFa: "ورود از دستگاه جدید", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "پس از احراز هویت موفق و تشخیص دستگاه ثبت‌نشده." },
  { key: "CUSTOMER_LOGIN_SUSPICIOUS", category: "SECURITY", audience: "CUSTOMER", labelFa: "ورود مشکوک", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "فقط بر اساس امتیاز ریسک چندسیگناله؛ تغییر IP به‌تنهایی کافی نیست." },
  { key: "CUSTOMER_LOGOUT_ALL", category: "SECURITY", audience: "CUSTOMER", labelFa: "خروج از همه دستگاه‌ها", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "پس از لغو موفق همه نشست‌های فعال." },
  { key: "ORDER_CREATED", category: "ORDER", audience: "BOTH", labelFa: "ثبت سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت قطعی سفارش." },
  { key: "ORDER_AWAITING_PAYMENT", category: "PAYMENT", audience: "CUSTOMER", labelFa: "در انتظار پرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ایجاد سفارش پرداخت‌نشده." },
  { key: "PAYMENT_CONFIRMED", category: "PAYMENT", audience: "BOTH", labelFa: "پرداخت موفق", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "فقط پس از تأیید معتبر درگاه یا تطبیق مالی." },
  { key: "PAYMENT_FAILED", category: "PAYMENT", audience: "CUSTOMER", labelFa: "پرداخت ناموفق", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از قطعی‌شدن نتیجه ناموفق." },
  { key: "PAYMENT_CANCELLED", category: "PAYMENT", audience: "CUSTOMER", labelFa: "لغو پرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از لغو قطعی تراکنش." },
  { key: "ORDER_REQUIRES_REVIEW", category: "ORDER", audience: "ADMIN", labelFa: "نیاز به بررسی سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "هنگام ورود سفارش به صف بررسی یا توقف ریسک." },
  { key: "ORDER_CONFIRMED", category: "ORDER", audience: "CUSTOMER", labelFa: "تأیید سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تأیید نهایی سفارش." },
  { key: "ORDER_REJECTED", category: "ORDER", audience: "BOTH", labelFa: "رد سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از رد سفارش توسط مدیر یا تأمین‌کننده." },
  { key: "ORDER_FULFILLING", category: "FULFILLMENT", audience: "CUSTOMER", labelFa: "شروع آماده‌سازی", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "پس از انتقال سفارش به مرحله آماده‌سازی." },
  { key: "ORDER_STOCK_UNAVAILABLE", category: "INVENTORY", audience: "BOTH", labelFa: "عدم موجودی یا تأمین", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تأیید نبود موجودی یا شکست تأمین." },
  { key: "ORDER_CANCEL_REQUESTED", category: "ORDER", audience: "ADMIN", labelFa: "درخواست لغو سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "هنگام ثبت درخواست مشتری." },
  { key: "ORDER_CANCELLED", category: "ORDER", audience: "CUSTOMER", labelFa: "لغو سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت قطعی لغو." },
  { key: "ORDER_SHIPPED", category: "FULFILLMENT", audience: "CUSTOMER", labelFa: "ارسال سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تحویل واقعی مرسوله به حامل." },
  { key: "ORDER_TRACKING_UPDATED", category: "FULFILLMENT", audience: "CUSTOMER", labelFa: "به‌روزرسانی رهگیری", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت یا تغییر کد رهگیری معتبر." },
  { key: "ORDER_OUT_FOR_DELIVERY", category: "FULFILLMENT", audience: "CUSTOMER", labelFa: "در مسیر تحویل", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "فقط در صورت دریافت وضعیت معتبر از حامل." },
  { key: "ORDER_DELIVERY_DELAYED", category: "FULFILLMENT", audience: "BOTH", labelFa: "تأخیر ارسال", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "پس از ثبت تأخیر معتبر یا عبور از SLA تعریف‌شده." },
  { key: "ORDER_DELIVERED", category: "FULFILLMENT", audience: "CUSTOMER", labelFa: "تحویل سفارش", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تأیید تحویل." },
  { key: "ORDER_DELIVERY_FAILED", category: "FULFILLMENT", audience: "BOTH", labelFa: "تحویل ناموفق", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت نتیجه ناموفق حامل." },
  { key: "ORDER_RETURNED", category: "FULFILLMENT", audience: "BOTH", labelFa: "مرجوع‌شدن مرسوله", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تأیید بازگشت مرسوله." },
  { key: "REFUND_REQUESTED", category: "REFUND", audience: "BOTH", labelFa: "درخواست بازپرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت درخواست بازپرداخت." },
  { key: "REFUND_APPROVED", category: "REFUND", audience: "CUSTOMER", labelFa: "تأیید بازپرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تصمیم تأیید." },
  { key: "REFUND_REJECTED", category: "REFUND", audience: "CUSTOMER", labelFa: "رد بازپرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تصمیم رد." },
  { key: "REFUND_EXECUTED", category: "REFUND", audience: "CUSTOMER", labelFa: "اجرای بازپرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت نتیجه اجرای بازپرداخت." },
  { key: "REFUND_VERIFIED", category: "REFUND", audience: "CUSTOMER", labelFa: "تأیید نهایی بازپرداخت", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تطبیق نهایی مالی." },
  { key: "REFUND_UPDATED", category: "REFUND", audience: "CUSTOMER", labelFa: "به‌روزرسانی عودت وجه", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "رویداد سازگاری برای تنظیمات قدیمی پیامک عودت وجه." },
  { key: "RETURN_REQUESTED", category: "REFUND", audience: "BOTH", labelFa: "درخواست مرجوعی کالا", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت درخواست مرجوعی." },
  { key: "RETURN_RECEIVED", category: "REFUND", audience: "CUSTOMER", labelFa: "دریافت کالای مرجوعی", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت دریافت فیزیکی کالا." },
  { key: "RETURN_APPROVED", category: "REFUND", audience: "CUSTOMER", labelFa: "تأیید مرجوعی", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از تأیید درخواست مرجوعی." },
  { key: "RETURN_REJECTED", category: "REFUND", audience: "CUSTOMER", labelFa: "رد مرجوعی", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از رد درخواست مرجوعی." },
  { key: "SUPPORT_TICKET_CREATED", category: "SUPPORT", audience: "BOTH", labelFa: "ثبت درخواست پشتیبانی", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ایجاد تیکت." },
  { key: "SUPPORT_CUSTOMER_MESSAGE", category: "SUPPORT", audience: "ADMIN", labelFa: "پیام جدید مشتری", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت پیام جدید مشتری." },
  { key: "SUPPORT_ADMIN_REPLY", category: "SUPPORT", audience: "CUSTOMER", labelFa: "پاسخ پشتیبانی", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "پس از ثبت پاسخ پشتیبان." },
  { key: "SUPPORT_TICKET_CLOSED", category: "SUPPORT", audience: "CUSTOMER", labelFa: "بسته‌شدن تیکت", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "پس از بسته‌شدن تیکت." },
  { key: "INVENTORY_LOW", category: "INVENTORY", audience: "ADMIN", labelFa: "هشدار موجودی کم", defaultEnabled: false, optional: true, marketingConsentRequired: false, descriptionFa: "هنگام عبور موجودی از آستانه تنظیم‌شده." },
  { key: "PRODUCT_BACK_IN_STOCK", category: "INVENTORY", audience: "CUSTOMER", labelFa: "موجودشدن مجدد کالا", defaultEnabled: true, optional: false, marketingConsentRequired: false, descriptionFa: "فقط برای درخواست‌کنندگان اطلاع‌رسانی موجودی." },
  { key: "CART_ABANDONED", category: "MARKETING", audience: "CUSTOMER", labelFa: "سبد خرید رهاشده", defaultEnabled: false, optional: true, marketingConsentRequired: true, descriptionFa: "پیام بازاریابی؛ فقط با رضایت صریح و پس از مهلت مشخص." },
  { key: "MARKETING_CAMPAIGN", category: "MARKETING", audience: "CUSTOMER", labelFa: "کمپین تبلیغاتی", defaultEnabled: false, optional: true, marketingConsentRequired: true, descriptionFa: "فقط برای مشتریان دارای رضایت فعال بازاریابی." },
];

export const NOTIFICATION_EVENT_CATALOG: readonly NotificationEventDefinition[] = Object.freeze(definitions);
export const NOTIFICATION_EVENT_KEYS = NOTIFICATION_EVENT_CATALOG.map((event) => event.key);
export const NOTIFICATION_EVENT_BY_KEY = new Map(NOTIFICATION_EVENT_CATALOG.map((event) => [event.key, event]));

export function getNotificationEventDefinition(key: string): NotificationEventDefinition | undefined {
  return NOTIFICATION_EVENT_BY_KEY.get(key as NotificationEventKey);
}

export function isMarketingNotification(key: string): boolean {
  return getNotificationEventDefinition(key)?.marketingConsentRequired === true;
}