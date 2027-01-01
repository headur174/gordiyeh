import express from "express";
import crypto from "node:crypto";
import { isIP } from "node:net";
import { CommerceDB, paymentStateMachine } from "../db";
import { commerceRepo } from "../core/repository";
import {
  actorHasPermission,
  getRequestAuthActor,
  isAdminRequest,
  requirePermission,
  resolveActorPermissionDetails,
  resolveActorPermissions,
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
import { ShippingDomainService } from "../services/shippingDomainService";
import {
  createTapinApiClientFromEnv,
  isTapinShopDetailActive,
  TapinApiError,
  setTapinRequestGuard,
} from "../services/tapinApiClient";
import {
  dispatchHybridNotification,
  getHybridCapabilitiesStatus,
} from "../services/hybridOperationsService";
import { sendTransactionalSms } from "../services/smsService";
import { getNotificationEventDefinition } from "../services/notificationEventCatalog";
import { isValidIranianPostalCode, normalizeDigits } from "../../src/utils/iranianValidators";
import { AdminNotificationService } from "../services/adminNotificationService";
import { SmsEventTemplateService, type SmsProviderKey } from "../services/smsEventTemplateService";
import { BUILTIN_ROLE_DEFINITIONS } from "../security/permissionsCatalog";
import { CryptoVault } from "../cryptoVault";
import { getDatabaseBackupScheduler } from "../services/databaseBackupScheduler";

export const hybridRouter = express.Router();
export const shippingDomainService = new ShippingDomainService(CommerceDB.getRawDb());

const adminNotificationInbox = new AdminNotificationService(CommerceDB.getRawDb());
const smsEventTemplates = new SmsEventTemplateService(CommerceDB.getRawDb());

type TapinNetworkPolicy = { enforce: boolean; expectedEgressIp: string; updatedAt?: string };
const DEFAULT_TAPIN_NETWORK_POLICY: TapinNetworkPolicy = { enforce: false, expectedEgressIp: "" };
let tapinEgressIpCache: { value: string; expiresAt: number } | null = null;

function getTapinNetworkPolicy(): TapinNetworkPolicy {
  const saved = CommerceDB.getKvJson("tapin_network_policy_v1", DEFAULT_TAPIN_NETWORK_POLICY) as Partial<TapinNetworkPolicy> | null;
  return {
    enforce: saved?.enforce === true,
    expectedEgressIp: typeof saved?.expectedEgressIp === "string" ? saved.expectedEgressIp : "",
    ...(typeof saved?.updatedAt === "string" ? { updatedAt: saved.updatedAt } : {}),
  };
}

async function getTapinEgressIp(forceRefresh = false): Promise<string> {
  if (!forceRefresh && tapinEgressIpCache && tapinEgressIpCache.expiresAt > Date.now()) {
    return tapinEgressIpCache.value;
  }
  const endpoint = process.env.NODE_ENV === "test" && process.env.TAPIN_EGRESS_IP_CHECK_URL
    ? process.env.TAPIN_EGRESS_IP_CHECK_URL
    : "https://checkip.tapin.ir/";
  const url = new URL(endpoint);
  const testLoopback = process.env.NODE_ENV === "test" && url.protocol === "http:" && url.hostname === "127.0.0.1";
  if ((!testLoopback && (url.protocol !== "https:" || url.hostname !== "checkip.tapin.ir")) || url.username || url.password || url.search || url.hash) {
    throw new Error("نشانی بررسی IP خروجی تاپین معتبر یا امن نیست.");
  }
  const response = await fetch(url, { method: "GET", headers: { Accept: "text/plain" }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("سرویس بررسی IP خروجی تاپین پاسخ موفق نداد.");
  const value = (await response.text()).trim();
  if (isIP(value) === 0) throw new Error("پاسخ سرویس بررسی IP خروجی، نشانی IP معتبر نیست.");
  tapinEgressIpCache = { value, expiresAt: Date.now() + 2 * 60 * 1000 };
  return value;
}

// This is a Gordiyeh-side guard only. It never changes Tapin's token/IP whitelist setting.
setTapinRequestGuard(async () => {
  const policy = getTapinNetworkPolicy();
  if (!policy.enforce) return;
  if (!policy.expectedEgressIp || isIP(policy.expectedEgressIp) === 0) {
    throw new TapinApiError("کنترل IP تاپین در گوردیه فعال است اما IP مورداعتماد ثبت نشده؛ درخواست متوقف شد.");
  }
  let currentIp = "";
  try {
    currentIp = await getTapinEgressIp();
  } catch {
    throw new TapinApiError("کنترل IP تاپین فعال است اما دریافت IP خروجی سرور ممکن نشد؛ برای جلوگیری از درخواست ناامن، عملیات متوقف شد.");
  }
  if (currentIp !== policy.expectedEgressIp) {
    throw new TapinApiError("IP خروجی فعلی لیارا با IP مورداعتماد ثبت‌شده در گوردیه یکسان نیست؛ درخواست تاپین متوقف شد.");
  }
});

let tapinProvinceTreeCache: { value: Array<{ code: number; title: string; cities: Array<{ code: number; title: string }> }>; expiresAt: number } | null = null;

async function getTapinProvinceTree() {
  if (tapinProvinceTreeCache && tapinProvinceTreeCache.expiresAt > Date.now()) {
    return tapinProvinceTreeCache.value;
  }
  const value = await createTapinApiClientFromEnv().getProvinceTree();
  tapinProvinceTreeCache = { value, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
  return value;
}


export function checkoutShippingRecipientFingerprint(input: {
  fullName: unknown;
  phone: unknown;
  address: unknown;
  postalCode: unknown;
  provinceCode: unknown;
  cityCode: unknown;
  plaque?: unknown;
  unit?: unknown;
}) {
  const clean = {
    fullName: String(input.fullName || "").trim().replace(/\s+/g, " "),
    phone: normalizePhoneStrict(input.phone) || "",
    address: String(input.address || "").trim().replace(/\s+/g, " "),
    postalCode: normalizeDigits(String(input.postalCode || "")).replace(/\D/g, ""),
    provinceCode: Number(input.provinceCode),
    cityCode: Number(input.cityCode),
    plaque: String(input.plaque || "").trim(),
    unit: String(input.unit || "").trim(),
  };
  return CryptoVault.blindIndex(JSON.stringify(clean));
}

function resolveTapinCheckoutItems(rawItems: unknown) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 50) {
    throw new Error("سبد خرید برای استعلام ارسال باید بین ۱ تا ۵۰ قلم داشته باشد.");
  }
  const catalogPromise = commerceRepo.products.getProducts();
  return catalogPromise.then((catalog) => {
    const groups = new Map<string, {
      origin: NonNullable<ReturnType<typeof shippingDomainService.getOrigin>>;
      account: ReturnType<typeof shippingDomainService.listProviderAccounts>[number];
      packageWeightGrams: number | null;
      items: Array<{
        productId: string;
        sku: string;
        title: string;
        quantity: number;
        weightGrams: number;
        lengthCm: number;
        widthCm: number;
        heightCm: number;
        unitPriceToman: number;
      }>;
    }>();
    const seen = new Set<string>();
    for (const raw of rawItems) {
      const row = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
      const productId = String(row.productId || row.id || "").trim();
      const quantity = Number(row.quantity);
      if (!productId || seen.has(productId) || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100) {
        throw new Error("شناسه محصول یا تعداد درخواستی معتبر نیست؛ اقلام تکراری یا تعداد حدسی پذیرفته نمی‌شود.");
      }
      seen.add(productId);
      const product = catalog.find((item) => item.id === productId);
      if (!product || product.status === "UNPUBLISHED" || product.status === "KILL_LIST") {
        throw new Error("یکی از محصولات سبد خرید غیرفعال یا در فهرست حذف است.");
      }
      const offer = product.supplierOffers?.find((candidate) => candidate.id === product.selectedOfferId)
        || product.supplierOffers?.[0];
      if (!offer || offer.isActive === false || Number(offer.stock || 0) < quantity) {
        throw new Error("موجودی پیشنهاد تأمین‌کننده برای یکی از محصولات سبد خرید کافی یا فعال نیست.");
      }
      const profile = product.shippingProfile;
      const dimensions = [profile?.lengthCm, profile?.widthCm, profile?.heightCm].map(Number);
      const weightGrams = Number(profile?.weightGrams);
      if (profile?.enabled !== true ||
          !Number.isSafeInteger(weightGrams) || weightGrams <= 0 ||
          !dimensions.every((value) => Number.isSafeInteger(value) && value > 0)) {
        throw new Error("پروفایل ارسال یکی از محصولات فعال یا کامل نیست؛ وزن و هر سه بُعد واقعی را در کاتالوگ ثبت کن.");
      }
      const supplierId = String(offer.supplierId || "").trim();
      const origin = supplierId
        ? shippingDomainService.getDefaultOriginForSupplier(supplierId)
        : shippingDomainService.getDefaultWarehouseOrigin();
      if (!origin || !origin.active) {
        throw new Error("برای یکی از تأمین‌کنندگان سبد خرید مبدأ ارسال فعال و صریح تعیین نشده است.");
      }
      const account = shippingDomainService.listProviderAccounts(origin.id).find((candidate) => candidate.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED" ||
          !account.hasVerificationReference || !account.externalShopId) {
        throw new Error("اتصال تاپین مبدأ یکی از محصولات تأییدشده و فعال نیست.");
      }
      const packageWeightValue = account.settings?.checkoutPackagingWeightGrams;
      const packageWeightGrams = packageWeightValue === undefined || packageWeightValue === null
        ? null
        : Number(packageWeightValue);
      if (packageWeightGrams !== null &&
          (!Number.isSafeInteger(packageWeightGrams) || packageWeightGrams < 0 || packageWeightGrams > 10000)) {
        throw new Error("وزن اضافه بسته‌بندی ذخیره‌شده برای یکی از مبدأها معتبر نیست.");
      }
      const unitPriceToman = Number(product.retailPrice);
      if (!Number.isSafeInteger(unitPriceToman) || unitPriceToman <= 0) {
        throw new Error("قیمت تأییدشدهٔ یکی از محصولات برای نرخ‌گیری ارسال معتبر نیست.");
      }
      const existing = groups.get(origin.id) || {
        origin,
        account,
        packageWeightGrams,
        items: [],
      };
      if (existing.packageWeightGrams !== packageWeightGrams ||
          existing.account.externalShopId !== account.externalShopId) {
        throw new Error("اطلاعات اتصال یا وزن بسته‌بندی یک مبدأ در سبد خرید ناسازگار است.");
      }
      existing.items.push({
        productId,
        sku: String(product.sku || ""),
        title: String(product.title || "").slice(0, 100),
        quantity,
        weightGrams,
        lengthCm: dimensions[0],
        widthCm: dimensions[1],
        heightCm: dimensions[2],
        unitPriceToman,
      });
      groups.set(origin.id, existing);
    }
    return Array.from(groups.values());
  });
}

hybridRouter.post(
  "/shipping/tapin/checkout-options",
  async (req, res) => {
    try {
      const client = createTapinApiClientFromEnv();
      if (!client.isConfigured) {
        return res.status(503).json({
          success: false,
          code: "TAPIN_AUTH_NOT_CONFIGURED",
          error: "اتصال امن تاپین روی سرور تنظیم نشده است.",
        });
      }
      const groups = await resolveTapinCheckoutItems(req.body?.items);
      const [provinces, groupOptions] = await Promise.all([
        getTapinProvinceTree(),
        Promise.all(groups.map(async (group) => {
          const boxes = await client.getPackingBoxes(group.account.externalShopId);
          return {
            originId: group.origin.id,
            originLabel: group.origin.label,
            supplierName: group.origin.supplierName,
            packageWeightGrams: group.packageWeightGrams,
            packageWeightConfigured: group.packageWeightGrams !== null,
            items: group.items.map((item) => ({
              productId: item.productId,
              title: item.title,
              quantity: item.quantity,
              weightGrams: item.weightGrams,
              dimensionsCm: { length: item.lengthCm, width: item.widthCm, height: item.heightCm },
            })),
            boxes,
          };
        })),
      ]);
      return res.json({
        success: true,
        apiVersion: "v2",
        carrier: "TAPIN_POST",
        provinces,
        groups: groupOptions,
        quoteExpiresInSeconds: 600,
        note: "گزینه‌های سرویس/نوع مرسوله در API پست v2 endpoint پویای order/options ندارند؛ کدهای قرارداد v2 باید صریح انتخاب شوند.",
      });
    } catch (error: any) {
      const message = String(error?.message || "دریافت گزینه‌های ارسال تاپین ناموفق بود.");
      return res.status(/پروفایل|مبدأ|تأمین‌کننده|موجودی|تعداد|قیمت|بسته‌بندی|Shop ID|اتصال تاپین/.test(message) ? 409 : 502)
        .json({ success: false, code: "TAPIN_CHECKOUT_OPTIONS_FAILED", error: message });
    }
  }
);

hybridRouter.post(
  "/shipping/tapin/checkout-quote",
  async (req, res) => {
    try {
      const moneyUnit = String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase();
      if (moneyUnit !== "TOMAN" && moneyUnit !== "RIAL") {
        return res.status(503).json({
          success: false,
          code: "TAPIN_MONEY_UNIT_UNCONFIRMED",
          error: "واحد مبلغ API تاپین روی سرور تأیید نشده است؛ نرخ را بدون تأیید TOMAN/RIAL به پرداخت مشتری وصل نمی‌کنیم.",
        });
      }
      const client = createTapinApiClientFromEnv();
      if (!client.isConfigured) {
        return res.status(503).json({ success: false, code: "TAPIN_AUTH_NOT_CONFIGURED", error: "اتصال امن تاپین روی سرور تنظیم نشده است." });
      }
      const fullName = String(req.body?.customer?.fullName || "").trim().replace(/\s+/g, " ");
      const nameParts = fullName.split(" ").filter(Boolean);
      const mobile = normalizePhoneStrict(req.body?.customer?.phone);
      const address = String(req.body?.customer?.address || "").trim().slice(0, 300);
      const postalCode = normalizeDigits(String(req.body?.customer?.postalCode || "")).replace(/\D/g, "");
      const provinceCode = Number(req.body?.destinationProvinceCode);
      const cityCode = Number(req.body?.destinationCityCode);
      if (nameParts.length < 2 || !mobile || address.length < 5 ||
          !isValidIranianPostalCode(postalCode) ||
          !Number.isSafeInteger(provinceCode) || provinceCode <= 0 ||
          !Number.isSafeInteger(cityCode) || cityCode <= 0) {
        return res.status(400).json({
          success: false,
          code: "TAPIN_RECIPIENT_INVALID",
          error: "نام و نام خانوادگی، موبایل معتبر، نشانی کامل، کدپستی ۱۰ رقمی و استان/شهر مقصد از فهرست تاپین الزامی است.",
        });
      }
      const provinces = await getTapinProvinceTree();
      const province = provinces.find((row) => row.code === provinceCode);
      const city = province?.cities.find((row) => row.code === cityCode);
      if (!province || !city) {
        return res.status(409).json({ success: false, code: "TAPIN_DESTINATION_INVALID", error: "استان یا شهر مقصد در فهرست فعلی تاپین معتبر نیست." });
      }
      const groups = await resolveTapinCheckoutItems(req.body?.items);
      const choiceRows = Array.isArray(req.body?.shippingChoices) ? req.body.shippingChoices as Array<Record<string, unknown>> : [];
      if (choiceRows.length !== groups.length) {
        return res.status(400).json({ success: false, code: "TAPIN_SHIPPING_CHOICES_INCOMPLETE", error: "برای هر مبدأ تأمین‌کننده باید دقیقاً یک بسته و مجموعه گزینه ارسال انتخاب شود." });
      }
      const choicesByOrigin = new Map<string, Record<string, unknown>>();
      for (const row of choiceRows) {
        const originId = String(row.originId || "").trim();
        if (!originId || choicesByOrigin.has(originId)) {
          return res.status(400).json({ success: false, error: "گزینه‌های ارسال تکراری یا بدون شناسه مبدأ هستند." });
        }
        choicesByOrigin.set(originId, row);
      }
      const recipientFingerprint = checkoutShippingRecipientFingerprint({
        fullName,
        phone: mobile,
        address,
        postalCode,
        provinceCode,
        cityCode,
        plaque: req.body?.customer?.plaque,
        unit: req.body?.customer?.unit,
      });
      const quoteResults = await Promise.all(groups.map(async (group) => {
        if (group.packageWeightGrams === null) {
          throw new Error("وزن اضافه بسته‌بندی این مبدأ هنوز توسط مدیر ثبت نشده است.");
        }
        const choice = choicesByOrigin.get(group.origin.id);
        if (!choice) throw new Error("برای یکی از مبدأهای سبد خرید گزینه ارسال انتخاب نشده است.");
        const boxId = Number(choice.boxId);
        const packetType = Number(choice.packetType);
        const orderType = Number(choice.orderType);
        const contentType = Number(choice.contentType);
        const hasInsurance = choice.hasInsurance;
        if (!Number.isSafeInteger(boxId) || boxId <= 0 ||
            ![1, 2, 3].includes(packetType) ||
            ![1, 3, 5].includes(orderType) ||
            ![1, 2, 3].includes(contentType) ||
            typeof hasInsurance !== "boolean") {
          throw new Error("بسته، نوع بسته‌بندی، سرویس، محتوای مرسوله یا بیمه باید صریح و مطابق قرارداد پست v2 انتخاب شوند.");
        }
        const boxes = await client.getPackingBoxes(group.account.externalShopId);
        const box = boxes.find((candidate) => candidate.pk === boxId);
        if (!box) throw new Error("بسته انتخاب‌شده دیگر در فهرست زنده تاپین موجود نیست؛ گزینه‌ها را تازه‌سازی کن.");
        const boxVolume = box.length * box.width * box.height;
        let totalProductWeight = 0;
        let totalProductVolume = 0;
        const products = group.items.map((item) => {
          const productDimensions = [item.lengthCm, item.widthCm, item.heightCm].sort((a, b) => b - a);
          const boxDimensions = [box.length, box.width, box.height].sort((a, b) => b - a);
          if (productDimensions.some((value, index) => value > boxDimensions[index])) {
            throw new Error("ابعاد یکی از محصولات در بسته انتخاب‌شده جا نمی‌گیرد.");
          }
          totalProductWeight += item.weightGrams * item.quantity;
          totalProductVolume += item.lengthCm * item.widthCm * item.heightCm * item.quantity;
          const price = moneyUnit === "RIAL" ? item.unitPriceToman * 10 : item.unitPriceToman;
          if (!Number.isSafeInteger(price) || price <= 0) throw new Error("ارزش کالا برای API تاپین معتبر نیست.");
          return {
            count: item.quantity,
            discount: 0,
            price,
            title: item.title,
            weight: item.weightGrams,
            product_id: null,
          };
        });
        if (totalProductVolume > boxVolume || totalProductWeight + group.packageWeightGrams < 50 ||
            totalProductWeight + group.packageWeightGrams > 30000) {
          throw new Error("حجم تقریبی کالاها یا وزن کل کالا به‌همراه بسته‌بندی با محدوده بسته انتخاب‌شده سازگار نیست.");
        }
        const accountSettings = group.account.settings || {};
        const fromProvince = Number(accountSettings.provinceCode);
        const fromCity = Number(accountSettings.cityCode);
        if (!Number.isSafeInteger(fromProvince) || fromProvince <= 0 || !Number.isSafeInteger(fromCity) || fromCity <= 0) {
          throw new Error("کد استان/شهر مبدأ از Shop Detail تأییدشده تاپین در دسترس نیست.");
        }
        const payload: Record<string, unknown> = {
          shop_id: group.account.externalShopId,
          address,
          city_code: cityCode,
          province_code: provinceCode,
          description: String(req.body?.customer?.note || "").slice(0, 250) || null,
          email: String(req.body?.customer?.email || "").trim() || null,
          employee_code: -1,
          first_name: nameParts.slice(0, -1).join(" ").slice(0, 30),
          last_name: nameParts[nameParts.length - 1].slice(0, 40),
          mobile,
          phone: null,
          postal_code: postalCode,
          pay_type: 1,
          order_type: orderType,
          box_id: boxId,
          packet_type: packetType,
          content_type: contentType,
          has_insurance: hasInsurance,
          non_standard_package: false,
          pre_paid_price: 0,
          packaging_price: 0,
          package_weight: group.packageWeightGrams,
          products,
        };
        const envelope = await client.checkPrice(payload);
        const rawTotal = Number(envelope.entries.total_price);
        if (!Number.isSafeInteger(rawTotal) || rawTotal < 0) {
          throw new Error("تاپین مبلغ کل صحیح و معتبر برای نرخ‌گیری برنگرداند.");
        }
        const amountToman = moneyUnit === "RIAL" ? Math.ceil(rawTotal / 10) : rawTotal;
        const stored = shippingDomainService.createQuote({
          orderId: null,
          originId: group.origin.id,
          provider: "TAPIN",
          carrierCode: "TAPIN_POST_V2",
          carrierName: "پست تاپین",
          serviceCode: String(orderType),
          serviceName: orderType === 1 ? "پیشتاز" : orderType === 3 ? "ویژه" : "اکسپرس",
          amount: amountToman,
          currency: "IRT",
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          request: {
            tapin: payload,
            gordiyeh: {
              checkout: true,
              originId: group.origin.id,
              items: group.items.map((item) => ({
                orderItemKey: item.productId,
                quantity: item.quantity,
                weightGrams: item.weightGrams,
                lengthCm: item.lengthCm,
                widthCm: item.widthCm,
                heightCm: item.heightCm,
                unitPriceToman: item.unitPriceToman,
                sku: item.sku,
              })),
              recipientFingerprint,
              recipientMobile: mobile,
              tapinMoneyUnit: moneyUnit,
              destinationProvinceCode: provinceCode,
              destinationCityCode: cityCode,
              packageWeightGrams: group.packageWeightGrams,
              box: { pk: box.pk, length: box.length, width: box.width, height: box.height },
            },
          },
          response: { ...envelope.entries, total_price_raw: rawTotal, tapin_money_unit: moneyUnit },
        });
        return {
          quoteId: stored.id,
          originId: group.origin.id,
          originLabel: group.origin.label,
          serviceName: stored.serviceName,
          amount: amountToman,
          currency: "IRT",
          expiresAt: stored.expiresAt,
          itemCount: group.items.length,
          packageWeightGrams: group.packageWeightGrams,
          totalProductWeightGrams: totalProductWeight,
          totalWeightGrams: totalProductWeight + group.packageWeightGrams,
        };
      }));
      const totalShippingCost = quoteResults.reduce((sum, quote) => sum + quote.amount, 0);
      if (!Number.isSafeInteger(totalShippingCost)) throw new Error("جمع هزینه ارسال از محدوده عدد صحیح مجاز خارج است.");
      const expiresAt = quoteResults.reduce((earliest, quote) =>
        quote.expiresAt < earliest ? quote.expiresAt : earliest, quoteResults[0]?.expiresAt || new Date().toISOString());
      return res.json({
        success: true,
        apiVersion: "v2",
        quotes: quoteResults,
        shippingQuoteIds: quoteResults.map((quote) => quote.quoteId),
        totalShippingCost,
        currency: "IRT",
        expiresAt,
        appliedToOrder: false,
        warning: "این نرخ‌ها از API زنده تاپین دریافت شده‌اند؛ پیش از ثبت سفارش، سرور دوباره نرخ را بررسی می‌کند.",
      });
    } catch (error: any) {
      const message = String(error?.message || "دریافت نرخ ارسال تاپین ناموفق بود.");
      const status = /Shop ID|اتصال تاپین|مبدأ|پروفایل|وزن اضافه بسته‌بندی|موجودی|ابعاد|حجم|بسته‌بندی/.test(message) ? 409 : 502;
      return res.status(status).json({ success: false, code: "TAPIN_CHECKOUT_QUOTE_FAILED", error: message });
    }
  }
);

function tapinStatusToShipmentStatus(rawStatus: number): import("../services/shippingDomainService").ShipmentStatus | null {
  const mapping: Record<number, import("../services/shippingDomainService").ShipmentStatus> = {
    [-1]: "BOOKING_PENDING",
    0: "BOOKING_PENDING",
    1: "LABEL_READY",
    2: "PICKUP_PENDING",
    // Tapin status 3 means an error in the ready-to-send declaration, not cancellation.
    3: "UNKNOWN",
    4: "DELIVERY_FAILED",
    5: "PICKED_UP",
    6: "DELIVERY_FAILED",
    7: "DELIVERED",
    8: "IN_TRANSIT",
    9: "DELIVERY_FAILED",
    10: "RETURN_INITIATED",
    11: "RETURNED",
    12: "DELIVERY_FAILED",
    13: "IN_TRANSIT",
    14: "OUT_FOR_DELIVERY",
    15: "OUT_FOR_DELIVERY",
    16: "OUT_FOR_DELIVERY",
    17: "DELIVERED",
    18: "DELIVERY_FAILED",
    50: "PICKUP_PENDING",
    80: "CANCELLED",
    81: "UNKNOWN",
    82: "PICKED_UP",
    83: "RETURN_INITIATED",
    100: "BOOKING_PENDING",
    101: "UNKNOWN",
    102: "RETURNED",
    103: "BOOKING_PENDING",
    [-100]: "BOOKING_PENDING",
  };
  return mapping[rawStatus] || null;
}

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
// DURABLE ADMIN NOTIFICATION INBOX (PER-STAFF READ STATE)
// ============================================================================
hybridRouter.get("/admin/inbox", requirePermission("orders.notifications", "VIEW"), (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) return res.status(401).json({ success: false, error: "احراز هویت مدیر الزامی است." });
  try {
    const result = adminNotificationInbox.listForActor({
      actorId: actor.username,
      role: actor.role,
      unreadOnly: String(req.query.unreadOnly || "") === "true",
      limit: Number(req.query.limit) || 50,
      before: typeof req.query.before === "string" ? req.query.before : undefined,
    });
    return res.json({ success: true, ...result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || "دریافت صندوق اعلان‌ها ناموفق بود." });
  }
});

hybridRouter.post("/admin/inbox/read-all", requirePermission("orders.notifications", "EDIT"), (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) return res.status(401).json({ success: false, error: "احراز هویت مدیر الزامی است." });
  try {
    const updated = adminNotificationInbox.markAllRead(actor.username, actor.role);
    return res.json({ success: true, updated });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || "ثبت وضعیت خوانده‌شدن اعلان‌ها ناموفق بود." });
  }
});

