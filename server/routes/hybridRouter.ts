import express from "express";
import crypto from "node:crypto";
import { CommerceDB, paymentStateMachine } from "../db";
import { commerceRepo } from "../core/repository";
import {
  getRequestAuthActor,
  isAdminRequest,
  requireRole,
} from "../security/adminAuth";
import {
  extractPresentedGuestToken,
  isVerifiedCustomerAuthorized,
  setGuestSessionCookie,
  signGuestPhoneToken,
  signPaymentVerifyToken,
  verifyGuestPhoneToken,
  verifyPaymentVerifyToken,
} from "../security/customerAuth";
import {
  getPaymentGatewayPublicStatus,
  requestLiveGatewayRedirect,
  supportsGatewayRefund,
} from "../services/paymentGatewayService";
import { getSiteUrl } from "../seoEngine";
import {
  dispatchHybridNotification,
  getHybridCapabilitiesStatus,
} from "../services/hybridOperationsService";
import { sendTransactionalSms } from "../services/smsService";
import { normalizeDigits } from "../../src/utils/iranianValidators";

export const hybridRouter = express.Router();

function normalizePhoneStrict(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  let digits = normalizeDigits(String(raw)).replace(/[\s\-\(\)]/g, "");
  if (digits.startsWith("+98")) digits = "0" + digits.slice(3);
  else if (digits.startsWith("0098")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("98") && digits.length === 12) digits = "0" + digits.slice(2);
  else if (digits.length === 10 && digits.startsWith("9")) digits = "0" + digits;
  return /^09\d{9}$/.test(digits) ? digits : null;
}

function isOrderOwnerOrAdmin(req: express.Request, order: any): boolean {
  if (isAdminRequest(req)) return true;
  const orderPhone = normalizePhoneStrict(order?.phone) || "";
  if (!orderPhone) return false;
  if (isVerifiedCustomerAuthorized(req, orderPhone)) return true;
  if (verifyGuestPhoneToken(extractPresentedGuestToken(req), orderPhone).valid) return true;
  const presentedPayVerify = String(
    req.body?.paymentVerifyToken || req.query?.paymentVerifyToken || req.headers["x-payment-verify-token"] || ""
  ).trim();
  if (presentedPayVerify && verifyPaymentVerifyToken(presentedPayVerify, order.orderNumber, orderPhone)) {
    return true;
  }
  return false;
}

// ============================================================================
// PHASE 2: CUSTOMER PAYMENT RETRY (PRESERVES SAME ORDER ID)
// ============================================================================
hybridRouter.post("/orders/:orderNumber/retry-payment", async (req, res) => {
  try {
    const order = CommerceDB.getOrderByIdOrNumber(req.params.orderNumber);
    if (!order) {
      return res.status(404).json({ error: "سفارش موردنظر یافت نشد." });
    }
    if (!isOrderOwnerOrAdmin(req, order)) {
      return res.status(401).json({
        error: "برای تلاش مجدد پرداخت، احراز هویت مالک سفارش الزامی است.",
        code: "CUSTOMER_AUTH_REQUIRED",
      });
    }
    if (order.status !== "PENDING_PAYMENT" && order.status !== "HIGH_RISK_HOLD") {
      return res.status(409).json({
        error: `این سفارش در وضعیت «${order.status}» قرار دارد و امکان پرداخت مجدد وجود ندارد.`,
        orderStatus: order.status,
      });
    }

    const gatewayStatus = getPaymentGatewayPublicStatus();
    const requestedProvider =
      typeof req.body?.provider === "string" && req.body.provider.trim()
        ? req.body.provider.trim()
        : gatewayStatus.provider;

    const session = paymentStateMachine.initiatePayment({
      orderId: order.id,
      provider: requestedProvider,
    });

    const siteBase = getSiteUrl(req);
    const fallbackCallbackUrl = `${siteBase}/?payment_callback=1&orderId=${encodeURIComponent(
      session.orderId
    )}&txId=${encodeURIComponent(session.transactionId)}`;

    const liveResult = await requestLiveGatewayRedirect({
      amountToman: session.amount,
      orderNumber: session.orderId,
      description: `پرداخت مجدد سفارش ${order.orderNumber} در فروشگاه گُردیه`,
      phone: order.phone || undefined,
      email: order.email || undefined,
      fallbackCallbackUrl,
    });

    if (liveResult.ok && liveResult.authority) {
      paymentStateMachine.attachProviderRef(session.transactionId, liveResult.authority, liveResult.provider);
    }

    const isProd = process.env.NODE_ENV === "production";
    const liveUrlReady = Boolean(liveResult.ok && liveResult.gatewayUrl && (!isProd || gatewayStatus.liveGatewayReady));
    const manualPaymentRequired = !liveUrlReady;
    const effectiveGatewayUrl = liveUrlReady
      ? liveResult.gatewayUrl!
      : isProd
      ? null
      : session.gatewayUrl;

    CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
      order: {
        ...curr,
        paymentMode: liveUrlReady ? "AUTOMATIC" : isProd ? "MANUAL" : curr.paymentMode || "SANDBOX",
        requiresPaymentVerification: manualPaymentRequired,
      },
    }));

    const normPhone = normalizePhoneStrict(order.phone) || "";
    const guestToken = normPhone ? signGuestPhoneToken(normPhone) : undefined;
    if (guestToken && !isAdminRequest(req)) {
      setGuestSessionCookie(res, guestToken, req);
    }
    const paymentVerifyToken = signPaymentVerifyToken(order.orderNumber, normPhone);

    return res.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      paymentVerifyToken,
      ...(guestToken ? { guestToken } : {}),
      session: {
        ...session,
        paymentVerifyToken,
        provider: liveResult.provider || gatewayStatus.provider,
        liveGateway: liveUrlReady,
        manualPaymentRequired,
        gatewayUrl: effectiveGatewayUrl,
        authority: liveResult.authority,
        gatewayNotice:
          !liveUrlReady
            ? liveResult.error || "درگاه آنلاین در دسترس نیست؛ سفارش شما حفظ شده است و می‌توانید پرداخت را دوباره امتحان کنید یا فیش بانکی خود را برای تطبیق دستی ثبت نمایید."
            : undefined,
      },
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    return res.status(status).json({
      error: status >= 400 && status < 500 ? err?.message : "خطا در بازیابی نشست پرداخت",
    });
  }
});

