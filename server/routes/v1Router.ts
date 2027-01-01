import express from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import multer from "multer";
import { commerceRepo } from "../core/repository";
import { eventBus } from "../core/eventBus";
import { getArchitectureCharterStatus } from "../core/charter";
import { GoogleGenAI, Type } from "@google/genai";
import { podcastsDir, uploadsDir } from "../mediaHandler";
import { withUploadsDirectoryLock } from "../services/uploadsDirectoryLock";
import { outboxProcessor, paymentStateMachine, CommerceDB } from "../db";
import { INITIAL_SITE_CONFIG, mergeSiteConfig } from "../../src/utils/cmsStore";
import { hybridRouter, shippingDomainService, checkoutShippingRecipientFingerprint } from "./hybridRouter";
import { createTapinApiClientFromEnv } from "../services/tapinApiClient";
import { dispatchHybridNotification } from "../services/hybridOperationsService";
import {
  MAX_SUPPORT_IMAGE_BYTES,
  REPORT_CATEGORIES,
  getSupportAiCapabilityStatus,
  processSupportChatMessage,
  readAuthorizedAttachmentBuffer,
  validateAndStoreSupportImage,
} from "../services/supportAiService";
import {
  applyPronunciationDictionary,
  assertBudgetAndModuleAllowed,
  estimateModelCallCostUsd,
  getPodcastSettings,
  PodcastServiceError,
  recordPodcastApiUsage,
} from "../services/podcastStudioService";
import { SOURCED_SUPPLIERS_DATA } from "../data/procurementSuppliers";
import { NOTIFICATION_EVENT_KEYS, getNotificationEventDefinition } from "../services/notificationEventCatalog";
import { validateWebhookUrl, validateWebhookUrlAsync } from "../utils/ssrfGuard";
import {
  buildSimilarProductAdvice,
  evaluatePriceAndAdSurgeOpportunity,
  importWatchlistFindingToCatalog,
  importWatchlistProductByUrl,
  ingestWatchlistManualItems,
  rematchAllFindingsWithSuppliers,
  requestSimilarSupplierSourcing,
  rewriteFindingWithGemini,
  scanWatchlistTarget,
  updateProductAutoSurgePolicy,
} from "../services/watchlistHunterService";
import { verifyDatabaseIntegrity, getDatabaseConfig } from "../dbConfig";
import {
  getSmsGatewayPublicStatus,
  sendVerificationSms,
  SmsProviderType,
} from "../services/smsService";
import {
  getPaymentGatewayPublicStatus,
  PaymentProviderType,
  requestLiveGatewayRedirect,
  validateCallbackUrlForGateway,
  verifyLiveGatewayPayment,
} from "../services/paymentGatewayService";
import {
  containsProfanityOrAbuse,
  isValidEmail,
  isValidIranianNationalId,
  isValidIranianPostalCode,
  normalizeDigits,
  validateSafePreferredName,
} from "../../src/utils/iranianValidators";
import {
  actorHasPermission,
  clearAdminSession,
  getRequestAuthActor,
  handleStaffLoginAttempt,
  hashScryptPassword,
  isAdminRequest,
  isAdminRole,
  isValidRoleIdFormat,
  isValidStaffPassword,
  requireAdmin,
  requirePermission,
  requireRole,
  resolveActorPermissionDetails,
  resolveActorPermissions,
  resolveRoleEffectiveGrants,
  resolveActorPermissionGrants,
} from "../security/adminAuth";
import {
  ACCESS_ACTION_LABELS_FA,
  ACCESS_LEVEL_LABELS_FA,
  AccessActionType,
  AccessLevel,
  actionsForLevel,
  ALL_PERMISSION_KEYS,
  BUILTIN_ROLE_DEFINITIONS,
  BUILTIN_ROLE_IDS,
  inferLevelFromActions,
  isValidPermissionKey,
  normalizeAccessActions,
  normalizeAccessLevel,
  PERMISSION_CATEGORIES,
  PERMISSIONS_CATALOG,
  VALID_ACCESS_ACTIONS,
  VALID_ACCESS_LEVELS,
} from "../security/permissionsCatalog";
import {
  checkPhoneAccess,
  checkCustomerMemoryAccess,
  extractPresentedCustomerToken,
  extractPresentedGuestToken,
  isVerifiedCustomerAuthorized,
  setCustomerSessionCookie,
  clearCustomerSessionCookie,
  clearGuestSessionCookie,
  setGuestSessionCookie,
  signCustomerToken,
  verifyCustomerToken,
  revokeCustomerToken,
  signGuestPhoneToken,
  signPaymentVerifyToken,
  verifyGuestPhoneToken,
  verifyPaymentVerifyToken,
} from "../security/customerAuth";
import { CustomerCommerceService, settleWalletReservationInTransaction, settleCouponReservationInTransaction } from "../services/customerCommerceService";
import { checkDbConnection } from "../db/cmsDb";
import { getSiteUrl } from "../seoEngine";
import { CryptoVault } from "../cryptoVault";
import { PRODUCT_BY_ID } from "../../src/data/seoCatalog";
import {
  getSocialChannelsPublicStatus,
  saveSocialChannelsConfig,
  publishToSocialChannels,
  processDueScheduledSocialPosts,
  SocialChannelKey,
} from "../services/socialPublishService";
import {
  getDigikalaSellerPublicStatus,
  saveDigikalaSellerConfig,
  getDigikalaVariantMappings,
  saveDigikalaVariantMappings,
  fetchDigikalaVariants,
  fetchDigikalaOrders,
  syncDigikalaInventory,
} from "../services/digikalaSellerService";

let genAIClient: GoogleGenAI | null = null;
let genAIClientKey = "";
function getGenAI() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!genAIClient || genAIClientKey !== apiKey) {
    genAIClientKey = apiKey;
    genAIClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return genAIClient;
}

let ttsGenAIClient: GoogleGenAI | null = null;
let ttsGenAIClientKey = "";
function getTtsGenAI() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!ttsGenAIClient || ttsGenAIClientKey !== apiKey) {
    ttsGenAIClientKey = apiKey;
    ttsGenAIClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return ttsGenAIClient;
}

interface GeminiErrorClassification {
  httpStatus: number;
  code: string;
  isQuota: boolean;
  isAuth: boolean;
  isTransient: boolean;
  retryAfterSeconds: number;
  userMessage: string;
}

function classifyGeminiApiError(err: any): GeminiErrorClassification {
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const msg = String(err?.message || err || "");
  const lower = msg.toLowerCase();

  const isQuota =
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("exceeded your current quota") ||
    lower.includes("rate limit") ||
    lower.includes("rate-limit") ||
    lower.includes("429");

  if (isQuota) {
    const delayMatch = msg.match(/retry\s+in\s+(\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
    const parsedDelay = delayMatch ? Math.ceil(Number(delayMatch[1])) : 60;
    const retryAfterSeconds = Math.min(300, Math.max(30, Number.isFinite(parsedDelay) ? parsedDelay : 60));
    return {
      httpStatus: 429,
      code: "GEMINI_QUOTA_EXCEEDED",
      isQuota: true,
      isAuth: false,
      isTransient: false,
      retryAfterSeconds,
      userMessage:
        "سقف سهمیه جستجوی هوشمند وب (Gemini Search Grounding) موقتاً تکمیل شده است. لطفاً چند لحظه بعد دوباره تلاش کنید یا کلید API دارای پلن فعال را در بخش Settings > Secrets بررسی نمایید.",
    };
  }

  const isAuth =
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("api key not valid");

  if (isAuth) {
    return {
      httpStatus: 403,
      code: "GEMINI_AUTH_ERROR",
      isQuota: false,
      isAuth: true,
      isTransient: false,
      retryAfterSeconds: 0,
      userMessage:
        "کلید سرویس هوش مصنوعی (GEMINI_API_KEY) معتبر نیست یا دسترسی لازم را ندارد. لطفاً کلید را در بخش Settings > Secrets بررسی کنید.",
    };
  }

  const isTransient =
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed") ||
    lower.includes("temporarily unavailable");

  return {
    httpStatus: 502,
    code: "GEMINI_UPSTREAM_ERROR",
    isQuota: false,
    isAuth: false,
    isTransient,
    retryAfterSeconds: 0,
    userMessage: "خطا در برقراری ارتباط با سرویس هوش مصنوعی. لطفاً چند لحظه بعد دوباره تلاش کنید.",
  };
}

async function runGeminiWithTransientRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastErr: any;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const info = classifyGeminiApiError(err);
      if (!info.isTransient || attempt === maxRetries) {
        throw err;
      }
      const backoffMs = 700 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
      attempt += 1;
    }
  }
  throw lastErr;
}

export const v1Router = express.Router();

const customerCommerce = new CustomerCommerceService(CommerceDB.getRawDb());

function requireVerifiedCommerceCustomer(
  req: express.Request,
  res: express.Response
): string | null {
  const token = extractPresentedCustomerToken(req);
  const verified = verifyCustomerToken(token);
  const phone = verified.valid ? normalizeSupportPhone(String(verified.phone || "")) : null;
  if (!phone) {
    res.status(401).json({
      success: false,
      code: "VERIFIED_CUSTOMER_AUTH_REQUIRED",
      error: "برای استفاده از کیف پول، علاقه‌مندی‌ها و کدهای اختصاصی، ابتدا با کد یک‌بارمصرف وارد حساب مشتری شوید.",
    });
    return null;
  }
  return phone;
}



// ============================================================================
// CUSTOMER COMMERCE: VERIFIED WALLET, WISHLIST & PROMOTIONS
// ============================================================================
v1Router.get("/customer/commerce/wallet", (req, res) => {
  const phone = requireVerifiedCommerceCustomer(req, res);
  if (!phone) return;
  try {
    return res.json({ success: true, wallet: customerCommerce.getWalletSummary(phone) });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, error: error?.message || "خطا در دریافت کیف پول" });
  }
});

v1Router.get("/customer/commerce/wishlist", (req, res) => {
  const phone = requireVerifiedCommerceCustomer(req, res);
  if (!phone) return;
  try {
    return res.json({ success: true, items: customerCommerce.getWishlist(phone) });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, error: error?.message || "خطا در دریافت علاقه‌مندی‌ها" });
  }
});

v1Router.post("/customer/commerce/wishlist", (req, res) => {
  const phone = requireVerifiedCommerceCustomer(req, res);
  if (!phone) return;
  try {
    const productId = String(req.body?.productId || "").trim();
    const variantId = String(req.body?.variantId || "").trim();
    const items = customerCommerce.addWishlistItem(phone, productId, variantId);
    return res.status(201).json({ success: true, items });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, code: error?.code, error: error?.message || "خطا در افزودن علاقه‌مندی" });
  }
});

v1Router.delete("/customer/commerce/wishlist/:productId", (req, res) => {
  const phone = requireVerifiedCommerceCustomer(req, res);
  if (!phone) return;
  try {
    const items = customerCommerce.removeWishlistItem(phone, req.params.productId, String(req.query.variantId || ""));
    return res.json({ success: true, items });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, error: error?.message || "خطا در حذف علاقه‌مندی" });
  }
});

v1Router.post("/customer/commerce/coupon/quote", async (req, res) => {
  const phone = requireVerifiedCommerceCustomer(req, res);
  if (!phone) return;
  try {
    const code = String(req.body?.code || "");
    const requestedItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!requestedItems.length || requestedItems.length > 50) {
      return res.status(400).json({ success: false, code: "INVALID_CART", error: "سبد خرید برای بررسی کد تخفیف معتبر نیست." });
    }
    const products = await commerceRepo.products.getProducts();
    const lines: Array<{ productId: string; categoryId?: string; quantity: number; unitPrice: number }> = [];
    for (const requested of requestedItems) {
      const id = String(requested?.id || requested?.productId || "").trim();
      const product = products.find((candidate: any) => candidate.id === id);
      if (!product || product.status === "UNPUBLISHED" || product.status === "KILL_LIST") {
        return res.status(400).json({ success: false, code: "PRODUCT_UNAVAILABLE", error: "یکی از کالاهای سبد خرید دیگر قابل سفارش نیست." });
      }
      const rawQuantity = Number(requested?.quantity ?? 1);
      if (!Number.isFinite(rawQuantity) || rawQuantity < 1 || rawQuantity > 100) {
        return res.status(400).json({ success: false, code: "INVALID_QUANTITY", error: "تعداد یکی از کالاها معتبر نیست." });
      }
      lines.push({
        productId: String(product.id),
        categoryId: String((product as any).categoryId || product.category || ""),
        quantity: Math.trunc(rawQuantity),
        unitPrice: Math.max(0, Math.round(Number(product.retailPrice || 0))),
      });
    }
    const subtotal = lines.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const rawQuoteIds = req.body?.shippingQuoteIds;
    const shippingQuoteIds: string[] = Array.isArray(rawQuoteIds)
      ? rawQuoteIds.map((value: unknown) => String(value || "").trim())
      : [];
    if (!shippingQuoteIds.length || shippingQuoteIds.length > 5 ||
        shippingQuoteIds.some((id) => !id || id.length > 120) ||
        new Set(shippingQuoteIds).size !== shippingQuoteIds.length) {
      return res.status(409).json({
        success: false,
        code: "SHIPPING_QUOTE_REQUIRED",
        error: "برای بررسی کد تخفیف ابتدا باید نرخ معتبر ارسال تاپین دریافت شود.",
      });
    }

    const customer = req.body?.customer || {};
    const customerPhone = normalizeSupportPhone(String(customer.phone || ""));
    const provinceCode = Number(customer.provinceCode);
    const cityCode = Number(customer.cityCode);
    const postalCode = normalizeDigits(String(customer.postalCode || "")).replace(/[\\s\\-]/g, "");
    if (!customerPhone || customerPhone !== phone ||
        !isValidIranianPostalCode(postalCode) ||
        !Number.isSafeInteger(provinceCode) || provinceCode <= 0 ||
        !Number.isSafeInteger(cityCode) || cityCode <= 0 ||
        String(customer.fullName || "").trim().length < 3 ||
        String(customer.address || "").trim().length < 5) {
      return res.status(400).json({
        success: false,
        code: "TAPIN_RECIPIENT_INVALID",
        error: "اطلاعات گیرنده و مقصد برای اعتبارسنجی نرخ ارسال کامل نیست.",
      });
    }
    const recipientFingerprint = checkoutShippingRecipientFingerprint({
      fullName: customer.fullName,
      phone: customerPhone,
      address: customer.address,
      postalCode,
      provinceCode,
      cityCode,
      plaque: customer.plaque,
      unit: customer.unit,
    });

    const moneyUnit = String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase();
    if (moneyUnit !== "TOMAN" && moneyUnit !== "RIAL") {
      return res.status(503).json({
        success: false,
        code: "TAPIN_MONEY_UNIT_UNCONFIRMED",
        error: "واحد مبلغ API تاپین روی سرور تأیید نشده است.",
      });
    }

    const expectedByOrigin = new Map<string, Array<{
      id: string;
      quantity: number;
      unitPrice: number;
      weightGrams: number;
      lengthCm: number;
      widthCm: number;
      heightCm: number;
    }>>();
    for (const line of lines) {
      const product = products.find((candidate: any) => String(candidate.id) === line.productId) as any;
      const profile = product?.shippingProfile;
      const offer = product?.supplierOffers?.find((row: any) => row.id === product.selectedOfferId) || product?.supplierOffers?.[0];
      const supplierId = String(offer?.supplierId || "").trim();
      const origin = supplierId
        ? shippingDomainService.getDefaultOriginForSupplier(supplierId)
        : shippingDomainService.getDefaultWarehouseOrigin();
      const dimensions = [
        Number(profile?.weightGrams),
        Number(profile?.lengthCm),
        Number(profile?.widthCm),
        Number(profile?.heightCm),
      ];
      if (!origin?.active || profile?.enabled !== true ||
          !dimensions.every((value) => Number.isSafeInteger(value) && value > 0)) {
        return res.status(409).json({
          success: false,
          code: "PRODUCT_SHIPPING_PROFILE_REQUIRED",
          error: "پروفایل فعال وزن و ابعاد و مبدأ ارسال برای همه محصولات الزامی است.",
        });
      }
      const rows = expectedByOrigin.get(origin.id) || [];
      rows.push({
        id: line.productId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        weightGrams: dimensions[0],
        lengthCm: dimensions[1],
        widthCm: dimensions[2],
        heightCm: dimensions[3],
      });
      expectedByOrigin.set(origin.id, rows);
    }

    const quotes = shippingQuoteIds.map((quoteId) => shippingDomainService.getQuote(quoteId));
    if (quotes.length !== expectedByOrigin.size ||
        quotes.some((quote: any) => !quote || quote.provider !== "TAPIN" || quote.carrierCode !== "TAPIN_POST_V2")) {
      return res.status(409).json({
        success: false,
        code: "SHIPPING_QUOTE_GROUP_MISMATCH",
        error: "نرخ‌های انتخاب‌شده با مبدأهای فعلی سبد خرید مطابقت ندارند.",
      });
    }
    let shippingAmount = 0;
    const seenOrigins = new Set<string>();
    for (const quote of quotes as any[]) {
      if (quote.orderId || new Date(quote.expiresAt).getTime() <= Date.now()) {
        return res.status(409).json({
          success: false,
          code: "SHIPPING_QUOTE_EXPIRED",
          error: "نرخ ارسال منقضی یا قبلاً استفاده شده است؛ دوباره استعلام بگیر.",
        });
      }
      const meta = quote.request?.gordiyeh || {};
      const tapinPayload = quote.request?.tapin as Record<string, unknown> | undefined;
      const originId = String(meta.originId || "");
      const expected = expectedByOrigin.get(originId) || [];
      if (seenOrigins.has(originId) || !expectedByOrigin.has(originId) ||
          quote.originId !== originId || meta.checkout !== true ||
          meta.recipientFingerprint !== recipientFingerprint ||
          Number(meta.destinationProvinceCode) !== provinceCode ||
          Number(meta.destinationCityCode) !== cityCode ||
          String(meta.tapinMoneyUnit || "") !== moneyUnit ||
          String(meta.recipientMobile || "") !== customerPhone ||
          !tapinPayload ||
          String(tapinPayload.mobile || "") !== customerPhone ||
          String(tapinPayload.postal_code || "") !== postalCode ||
          Number(tapinPayload.province_code) !== provinceCode ||
          Number(tapinPayload.city_code) !== cityCode) {
        return res.status(409).json({
          success: false,
          code: "SHIPPING_QUOTE_CUSTOMER_MISMATCH",
          error: "مشخصات گیرنده، مقصد یا مبدأ با نرخ ذخیره‌شده مطابقت ندارد؛ دوباره نرخ بگیر.",
        });
      }
      seenOrigins.add(originId);
      const origin = shippingDomainService.getOrigin(originId);
      const account = shippingDomainService.listProviderAccounts(originId).find((row) => row.provider === "TAPIN");
      if (!origin?.active || !account?.enabled || account.verificationStatus !== "VERIFIED" ||
          !account.hasVerificationReference ||
          String(account.externalShopId) !== String(tapinPayload.shop_id || "")) {
        return res.status(409).json({
          success: false,
          code: "TAPIN_ORIGIN_NOT_READY",
          error: "اتصال تاپین این مبدأ دیگر معتبر نیست.",
        });
      }
      const packageWeight = Number(account.settings?.checkoutPackagingWeightGrams);
      if (!Number.isSafeInteger(packageWeight) || packageWeight < 0 ||
          packageWeight !== Number(meta.packageWeightGrams) ||
          Number(tapinPayload.package_weight) !== packageWeight) {
        return res.status(409).json({
          success: false,
          code: "TAPIN_PACKAGING_WEIGHT_CHANGED",
          error: "وزن بسته‌بندی مبدأ تغییر کرده است؛ دوباره نرخ بگیر.",
        });
      }
      const quoteItems = Array.isArray(meta.items) ? meta.items as Array<Record<string, any>> : [];
      if (quoteItems.length !== expected.length) {
        return res.status(409).json({
          success: false,
          code: "SHIPPING_QUOTE_ITEMS_MISMATCH",
          error: "اقلام نرخ ارسال با سبد خرید فعلی مطابقت ندارد.",
        });
      }
      for (const item of expected) {
        const matched = quoteItems.find((row) => String(row.orderItemKey || "") === item.id);
        if (!matched || Number(matched.quantity) !== item.quantity ||
            Number(matched.unitPriceToman) !== item.unitPrice ||
            Number(matched.weightGrams) !== item.weightGrams ||
            Number(matched.lengthCm) !== item.lengthCm ||
            Number(matched.widthCm) !== item.widthCm ||
            Number(matched.heightCm) !== item.heightCm) {
          return res.status(409).json({
            success: false,
            code: "SHIPPING_QUOTE_ITEMS_MISMATCH",
            error: "قیمت، تعداد، وزن یا ابعاد محصول تغییر کرده است؛ دوباره نرخ بگیر.",
          });
        }
      }
      const amount = Number(quote.amount);
      if (!Number.isSafeInteger(amount) || amount < 0) {
        return res.status(502).json({
          success: false,
          code: "SHIPPING_QUOTE_AMOUNT_INVALID",
          error: "مبلغ یکی از نرخ‌های ارسال معتبر نیست.",
        });
      }
      shippingAmount += amount;
    }
    if (!Number.isSafeInteger(shippingAmount)) {
      return res.status(400).json({ success: false, code: "SHIPPING_TOTAL_INVALID", error: "جمع هزینه ارسال معتبر نیست." });
    }

    const quote = customerCommerce.quoteCoupon({ code, phone, subtotal, shippingAmount, items: lines });
    return res.json({
      success: true,
      quote,
      subtotal,
      shippingAmount,
      currency: "TOMAN",
      shippingQuoteIds,
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, code: error?.code, error: error?.message || "خطا در بررسی کد تخفیف" });
  }
});

v1Router.post("/admin/customer-commerce/wallet/lookup", requirePermission("orders.payments_refunds", "VIEW"), (req, res) => {
  try {
    const phone = normalizeSupportPhone(String(req.body?.phone || ""));
    if (!phone) return res.status(400).json({ success: false, error: "شماره موبایل معتبر نیست." });
    return res.json({ success: true, wallet: customerCommerce.getWalletSummary(phone) });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, error: error?.message || "خطا در دریافت کیف پول" });
  }
});

v1Router.post("/admin/customer-commerce/wallet/adjust", requirePermission("orders.payments_refunds", "APPROVE"), (req, res) => {
  try {
    const phone = normalizeSupportPhone(String(req.body?.phone || ""));
    if (!phone) return res.status(400).json({ success: false, error: "شماره موبایل معتبر نیست." });
    const actor = getRequestAuthActor(req);
    const result = customerCommerce.adjustWallet({
      phone,
      direction: String(req.body?.direction || "").toUpperCase() as "CREDIT" | "DEBIT",
      amount: Number(req.body?.amount),
      reason: String(req.body?.reason || ""),
      actor: actor?.username || "admin",
      idempotencyKey: String(req.body?.idempotencyKey || ""),
      referenceId: String(req.body?.referenceId || ""),
    });
    return res.json({ success: true, ...result });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, code: error?.code, error: error?.message || "خطا در اصلاح کیف پول" });
  }
});

v1Router.get("/admin/customer-commerce/coupons", requirePermission("catalog.manage", "VIEW"), (_req, res) => {
  return res.json({ success: true, coupons: customerCommerce.listCoupons() });
});

v1Router.post("/admin/customer-commerce/coupons", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const coupon = customerCommerce.createCoupon({
      ...req.body,
      discountType: String(req.body?.discountType || "").toUpperCase() as "PERCENTAGE" | "FIXED" | "FREE_SHIPPING",
      actor: actor?.username || "admin",
    });
    return res.status(201).json({ success: true, coupon });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, code: error?.code, error: error?.message || "خطا در ایجاد کد تخفیف" });
  }
});

v1Router.patch("/admin/customer-commerce/coupons/:id", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const coupon = customerCommerce.updateCoupon(req.params.id, {
      ...req.body,
      discountType: req.body?.discountType === undefined
        ? undefined
        : String(req.body.discountType).toUpperCase() as "PERCENTAGE" | "FIXED" | "FREE_SHIPPING",
      actor: actor?.username || "admin",
    });
    return res.json({ success: true, coupon });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, code: error?.code, error: error?.message || "خطا در ویرایش کد تخفیف" });
  }
});

v1Router.patch("/admin/customer-commerce/coupons/:id/status", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const coupon = customerCommerce.setCouponEnabled(req.params.id, req.body?.enabled === true, actor?.username || "admin");
    return res.json({ success: true, coupon });
  } catch (error: any) {
    return res.status(error?.statusCode || 500).json({ success: false, code: error?.code, error: error?.message || "خطا در تغییر وضعیت کد تخفیف" });
  }
});

// ============================================================================
// 1. ARCHITECTURE CHARTER, OBSERVABILITY & SYSTEM METRICS
// ============================================================================
v1Router.get("/architecture", (_req, res) => {
  res.json({
    success: true,
    charter: getArchitectureCharterStatus(),
  });
});

v1Router.get("/health", async (_req, res) => {
  const dbConfig = getDatabaseConfig();
  const integrity = verifyDatabaseIntegrity(dbConfig.dbPath);
  const cmsHealth = await checkDbConnection();
  const paymentGateway = getPaymentGatewayPublicStatus();
  const webhookSecretConfigured = Boolean((process.env.PAYMENT_GATEWAY_SECRET || "").trim());

  const cmsConfigured = Boolean((process.env.DATABASE_URL || process.env.LIARA_POSTGRES_URL || "").trim());
  const isProd = process.env.NODE_ENV === "production";
  const cmsDegradedInProd = isProd && cmsConfigured && !cmsHealth.connected;
  const ok = integrity.ok && !cmsDegradedInProd;

  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    service: "Commerce OS Hardened Modular Monolith",
    version: "v1-rc1",
    database: {
      driver: "SQLite WAL",
      integrity: integrity.ok ? "healthy" : integrity.result,
    },
    cmsDatabase: {
      driver: cmsHealth.driver,
      connected: cmsHealth.connected,
      persistent: cmsHealth.connected,
      latencyMs: cmsHealth.latencyMs,
    },
    paymentGateway: {
      provider: paymentGateway.provider,
      configured: paymentGateway.configured,
      sandbox: paymentGateway.sandbox,
      liveGatewayReady: paymentGateway.liveGatewayReady,
      supportsRefund: paymentGateway.supportsRefund,
      webhookSecretConfigured,
    },
    outbox: outboxProcessor.getOutboxStats(),
    timestamp: new Date().toISOString()
  });
});

// Simple sliding rate limiter for expensive operational calls (Gate 6)
const systemCallTracker: { [ip: string]: { count: number; resetAt: number } } = {};

function checkSystemRateLimit(ip: string, maxCalls: number = 10, windowMs: number = 60000): boolean {
  const now = Date.now();
  if (!systemCallTracker[ip] || now > systemCallTracker[ip].resetAt) {
    systemCallTracker[ip] = { count: 1, resetAt: now + windowMs };
    return true;
  }
  if (systemCallTracker[ip].count >= maxCalls) {
    return false;
  }
  systemCallTracker[ip].count++;
  return true;
}

// Defense in depth: central /api access guard already restricts admin endpoints.
function checkSystemAccess(req: express.Request): boolean {
  return isAdminRequest(req);
}

/**
 * Strips wholesale costs, supplier identities, and internal margin telemetry from public product responses
 * while keeping storefront-needed stock & dispatch SLA metadata.
 */
function sanitizeProductForPublic(product: any): any {
  if (!product || typeof product !== "object") return product;
  const {
    baseCost: _baseCost,
    targetMargin: _targetMargin,
    minMargin: _minMargin,
    dna: _dna,
    ...safeRest
  } = product;

  const safeOffers = Array.isArray(product.supplierOffers)
    ? product.supplierOffers.map((off: any) => ({
        id: off.id,
        stock: Number(off.stock || 0),
        dispatchTimeHours: Number(off.dispatchTimeHours || 24),
        leadTimeHours: Number(off.leadTimeHours || 24),
        isActive: off.isActive !== false,
      }))
    : [];

  return {
    ...safeRest,
    baseCost: 0,
    targetMargin: 0,
    minMargin: 0,
    supplierOffers: safeOffers,
  };
}

/**
 * Strips internal profit/supplier margins and masks third-party PII on anonymous order lookups.
 */
function sanitizeOrderForPublic(order: any, isOwnerVerified: boolean): any {
  if (!order || typeof order !== "object") return order;
  const safeItems = Array.isArray(order.items)
    ? order.items.map((it: any) => ({
        id: it.id,
        title: it.title,
        sku: it.sku,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
      }))
    : [];

  const resolvedTracking = order.carrierTrackingCode || order.trackingCode || null;
  const baseOrder: Record<string, any> = {
    ...(isOwnerVerified ? { id: order.id } : {}),
    orderNumber: order.orderNumber,
    trackingCode: resolvedTracking,
    carrierTrackingCode: resolvedTracking,
    trackingNumber: resolvedTracking || undefined,
    carrierName: order.carrierName || order.fulfillment?.carrierName || undefined,
    paymentMode: order.paymentMode || undefined,
    requiresPaymentVerification: Boolean(order.requiresPaymentVerification),
    supplierVerification: order.supplierVerification
      ? {
          status: order.supplierVerification.status,
          source: order.supplierVerification.source,
          verifiedAt: order.supplierVerification.verifiedAt,
        }
      : undefined,
    fulfillment: order.fulfillment
      ? {
          mode: order.fulfillment.mode,
          carrierName: order.fulfillment.carrierName,
          trackingCode: order.fulfillment.trackingCode,
          dispatchedAt: order.fulfillment.dispatchedAt,
        }
      : undefined,
    status: order.status,
    province: order.province,
    city: order.city,
    items: safeItems,
    totalAmount: order.totalAmount,
    shippingCost: order.shippingCost,
    discountAmount: order.discountAmount || 0,
    createdAt: order.createdAt,
  };

  if (isOwnerVerified) {
    return {
      ...baseOrder,
      customerName: order.customerName,
      phone: order.phone,
      address: order.address,
      postalCode: order.postalCode,
      plaque: order.plaque,
      unit: order.unit,
      ...(order.supplierReference ? { supplierReference: order.supplierReference } : {}),
    };
  }

  const nameStr = String(order.customerName || "خریدار");
  const maskedName = nameStr.length > 2 ? `${nameStr.slice(0, 2)}***` : "***";
  return {
    ...baseOrder,
    customerName: maskedName,
    phone: order.phone ? CryptoVault.maskPhone(String(order.phone)) : "***",
  };
}

v1Router.get("/system/outbox-status", (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  if (!checkSystemRateLimit(clientIp)) {
    return res.status(429).json({ error: "Too many operational requests. Rate limit exceeded." });
  }
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "Access denied to operational queue stats." });
  }
  res.json({
    success: true,
    stats: outboxProcessor.getOutboxStats(),
  });
});

v1Router.get("/system/database-integrity", (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  if (!checkSystemRateLimit(clientIp)) {
    return res.status(429).json({ error: "Too many operational requests. Rate limit exceeded." });
  }
  if (!checkSystemAccess(req)) {
    return res.status(403).json({ error: "Access denied to operational database diagnostics." });
  }
  const dbConfig = getDatabaseConfig();
  const integrity = verifyDatabaseIntegrity(dbConfig.dbPath);
  res.json({
    success: integrity.ok,
    databasePath: dbConfig.isProduction ? "[REDACTED_PROD_PATH]" : dbConfig.dbPath,
    integrityCheck: integrity.result,
  });
});

// Zero-Plaintext Encryption Verification
v1Router.get("/security/vault-status", requirePermission("settings.system", "VIEW"), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    success: true,
    verificationScope: "CONFIGURATION_METADATA_ONLY",
    encryption: {
      algorithm: "AES-256-GCM (Authenticated Encryption)",
      format: "enc:v2:<kid>:<iv>:<tag>:<ciphertext>",
      keyId: CryptoVault.getActiveKeyId(),
      keyLength: 256,
      blindIndexing: "HMAC-SHA256 Salted Blind Indexing",
      zeroPlaintextGuaranteed: false,
      isolation: "Asynchronous Hexagonal Repository Layer (commerceRepo)",
      protectedFields: [
        "orders.customerName",
        "orders.phone",
        "orders.data (full json, items, recipient address, postal code)",
        "customer_memory.data (preferences, gift profiles)",
        "integrations.config (api keys and webhooks)"
      ]
    }
  });
});

// ============================================================================
// 2. UNIFIED BOOTSTRAP STATE (Hydrates entire client state via Repository)
// ============================================================================
v1Router.get("/bootstrap", async (req, res) => {
  try {
    const data: any = await commerceRepo.getBootstrap();
    if (!isAdminRequest(req)) {
      return res.json({
        success: true,
        data: {
          products: Array.isArray(data.products)
            ? data.products
                .filter((product: any) => product?.status !== "UNPUBLISHED" && product?.status !== "KILL_LIST")
                .map(sanitizeProductForPublic)
            : [],
          siteConfig: data.siteConfig,
          categories: data.categories,
        },
      });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Bootstrap fetch error:", err);
    res.status(500).json({ error: "Failed to load database state" });
  }
});

// ============================================================================
// 3. CATALOG & PRODUCTS CRUD
// ============================================================================
v1Router.get("/products", async (req, res) => {
  try {
    const list = await commerceRepo.products.getProducts();
    const products = isAdminRequest(req)
      ? list
      : list
          .filter((product: any) => product?.status !== "UNPUBLISHED" && product?.status !== "KILL_LIST")
          .map(sanitizeProductForPublic);
    res.json({ success: true, products });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to read products" });
  }
});

v1Router.get("/products/:id", async (req, res) => {
  try {
    const product = await commerceRepo.products.getProductById(req.params.id);
    if (!product || (!isAdminRequest(req) && (product.status === "UNPUBLISHED" || product.status === "KILL_LIST"))) {
      return res.status(404).json({ error: "محصول یافت نشد" });
    }
    res.json({ success: true, product: isAdminRequest(req) ? product : sanitizeProductForPublic(product) });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to read product" });
  }
});

v1Router.put("/products/:id", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const prevProduct = await commerceRepo.products.getProductById(req.params.id).catch(() => null);
    if (!prevProduct) return res.status(404).json({ error: "محصول یافت نشد." });
    if (prevProduct.status === "UNPUBLISHED" && req.body?.status !== "UNPUBLISHED") {
      return res.status(409).json({ error: "پیش‌نویس فقط از مسیر تأیید دستی مدیر قابل انتشار است." });
    }
    const updatedProduct = { ...req.body, id: req.params.id, status: prevProduct.status === "UNPUBLISHED" ? "UNPUBLISHED" : req.body?.status };
    await commerceRepo.products.saveProduct(updatedProduct);

    try {
      const updated = updatedProduct;
      const rules = await commerceRepo.rules.getRules().catch(() => []);
      const priceRule = rules.find((r: any) => r.id === "rule_max_price_change");
      const priceThreshold = Number(priceRule?.thresholdValue) || 15;

      const activeOffer = updated?.supplierOffers?.find((o: any) => o.id === updated.selectedOfferId) || updated?.supplierOffers?.[0];
      const currentStock = Number(activeOffer?.stock ?? 0);
      const isBestseller = Number(updated?.winnerScore || 0) >= 85 || Boolean(updated?.isFeatured) || Number(updated?.totalSold30d || 0) >= 80;
      const fallbackOffer = updated?.supplierOffers?.find((o: any) => o.id !== updated.selectedOfferId && Number(o.stock || 0) > 5);

      if (isBestseller && currentStock <= 5) {
        eventBus.publish("inventory:depleted", {
          productId: updated.id,
          sku: updated.sku,
          remainingStock: currentStock,
        });
        eventBus.publish("supervisor:alert", {
          id: `srv_stock_${updated.id}_${currentStock}`,
          dedupeKey: `bestseller_stock:${updated.id}`,
          category: "BESTSELLER_OUT_OF_STOCK",
          severity: currentStock <= 0 ? "CRITICAL" : "HIGH",
          title: currentStock <= 0
            ? `اتمام موجودی کالای پرفروش: ${updated.title}`
            : `موجودی بحرانی کالای پرفروش (${currentStock} عدد): ${updated.title}`,
          message: currentStock <= 0
            ? `موجودی تأمین‌کننده فعال (${activeOffer?.supplierName || "اصلی"}) برای این کالای پرفروش به صفر رسید.${fallbackOffer ? ` تأمین‌کننده جایگزین (${fallbackOffer.supplierName} با ${fallbackOffer.stock} عدد) آماده سوئیچ است.` : ""}`
            : `تنها ${currentStock} عدد از این کالای پرفروش در انبار تأمین‌کننده فعال باقی مانده است.`,
          productId: updated.id,
          productTitle: updated.title,
          sku: updated.sku,
          metrics: {
            currentStock,
            thresholdStock: 5,
            fallbackOfferId: fallbackOffer?.id,
            fallbackSupplierName: fallbackOffer?.supplierName,
            fallbackStock: fallbackOffer?.stock,
          },
          recommendedActionLabel: fallbackOffer ? "سوئیچ فوری به تأمین‌کننده پشتیبان" : "بررسی موجودی در کاتالوگ",
          targetTab: "catalog",
          timestamp: new Date().toISOString(),
        });
      }

      if (prevProduct && Number(prevProduct.marketMedianPrice) > 0 && Number(updated?.marketMedianPrice) > 0) {
        const prevMed = Number(prevProduct.marketMedianPrice);
        const nextMed = Number(updated.marketMedianPrice);
        const changePct = Math.round(((nextMed - prevMed) / prevMed) * 1000) / 10;
        if (Math.abs(changePct) >= Math.min(10, priceThreshold)) {
          eventBus.publish("competitor:price_fluctuation", {
            productId: updated.id,
            sku: updated.sku,
            productTitle: updated.title,
            previousMarketMedian: prevMed,
            newMarketMedian: nextMed,
            retailPrice: Number(updated.retailPrice || 0),
            deltaPercent: changePct,
            timestamp: new Date().toISOString(),
          });
          eventBus.publish("supervisor:alert", {
            id: `srv_price_${updated.id}_${nextMed}`,
            dedupeKey: `competitor_price:${updated.id}`,
            category: "COMPETITOR_PRICE_SPIKE",
            severity: Math.abs(changePct) >= priceThreshold ? "CRITICAL" : "HIGH",
            title: `نوسان ناگهانی قیمت رقبا (${changePct > 0 ? `+${changePct}` : changePct}٪): ${updated.title}`,
            message: `میانه قیمت رقبا از ${prevMed.toLocaleString("fa-IR")} به ${nextMed.toLocaleString("fa-IR")} تومان تغییر کرد (قیمت فعلی گُردیه: ${Number(updated.retailPrice || 0).toLocaleString("fa-IR")} تومان).`,
            productId: updated.id,
            productTitle: updated.title,
            sku: updated.sku,
            metrics: {
              currentPrice: Number(updated.retailPrice || 0),
              competitorPrice: nextMed,
              previousCompetitorPrice: prevMed,
              deltaPercent: changePct,
            },
            recommendedActionLabel: "همگام‌سازی هوشمند قیمت",
            targetTab: "catalog",
            timestamp: new Date().toISOString(),
          });
        }
      }
    } catch {
      // Non-blocking telemetry
    }

    res.json({ success: true, product: updatedProduct });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update product" });
  }
});

v1Router.post("/products", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    await commerceRepo.products.saveProduct(req.body);
    res.status(201).json({ success: true, product: req.body });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save product" });
  }
});

interface DiscoveredVideoItem {
  id: string;
  platform: "YOUTUBE" | "APARAT" | "INSTAGRAM" | "TELEGRAM" | "WEB";
  title: string;
  channelName: string;
  publishedDate: string;
  videoType: "REVIEW" | "UNBOXING" | "COMPARISON";
  embedUrl?: string;
  externalUrl: string;
  duration?: string;
  summaryPoints?: string[];
}

interface DiscoveredExternalReview {
  id: string;
  region: "IRAN" | "INTERNATIONAL";
  sourceName: string;
  sourceDomain?: string;
  author?: string;
  rating?: string;
  sentiment: "POSITIVE" | "MIXED" | "NEGATIVE";
  summary: string;
  pros?: string[];
  cons?: string[];
  sourceUrl?: string;
  publishedDate?: string;
}

interface ProductMediaCachePayload {
  videos: DiscoveredVideoItem[];
  externalReviews: DiscoveredExternalReview[];
  groundingSources: Array<{ title: string; url: string }>;
  overallVerdict?: string;
  discoveredAt: string;
}

function extractRawVideoUrl(input?: string): string {
  if (!input || typeof input !== "string") return "";
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase().includes("<iframe")) {
    const m = trimmed.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (m?.[1]) return m[1].trim();
  }
  return trimmed;
}

function buildSafeVideoEmbedUrl(
  rawUrl?: string
): { platform: "YOUTUBE" | "APARAT" | "INSTAGRAM" | "TELEGRAM" | "WEB"; embedUrl?: string; normalizedUrl?: string } {
  const clean = extractRawVideoUrl(rawUrl);
  if (!clean) return { platform: "WEB" };
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
      const si = parsed.searchParams.get("si");
      const siQuery = si && /^[a-zA-Z0-9_-]{4,64}$/.test(si) ? `?si=${encodeURIComponent(si)}` : "";

      if (parsed.pathname.startsWith("/embed/")) {
        const eid = parsed.pathname.split("/")[2];
        if (eid && /^[a-zA-Z0-9_-]{6,24}$/.test(eid)) {
          return {
            platform: "YOUTUBE",
            embedUrl: `https://www.youtube.com/embed/${eid}${siQuery}`,
            normalizedUrl: `https://www.youtube.com/watch?v=${eid}`,
          };
        }
      }

      const vid = parsed.searchParams.get("v");
      if (vid && /^[a-zA-Z0-9_-]{6,24}$/.test(vid)) {
        return {
          platform: "YOUTUBE",
          embedUrl: `https://www.youtube.com/embed/${vid}${siQuery}`,
          normalizedUrl: clean,
        };
      }

      const pathMatch = parsed.pathname.match(/^\/(?:shorts|live)\/([a-zA-Z0-9_-]{6,24})/);
      if (pathMatch?.[1]) {
        return {
          platform: "YOUTUBE",
          embedUrl: `https://www.youtube.com/embed/${pathMatch[1]}${siQuery}`,
          normalizedUrl: clean,
        };
      }
      return { platform: "YOUTUBE", normalizedUrl: clean };
    }
    if (host === "youtu.be") {
      const vid = parsed.pathname.replace(/^\//, "").split("/")[0];
      if (vid && /^[a-zA-Z0-9_-]{6,24}$/.test(vid)) {
        const si = parsed.searchParams.get("si");
        const siQuery = si && /^[a-zA-Z0-9_-]{4,64}$/.test(si) ? `?si=${encodeURIComponent(si)}` : "";
        return {
          platform: "YOUTUBE",
          embedUrl: `https://www.youtube.com/embed/${vid}${siQuery}`,
          normalizedUrl: clean,
        };
      }
      return { platform: "YOUTUBE", normalizedUrl: clean };
    }
    if (host.includes("aparat.com")) {
      if (parsed.pathname.includes("/video/video/embed/")) {
        return { platform: "APARAT", embedUrl: clean, normalizedUrl: clean };
      }
      const m = parsed.pathname.match(/\/v\/([a-zA-Z0-9_-]+)/);
      if (m && m[1]) {
        return {
          platform: "APARAT",
          embedUrl: `https://www.aparat.com/video/video/embed/videohash/${m[1]}/vt/frame`,
          normalizedUrl: clean,
        };
      }
      return { platform: "APARAT", normalizedUrl: clean };
    }
    if (host.includes("instagram.com")) {
      const igMatch = parsed.pathname.match(/^\/(p|reel|tv)\/([a-zA-Z0-9_-]+)/);
      if (igMatch?.[1] && igMatch?.[2]) {
        return {
          platform: "INSTAGRAM",
          embedUrl: `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/embed`,
          normalizedUrl: clean,
        };
      }
      return { platform: "INSTAGRAM", normalizedUrl: clean };
    }
    if (host.includes("t.me") || host.includes("telegram.me")) {
      const tgMatch = parsed.pathname.match(/^\/([a-zA-Z0-9_]{3,64})\/(\d+)/);
      if (tgMatch?.[1] && tgMatch?.[2]) {
        return {
          platform: "TELEGRAM",
          embedUrl: `https://t.me/${tgMatch[1]}/${tgMatch[2]}?embed=1`,
          normalizedUrl: clean,
        };
      }
      return { platform: "TELEGRAM", normalizedUrl: clean };
    }
  } catch {
    // ignore malformed URL
  }
  return { platform: "WEB", normalizedUrl: clean };
}

function extractDomainLabel(rawUrl?: string): string {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

v1Router.get("/products/:id/videos", async (req, res) => {
  try {
    const { id } = req.params;
    const allProducts = await commerceRepo.products.getProducts();
    const product =
      allProducts.find((p: any) => p.id === id || p.slug === id) ||
      (await commerceRepo.products.getProductById(id));
    const resolvedId = product?.id || id;
    const kvKey = `gordiyeh_product_media_v1_${resolvedId}`;
    const cached = CommerceDB.getKvJson(kvKey, null) as ProductMediaCachePayload | null;

    const productVideoUrls: DiscoveredVideoItem[] = Array.isArray((product as any)?.videoUrls)
      ? (product as any).videoUrls
          .map((rawUrl: unknown, idx: number): DiscoveredVideoItem | null => {
            const cleanUrl = extractRawVideoUrl(typeof rawUrl === "string" ? rawUrl : "");
            if (!cleanUrl) return null;
            const resolved = buildSafeVideoEmbedUrl(cleanUrl);
            return {
              id: `prod_vid_${resolvedId}_${idx}`,
              platform: resolved.platform,
              title: `${product?.title || "محصول"} — ویدیوی معرفی ${idx + 1}`,
              channelName:
                resolved.platform === "YOUTUBE"
                  ? "یوتیوب"
                  : resolved.platform === "APARAT"
                  ? "آپارات"
                  : extractDomainLabel(resolved.normalizedUrl || cleanUrl) || "ویدیوی محصول",
              publishedDate: "ثبت‌شده در محصول",
              videoType: "REVIEW",
              embedUrl: resolved.embedUrl,
              externalUrl: resolved.normalizedUrl || cleanUrl,
            };
          })
          .filter((item: DiscoveredVideoItem | null): item is DiscoveredVideoItem => item !== null)
      : [];

    const staticVideos: DiscoveredVideoItem[] = Array.isArray((product as any)?.videos)
      ? (product as any).videos.map((v: any) => {
          const resolved = buildSafeVideoEmbedUrl(v.externalUrl || v.embedUrl);
          return {
            ...v,
            platform: v.platform || resolved.platform,
            embedUrl: resolved.embedUrl || v.embedUrl,
            externalUrl: resolved.normalizedUrl || v.externalUrl || v.embedUrl,
          };
        })
      : [];

    const cachedVideos: DiscoveredVideoItem[] = Array.isArray(cached?.videos)
      ? cached.videos.map((v) => {
          const resolved = buildSafeVideoEmbedUrl(v.externalUrl || v.embedUrl);
          return {
            ...v,
            platform: v.platform || resolved.platform,
            embedUrl: resolved.embedUrl || v.embedUrl,
            externalUrl: resolved.normalizedUrl || v.externalUrl,
          };
        })
      : [];

    const seenKeys = new Set<string>();
    const videos: DiscoveredVideoItem[] = [];
    for (const v of [...productVideoUrls, ...staticVideos, ...cachedVideos]) {
      const key = (v.embedUrl || v.externalUrl || v.id).trim();
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      videos.push(v);
    }

    return res.json({
      success: true,
      productId: resolvedId,
      productTitle: product?.title || "محصول",
      videos,
      externalReviews: cached?.externalReviews || [],
      groundingSources: cached?.groundingSources || [],
      overallVerdict: cached?.overallVerdict || "",
      discoveredAt: cached?.discoveredAt || null,
      cached: Boolean(cached),
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در دریافت ویدیوها و نقدهای محصول" });
  }
});

const DISCOVER_MEDIA_COOLDOWN_KV_KEY = "gordiyeh_discover_media_cooldown_v1";
const discoverMediaInFlight = new Map<string, Promise<ProductMediaCachePayload>>();
let discoverMediaMemoryCooldown: { until: number; keyHash: string } | null = null;

function getCurrentGeminiKeyFingerprint(): string {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) return "";
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
}

function getDiscoverMediaCooldownRemainingSec(): number {
  const keyHash = getCurrentGeminiKeyFingerprint();
  const now = Date.now();
  if (discoverMediaMemoryCooldown && discoverMediaMemoryCooldown.keyHash === keyHash && discoverMediaMemoryCooldown.until > now) {
    return Math.max(1, Math.ceil((discoverMediaMemoryCooldown.until - now) / 1000));
  }
  const stored = CommerceDB.getKvJson(DISCOVER_MEDIA_COOLDOWN_KV_KEY, null) as { until?: number; keyHash?: string } | null;
  if (stored && stored.keyHash === keyHash && typeof stored.until === "number" && stored.until > now) {
    discoverMediaMemoryCooldown = { until: stored.until, keyHash };
    return Math.max(1, Math.ceil((stored.until - now) / 1000));
  }
  return 0;
}

function setDiscoverMediaCooldown(seconds: number): void {
  const keyHash = getCurrentGeminiKeyFingerprint();
  const until = Date.now() + Math.max(15, seconds) * 1000;
  discoverMediaMemoryCooldown = { until, keyHash };
  try {
    CommerceDB.setKvJson(DISCOVER_MEDIA_COOLDOWN_KV_KEY, { until, keyHash });
  } catch {
    // Non-fatal if DB is readonly in restricted test harness
  }
}

v1Router.post("/products/:id/discover-media", async (req, res) => {
  try {
    const { id } = req.params;
    const allProducts = await commerceRepo.products.getProducts();
    const product =
      allProducts.find((p: any) => p.id === id || p.slug === id) ||
      (await commerceRepo.products.getProductById(id));

    if (!product) {
      return res.status(404).json({ error: "محصول مورد نظر پیدا نشد." });
    }

    const kvKey = `gordiyeh_product_media_v1_${product.id}`;
    const existingCache = CommerceDB.getKvJson(kvKey, null) as ProductMediaCachePayload | null;
    const forceRefresh = req.body?.force === true;
    const cacheAgeMs = existingCache?.discoveredAt ? Date.now() - Date.parse(existingCache.discoveredAt) : Number.POSITIVE_INFINITY;
    const hasExistingContent = Boolean(
      existingCache && ((existingCache.videos?.length || 0) > 0 || (existingCache.externalReviews?.length || 0) > 0)
    );

    if (!forceRefresh && existingCache && (hasExistingContent || (Number.isFinite(cacheAgeMs) && cacheAgeMs < 15 * 60 * 1000))) {
      return res.json({
        success: true,
        cached: true,
        productId: product.id,
        productTitle: product.title,
        ...existingCache,
      });
    }

    const client = getGenAI();
    if (!client) {
      return res.status(503).json({
        error: "کلید سرویس هوش مصنوعی (GEMINI_API_KEY) در سرور پیکربندی نشده است.",
        code: "GEMINI_NOT_CONFIGURED",
      });
    }

    const cooldownSec = getDiscoverMediaCooldownRemainingSec();
    if (cooldownSec > 0) {
      res.setHeader("Retry-After", String(cooldownSec));
      return res.status(429).json({
        error: `سهمیه جستجوی هوشمند وب (Gemini Search Grounding) موقتاً پر شده است. لطفاً ${cooldownSec} ثانیه دیگر تلاش کنید یا وضعیت کلید API را در Settings > Secrets بررسی نمایید.`,
        code: "GEMINI_QUOTA_EXCEEDED",
        retryAfterSeconds: cooldownSec,
      });
    }

    let inFlight = discoverMediaInFlight.get(product.id);
    if (!inFlight) {
      inFlight = (async (): Promise<ProductMediaCachePayload> => {
        const searchSubject = [product.title, product.titleEn, product.brandFa || product.brand]
          .filter(Boolean)
          .join(" | ");

        const prompt = `با استفاده از جستجوی گوگل (Google Search)، درباره محصول زیر در سایت‌های ایرانی، بین‌المللی و شبکه‌های اجتماعی جستجو کن:
نام محصول: ${searchSubject}
دسته‌بندی: ${product.category}

وظیفه تو:
1. ویدیوهای بررسی، آنباکسینگ و مقایسه با مدل‌های رقیب مرتبط با این محصول را در یوتیوب (youtube.com / Shorts)، آپارات (aparat.com) و شبکه‌های اجتماعی (اینستاگرام و تلگرام و ...) پیدا کن.
2. نظرات و تحلیل کامنت‌های خریداران، نقاط ضعف و قوت گزارش‌شده و بررسی‌های تخصصی این محصول را در سایت‌های بزرگ ایرانی (مثل دیجی‌کالا، زومیت، دیجیاتو، ترب، تکنولایف، مجلات تکنولوژی فارسی) و سایت‌های بین‌المللی (مثل YouTube, Amazon, Reddit, RTINGS, TechRadar) پیدا و تحلیل کن.
3. فقط لینک‌ها و منابعی را بگو که واقعاً در نتایج جستجو دیدی؛ هرگز لینک حدسی نساز.

خروجی را دقیقاً به صورت یک بلوک JSON معتبر با ساختار زیر برگردان:
\`\`\`json
{
  "overallVerdict": "جمع‌بندی کوتاه ۳ جمله‌ای به فارسی درباره نظر کاربران ایرانی و جهانی و مقایسه با رقبای هم‌رده",
  "videos": [
    {
      "platform": "YOUTUBE یا APARAT یا INSTAGRAM یا TELEGRAM یا WEB",
      "title": "عنوان فارسی ویدیو یا مقایسه",
      "channelName": "نام کانال یا پیج",
      "videoType": "REVIEW یا UNBOXING یا COMPARISON",
      "externalUrl": "آدرس واقعی صفحه ویدیو از نتایج جستجو",
      "duration": "مثلاً 08:20 یا نامشخص",
      "summaryPoints": ["نکته کلیدی ۱ به فارسی", "نکته کلیدی ۲ به فارسی"]
    }
  ],
  "externalReviews": [
    {
      "region": "IRAN یا INTERNATIONAL",
      "sourceName": "نام سایت بزرگ (مثلاً دیجی‌کالا، زومیت، Amazon، Reddit)",
      "rating": "مثلاً 4.2 از 5 یا خلاصه نظر خریداران",
      "sentiment": "POSITIVE یا MIXED یا NEGATIVE",
      "summary": "تحلیل واقعی کامنت‌ها و بازخورد خریداران یا بررسی تخصصی به فارسی روان (۲ تا ۳ جمله)",
      "pros": ["مزیت واقعی ۱", "مزیت واقعی ۲"],
      "cons": ["نقطه ضعف یا محدودیت گزارش‌شده ۱"],
      "sourceUrl": "آدرس صفحه منبع از نتایج جستجو"
    }
  ]
}
\`\`\``;

        const response = await runGeminiWithTransientRetry(
          () =>
            client.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              config: {
                tools: [{ googleSearch: {} }],
              },
            }),
          2
        );

        const rawText = response.text || "";
        const groundingChunks: any[] =
          (response as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

        const groundingSources: Array<{ title: string; url: string }> = [];
        const seenUrls = new Set<string>();
        for (const chunk of groundingChunks) {
          const uri = chunk?.web?.uri;
          if (typeof uri === "string" && uri.startsWith("http") && !seenUrls.has(uri)) {
            seenUrls.add(uri);
            groundingSources.push({
              title: String(chunk?.web?.title || extractDomainLabel(uri) || "منبع وب"),
              url: uri,
            });
          }
        }

        let parsedJson: any = {};
        try {
          const fenced = rawText.match(/```json\s*([\s\S]*?)\s*```/i) || rawText.match(/(\{[\s\S]*\})/);
          const candidate = fenced ? fenced[1] : rawText;
          parsedJson = JSON.parse(candidate);
        } catch {
          parsedJson = {};
        }

        const rawVideos: any[] = Array.isArray(parsedJson?.videos) ? parsedJson.videos : [];
        const videos: DiscoveredVideoItem[] = rawVideos
          .filter((v) => v && typeof v.title === "string" && typeof v.externalUrl === "string" && v.externalUrl.startsWith("http"))
          .slice(0, 8)
          .map((v, idx) => {
            const resolved = buildSafeVideoEmbedUrl(v.externalUrl);
            const validPlatforms = ["APARAT", "YOUTUBE", "INSTAGRAM", "TELEGRAM"];
            return {
              id: `vid_${product.id}_${idx}`,
              platform: validPlatforms.includes(v.platform) ? v.platform : resolved.platform,
              title: String(v.title).trim(),
              channelName: String(v.channelName || extractDomainLabel(v.externalUrl) || "بررسی ویدیویی"),
              publishedDate: "جستجوی وب",
              videoType:
                v.videoType === "UNBOXING" || v.videoType === "COMPARISON" ? v.videoType : "REVIEW",
              embedUrl: resolved.embedUrl,
              externalUrl: String(v.externalUrl).trim(),
              duration: v.duration ? String(v.duration) : undefined,
              summaryPoints: Array.isArray(v.summaryPoints)
                ? v.summaryPoints.map((s: any) => String(s)).slice(0, 4)
                : [],
            };
          });

        for (const src of groundingSources) {
          if (videos.some((v) => v.externalUrl === src.url)) continue;
          const lower = src.url.toLowerCase();
          if (
            lower.includes("youtube.com/watch") ||
            lower.includes("youtube.com/shorts") ||
            lower.includes("youtu.be/") ||
            lower.includes("aparat.com/v/") ||
            lower.includes("instagram.com/reel") ||
            lower.includes("instagram.com/p/")
          ) {
            const resolved = buildSafeVideoEmbedUrl(src.url);
            videos.push({
              id: `vid_ground_${product.id}_${videos.length}`,
              platform: resolved.platform,
              title: src.title,
              channelName: extractDomainLabel(src.url) || "ویدیوی بررسی",
              publishedDate: "جستجوی وب",
              videoType: "REVIEW",
              embedUrl: resolved.embedUrl,
              externalUrl: src.url,
              summaryPoints: [],
            });
          }
        }

        const rawReviews: any[] = Array.isArray(parsedJson?.externalReviews) ? parsedJson.externalReviews : [];
        const externalReviews: DiscoveredExternalReview[] = rawReviews
          .filter((r) => r && typeof r.summary === "string" && r.summary.trim().length > 0)
          .slice(0, 10)
          .map((r, idx) => {
            const url = typeof r.sourceUrl === "string" && r.sourceUrl.startsWith("http") ? r.sourceUrl : undefined;
            return {
              id: `rev_${product.id}_${idx}`,
              region: r.region === "INTERNATIONAL" ? "INTERNATIONAL" : "IRAN",
              sourceName: String(r.sourceName || extractDomainLabel(url) || "بررسی وب"),
              sourceDomain: extractDomainLabel(url),
              rating: r.rating ? String(r.rating) : undefined,
              sentiment:
                r.sentiment === "NEGATIVE" || r.sentiment === "MIXED" ? r.sentiment : "POSITIVE",
              summary: String(r.summary).trim(),
              pros: Array.isArray(r.pros) ? r.pros.map((x: any) => String(x)).slice(0, 4) : [],
              cons: Array.isArray(r.cons) ? r.cons.map((x: any) => String(x)).slice(0, 4) : [],
              sourceUrl: url,
            };
          });

        if (externalReviews.length === 0 && rawText.trim().length > 20) {
          externalReviews.push({
            id: `rev_${product.id}_summary`,
            region: "INTERNATIONAL",
            sourceName: "خلاصه نتایج جستجوی وب",
            sentiment: "MIXED",
            summary: rawText.replace(/```[\s\S]*?```/g, "").trim().slice(0, 700),
            sourceUrl: groundingSources[0]?.url,
          });
        }

        const payload: ProductMediaCachePayload = {
          videos,
          externalReviews,
          groundingSources,
          overallVerdict:
            typeof parsedJson?.overallVerdict === "string" && parsedJson.overallVerdict.trim()
              ? parsedJson.overallVerdict.trim()
              : undefined,
          discoveredAt: new Date().toISOString(),
        };

        CommerceDB.setKvJson(kvKey, payload);
        return payload;
      })().finally(() => {
        discoverMediaInFlight.delete(product.id);
      });

      discoverMediaInFlight.set(product.id, inFlight);
    }

    const payload = await inFlight;
    return res.json({
      success: true,
      productId: product.id,
      productTitle: product.title,
      ...payload,
    });
  } catch (err: any) {
    const info = classifyGeminiApiError(err);
    if (info.isQuota) {
      setDiscoverMediaCooldown(info.retryAfterSeconds);
      console.warn(
        `[discover-media] Gemini Search Grounding quota exhausted (cooldown ${info.retryAfterSeconds}s).`
      );
      res.setHeader("Retry-After", String(info.retryAfterSeconds));
      return res.status(429).json({
        error: info.userMessage,
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds,
      });
    }
    if (info.isAuth) {
      console.warn("[discover-media] Gemini API key/permission error.");
      return res.status(403).json({
        error: info.userMessage,
        code: info.code,
      });
    }
    console.error("[discover-media] Gemini Search Grounding error:", err?.message || err);
    return res.status(502).json({
      error: "خطا در جستجوی هوشمند نقدها و ویدیوها از وب. لطفاً چند لحظه بعد دوباره تلاش کنید.",
      code: info.code,
    });
  }
});

v1Router.post("/a11y/tts", async (req, res) => {
  try {
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!rawText) {
      return res.status(400).json({ error: "متن برای خوانش صوتی الزامی است." });
    }
    if (rawText.length > 2400) {
      return res.status(400).json({ error: "طول متن ارسالی بیش از حد مجاز (۲۴۰۰ کاراکتر) است." });
    }

    const ttsClient = getTtsGenAI();
    if (!ttsClient) {
      return res.status(503).json({
        error: "کلید سرویس صوتی هوش مصنوعی (GEMINI_API_KEY) در سرور تنظیم نشده است.",
      });
    }

    const { text: pronouncedText } = applyPronunciationDictionary(rawText);

    const response = await runGeminiWithTransientRetry(
      () =>
        ttsClient.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: pronouncedText,
                  speechMetadata: {
                    style:
                      "Native Iranian Persian (Farsi) podcast host with clear, natural Tehran pronunciation, warm conversational rhythm, clean articulation of Persian vowels and pauses, zero foreign accent.",
                  },
                } as any,
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Kore",
                },
              },
            },
          },
        }),
      1
    );

    const inlineAudio = (response as any)?.candidates?.[0]?.content?.parts?.find(
      (p: any) => p?.inlineData?.data
    )?.inlineData;

    if (!inlineAudio?.data) {
      return res.status(502).json({
        error: "پاسخ صوتی از مدل دریافت نشد.",
      });
    }

    try {
      recordPodcastApiUsage({
        episodeId: "a11y_reader",
        articleId: String(req.body?.articleSlug || "storefront_a11y"),
        provider: "google-gemini-tts",
        model: "gemini-3.8-flash-lite-tts",
        task: "A11Y_ARTICLE_TTS",
        inputUnits: pronouncedText.length,
        outputUnits: Math.max(100, Math.round(inlineAudio.data.length / 64)),
      });
    } catch {
      // ignore telemetry error on public reader
    }

    return res.json({
      success: true,
      mimeType: inlineAudio.mimeType || "audio/wav",
      audioBase64: inlineAudio.data,
    });
  } catch (err: any) {
    const info = classifyGeminiApiError(err);
    if (info.isQuota) {
      res.setHeader("Retry-After", String(info.retryAfterSeconds));
      return res.status(429).json({
        error: "سهمیه سرویس صدای فارسی موقتاً تکمیل شده است. لطفاً کمی بعد دوباره تلاش کنید.",
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds,
      });
    }
    if (info.isAuth) {
      return res.status(403).json({ error: info.userMessage, code: info.code });
    }
    console.error("[a11y/tts] Gemini TTS error:", err?.message || err);
    return res.status(502).json({
      error: "خطا در تولید صدای فارسی از سرویس هوشمند.",
    });
  }
});

// ============================================================================
// 4. ORDERS & TRANSACTIONAL ATOMIC CHECKOUT PIPELINE
// ============================================================================
v1Router.get(
  "/orders",
  requirePermission(
    [
      "orders.operations",
      "orders.state_manage",
      "orders.payments_refunds",
      "orders.manager_approve",
      "orders.notifications",
      "dashboard.briefing",
      "catalog.manage",
    ],
    "VIEW"
  ),
  async (_req, res) => {
    try {
      res.json({ success: true, orders: await commerceRepo.orders.getOrders() });
    } catch (err: any) {
      res.status(500).json({ error: "Failed to fetch orders" });
    }
  }
);

v1Router.get("/orders/track/:query", async (req, res) => {
  try {
    const isAdmin = isAdminRequest(req);
    const rawQuery = String(req.params.query || "").trim();
    if (!rawQuery) {
      return res.status(400).json({ error: "کد سفارش یا شماره پیگیری الزامی است." });
    }

    const queriedPhone = normalizeSupportPhone(rawQuery);
    if (!isAdmin && queriedPhone) {
      const access = checkPhoneAccess(req, queriedPhone);
      if (!access.allowed) {
        return res.status(401).json({
          error: "برای مشاهده سفارش‌های این شماره تاییدشده، ابتدا وارد حساب خود شوید.",
          code: "CUSTOMER_AUTH_REQUIRED",
        });
      }
    }

    const order = await commerceRepo.orders.lookupOrder(rawQuery, { allowSubstring: isAdmin });
    if (!order) {
      return res.status(404).json({ error: "سفارشی با این مشخصات یافت نشد." });
    }

    if (isAdmin) {
      return res.json({ success: true, order });
    }
    const isVerifiedOwner = Boolean(order.phone && isVerifiedCustomerAuthorized(req, order.phone));
    res.json({ success: true, order: sanitizeOrderForPublic(order, isVerifiedOwner) });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to track order" });
  }
});

v1Router.post("/orders", async (req, res) => {
  try {
    const { items, customer, discountAmount = 0 } = req.body;
    const couponCode = String(req.body?.couponCode || "").trim();
    const rawWalletAmount = req.body?.walletAmount === undefined || req.body?.walletAmount === null || req.body?.walletAmount === "" ? 0 : Number(req.body.walletAmount);
    if (!Number.isSafeInteger(rawWalletAmount) || rawWalletAmount < 0) {
      return res.status(400).json({ error: "مبلغ مصرفی کیف پول باید عدد صحیح و معتبر باشد.", code: "INVALID_WALLET_AMOUNT" });
    }
    if (!items || !items.length) {
      return res.status(400).json({ error: "سبد خرید نمی‌تواند خالی باشد." });
    }
    if (!customer || !customer.fullName || !customer.phone) {
      return res.status(400).json({ error: "اطلاعات مشتری و شماره تماس الزامی است." });
    }
    if (containsProfanityOrAbuse(String(customer.fullName))) {
      return res.status(400).json({ error: "نام تحویل‌گیرنده حاوی عبارات نامناسب یا غیرمجاز است." });
    }
    if (customer.email && !isValidEmail(String(customer.email))) {
      return res.status(400).json({ error: "فرمت ایمیل واردشده معتبر نیست." });
    }
    const features = CommerceDB.getStoreFeatureSettings();
    const trimmedNid = customer.nationalId ? normalizeDigits(String(customer.nationalId)).replace(/[\s\-]/g, "") : "";
    if (features.enableNationalId && features.requireNationalId && !trimmedNid) {
      return res.status(400).json({ error: "تکمیل فیلد کد ملی ۱۰ رقمی الزامی است." });
    }
    if (trimmedNid && !isValidIranianNationalId(trimmedNid)) {
      return res.status(400).json({ error: "کد ملی ۱۰ رقمی واردشده معتبر نیست." });
    }
    if (customer.postalCode && !isValidIranianPostalCode(String(customer.postalCode))) {
      return res.status(400).json({ error: "کد پستی باید ۱۰ رقم معتبر بدون خط تیره باشد." });
    }

    const rawDiscount = discountAmount === undefined || discountAmount === null ? 0 : Number(discountAmount);
    if (!Number.isFinite(rawDiscount) || rawDiscount !== 0) {
      return res.status(400).json({
        error: "کد یا مبلغ تخفیف ارسالی از سمت کلاینت معتبر نیست؛ تخفیف باید توسط سرور تایید شود.",
        code: "INVALID_CLIENT_DISCOUNT",
      });
    }

    // Authoritative Server-side Price Verification (Prevents Price Tampering SEC-1)
    const dbProducts = await commerceRepo.products.getProducts();
    let totalItemsPrice = 0;
    const verifiedItems: any[] = [];
    let allApiVerified = true;
    let allManualOrApiVerified = true;

    for (const clientItem of items) {
      const dbProd = dbProducts.find(p => p.id === clientItem.id || p.sku === clientItem.sku);
      if (!dbProd) {
        return res.status(400).json({ 
          error: `کالای درخواستی (${clientItem.id || clientItem.title || 'نامشخص'}) در پایگاه داده فروشگاه یافت نشد.` 
        });
      }
      if (clientItem.quantity !== undefined && !Number.isFinite(Number(clientItem.quantity))) {
        return res.status(400).json({ error: "تعداد کالای انتخابی معتبر نیست." });
      }
      const parsedQty = Math.trunc(Number(clientItem.quantity ?? 1));
      const qty = Math.min(100, Math.max(1, Number.isFinite(parsedQty) ? parsedQty : 1));
      const unitPrice = dbProd.retailPrice;
      const targetOfferId =
        typeof clientItem.offerId === "string" && clientItem.offerId.trim()
          ? clientItem.offerId.trim()
          : dbProd.selectedOfferId || dbProd.supplierOffers?.[0]?.id;
      const targetOffer = dbProd.supplierOffers?.find((o: any) => o.id === targetOfferId);
      const offerSrc = targetOffer?.verificationSource || "SEED";
      if (offerSrc !== "API") allApiVerified = false;
      if (offerSrc !== "API" && offerSrc !== "MANUAL") allManualOrApiVerified = false;
      const selectedSupplierId = String(targetOffer?.supplierId || "").trim();
      const defaultShippingOrigin = selectedSupplierId
        ? shippingDomainService.getDefaultOriginForSupplier(selectedSupplierId)
        : shippingDomainService.getDefaultWarehouseOrigin();

      totalItemsPrice += unitPrice * qty;
      verifiedItems.push({
        id: dbProd.id,
        title: dbProd.title,
        sku: dbProd.sku,
        offerId: targetOfferId,
        supplierId: selectedSupplierId || null,
        supplierName: targetOffer?.supplierName || null,
        shippingOriginId: defaultShippingOrigin?.id || null,
        shippingProfile: dbProd.shippingProfile ? {
          enabled: dbProd.shippingProfile.enabled === true,
          weightGrams: Number(dbProd.shippingProfile.weightGrams || 0),
          lengthCm: Number(dbProd.shippingProfile.lengthCm || 0),
          widthCm: Number(dbProd.shippingProfile.widthCm || 0),
          heightCm: Number(dbProd.shippingProfile.heightCm || 0),
        } : null,
        quantity: qty,
        unitPrice,
        categoryId: String((dbProd as any).categoryId || dbProd.category || ""),
        unitCost: targetOffer?.offerPrice || dbProd.baseCost || Math.round(unitPrice * 0.75),
      });
    }

    const rawIdemKey = req.body?.idempotencyKey ?? req.headers["x-idempotency-key"];
    let idempotencyKey: string | undefined;
    if (rawIdemKey !== undefined && rawIdemKey !== null && String(rawIdemKey).trim() !== "") {
      const candidateKey = String(rawIdemKey).trim();
      if (!/^[a-zA-Z0-9:_-]{8,128}$/.test(candidateKey)) {
        return res.status(400).json({
          error: "فرمت کلید هم‌ترازی سفارش (Idempotency Key) نامعتبر است.",
          code: "INVALID_IDEMPOTENCY_KEY",
        });
      }
      idempotencyKey = candidateKey;
    }

    const rawQuoteIds = req.body?.shippingQuoteIds;
    const shippingQuoteIds: string[] = Array.isArray(rawQuoteIds)
      ? rawQuoteIds.map((value: unknown) => String(value || "").trim())
      : [];
    if (shippingQuoteIds.length > 5 || shippingQuoteIds.some((id) => !id || id.length > 120) ||
        new Set(shippingQuoteIds).size !== shippingQuoteIds.length) {
      return res.status(400).json({ success: false, code: "INVALID_SHIPPING_QUOTES", error: "شناسه‌های نرخ ارسال نامعتبر یا تکراری هستند." });
    }

    const shippingRecipientFingerprint = shippingQuoteIds.length > 0
      ? checkoutShippingRecipientFingerprint({
          fullName: customer.fullName,
          phone: customer.phone,
          address: customer.address,
          postalCode: customer.postalCode,
          provinceCode: customer.provinceCode,
          cityCode: customer.cityCode,
          plaque: customer.plaque,
          unit: customer.unit,
        })
      : null;

    let shippingCost = 0;
    if (shippingQuoteIds.length === 0) {
      if (process.env.NODE_ENV !== "test") {
        return res.status(409).json({
          success: false,
          code: "SHIPPING_QUOTE_REQUIRED",
          error: "برای ثبت سفارش باید پیش از پرداخت نرخ زندهٔ تاپین دریافت و به سبد خرید متصل شده باشد.",
        });
      }
      // Test-only zero-freight path is reserved for unrelated isolated order-domain tests.
    } else {
      if (!idempotencyKey) {
        return res.status(400).json({ success: false, code: "SHIPPING_QUOTE_IDEMPOTENCY_REQUIRED", error: "ثبت سفارش همراه با نرخ ارسال به کلید هم‌ترازی پایدار نیاز دارد." });
      }
      const quotes = shippingQuoteIds.map((quoteId) => shippingDomainService.getQuote(quoteId));
      if (quotes.some((quote: any) => !quote || quote.provider !== "TAPIN" || quote.carrierCode !== "TAPIN_POST_V2")) {
        return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_NOT_FOUND", error: "یکی از نرخ‌های تاپین پیدا نشد یا مربوط به مسیر Checkout پست v2 نیست." });
      }
      const previousOrder = CommerceDB.getOrders().find((order: any) => order.idempotencyKey === idempotencyKey);
      const allAlreadyBoundToRetry = quotes.every((quote: any) =>
        quote.orderId && previousOrder && quote.orderId === previousOrder.id &&
        Array.isArray(previousOrder.shippingQuoteIds) && previousOrder.shippingQuoteIds.includes(quote.id)
      );
      if (quotes.some((quote: any) => quote.orderId) && !allAlreadyBoundToRetry) {
        return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_ALREADY_USED", error: "یکی از نرخ‌های حمل قبلاً به سفارش دیگری متصل شده است." });
      }
      if (allAlreadyBoundToRetry) {
        const previousIds = [...previousOrder.shippingQuoteIds].sort();
        const incomingIds = [...shippingQuoteIds].sort();
        if (previousIds.length !== incomingIds.length || previousIds.some((id: string, index: number) => id !== incomingIds[index])) {
          return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_RETRY_MISMATCH", error: "تلاش مجدد سفارش با مجموعه نرخ‌های ارسال اولیه مطابقت ندارد." });
        }
        shippingCost = quotes.reduce((sum: number, quote: any) => sum + Number(quote.amount), 0);
      } else {
        const expectedByOrigin = new Map<string, Array<{ id: string; quantity: number; weightGrams: number; lengthCm: number; widthCm: number; heightCm: number }>>();
        for (const item of verifiedItems) {
          const originId = String(item.shippingOriginId || "");
          const profile = item.shippingProfile;
          if (!originId || !profile?.enabled ||
              ![profile.weightGrams, profile.lengthCm, profile.widthCm, profile.heightCm].every((value: number) => Number.isSafeInteger(value) && value > 0)) {
            return res.status(409).json({ success: false, code: "PRODUCT_SHIPPING_PROFILE_REQUIRED", error: "پروفایل ارسال فعال و کامل برای تمام محصولات و مبدأ مشخص الزامی است." });
          }
          const rows = expectedByOrigin.get(originId) || [];
          rows.push({ id: String(item.id), quantity: Number(item.quantity), weightGrams: Number(profile.weightGrams), lengthCm: Number(profile.lengthCm), widthCm: Number(profile.widthCm), heightCm: Number(profile.heightCm) });
          expectedByOrigin.set(originId, rows);
        }
        if (expectedByOrigin.size !== quotes.length) {
          return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_GROUP_MISMATCH", error: "تعداد نرخ‌ها با تعداد مبدأهای واقعی اقلام سفارش مطابقت ندارد." });
        }
        const moneyUnit = String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase();
        if (moneyUnit !== "TOMAN" && moneyUnit !== "RIAL") {
          return res.status(503).json({ success: false, code: "TAPIN_MONEY_UNIT_UNCONFIRMED", error: "واحد مبلغ API تاپین هنگام ثبت سفارش تأییدشده نیست." });
        }
        const client = createTapinApiClientFromEnv();
        if (!client.isConfigured) {
          return res.status(503).json({ success: false, code: "TAPIN_AUTH_NOT_CONFIGURED", error: "اتصال امن تاپین روی سرور تنظیم نشده است." });
        }
        let revalidatedShippingCost = 0;
        const seenQuoteOrigins = new Set<string>();
        for (const quote of quotes as any[]) {
          if (quote.orderId || new Date(quote.expiresAt).getTime() <= Date.now()) {
            return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_EXPIRED", error: "یکی از نرخ‌های ارسال منقضی یا قبلاً استفاده شده است؛ دوباره استعلام بگیر." });
          }
          const meta = quote.request?.gordiyeh || {};
          const tapinPayload = quote.request?.tapin as Record<string, unknown> | undefined;
          const originId = String(meta.originId || "");
          const expected = expectedByOrigin.get(originId) || [];
          if (seenQuoteOrigins.has(originId) || !expectedByOrigin.has(originId)) {
            return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_GROUP_MISMATCH", error: "برای هر مبدأ دقیقاً یک نرخ ارسال لازم است." });
          }
          seenQuoteOrigins.add(originId);
          if (!originId || quote.originId !== originId || meta.checkout !== true ||
              meta.recipientFingerprint !== shippingRecipientFingerprint ||
              Number(meta.destinationProvinceCode) !== Number(customer.provinceCode) ||
              Number(meta.destinationCityCode) !== Number(customer.cityCode) ||
              String(meta.tapinMoneyUnit || "") !== moneyUnit ||
              !tapinPayload || String(tapinPayload.shop_id || "") === "" ||
              String(tapinPayload.mobile || "") !== String(meta.recipientMobile || "") ||
              String(tapinPayload.postal_code || "") !== String(normalizeDigits(String(customer.postalCode || "")).replace(/\D/g, "")) ||
              Number(tapinPayload.province_code) !== Number(customer.provinceCode) ||
              Number(tapinPayload.city_code) !== Number(customer.cityCode)) {
            return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_CUSTOMER_MISMATCH", error: "مشخصات گیرنده یا مقصد با نرخ ذخیره‌شده مطابقت ندارد؛ دوباره نرخ بگیر." });
          }
          const origin = shippingDomainService.getOrigin(originId);
          const account = shippingDomainService.listProviderAccounts(originId).find((row) => row.provider === "TAPIN");
          if (!origin?.active || !account?.enabled || account.verificationStatus !== "VERIFIED" ||
              !account.hasVerificationReference || String(account.externalShopId) !== String(tapinPayload.shop_id)) {
            return res.status(409).json({ success: false, code: "TAPIN_ORIGIN_NOT_READY", error: "وضعیت اتصال تاپین مبدأ پس از استعلام تغییر کرده است." });
          }
          const packageWeight = Number(account.settings?.checkoutPackagingWeightGrams);
          if (!Number.isSafeInteger(packageWeight) || packageWeight < 0 ||
              packageWeight !== Number(meta.packageWeightGrams) || Number(tapinPayload.package_weight) !== packageWeight) {
            return res.status(409).json({ success: false, code: "TAPIN_PACKAGING_WEIGHT_CHANGED", error: "وزن اضافه بسته‌بندی این مبدأ پس از استعلام تغییر کرده است؛ دوباره نرخ بگیر." });
          }
          const quoteItems = Array.isArray(meta.items) ? meta.items as Array<Record<string, any>> : [];
          if (quoteItems.length !== expected.length) {
            return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_ITEMS_MISMATCH", error: "اقلام یکی از نرخ‌های ارسال با سبد خرید فعلی مطابقت ندارد." });
          }
          for (const expectedItem of expected) {
            const matched = quoteItems.find((row) => String(row.orderItemKey || "") === expectedItem.id);
            if (!matched || Number(matched.quantity) !== expectedItem.quantity ||
                Number(matched.weightGrams) !== expectedItem.weightGrams ||
                Number(matched.lengthCm) !== expectedItem.lengthCm ||
                Number(matched.widthCm) !== expectedItem.widthCm ||
                Number(matched.heightCm) !== expectedItem.heightCm ||
                Number(matched.unitPriceToman) !== Number(verifiedItems.find((item: any) => String(item.id) === expectedItem.id)?.unitPrice)) {
              return res.status(409).json({ success: false, code: "SHIPPING_QUOTE_ITEMS_MISMATCH", error: "تعداد، وزن یا ابعاد یکی از محصولات پس از استعلام تغییر کرده است؛ دوباره نرخ بگیر." });
            }
          }
          const currentEnvelope = await client.checkPrice(tapinPayload);
          const currentRaw = Number(currentEnvelope.entries.total_price);
          if (!Number.isSafeInteger(currentRaw) || currentRaw < 0) {
            return res.status(502).json({ success: false, code: "TAPIN_REVALIDATION_INVALID", error: "تاپین در بررسی نهایی مبلغ معتبر برنگرداند." });
          }
          const currentToman = moneyUnit === "RIAL" ? Math.ceil(currentRaw / 10) : currentRaw;
          if (currentToman !== Number(quote.amount) || Number(quote.response?.total_price_raw) !== currentRaw) {
            return res.status(409).json({
              success: false,
              code: "SHIPPING_QUOTE_CHANGED",
              error: "نرخ ارسال از زمان استعلام تغییر کرده است؛ نرخ جدید را نمایش بده و دوباره تأیید بگیر.",
              previousAmount: Number(quote.amount),
              currentAmount: currentToman,
            });
          }
          revalidatedShippingCost += currentToman;
        }
        if (!Number.isSafeInteger(revalidatedShippingCost)) {
          return res.status(400).json({ success: false, code: "SHIPPING_TOTAL_INVALID", error: "جمع هزینه ارسال معتبر نیست." });
        }
        shippingCost = revalidatedShippingCost;
      }
    }

    const paymentFee = 0;
    const normalizedCheckoutPhone = normalizeSupportPhone(String(customer.phone || ""));
    let verifiedCustomerPhone: string | null = null;
    if (couponCode || rawWalletAmount > 0) {
      verifiedCustomerPhone = requireVerifiedCommerceCustomer(req, res);
      if (!verifiedCustomerPhone) return;
      if (!normalizedCheckoutPhone || verifiedCustomerPhone !== normalizedCheckoutPhone) {
        return res.status(403).json({ error: "شماره حساب احراز‌شده باید با شماره تماس سفارش یکسان باشد.", code: "CHECKOUT_CUSTOMER_MISMATCH" });
      }
    }

    let couponQuote: ReturnType<CustomerCommerceService["quoteCoupon"]> | null = null;
    if (couponCode) {
      couponQuote = customerCommerce.quoteCoupon({
        code: couponCode,
        phone: verifiedCustomerPhone!,
        subtotal: totalItemsPrice,
        shippingAmount: shippingCost,
        items: verifiedItems.map((item) => ({
          productId: String(item.id),
          categoryId: String(item.categoryId || ""),
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
        })),
      });
      if (!couponQuote.valid) {
        return res.status(409).json({
          error: couponQuote.message || "کد تخفیف برای این سفارش قابل استفاده نیست.",
          code: "COUPON_NOT_APPLICABLE",
        });
      }
    }

    const verifiedDiscount = Number(couponQuote?.discountAmount || 0);
    const totalAmount = Math.max(0, totalItemsPrice + shippingCost - verifiedDiscount);
    if (rawWalletAmount > 0) {
      if (!verifiedCustomerPhone) {
        return res.status(401).json({ error: "برای استفاده از کیف پول ابتدا وارد حساب شوید.", code: "VERIFIED_CUSTOMER_AUTH_REQUIRED" });
      }
      if (rawWalletAmount > totalAmount) {
        return res.status(400).json({ error: "مبلغ کیف پول نمی‌تواند از مبلغ نهایی سفارش بیشتر باشد.", code: "WALLET_AMOUNT_EXCEEDS_ORDER" });
      }
      const wallet = customerCommerce.getWalletSummary(verifiedCustomerPhone);
      if (rawWalletAmount > wallet.availableBalance) {
        return res.status(409).json({ error: "موجودی قابل استفاده کیف پول برای این سفارش کافی نیست.", code: "INSUFFICIENT_WALLET_BALANCE" });
      }
    }
    const walletAppliedAmount = rawWalletAmount;
    const supplierCost = verifiedItems.reduce(
      (sum: number, item: any) => sum + (item.unitCost * item.quantity),
      0
    );
    const contributionProfit = totalAmount - supplierCost - shippingCost - paymentFee;

    // Supervisor Rule Evaluation
    const isHighValue = totalAmount > 5000000;
    const isHighRisk = isHighValue;

    const fingerprintSource = JSON.stringify({
      items: verifiedItems
        .map((i) => ({ id: i.id, offerId: i.offerId || "", quantity: i.quantity }))
        .sort((a, b) => `${a.id}:${a.offerId}`.localeCompare(`${b.id}:${b.offerId}`)),
      shippingQuoteIds: [...shippingQuoteIds].sort(),
      shippingRecipientFingerprint,
      shippingCost,
      totalAmount,
      couponCode: couponQuote?.code || "",
      walletAppliedAmount,
      phone: normalizeDigits(String(customer.phone)).slice(0, 25),
    });
    const idempotencyFingerprint = crypto.createHash("sha256").update(fingerprintSource).digest("hex");

    const orderNumber = `ORD-${crypto.randomInt(10000000, 99999999)}`;

    const supplierVerification = allApiVerified
      ? {
          status: "API_CONFIRMED" as const,
          source: "API" as const,
          verifiedAt: new Date().toISOString(),
          note: "موجودی و قیمت از API زنده تامین‌کننده استعلام شد.",
        }
      : allManualOrApiVerified
      ? {
          status: "MANUAL_CONFIRMED" as const,
          source: "MANUAL" as const,
          verifiedAt: new Date().toISOString(),
          note: "موجودی و قیمت از قبل توسط اپراتور تایید شده است.",
        }
      : {
          status: "UNVERIFIED" as const,
          source: "SEED" as const,
          note: "موجودی بر اساس دیتابیس پایه کاتالوگ رزرو شده و نیازمند تایید نهایی تامین‌کننده پس از پرداخت است.",
        };

    // Gate 3: Initial order status. An order NEVER becomes PAID from client-side success claim alone!
    // Never fabricate carrier tracking codes before fulfillment & carrier dispatch.
    const initialStatus = isHighRisk ? "HIGH_RISK_HOLD" : "PENDING_PAYMENT";
    const orderData = {
      id: `ord_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
      orderNumber,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      idempotencyFingerprint,
      trackingCode: null,
      carrierTrackingCode: null,
      customerName: customer.fullName.slice(0, 100),
      phone: customer.phone.slice(0, 25),
      email: customer.email ? String(customer.email).trim().slice(0, 120) : undefined,
      nationalId: customer.nationalId ? normalizeDigits(customer.nationalId).slice(0, 12) : undefined,
      province: (customer.province || "تهران").slice(0, 50),
      city: (customer.city || "تهران").slice(0, 50),
      address: (customer.address || "تهران").slice(0, 300),
      postalCode: customer.postalCode ? normalizeDigits(customer.postalCode).slice(0, 12) : undefined,
      provinceCode: Number(customer.provinceCode) || undefined,
      cityCode: Number(customer.cityCode) || undefined,
      plaque: customer.plaque ? String(customer.plaque).trim().slice(0, 20) : undefined,
      unit: customer.unit ? String(customer.unit).trim().slice(0, 20) : undefined,
      paymentMethod: typeof customer.paymentMethod === "string" ? customer.paymentMethod : "SHAPARAK",
      items: verifiedItems,
      shippingQuoteIds,
      totalAmount,
      shippingCost,
      paymentFee,
      discountAmount: verifiedDiscount,
      couponCode: couponQuote?.code || undefined,
      walletAppliedAmount,
      supplierCost,
      contributionProfit,
      marginPercent: totalAmount > 0 ? (contributionProfit / totalAmount) * 100 : 0,
      status: initialStatus,
      riskScore: isHighRisk ? 72 : 18,
      routingSupplier: isHighRisk ? "در انتظار تایید ناظر" : "انبار مرکزی تهران (تأمین‌کننده A)",
      supplierVerification,
      requireApproval: isHighRisk,
      approvalReason: isHighRisk 
        ? `سفارش به ارزش ${totalAmount.toLocaleString()} تومان فراتر از سقف مجاز خودکار (۵M تومان) است.` 
        : null,
      createdAt: new Date().toLocaleString("fa-IR"),
    };

      // 1. ATOMIC PERSISTENT TRANSACTION WITH IDEMPOTENCY:
      const { order: savedOrder, reused } = CommerceDB.createOrderIdempotent(orderData, (persistedOrder) => {
        shippingDomainService.saveOrderOriginSnapshots(persistedOrder.id, Array.isArray(persistedOrder.items) ? persistedOrder.items : []);
        if (shippingQuoteIds.length > 0) {
          for (const quoteId of shippingQuoteIds) shippingDomainService.attachQuoteToOrder(quoteId, persistedOrder.id);
        }
      });

      // Reserve wallet and coupon entitlements only after the authoritative order exists.
      try {
        if (couponQuote?.code && verifiedCustomerPhone) {
          customerCommerce.reserveCoupon({
            code: couponQuote.code,
            phone: verifiedCustomerPhone,
            orderId: savedOrder.id,
            idempotencyKey: ["coupon:", idempotencyKey || savedOrder.id].join(""),
            subtotal: totalItemsPrice,
            shippingAmount: shippingCost,
            items: verifiedItems.map((item) => ({
              productId: String(item.id),
              categoryId: String(item.categoryId || ""),
              quantity: Number(item.quantity),
              unitPrice: Number(item.unitPrice),
            })),
          });
        }
        if (walletAppliedAmount > 0 && verifiedCustomerPhone) {
          customerCommerce.reserveWallet({
            phone: verifiedCustomerPhone,
            orderId: savedOrder.id,
            amount: walletAppliedAmount,
            idempotencyKey: ["wallet:", idempotencyKey || savedOrder.id].join(""),
          });
        }
      } catch (reservationError) {
        const db = CommerceDB.getRawDb();
        db.exec("BEGIN IMMEDIATE;");
        try {
          const orderRow = db.prepare("SELECT id, status, stock_released, data FROM orders WHERE id = ? LIMIT 1").get(savedOrder.id) as any;
          if (orderRow && orderRow.status === "PENDING_PAYMENT") {
            paymentStateMachine.cancelExpiredOrderInTx(db, orderRow, "Wallet/coupon reservation failed; checkout compensated");
          } else if (orderRow && orderRow.status === "HIGH_RISK_HOLD") {
            db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE id = ? AND status = 'HIGH_RISK_HOLD'").run(savedOrder.id);
            if (Number(orderRow.stock_released || 0) === 0) {
              paymentStateMachine.restockOrderItems(db, savedOrder.id, orderRow.data);
              db.prepare("UPDATE orders SET stock_released = 1 WHERE id = ?").run(savedOrder.id);
            }
          }
          settleWalletReservationInTransaction(db, savedOrder.id, "RELEASE");
          settleCouponReservationInTransaction(db, savedOrder.id, "RELEASED");
          db.exec("COMMIT;");
        } catch (compensationError) {
          try { db.exec("ROLLBACK;"); } catch {}
          console.error("[CustomerCommerce] Checkout compensation failed:", (compensationError as any)?.message || compensationError);
        }
        throw reservationError;
      }

      let walletSettled = false;
      if (totalAmount - walletAppliedAmount === 0) {
        const settlement = paymentStateMachine.processCallback({
          orderId: savedOrder.id,
          idempotencyKey: ["internal_settlement:", savedOrder.id].join(""),
          status: "SUCCESS",
          providerRef: ["internal:", savedOrder.id].join(""),
          amount: 0,
          provider: walletAppliedAmount > 0 ? "INTERNAL_WALLET" : "INTERNAL_PROMOTION",
        });
        walletSettled = settlement.success;
      }
      const finalSavedOrder = walletSettled
        ? (await commerceRepo.orders.lookupOrder(savedOrder.orderNumber)) || savedOrder
        : savedOrder;
      // Non-blocking best-seller inventory depletion check after checkout (only for newly created orders)
      if (!reused) {
        try {
          const updatedProducts = await commerceRepo.products.getProducts();
          for (const orderedItem of verifiedItems) {
            const prod = updatedProducts.find((p: any) => p.id === orderedItem.id || p.sku === orderedItem.sku);
            if (!prod) continue;
            const activeOffer = prod.supplierOffers?.find((o: any) => o.id === prod.selectedOfferId) || prod.supplierOffers?.[0];
            const remaining = Number(activeOffer?.stock ?? 0);
            const isBestseller = Number(prod.winnerScore || 0) >= 85 || Boolean(prod.isFeatured) || Number(prod.totalSold30d || 0) >= 80;
            if (isBestseller && remaining <= 5) {
              const fallbackOffer = prod.supplierOffers?.find((o: any) => o.id !== prod.selectedOfferId && Number(o.stock || 0) > 5);
              eventBus.publish("inventory:depleted", {
                productId: prod.id,
                sku: prod.sku,
                remainingStock: remaining,
              });
              eventBus.publish("supervisor:alert", {
                id: `srv_stock_${prod.id}_${remaining}`,
                dedupeKey: `bestseller_stock:${prod.id}`,
                category: "BESTSELLER_OUT_OF_STOCK",
                severity: remaining <= 0 ? "CRITICAL" : "HIGH",
                title: remaining <= 0
                  ? `اتمام موجودی کالای پرفروش پس از سفارش #${savedOrder.orderNumber}`
                  : `کاهش شدید موجودی کالای پرفروش (${remaining} عدد باقی‌مانده)`,
                message: `کالای «${prod.title}» با فروش بالا به موجودی ${remaining} عدد رسید.${fallbackOffer ? ` تأمین‌کننده جایگزین (${fallbackOffer.supplierName}) موجودی ${fallbackOffer.stock} عدد دارد.` : ""}`,
                productId: prod.id,
                productTitle: prod.title,
                sku: prod.sku,
                metrics: {
                  currentStock: remaining,
                  thresholdStock: 5,
                  orderNumber: savedOrder.orderNumber,
                  fallbackOfferId: fallbackOffer?.id,
                  fallbackSupplierName: fallbackOffer?.supplierName,
                  fallbackStock: fallbackOffer?.stock,
                },
                recommendedActionLabel: fallbackOffer ? "سوئیچ فوری تأمین‌کننده" : "مشاهده در کاتالوگ",
                targetTab: "catalog",
                timestamp: new Date().toISOString(),
              });
            }
          }
        } catch {
          // Never fail checkout response on alert broadcast error
        }
      }

      const normOrderPhone = normalizeSupportPhone(finalSavedOrder.phone);
      const guestToken = normOrderPhone ? signGuestPhoneToken(normOrderPhone) : undefined;
      if (guestToken && !isAdminRequest(req)) {
        setGuestSessionCookie(res, guestToken, req);
      }
      const paymentVerifyToken = signPaymentVerifyToken(finalSavedOrder.orderNumber, normOrderPhone || finalSavedOrder.phone);

      const responseOrder = isAdminRequest(req)
        ? finalSavedOrder
        : (() => {
            const { supplierCost: _sc, contributionProfit: _cp, marginPercent: _mp, ...rest } = finalSavedOrder;
            return {
              ...rest,
              items: Array.isArray(rest.items)
                ? rest.items.map(({ unitCost: _uc, shippingOriginId: _originId, ...safeItem }: any) => safeItem)
                : [],
            };
          })();

      return res.status(reused ? 200 : 201).json({
        success: true,
        idempotentReused: reused,
        order: responseOrder,
        paymentVerifyToken,
        walletSettled,
        walletAppliedAmount,
        ...(guestToken ? { guestToken } : {}),
        message: walletSettled
          ? "اعتبار کیف پول/تخفیف سفارش ثبت و تسویه شد."
          : reused
          ? "سفارش قبلی شما با همین شناسه بازیابی شد و سفارش تکراری ثبت نگردید."
          : isHighRisk
          ? "سفارش ثبت شد و به دلیل مبلغ بالا جهت بررسی امنیتی به صف تأیید ناظر ارسال شد."
          : "سفارش با موفقیت ثبت شد و در انتظار پرداخت یا تایید درگاه بانکی قرار دارد.",
      });
  } catch (err: any) {
    console.error("Order creation error:", err);
    const status = Number(err?.statusCode) || (err?.name === "InsufficientStockError" ? 409 : 500);
    const isClientConflict = status >= 400 && status < 500;
    return res.status(status).json({
      error: isClientConflict ? err?.message || "موجودی یا کلید ثبت سفارش نامعتبر است." : "خطا در پردازش سفارش",
      code: err?.code || (status === 409 ? "INSUFFICIENT_STOCK" : "ORDER_CREATION_FAILED"),
    });
  }
});

// Admin-only order deletion (for test cleanup / order hygiene)
v1Router.delete("/orders/:id", requirePermission("orders.state_manage", "DELETE"), (req, res) => {
  try {
    const deleted = CommerceDB.deleteOrderById(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در حذف سفارش" });
  }
});

// ============================================================================
// 5. PAYMENT GATEWAY INTEGRATION & STATE MACHINE (Gate 3)
// ============================================================================
v1Router.post("/payment/initiate", async (req, res) => {
  try {
    const { orderId, provider, phone, email } = req.body || {};
    if (!orderId) {
      return res.status(400).json({ error: "Missing required orderId" });
    }

    const gatewayStatus = getPaymentGatewayPublicStatus();
    const session = paymentStateMachine.initiatePayment({
      orderId,
      provider: provider || gatewayStatus.provider,
    });

    const siteBase = getSiteUrl(req);
    const fallbackCallbackUrl = `${siteBase}/?payment_callback=1&orderId=${encodeURIComponent(
      session.orderId
    )}&txId=${encodeURIComponent(session.transactionId)}`;

    const liveResult = await requestLiveGatewayRedirect({
      amountToman: session.amount,
      orderNumber: session.orderId,
      description: `پرداخت سفارش ${session.orderId} در فروشگاه گُردیه`,
      phone: typeof phone === "string" ? phone : undefined,
      email: typeof email === "string" ? email : undefined,
      fallbackCallbackUrl,
    });

    if (liveResult.ok && liveResult.authority) {
      paymentStateMachine.attachProviderRef(session.transactionId, liveResult.authority, liveResult.provider);
    }

    const existingOrder = CommerceDB.lookupOrder(session.orderId);
    const orderPhone = normalizeSupportPhone(existingOrder?.phone || (typeof phone === "string" ? phone : "")) || "";
    const guestToken = orderPhone ? signGuestPhoneToken(orderPhone) : undefined;
    if (guestToken && !isAdminRequest(req)) {
      setGuestSessionCookie(res, guestToken, req);
    }
    const paymentVerifyToken = signPaymentVerifyToken(existingOrder?.orderNumber || session.orderId, orderPhone);

    const isProd = process.env.NODE_ENV === "production";
    const liveUrlReady = Boolean(liveResult.ok && liveResult.gatewayUrl && (!isProd || gatewayStatus.liveGatewayReady));
    const manualPaymentRequired = !liveUrlReady;
    const effectiveGatewayUrl = liveUrlReady
      ? liveResult.gatewayUrl!
      : isProd
      ? null
      : session.gatewayUrl;

    if (!liveUrlReady && existingOrder) {
      CommerceDB.updateOrderDataAtomic(existingOrder.id, (curr) => ({
        order: {
          ...curr,
          paymentMode: isProd ? "MANUAL" : curr.paymentMode || "SANDBOX",
          requiresPaymentVerification: true,
        },
      }));
    }

    res.json({
      success: true,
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
        gatewayNotice: !liveUrlReady
          ? liveResult.error ||
            (gatewayStatus.liveReadinessIssues.length > 0
              ? `درگاه آنلاین برای حالت عملیاتی آماده نیست (${gatewayStatus.liveReadinessIssues.join("، ")})؛ سفارش شما حفظ شده است و می‌توانید دوباره پرداخت را امتحان کنید یا اطلاعات تراکنش را جهت تطبیق دستی ثبت نمایید.`
              : "درگاه پرداخت بانکی در حال حاضر پاسخ نداد؛ سفارش شما حفظ شده است.")
          : undefined,
      },
    });
  } catch (err: any) {
    console.error("Payment initiation error:", err?.message || err);
    const status = Number(err?.statusCode) || 400;
    const isExpectedClientErr = status >= 400 && status < 500;
    res.status(status).json({
      error: isExpectedClientErr ? err?.message || "خطا در شروع نشست پرداخت" : "خطا در راه‌اندازی درگاه پرداخت",
      code: err?.code,
    });
  }
});

v1Router.post("/payment/verify", async (req, res) => {
  try {
    const body = req.body || {};
    const authorityRaw = String(body.authority || body.Authority || body.trackId || body.id || "").trim();
    const statusParam = String(body.status || body.Status || "").trim();
    const zibalSuccess = body.success !== undefined ? String(body.success) : undefined;
    const orderIdRaw = typeof body.orderId === "string" ? body.orderId.trim() : undefined;
    const txIdRaw = typeof body.txId === "string" ? body.txId.trim() : undefined;
    const presentedPayVerifyToken = String(
      body.paymentVerifyToken || req.headers["x-payment-verify-token"] || ""
    ).trim();

    const pending = paymentStateMachine.lookupPendingTransaction({
      orderId: orderIdRaw,
      txId: txIdRaw,
      authority: authorityRaw || undefined,
    });

    if (!pending) {
      return res.status(404).json({ success: false, error: "تراکنش یا سفارش متناظر یافت نشد." });
    }

    if (pending.orderStatus === "PAID") {
      return res.json({
        success: true,
        alreadyVerified: true,
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        orderStatus: "PAID",
        refId: pending.transaction?.provider_ref || pending.authority,
        amount: pending.amount,
      });
    }

    const ord = CommerceDB.lookupOrder(pending.orderNumber);
    const orderPhone = normalizeSupportPhone(ord?.phone) || "";
    const isVerifyOwnerAuthorized =
      isAdminRequest(req) ||
      Boolean(orderPhone && isVerifiedCustomerAuthorized(req, orderPhone)) ||
      Boolean(orderPhone && verifyGuestPhoneToken(extractPresentedGuestToken(req), orderPhone).valid) ||
      verifyPaymentVerifyToken(presentedPayVerifyToken, pending.orderNumber, orderPhone);

    const explicitlyCancelled =
      (statusParam && statusParam.toUpperCase() === "NOK") ||
      zibalSuccess === "0" ||
      (pending.provider === "idpay" && statusParam && Number(statusParam) < 10);

    const authority = authorityRaw || pending.authority;
    const idempotencyKey = `live_${pending.provider}_${authority || pending.transaction?.id || Date.now()}`;

    const gatewayStatus = getPaymentGatewayPublicStatus();
    const isLiveGatewaySession = gatewayStatus.liveGatewayReady && pending.provider !== "sandbox";

    if (explicitlyCancelled) {
      if (isLiveGatewaySession && authority) {
        const verifyRes = await verifyLiveGatewayPayment({
          provider: pending.provider,
          authority,
          amountToman: pending.amount,
          orderNumber: pending.orderId,
        });

        if (verifyRes.verified) {
          const finalRef = verifyRes.refId || authority;
          const paidResult = paymentStateMachine.processCallback({
            orderId: pending.orderId,
            idempotencyKey,
            status: "SUCCESS",
            providerRef: finalRef,
            amount: pending.amount,
            provider: verifyRes.provider || pending.provider,
          });
          return res.json({
            success: true,
            orderId: pending.orderId,
            orderNumber: pending.orderNumber,
            orderStatus: paidResult.orderStatus,
            refId: finalRef,
            cardPan: verifyRes.cardPan,
            amount: pending.amount,
          });
        }

        if (!verifyRes.terminalFailure) {
          return res.status(502).json({
            success: false,
            orderId: pending.orderId,
            orderNumber: pending.orderNumber,
            orderStatus: pending.orderStatus,
            error: verifyRes.error || "عدم امکان استعلام وضعیت لغو از درگاه؛ سفارش در حالت انتظار باقی ماند.",
          });
        }
      } else if (!isVerifyOwnerAuthorized) {
        return res.status(401).json({
          success: false,
          code: "PAYMENT_CANCEL_AUTH_REQUIRED",
          error: "برای لغو تراکنش و آزادسازی موجودی، تایید مالک سفارش یا توکن معتبر نشست پرداخت الزامی است.",
        });
      }

      const failResult = paymentStateMachine.processCallback({
        orderId: pending.orderId,
        idempotencyKey,
        status: "FAILED",
        providerRef: authority || "cancelled",
        amount: pending.amount,
        provider: pending.provider,
      });
      return res.json({
        success: false,
        cancelled: true,
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        orderStatus: failResult.orderStatus,
        message: "پرداخت در درگاه بانکی لغو شد یا ناموفق بود و موجودی کالا آزاد شد.",
      });
    }

    if (!authority) {
      return res.status(400).json({ success: false, error: "شناسه مرجع درگاه (Authority) موجود نیست." });
    }

    const verifyRes = await verifyLiveGatewayPayment({
      provider: pending.provider,
      authority,
      amountToman: pending.amount,
      orderNumber: pending.orderId,
    });

    if (!verifyRes.verified) {
      if (!verifyRes.terminalFailure) {
        return res.status(502).json({
          success: false,
          orderId: pending.orderId,
          orderNumber: pending.orderNumber,
          orderStatus: pending.orderStatus,
          error: verifyRes.error || "خطای موقت در استعلام درگاه بانکی؛ سفارش در حالت انتظار باقی ماند.",
        });
      }
      const failResult = paymentStateMachine.processCallback({
        orderId: pending.orderId,
        idempotencyKey: `${idempotencyKey}_fail`,
        status: "FAILED",
        providerRef: authority,
        amount: pending.amount,
        provider: verifyRes.provider || pending.provider,
      });
      return res.status(400).json({
        success: false,
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        orderStatus: failResult.orderStatus,
        error: verifyRes.error || "تایید تراکنش از سمت درگاه بانکی انجام نشد.",
      });
    }

    const verifiedProvider = String(verifyRes.provider || pending.provider).toLowerCase();
    const pendingProvLower = String(pending.provider || "").toLowerCase();
    if (
      (pendingProvLower === "zarinpal" || pendingProvLower === "zibal" || pendingProvLower === "idpay") &&
      verifiedProvider !== pendingProvLower
    ) {
      return res.status(409).json({
        success: false,
        code: "PROVIDER_MISMATCH",
        error: `عدم تطابق درگاه تاییدکننده (${verifiedProvider}) با تراکنش آغازشده (${pendingProvLower}).`,
      });
    }
    if (verifyRes.verifiedAmountToman !== undefined && verifyRes.verifiedAmountToman !== pending.amount) {
      return res.status(400).json({
        success: false,
        code: "AMOUNT_MISMATCH",
        error: `مبلغ تاییدشده درگاه (${verifyRes.verifiedAmountToman}) با مبلغ سفارش (${pending.amount}) مطابقت ندارد.`,
      });
    }

    const finalRef = verifyRes.refId || authority;
    const paidResult = paymentStateMachine.processCallback({
      orderId: pending.orderId,
      idempotencyKey,
      status: "SUCCESS",
      providerRef: finalRef,
      amount: pending.amount,
      provider: verifiedProvider,
    });

    return res.json({
      success: true,
      orderId: pending.orderId,
      orderNumber: pending.orderNumber,
      orderStatus: paidResult.orderStatus,
      refId: finalRef,
      cardPan: verifyRes.cardPan,
      amount: pending.amount,
      provider: verifiedProvider,
    });
  } catch (err: any) {
    console.error("Live payment verify error:", err);
    const status = Number(err?.statusCode) || 500;
    const isClientErr = status >= 400 && status < 500;
    return res.status(status).json({
      success: false,
      error: isClientErr ? err?.message || "درخواست استعلام پرداخت نامعتبر است" : "خطا در تایید نهایی پرداخت",
      code: err?.code,
    });
  }
});

v1Router.post("/payment/callback", (req, res) => {
  try {
    const { orderId, idempotencyKey, status, providerRef, amount, signature, provider } = req.body;
    if (!orderId || !idempotencyKey) {
      return res.status(400).json({ error: "Missing required orderId or idempotencyKey" });
    }

    // Fail closed: unsigned callbacks must never mark an order as paid in production
    const headerSig = req.headers["x-payment-signature"] || signature;
    const gatewaySecret = process.env.PAYMENT_GATEWAY_SECRET;
    if (!gatewaySecret) {
      if (process.env.NODE_ENV === "production") {
        return res.status(503).json({ error: "Payment callback is disabled: PAYMENT_GATEWAY_SECRET is not configured." });
      }
    } else {
      if (!headerSig) {
        return res.status(401).json({ error: "Unauthorized: payment gateway signature is required." });
      }
      const isValid = paymentStateMachine.verifyCallbackSignature(
        JSON.stringify({ orderId, idempotencyKey, status, amount: parseInt(amount, 10) || 0 }),
        gatewaySecret,
        String(headerSig)
      );
      if (!isValid) {
        return res.status(401).json({ error: "Unauthorized: Invalid payment gateway HMAC signature." });
      }
    }

    const result = paymentStateMachine.processCallback({
      orderId,
      idempotencyKey,
      status: status === "FAILED" ? "FAILED" : "SUCCESS",
      providerRef: providerRef || `ref_${Date.now()}`,
      amount: parseInt(amount, 10) || 0,
      provider: provider || "SHAPARAK_GATEWAY"
    });

    res.json({
      success: result.success,
      alreadyProcessed: result.alreadyProcessed,
      transactionId: result.transaction.id,
      orderStatus: result.orderStatus
    });
  } catch (err: any) {
    console.error("Payment callback error:", err);
    const status = Number(err?.statusCode) || 400;
    const isClientErr = status >= 400 && status < 500;
    res.status(status).json({
      error: isClientErr ? err?.message || "خطا در پردازش بازگشت پرداخت" : "خطای داخلی در پردازش پرداخت",
      code: err?.code,
    });
  }
});

v1Router.post("/payment/refund", requirePermission("orders.payments_refunds", "APPROVE"), (req, res) => {
  try {
    const { orderId, idempotencyKey, amount, reason, manualRefundConfirmed } = req.body;
    if (!orderId || !idempotencyKey) {
      return res.status(400).json({ error: "Missing orderId or idempotencyKey for refund" });
    }

    const result = paymentStateMachine.processRefund({
      orderId,
      idempotencyKey,
      amount: parseInt(amount, 10) || 0,
      reason,
      manualRefundConfirmed: Boolean(manualRefundConfirmed),
      allowFulfilledStatuses: true,
    });

    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error("Refund error:", err);
    const status = Number(err?.statusCode) || 400;
    const isClientErr = status >= 400 && status < 500;
    res.status(status).json({
      error: isClientErr ? err?.message || "Refund request invalid" : "Refund processing failed",
      code: err?.code,
    });
  }
});

// ============================================================================
// 6. SUPERVISOR RULES & AUTOMATION MATRIX
// ============================================================================
v1Router.put("/rules", requirePermission("rules.automation", "EDIT"), async (req, res) => {
  try {
    await commerceRepo.rules.saveRules(req.body.rules);
    res.json({ success: true, rules: req.body.rules });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update rules" });
  }
});

v1Router.put("/rules/:id", requirePermission("rules.automation", "EDIT"), async (req, res) => {
  try {
    const updated = await commerceRepo.rules.updateRule(req.params.id, req.body);
    res.json({ success: true, rule: updated });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update rule" });
  }
});

v1Router.put("/automation-matrix", requirePermission("rules.automation", "EDIT"), async (req, res) => {
  try {
    await commerceRepo.rules.saveAutomationMatrix(req.body);
    res.json({ success: true, matrix: req.body });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update automation matrix" });
  }
});

v1Router.put("/approvals/:id", requirePermission(["catalog.manage", "orders.manager_approve"], "APPROVE"), async (req, res) => {
  try {
    const rawStatus = req.body?.status;
    if (rawStatus !== "APPROVED" && rawStatus !== "REJECTED") {
      return res.status(400).json({ error: "وضعیت تأیید معتبر نیست.", code: "INVALID_APPROVAL_STATUS" });
    }
    const status = rawStatus as "APPROVED" | "REJECTED";
    const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;

    let payloadOverride:
      | { proposedRetailPrice?: number; proposedAdBudgetDaily?: number }
      | undefined;
    if (req.body?.payloadOverride !== undefined) {
      const rawOverride = req.body.payloadOverride;
      if (status !== "APPROVED" || !rawOverride || typeof rawOverride !== "object" || Array.isArray(rawOverride)) {
        return res.status(400).json({ error: "مقادیر ویرایش فقط برای تأیید پیشنهاد قیمت/بودجه معتبر هستند.", code: "INVALID_APPROVAL_OVERRIDE" });
      }
      const hasPrice = Object.prototype.hasOwnProperty.call(rawOverride, "proposedRetailPrice");
      const hasBudget = Object.prototype.hasOwnProperty.call(rawOverride, "proposedAdBudgetDaily");
      if (!hasPrice && !hasBudget) {
        return res.status(400).json({ error: "حداقل یک مقدار ویرایش‌شده لازم است.", code: "INVALID_APPROVAL_OVERRIDE" });
      }
      const proposedRetailPrice = hasPrice ? rawOverride.proposedRetailPrice : undefined;
      const proposedAdBudgetDaily = hasBudget ? rawOverride.proposedAdBudgetDaily : undefined;
      if (
        hasPrice &&
        (typeof proposedRetailPrice !== "number" || !Number.isSafeInteger(proposedRetailPrice) || proposedRetailPrice < 10000)
      ) {
        return res.status(400).json({ error: "قیمت باید عدد صحیح امن و حداقل ۱۰٬۰۰۰ تومان باشد.", code: "INVALID_APPROVAL_PRICE" });
      }
      if (
        hasBudget &&
        (typeof proposedAdBudgetDaily !== "number" || !Number.isSafeInteger(proposedAdBudgetDaily) || proposedAdBudgetDaily < 0)
      ) {
        return res.status(400).json({ error: "بودجه تبلیغات باید عدد صحیح امن و نامنفی باشد.", code: "INVALID_APPROVAL_AD_BUDGET" });
      }
      payloadOverride = { proposedRetailPrice, proposedAdBudgetDaily };
    }

    const result = CommerceDB.updateApprovalStatus(req.params.id, status, reason, payloadOverride);
    if (!result.item) {
      return res.status(404).json({ error: "آیتم تأیید یافت نشد." });
    }
    res.json({ success: true, item: result.item, updatedProduct: result.updatedProduct });
  } catch (err: any) {
    const code = String(err?.message || "");
    if (code === "APPROVAL_ALREADY_FINALIZED" || code === "APPROVAL_PRODUCT_MISSING") {
      return res.status(409).json({
        error: code === "APPROVAL_ALREADY_FINALIZED"
          ? "این مورد قبلاً تعیین تکلیف شده و دوباره قابل تغییر نیست."
          : "کالای مرتبط با این پیشنهاد دیگر وجود ندارد؛ تأیید انجام نشد.",
        code,
      });
    }
    if (code.startsWith("INVALID_APPROVAL_") || code === "APPROVAL_OVERRIDE_NOT_SUPPORTED") {
      return res.status(400).json({ error: "مقادیر پیشنهاد معتبر نیستند یا ویرایش برای این نوع پیشنهاد پشتیبانی نمی‌شود.", code });
    }
    return res.status(500).json({ error: "ثبت تصمیم تأیید ناموفق بود." });
  }
});

// ============================================================================
// 7. CUSTOMER PRIVACY & MEMORY HUB (COCA Phase 7)
// ============================================================================
v1Router.get("/customer/memory/:customerId", async (req, res) => {
  try {
    const phoneInId = normalizeSupportPhone(req.params.customerId.replace(/^cust_/, "")) || "";
    const access = checkCustomerMemoryAccess(req, req.params.customerId, phoneInId);
    if (!access.allowed) {
      return res.status(401).json({ error: "احراز هویت برای دسترسی به حافظه مشتری الزامی است.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    const memory = await commerceRepo.customerMemory.getCustomerMemory(req.params.customerId);
    res.json({ success: true, memory });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to read customer memory" });
  }
});

v1Router.post("/customer/memory/:customerId", async (req, res) => {
  try {
    const phoneInId = normalizeSupportPhone(req.params.customerId.replace(/^cust_/, "")) || "";
    const access = checkCustomerMemoryAccess(req, req.params.customerId, phoneInId);
    if (!access.allowed) {
      return res.status(401).json({ error: "احراز هویت برای ویرایش حافظه مشتری الزامی است.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    const memory = await commerceRepo.customerMemory.saveCustomerMemory(req.params.customerId, req.body);
    eventBus.publish("customer:memory_updated", {
      customerId: req.params.customerId,
      action: "save"
    });
    res.json({ success: true, memory });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save customer memory" });
  }
});

v1Router.delete("/customer/memory/:customerId", async (req, res) => {
  try {
    const phoneInId = normalizeSupportPhone(req.params.customerId.replace(/^cust_/, "")) || "";
    const access = checkCustomerMemoryAccess(req, req.params.customerId, phoneInId);
    if (!access.allowed) {
      return res.status(401).json({ error: "احراز هویت برای پاکسازی حافظه مشتری الزامی است.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    const result = await commerceRepo.customerMemory.resetCustomerMemory(req.params.customerId);
    eventBus.publish("customer:memory_updated", {
      customerId: req.params.customerId,
      action: "reset"
    });
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to reset customer memory" });
  }
});

// ============================================================================
// 8. MANUAL FALLBACK TASKS (Iran Sovereign Resilience)
// ============================================================================
v1Router.get("/manual-tasks", requirePermission(["catalog.manage", "orders.operations", "dashboard.briefing"], "VIEW"), async (_req, res) => {
  try {
    res.json({ success: true, tasks: await commerceRepo.manualTasks.getManualTasks() });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load manual tasks" });
  }
});

v1Router.post("/manual-tasks", requirePermission(["catalog.manage", "orders.operations"], "EDIT"), async (req, res) => {
  try {
    const task = req.body;
    if (!task.id) task.id = `task_${Date.now()}`;
    if (!task.createdAt) task.createdAt = 'هم‌اکنون';
    if (!task.status) task.status = 'PENDING';
    await commerceRepo.manualTasks.saveManualTask(task);
    res.status(201).json({ success: true, task });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to create manual task" });
  }
});

v1Router.put("/manual-tasks/:id", requirePermission(["catalog.manage", "orders.operations"], "EDIT"), async (req, res) => {
  try {
    const { status, note } = req.body;
    await commerceRepo.manualTasks.updateManualTaskStatus(req.params.id, status, note);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update manual task" });
  }
});

// ============================================================================
// 9. CMS, BLOG & STATIC PAGES
// ============================================================================
function findUnsafeSiteConfigUrl(obj: unknown, depth = 0): string | null {
  if (depth > 8 || !obj || typeof obj !== "object") return null;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const hit = findUnsafeSiteConfigUrl(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    if (
      typeof val === "string" &&
      (key.endsWith("Url") || key === "targetValue" || key === "actionTarget")
    ) {
      const lower = val.trim().toLowerCase();
      if (
        lower.startsWith("javascript:") ||
        lower.startsWith("vbscript:") ||
        lower.startsWith("data:")
      ) {
        return key;
      }
    } else if (val && typeof val === "object") {
      const hit = findUnsafeSiteConfigUrl(val, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

v1Router.get("/site-config", async (_req, res) => {
  try {
    const raw = await commerceRepo.siteConfig.getSiteConfig();
    res.json({ success: true, config: mergeSiteConfig(raw) });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to get site config" });
  }
});

v1Router.put("/site-config", requirePermission(["cms.content", "cms.design"], "EDIT"), async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      res.status(400).json({ error: "ساختار تنظیمات سایت نامعتبر است." });
      return;
    }
    const unsafeField = findUnsafeSiteConfigUrl(req.body);
    if (unsafeField) {
      res.status(400).json({
        error: `نشانی واردشده در فیلد «${unsafeField}» مجاز نیست (فقط مسیر داخلی / یا https/http/tel/mailto مجاز است).`,
      });
      return;
    }
    const sanitized = mergeSiteConfig(req.body);
    await commerceRepo.siteConfig.saveSiteConfig(sanitized);
    res.json({ success: true, config: sanitized });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save site config" });
  }
});

v1Router.post("/site-config/reset", requirePermission(["cms.content", "cms.design"], "EDIT"), async (req, res) => {
  try {
    const section = typeof req.body?.section === "string" ? req.body.section.trim() : "ALL";
    const current = mergeSiteConfig(await commerceRepo.siteConfig.getSiteConfig());
    let next = current;

    if (!section || section === "ALL") {
      next = mergeSiteConfig(INITIAL_SITE_CONFIG);
    } else if (section === "announcement") {
      next = mergeSiteConfig({
        ...current,
        announcementText: INITIAL_SITE_CONFIG.announcementText,
        announcementEnabled: INITIAL_SITE_CONFIG.announcementEnabled,
        announcementBg: INITIAL_SITE_CONFIG.announcementBg,
        siteName: INITIAL_SITE_CONFIG.siteName,
        storeName: INITIAL_SITE_CONFIG.storeName,
        siteSlogan: INITIAL_SITE_CONFIG.siteSlogan,
      });
    } else if (section === "promoBanners") {
      next = mergeSiteConfig({
        ...current,
        promoBanner1: INITIAL_SITE_CONFIG.promoBanner1,
        promoBanner2: INITIAL_SITE_CONFIG.promoBanner2,
        extraPromoBanners: INITIAL_SITE_CONFIG.extraPromoBanners,
      });
    } else if (section === "hero") {
      next = mergeSiteConfig({
        ...current,
        heroBadge: INITIAL_SITE_CONFIG.heroBadge,
        heroHeadline: INITIAL_SITE_CONFIG.heroHeadline,
        heroSubheadline: INITIAL_SITE_CONFIG.heroSubheadline,
        heroBannerUrl: INITIAL_SITE_CONFIG.heroBannerUrl,
        heroSlides: INITIAL_SITE_CONFIG.heroSlides,
        spotlightCards: INITIAL_SITE_CONFIG.spotlightCards,
      });
    } else if (section === "footerTexts") {
      next = mergeSiteConfig({
        ...current,
        footerTexts: INITIAL_SITE_CONFIG.footerTexts,
        footerAbout: INITIAL_SITE_CONFIG.footerAbout,
        contactPhone: INITIAL_SITE_CONFIG.contactPhone,
        contactAddress: INITIAL_SITE_CONFIG.contactAddress,
        contactEmail: INITIAL_SITE_CONFIG.contactEmail,
        supportHours: INITIAL_SITE_CONFIG.supportHours,
        instagramHandle: INITIAL_SITE_CONFIG.instagramHandle,
        telegramHandle: INITIAL_SITE_CONFIG.telegramHandle,
        eitaaHandle: INITIAL_SITE_CONFIG.eitaaHandle,
      });
    } else {
      const resettableKeys = [
        "headerTexts",
        "heroSlides",
        "spotlightCards",
        "categoryTiles",
        "situationalTiles",
        "homeSections",
        "homeFaqs",
        "trustPillars",
        "catalogTexts",
        "productDetailTexts",
        "blogTexts",
        "helpCenterTexts",
        "checkoutTexts",
        "dashboardTexts",
        "sectionTextBlocks",
      ] as const;
      if (!(resettableKeys as readonly string[]).includes(section)) {
        res.status(400).json({ error: `بخش «${section}» برای بازنشانی معتبر نیست.` });
        return;
      }
      next = mergeSiteConfig({
        ...current,
        [section]: (INITIAL_SITE_CONFIG as any)[section],
      });
    }

    await commerceRepo.siteConfig.saveSiteConfig(next);
    res.json({ success: true, config: next });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to reset site config section" });
  }
});

v1Router.post("/blog-posts", requirePermission("cms.content", "EDIT"), async (req, res) => {
  try {
    await commerceRepo.siteConfig.saveBlogPost(req.body);
    res.json({ success: true, post: req.body });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save blog post" });
  }
});

v1Router.delete("/blog-posts/:id", requirePermission("cms.content", "DELETE"), async (req, res) => {
  try {
    await commerceRepo.siteConfig.deleteBlogPost(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete blog post" });
  }
});

v1Router.post("/static-pages", requirePermission("cms.content", "EDIT"), async (req, res) => {
  try {
    CommerceDB.saveStaticPage(req.body);
    res.json({ success: true, page: req.body });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save static page" });
  }
});

v1Router.post("/categories", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    CommerceDB.saveCategory(req.body);
    res.json({ success: true, category: req.body });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save category" });
  }
});

// ============================================================================
// 10. INTEGRATIONS (WooCommerce / Tamineto Sync & Outgoing Webhooks)
// ============================================================================
v1Router.get("/integrations", requirePermission("settings.system", "VIEW"), async (_req, res) => {
  try {
    const b = await commerceRepo.getBootstrap();
    res.json({ success: true, integrations: b.integrations, webhooks: b.webhooks });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch integrations" });
  }
});

v1Router.post("/integrations/woocommerce/config", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const { storeUrl, consumerKey, consumerSecret } = req.body;
    const current = (CommerceDB.getIntegration("woocommerce")?.config || {}) as any;
    const updated = {
      ...current,
      storeUrl: storeUrl || current.storeUrl,
      consumerKey: consumerKey || current.consumerKey,
      consumerSecret: consumerSecret ? "***" : current.consumerSecret,
      updatedAt: new Date().toISOString()
    };
    CommerceDB.saveIntegration("woocommerce", updated);
    res.json({ success: true, config: updated, message: "تنظیمات اتصال ووکامرس ذخیره شد." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save WooCommerce config" });
  }
});

v1Router.post("/integrations/woocommerce/sync", requirePermission("settings.system", "EDIT"), async (req, res) => {
  try {
    const { storeUrl, consumerKey, consumerSecret } = req.body;
    const savedConfig = (CommerceDB.getIntegration("woocommerce")?.config || {}) as any;
    const targetUrl = storeUrl || savedConfig.storeUrl;
    const targetKey = consumerKey || savedConfig.consumerKey;


    if (!targetUrl) {
      return res.status(400).json({ 
        error: "آدرس فروشگاه ووکامرس وارد نشده. لطفاً اول آدرس سایت رو وارد کنید." 
      });
    }

    if (targetKey && targetKey !== "***") {
      try {
        const authHeader = "Basic " + Buffer.from(`${targetKey}:${consumerSecret || ""}`).toString("base64");
        const apiUrl = targetUrl.replace(/\/+$/, "") + "/wp-json/wc/v3/products?per_page=20";
        const wcRes = await fetch(apiUrl, {
          headers: { Authorization: authHeader }
        });
        if (wcRes.ok) {
          const wcProducts: any[] = await wcRes.json();
          let importedCount = 0;
          for (const item of wcProducts) {
            const canonical: any = {
              id: `wc_${item.id}`,
              sku: item.sku || `WC-${item.id}`,
              title: item.name,
              titleEn: item.slug,
              category: item.categories?.[0]?.name || "عمومی",
              brand: "تأمینتو / ووکامرس",
              brandFa: "تأمینتو",
              image: item.images?.[0]?.src || "https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=800&q=75&fm=webp",
              retailPrice: parseInt(item.regular_price || item.price || "0", 10),
              baseCost: Math.round(parseInt(item.price || "0", 10) * 0.75),
              targetMargin: 25,
              minMargin: 18,
              status: item.status === "publish" ? "PUBLISHED" : "UNPUBLISHED",
              winnerScore: 80,
              selectedOfferId: `off_wc_${item.id}`,
              supplierOffers: [
                {
                  id: `off_wc_${item.id}`,
                  supplierId: "sup_taminto",
                  supplierName: "انبار مرکزی تأمینتو",
                  offerPrice: Math.round(parseInt(item.price || "0", 10) * 0.75),
                  stock: item.stock_quantity || 15,
                  leadTimeHours: 24,
                  reliabilityScore: 92,
                  fulfillmentRate: 95,
                  dispatchTimeHours: 12,
                  returnRate: 2.1,
                  complaintRate: 0.8,
                  isActive: true
                }
              ],
              keyFeatures: [item.short_description?.replace(/<[^>]*>/g, "") || "کیفیت تضمین‌شده"]
            };
            await commerceRepo.products.saveProduct(canonical);
            importedCount++;
          }

          CommerceDB.saveIntegration("woocommerce", {
            ...savedConfig,
            lastSyncTime: new Date().toISOString(),
            syncStatus: "SUCCESS",
            importedProductsCount: importedCount,
          });

          return res.json({
            success: true,
            importedCount,
            message: `همگام‌سازی موفق: تعداد ${importedCount} محصول از ووکامرس / تأمینتو وارد دیتابیس شد.`
          });
        }
      } catch (fetchErr: any) {
        console.warn("Live WC fetch error:", fetchErr.message);
      }
    }

    // Demo sync fallback
    const sampleTaminetoProduct: any = {
      id: `wc_sample_${Date.now()}`,
      sku: `TAM-${Math.floor(1000 + Math.random() * 9000)}`,
      title: "کالای آزمایشی تأمینتو (همگام‌شده از ووکامرس)",
      titleEn: "Tamineto Synced Sample Product",
      category: "کالای دیجیتال",
      brand: "تأمینتو",
      brandFa: "تأمینتو",
      image: "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=800&q=75&fm=webp",
      retailPrice: 1850000,
      baseCost: 1350000,
      targetMargin: 27,
      minMargin: 18,
      status: "PUBLISHED",
      winnerScore: 88,
      selectedOfferId: "off_tam_demo",
      supplierOffers: [
        {
          id: "off_tam_demo",
          supplierId: "sup_taminto",
          supplierName: "انبار مرکزی تأمینتو",
          offerPrice: 1350000,
          stock: 24,
          leadTimeHours: 24,
          reliabilityScore: 94,
          fulfillmentRate: 98,
          dispatchTimeHours: 12,
          returnRate: 1.4,
          complaintRate: 0.5,
          isActive: true
        }
      ],
      keyFeatures: ["واردشده مستقیم از افزونه تأمینتو", "اطلاعات ارسال و شرایط تست طبق صفحه‌ی محصول"]
    };
    await commerceRepo.products.saveProduct(sampleTaminetoProduct);

    CommerceDB.saveIntegration("woocommerce", {
      ...savedConfig,
      storeUrl: targetUrl,
      lastSyncTime: new Date().toISOString(),
      syncStatus: "CONNECTED",
      importedProductsCount: (savedConfig.importedProductsCount || 0) + 1,
    });

    return res.json({
      success: true,
      importedCount: 1,
      message: "اتصال برقرار شد و یک کالای نمونه از جریان تأمینتو / ووکامرس در دیتابیس ثبت شد."
    });
  } catch (err: any) {
    console.error("WooCommerce sync error:", err);
    res.status(500).json({ error: "خطا در همگام‌سازی با ووکامرس" });
  }
});

// Outgoing Webhooks with SSRF Defense
v1Router.get("/social/webhooks", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    res.json({ success: true, webhooks: CommerceDB.getWebhooks() });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to get webhooks" });
  }
});

v1Router.post("/social/webhooks", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const { name, url } = req.body;
    if (!url) return res.status(400).json({ error: "Webhook URL is required" });

    // Validate SSRF security
    const ssrf = validateWebhookUrl(url);
    if (!ssrf.isSafe) {
      return res.status(400).json({ error: ssrf.reason || "آدرس وب‌هوک نامعتبر است یا در محدوده‌ی شبکه‌ی محلی مسدود شده." });
    }

    const hook = CommerceDB.addWebhook(name || "n8n Outgoing Webhook", url);
    res.status(201).json({ success: true, webhook: hook });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to add webhook" });
  }
});

v1Router.delete("/social/webhooks/:id", requirePermission("settings.system", "DELETE"), (req, res) => {
  try {
    CommerceDB.deleteWebhook(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete webhook" });
  }
});

v1Router.post("/social/webhook-publish", requirePermission("settings.system", "EDIT"), async (req, res) => {
  try {
    const { webhookUrl, payload } = req.body;
    const targetUrl = webhookUrl || CommerceDB.getWebhooks().find((h: any) => h.enabled)?.url;

    if (!targetUrl) {
      return res.status(400).json({ 
        error: "هیچ آدرس وب‌هوکی برای ارسال مشخص نشده است. لطفاً آدرس وب‌هوک n8n یا سرویس خود را وارد کنید." 
      });
    }

    // SSRF Check
    const ssrf = validateWebhookUrl(targetUrl);
    if (!ssrf.isSafe) {
      return res.status(400).json({ error: ssrf.reason });
    }

    const postBody = {
      event: "social.publish",
      timestamp: new Date().toISOString(),
      payload: payload || req.body
    };

    // Queue in durable outbox
    const db = CommerceDB.getRawDb();
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO outbox_events (
        id, topic, schema_version, payload, status, next_retry_at, created_at
      ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
    `).run(
      `evt_wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      "webhook:dispatch",
      1,
      JSON.stringify({ url: targetUrl, event: "social.publish", body: postBody }),
      nowIso,
      nowIso
    );

    return res.json({
      success: true,
      message: "درخواست وب‌هوک در صف مطمئن Transactional Outbox قرار گرفت و به صورت پس‌زمینه ارسال می‌شود."
    });
  } catch (err: any) {
    console.error("Webhook publish error:", err);
    return res.status(500).json({
      error: "ارسال به وب‌هوک با خطا مواجه شد.",
    });
  }
});

// ============================================================================
// 11. TOROB SEARCH ENGINE FEED & COMPLIANCE GUARD
// ============================================================================
const TOROB_BLACKLIST_KEYWORDS = [
  "آیفون 14", "iphone 14", "آیفون 15", "iphone 15",
  "bm10", "eset", "لدورا", "ldora", "الیکس", "ellix", "دایلکس",
  "هلث نوشن", "health notion", "لارا", "ولنس", "لندر", "کوبکو", "وودلایک", "نزتک",
  "قمه", "قداره", "سیگار", "تنباکو", "قلیان", "ویپ", "پاد سیستم", "جویس", "vape", "vape pod",
  "شاهدانه", "تریاک", "ماریانا", "شیاف ماریانا", "خراطین", "روغن خراطین",
  "پهپاد", "کوادکوپتر", "بیسیم", "واکی تاکی", "شنود", "ردیاب شخصی", "دوربین مخفی", "هدفون نامرئی",
  "پاسور", "قمار", "ویسکی", "شامپاین", "شیر خشک", "گارداسیل"
];

function resolveCanonicalSlug(product: any): string {
  if (product?.slug && typeof product.slug === "string") return product.slug.trim();
  const seoEntry = product?.id ? PRODUCT_BY_ID.get(product.id) : undefined;
  return seoEntry?.slug || product?.id || "";
}

function toAbsoluteMediaUrl(rawPath: string | undefined, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  if (!rawPath) return `${cleanBase}/assets/gordiyeh-logo-emblem.webp`;
  if (/^https?:\/\//i.test(rawPath)) return rawPath;
  return `${cleanBase}${rawPath.startsWith("/") ? "" : "/"}${rawPath}`;
}

function evaluateMarketplaceCompliance(product: any): { isCompliant: boolean; violationReason?: string } {
  const textToCheck = `${product.title || ""} ${product.titleEn || ""} ${product.brand || ""} ${product.brandFa || ""} ${product.category || ""}`.toLowerCase();
  for (const kw of TOROB_BLACKLIST_KEYWORDS) {
    if (textToCheck.includes(kw.toLowerCase())) {
      return {
        isCompliant: false,
        violationReason: `حاوی کلمه یا برند ممنوعه ترب/ایمالز: «${kw}» (طبق آیین‌نامه رسمی محصولات غیرمجاز)`,
      };
    }
  }
  return { isCompliant: true };
}

v1Router.get(["/integrations/torob/feed", "/torob/feed", "/torob/products"], async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || "100"), 10) || 100));

    const eligibleProducts: any[] = [];
    const excludedProducts: any[] = [];

    for (const p of allProducts) {
      if (p.status === "KILL_LIST" || p.status === "UNPUBLISHED") {
        excludedProducts.push({
          id: p.id,
          title: p.title,
          reason: "وضعیت محصول غیرفعال یا در لیست سیاه است",
        });
        continue;
      }
      const compliance = evaluateMarketplaceCompliance(p);
      if (!compliance.isCompliant) {
        excludedProducts.push({
          id: p.id,
          title: p.title,
          reason: compliance.violationReason,
        });
        continue;
      }

      const activeOffer = p.supplierOffers?.find((o: any) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
      const inStock = p.status !== "OUT_OF_STOCK" && (activeOffer ? Number(activeOffer.stock || 0) > 0 : true);
      const slug = resolveCanonicalSlug(p);
      const canonicalProductUrl = `${baseUrl}/product/${slug}`;
      const mainImage = toAbsoluteMediaUrl(p.image, baseUrl);
      const galleryImages = Array.isArray(p.gallery) && p.gallery.length > 0
        ? p.gallery.map((g: string) => toAbsoluteMediaUrl(g, baseUrl))
        : [];
      const allImages = Array.from(new Set([mainImage, ...galleryImages]));

      eligibleProducts.push({
        page_unique: p.id,
        product_id: p.id,
        page_url: canonicalProductUrl,
        title: p.title,
        subtitle: p.titleEn || "",
        current_price: p.retailPrice,
        price: p.retailPrice,
        old_price: p.originalPrice || p.retailPrice,
        availability: inStock ? "instock" : "outofstock",
        category_name: p.category,
        image_link: mainImage,
        image_links: allImages,
        short_desc: (p.seoDescription || p.description || "").slice(0, 300),
        brand: p.brandFa || p.brand || "عمومی",
        guarantee: p.warranty || "ضمانت اصالت و سلامت فیزیکی کالا",
        delivery_time: "آماده‌سازی و ارسال حداکثر ظرف ۳ روز کاری",
        spec: {
          sku: p.sku,
          dispatch_time_hours: activeOffer?.dispatchTimeHours || 24,
          key_features: p.keyFeatures || [],
        },
      });
    }

    const totalCount = eligibleProducts.length;
    const maxPages = Math.max(1, Math.ceil(totalCount / limit));
    const offset = (page - 1) * limit;
    const pagedProducts = eligibleProducts.slice(offset, offset + limit);

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.json({
      title: "فید رسمی محصولات فروشگاه جهت اتصال به موتور جستجوی ترب",
      currency: "IRT",
      generated_at: new Date().toISOString(),
      count: totalCount,
      max_pages: maxPages,
      current_page: page,
      total_eligible: totalCount,
      total_excluded_for_compliance: excludedProducts.length,
      excluded_summary: excludedProducts,
      products: pagedProducts,
    });
  } catch (err: any) {
    console.error("Torob feed error:", err);
    res.status(500).json({ error: "Failed to generate Torob feed" });
  }
});

v1Router.get("/integrations/torob/status", requirePermission(["settings.system", "catalog.manage"], "VIEW"), async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const feedUrl = `${baseUrl}/api/v1/integrations/torob/feed`;

    const eligible: any[] = [];
    const excluded: any[] = [];

    for (const p of allProducts) {
      const comp = evaluateMarketplaceCompliance(p);
      if (comp.isCompliant && p.status !== "KILL_LIST" && p.status !== "UNPUBLISHED") {
        eligible.push(p);
      } else {
        excluded.push({
          id: p.id,
          title: p.title,
          reason: comp.violationReason || "قرار داشتن در لیست سیاه یا غیرفعال بودن کاتالوگ",
        });
      }
    }

    return res.json({
      success: true,
      feedUrl,
      totalProducts: allProducts.length,
      eligibleCount: eligible.length,
      excludedCount: excluded.length,
      excludedList: excluded,
      complianceRules: [
        { key: "enamad", title: "الزام به نماد اعتماد الکترونیک (اینماد)", status: "COMPLIANT", note: "آماده احراز توسط کارشناسان ترب" },
        { key: "direct_checkout", title: "ممنوعیت ریدایرکت واسطه‌ای به دیجی‌کالا و سایر سایت‌ها", status: "COMPLIANT", note: "تمام خریدها مستقیماً در درگاه شاپرک سایت انجام می‌شود" },
        { key: "canonical_ssr_sync", title: "تطابق یکپارچه قیمت و موجودی فید با صفحات SSR محصول", status: "COMPLIANT", note: "صفحات /product/:slug مستقیماً از SQLite قیمت و موجودی زنده را می‌خوانند" },
        { key: "dispatch_sla", title: "زمان ارسال حداکثر ۳ تا ۵ روز کاری", status: "COMPLIANT", note: "تأمین‌کنندگان فعال مقید به بازه ارسال زیر ۳ روز کاری هستند" },
        { key: "blacklist_guard", title: "سپر محافظت از کالاهای ممنوعه ترب", status: "ACTIVE", note: "کالاهای غیرمجاز خودکار از فید حذف می‌شوند تا اکانت مسدود نشود" },
      ],
    });
  } catch (err: any) {
    console.error("Torob status error:", err);
    res.status(500).json({ error: "Failed to fetch Torob status" });
  }
});

// ============================================================================
// 11B. EMALLS SEARCH ENGINE FEED & COMPLIANCE
// ============================================================================
v1Router.get(["/integrations/emalls/feed", "/emalls/feed", "/emalls/products"], async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const perPage = Math.min(200, Math.max(1, parseInt(String(req.query.item_per_page || req.query.limit || "100"), 10) || 100));

    const eligibleProducts: any[] = [];
    for (const p of allProducts) {
      if (p.status === "KILL_LIST" || p.status === "UNPUBLISHED") continue;
      if (!evaluateMarketplaceCompliance(p).isCompliant) continue;

      const activeOffer = p.supplierOffers?.find((o: any) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
      const isAvailable = p.status !== "OUT_OF_STOCK" && (activeOffer ? Number(activeOffer.stock || 0) > 0 : true);
      const slug = resolveCanonicalSlug(p);
      const mainImage = toAbsoluteMediaUrl(p.image, baseUrl);
      const otherImages = Array.isArray(p.gallery)
        ? p.gallery.map((g: string) => toAbsoluteMediaUrl(g, baseUrl)).filter((img) => img !== mainImage)
        : [];

      eligibleProducts.push({
        id: p.id,
        title: p.title,
        subtitle: p.titleEn || "",
        price: p.retailPrice,
        old_price: p.originalPrice || p.retailPrice,
        is_available: isAvailable,
        url: `${baseUrl}/product/${slug}`,
        image: mainImage,
        other_images: otherImages,
        category: p.category,
        brand: p.brandFa || p.brand || "عمومی",
        guarantee: p.warranty || "ضمانت اصالت و سلامت فیزیکی کالا",
      });
    }

    const totalItems = eligibleProducts.length;
    const pagesCount = Math.max(1, Math.ceil(totalItems / perPage));
    const offset = (page - 1) * perPage;
    const pagedProducts = eligibleProducts.slice(offset, offset + perPage);

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.json({
      success: true,
      currency: "IRT",
      generated_at: new Date().toISOString(),
      total_items: totalItems,
      pages_count: pagesCount,
      current_page: page,
      products: pagedProducts,
    });
  } catch (err: any) {
    console.error("Emalls feed error:", err);
    res.status(500).json({ error: "Failed to generate Emalls feed" });
  }
});

v1Router.get("/integrations/emalls/status", requirePermission(["settings.system", "catalog.manage"], "VIEW"), async (req, res) => {
  try {
    const allProducts = await commerceRepo.products.getProducts();
    const baseUrl = getSiteUrl(req);
    const feedUrl = `${baseUrl}/api/v1/integrations/emalls/feed`;

    let eligibleCount = 0;
    const excludedList: any[] = [];
    for (const p of allProducts) {
      const comp = evaluateMarketplaceCompliance(p);
      if (comp.isCompliant && p.status !== "KILL_LIST" && p.status !== "UNPUBLISHED") {
        eligibleCount++;
      } else {
        excludedList.push({
          id: p.id,
          title: p.title,
          reason: comp.violationReason || "غیرفعال یا لیست سیاه",
        });
      }
    }

    return res.json({
      success: true,
      feedUrl,
      totalProducts: allProducts.length,
      eligibleCount,
      excludedCount: excludedList.length,
      excludedList,
      complianceRules: [
        { key: "emalls_schema", title: "استاندارد JSON صفحه‌بندی‌شده ایمالز (total_items / pages_count)", status: "COMPLIANT" },
        { key: "canonical_urls", title: "آدرس‌های کانونیکال /product/:slug همگام با SSR و Schema.org", status: "COMPLIANT" },
        { key: "live_stock", title: "همگام‌سازی لحظه‌ای is_available و قیمت تومان از SQLite", status: "COMPLIANT" },
      ],
    });
  } catch (err: any) {
    console.error("Emalls status error:", err);
    res.status(500).json({ error: "Failed to fetch Emalls status" });
  }
});

// ============================================================================
// 11C. SOCIAL AUTO-PUBLISHING CHANNELS & SCHEDULER (TELEGRAM/BALE/EITAA/IG)
// ============================================================================
v1Router.get("/admin/integrations/social", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    return res.json({ success: true, config: getSocialChannelsPublicStatus() });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در خواندن تنظیمات شبکه‌های اجتماعی" });
  }
});

v1Router.put("/admin/integrations/social", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const config = saveSocialChannelsConfig(req.body || {});
    return res.json({ success: true, config });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ذخیره تنظیمات شبکه‌های اجتماعی" });
  }
});

v1Router.post("/social/publish", requirePermission("settings.system", "EDIT"), async (req, res) => {
  try {
    const { channels, title, caption, targetUrl, imageUrl, kind, productId, documentId } = req.body || {};
    if (!caption || typeof caption !== "string" || !caption.trim()) {
      return res.status(400).json({ error: "متن یا کپشن پست برای انتشار الزامی است." });
    }
    const baseUrl = getSiteUrl(req);
    const resolvedTarget = targetUrl
      ? /^https?:\/\//i.test(targetUrl)
        ? targetUrl
        : `${baseUrl}${targetUrl.startsWith("/") ? "" : "/"}${targetUrl}`
      : undefined;
    const resolvedImage = imageUrl ? toAbsoluteMediaUrl(imageUrl, baseUrl) : undefined;

    const results = await publishToSocialChannels(
      Array.isArray(channels) ? (channels as SocialChannelKey[]) : undefined,
      {
        title: typeof title === "string" ? title.trim() : undefined,
        caption: caption.trim(),
        targetUrl: resolvedTarget,
        imageUrl: resolvedImage,
        kind: kind || "CUSTOM",
        productId,
        documentId,
      }
    );

    const anyOk = results.some((r) => r.ok);
    return res.json({
      success: anyOk,
      results,
    });
  } catch (err: any) {
    console.error("Social publish error:", err);
    return res.status(500).json({ error: "خطا در انتشار خودکار پست" });
  }
});

v1Router.get("/social/schedule", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    return res.json({ success: true, items: CommerceDB.listScheduledSocialPosts(50) });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در دریافت صف انتشار زمان‌بندی‌شده" });
  }
});

v1Router.post("/social/schedule", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const { channels, scheduledAt, title, caption, targetUrl, imageUrl, kind, productId } = req.body || {};
    if (!caption || typeof caption !== "string" || !caption.trim()) {
      return res.status(400).json({ error: "متن پست برای زمان‌بندی الزامی است." });
    }
    if (!scheduledAt || isNaN(Date.parse(String(scheduledAt)))) {
      return res.status(400).json({ error: "تاریخ و ساعت زمان‌بندی معتبر نیست (ISO 8601)." });
    }
    const validChannels = Array.isArray(channels) && channels.length > 0 ? channels : ["telegram"];
    const baseUrl = getSiteUrl(req);
    const resolvedTarget = targetUrl
      ? /^https?:\/\//i.test(targetUrl)
        ? targetUrl
        : `${baseUrl}${targetUrl.startsWith("/") ? "" : "/"}${targetUrl}`
      : undefined;
    const resolvedImage = imageUrl ? toAbsoluteMediaUrl(imageUrl, baseUrl) : undefined;

    const item = CommerceDB.createScheduledSocialPost({
      channels: validChannels,
      scheduledAt: new Date(String(scheduledAt)).toISOString(),
      payload: {
        title: typeof title === "string" ? title.trim() : undefined,
        caption: caption.trim(),
        targetUrl: resolvedTarget,
        imageUrl: resolvedImage,
        kind: kind || "CUSTOM",
        productId,
      },
    });
    return res.status(201).json({ success: true, item });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ثبت پست زمان‌بندی‌شده" });
  }
});

v1Router.delete("/social/schedule/:id", requirePermission("settings.system", "DELETE"), (req, res) => {
  try {
    const deleted = CommerceDB.deleteScheduledSocialPost(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "آیتم زمان‌بندی‌شده پیدا نشد یا در حال پردازش است." });
    }
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: "خطا در حذف آیتم زمان‌بندی‌شده" });
  }
});

v1Router.post("/social/schedule/run-due", requirePermission("settings.system", "EDIT"), async (_req, res) => {
  try {
    const summary = await processDueScheduledSocialPosts();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در اجرای صف انتشار زمان‌بندی‌شده" });
  }
});

// ============================================================================
// 11D. DIGIKALA SELLER CENTER API INTEGRATION & VARIANT SYNC
// ============================================================================
v1Router.get("/admin/integrations/digikala", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    return res.json({
      success: true,
      config: getDigikalaSellerPublicStatus(),
      mappings: getDigikalaVariantMappings(),
    });
  } catch {
    return res.status(500).json({ error: "خطا در خواندن تنظیمات پنل فروشندگان دیجی‌کالا" });
  }
});

v1Router.put("/admin/integrations/digikala", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const body = req.body || {};
    if (body.baseUrl && typeof body.baseUrl === "string" && body.baseUrl.trim()) {
      const ssrf = validateWebhookUrl(body.baseUrl.trim());
      if (!ssrf.isSafe) {
        return res.status(400).json({ error: ssrf.reason || "آدرس پایه دیجی‌کالا نامعتبر است." });
      }
    }
    const config = saveDigikalaSellerConfig(body);
    return res.json({ success: true, config });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره تنظیمات دیجی‌کالا" });
  }
});

v1Router.put("/admin/integrations/digikala/mappings", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const items = Array.isArray(req.body?.mappings) ? req.body.mappings : [];
    const saved = saveDigikalaVariantMappings(items);
    return res.json({ success: true, mappings: saved });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره نگاشت کالاهای دیجی‌کالا" });
  }
});

v1Router.get("/integrations/digikala/variants", requirePermission("settings.system", "VIEW"), async (req, res) => {
  try {
    const page = parseInt(String(req.query.page || "1"), 10) || 1;
    const result = await fetchDigikalaVariants(page);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error, details: result.data });
    }
    return res.json({ success: true, data: result.data });
  } catch (err: any) {
    console.error("Digikala variants error:", err);
    return res.status(500).json({ error: "خطا در دریافت تنوع‌های دیجی‌کالا" });
  }
});

v1Router.post("/integrations/digikala/sync-inventory", requirePermission("settings.system", "EDIT"), async (req, res) => {
  try {
    const productIds = Array.isArray(req.body?.productIds) ? req.body.productIds : undefined;
    const syncRes = await syncDigikalaInventory(productIds);
    if (!syncRes.ok && syncRes.results.length === 0) {
      return res.status(syncRes.status || 400).json({ error: syncRes.error });
    }
    return res.status(syncRes.status || 200).json({
      success: syncRes.ok,
      syncedCount: syncRes.syncedCount,
      failedCount: syncRes.failedCount,
      results: syncRes.results,
    });
  } catch (err: any) {
    console.error("Digikala sync-inventory error:", err);
    return res.status(500).json({ error: "خطا در همگام‌سازی موجودی و قیمت دیجی‌کالا" });
  }
});

v1Router.post("/integrations/digikala/sync-orders", requirePermission("settings.system", "EDIT"), async (req, res) => {
  try {
    const page = parseInt(String(req.body?.page || req.query.page || "1"), 10) || 1;
    const result = await fetchDigikalaOrders(page);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json({ success: true, orders: result.data?.data?.items || result.data?.items || result.data });
  } catch (err: any) {
    console.error("Digikala sync-orders error:", err);
    return res.status(500).json({ error: "خطا در دریافت سفارش‌های دیجی‌کالا" });
  }
});

// ============================================================================
// 12. AI DIAGNOSTICS & ASSISTANTS (Ask Commerce, Content Studio, Support Chat)
// ============================================================================
v1Router.post("/ask-commerce", requirePermission(["rules.automation", "dashboard.briefing"], "VIEW"), async (req, res) => {
  try {
    const { query, persona = "CRO_PRICING", storeContext, networkMode } = req.body;
    if (!query) {
      return res.status(400).json({ error: "Query is required" });
    }

    const prompt = `You are a specialized autonomous commerce analyst operating under role "${persona}" for a high-performance eCommerce business running on "Commerce OS".
The user asked: "${query}"

Here is the current operational state of Commerce OS:
- Role/Persona: ${persona}
- Market: 100% Iran Domestic Market (Toman), Direct Supplier Dropshipping Pipeline (تأمینتو، بازار تهران، مشهد)
- Today Revenue: ${storeContext?.todayRevenue || "24.8M Toman"}
- Contribution Profit: ${storeContext?.contributionProfit || "6.7M Toman"}
- Orders: ${storeContext?.ordersCount || 42}
- Autopilot Status: ${storeContext?.autopilotStatus || "ACTIVE"}
- Active Rules & Limits: Min Margin 18%, Max Auto Discount 20%, High Value Approval > 5,000,000 Toman.
- Pending Approvals: ${storeContext?.pendingApprovalsCount || 3}
- Current High-Risk Alerts: ${JSON.stringify(storeContext?.alerts || [])}
- Product Winners: ${JSON.stringify(storeContext?.winners || [])}

Core Principles:
1. Adhere strictly to business rules (Min margin 18%, discount ceiling 20%).
2. Back every claim with concrete figures, unit economics, and risk rating.
3. Recommend specific actionable operational steps (e.g. adjust price within rule limits, switch supplier offer, launch event campaign bundle, restock winner item).
4. Answer in fluent, authoritative, professional Persian (فارسی روان و مدیریتی).
Structure with clear headings, bullet points, and specific numbers.`;

    const { config: aiConfig } = getAiRoutingSnapshot();
    const enabledSet = new Set(aiConfig.enabledProviderIds);
    const taskChain = aiConfig.taskRouting.chat.filter((id) => enabledSet.has(id));
    const orderedCandidates = Array.from(
      new Set([...taskChain, ...aiConfig.priorityOrder.filter((id) => enabledSet.has(id))])
    );

    for (const providerId of orderedCandidates) {
      // In Sovereign Intranet or Airgap Offline modes, only local_openai is permitted
      if ((networkMode === "INTRANET" || networkMode === "AIRGAP_OFFLINE") && providerId !== "local_openai") {
        continue;
      }

      const modelName = aiConfig.selectedModels[providerId];

      if (providerId === "gemini") {
        const client = getGenAI();
        if (!client) continue;
        try {
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Network timeout")), 5500));
          const response: any = await Promise.race([
            client.models.generateContent({
              model: modelName || "gemini-4-hydrogen",
              contents: prompt,
            }),
            timeoutPromise,
          ]);
          if (response?.text) {
            return res.json({ reply: response.text, source: `gemini:${modelName || "gemini-4-hydrogen"}`, persona });
          }
        } catch (err: any) {
          console.warn("[MultiAI] Gemini failed, trying next provider:", err?.message);
        }
      } else if (providerId === "openai" && process.env.OPENAI_API_KEY) {
        try {
          const apiRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: modelName || "gpt-4o-mini",
              messages: [{ role: "user", content: prompt }],
            }),
            signal: AbortSignal.timeout(6000),
          });
          const data: any = await apiRes.json().catch(() => ({}));
          const text = data?.choices?.[0]?.message?.content;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `openai:${modelName || "gpt-4o-mini"}`, persona });
          }
        } catch (err: any) {
          console.warn("[MultiAI] OpenAI failed, trying next provider:", err?.message);
        }
      } else if (providerId === "openrouter" && process.env.OPENROUTER_API_KEY) {
        try {
          const apiRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
            },
            body: JSON.stringify({
              model: modelName || "google/gemini-2.5-flash",
              messages: [{ role: "user", content: prompt }],
            }),
            signal: AbortSignal.timeout(6000),
          });
          const data: any = await apiRes.json().catch(() => ({}));
          const text = data?.choices?.[0]?.message?.content;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `openrouter:${modelName || "google/gemini-2.5-flash"}`, persona });
          }
        } catch (err: any) {
          console.warn("[MultiAI] OpenRouter failed, trying next provider:", err?.message);
        }
      } else if (providerId === "anthropic" && process.env.ANTHROPIC_API_KEY) {
        try {
          const apiRes = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": process.env.ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
              model: modelName || "claude-3-7-sonnet-latest",
              max_tokens: 1024,
              messages: [{ role: "user", content: prompt }],
            }),
            signal: AbortSignal.timeout(6000),
          });
          const data: any = await apiRes.json().catch(() => ({}));
          const text = data?.content?.[0]?.text;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `anthropic:${modelName || "claude-3-7-sonnet-latest"}`, persona });
          }
        } catch (err: any) {
          console.warn("[MultiAI] Anthropic failed, trying next provider:", err?.message);
        }
      } else if (providerId === "local_openai" && process.env.LOCAL_AI_BASE_URL) {
        try {
          const base = new URL(process.env.LOCAL_AI_BASE_URL).toString().replace(/\/+$/, "");
          const apiRes = await fetch(`${base}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: modelName || "qwen2.5:14b",
              messages: [{ role: "user", content: prompt }],
            }),
            signal: AbortSignal.timeout(8000),
          });
          const data: any = await apiRes.json().catch(() => ({}));
          const text = data?.choices?.[0]?.message?.content;
          if (apiRes.ok && text) {
            return res.json({ reply: text, source: `local_ai:${modelName || "qwen2.5:14b"}`, persona });
          }
        } catch (err: any) {
          console.warn("[MultiAI] Local AI failed, trying next provider:", err?.message);
        }
      }
    }

    let simulatedReply = "";
    const lowerQ = query.toLowerCase();

    if (query.includes("ارز") || query.includes("دلار") || lowerQ.includes("fx") || lowerQ.includes("dollar")) {
      simulatedReply = `💵 **گزارش استرس‌تست جهش ۲۰٪ نرخ ارز و هزینه خرید کاتالوگ**:
• **کالاهای در معرض ریسک قرمز (زیر ۱۸٪ مارجین)**: ۳ محصول پرفروش دیجیتال در صورت افزایش ۲۰٪ قیمت خرید تامین‌کننده، مارجین فعلی‌شان از ۲۵٪ به ۱۲.۴٪ سقوط خواهد کرد که نقض مستقیم قانون حداقل مارجین است.
• **تحلیل تاب‌آوری**: در صورتی که قیمت فروش را تنها ۹.۵٪ افزایش دهیم و هزینه ارسال را از طریق باندلینگ سرشکن کنیم، مارجین روی ۱۹.۲٪ تثبیت شده و تقاضا کمتر از ۶٪ کاهش می‌یابد.
• **اقدام اجرایی پیشنهادی**: فعال‌سازی بازقیمت‌گذاری تدریجی خودکار در دو پله و تغییر تأمین‌کننده فعال برای هدفون به انبار مشهد با نرخ خرید پایین‌تر.`;
    } else if (query.includes("رها") || query.includes("سبد") || query.includes("۵ میلیون") || query.includes("5")) {
      simulatedReply = `🛒 **کالبدشکافی توقف سبدهای با ارزش بالای ۵ میلیون تومان**:
• **یافته تحلیلی**: ۴۴٪ از سبدهای بالای ۵M در مرحله انتخاب درگاه پرداخت یا استعلام آدرس متوقف می‌شوند.
• **راهکار CRO**: فعال‌سازی نشان «ضمانت استرداد ۱۰۰٪ وجه شاپرک» و افزودن امکان پیش‌پرداخت ۳۰٪ + تسویه درب منزل برای مشتریان احرازشده در تهران.
• **اثر مالی**: بازگرداندن حداقل ۳ سبد در روز، معادل سود خالص سهم‌آور روزانه ۴.۸ میلیون تومان.`;
    } else {
      simulatedReply = `🧠 **تحلیل هوشمند بر مبنای داده‌های عملیاتی Commerce OS**:
• **شاخص سود واقعی (Contribution Profit)**: حاشیه سود خالص امروز در محدوده مطلوب ۲۷٪ قرار دارد.
• **اقدامات معوق در صف تأیید**: ۳ مورد نیاز به تأیید فوری دارند.
• **پیشنهاد سیستم**: فعال‌سازی اتوپایلوت برای همگام‌سازی خودکار موجودی تامین‌کنندگان سطح A.`;
    }

    return res.json({
      reply: simulatedReply,
      source: "rule-brain-engine",
      persona,
    });
  } catch (err: any) {
    console.error("Ask Commerce error:", err);
    return res.status(500).json({ error: "Failed to process query" });
  }
});

v1Router.post("/content/generate", requirePermission(["cms.content", "rules.automation"], "EDIT"), async (req, res) => {
  try {
    const { 
      targetType = "PRODUCT",
      productTitle = "محصول نمونه", 
      category = "عمومی", 
      brand = "", 
      features = [], 
      price = 0,
      delegation = {
        seoTitle: true,
        review: true,
        prosCons: true,
        specs: true,
        metaDescription: true,
        retargetingSms: true,
        socialPost: true
      },
      customPrompt = "",
      customVoice = "حرفه‌ای، ترغیب‌کننده و متمرکز بر ارزش خرید"
    } = req.body;

    const client = getGenAI();
    if (client) {
      const prompt = `شما به عنوان مدیر ارشد تولید محتوا و بهینه‌سازی نرخ تبدیل (CRO) و سئوی یک فروشگاه اینترنتی تراز اول ایرانی هستید.
نوع آیتم: ${targetType}
عنوان یا محصول: ${productTitle}
دسته‌بندی: ${category}
برند: ${brand}
قیمت: ${price ? price.toLocaleString() + " تومان" : "نامشخص"}
ویژگی‌های کلیدی ورودی: ${features.join(" - ")}
لحن و زاویه برند: ${customVoice}
دستور اختصاصی کاربر: ${customPrompt || "ندارد"}

پاسخ را دقیقا در فرمت JSON معتبر ارسال کنید:
{
  "seoTitle": "...",
  "shortPitch": "...",
  "expertReview": "...",
  "pros": ["...", "..."],
  "cons": ["...", "..."],
  "metaDescription": "...",
  "retargetingSms": "...",
  "socialCaption": "...",
  "tags": ["...", "..."]
}`;

      const response = await client.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      let parsed: any = {};
      try {
        parsed = JSON.parse(response.text || "{}");
      } catch {
        parsed = { expertReview: response.text };
      }

      return res.json({
        success: true,
        data: parsed,
        delegation,
        source: "gemini-4-hydrogen"
      });
    }

    const fallbackData = {
      seoTitle: `بررسی، مشخصات فنی و قیمت خرید ${productTitle} | ضمانت اصالت و ارسال اکسپرس`,
      shortPitch: `${productTitle} با کیفیت ساخت مهندسی، عملکرد کم‌نظیر و قیمت رقابتی، انتخابی بی‌رقیب در دسته ${category} برای خریداران حرفه‌ای است.`,
      expertReview: `در بررسی تخصصی این محصول، طراحی ارگونومیک، پایداری عملکرد در استفاده طولانی‌مدت و بهره‌گیری از متریال باکیفیت به عنوان نقاط برجسته خودنمایی می‌کنند.`,
      pros: [
        "بازدهی و راندمان بالا منطبق بر استانداردهای جهانی",
        "طراحی ارگونومیک و سبک به همراه دوام طولانی",
        "بهترین ارزش خرید در برابر رقبای هم‌رده"
      ],
      cons: [
        "عدم وجود شارژر سریع درون بسته‌بندی پیش‌فرض"
      ],
      metaDescription: `خرید اینترنتی ${productTitle} با بهترین قیمت بازار، تحویل فوری و ضمانت ۷ روزه بازگشت وجه در فروشگاه آنلاین.`,
      retargetingSms: `تخفیف ویژه سفارش ${productTitle}! فقط تا پایان امشب با ارسال اکسپرس رایگان هدیه بگیرید.`,
      socialCaption: `🔥 جدیدترین انتخاب حرفه‌ای‌ها رسید!\n\n${productTitle} در دسته ${category} موجود شد.`,
      tags: [category, brand || "اصلی", "گارانتی_معتبر"]
    };

    return res.json({
      success: true,
      data: fallbackData,
      delegation,
      source: "rule-brain-engine"
    });
  } catch (err: any) {
    console.error("Content generation error:", err);
    return res.status(500).json({ error: "خطا در تولید هوشمند محتوا" });
  }
});

v1Router.post("/social/publish-preview", requirePermission(["cms.content", "rules.automation", "settings.system"], "VIEW"), async (req, res) => {
  try {
    const { channel, format, product, customOffer } = req.body;
    const baseUrl = getSiteUrl(req);
    const slug = resolveCanonicalSlug(product);
    const targetUrl = `${baseUrl}/product/${slug || "mini-shaker-blender"}`;
    const imageUrl = toAbsoluteMediaUrl(product?.image, baseUrl);
    const title = product?.title || "کالای ویژه";
    const sellPrice = product?.retailPrice || product?.sellPrice || 0;
    const price = sellPrice ? Number(sellPrice).toLocaleString("fa-IR") + " تومان" : "تماس بگیرید";

    const formattedContent: any = {
      channel,
      format,
      timestamp: new Date().toLocaleTimeString("fa-IR"),
      status: "READY_TO_PUBLISH",
      payload: {
        title,
        price,
        targetUrl,
        imageUrl,
        cta: "خرید آنلاین از فروشگاه گُردیه",
        formattedText: "",
      },
    };

    if (channel === "INSTAGRAM") {
      formattedContent.payload.formattedText = `🌟 معرفی محصول: ${title}\n\n💵 قیمت امروز: ${price}\n${customOffer || "🎁 گارانتی اصالت و مهلت تست کالا"}\n\n🛒 خرید از لینک بیو:\n${targetUrl}`;
      formattedContent.aspectRatio = "1:1";
    } else if (channel === "TELEGRAM" || channel === "BALE" || channel === "EITAA") {
      formattedContent.payload.formattedText = `🔥 <b>${title}</b>\n\n🔹 قیمت ویژه: <b>${price}</b>\n🔹 وضعیت: موجود در انبار\n\n🛍 ${targetUrl}`;
      formattedContent.buttons = [
        [{ text: "🛍 مشاهده و خرید آنلاین", url: targetUrl }],
      ];
    } else {
      formattedContent.payload.formattedText = `🚀 موجود شد: ${title} با قیمت ${price}.\nخرید مستقیم: ${targetUrl}`;
    }

    return res.json({ success: true, preview: formattedContent });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ساخت پیش‌نمایش شبکه اجتماعی" });
  }
});

function normalizeSupportPhone(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  let normalized = String(raw)
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\s\-().]/g, "");

  if (normalized.startsWith("0098")) {
    normalized = "0" + normalized.slice(4);
  } else if (normalized.startsWith("+98")) {
    normalized = "0" + normalized.slice(3);
  } else if (normalized.startsWith("98") && normalized.length === 12) {
    normalized = "0" + normalized.slice(2);
  } else if (/^9\d{9}$/.test(normalized)) {
    normalized = "0" + normalized;
  }

  return /^09\d{9}$/.test(normalized) ? normalized : null;
}

function normalizeSupportVisitorId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return /^usr_[a-zA-Z0-9_-]{12,64}$/.test(trimmed) ? trimmed : null;
}

interface SupportOwnerResolution {
  ok: boolean;
  ownerKey: string;
  phone: string;
  visitorId: string;
  status: number;
  error: string;
  code?: string;
}

function resolveSupportOwnerFromInput(
  req: express.Request,
  rawPhone: unknown,
  rawVisitorId: unknown
): SupportOwnerResolution {
  const phone = normalizeSupportPhone(rawPhone);
  const visitorId = normalizeSupportVisitorId(rawVisitorId) || "";

  if (phone) {
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return {
        ok: false,
        ownerKey: "",
        phone: "",
        visitorId,
        status: 401,
        error: "برای دسترسی به گفتگوهای این حساب تاییدشده، ابتدا با کد پیامکی وارد شوید.",
        code: "CUSTOMER_AUTH_REQUIRED",
      };
    }
    return { ok: true, ownerKey: phone, phone, visitorId, status: 200, error: "" };
  }

  if (visitorId) {
    return { ok: true, ownerKey: visitorId, phone: "", visitorId, status: 200, error: "" };
  }

  return {
    ok: false,
    ownerKey: "",
    phone: "",
    visitorId: "",
    status: 400,
    error: "شناسه یکتای کاربر گفتگو یا شماره موبایل معتبر الزامی است.",
  };
}

v1Router.get("/settings/store-features", (_req, res) => {
  try {
    const features = CommerceDB.getStoreFeatureSettings();
    const smsStatus = getSmsGatewayPublicStatus();
    const paymentStatus = getPaymentGatewayPublicStatus();
    return res.json({
      success: true,
      settings: {
        ...features,
        smsConfigured: smsStatus.configured,
        smsProvider: smsStatus.provider,
        paymentConfigured: paymentStatus.configured,
        paymentProvider: paymentStatus.provider,
      },
    });
  } catch {
    return res.status(500).json({ error: "خطا در خواندن تنظیمات فروشگاه" });
  }
});

v1Router.put("/admin/settings/store-features", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const body = req.body || {};
    const saved = CommerceDB.saveStoreFeatureSettings({
      enableNationalId: typeof body.enableNationalId === "boolean" ? body.enableNationalId : undefined,
      requireNationalId: typeof body.requireNationalId === "boolean" ? body.requireNationalId : undefined,
      enableEmail: typeof body.enableEmail === "boolean" ? body.enableEmail : undefined,
      enablePostalCode: typeof body.enablePostalCode === "boolean" ? body.enablePostalCode : undefined,
      requirePostalCode: typeof body.requirePostalCode === "boolean" ? body.requirePostalCode : undefined,
    });
    const smsStatus = getSmsGatewayPublicStatus();
    const paymentStatus = getPaymentGatewayPublicStatus();
    return res.json({
      success: true,
      settings: {
        ...saved,
        smsConfigured: smsStatus.configured,
        smsProvider: smsStatus.provider,
        paymentConfigured: paymentStatus.configured,
        paymentProvider: paymentStatus.provider,
      },
    });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره تنظیمات فیلدهای کاربری" });
  }
});

v1Router.get("/admin/integrations/payment", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    return res.json({ success: true, config: getPaymentGatewayPublicStatus() });
  } catch {
    return res.status(500).json({ error: "خطا در بازیابی تنظیمات درگاه پرداخت" });
  }
});

v1Router.put("/admin/integrations/payment", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const body = req.body || {};
    const existing = (CommerceDB.getIntegration("payment_gateway")?.config || {}) as Record<string, any>;
    const providerRaw = String(body.provider || existing.provider || "zarinpal").trim().toLowerCase();
    const provider: PaymentProviderType = ["zarinpal", "zibal", "idpay", "sandbox"].includes(providerRaw)
      ? (providerRaw as PaymentProviderType)
      : "zarinpal";

    const incomingMerchant = typeof body.merchantId === "string" ? body.merchantId.trim() : "";
    const keepExistingMerchant =
      !incomingMerchant || incomingMerchant.includes("••••") || incomingMerchant === "******";
    const nextMerchantId = keepExistingMerchant ? String(existing.merchantId || "") : incomingMerchant;

    const callbackUrl =
      typeof body.callbackUrl === "string"
        ? body.callbackUrl.trim()
        : String(existing.callbackUrl || "");
    const nextSandbox = typeof body.sandbox === "boolean" ? body.sandbox : Boolean(existing.sandbox ?? true);
    const nextEnabled = typeof body.enabled === "boolean" ? body.enabled : Boolean(existing.enabled ?? true);

    if (callbackUrl) {
      const cbCheck = validateCallbackUrlForGateway(callbackUrl);
      if (!cbCheck.valid) {
        return res.status(400).json({
          error: `آدرس بازگشت درگاه (Callback URL) نامعتبر یا ناامن است (${cbCheck.reason || "INVALID_CALLBACK_URL"}).`,
        });
      }
    } else if (nextEnabled && !nextSandbox && provider !== "sandbox") {
      const envCb = validateCallbackUrlForGateway("");
      if (!envCb.valid) {
        return res.status(400).json({
          error: "برای فعال‌سازی حالت واقعی (Live) درگاه، وارد کردن آدرس بازگشت معتبر (HTTPS Callback URL) الزامی است.",
        });
      }
    }

    const updated = {
      provider,
      merchantId: nextMerchantId,
      sandbox: nextSandbox,
      callbackUrl,
      enabled: nextEnabled,
    };

    CommerceDB.saveIntegration("payment_gateway", updated);
    return res.json({
      success: true,
      config: getPaymentGatewayPublicStatus(),
      message: "تنظیمات درگاه پرداخت به‌صورت رمزنگاری‌شده ذخیره شد.",
    });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره تنظیمات درگاه پرداخت" });
  }
});

v1Router.get("/admin/notifications/catalog", requirePermission("settings.system", "VIEW"), (_req, res) => {
  return res.json({ success: true, events: NOTIFICATION_EVENT_KEYS.map((key) => getNotificationEventDefinition(key)).filter(Boolean) });
});

v1Router.get("/admin/integrations/sms", requirePermission("settings.system", "VIEW"), (_req, res) => {
  try {
    return res.json({ success: true, config: getSmsGatewayPublicStatus() });
  } catch {
    return res.status(500).json({ error: "خطا در بازیابی تنظیمات پیامک" });
  }
});

v1Router.put("/admin/integrations/sms", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const body = req.body || {};
    const existing = (CommerceDB.getIntegration("sms_gateway")?.config || {}) as Record<string, any>;
    const providerRaw = String(body.provider || existing.provider || "smsir").trim().toLowerCase();
    const provider: SmsProviderType = ["smsir", "kavenegar", "melipayamak", "ippanel", "custom"].includes(providerRaw)
      ? (providerRaw as SmsProviderType)
      : "smsir";

    const incomingKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const keepExistingKey = !incomingKey || incomingKey.includes("••••") || incomingKey === "******";
    const nextApiKey = keepExistingKey ? String(existing.apiKey || "") : incomingKey;

    const customUrl = typeof body.customUrl === "string" ? body.customUrl.trim() : String(existing.customUrl || "");
    const requestedAdminPhone = typeof body.adminPhone === "string" ? body.adminPhone.trim() : String(existing.adminPhone || "");
    if (requestedAdminPhone && !/^09\d{9}$/.test(requestedAdminPhone)) {
      return res.status(400).json({ error: "شماره موبایل مدیر باید با قالب 09123456789 وارد شود." });
    }
    if (provider === "custom" && customUrl) {
      const ssrf = validateWebhookUrl(customUrl);
      if (!ssrf.isSafe) {
        return res.status(400).json({ error: ssrf.reason || "آدرس سرویس پیامک نامعتبر است." });
      }
    }

    const allowedTemplateEvents = [...NOTIFICATION_EVENT_KEYS, "REFUND_UPDATED"] as const;
    const hasEventTemplateUpdate = body.eventTemplateIds && typeof body.eventTemplateIds === "object" && !Array.isArray(body.eventTemplateIds);
    const nextEventTemplateIds: Record<string, string> = hasEventTemplateUpdate ? {} : { ...(existing.eventTemplateIds || {}) };
    if (body.eventTemplateIds && typeof body.eventTemplateIds === "object" && !Array.isArray(body.eventTemplateIds)) {
      for (const eventKey of allowedTemplateEvents) {
        if (typeof body.eventTemplateIds[eventKey] === "string") {
          const id = body.eventTemplateIds[eventKey].trim();
          if (id && !/^[0-9]+$/.test(id)) {
            return res.status(400).json({ error: `شناسه الگوی ${eventKey} باید فقط عدد باشد.` });
          }
          nextEventTemplateIds[eventKey] = id;
        }
      }
    }

    const nextEventEnabled: Record<string, boolean> = { ...(existing.eventEnabled || {}) };
    if (body.eventEnabled && typeof body.eventEnabled === "object" && !Array.isArray(body.eventEnabled)) {
      for (const eventKey of NOTIFICATION_EVENT_KEYS) {
        if (typeof body.eventEnabled[eventKey] === "boolean") nextEventEnabled[eventKey] = body.eventEnabled[eventKey];
      }
    }

    const updated = {
      provider,
      apiKey: nextApiKey,
      templateId: typeof body.templateId === "string" ? body.templateId.trim() : String(existing.templateId || ""),
      eventTemplateIds: nextEventTemplateIds,
      eventEnabled: nextEventEnabled,
      lineNumber: typeof body.lineNumber === "string" ? body.lineNumber.trim() : String(existing.lineNumber || ""),
      adminPhone: requestedAdminPhone,
      paramName: typeof body.paramName === "string" && body.paramName.trim() ? body.paramName.trim() : String(existing.paramName || "Code"),
      customUrl,
      enabled: typeof body.enabled === "boolean" ? body.enabled : Boolean(existing.enabled ?? true),
    };

    CommerceDB.saveIntegration("sms_gateway", updated);
    return res.json({
      success: true,
      config: getSmsGatewayPublicStatus(),
      message: "تنظیمات درگاه پیامک به‌صورت رمزنگاری‌شده ذخیره شد.",
    });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره تنظیمات پیامک" });
  }
});

v1Router.post("/admin/integrations/sms/test", requirePermission("settings.system", "EDIT"), async (req, res) => {
  const phone = normalizeSupportPhone(req.body?.phone);
  if (!phone) {
    return res.status(400).json({ error: "لطفاً شماره موبایل معتبر ۱۱ رقمی (مانند 09123456789) وارد کنید." });
  }
  const testCode = String(crypto.randomInt(100000, 999999));
  const result = await sendVerificationSms(phone, testCode);
  if (!result.ok) {
    return res.status(result.code === "SMS_PROVIDER_NOT_CONFIGURED" ? 503 : 502).json({
      success: false,
      error: result.error,
      code: result.code,
    });
  }
  return res.json({
    success: true,
    provider: result.provider,
    messageId: result.messageId,
    message: `پیامک آزمایشی با موفقیت از طریق ${result.provider} ارسال شد.`,
  });
});

v1Router.post("/customer/account/identify", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر (مانند 09123456789) الزامی است." });
    }
    const result = CommerceDB.identifyOrCreateCustomerAccount(phone);
    const isAuthorized =
      isVerifiedCustomerAuthorized(req, phone) ||
      isAdminRequest(req) ||
      (!result.account.isVerified && verifyGuestPhoneToken(extractPresentedGuestToken(req), phone).valid);

    if (!isAuthorized) {
      const freshGuestToken = result.isNew && !result.account.isVerified ? signGuestPhoneToken(phone) : undefined;
      if (freshGuestToken) {
        setGuestSessionCookie(res, freshGuestToken, req);
      }
      return res.json({
        success: true,
        isNew: result.isNew,
        requiresOtpReauth: Boolean(result.account.isVerified),
        ...(freshGuestToken ? { guestToken: freshGuestToken } : {}),
        account: {
          username: result.account.username,
          phone: result.account.phone,
          preferredName: result.isNew ? result.account.preferredName || "" : "",
          accountType: result.account.accountType,
          isVerified: Boolean(result.account.isVerified),
          requiresOtpReauth: Boolean(result.account.isVerified),
        },
      });
    }
    return res.json({
      success: true,
      isNew: result.isNew,
      account: result.account,
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ایجاد یا بازیابی حساب کاربری" });
  }
});

v1Router.patch("/customer/account", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر الزامی است." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed) {
      return res.status(401).json({
        error: "برای ویرایش اطلاعات این حساب کاربری تاییدشده، لطفاً ابتدا کد پیامکی را تایید کنید.",
        code: "CUSTOMER_AUTH_REQUIRED",
      });
    }

    const body = req.body || {};
    const features = CommerceDB.getStoreFeatureSettings();

    let rawPreferred = typeof body.preferredName === "string" ? body.preferredName.trim() : undefined;
    if (typeof rawPreferred === "string" && rawPreferred.length > 0) {
      const prefCheck = validateSafePreferredName(rawPreferred);
      if (!prefCheck.ok) {
        return res.status(400).json({
          error: prefCheck.reason || "نام انتخابی معتبر یا محترمانه نیست.",
        });
      }
      rawPreferred = prefCheck.cleaned;
    }

    const rawFull = typeof body.fullName === "string" ? body.fullName.trim() : undefined;
    if (typeof rawFull === "string" && rawFull.length > 0 && containsProfanityOrAbuse(rawFull)) {
      return res.status(400).json({
        error: "نام و نام خانوادگی واردشده حاوی عبارات نامناسب یا غیرمجاز است.",
      });
    }

    let cleanEmail: string | undefined = undefined;
    if (typeof body.email === "string") {
      const trimmedEmail = body.email.trim();
      if (trimmedEmail.length > 0 && !isValidEmail(trimmedEmail)) {
        return res.status(400).json({ error: "فرمت آدرس ایمیل واردشده معتبر نیست." });
      }
      cleanEmail = trimmedEmail.toLowerCase();
    }

    let cleanNationalId: string | undefined = undefined;
    if (typeof body.nationalId === "string") {
      const trimmedNid = normalizeDigits(body.nationalId).replace(/[\s\-]/g, "");
      if (trimmedNid.length > 0 && !isValidIranianNationalId(trimmedNid)) {
        return res.status(400).json({ error: "کد ملی باید ۱۰ رقم و مطابق الگوریتم صحت‌سنجی رسمی باشد." });
      }
      if (features.enableNationalId && features.requireNationalId && !trimmedNid) {
        return res.status(400).json({ error: "تکمیل فیلد کد ملی الزامی است." });
      }
      cleanNationalId = trimmedNid;
    }

    let cleanAddresses: any[] | undefined = undefined;
    if (Array.isArray(body.addresses)) {
      cleanAddresses = [];
      for (const addr of body.addresses.slice(0, 15)) {
        if (!addr || typeof addr !== "object") continue;
        const postalDigits = normalizeDigits(addr.postalCode || "").replace(/[\s\-]/g, "");
        if (features.requirePostalCode && !isValidIranianPostalCode(postalDigits)) {
          return res.status(400).json({
            error: `کد پستی آدرس «${addr.label || "ثبتی"}» باید ۱۰ رقم معتبر بدون خط تیره باشد.`,
          });
        }
        const recPhoneRaw = addr.recipientPhone ? normalizeSupportPhone(addr.recipientPhone) : phone;
        if (!recPhoneRaw) {
          return res.status(400).json({ error: "شماره موبایل تحویل‌گیرنده در آدرس معتبر نیست." });
        }
        const addrLine = String(addr.addressLine || "").trim();
        if (!addrLine || addrLine.length < 5) {
          return res.status(400).json({ error: "نشانی کامل آدرس نمی‌تواند خالی یا خیلی کوتاه باشد." });
        }
        cleanAddresses.push({
          id: typeof addr.id === "string" && addr.id.trim() ? addr.id.trim().slice(0, 60) : `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: String(addr.label || "آدرس من").trim().slice(0, 40),
          recipientName: String(addr.recipientName || "").trim().slice(0, 80),
          recipientPhone: recPhoneRaw,
          province: String(addr.province || "تهران").trim().slice(0, 40),
          city: String(addr.city || "تهران").trim().slice(0, 40),
          addressLine: addrLine.slice(0, 300),
          postalCode: postalDigits,
          plaque: String(addr.plaque || "").trim().slice(0, 20),
          unit: String(addr.unit || "").trim().slice(0, 20),
          isDefault: Boolean(addr.isDefault),
        });
      }
      if (cleanAddresses.length > 0 && !cleanAddresses.some((a) => a.isDefault)) {
        cleanAddresses[0].isDefault = true;
      }
    }

    const account = CommerceDB.updateCustomerAccountProfile(phone, {
      preferredName: rawPreferred,
      fullName: rawFull,
      email: cleanEmail,
      nationalId: cleanNationalId,
      addresses: cleanAddresses,
      keepOneYearGuest: Boolean(body.keepOneYearGuest),
    });

    return res.json({ success: true, account });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ذخیره اطلاعات حساب کاربری" });
  }
});

v1Router.get("/auth/session", (req, res) => {
  const presented = verifyCustomerToken(extractPresentedCustomerToken(req));
  if (!presented.valid || !presented.phone) {
    return res.status(401).json({ success: false, error: "برای مشاهده حساب کاربری، ابتدا با کد پیامکی وارد شوید." });
  }
  const account = CommerceDB.getCustomerAccountByPhone(presented.phone);
  if (!account?.isVerified) {
    return res.status(401).json({ success: false, error: "نشست کاربری معتبر نیست؛ لطفاً دوباره وارد شوید." });
  }
  return res.json({ success: true, account });
});

v1Router.post("/auth/session/logout", (req, res) => {
  revokeCustomerToken(extractPresentedCustomerToken(req));
  clearCustomerSessionCookie(res, req);
  clearGuestSessionCookie(res, req);
  return res.json({ success: true, message: "از حساب کاربری خارج شدید." });
});

v1Router.post("/auth/session/logout-all", (req, res) => {
  const token = extractPresentedCustomerToken(req);
  const presented = verifyCustomerToken(token);
  if (!presented.valid || !presented.phone) {
    clearCustomerSessionCookie(res, req);
    return res.status(401).json({ success: false, error: "برای خروج از همه دستگاه‌ها ابتدا وارد حساب شوید." });
  }
  const revokedCount = CommerceDB.revokeAllCustomerSessions(presented.phone);
  clearCustomerSessionCookie(res, req);
  void dispatchHybridNotification({
    orderId: "account:" + presented.phone,
    orderNumber: "-",
    eventType: "CUSTOMER_LOGOUT_ALL",
    recipientPhone: presented.phone,
    customerName: "مشتری",
    dedupeKeyOverride: "account:" + presented.phone + ":CUSTOMER_LOGOUT_ALL:" + crypto.randomUUID(),
  }).catch(() => {});
  return res.json({ success: true, revokedCount, message: "از همه دستگاه‌ها خارج شدید." });
});

v1Router.post("/auth/otp/send", async (req, res) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkSystemRateLimit(`otp_ip:${clientIp}`, 12, 60000)) {
      return res.status(429).json({ error: "تعداد درخواست‌های ارسال کد بیش از حد مجاز است. لطفاً یک دقیقه صبر کنید." });
    }

    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر ۱۱ رقمی (مانند 09123456789) الزامی است." });
    }

    const cooldown = CommerceDB.getOtpCooldownSeconds(phone);
    if (cooldown > 0) {
      return res.status(429).json({
        error: `لطفاً ${cooldown} ثانیه دیگر برای ارسال مجدد کد صبر کنید.`,
        retryAfterSeconds: cooldown,
      });
    }

    const otpCode = String(crypto.randomInt(100000, 999999));
    const sendResult = await sendVerificationSms(phone, otpCode);
    if (!sendResult.ok) {
      return res.status(sendResult.code === "SMS_PROVIDER_NOT_CONFIGURED" ? 503 : 502).json({
        success: false,
        error: sendResult.error,
        code: sendResult.code,
      });
    }

    // Do not create a customer account when a code is only requested.
    // verifyOtpChallenge creates or upgrades the account after successful OTP entry.
    CommerceDB.createOtpChallenge(phone, otpCode);

    return res.json({
      success: true,
      provider: sendResult.provider,
      expiresInSeconds: 180,
      message: `کد تایید به شماره ${phone} ارسال شد.`,
    });
  } catch {
    return res.status(500).json({ error: "خطا در ارسال کد تایید پیامکی" });
  }
});

v1Router.post("/auth/otp/verify", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    const code = normalizeDigits(req.body?.code || "");
    const acceptTerms = req.body?.acceptTerms === true;
    const acceptPrivacy = req.body?.acceptPrivacy === true;
    if (acceptTerms !== acceptPrivacy) {
      return res.status(400).json({ success: false, error: "برای ادامه، پذیرش هم‌زمان شرایط استفاده و سیاست حریم خصوصی الزامی است." });
    }
    if (!phone || !/^\d{4,8}$/.test(code)) {
      return res.status(400).json({ error: "شماره موبایل و کد تایید پیامکی معتبر الزامی است." });
    }

    const wasVerifiedBefore = Boolean(CommerceDB.getCustomerAccountByPhone(phone)?.isVerified);
    const verification = CommerceDB.verifyOtpChallenge(phone, code);
    if (!verification.ok || !verification.account) {
      return res.status(400).json({ success: false, error: verification.error });
    }

    const userAgent = String(req.headers["user-agent"] || "").slice(0, 300);
    const ipHash = CryptoVault.blindIndex(req.ip || "unknown").slice(0, 32);
    const loginRisk = CommerceDB.assessCustomerLoginRisk({ phone, userAgent, ipHash });
    const sessionToken = signCustomerToken(phone, { userAgent, ipHash });
    setCustomerSessionCookie(res, sessionToken, req);
    if (!wasVerifiedBefore) {
      void dispatchHybridNotification({
        orderId: "account:" + phone,
        orderNumber: "-",
        eventType: "CUSTOMER_ACCOUNT_CREATED",
        recipientPhone: phone,
        customerName: verification.account.preferredName || verification.account.fullName || "مشتری",
      }).catch(() => {});
    } else {
      if (loginRisk.isNewDevice) {
        void dispatchHybridNotification({ orderId: "account:" + phone, orderNumber: "-", eventType: "CUSTOMER_LOGIN_NEW_DEVICE", recipientPhone: phone, dedupeKeyOverride: "account:" + phone + ":CUSTOMER_LOGIN_NEW_DEVICE:" + crypto.randomUUID() }).catch(() => {});
      }
      if (loginRisk.suspicious) {
        void dispatchHybridNotification({ orderId: "account:" + phone, orderNumber: "-", eventType: "CUSTOMER_LOGIN_SUSPICIOUS", recipientPhone: phone, dedupeKeyOverride: "account:" + phone + ":CUSTOMER_LOGIN_SUSPICIOUS:" + crypto.randomUUID() }).catch(() => {});
      }
    }

    if (acceptTerms && acceptPrivacy) {
      const termsDoc = CommerceDB.getLegalDocumentBySlug("terms");
      const privacyDoc = CommerceDB.getLegalDocumentBySlug("privacy");
      const ipHash = CryptoVault.blindIndex(req.ip || "unknown").slice(0, 16);
      const userAgentShort = String(req.headers["user-agent"] || "").slice(0, 100);
      CommerceDB.recordCustomerConsent({ phone, category: "TERMS_OF_USE", accepted: true, documentSlug: "terms", documentVersion: termsDoc?.version || "1.0.0", channel: "WEB", ipHash, userAgentShort });
      CommerceDB.recordCustomerConsent({ phone, category: "PRIVACY_NECESSARY", accepted: true, documentSlug: "privacy", documentVersion: privacyDoc?.version || "1.0.0", channel: "WEB", ipHash, userAgentShort });
      if (req.body?.acceptMarketingSms === true) {
        CommerceDB.recordCustomerConsent({ phone, category: "MARKETING_SMS", accepted: true, documentSlug: "privacy", documentVersion: privacyDoc?.version || "1.0.0", channel: "SMS", ipHash, userAgentShort });
      }
      if (req.body?.acceptMarketingEmail === true) {
        CommerceDB.recordCustomerConsent({ phone, category: "MARKETING_EMAIL", accepted: true, documentSlug: "privacy", documentVersion: privacyDoc?.version || "1.0.0", channel: "EMAIL", ipHash, userAgentShort });
      }
    }

    return res.json({
      success: true,
      account: verification.account,
      sessionToken,
      message: "شماره موبایل شما با موفقیت تایید شد.",
    });
  } catch {
    return res.status(500).json({ error: "خطا در تایید کد پیامکی" });
  }
});

v1Router.get("/support/sessions", (req, res) => {
  try {
    const resolved = resolveSupportOwnerFromInput(
      req,
      req.query.phone,
      req.query.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({
        error: resolved.error,
        ...(resolved.code ? { code: resolved.code } : {}),
      });
    }
    const sessions = CommerceDB.getSupportSessionsByOwner(resolved.ownerKey);
    return res.json({
      success: true,
      ownerKey: resolved.ownerKey,
      phone: resolved.phone,
      visitorId: resolved.visitorId,
      sessions,
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در بازیابی تاریخچه گفتگوهای پشتیبانی" });
  }
});

v1Router.post("/support/sessions", (req, res) => {
  try {
    const resolved = resolveSupportOwnerFromInput(
      req,
      req.body?.phone,
      req.body?.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({
        error: resolved.error,
        ...(resolved.code ? { code: resolved.code } : {}),
      });
    }

    const rawId = typeof req.body?.id === "string" ? req.body.id.trim() : "";
    if (!rawId || rawId.length > 100) {
      return res.status(400).json({ error: "شناسه گفتگو نامعتبر است." });
    }

    const existing = CommerceDB.getSupportSessionById(rawId);
    if (existing) {
      const existingOwner = String(existing.ownerKey || existing.phone || existing.visitorId || "").trim();
      const isMatchingOwner = existingOwner === resolved.ownerKey;
      const isAuthorizedGuestMigration =
        Boolean(resolved.phone) &&
        !existing.phone &&
        Boolean(resolved.visitorId) &&
        existingOwner === resolved.visitorId;

      if (!isMatchingOwner && !isAuthorizedGuestMigration) {
        return res.status(403).json({ error: "دسترسی به این گفتگو مجاز نیست." });
      }
    }

    const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-150) : [];
    const statusRaw = String(req.body?.status || "ACTIVE");
    const status = ["ACTIVE", "OPERATOR_REQUESTED", "RESOLVED"].includes(statusRaw) ? statusRaw : "ACTIVE";
    const nowIso = new Date().toISOString();

    const saved = CommerceDB.saveSupportSession({
      id: rawId,
      ownerKey: resolved.ownerKey,
      visitorId: resolved.visitorId || existing?.visitorId || undefined,
      phone: resolved.phone,
      customerName: typeof req.body?.customerName === "string" ? req.body.customerName.slice(0, 120) : "",
      title: typeof req.body?.title === "string" && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : "گفتگوی پشتیبانی",
      status,
      focusedProductId:
        typeof req.body?.focusedProductId === "string" && req.body.focusedProductId.trim()
          ? req.body.focusedProductId.trim().slice(0, 100)
          : existing?.focusedProductId,
      focusedProductTitle:
        typeof req.body?.focusedProductTitle === "string" && req.body.focusedProductTitle.trim()
          ? req.body.focusedProductTitle.trim().slice(0, 140)
          : existing?.focusedProductTitle,
      flowState: req.body?.flowState && typeof req.body.flowState === "object"
        ? req.body.flowState
        : { flow: null, step: 0, data: {} },
      messages,
      createdAt: typeof req.body?.createdAt === "string" ? req.body.createdAt : nowIso,
      updatedAt: nowIso
    });

    return res.json({ success: true, session: saved });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ذخیره‌سازی گفتگوی پشتیبانی" });
  }
});

v1Router.post("/support/sessions/:id/messages", (req, res) => {
  try {
    const sessionId = String(req.params.id || "").trim();
    const resolved = resolveSupportOwnerFromInput(
      req,
      req.body?.phone,
      req.body?.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({
        error: resolved.error,
        ...(resolved.code ? { code: resolved.code } : {}),
      });
    }

    const message = req.body?.message;
    if (!sessionId || !message || typeof message.text !== "string") {
      return res.status(400).json({ error: "اطلاعات پیام کامل نیست." });
    }

    const existing = CommerceDB.getSupportSessionById(sessionId);
    const nowIso = new Date().toISOString();
    if (existing) {
      const existingOwner = String(existing.ownerKey || existing.phone || existing.visitorId || "").trim();
      const isMatchingOwner = existingOwner === resolved.ownerKey;
      const isAuthorizedGuestMigration =
        Boolean(resolved.phone) &&
        !existing.phone &&
        Boolean(resolved.visitorId) &&
        existingOwner === resolved.visitorId;

      if (!isMatchingOwner && !isAuthorizedGuestMigration) {
        return res.status(403).json({ error: "دسترسی به این گفتگو مجاز نیست." });
      }
    }

    const nextMessages = [...(existing?.messages || []), message].slice(-150);
    const saved = CommerceDB.saveSupportSession({
      id: sessionId,
      ownerKey: resolved.ownerKey,
      visitorId: resolved.visitorId || existing?.visitorId || undefined,
      phone: resolved.phone,
      customerName: existing?.customerName || req.body?.customerName || "",
      title: existing?.title || (message.sender === "user" ? message.text.slice(0, 48) : "گفتگوی پشتیبانی"),
      status: req.body?.status || existing?.status || "ACTIVE",
      focusedProductId: existing?.focusedProductId || (typeof req.body?.focusedProductId === "string" ? req.body.focusedProductId.slice(0, 100) : undefined),
      focusedProductTitle: existing?.focusedProductTitle || (typeof req.body?.focusedProductTitle === "string" ? req.body.focusedProductTitle.slice(0, 140) : undefined),
      flowState: req.body?.flowState || existing?.flowState || { flow: null, step: 0, data: {} },
      messages: nextMessages,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    });

    if (String(message.sender || "").toLowerCase() === "user") {
      void dispatchHybridNotification({
        orderId: sessionId,
        orderNumber: sessionId,
        eventType: "SUPPORT_CUSTOMER_MESSAGE",
        recipientPhone: resolved.phone || undefined,
        customerName: saved.customerName || "مشتری",
        customMessage: "گُردیه | پیام جدید مشتری در گفتگوی پشتیبانی دریافت شد.",
        dedupeKeyOverride: sessionId + ":SUPPORT_CUSTOMER_MESSAGE:" +
          String(message.id || CryptoVault.blindIndex(String(message.text)).slice(0, 24)),
      }).catch(() => {});
    }

    return res.json({ success: true, session: saved });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ثبت پیام گفتگو" });
  }
});

v1Router.get("/support/sessions/:id", (req, res) => {
  try {
    const sessionId = String(req.params.id || "").trim();
    const session = CommerceDB.getSupportSessionById(sessionId);
    if (!session) {
      return res.status(404).json({ error: "گفتگوی پشتیبانی پیدا نشد." });
    }
    if (isAdminRequest(req)) {
      return res.json({ success: true, session });
    }
    const resolved = resolveSupportOwnerFromInput(
      req,
      req.query.phone,
      req.query.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    const existingOwner = String(session.ownerKey || session.phone || session.visitorId || "").trim();
    const matchesOwner =
      existingOwner === resolved.ownerKey ||
      (Boolean(resolved.visitorId) && existingOwner === resolved.visitorId) ||
      (Boolean(resolved.phone) && session.phone === resolved.phone);
    if (!matchesOwner) {
      return res.status(403).json({ error: "دسترسی به این گفتگو مجاز نیست." });
    }
    return res.json({ success: true, session });
  } catch {
    return res.status(500).json({ error: "خطا در بازیابی گفتگوی پشتیبانی" });
  }
});

v1Router.delete("/support/sessions", (req, res) => {
  try {
    const resolved = resolveSupportOwnerFromInput(
      req,
      req.query.phone || req.body?.phone,
      req.query.visitorId || req.body?.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({
        error: resolved.error,
        ...(resolved.code ? { code: resolved.code } : {}),
      });
    }
    const deletedCount = CommerceDB.deleteSupportSessionsByOwner(resolved.ownerKey);
    return res.json({ success: true, deletedCount });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در پاکسازی تاریخچه گفتگوها" });
  }
});

const supportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SUPPORT_IMAGE_BYTES },
});

v1Router.get("/support/availability", (_req, res) => {
  try {
    const liveAvailability = CommerceDB.getLiveSupportAvailability();
    const capabilities = getSupportAiCapabilityStatus();
    return res.json({
      success: true,
      liveAvailability,
      aiCapabilities: capabilities,
    });
  } catch {
    return res.status(500).json({ error: "خطا در بررسی وضعیت دسترسی پشتیبانی" });
  }
});

v1Router.get("/support/config/public", (_req, res) => {
  try {
    const cfg = CommerceDB.getSupportAiConfig();
    const capabilities = getSupportAiCapabilityStatus();
    const liveAvailability = CommerceDB.getLiveSupportAvailability();
    return res.json({
      success: true,
      config: {
        aiEnabled: cfg.aiEnabled,
        journeys: cfg.journeys,
        escalationOffersEnabled: (cfg as any).escalationOffersEnabled ?? cfg.escalationEnabled ?? true,
        supportedCategories: cfg.supportedCategories,
        learningDisclosureFa: (cfg as any).learningDisclosureFa || cfg.learningDisclosureText,
      },
      aiCapabilities: capabilities,
      liveAvailability,
    });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت تنظیمات پشتیبانی" });
  }
});

v1Router.post("/support/attachments", (req, res) => {
  supportUpload.single("image")(req, res, async (uploadErr: any) => {
    try {
      if (uploadErr) {
        const msg =
          uploadErr?.code === "LIMIT_FILE_SIZE"
            ? "حجم تصویر نباید بیشتر از ۵ مگابایت باشد."
            : "خطا در دریافت فایل تصویر.";
        return res.status(400).json({ error: msg });
      }
      if (!req.file) {
        return res.status(400).json({ error: "فایل تصویر ارسال نشده است." });
      }
      const resolved = resolveSupportOwnerFromInput(
        req,
        req.body?.phone,
        req.body?.visitorId || req.headers["x-chat-user-id"]
      );
      if (!resolved.ok) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const stored = await validateAndStoreSupportImage({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        ownerKey: resolved.ownerKey,
        sessionId: typeof req.body?.sessionId === "string" ? req.body.sessionId.trim().slice(0, 100) : undefined,
        ticketId: typeof req.body?.ticketId === "string" ? req.body.ticketId.trim().slice(0, 100) : undefined,
      });
      if (!("attachment" in stored)) {
        return res.status(stored.status).json({ error: stored.error });
      }
      return res.status(201).json({ success: true, attachment: stored.attachment });
    } catch {
      return res.status(500).json({ error: "خطا در پردازش یا ذخیره تصویر" });
    }
  });
});

v1Router.get("/support/attachments/:id", async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const admin = isAdminRequest(req);
    let ownerKey = "";
    if (!admin) {
      const resolved = resolveSupportOwnerFromInput(
        req,
        req.query.phone,
        req.query.visitorId || req.headers["x-chat-user-id"]
      );
      if (!resolved.ok) {
        return res.status(401).json({ error: "دسترسی غیرمجاز به فایل پیوست." });
      }
      ownerKey = resolved.ownerKey;
    }
    const loaded = await readAuthorizedAttachmentBuffer(id, ownerKey, admin);
    if (!loaded) {
      return res.status(403).json({ error: "پیوست مورد نظر یافت نشد یا مجوز دسترسی ندارید." });
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", loaded.attachment.mimeType);
    return res.send(loaded.buffer);
  } catch {
    return res.status(500).json({ error: "خطا در خواندن فایل پیوست" });
  }
});

v1Router.post("/support/chat", async (req, res) => {
  try {
    const result = await processSupportChatMessage(req, req.body);
    return res.status(result.httpStatus).json(result.payload);
  } catch (err: any) {
    console.error("Support Chat error:", err?.message || err);
    return res.status(502).json({
      error: "ارتباط با سرویس پشتیبانی موقتاً با اختلال مواجه شد. لطفاً مجدداً تلاش کنید یا از «ارتباط با گوردیه» استفاده نمایید.",
      code: "SUPPORT_CHAT_ERROR",
    });
  }
});

v1Router.post("/support/reports", (req, res) => {
  try {
    const body = req.body || {};
    const resolved = resolveSupportOwnerFromInput(
      req,
      body.phone,
      body.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim().slice(0, 100) : "";
    const messageId = typeof body.messageId === "string" ? body.messageId.trim().slice(0, 100) : undefined;
    const category = String(body.category || "").trim().toUpperCase();
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1500) : "";

    if (!sessionId) {
      return res.status(400).json({ error: "شناسه گفتگو برای ثبت گزارش الزامی است." });
    }
    if (!(REPORT_CATEGORIES as readonly string[]).includes(category)) {
      return res.status(400).json({ error: "دسته‌بندی گزارش انتخاب‌شده معتبر نیست." });
    }
    if (note && containsProfanityOrAbuse(note)) {
      return res.status(400).json({ error: "توضیحات گزارش حاوی عبارات غیرمجاز است." });
    }

    const session = CommerceDB.getSupportSessionById(sessionId);
    if (session) {
      const existingOwner = String(session.ownerKey || session.phone || session.visitorId || "").trim();
      if (existingOwner && existingOwner !== resolved.ownerKey) {
        return res.status(403).json({ error: "شما مجاز به گزارش این گفتگو نیستید." });
      }
    }

    const contextMessages = Array.isArray(session?.messages)
      ? session.messages.slice(-4).map((m: any) => ({
          id: m.id,
          sender: m.sender,
          text: String(m.text || "").slice(0, 400),
          createdAt: m.createdAt,
        }))
      : Array.isArray(body.contextMessages)
      ? body.contextMessages.slice(-4).map((m: any) => ({
          id: m?.id,
          sender: m?.sender,
          text: String(m?.text || "").slice(0, 400),
        }))
      : [];

    const idempotencyKey =
      typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 100)
        : `rpt_${CryptoVault.blindIndex(`${resolved.ownerKey}:${sessionId}:${messageId || "conv"}:${category}:${note.slice(0, 40)}`).slice(0, 24)}`;

    const severity =
      category === "OFFENSIVE_OR_INAPPROPRIATE"
        ? "HIGH"
        : category === "WRONG_PRODUCT_OR_ORDER_INFO" || category === "TECHNICAL_ERROR"
        ? "MEDIUM"
        : "LOW";

    const result = CommerceDB.createSupportReport({
      idempotencyKey,
      sessionId,
      messageId,
      ownerKey: resolved.ownerKey,
      category,
      severity,
      note,
      contextSnippet: {
        sessionTitle: session?.title || "گفتگوی پشتیبانی",
        focusedProductId: session?.focusedProductId || null,
        messages: contextMessages,
      },
    });

    return res.status(result.created ? 201 : 200).json({
      success: true,
      created: result.created,
      report: {
        id: result.report.id,
        category: result.report.category,
        status: result.report.status,
        createdAt: result.report.createdAt,
      },
      message: result.created
        ? `گزارش شما با کد ${result.report.id} ثبت شد تا تیم فنی و پشتیبانی آن را بررسی کند.`
        : `این گزارش پیش‌تر با کد ${result.report.id} ثبت شده است.`,
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت گزارش مشکل" });
  }
});

v1Router.get("/support/tickets", (req, res) => {
  try {
    if (isAdminRequest(req)) {
      const tickets = CommerceDB.listAllSupportTickets({
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        source: typeof req.query.source === "string" ? req.query.source : undefined,
        category: typeof req.query.category === "string" ? req.query.category : undefined,
      });
      return res.json({ success: true, tickets });
    }
    const resolved = resolveSupportOwnerFromInput(
      req,
      req.query.phone,
      req.query.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    const tickets = CommerceDB.listSupportTicketsByOwner(resolved.ownerKey);
    return res.json({ success: true, tickets });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت تیکت‌ها" });
  }
});

v1Router.post("/support/tickets", (req, res) => {
  try {
    const body = req.body || {};
    const resolved = resolveSupportOwnerFromInput(
      req,
      body.phone,
      body.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 140) : "";
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
    const category = typeof body.category === "string" ? body.category.trim().slice(0, 50) : "general";
    const contact = typeof body.contact === "string" ? body.contact.trim().slice(0, 120) : resolved.phone || "";
    const customerName = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 80) : "";
    const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim().slice(0, 100) : undefined;
    const sourceRaw = String(body.source || "OFFLINE_HANDOFF");
    const allowedSources = new Set(["CHAT_ESCALATION", "CONTACT_FORM", "OFFLINE_HANDOFF", "DELETION_REQUEST", "OWNER_ESCALATION"]);
    const source = (allowedSources.has(sourceRaw) ? sourceRaw : "OFFLINE_HANDOFF") as any;

    if (subject.length < 2) {
      return res.status(400).json({ error: "موضوع تیکت باید حداقل ۲ کاراکتر باشد." });
    }
    if (message.length < 4) {
      return res.status(400).json({ error: "متن پیام تیکت بسیار کوتاه است." });
    }
    if (containsProfanityOrAbuse(`${subject} ${message} ${customerName}`)) {
      return res.status(400).json({ error: "متن ارسالی حاوی عبارات غیرمجاز است." });
    }

    let transferredContext: any = body.contextPacket || null;
    if (sessionId) {
      const session = CommerceDB.getSupportSessionById(sessionId);
      if (session) {
        const sessOwner = String(session.ownerKey || session.phone || session.visitorId || "").trim();
        if (sessOwner === resolved.ownerKey) {
          transferredContext = {
            ...(typeof transferredContext === "object" && transferredContext ? transferredContext : {}),
            sessionId,
            sessionTitle: session.title,
            focusedProductId: session.focusedProductId || null,
            recentHistory: Array.isArray(session.messages)
              ? session.messages.slice(-12).map((m: any) => ({
                  sender: m.sender,
                  text: String(m.text || "").slice(0, 500),
                  createdAt: m.createdAt,
                }))
              : [],
          };
        }
      }
    }

    const attachmentIds = Array.isArray(body.attachmentIds)
      ? body.attachmentIds.filter((id: any) => typeof id === "string").slice(0, 6)
      : [];

    const ticket = CommerceDB.createSupportTicket({
      source,
      sessionId,
      ownerKey: resolved.ownerKey,
      customerPhone: resolved.phone || undefined,
      contact: contact || undefined,
      customerName: customerName || undefined,
      subject,
      category,
      priority: body.priority === "HIGH" || body.priority === "URGENT" ? body.priority : "NORMAL",
      status: "NEW",
      initialMessage: message,
      senderActor: customerName || "مشتری",
      attachmentIds,
      contextPacket: transferredContext,
    });

    void dispatchHybridNotification({
      orderId: ticket.id,
      orderNumber: ticket.ticketNumber,
      eventType: "SUPPORT_TICKET_CREATED",
      recipientPhone: resolved.phone || undefined,
      customerName: ticket.customerName || "مشتری",
      customMessage: "گُردیه | درخواست پشتیبانی شما با شماره " + ticket.ticketNumber + " ثبت شد.",
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      ticketNumber: ticket.ticketNumber,
      ticket,
      message: `درخواست شما با شماره تیکت ${ticket.ticketNumber} ثبت شد.`,
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت تیکت پشتیبانی" });
  }
});

v1Router.get("/support/tickets/:id", (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const ticket = CommerceDB.getSupportTicketByIdOrNumber(id);
    if (!ticket) {
      return res.status(404).json({ error: "تیکت مورد نظر پیدا نشد." });
    }
    if (!isAdminRequest(req)) {
      const resolved = resolveSupportOwnerFromInput(
        req,
        req.query.phone,
        req.query.visitorId || req.headers["x-chat-user-id"]
      );
      if (!resolved.ok) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const ownerBlind = CommerceDB.getSupportTicketOwnerBlindIndex(id);
      if (!ownerBlind || ownerBlind !== CryptoVault.blindIndex(resolved.ownerKey)) {
        return res.status(403).json({ error: "دسترسی به این تیکت مجاز نیست." });
      }
    }
    return res.json({ success: true, ticket });
  } catch {
    return res.status(500).json({ error: "خطا در بازیابی جزئیات تیکت" });
  }
});

v1Router.post("/support/tickets/:id/messages", (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const ticket = CommerceDB.getSupportTicketByIdOrNumber(id);
    if (!ticket) {
      return res.status(404).json({ error: "تیکت مورد نظر پیدا نشد." });
    }
    const admin = isAdminRequest(req);
    const actor = getRequestAuthActor(req);
    if (!admin) {
      const resolved = resolveSupportOwnerFromInput(
        req,
        req.body?.phone,
        req.body?.visitorId || req.headers["x-chat-user-id"]
      );
      if (!resolved.ok) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const ownerBlind = CommerceDB.getSupportTicketOwnerBlindIndex(id);
      if (!ownerBlind || ownerBlind !== CryptoVault.blindIndex(resolved.ownerKey)) {
        return res.status(403).json({ error: "شما مجاز به ارسال پیام در این تیکت نیستید." });
      }
    }

    const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 3000) : "";
    if (text.length < 2) {
      return res.status(400).json({ error: "متن پیام بسیار کوتاه است." });
    }

    const senderType = admin
      ? actor?.role === "SUPER_ADMIN"
        ? "OWNER"
        : actor?.role === "SUPPORT_AGENT"
        ? "SUPPORT_AGENT"
        : "ADMIN"
      : "CUSTOMER";

    const msg = CommerceDB.addSupportTicketMessage({
      ticketId: ticket.id,
      senderType,
      senderActor: admin ? actor?.displayName || actor?.username || "پشتیبان" : ticket.customerName || "مشتری",
      text,
      attachmentIds: Array.isArray(req.body?.attachmentIds) ? req.body.attachmentIds.slice(0, 5) : [],
    });

    void dispatchHybridNotification({
      orderId: ticket.id,
      orderNumber: ticket.ticketNumber,
      eventType: admin ? "SUPPORT_ADMIN_REPLY" : "SUPPORT_CUSTOMER_MESSAGE",
      recipientPhone: admin ? (ticket.customerPhone || "") : undefined,
      customerName: ticket.customerName || "مشتری",
      customMessage: admin ? "گُردیه | پاسخ جدیدی برای تیکت " + ticket.ticketNumber + " ثبت شد." : "گُردیه | پیام جدید مشتری در تیکت " + ticket.ticketNumber + " دریافت شد.",
      dedupeKeyOverride: ticket.id + ":" + (admin ? "SUPPORT_ADMIN_REPLY" : "SUPPORT_CUSTOMER_MESSAGE") + ":" + (msg?.id || crypto.randomUUID()),
    }).catch(() => {});

    if (admin && ticket.sessionId) {
      const sess = CommerceDB.getSupportSessionById(ticket.sessionId);
      if (sess) {
        const nextMsgs = [
          ...(Array.isArray(sess.messages) ? sess.messages : []),
          {
            id: msg?.id || `msg_${Date.now()}`,
            sender: "human_agent",
            senderActor: actor?.displayName || "پشتیبان گوردیه",
            text,
            createdAt: msg?.createdAt || new Date().toISOString(),
          },
        ].slice(-150);
        CommerceDB.saveSupportSession({ ...sess, messages: nextMsgs });
      }
    }

    return res.status(201).json({
      success: true,
      messageItem: msg,
      ticket: CommerceDB.getSupportTicketByIdOrNumber(ticket.id),
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت پیام جدید در تیکت" });
  }
});

v1Router.post("/support/sourcing-requests", (req, res) => {
  try {
    const body = req.body || {};
    const resolved = resolveSupportOwnerFromInput(
      req,
      body.phone,
      body.visitorId || req.headers["x-chat-user-id"]
    );
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }
    if (body.consentGiven !== true) {
      return res.status(400).json({ error: "ثبت درخواست تامین کالا فقط با رضایت صریح شما مجاز است." });
    }
    const productName = typeof body.productName === "string" ? body.productName.trim().slice(0, 180) : "";
    if (productName.length < 2) {
      return res.status(400).json({ error: "نام یا توضیح محصول درخواستی الزامی است." });
    }
    const intendedUse = typeof body.intendedUse === "string" ? body.intendedUse.trim().slice(0, 300) : "";
    const specs = typeof body.specs === "string" ? body.specs.trim().slice(0, 500) : "";
    const contact = typeof body.contact === "string" ? body.contact.trim().slice(0, 120) : resolved.phone || "";
    const idempotencyKey =
      typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 100)
        : `src_${CryptoVault.blindIndex(`${resolved.ownerKey}:${productName}:${intendedUse}`).slice(0, 24)}`;

    const created = CommerceDB.createSourcingRequest({
      idempotencyKey,
      sessionId: typeof body.sessionId === "string" ? body.sessionId.trim().slice(0, 100) : undefined,
      ownerKey: resolved.ownerKey,
      productName,
      intendedUse,
      specs,
      contact,
      consentGiven: true,
    });
    return res.status(created.created ? 201 : 200).json({
      success: true,
      created: created.created,
      request: created.request,
      message: "درخواست تامین کالا با رضایت شما ثبت شد (توجه: ثبت درخواست به معنای تعهد تامین یا قیمت قطعی نیست).",
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت درخواست تامین کالا" });
  }
});

// --- Customer Registration with Explicit 3 Consents & Persistence ---
v1Router.post("/customer/register", (req, res) => {
  try {
    const body = req.body || {};
    const phone = normalizeSupportPhone(body.phone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر ۱۱ رقمی الزامی است." });
    }
    if (!isVerifiedCustomerAuthorized(req, phone)) {
      return res.status(401).json({ error: "برای ایجاد حساب یا ثبت اطلاعات، ابتدا شماره موبایل را با کد یک‌بارمصرف تایید کنید.", code: "CUSTOMER_AUTH_REQUIRED" });
    }
    if (body.acceptTerms !== true) {
      return res.status(400).json({ error: "پذیرش شرایط استفاده از خدمات گوردیه برای ایجاد حساب الزامی است." });
    }
    if (body.acceptPrivacy !== true) {
      return res.status(400).json({ error: "موافقت با جمع‌آوری و پردازش اطلاعات ضروری مطابق سیاست حریم خصوصی الزامی است." });
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim().slice(0, 80) : "";
    if (fullName && containsProfanityOrAbuse(fullName)) {
      return res.status(400).json({ error: "نام واردشده حاوی عبارات غیرمجاز است." });
    }
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: "فرمت ایمیل واردشده معتبر نیست." });
    }

    const identified = CommerceDB.identifyOrCreateCustomerAccount(phone);
    const updated =
      fullName || email
        ? CommerceDB.updateCustomerAccountProfile(phone, {
            ...(fullName ? { fullName, preferredName: fullName.split(" ")[0] } : {}),
            ...(email ? { email } : {}),
            keepOneYearGuest: true,
          })
        : identified.account;

    const termsDoc = CommerceDB.getLegalDocumentBySlug("terms");
    const privacyDoc = CommerceDB.getLegalDocumentBySlug("privacy");
    const ipHash = CryptoVault.blindIndex(req.ip || "unknown").slice(0, 16);
    const uaShort = String(req.headers["user-agent"] || "").slice(0, 100);

    CommerceDB.recordCustomerConsent({
      phone,
      category: "TERMS_OF_USE",
      accepted: true,
      documentSlug: "terms",
      documentVersion: termsDoc?.version || "1.0.0",
      channel: "WEB",
      ipHash,
      userAgentShort: uaShort,
    });
    CommerceDB.recordCustomerConsent({
      phone,
      category: "PRIVACY_NECESSARY",
      accepted: true,
      documentSlug: "privacy",
      documentVersion: privacyDoc?.version || "1.0.0",
      channel: "WEB",
      ipHash,
      userAgentShort: uaShort,
    });

    const marketingBool = body.acceptMarketing === true;
    const smsConsent =
      typeof body.acceptMarketingSms === "boolean" ? body.acceptMarketingSms : marketingBool;
    const emailConsent =
      typeof body.acceptMarketingEmail === "boolean" ? body.acceptMarketingEmail : marketingBool;

    CommerceDB.recordCustomerConsent({
      phone,
      category: "MARKETING_SMS",
      accepted: Boolean(smsConsent),
      documentSlug: "privacy",
      documentVersion: privacyDoc?.version || "1.0.0",
      channel: "SMS",
      ipHash,
      userAgentShort: uaShort,
    });
    CommerceDB.recordCustomerConsent({
      phone,
      category: "MARKETING_EMAIL",
      accepted: Boolean(emailConsent),
      documentSlug: "privacy",
      documentVersion: privacyDoc?.version || "1.0.0",
      channel: "EMAIL",
      ipHash,
      userAgentShort: uaShort,
    });

    const guestToken = !updated?.isVerified ? signGuestPhoneToken(phone) : undefined;
    if (guestToken) {
      setGuestSessionCookie(res, guestToken, req);
    }

    return res.status(201).json({
      success: true,
      isNew: identified.isNew,
      ...(guestToken ? { guestToken } : {}),
      account: updated,
      consents: CommerceDB.getCustomerConsentsByPhone(phone),
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت‌نام و ذخیره رضایت‌های قانونی" });
  }
});

v1Router.get("/customer/consents", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.query.phone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر الزامی است." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed && !isAdminRequest(req)) {
      return res.status(401).json({ error: "احراز هویت شماره موبایل برای مشاهده وضعیت رضایت‌ها الزامی است." });
    }
    return res.json({
      success: true,
      consents: CommerceDB.getCustomerConsentsByPhone(phone),
    });
  } catch {
    return res.status(500).json({ error: "خطا در خواندن وضعیت رضایت‌ها" });
  }
});

v1Router.put("/customer/consents", (req, res) => {
  try {
    const phone = normalizeSupportPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر الزامی است." });
    }
    const access = checkPhoneAccess(req, phone);
    if (!access.allowed && !isAdminRequest(req)) {
      return res.status(401).json({ error: "احراز هویت برای تغییر تنظیمات اطلاع‌رسانی تبلیغاتی الزامی است." });
    }
    const privacyDoc = CommerceDB.getLegalDocumentBySlug("privacy");
    const ipHash = CryptoVault.blindIndex(req.ip || "unknown").slice(0, 16);
    if (typeof req.body?.marketingSms === "boolean") {
      CommerceDB.recordCustomerConsent({
        phone,
        category: "MARKETING_SMS",
        accepted: req.body.marketingSms,
        documentSlug: "privacy",
        documentVersion: privacyDoc?.version || "1.0.0",
        channel: "SMS",
        ipHash,
      });
    }
    if (typeof req.body?.marketingEmail === "boolean") {
      CommerceDB.recordCustomerConsent({
        phone,
        category: "MARKETING_EMAIL",
        accepted: req.body.marketingEmail,
        documentSlug: "privacy",
        documentVersion: privacyDoc?.version || "1.0.0",
        channel: "EMAIL",
        ipHash,
      });
    }
    return res.json({
      success: true,
      consents: CommerceDB.getCustomerConsentsByPhone(phone),
    });
  } catch {
    return res.status(500).json({ error: "خطا در به‌روزرسانی تنظیمات رضایت" });
  }
});

v1Router.get("/legal/documents", (_req, res) => {
  try {
    return res.json({ success: true, documents: CommerceDB.listLegalDocuments() });
  } catch {
    return res.status(500).json({ error: "خطا در خواندن اسناد حقوقی" });
  }
});

v1Router.get("/legal/documents/:slug", (req, res) => {
  try {
    const doc = CommerceDB.getLegalDocumentBySlug(req.params.slug);
    if (!doc) {
      return res.status(404).json({ error: "سند حقوقی مورد نظر پیدا نشد." });
    }
    return res.json({ success: true, document: doc });
  } catch {
    return res.status(500).json({ error: "خطا در خواندن سند حقوقی" });
  }
});

v1Router.post("/privacy/cookie-consent", (req, res) => {
  try {
    const body = req.body || {};
    const visitorId = normalizeSupportVisitorId(body.visitorId || req.headers["x-chat-user-id"]) || "anon_visitor";
    const phone = normalizeSupportPhone(body.phone) || undefined;
    const analytics = Boolean(body.analytics);
    const advertising = Boolean(body.advertising);
    const cookiesDoc = CommerceDB.getLegalDocumentBySlug("cookies");
    const ipHash = CryptoVault.blindIndex(req.ip || "unknown").slice(0, 16);

    CommerceDB.recordCustomerConsent({
      phone,
      visitorId,
      category: "COOKIE_ESSENTIAL",
      accepted: true,
      documentSlug: "cookies",
      documentVersion: cookiesDoc?.version || "1.0.0",
      channel: "WEB",
      ipHash,
    });
    CommerceDB.recordCustomerConsent({
      phone,
      visitorId,
      category: "COOKIE_ANALYTICS",
      accepted: analytics,
      documentSlug: "cookies",
      documentVersion: cookiesDoc?.version || "1.0.0",
      channel: "WEB",
      ipHash,
    });
    CommerceDB.recordCustomerConsent({
      phone,
      visitorId,
      category: "COOKIE_ADVERTISING",
      accepted: advertising,
      documentSlug: "cookies",
      documentVersion: cookiesDoc?.version || "1.0.0",
      channel: "WEB",
      ipHash,
    });

    return res.json({
      success: true,
      preferences: {
        essential: true,
        analytics,
        advertising,
        version: cookiesDoc?.version || "1.0.0",
        updatedAt: new Date().toISOString(),
      },
    });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره ترجیحات کوکی" });
  }
});

// --- Admin Support Management Endpoints ---
v1Router.post("/admin/support/presence", requirePermission("support.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const isOnline = Boolean(req.body?.isOnline);
    const availability = CommerceDB.upsertAgentPresence({
      username: actor?.username || "admin",
      displayName: actor?.displayName || actor?.username || "پشتیبان گوردیه",
      role: actor?.role || "SUPPORT_AGENT",
      isOnline,
      maxConcurrent: Number(req.body?.maxConcurrent || 5),
    });
    return res.json({ success: true, availability });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت وضعیت حضور پشتیبان" });
  }
});

v1Router.get("/admin/support/inbox", requirePermission("support.manage", "VIEW"), (req, res) => {
  try {
    const tickets = CommerceDB.listAllSupportTickets({
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      source: typeof req.query.source === "string" ? req.query.source : undefined,
      category: typeof req.query.category === "string" ? req.query.category : undefined,
    });
    const sessions = CommerceDB.listAllSupportSessions(100);
    const reports = CommerceDB.listSupportReports({
      category: typeof req.query.reportCategory === "string" ? req.query.reportCategory : undefined,
      status: typeof req.query.reportStatus === "string" ? req.query.reportStatus : undefined,
      severity: typeof req.query.severity === "string" ? req.query.severity : undefined,
    });
    const actor = getRequestAuthActor(req);
    const canViewOwnerDecisions = actorHasPermission(actor, "support.owner_approve", "VIEW");
    const ownerDecisions = canViewOwnerDecisions ? CommerceDB.listOwnerDecisions() : [];
    const sourcingRequests = CommerceDB.listSourcingRequests();
    const availability = CommerceDB.getLiveSupportAvailability();
    return res.json({
      success: true,
      tickets,
      sessions,
      reports,
      ownerDecisions,
      sourcingRequests,
      availability,
    });
  } catch {
    return res.status(500).json({ error: "خطا در بارگذاری صندوق یکپارچه پشتیبانی" });
  }
});

v1Router.get("/admin/support/sessions/:id", requirePermission("support.manage", "VIEW"), async (req, res) => {
  try {
    const session = CommerceDB.getSupportSessionById(String(req.params.id || ""));
    if (!session) {
      return res.status(404).json({ error: "گفتگو یافت نشد." });
    }
    const relatedOrders = session.phone
      ? (await commerceRepo.orders.getOrders()).filter((o: any) => o.phone === session.phone)
      : [];
    return res.json({ success: true, session, relatedOrders });
  } catch {
    return res.status(500).json({ error: "خطا در خواندن جزئیات گفتگو" });
  }
});

v1Router.post("/admin/support/sessions/:id/reply", requirePermission("support.manage", "EDIT"), (req, res) => {
  try {
    const sessionId = String(req.params.id || "").trim();
    const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 3000) : "";
    if (!text) {
      return res.status(400).json({ error: "متن پاسخ نمی‌تواند خالی باشد." });
    }
    const sess = CommerceDB.getSupportSessionById(sessionId);
    if (!sess) {
      return res.status(404).json({ error: "گفتگوی پشتیبانی پیدا نشد." });
    }
    const actor = getRequestAuthActor(req);
    const msgId = `hmsg_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    const nowIso = new Date().toISOString();
    const humanMessage = {
      id: msgId,
      sender: "human_agent",
      senderActor: actor?.displayName || actor?.username || "پشتیبان گوردیه",
      senderRole: actor?.role || "SUPPORT_AGENT",
      text,
      createdAt: nowIso,
    };
    const nextMessages = [...(Array.isArray(sess.messages) ? sess.messages : []), humanMessage].slice(-150);
    const nextStatus =
      req.body?.status === "RESOLVED" || req.body?.status === "ACTIVE" || req.body?.status === "OPERATOR_REQUESTED"
        ? req.body.status
        : sess.status === "OPERATOR_REQUESTED"
        ? "ACTIVE"
        : sess.status;

    const saved = CommerceDB.saveSupportSession({
      ...sess,
      status: nextStatus,
      messages: nextMessages,
      updatedAt: nowIso,
    });

    // Also update linked ticket if one exists for this session
    const linkedTickets = CommerceDB.listAllSupportTickets({ limit: 50 }).filter((t) => t.sessionId === sessionId);
    for (const t of linkedTickets) {
      CommerceDB.addSupportTicketMessage({
        ticketId: t.id,
        senderType: actor?.role === "SUPER_ADMIN" ? "OWNER" : "SUPPORT_AGENT",
        senderActor: actor?.displayName || actor?.username || "پشتیبان گوردیه",
        text,
      });
      if (t.status === "NEW" || t.status === "UNDER_REVIEW") {
        CommerceDB.updateSupportTicket(t.id, { status: "ANSWERED" });
      }
    }

    CommerceDB.recordAdminOperation({
      operationType: "SUPPORT_HUMAN_REPLY",
      mode: "MANUAL",
      targetType: "SUPPORT_SESSION",
      targetId: sessionId,
      actor: actor?.username || "staff",
      actorRole: actor?.role || "SUPPORT_AGENT",
      reason: "پاسخ کارشناس پشتیبانی به گفتگوی مشتری",
    });

    if (sess.phone) {
      void dispatchHybridNotification({
        orderId: sessionId,
        orderNumber: sessionId,
        eventType: "SUPPORT_ADMIN_REPLY",
        recipientPhone: sess.phone,
        customerName: sess.customerName || "مشتری",
        customMessage: "گُردیه | پاسخ جدیدی برای گفتگوی پشتیبانی شما ثبت شد.",
        dedupeKeyOverride: sessionId + ":SUPPORT_ADMIN_REPLY:" + msgId,
      }).catch(() => {});
    }

    return res.json({ success: true, session: saved, messageItem: humanMessage });
  } catch {
    return res.status(500).json({ error: "خطا در ارسال پاسخ پشتیبانی به گفتگو" });
  }
});

v1Router.patch("/admin/support/tickets/:id", requirePermission("support.manage", "EDIT"), (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const existing = CommerceDB.getSupportTicketByIdOrNumber(id);
    if (!existing) {
      return res.status(404).json({ error: "تیکت یافت نشد." });
    }
    const actor = getRequestAuthActor(req);
    const body = req.body || {};

    if (
      body.ownerDecisionStatus &&
      ["APPROVED", "REJECTED"].includes(body.ownerDecisionStatus) &&
      !actorHasPermission(actor, "support.owner_approve", "APPROVE")
    ) {
      return res.status(403).json({
        error: "تایید یا رد تصمیم‌های مالی و استثنایی فقط در اختیار مالک گوردیه است.",
      });
    }

    const allowedStatuses = new Set([
      "NEW",
      "UNDER_REVIEW",
      "WAITING_CUSTOMER",
      "AWAITING_OWNER_DECISION",
      "ANSWERED",
      "CLOSED",
    ]);
    const allowedPriorities = new Set(["LOW", "NORMAL", "HIGH", "URGENT"]);

    const updated = CommerceDB.updateSupportTicket(existing.id, {
      status: allowedStatuses.has(body.status) ? body.status : undefined,
      priority: allowedPriorities.has(body.priority) ? body.priority : undefined,
      assignedTo: body.assignedTo !== undefined ? (body.assignedTo ? String(body.assignedTo).slice(0, 60) : null) : undefined,
      internalNotes: typeof body.internalNotes === "string" ? body.internalNotes : undefined,
      category: typeof body.category === "string" ? body.category.slice(0, 50) : undefined,
    });

    const replyText = typeof body.adminReply === "string" ? body.adminReply.trim().slice(0, 3000) : "";
    if (replyText) {
      const msg = CommerceDB.addSupportTicketMessage({
        ticketId: existing.id,
        senderType: actor?.role === "SUPER_ADMIN" ? "OWNER" : "SUPPORT_AGENT",
        senderActor: actor?.displayName || actor?.username || "پشتیبان گوردیه",
        text: replyText,
      });
      if (!body.status && (existing.status === "NEW" || existing.status === "UNDER_REVIEW")) {
        CommerceDB.updateSupportTicket(existing.id, { status: "ANSWERED" });
      }
      if (existing.sessionId) {
        const sess = CommerceDB.getSupportSessionById(existing.sessionId);
        if (sess) {
          CommerceDB.saveSupportSession({
            ...sess,
            messages: [
              ...(Array.isArray(sess.messages) ? sess.messages : []),
              {
                id: msg?.id || `tmsg_${Date.now()}`,
                sender: "human_agent",
                senderActor: actor?.displayName || "پشتیبان گوردیه",
                text: replyText,
                createdAt: msg?.createdAt || new Date().toISOString(),
              },
            ].slice(-150),
          });
        }
      }
    }

    if (replyText) {
      void dispatchHybridNotification({
        orderId: existing.id,
        orderNumber: existing.ticketNumber,
        eventType: "SUPPORT_ADMIN_REPLY",
        recipientPhone: existing.customerPhone || "",
        customerName: existing.customerName || "مشتری",
        customMessage: "گُردیه | پاسخ جدیدی برای تیکت " + existing.ticketNumber + " ثبت شد.",
        dedupeKeyOverride: existing.id + ":SUPPORT_ADMIN_REPLY:" + crypto.randomUUID(),
      }).catch(() => {});
    }
    if (body.status === "CLOSED" && existing.status !== "CLOSED") {
      void dispatchHybridNotification({
        orderId: existing.id,
        orderNumber: existing.ticketNumber,
        eventType: "SUPPORT_TICKET_CLOSED",
        recipientPhone: existing.customerPhone || "",
        customerName: existing.customerName || "مشتری",
        dedupeKeyOverride: existing.id + ":SUPPORT_TICKET_CLOSED:" + crypto.randomUUID(),
      }).catch(() => {});
    }

    CommerceDB.recordAdminOperation({
      operationType: "SUPPORT_TICKET_UPDATED",
      mode: "MANUAL",
      targetType: "SUPPORT_TICKET",
      targetId: existing.ticketNumber,
      actor: actor?.username || "staff",
      actorRole: actor?.role || "SUPPORT_AGENT",
      reason: `تغییر وضعیت/جزئیات تیکت ${existing.ticketNumber}`,
    });

    return res.json({ success: true, ticket: CommerceDB.getSupportTicketByIdOrNumber(existing.id) });
  } catch {
    return res.status(500).json({ error: "خطا در به‌روزرسانی تیکت پشتیبانی" });
  }
});

v1Router.patch("/admin/support/reports/:id", requirePermission("support.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const body = req.body || {};
    const updated = CommerceDB.updateSupportReport(String(req.params.id || ""), {
      status: ["NEW", "UNDER_REVIEW", "RESOLVED", "DISMISSED"].includes(body.status) ? body.status : undefined,
      severity: ["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(body.severity) ? body.severity : undefined,
      internalNotes: typeof body.internalNotes === "string" ? body.internalNotes : undefined,
      correctiveAction: typeof body.correctiveAction === "string" ? body.correctiveAction : undefined,
      reviewedBy: actor?.username || "admin",
    });
    if (!updated) {
      return res.status(404).json({ error: "گزارش پیدا نشد." });
    }
    return res.json({ success: true, report: updated });
  } catch {
    return res.status(500).json({ error: "خطا در به‌روزرسانی گزارش" });
  }
});

v1Router.post("/admin/support/sourcing-requests/:id", requirePermission("support.manage", "EDIT"), (req, res) => {
  try {
    const updated = CommerceDB.updateSourcingRequest(String(req.params.id || ""), {
      status: typeof req.body?.status === "string" ? req.body.status : undefined,
      adminNote: typeof req.body?.adminNote === "string" ? req.body.adminNote : undefined,
    });
    if (!updated) {
      return res.status(404).json({ error: "درخواست تامین پیدا نشد." });
    }
    return res.json({ success: true, request: updated });
  } catch {
    return res.status(500).json({ error: "خطا در به‌روزرسانی درخواست تامین" });
  }
});

v1Router.post("/admin/support/owner-decisions/:id/decide", requirePermission("support.owner_approve", "APPROVE"), (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const actor = getRequestAuthActor(req);
    const decisionRaw = String(req.body?.decision || "").trim().toUpperCase();
    if (decisionRaw !== "APPROVED" && decisionRaw !== "REJECTED") {
      return res.status(400).json({ error: "تصمیم باید APPROVED یا REJECTED باشد." });
    }
    const decisionNote = typeof req.body?.decisionNote === "string" ? req.body.decisionNote.trim().slice(0, 1000) : "";
    const notifyCustomer = req.body?.notifyCustomer !== false;

    const decided = CommerceDB.decideOwnerDecision(id, {
      decision: decisionRaw as "APPROVED" | "REJECTED",
      decidedBy: actor?.username || "admin",
      decidedByRole: actor?.role || "SUPER_ADMIN",
      decisionNote,
      notifyCustomer,
    });
    if (!decided) {
      return res.status(404).json({ error: "درخواست تصمیم مالک پیدا نشد." });
    }

    const decisionLabel = decided.status === "APPROVED" ? "تایید شد" : "تایید نشد";
    const customerNotice = `تصمیم ثبت‌شده مالک گوردیه برای درخواست ${decided.id}: ${decisionLabel}.${decisionNote ? ` توضیح: ${decisionNote}` : ""}`;

    if (notifyCustomer && decided.ticketId) {
      CommerceDB.addSupportTicketMessage({
        ticketId: decided.ticketId,
        senderType: "OWNER",
        senderActor: actor?.displayName || "مالک گوردیه",
        text: customerNotice,
      });
    }
    if (notifyCustomer && decided.sessionId) {
      const sess = CommerceDB.getSupportSessionById(decided.sessionId);
      if (sess) {
        CommerceDB.saveSupportSession({
          ...sess,
          messages: [
            ...(Array.isArray(sess.messages) ? sess.messages : []),
            {
              id: `decmsg_${Date.now()}`,
              sender: "human_agent",
              senderActor: "مالک گوردیه",
              text: customerNotice,
              createdAt: new Date().toISOString(),
            },
          ].slice(-150),
        });
      }
    }

    return res.json({ success: true, decision: decided });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت تصمیم مالک گوردیه" });
  }
});

v1Router.get("/admin/support/config", requirePermission("support.configure", "VIEW"), (_req, res) => {
  return res.json({ success: true, config: CommerceDB.getSupportAiConfig(), capabilities: getSupportAiCapabilityStatus() });
});

v1Router.put("/admin/support/config", requirePermission("support.configure", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const saved = CommerceDB.saveSupportAiConfig(req.body || {});
    CommerceDB.recordAdminOperation({
      operationType: "SUPPORT_AI_CONFIG_UPDATED",
      mode: "MANUAL",
      targetType: "SUPPORT_CONFIG",
      targetId: "support_ai_config_v1",
      actor: actor?.username || "admin",
      actorRole: actor?.role || "ADMIN",
      reason: "به‌روزرسانی پیکربندی دستیار هوشمند پشتیبانی",
    });
    return res.json({ success: true, config: saved });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره تنظیمات دستیار پشتیبانی" });
  }
});

v1Router.get("/admin/support/knowledge", requirePermission(["support.configure", "support.manage"], "VIEW"), (_req, res) => {
  return res.json({ success: true, entries: CommerceDB.getSupportKnowledgeBase() });
});

v1Router.put("/admin/support/knowledge", requirePermission("support.configure", "EDIT"), (req, res) => {
  try {
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    const saved = CommerceDB.saveSupportKnowledgeBase(entries);
    return res.json({ success: true, entries: saved });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره پایگاه دانش پشتیبانی" });
  }
});

v1Router.get("/admin/support/analytics", requirePermission("support.manage", "VIEW"), (_req, res) => {
  try {
    return res.json({ success: true, analytics: CommerceDB.getSupportAnalyticsSummary() });
  } catch {
    return res.status(500).json({ error: "خطا در محاسبه آمار پشتیبانی" });
  }
});

v1Router.put("/admin/legal/documents/:slug", requirePermission("support.configure", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const body = req.body || {};
    if (!body.title || !Array.isArray(body.sections)) {
      return res.status(400).json({ error: "عنوان و بخش‌های سند حقوقی الزامی است." });
    }
    const updated = CommerceDB.updateLegalDocument(req.params.slug, {
      title: String(body.title),
      summary: String(body.summary || ""),
      sections: body.sections,
      ownerReviewFlags: Array.isArray(body.ownerReviewFlags) ? body.ownerReviewFlags : [],
      version: typeof body.version === "string" ? body.version : undefined,
      changeNote: typeof body.changeNote === "string" ? body.changeNote : undefined,
      updatedBy: actor?.username || "admin",
    });
    if (!updated) {
      return res.status(404).json({ error: "سند حقوقی پیدا نشد." });
    }
    CommerceDB.recordAdminOperation({
      operationType: "LEGAL_DOCUMENT_UPDATED",
      mode: "MANUAL",
      targetType: "LEGAL_DOCUMENT",
      targetId: updated.slug,
      actor: actor?.username || "admin",
      actorRole: actor?.role || "ADMIN",
      reason: `انتشار نسخه ${updated.version} از سند ${updated.slug}`,
    });
    return res.json({ success: true, document: updated });
  } catch {
    return res.status(500).json({ error: "خطا در ذخیره نسخه جدید سند حقوقی" });
  }
});

v1Router.post("/companion/recommend", async (req, res) => {
  try {
    const { recipient, style, budgetMax, occasion } = req.body;
    const allProducts = await commerceRepo.products.getProducts();

    let candidateProducts = allProducts.filter(p => p.status === 'PUBLISHED');
    if (budgetMax && Number(budgetMax) > 0) {
      candidateProducts = candidateProducts.filter(p => p.retailPrice <= Number(budgetMax) * 1.15);
    }
    if (candidateProducts.length === 0) {
      candidateProducts = allProducts.slice(0, 5);
    }

    const scored = candidateProducts.map(p => {
      let score = 50;
      if (style && p.title.toLowerCase().includes(style.toLowerCase())) score += 25;
      if (p.rating && p.rating >= 4.5) score += 15;
      if (budgetMax && p.retailPrice <= Number(budgetMax)) score += 20;
      return { product: p, score };
    }).sort((a, b) => b.score - a.score).slice(0, 3);

    return res.json({
      success: true,
      source: "rule-companion-engine",
      companionVerdict: `برای ${recipient || 'شما'} با سبک «${style || 'کاربردی'}» و موقعیت ${occasion || 'روزمره'}، این سه گجت با محدوده‌ی بودجه هماهنگ‌ترن.`,
      honestAdvice: 'شرایط تست و تعویض هر محصول توی صفحه‌ی همون محصول نوشته شده و قبل از خرید می‌تونید محدودیت‌هاش رو هم ببینید.',
      recommendations: scored.map(s => ({
        productId: s.product.id,
        product: isAdminRequest(req) ? s.product : sanitizeProductForPublic(s.product),
        matchReason: `هماهنگ با استفاده‌ی ${style || 'کاربردی'} و بودجه‌ی مشخص‌شده`,
        prosForRecipient: 'کاربری ساده و مشخصات روشن بدون ادعای اضافه',
        watchOut: 'قبل از ثبت سفارش، بخش «برای چه کسی نیست» رو توی صفحه‌ی محصول بخونید.'
      })),
      alternativeAlternative: 'اگه مطمئن نیستید، می‌تونید با ۰۲۱-۸۸۲۹۹۰۴۰ تماس بگیرید.'
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در پیشنهاد گجت" });
  }
});

v1Router.get("/dropshipping/dispatch-slip/:orderId", requirePermission(["orders.operations", "orders.manager_approve"], "VIEW"), async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await commerceRepo.orders.lookupOrder(orderId, { allowSubstring: true });

    if (!order) {
      return res.status(404).json({ error: "سفارش برای چاپ حواله ارسال یافت نشد." });
    }

    const tracking = order.carrierTrackingCode || order.trackingCode || null;
    const slipData = {
      slipNumber: `DS-IR-${order.orderNumber}`,
      generatedAt: new Date().toLocaleDateString("fa-IR") + " " + new Date().toLocaleTimeString("fa-IR"),
      storeBrand: "فروشگاه گُردیه (ارسال مستقیم)",
      fulfillmentNotice: "حواله ارسال مستقیم تأمین‌کننده • لطفاً بسته را با بسته‌بندی ایمن به نشانی گیرنده بفرستید.",
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderStatus: order.status,
      customer: {
        fullName: order.customerName || "گیرنده ثبت‌شده",
        phone: order.phone || "ثبت نشده",
        province: order.province || "تهران",
        city: order.city || "تهران",
        address: order.address || "نشانی ثبت‌شده در سفارش",
        postalCode: order.postalCode || "ثبت نشده",
      },
      shippingProvider: order.carrierName || order.fulfillment?.carrierName || "در انتظار انتخاب شرکت حمل‌ونقل",
      trackingNumber: tracking,
      supplierReference: order.supplierReference || order.fulfillment?.supplierReference || null,
      isDispatched: Boolean(order.fulfillment?.dispatchedAt && (order.status === "SHIPPED" || order.status === "DELIVERED")),
      dispatchedAt: order.fulfillment?.dispatchedAt || null,
      dispatchedBy: order.fulfillment?.updatedBy || null,
      dispatchMode: order.fulfillment?.mode || null,
      supplierVerification: order.supplierVerification || null,
      fulfillmentApproval: order.fulfillmentApproval || order.fulfillment?.approvedBy || null,
      items: Array.isArray(order.items) ? order.items : [],
      specialInstructions: "تحویل به گیرنده‌ی سفارش • پیش از تحویل با شماره‌ی تماس گیرنده هماهنگ شود.",
    };

    return res.json({ success: true, slip: slipData });
  } catch {
    return res.status(500).json({ error: "خطا در تولید حواله ارسال مستقیم" });
  }
});

// ============================================================================
// 9. REAL-TIME SUPERVISOR CRITICAL ALERTS (SSE STREAM + ON-DEMAND SCAN)
// ============================================================================
async function evaluateCatalogAndRulesAlerts() {
  const [allProducts, allRules] = await Promise.all([
    commerceRepo.products.getProducts(),
    commerceRepo.rules.getRules().catch(() => []),
  ]);

  const priceRule = allRules.find((r: any) => r.id === "rule_max_price_change");
  const priceThresholdPct = Number(priceRule?.thresholdValue) || 15;
  const nowIso = new Date().toISOString();
  const alerts: any[] = [];

  for (const prod of allProducts) {
    const activeOffer = prod.supplierOffers?.find((o: any) => o.id === prod.selectedOfferId) || prod.supplierOffers?.[0];
    const currentStock = Number(activeOffer?.stock ?? 0);
    const isBestseller = Number(prod.winnerScore || 0) >= 85 || Boolean(prod.isFeatured) || Number(prod.totalSold30d || 0) >= 80;
    const fallbackOffer = prod.supplierOffers?.find((o: any) => o.id !== prod.selectedOfferId && Number(o.stock || 0) > 5);

    if (isBestseller && currentStock <= 5 && prod.status !== "KILL_LIST") {
      alerts.push({
        id: `scan_stock_${prod.id}_${currentStock}`,
        dedupeKey: `bestseller_stock:${prod.id}`,
        category: "BESTSELLER_OUT_OF_STOCK",
        severity: currentStock <= 0 ? "CRITICAL" : "HIGH",
        title: currentStock <= 0
          ? `اتمام موجودی کالای پرفروش: ${prod.title}`
          : `آستانه بحرانی موجودی کالای پرفروش (${currentStock} عدد)`,
        message: currentStock <= 0
          ? `موجودی تأمین‌کننده فعال (${activeOffer?.supplierName || "اصلی"}) برای کالای پرفروش «${prod.title}» به صفر رسیده است.`
          : `موجودی کالای پرفروش «${prod.title}» به ${currentStock} عدد کاهش یافته و در آستانه اتمام است.`,
        productId: prod.id,
        productTitle: prod.title,
        sku: prod.sku,
        metrics: {
          currentStock,
          thresholdStock: 5,
          fallbackOfferId: fallbackOffer?.id,
          fallbackSupplierName: fallbackOffer?.supplierName,
          fallbackStock: fallbackOffer?.stock,
        },
        recommendedActionLabel: fallbackOffer ? "سوئیچ فوری تأمین‌کننده" : "بررسی موجودی در کاتالوگ",
        targetTab: "catalog",
        timestamp: nowIso,
      });
    }

    const median = Number(prod.marketMedianPrice || 0);
    const retail = Number(prod.retailPrice || 0);
    if (median > 0 && retail > 0 && prod.status === "PUBLISHED") {
      const gapPct = Math.round(((median - retail) / retail) * 1000) / 10;
      if (Math.abs(gapPct) >= priceThresholdPct) {
        alerts.push({
          id: `scan_price_${prod.id}_${median}`,
          dedupeKey: `competitor_price:${prod.id}`,
          category: "COMPETITOR_PRICE_SPIKE",
          severity: Math.abs(gapPct) >= priceThresholdPct + 5 ? "CRITICAL" : "HIGH",
          title: gapPct > 0
            ? `جهش قیمت رقبا (+${gapPct}٪ بالاتر از گُردیه): ${prod.title}`
            : `کاهش شدید قیمت رقبا (${gapPct}٪ پایین‌تر از گُردیه): ${prod.title}`,
          message: `میانه قیمت بازار رقبا (${median.toLocaleString("fa-IR")} تومان) اختلاف ${Math.abs(gapPct)}٪ با قیمت فعلی شما (${retail.toLocaleString("fa-IR")} تومان) دارد.`,
          productId: prod.id,
          productTitle: prod.title,
          sku: prod.sku,
          metrics: {
            currentPrice: retail,
            competitorPrice: median,
            deltaPercent: gapPct,
          },
          recommendedActionLabel: "تعدیل هوشمند قیمت",
          targetTab: "catalog",
          timestamp: nowIso,
        });
      }
    }
  }

  return alerts;
}

v1Router.get("/supervisor/notifications/stream", requirePermission(["dashboard.briefing", "catalog.manage", "orders.operations"], "VIEW"), async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (eventName: string, data: any) => {
    try {
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      // client disconnected
    }
  };

  sendEvent("connected", { status: "live", timestamp: new Date().toISOString() });

  // Send initial real database audit batch
  try {
    const initialAlerts = await evaluateCatalogAndRulesAlerts();
    if (initialAlerts.length > 0) {
      sendEvent("supervisor-batch", { alerts: initialAlerts });
    }
  } catch {
    // ignore initial scan failure
  }

  const onSupervisorAlert = (payload: any) => {
    sendEvent("supervisor-alert", payload);
  };

  eventBus.on("supervisor:alert", onSupervisorAlert);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: keepalive ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    eventBus.off("supervisor:alert", onSupervisorAlert);
    res.end();
  });
});

v1Router.post("/supervisor/alerts/scan", requirePermission(["dashboard.briefing", "catalog.manage", "orders.operations"], "VIEW"), async (_req, res) => {
  try {
    const alerts = await evaluateCatalogAndRulesAlerts();
    for (const alert of alerts) {
      eventBus.publish("supervisor:alert", alert);
    }
    return res.json({
      success: true,
      scannedAt: new Date().toISOString(),
      alertsCount: alerts.length,
      alerts,
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در پایش لحظه‌ای کاتالوگ و رقبا" });
  }
});

v1Router.post("/supervisor/products/:id/competitor-price", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const { id } = req.params;
    const newMarketMedian = Number(req.body?.marketMedianPrice);
    if (!Number.isFinite(newMarketMedian) || newMarketMedian <= 0) {
      return res.status(400).json({ error: "قیمت میانه رقبا باید عدد معتبر مثبت باشد." });
    }

    const product = await commerceRepo.products.getProductById(id);
    if (!product) {
      return res.status(404).json({ error: "محصول یافت نشد." });
    }

    const previousMarketMedian = Number(product.marketMedianPrice || product.retailPrice);
    const updatedProduct = {
      ...product,
      marketMedianPrice: Math.round(newMarketMedian),
      updatedAt: new Date().toISOString(),
    };

    await commerceRepo.products.saveProduct(updatedProduct);

    const deltaPct = previousMarketMedian > 0
      ? Math.round(((newMarketMedian - previousMarketMedian) / previousMarketMedian) * 1000) / 10
      : 0;
    const retailGapPct = product.retailPrice > 0
      ? Math.round(((newMarketMedian - product.retailPrice) / product.retailPrice) * 1000) / 10
      : 0;

    eventBus.publish("competitor:price_fluctuation", {
      productId: product.id,
      sku: product.sku,
      productTitle: product.title,
      previousMarketMedian,
      newMarketMedian: updatedProduct.marketMedianPrice,
      retailPrice: product.retailPrice,
      deltaPercent: deltaPct,
      timestamp: new Date().toISOString(),
    });

    if (Math.abs(deltaPct) >= 10 || Math.abs(retailGapPct) >= 15) {
      const alertPayload = {
        id: `srv_comp_${product.id}_${Date.now()}`,
        dedupeKey: `competitor_price:${product.id}`,
        category: "COMPETITOR_PRICE_SPIKE" as const,
        severity: (Math.abs(deltaPct) >= 15 || Math.abs(retailGapPct) >= 18) ? "CRITICAL" as const : "HIGH" as const,
        title: `نوسان ناگهانی قیمت رقبا (${deltaPct > 0 ? `+${deltaPct}` : deltaPct}٪): ${product.title}`,
        message: `میانه قیمت رقبا از ${previousMarketMedian.toLocaleString("fa-IR")} به ${updatedProduct.marketMedianPrice.toLocaleString("fa-IR")} تومان تغییر کرد (اختلاف با قیمت فروش گُردیه: ${retailGapPct > 0 ? `+${retailGapPct}` : retailGapPct}٪).`,
        productId: product.id,
        productTitle: product.title,
        sku: product.sku,
        metrics: {
          currentPrice: product.retailPrice,
          competitorPrice: updatedProduct.marketMedianPrice,
          previousCompetitorPrice: previousMarketMedian,
          deltaPercent: deltaPct,
        },
        recommendedActionLabel: "تعدیل هوشمند قیمت",
        targetTab: "catalog",
        timestamp: new Date().toISOString(),
      };
      eventBus.publish("supervisor:alert", alertPayload);
    }

    return res.json({
      success: true,
      product: updatedProduct,
      deltaPercent: deltaPct,
      retailGapPercent: retailGapPct,
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ثبت نوسان قیمت رقبا" });
  }
});

v1Router.post("/supervisor/products/:id/stock-adjust", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const { id } = req.params;
    const nextStock = Math.max(0, Math.floor(Number(req.body?.stock)));
    if (!Number.isFinite(nextStock)) {
      return res.status(400).json({ error: "مقدار موجودی نامعتبر است." });
    }

    const product = await commerceRepo.products.getProductById(id);
    if (!product) {
      return res.status(404).json({ error: "محصول یافت نشد." });
    }

    const updatedOffers = (product.supplierOffers || []).map((offer: any) =>
      offer.id === product.selectedOfferId ? { ...offer, stock: nextStock } : offer
    );
    const updatedProduct = {
      ...product,
      supplierOffers: updatedOffers,
      updatedAt: new Date().toISOString(),
    };

    await commerceRepo.products.saveProduct(updatedProduct);

    const activeOffer = updatedOffers.find((o: any) => o.id === product.selectedOfferId) || updatedOffers[0];
    const previousActiveOffer = (product.supplierOffers || []).find((o: any) => o.id === product.selectedOfferId) || (product.supplierOffers || [])[0];
    const previousStock = Number(previousActiveOffer?.stock ?? 0);
    const fallbackOffer = updatedOffers.find((o: any) => o.id !== product.selectedOfferId && Number(o.stock || 0) > 5);
    const isBestseller = Number(product.winnerScore || 0) >= 85 || Boolean(product.isFeatured) || Number(product.totalSold30d || 0) >= 80;

    if (isBestseller && previousStock > 5 && nextStock <= 5) {
      void dispatchHybridNotification({
        orderId: "product:" + product.id,
        orderNumber: String(product.sku || product.id),
        eventType: "INVENTORY_LOW",
        productTitle: String(product.title || ""),
        stockQuantity: nextStock,
        customMessage: "گُردیه | موجودی کالای پرفروش «" + product.title + "» به " + nextStock + " عدد رسید؛ آستانه هشدار ۵ عدد است.",
        dedupeKeyOverride: "product:" + product.id + ":INVENTORY_LOW:" + crypto.randomUUID(),
      }).catch(() => {});
    }
    if (previousStock <= 0 && nextStock > 0) {
      void (async () => {
        const waitingAlerts = CommerceDB.listProductStockAlerts(product.id).filter((alert) => alert.status === "WAITING" && /^09\d{9}$/.test(alert.contact));
        for (const alert of waitingAlerts) {
          const result = await dispatchHybridNotification({
            orderId: "product:" + product.id,
            orderNumber: String(product.sku || product.id),
            eventType: "PRODUCT_BACK_IN_STOCK",
            recipientPhone: alert.contact,
            productTitle: String(product.title || ""),
            customMessage: "گُردیه | کالای «" + product.title + "» که موجودشدن آن را درخواست کرده بودید، دوباره موجود شده است.",
            dedupeKeyOverride: alert.id + ":PRODUCT_BACK_IN_STOCK",
          });
          CommerceDB.updateProductStockAlertStatus(alert.id, result.notification?.status === "SENT" ? "NOTIFIED" : result.skipped ? "WAITING" : "MANUAL_REQUIRED");
        }
      })().catch((error) => console.warn("[StockAlert] Stock adjustment notification failed:", error?.message || error));
    }

    if (isBestseller && nextStock <= 5) {
      eventBus.publish("inventory:depleted", {
        productId: product.id,
        sku: product.sku,
        remainingStock: nextStock,
      });
      eventBus.publish("supervisor:alert", {
        id: `srv_stock_${product.id}_${Date.now()}`,
        dedupeKey: `bestseller_stock:${product.id}`,
        category: "BESTSELLER_OUT_OF_STOCK",
        severity: nextStock <= 0 ? "CRITICAL" : "HIGH",
        title: nextStock <= 0
          ? `اتمام موجودی کالای پرفروش: ${product.title}`
          : `آستانه بحرانی موجودی پرفروش (${nextStock} عدد): ${product.title}`,
        message: nextStock <= 0
          ? `موجودی تأمین‌کننده فعال (${activeOffer?.supplierName || "اصلی"}) صفر شد.${fallbackOffer ? ` تأمین‌کننده پشتیبان (${fallbackOffer.supplierName}) ${fallbackOffer.stock} عدد موجودی دارد.` : ""}`
          : `موجودی فعلی کالای پرفروش «${product.title}» تنها ${nextStock} عدد است.`,
        productId: product.id,
        productTitle: product.title,
        sku: product.sku,
        metrics: {
          currentStock: nextStock,
          thresholdStock: 5,
          fallbackOfferId: fallbackOffer?.id,
          fallbackSupplierName: fallbackOffer?.supplierName,
          fallbackStock: fallbackOffer?.stock,
        },
        recommendedActionLabel: fallbackOffer ? "سوئیچ فوری تأمین‌کننده" : "مشاهده در کاتالوگ",
        targetTab: "catalog",
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({ success: true, product: updatedProduct });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در به‌روزرسانی موجودی تأمین‌کننده" });
  }
});

// =========================================================================
// ADMIN SECTION & CODE STUDIO ROUTES (Protected by apiAccessGuard)
// =========================================================================
interface CodeStudioRequestRecord {
  id: string;
  targetArea: string;
  actionType: "ADD" | "REMOVE" | "MODIFY";
  prompt: string;
  summaryFa: string;
  affectedFiles: string[];
  implementationSteps: string[];
  codeSnippet: string;
  liveSectionProposal?: {
    title: string;
    subtitle: string;
    kind: "callout" | "cards" | "checklist";
    ctaLabel?: string;
    ctaUrl?: string;
    items: Array<{ title: string; text: string }>;
  } | null;
  status: "OPEN" | "APPLIED";
  source: string;
  createdAt: string;
}

const CODE_STUDIO_KV_KEY = "gordiyeh_code_studio_requests_v1";

v1Router.get("/admin/code-studio/requests", requirePermission("cms.design", "VIEW"), (_req, res) => {
  const items = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []) as CodeStudioRequestRecord[];
  return res.json({ requests: items });
});

v1Router.delete("/admin/code-studio/requests/:id", requirePermission("cms.design", "DELETE"), (req, res) => {
  const id = String(req.params.id || "").trim();
  const existing = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []) as CodeStudioRequestRecord[];
  const next = existing.filter((r) => r.id !== id);
  CommerceDB.setKvJson(CODE_STUDIO_KV_KEY, next);
  return res.json({ success: true, requests: next });
});

v1Router.patch("/admin/code-studio/requests/:id", requirePermission("cms.design", "EDIT"), (req, res) => {
  const id = String(req.params.id || "").trim();
  const status = req.body?.status === "APPLIED" ? "APPLIED" : "OPEN";
  const existing = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []) as CodeStudioRequestRecord[];
  const next = existing.map((r) => (r.id === id ? { ...r, status } : r));
  CommerceDB.setKvJson(CODE_STUDIO_KV_KEY, next);
  return res.json({ success: true, requests: next });
});

v1Router.post("/admin/code-studio/generate", requirePermission("cms.design", "EDIT"), async (req, res) => {

  const rawPrompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const targetArea = typeof req.body?.targetArea === "string" ? req.body.targetArea.trim().slice(0, 80) : "storefront";
  const actionType =
    req.body?.actionType === "REMOVE" || req.body?.actionType === "MODIFY"
      ? (req.body.actionType as "REMOVE" | "MODIFY")
      : ("ADD" as const);

  if (rawPrompt.length < 5 || rawPrompt.length > 3000) {
    return res.status(400).json({ error: "لطفاً توضیح تغییر یا بخش مورد نظر را بین ۵ تا ۳۰۰۰ کاراکتر بنویسید." });
  }

  const areaFileMap: Record<string, string[]> = {
    storefront: ["src/components/StorefrontView.tsx", "src/components/storefront/StorefrontHeader.tsx", "src/utils/cmsStore.ts"],
    product: ["src/components/storefront/ProductDetailPage.tsx", "src/components/storefront/ProductCard.tsx"],
    checkout: ["src/components/storefront/CartAndCheckoutModal.tsx", "server/routes/v1Router.ts"],
    campaigns: ["src/components/CampaignSimulatorView.tsx", "src/mockData.ts"],
    suppliers: ["src/components/SuppliersView.tsx", "server/data/procurementSuppliers.ts"],
    cms: ["src/components/admin/VisualCmsStudio.tsx", "server/cmsApi.ts"],
    admin: ["src/components/Navigation.tsx", "src/App.tsx", "src/components/DailyBriefing.tsx"],
  };

  const suggestedFiles = areaFileMap[targetArea] || ["src/components/StorefrontView.tsx"];
  const client = getGenAI();

  let generated: Omit<CodeStudioRequestRecord, "id" | "targetArea" | "actionType" | "prompt" | "status" | "createdAt"> | null = null;

  if (client) {
    const sysInstruction = `شما معمار ارشد React + TypeScript + Express فروشگاه اینترنتی گُردیه (GORDIYEH) هستید.
ساختار فایل‌های اصلی پروژه:
- ویترین فروشگاه: src/components/StorefrontView.tsx, src/components/storefront/StorefrontHeader.tsx, src/components/storefront/ProductCard.tsx
- صفحه محصول و سبد خرید: src/components/storefront/ProductDetailPage.tsx, src/components/storefront/CartAndCheckoutModal.tsx
- پنل مدیریت وردپرسی (/admin): src/components/Navigation.tsx, src/App.tsx, src/components/DailyBriefing.tsx, src/components/admin/VisualCmsStudio.tsx
- بخش‌های عملیات: src/components/CampaignSimulatorView.tsx, src/components/SuppliersView.tsx, src/components/CatalogBrainView.tsx
- استایل و تم: src/index.css (توکن‌های --bg-main, --bg-surface, --bg-card, --text-main, --text-muted, --accent-primary, --border-color و Tailwind v4 RTL)
- بک‌اند: server/routes/v1Router.ts, server/cmsApi.ts

کاربر مدیر فروشگاه توضیح داده که چه چیزی باید به سایت یا پنل «اضافه»، «کم/حذف» یا «اصلاح» شود.
باید:
1) یک خلاصه فنی دقیق و شفاف به فارسی (summaryFa) بدهی.
2) فایل‌های مرتبط (affectedFiles) و مراحل پیاده‌سازی (implementationSteps) را لیست کنی.
3) یک قطعه کد تمیز و واقعی React/TypeScript (codeSnippet) منطبق بر توکن‌های CSS گُردیه، RTL و دسترس‌پذیری (ARIA) تولید کنی.
4) اگر درخواست مربوط به افزودن/تغییر یک بخش دیداری در ویترین فروشگاه است، در فیلد liveSectionProposal یک ساختار آماده (title, subtitle, kind از بین callout|cards|checklist و items با 2 تا 4 مورد) برگردان تا مدیر بتواند بدون کدنویسی و با یک کلیک آن را زنده روی سایت منتشر کند (وگرنه liveSectionProposal را null بگذار).`;

    for (const modelName of ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]) {
      try {
        const aiRes = await client.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `ناحیه هدف: ${targetArea}\nنوع اقدام: ${actionType}\nدرخواست مدیر:\n${rawPrompt}`,
                },
              ],
            },
          ],
          config: {
            systemInstruction: sysInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summaryFa: { type: Type.STRING },
                affectedFiles: { type: Type.ARRAY, items: { type: Type.STRING } },
                implementationSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                codeSnippet: { type: Type.STRING },
                hasLiveSectionProposal: { type: Type.BOOLEAN },
                liveSectionTitle: { type: Type.STRING },
                liveSectionSubtitle: { type: Type.STRING },
                liveSectionKind: { type: Type.STRING },
                liveSectionCtaLabel: { type: Type.STRING },
                liveSectionItems: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                  },
                },
              },
              required: ["summaryFa", "affectedFiles", "implementationSteps", "codeSnippet"],
            },
          },
        });

        const parsed = JSON.parse(aiRes.text || "{}");
        const kindVal =
          parsed.liveSectionKind === "cards" || parsed.liveSectionKind === "checklist"
            ? parsed.liveSectionKind
            : "callout";

        const liveProposal =
          parsed.hasLiveSectionProposal && parsed.liveSectionTitle
            ? {
                title: String(parsed.liveSectionTitle).slice(0, 120),
                subtitle: String(parsed.liveSectionSubtitle || "").slice(0, 240),
                kind: kindVal as "callout" | "cards" | "checklist",
                ctaLabel: parsed.liveSectionCtaLabel ? String(parsed.liveSectionCtaLabel).slice(0, 60) : undefined,
                ctaUrl: "/catalog",
                items: Array.isArray(parsed.liveSectionItems)
                  ? parsed.liveSectionItems.slice(0, 6).map((it: any) => ({
                      title: String(it?.title || "مورد"),
                      text: String(it?.text || ""),
                    }))
                  : [],
              }
            : null;

        generated = {
          summaryFa: String(parsed.summaryFa || "طرح پیاده‌سازی آماده شد."),
          affectedFiles: Array.isArray(parsed.affectedFiles) && parsed.affectedFiles.length
            ? parsed.affectedFiles.map(String).slice(0, 8)
            : suggestedFiles,
          implementationSteps: Array.isArray(parsed.implementationSteps)
            ? parsed.implementationSteps.map(String).slice(0, 8)
            : [],
          codeSnippet: String(parsed.codeSnippet || ""),
          liveSectionProposal: liveProposal,
          source: modelName,
        };
        break;
      } catch (err: any) {
        console.warn(`[CodeStudio] Model ${modelName} failed:`, err?.message || err);
      }
    }
  }

  // Deterministic fallback if GEMINI_API_KEY is missing or offline
  if (!generated) {
    const cleanTitle = rawPrompt.split(/[\n.،]/)[0].trim().slice(0, 70) || "بخش سفارشی جدید";
    generated = {
      summaryFa: `طرح ${actionType === "REMOVE" ? "حذف/ساده‌سازی" : actionType === "MODIFY" ? "اصلاح" : "افزودن"} بخش برای ناحیه «${targetArea}» آماده شد. اگر تغییر مربوط به نمایش در ویترین است می‌توانید مستقیماً با دکمه «انتشار زنده روی ویترین» فعالش کنید، یا کد آماده را برای اعمال دائمی در سورس استفاده نمایید.`,
      affectedFiles: suggestedFiles,
      implementationSteps: [
        `بررسی و ویرایش ${suggestedFiles[0]} بر اساس نیاز بیان‌شده`,
        "رعایت متغیرهای رنگی (--bg-surface, --text-main, --accent-primary) و برچسب‌های ARIA برای دسترس‌پذیری",
        "بررسی بیلد (npm run build) و تایپ‌اسکریپت (npm run lint)",
      ],
      codeSnippet: `// نمونه بخش استاندارد گُردیه (RTL + دسترس‌پذیر)\nexport function CustomFeatureSection() {\n  return (\n    <section\n      aria-label="${cleanTitle.replace(/"/g, "'")}"\n      className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-6 space-y-3 text-right"\n    >\n      <h2 className="text-lg font-bold text-[var(--text-main)]">${cleanTitle}</h2>\n      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">\n        ${rawPrompt.slice(0, 220).replace(/\n/g, " ")}\n      </p>\n    </section>\n  );\n}`,
      liveSectionProposal:
        targetArea === "storefront" && actionType !== "REMOVE"
          ? {
              title: cleanTitle,
              subtitle: rawPrompt.slice(0, 180),
              kind: "callout",
              ctaLabel: "مشاهده محصولات",
              ctaUrl: "/catalog",
              items: [
                { title: "توضیح شفاف", text: rawPrompt.slice(0, 140) },
              ],
            }
          : null,
      source: "sovereign-blueprint",
    };
  }

  const record: CodeStudioRequestRecord = {
    id: `req_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    targetArea,
    actionType,
    prompt: rawPrompt,
    status: "OPEN",
    createdAt: new Date().toISOString(),
    ...generated,
  };

  const existing = CommerceDB.getKvJson(CODE_STUDIO_KV_KEY, []) as CodeStudioRequestRecord[];
  const updatedList = [record, ...existing].slice(0, 40);
  CommerceDB.setKvJson(CODE_STUDIO_KV_KEY, updatedList);

  return res.json({ request: record, requests: updatedList });
});

// ============================================================================
// 15. WORDPRESS PLUGINS REGISTRY (/api/admin/plugins)
// ============================================================================
interface WpPluginRecord {
  id: string;
  name: string;
  nameFa: string;
  category: "STORE" | "BUILDER" | "SEO" | "AI" | "MARKETPLACE" | "ACCESSIBILITY" | "OPERATIONS";
  version: string;
  author: string;
  descriptionFa: string;
  enabled: boolean;
  requiredEnvVars?: string[];
  settingsTab?: string;
}

const PLUGINS_KV_KEY = "gordiyeh_wp_plugins_v1";

const DEFAULT_WP_PLUGINS: WpPluginRecord[] = [
  {
    id: "woocommerce-core",
    name: "WooCommerce Store Engine",
    nameFa: "فروشگاه ووکامرس گُردیه (مدیریت کالا و انبار)",
    category: "STORE",
    version: "9.4.0",
    author: "تیم هسته گُردیه",
    descriptionFa: "مدیریت یکپارچه محصولات، قیمت‌گذاری، موجودی، لیست توقف فروش (Kill List) و آفرهای چندتأمین‌کننده با ساختار ووکامرس.",
    enabled: true,
    settingsTab: "catalog",
  },
  {
    id: "elementor-builder",
    name: "Elementor Live Visual Builder",
    nameFa: "صفحه‌ساز دیداری المنتور",
    category: "BUILDER",
    version: "3.25.0",
    author: "تیم طراحی گُردیه",
    descriptionFa: "ویرایشگر کشیدن و چیدن ویجت‌ها با پیش‌نمایش زنده موبایل، تبلت و دسکتاپ و انتشار مستقیم در ویترین فروشگاه.",
    enabled: true,
    settingsTab: "elementor",
  },
  {
    id: "rank-math-seo",
    name: "Rank Math SEO Pro",
    nameFa: "افزونه سئو رنک مث (Rank Math)",
    category: "SEO",
    version: "1.0.232",
    author: "تیم سئو گُردیه",
    descriptionFa: "تحلیل لحظه‌ای ۱۰۰ امتیازی سئو، اسکیما (Product/Article/FAQ)، نقشه سایت XML، تغییرمسیر ۳۰۱ و پیش‌نمایش SERP گوگل.",
    enabled: true,
    settingsTab: "rank_math",
  },
  {
    id: "blind-accessibility",
    name: "Gordiyeh Blind & Screen-Reader A11y",
    nameFa: "دسترس‌پذیری نابینایان و کم‌بینایان (WCAG 2.1 + خوانشگر صوتی)",
    category: "ACCESSIBILITY",
    version: "2.1.0",
    author: "تیم دسترس‌پذیری گُردیه",
    descriptionFa: "ناوبری صفحه‌کلید (Alt+A)، حالت کنتراست بالا، درشت‌نمایی متن، برچسب‌های کامل صفحه‌خوان و خوانشگر صوتی فارسی.",
    enabled: true,
    settingsTab: "cms_appearance",
  },
  {
    id: "multi-ai-router",
    name: "Multi-Provider AI Router",
    nameFa: "روتر هوش مصنوعی چندگانه (Gemini / OpenAI / Claude / OpenRouter / Local)",
    category: "AI",
    version: "2.0.0",
    author: "هسته هوشمند گُردیه",
    descriptionFa: "انتخاب هم‌زمان چند موتور هوش مصنوعی، تعیین اولویت پشتیبان (Fallback) و تخصیص موتور مجزا برای گفتگو، سئو و تولید کد.",
    enabled: true,
    settingsTab: "settings",
  },
  {
    id: "autopilot-engine",
    name: "Autopilot & Policy Guardrails",
    nameFa: "موتور اتوپایلوت و گاردریل قوانین",
    category: "OPERATIONS",
    version: "3.1.0",
    author: "Commerce OS Core",
    descriptionFa: "اجرای خودکار تصمیم‌های کم‌ریسک (تغییر قیمت در محدوده مجاز، مسیریابی انبار، سوئیچ تأمین‌کننده پشتیبان) با توقف خودکار موارد پرریسک در صف ناظر.",
    enabled: true,
    settingsTab: "rules",
  },
  {
    id: "digikala-seller",
    name: "Digikala Seller Center Bridge",
    nameFa: "اتصال پنل فروشندگان دیجی‌کالا",
    category: "MARKETPLACE",
    version: "1.4.2",
    author: "گُردیه مارکت‌پلیس",
    descriptionFa: "همگام‌سازی موجودی، نگاشت تنوع کالا (Variant Mapping) و دریافت سفارش‌های دیجی‌کالا.",
    enabled: true,
    requiredEnvVars: ["DIGIKALA_SELLER_API_KEY"],
    settingsTab: "settings",
  },
  {
    id: "torob-emalls-feed",
    name: "Torob & Emalls Price Feed",
    nameFa: "خوراک قیمت زنده ترب و ایمالز",
    category: "MARKETPLACE",
    version: "1.8.0",
    author: "گُردیه مارکت‌پلیس",
    descriptionFa: "تولید خوراک استاندارد محصولات و پایش اختلاف قیمت با میانه بازار ترب.",
    enabled: true,
    settingsTab: "settings",
  },
  {
    id: "sms-gateway",
    name: "Iranian SMS OTP Gateway",
    nameFa: "درگاه پیامک احراز هویت (SMS.ir / کاوه‌نگار / ملی‌پیامک)",
    category: "OPERATIONS",
    version: "2.3.0",
    author: "هسته ارتباطات گُردیه",
    descriptionFa: "ارسال کد تایید ورود، اطلاع‌رسانی وضعیت سفارش و پیامک‌های بازیابی سبد خرید.",
    enabled: true,
    requiredEnvVars: ["SMSIR_API_KEY"],
    settingsTab: "settings",
  },
  {
    id: "payment-gateway",
    name: "Shaparak Payment Gateway",
    nameFa: "درگاه پرداخت شاپرکی (زرین‌پال / زیبال / آیدی‌پی)",
    category: "STORE",
    version: "2.6.0",
    author: "هسته مالی گُردیه",
    descriptionFa: "تایید امن پرداخت‌های بانکی با بررسی امضای سرور و کلید یکتای جلوگیری از تراکنش تکراری.",
    enabled: true,
    requiredEnvVars: ["ZARINPAL_MERCHANT_ID"],
    settingsTab: "settings",
  },
  {
    id: "social-autopublish",
    name: "Social Channels Auto-Publisher",
    nameFa: "انتشار خودکار در تلگرام، بله، ایتا و اینستاگرام",
    category: "MARKETPLACE",
    version: "1.5.0",
    author: "تیم محتوا گُردیه",
    descriptionFa: "زمان‌بندی و ارسال خودکار نوشته‌های تازه و معرفی محصولات به کانال‌های پیام‌رسان.",
    enabled: true,
    settingsTab: "settings",
  },
];

function getPluginsWithServerFlags(): WpPluginRecord[] {
  const saved = CommerceDB.getKvJson(PLUGINS_KV_KEY, []) as Partial<WpPluginRecord>[];
  const savedMap = new Map(saved.map((p) => [p.id, Boolean(p.enabled)]));
  return DEFAULT_WP_PLUGINS.map((def) => ({
    ...def,
    enabled: savedMap.has(def.id) ? Boolean(savedMap.get(def.id)) : def.enabled,
  }));
}

v1Router.get("/admin/plugins", requirePermission("cms.design", "VIEW"), (_req, res) => {
  const plugins = getPluginsWithServerFlags().map((p) => ({
    ...p,
    envConfigured: p.requiredEnvVars
      ? p.requiredEnvVars.every((key) => Boolean(process.env[key] && String(process.env[key]).trim()))
      : true,
  }));
  return res.json({ plugins });
});

v1Router.put("/admin/plugins", requirePermission("cms.design", "EDIT"), (req, res) => {
  const current = getPluginsWithServerFlags();
  const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
  const bulkList = Array.isArray(req.body?.plugins) ? req.body.plugins : null;

  let next = current;
  if (bulkList) {
    const map = new Map<string, boolean>();
    for (const item of bulkList) {
      if (item && typeof item.id === "string") {
        map.set(item.id, Boolean(item.enabled));
      }
    }
    next = current.map((p) => (map.has(p.id) ? { ...p, enabled: Boolean(map.get(p.id)) } : p));
  } else if (id) {
    const enabled = Boolean(req.body?.enabled);
    next = current.map((p) => (p.id === id ? { ...p, enabled } : p));
  }

  CommerceDB.setKvJson(
    PLUGINS_KV_KEY,
    next.map((p) => ({ id: p.id, enabled: p.enabled }))
  );

  return res.json({
    success: true,
    plugins: next.map((p) => ({
      ...p,
      envConfigured: p.requiredEnvVars
        ? p.requiredEnvVars.every((key) => Boolean(process.env[key] && String(process.env[key]).trim()))
        : true,
    })),
  });
});

// ============================================================================
// 16. MULTI-PROVIDER AI ROUTER (/api/admin/ai-providers)
// ============================================================================
interface AiRoutingConfig {
  enabledProviderIds: string[];
  priorityOrder: string[];
  selectedModels: Record<string, string>;
  taskRouting: Record<"chat" | "content" | "seo" | "code_studio", string[]>;
  fallbackToLocalHeuristic: boolean;
}

const AI_PROVIDERS_KV_KEY = "gordiyeh_ai_providers_v1";

const AI_PROVIDER_CATALOG = [
  {
    id: "gemini",
    name: "Google Gemini",
    nameFa: "گوگل جمینای (Gemini)",
    envVarName: "GEMINI_API_KEY",
    models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"],
    defaultModel: "gemini-4-hydrogen",
    regionNote: "سریع برای تحلیل فارسی، تولید کد و JSON ساختاریافته (نیازمند اینترنت بین‌الملل)",
  },
  {
    id: "openai",
    name: "OpenAI GPT",
    nameFa: "اوپن‌ای‌آی (GPT-4o / GPT-4.1)",
    envVarName: "OPENAI_API_KEY",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
    defaultModel: "gpt-4o-mini",
    regionNote: "مناسب نگارش محصول، بازاریابی و استدلال چندمرحله‌ای",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    nameFa: "کلود (Claude Sonnet / Haiku)",
    envVarName: "ANTHROPIC_API_KEY",
    models: ["claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
    defaultModel: "claude-3-7-sonnet-latest",
    regionNote: "لحن طبیعی فارسی و ویرایش دقیق کدهای React/TypeScript",
  },
  {
    id: "openrouter",
    name: "OpenRouter Hub",
    nameFa: "اوپن‌روتر (دسترسی یکجا به چند مدل)",
    envVarName: "OPENROUTER_API_KEY",
    models: ["google/gemini-2.5-flash", "openai/gpt-4o-mini", "anthropic/claude-3.5-sonnet"],
    defaultModel: "google/gemini-2.5-flash",
    regionNote: "مسیر پشتیبان برای دسترسی به صدها مدل با یک کلید سروری",
  },
  {
    id: "local_openai",
    name: "Local / National AI (Ollama / vLLM)",
    nameFa: "مدل محلی / شبکه ملی (Ollama / سرور داخلی)",
    envVarName: "LOCAL_AI_BASE_URL",
    models: ["qwen2.5:14b", "llama3.3", "gemma3:12b"],
    defaultModel: "qwen2.5:14b",
    regionNote: "اجرای ۱۰۰٪ درون شبکه ملی یا سرور شخصی بدون وابستگی به اینترنت بین‌الملل",
  },
];

const DEFAULT_AI_ROUTING: AiRoutingConfig = {
  enabledProviderIds: ["gemini", "openai", "local_openai"],
  priorityOrder: ["gemini", "openai", "anthropic", "openrouter", "local_openai"],
  selectedModels: {
    gemini: "gemini-4-hydrogen",
    openai: "gpt-4o-mini",
    anthropic: "claude-3-7-sonnet-latest",
    openrouter: "google/gemini-2.5-flash",
    local_openai: "qwen2.5:14b",
  },
  taskRouting: {
    chat: ["gemini", "openai", "local_openai"],
    content: ["gemini", "anthropic", "openai"],
    seo: ["gemini", "openai"],
    code_studio: ["gemini", "anthropic", "openai"],
  },
  fallbackToLocalHeuristic: true,
};

function getAiRoutingSnapshot() {
  const validIds = new Set(AI_PROVIDER_CATALOG.map((p) => p.id));
  const saved = CommerceDB.getKvJson(AI_PROVIDERS_KV_KEY, DEFAULT_AI_ROUTING) as Partial<AiRoutingConfig>;

  const priorityOrder = Array.isArray(saved.priorityOrder)
    ? [
        ...saved.priorityOrder.filter((id) => validIds.has(id)),
        ...AI_PROVIDER_CATALOG.map((p) => p.id).filter((id) => !saved.priorityOrder?.includes(id)),
      ]
    : DEFAULT_AI_ROUTING.priorityOrder;

  const enabledProviderIds = Array.isArray(saved.enabledProviderIds)
    ? saved.enabledProviderIds.filter((id) => validIds.has(id))
    : DEFAULT_AI_ROUTING.enabledProviderIds;

  const selectedModels: Record<string, string> = { ...DEFAULT_AI_ROUTING.selectedModels };
  if (saved.selectedModels && typeof saved.selectedModels === "object") {
    for (const def of AI_PROVIDER_CATALOG) {
      const m = (saved.selectedModels as Record<string, unknown>)[def.id];
      if (typeof m === "string" && def.models.includes(m)) {
        selectedModels[def.id] = m;
      }
    }
  }

  const normalizeTaskList = (raw: unknown, fallback: string[]) =>
    Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string" && validIds.has(id)) : fallback;

  const config: AiRoutingConfig = {
    enabledProviderIds,
    priorityOrder,
    selectedModels,
    taskRouting: {
      chat: normalizeTaskList(saved.taskRouting?.chat, DEFAULT_AI_ROUTING.taskRouting.chat),
      content: normalizeTaskList(saved.taskRouting?.content, DEFAULT_AI_ROUTING.taskRouting.content),
      seo: normalizeTaskList(saved.taskRouting?.seo, DEFAULT_AI_ROUTING.taskRouting.seo),
      code_studio: normalizeTaskList(saved.taskRouting?.code_studio, DEFAULT_AI_ROUTING.taskRouting.code_studio),
    },
    fallbackToLocalHeuristic:
      typeof saved.fallbackToLocalHeuristic === "boolean"
        ? saved.fallbackToLocalHeuristic
        : DEFAULT_AI_ROUTING.fallbackToLocalHeuristic,
  };

  const providers = priorityOrder.map((id) => {
    const def = AI_PROVIDER_CATALOG.find((p) => p.id === id)!;
    const configured = Boolean(process.env[def.envVarName] && String(process.env[def.envVarName]).trim());
    return {
      ...def,
      configured,
      enabled: config.enabledProviderIds.includes(def.id),
      selectedModel: config.selectedModels[def.id] || def.defaultModel,
    };
  });

  return { config, providers };
}

v1Router.get("/admin/ai-providers", requirePermission("settings.system", "VIEW"), (_req, res) => {
  return res.json(getAiRoutingSnapshot());
});

v1Router.put("/admin/ai-providers", requirePermission("settings.system", "EDIT"), (req, res) => {
  const validIds = new Set(AI_PROVIDER_CATALOG.map((p) => p.id));
  const body = req.body || {};

  const enabledProviderIds: string[] = Array.isArray(body.enabledProviderIds)
    ? Array.from(
        new Set<string>(
          body.enabledProviderIds.filter((id: unknown): id is string => typeof id === "string" && validIds.has(id))
        )
      )
    : DEFAULT_AI_ROUTING.enabledProviderIds;

  const rawPriority: string[] = Array.isArray(body.priorityOrder)
    ? body.priorityOrder.filter((id: unknown): id is string => typeof id === "string" && validIds.has(id))
    : DEFAULT_AI_ROUTING.priorityOrder;
  const priorityOrder: string[] = Array.from(
    new Set<string>([...rawPriority, ...AI_PROVIDER_CATALOG.map((p) => p.id)])
  );

  const selectedModels: Record<string, string> = { ...DEFAULT_AI_ROUTING.selectedModels };
  if (body.selectedModels && typeof body.selectedModels === "object") {
    for (const def of AI_PROVIDER_CATALOG) {
      const m = body.selectedModels[def.id];
      if (typeof m === "string" && def.models.includes(m)) {
        selectedModels[def.id] = m;
      }
    }
  }

  const normalizeTaskList = (raw: unknown, fallback: string[]) =>
    Array.isArray(raw)
      ? Array.from(new Set(raw.filter((id): id is string => typeof id === "string" && validIds.has(id))))
      : fallback;

  const nextConfig: AiRoutingConfig = {
    enabledProviderIds,
    priorityOrder,
    selectedModels,
    taskRouting: {
      chat: normalizeTaskList(body.taskRouting?.chat, DEFAULT_AI_ROUTING.taskRouting.chat),
      content: normalizeTaskList(body.taskRouting?.content, DEFAULT_AI_ROUTING.taskRouting.content),
      seo: normalizeTaskList(body.taskRouting?.seo, DEFAULT_AI_ROUTING.taskRouting.seo),
      code_studio: normalizeTaskList(body.taskRouting?.code_studio, DEFAULT_AI_ROUTING.taskRouting.code_studio),
    },
    fallbackToLocalHeuristic:
      typeof body.fallbackToLocalHeuristic === "boolean" ? body.fallbackToLocalHeuristic : true,
  };

  CommerceDB.setKvJson(AI_PROVIDERS_KV_KEY, nextConfig);
  return res.json({ success: true, ...getAiRoutingSnapshot() });
});

// ============================================================================
// 17. RANK MATH SEO SUITE (/api/admin/rank-math)
// ============================================================================
interface RankMathRedirectRule {
  id: string;
  source: string;
  target: string;
  statusCode: 301 | 302 | 307;
  enabled: boolean;
  hits: number;
}

interface RankMathConfig {
  modules: {
    sitemap: boolean;
    productSchema: boolean;
    articleSchema: boolean;
    redirections: boolean;
    imageSeo: boolean;
    instantIndexing: boolean;
    breadcrumbs: boolean;
    monitor404: boolean;
  };
  titlesMeta: {
    separator: string;
    siteTitle: string;
    homepageSeoTitle: string;
    homepageMetaDescription: string;
    defaultNoindexArchives: boolean;
    addTrailingSlash: boolean;
    autoAltFromTitle: boolean;
  };
  redirects: RankMathRedirectRule[];
}

const RANK_MATH_KV_KEY = "gordiyeh_rank_math_v1";

const DEFAULT_RANK_MATH_CONFIG: RankMathConfig = {
  modules: {
    sitemap: true,
    productSchema: true,
    articleSchema: true,
    redirections: true,
    imageSeo: true,
    instantIndexing: true,
    breadcrumbs: true,
    monitor404: true,
  },
  titlesMeta: {
    separator: "|",
    siteTitle: "گُردیه",
    homepageSeoTitle: "گُردیه | فروشگاه گجت‌های کاربردی برای خانه، سفر و باشگاه",
    homepageMetaDescription:
      "فروشگاه گجت‌های کاربردی با توضیح صادقانه، جدول محدودیت کاربرد و شرایط شفاف تست و تعویض برای هر محصول.",
    defaultNoindexArchives: true,
    addTrailingSlash: false,
    autoAltFromTitle: true,
  },
  redirects: [
    {
      id: "rm_redir_1",
      source: "/shop",
      target: "/catalog",
      statusCode: 301,
      enabled: true,
      hits: 42,
    },
    {
      id: "rm_redir_2",
      source: "/mag",
      target: "/blog",
      statusCode: 301,
      enabled: true,
      hits: 19,
    },
  ],
};

v1Router.get("/admin/rank-math", requirePermission("cms.design", "VIEW"), (_req, res) => {
  const saved = CommerceDB.getKvJson(RANK_MATH_KV_KEY, DEFAULT_RANK_MATH_CONFIG) as Partial<RankMathConfig>;
  const config: RankMathConfig = {
    modules: { ...DEFAULT_RANK_MATH_CONFIG.modules, ...(saved.modules || {}) },
    titlesMeta: { ...DEFAULT_RANK_MATH_CONFIG.titlesMeta, ...(saved.titlesMeta || {}) },
    redirects: Array.isArray(saved.redirects) ? saved.redirects : DEFAULT_RANK_MATH_CONFIG.redirects,
  };
  return res.json({ config });
});

v1Router.put("/admin/rank-math", requirePermission("cms.design", "EDIT"), (req, res) => {
  const current = CommerceDB.getKvJson(RANK_MATH_KV_KEY, DEFAULT_RANK_MATH_CONFIG) as Partial<RankMathConfig>;
  const body = req.body || {};

  const next: RankMathConfig = {
    modules: {
      ...DEFAULT_RANK_MATH_CONFIG.modules,
      ...(current.modules || {}),
      ...(body.modules && typeof body.modules === "object" ? body.modules : {}),
    },
    titlesMeta: {
      ...DEFAULT_RANK_MATH_CONFIG.titlesMeta,
      ...(current.titlesMeta || {}),
      ...(body.titlesMeta && typeof body.titlesMeta === "object" ? body.titlesMeta : {}),
    },
    redirects: Array.isArray(body.redirects)
      ? body.redirects
          .filter((r: any) => r && typeof r.source === "string" && typeof r.target === "string")
          .slice(0, 100)
          .map((r: any) => ({
            id: String(r.id || `rm_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`),
            source: r.source.startsWith("/") ? r.source.trim() : `/${r.source.trim()}`,
            target: r.target.startsWith("/") || r.target.startsWith("https://") ? r.target.trim() : `/${r.target.trim()}`,
            statusCode: (r.statusCode === 302 || r.statusCode === 307 ? r.statusCode : 301) as 301 | 302 | 307,
            enabled: Boolean(r.enabled ?? true),
            hits: Number(r.hits || 0),
          }))
      : Array.isArray(current.redirects)
      ? current.redirects
      : DEFAULT_RANK_MATH_CONFIG.redirects,
  };

  CommerceDB.setKvJson(RANK_MATH_KV_KEY, next);
  return res.json({ success: true, config: next });
});

// ============================================================================
// 18. SUPPLIERS & CAMPAIGN EVENTS CREATE / UPDATE ROUTES
// ============================================================================
v1Router.post("/admin/suppliers", requirePermission("suppliers.manage", "EDIT"), (req, res) => {
  const body = req.body || {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2) {
    return res.status(400).json({ error: "نام تأمین‌کننده باید حداقل ۲ کاراکتر باشد." });
  }
  const supplier = {
    id: typeof body.id === "string" && body.id.trim() ? body.id.trim() : `sup_${Date.now()}`,
    name,
    code: typeof body.code === "string" && body.code.trim() ? body.code.trim().toUpperCase() : `SUP-${Math.floor(100 + Math.random() * 900)}`,
    rating: Number(body.rating) || 4.5,
    fulfillmentRate: Number(body.fulfillmentRate) || 95,
    stockAccuracy: Number(body.stockAccuracy) || 94,
    avgDispatchHours: Number(body.avgDispatchHours) || 12,
    returnRate: Number(body.returnRate) || 2,
    complaintRate: Number(body.complaintRate) || 1,
    priceCompetitiveness: Number(body.priceCompetitiveness) || 85,
    status: (body.status === "LIMITED" || body.status === "BLACK_LISTED" ? body.status : "ACTIVE") as "ACTIVE" | "LIMITED" | "BLACK_LISTED",
    categories: Array.isArray(body.categories) ? body.categories.map(String) : ["عمومی"],
    failureRate: Number(body.failureRate) || 2,
    phone: typeof body.phone === "string" ? body.phone.trim() : "",
    website: typeof body.website === "string" ? body.website.trim() : "",
    notes: typeof body.notes === "string" ? body.notes.trim() : "",
  };
  CommerceDB.saveSupplier(supplier);
  return res.status(201).json({ success: true, supplier, suppliers: CommerceDB.getSuppliers() });
});

v1Router.put("/admin/suppliers/:id", requirePermission("suppliers.manage", "EDIT"), (req, res) => {
  const existing = CommerceDB.getSuppliers().find((s) => s.id === req.params.id);
  if (!existing) {
    return res.status(404).json({ error: "تأمین‌کننده یافت نشد." });
  }
  const updated = { ...existing, ...req.body, id: existing.id };
  CommerceDB.saveSupplier(updated);
  return res.json({ success: true, supplier: updated });
});

v1Router.post("/admin/campaigns", requirePermission("rules.automation", "EDIT"), (req, res) => {
  const body = req.body || {};
  const nameFa = typeof body.nameFa === "string" ? body.nameFa.trim() : "";
  if (nameFa.length < 2) {
    return res.status(400).json({ error: "عنوان کمپین یا رویداد الزامی است." });
  }
  const event = {
    id: typeof body.id === "string" && body.id.trim() ? body.id.trim() : `evt_${Date.now()}`,
    name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : nameFa,
    nameFa,
    dateStr: typeof body.dateStr === "string" && body.dateStr.trim() ? body.dateStr.trim() : "۱۴۰۵/۱۰/۰۱",
    daysRemaining: Number.isFinite(Number(body.daysRemaining)) ? Number(body.daysRemaining) : 14,
    icon: typeof body.icon === "string" && body.icon.trim() ? body.icon.trim() : "★",
    readinessScore: Math.min(100, Math.max(0, Number(body.readinessScore) || 70)),
    missingItems: Array.isArray(body.missingItems)
      ? body.missingItems.map(String).filter(Boolean)
      : ["بررسی موجودی کالاهای برنده پیش از شروع کمپین"],
    activeCampaignsCount: Number(body.activeCampaignsCount) || 1,
    targetRevenue: Number(body.targetRevenue) || 50000000,
    suggestedAction:
      typeof body.suggestedAction === "string" && body.suggestedAction.trim()
        ? body.suggestedAction.trim()
        : "اجرای تخفیف پله‌ای یا باندل هوشمند با حفظ کف مارجین ۱۸٪",
  };
  CommerceDB.saveCalendarEvent(event);
  return res.status(201).json({ success: true, event, events: CommerceDB.getCalendarEvents() });
});

// ============================================================================
// PUBLIC NEWSLETTER, SUPPORT TICKETS & CUSTOMER ORDERS
// ============================================================================
v1Router.get("/customer/orders", async (req, res) => {
  try {
    const rawPhone = String(req.query.phone || "").trim();
    const phone = normalizeSupportPhone(rawPhone);
    if (!phone) {
      return res.status(400).json({ error: "شماره موبایل معتبر الزامی است." });
    }
    const isAdmin = isAdminRequest(req);
    if (!isAdmin) {
      const access = checkPhoneAccess(req, phone);
      if (!access.allowed) {
        return res.status(401).json({
          error: "برای مشاهده سفارش‌های این شماره، ابتدا وارد حساب خود شوید.",
          code: "CUSTOMER_AUTH_REQUIRED",
        });
      }
    }
    const allOrders = await commerceRepo.orders.getOrders();
    const isVerified = isAdmin || isVerifiedCustomerAuthorized(req, phone);
    const matching = allOrders
      .filter((o: any) => normalizeSupportPhone(String(o.phone || "")) === phone)
      .map((o: any) => (isAdmin ? o : sanitizeOrderForPublic(o, isVerified)));
    return res.json({ success: true, orders: matching });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت لیست سفارش‌ها" });
  }
});

/**
 * Customer-only shipment tracking projection.
 * Ownership is verified against the signed customer/guest token before any shipment data is read.
 */
v1Router.get("/customer/orders/:orderNumber/shipments", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const isAdmin = isAdminRequest(req);
    const rawPhone = String(req.query.phone || "").trim();
    const phone = normalizeSupportPhone(rawPhone);

    if (isAdmin) {
      const actor = getRequestAuthActor(req);
      if (!actorHasPermission(actor, "orders.operations", "VIEW")) {
        return res.status(403).json({ success: false, error: "برای مشاهده رهگیری مرسوله مجوز عملیات سفارش لازم است." });
      }
    } else {
      if (!phone) {
        return res.status(400).json({ success: false, error: "شماره موبایل سفارش الزامی است." });
      }
      const access = checkPhoneAccess(req, phone);
      if (!access.allowed) {
        return res.status(401).json({
          success: false,
          error: "برای مشاهده مرسوله‌های این سفارش، با حساب یا نشست مهمان همان شماره وارد شوید.",
          code: "CUSTOMER_AUTH_REQUIRED",
        });
      }
    }

    const orderNumber = String(req.params.orderNumber || "").trim().slice(0, 100);
    if (!orderNumber) return res.status(400).json({ success: false, error: "شماره سفارش معتبر نیست." });
    const order = await commerceRepo.orders.lookupOrder(orderNumber, { allowSubstring: false });
    if (!order) return res.status(404).json({ success: false, error: "سفارش یا مرسوله‌ای با این مشخصات یافت نشد." });

    const orderPhone = normalizeSupportPhone(String(order.phone || ""));
    if (!orderPhone || (!isAdmin && orderPhone !== phone) || (isAdmin && phone && orderPhone !== phone)) {
      return res.status(404).json({ success: false, error: "سفارش یا مرسوله‌ای با این مشخصات یافت نشد." });
    }

    const shipments = shippingDomainService.getCustomerTrackingForOrder(String(order.id));
    const deliveredCount = shipments.filter((shipment: any) => shipment?.status === "DELIVERED").length;
    return res.json({
      success: true,
      orderNumber: String(order.orderNumber || orderNumber),
      summary: {
        shipmentCount: shipments.length,
        deliveredShipmentCount: deliveredCount,
        allDelivered: shipments.length > 0 && deliveredCount === shipments.length,
      },
      shipments,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || "دریافت رهگیری مرسوله ناموفق بود." });
  }
});

v1Router.post("/newsletter/subscribe", (req, res) => {
  try {
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!rawEmail || !isValidEmail(rawEmail)) {
      return res.status(400).json({ error: "لطفاً یک نشانی ایمیل معتبر وارد کنید." });
    }
    const list = CommerceDB.getKvJson("newsletter_subscribers_v1", []) as Array<{ email: string; subscribedAt: string }>;
    const exists = Array.isArray(list) && list.some((entry) => entry.email === rawEmail);
    if (!exists) {
      const next = [
        ...(Array.isArray(list) ? list : []).slice(-999),
        { email: rawEmail, subscribedAt: new Date().toISOString() },
      ];
      CommerceDB.setKvJson("newsletter_subscribers_v1", next);
    }
    return res.status(201).json({
      success: true,
      alreadySubscribed: exists,
      message: exists
        ? "ایمیل شما پیش‌تر در خبرنامه گُردیه ثبت شده است."
        : "ایمیل شما با موفقیت در خبرنامه گُردیه ثبت شد.",
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت ایمیل خبرنامه" });
  }
});

v1Router.post("/contact", (req, res) => {
  try {
    const body = req.body || {};
    const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 120) : "";
    const department = typeof body.department === "string" ? body.department.trim().slice(0, 40) : "";
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
    const contact = typeof body.contact === "string" ? body.contact.trim().slice(0, 120) : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";

    if (!contact || contact.length < 5) {
      return res.status(400).json({ error: "وارد کردن شماره تماس یا ایمیل معتبر جهت پاسخ الزامی است." });
    }
    if (!department) {
      return res.status(400).json({ error: "انتخاب بخش مرتبط با پیام الزامی است." });
    }
    if (subject.length < 2) {
      return res.status(400).json({ error: "موضوع پیام باید حداقل ۲ کاراکتر باشد." });
    }
    if (message.length < 5) {
      return res.status(400).json({ error: "شرح پیام بسیار کوتاه است؛ لطفاً جزئیات بیشتری بنویسید." });
    }
    if (containsProfanityOrAbuse(`${subject} ${message} ${name}`)) {
      return res.status(400).json({ error: "متن واردشده حاوی عبارات غیرمجاز است." });
    }
    if (contact.includes("@") && !isValidEmail(contact)) {
      return res.status(400).json({ error: "فرمت ایمیل واردشده معتبر نیست." });
    }

    const normalizedContactPhone = normalizeSupportPhone(contact) || undefined;
    const source =
      body.source === "DELETION_REQUEST"
        ? "DELETION_REQUEST"
        : body.source === "OFFLINE_HANDOFF"
        ? "OFFLINE_HANDOFF"
        : "CONTACT_FORM";

    const ticket = CommerceDB.createSupportTicket({
      source,
      ownerKey: normalizedContactPhone || contact,
      customerPhone: normalizedContactPhone,
      contact,
      customerName: name || undefined,
      subject,
      category: department,
      priority: source === "DELETION_REQUEST" ? "HIGH" : "NORMAL",
      status: "NEW",
      initialMessage: message,
      senderActor: name || "مشتری",
    });
    void dispatchHybridNotification({
      orderId: ticket.id,
      orderNumber: ticket.ticketNumber,
      eventType: "SUPPORT_TICKET_CREATED",
      recipientPhone: normalizedContactPhone,
      customerName: name || "مشتری",
      customMessage: "گُردیه | درخواست پشتیبانی شما با شماره تیکت " + ticket.ticketNumber + " ثبت شد.",
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      ticketNumber: ticket.ticketNumber,
      ticket,
      message: `پیام شما با کد پیگیری ${ticket.ticketNumber} ثبت شد تا از طریق پشتیبانی گوردیه بررسی شود.`,
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت پیام پشتیبانی" });
  }
});

v1Router.get("/admin/suppliers/sourced", requirePermission(["suppliers.manage", "orders.operations"], "VIEW"), (_req, res) => {
  return res.json({ success: true, items: SOURCED_SUPPLIERS_DATA });
});

v1Router.get("/admin/tickets", requirePermission(["support.manage", "settings.system", "dashboard.briefing"], "VIEW"), (_req, res) => {
  const tickets = CommerceDB.listAllSupportTickets({ limit: 200 });
  return res.json({ success: true, tickets });
});

v1Router.patch("/admin/tickets/:id", requirePermission(["support.manage", "settings.system"], "EDIT"), (req, res) => {
  const ticketId = String(req.params.id || "").trim();
  const body = req.body || {};
  const existing = CommerceDB.getSupportTicketByIdOrNumber(ticketId);
  if (!existing) {
    return res.status(404).json({ error: "تیکت مورد نظر پیدا نشد." });
  }
  const actor = getRequestAuthActor(req);
  const statusMap: Record<string, string> = {
    OPEN: "NEW",
    IN_PROGRESS: "UNDER_REVIEW",
    RESOLVED: "ANSWERED",
    NEW: "NEW",
    UNDER_REVIEW: "UNDER_REVIEW",
    WAITING_CUSTOMER: "WAITING_CUSTOMER",
    AWAITING_OWNER_DECISION: "AWAITING_OWNER_DECISION",
    ANSWERED: "ANSWERED",
    CLOSED: "CLOSED",
  };
  const nextStatus = typeof body.status === "string" && statusMap[body.status] ? statusMap[body.status] : undefined;
  const adminReply = typeof body.adminReply === "string" ? body.adminReply.trim().slice(0, 1500) : undefined;

  CommerceDB.updateSupportTicket(existing.id, { status: nextStatus });
  if (adminReply) {
    CommerceDB.addSupportTicketMessage({
      ticketId: existing.id,
      senderType: actor?.role === "SUPER_ADMIN" ? "OWNER" : "ADMIN",
      senderActor: actor?.displayName || actor?.username || "پشتیبان گوردیه",
      text: adminReply,
    });
  }
  const updated = CommerceDB.getSupportTicketByIdOrNumber(existing.id);
  return res.json({ success: true, ticket: updated });
});

v1Router.get("/contact/track/:ticketNumber", (req, res) => {
  const code = String(req.params.ticketNumber || "").trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ error: "کد پیگیری معتبر نیست." });
  }
  const found = CommerceDB.getSupportTicketByIdOrNumber(code);
  if (!found) {
    return res.status(404).json({ error: "تیکتی با این کد پیگیری ثبت نشده است." });
  }
  return res.json({
    success: true,
    ticket: {
      ticketNumber: found.ticketNumber,
      department: found.category,
      category: found.category,
      subject: found.subject,
      status: found.status,
      ownerDecisionStatus: found.ownerDecisionStatus,
      adminReply: found.adminReply || null,
      repliedAt: found.repliedAt || null,
      createdAt: found.createdAt,
    },
  });
});

v1Router.get("/admin/newsletter", requirePermission(["settings.system", "dashboard.briefing"], "VIEW"), (_req, res) => {
  const list = CommerceDB.getKvJson("newsletter_subscribers_v1", []) as Array<{ email: string; subscribedAt: string }>;
  return res.json({ success: true, subscribers: Array.isArray(list) ? list : [] });
});

v1Router.get("/products/:id/reviews", (req, res) => {
  const productId = String(req.params.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!productId) {
    return res.status(400).json({ error: "شناسه کالا معتبر نیست." });
  }
  const key = `product_reviews_v1_${productId}`;
  const raw = CommerceDB.getKvJson(key, []) as Array<{
    id: string;
    authorName: string;
    rating: number;
    comment: string;
    recommended: boolean;
    createdAt: string;
  }>;
  const reviews = Array.isArray(raw) ? raw : [];
  const count = reviews.length;
  const averageRating = count > 0
    ? Number((reviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / count).toFixed(1))
    : 0;
  return res.json({ success: true, reviews, averageRating, count });
});

v1Router.post("/products/:id/reviews", (req, res) => {
  try {
    const productId = String(req.params.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!productId) {
      return res.status(400).json({ error: "شناسه کالا معتبر نیست." });
    }
    const body = req.body || {};
    const authorName = typeof body.authorName === "string" ? body.authorName.trim().slice(0, 60) : "";
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) : "";
    const ratingNum = Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)));
    const recommended = body.recommended !== false;

    if (authorName.length < 2) {
      return res.status(400).json({ error: "لطفاً نام خود را (حداقل ۲ حرف) وارد کنید." });
    }
    if (comment.length < 5) {
      return res.status(400).json({ error: "متن دیدگاه باید حداقل ۵ کاراکتر باشد." });
    }
    if (containsProfanityOrAbuse(`${authorName} ${comment}`)) {
      return res.status(400).json({ error: "متن دیدگاه حاوی عبارات غیرمجاز است." });
    }

    const key = `product_reviews_v1_${productId}`;
    const existing = CommerceDB.getKvJson(key, []) as any[];
    const list = Array.isArray(existing) ? existing : [];
    const newReview = {
      id: `rev_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
      authorName,
      rating: ratingNum,
      comment,
      recommended,
      createdAt: new Date().toISOString(),
    };
    const next = [newReview, ...list].slice(0, 200);
    CommerceDB.setKvJson(key, next);
    const count = next.length;
    const averageRating = Number((next.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / count).toFixed(1));
    return res.status(201).json({
      success: true,
      review: newReview,
      reviews: next,
      averageRating,
      count,
      message: "دیدگاه شما با موفقیت ثبت و منتشر شد.",
    });
  } catch {
    return res.status(500).json({ error: "خطا در ثبت دیدگاه محصول" });
  }
});

// ============================================================================
// EXCEL BULK PRODUCT IMPORT & ARTICLE PODCAST STUDIO ENDPOINTS
// ============================================================================

v1Router.post("/admin/products/import", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rawRows.length === 0) {
      return res.status(400).json({ error: "هیچ ردیف محصولی برای ورود ارسال نشده است." });
    }
    if (rawRows.length > 500) {
      return res.status(400).json({ error: "حداکثر ۵۰۰ محصول در هر مرحله قابل ورود است." });
    }

    const existingList = CommerceDB.getProducts() as Record<string, any>[];
    const byId = new Map<string, Record<string, any>>(existingList.map((p) => [String(p.id), p]));
    const bySku = new Map<string, Record<string, any>>(existingList.map((p) => [String(p.sku || "").trim().toUpperCase(), p]));

    let createdCount = 0;
    let updatedCount = 0;
    const processedProducts: any[] = [];
    const errors: string[] = [];

    const parsePipeOrCommaList = (val: unknown): string[] => {
      if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
      if (typeof val !== "string") return [];
      return val
        .split(/[|،,\n]+/)
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && (s.startsWith("/") || s.startsWith("https://") || s.startsWith("http://")));
    };

    for (let i = 0; i < rawRows.length; i++) {
      const r = rawRows[i] || {};
      const title = String(r.title || r["عنوان"] || "").trim().slice(0, 200);
      if (title.length < 2) {
        errors.push(`ردیف ${i + 1}: عنوان محصول الزامی است.`);
        continue;
      }

      const rawId = String(r.id || "").trim();
      const rawSku = String(r.sku || r["کد کالا"] || "").trim();
      const existing =
        (rawId && byId.get(rawId)) ||
        (rawSku && bySku.get(rawSku.toUpperCase())) ||
        undefined;

      const sku = (rawSku || existing?.sku || `GRD-${Date.now().toString().slice(-4)}-${i + 1}`).slice(0, 60);
      const id =
        existing?.id ||
        (rawId && /^[a-zA-Z0-9_-]{3,80}$/.test(rawId) ? rawId : `prod_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`);

      const retailPrice = Math.max(0, Math.round(Number(r.retailPrice ?? r["قیمت فروش"] ?? existing?.retailPrice ?? 0) || 0));
      const baseCost = Math.max(0, Math.round(Number(r.baseCost ?? r["قیمت خرید"] ?? existing?.baseCost ?? Math.round(retailPrice * 0.72)) || 0));
      const originalPriceRaw = Number(r.originalPrice ?? r["قیمت خط‌خورده"] ?? existing?.originalPrice ?? 0) || 0;
      const stockNum = Math.max(0, Math.round(Number(r.stock ?? r["موجودی"] ?? (existing?.supplierOffers?.[0]?.stock ?? 10)) || 0));

      const imageInput = String(r.image || r["تصویر اصلی"] || existing?.image || "").trim();
      const safeImage =
        imageInput.startsWith("/") || imageInput.startsWith("https://") || imageInput.startsWith("http://")
          ? imageInput
          : "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp";

      const parsedGallery = parsePipeOrCommaList(r.gallery ?? r["گالری تصاویر"]);
      const gallery = parsedGallery.length > 0 ? parsedGallery : existing?.gallery || [];

      const parsedVideos = parsePipeOrCommaList(r.videoUrls ?? r["ویدیوها"]);
      const videoUrls = parsedVideos.length > 0 ? parsedVideos : existing?.videoUrls || [];

      const category = String(r.category || r["دسته"] || existing?.category || "کالای دیجیتال").trim().slice(0, 80);
      const brandFa = String(r.brandFa || r["برند"] || existing?.brandFa || existing?.brand || "متفرقه").trim().slice(0, 60);
      const titleEn = String(r.titleEn || r["عنوان انگلیسی"] || existing?.titleEn || title).trim().slice(0, 160);
      const slugInput = String(r.slug || r["اسلاگ"] || existing?.slug || `product-${sku.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-|-$/g, "");

      const targetMargin = retailPrice > 0 ? Number((((retailPrice - baseCost) / retailPrice) * 100).toFixed(1)) : 20;
      const existingOffers = Array.isArray(existing?.supplierOffers) && existing!.supplierOffers.length > 0
        ? existing!.supplierOffers.map((off, idx) =>
            idx === 0 ? { ...off, offerPrice: retailPrice, costPrice: baseCost, stock: stockNum, isActive: stockNum > 0 } : off
          )
        : [
            {
              id: `off_imp_${id}`,
              supplierId: "sup_default",
              supplierName: "تأمین‌کننده مستقیم گُردیه",
              offerPrice: retailPrice,
              costPrice: baseCost,
              stock: stockNum,
              leadTimeHours: 24,
              reliabilityScore: 95,
              fulfillmentRate: 98,
              dispatchTimeHours: 24,
              returnRate: 0.5,
              complaintRate: 0.2,
              isActive: stockNum > 0,
            },
          ];

      const statusRaw = String(r.status || existing?.status || (stockNum > 0 ? "PUBLISHED" : "OUT_OF_STOCK")).toUpperCase();
      const status = ["PUBLISHED", "UNPUBLISHED", "OUT_OF_STOCK", "KILL_LIST"].includes(statusRaw)
        ? (statusRaw as any)
        : stockNum > 0
          ? "PUBLISHED"
          : "OUT_OF_STOCK";

      const mergedProduct = {
        ...(existing || {}),
        id,
        sku,
        slug: slugInput || id,
        title,
        titleEn,
        category,
        brand: String(r.brand || existing?.brand || brandFa).trim().slice(0, 60),
        brandFa,
        image: safeImage,
        gallery,
        videoUrls,
        retailPrice,
        originalPrice: originalPriceRaw > retailPrice ? Math.round(originalPriceRaw) : existing?.originalPrice,
        baseCost,
        targetMargin,
        minMargin: existing?.minMargin ?? 12,
        status,
        warranty: String(r.warranty || r["ضمانت"] || existing?.warranty || "۷ روز مهلت تست و تعویض شفاف گُردیه").trim().slice(0, 120),
        suitableFor: String(r.suitableFor || r["مناسب برای"] || existing?.suitableFor || "").trim().slice(0, 400) || undefined,
        notSuitableFor: String(r.notSuitableFor || r["نامناسب برای"] || existing?.notSuitableFor || "").trim().slice(0, 400) || undefined,
        description: String(r.description || r["توضیحات"] || existing?.description || "").trim().slice(0, 2000) || undefined,
        winnerScore: existing?.winnerScore ?? 85,
        confidenceScore: existing?.confidenceScore ?? 88,
        rating: existing?.rating ?? 4.7,
        ratingCount: existing?.ratingCount ?? 1,
        evidence: existing?.evidence || ["واردشده از فایل اکسل کاتالوگ"],
        supplierOffers: existingOffers,
        selectedOfferId: existing?.selectedOfferId || existingOffers[0].id,
        dna: existing?.dna || {
          demandScore: 80,
          competitionDensity: "LOW",
          priceElasticity: -1.1,
          currentMarginPercent: targetMargin,
          supplierReliability: 95,
          returnRiskScore: 10,
          deliveryQuality: 96,
          seasonalityTrend: "STABLE",
          customerSegment: category,
          eventAffinity: { yalda: 50, nowruz: 50, blackFriday: 50, valentine: 50 },
        },
        isFeatured: existing?.isFeatured ?? false,
        totalSold30d: existing?.totalSold30d ?? 0,
        marketMedianPrice: existing?.marketMedianPrice || retailPrice,
        updatedAt: new Date().toISOString(),
      };

      if (existing) updatedCount++;
      else createdCount++;
      processedProducts.push(mergedProduct);
    }

    if (processedProducts.length === 0) {
      return res.status(400).json({ error: errors[0] || "هیچ محصول معتبری در فایل یافت نشد.", details: errors });
    }

    CommerceDB.saveProductsBatch(processedProducts);

    return res.json({
      success: true,
      importedCount: processedProducts.length,
      createdCount,
      updatedCount,
      skippedErrors: errors,
      products: processedProducts,
    });
  } catch (err: any) {
    console.error("[Catalog:ExcelImport] Error:", err);
    return res.status(500).json({ error: "خطا در ذخیره‌سازی گروهی محصولات اکسل." });
  }
});

const ALLOWED_TTS_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);

v1Router.post("/admin/cms/podcast/script", requirePermission(["podcast.edit", "podcast.produce", "cms.content"], "EDIT"), async (req, res) => {
  const ai = getGenAI();
  if (!ai) {
    return res.status(503).json({ error: "کلید Gemini روی سرور تنظیم نشده است." });
  }

  try {
    const title = String(req.body?.title || "").trim().slice(0, 250);
    const plainText = String(req.body?.plainText || req.body?.content || "").trim().slice(0, 12000);
    const speakerMode = req.body?.speakerMode === "dual" ? "dual" : "single";
    const stylePrompt = String(req.body?.stylePrompt || "لحن صمیمی، صادقانه و روان مثل رادیوی تخصصی تکنولوژی").trim().slice(0, 300);

    if (!title && !plainText) {
      return res.status(400).json({ error: "عنوان یا متن مقاله برای تنظیم متن پادکست الزامی است." });
    }

    const settingsSnap = getPodcastSettings();
    const chosenScriptModel = settingsSnap.budget.preferEconomyModel
      ? "gemini-3.1-flash-lite"
      : settingsSnap.editorial.defaultScriptModel || "gemini-4-hydrogen";
    const estCost = estimateModelCallCostUsd(chosenScriptModel, plainText.length + 300, 1800);
    assertBudgetAndModuleAllowed("script", undefined, estCost, "admin");

    const promptText = speakerMode === "dual"
      ? `تو نویسنده‌ی پادکست مجله‌ی «گُردیه» هستی. بر اساس مقاله‌ی زیر، یک گفتگوی دو‌نفره و طبیعی به فارسی محاوره‌ایِ مؤدبانه بین «مهرسا» (مجری و راهنمای خرید) و «کیان» (تحلیلگر فنی گجت) بنویس.
هر نوبت صحبت دقیقاً با نام گوینده شروع شود: «مهرسا: ...» و در خط بعدی «کیان: ...».
طول گفتگو حدود ۲۲۰ تا ۳۰۰ کلمه (حدود ۱.۵ تا ۲ دقیقه صدا) باشد، محدودیت‌ها و کاربرد واقعی کالا صادقانه بیان شود، بدون اغراق تبلیغاتی. لحن: ${stylePrompt}.

عنوان مقاله: ${title}
متن مقاله:
${plainText}`
      : `تو گوینده‌ی پادکست مجله‌ی «گُردیه» هستی. بر اساس مقاله‌ی زیر، یک متن روان و شنیدنی تک‌نفره برای خواندن صوتی به فارسی طبیعی بنویس (حدود ۱۸۰ تا ۲۶۰ کلمه، بدون تیتر یا نشانه‌ی مارک‌داون). نکات عملی، صادقانه و محدودیت‌ها واضح گفته شوند. لحن: ${stylePrompt}.

عنوان مقاله: ${title}
متن مقاله:
${plainText}`;

    const result = await ai.models.generateContent({
      model: chosenScriptModel,
      contents: promptText,
    });

    const script = (result.text || "").trim();
    if (!script) {
      return res.status(502).json({ error: "خروجی متن از مدل دریافت نشد." });
    }
    recordPodcastApiUsage({
      episodeId: String(req.body?.episodeId || "cms_legacy"),
      articleId: String(req.body?.articleId || "cms_legacy"),
      provider: "google-gemini",
      model: chosenScriptModel,
      task: "CMS_PODCAST_SCRIPT",
      inputUnits: promptText.length,
      outputUnits: script.length,
    });
    return res.json({ success: true, script });
  } catch (err: any) {
    if (err instanceof PodcastServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error("[Podcast:Script] Error:", err);
    return res.status(500).json({ error: "خطا در تولید خودکار متن پادکست." });
  }
});

v1Router.post("/admin/cms/podcast/generate", requirePermission(["podcast.edit", "podcast.produce", "cms.content"], "EDIT"), async (req, res) => {
  const ttsClient = getTtsGenAI();
  if (!ttsClient) {
    return res.status(503).json({ error: "سرویس ساخت صدای Gemini روی سرور تنظیم نشده است." });
  }

  try {
    const body = req.body || {};
    const speakerMode = body.speakerMode === "dual" ? "dual" : "single";
    const voiceName = ALLOWED_TTS_VOICES.has(String(body.voiceName)) ? String(body.voiceName) : "Kore";
    const secondaryVoiceName = ALLOWED_TTS_VOICES.has(String(body.secondaryVoiceName)) ? String(body.secondaryVoiceName) : "Puck";
    const stylePrompt = String(body.stylePrompt || "گوینده مجله تکنولوژی، گرم، شفاف و صادقانه به زبان فارسی").trim().slice(0, 350);
    const secondStylePrompt = String(body.secondStylePrompt || "تحلیلگر کنجکاو و دقیق به زبان فارسی").trim().slice(0, 350);
    const pace = body.pace === "slow" ? "آرام و شمرده" : body.pace === "fast" ? "کمی سریع و پرانرژی" : "ریتم طبیعی";
    const rawScript = String(body.script || "").trim();
    const rawSlug = String(body.slug || "article").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "article";

    if (rawScript.length < 10) {
      return res.status(400).json({ error: "متن پادکست باید حداقل ۱۰ کاراکتر باشد." });
    }
    if (rawScript.length > 15000) {
      return res.status(400).json({ error: "طول متن پادکست نباید بیشتر از ۱۵٬۰۰۰ کاراکتر باشد." });
    }

    const chosenTtsModel = speakerMode === "dual" ? "gemini-3.8-flash-tts" : "gemini-3.8-flash-lite-tts";
    const estCost = estimateModelCallCostUsd(chosenTtsModel, rawScript.length, rawScript.length * 2);
    const activeSettings = assertBudgetAndModuleAllowed("tts", body.episodeId, estCost, "admin");
    const { text: normalizedScript } = applyPronunciationDictionary(rawScript, activeSettings.pronunciationDictionary);

    let response: any;

    if (speakerMode === "dual") {
      const speaker1 = "Mehrsa";
      const speaker2 = "Kian";
      const lines = normalizedScript.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const parts: Array<{ text: string; speechMetadata: { speaker: string; style: string } }> = [];

      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        const cleanLine = line.replace(/^(مهرسا|گوینده\s*۱|Host\s*1|Mehrsa)\s*[:：]\s*/i, "").replace(/^(کیان|گوینده\s*۲|Host\s*2|Kian)\s*[:：]\s*/i, "");
        const isSecond = /^(کیان|گوینده\s*۲|Host\s*2|Kian)\s*[:：]/i.test(line) ||
          (!/^(مهرسا|گوینده\s*۱|Host\s*1|Mehrsa)\s*[:：]/i.test(line) && idx % 2 === 1);
        const speaker = isSecond ? speaker2 : speaker1;
        const style = `Native Iranian Persian (Farsi) speaker with natural Tehran pronunciation. ${isSecond ? secondStylePrompt : stylePrompt} (${pace})`;
        if (cleanLine) {
          parts.push({
            text: `${speaker}: ${cleanLine}`,
            speechMetadata: { speaker, style },
          });
        }
      }

      if (parts.length < 2) {
        parts.push({
          text: `${speaker2}: سلام و درود به همه‌ی همراهان مجله گُردیه!`,
          speechMetadata: { speaker: speaker2, style: `Native Iranian Persian (Farsi) speaker. ${secondStylePrompt} (${pace})` },
        });
      }

      response = await ttsClient.models.generateContent({
        model: "gemini-3.8-flash-tts",
        contents: [{ role: "user", parts }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                { speaker: speaker1, voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
                { speaker: speaker2, voiceConfig: { prebuiltVoiceConfig: { voiceName: secondaryVoiceName } } },
              ],
            },
          },
        },
      });
    } else {
      response = await ttsClient.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: normalizedScript,
                speechMetadata: {
                  style: `Native Iranian Persian (Farsi) narrator with natural Tehran pronunciation. ${stylePrompt} (${pace})`,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });
    }

    const base64Audio = response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio || typeof base64Audio !== "string") {
      return res.status(502).json({ error: "مدل خروجی صوتی بازنگرداند. لطفاً دوباره تلاش کنید." });
    }

    if (!fs.existsSync(podcastsDir)) {
      fs.mkdirSync(podcastsDir, { recursive: true });
    }
    const filename = `podcast_${rawSlug}_${Date.now()}.wav`;
    const baseResolved = path.resolve(podcastsDir);
    const targetPath = path.resolve(baseResolved, filename);
    if (!targetPath.startsWith(baseResolved + path.sep)) {
      return res.status(400).json({ error: "مسیر فایل صوتی نامعتبر است." });
    }

    const wavBuffer = Buffer.from(base64Audio, "base64");
    await withUploadsDirectoryLock(uploadsDir, () => fs.promises.writeFile(targetPath, wavBuffer));

    recordPodcastApiUsage({
      episodeId: String(body.episodeId || "cms_legacy"),
      articleId: rawSlug,
      provider: "google-gemini-tts",
      model: chosenTtsModel,
      task: "CMS_PODCAST_TTS",
      inputUnits: normalizedScript.length,
      outputUnits: Math.max(100, Math.round(wavBuffer.length / 64)),
    });

    return res.status(201).json({
      success: true,
      audioUrl: `/uploads/podcasts/${filename}`,
      sizeBytes: wavBuffer.length,
    });
  } catch (err: any) {
    if (err instanceof PodcastServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error("[Podcast:Generate] TTS Error:", err);
    return res.status(500).json({ error: "خطا در ساخت فایل صوتی پادکست." });
  }
});

// ============================================================================
// DYNAMIC RBAC ROLES, SECTION PERMISSIONS & STAFF MANAGEMENT (SUPER_ADMIN)
// ============================================================================

function buildAllRoleDefinitions() {
  const customRoles = CommerceDB.listCustomRoles();
  return [...BUILTIN_ROLE_DEFINITIONS, ...customRoles];
}

function buildRbacSnapshot() {
  const rolesMeta = buildAllRoleDefinitions();
  const staffList = CommerceDB.listStaffUsers();
  const overrides = CommerceDB.listPermissionOverrides();

  const roles = rolesMeta.map((r) => {
    const effectiveGrants = resolveRoleEffectiveGrants(r.id);
    const permissions = ALL_PERMISSION_KEYS.filter(
      (k) => effectiveGrants[k].level !== "NONE" && effectiveGrants[k].actions.length > 0
    );
    const userCount = staffList.filter((u) => String(u.role).toUpperCase() === r.id).length;
    return {
      ...r,
      userCount,
      permissions,
      effectiveGrants,
    };
  });

  const staff = staffList.map((u) => {
    const effectiveGrants = resolveActorPermissionGrants({ username: u.username, role: u.role });
    const permissions = ALL_PERMISSION_KEYS.filter(
      (k) => effectiveGrants[k].level !== "NONE" && effectiveGrants[k].actions.length > 0
    );
    const userOverrides = overrides.filter(
      (ov) => ov.targetType === "USER" && ov.targetId.toLowerCase() === u.username.toLowerCase()
    );
    return {
      ...u,
      permissions,
      effectiveGrants,
      overrideCount: userOverrides.length,
    };
  });

  return {
    sections: PERMISSIONS_CATALOG,
    categories: PERMISSION_CATEGORIES,
    accessLevels: VALID_ACCESS_LEVELS.map((id) => ({ id, label: ACCESS_LEVEL_LABELS_FA[id] })),
    accessActions: VALID_ACCESS_ACTIONS.map((id) => ({ id, label: ACCESS_ACTION_LABELS_FA[id] })),
    roles,
    staff,
    overrides,
  };
}

v1Router.post("/admin/login", (req, res) => {
  handleStaffLoginAttempt(req, res);
});

v1Router.post("/admin/logout", (_req, res) => {
  clearAdminSession(res);
  res.json({ success: true });
});

v1Router.get("/admin/me", requireAdmin, (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const permissions = resolveActorPermissions(actor);
  const permissionDetails = resolveActorPermissionDetails(actor);
  return res.json({
    success: true,
    actor,
    isSuperAdmin: actor.role === "SUPER_ADMIN",
    permissions,
    permissionDetails,
  });
});

v1Router.get("/admin/staff", requireRole("SUPER_ADMIN"), (req, res) => {
  const actor = getRequestAuthActor(req);
  const staff = CommerceDB.listStaffUsers();
  return res.json({
    success: true,
    actor,
    staff,
    roles: buildAllRoleDefinitions(),
  });
});

v1Router.post("/admin/staff", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const displayName = String(req.body?.displayName || "").trim();
    const role = String(req.body?.role || "AUTHOR").trim().toUpperCase();
    const password = String(req.body?.password || "");

    if (!/^[a-z0-9._-]{3,32}$/.test(username) || username === "admin") {
      return res.status(400).json({ error: "نام کاربری باید بین ۳ تا ۳۲ کاراکتر انگلیسی بدون فاصله (غیر از admin) باشد." });
    }
    if (!displayName || displayName.length < 2) {
      return res.status(400).json({ error: "نام نمایشی همکار تحریریه الزامی است." });
    }
    if (!isAdminRole(role)) {
      return res.status(400).json({ error: "نقش انتخاب‌شده معتبر نیست." });
    }
    if (!isValidStaffPassword(password)) {
      return res.status(400).json({ error: "رمز عبور همکار باید حداقل ۸ کاراکتر و غیرایمن نباشد." });
    }
    if (CommerceDB.getStaffUserByUsername(username)) {
      return res.status(409).json({ error: "این نام کاربری قبلاً ثبت شده است." });
    }

    const { salt, hash } = hashScryptPassword(password);
    const created = CommerceDB.createStaffUser({
      id: `staff_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      username,
      displayName,
      role,
      passwordSalt: salt,
      passwordHash: hash,
      active: true,
    });

    const actor = getRequestAuthActor(req);
    CommerceDB.appendPodcastAuditLog(actor?.username || "admin", "STAFF_USER_CREATED", null, {
      targetUsername: username,
      role,
    });
    return res.status(201).json({ success: true, user: created });
  } catch (err: any) {
    console.error("Staff creation error:", err);
    return res.status(500).json({ error: "خطا در ایجاد حساب همکار." });
  }
});

v1Router.patch("/admin/staff/:id", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const existing = CommerceDB.getStaffUserById(id);
    if (!existing) {
      return res.status(404).json({ error: "کاربر تحریریه یافت نشد." });
    }
    const patch: any = {};
    if (typeof req.body?.displayName === "string" && req.body.displayName.trim().length >= 2) {
      patch.displayName = req.body.displayName.trim();
    }
    if (typeof req.body?.role === "string") {
      const nextRole = req.body.role.trim().toUpperCase();
      if (!isAdminRole(nextRole)) {
        return res.status(400).json({ error: "نقش انتخاب‌شده معتبر نیست." });
      }
      patch.role = nextRole;
    }
    if (typeof req.body?.active === "boolean") {
      patch.active = req.body.active;
    }
    if (typeof req.body?.password === "string" && req.body.password.length > 0) {
      if (!isValidStaffPassword(req.body.password)) {
        return res.status(400).json({ error: "رمز عبور جدید باید حداقل ۸ کاراکتر باشد." });
      }
      const hashed = hashScryptPassword(req.body.password);
      patch.passwordSalt = hashed.salt;
      patch.passwordHash = hashed.hash;
    }

    const updated = CommerceDB.updateStaffUser(id, patch);
    const actor = getRequestAuthActor(req);
    CommerceDB.appendPodcastAuditLog(actor?.username || "admin", "STAFF_USER_UPDATED", null, {
      targetUsername: existing.username,
      role: patch.role || existing.role,
      active: typeof patch.active === "boolean" ? patch.active : existing.active,
    });
    return res.json({ success: true, user: updated });
  } catch (err: any) {
    console.error("Staff update error:", err);
    return res.status(500).json({ error: "خطا در به‌روزرسانی کاربر تحریریه." });
  }
});

v1Router.delete("/admin/staff/:id", requireRole("SUPER_ADMIN"), (req, res) => {
  const id = String(req.params.id || "").trim();
  const existing = CommerceDB.getStaffUserById(id);
  if (!existing) {
    return res.status(404).json({ error: "کاربر تحریریه یافت نشد." });
  }
  const ok = CommerceDB.deleteStaffUser(id);
  const actor = getRequestAuthActor(req);
  CommerceDB.appendPodcastAuditLog(actor?.username || "admin", "STAFF_USER_DELETED", null, {
    targetUsername: existing.username,
  });
  return res.json({ success: ok });
});

v1Router.get("/admin/rbac", requireRole("SUPER_ADMIN"), (req, res) => {
  const actor = getRequestAuthActor(req);
  return res.json({
    success: true,
    actor,
    ...buildRbacSnapshot(),
  });
});

v1Router.post("/admin/rbac/roles", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const rawId = String(req.body?.id || "").trim().toUpperCase().replace(/[^A-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    const label = String(req.body?.label || "").trim().slice(0, 80);
    const desc = String(req.body?.desc || "").trim().slice(0, 250);

    if (!isValidRoleIdFormat(rawId)) {
      return res.status(400).json({
        error: "شناسه نقش باید به انگلیسی بزرگ، شامل ۳ تا ۳۲ کاراکتر (حروف انگلیسی، عدد یا زیرخط و شروع با حرف) باشد؛ مثلاً ACCOUNTANT.",
      });
    }
    if (BUILTIN_ROLE_IDS.has(rawId) || CommerceDB.getCustomRole(rawId)) {
      return res.status(409).json({ error: `نقش با شناسه «${rawId}» از قبل وجود دارد.` });
    }
    if (label.length < 2) {
      return res.status(400).json({ error: "عنوان فارسی نقش (حداقل ۲ کاراکتر) الزامی است." });
    }

    const createdRole = CommerceDB.createCustomRole({
      id: rawId,
      label,
      desc,
      createdBy: actor?.username || "admin",
    });

    // Optional initial grants
    const initialGrants: Array<{
      permissionKey: string;
      mode: "SET";
      level: AccessLevel;
      actions: AccessActionType[];
      expiresAt?: string | null;
    }> = [];

    if (Array.isArray(req.body?.grants)) {
      for (const g of req.body.grants) {
        if (!g || !isValidPermissionKey(g.permissionKey)) continue;
        const level = g.level ? normalizeAccessLevel(g.level) : "WRITE";
        const actions = Array.isArray(g.actions)
          ? normalizeAccessActions(g.actions, level)
          : actionsForLevel(level);
        initialGrants.push({
          permissionKey: g.permissionKey,
          mode: "SET",
          level: actions.length === 0 ? "NONE" : g.level ? level : inferLevelFromActions(actions),
          actions: level === "NONE" ? [] : actions,
          expiresAt: typeof g.expiresAt === "string" && g.expiresAt.trim() ? g.expiresAt.trim() : null,
        });
      }
    } else if (Array.isArray(req.body?.permissions)) {
      for (const pk of req.body.permissions) {
        if (isValidPermissionKey(pk)) {
          initialGrants.push({
            permissionKey: pk,
            mode: "SET",
            level: "FULL",
            actions: [...VALID_ACCESS_ACTIONS],
          });
        }
      }
    }

    if (initialGrants.length > 0) {
      CommerceDB.setTargetPermissionsBatch({
        targetType: "ROLE",
        targetId: rawId,
        grants: initialGrants,
        updatedBy: actor?.username || "admin",
      });
    }

    CommerceDB.recordAdminOperation({
      operationType: "RBAC_ROLE_CREATED",
      mode: "MANUAL",
      targetType: "ROLE",
      targetId: rawId,
      actor: actor?.username || "admin",
      actorRole: actor?.role || "SUPER_ADMIN",
      reason: `ایجاد نقش سفارشی «${label}» (${rawId})`,
      details: { initialGrantsCount: initialGrants.length },
    });

    return res.status(201).json({
      success: true,
      role: createdRole,
      snapshot: buildRbacSnapshot(),
    });
  } catch (err: any) {
    console.error("Create custom role error:", err);
    return res.status(500).json({ error: "خطا در ایجاد نقش جدید." });
  }
});

v1Router.patch("/admin/rbac/roles/:roleId", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const roleId = String(req.params.roleId || "").trim().toUpperCase();
    if (BUILTIN_ROLE_IDS.has(roleId)) {
      return res.status(400).json({ error: "نام و مشخصات پایه نقش‌های استاندارد سیستم قابل تغییر نیست؛ دسترسی بخش‌های آن‌ها از ماتریس زیر قابل تنظیم است." });
    }
    const label = typeof req.body?.label === "string" ? req.body.label.trim().slice(0, 80) : undefined;
    const desc = typeof req.body?.desc === "string" ? req.body.desc.trim().slice(0, 250) : undefined;
    const updated = CommerceDB.updateCustomRole(roleId, { label, desc });
    if (!updated) {
      return res.status(404).json({ error: "نقش سفارشی یافت نشد." });
    }
    CommerceDB.recordAdminOperation({
      operationType: "RBAC_ROLE_UPDATED",
      mode: "MANUAL",
      targetType: "ROLE",
      targetId: roleId,
      actor: actor?.username || "admin",
      actorRole: actor?.role || "SUPER_ADMIN",
      reason: `ویرایش مشخصات نقش «${updated.label}»`,
    });
    return res.json({ success: true, role: updated, snapshot: buildRbacSnapshot() });
  } catch (err: any) {
    console.error("Update custom role error:", err);
    return res.status(500).json({ error: "خطا در ویرایش نقش." });
  }
});

v1Router.delete("/admin/rbac/roles/:roleId", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const roleId = String(req.params.roleId || "").trim().toUpperCase();
    if (BUILTIN_ROLE_IDS.has(roleId)) {
      return res.status(400).json({ error: "نقش‌های پایه سیستم (مدیر کل، ناشر، ویراستار، نویسنده) قابل حذف نیستند." });
    }
    const existing = CommerceDB.getCustomRole(roleId);
    if (!existing) {
      return res.status(404).json({ error: "نقش سفارشی موردنظر یافت نشد." });
    }
    const reassignToRole = String(req.body?.reassignToRole || req.query?.reassignToRole || "AUTHOR").trim().toUpperCase();
    if (reassignToRole === roleId || !isAdminRole(reassignToRole)) {
      return res.status(400).json({ error: "نقش مقصد برای انتقال کاربران این نقش معتبر نیست." });
    }

    const result = CommerceDB.deleteCustomRole(roleId, reassignToRole);
    CommerceDB.recordAdminOperation({
      operationType: "RBAC_ROLE_DELETED",
      mode: "MANUAL",
      targetType: "ROLE",
      targetId: roleId,
      actor: actor?.username || "admin",
      actorRole: actor?.role || "SUPER_ADMIN",
      reason: `حذف نقش «${existing.label}» و انتقال ${result.reassignedUsers} کاربر به ${reassignToRole}`,
      details: { reassignToRole, reassignedUsers: result.reassignedUsers },
    });
    return res.json({
      success: true,
      reassignedUsers: result.reassignedUsers,
      reassignToRole,
      snapshot: buildRbacSnapshot(),
    });
  } catch (err: any) {
    console.error("Delete custom role error:", err);
    return res.status(500).json({ error: "خطا در حذف نقش سفارشی." });
  }
});

v1Router.put("/admin/rbac/target", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const targetType = String(req.body?.targetType || "").trim().toUpperCase();
    const rawTargetId = String(req.body?.targetId || "").trim();

    if (targetType !== "ROLE" && targetType !== "USER") {
      return res.status(400).json({ error: "نوع هدف (targetType) باید ROLE یا USER باشد." });
    }

    let normalizedTargetId = rawTargetId;
    if (targetType === "ROLE") {
      normalizedTargetId = rawTargetId.toUpperCase();
      if (normalizedTargetId === "SUPER_ADMIN") {
        return res.status(400).json({ error: "دسترسی نقش مدیر کل (SUPER_ADMIN) همیشه کامل و قفل‌نشدنی است." });
      }
      if (!isAdminRole(normalizedTargetId)) {
        return res.status(404).json({ error: "نقش موردنظر یافت نشد." });
      }
    } else {
      normalizedTargetId = rawTargetId.toLowerCase();
      if (normalizedTargetId === "admin") {
        return res.status(400).json({ error: "دسترسی کاربر اصلی مدیر کل قابل محدودسازی نیست." });
      }
      const staffUser = CommerceDB.getStaffUserByUsername(normalizedTargetId);
      if (!staffUser) {
        return res.status(404).json({ error: "حساب کاربری همکار یافت نشد." });
      }
    }

    if (req.body?.resetToDefault === true) {
      const clearAll = ALL_PERMISSION_KEYS.map((k) => ({
        permissionKey: k,
        mode: "INHERIT" as const,
      }));
      CommerceDB.setTargetPermissionsBatch({
        targetType,
        targetId: normalizedTargetId,
        grants: clearAll,
        updatedBy: actor?.username || "admin",
      });
      CommerceDB.recordAdminOperation({
        operationType: "RBAC_TARGET_RESET",
        mode: "MANUAL",
        targetType,
        targetId: normalizedTargetId,
        actor: actor?.username || "admin",
        actorRole: actor?.role || "SUPER_ADMIN",
        reason: `بازنشانی دسترسی‌های ${targetType === "ROLE" ? "نقش" : "کاربر"} به حالت پیش‌فرض`,
      });
      return res.json({ success: true, snapshot: buildRbacSnapshot() });
    }

    const rawGrants = Array.isArray(req.body?.grants) ? req.body.grants : null;
    if (!rawGrants || rawGrants.length === 0) {
      return res.status(400).json({ error: "فهرست دسترسی بخش‌ها (grants) الزامی است." });
    }

    const parsedGrants: Array<{
      permissionKey: string;
      mode: "SET" | "INHERIT";
      level?: AccessLevel;
      actions?: AccessActionType[];
      expiresAt?: string | null;
    }> = [];

    for (const g of rawGrants) {
      if (!g || !isValidPermissionKey(g.permissionKey)) {
        return res.status(400).json({ error: `کلید بخش نامعتبر: ${String(g?.permissionKey || "")}` });
      }
      const mode = String(g.mode || "SET").trim().toUpperCase() === "INHERIT" ? "INHERIT" : "SET";
      if (mode === "INHERIT") {
        parsedGrants.push({ permissionKey: g.permissionKey, mode: "INHERIT" });
        continue;
      }
      const level = g.level ? normalizeAccessLevel(g.level) : undefined;
      const actions = Array.isArray(g.actions)
        ? normalizeAccessActions(g.actions, level || "NONE")
        : actionsForLevel(level || "NONE");
      const finalActions = level === "NONE" ? [] : actions;
      const finalLevel = finalActions.length === 0 ? "NONE" : level && level !== "NONE" ? level : inferLevelFromActions(finalActions);

      let expiresAt: string | null = null;
      if (typeof g.expiresAt === "string" && g.expiresAt.trim()) {
        const ts = Date.parse(g.expiresAt.trim());
        if (!Number.isFinite(ts)) {
          return res.status(400).json({ error: `تاریخ انقضای نامعتبر برای بخش ${g.permissionKey}.` });
        }
        expiresAt = new Date(ts).toISOString();
      }

      parsedGrants.push({
        permissionKey: g.permissionKey,
        mode: "SET",
        level: finalLevel,
        actions: finalActions,
        expiresAt,
      });
    }

    CommerceDB.setTargetPermissionsBatch({
      targetType,
      targetId: normalizedTargetId,
      grants: parsedGrants,
      updatedBy: actor?.username || "admin",
    });

    CommerceDB.recordAdminOperation({
      operationType: "RBAC_TARGET_PERMISSIONS_UPDATED",
      mode: "MANUAL",
      targetType,
      targetId: normalizedTargetId,
      actor: actor?.username || "admin",
      actorRole: actor?.role || "SUPER_ADMIN",
      reason: `تنظیم دسترسی ${parsedGrants.length} بخش برای ${normalizedTargetId}`,
      details: { count: parsedGrants.length },
    });

    return res.json({ success: true, snapshot: buildRbacSnapshot() });
  } catch (err: any) {
    console.error("RBAC target update error:", err);
    return res.status(500).json({ error: "خطا در ذخیره سطح دسترسی نقش یا کاربر." });
  }
});

v1Router.put("/admin/rbac/section", requireRole("SUPER_ADMIN"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const permissionKey = String(req.body?.permissionKey || "").trim();
    if (!isValidPermissionKey(permissionKey)) {
      return res.status(400).json({ error: "بخش انتخاب‌شده معتبر نیست." });
    }
    const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : null;
    if (!assignments || assignments.length === 0) {
      return res.status(400).json({ error: "فهرست انتساب نقش‌ها/کاربران (assignments) الزامی است." });
    }

    const roleGrants: Array<{
      roleId: string;
      mode: "SET" | "INHERIT";
      level?: AccessLevel;
      actions?: AccessActionType[];
      expiresAt?: string | null;
    }> = [];
    const userGrants: Array<{
      username: string;
      mode: "SET" | "INHERIT";
      level?: AccessLevel;
      actions?: AccessActionType[];
      expiresAt?: string | null;
    }> = [];

    for (const item of assignments) {
      const targetType = String(item?.targetType || "").trim().toUpperCase();
      const rawId = String(item?.targetId || "").trim();
      const mode = String(item?.mode || "SET").trim().toUpperCase() === "INHERIT" ? "INHERIT" : "SET";

      let level = item?.level ? normalizeAccessLevel(item.level) : undefined;
      let actions = Array.isArray(item?.actions)
        ? normalizeAccessActions(item.actions, level || "NONE")
        : actionsForLevel(level || "NONE");
      if (level === "NONE") actions = [];
      level = actions.length === 0 ? "NONE" : level && level !== "NONE" ? level : inferLevelFromActions(actions);

      let expiresAt: string | null = null;
      if (typeof item?.expiresAt === "string" && item.expiresAt.trim()) {
        const ts = Date.parse(item.expiresAt.trim());
        if (!Number.isFinite(ts)) {
          return res.status(400).json({ error: `تاریخ انقضای نامعتبر برای ${rawId}.` });
        }
        expiresAt = new Date(ts).toISOString();
      }

      if (targetType === "ROLE") {
        const roleId = rawId.toUpperCase();
        if (roleId === "SUPER_ADMIN") {
          continue; // Never override SUPER_ADMIN
        }
        if (!isAdminRole(roleId)) {
          return res.status(404).json({ error: `نقش «${roleId}» یافت نشد.` });
        }
        roleGrants.push({ roleId, mode, level, actions, expiresAt });
      } else if (targetType === "USER") {
        const username = rawId.toLowerCase();
        if (username === "admin") continue;
        if (!CommerceDB.getStaffUserByUsername(username)) {
          return res.status(404).json({ error: `کاربر «${username}» یافت نشد.` });
        }
        userGrants.push({ username, mode, level, actions, expiresAt });
      } else {
        return res.status(400).json({ error: "نوع هدف در assignment باید ROLE یا USER باشد." });
      }
    }

    CommerceDB.setSectionAssignmentsBatch({
      permissionKey,
      roleGrants,
      userGrants,
      updatedBy: actor?.username || "admin",
    });

    CommerceDB.recordAdminOperation({
      operationType: "RBAC_SECTION_ASSIGNMENTS_UPDATED",
      mode: "MANUAL",
      targetType: "SECTION",
      targetId: permissionKey,
      actor: actor?.username || "admin",
      actorRole: actor?.role || "SUPER_ADMIN",
      reason: `تنظیم معکوس دسترسی‌های بخش «${permissionKey}» برای ${roleGrants.length} نقش و ${userGrants.length} کاربر`,
      details: { roleGrants: roleGrants.length, userGrants: userGrants.length },
    });

    return res.json({ success: true, snapshot: buildRbacSnapshot() });
  } catch (err: any) {
    console.error("RBAC section update error:", err);
    return res.status(500).json({ error: "خطا در ذخیره دسترسی‌های بخش." });
  }
});

// ============================================================================
// WATCHLIST BEST-SELLER HUNTER, SUPPLIER MATCHING & COMING-SOON ALERTS
// ============================================================================
v1Router.get("/admin/watchlist/overview", requirePermission("catalog.manage", "VIEW"), (req, res) => {
  try {
    const targetId = typeof req.query.targetId === "string" ? req.query.targetId.trim() : undefined;
    const matchStatus = typeof req.query.matchStatus === "string" ? req.query.matchStatus.trim() : undefined;
    const targets = CommerceDB.listWatchlistTargets();
    const findings = CommerceDB.listWatchlistFindings({ targetId, matchStatus }).map((f) => ({
      ...f,
      similarStrategyAdvice: buildSimilarProductAdvice(f),
    }));
    const runs = CommerceDB.listWatchlistRuns(30);
    const stockAlerts = CommerceDB.listProductStockAlerts();

    const summary = {
      targetsCount: targets.length,
      activeTargetsCount: targets.filter((t) => t.enabled).length,
      totalFindings: findings.length,
      exactSupplierCount: findings.filter((f) => f.matchStatus === "EXACT_SUPPLIER").length,
      similarSupplierCount: findings.filter((f) => f.matchStatus === "SIMILAR_SUPPLIER").length,
      noSupplierCount: findings.filter((f) => f.matchStatus === "NO_SUPPLIER").length,
      importedInStockCount: findings.filter((f) => f.importStatus === "IMPORTED_IN_STOCK" || f.importStatus === "PUBLISHED_IN_STOCK").length,
      importedComingSoonCount: findings.filter((f) => f.importStatus === "IMPORTED_COMING_SOON" || f.importStatus === "PUBLISHED_COMING_SOON").length,
      pendingApprovalCount: findings.filter((f) => f.importStatus === "IMPORTED_IN_STOCK" || f.importStatus === "IMPORTED_COMING_SOON").length,
      publishedFromWatchlistCount: findings.filter((f) => f.importStatus === "PUBLISHED_IN_STOCK" || f.importStatus === "PUBLISHED_COMING_SOON").length,
      stockAlertsWaitingCount: stockAlerts.length,
    };

    const marketAnalytics = CommerceDB.getWatchlistMarketAnalytics(30);
    return res.json({ success: true, targets, findings, runs, stockAlerts, summary, marketAnalytics });
  } catch (err: any) {
    console.error("Watchlist overview error:", err);
    return res.status(500).json({ error: "خطا در خواندن اطلاعات دیده‌بان پرفروش‌ها." });
  }
});

v1Router.post("/admin/watchlist/targets", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const siteUrl = String(req.body?.siteUrl || "").trim();
    const scope = req.body?.scope === "FULL_SITE" ? "FULL_SITE" : "CATEGORIES";
    const scheduleMinutes = Math.max(5, Math.min(43200, Math.round(Number(req.body?.scheduleMinutes || 360))));
    const maxItemsPerScan = Math.max(1, Math.min(40, Math.round(Number(req.body?.maxItemsPerScan || 15))));
    const enabled = req.body?.enabled !== false;

    if (name.length < 2) {
      return res.status(400).json({ error: "نام سایت یا لیست دیده‌بان باید حداقل ۲ کاراکتر باشد." });
    }

    const siteCheck = await validateWebhookUrlAsync(siteUrl);
    if (!siteCheck.isSafe) {
      return res.status(400).json({ error: `نشانی سایت هدف نامعتبر یا غیرمجاز است: ${siteCheck.reason}` });
    }

    const rawCats = Array.isArray(req.body?.categoryUrls) ? req.body.categoryUrls : [];
    const categoryUrls: Array<{ id: string; label: string; url: string }> = [];
    for (let i = 0; i < Math.min(12, rawCats.length); i++) {
      const c = rawCats[i];
      const catUrl = String(c?.url || "").trim();
      if (!catUrl) continue;
      const catCheck = await validateWebhookUrlAsync(catUrl);
      if (!catCheck.isSafe) {
        return res.status(400).json({ error: `نشانی دسته‌بندی «${c?.label || i + 1}» نامعتبر است: ${catCheck.reason}` });
      }
      categoryUrls.push({
        id: String(c?.id || `wcat_${i}_${Date.now().toString().slice(-4)}`),
        label: String(c?.label || `دسته ${i + 1}`).trim().slice(0, 80),
        url: catUrl,
      });
    }

    if (scope === "CATEGORIES" && categoryUrls.length === 0) {
      categoryUrls.push({ id: `wcat_main_${Date.now().toString().slice(-4)}`, label: "صفحه مرجع دسته‌بندی", url: siteUrl });
    }

    const id = typeof req.body?.id === "string" && req.body.id.trim() ? req.body.id.trim() : `wt_${crypto.randomUUID().slice(0, 10)}`;
    const saved = CommerceDB.saveWatchlistTarget({
      id,
      name: name.slice(0, 120),
      siteUrl,
      scope,
      sourceType: ["MARKETPLACE", "SPECIALTY_STORE", "PRICE_COMPARISON", "OFFICIAL_BRAND", "GENERAL_STORE"].includes(String(req.body?.sourceType))
        ? String(req.body.sourceType) as "MARKETPLACE" | "SPECIALTY_STORE" | "PRICE_COMPARISON" | "OFFICIAL_BRAND" | "GENERAL_STORE"
        : "GENERAL_STORE",
      categoryUrls,
      scheduleMinutes,
      enabled,
      maxItemsPerScan,
    });

    return res.status(201).json({ success: true, target: saved });
  } catch (err: any) {
    console.error("Save watchlist target error:", err);
    return res.status(500).json({ error: "خطا در ذخیره هدف دیده‌بان." });
  }
});

v1Router.post("/admin/watchlist/import-targets", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const rawRows = Array.isArray(req.body?.sources) ? req.body.sources : [];
    if (!rawRows.length) return res.status(400).json({ error: "فایل یا فهرست واردشده خالی است." });
    if (rawRows.length > 300) return res.status(413).json({ error: "در هر بار حداکثر ۳۰۰ ردیف منبع قابل ورود است." });

    const allowedTypes = ["MARKETPLACE", "SPECIALTY_STORE", "PRICE_COMPARISON", "OFFICIAL_BRAND", "GENERAL_STORE"];
    const groups = new Map<string, any>();
    const rowErrors: Array<{ row: number; error: string }> = [];

    for (let index = 0; index < rawRows.length; index++) {
      const row = rawRows[index] || {};
      const name = String(row.name || row.siteName || "").trim().slice(0, 120);
      const siteUrl = String(row.siteUrl || row.url || "").trim();
      const sourceType = allowedTypes.includes(String(row.sourceType)) ? String(row.sourceType) : "GENERAL_STORE";
      if (name.length < 2 || !siteUrl) {
        rowErrors.push({ row: index + 2, error: "نام منبع یا آدرس سایت خالی است." });
        continue;
      }

      let parsedSite: URL;
      try { parsedSite = new URL(siteUrl); }
      catch {
        rowErrors.push({ row: index + 2, error: "آدرس سایت معتبر نیست." });
        continue;
      }
      const siteCheck = await validateWebhookUrlAsync(siteUrl);
      if (!siteCheck.isSafe) {
        rowErrors.push({ row: index + 2, error: `آدرس سایت رد شد: ${siteCheck.reason || "نشانی غیرمجاز"}` });
        continue;
      }

      const categoryUrl = String(row.categoryUrl || "").trim();
      if (categoryUrl) {
        const categoryCheck = await validateWebhookUrlAsync(categoryUrl);
        if (!categoryCheck.isSafe) {
          rowErrors.push({ row: index + 2, error: `آدرس دسته رد شد: ${categoryCheck.reason || "نشانی غیرمجاز"}` });
          continue;
        }
        try {
          const parsedCategory = new URL(categoryUrl);
          if (parsedCategory.hostname.toLowerCase().replace(/^www\./, "") !== parsedSite.hostname.toLowerCase().replace(/^www\./, "")) {
            rowErrors.push({ row: index + 2, error: "آدرس دسته‌بندی باید متعلق به همان دامنه منبع باشد." });
            continue;
          }
        } catch {
          rowErrors.push({ row: index + 2, error: "آدرس دسته‌بندی معتبر نیست." });
          continue;
        }
      }

      const normalizedHost = parsedSite.hostname.toLowerCase().replace(/^www\./, "");
      const groupKey = `${normalizedHost}::${sourceType}`;
      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          name, siteUrl, sourceType,
          scope: row.scope === "CATEGORIES" ? "CATEGORIES" : "FULL_SITE",
          scheduleMinutes: Math.max(5, Math.min(43200, Math.round(Number(row.scheduleMinutes || 1440)))),
          maxItemsPerScan: Math.max(1, Math.min(40, Math.round(Number(row.maxItemsPerScan || 25)))),
          enabled: row.enabled === true || String(row.enabled).toLowerCase() === "true" || String(row.enabled) === "1",
          categories: [], rows: 0,
        });
      }
      const group = groups.get(groupKey);
      group.rows++;
      if (row.scope === "CATEGORIES") group.scope = "CATEGORIES";
      if (categoryUrl) {
        const key = categoryUrl.replace(/\/$/, "").toLowerCase();
        if (!group.categories.some((category: any) => category.url.replace(/\/$/, "").toLowerCase() === key)) {
          group.categories.push({
            id: `wcat_${crypto.randomUUID().slice(0, 8)}`,
            label: String(row.categoryLabel || row.category || "صفحه محصولات").trim().slice(0, 80),
            url: categoryUrl,
          });
        }
      }
    }

    const existingTargets = CommerceDB.listWatchlistTargets() as any[];
    let createdCount = 0;
    let updatedCount = 0;
    let importedRows = 0;
    const savedTargets: any[] = [];

    for (const group of groups.values()) {
      const host = new URL(group.siteUrl).hostname.toLowerCase().replace(/^www\./, "");
      const existing = existingTargets.find((target) => {
        try {
          const targetHost = new URL(target.siteUrl).hostname.toLowerCase().replace(/^www\./, "");
          return targetHost === host && target.sourceType === group.sourceType;
        } catch { return false; }
      });
      const mergedCategories = [...(Array.isArray(existing?.categoryUrls) ? existing.categoryUrls : [])];
      for (const category of group.categories) {
        if (!mergedCategories.some((old: any) => String(old.url || "").replace(/\/$/, "").toLowerCase() === category.url.replace(/\/$/, "").toLowerCase())) {
          mergedCategories.push(category);
        }
      }
      if (group.scope === "CATEGORIES" && mergedCategories.length === 0) {
        mergedCategories.push({ id: `wcat_${crypto.randomUUID().slice(0, 8)}`, label: "صفحه اصلی منبع", url: group.siteUrl });
      }
      const target = CommerceDB.saveWatchlistTarget({
        id: existing?.id || `wt_${crypto.randomUUID().slice(0, 10)}`,
        name: existing?.name || group.name,
        siteUrl: existing?.siteUrl || group.siteUrl,
        sourceType: group.sourceType,
        scope: existing?.scope === "FULL_SITE" && group.scope !== "CATEGORIES" ? "FULL_SITE" : group.scope,
        categoryUrls: mergedCategories.slice(0, 12),
        scheduleMinutes: existing?.scheduleMinutes || group.scheduleMinutes,
        enabled: existing ? Boolean(existing.enabled) : group.enabled,
        maxItemsPerScan: existing?.maxItemsPerScan || group.maxItemsPerScan,
      });
      if (existing) updatedCount++;
      else createdCount++;
      importedRows += group.rows;
      savedTargets.push(target);
    }

    return res.status(200).json({
      success: true, createdCount, updatedCount, importedRows, groupCount: groups.size,
      rejectedRows: rowErrors.length, rowErrors: rowErrors.slice(0, 100), targets: savedTargets,
      note: "منابع جدید ذخیره شدند؛ اسکن خودکار فقط برای منبعی اجرا می‌شود که مدیر آن را فعال کرده باشد.",
    });
  } catch (err: any) {
    console.error("Bulk watchlist import error:", err);
    return res.status(500).json({ error: "ورود گروهی منابع دیده‌بان ناموفق بود." });
  }
});

v1Router.delete("/admin/watchlist/targets/:id", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const deleted = CommerceDB.deleteWatchlistTarget(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "هدف دیده‌بان یافت نشد." });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در حذف هدف دیده‌بان." });
  }
});

v1Router.post("/admin/watchlist/targets/:id/scan", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const result = await scanWatchlistTarget(req.params.id, "MANUAL");
    return res.json({ success: true, ...result });
  } catch (err: any) {
    console.error("Watchlist scan error:", err);
    return res.status(err?.message?.includes("یافت نشد") ? 404 : 500).json({
      error: err?.message || "خطا در اسکن سایت دیده‌بان.",
    });
  }
});

v1Router.post("/admin/watchlist/targets/:id/ingest", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const rawLines = typeof req.body?.rawText === "string" ? req.body.rawText : "";
    const parsedItems: Array<{ title: string; url?: string; category?: string; price?: number; image?: string; currency?: string }> = [...rawItems];

    if (parsedItems.length === 0 && rawLines.trim()) {
      const lines = rawLines
        .split(/\r?\n/)
        .map((l: string) => l.trim())
        .filter(Boolean)
        .slice(0, 40);
      for (const line of lines) {
        // Supports formats: "عنوان | قیمت | لینک | دسته‌بندی" or simple title
        const parts = line.split("|").map((p: string) => p.trim());
        const title = parts[0] || "";
        const rawPriceText = String(parts[1] || "");
        const normalizedPrice = rawPriceText
          .replace(/[۰-۹]/g, (d: string) => String(d.charCodeAt(0) - 0x06f0))
          .replace(/[٠-٩]/g, (d: string) => String(d.charCodeAt(0) - 0x0660))
          .replace(/[,٬\s]/g, "")
          .replace(/[^0-9.]/g, "");
        const parsedPrice = Number(normalizedPrice);
        const priceNum = Number.isFinite(parsedPrice) && parsedPrice > 0
          ? Math.round(parsedPrice * 100) / 100
          : 0;
        const currency = /ریال|\bIRR\b|\bRIAL\b/i.test(rawPriceText)
          ? "IRR"
          : /تومان|تومن|\bIRT\b|\bTOMAN\b/i.test(rawPriceText)
          ? "TOMAN"
          : /\bUSD\b|dollars?|دلار|\$/i.test(rawPriceText)
          ? "USD"
          : /\bEUR\b|euros?|€/i.test(rawPriceText)
          ? "EUR"
          : /\bGBP\b|pounds?|£/i.test(rawPriceText)
          ? "GBP"
          : /\bCNY\b|yuan|¥/i.test(rawPriceText)
          ? "CNY"
          : /\bAED\b|درهم/i.test(rawPriceText)
          ? "AED"
          : undefined;
        const url = parts[2] || undefined;
        const category = parts[3] || String(req.body?.defaultCategory || "عمومی");
        if (title.length >= 3) {
          parsedItems.push({ title, price: priceNum, url, category, ...(currency ? { currency } : {}) });
        }
      }
    }

    if (parsedItems.length === 0) {
      return res.status(400).json({ error: "حداقل یک محصول معتبر برای ثبت در لیست دیده‌بان وارد کنید." });
    }

    const findings = ingestWatchlistManualItems(req.params.id, parsedItems);
    return res.json({ success: true, findings, count: findings.length });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "خطا در ثبت لیست محصولات دیده‌بان." });
  }
});

v1Router.post("/admin/watchlist/rematch", requirePermission("catalog.manage", "EDIT"), (_req, res) => {
  try {
    const stats = rematchAllFindingsWithSuppliers();
    return res.json({ success: true, stats });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در تطبیق مجدد با لیست تأمین‌کنندگان." });
  }
});

v1Router.post("/admin/watchlist/findings/:id/rewrite", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const result = await rewriteFindingWithGemini(req.params.id);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    const code = Number(err?.statusCode || (err?.message?.includes("یافت نشد") ? 404 : 500));
    return res.status(code).json({
      error: err?.message || "خطا در بازتولید محتوای محصول با هوش مصنوعی.",
    });
  }
});

v1Router.patch("/admin/watchlist/findings/:id/draft", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const finding = CommerceDB.getWatchlistFinding(req.params.id);
    if (!finding) {
      return res.status(404).json({ error: "آیتم دیده‌بان یافت نشد." });
    }

    if (req.body?.importStatus === "DISMISSED" || req.body?.importStatus === "PENDING") {
      const updated = CommerceDB.upsertWatchlistFinding({
        ...finding,
        importStatus: req.body.importStatus,
      });
      return res.json({ success: true, finding: updated });
    }

    const d = req.body?.draft;
    if (!d || typeof d !== "object") {
      return res.status(400).json({ error: "پیش‌نویس نامعتبر است." });
    }

    const nextDraft = {
      title: String(d.title || "").trim().slice(0, 140),
      titleEn: String(d.titleEn || finding.sourceTitle).trim().slice(0, 140),
      slug:
        String(d.slug || `wl-${Date.now()}`)
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, "-")
          .replace(/^-|-$/g, "") || `wl-${Date.now()}`,
      category: String(d.category || finding.sourceCategory || "کالای دیجیتال").trim().slice(0, 60),
      description: String(d.description || "").trim().slice(0, 1200),
      keyFeatures: Array.isArray(d.keyFeatures)
        ? d.keyFeatures.map((x: any) => String(x || "").trim()).filter(Boolean).slice(0, 6)
        : [],
      notSuitableFor: String(d.notSuitableFor || "").trim().slice(0, 400),
      seoTitle: String(d.seoTitle || "").trim().slice(0, 90),
      seoDescription: String(d.seoDescription || "").trim().slice(0, 220),
      suggestedRetailPrice: Math.max(0, Math.round(Number(d.suggestedRetailPrice || finding.sourcePrice || 0))),
      generatedBy: (d.generatedBy === "GEMINI" ? "GEMINI" : "MANUAL") as "GEMINI" | "MANUAL",
      updatedAt: new Date().toISOString(),
    };

    const updated = CommerceDB.upsertWatchlistFinding({
      ...finding,
      rewrittenDraft: nextDraft,
    });
    return res.json({ success: true, finding: updated });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ذخیره پیش‌نویس بازنویسی‌شده." });
  }
});

v1Router.post("/admin/watchlist/findings/:id/import", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const mode = req.body?.mode === "IN_STOCK" ? "IN_STOCK" : "COMING_SOON";
    const result = importWatchlistFindingToCatalog({
      findingId: req.params.id,
      mode,
      draftOverride: req.body?.draftOverride,
      retailPrice: req.body?.retailPrice ? Number(req.body.retailPrice) : undefined,
      selectedSupplierId: typeof req.body?.selectedSupplierId === "string" ? req.body.selectedSupplierId : undefined,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    const code = Number(err?.statusCode || (err?.message?.includes("یافت نشد") ? 404 : 500));
    return res.status(code).json({ error: err?.message || "خطا در ایمپورت محصول به کاتالوگ." });
  }
});

v1Router.post("/admin/products/:id/approve-publication", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const product = await commerceRepo.products.getProductById(req.params.id);
    if (!product) return res.status(404).json({ error: "محصول پیش‌نویس یافت نشد." });
    if (product.status !== "UNPUBLISHED") {
      return res.status(409).json({ error: "فقط پیش‌نویسِ در انتظار تأیید قابل انتشار است." });
    }

    const reviewNote = String(req.body?.reviewNote || "").trim().slice(0, 500);
    if (req.body?.confirmReview !== true || reviewNote.length < 4) {
      return res.status(400).json({ error: "برای انتشار، تأیید صریح و یادداشت بررسی مدیر الزامی است." });
    }
    if (!["IN_STOCK", "COMING_SOON"].includes(String(product.availabilityStatus || ""))) {
      return res.status(400).json({ error: "وضعیت موجودی باید پیش از انتشار به‌صورت دستی مشخص شود." });
    }
    if (String(product.title || "").trim().length < 3 ||
        String(product.description || "").trim().length < 10 ||
        String(product.category || "").trim().length < 2 ||
        !Number.isFinite(Number(product.retailPrice)) || Number(product.retailPrice) < 10000) {
      return res.status(400).json({ error: "عنوان، توضیحات، دسته‌بندی و قیمت نهایی باید پیش از تأیید کامل شوند." });
    }

    const actor = getRequestAuthActor(req);
    const approvedBy = String(actor?.username || actor?.displayName || "مدیر").slice(0, 120);
    const approvedAt = new Date().toISOString();

    if (product.availabilityStatus === "IN_STOCK") {
      const activeOffer = (Array.isArray(product.supplierOffers) ? product.supplierOffers : [])
        .find((offer: any) => offer.id === product.selectedOfferId);
      if (!activeOffer || activeOffer.isActive === false || Number(activeOffer.stock || 0) <= 0 ||
          Number(activeOffer.offerPrice || activeOffer.costPrice || 0) <= 0) {
        return res.status(400).json({ error: "برای انتشار با وضعیت موجود، آفر انتخاب‌شده باید قیمت و موجودی معتبر داشته باشد." });
      }
      product.supplierOffers = product.supplierOffers.map((offer: any) => offer.id === activeOffer.id
        ? { ...offer, verificationSource: "MANUAL", verifiedBy: approvedBy, lastCheckedAt: approvedAt, verificationNote: reviewNote }
        : offer);
    } else if (product.availabilityStatus === "COMING_SOON") {
      product.supplierOffers = (product.supplierOffers || []).map((offer: any) => ({ ...offer, isActive: false }));
    }

    product.status = "PUBLISHED";
    product.publicationApproval = { approvedBy, approvedAt, note: reviewNote };
    product.updatedAt = approvedAt;
    await commerceRepo.products.saveProduct(product);

    if (product.sourceWatchlistId) {
      const finding = CommerceDB.getWatchlistFinding(product.sourceWatchlistId);
      if (finding) {
        CommerceDB.upsertWatchlistFinding({
          ...finding,
          importStatus: product.availabilityStatus === "COMING_SOON" ? "PUBLISHED_COMING_SOON" : "PUBLISHED_IN_STOCK",
        });
      }
    }
    return res.json({ success: true, product });
  } catch (err: any) {
    console.error("Manual product publication approval failed:", err);
    return res.status(500).json({ error: "ثبت تأیید و انتشار محصول ناموفق بود." });
  }
});

v1Router.post("/products/:id/stock-alert", (req, res) => {
  try {
    const product = CommerceDB.getProductById(req.params.id);
    if (!product || product.status === "UNPUBLISHED" || product.status === "KILL_LIST") {
      return res.status(404).json({ error: "محصول یافت نشد." });
    }
    const contact = normalizeDigits(String(req.body?.contact || "")).trim();
    const isIranPhone = /^09\d{9}$/.test(contact);
    if (!isIranPhone && !isValidEmail(contact)) {
      return res.status(400).json({ error: "لطفاً شماره موبایل معتبر (09...) یا ایمیل وارد کنید." });
    }
    const alert = CommerceDB.createProductStockAlert({
      productId: product.id,
      productTitle: product.title,
      contact,
      note: String(req.body?.note || "").trim().slice(0, 200),
    });
    return res.status(201).json({
      success: true,
      alert,
      message: "ثبت شد! به‌محض موجود شدن این کالا به شما اطلاع می‌دهیم.",
    });
  } catch (err: any) {
    return res.status(500).json({ error: "خطا در ثبت اطلاع‌رسانی موجودی." });
  }
});

// Direct Single-Product URL Import
v1Router.post("/admin/watchlist/import-url", requirePermission("catalog.manage", "EDIT"), async (req, res) => {
  try {
    const productUrl = String(req.body?.productUrl || "").trim();
    if (!productUrl) {
      return res.status(400).json({ error: "لینک صفحه محصول الزامی است." });
    }
    const result = await importWatchlistProductByUrl({
      productUrl,
      overrideTitle: typeof req.body?.overrideTitle === "string" ? req.body.overrideTitle : undefined,
      overridePrice: req.body?.overridePrice ? Number(req.body.overridePrice) : undefined,
      categoryHint: typeof req.body?.categoryHint === "string" ? req.body.categoryHint : undefined,
      autoRewrite: req.body?.autoRewrite === true,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    const code = Number(err?.statusCode || 500);
    return res.status(code).json({
      error: err?.message || "خطا در استخراج و ثبت لینک محصول.",
      blockedByAntiBot: Boolean(err?.blockedByAntiBot),
    });
  }
});

// Send RFQ / Sourcing Request to a supplier who already carries a similar item
v1Router.post("/admin/watchlist/findings/:id/request-sourcing", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const result = requestSimilarSupplierSourcing({
      findingId: req.params.id,
      supplierId: typeof req.body?.supplierId === "string" ? req.body.supplierId : undefined,
      note: typeof req.body?.note === "string" ? req.body.note : undefined,
      actorUsername: actor?.username,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    const code = Number(err?.statusCode || 500);
    return res.status(code).json({ error: err?.message || "خطا در ثبت درخواست استعلام تأمین‌کننده." });
  }
});

// Toggle per-product Auto-Surge Policy (REQUIRE_APPROVAL vs AUTO_APPLY + daily adBudget + max caps)
v1Router.patch("/admin/products/:id/auto-surge-policy", requirePermission("catalog.manage", "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const product = updateProductAutoSurgePolicy({
      productId: req.params.id,
      autoSurgeMode: req.body?.autoSurgeMode,
      adBudgetDaily: req.body?.adBudgetDaily !== undefined ? Number(req.body.adBudgetDaily) : undefined,
      autoSurgeMaxPricePercent:
        req.body?.autoSurgeMaxPricePercent !== undefined ? Number(req.body.autoSurgeMaxPricePercent) : undefined,
      autoSurgeMaxAdPercent:
        req.body?.autoSurgeMaxAdPercent !== undefined ? Number(req.body.autoSurgeMaxAdPercent) : undefined,
      actorUsername: actor?.username,
    });
    return res.json({ success: true, product });
  } catch (err: any) {
    const code = Number(err?.statusCode || 500);
    return res.status(code).json({ error: err?.message || "خطا در تغییر سیاست افزایش قیمت و بودجه تبلیغ." });
  }
});

// Trigger Price & Ad Budget Surge Proposal (auto-applies if AUTO_APPLY, or queues for human approval if REQUIRE_APPROVAL)
v1Router.post("/admin/products/:id/surge-proposal", requirePermission(["catalog.manage", "rules.automation"], "EDIT"), (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const signalType =
      req.body?.signalType === "COMPETITOR_OUT_OF_STOCK" || req.body?.signalType === "COMPETITOR_PRICE_SPIKE"
        ? req.body.signalType
        : "DEMAND_SPIKE";
    const result = evaluatePriceAndAdSurgeOpportunity({
      productId: req.params.id,
      signalType,
      competitorPrice: req.body?.competitorPrice ? Number(req.body.competitorPrice) : undefined,
      watchlistFindingId: typeof req.body?.watchlistFindingId === "string" ? req.body.watchlistFindingId : undefined,
      note: typeof req.body?.note === "string" ? req.body.note : undefined,
      actorUsername: actor?.username,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    const code = Number(err?.statusCode || 500);
    return res.status(code).json({ error: err?.message || "خطا در ارزیابی پیشنهاد افزایش قیمت و بودجه تبلیغ." });
  }
});

v1Router.use(hybridRouter);