hybridRouter.post("/admin/inbox/:id/read", requirePermission("orders.notifications", "EDIT"), (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) return res.status(401).json({ success: false, error: "احراز هویت مدیر الزامی است." });
  try {
    const updated = adminNotificationInbox.markRead(req.params.id, actor.username, actor.role);
    if (!updated) return res.status(404).json({ success: false, error: "اعلان پیدا نشد یا برای نقش شما قابل مشاهده نیست." });
    return res.json({ success: true, read: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || "ثبت وضعیت اعلان ناموفق بود." });
  }
});

// ============================================================================
// PROVIDER-SPECIFIC SMS EVENT TEMPLATES, CREDENTIALS AND ADMIN RECIPIENTS
// ============================================================================
hybridRouter.get("/admin/sms/roles", requirePermission("settings.system", "VIEW"), (_req, res) => {
  const builtins = BUILTIN_ROLE_DEFINITIONS.map((role) => ({ key: role.id, label: role.label }));
  const custom = CommerceDB.listCustomRoles().map((role) => ({ key: role.id, label: role.label }));
  const roles = [...builtins, ...custom.filter((role) => !BUILTIN_ROLE_DEFINITIONS.some((item) => item.id === role.key))];
  return res.json({ success: true, roles });
});

hybridRouter.get("/admin/sms/config", requirePermission("settings.system", "VIEW"), (_req, res) => {
  return res.json({
    success: true,
    bindings: smsEventTemplates.listBindings(),
    providers: smsEventTemplates.listProviderCredentialStatus(),
    adminRecipients: smsEventTemplates.listAdminRecipients(),
  });
});

hybridRouter.get("/admin/sms/deliveries", requirePermission("settings.system", "VIEW"), (req, res) => {
  try {
    const limit = Number(req.query.limit) || 100;
    return res.json({ success: true, events: smsEventTemplates.listDeliveryEvents(limit) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || "دریافت تاریخچه پیامک ناموفق بود." });
  }
});

hybridRouter.put("/admin/sms/templates", requirePermission("settings.system", "EDIT"), (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) return res.status(401).json({ success: false, error: "احراز هویت مدیر الزامی است." });
  try {
    const binding = smsEventTemplates.upsertBinding(req.body, actor.username);
    return res.json({ success: true, binding });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || "ذخیره قالب پیامک ناموفق بود." });
  }
});

hybridRouter.put("/admin/sms/providers/:provider/credentials", requirePermission("settings.system", "EDIT"), (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) return res.status(401).json({ success: false, error: "احراز هویت مدیر الزامی است." });
  try {
    const provider = String(req.params.provider || "").toUpperCase() as SmsProviderKey;
    const status = smsEventTemplates.saveProviderCredentials(provider, req.body || {}, actor.username);
    return res.json({ success: true, provider: status });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || "ذخیره تنظیمات سرویس‌دهنده ناموفق بود." });
  }
});

hybridRouter.post("/admin/sms/recipients", requirePermission("settings.system", "EDIT"), (req, res) => {
  const actor = getRequestAuthActor(req);
  if (!actor) return res.status(401).json({ success: false, error: "احراز هویت مدیر الزامی است." });
  try {
    const recipients = smsEventTemplates.addAdminRecipient({
      label: String(req.body?.label || ""),
      phone: String(req.body?.phone || ""),
      roles: Array.isArray(req.body?.roles) ? req.body.roles : [],
    }, actor.username);
    return res.status(201).json({ success: true, recipients });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || "ثبت گیرنده پیامک مدیران ناموفق بود." });
  }
});

hybridRouter.patch("/admin/sms/recipients/:id/status", requirePermission("settings.system", "EDIT"), (req, res) => {
  try {
    const recipients = smsEventTemplates.setAdminRecipientEnabled(req.params.id, req.body?.enabled === true);
    return res.json({ success: true, recipients });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || "تغییر وضعیت گیرنده پیامک ناموفق بود." });
  }
});

hybridRouter.post("/admin/sms/test", requirePermission("settings.system", "EDIT"), async (req, res) => {
  if (req.body?.confirm !== true) {
    return res.status(400).json({ success: false, error: "برای ارسال پیامک واقعی آزمایشی، تأیید صریح الزامی است." });
  }
  try {
    const eventKey = String(req.body?.eventKey || "").trim().toUpperCase();
    const eventDefinition = getNotificationEventDefinition(eventKey);
    const recipientType = req.body?.recipientType === "ADMIN" ? "ADMIN" : "CUSTOMER";
    const phone = String(req.body?.phone || "").trim();
    if (!eventDefinition) {
      return res.status(400).json({ success: false, error: "رویداد انتخاب‌شده در کاتالوگ اعلان‌ها وجود ندارد." });
    }
    if ((recipientType === "CUSTOMER" && eventDefinition.audience === "ADMIN") ||
        (recipientType === "ADMIN" && eventDefinition.audience === "CUSTOMER")) {
      return res.status(400).json({ success: false, error: "نوع گیرنده با مخاطب تعریف‌شده برای این رویداد سازگار نیست." });
    }
    if (eventDefinition.marketingConsentRequired && recipientType === "CUSTOMER" && !CommerceDB.hasMarketingSmsConsent(phone)) {
      return res.status(403).json({ success: false, error: "ارسال پیام بازاریابی بدون رضایت فعال پیامکی مشتری مجاز نیست." });
    }
    const result = await smsEventTemplates.sendEvent({
      eventKey,
      recipientType,
      recipient: phone,
      parameters: req.body?.parameters && typeof req.body.parameters === "object" ? req.body.parameters : {},
      dedupeKey: `manual-sms-test:${crypto.randomUUID()}`,
    });
    return res.status(result.success ? 200 : 502).json({ success: result.success, error: result.error, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || "ارسال پیامک آزمایشی ناموفق بود." });
  }
});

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
hybridRouter.get(
  "/admin/orders/:id/details",
  requirePermission(["orders.operations", "orders.payments_refunds", "orders.state_manage", "orders.manager_approve"], "VIEW"),
  (req, res) => {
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

hybridRouter.post(
  "/admin/orders/:id/payment/reconcile",
  requirePermission("orders.payments_refunds", "EDIT"),
  async (req, res) => {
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

hybridRouter.post(
  "/admin/orders/:id/state",
  requirePermission("orders.state_manage", "EDIT"),
  (req, res) => {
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
      const paymentTransactions = CommerceDB.getPaymentTransactionsByOrder(order.id);
      if (paymentTransactions.some((transaction) => String(transaction.status).toUpperCase() === "SUCCESS")) {
        return res.status(409).json({
          error: "برای سفارشی که پرداخت موفق ثبت‌شده دارد، لغو مستقیم مجاز نیست؛ ابتدا گردش کار بازپرداخت و تطبیق مالی را انجام دهید.",
          code: "PAID_ORDER_REQUIRES_REFUND",
        });
      }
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
      void dispatchHybridNotification({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType: "ORDER_CANCELLED",
        recipientPhone: order.phone,
        customerName: order.customerName,
      }).catch(() => {});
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
      const supValidation = CommerceDB.validateOrderSupplierConfirmations(order);
      if (!supValidation.ok) {
        const firstFail = supValidation.failures[0];
        return res.status(409).json({
          error: `تأیید معتبر تأمین‌کننده یا تأیید مستقیم مدیر برای کالای «${firstFail.title}» (${firstFail.productId}) وجود ندارد: ${firstFail.reasonFa}`,
          code: "SUPPLIER_VERIFICATION_REQUIRED",
          failures: supValidation.failures,
        });
      }
      const fulfillmentApproval = buildFulfillmentApproval(supValidation.verifiedItems);
      const updated = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
        order: {
          ...curr,
          ...(fulfillmentApproval ? { fulfillmentApproval } : {}),
        },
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
        details: {
          verifiedItems: supValidation.verifiedItems,
          fulfillmentApproval,
        },
      });
      void dispatchHybridNotification({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType: "ORDER_FULFILLING",
        recipientPhone: order.phone,
        customerName: order.customerName,
      }).catch(() => {});
      return res.json({ success: true, order: updated, fulfillmentApproval });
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
      void dispatchHybridNotification({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType: "ORDER_DELIVERED",
        recipientPhone: order.phone,
        customerName: order.customerName,
      }).catch(() => {});
      return res.json({ success: true, order: updated });
    }

    return res.status(400).json({ error: "عملیات درخواستی نامعتبر است." });
  } catch (err: any) {
    const statusCode = Number(err?.statusCode) || 500;
    return res.status(statusCode).json({
      error: statusCode >= 400 && statusCode < 500 ? err?.message : "خطا در تغییر وضعیت سفارش",
      ...(err?.code ? { code: err.code } : {}),
    });
  }
});

// ============================================================================
// PHASE 3: SUPPLIER AVAILABILITY & MANAGER DIRECT APPROVAL (AUDITABLE)
// ============================================================================
function buildFulfillmentApproval(
  verifiedItems: ReturnType<typeof CommerceDB.validateOrderSupplierConfirmations>["verifiedItems"]
) {
  const primary = verifiedItems[0];
  if (!primary) return undefined;
  const hasManagerApproval = verifiedItems.some((v) => v.approvedByType === "MANAGER");
  return {
    approvedByType: hasManagerApproval ? ("MANAGER" as const) : primary.approvedByType,
    verifiedBy: primary.verifiedBy,
    verifiedByRole: primary.verifiedByRole || undefined,
    verifiedAt: primary.verifiedAt,
    note: primary.note || undefined,
    items: verifiedItems,
  };
}