// ============================================================================
// PHASE 1 & 2: ADMIN ORDER DETAILS, MANUAL PAYMENT RECONCILE, ORDER STATE OVERRIDE
// ============================================================================
hybridRouter.get("/admin/orders/:id/details", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), (req, res) => {
  try {
    const order = CommerceDB.getOrderByIdOrNumber(req.params.id);
    if (!order) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }
    const transactions = CommerceDB.getPaymentTransactionsByOrder(order.id);
    const notifications = CommerceDB.listOrderNotifications({ orderId: order.id, limit: 50, includePhone: true });
    const refundRequests = CommerceDB.listRefundRequests(order.id, 50);
    const supplierConfirmations = CommerceDB.listSupplierConfirmations({ orderId: order.id, limit: 30 });
    const operations = CommerceDB.listAdminOperations(200).filter(
      (op) => op.targetId === order.id || op.targetId === order.orderNumber
    );
    return res.json({
      success: true,
      order,
      transactions,
      notifications,
      refundRequests,
      supplierConfirmations,
      operations,
    });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت جزئیات عملیاتی سفارش" });
  }
});

hybridRouter.post("/admin/orders/:id/payment/reconcile", requireRole("SUPER_ADMIN", "PUBLISHER"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const providerRef = String(req.body?.providerRef || req.body?.reference || "").trim();
    const reason = String(req.body?.reason || "").trim();
    const evidence = String(req.body?.evidence || "").trim();
    const releaseHighRiskHold = req.body?.releaseHighRiskHold !== false;

    const result = paymentStateMachine.reconcileManualPayment({
      orderId: req.params.id,
      providerRef,
      reason,
      evidence,
      actor: actor.username,
      releaseHighRiskHold,
    });

    CommerceDB.recordAdminOperation({
      operationType: "MANUAL_PAYMENT_RECONCILE",
      mode: "MANUAL",
      targetType: "ORDER",
      targetId: result.orderNumber,
      actor: actor.username,
      actorRole: actor.role,
      reason,
      details: {
        orderId: result.orderId,
        providerRef: result.providerRef,
        evidence: evidence || undefined,
        transactionId: result.transactionId,
        newStatus: result.orderStatus,
      },
    });

    const updatedOrder = CommerceDB.getOrderByIdOrNumber(result.orderId);
    return res.json({
      success: true,
      reconciled: result,
      order: updatedOrder,
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    return res.status(status).json({
      error: status >= 400 && status < 500 ? err?.message : "خطا در تطبیق دستی پرداخت",
    });
  }
});

hybridRouter.post("/admin/orders/:id/state", requireRole("SUPER_ADMIN", "PUBLISHER"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const action = String(req.body?.action || "").trim().toUpperCase();
    const reason = String(req.body?.reason || "").trim();
    if (reason.length < 4) {
      return res.status(400).json({ error: "ثبت دلیل تغییر وضعیت دستی سفارش (حداقل ۴ کاراکتر) الزامی است." });
    }

    const order = CommerceDB.getOrderByIdOrNumber(req.params.id);
    if (!order) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }

    if (action === "PAID" || action === "REFUNDED") {
      return res.status(400).json({
        error: "تغییر وضعیت به PAID یا REFUNDED باید فقط از طریق تطبیق مالی معتبر یا گردش کار بازپرداخت انجام شود.",
      });
    }

    if (action === "CANCEL") {
      if (order.status === "PAID" || order.status === "SHIPPED" || order.status === "DELIVERED" || order.status === "REFUNDED") {
        return res.status(409).json({
          error: `سفارش در وضعیت ${order.status} قابل لغو مستقیم نیست؛ در صورت نیاز از گردش کار بازپرداخت استفاده کنید.`,
        });
      }
      if (order.status === "CANCELLED") {
        return res.json({ success: true, order, alreadyCancelled: true });
      }
      const updated = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
        order: {
          ...curr,
          manualCancellation: {
            reason,
            cancelledBy: actor.username,
            cancelledAt: new Date().toISOString(),
          },
        },
        status: "CANCELLED",
        releaseStock: true,
      }));
      CommerceDB.recordAdminOperation({
        operationType: "MANUAL_ORDER_CANCEL",
        mode: "MANUAL",
        targetType: "ORDER",
        targetId: order.orderNumber,
        actor: actor.username,
        actorRole: actor.role,
        reason,
        details: { orderId: order.id, previousStatus: order.status },
      });
      return res.json({ success: true, order: updated });
    }

    if (action === "RELEASE_HOLD") {
      if (order.status !== "HIGH_RISK_HOLD") {
        return res.status(409).json({ error: "سفارش در صف توقف امنیتی (HIGH_RISK_HOLD) نیست." });
      }
      const txs = CommerceDB.getPaymentTransactionsByOrder(order.id);
      const hasPaidTx = txs.some((t) => t.status === "SUCCESS");
      const nextStatus = hasPaidTx ? "PAID" : "PENDING_PAYMENT";
      const updated = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
        order: {
          ...curr,
          requireApproval: false,
          holdReleasedBy: actor.username,
          holdReleaseReason: reason,
          holdReleasedAt: new Date().toISOString(),
        },
        status: nextStatus,
      }));
      CommerceDB.recordAdminOperation({
        operationType: "RELEASE_HIGH_RISK_HOLD",
        mode: "MANUAL",
        targetType: "ORDER",
        targetId: order.orderNumber,
        actor: actor.username,
        actorRole: actor.role,
        reason,
        details: { orderId: order.id, nextStatus, hasPaidTx },
      });
      return res.json({ success: true, order: updated });
    }

    if (action === "MARK_FULFILLING") {
      if (order.status !== "PAID") {
        return res.status(409).json({ error: "فقط سفارش‌های پرداخت‌شده می‌توانند وارد مرحله آماده‌سازی ارسال شوند." });
      }
      if (order.supplierVerification?.status === "UNAVAILABLE") {
        return res.status(409).json({ error: "موجودی تامین‌کننده برای این سفارش ناموجود اعلام شده است؛ پیش از آماده‌سازی ارسال وضعیت تامین را به‌روزرسانی کنید." });
      }
      const updated = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
        order: { ...curr },
        status: "FULFILLING",
      }));
      CommerceDB.recordAdminOperation({
        operationType: "ORDER_MARK_FULFILLING",
        mode: "MANUAL",
        targetType: "ORDER",
        targetId: order.orderNumber,
        actor: actor.username,
        actorRole: actor.role,
        reason,
      });
      return res.json({ success: true, order: updated });
    }

    if (action === "MARK_DELIVERED") {
      if (order.status !== "SHIPPED" && order.status !== "PAID" && order.status !== "FULFILLING") {
        return res.status(409).json({ error: `وضعیت فعلی (${order.status}) اجازه ثبت تحویل ندارد.` });
      }
      const updated = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
        order: { ...curr, deliveredAt: new Date().toISOString() },
        status: "DELIVERED",
      }));
      CommerceDB.recordAdminOperation({
        operationType: "ORDER_MARK_DELIVERED",
        mode: "MANUAL",
        targetType: "ORDER",
        targetId: order.orderNumber,
        actor: actor.username,
        actorRole: actor.role,
        reason,
      });
      return res.json({ success: true, order: updated });
    }

    return res.status(400).json({ error: "عملیات درخواستی نامعتبر است." });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در تغییر وضعیت سفارش" });
  }
});

