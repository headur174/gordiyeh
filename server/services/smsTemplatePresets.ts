import type { NotificationEventKey } from "./notificationEventCatalog";

export interface SmsTemplatePreset {
  parameterNames: string[];
  exampleParameters: Record<string, string>;
  customerText: string;
  adminText: string;
}

const EXAMPLE_VALUES: Record<string, string> = {
  EventLabel: "به‌روزرسانی سفارش",
  OrderNumber: "GD-1405-1001",
  CustomerName: "مشتری نمونه",
  Amount: "۱٬۲۵۰٬۰۰۰",
  CarrierName: "شرکت حمل‌ونقل نمونه",
  TrackingCode: "1234567890",
  RefundStatus: "در انتظار بررسی",
  ProductName: "محصول نمونه",
  Sku: "GD-SKU-01",
  StockQuantity: "۳",
  Status: "در حال انجام",
};

const definePreset = (
  parameterNames: string[],
  customerText: string,
  adminText = customerText
): SmsTemplatePreset => ({
  parameterNames,
  exampleParameters: Object.fromEntries(
    parameterNames.map((name) => [name, EXAMPLE_VALUES[name] || "نمونه"])
  ),
  customerText,
  adminText,
});

/**
 * Ready-to-copy Persian message bodies for every registered notification event.
 * Placeholders use the canonical parameter names consumed by buildNotificationTemplateParameters.
 * Provider-specific placeholder syntax must be adapted in the provider's own template editor.
 */