async function handleOrderVerifyOrManagerApprove(
  req: express.Request,
  res: express.Response,
  forcedStatus?: "MANAGER_APPROVED"
) {
  try {
    const actor = getRequestAuthActor(req);
    const order = CommerceDB.getOrderByIdOrNumber(req.params.id);
    if (!order) {
      return res.status(404).json({ error: "سفارش یافت نشد." });
    }

    const status = forcedStatus || String(req.body?.status || "MANUAL_CONFIRMED").toUpperCase();
    const rawSource = String(req.body?.source || (status === "MANAGER_APPROVED" ? "MANAGER" : "MANUAL")).toUpperCase();
    if (rawSource === "SEED" || status === "SEED") {
      return res.status(400).json({ error: "داده اولیه کاتالوگ (SEED) به عنوان تأییدیه معتبر قابل ثبت نیست." });
    }
    if (status !== "MANUAL_CONFIRMED" && status !== "UNAVAILABLE" && status !== "MANAGER_APPROVED") {
      return res.status(400).json({
        error: "وضعیت تأیید باید MANUAL_CONFIRMED، MANAGER_APPROVED یا UNAVAILABLE باشد.",
      });
    }

    if (status === "MANAGER_APPROVED" && !actorHasPermission(actor, "orders.manager_approve", "APPROVE")) {
      return res.status(403).json({
        error: "حساب یا نقش شما مجوز تأیید مستقیم به جای تأمین‌کننده (APPROVE) را ندارد.",
        code: "MANAGER_APPROVAL_FORBIDDEN",
      });
    }
    if (status !== "MANAGER_APPROVED" && !actorHasPermission(actor, "orders.operations", "EDIT")) {
      return res.status(403).json({
        error: "حساب یا نقش شما مجوز ثبت استعلام تأمین‌کننده (EDIT) را ندارد.",
        code: "RBAC_ACTION_FORBIDDEN",
      });
    }

    const hasExplicitStock =
      req.body?.confirmedStock !== undefined && req.body?.confirmedStock !== null && req.body?.confirmedStock !== "";
    const parsedStock = hasExplicitStock ? Math.max(0, Math.round(Number(req.body.confirmedStock))) : undefined;
    const hasExplicitPrice =
      req.body?.confirmedPurchasePrice !== undefined &&
      req.body?.confirmedPurchasePrice !== null &&
      req.body?.confirmedPurchasePrice !== "";
    const parsedPrice = hasExplicitPrice ? Math.max(0, Math.round(Number(req.body.confirmedPurchasePrice))) : undefined;

    const note = String(req.body?.note || req.body?.reason || "").trim().slice(0, 500);
    const targetProductId = String(req.body?.productId || "").trim();

    if (status === "UNAVAILABLE" && !note) {
      return res.status(400).json({ error: "در صورت عدم موجودی تامین‌کننده، ثبت توضیح الزامی است." });
    }
    if (status === "MANAGER_APPROVED" && note.length < 4) {
      return res.status(400).json({
        error: "برای تأیید مستقیم مدیر به جای استعلام تأمین‌کننده، ثبت دلیل یا یادداشت (حداقل ۴ کاراکتر) الزامی است.",
      });
    }
    if (status === "MANUAL_CONFIRMED") {
      const checkPrice = parsedPrice ?? Math.max(0, Math.round(Number(order.supplierCost ?? 0)));
      if (!Number.isFinite(checkPrice) || checkPrice <= 0) {
        return res.status(400).json({ error: "برای تایید موجودی، ثبت قیمت خرید معتبر (بزرگتر از صفر) الزامی است." });
      }
    }

    const itemsList = Array.isArray(order.items) ? order.items : [];
    const targetItems = targetProductId
      ? itemsList.filter((it: any) => it.id === targetProductId || it.sku === targetProductId)
      : itemsList;

    if (targetItems.length === 0) {
      return res.status(404).json({ error: "کالای موردنظر در اقلام این سفارش یافت نشد." });
    }

    const effectiveSource = status === "MANAGER_APPROVED" ? "MANAGER" : "MANUAL";
    const contactMethod =
      status === "MANAGER_APPROVED"
        ? `تایید مستقیم مدیر (${actor.displayName || actor.username})`
        : String(req.body?.contactMethod || "تلفن / واتساپ").trim().slice(0, 60);

    const nowIso = new Date().toISOString();
    const supplierConfirmationsSaved: any[] = [];
    const requestedSupplierId = String(req.body?.supplierId || "").trim();
    const requestedSupplierName = String(req.body?.supplierName || "").trim();
    const suppliers = CommerceDB.getSuppliers();
    const products = await commerceRepo.products.getProducts();

    let resolvedTotalCost = 0;
    let minResolvedStock = Number.POSITIVE_INFINITY;

    for (const item of targetItems) {
      const prod = products.find((p) => p.id === item.id || (item.sku && p.sku === item.sku));
      const prodId = prod?.id || String(item.id || "").trim();
      const targetOfferId = item.offerId || prod?.selectedOfferId || prod?.supplierOffers?.[0]?.id;
      const matchedOffer = prod?.supplierOffers?.find((o) => o.id === targetOfferId);
      const supId = requestedSupplierId || matchedOffer?.supplierId || "";
      const matchedSup = suppliers.find((s) => s.id === supId || s.name === requestedSupplierName);
      const supName =
        requestedSupplierName ||
        matchedSup?.name ||
        matchedOffer?.supplierName ||
        order.routingSupplier ||
        (status === "MANAGER_APPROVED" ? `تأیید مستقیم مدیر (${actor.username})` : "تامین‌کننده ثبت‌شده");

      const orderedQty = Math.max(1, Math.trunc(Number(item.quantity || 1)));
      const resolvedItemStock =
        parsedStock !== undefined
          ? parsedStock
          : status === "MANAGER_APPROVED"
          ? orderedQty
          : 1;

      const fallbackUnitPrice = Number(
        matchedOffer?.offerPrice || prod?.baseCost || item.unitCost || order.supplierCost || item.unitPrice || 0
      );
      const resolvedItemPrice =
        parsedPrice !== undefined && parsedPrice > 0
          ? parsedPrice
          : fallbackUnitPrice > 0
          ? fallbackUnitPrice
          : Math.max(0, Math.round(Number(order.supplierCost ?? 0)));

      if ((status === "MANUAL_CONFIRMED" || status === "MANAGER_APPROVED") && (!Number.isFinite(resolvedItemPrice) || resolvedItemPrice <= 0)) {
        return res.status(400).json({
          error: `قیمت تمام‌شده/تأمین معتبر برای کالای «${item.title || prodId}» مشخص نیست؛ لطفاً مبلغ خرید را وارد کنید.`,
        });
      }

      resolvedTotalCost += resolvedItemPrice * orderedQty;
      minResolvedStock = Math.min(minResolvedStock, resolvedItemStock);

      // Update catalog offer verification only when actual supplier verification (not manager direct bypass) happened
      if (status !== "MANAGER_APPROVED" && prod && Array.isArray(prod.supplierOffers)) {
        prod.supplierOffers = prod.supplierOffers.map((off) =>
          off.id === targetOfferId
            ? {
                ...off,
                verificationSource: "MANUAL" as const,
                lastCheckedAt: nowIso,
                verifiedBy: actor.username,
                verificationNote: note || `استعلام از طریق ${contactMethod}`,
                ...(status === "UNAVAILABLE"
                  ? { stock: 0, isActive: false }
                  : status === "MANUAL_CONFIRMED"
                  ? {
                      isActive: true,
                      ...(resolvedItemStock > 0 ? { stock: Math.max(Number(off.stock || 0), resolvedItemStock) } : {}),
                    }
                  : {}),
              }
            : off
        );
        await commerceRepo.products.saveProduct(prod);
      }

      supplierConfirmationsSaved.push(
        CommerceDB.recordSupplierConfirmation({
          orderId: order.id,
          orderNumber: order.orderNumber,
          productId: prodId,
          offerId: targetOfferId || null,
          supplierId: supId || null,
          supplierName: supName,
          confirmedPrice: resolvedItemPrice,
          availableQuantity: resolvedItemStock,
          status: status as "MANUAL_CONFIRMED" | "MANAGER_APPROVED" | "UNAVAILABLE",
          source: effectiveSource,
          confirmationMethod: contactMethod,
          note: note || (status === "MANAGER_APPROVED" ? "تایید مستقیم مدیر کل" : "استعلام دستی انجام شد"),
          verifiedBy: actor.username,
          verifiedByRole: actor.role,
        })
      );
    }

    const summaryPrice = parsedPrice !== undefined && parsedPrice > 0 ? parsedPrice : resolvedTotalCost || Number(order.supplierCost || 0);
    const summaryStock = Number.isFinite(minResolvedStock) ? minResolvedStock : parsedStock ?? 1;

    const revenue = Number(order.totalAmount || 0) - Number(order.shippingCost || 0);
    const marginAfterCheck = revenue - summaryPrice;
    const marginPercentAfterCheck = revenue > 0 ? Math.round((marginAfterCheck / revenue) * 1000) / 10 : 0;
    const costDelta = summaryPrice - Number(order.supplierCost || 0);
    const costWarning =
      summaryPrice > revenue
        ? "هشدار جدی: قیمت خرید تاییدشده بالاتر از مبلغ فروش به مشتری است (زیان خالص)!"
        : costDelta > 0 && marginPercentAfterCheck < 8
        ? `هشدار حاشیه سود: با افزایش قیمت خرید، مارجین سفارش به ${marginPercentAfterCheck}٪ کاهش یافت.`
        : undefined;

    const overallValidation = CommerceDB.validateOrderSupplierConfirmations(order);
    const hasManagerVerified = overallValidation.verifiedItems.some((v) => v.approvedByType === "MANAGER");
    const effectiveSummaryStatus =
      status === "UNAVAILABLE"
        ? "UNAVAILABLE"
        : overallValidation.ok
        ? hasManagerVerified || status === "MANAGER_APPROVED"
          ? "MANAGER_APPROVED"
          : "MANUAL_CONFIRMED"
        : "UNVERIFIED";

    const fulfillmentApproval = buildFulfillmentApproval(overallValidation.verifiedItems);
    const approvedByType =
      status === "MANAGER_APPROVED" || hasManagerVerified ? "MANAGER" : "SUPPLIER_MANUAL";

    const updatedOrder = CommerceDB.updateOrderDataAtomic(order.id, (curr) => ({
      order: {
        ...curr,
        supplierCost: summaryPrice > 0 ? summaryPrice : curr.supplierCost,
        supplierVerification: {
          status: effectiveSummaryStatus,
          source: effectiveSource,
          approvedByType,
          confirmedStock: summaryStock,
          confirmedPurchasePrice: summaryPrice,
          contactMethod,
          note: note || (status === "MANAGER_APPROVED" ? "تایید مستقیم مدیر کل" : "استعلام دستی انجام شد"),
          verifiedBy: actor.username,
          verifiedByDisplayName: actor.displayName || actor.username,
          verifiedByRole: actor.role,
          verifiedAt: nowIso,
          items: overallValidation.verifiedItems,
          ...(costWarning ? { lastError: costWarning } : {}),
        },
        ...(fulfillmentApproval ? { fulfillmentApproval } : {}),
      },
    }));

    CommerceDB.recordAdminOperation({
      operationType: status === "MANAGER_APPROVED" ? "MANAGER_FULFILLMENT_APPROVE" : "MANUAL_SUPPLIER_VERIFY",
      mode: "MANUAL",
      targetType: "ORDER",
      targetId: order.orderNumber,
      actor: actor.username,
      actorRole: actor.role,
      reason: note || (status === "MANAGER_APPROVED" ? "تایید مستقیم مدیر پیش از ارسال" : `تایید تامین‌کننده از طریق ${contactMethod}`),
      details: {
        orderId: order.id,
        targetProductId: targetProductId || "ALL",
        status,
        source: effectiveSource,
        approvedByType,
        verifiedBy: actor.username,
        verifiedByRole: actor.role,
        overallConfirmed: overallValidation.ok,
        confirmedStock: summaryStock,
        confirmedPurchasePrice: summaryPrice,
        marginPercentAfterCheck,
        costWarning,
      },
    });

    if (status === "UNAVAILABLE" || status === "MANUAL_CONFIRMED" || status === "MANAGER_APPROVED") {
      void dispatchHybridNotification({
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventType: status === "UNAVAILABLE" ? "ORDER_STOCK_UNAVAILABLE" : "ORDER_CONFIRMED",
        recipientPhone: order.phone,
        customerName: order.customerName,
      }).catch(() => {});
    }

    return res.json({
      success: true,
      order: updatedOrder,
      supplierConfirmations: supplierConfirmationsSaved,
      fulfillmentApproval,
      allItemsVerified: overallValidation.ok,
      unverifiedFailures: overallValidation.failures,
      marginPercentAfterCheck,
      costWarning,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت تایید پیش از آماده‌سازی" });
  }
}

hybridRouter.post(
  "/admin/orders/:id/supplier-verify",
  requirePermission(["orders.operations", "orders.manager_approve"], "EDIT"),
  (req, res) => handleOrderVerifyOrManagerApprove(req, res)
);

// ============================================================================
// DATABASE BACKUP STATUS AND MANUAL RUN
// ============================================================================
hybridRouter.get(
  "/admin/system/backup/status",
  requirePermission("settings.system", "VIEW"),
  async (_req, res) => {
    try {
      const scheduler = getDatabaseBackupScheduler();
      if (!scheduler) return res.status(503).json({ success: false, error: "سرویس پشتیبان‌گیری راه‌اندازی نشده است." });
      return res.json({ success: true, backup: await scheduler.getOperationalStatus() });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error?.message || "دریافت وضعیت پشتیبان‌گیری ناموفق بود." });
    }
  }
);

hybridRouter.post(
  "/admin/system/backup/run",
  requirePermission("settings.system", "EDIT"),
  async (req, res) => {
    try {
      const scheduler = getDatabaseBackupScheduler();
      if (!scheduler) return res.status(503).json({ success: false, error: "سرویس پشتیبان‌گیری راه‌اندازی نشده است." });
      const actor = getRequestAuthActor(req);
      const result = await scheduler.runNow();
      try {
        CommerceDB.recordAdminOperation({
          operationType: "DATABASE_BACKUP_MANUAL_RUN",
          mode: "MANUAL",
          targetType: "DATABASE_BACKUP",
          targetId: result.status === "SUCCESS" ? result.backupPath.split(/[\\/]/).pop() || "snapshot" : "manual-run",
          actor: actor.username,
          actorRole: actor.role,
          reason: result.status === "SUCCESS" ? "اجرای دستی پشتیبان‌گیری دیتابیس"
            : result.status === "FAILED" ? result.error : `Backup status: ${result.status}`,
          details: result.status === "SUCCESS"
            ? { sizeBytes: result.sizeBytes, offsiteStatus: result.offsiteStatus }
            : { status: result.status },
        });
      } catch (auditError: any) {
        console.error("[DatabaseBackup] Audit log write failed:", auditError?.message || auditError);
      }
      if (result.status === "FAILED") return res.status(502).json({ success: false, error: result.error, result });
      if (result.status === "LOCKED") return res.status(409).json({ success: false, error: "پشتیبان‌گیری دیگری در حال اجراست.", result });
      if (result.status === "DISABLED") return res.status(503).json({ success: false, error: "پشتیبان‌گیری دستی در دسترس نیست.", result });
      return res.json({ success: true, result, backup: await scheduler.getOperationalStatus() });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error?.message || "اجرای پشتیبان‌گیری ناموفق بود." });
    }
  }
);

hybridRouter.post(
  "/admin/orders/:id/manager-approve",
  requirePermission("orders.manager_approve", "APPROVE"),
  (req, res) => handleOrderVerifyOrManagerApprove(req, res, "MANAGER_APPROVED")
);

// ============================================================================
 // Tapin's own IP whitelist is controlled only in its token-management panel.
 // This endpoint manages an optional local fail-closed guard inside Gordiyeh.
hybridRouter.get(
  "/admin/shipping/tapin/network",
  requirePermission("orders.operations", "VIEW"),
  async (_req, res) => {
    try {
      const policy = getTapinNetworkPolicy();
      const currentEgressIp = await getTapinEgressIp(true);
      return res.json({
        success: true,
        policy,
        currentEgressIp,
        matchesExpectedIp: Boolean(policy.expectedEgressIp && currentEgressIp === policy.expectedEgressIp),
        tapinPanelRequired: true,
        tapinPanelUrl: "https://panel.tapin.ir/",
      });
    } catch (error: any) {
      return res.status(503).json({
        success: false,
        error: error?.message || "دریافت IP خروجی سرور ناموفق بود.",
        policy: getTapinNetworkPolicy(),
        tapinPanelRequired: true,
      });
    }
  }
);

hybridRouter.put(
  "/admin/shipping/tapin/network",
  requirePermission("orders.operations", "EDIT"),
  async (req, res) => {
    try {
      if (typeof req.body?.enforce !== "boolean") {
        return res.status(400).json({ success: false, error: "وضعیت کنترل IP گوردیه باید روشن یا خاموش باشد." });
      }
      const current = getTapinNetworkPolicy();
      if (req.body.enforce) {
        const currentEgressIp = await getTapinEgressIp(true);
        const expectedEgressIp = String(req.body?.expectedEgressIp || current.expectedEgressIp || "").trim();
        if (isIP(expectedEgressIp) === 0 || expectedEgressIp !== currentEgressIp) {
          return res.status(409).json({
            success: false,
            code: "TAPIN_EGRESS_IP_MISMATCH",
            currentEgressIp,
            error: "برای روشن‌کردن کنترل، IP مورداعتماد باید دقیقاً با IP خروجی فعلی لیارا برابر باشد.",
          });
        }
        const next = { enforce: true, expectedEgressIp, updatedAt: new Date().toISOString() };
        CommerceDB.setKvJson("tapin_network_policy_v1", next);
        const actor = getRequestAuthActor(req);
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_TAPIN_LOCAL_IP_GUARD_ENABLED",
          mode: "MANUAL",
          targetType: "SYSTEM",
          targetId: "tapin-network-policy",
          actor: actor.username,
          actorRole: actor.role,
          reason: "فعال‌سازی کنترل تطبیق IP خروجی در گوردیه",
          details: { expectedEgressIp },
        });
        return res.json({
          success: true,
          policy: next,
          currentEgressIp,
          matchesExpectedIp: true,
          message: "کنترل داخلی IP در گوردیه فعال شد؛ محدودیت واقعی پنل تاپین باید جداگانه تنظیم شود.",
        });
      }
      const next = {
        enforce: false,
        expectedEgressIp: current.expectedEgressIp,
        updatedAt: new Date().toISOString(),
      };
      CommerceDB.setKvJson("tapin_network_policy_v1", next);
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_LOCAL_IP_GUARD_DISABLED",
        mode: "MANUAL",
        targetType: "SYSTEM",
        targetId: "tapin-network-policy",
        actor: actor.username,
        actorRole: actor.role,
        reason: "غیرفعال‌سازی کنترل تطبیق IP در گوردیه",
        details: { expectedEgressIp: next.expectedEgressIp },
      });
      return res.json({
        success: true,
        policy: next,
        message: "فقط کنترل داخلی گوردیه خاموش شد؛ تنظیم IP whitelist در پنل تاپین تغییر نکرد.",
      });
    } catch (error: any) {
      return res.status(503).json({ success: false, error: error?.message || "تغییر کنترل IP گوردیه ناموفق بود." });
    }
  }
);

// SHIPPING ORIGIN MANAGEMENT — local-only until Tapin Shop ID verification
 // ============================================================================
hybridRouter.get(
  "/admin/shipping/origins",
  requirePermission("orders.operations", "VIEW"),
  (_req, res) => {
    try {
      const origins = shippingDomainService.listOrigins().map((origin) => ({
        ...origin,
        providerAccounts: shippingDomainService.listProviderAccounts(origin!.id).map((account) => ({
          id: account.id,
          originId: account.originId,
          provider: account.provider,
          externalShopId: account.externalShopId,
          enabled: account.enabled,
          verificationStatus: account.verificationStatus,
          verifiedAt: account.verifiedAt,
          verifiedBy: account.verifiedBy,
          checkoutPackagingWeightGrams: account.provider === "TAPIN" && account.settings?.checkoutPackagingWeightGrams !== undefined
            ? Number(account.settings.checkoutPackagingWeightGrams)
            : null,
          createdAt: account.createdAt,
          updatedAt: account.updatedAt,
        })),
      }));
      return res.json({ success: true, origins });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error?.message || "دریافت مبدأهای ارسال ناموفق بود." });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/origins",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const origin = shippingDomainService.createOrigin({
        label: req.body?.label,
        supplierId: req.body?.supplierId,
        supplierName: req.body?.supplierName,
        address: req.body?.address,
        contact: req.body?.contact,
        active: req.body?.active !== false,
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_ORIGIN_CREATED",
        mode: "MANUAL",
        targetType: "SHIPPING_ORIGIN",
        targetId: origin.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "ایجاد مبدأ ارسال در گوردیه",
        details: { supplierId: origin.supplierId, city: origin.address.city, province: origin.address.province },
      });
      return res.status(201).json({ success: true, origin, providerAccounts: [] });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "ایجاد مبدأ ارسال ناموفق بود." });
    }
  }
);

hybridRouter.patch(
  "/admin/shipping/origins/:id",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const origin = shippingDomainService.updateOrigin({
        id: req.params.id,
        label: req.body?.label,
        supplierId: req.body?.supplierId,
        supplierName: req.body?.supplierName,
        address: req.body?.address,
        contact: req.body?.contact,
        active: typeof req.body?.active === "boolean" ? req.body.active : undefined,
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_ORIGIN_UPDATED",
        mode: "MANUAL",
        targetType: "SHIPPING_ORIGIN",
        targetId: origin.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "به‌روزرسانی مبدأ ارسال",
        details: { active: origin.active, supplierId: origin.supplierId, city: origin.address.city },
      });
      return res.json({ success: true, origin, providerAccounts: shippingDomainService.listProviderAccounts(origin.id).map((account) => ({
        id: account.id, provider: account.provider, externalShopId: account.externalShopId,
        enabled: account.enabled, verificationStatus: account.verificationStatus,
        verifiedAt: account.verifiedAt, verifiedBy: account.verifiedBy,
      })) });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "به‌روزرسانی مبدأ ناموفق بود." });
    }
  }
);

hybridRouter.put(
  "/admin/shipping/origins/:id/provider-account",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const provider = String(req.body?.provider || "").trim().toUpperCase();
      if (provider !== "TAPIN" && provider !== "MANUAL") {
        return res.status(400).json({ success: false, error: "سرویس‌دهنده ارسال معتبر نیست." });
      }
      const account = shippingDomainService.attachProviderAccount({
        originId: req.params.id,
        provider,
        externalShopId: req.body?.externalShopId,
        settings: req.body?.settings || {},
        enabled: provider === "MANUAL" ? req.body?.enabled !== false : false,
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_ORIGIN_PROVIDER_MAPPED",
        mode: "MANUAL",
        targetType: "SHIPPING_ORIGIN",
        targetId: req.params.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: provider === "TAPIN" ? "ثبت Shop ID تاپین در وضعیت تأییدنشده" : "فعال‌سازی مسیر ارسال دستی",
        details: {
          provider,
          externalShopId: account.externalShopId,
          enabled: account.enabled,
          verificationStatus: account.verificationStatus,
        },
      });
      const safeAccount = {
        id: account.id,
        originId: account.originId,
        provider: account.provider,
        externalShopId: account.externalShopId,
        enabled: account.enabled,
        verificationStatus: account.verificationStatus,
        verifiedAt: account.verifiedAt,
        verifiedBy: account.verifiedBy,
      };
      return res.json({
        success: true,
        account: safeAccount,
        message: provider === "TAPIN"
          ? "Shop ID ذخیره شد اما تا زمان اعتبارسنجی سمت سرور غیرفعال می‌ماند؛ هیچ درخواست تاپین ارسال نشده است."
          : "مسیر دستی ارسال برای این مبدأ ذخیره شد.",
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "ثبت اتصال مبدأ ناموفق بود." });
    }
  }
);

