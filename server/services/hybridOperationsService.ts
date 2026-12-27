import { CommerceDB } from "../db";
import { getPaymentGatewayPublicStatus } from "./paymentGatewayService";
import { getSmsGatewayPublicStatus, sendTransactionalSms } from "./smsService";
import type { SmsTemplateEventKey } from "./smsService";
import { eventBus } from "../core/eventBus";
import { getNotificationEventDefinition, type NotificationEventKey } from "./notificationEventCatalog";
import { AdminNotificationService } from "./adminNotificationService";

const adminNotificationService = new AdminNotificationService(CommerceDB.getRawDb());

export type NotificationEventType = NotificationEventKey | "REFUND_UPDATED" | "MANUAL_MESSAGE";

export function buildCustomerOrderMessage(params: {
  eventType: string;
  orderNumber: string;
  customerName?: string;
  totalAmount?: number;
  carrierName?: string;
  trackingCode?: string;
  refundStatus?: string;
  productTitle?: string;
  stockQuantity?: number;
  customMessage?: string;
}): string {
  const name = params.customerName ? `${params.customerName} عزیز، ` : "";
  const ord = params.orderNumber;
  const amountFa = Number(params.totalAmount || 0).toLocaleString("fa-IR");

  if (params.customMessage && params.customMessage.trim()) {
    return params.customMessage.trim();
  }

  switch (params.eventType) {
    case "CUSTOMER_LOGIN_NEW_DEVICE":
      return "فروشگاه گُردیه | ورود جدیدی به حساب شما از دستگاهی که قبلاً استفاده نشده بود انجام شد. اگر شما نبودید، رمز یک‌بارمصرف را در اختیار کسی نگذارید و از همه دستگاه‌ها خارج شوید.";
    case "CUSTOMER_LOGIN_SUSPICIOUS":
      return "فروشگاه گُردیه | یک ورود غیرمعمول به حساب شما شناسایی شد. اگر این ورود متعلق به شما نیست، از همه دستگاه‌ها خارج شوید.";
    case "CUSTOMER_ACCOUNT_CREATED":
      return "فروشگاه گُردیه | " + name + "حساب کاربری شما با موفقیت ایجاد شد.";
    case "CUSTOMER_LOGOUT_ALL":
      return "فروشگاه گُردیه | خروج از همه دستگاه‌های حساب شما با موفقیت انجام شد.";
    case "SUPPORT_TICKET_CREATED":
      return "فروشگاه گُردیه | " + name + "درخواست پشتیبانی شما با شماره تیکت " + ord + " ثبت شد.";
    case "SUPPORT_ADMIN_REPLY":
      return "فروشگاه گُردیه | " + name + "پاسخ جدیدی برای تیکت " + ord + " ثبت شده است.";
    case "SUPPORT_TICKET_CLOSED":
      return "فروشگاه گُردیه | " + name + "تیکت پشتیبانی " + ord + " بسته شد.";
    case "PAYMENT_FAILED":
      return "فروشگاه گُردیه | " + name + "پرداخت سفارش " + ord + " ناموفق بود. اگر مبلغی از حساب شما کسر شده، پیش از پرداخت مجدد با پشتیبانی تماس بگیرید.";
    case "PAYMENT_CANCELLED":
      return "فروشگاه گُردیه | " + name + "پرداخت سفارش " + ord + " لغو شد و سفارش پرداخت‌شده محسوب نمی‌شود.";
    case "ORDER_CONFIRMED":
      return "فروشگاه گُردیه | " + name + "سفارش " + ord + " پس از بررسی تامین‌کننده تایید شد.";
    case "ORDER_STOCK_UNAVAILABLE":
      return "فروشگاه گُردیه | " + name + "تامین کالا برای سفارش " + ord + " با مشکل موجودی روبه‌رو شده است؛ پشتیبانی موضوع را پیگیری می‌کند.";
    case "ORDER_CANCELLED":
      return "فروشگاه گُردیه | " + name + "لغو سفارش " + ord + " ثبت شد.";
    case "ORDER_FULFILLING":
      return "فروشگاه گُردیه | " + name + "آماده‌سازی سفارش " + ord + " آغاز شد.";
    case "ORDER_CREATED":
      return `فروشگاه گُردیه | ${name}سفارش ${ord} به مبلغ ${amountFa} تومان ثبت شد و پس از تایید پرداخت، پردازش و هماهنگی ارسال انجام می‌شود.`;
    case "PAYMENT_CONFIRMED":
      return `فروشگاه گُردیه | ${name}پرداخت سفارش ${ord} با موفقیت تایید شد. تیم تامین و ارسال در حال آماده‌سازی مرسوله شماست.`;
    case "ORDER_SHIPPED":
      return `فروشگاه گُردیه | ${name}سفارش ${ord} از طریق ${params.carrierName || "شرکت حمل‌ونقل"} ارسال شد.${params.trackingCode ? ` کد رهگیری پستی: ${params.trackingCode}` : ""}`;
    case "ORDER_DELIVERED":
      return `فروشگاه گُردیه | ${name}تحویل سفارش ${ord} ثبت شد. از خرید شما سپاسگزاریم.`;
    case "REFUND_UPDATED":
    case "REFUND_REQUESTED":
    case "REFUND_APPROVED":
    case "REFUND_REJECTED":
    case "REFUND_EXECUTED":
    case "REFUND_VERIFIED":
      return `فروشگاه گُردیه | ${name}وضعیت بازپرداخت سفارش ${ord}: ${params.refundStatus || getNotificationEventDefinition(params.eventType)?.labelFa || "به‌روزرسانی‌شده"}.`;
    default:
      return `فروشگاه گُردیه | ${name}${getNotificationEventDefinition(params.eventType)?.labelFa || "اطلاع‌رسانی درباره سفارش"}؛ شماره سفارش ${ord}.`;
  }
}