export const SMS_TEMPLATE_PRESETS: Record<NotificationEventKey, SmsTemplatePreset> = {
  CUSTOMER_ACCOUNT_CREATED: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، حساب کاربری شما با موفقیت ایجاد شد.",
    "گُردیه | حساب کاربری مشتری جدید ایجاد شد: #CustomerName#."
  ),
  CUSTOMER_PHONE_CHANGED: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، شماره موبایل حساب شما تغییر کرد. اگر این کار را انجام نداده‌اید با پشتیبانی تماس بگیرید.",
    "گُردیه | شماره موبایل حساب مشتری #CustomerName# تغییر کرده است."
  ),
  CUSTOMER_LOGIN_NEW_DEVICE: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، ورود جدیدی از دستگاهی که قبلاً استفاده نکرده‌اید انجام شد. اگر شما نبودید، از همه دستگاه‌ها خارج شوید.",
    "گُردیه | ورود از دستگاه جدید برای حساب #CustomerName# شناسایی شد."
  ),
  CUSTOMER_LOGIN_SUSPICIOUS: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، یک ورود غیرمعمول به حساب شما شناسایی شد. اگر متعلق به شما نیست، از همه دستگاه‌ها خارج شوید.",
    "گُردیه | هشدار ورود مشکوک برای حساب #CustomerName#."
  ),
  CUSTOMER_LOGOUT_ALL: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، خروج از همه دستگاه‌های حساب شما با موفقیت انجام شد.",
    "گُردیه | نشست‌های فعال حساب #CustomerName# لغو شد."
  ),
  ORDER_CREATED: definePreset(
    ["OrderNumber", "CustomerName", "Amount"],
    "فروشگاه گُردیه | #CustomerName# عزیز، سفارش #OrderNumber# به مبلغ #Amount# تومان ثبت شد. پس از تأیید پرداخت، سفارش پردازش می‌شود.",
    "گُردیه | سفارش #OrderNumber# به مبلغ #Amount# ثبت شد."
  ),
  ORDER_AWAITING_PAYMENT: definePreset(
    ["OrderNumber", "CustomerName", "Amount"],
    "فروشگاه گُردیه | #CustomerName# عزیز، سفارش #OrderNumber# در انتظار پرداخت به مبلغ #Amount# تومان است.",
    "گُردیه | سفارش #OrderNumber# هنوز پرداخت نشده است."
  ),
  PAYMENT_CONFIRMED: definePreset(
    ["OrderNumber", "CustomerName", "Amount"],
    "فروشگاه گُردیه | #CustomerName# عزیز، پرداخت سفارش #OrderNumber# به مبلغ #Amount# تومان تأیید شد.",
    "گُردیه | پرداخت سفارش #OrderNumber# با مبلغ #Amount# تأیید شد."
  ),
  PAYMENT_FAILED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، پرداخت سفارش #OrderNumber# ناموفق بود. اگر مبلغی کسر شده، پیش از پرداخت مجدد با پشتیبانی تماس بگیرید.",
    "گُردیه | پرداخت سفارش #OrderNumber# ناموفق بود؛ وضعیت: #Status#."
  ),
  PAYMENT_CANCELLED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، پرداخت سفارش #OrderNumber# لغو شد و سفارش پرداخت‌شده محسوب نمی‌شود.",
    "گُردیه | پرداخت سفارش #OrderNumber# لغو شد."
  ),
  ORDER_REQUIRES_REVIEW: definePreset(
    ["EventLabel", "OrderNumber", "Amount"],
    "فروشگاه گُردیه | سفارش #OrderNumber# نیازمند بررسی تیم پشتیبانی است.",
    "گُردیه | #EventLabel#؛ سفارش #OrderNumber# با مبلغ #Amount# در صف بررسی است."
  ),
  ORDER_CONFIRMED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، سفارش #OrderNumber# پس از بررسی تأمین‌کننده تأیید شد.",
    "گُردیه | سفارش #OrderNumber# تأیید شد."
  ),
  ORDER_REJECTED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، سفارش #OrderNumber# تأیید نشد. برای پیگیری با پشتیبانی تماس بگیرید.",
    "گُردیه | سفارش #OrderNumber# رد شد؛ وضعیت: #Status#."
  ),
  ORDER_FULFILLING: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، آماده‌سازی سفارش #OrderNumber# آغاز شد.",
    "گُردیه | آماده‌سازی سفارش #OrderNumber# شروع شد."
  ),
  ORDER_STOCK_UNAVAILABLE: definePreset(
    ["ProductName", "Sku", "StockQuantity"],
    "فروشگاه گُردیه | تأمین #ProductName# با شناسه #Sku# با مشکل موجودی روبه‌رو شده است. پشتیبانی موضوع را پیگیری می‌کند.",
    "گُردیه | موجودی کالای #ProductName# (کد #Sku#) به #StockQuantity# رسیده است؛ بررسی تأمین لازم است."
  ),
  ORDER_CANCEL_REQUESTED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، درخواست لغو سفارش #OrderNumber# ثبت شد و در حال بررسی است.",
    "گُردیه | درخواست لغو سفارش #OrderNumber# دریافت شد."
  ),
  ORDER_CANCELLED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، لغو سفارش #OrderNumber# ثبت شد.",
    "گُردیه | سفارش #OrderNumber# لغو شد."
  ),
  ORDER_SHIPPED: definePreset(
    ["OrderNumber", "CarrierName", "TrackingCode"],
    "فروشگاه گُردیه | سفارش #OrderNumber# از طریق #CarrierName# ارسال شد. کد رهگیری: #TrackingCode#",
    "گُردیه | سفارش #OrderNumber# به #CarrierName# تحویل شد. کد رهگیری: #TrackingCode#"
  ),
  ORDER_TRACKING_UPDATED: definePreset(
    ["OrderNumber", "CarrierName", "TrackingCode"],
    "فروشگاه گُردیه | کد رهگیری سفارش #OrderNumber# به‌روزرسانی شد: #TrackingCode#",
    "گُردیه | کد رهگیری سفارش #OrderNumber# ثبت یا اصلاح شد: #TrackingCode#"
  ),
  ORDER_OUT_FOR_DELIVERY: definePreset(
    ["OrderNumber", "CarrierName", "TrackingCode"],
    "فروشگاه گُردیه | سفارش #OrderNumber# با #CarrierName# در مسیر تحویل است. کد رهگیری: #TrackingCode#",
    "گُردیه | مرسوله سفارش #OrderNumber# برای تحویل به گیرنده ارسال شده است."
  ),
  ORDER_DELIVERY_DELAYED: definePreset(
    ["OrderNumber", "CarrierName", "Status"],
    "فروشگاه گُردیه | ارسال سفارش #OrderNumber# با #CarrierName# با تأخیر روبه‌رو شده است. وضعیت: #Status#",
    "گُردیه | سفارش #OrderNumber# با تأخیر در ارسال مواجه شده است."
  ),
  ORDER_DELIVERED: definePreset(
    ["OrderNumber", "CustomerName", "Status"],
    "فروشگاه گُردیه | #CustomerName# عزیز، تحویل سفارش #OrderNumber# ثبت شد. از خرید شما سپاسگزاریم.",
    "گُردیه | تحویل سفارش #OrderNumber# تأیید شد."
  ),
  ORDER_DELIVERY_FAILED: definePreset(
    ["OrderNumber", "CarrierName", "TrackingCode"],
    "فروشگاه گُردیه | تحویل سفارش #OrderNumber# ناموفق بود. برای هماهنگی با پشتیبانی تماس بگیرید.",
    "گُردیه | تحویل سفارش #OrderNumber# توسط #CarrierName# ناموفق بود؛ رهگیری: #TrackingCode#."
  ),
  ORDER_RETURNED: definePreset(
    ["OrderNumber", "Status"],
    "فروشگاه گُردیه | مرسوله سفارش #OrderNumber# بازگشت خورده است. وضعیت پیگیری: #Status#",
    "گُردیه | مرجوعی مرسوله سفارش #OrderNumber# ثبت شد."
  ),
  REFUND_REQUESTED: definePreset(
    ["OrderNumber", "RefundStatus", "Amount"],
    "فروشگاه گُردیه | درخواست بازپرداخت سفارش #OrderNumber# ثبت شد. مبلغ: #Amount# تومان. وضعیت: #RefundStatus#",
    "گُردیه | درخواست بازپرداخت سفارش #OrderNumber# ثبت شد؛ مبلغ #Amount# تومان."
  ),
  REFUND_APPROVED: definePreset(
    ["OrderNumber", "RefundStatus", "Amount"],
    "فروشگاه گُردیه | بازپرداخت سفارش #OrderNumber# تأیید شد. مبلغ: #Amount# تومان.",
    "گُردیه | بازپرداخت سفارش #OrderNumber# تأیید شد؛ #RefundStatus#."
  ),
  REFUND_REJECTED: definePreset(
    ["OrderNumber", "RefundStatus", "Amount"],
    "فروشگاه گُردیه | درخواست بازپرداخت سفارش #OrderNumber# تأیید نشد. برای جزئیات با پشتیبانی تماس بگیرید.",
    "گُردیه | درخواست بازپرداخت سفارش #OrderNumber# رد شد؛ #RefundStatus#."
  ),
  REFUND_EXECUTED: definePreset(
    ["OrderNumber", "RefundStatus", "Amount"],
    "فروشگاه گُردیه | بازپرداخت سفارش #OrderNumber# به مبلغ #Amount# تومان اجرا شد.",
    "گُردیه | بازپرداخت سفارش #OrderNumber# اجرا شد؛ #RefundStatus#."
  ),
  REFUND_VERIFIED: definePreset(
    ["OrderNumber", "RefundStatus", "Amount"],
    "فروشگاه گُردیه | بازپرداخت سفارش #OrderNumber# به مبلغ #Amount# تومان نهایی و تأیید شد.",
    "گُردیه | بازپرداخت سفارش #OrderNumber# تطبیق نهایی شد."
  ),
  REFUND_UPDATED: definePreset(
    ["OrderNumber", "RefundStatus", "Amount"],
    "فروشگاه گُردیه | وضعیت بازپرداخت سفارش #OrderNumber# به‌روزرسانی شد: #RefundStatus#",
    "گُردیه | وضعیت عودت وجه سفارش #OrderNumber# تغییر کرد: #RefundStatus#."
  ),
  RETURN_REQUESTED: definePreset(
    ["OrderNumber", "RefundStatus"],
    "فروشگاه گُردیه | درخواست مرجوعی سفارش #OrderNumber# ثبت شد. وضعیت: #RefundStatus#",
    "گُردیه | درخواست مرجوعی سفارش #OrderNumber# ثبت شد."
  ),
  RETURN_RECEIVED: definePreset(
    ["OrderNumber", "RefundStatus"],
    "فروشگاه گُردیه | کالای مرجوعی سفارش #OrderNumber# دریافت شد. نتیجه بررسی اطلاع‌رسانی می‌شود.",
    "گُردیه | کالای مرجوعی سفارش #OrderNumber# دریافت شد."
  ),
  RETURN_APPROVED: definePreset(
    ["OrderNumber", "RefundStatus"],
    "فروشگاه گُردیه | درخواست مرجوعی سفارش #OrderNumber# تأیید شد.",
    "گُردیه | مرجوعی سفارش #OrderNumber# تأیید شد."
  ),
  RETURN_REJECTED: definePreset(
    ["OrderNumber", "RefundStatus"],
    "فروشگاه گُردیه | درخواست مرجوعی سفارش #OrderNumber# تأیید نشد. برای جزئیات با پشتیبانی تماس بگیرید.",
    "گُردیه | مرجوعی سفارش #OrderNumber# رد شد؛ #RefundStatus#."
  ),
  SUPPORT_TICKET_CREATED: definePreset(
    ["OrderNumber", "CustomerName"],
    "فروشگاه گُردیه | #CustomerName# عزیز، درخواست پشتیبانی شما با شماره #OrderNumber# ثبت شد.",
    "گُردیه | تیکت جدید #OrderNumber# از مشتری #CustomerName# ثبت شد."
  ),
  SUPPORT_CUSTOMER_MESSAGE: definePreset(
    ["OrderNumber", "CustomerName", "EventLabel"],
    "گُردیه | پیام جدید مشتری درباره تیکت #OrderNumber# دریافت شد.",
    "گُردیه | #CustomerName# برای تیکت #OrderNumber# پیام جدید فرستاده است."
  ),
  SUPPORT_ADMIN_REPLY: definePreset(
    ["OrderNumber", "CustomerName"],
    "فروشگاه گُردیه | #CustomerName# عزیز، پاسخ جدیدی برای تیکت #OrderNumber# ثبت شده است.",
    "گُردیه | پاسخ پشتیبانی برای تیکت #OrderNumber# ثبت شد."
  ),
  SUPPORT_TICKET_CLOSED: definePreset(
    ["OrderNumber", "CustomerName"],
    "فروشگاه گُردیه | #CustomerName# عزیز، تیکت پشتیبانی #OrderNumber# بسته شد.",
    "گُردیه | تیکت #OrderNumber# بسته شد."
  ),
  INVENTORY_LOW: definePreset(
    ["ProductName", "Sku", "StockQuantity"],
    "فروشگاه گُردیه | موجودی #ProductName# با کد #Sku# به #StockQuantity# عدد رسیده است.",
    "گُردیه | هشدار موجودی کم: #ProductName#، کد #Sku#، موجودی #StockQuantity#."
  ),
  PRODUCT_BACK_IN_STOCK: definePreset(
    ["ProductName", "Sku"],
    "فروشگاه گُردیه | کالای #ProductName# با کد #Sku# دوباره موجود شد.",
    "گُردیه | کالای #ProductName# با کد #Sku# دوباره موجود شد."
  ),
  CART_ABANDONED: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، کالاهای انتخابی شما هنوز در سبد خریدتان هستند. در صورت تمایل خریدتان را تکمیل کنید.",
    "گُردیه | پیام پیگیری سبد خرید رهاشده برای #CustomerName#."
  ),
  MARKETING_CAMPAIGN: definePreset(
    ["CustomerName", "EventLabel"],
    "فروشگاه گُردیه | #CustomerName# عزیز، #EventLabel#؛ پیشنهادهای تازه گُردیه را ببینید.",
    "گُردیه | کمپین پیامکی برای #CustomerName# آماده ارسال است."
  ),
};

export function getSmsTemplatePreset(
  eventKey: string,
  recipientType: "CUSTOMER" | "ADMIN" = "CUSTOMER"
): (SmsTemplatePreset & { templateTextFa: string }) | undefined {
  const preset = SMS_TEMPLATE_PRESETS[eventKey as NotificationEventKey];
  if (!preset) return undefined;
  return {
    ...preset,
    parameterNames: [...preset.parameterNames],
    exampleParameters: { ...preset.exampleParameters },
    templateTextFa: recipientType === "ADMIN" ? preset.adminText : preset.customerText,
  };
}