hybridRouter.put(
  "/admin/shipping/origins/:id/provider-settings",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const provider = String(req.body?.provider || "").trim().toUpperCase();
      if (provider !== "TAPIN") {
        return res.status(400).json({ success: false, error: "این تنظیم فقط برای اتصال تأییدشدهٔ تاپین پشتیبانی می‌شود." });
      }
      const account = shippingDomainService.updateProviderAccountSettings({
        originId: req.params.id,
        provider: "TAPIN",
        checkoutPackagingWeightGrams: Number(req.body?.checkoutPackagingWeightGrams),
      });
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_PROVIDER_SETTINGS_UPDATED",
        mode: "MANUAL",
        targetType: "SHIPPING_ORIGIN",
        targetId: req.params.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "ثبت وزن اضافه بسته‌بندی مبدأ برای نرخ‌گیری Checkout",
        details: {
          provider: "TAPIN",
          checkoutPackagingWeightGrams: Number(account.settings?.checkoutPackagingWeightGrams),
        },
      });
      return res.json({
        success: true,
        settings: {
          checkoutPackagingWeightGrams: Number(account.settings?.checkoutPackagingWeightGrams),
        },
        message: "وزن اضافه بسته‌بندی برای استعلام نرخ مشتری ذخیره شد؛ وضعیت تأیید Shop ID تغییری نکرد.",
      });
    } catch (error: any) {
      return res.status(409).json({ success: false, error: error?.message || "ذخیره تنظیمات ارسال تاپین ناموفق بود." });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/origins/:id/verify-tapin",
  requirePermission("orders.operations", "EDIT"),
  async (req, res) => {
    const actor = getRequestAuthActor(req);
    const origin = shippingDomainService.getOrigin(req.params.id);
    if (!origin || !origin.active) {
      return res.status(404).json({ success: false, error: "مبدأ فعال پیدا نشد." });
    }
    const account = shippingDomainService.listProviderAccounts(origin.id)
      .find((item) => item.provider === "TAPIN");
    if (!account?.externalShopId) {
      return res.status(409).json({ success: false, error: "ابتدا Shop ID واقعی تاپین را برای این مبدأ ذخیره کن." });
    }

    const tapinClient = createTapinApiClientFromEnv();
    if (!tapinClient.isConfigured) {
      return res.status(503).json({
        success: false,
        code: "TAPIN_V2_AUTH_NOT_CONFIGURED",
        error: "احراز هویت API نسخه ۲ تاپین در تنظیمات امن سرور کامل نیست؛ نام Header و قالب توکن را فقط پس از تأیید تاپین تنظیم کن.",
      });
    }

    try {
      const response = await tapinClient.getShopDetail(account.externalShopId);
      const shop = response.entries;
      const shopStatus = Number(shop.status);
      const shopPostalCode = String(shop.postal_code || "").replace(/\D/g, "");
      const originPostalCode = String(origin.address.postalCode || "").replace(/\D/g, "");
      const shopProvinceCode = String(shop.province_code || "");
      const shopCityCode = String(shop.city_code || "");
      if (!isTapinShopDetailActive(shop)) {
        return res.status(409).json({
          success: false,
          code: "TAPIN_SHOP_NOT_ACTIVE",
          error: "تاپین این فروشگاه را فعال اعلام نکرده است؛ Shop ID تأیید نشد.",
        });
      }
      if (!String(shop.title || "").trim() || !String(shop.address || "").trim() ||
          !/^\d{10}$/.test(shopPostalCode) ||
          !/^\d+$/.test(shopProvinceCode) || !/^\d+$/.test(shopCityCode)) {
        return res.status(502).json({
          success: false,
          code: "TAPIN_SHOP_DETAIL_INCOMPLETE",
          error: "اطلاعات هویتی و نشانی فروشگاه از تاپین کامل نبود؛ حساب همچنان غیرفعال می‌ماند.",
        });
      }
      if (!/^\d{10}$/.test(originPostalCode) || originPostalCode !== shopPostalCode) {
        return res.status(409).json({
          success: false,
          code: "TAPIN_SHOP_POSTAL_CODE_MISMATCH",
          error: "کدپستی فروشگاه تاپین با کدپستی مبدأ گوردیه یکسان نیست؛ اتصال فعال نشد.",
        });
      }

      const verifiedAccount = shippingDomainService.recordProviderAccountVerification({
        originId: origin.id,
        provider: "TAPIN",
        validationReference: `tapin-v2-shop-detail:${account.externalShopId}:${shopPostalCode}:${shopProvinceCode}:${shopCityCode}`,
        verifiedBy: actor.username,
        settings: {
          provinceCode: Number(shopProvinceCode),
          cityCode: Number(shopCityCode),
          statusDisplay: String(shop.status_display || ""),
          shopTitle: String(shop.title || "").slice(0, 180),
        },
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_SHOP_ID_VERIFIED",
        mode: "AUTOMATED",
        targetType: "SHIPPING_ORIGIN",
        targetId: origin.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "اعتبارسنجی Shop ID از API نسخه ۲ تاپین و تطبیق وضعیت فعال و کدپستی",
        details: {
          provider: "TAPIN",
          shopStatus,
          postalCodeMatched: true,
          provinceCode: shopProvinceCode,
          cityCode: shopCityCode,
        },
      });
      return res.json({
        success: true,
        account: verifiedAccount,
        shop: {
          title: String(shop.title),
          status: shopStatus,
          postalCodeMatched: true,
        },
        message: "Shop ID از API نسخه ۲ تاپین دریافت شد؛ فروشگاه فعال و کدپستی آن با مبدأ ثبت‌شده مطابقت دارد.",
      });
    } catch (error: any) {
      const message = error instanceof TapinApiError
        ? error.message
        : "اعتبارسنجی Shop ID از تاپین ناموفق بود؛ اتصال غیرفعال باقی ماند.";
      return res.status(error instanceof TapinApiError && error.httpStatus ? 502 : 503).json({
        success: false,
        code: "TAPIN_SHOP_VERIFICATION_FAILED",
        error: message,
      });
    }
  }
);

hybridRouter.get(
  "/shipping/tapin/province-tree",
  requirePermission("orders.operations", "VIEW"),
  async (_req, res) => {
    try {
      const provinces = await getTapinProvinceTree();
      return res.json({ success: true, provinces, cachedForSeconds: 6 * 60 * 60 });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 503 : 502).json({
        success: false,
        error: error?.message || "دریافت فهرست رسمی استان و شهر تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.get(
  "/admin/shipping/origins/:id/tipax-options",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const origin = shippingDomainService.getOrigin(req.params.id);
      if (!origin || !origin.active) {
        return res.status(404).json({ success: false, error: "مبدأ فعال برای دریافت گزینه‌های تیپاکس پیدا نشد." });
      }
      const account = shippingDomainService.listProviderAccounts(origin.id).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED" || !account.externalShopId) {
        return res.status(409).json({ success: false, error: "حساب تاپین این مبدأ باید پیش از دریافت گزینه‌های تیپاکس تأیید شده باشد." });
      }
      const client = createTapinApiClientFromEnv();
      if (!client.isConfigured) {
        return res.status(503).json({ success: false, code: "TAPIN_V4_AUTH_NOT_CONFIGURED", error: "توکن API تاپین در تنظیمات امن سرور موجود نیست." });
      }
      const [options, provinces, cities] = await Promise.all([
        client.getTipaxOrderOptions(),
        client.getTipaxProvinces(),
        client.getTipaxCities(account.externalShopId),
      ]);
      const optionEntries = options.entries && typeof options.entries === "object" ? options.entries : {};
      const provinceEntries = provinces.entries && typeof provinces.entries === "object" ? provinces.entries : {};
      const cityEntries = cities.entries && typeof cities.entries === "object" ? cities.entries : {};
      return res.json({
        success: true,
        apiVersion: "v4",
        service: "TIPAX",
        options: optionEntries,
        provinces: provinceEntries,
        cities: cityEntries,
        fetchedAt: new Date().toISOString(),
      });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 503).json({
        success: false,
        code: "TAPIN_V4_TIPAX_OPTIONS_FAILED",
        error: error?.message || "دریافت زنده گزینه‌ها و پوشش شهری تیپاکس ناموفق بود.",
      });
    }
  }
);