export async function dispatchHybridNotification(params: {
  orderId: string;
  orderNumber: string;
  eventType: string;
  recipientPhone?: string;
  customerName?: string;
  totalAmount?: number;
  carrierName?: string;
  trackingCode?: string;
  refundStatus?: string;
  productTitle?: string;
  stockQuantity?: number;
  customMessage?: string;
  dedupeKeyOverride?: string;
  forceRetry?: boolean;
}) {
  const eventDefinition = getNotificationEventDefinition(params.eventType);
  const baseKey = params.dedupeKeyOverride || `${params.orderId}:${params.eventType}`;
  const adminPanelKey = `${baseKey}:ADMIN_PANEL`;
  const adminSmsKey = `${baseKey}:ADMIN_SMS`;

  try {
    if (eventDefinition) {
      const eventSettings = getSmsGatewayPublicStatus().eventEnabled || {};
      const enabled = eventSettings[eventDefinition.key] ?? eventDefinition.defaultEnabled;
      if (!enabled) {
        return { notification: null, duplicatePrevented: false, skipped: true, reason: "EVENT_DISABLED" };
      }
    }
    if (eventDefinition?.marketingConsentRequired) {
      const consentPhone = String(params.recipientPhone || "").trim();
      if (!consentPhone || !CommerceDB.hasMarketingSmsConsent(consentPhone)) {
        return { notification: null, duplicatePrevented: false, skipped: true, reason: "MARKETING_CONSENT_REQUIRED" };
      }
    }

    const audience = eventDefinition?.audience || "CUSTOMER";
    const isAdminAudience = audience === "ADMIN" || audience === "BOTH";
    const isCustomerAudience = audience === "CUSTOMER" || audience === "BOTH";
    const adminPhone = isAdminAudience ? getSmsGatewayPublicStatus().adminPhone : "";
    const adminPanelPrior = isAdminAudience ? CommerceDB.getOrderNotificationByDedupeKey(adminPanelKey) : null;
    const adminSmsPrior = adminPhone ? CommerceDB.getOrderNotificationByDedupeKey(adminSmsKey) : null;
    const customerPrior = isCustomerAudience ? CommerceDB.getOrderNotificationByDedupeKey(baseKey) : null;

    const adminLabel = eventDefinition?.labelFa || "رخداد عملیاتی";
    const safeOrderNumber = String(params.orderNumber || "").slice(0, 40);
    const productTitleFromMessage = String(params.customMessage || "").match(/کالای «([^»]+)»/)?.[1] || "";
    const stockQuantityFromMessage = String(params.customMessage || "").match(/به (\d+) عدد رسید/)?.[1] || "";
    const adminMessage = String(params.customMessage || ("گُردیه | " + adminLabel + (safeOrderNumber && safeOrderNumber !== "-" ? " | سفارش #" + safeOrderNumber : ""))).slice(0, 500);

    if (isAdminAudience) {
      const eventCategory = eventDefinition?.category || "ORDER";
      const targetRoles = eventCategory === "PAYMENT" || eventCategory === "REFUND"
        ? ["SUPER_ADMIN", "ADMIN", "FINANCE"]
        : eventCategory === "SUPPORT"
          ? ["SUPER_ADMIN", "ADMIN", "SUPPORT"]
          : eventCategory === "INVENTORY"
            ? ["SUPER_ADMIN", "ADMIN", "OPERATOR"]
            : ["SUPER_ADMIN", "ADMIN", "OPERATOR"];
      const severity = ["PAYMENT_FAILED", "ORDER_REQUIRES_REVIEW", "ORDER_STOCK_UNAVAILABLE", "ORDER_DELIVERY_FAILED"].includes(params.eventType)
        ? "CRITICAL" as const
        : ["REFUND_REQUESTED", "RETURN_REQUESTED", "SUPPORT_CUSTOMER_MESSAGE"].includes(params.eventType)
          ? "WARNING" as const
          : ["PAYMENT_CONFIRMED", "ORDER_DELIVERED"].includes(params.eventType)
            ? "SUCCESS" as const
            : "INFO" as const;
      const inboxEntry = adminNotificationService.create({
        dedupeKey: `admin-inbox:${adminPanelKey}`,
        eventKey: params.eventType,
        severity,
        title: adminLabel,
        message: adminMessage,
        entityType: params.orderId && params.orderId !== "system" ? "ORDER" : "SYSTEM",
        entityId: params.orderId || "system",
        targetRoles: targetRoles as any,
        route: params.orderId && params.orderId !== "system" ? "/admin/orders" : "/admin/operations",
        createdBy: "system",
      });
      if (inboxEntry?.isNew) {
        adminNotificationService.recordDelivery({
          notificationId: inboxEntry.id,
          channel: "PANEL",
          status: "SENT",
          provider: "INTERNAL_INBOX",
          attemptCount: 1,
        });
      }
      if (!adminPanelPrior) {
      CommerceDB.upsertOrderNotification({
        dedupeKey: adminPanelKey,
        orderId: params.orderId || "system",
        orderNumber: params.orderNumber || "-",
        eventType: params.eventType,
        channel: "ADMIN_PANEL",
        mode: "AUTOMATIC",
        messageText: adminMessage,
        status: "UNREAD",
        attemptCount: 0,
      });
      if (params.eventType !== "ORDER_REQUIRES_REVIEW") {
        eventBus.publish("supervisor:alert", {
          id: "notification_" + adminPanelKey,
          dedupeKey: "notification:" + adminPanelKey,
          category: eventDefinition?.category === "ORDER" ? "HIGH_RISK_ORDER" : "SYSTEM",
          severity: "WARNING",
          title: adminLabel,
          message: adminMessage,
          timestamp: new Date().toISOString(),
        });
      }
      }
      if (adminPhone && (!adminSmsPrior || (adminSmsPrior.status !== "SENT" && adminSmsPrior.status !== "MANUALLY_SENT") || params.forceRetry)) {
        const adminParams = params.eventType === "INVENTORY_LOW"
          ? [
              { name: "ProductName", value: String(params.productTitle || productTitleFromMessage || adminLabel) },
              { name: "Sku", value: safeOrderNumber },
              { name: "StockQuantity", value: String(params.stockQuantity ?? stockQuantityFromMessage) },
            ]
          : params.eventType === "ORDER_SHIPPED"
          ? [
              { name: "OrderNumber", value: safeOrderNumber },
              { name: "CustomerName", value: String(params.customerName || "مشتری") },
              { name: "CarrierName", value: String(params.carrierName || "شرکت حمل‌ونقل") },
              { name: "TrackingCode", value: String(params.trackingCode || "در انتظار ثبت") },
            ]
          : params.eventType === "ORDER_DELIVERED"
            ? [
                { name: "OrderNumber", value: safeOrderNumber },
                { name: "CustomerName", value: String(params.customerName || "مشتری") },
              ]
            : params.eventType === "REFUND_UPDATED"
              ? [
                  { name: "OrderNumber", value: safeOrderNumber },
                  { name: "CustomerName", value: String(params.customerName || "مشتری") },
                  { name: "RefundStatus", value: String(params.refundStatus || "به‌روزرسانی‌شده") },
                ]
              : params.eventType === "ORDER_CREATED" || params.eventType === "PAYMENT_CONFIRMED"
                ? [
                    { name: "OrderNumber", value: safeOrderNumber },
                    { name: "CustomerName", value: String(params.customerName || "مشتری") },
                    { name: "Amount", value: Number(params.totalAmount || 0).toLocaleString("fa-IR") },
                  ]
                : [
                    { name: "EventLabel", value: adminLabel },
                    { name: "OrderNumber", value: safeOrderNumber },
                    { name: "CustomerName", value: String(params.customerName || "مشتری") },
                    { name: "Amount", value: Number(params.totalAmount || 0).toLocaleString("fa-IR") },
                    { name: "Status", value: String(params.refundStatus || "") },
                    { name: "TrackingCode", value: String(params.trackingCode || "") },
                  ];
        const adminResult = await sendTransactionalSms(adminPhone, adminMessage, {
          eventType: eventDefinition?.key as SmsTemplateEventKey | undefined,
          parameters: adminParams,
        });
        CommerceDB.upsertOrderNotification({
          dedupeKey: adminSmsKey,
          orderId: params.orderId || "system",
          orderNumber: params.orderNumber || "-",
          eventType: params.eventType,
          channel: "SMS",
          mode: "AUTOMATIC",
          recipientPhone: adminPhone,
          messageText: adminMessage,
          status: adminResult.ok ? "SENT" : adminResult.code === "SMS_PROVIDER_NOT_CONFIGURED" ? "MANUAL_REQUIRED" : "FAILED",
          provider: adminResult.provider,
          providerMessageId: adminResult.messageId || "",
          errorMessage: adminResult.error || null,
          attemptCount: (adminSmsPrior?.attemptCount || 0) + 1,
          sentAt: adminResult.ok ? new Date().toISOString() : null,
        });
      }
    }

    if (!isCustomerAudience) {
      return { notification: null, duplicatePrevented: Boolean(adminPanelPrior), adminPanelQueued: true };
    }
    if (customerPrior && (customerPrior.status === "SENT" || customerPrior.status === "MANUALLY_SENT") && !params.forceRetry) {
      return { notification: customerPrior, duplicatePrevented: true, adminPanelQueued: isAdminAudience };
    }

    const messageText = buildCustomerOrderMessage({
      eventType: params.eventType,
      orderNumber: params.orderNumber,
      customerName: params.customerName,
      totalAmount: params.totalAmount,
      carrierName: params.carrierName,
      trackingCode: params.trackingCode,
      refundStatus: params.refundStatus,
      customMessage: params.customMessage,
    });
    const cleanPhone = String(params.recipientPhone || customerPrior?.recipientPhone || "").trim();
    const attemptCount = (customerPrior?.attemptCount || 0) + 1;

    if (!cleanPhone) {
      const saved = CommerceDB.upsertOrderNotification({
        dedupeKey: baseKey,
        orderId: params.orderId || "system",
        orderNumber: params.orderNumber || "-",
        eventType: params.eventType,
        channel: "SMS",
        mode: "MANUAL",
        recipientPhone: "",
        messageText,
        status: "MANUAL_REQUIRED",
        errorMessage: "شماره تماس گیرنده برای ارسال خودکار در دسترس نیست.",
        attemptCount,
      });
      return { notification: saved, duplicatePrevented: false, adminPanelQueued: isAdminAudience };
    }

    const templateEvent = (eventDefinition || ["ORDER_CREATED", "PAYMENT_CONFIRMED", "ORDER_SHIPPED", "ORDER_DELIVERED", "REFUND_UPDATED"].includes(params.eventType))
      ? params.eventType as SmsTemplateEventKey
      : undefined;
    const templateParameters = templateEvent === "PRODUCT_BACK_IN_STOCK"
      ? [
          { name: "ProductName", value: String(params.productTitle || productTitleFromMessage || "کالای موردنظر") },
          { name: "Sku", value: String(params.orderNumber || "") },
        ]
      : templateEvent === "ORDER_SHIPPED"
      ? [
          { name: "OrderNumber", value: String(params.orderNumber || "") },
          { name: "CustomerName", value: String(params.customerName || "مشتری") },
          { name: "CarrierName", value: String(params.carrierName || "شرکت حمل‌ونقل") },
          { name: "TrackingCode", value: String(params.trackingCode || "در انتظار ثبت") },
        ]
      : templateEvent === "ORDER_DELIVERED"
        ? [
            { name: "OrderNumber", value: String(params.orderNumber || "") },
            { name: "CustomerName", value: String(params.customerName || "مشتری") },
          ]
        : templateEvent === "REFUND_UPDATED"
          ? [
              { name: "OrderNumber", value: String(params.orderNumber || "") },
              { name: "CustomerName", value: String(params.customerName || "مشتری") },
              { name: "RefundStatus", value: String(params.refundStatus || "به‌روزرسانی‌شده") },
            ]
          : templateEvent === "ORDER_CREATED" || templateEvent === "PAYMENT_CONFIRMED"
            ? [
                { name: "OrderNumber", value: String(params.orderNumber || "") },
                { name: "CustomerName", value: String(params.customerName || "مشتری") },
                { name: "Amount", value: Number(params.totalAmount || 0).toLocaleString("fa-IR") },
              ]
            : templateEvent
              ? [
                  { name: "EventLabel", value: String(eventDefinition?.labelFa || params.eventType) },
                  { name: "OrderNumber", value: String(params.orderNumber || "") },
                  { name: "CustomerName", value: String(params.customerName || "مشتری") },
                  { name: "Amount", value: Number(params.totalAmount || 0).toLocaleString("fa-IR") },
                  { name: "Status", value: String(params.refundStatus || "") },
                  { name: "TrackingCode", value: String(params.trackingCode || "") },
                ]
              : [];
    const smsResult = await sendTransactionalSms(cleanPhone, messageText, {
      eventType: templateEvent,
      parameters: templateParameters,
    });

    const saved = CommerceDB.upsertOrderNotification({
      dedupeKey: baseKey,
      orderId: params.orderId || "system",
      orderNumber: params.orderNumber || "-",
      eventType: params.eventType,
      channel: "SMS",
      mode: "AUTOMATIC",
      recipientPhone: cleanPhone,
      messageText,
      status: smsResult.ok ? "SENT" : smsResult.code === "SMS_PROVIDER_NOT_CONFIGURED" ? "MANUAL_REQUIRED" : "FAILED",
      provider: smsResult.provider,
      providerMessageId: smsResult.messageId || "",
      errorMessage: smsResult.ok ? null : (smsResult.error || "خطا در ارسال پیامک خودکار؛ نیاز به ارسال دستی"),
      attemptCount,
      sentAt: smsResult.ok ? new Date().toISOString() : null,
    });
    return { notification: saved, duplicatePrevented: false, adminPanelQueued: isAdminAudience };
  } catch (err: any) {
    return { notification: null, duplicatePrevented: false, error: err?.message || String(err) };
  }
}