// ============================================================================
// PHASE 3: SUPPLIER AVAILABILITY & COST VERIFICATION (MANUAL + AUDITABLE)
// ============================================================================
hybridRouter.post("/admin/orders/:id/supplier-verify", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const order = CommerceDB.getOrderByIdOrNumber(req.params.id);
    if (!order) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }

    const status = String(req.body?.status || "MANUAL_CONFIRMED").toUpperCase();
    if (status !== "MANUAL_CONFIRMED" && status !== "UNAVAILABLE") {
      return res.status(400).json({ error: "وضعیت تایید تامین‌کننده باید MANUAL_CONFIRMED یا UNAVAILABLE باشد." });
    }

    const confirmedStock = Math.max(0, Math.round(Number(req.body?.confirmedStock ?? 1)));
    const confirmedPurchasePrice = Math.max(0, Math.round(Number(req.body?.confirmedPurchasePrice ?? order.supplierCost ?? 0)));
    const contactMethod = String(req.body?.contactMethod || "تلفن / واتساپ").trim().slice(0, 60);
    const note = String(req.body?.note || "").trim().slice(0, 500);

    if (!note && status === "UNAVAILABLE") {
      return res.status(400).json({ error: "در صورت عدم موجودی تامین‌کننده، ثبت توضیح الزامی است." });
    }

    const revenue = Number(order.totalAmount || 0) - Number(order.shippingCost || 0);
    const marginAfterCheck = revenue - confirmedPurchasePrice;
    const marginPercentAfterCheck = revenue > 0 ? Math.round((marginAfterCheck / revenue) * 1000) / 10 : 0;
    const costDelta = confirmedPurchasePrice - Number(order.supplierCost || 0);
    const costWarning =
      confirmedPurchasePrice > revenue
        ? "هشدار جدی: قیمت خرید تاییدشده بالاتر از مبلغ فروش به مشتری است (زیان خالص)!"
        : costDelta > 0 && marginPercentAfterCheck < 8
        ? `هشدار حاشیه سود: با افزایش قیمت خرید، مارجین سفارش به ${marginPercentAfterCheck}٪ کاهش یافت.`
        : undefined;

    const nowIso = new Date().toISOString();
    const updatedOrder = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
      order: {
        ...curr,
        supplierCost: confirmedPurchasePrice > 0 ? confirmedPurchasePrice : curr.supplierCost,
        supplierVerification: {
          status,
          source: "MANUAL",
          confirmedStock,
          confirmedPurchasePrice,
          contactMethod,
          note: note || "استعلام دستی انجام شد",
          verifiedBy: actor.username,
          verifiedAt: nowIso,
          ...(costWarning ? { lastError: costWarning } : {}),
        },
      },
    }));

    // Also stamp active offers in catalog products & record persistent supplier_confirmations
    const supplierConfirmationsSaved: any[] = [];
    const requestedSupplierId = String(req.body?.supplierId || "").trim();
    const requestedSupplierName = String(req.body?.supplierName || "").trim();
    const suppliers = CommerceDB.getSuppliers();

    if (Array.isArray(order.items)) {
      const products = await commerceRepo.products.getProducts();
      for (const item of order.items) {
        const prod = products.find((p) => p.id === item.id || p.sku === item.sku);
        if (!prod) continue;
        const targetOfferId = item.offerId || prod.selectedOfferId || prod.supplierOffers?.[0]?.id;
        const matchedOffer = prod.supplierOffers?.find((o) => o.id === targetOfferId);
        const supId = requestedSupplierId || matchedOffer?.supplierId || "";
        const matchedSup = suppliers.find((s) => s.id === supId || s.name === requestedSupplierName);
        const supName = requestedSupplierName || matchedSup?.name || matchedOffer?.supplierName || order.routingSupplier || "تامین‌کننده ثبت‌شده";

        if (Array.isArray(prod.supplierOffers)) {
          prod.supplierOffers = prod.supplierOffers.map((off) =>
            off.id === targetOfferId
              ? {
                  ...off,
                  verificationSource: "MANUAL" as const,
                  lastCheckedAt: nowIso,
                  verifiedBy: actor.username,
                  verificationNote: note || `استعلام از طریق ${contactMethod}`,
                  ...(status === "UNAVAILABLE" ? { stock: 0, isActive: false } : {}),
                }
              : off
          );
          await commerceRepo.products.saveProduct(prod);
        }

        supplierConfirmationsSaved.push(
          CommerceDB.recordSupplierConfirmation({
            orderId: order.id,
            orderNumber: order.orderNumber,
            productId: prod.id,
            offerId: targetOfferId || null,
            supplierId: supId || null,
            supplierName: supName,
            confirmedPrice: confirmedPurchasePrice > 0 ? confirmedPurchasePrice : Number(matchedOffer?.offerPrice || prod.baseCost || 0),
            availableQuantity: confirmedStock,
            status,
            source: "MANUAL",
            confirmationMethod: contactMethod,
            note: note || "استعلام دستی انجام شد",
            verifiedBy: actor.username,
          })
        );
      }
    }

    CommerceDB.recordAdminOperation({
      operationType: "MANUAL_SUPPLIER_VERIFY",
      mode: "MANUAL",
      targetType: "ORDER",
      targetId: order.orderNumber,
      actor: actor.username,
      actorRole: actor.role,
      reason: note || `تایید تامین‌کننده از طریق ${contactMethod}`,
      details: {
        orderId: order.id,
        status,
        confirmedStock,
        confirmedPurchasePrice,
        marginPercentAfterCheck,
        costWarning,
      },
    });

    return res.json({
      success: true,
      order: updatedOrder,
      supplierConfirmations: supplierConfirmationsSaved,
      marginPercentAfterCheck,
      costWarning,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت تایید تامین‌کننده" });
  }
});