hybridRouter.get(
  "/admin/shipping/origins/:id/tapin-packing-boxes",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const origin = shippingDomainService.getOrigin(req.params.id);
      if (!origin || !origin.active) return res.status(404).json({ success: false, error: "مبدأ فعال پیدا نشد." });
      const account = shippingDomainService.listProviderAccounts(origin.id).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "Shop ID این مبدأ هنوز با تاپین تأیید نشده است." });
      }
      const boxes = await createTapinApiClientFromEnv().getPackingBoxes(account.externalShopId);
      return res.json({ success: true, boxes });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 400).json({
        success: false,
        error: error?.message || "دریافت بسته‌های پستی تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/orders/:orderId/tipax-quote",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const orderId = String(req.params.orderId || "").trim();
      const originId = String(req.body?.originId || "").trim();
      const origin = shippingDomainService.getOrigin(originId);
      if (!origin || !origin.active) {
        return res.status(409).json({ success: false, error: "مبدأ فعال برای استعلام تیپاکس پیدا نشد." });
      }
      const account = shippingDomainService.listProviderAccounts(origin.id).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED" || !account.externalShopId) {
        return res.status(409).json({ success: false, error: "حساب تاپین این مبدأ باید قبلاً تأیید شده باشد." });
      }
      const destinationProvinceId = Number(req.body?.destinationProvinceId);
      const destinationCityId = Number(req.body?.destinationCityId);
      const productTypeId = Number(req.body?.productTypeId);
      const packingTypeId = Number(req.body?.packingTypeId);
      const paymentType = Number(req.body?.paymentType);
      const serviceType = Number(req.body?.serviceType);
      const deliveryType = Number(req.body?.deliveryType);
      const pickupType = Number(req.body?.pickupType);
      const packageWeight = Number(req.body?.packageWeightGrams);
      if (![destinationProvinceId, destinationCityId, productTypeId, packingTypeId, paymentType, serviceType, deliveryType, pickupType, packageWeight]
        .every((value) => Number.isSafeInteger(value) && value > 0)) {
        return res.status(400).json({ success: false, error: "استان، شهر، گزینه‌های سرویس و وزن واقعی بسته‌بندی باید صریح و معتبر باشند." });
      }

      const preview = shippingDomainService.getOrderDispatchPreview(orderId);
      const order = CommerceDB.getOrderByIdOrNumber(preview.orderId);
      if (!order || !Array.isArray(order.items)) throw new Error("اطلاعات کامل سفارش برای استعلام تیپاکس پیدا نشد.");
      const customer = order.customer && typeof order.customer === "object" ? order.customer as Record<string, unknown> : {};
      const shippingAddress = order.shippingAddress && typeof order.shippingAddress === "object" ? order.shippingAddress as Record<string, unknown> : {};
      const recipientName = String(order.customerName || order.fullName || order.recipientName || customer.fullName || customer.name || "").trim();
      const nameParts = recipientName.split(/\s+/).filter(Boolean);
      const firstName = String(order.shippingFirstName || order.firstName || customer.firstName || nameParts[0] || "").trim().slice(0, 30);
      const lastName = String(order.shippingLastName || order.lastName || customer.lastName || nameParts.slice(1).join(" ") || "").trim().slice(0, 40);
      const mobile = normalizePhoneStrict(order.customerPhone || order.phone || order.mobile || customer.phone || customer.mobile);
      const postalCode = normalizeDigits(String(order.shippingPostalCode || order.postalCode || shippingAddress.postalCode || customer.postalCode || "")).replace(/\D/g, "");
      const recipientAddress = String(order.shippingAddressText || order.address || shippingAddress.address || shippingAddress.street || customer.address || "").trim().slice(0, 300);
      if (!firstName || !lastName || !mobile || !/^\d{10}$/.test(postalCode) || !recipientAddress) {
        return res.status(409).json({ success: false, error: "اطلاعات گیرنده سفارش برای تیپاکس کامل نیست؛ نام، موبایل، کدپستی و نشانی را تکمیل کن." });
      }

      const requestedItems = req.body?.items;
      if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 50) {
        return res.status(400).json({ success: false, error: "برای استعلام تیپاکس باید حداقل یک قلم سفارش انتخاب شود." });
      }
      const sourceItems = new Map((order.items as any[]).map((item: any, index: number) => [
        String(item.id || item.orderItemId || item.productId || item.sku || `order-line-${index + 1}`),
        item,
      ]));
      const seen = new Set<string>();
      const selectedItems: Array<{ orderItemKey: string; quantity: number; weightGrams: number; lengthCm: number; widthCm: number; heightCm: number }> = [];
      const products: Array<{ discount_per_count: number; amount_per_count: number; weight_per_count: number; count: number; title: string }> = [];
      let totalProductWeight = 0;
      const tapinClient = createTapinApiClientFromEnv();
      if (!tapinClient.isConfigured) {
        return res.status(503).json({ success: false, code: "TAPIN_V4_AUTH_NOT_CONFIGURED", error: "توکن API تاپین در تنظیمات امن سرور موجود نیست." });
      }

      const [optionsEnvelope, provincesEnvelope, citiesEnvelope] = await Promise.all([
        tapinClient.getTipaxOrderOptions(),
        tapinClient.getTipaxProvinces(),
        tapinClient.getTipaxCities(account.externalShopId),
      ]);
      const optionEntries = optionsEnvelope.entries as Record<string, unknown>;
      const provinceEntries = provincesEnvelope.entries as Record<string, unknown>;
      const provinceRows = Array.isArray(provincesEnvelope.entries)
        ? provincesEnvelope.entries as Array<Record<string, any>>
        : Array.isArray((provinceEntries as any)?.provinces)
          ? (provinceEntries as any).provinces as Array<Record<string, any>>
          : [];
      const cityRows = Array.isArray((citiesEnvelope.entries as any)?.cities) ? (citiesEnvelope.entries as any).cities as Array<Record<string, any>> : [];
      const province = provinceRows.find((row) => Number(row.pk ?? row.id) === destinationProvinceId);
      const city = cityRows.find((row) => Number(row.pk ?? row.id) === destinationCityId);
      if (!province || !city || Number(city.province_pk) !== destinationProvinceId || city.tipax?.is_available !== true) {
        return res.status(409).json({ success: false, code: "TIPAX_CITY_NOT_COVERED", error: "استان/شهر در فهرست زنده تیپاکس پیدا نشد یا پوشش فعال ندارد." });
      }

      const optionId = (value: unknown): number => {
        if (typeof value === "number" || typeof value === "string") return Number(value);
        if (value && typeof value === "object" && !Array.isArray(value)) {
          const row = value as Record<string, unknown>;
          return Number(row.pk ?? row.id ?? row.code ?? row.value);
        }
        return NaN;
      };
      const optionTitle = (value: unknown): string => {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          const row = value as Record<string, unknown>;
          return String(row.title || row.name || row.label || "");
        }
        return "";
      };
      const findOption = (keys: string[], selectedId: number) => {
        for (const key of keys) {
          const raw = optionEntries[key];
          const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as any).entries) ? (raw as any).entries : [];
          const match = list.find((value: unknown) => optionId(value) === selectedId);
          if (match !== undefined) return match;
        }
        return null;
      };
      const productTypeOption = findOption(["product_types", "productTypes", "product_type"], productTypeId);
      const packingTypeOption = findOption(["pack_types", "packing_types", "packTypes", "pack_type"], packingTypeId);
      const paymentOption = findOption(["payment_types", "paymentTypes"], paymentType);
      const serviceOption = findOption(["service_types", "serviceTypes"], serviceType);
      const deliveryOption = findOption(["deliver_types", "delivery_types", "deliveryTypes"], deliveryType);
      const pickupOption = findOption(["pickup_types", "pickupTypes"], pickupType);
      if (!productTypeOption || !packingTypeOption || !paymentOption || !serviceOption || !deliveryOption || !pickupOption) {
        return res.status(409).json({
          success: false,
          code: "TIPAX_OPTION_STALE_OR_UNAVAILABLE",
          error: "یکی از گزینه‌های انتخاب‌شده در پاسخ زنده فعلی تیپاکس وجود ندارد؛ گزینه‌ها را تازه‌سازی و دوباره انتخاب کن.",
        });
      }
      const allowedPaymentTypes = Array.isArray(city.tipax?.payment_types) ? city.tipax.payment_types.map(Number) : [];
      if (allowedPaymentTypes.length && !allowedPaymentTypes.includes(paymentType)) {
        return res.status(409).json({ success: false, error: "روش پرداخت انتخاب‌شده برای شهر مقصد در پاسخ پوشش تیپاکس مجاز نیست." });
      }
      const allowedServiceTypes = Array.isArray(city.tipax?.order_types) ? city.tipax.order_types.map(Number) : [];
      if (allowedServiceTypes.length && !allowedServiceTypes.includes(serviceType)) {
        return res.status(409).json({ success: false, error: "سرویس انتخاب‌شده برای شهر مقصد در پاسخ پوشش تیپاکس مجاز نیست." });
      }
      const pack = packingTypeOption as Record<string, unknown>;
      const maxWeight = Number(pack.max_weight);
      const length = Number(req.body?.packageLengthCm);
      const width = Number(req.body?.packageWidthCm);
      const height = Number(req.body?.packageHeightCm);
      if (!Number.isSafeInteger(maxWeight) || maxWeight <= 0 ||
          ![length, width, height].every((value) => Number.isSafeInteger(value) && value > 0)) {
        return res.status(400).json({ success: false, error: "حداکثر وزن گزینه بسته‌بندی زنده یا ابعاد واقعی بسته معتبر نیست؛ طول، عرض و ارتفاع بسته باید صریح وارد شوند." });
      }
      const receiverLatitude = Number(req.body?.receiverLatitude);
      const receiverLongitude = Number(req.body?.receiverLongitude);
      if (!Number.isFinite(receiverLatitude) || receiverLatitude < -90 || receiverLatitude > 90 ||
          !Number.isFinite(receiverLongitude) || receiverLongitude < -180 || receiverLongitude > 180) {
        return res.status(400).json({ success: false, error: "مختصات واقعی گیرنده برای ثبت تیپاکس لازم است؛ موقعیت را از مشتری/نقشه بگیر و وارد کن." });
      }
      if (typeof req.body?.enableLabelPrivacy !== "boolean") {
        return res.status(400).json({ success: false, error: "انتخاب خصوصی‌بودن فاکتور باید صریحاً ثبت شود." });
      }

      for (const requested of requestedItems) {
        const key = String(requested?.orderItemKey || "").trim();
        const quantity = Number(requested?.quantity);
        if (!key || seen.has(key) || !Number.isSafeInteger(quantity) || quantity <= 0) {
          throw new Error("شناسه قلم یا تعداد انتخاب‌شده برای استعلام تیپاکس معتبر نیست.");
        }
        seen.add(key);
        const item = preview.items.find((candidate) => candidate.id === key);
        const sourceItem = sourceItems.get(key) as Record<string, any> | undefined;
        if (!item || !sourceItem || quantity > item.availableQuantity) {
          throw new Error("قلم انتخاب‌شده متعلق به سفارش نیست یا تعداد آن از مقدار قابل ارسال بیشتر است.");
        }
        if (item.shippingOriginId !== origin.id || item.supplierId !== origin.supplierId) {
          throw new Error("همه اقلام استعلام تیپاکس باید Snapshot مبدأ یکسان و متعلق به همان تأمین‌کننده داشته باشند.");
        }
        if (!item.shippingProfileEnabled ||
            ![item.weightGrams, item.lengthCm, item.widthCm, item.heightCm].every((value) => Number.isSafeInteger(Number(value)) && Number(value) > 0)) {
          throw new Error(`پروفایل ارسال محصول «${item.title}» فعال یا کامل نیست؛ وزن و سه بُعد واقعی را در کاتالوگ ثبت کن.`);
        }
        const productDims = [Number(item.lengthCm), Number(item.widthCm), Number(item.heightCm)].sort((a, b) => b - a);
        const packageDims = [length, width, height].sort((a, b) => b - a);
        if (productDims.some((value, index) => value > packageDims[index])) {
          throw new Error(`ابعاد واقعی محصول «${item.title}» از ابعاد بسته انتخاب‌شده بزرگ‌تر است.`);
        }
        const unitPriceToman = Number(sourceItem.unitPrice ?? sourceItem.price ?? item.unitPrice);
        if (!Number.isSafeInteger(unitPriceToman) || unitPriceToman <= 0) {
          throw new Error(`ارزش کالا «${item.title}» برای استعلام تیپاکس معتبر نیست.`);
        }
        const amountRial = unitPriceToman * 10;
        if (!Number.isSafeInteger(amountRial)) throw new Error("تبدیل ارزش کالا از تومان به ریال در محدوده عدد صحیح مجاز نیست.");
        const unitWeight = Number(item.weightGrams);
        totalProductWeight += quantity * unitWeight;
        if (!Number.isSafeInteger(totalProductWeight)) throw new Error("وزن کالاهای انتخاب‌شده معتبر نیست.");
        selectedItems.push({
          orderItemKey: key,
          quantity,
          weightGrams: unitWeight,
          lengthCm: Number(item.lengthCm),
          widthCm: Number(item.widthCm),
          heightCm: Number(item.heightCm),
        });
        products.push({
          discount_per_count: 0,
          amount_per_count: amountRial,
          weight_per_count: unitWeight,
          count: quantity,
          title: String(sourceItem.title || item.title).slice(0, 100),
        });
      }

      const grossWeight = packageWeight + totalProductWeight;
      if (grossWeight < 1000 || grossWeight > 6000 || grossWeight > maxWeight) {
        return res.status(400).json({
          success: false,
          code: "TIPAX_PACKAGE_WEIGHT_OUT_OF_RANGE",
          error: `وزن کل کالاها به‌همراه بسته‌بندی (${grossWeight} گرم) باید بین ۱ تا ۶ کیلوگرم و پایین‌تر از سقف ${maxWeight} گرم گزینه بسته‌بندی باشد.`,
        });
      }
      const productValueRial = products.reduce((sum, item) => sum + item.amount_per_count * item.count, 0);
      if (!Number.isSafeInteger(productValueRial) || productValueRial < 4_000_000) {
        return res.status(400).json({
          success: false,
          code: "TIPAX_MINIMUM_DECLARED_VALUE",
          error: "طبق راهنمای فعلی تیپاکس، ارزش ریالی کالاهای مرسوله باید حداقل ۴٬۰۰۰٬۰۰۰ ریال باشد.",
        });
      }

      const requestPayload: Record<string, unknown> = {
        shop_id: account.externalShopId,
        receiver_province_id: destinationProvinceId,
        receiver_city_id: destinationCityId,
        product_type_id: productTypeId,
        packing_type_id: packingTypeId,
        payment_type: paymentType,
        service_type: serviceType,
        delivery_type: deliveryType,
        pickup_type: pickupType,
        products,
        length,
        width,
        height,
        package_weight: packageWeight,
      };
      const quoteEnvelope = await tapinClient.checkTipaxPrice(requestPayload);
      const providerQuote = quoteEnvelope.entries;
      const totalReceiveRaw = Number(providerQuote.total_receive_price);
      if (!Number.isSafeInteger(totalReceiveRaw) || totalReceiveRaw <= 0) {
        throw new Error("تیپاکس مبلغ total_receive_price معتبر برنگرداند؛ Quote برای جلوگیری از کم‌فروشی ساخته نشد.");
      }
      const amountToman = Math.ceil(totalReceiveRaw / 10);
      const serviceName = optionTitle(serviceOption) || "سرویس تیپاکس";
      const storedQuote = shippingDomainService.createQuote({
        orderId: preview.orderId,
        originId: origin.id,
        provider: "TAPIN",
        carrierCode: "TIPAX_V4",
        carrierName: "تیپاکس",
        serviceCode: String(serviceType),
        serviceName,
        amount: amountToman,
        currency: "IRT",
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        request: {
          tapin: requestPayload,
          gordiyeh: {
            apiVersion: "TIPAX_V4",
            orderId: preview.orderId,
            originId: origin.id,
            items: selectedItems,
            tapinMoneyUnit: "RIAL",
            packageWeightGrams: packageWeight,
            receiverName: recipientName,
            receiverFirstName: firstName,
            receiverLastName: lastName,
            receiverMobile: mobile,
            receiverAddress: recipientAddress,
            receiverPostalCode: postalCode,
            receiverPlaque: String(order.plaque || "").trim(),
            receiverUnit: String(order.unit || "").trim(),
            receiverFloor: String(order.floor || "").trim(),
            receiverLatitude,
            receiverLongitude,
            enableLabelPrivacy: req.body.enableLabelPrivacy,
            packageLengthCm: length,
            packageWidthCm: width,
            packageHeightCm: height,
            productValueRial,
          },
        },
        response: { ...providerQuote, total_receive_price_raw: totalReceiveRaw, tapin_money_unit: "RIAL" },
      });
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TIPAX_V4_RATE_QUOTED",
        mode: "AUTOMATED",
        targetType: "ORDER",
        targetId: preview.orderId,
        actor: actor.username,
        actorRole: actor.role,
        reason: "دریافت نرخ زنده از endpoint نسخه ۴ تیپاکس",
        details: {
          quoteId: storedQuote.id,
          originId: origin.id,
          destinationProvinceId,
          destinationCityId,
          totalReceiveRaw,
          tapinMoneyUnit: "RIAL",
          grossWeight,
          packagingType: packingTypeId,
        },
      });
      return res.json({
        success: true,
        quoteId: storedQuote.id,
        quote: providerQuote,
        amount: amountToman,
        currency: "IRT",
        tapinMoneyUnit: "RIAL",
        expiresAt: storedQuote.expiresAt,
        totalProductWeightGrams: totalProductWeight,
        packageWeightGrams: packageWeight,
        grossWeightGrams: grossWeight,
        packageDimensionsCm: { length, width, height },
        destination: { provinceId: destinationProvinceId, cityId: destinationCityId, provinceTitle: String(province.title || ""), cityTitle: String(city.title || "") },
        appliedToOrder: false,
        warning: "این نرخ از API v4 تیپاکس دریافت شده است. ثبت نهایی و کسر اعتبار هنوز انجام نشده است.",
      });
    } catch (error: any) {
      const message = String(error?.message || "استعلام زنده قیمت تیپاکس ناموفق بود.");
      const status = error instanceof TapinApiError ? 502 : /پیدا نشد|تعداد|قلم|مبدأ|سفارش|پروفایل|وزن|ابعاد|قیمت|گزینه|بسته/.test(message) ? 409 : 400;
      return res.status(status).json({ success: false, code: "TIPAX_V4_QUOTE_FAILED", error: message });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/orders/:orderId/tapin-quote",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const orderId = String(req.params.orderId || "").trim();
      const originId = String(req.body?.originId || "").trim();
      const origin = shippingDomainService.getOrigin(originId);
      if (!origin || !origin.active) {
        return res.status(409).json({ success: false, error: "مبدأ فعال برای استعلام تاپین پیدا نشد." });
      }
      const account = shippingDomainService.listProviderAccounts(origin.id)
        .find((item) => item.provider === "TAPIN");
      if (!account || !account.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین این مبدأ باید قبلاً از API فروشگاه تأیید شده باشد." });
      }
      const accountSettings = (account.settings || {}) as Record<string, unknown>;
      const fromProvince = Number(accountSettings.provinceCode);
      const fromCity = Number(accountSettings.cityCode);
      const boxId = Number(req.body?.boxId);
      const packageWeight = Number(req.body?.packageWeightGrams);
      const toProvince = Number(req.body?.destinationProvinceCode);
      const toCity = Number(req.body?.destinationCityCode);
      const orderType = Number(req.body?.orderType);
      const payType = Number(req.body?.payType);
      const packetType = Number(req.body?.packetType);
      const contentType = Number(req.body?.contentType);
      if (typeof req.body?.hasInsurance !== "boolean") {
        return res.status(400).json({ success: false, error: "وضعیت بیمه باید صریحاً از گزینه‌های سرویس ارسال انتخاب شود؛ هیچ پیش‌فرضی اعمال نمی‌شود." });
      }
      const hasInsurance = req.body.hasInsurance;
      if (![fromProvince, fromCity].every((value) => Number.isSafeInteger(value) && value > 0)) {
        return res.status(409).json({ success: false, error: "کد استان و شهر مبدأ از Shop Detail تأییدشده در دسترس نیست؛ اعتبارسنجی حساب را دوباره انجام بده." });
      }
      if (!Number.isSafeInteger(boxId) || boxId <= 0 ||
          !Number.isSafeInteger(packageWeight) || packageWeight < 0 ||
          !Number.isSafeInteger(toProvince) || toProvince <= 0 ||
          !Number.isSafeInteger(toCity) || toCity <= 0 ||
          ![1, 3, 5].includes(orderType) ||
          ![1, 2, 3].includes(payType) ||
          ![1, 2, 3].includes(packetType) ||
          ![1, 2, 3].includes(contentType)) {
        return res.status(400).json({ success: false, error: "وزن بسته‌بندی، شناسه بسته، کد مقصد یا نوع پرداخت/سرویس/بسته‌بندی معتبر نیست." });
      }

      const provinces = await getTapinProvinceTree();
      const sourceProvince = provinces.find((province) => province.code === fromProvince);
      const sourceCity = sourceProvince?.cities.find((city) => city.code === fromCity);
      const destinationProvince = provinces.find((province) => province.code === toProvince);
      const destinationCity = destinationProvince?.cities.find((city) => city.code === toCity);
      if (!sourceCity || !destinationCity) {
        return res.status(409).json({ success: false, error: "کد شهر مبدأ یا مقصد در فهرست رسمی تاپین معتبر نیست." });
      }

      const preview = shippingDomainService.getOrderDispatchPreview(orderId);
      const order = CommerceDB.getOrderByIdOrNumber(preview.orderId);
      if (!order || !Array.isArray(order.items)) throw new Error("اطلاعات کامل سفارش برای استعلام نرخ پیدا نشد.");
      const customer = order.customer && typeof order.customer === "object"
        ? order.customer as Record<string, unknown>
        : {};
      const shippingAddress = order.shippingAddress && typeof order.shippingAddress === "object"
        ? order.shippingAddress as Record<string, unknown>
        : {};
      const recipientName = String(order.customerName || order.fullName || order.recipientName || customer.fullName || customer.name || "").trim();
      const nameParts = recipientName.split(/\s+/).filter(Boolean);
      const firstName = String(order.shippingFirstName || order.firstName || customer.firstName || nameParts[0] || "").trim().slice(0, 30);
      const lastName = String(order.shippingLastName || order.lastName || customer.lastName || nameParts.slice(1).join(" ") || "").trim().slice(0, 40);
      const mobile = normalizePhoneStrict(order.customerPhone || order.phone || order.mobile || customer.phone || customer.mobile);
      const postalCode = normalizeDigits(String(order.shippingPostalCode || order.postalCode || shippingAddress.postalCode || customer.postalCode || "")).replace(/\D/g, "");
      const recipientAddress = String(order.shippingAddressText || order.address || shippingAddress.address || shippingAddress.street || customer.address || "").trim().slice(0, 300);
      if (!firstName || !lastName || !mobile || !/^\d{10}$/.test(postalCode) || !recipientAddress) {
        return res.status(409).json({ success: false, error: "اطلاعات گیرنده سفارش برای تاپین کامل نیست؛ نام و نام خانوادگی، موبایل معتبر، کدپستی ۱۰ رقمی و نشانی را تکمیل کن." });
      }

      const requestedItems = req.body?.items;
      if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 50) {
        return res.status(400).json({ success: false, error: "برای استعلام نرخ، حداقل یک قلم سفارش لازم است." });
      }
      const sourceItems = new Map((order.items as any[]).map((item: any, index: number) => [
        String(item.id || item.orderItemId || item.productId || item.sku || `order-line-${index + 1}`),
        item,
      ]));
      const seen = new Set<string>();
      const selectedItems: Array<{ orderItemKey: string; quantity: number; weightGrams: number }> = [];
      let totalProductWeight = 0;
      const tapinMoneyUnit = String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase();
      if (tapinMoneyUnit !== "TOMAN" && tapinMoneyUnit !== "RIAL") {
        return res.status(503).json({
          success: false,
          code: "TAPIN_MONEY_UNIT_UNCONFIRMED",
          error: "واحد مبلغ‌های API تاپین هنوز در مستند رسمی مشخص نیست. فقط پس از تأیید کتبی واحد توسط تاپین، TAPIN_API_MONEY_UNIT را در Secrets سرور روی TOMAN یا RIAL تنظیم کن.",
        });
      }
      const products = requestedItems.map((requested: any) => {
        const key = String(requested?.orderItemKey || "").trim();
        const quantity = Number(requested?.quantity);
        const unitWeight = Number(requested?.weightGrams);
        if (!key || seen.has(key) || !Number.isSafeInteger(quantity) || quantity <= 0 ||
            !Number.isSafeInteger(unitWeight) || unitWeight <= 0) {
          throw new Error("شناسه قلم، تعداد یا وزن واحد کالای انتخاب‌شده برای استعلام معتبر نیست.");
        }
        seen.add(key);
        const item = preview.items.find((candidate) => candidate.id === key);
        const sourceItem = sourceItems.get(key) as Record<string, any> | undefined;
        if (!item || !sourceItem || quantity > item.availableQuantity) {
          throw new Error("قلم انتخاب‌شده متعلق به سفارش نیست یا تعداد آن از مقدار قابل ارسال بیشتر است.");
        }
        if (item.shippingOriginId !== origin.id || item.supplierId !== origin.supplierId) {
          throw new Error("تمام اقلام استعلام باید Snapshot مبدأ یکسان و متعلق به همان تأمین‌کننده داشته باشند.");
        }
        const unitPriceToman = Number(sourceItem.unitPrice ?? sourceItem.price ?? item.unitPrice);
        if (!Number.isSafeInteger(unitPriceToman) || unitPriceToman < 0) {
          throw new Error(`قیمت ثبت‌شده برای قلم «${item.title}» معتبر نیست؛ استعلام با قیمت حدسی انجام نمی‌شود.`);
        }
        totalProductWeight += quantity * unitWeight;
        if (!Number.isSafeInteger(totalProductWeight) || totalProductWeight > 30000) {
          throw new Error("وزن کالاهای انتخاب‌شده از سقف ۳۰ کیلوگرم تاپین بیشتر است.");
        }
        const tapinProductPrice = tapinMoneyUnit === "RIAL" ? unitPriceToman * 10 : unitPriceToman;
        if (!Number.isSafeInteger(tapinProductPrice)) {
          throw new Error(`قیمت کالا «${item.title}» پس از تبدیل واحد پول تاپین از محدوده عدد صحیح مجاز خارج شد.`);
        }
        const productId = Number(sourceItem.tapinProductId);
        selectedItems.push({ orderItemKey: key, quantity, weightGrams: unitWeight });
        return {
          count: quantity,
          discount: 0,
          price: tapinProductPrice,
          title: String(sourceItem.title || item.title).slice(0, 100),
          weight: unitWeight,
          product_id: Number.isSafeInteger(productId) && productId > 0 ? productId : null,
        };
      });
      const totalWeight = packageWeight + totalProductWeight;
      if (totalWeight < 50 || totalWeight > 30000) {
        return res.status(400).json({ success: false, error: "وزن مجموع کالا و بسته‌بندی باید بین ۵۰ گرم تا ۳۰ کیلوگرم باشد." });
      }

      const requestPayload: Record<string, unknown> = {
        shop_id: account.externalShopId,
        address: recipientAddress,
        city_code: toCity,
        province_code: toProvince,
        description: String(order.shippingDescription || order.customerNote || "").slice(0, 250) || null,
        email: String(order.email || "").trim() || null,
        employee_code: -1,
        first_name: firstName,
        last_name: lastName,
        mobile,
        phone: null,
        postal_code: postalCode,
        pay_type: payType,
        order_type: orderType,
        box_id: boxId,
        packet_type: packetType,
        content_type: contentType,
        has_insurance: hasInsurance,
        non_standard_package: false,
        pre_paid_price: 0,
        packaging_price: 0,
        package_weight: packageWeight,
        products,
      };

      const quoteEnvelope = await createTapinApiClientFromEnv().checkPrice(requestPayload);
      const providerQuote = quoteEnvelope.entries;
      const providerTotalRaw = Number(providerQuote.total_price);
      if (!Number.isSafeInteger(providerTotalRaw) || providerTotalRaw < 0) {
        throw new Error("تاپین مبلغ کل صحیح و معتبر برای استعلام برنگرداند.");
      }
      // Tapin's published v2 pages do not label money units. A verified server-only setting is required.
      const amountToman = tapinMoneyUnit === "RIAL"
        ? Math.ceil(providerTotalRaw / 10)
        : providerTotalRaw;
      if (!Number.isSafeInteger(amountToman)) {
        throw new Error("مبلغ تبدیل‌شده تاپین از محدوده مجاز گوردیه خارج است.");
      }
      const storedQuote = shippingDomainService.createQuote({
        orderId: preview.orderId,
        originId: origin.id,
        provider: "TAPIN",
        amount: amountToman,
        currency: "IRT",
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        request: {
          tapin: requestPayload,
          gordiyeh: {
            orderId: preview.orderId,
            originId: origin.id,
            items: selectedItems,
            tapinMoneyUnit,
          },
        },
        response: { ...providerQuote, total_price_raw: providerTotalRaw, tapin_money_unit: tapinMoneyUnit },
      });

      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_RATE_QUOTED",
        mode: "AUTOMATED",
        targetType: "ORDER",
        targetId: preview.orderId,
        actor: actor.username,
        actorRole: actor.role,
        reason: "استعلام نرخ از API احراز هویت‌شده نسخه ۲ تاپین",
        details: {
          orderNumber: preview.orderNumber,
          originId: origin.id,
          supplierId: origin.supplierId,
          itemCount: products.length,
          packageWeightGrams: packageWeight,
          totalWeightGrams: totalWeight,
          productValueRaw: products.reduce((sum: number, item: any) => sum + Number(item.price || 0) * Number(item.count || 0), 0),
          providerTotalRaw,
          tapinMoneyUnit,
          amountToman,
          quoteId: storedQuote.id,
          currency: "IRT",
          appliedToOrder: false,
        },
      });
      return res.json({
        success: true,
        quoteId: storedQuote.id,
        quote: providerQuote,
        amount: amountToman,
        currency: "IRT",
        tapinMoneyUnit,
        expiresAt: storedQuote.expiresAt,
        totalWeightGrams: totalWeight,
        source: { originId: origin.id, province: sourceProvince?.title, city: sourceCity.title, provinceCode: fromProvince, cityCode: fromCity },
        destination: { province: destinationProvince?.title, city: destinationCity.title, provinceCode: toProvince, cityCode: toCity },
        appliedToOrder: false,
        warning: "نرخ از API تاپین دریافت شد؛ تبدیل مبلغ بر اساس واحد تأییدشده و تنظیم‌شده سرور انجام شده است. این نرخ هنوز به مبلغ پرداخت مشتری اضافه نشده است.",
      });
    } catch (error: any) {
      const message = String(error?.message || "استعلام نرخ تاپین ناموفق بود.");
      return res.status(/پیدا نشد|تعداد|Snapshot|تأمین‌کننده|متعلق|وزن|قیمت ثبت/.test(message) ? 409 : 502)
        .json({ success: false, error: message });
    }
  }
);

