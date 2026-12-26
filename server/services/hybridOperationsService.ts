import { CommerceDB } from "../db";
import { getPaymentGatewayPublicStatus } from "./paymentGatewayService";
import { getSmsGatewayPublicStatus, sendTransactionalSms } from "./smsService";
import type { SmsTemplateEventKey } from "./smsService";
import { eventBus } from "../core/eventBus";
import { getNotificationEventDefinition, type NotificationEventKey } from "./notificationEventCatalog";

export type NotificationEventType = NotificationEventKey | "REFUND_UPDATED" | "MANUAL_MESSAGE";

export function buildCustomerOrderMessage(params: {
  eventType: string;
  orderNumber: string;
  customerName?: string;
  totalAmount?: number;
  carrierName?: string;
  trackingCode?: string;
  refundStatus?: string;
  customMessage?: string;
}): string {
  const name = params.customerName ? `${params.customerName} عزیز، ` : "";
  const ord = params.orderNumber;
  const amountFa = Number(params.totalAmount || 0).toLocaleString("fa-IR");

  if (params.customMessage && params.customMessage.trim()) {
    return params.customMessage.trim();
  }

  switch (params.eventType) {
    case "ORDER_CREATED":
      return `فروشگاه گُردیه | ${name}سفارش ${ord} به مبلغ ${amountFa} تومان ثبت شد و پس از تایید پرداخت، پردازش و هماهنگی ارسال انجام می‌شود.`;
    case "PAYMENT_CONFIRMED":
      return `فروشگاه گُردیه | ${name}پرداخت سفارش ${ord} با موفقیت تایید شد. تیم تامین و ارسال در حال آماده‌سازی مرسوله شماست.`;
    case "ORDER_SHIPPED":
      return `فروشگاه گُردیه | ${name}سفارش ${ord} از طریق ${params.carrierName || "شرکت حمل‌ونقل"} ارسال شد.${params.trackingCode ? ` کد رهگیری پستی: ${params.trackingCode}` : ""}`;
    case "ORDER_DELIVERED":
      return `فروشگاه گُردیه | ${name}تحویل سفارش ${ord} ثبت شد. از خرید شما سپاسگزاریم.`;
    case "REFUND_UPDATED":
      return `فروشگاه گُردیه | ${name}وضعیت درخواست عودت وجه سفارش ${ord} به «${params.refundStatus || "به‌روزرسانی‌شده"}» تغییر یافت.`;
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
  customMessage?: string;
  dedupeKeyOverride?: string;
  forceRetry?: boolean;
}) {
  const dedupeKey = params.dedupeKeyOverride || `${params.orderId}:${params.eventType}`;

  try {
    const existing = CommerceDB.getOrderNotificationByDedupeKey(dedupeKey);
    if (existing && (existing.status === "SENT" || existing.status === "MANUALLY_SENT") && !params.forceRetry) {
      return {
        notification: existing,
        duplicatePrevented: true,
      };
    }

    const eventDefinition = getNotificationEventDefinition(params.eventType);
    if (eventDefinition?.marketingConsentRequired) {
      return { notification: null, duplicatePrevented: false, skipped: true, reason: "MARKETING_CONSENT_REQUIRED" };
    }
    if (eventDefinition && (eventDefinition.audience === "ADMIN" || eventDefinition.audience === "BOTH")) {
      const adminMessage = `گُردیه | ${eventDefinition.labelFa} | سفارش #${String(params.orderNumber || "").slice(0, 40)}`;
      eventBus.publish("supervisor:alert", {
        id: `notification_${dedupeKey}`,
        dedupeKey: `notification:${dedupeKey}`,
        category: eventDefinition.category === "ORDER" ? "HIGH_RISK_ORDER" : "SYSTEM",
        severity: "WARNING",
        title: eventDefinition.labelFa,
        message: `رخداد «${eventDefinition.labelFa}» برای سفارش #${String(params.orderNumber || "").slice(0, 40)} ثبت شد.`,
        timestamp: new Date().toISOString(),
      });
      const adminPhone = getSmsGatewayPublicStatus().adminPhone;
      if (adminPhone) {
        const adminDedupeKey = `${dedupeKey}:ADMIN_SMS`;
        const priorAdmin = CommerceDB.getOrderNotificationByDedupeKey(adminDedupeKey);
        if (!priorAdmin || (priorAdmin.status !== "SENT" && priorAdmin.status !== "MANUALLY_SENT")) {
          const adminResult = await sendTransactionalSms(adminPhone, adminMessage);
          CommerceDB.upsertOrderNotification({
            dedupeKey: adminDedupeKey,
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            eventType: params.eventType,
            channel: "SMS",
            mode: "AUTOMATIC",
            recipientPhone: adminPhone,
            messageText: adminMessage,
            status: adminResult.ok ? "SENT" : adminResult.code === "SMS_PROVIDER_NOT_CONFIGURED" ? "MANUAL_REQUIRED" : "FAILED",
            provider: adminResult.provider,
            providerMessageId: adminResult.messageId || "",
            errorMessage: adminResult.error || null,
            attemptCount: (priorAdmin?.attemptCount || 0) + 1,
            sentAt: adminResult.ok ? new Date().toISOString() : null,
          });
        }
      }
      if (eventDefinition.audience === "ADMIN") {
        return { notification: null, duplicatePrevented: false, adminPanelQueued: true };
      }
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

    const cleanPhone = String(params.recipientPhone || existing?.recipientPhone || "").trim();
    const attemptCount = (existing?.attemptCount || 0) + 1;

    if (!cleanPhone) {
      const saved = CommerceDB.upsertOrderNotification({
        dedupeKey,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        eventType: params.eventType,
        channel: "SMS",
        mode: "MANUAL",
        recipientPhone: "",
        messageText,
        status: "MANUAL_REQUIRED",
        errorMessage: "شماره تماس گیرنده برای ارسال خودکار در دسترس نیست.",
        attemptCount,
      });
      return { notification: saved, duplicatePrevented: false };
    }

    const templateEvent = (eventDefinition || ["ORDER_CREATED", "PAYMENT_CONFIRMED", "ORDER_SHIPPED", "ORDER_DELIVERED", "REFUND_UPDATED"].includes(params.eventType))
      ? params.eventType as SmsTemplateEventKey
      : undefined;
    const templateParameters = templateEvent === "ORDER_SHIPPED"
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

    if (smsResult.ok) {
      const saved = CommerceDB.upsertOrderNotification({
        dedupeKey,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        eventType: params.eventType,
        channel: "SMS",
        mode: "AUTOMATIC",
        recipientPhone: cleanPhone,
        messageText,
        status: "SENT",
        provider: smsResult.provider,
        providerMessageId: smsResult.messageId || "",
        errorMessage: null,
        attemptCount,
        sentAt: new Date().toISOString(),
      });
      return { notification: saved, duplicatePrevented: false };
    }

    const saved = CommerceDB.upsertOrderNotification({
      dedupeKey,
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      eventType: params.eventType,
      channel: "SMS",
      mode: "AUTOMATIC",
      recipientPhone: cleanPhone,
      messageText,
      status: smsResult.code === "SMS_PROVIDER_NOT_CONFIGURED" ? "MANUAL_REQUIRED" : "FAILED",
      provider: smsResult.provider,
      errorMessage: smsResult.error || "خطا در ارسال پیامک خودکار؛ نیاز به ارسال دستی",
      attemptCount,
    });
    return { notification: saved, duplicatePrevented: false };
  } catch (err: any) {
    // Fail-safe for isolated unit test databases that may not run full schema init
    return {
      notification: null,
      duplicatePrevented: false,
      error: err?.message || String(err),
    };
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