hybridRouter.get("/admin/supplier-confirmations", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), (req, res) => {
  try {
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : undefined;
    const productId = typeof req.query.productId === "string" ? req.query.productId.trim() : undefined;
    const confirmations = CommerceDB.listSupplierConfirmations({ orderId, productId, limit: 150 });
    return res.json({ success: true, confirmations });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت سوابق تایید تامین‌کننده" });
  }
});

hybridRouter.post("/admin/products/:id/supplier-check", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const prod = await commerceRepo.products.getProductById(req.params.id);
    if (!prod) {
      return res.status(404).json({ error: "محصول یافت نشد." });
    }
    const offerId = String(req.body?.offerId || prod.selectedOfferId || prod.supplierOffers?.[0]?.id || "");
    const stock = Math.max(0, Math.round(Number(req.body?.stock ?? 0)));
    const offerPrice = Math.max(0, Math.round(Number(req.body?.offerPrice ?? prod.baseCost ?? 0)));
    const contactMethod = String(req.body?.contactMethod || "تلفن / واتساپ").trim().slice(0, 60);
    const note = String(req.body?.note || "بررسی دستی موجودی و قیمت تامین‌کننده").trim().slice(0, 300);
    const nowIso = new Date().toISOString();

    const matchedOffer = (prod.supplierOffers || []).find((off) => off.id === offerId);
    prod.supplierOffers = (prod.supplierOffers || []).map((off) =>
      off.id === offerId
        ? {
            ...off,
            stock,
            offerPrice: offerPrice > 0 ? offerPrice : off.offerPrice,
            costPrice: offerPrice > 0 ? offerPrice : off.costPrice,
            isActive: stock > 0,
            verificationSource: "MANUAL" as const,
            lastCheckedAt: nowIso,
            verifiedBy: actor.username,
            verificationNote: note,
          }
        : off
    );
    if (offerId === prod.selectedOfferId && offerPrice > 0) {
      prod.baseCost = offerPrice;
    }
    await commerceRepo.products.saveProduct(prod);

    const confirmation = CommerceDB.recordSupplierConfirmation({
      productId: prod.id,
      offerId: offerId || null,
      supplierId: matchedOffer?.supplierId || null,
      supplierName: matchedOffer?.supplierName || null,
      confirmedPrice: offerPrice > 0 ? offerPrice : Number(matchedOffer?.offerPrice || prod.baseCost || 0),
      availableQuantity: stock,
      status: stock > 0 ? "MANUAL_CONFIRMED" : "UNAVAILABLE",
      source: "MANUAL",
      confirmationMethod: contactMethod,
      note,
      verifiedBy: actor.username,
    });

    CommerceDB.recordAdminOperation({
      operationType: "PRODUCT_SUPPLIER_CHECK",
      mode: "MANUAL",
      targetType: "PRODUCT",
      targetId: prod.id,
      actor: actor.username,
      actorRole: actor.role,
      reason: note,
      details: { offerId, stock, offerPrice, confirmationId: confirmation.id },
    });

    return res.json({ success: true, product: prod, confirmation });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در به‌روزرسانی استعلام تامین‌کننده محصول" });
  }
});

// ============================================================================
// PHASE 4 & 6: UNIFIED DISPATCH & CARRIER TRACKING CODE (REAL PERSISTENCE)
// ============================================================================
async function handleOrderDispatchTracking(req: express.Request, res: express.Response) {
  try {
    const actor = getRequestAuthActor(req);
    const idParam = req.params.id || req.params.orderId;
    const order = CommerceDB.getOrderByIdOrNumber(idParam);
    if (!order) {
      return res.status(404).json({ error: "سفارش برای ثبت ارسال و کد رهگیری یافت نشد." });
    }

    if (order.status === "CANCELLED" || order.status === "REFUNDED") {
      return res.status(409).json({
        error: `امکان ثبت ارسال برای سفارش در وضعیت ${order.status} وجود ندارد.`,
      });
    }

    const allowCodOverride = Boolean(req.body?.allowCodOverride) && String(order.paymentMethod || "").toUpperCase() === "COD";
    if ((order.status === "PENDING_PAYMENT" || order.status === "HIGH_RISK_HOLD") && !allowCodOverride) {
      return res.status(409).json({
        error: "تا پیش از تایید پرداخت (یا آزادسازی سفارش)، امکان ثبت کد رهگیری و ارسال وجود ندارد.",
      });
    }

    const carrierName = String(req.body?.carrierName || req.body?.shippingProvider || "").trim().slice(0, 80);
    const trackingCode = String(req.body?.trackingCode || req.body?.trackingNumber || "").trim().slice(0, 80);
    const supplierReference = String(req.body?.supplierReference || "").trim().slice(0, 80);
    const note = String(req.body?.note || req.body?.notes || "").trim().slice(0, 400);
    const dispatchedAt =
      typeof req.body?.dispatchedAt === "string" && req.body.dispatchedAt.trim()
        ? req.body.dispatchedAt.trim()
        : new Date().toISOString();
    const mode: "AUTOMATIC" | "MANUAL" = req.body?.mode === "AUTOMATIC" ? "AUTOMATIC" : "MANUAL";

    if (carrierName.length < 2) {
      return res.status(400).json({ error: "نام شرکت حمل‌ونقل یا روش ارسال (مثلاً پست پیشتاز / تیپاکس) الزامی است." });
    }
    if (
      trackingCode.length < 5 ||
      trackingCode === order.orderNumber ||
      trackingCode === order.id ||
      trackingCode.toUpperCase() === "TRK-PENDING"
    ) {
      return res.status(400).json({
        error: "کد رهگیری مرسوله معتبر الزامی است و نمی‌تواند با شماره سفارش یکی باشد.",
      });
    }

    const updatedOrder = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
      order: {
        ...curr,
        carrierName,
        trackingCode,
        carrierTrackingCode: trackingCode,
        trackingNumber: trackingCode,
        ...(supplierReference ? { supplierReference } : {}),
        fulfillment: {
          mode,
          carrierName,
          trackingCode,
          ...(supplierReference ? { supplierReference } : {}),
          dispatchedAt,
          updatedBy: actor.username,
          ...(note ? { note } : {}),
        },
      },
      status: "SHIPPED",
    }));

    CommerceDB.recordAdminOperation({
      operationType: "ORDER_DISPATCH_TRACKING",
      mode,
      targetType: "ORDER",
      targetId: order.orderNumber,
      actor: actor.username,
      actorRole: actor.role,
      reason: note || `ثبت ارسال توسط ${carrierName}`,
      details: {
        orderId: order.id,
        carrierName,
        trackingCode,
        supplierReference: supplierReference || undefined,
      },
    });

    const notifyResult = await dispatchHybridNotification({
      orderId: order.id,
      orderNumber: order.orderNumber,
      eventType: "ORDER_SHIPPED",
      recipientPhone: order.phone,
      customerName: order.customerName,
      carrierName,
      trackingCode,
      forceRetry: true,
    });

    return res.json({
      success: true,
      order: updatedOrder,
      notification: notifyResult.notification,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت اطلاعات ارسال و کد رهگیری" });
  }
}