hybridRouter.put(
  "/admin/shipping/origins/:id/default",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const origin = shippingDomainService.setDefaultOrigin(req.params.id);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_ORIGIN_SET_AS_DEFAULT",
        mode: "MANUAL",
        targetType: "SHIPPING_ORIGIN",
        targetId: origin.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: origin.supplierId
          ? "تعیین مبدأ پیش‌فرض تأمین‌کننده"
          : "تعیین انبار اصلی گوردیه",
        details: {
          supplierId: origin.supplierId,
          isDefaultForSupplier: origin.isDefaultForSupplier,
          isDefaultWarehouse: origin.isDefaultWarehouse,
        },
      });
      return res.json({
        success: true,
        origin,
        message: origin.supplierId
          ? "مبدأ پیش‌فرض این تأمین‌کننده ثبت شد؛ سفارش‌های جدید از این مبدأ Snapshot می‌گیرند."
          : "انبار اصلی گوردیه ثبت شد؛ سفارش‌های جدید بدون تأمین‌کننده مشخص از این مبدأ Snapshot می‌گیرند.",
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "تعیین مبدأ پیش‌فرض ناموفق بود." });
    }
  }
);

hybridRouter.get(
  "/admin/shipping/orders/:orderId/dispatch-preview",
  requirePermission("orders.operations", "VIEW"),
  (req, res) => {
    try {
      const preview = shippingDomainService.getOrderDispatchPreview(req.params.orderId);
      return res.json({ success: true, preview });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "دریافت سفارش برای ساخت مرسوله ناموفق بود." });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/orders/:orderId/origin-snapshots/resolve",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const assignment = shippingDomainService.resolveOrderOriginSnapshot({
        orderIdOrNumber: req.params.orderId,
        originId: req.body?.originId,
        orderItemKeys: req.body?.orderItemKeys,
        reason: req.body?.reason,
        actor: actor.username,
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_ORDER_ORIGIN_RESOLVED_AFTER_CHECKOUT",
        mode: "MANUAL",
        targetType: "ORDER",
        targetId: assignment.orderId,
        actor: actor.username,
        actorRole: actor.role,
        reason: assignment.reason,
        details: {
          orderNumber: assignment.orderNumber,
          originId: assignment.originId,
          supplierId: assignment.supplierId,
          orderItemKeys: assignment.orderItemKeys,
          assignedAfterCheckout: true,
        },
      });
      const preview = shippingDomainService.getOrderDispatchPreview(assignment.orderId);
      return res.json({ success: true, assignment, preview });
    } catch (error: any) {
      const message = String(error?.message || "تخصیص مبدأ به سفارش ناموفق بود.");
      const status = /پیدا نشد|متعلق|مرسوله|Snapshot|تأمین‌کننده|وضعیت سفارش|تکراری/.test(message) ? 409 : 400;
      return res.status(status).json({ success: false, error: message });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/from-order",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const provider = String(req.body?.provider || "MANUAL").toUpperCase();
      if (provider !== "MANUAL" && provider !== "TAPIN") {
        return res.status(400).json({ success: false, error: "سرویس‌دهنده مرسوله معتبر نیست." });
      }
      const originId = String(req.body?.originId || "").trim();
      const quoteId = provider === "TAPIN" ? String(req.body?.quoteId || "").trim() : "";
      if (provider === "TAPIN") {
        const account = shippingDomainService.listProviderAccounts(originId).find((item) => item.provider === "TAPIN");
        const quote = quoteId ? shippingDomainService.getQuote(quoteId) : null;
        if (!account?.enabled || account.verificationStatus !== "VERIFIED" || !account.externalShopId) {
          return res.status(409).json({ success: false, error: "اتصال تاپین برای مبدأ انتخاب‌شده تأیید نشده است." });
        }
        if (!quote || quote.provider !== "TAPIN" || quote.originId !== originId) {
          return res.status(409).json({ success: false, error: "برای ساخت مرسوله تاپین، استعلام معتبر همان مبدأ لازم است." });
        }
        const tapinRequest = (quote.request?.tapin || {}) as Record<string, unknown>;
        const orderSnapshot = (quote.request?.gordiyeh || {}) as Record<string, any>;
        const requestedAllocations = Array.isArray(req.body?.items) ? req.body.items : [];
        const normalized = (items: any[]) => items
          .map((item) => ({
            orderItemKey: String(item.orderItemKey || ""),
            quantity: Number(item.quantity),
            weightGrams: Number(item.weightGrams || 0),
          }))
          .sort((a, b) => a.orderItemKey.localeCompare(b.orderItemKey));
        const actualOrder = CommerceDB.getOrderByIdOrNumber(String(req.body?.orderIdOrNumber || ""));
        const expectedOrderId = String(orderSnapshot.orderId || "");
        if (
          String(tapinRequest.shop_id || "") !== account.externalShopId ||
          String(orderSnapshot.originId || "") !== originId ||
          !actualOrder ||
          String(actualOrder.id || "") !== expectedOrderId ||
          JSON.stringify(normalized(Array.isArray(orderSnapshot.items) ? orderSnapshot.items : [])) !==
            JSON.stringify(normalized(requestedAllocations)) ||
          Number(tapinRequest.package_weight) !== Number(req.body?.parcel?.weightGrams)
        ) {
          return res.status(409).json({ success: false, error: "اقلام، تعداد، وزن بسته، سفارش یا Shop ID با Snapshot استعلام تاپین مطابقت ندارد؛ دوباره استعلام بگیر." });
        }
      }
      const shipment = shippingDomainService.createShipmentFromOrder({
        orderIdOrNumber: req.body?.orderIdOrNumber,
        originId,
        idempotencyKey: req.body?.idempotencyKey,
        parcel: req.body?.parcel,
        items: req.body?.items,
        provider: provider as "MANUAL" | "TAPIN",
        quoteId: quoteId || null,
        carrierName: req.body?.carrierName,
        serviceName: req.body?.serviceName,
      });
      CommerceDB.recordAdminOperation({
        operationType: provider === "TAPIN" ? "SHIPPING_TAPIN_SHIPMENT_DRAFT_CREATED" : "SHIPPING_MANUAL_SHIPMENT_CREATED_FROM_ORDER",
        mode: provider === "TAPIN" ? "AUTOMATED" : "MANUAL",
        targetType: "SHIPMENT",
        targetId: shipment.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: provider === "TAPIN" ? "ساخت پیش‌نویس مرسوله متصل به استعلام تاپین؛ هنوز در تاپین ثبت نشده است" : "ساخت مرسوله دستی از سفارش موجود",
        details: {
          orderNumber: shipment.orderNumber,
          originId: shipment.originId,
          provider: shipment.provider,
          status: shipment.status,
          quoteId: shipment.quoteId,
          itemCount: Array.isArray(req.body?.items) ? req.body.items.length : 0,
          idempotencyKey: String(req.body?.idempotencyKey || "").slice(0, 100),
        },
      });
      return res.status(201).json({
        success: true,
        shipment,
        message: provider === "TAPIN" ? "پیش‌نویس مرسوله به استعلام تاپین متصل شد؛ برای ثبت نهایی و کسر هزینه از کیف پول، اقدام جداگانه ثبت در تاپین لازم است." : undefined,
      });
    } catch (error: any) {
      const message = String(error?.message || "ساخت مرسوله ناموفق بود.");
      const status = /پیدا نشد|متعلق|تعداد|تخصیص|وضعیت سفارش|قلم انتخاب‌شده|مرسوله جدید|Quote|استعلام|تاپین|Snapshot|تأمین‌کننده/.test(message) ? 409 : 400;
      return res.status(status).json({ success: false, error: message });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/tapin-register",
  requirePermission("orders.operations", "EDIT"),
  async (req, res) => {
    try {
      const details = shippingDomainService.getShipmentDetails(req.params.id);
      if (!details) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      if (details.provider !== "TAPIN" || !details.quoteId) {
        return res.status(409).json({ success: false, error: "این مرسوله پیش‌نویس متصل به استعلام تاپین نیست." });
      }
      if (details.providerShipmentId) {
        return res.status(409).json({ success: false, error: "این مرسوله قبلاً در تاپین ثبت شده است؛ برای جلوگیری از ثبت مجدد، وضعیت آن را همگام کن." });
      }
      if (!["BOOKING_PENDING", "UNKNOWN"].includes(details.status)) {
        return res.status(409).json({ success: false, error: "وضعیت محلی مرسوله اجازه ثبت در تاپین را نمی‌دهد." });
      }
      const account = shippingDomainService.listProviderAccounts(details.originId).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED" || !account.externalShopId) {
        return res.status(409).json({ success: false, error: "اتصال تأییدشده تاپین برای مبدأ مرسوله در دسترس نیست." });
      }
      const quote = shippingDomainService.getQuote(details.quoteId);
      if (!quote || quote.provider !== "TAPIN" || quote.originId !== details.originId ||
          new Date(quote.expiresAt).getTime() <= Date.now()) {
        return res.status(409).json({ success: false, error: "استعلام تاپین منقضی یا نامعتبر است؛ ابتدا نرخ تازه بگیر." });
      }
      const requestPayload = { ...((quote.request?.tapin || {}) as Record<string, unknown>) };
      const quoteMetadata = (quote.request?.gordiyeh || {}) as Record<string, any>;
      if (quoteMetadata.apiVersion === "TIPAX_V4") {
        if (String(requestPayload.shop_id || "") !== account.externalShopId) {
          return res.status(409).json({ success: false, error: "Shop ID استعلام تیپاکس با حساب فعال مبدأ مطابقت ندارد." });
        }
        const receiverLat = Number(quoteMetadata.receiverLatitude);
        const receiverLong = Number(quoteMetadata.receiverLongitude);
        if (!Number.isFinite(receiverLat) || receiverLat < -90 || receiverLat > 90 ||
            !Number.isFinite(receiverLong) || receiverLong < -180 || receiverLong > 180 ||
            typeof quoteMetadata.enableLabelPrivacy !== "boolean") {
          return res.status(409).json({ success: false, code: "TIPAX_V4_RECIPIENT_LOCATION_REQUIRED", error: "مختصات واقعی گیرنده یا انتخاب حریم خصوصی فاکتور در Quote موجود نیست؛ نرخ تازه با این اطلاعات بگیر." });
        }
        const client = createTapinApiClientFromEnv();
        const registerEnvelope = await client.registerTipaxOrder({
          ...requestPayload,
          receiver_first_name: quoteMetadata.receiverFirstName,
          receiver_last_name: quoteMetadata.receiverLastName,
          receiver_mobile: quoteMetadata.receiverMobile,
          receiver_address: quoteMetadata.receiverAddress,
          receiver_postal_code: quoteMetadata.receiverPostalCode,
          ...(quoteMetadata.receiverPlaque ? { receiver_plaque: quoteMetadata.receiverPlaque } : {}),
          ...(quoteMetadata.receiverUnit ? { receiver_unit: quoteMetadata.receiverUnit } : {}),
          ...(quoteMetadata.receiverFloor ? { receiver_floor: quoteMetadata.receiverFloor } : {}),
          receiver_lat: receiverLat,
          receiver_long: receiverLong,
          enable_label_privacy: quoteMetadata.enableLabelPrivacy,
          register_type: 0,
          manual_id: `gordiyeh-tipax-${details.id}`,
        });
        const entries = registerEnvelope.entries as Record<string, unknown>;
        const externalId = String(entries.uuid || "").trim();
        const barcode = String(entries.contract_code || "").trim();
        if (!externalId) {
          return res.status(502).json({
            success: false,
            code: "TIPAX_V4_REGISTER_RESPONSE_INCOMPLETE",
            error: "تیپاکس v4 پاسخ ثبت را فرستاد اما UUID مرسوله برنگرداند؛ با manual_id ثابت فقط همان درخواست را بازیابی کن و سفارش تازه نساز.",
          });
        }
        const shipment = shippingDomainService.recordBookingResult({
          shipmentId: details.id,
          providerShipmentId: externalId,
          barcode: barcode || undefined,
          trackingCode: barcode || undefined,
          labelReference: String(entries.raw_hash || externalId),
        });
        const actor = getRequestAuthActor(req);
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_TIPAX_V4_ORDER_REGISTERED",
          mode: "AUTOMATED",
          targetType: "SHIPMENT",
          targetId: details.id,
          actor: actor.username,
          actorRole: actor.role,
          reason: "ثبت اولیه تیپاکس v4 با register_type=0 (تحت بررسی)",
          details: {
            providerShipmentId: externalId,
            contractCodePresent: Boolean(barcode),
            providerStatus: entries.status ?? null,
            registerType: 0,
            awaitingReadyToSend: true,
            providerDebitRecorded: false,
          },
        });
        return res.json({
          success: true,
          shipment,
          provider: { uuid: externalId, contractCode: barcode || null, status: entries.status ?? null },
          providerDebitRecorded: false,
          providerDebitPendingReconciliation: true,
          message: "درخواست در تیپاکس v4 با وضعیت «تحت بررسی» ثبت شد. هنوز آماده‌به‌ارسال نشده و کسر هزینه از کیف پول نباید پیش از مرحله بعد ثبت شود.",
        });
      }
      const quoteMoneyUnit = String(quoteMetadata.tapinMoneyUnit || "").toUpperCase();
      const configuredMoneyUnit = String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase();
      if (!["TOMAN", "RIAL"].includes(quoteMoneyUnit) || quoteMoneyUnit !== configuredMoneyUnit) {
        return res.status(409).json({ success: false, error: "واحد پول Quote با تنظیم فعلی تاپین تطابق ندارد؛ برای جلوگیری از ثبت با ارزش کالای اشتباه، نرخ تازه بگیر." });
      }
      if (String(requestPayload.shop_id || "") !== account.externalShopId) {
        return res.status(409).json({ success: false, error: "Shop ID استعلام با حساب فعال تاپین مبدأ مطابقت ندارد." });
      }
      const registerEnvelope = await createTapinApiClientFromEnv().registerOrder({
        ...requestPayload,
        register_type: 1,
        manual_id: `gordiyeh-${details.id}`,
      });
      const entries = registerEnvelope.entries as Record<string, unknown>;
      const externalId = String(entries.id || "").trim();
      const barcode = String(entries.barcode || "").trim();
      const numericOrderId = Number(entries.order_id);
      if (!externalId || !Number.isSafeInteger(numericOrderId) || numericOrderId <= 0) {
        return res.status(502).json({
          success: false,
          code: "TAPIN_REGISTER_RESPONSE_INCOMPLETE",
          error: "تاپین پاسخ ثبت را فرستاد اما شناسه یکتا یا شماره سفارش معتبر نبود؛ از manual_id ثابت برای بازیابی همان سفارش استفاده می‌شود و سفارش جدید نساز.",
        });
      }
      const shipment = shippingDomainService.recordBookingResult({
        shipmentId: details.id,
        providerShipmentId: externalId,
        barcode: barcode || undefined,
        trackingCode: barcode || undefined,
        labelReference: externalId,
      });
      const providerTotalRaw = Number(entries.total_price);
      const hasProviderTotal = Number.isSafeInteger(providerTotalRaw) && providerTotalRaw >= 0;
      const debitToman = hasProviderTotal
        ? (quoteMoneyUnit === "RIAL" ? Math.ceil(providerTotalRaw / 10) : providerTotalRaw)
        : null;
      let providerDebitRecorded = false;
      if (debitToman !== null && debitToman > 0) {
        shippingDomainService.addShipmentFinancialEntry({
          shipmentId: details.id,
          orderId: details.orderId,
          entryType: "PROVIDER_DEBIT",
          direction: "DEBIT",
          amount: debitToman,
          currency: "IRT",
          externalReference: externalId,
          idempotencyKey: `tapin-provider-debit:${details.id}`,
          note: `کسر اعتبار ثبت مرسوله در تاپین؛ مبلغ اعلامی خام ${providerTotalRaw} با واحد تأییدشده ${quoteMoneyUnit}`,
          actor: getRequestAuthActor(req).username,
        });
        providerDebitRecorded = true;
      }
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_ORDER_REGISTERED",
        mode: "AUTOMATED",
        targetType: "SHIPMENT",
        targetId: details.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "ثبت مرسوله در API نسخه ۲ تاپین با register_type=1",
        details: {
          providerShipmentId: externalId,
          providerOrderId: numericOrderId,
          barcodePresent: Boolean(barcode),
          providerStatus: Number(entries.status),
          providerTotalRaw: hasProviderTotal ? providerTotalRaw : null,
          tapinMoneyUnit: quoteMoneyUnit,
          providerDebitRecorded,
          providerDebitPendingReconciliation: !providerDebitRecorded,
        },
      });
      return res.json({
        success: true,
        shipment,
        provider: {
          orderId: numericOrderId,
          barcode: barcode || null,
          status: entries.status,
          totalPriceRaw: hasProviderTotal ? providerTotalRaw : null,
          moneyUnit: quoteMoneyUnit,
          totalPriceToman: debitToman,
        },
        providerDebitRecorded,
        providerDebitPendingReconciliation: !providerDebitRecorded,
        message: providerDebitRecorded
          ? "مرسوله در تاپین ثبت شد و بارکد دریافت گردید؛ سند کسر Provider بر اساس واحد پول تنظیم‌شده ثبت شد."
          : "مرسوله در تاپین ثبت شد؛ مبلغ کسرشده از پاسخ API به‌صورت معتبر قابل ثبت نبود و باید با کیف پول تاپین تطبیق داده شود.",
      });
    } catch (error: any) {
      const message = error instanceof TapinApiError
        ? error.message
        : String(error?.message || "ثبت مرسوله در تاپین ناموفق بود.");
      return res.status(error instanceof TapinApiError ? 502 : 409).json({ success: false, error: message });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/tapin-ready-to-send",
  requirePermission("orders.operations", "EDIT"),
  async (req, res) => {
    try {
      const shipment = shippingDomainService.getShipment(req.params.id);
      if (!shipment) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      if (shipment.provider !== "TAPIN" || !shipment.providerShipmentId) {
        return res.status(409).json({ success: false, error: "مرسوله ثبت‌شده در تاپین با UUID خارجی لازم است." });
      }
      if (shipment.status !== "LABEL_READY" && shipment.status !== "BOOKED") {
        return res.status(409).json({ success: false, error: "برای آماده‌سازی تحویل به پست، مرسوله باید در وضعیت آماده به پرینت باشد." });
      }
      const account = shippingDomainService.listProviderAccounts(shipment.originId).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین مبدأ تأییدشده نیست." });
      }
      const client = createTapinApiClientFromEnv();
      if (shipment.carrierCode === "TIPAX_V4") {
        const manualId = `gordiyeh-tipax-${shipment.id}`;
        const statusEnvelope = await client.getTipaxStatusBulk(
          account.externalShopId,
          [manualId],
          shipment.barcode ? [shipment.barcode] : []
        );
        const statusEntries = statusEnvelope.entries as Record<string, any>;
        const statusRows = Array.isArray(statusEntries.list) ? statusEntries.list : [];
        const current = statusRows.find((row: any) =>
          String(row.uuid || "") === shipment.providerShipmentId ||
          String(row.manual_id || "") === manualId
        ) || statusRows[0];
        const providerStatus = Number(current?.status);
        if (!current || providerStatus !== 50) {
          return res.status(409).json({
            success: false,
            code: "TIPAX_V4_NOT_UNDER_REVIEW",
            providerStatus: Number.isFinite(providerStatus) ? providerStatus : null,
            error: "طبق وضعیت زنده v4، فقط سفارش تیپاکس در وضعیت «تحت بررسی» (کد ۵۰) آماده انتقال به «آماده‌به‌ارسال» است.",
          });
        }
        const changed = await client.setTipaxOrderReadyToSend(account.externalShopId, shipment.providerShipmentId);
        const returned = changed.entries as Record<string, unknown>;
        const event = shippingDomainService.appendShipmentEvent({
          shipmentId: shipment.id,
          source: "TAPIN",
          dedupeKey: `tipax-v4-ready-to-send:${shipment.providerShipmentId}`,
          providerEventId: shipment.providerShipmentId,
          rawStatus: String(returned.status ?? 0),
          canonicalStatus: "LABEL_READY",
          payload: { providerStatusBefore: providerStatus, response: returned },
          actor: getRequestAuthActor(req).username,
        });
        let providerDebitRecorded = false;
        let providerDebitToman = 0;
        let providerDebitRawRial = 0;
        try {
          const fullDetail = await client.getTipaxFullDetail(account.externalShopId, shipment.providerShipmentId);
          const transactions = Array.isArray((fullDetail.entries as any)?.transactions)
            ? (fullDetail.entries as any).transactions as Array<Record<string, any>>
            : [];
          const debitRaw = transactions
            .filter((tx) =>
              Number(tx.amount) < 0 &&
              /ثبت سفارش تیپاکس/i.test(String(tx.transaction_for_display || ""))
            )
            .reduce((sum, tx) => sum + Math.abs(Number(tx.amount)), 0);
          if (Number.isSafeInteger(debitRaw) && debitRaw > 0) {
            providerDebitRawRial = debitRaw;
            providerDebitToman = Math.ceil(debitRaw / 10);
            if (Number.isSafeInteger(providerDebitToman) && providerDebitToman > 0) {
              shippingDomainService.addShipmentFinancialEntry({
                shipmentId: shipment.id,
                orderId: shipment.orderId,
                entryType: "PROVIDER_DEBIT",
                direction: "DEBIT",
                amount: providerDebitToman,
                currency: "IRT",
                externalReference: shipment.providerShipmentId,
                idempotencyKey: `tipax-v4-provider-debit:${shipment.id}`,
                note: `کسر واقعی کیف پول تیپاکس v4 پس از آماده‌به‌ارسال؛ ${providerDebitRawRial} ریال طبق full-detail`,
                actor: getRequestAuthActor(req).username,
              });
              providerDebitRecorded = true;
            }
          }
        } catch {
          // The carrier transition succeeded; do not infer a ledger debit from the quote.
        }
        const actor = getRequestAuthActor(req);
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_TIPAX_V4_READY_TO_SEND",
          mode: "AUTOMATED",
          targetType: "SHIPMENT",
          targetId: shipment.id,
          actor: actor.username,
          actorRole: actor.role,
          reason: "انتقال تیپاکس v4 از تحت بررسی به آماده‌به‌ارسال",
          details: {
            providerStatusBefore: providerStatus,
            providerStatusAfter: returned.status ?? 0,
            eventInserted: event.inserted,
            providerDebitRecorded,
            providerDebitRawRial,
            providerDebitToman,
          },
        });
        return res.json({
          success: true,
          shipment: shippingDomainService.getShipment(shipment.id),
          providerStatus: returned.status ?? 0,
          providerDebitRecorded,
          providerDebitPendingReconciliation: !providerDebitRecorded,
          providerDebitRawRial,
          providerDebitToman,
          message: providerDebitRecorded
            ? "تیپاکس سفارش را آماده‌به‌ارسال کرد و کسر واقعی کیف پول از full-detail در دفتر مالی ثبت شد."
            : "تیپاکس سفارش را آماده‌به‌ارسال کرد؛ اما تراکنش کسر کیف پول هنوز در full-detail قابل تأیید نبود و باید تطبیق مالی انجام شود.",
        });
      }
      const statusEnvelope = await client.getBulkStatus(account.externalShopId, [{ id: shipment.providerShipmentId }]);
      const statusEntries = statusEnvelope.entries as Record<string, any>;
      const statusRow = Array.isArray(statusEntries.list) ? statusEntries.list.find((row: any) => String(row.id || "") === shipment.providerShipmentId) || statusEntries.list[0] : null;
      const providerStatus = Number(statusRow?.status);
      const providerOrderId = Number(statusRow?.order_id);
      if (!statusRow || providerStatus !== 1 || !Number.isSafeInteger(providerOrderId) || providerOrderId <= 0) {
        return res.status(409).json({
          success: false,
          error: "وضعیت واقعی سفارش در تاپین آماده به پرینت نیست؛ برای جلوگیری از تغییر نامعتبر، عملیات انجام نشد.",
          providerStatus: Number.isFinite(providerStatus) ? providerStatus : null,
        });
      }
      const changed = await client.changeStatus({
        shop_id: account.externalShopId,
        order_id: providerOrderId,
        status: 2,
      });
      const actor = getRequestAuthActor(req);
      const event = shippingDomainService.appendShipmentEvent({
        shipmentId: shipment.id,
        source: "TAPIN",
        dedupeKey: `tapin-ready-to-send:${shipment.providerShipmentId}:2`,
        providerEventId: String(providerOrderId),
        rawStatus: "2",
        canonicalStatus: "PICKUP_PENDING",
        payload: { providerOrderId, previousStatus: providerStatus, response: changed.entries },
        actor: actor.username,
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_READY_TO_SEND",
        mode: "AUTOMATED",
        targetType: "SHIPMENT",
        targetId: shipment.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "تغییر وضعیت Tapin از آماده به پرینت به آماده به ارسال",
        details: { providerOrderId, previousStatus: providerStatus, status: 2, eventInserted: event.inserted },
      });
      return res.json({
        success: true,
        shipment: shippingDomainService.getShipment(shipment.id),
        message: "مرسوله در تاپین آماده به ارسال شد؛ بسته باید حداکثر تا ۲۴ ساعت آینده به مأمور جمع‌آوری یا نمایندگی مجاز پست تحویل شود.",
      });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 409).json({
        success: false,
        error: error?.message || "تغییر وضعیت تاپین به آماده ارسال ناموفق بود.",
      });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/tapin-sync",
  requirePermission("orders.operations", "EDIT"),
  async (req, res) => {
    try {
      const details = shippingDomainService.getShipmentDetails(req.params.id);
      if (!details) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      if (details.provider !== "TAPIN" || !details.providerShipmentId) {
        return res.status(409).json({ success: false, error: "برای همگام‌سازی، شناسه خارجی مرسوله تاپین لازم است." });
      }
      const account = shippingDomainService.listProviderAccounts(details.originId).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین مبدأ تأییدشده نیست." });
      }
      const client = createTapinApiClientFromEnv();
      if (details.carrierCode === "TIPAX_V4") {
        const manualId = `gordiyeh-tipax-${details.id}`;
        const envelope = await client.getTipaxStatusBulk(
          account.externalShopId,
          [manualId],
          details.barcode ? [details.barcode] : []
        );
        const entries = envelope.entries as Record<string, any>;
        const rows = Array.isArray(entries.list) ? entries.list : [];
        const current = rows.find((row: any) =>
          String(row.uuid || "") === details.providerShipmentId ||
          String(row.manual_id || "") === manualId
        ) || rows[0];
        if (!current) return res.status(502).json({ success: false, error: "تیپاکس v4 برای UUID/شناسه دستی این مرسوله وضعیت برنگرداند." });
        const rawStatus = Number(current.status);
        const tipaxStatusMap: Record<number, import("../services/shippingDomainService").ShipmentStatus> = {
          100: "BOOKING_PENDING",
          50: "BOOKING_PENDING",
          60: "BOOKING_PENDING",
          8: "BOOKING_PENDING",
          0: "LABEL_READY",
          1: "IN_TRANSIT",
          2: "PICKUP_PENDING",
          7: "PICKED_UP",
          3: "DELIVERED",
          5: "RETURN_IN_TRANSIT",
          6: "RETURNED",
          4: "CANCELLED",
          80: "CANCELLED",
        };
        const canonicalStatus = tipaxStatusMap[rawStatus] || null;
        let inserted = false;
        if (canonicalStatus) {
          const event = shippingDomainService.appendShipmentEvent({
            shipmentId: details.id,
            source: "TAPIN",
            dedupeKey: `tipax-v4-status:${details.providerShipmentId}:${rawStatus}`,
            providerEventId: details.providerShipmentId,
            rawStatus: String(rawStatus),
            canonicalStatus,
            payload: { uuid: current.uuid, manualId: current.manual_id, contractCode: current.contract_code },
            actor: "tipax-v4-sync",
          });
          inserted = event.inserted;
        }
        const contractCode = String(current.contract_code || "");
        if (contractCode && !details.barcode) {
          shippingDomainService.recordBookingResult({
            shipmentId: details.id,
            providerShipmentId: details.providerShipmentId,
            barcode: contractCode,
            trackingCode: contractCode,
            labelReference: details.providerShipmentId,
          });
        }
        const actor = getRequestAuthActor(req);
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_TIPAX_V4_STATUS_SYNCED",
          mode: "AUTOMATED",
          targetType: "SHIPMENT",
          targetId: details.id,
          actor: actor.username,
          actorRole: actor.role,
          reason: "دریافت وضعیت از متد v4 get-status/bulk تیپاکس",
          details: { providerStatus: rawStatus, canonicalStatus, eventInserted: inserted, contractCodePresent: Boolean(contractCode) },
        });
        return res.json({
          success: true,
          shipment: shippingDomainService.getShipment(details.id),
          providerStatus: rawStatus,
          canonicalStatus,
          eventInserted: inserted,
        });
      }
      const envelope = await client.getBulkStatus(account.externalShopId, [{ id: details.providerShipmentId }]);
      const entries = envelope.entries as Record<string, any>;
      const rows = Array.isArray(entries.list) ? entries.list : [];
      const current = rows.find((row: any) => String(row.id || "") === details.providerShipmentId) || rows[0];
      if (!current) return res.status(502).json({ success: false, error: "تاپین برای شناسه این مرسوله وضعیت برنگرداند." });
      const rawStatus = Number(current.status);
      const canonicalStatus = tapinStatusToShipmentStatus(rawStatus);
      let inserted = false;
      if (canonicalStatus) {
        const result = shippingDomainService.appendShipmentEvent({
          shipmentId: details.id,
          source: "TAPIN",
          dedupeKey: `tapin-status:${details.providerShipmentId}:${rawStatus}`,
          providerEventId: String(current.order_id || ""),
          rawStatus: String(rawStatus),
          canonicalStatus,
          payload: { providerOrderId: current.order_id, barcode: String(current.barcode || "") },
          actor: "tapin-sync",
        });
        inserted = result.inserted;
      }
      if (current.barcode && !details.barcode) {
        shippingDomainService.recordBookingResult({
          shipmentId: details.id,
          providerShipmentId: details.providerShipmentId,
          barcode: String(current.barcode),
          trackingCode: String(current.barcode),
          labelReference: details.providerShipmentId,
        });
      }
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_STATUS_SYNCED",
        mode: "AUTOMATED",
        targetType: "SHIPMENT",
        targetId: details.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "دریافت وضعیت مرسوله از Tapin v2 get-status/bulk",
        details: { providerStatus: rawStatus, canonicalStatus, eventInserted: inserted },
      });
      return res.json({
        success: true,
        shipment: shippingDomainService.getShipment(details.id),
        providerStatus: rawStatus,
        canonicalStatus,
        eventInserted: inserted,
      });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 409).json({
        success: false,
        error: error?.message || "همگام‌سازی وضعیت تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/tapin-label",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const shipment = shippingDomainService.getShipment(req.params.id);
      if (!shipment) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      if (shipment.provider !== "TAPIN" || !shipment.providerShipmentId) {
        return res.status(409).json({ success: false, error: "شناسه یکتای مرسوله در تاپین برای دریافت لیبل موجود نیست." });
      }
      const account = shippingDomainService.listProviderAccounts(shipment.originId).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین مبدأ تأییدشده نیست." });
      }
      const client = createTapinApiClientFromEnv();
      if (shipment.carrierCode === "TIPAX_V4") {
        if (!shipment.barcode) {
          return res.status(409).json({ success: false, error: "بارکد قراردادی تیپاکس هنوز برای دریافت لیبل موجود نیست؛ ابتدا وضعیت را همگام کن." });
        }
        const filtered = await client.filterTipaxOrders({
          shop_id: account.externalShopId,
          page: 1,
          count: 200,
          contract_code: shipment.barcode,
        });
        const entries = filtered.entries as Record<string, any>;
        const rows = Array.isArray(entries.list) ? entries.list : Array.isArray(entries.orders) ? entries.orders : [];
        const order = rows.find((row: any) =>
          String(row.uuid || "") === shipment.providerShipmentId ||
          String(row.contract_code || "") === shipment.barcode
        ) || rows[0];
        const rawHash = String(order?.hash_raw || "").trim();
        if (!rawHash) {
          return res.status(502).json({ success: false, error: "پاسخ فهرست سفارش v4 مقدار hash_raw لازم برای چاپ لیبل را نداشت." });
        }
        const label = await client.getTipaxParcelLabel(rawHash);
        return res.json({ success: true, label: { ...label, rawHash }, providerShipmentId: shipment.providerShipmentId });
      }
      const result = await client.getLabels(account.externalShopId, [shipment.providerShipmentId]);
      return res.json({ success: true, label: result.entries });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 409).json({
        success: false,
        error: error?.message || "دریافت لیبل از تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/tapin-invoice",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const shipment = shippingDomainService.getShipment(req.params.id);
      if (!shipment) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      if (shipment.provider !== "TAPIN" || !shipment.providerShipmentId) {
        return res.status(409).json({ success: false, error: "برای دریافت فاکتور، UUID مرسوله تاپین لازم است." });
      }
      const account = shippingDomainService.listProviderAccounts(shipment.originId).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین مبدأ تأییدشده نیست." });
      }
      const client = createTapinApiClientFromEnv();
      if (shipment.carrierCode === "TIPAX_V4") {
        return res.status(409).json({
          success: false,
          code: "TIPAX_V4_LABEL_IS_NOT_V2_INVOICE",
          error: "تیپاکس v4 فاکتور HTML پست v2 ندارد؛ برای چاپ، از endpoint لیبل PDF تیپاکس استفاده کن.",
        });
      }
      const statusEnvelope = await client.getBulkStatus(account.externalShopId, [{ id: shipment.providerShipmentId }]);
      const rows = Array.isArray((statusEnvelope.entries as Record<string, unknown>)?.list)
        ? (statusEnvelope.entries as Record<string, any>).list
        : [];
      const current = rows.find((row: any) => String(row.id || "") === shipment.providerShipmentId) || rows[0];
      const providerOrderId = Number(current?.order_id);
      if (!current || !Number.isSafeInteger(providerOrderId) || providerOrderId <= 0) {
        return res.status(502).json({ success: false, error: "شناسه عددی سفارش تاپین برای دریافت فاکتور پیدا نشد." });
      }
      const html = await client.getInvoiceHtml(account.externalShopId, providerOrderId);
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_INVOICE_FETCHED",
        mode: "AUTOMATED",
        targetType: "SHIPMENT",
        targetId: shipment.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "دریافت فاکتور HTML بسته‌بندی از Tapin v2",
        details: { providerOrderId, htmlLength: Buffer.byteLength(html, "utf8") },
      });
      return res.json({ success: true, html, providerOrderId });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 409).json({
        success: false,
        error: error?.message || "دریافت فاکتور تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/tapin-cancel",
  requirePermission("orders.operations", "EDIT"),
  async (req, res) => {
    try {
      const shipment = shippingDomainService.getShipment(req.params.id);
      if (!shipment) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      if (shipment.provider !== "TAPIN" || !shipment.providerShipmentId) {
        return res.status(409).json({ success: false, error: "این مرسوله شناسه خارجی فعال تاپین ندارد." });
      }
      const account = shippingDomainService.listProviderAccounts(shipment.originId).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین مبدأ تأییدشده نیست." });
      }
      const client = createTapinApiClientFromEnv();
      if (shipment.carrierCode === "TIPAX_V4") {
        const details = shippingDomainService.getShipmentDetails(shipment.id);
        const result = await client.cancelTipaxOrder(account.externalShopId, shipment.providerShipmentId);
        const responseEntries = result.entries as Record<string, unknown>;
        const responseStatus = Number(responseEntries.status);
        if (responseStatus !== 4) {
          return res.status(502).json({
            success: false,
            code: "TIPAX_V4_CANCEL_UNCONFIRMED",
            providerStatus: Number.isFinite(responseStatus) ? responseStatus : null,
            error: "پاسخ لغو تیپاکس v4 وضعیت لغوشده را تأیید نکرد؛ سابقه محلی تغییر نکرد.",
          });
        }
        const event = shippingDomainService.appendShipmentEvent({
          shipmentId: shipment.id,
          source: "TAPIN",
          dedupeKey: `tipax-v4-cancel:${shipment.providerShipmentId}:4`,
          providerEventId: shipment.providerShipmentId,
          rawStatus: "4",
          canonicalStatus: "CANCELLED",
          payload: responseEntries,
          actor: getRequestAuthActor(req).username,
        });
        let providerCreditRecorded = false;
        let providerCreditToman = 0;
        try {
          const fullDetail = await client.getTipaxFullDetail(account.externalShopId, shipment.providerShipmentId);
          const transactions = Array.isArray((fullDetail.entries as any)?.transactions)
            ? (fullDetail.entries as any).transactions as Array<Record<string, any>>
            : [];
          const refundRaw = transactions
            .filter((tx) => Number(tx.amount) > 0 && /کنسل|لغو/i.test(String(tx.transaction_for_display || "")))
            .reduce((sum, tx) => sum + Number(tx.amount), 0);
          if (Number.isSafeInteger(refundRaw) && refundRaw > 0) {
            providerCreditToman = Math.ceil(refundRaw / 10);
            if (providerCreditToman > 0) {
              shippingDomainService.addShipmentFinancialEntry({
                shipmentId: shipment.id,
                orderId: shipment.orderId,
                entryType: "PROVIDER_CREDIT",
                direction: "CREDIT",
                amount: providerCreditToman,
                currency: "IRT",
                externalReference: shipment.providerShipmentId,
                idempotencyKey: `tipax-v4-provider-credit:${shipment.id}`,
                note: `اعتبار برگشتی تیپاکس v4 طبق تراکنش واقعی full-detail؛ مبلغ خام ${refundRaw} ریال`,
                actor: getRequestAuthActor(req).username,
              });
              providerCreditRecorded = true;
            }
          }
        } catch {
          // Cancellation is confirmed by the upstream response; any wallet credit remains pending reconciliation.
        }
        const actor = getRequestAuthActor(req);
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_TIPAX_V4_ORDER_CANCELLED",
          mode: "AUTOMATED",
          targetType: "SHIPMENT",
          targetId: shipment.id,
          actor: actor.username,
          actorRole: actor.role,
          reason: "لغو سفارش از متد v4 تیپاکس",
          details: { providerStatus: responseStatus, eventInserted: event.inserted, providerCreditRecorded, providerCreditToman },
        });
        return res.json({
          success: true,
          shipment: shippingDomainService.getShipment(shipment.id),
          providerCreditRecorded,
          providerCreditToman,
          providerCreditPendingReconciliation: !providerCreditRecorded && Boolean(details?.financialEntries.some((entry) => entry.entryType === "PROVIDER_DEBIT")),
          message: providerCreditRecorded
            ? "سفارش تیپاکس لغو شد و اعتبار برگشتی بر اساس تراکنش واقعی کیف پول ثبت شد."
            : "لغو تیپاکس تأیید شد؛ بازگشت اعتبار در پاسخ تراکنش به‌صورت معتبر تأیید نشد و در صورت وجود کسر قبلی باید با کیف پول تطبیق داده شود.",
        });
      }

      const statusEnvelope = await client.getBulkStatus(account.externalShopId, [{ id: shipment.providerShipmentId }]);
      const statusEntries = statusEnvelope.entries as Record<string, any>;
      const statusRows = Array.isArray(statusEntries.list) ? statusEntries.list : [];
      const statusRow = statusRows.find((row: any) => String(row.id || "") === shipment.providerShipmentId) || statusRows[0];
      let providerStatus = Number(statusRow?.status);
      const providerOrderId = Number(statusRow?.order_id);
      if (!statusRow || !Number.isSafeInteger(providerOrderId) || providerOrderId <= 0) {
        return res.status(502).json({ success: false, error: "شناسه عددی سفارش یا وضعیت فعلی تاپین دریافت نشد." });
      }
      if (![0, 1, 2, 3].includes(providerStatus)) {
        return res.status(409).json({
          success: false,
          error: "طبق قرارداد تاپین، فقط وضعیت‌های تحت بررسی، آماده به پرینت، آماده به ارسال (از مسیر وضعیت خطا) یا خطای آماده‌سازی امکان حذف دارند.",
          providerStatus,
        });
      }
      const actor = getRequestAuthActor(req);
      const changes: Array<{ status: number; response: unknown }> = [];
      if (providerStatus === 2) {
        const erroneousReady = await client.changeStatus({
          shop_id: account.externalShopId,
          order_id: providerOrderId,
          status: 3,
        });
        changes.push({ status: 3, response: erroneousReady.entries });
        shippingDomainService.appendShipmentEvent({
          shipmentId: shipment.id,
          source: "TAPIN",
          dedupeKey: `tapin-cancel-mark-error:${shipment.providerShipmentId}:3`,
          providerEventId: String(providerOrderId),
          rawStatus: "3",
          canonicalStatus: "CANCEL_PENDING",
          payload: { providerOrderId, previousStatus: 2, response: erroneousReady.entries },
          actor: actor.username,
        });
        providerStatus = 3;
      }
      const deleted = await client.changeStatus({
        shop_id: account.externalShopId,
        order_id: providerOrderId,
        status: 80,
      });
      changes.push({ status: 80, response: deleted.entries });
      const event = shippingDomainService.appendShipmentEvent({
        shipmentId: shipment.id,
        source: "TAPIN",
        dedupeKey: `tapin-cancel:${shipment.providerShipmentId}:80`,
        providerEventId: String(providerOrderId),
        rawStatus: "80",
        canonicalStatus: "CANCELLED",
        payload: { providerOrderId, previousStatus: providerStatus, responses: changes },
        actor: actor.username,
      });
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_ORDER_CANCELLED",
        mode: "AUTOMATED",
        targetType: "SHIPMENT",
        targetId: shipment.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "حذف مرسوله تاپین طبق مسیرهای مجاز API v2",
        details: { providerOrderId, previousStatus: Number(statusRow.status), steps: changes.map((item) => item.status), walletRefundAutomatic: false },
      });
      const refundWarning = Number(statusRow.status) === 0
        ? "سفارش در مرحله بررسی حذف شد."
        : "سفارش تاپین حذف شد؛ طبق مستندات، هزینه ارسال کسرشده از کیف پول برای وضعیت آماده به پرینت/اشتباه در اعلام آماده به ارسال خودکار بازنمی‌گردد و باید از پشتیبانی تاپین پیگیری شود.";
      return res.json({
        success: true,
        shipment: shippingDomainService.getShipment(shipment.id),
        eventInserted: event.inserted,
        warning: refundWarning,
      });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 409).json({
        success: false,
        error: error?.message || "لغو سفارش تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.get(
  "/admin/shipping/origins/:id/tapin-credit",
  requirePermission("orders.operations", "VIEW"),
  async (req, res) => {
    try {
      const origin = shippingDomainService.getOrigin(req.params.id);
      if (!origin) return res.status(404).json({ success: false, error: "مبدأ پیدا نشد." });
      const account = shippingDomainService.listProviderAccounts(origin.id).find((item) => item.provider === "TAPIN");
      if (!account?.enabled || account.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ success: false, error: "حساب تاپین مبدأ تأییدشده نیست." });
      }
      const balance = await createTapinApiClientFromEnv().getShopCredit(account.externalShopId);
      const actor = getRequestAuthActor(req);
      CommerceDB.recordAdminOperation({
        operationType: "SHIPPING_TAPIN_WALLET_BALANCE_CHECKED",
        mode: "AUTOMATED",
        targetType: "SHIPPING_ORIGIN",
        targetId: origin.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "دریافت اعتبار کیف پول تاپین",
        details: {
          creditRawAmount: balance.credit,
          tapinMoneyUnit: String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase() || null,
        },
      });
      return res.json({
        success: true,
        creditRawAmount: balance.credit,
        tapinMoneyUnit: String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase() || null,
        currencyConfirmed: ["TOMAN", "RIAL"].includes(String(process.env.TAPIN_API_MONEY_UNIT || "").trim().toUpperCase()),
      });
    } catch (error: any) {
      return res.status(error instanceof TapinApiError ? 502 : 409).json({
        success: false,
        error: error?.message || "دریافت اعتبار کیف پول تاپین ناموفق بود.",
      });
    }
  }
);