export function getHybridCapabilitiesStatus() {
  const gateway = getPaymentGatewayPublicStatus();
  const sms = getSmsGatewayPublicStatus();
  const orders = CommerceDB.getOrders();
  const notifications = CommerceDB.listOrderNotifications({ limit: 200, includePhone: false });
  const refunds = CommerceDB.listRefundRequests(undefined, 200);
  const logs = CommerceDB.listAdminOperations(100);
  const products = CommerceDB.getProducts();

  const findLastOp = (types: string[]) => logs.find((l) => types.includes(l.operationType));

  const pendingPayments = orders.filter((o: any) => o.status === "PENDING_PAYMENT" || o.status === "HIGH_RISK_HOLD").length;
  const unverifiedProducts = products.filter((p) => {
    const active = p.supplierOffers?.find((o) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
    return !active || (active.verificationSource !== "API" && active.verificationSource !== "MANUAL");
  }).length;
  const awaitingDispatch = orders.filter((o: any) => o.status === "PAID" || o.status === "FULFILLING").length;
  const pendingNotifications = notifications.filter((n: any) => n.status === "FAILED" || n.status === "MANUAL_REQUIRED").length;
  const openRefunds = refunds.filter((r: any) => r.status === "REQUESTED" || r.status === "APPROVED" || r.status === "EXECUTED").length;

  const lastPayOp = findLastOp(["MANUAL_PAYMENT_RECONCILE"]);
  const lastSupOp = findLastOp(["MANUAL_SUPPLIER_VERIFY", "PRODUCT_SUPPLIER_CHECK"]);
  const lastShipOp = findLastOp(["ORDER_DISPATCH_TRACKING"]);
  const lastNtfOp = findLastOp(["NOTIFICATION_MANUAL_CONFIRM", "NOTIFICATION_RETRY", "NOTIFICATION_MANUAL_SEND"]);
  const lastRefOp = findLastOp(["REFUND_REQUEST_CREATE", "REFUND_REQUEST_REVIEW", "REFUND_REQUEST_EXECUTE", "REFUND_REQUEST_VERIFY"]);

  const capabilities = [
    {
      domain: "payment_gateway",
      labelFa: "درگاه پرداخت و تایید مالی",
      automaticAvailable: gateway.liveGatewayReady,
      automaticProvider: gateway.liveGatewayReady ? `${gateway.provider} (${gateway.sandbox ? "sandbox" : "live"})` : "درگاه بانکی زنده متصل نیست",
      manualAvailable: true,
      status: gateway.liveGatewayReady ? "AUTO_READY" : pendingPayments > 0 ? "ATTENTION_NEEDED" : "MANUAL_READY",
      lastSuccessAt: lastPayOp?.createdAt,
      lastError: !gateway.liveGatewayReady
        ? `آمادگی درگاه زنده ناقص است: ${gateway.liveReadinessIssues.join("، ") || "پیکربندی درگاه کامل نیست"}`
        : undefined,
      lastActor: lastPayOp?.actor,
      nextActionFa: gateway.liveGatewayReady
        ? "استعلام خودکار درگاه فعال است؛ سفارش‌های معلق قابل تطبیق دستی هستند."
        : "در صورت قطع درگاه، سفارش حفظ شده و تطبیق دستی با کد مرجع بانکی فعال است.",
    },
    {
      domain: "order_idempotency",
      labelFa: "ثبت سفارش و بازپخش پرداخت",
      automaticAvailable: true,
      automaticProvider: "SQLite Unique Idempotency + 30m TTL Expiry",
      manualAvailable: true,
      status: pendingPayments > 0 ? "ATTENTION_NEEDED" : "AUTO_READY",
      lastSuccessAt: orders[0]?.createdAtIso || orders[0]?.createdAt,
      nextActionFa: pendingPayments > 0
        ? `${pendingPayments} سفارش در انتظار پرداخت یا بررسی است.`
        : "جلوگیری از ثبت سفارش تکراری و تکرار پرداخت با حفظ همان شناسه فعال است.",
    },
    {
      domain: "supplier_availability",
      labelFa: "تایید موجودی و قیمت تامین‌کننده",
      automaticAvailable: false,
      automaticProvider: "API زنده تامین‌کننده متصل نیست (داده پایه کاتالوگ)",
      manualAvailable: true,
      status: unverifiedProducts > 0 ? "ATTENTION_NEEDED" : "MANUAL_READY",
      lastSuccessAt: lastSupOp?.createdAt,
      lastError: "تامین‌کنندگان داخلی فعلاً از طریق API زنده استعلام نمی‌شوند.",
      lastActor: lastSupOp?.actor,
      nextActionFa: `${unverifiedProducts} محصول فقط دارای موجودی اولیه کاتالوگ هستند؛ تایید دستی تامین‌کننده آماده است.`,
    },
    {
      domain: "dispatch_tracking",
      labelFa: "ارسال کالا و کد رهگیری مرسوله",
      automaticAvailable: false,
      automaticProvider: "وب‌سرویس خودکار پست/تیپاکس متصل نیست",
      manualAvailable: true,
      status: awaitingDispatch > 0 ? "ATTENTION_NEEDED" : "MANUAL_READY",
      lastSuccessAt: lastShipOp?.createdAt,
      lastActor: lastShipOp?.actor,
      nextActionFa: awaitingDispatch > 0
        ? `${awaitingDispatch} سفارش پرداخت‌شده در انتظار ثبت ارسال و کد رهگیری واقعی است.`
        : "ثبت دستی شرکت حمل‌ونقل و کد رهگیری واقعی فعال است.",
    },
    {
      domain: "customer_notifications",
      labelFa: "اطلاع‌رسانی مشتری (پیامک / پیام‌رسان)",
      automaticAvailable: sms.configured,
      automaticProvider: sms.configured ? sms.provider : "سرویس پیامک تنظیم نشده",
      manualAvailable: true,
      status: pendingNotifications > 0 ? "ATTENTION_NEEDED" : sms.configured ? "AUTO_READY" : "MANUAL_READY",
      lastSuccessAt: notifications.find((n: any) => n.status === "SENT" || n.status === "MANUALLY_SENT")?.sentAt || lastNtfOp?.createdAt,
      lastError: notifications.find((n: any) => n.errorMessage)?.errorMessage,
      lastActor: lastNtfOp?.actor,
      nextActionFa: pendingNotifications > 0
        ? `${pendingNotifications} پیام آماده ارسال دستی یا تلاش مجدد است.`
        : "تمام پیام‌های سفارش ثبت و در صورت عدم ارسال خودکار، متن آماده در دسترس است.",
    },
    {
      domain: "refunds",
      labelFa: "بازپرداخت و تسویه عودت وجه",
      automaticAvailable: gateway.supportsRefund,
      automaticProvider: gateway.supportsRefund ? gateway.provider : "عودت خودکار بانکی درگاه غیرفعال است",
      manualAvailable: true,
      status: openRefunds > 0 ? "ATTENTION_NEEDED" : "MANUAL_READY",
      lastSuccessAt: lastRefOp?.createdAt,
      lastActor: lastRefOp?.actor,
      nextActionFa: openRefunds > 0
        ? `${openRefunds} درخواست بازپرداخت در جریان بررسی، اجرا یا تایید بانکی است.`
        : "چرخه REQUESTED -> APPROVED -> EXECUTED -> VERIFIED آماده اجراست.",
    },
  ];

  return {
    capabilities,
    gatewayReadiness: gateway,
    counts: {
      totalOrders: orders.length,
      pendingPayments,
      awaitingDispatch,
      pendingNotifications,
      openRefunds,
      unverifiedProducts,
    },
    recentOperations: logs.slice(0, 30),
  };
}