hybridRouter.post("/admin/orders/:id/dispatch", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), handleOrderDispatchTracking);
hybridRouter.post("/dropshipping/dispatch-slip/:orderId/tracking", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), handleOrderDispatchTracking);

// ============================================================================
// PHASE 5: HYBRID CUSTOMER NOTIFICATIONS (SMS AUTO + MANUAL COPY/CONFIRM/SEND)
// ============================================================================
hybridRouter.get("/admin/notifications", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), (req, res) => {
  try {
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : undefined;
    const notifications = CommerceDB.listOrderNotifications({ orderId, limit: 150, includePhone: true });
    return res.json({ success: true, notifications });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت لیست اطلاع‌رسانی‌ها" });
  }
});

hybridRouter.post("/admin/notifications/retry/:id", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const existing = CommerceDB.getOrderNotificationById(req.params.id, true);
    if (!existing) {
      return res.status(404).json({ error: "رکورد پیام یافت نشد." });
    }
    const order = CommerceDB.getOrderByIdOrNumber(existing.orderId);
    const phone = existing.recipientPhone || order?.phone || "";
    const result = await dispatchHybridNotification({
      orderId: existing.orderId,
      orderNumber: existing.orderNumber,
      eventType: existing.eventType,
      recipientPhone: phone,
      customMessage: existing.messageText,
      dedupeKeyOverride: existing.dedupeKey,
      forceRetry: true,
    });

    CommerceDB.recordAdminOperation({
      operationType: "NOTIFICATION_RETRY",
      mode: result.notification?.status === "SENT" ? "AUTOMATIC" : "FALLBACK",
      targetType: "NOTIFICATION",
      targetId: existing.id,
      actor: actor.username,
      actorRole: actor.role,
      reason: "تلاش مجدد ارسال پیامک خودکار",
      details: {
        orderNumber: existing.orderNumber,
        status: result.notification?.status,
        error: result.notification?.errorMessage,
      },
    });

    return res.json({
      success: result.notification?.status === "SENT",
      notification: result.notification,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در تلاش مجدد ارسال پیامک" });
  }
});

hybridRouter.post("/admin/notifications/:id/manual-confirm", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const existing = CommerceDB.getOrderNotificationById(req.params.id, true);
    if (!existing) {
      return res.status(404).json({ error: "رکورد پیام یافت نشد." });
    }
    const channelRaw = String(req.body?.channel || "WHATSAPP").toUpperCase();
    const channel = ["SMS", "WHATSAPP", "EITAA", "BALE", "PHONE", "MANUAL"].includes(channelRaw) ? channelRaw : "MANUAL";
    const manualNote = String(req.body?.note || req.body?.manualNote || "ارسال دستی توسط اپراتور انجام شد.").trim().slice(0, 400);
    const nowIso = new Date().toISOString();

    const updated = CommerceDB.upsertOrderNotification({
      id: existing.id,
      dedupeKey: existing.dedupeKey,
      orderId: existing.orderId,
      orderNumber: existing.orderNumber,
      eventType: existing.eventType,
      channel,
      mode: "MANUAL",
      recipientPhone: existing.recipientPhone || "",
      messageText: existing.messageText,
      status: "MANUALLY_SENT",
      provider: `manual_${channel.toLowerCase()}`,
      errorMessage: null,
      attemptCount: existing.attemptCount + 1,
      sentBy: actor.username,
      manualNote,
      sentAt: nowIso,
    });

    CommerceDB.recordAdminOperation({
      operationType: "NOTIFICATION_MANUAL_CONFIRM",
      mode: "MANUAL",
      targetType: "NOTIFICATION",
      targetId: existing.id,
      actor: actor.username,
      actorRole: actor.role,
      reason: manualNote,
      details: { orderNumber: existing.orderNumber, channel },
    });

    return res.json({ success: true, notification: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت تایید ارسال دستی" });
  }
});