hybridRouter.get(
  "/admin/shipping/shipments",
  requirePermission("orders.operations", "VIEW"),
  (req, res) => {
    try {
      const providerValue = typeof req.query.provider === "string" ? req.query.provider.toUpperCase() : undefined;
      const provider = providerValue === "TAPIN" || providerValue === "MANUAL" ? providerValue : undefined;
      if (providerValue && !provider) return res.status(400).json({ success: false, error: "Provider فیلتر ارسال معتبر نیست." });
      const shipments = shippingDomainService.listShipmentsFiltered({
        orderId: typeof req.query.orderId === "string" ? req.query.orderId : undefined,
        originId: typeof req.query.originId === "string" ? req.query.originId : undefined,
        provider,
        status: typeof req.query.status === "string" ? req.query.status as any : undefined,
        supplierId: typeof req.query.supplierId === "string" ? req.query.supplierId : undefined,
        createdFrom: typeof req.query.createdFrom === "string" ? req.query.createdFrom : undefined,
        createdTo: typeof req.query.createdTo === "string" ? req.query.createdTo : undefined,
        limit: Number(req.query.limit) || 100,
      });
      return res.json({ success: true, shipments });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "دریافت مرسوله‌ها ناموفق بود." });
    }
  }
);

hybridRouter.get(
  "/admin/shipping/shipments/:id",
  requirePermission("orders.operations", "VIEW"),
  (req, res) => {
    try {
      const shipment = shippingDomainService.getShipmentDetails(req.params.id);
      if (!shipment) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      return res.json({ success: true, shipment });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error?.message || "دریافت جزئیات مرسوله ناموفق بود." });
    }
  }
);

hybridRouter.patch(
  "/admin/shipping/shipments/:id/manual-tracking",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const before = shippingDomainService.getShipment(req.params.id);
      if (!before) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      const result = shippingDomainService.recordManualShipmentTracking({
        shipmentId: req.params.id,
        carrierName: req.body?.carrierName,
        serviceName: req.body?.serviceName,
        trackingCode: req.body?.trackingCode,
        barcode: req.body?.barcode,
        note: req.body?.note,
        actor: actor.username,
      });
      if (result.event.inserted) {
        const trackingCode = String(req.body?.trackingCode || "");
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_MANUAL_TRACKING_RECORDED",
          mode: "MANUAL",
          targetType: "SHIPMENT",
          targetId: req.params.id,
          actor: actor.username,
          actorRole: actor.role,
          reason: String(req.body?.note || "").slice(0, 500),
          details: {
            carrierName: String(req.body?.carrierName || "").slice(0, 160),
            trackingCodeMasked: trackingCode.length > 6 ? trackingCode.slice(0, 3) + "***" + trackingCode.slice(-3) : "***",
            beforeStatus: before.status,
            afterStatus: result.shipment.status,
            beforeCarrier: before.carrierName,
            afterCarrier: result.shipment.carrierName,
            status: result.shipment.status,
          },
        });
      }
      return res.json({ success: true, shipment: result.shipment, eventInserted: result.event.inserted });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "ثبت رهگیری دستی ناموفق بود." });
    }
  }
);

hybridRouter.post(
  "/admin/shipping/shipments/:id/events",
  requirePermission("orders.operations", "EDIT"),
  (req, res) => {
    try {
      const actor = getRequestAuthActor(req);
      const before = shippingDomainService.getShipment(req.params.id);
      if (!before) return res.status(404).json({ success: false, error: "مرسوله پیدا نشد." });
      const result = shippingDomainService.setManualShipmentStatus({
        shipmentId: req.params.id,
        status: String(req.body?.status || "").toUpperCase() as any,
        dedupeKey: req.body?.dedupeKey,
        note: req.body?.note,
        occurredAt: req.body?.occurredAt,
        actor: actor.username,
      });
      if (result.inserted) {
        CommerceDB.recordAdminOperation({
          operationType: "SHIPPING_MANUAL_STATUS_CHANGED",
          mode: "MANUAL",
          targetType: "SHIPMENT",
          targetId: req.params.id,
          actor: actor.username,
          actorRole: actor.role,
          reason: String(req.body?.note || "").slice(0, 500),
          details: {
            beforeStatus: before.status,
            afterStatus: result.shipment?.status,
            eventId: req.body?.dedupeKey,
          },
        });
      }
      return res.json({ success: true, shipment: result.shipment, eventInserted: result.inserted });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "ثبت رویداد دستی مرسوله ناموفق بود." });
    }
  }
);

hybridRouter.get(
  "/admin/supplier-confirmations",
  requirePermission(["orders.operations", "orders.manager_approve", "suppliers.manage"], "VIEW"),
  (req, res) => {
  try {
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : undefined;
    const productId = typeof req.query.productId === "string" ? req.query.productId.trim() : undefined;
    const confirmations = CommerceDB.listSupplierConfirmations({ orderId, productId, limit: 150 });
    return res.json({ success: true, confirmations });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت سوابق تایید تامین‌کننده" });
  }
});

hybridRouter.post(
  "/admin/products/:id/supplier-check",
  requirePermission(["orders.operations", "suppliers.manage"], "EDIT"),
  async (req, res) => {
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

    const supValidation = CommerceDB.validateOrderSupplierConfirmations(order);
    if (!supValidation.ok) {
      const firstFail = supValidation.failures[0];
      return res.status(409).json({
        error: `ارسال سفارش بدون تأیید معتبر تأمین‌کننده یا تأیید مستقیم مدیر مجاز نیست؛ کالای «${firstFail.title}» (${firstFail.productId}): ${firstFail.reasonFa}`,
        code: "SUPPLIER_VERIFICATION_REQUIRED",
        failures: supValidation.failures,
      });
    }
    const fulfillmentApproval = buildFulfillmentApproval(supValidation.verifiedItems);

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
        ...(fulfillmentApproval ? { fulfillmentApproval } : {}),
        fulfillment: {
          mode,
          carrierName,
          trackingCode,
          ...(supplierReference ? { supplierReference } : {}),
          dispatchedAt,
          updatedBy: actor.username,
          ...(fulfillmentApproval ? { approvedBy: fulfillmentApproval } : {}),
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
        fulfillmentApproval,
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
      fulfillmentApproval,
      notification: notifyResult.notification,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "خطا در ثبت اطلاعات ارسال و کد رهگیری" });
  }
}

hybridRouter.post("/admin/orders/:id/dispatch", requirePermission("orders.operations", "EDIT"), handleOrderDispatchTracking);
hybridRouter.post("/dropshipping/dispatch-slip/:orderId/tracking", requirePermission("orders.operations", "EDIT"), handleOrderDispatchTracking);

// ============================================================================
// PHASE 5: HYBRID CUSTOMER NOTIFICATIONS (SMS AUTO + MANUAL COPY/CONFIRM/SEND)
// ============================================================================
hybridRouter.post("/admin/notifications/:id/read", requirePermission("orders.notifications", "EDIT"), (req, res) => {
  const existing = CommerceDB.getOrderNotificationById(req.params.id, false);
  if (!existing || existing.channel !== "ADMIN_PANEL") {
    return res.status(404).json({ error: "اعلان پنل یافت نشد." });
  }
  const updated = CommerceDB.upsertOrderNotification({
    id: existing.id,
    dedupeKey: existing.dedupeKey,
    orderId: existing.orderId,
    orderNumber: existing.orderNumber,
    eventType: existing.eventType,
    channel: "ADMIN_PANEL",
    mode: "AUTOMATIC",
    messageText: existing.messageText,
    status: "READ",
    attemptCount: existing.attemptCount || 0,
  });
  return res.json({ success: true, notification: updated });
});

hybridRouter.get("/admin/notifications", requirePermission("orders.notifications", "VIEW"), (req, res) => {
  try {
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : undefined;
    const notifications = CommerceDB.listOrderNotifications({ orderId, limit: 150, includePhone: true });
    return res.json({ success: true, notifications });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت لیست اطلاع‌رسانی‌ها" });
  }
});

hybridRouter.post("/admin/notifications/retry/:id", requirePermission("orders.notifications", "EDIT"), async (req, res) => {
  try {
    const actor = getRequestAuthActor(req);
    const existing = CommerceDB.getOrderNotificationById(req.params.id, true);
    if (!existing) {
      return res.status(404).json({ error: "رکورد پیام یافت نشد." });
    }
    if (existing.channel === "ADMIN_PANEL") {
      return res.status(400).json({ error: "اعلان پنل پیامک نیست و نیازی به تلاش مجدد ارسال ندارد." });
    }
    if (existing.dedupeKey.endsWith(":ADMIN_SMS")) {
      const order = CommerceDB.getOrderByIdOrNumber(existing.orderId);
      const baseDedupeKey = existing.dedupeKey.replace(/:ADMIN_SMS$/, "");
      const retryResult = await dispatchHybridNotification({
        orderId: existing.orderId,
        orderNumber: existing.orderNumber,
        eventType: existing.eventType,
        recipientPhone: order?.phone || "",
        customerName: order?.customerName,
        totalAmount: order?.totalAmount,
        carrierName: order?.carrierName,
        trackingCode: order?.trackingCode,
        customMessage: existing.messageText,
        dedupeKeyOverride: baseDedupeKey,
        forceRetry: true,
      });
      const deliveries = Array.isArray(retryResult.adminSmsResults) ? retryResult.adminSmsResults : [];
      const sent = deliveries.filter((item: any) => item.success || item.status === "ALREADY_SENT").length;
      CommerceDB.recordAdminOperation({
        operationType: "NOTIFICATION_RETRY",
        mode: sent > 0 ? "AUTOMATIC" : "FALLBACK",
        targetType: "NOTIFICATION",
        targetId: existing.id,
        actor: actor.username,
        actorRole: actor.role,
        reason: "تلاش مجدد پیامک مدیریتی با قالب اختصاصی رویداد",
        details: {
          orderNumber: existing.orderNumber,
          recipients: deliveries.length,
          sent,
          failed: deliveries.filter((item: any) => item.status === "FAILED").length,
        },
      });
      return res.json({
        success: sent > 0,
        adminSmsResults: deliveries,
        error: retryResult.error,
      });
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

hybridRouter.post("/admin/notifications/:id/manual-confirm", requirePermission("orders.notifications", "EDIT"), (req, res) => {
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

    if (existing.eventType === "PRODUCT_BACK_IN_STOCK") {
      const stockAlertId = existing.dedupeKey.split(":")[0];
      CommerceDB.updateProductStockAlertStatus(stockAlertId, "NOTIFIED");
    }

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

hybridRouter.post("/admin/notifications/send", requirePermission("orders.notifications", "EDIT"), async (req, res) => {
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
    // This endpoint is for an operator-authored message, never for a canonical order event.
    // Canonical business events must pass through dispatchHybridNotification and their provider-specific binding.
    const eventType = "MANUAL_MESSAGE";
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
    const orderTotal = Math.round(Number(order.totalAmount || 0));
    const rawAmountInput = req.body?.amount ?? req.body?.requestedAmount;
    const hasCustomAmount =
      rawAmountInput !== undefined && rawAmountInput !== null && String(rawAmountInput).trim() !== "";
    const requestedAmount = hasCustomAmount ? Math.round(Number(rawAmountInput)) : orderTotal;

    if (reason.length < 4) {
      return res.status(400).json({ error: "ذکر دلیل درخواست عودت وجه (حداقل ۴ کاراکتر) الزامی است." });
    }
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > orderTotal) {
      return res.status(400).json({ error: "مبلغ درخواستی بازپرداخت معتبر نیست." });
    }
    if (requestedAmount !== orderTotal) {
      return res.status(400).json({
        error: `در نسخه فعلی، بازپرداخت جزئی مجاز نیست و مبلغ درخواست باید دقیقاً برابر با کل مبلغ سفارش (${orderTotal.toLocaleString("fa-IR")} تومان) باشد.`,
        code: "PARTIAL_REFUND_DISABLED",
      });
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
      eventType: "REFUND_REQUESTED",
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

hybridRouter.get("/admin/refund-requests", requirePermission("orders.payments_refunds", "VIEW"), (req, res) => {
  try {
    const orderId = typeof req.query.orderId === "string" ? req.query.orderId.trim() : undefined;
    return res.json({ success: true, refundRequests: CommerceDB.listRefundRequests(orderId, 200) });
  } catch {
    return res.status(500).json({ error: "خطا در دریافت فهرست بازپرداخت‌ها" });
  }
});

hybridRouter.post("/admin/refund-requests", requirePermission("orders.payments_refunds", "EDIT"), (req, res) => {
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
    const orderTotal = Math.round(Number(order.totalAmount || 0));
    const rawAmountInput = req.body?.amount ?? req.body?.requestedAmount;
    const hasCustomAmount =
      rawAmountInput !== undefined && rawAmountInput !== null && String(rawAmountInput).trim() !== "";
    const requestedAmount = hasCustomAmount ? Math.round(Number(rawAmountInput)) : orderTotal;
    if (reason.length < 4) {
      return res.status(400).json({ error: "دلیل ثبت بازپرداخت (حداقل ۴ کاراکتر) الزامی است." });
    }
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > orderTotal) {
      return res.status(400).json({ error: "مبلغ بازپرداخت نامعتبر است." });
    }
    if (requestedAmount !== orderTotal) {
      return res.status(400).json({
        error: `در نسخه فعلی، بازپرداخت جزئی پشتیبانی نمی‌شود و مبلغ عودت باید دقیقاً برابر با کل مبلغ سفارش (${orderTotal.toLocaleString("fa-IR")} تومان) باشد.`,
        code: "PARTIAL_REFUND_DISABLED",
      });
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

hybridRouter.post("/admin/refund-requests/:id/review", requirePermission("orders.payments_refunds", "APPROVE"), async (req, res) => {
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
        eventType: nextStatus === "APPROVED" ? "REFUND_APPROVED" : "REFUND_REJECTED",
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

hybridRouter.post("/admin/refund-requests/:id/execute", requirePermission("orders.payments_refunds", "APPROVE"), async (req, res) => {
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

    const orderTotal = Math.round(Number(order.totalAmount || 0));
    if (Math.round(Number(existing.requestedAmount || 0)) !== orderTotal) {
      return res.status(400).json({
        error: `اجرای بازپرداخت جزئی مجاز نیست؛ مبلغ پرونده (${existing.requestedAmount}) با کل مبلغ سفارش (${orderTotal}) برابر نیست.`,
        code: "PARTIAL_REFUND_DISABLED",
      });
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
      allowFulfilledStatuses: true,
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
      eventType: "REFUND_EXECUTED",
      recipientPhone: order.phone,
      customerName: order.customerName,
      refundStatus: `وجه به مبلغ ${existing.requestedAmount.toLocaleString("fa-IR")} تومان بازپرداخت شد (مرجع: ${paymentReference || result.refundTransactionId})`,
      dedupeKeyOverride: `${order.id}:REFUND_EXECUTED`,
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

hybridRouter.post("/admin/refund-requests/:id/verify", requirePermission("orders.payments_refunds", "APPROVE"), async (req, res) => {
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
        eventType: "REFUND_VERIFIED",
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
hybridRouter.get(
  "/admin/hybrid-operations/status",
  requirePermission(
    ["orders.operations", "orders.notifications", "orders.payments_refunds", "orders.state_manage", "orders.manager_approve"],
    "VIEW"
  ),
  (req, res) => {
    try {
      const overview = getHybridCapabilitiesStatus();
      const actor = getRequestAuthActor(req);
      return res.json({
        success: true,
        ...overview,
        currentActor: actor
          ? {
              username: actor.username,
              displayName: actor.displayName,
              role: actor.role,
              permissions: resolveActorPermissions(actor),
              permissionDetails: resolveActorPermissionDetails(actor),
            }
          : null,
      });
    } catch {
      return res.status(500).json({ error: "خطا در دریافت وضعیت عملیات هیبریدی" });
    }
  }
);