hybridRouter.post("/admin/notifications/send", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const orderIdParam = String(req.body?.orderId || req.body?.orderNumber || "").trim();
    const order = CommerceDB.getOrderByIdOrNumber(orderIdParam);
    if (!order) {
      return res.status(404).json({ error: "سفارش موردنظر یافت نشد." });
    }
    const messageText = String(req.body?.messageText || "").trim().slice(0, 600);
    if (messageText.length < 5) {
      return res.status(400).json({ error: "متن پیام اطلاع‌رسانی (حداقل ۵ کاراکتر) الزامی است." });
    }
    const mode = req.body?.mode === "AUTOMATIC" ? "AUTOMATIC" : "MANUAL";
    const channelRaw = String(req.body?.channel || (mode === "AUTOMATIC" ? "SMS" : "WHATSAPP")).toUpperCase();
    const channel = ["SMS", "WHATSAPP", "EITAA", "BALE", "PHONE", "MANUAL"].includes(channelRaw) ? channelRaw : "MANUAL";
    const eventType = String(req.body?.eventType || "MANUAL_MESSAGE").trim();
    const dedupeKey = String(req.body?.dedupeKey || `${order.id}:${eventType}:${Date.now()}`).trim();
    const recipientPhone = normalizePhoneStrict(order.phone) || String(order.phone || "").trim();

    if (mode === "AUTOMATIC") {
      const smsRes = recipientPhone
        ? await sendTransactionalSms(recipientPhone, messageText)
        : { ok: false as const, provider: "smsir", messageId: undefined as string | undefined, error: "شماره تماس مشتری یافت نشد." };
      const saved = CommerceDB.upsertOrderNotification({
        dedupeKey,
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType,
        channel: "SMS",
        mode: "AUTOMATIC",
        recipientPhone,
        messageText,
        status: smsRes.ok ? "SENT" : "MANUAL_REQUIRED",
        provider: smsRes.provider,
        providerMessageId: smsRes.ok && "messageId" in smsRes ? smsRes.messageId : undefined,
        errorMessage: smsRes.ok ? null : smsRes.error || "عدم موفقیت ارسال خودکار",
        attemptCount: 1,
        sentBy: actor.username,
        sentAt: smsRes.ok ? new Date().toISOString() : null,
      });

      CommerceDB.recordAdminOperation({
        operationType: "NOTIFICATION_MANUAL_SEND",
        mode: smsRes.ok ? "AUTOMATIC" : "FALLBACK",
        targetType: "ORDER",
        targetId: order.orderNumber,
        actor: actor.username,
        actorRole: actor.role,
        reason: smsRes.ok ? "ارسال پیامک خودکار از پنل مدیریت" : "آماده‌سازی پیام جهت ارسال دستی",
        details: { status: saved?.status, channel: "SMS" },
      });

      return res.json({ success: smsRes.ok, notification: saved });
    }

    const markSent = Boolean(req.body?.markSent);
    const manualNote = String(req.body?.note || "").trim().slice(0, 300);
    const saved = CommerceDB.upsertOrderNotification({
      dedupeKey,
      orderId: order.id,
      orderNumber: order.orderNumber,
      eventType,
      channel,
      mode: "MANUAL",
      recipientPhone,
      messageText,
      status: markSent ? "MANUALLY_SENT" : "MANUAL_REQUIRED",
      provider: `manual_${channel.toLowerCase()}`,
      attemptCount: markSent ? 1 : 0,
      sentBy: actor.username,
      manualNote: manualNote || (markSent ? "ارسال دستی ثبت شد" : "آماده ارسال دستی"),
      sentAt: markSent ? new Date().toISOString() : null,
    });

    CommerceDB.recordAdminOperation({
      operationType: "NOTIFICATION_MANUAL_SEND",
      mode: "MANUAL",
      targetType: "ORDER",
      targetId: order.orderNumber,
      actor: actor.username,
      actorRole: actor.role,
      reason: manualNote || `ثبت پیام ${channel}`,
      details: { status: saved?.status, channel },
    });

    return res.json({ success: true, notification: saved });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت پیام اطلاع‌رسانی" });
  }
});

// ============================================================================
// PHASE 7: REFUNDS & FINANCIAL RECONCILIATION (REQUESTED -> APPROVED -> EXECUTED -> VERIFIED)
// ============================================================================
hybridRouter.post("/customer/orders/:orderNumber/refund-request", async (req, res) => {
  try {
    const order = CommerceDB.getOrderByIdOrNumber(req.params.orderNumber);
    if (!order) {
      return res.status(404).json({ error: "سفارش موردنظر یافت نشد." });
    }
    if (!isOrderOwnerOrAdmin(req, order)) {
      return res.status(401).json({
        error: "برای ثبت درخواست بازپرداخت، احراز هویت مالک سفارش الزامی است.",
        code: "CUSTOMER_AUTH_REQUIRED",
      });
    }
    if (order.status !== "PAID" && order.status !== "FULFILLING" && order.status !== "SHIPPED" && order.status !== "DELIVERED") {
      return res.status(409).json({
        error: `درخواست عودت وجه فقط برای سفارش‌های پرداخت‌شده امکان‌پذیر است (وضعیت فعلی: ${order.status}).`,
      });
    }

    const existingOpen = CommerceDB.listRefundRequests(order.id).find(
      (r) => r.status === "REQUESTED" || r.status === "APPROVED" || r.status === "EXECUTED"
    );
    if (existingOpen) {
      return res.json({ success: true, alreadyRequested: true, refundRequest: existingOpen });
    }

    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    const customerNote = String(req.body?.customerNote || req.body?.note || "").trim().slice(0, 500);
    const cardRaw = normalizeDigits(String(req.body?.cardOrIban || "").trim()).replace(/\s+/g, "");
    const cardOrIbanMasked = cardRaw
      ? cardRaw.length > 8
        ? `${cardRaw.slice(0, 4)}••••${cardRaw.slice(-4)}`
        : cardRaw
      : "";
    const requestedAmount = req.body?.amount ? Math.round(Number(req.body.amount)) : Number(order.totalAmount || 0);

    if (reason.length < 4) {
      return res.status(400).json({ error: "ذکر دلیل درخواست عودت وجه (حداقل ۴ کاراکتر) الزامی است." });
    }
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > Number(order.totalAmount || 0)) {
      return res.status(400).json({ error: "مبلغ درخواستی بازپرداخت معتبر نیست." });
    }

    const created = CommerceDB.createRefundRequest({
      orderId: order.id,
      orderNumber: order.orderNumber,
      requestedAmount,
      reason,
      customerNote,
      cardOrIbanMasked,
      requestedByType: "CUSTOMER",
      requestedByActor: order.phone ? `cust_${order.phone.slice(-4)}` : "customer",
      status: "REQUESTED",
    });

    await dispatchHybridNotification({
      orderId: order.id,
      orderNumber: order.orderNumber,
      eventType: "REFUND_UPDATED",
      recipientPhone: order.phone,
      customerName: order.customerName,
      refundStatus: "ثبت درخواست عودت وجه (در انتظار بررسی)",
      dedupeKeyOverride: `${order.id}:REFUND_REQUESTED`,
    }).catch(() => {});

    return res.status(201).json({ success: true, refundRequest: created });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت درخواست بازپرداخت" });
  }
});

hybridRouter.get("/customer/orders/:orderNumber/refund-requests", (req, res) => {
  try {
    const order = CommerceDB.getOrderByIdOrNumber(req.params.orderNumber);
    if (!order) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }
    if (!isOrderOwnerOrAdmin(req, order)) {
      return res.status(401).json({
        error: "برای مشاهده وضعیت بازپرداخت، احراز هویت مالک سفارش الزامی است.",
        code: "CUSTOMER_AUTH_REQUIRED",
      });
    }
    return res.json({ success: true, refundRequests: CommerceDB.listRefundRequests(order.id) });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت وضعیت درخواست‌های بازپرداخت" });
  }
});

hybridRouter.get("/admin/refund-requests", requireRole("SUPER_ADMIN", "PUBLISHER"), (req, res) => {
  try {
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : undefined;
    return res.json({ success: true, refundRequests: CommerceDB.listRefundRequests(orderId, 200) });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت فهرست بازپرداخت‌ها" });
  }
});

hybridRouter.post("/admin/refund-requests", requireRole("SUPER_ADMIN", "PUBLISHER"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const orderIdParam = String(req.body?.orderId || req.body?.orderNumber || "").trim();
    const order = CommerceDB.getOrderByIdOrNumber(orderIdParam);
    if (!order) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }
    if (order.status !== "PAID" && order.status !== "FULFILLING" && order.status !== "SHIPPED" && order.status !== "DELIVERED") {
      return res.status(409).json({ error: `فقط سفارش‌های پرداخت‌شده قابل ثبت بازپرداخت هستند (وضعیت: ${order.status}).` });
    }
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    const requestedAmount = req.body?.amount ? Math.round(Number(req.body.amount)) : Number(order.totalAmount || 0);
    if (reason.length < 4) {
      return res.status(400).json({ error: "دلیل ثبت بازپرداخت (حداقل ۴ کاراکتر) الزامی است." });
    }
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > Number(order.totalAmount || 0)) {
      return res.status(400).json({ error: "مبلغ بازپرداخت نامعتبر است." });
    }

    const created = CommerceDB.createRefundRequest({
      orderId: order.id,
      orderNumber: order.orderNumber,
      requestedAmount,
      reason,
      customerNote: String(req.body?.note || "").trim(),
      requestedByType: "ADMIN",
      requestedByActor: actor.username,
      status: req.body?.autoApprove ? "APPROVED" : "REQUESTED",
    });

    if (req.body?.autoApprove && created) {
      CommerceDB.updateRefundRequest(created.id, {
        status: "APPROVED",
        reviewedBy: actor.username,
        reviewedAt: new Date().toISOString(),
        reviewNote: "تایید همزمان هنگام ثبت توسط مدیر",
      });
    }

    CommerceDB.recordAdminOperation({
      operationType: "REFUND_REQUEST_CREATE",
      mode: "MANUAL",
      targetType: "REFUND",
      targetId: created?.id || order.orderNumber,
      actor: actor.username,
      actorRole: actor.role,
      reason,
      details: { orderNumber: order.orderNumber, requestedAmount },
    });

    return res.status(201).json({
      success: true,
      refundRequest: created ? CommerceDB.getRefundRequestById(created.id) : created,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ایجاد پرونده بازپرداخت" });
  }
});

hybridRouter.post("/admin/refund-requests/:id/review", requireRole("SUPER_ADMIN", "PUBLISHER"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const existing = CommerceDB.getRefundRequestById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: "درخواست بازپرداخت یافت نشد." });
    }
    if (existing.status !== "REQUESTED") {
      return res.status(409).json({ error: `درخواست در وضعیت ${existing.status} است و قابل بررسی مجدد نیست.` });
    }
    const decision = String(req.body?.decision || "").toUpperCase();
    const note = String(req.body?.note || req.body?.reviewNote || "").trim().slice(0, 400);
    if (decision !== "APPROVE" && decision !== "REJECT") {
      return res.status(400).json({ error: "تصمیم باید APPROVE یا REJECT باشد." });
    }
    if (note.length < 4) {
      return res.status(400).json({ error: "ثبت توضیح بررسی مدیر (حداقل ۴ کاراکتر) الزامی است." });
    }

    const nextStatus = decision === "APPROVE" ? "APPROVED" : "REJECTED";
    const updated = CommerceDB.updateRefundRequest(existing.id, {
      status: nextStatus,
      reviewedBy: actor.username,
      reviewedAt: new Date().toISOString(),
      reviewNote: note,
    });

    CommerceDB.recordAdminOperation({
      operationType: "REFUND_REQUEST_REVIEW",
      mode: "MANUAL",
      targetType: "REFUND",
      targetId: existing.id,
      actor: actor.username,
      actorRole: actor.role,
      reason: note,
      details: { orderNumber: existing.orderNumber, decision: nextStatus },
    });

    const order = CommerceDB.getOrderByIdOrNumber(existing.orderId);
    if (order) {
      await dispatchHybridNotification({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType: "REFUND_UPDATED",
        recipientPhone: order.phone,
        customerName: order.customerName,
        refundStatus: nextStatus === "APPROVED" ? "تایید شده (در صف پرداخت مالی)" : "رد شده",
        dedupeKeyOverride: `${order.id}:REFUND_REVIEW_${existing.id}`,
      }).catch(() => {});
    }

    return res.json({ success: true, refundRequest: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در بررسی درخواست بازپرداخت" });
  }
});

hybridRouter.post("/admin/refund-requests/:id/execute", requireRole("SUPER_ADMIN", "PUBLISHER"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const existing = CommerceDB.getRefundRequestById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: "درخواست بازپرداخت یافت نشد." });
    }
    if (existing.status !== "APPROVED") {
      return res.status(409).json({
        error: `اجرای بازپرداخت فقط پس از تایید (APPROVED) مجاز است (وضعیت فعلی: ${existing.status}).`,
      });
    }

    const order = CommerceDB.getOrderByIdOrNumber(existing.orderId);
    if (!order) {
      return res.status(404).json({ error: "سفارش متناظر یافت نشد." });
    }

    // Ensure order status is temporarily normalised to PAID if it was FULFILLING/SHIPPED/DELIVERED before invoking PaymentStateMachine
    if (order.status === "FULFILLING" || order.status === "SHIPPED" || order.status === "DELIVERED") {
      CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({ order: curr, status: "PAID" }));
    }

    const txs = CommerceDB.getPaymentTransactionsByOrder(order.id);
    const paidTx = txs.find((t) => t.status === "SUCCESS");
    const paidProvider = String(paidTx?.provider || "").toLowerCase();
    const autoRefundSupported = supportsGatewayRefund(paidProvider);

    const paymentReference = String(req.body?.paymentReference || req.body?.providerRef || "").trim();
    const evidence = String(req.body?.evidence || "").trim();
    const manualRefundConfirmed = Boolean(req.body?.manualRefundConfirmed) || !autoRefundSupported;

    if (!autoRefundSupported) {
      if (paymentReference.length < 4 || evidence.length < 4) {
        return res.status(400).json({
          error: "درگاه بانکی عودت خودکار ندارد؛ ثبت شماره پیگیری واریز بانکی (paymentReference) و مدرک/توضیح تسویه (evidence) الزامی است.",
        });
      }
    }

    const result = paymentStateMachine.processRefund({
      orderId: order.id,
      idempotencyKey: `refreq_exec_${existing.id}`,
      amount: existing.requestedAmount,
      reason: `${existing.reason}${evidence ? ` | ${evidence}` : ""}`,
      manualRefundConfirmed,
      providerRef: paymentReference || undefined,
    });

    const executionMode = autoRefundSupported ? "AUTOMATIC" : "MANUAL";
    const updated = CommerceDB.updateRefundRequest(existing.id, {
      status: "EXECUTED",
      executedBy: actor.username,
      executedAt: new Date().toISOString(),
      executionMode,
      paymentReference: paymentReference || result.refundTransactionId,
      evidence: evidence || "تسویه با مرجع تراکنش ثبت شد",
      refundTxId: result.refundTransactionId,
    });

    CommerceDB.recordAdminOperation({
      operationType: "REFUND_REQUEST_EXECUTE",
      mode: executionMode,
      targetType: "REFUND",
      targetId: existing.id,
      actor: actor.username,
      actorRole: actor.role,
      reason: evidence || existing.reason,
      details: {
        orderNumber: existing.orderNumber,
        amount: existing.requestedAmount,
        paymentReference: paymentReference || result.refundTransactionId,
        refundTxId: result.refundTransactionId,
      },
    });

    await dispatchHybridNotification({
      orderId: order.id,
      orderNumber: order.orderNumber,
      eventType: "REFUND_UPDATED",
      recipientPhone: order.phone,
      customerName: order.customerName,
      refundStatus: `وجه به مبلغ ${existing.requestedAmount.toLocaleString("fa-IR")} تومان بازپرداخت شد (مرجع: ${paymentReference || result.refundTransactionId})`,
      dedupeKeyOverride: `${order.id}:REFUND_EXECUTED_${existing.id}`,
    }).catch(() => {});

    const refreshedOrder = CommerceDB.getOrderByIdOrNumber(order.id);
    return res.json({
      success: true,
      refundRequest: updated,
      refundResult: result,
      order: refreshedOrder,
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    return res.status(status).json({
      error: status >= 400 && status < 500 ? err?.message : "خطا در اجرای بازپرداخت",
    });
  }
});

hybridRouter.post("/admin/refund-requests/:id/verify", requireRole("SUPER_ADMIN", "PUBLISHER"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const existing = CommerceDB.getRefundRequestById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: "درخواست بازپرداخت یافت نشد." });
    }
    if (existing.status !== "EXECUTED") {
      return res.status(409).json({
        error: `تایید نهایی عودت وجه فقط پس از مرحله EXECUTED مجاز است (وضعیت فعلی: ${existing.status}).`,
      });
    }
    const note = String(req.body?.note || req.body?.verificationNote || "").trim().slice(0, 400);
    if (note.length < 4) {
      return res.status(400).json({ error: "توضیح تایید نهایی تطبیق حساب بانکی (حداقل ۴ کاراکتر) الزامی است." });
    }

    const updated = CommerceDB.updateRefundRequest(existing.id, {
      status: "VERIFIED",
      verifiedBy: actor.username,
      verifiedAt: new Date().toISOString(),
      verificationNote: note,
    });

    CommerceDB.recordAdminOperation({
      operationType: "REFUND_REQUEST_VERIFY",
      mode: "MANUAL",
      targetType: "REFUND",
      targetId: existing.id,
      actor: actor.username,
      actorRole: actor.role,
      reason: note,
      details: { orderNumber: existing.orderNumber, paymentReference: existing.paymentReference },
    });

    const order = CommerceDB.getOrderByIdOrNumber(existing.orderId);
    if (order) {
      await dispatchHybridNotification({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType: "REFUND_UPDATED",
        recipientPhone: order.phone,
        customerName: order.customerName,
        refundStatus: "نهایی و تاییدشده در حساب مالی",
        dedupeKeyOverride: `${order.id}:REFUND_VERIFIED_${existing.id}`,
      }).catch(() => {});
    }

    return res.json({ success: true, refundRequest: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در تایید نهایی بازپرداخت" });
  }
});

// ============================================================================
// PHASE 8: HYBRID ADMIN OPERATIONS STATUS OVERVIEW
// ============================================================================
hybridRouter.get("/admin/hybrid-operations/status", requireRole("SUPER_ADMIN", "PUBLISHER", "EDITOR"), (_req, res) => {
  try {
    const overview = getHybridCapabilitiesStatus();
    return res.json({ success: true, ...overview });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت وضعیت عملیات هیبریدی" });
  }
});
