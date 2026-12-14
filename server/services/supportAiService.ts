import crypto from "crypto";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import type express from "express";
import { GoogleGenAI, Type } from "@google/genai";
import { CommerceDB } from "../db";
import { commerceRepo } from "../core/repository";
import { CryptoVault } from "../cryptoVault";
import {
  isAdminRequest,
} from "../security/adminAuth";
import {
  checkPhoneAccess,
  isVerifiedCustomerAuthorized,
} from "../security/customerAuth";
import {
  containsProfanityOrAbuse,
  normalizeDigits,
  validateSafePreferredName,
} from "../../src/utils/iranianValidators";

export const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_SUPPORT_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const REPORT_CATEGORIES = [
  "INCORRECT_ANSWER",
  "TECHNICAL_ERROR",
  "OFFENSIVE_OR_INAPPROPRIATE",
  "REPEATED_OR_IRRELEVANT",
  "WRONG_PRODUCT_OR_ORDER_INFO",
  "OTHER",
] as const;

export type SupportReportCategory = (typeof REPORT_CATEGORIES)[number];

export interface SupportFlowState {
  flow: string | null;
  step: number;
  data: Record<string, any>;
  turnCount?: number;
  failedAttemptsCount?: number;
  attemptedStrategies?: string[];
  escalationOffered?: boolean;
  escalationOfferedAtTurn?: number;
  escalationDeclinedAtTurn?: number;
  dissatisfactionLevel?: "NONE" | "MILD" | "SERIOUS";
  lastReplySummary?: string;
}

export function resolveSupportAttachmentsDir(): string {
  if (process.env.SUPPORT_ATTACHMENTS_DIR) {
    return path.resolve(process.env.SUPPORT_ATTACHMENTS_DIR);
  }
  if (process.env.COMMERCE_DB_PATH) {
    return path.join(path.dirname(path.resolve(process.env.COMMERCE_DB_PATH)), "support_attachments");
  }
  return path.resolve(process.cwd(), "data", "support_attachments");
}

function validateSupportImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function validateAndStoreSupportImage(input: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  ownerKey: string;
  sessionId?: string;
  ticketId?: string;
}): Promise<{ ok: true; attachment: any } | { ok: false; status: number; error: string }> {
  const mimeType = String(input.mimeType || "").toLowerCase().trim();
  if (!ALLOWED_SUPPORT_IMAGE_MIMES.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      error: "فقط تصاویر با فرمت JPEG، PNG یا WebP مجاز هستند.",
    };
  }
  if (!input.buffer || input.buffer.length === 0) {
    return { ok: false, status: 400, error: "فایل تصویر خالی است." };
  }
  if (input.buffer.length > MAX_SUPPORT_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      error: "حجم تصویر نباید بیشتر از ۵ مگابایت باشد.",
    };
  }
  if (!validateSupportImageMagicBytes(input.buffer, mimeType)) {
    return {
      ok: false,
      status: 400,
      error: "محتوای فایل با فرمت مجاز تصویر مطابقت ندارد و رد شد.",
    };
  }

  let processedBuffer: Buffer;
  let ext = ".jpg";
  let outMime = mimeType;
  try {
    const pipeline = sharp(input.buffer, { limitInputPixels: 25_000_000 }).rotate();
    const meta = await pipeline.metadata();
    if (!meta.width || !meta.height || !["jpeg", "png", "webp"].includes(String(meta.format || ""))) {
      return { ok: false, status: 400, error: "فایل تصویر قابل خواندن نیست یا آسیب دیده است." };
    }
    const resized = pipeline.resize({
      width: 1920,
      height: 1920,
      fit: "inside",
      withoutEnlargement: true,
    });
    if (mimeType === "image/png") {
      processedBuffer = await resized.png({ compressionLevel: 8 }).toBuffer();
      ext = ".png";
      outMime = "image/png";
    } else if (mimeType === "image/webp") {
      processedBuffer = await resized.webp({ quality: 86 }).toBuffer();
      ext = ".webp";
      outMime = "image/webp";
    } else {
      processedBuffer = await resized.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
      ext = ".jpg";
      outMime = "image/jpeg";
    }
  } catch {
    return { ok: false, status: 400, error: "ساختار فایل تصویر معتبر نیست." };
  }

  const dir = resolveSupportAttachmentsDir();
  await fs.promises.mkdir(dir, { recursive: true });
  const id = `att_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const filenameStored = `${id}${ext}`;
  const filePath = path.join(dir, filenameStored);
  await fs.promises.writeFile(filePath, processedBuffer, { mode: 0o600 });

  const sha256 = crypto.createHash("sha256").update(processedBuffer).digest("hex");
  const retainedUntil = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

  const saved = CommerceDB.saveSupportAttachment({
    id,
    sessionId: input.sessionId,
    ticketId: input.ticketId,
    ownerKey: input.ownerKey,
    filenameStored,
    originalName: String(input.originalName || filenameStored).slice(0, 120),
    mimeType: outMime,
    sizeBytes: processedBuffer.length,
    sha256,
    retainedUntil,
  });

  return {
    ok: true,
    attachment: {
      id: saved!.id,
      mimeType: saved!.mimeType,
      sizeBytes: saved!.sizeBytes,
      originalName: saved!.originalName,
      url: `/api/v1/support/attachments/${saved!.id}`,
      createdAt: saved!.createdAt,
    },
  };
}

export async function readAuthorizedAttachmentBuffer(
  attachmentId: string,
  ownerKey: string,
  isAdmin: boolean
): Promise<{ attachment: any; buffer: Buffer } | null> {
  const cleanId = String(attachmentId || "").trim();
  if (!/^att_[a-zA-Z0-9_-]{8,64}$/.test(cleanId)) return null;
  const att = CommerceDB.getSupportAttachmentById(cleanId);
  if (!att || att.deletedAt) return null;
  const callerBlind = ownerKey ? CryptoVault.blindIndex(ownerKey) : "";
  if (!isAdmin && att.ownerBlindIndex !== callerBlind) {
    return null;
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(att.filenameStored)) return null;
  const filePath = path.join(resolveSupportAttachmentsDir(), att.filenameStored);
  if (!fs.existsSync(filePath)) return null;
  const buffer = await fs.promises.readFile(filePath);
  return { attachment: att, buffer };
}

export function stripMarkdownSymbols(text: string): string {
  return String(text || "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`{1,3}/g, "")
    .trim();
}

export function getSupportAiCapabilityStatus() {
  const supportConfig = CommerceDB.getSupportAiConfig();
  const routing = CommerceDB.getKvJson("gordiyeh_ai_providers_v1", null) as any;
  const geminiKeyConfigured = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const priorityOrder: string[] = Array.isArray(routing?.taskRouting?.chat)
    ? routing.taskRouting.chat
    : ["gemini", "openai", "local_openai"];
  const enabledIds: string[] = Array.isArray(routing?.enabledProviderIds)
    ? routing.enabledProviderIds
    : ["gemini"];

  const selectedProvider =
    priorityOrder.find((id) => enabledIds.includes(id)) || "gemini";
  const selectedModel =
    routing?.selectedModels?.[selectedProvider] ||
    (selectedProvider === "gemini" ? "gemini-4-hydrogen" : "unknown");

  const visionSupported = Boolean(
    supportConfig.aiEnabled && selectedProvider === "gemini" && geminiKeyConfigured
  );

  let visionUnavailableReason: string | null = null;
  if (!supportConfig.aiEnabled) {
    visionUnavailableReason = "دستیار هوشمند در تنظیمات پشتیبانی غیرفعال است.";
  } else if (selectedProvider !== "gemini") {
    visionUnavailableReason = `ارائه‌دهنده فعال فعلی (${selectedProvider}) برای تحلیل تصویر در این مسیر متصل نیست.`;
  } else if (!geminiKeyConfigured) {
    visionUnavailableReason = "سرویس مدل بینایی (GEMINI_API_KEY) روی سرور پیکربندی نشده است.";
  }

  return {
    aiEnabled: supportConfig.aiEnabled,
    provider: selectedProvider,
    model: selectedModel,
    geminiKeyConfigured,
    visionSupported,
    visionUnavailableReason,
  };
}

export function detectDirectHumanRequest(text: string, activeIntent?: string | null): boolean {
  if (activeIntent === "/اپراتور") return true;
  const t = normalizeDigits(text).toLowerCase();
  const patterns = [
    /اپراتور/,
    /پشتیبان\s*(انسانی|واقعی)/,
    /کارشناس\s*(انسانی|واقعی)/,
    /با\s*(گوردیه|اپراتور|پشتیبان|مدیر|انسان|آدم)\s*(صحبت|حرف|تماس)/,
    /(ارتباط|اتصال|وصل)\s*(با|به)?\s*(گوردیه|اپراتور|پشتیبان|کارشناس|انسان|مدیر)/,
    /پشتیبانی\s*(زنده|انسانی)/,
    /(می[‌\s]*خوام|لطفاً)\s*(با|به)?\s*(گوردیه|پشتیبان|اپراتور)\s*(وصل|صحبت|ارتباط)/,
  ];
  return patterns.some((re) => re.test(t));
}

export function detectEscalationDecline(
  text: string,
  prevFlowState?: SupportFlowState | null
): boolean {
  const t = normalizeDigits(text).trim().toLowerCase();
  const explicitDecline =
    /(نمی[‌\s]*خوام\s*(با\s*)?(اپراتور|پشتیبان|گوردیه\s*تماس)|لازم\s*نیست\s*(اپراتور|پشتیبان|وصل)|همینجا\s*ادامه|با\s*خودت\s*(حل|ادامه)|نیاز\s*به\s*اپراتور\s*نیست)/.test(
      t
    );
  if (explicitDecline) return true;
  if (!prevFlowState?.escalationOffered) return false;
  return /^(نه|نخیر|نه\s*ممنون|لازم\s*نیست|نیاز\s*نیست|نمی[‌\s]*خوام|همینجا|ادامه\s*بدیم|خودت\s*کمکم?\s*کن)/.test(
    t
  );
}

export function classifyDissatisfaction(
  text: string,
  history: any[] = []
): { level: "NONE" | "MILD" | "SERIOUS"; indicators: string[] } {
  const t = normalizeDigits(text).toLowerCase();
  const indicators: string[] = [];

  const isConstructiveCriticism =
    /(بنظرم|به\s*نظرم|پیشنهاد\s*می[‌\s]*کنم|می[‌\s]*تونست\s*(بهتر|کامل[‌\s]*تر)|توضیحاتش\s*کامل[‌\s]*تر|بهتر\s*می[‌\s]*شد|یه\s*پیشنهاد|اگر\s*(عکس|ویدیو|توضیح)\s*بیشتری)/.test(
      t
    ) && !/(افتضاح|پولم\s*هدر|ناراضی|خراب|کلاهبردار|پس\s*بگیرید|شرم[‌\s]*آور)/.test(t);

  if (isConstructiveCriticism) {
    return { level: "NONE", indicators: ["constructive_feedback"] };
  }

  const seriousRules: Array<[RegExp, string]> = [
    [/اصلا[ً]?\s*راضی\s*نیستم|ناراضی/, "explicit_dissatisfaction"],
    [/پولم\s*(هدر|حروم|رفت)|حیف\s*پول/, "wasted_money_frustration"],
    [/افتضاح|داغون|آشغال|مزخرف|به\s*درد\s*نخور/, "quality_dissatisfaction"],
    [/خراب\s*(است|بود|شده|اومده|تحویل)|آسیب\s*دیده|شکسته/, "damaged_or_defective"],
    [/شکایت|اعتراض|پیگیری\s*قانونی/, "formal_complaint"],
    [/چند\s*بار\s*گفتم|چرا\s*نمی[‌\s]*فهمی|به\s*دردم\s*نخورد|هیچ\s*فایده/, "repeated_frustration"],
    [/سفارش(م)?\s*(نرسیده|گم|تاخیر)|خیلی\s*طول\s*کشید/, "delivery_delay"],
  ];

  for (const [re, label] of seriousRules) {
    if (re.test(t)) indicators.push(label);
  }
  if (indicators.length > 0) {
    return { level: "SERIOUS", indicators };
  }

  const mildRules: Array<[RegExp, string]> = [
    [/کار\s*نمی[‌\s]*کنه|جواب\s*نداد|درست\s*نشد|حل\s*نشد|باز\s*هم\s*نشد/, "unresolved_trouble"],
    [/متوجه\s*نشدم|گیج\s*شدم|نفهمیدم|واضح\s*نیست/, "confusion"],
  ];
  for (const [re, label] of mildRules) {
    if (re.test(t)) indicators.push(label);
  }
  if (indicators.length > 0) {
    const priorUnresolved = history.filter(
      (m) =>
        m?.sender === "user" &&
        /(نشد|نمی[‌\s]*کنه|فایده|نفهمیدم|مشکل)/.test(String(m.text || ""))
    ).length;
    if (priorUnresolved >= 1) {
      return { level: "SERIOUS", indicators: [...indicators, "repeated_unresolved"] };
    }
    return { level: "MILD", indicators };
  }

  return { level: "NONE", indicators: [] };
}

export function detectFinancialOrPolicyException(text: string): {
  requiresOwner: boolean;
  decisionType:
    | "COMPENSATION"
    | "OUT_OF_POLICY_REFUND"
    | "FINANCIAL_CREDIT"
    | "EXCEPTIONAL_DISCOUNT"
    | "POLICY_EXCEPTION"
    | null;
  labelFa: string;
} {
  const t = normalizeDigits(text).toLowerCase();
  if (/(خسارت|غرامت|جبران\s*(مالی|خسارت))/.test(t)) {
    return { requiresOwner: true, decisionType: "COMPENSATION", labelFa: "درخواست خسارت یا جبران مالی" };
  }
  if (/(استرداد\s*خارج\s*از|مرجوع\s*خارج\s*از|مهلت.*(تموم|گذشته).*(پس|برگشت|مرجوع|استرداد)|خارج\s*از\s*مهلت\s*(پس|مرجوع|عودت|استرداد))/.test(t)) {
    return { requiresOwner: true, decisionType: "OUT_OF_POLICY_REFUND", labelFa: "درخواست بازگشت یا استرداد خارج از ضوابط معمول" };
  }
  if (/(اعتبار\s*مالی|بستانکاری\s*مالی|شارژ\s*(رایگان|جبرانی)\s*کیف)/.test(t)) {
    return { requiresOwner: true, decisionType: "FINANCIAL_CREDIT", labelFa: "درخواست اعتبار مالی یا جبرانی" };
  }
  if (/(تخفیف\s*(ویژه|استثنایی|اضافه|جبرانی)|قیمت\s*استثنایی)/.test(t)) {
    return { requiresOwner: true, decisionType: "EXCEPTIONAL_DISCOUNT", labelFa: "درخواست تخفیف استثنایی" };
  }
  if (/(استثنا\s*(قائل|بگذار|تایید)|خارج\s*از\s*(قوانین|شرایط|ضوابط)\s*(فروشگاه|سایت)?)/.test(t)) {
    return { requiresOwner: true, decisionType: "POLICY_EXCEPTION", labelFa: "درخواست استثنا در قوانین فروشگاه" };
  }
  return { requiresOwner: false, decisionType: null, labelFa: "" };
}

export function detectClosureIntent(text: string): boolean {
  const t = normalizeDigits(text).trim().toLowerCase();
  if (t.length > 140) return false;
  return /^(خیلی\s*)?(ممنون|مرسی|سپاس|متشکر|تشکر|اوکی|حل\s*شد|عالی\s*بود).*(حل\s*شد|برطرف\s*شد|خداحافظ|روز\s*خوش|تمام|دیگه\s*سوالی\s*ندارم)?$/.test(t) ||
    /(مشکلم\s*(کامل\s*)?(حل|برطرف)\s*شد|دیگه\s*سوالی\s*ندارم|خداحافظ|فعلاً\s*خداحافظ)/.test(t);
}

export function computeTokenSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      normalizeDigits(s)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 2)
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function buildEscalationContextPacket(input: {
  sessionId?: string;
  chatHistory: any[];
  latestMessage: string;
  customerPhone?: string;
  customerName?: string;
  isVerifiedOwner: boolean;
  foundOrder?: any;
  dissatisfaction: { level: string; indicators: string[] };
  category: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  flowState: SupportFlowState;
  attachmentIds: string[];
}) {
  const recentMessages = [
    ...(Array.isArray(input.chatHistory) ? input.chatHistory.slice(-10) : []).map((m: any) => ({
      sender: m.sender || "user",
      text: String(m.text || "").slice(0, 600),
      createdAt: m.createdAt || null,
    })),
    {
      sender: "user",
      text: input.latestMessage.slice(0, 600),
      createdAt: new Date().toISOString(),
    },
  ];

  const userMessages = recentMessages.filter((m) => m.sender === "user").map((m) => m.text);
  const botMessages = recentMessages.filter((m) => m.sender === "bot").map((m) => m.text);

  return {
    generatedAt: new Date().toISOString(),
    sessionId: input.sessionId || null,
    detectedCategory: input.category,
    priority: input.priority,
    conciseSummary: userMessages.slice(-2).join(" | ").slice(0, 400) || input.latestMessage.slice(0, 250),
    dissatisfaction: input.dissatisfaction,
    customerIdentity: {
      name: input.customerName || "ثبت‌نشده",
      phoneVerified: input.isVerifiedOwner,
      phoneProvided: Boolean(input.customerPhone),
    },
    authorizedOrder:
      input.foundOrder && input.isVerifiedOwner
        ? {
            orderNumber: input.foundOrder.orderNumber,
            status: input.foundOrder.status,
            paymentStatus: input.foundOrder.paymentStatus || "UNKNOWN",
            trackingCode: input.foundOrder.trackingCode || null,
            totalAmount: input.foundOrder.totalAmount,
            items: (input.foundOrder.items || []).map((it: any) => ({
              title: it.title,
              quantity: it.quantity || 1,
            })),
          }
        : null,
    previouslySuppliedInfo: userMessages.slice(0, -1).map((t) => t.slice(0, 180)),
    attemptedAssistantSteps: botMessages.slice(-3).map((t) => t.slice(0, 200)),
    unresolvedTasks: [
      input.latestMessage.slice(0, 240),
    ],
    attachmentIds: input.attachmentIds,
    recentHistory: recentMessages,
  };
}

function classifyCatalogScenario(
  normalizedText: string,
  focusedProduct: any,
  publishedProducts: any[]
): {
  scenario: "A_EMPTY_CATALOG" | "B_UNVERIFIED_PRICE" | "C_UNLISTED_ITEM" | "NORMAL";
  matchedProducts: any[];
  alternativeProducts: any[];
} {
  if (publishedProducts.length === 0) {
    return { scenario: "A_EMPTY_CATALOG", matchedProducts: [], alternativeProducts: [] };
  }

  if (focusedProduct && (!Number.isFinite(Number(focusedProduct.retailPrice)) || Number(focusedProduct.retailPrice) <= 0)) {
    return {
      scenario: "B_UNVERIFIED_PRICE",
      matchedProducts: [focusedProduct],
      alternativeProducts: [],
    };
  }

  const lower = normalizeDigits(normalizedText).toLowerCase();
  const isProductSearchIntent =
    /(دارید|موجود\s*(هست|دارید)|قیمت|خرید|پیشنهاد\s*کالا|دنبال\s*(یه|یک)?|تامین|سفارش\s*کالای)/.test(lower) &&
    !/(سفارش(م|ی)|کد\s*رهگیری|ORD-|SHP-)/.test(normalizedText);

  if (!focusedProduct && isProductSearchIntent) {
    const queryWords = lower
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(
        (w) =>
          w.length >= 3 &&
          !["دارید", "موجود", "قیمت", "خرید", "میخوام", "لطفا", "چنده", "فروشگاه", "گوردیه", "کالا", "محصول", "دنبال"].includes(w)
      );

    const scored = publishedProducts
      .map((p) => {
        const hay = `${p.title || ""} ${p.titleEn || ""} ${p.category || ""} ${(p.keyFeatures || []).join(" ")}`.toLowerCase();
        const hits = queryWords.filter((w) => hay.includes(w)).length;
        return { p, hits };
      })
      .sort((a, b) => b.hits - a.hits);

    const exactish = scored.filter((x) => x.hits >= 2).map((x) => x.p);
    if (exactish.length === 0 && queryWords.length > 0) {
      const related = scored
        .filter((x) => x.hits >= 1 || Number(x.p?.supplierOffers?.[0]?.stock || 0) > 0)
        .slice(0, 3)
        .map((x) => x.p);
      return {
        scenario: "C_UNLISTED_ITEM",
        matchedProducts: [],
        alternativeProducts: related,
      };
    }
  }

  const pricedFocused = focusedProduct ? [focusedProduct] : [];
  return {
    scenario: "NORMAL",
    matchedProducts: pricedFocused,
    alternativeProducts: [],
  };
}

function resolveFocusedProductFromRequest(
  focusedProductId: unknown,
  normalizedText: string,
  publishedProducts: any[]
): any | null {
  if (typeof focusedProductId === "string" && focusedProductId.trim()) {
    const cleanId = focusedProductId.trim();
    const direct = publishedProducts.find(
      (p) => p.id === cleanId || p.sku === cleanId || p.slug === cleanId
    );
    if (direct) return direct;
  }

  const lower = normalizedText.toLowerCase();
  for (const p of publishedProducts) {
    if (p.sku && lower.includes(String(p.sku).toLowerCase())) return p;
    if (p.titleEn && p.titleEn.length > 4 && lower.includes(String(p.titleEn).toLowerCase())) return p;
  }

  let bestProduct: any = null;
  let bestScore = 0;
  for (const p of publishedProducts) {
    const tokens = String(p.title || "")
      .toLowerCase()
      .split(/[\s،,.-]+/)
      .filter((t) => t.length >= 3 && !["مدل", "طرح", "فروشگاه", "گُردیه", "خرید"].includes(t));
    let score = 0;
    for (const tok of tokens) {
      if (lower.includes(tok)) score += 1;
    }
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestProduct = p;
    }
  }
  return bestProduct;
}

function getProductAiSourceLabel(product: any): string {
  const src = product?.aiSource;
  if (src?.sourceTitle && String(src.sourceTitle).trim()) {
    return String(src.sourceTitle).trim();
  }
  switch (src?.sourceMode) {
    case "CUSTOM_TEXT":
      return "منبع متنی و دیتاشیت اختصاصی محصول";
    case "PRODUCT_CARD_AND_URL":
      return "کارت مستند محصول + لینک مرجع اختصاصی";
    case "WEB_REVIEWS_AND_CARD":
      return "کارت محصول + تحلیل نقدهای معتبر وب";
    default:
      return "کارت مستند و جدول مشخصات رسمی محصول";
  }
}

function sanitizeProductForPublic(product: any) {
  const activeOffer =
    product.supplierOffers?.find((o: any) => o.id === product.selectedOfferId) ||
    product.supplierOffers?.[0];
  const stockCount = Number(activeOffer?.stock ?? 0);
  return {
    id: product.id,
    sku: product.sku,
    slug: product.slug || product.id,
    title: product.title,
    titleEn: product.titleEn,
    brandFa: product.brandFa,
    category: product.category,
    image: product.image,
    retailPrice: product.retailPrice,
    originalPrice: product.originalPrice || product.retailPrice,
    inStock: stockCount > 0,
    stockCount,
    warranty: product.warranty,
    rating: product.rating,
  };
}

function sanitizeOrderForPublic(order: any, isOwnerVerified: boolean) {
  if (!order) return undefined;
  const maskText = (val: string) => {
    const s = String(val || "").trim();
    if (!s) return "***";
    if (s.length <= 2) return s[0] + "*";
    return s.slice(0, 2) + "***" + (s.length > 5 ? s.slice(-1) : "");
  };
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    trackingCode: isOwnerVerified ? order.trackingCode : order.trackingCode ? "ثبت‌شده (پس از احراز هویت قابل مشاهده است)" : undefined,
    totalAmount: order.totalAmount,
    customerName: isOwnerVerified ? order.customerName : maskText(order.customerName),
    items: (order.items || []).map((it: any) => ({
      title: it.title,
      quantity: it.quantity || 1,
      price: it.price,
    })),
    createdAt: order.createdAt,
    ownershipVerified: isOwnerVerified,
  };
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function sanitizeUnauthorizedPromises(text: string): { sanitized: string; flagged: boolean } {
  let flagged = false;
  let out = String(text || "");
  const unauthorizedPatterns = [
    /(خسارت|غرامت)\s*(شما)?\s*(پرداخت|تایید|واریز)\s*(شد|می[‌\s]*شود)/gi,
    /تخفیف\s*(ویژه|استثنایی)\s*\d*\s*(درصد|تومان)?\s*(تایید|اعمال)\s*(شد|می[‌\s]*شود)/gi,
    /ظرف\s*\d+\s*ساعت\s*(حتما[ً]?|قطعا[ً]?)\s*(تایید|حل|مرجوع)\s*می[‌\s]*شود/gi,
  ];
  for (const re of unauthorizedPatterns) {
    if (re.test(out)) {
      flagged = true;
      out = out.replace(re, "این درخواست پس از بررسی و تایید مالک گوردیه تعیین تکلیف می‌شود");
    }
  }
  return { sanitized: out, flagged };
}

export async function processSupportChatMessage(
  req: express.Request,
  body: any
): Promise<{ httpStatus: number; payload: any }> {
  const {
    message = "",
    phone: rawPhone = "",
    visitorId: rawVisitorId = "",
    sessionId: rawSessionId = "",
    preferredName = "",
    chatHistory = [],
    activeIntent = null,
    activeOrderId = "",
    focusedProductId = "",
    attachmentIds = [],
    action = "",
  } = body || {};

  const normalizedText = String(message || "").trim();
  const validAttachmentInputIds = Array.isArray(attachmentIds)
    ? attachmentIds.filter((id): id is string => typeof id === "string" && /^att_[a-zA-Z0-9_-]{8,64}$/.test(id.trim())).slice(0, 4)
    : [];

  if (!normalizedText && validAttachmentInputIds.length === 0 && !action) {
    return { httpStatus: 400, payload: { error: "متن پیام نمی‌تواند خالی باشد." } };
  }

  const rawVisitorStr = String(rawVisitorId || req.headers["x-chat-user-id"] || "").trim();
  const validVisitorId = /^usr_[a-zA-Z0-9_-]{12,64}$/.test(rawVisitorStr) ? rawVisitorStr : "";
  const phoneDigits = normalizeDigits(String(rawPhone || "")).replace(/[\s()-]/g, "");
  let normalizedPhone = "";
  if (/^\+989\d{9}$/.test(phoneDigits)) normalizedPhone = "0" + phoneDigits.slice(3);
  else if (/^989\d{9}$/.test(phoneDigits)) normalizedPhone = "0" + phoneDigits.slice(2);
  else if (/^9\d{9}$/.test(phoneDigits)) normalizedPhone = "0" + phoneDigits;
  else if (/^09\d{9}$/.test(phoneDigits)) normalizedPhone = phoneDigits;

  const chatUserId =
    validVisitorId ||
    (normalizedPhone
      ? `usr_${CryptoVault.blindIndex(normalizedPhone).slice(0, 24)}`
      : `usr_${CryptoVault.blindIndex(`${req.ip || "anon"}_${Date.now()}_${Math.random()}`).slice(0, 24)}`);

  const ownerKey = normalizedPhone || validVisitorId || chatUserId;
  const scopedSessionId = typeof rawSessionId === "string" ? rawSessionId.trim().slice(0, 100) : "";
  const isAdmin = isAdminRequest(req);
  const customerAuth = normalizedPhone
    ? isAdmin || checkPhoneAccess(req, normalizedPhone).allowed
    : false;
  const isStrictVerifiedPhone = normalizedPhone
    ? isAdmin || isVerifiedCustomerAuthorized(req, normalizedPhone)
    : false;

  if (normalizedText && containsProfanityOrAbuse(normalizedText)) {
    return {
      httpStatus: 200,
      payload: {
        success: true,
        moderated: true,
        chatUserId,
        sessionId: scopedSessionId || null,
        reply: "لطفاً در گفتگو از الفاظ محترمانه استفاده کنید تا بتوانم به شما کمک کنم.",
        source: "moderation-guard",
        dbOrderFact: false,
        dbProductFact: false,
        recommendedProducts: [],
        operatorRequested: false,
      },
    };
  }

  // Load existing session state + previous flow tracking
  const existingSession = scopedSessionId ? CommerceDB.getSupportSessionById(scopedSessionId) : null;
  const prevFlowState: SupportFlowState = existingSession?.flowState || { flow: null, step: 0, data: {} };
  const turnCount = Number(prevFlowState.turnCount || (Array.isArray(chatHistory) ? Math.floor(chatHistory.length / 2) : 0)) + 1;

  // Load admin config, KB, capabilities, live availability
  const supportConfig = CommerceDB.getSupportAiConfig();
  const capabilities = getSupportAiCapabilityStatus();
  const liveAvailability = CommerceDB.getLiveSupportAvailability();
  const kbEntries = CommerceDB.getSupportKnowledgeBase().filter((k) => k.isActive !== false);

  // Resolve verified customer identity & strictly isolated customer memory
  const savedAccount =
    normalizedPhone && customerAuth
      ? CommerceDB.getCustomerAccountByPhone(normalizedPhone)
      : null;
  const rawCandidateName = String(preferredName || savedAccount?.preferredName || savedAccount?.fullName || "").trim();
  const safeNameCheck = rawCandidateName ? validateSafePreferredName(rawCandidateName) : null;
  const customerPreferredName = safeNameCheck?.ok ? safeNameCheck.cleaned : "";

  let customerMemorySummary: any = null;
  if (normalizedPhone && customerAuth) {
    const allOrders = await commerceRepo.orders.getOrders();
    const customerOrders = allOrders.filter(
      (o: any) => o.phone && o.phone.trim() === normalizedPhone
    );
    const priorSessions = CommerceDB.getSupportSessionsByOwner(normalizedPhone)
      .filter((s: any) => s.id !== scopedSessionId)
      .slice(0, 3)
      .map((s: any) => ({
        title: s.title,
        status: s.status,
        updatedAt: s.updatedAt,
        lastUserTopic: (s.messages || []).find((m: any) => m.sender === "user")?.text?.slice(0, 120) || "",
      }));

    customerMemorySummary = {
      verifiedFacts: {
        knownName: customerPreferredName || null,
        totalOrdersCount: customerOrders.length,
        previouslyPurchasedProducts: customerOrders
          .flatMap((o: any) => (o.items || []).map((i: any) => i.title))
          .slice(0, 8),
        priorSupportConversationsCount: priorSessions.length,
        recentSupportTopics: priorSessions,
      },
      unverifiedInferencesNote: "اطلاعات خارج از جدول سفارش و حساب، صرفاً استنباط گفتگویی محسوب می‌شوند و قطعی نیستند.",
    };
  }

  // Order lookup with strict ownership checks
  let foundOrder: any = null;
  let unauthorizedOrderAttempt = false;
  const orderMatch =
    normalizedText.match(/ORD-?\d+/i) ||
    normalizedText.match(/SHP-?\d+/i) ||
    normalizedText.match(/09\d{9}/);
  const queryKey = orderMatch ? orderMatch[0].toUpperCase() : activeOrderId || normalizedPhone || "";

  if (queryKey) {
    const lookedUp = await commerceRepo.orders.lookupOrder(queryKey);
    if (lookedUp) {
      const orderPhone = String(lookedUp.phone || "").trim();
      const ownsOrder =
        isAdmin ||
        (orderPhone && (checkPhoneAccess(req, orderPhone).allowed || (normalizedPhone && normalizedPhone === orderPhone && customerAuth)));
      if (ownsOrder) {
        foundOrder = lookedUp;
      } else {
        unauthorizedOrderAttempt = true;
      }
    }
  }
  const safeOrderForChat = foundOrder ? sanitizeOrderForPublic(foundOrder, true) : undefined;

  // Classify dissatisfaction, direct human request, escalation decline, closure, financial exception
  const dissatisfactionEnabled = (supportConfig as any).dissatisfactionDetectionEnabled !== false;
  const dissatisfaction = dissatisfactionEnabled
    ? classifyDissatisfaction(normalizedText, chatHistory)
    : { level: "NONE" as const, indicators: [] };
  const directHuman =
    action === "REQUEST_HUMAN" || detectDirectHumanRequest(normalizedText, activeIntent);
  const declinedEscalation =
    action === "DECLINE_ESCALATION" || detectEscalationDecline(normalizedText, prevFlowState);
  const financialException = detectFinancialOrPolicyException(normalizedText);
  const wantsClosure = !directHuman && !financialException.requiresOwner && detectClosureIntent(normalizedText);

  // Authorized image attachment loading
  const authorizedImages: Array<{ id: string; mimeType: string; buffer: Buffer; originalName: string }> = [];
  for (const attId of validAttachmentInputIds) {
    const loaded = await readAuthorizedAttachmentBuffer(attId, ownerKey, isAdmin);
    if (loaded) {
      authorizedImages.push({
        id: loaded.attachment.id,
        mimeType: loaded.attachment.mimeType,
        buffer: loaded.buffer,
        originalName: loaded.attachment.originalName,
      });
    }
  }

  // Catalog & Scenarios A / B / C
  const allProducts = await commerceRepo.products.getProducts();
  const publishedProducts = allProducts.filter((p) => p.status !== "KILL_LIST");
  const focusedProduct = resolveFocusedProductFromRequest(
    focusedProductId,
    normalizedText,
    publishedProducts
  );
  const catalogScenario = classifyCatalogScenario(normalizedText, focusedProduct, publishedProducts);

  const nextFlowState: SupportFlowState = {
    ...prevFlowState,
    turnCount,
    dissatisfactionLevel: dissatisfaction.level,
    escalationDeclinedAtTurn: declinedEscalation
      ? turnCount
      : prevFlowState.escalationDeclinedAtTurn,
    escalationOffered: declinedEscalation ? false : prevFlowState.escalationOffered,
  };

  // Build context packet helper
  const buildContext = (category: string, priority: "LOW" | "NORMAL" | "HIGH" | "URGENT") =>
    buildEscalationContextPacket({
      sessionId: scopedSessionId || undefined,
      chatHistory,
      latestMessage: normalizedText,
      customerPhone: normalizedPhone || undefined,
      customerName: customerPreferredName || undefined,
      isVerifiedOwner: isStrictVerifiedPhone || isAdmin,
      foundOrder,
      dissatisfaction,
      category,
      priority,
      flowState: nextFlowState,
      attachmentIds: authorizedImages.map((img) => img.id),
    });

  // --- RULE 1: Direct human request bypasses extra troubleshooting ---
  if (directHuman) {
    const contextPacket = buildContext(
      dissatisfaction.level === "SERIOUS" ? "complaint" : "human_handoff",
      dissatisfaction.level === "SERIOUS" ? "HIGH" : "NORMAL"
    );
    if (liveAvailability.liveAvailable) {
      return {
        httpStatus: 200,
        payload: {
          success: true,
          chatUserId,
          sessionId: scopedSessionId || null,
          reply: "درخواست شما بدون اتلاف وقت به بخش «ارتباط با گوردیه» منتقل شد. کارشناس پشتیبانی تاریخچه کامل همین گفتگو را دریافت کرده است و در همین صفحه پاسخ می‌دهد.",
          source: "human-handoff-live",
          aiCapabilities: capabilities,
          liveAvailability,
          operatorRequested: true,
          handoffMode: "LIVE_ROUTED",
          contextPacket,
          flowState: { ...nextFlowState, flow: "HUMAN_LIVE", escalated: true },
          recommendedProducts: [],
          dbOrderFact: Boolean(foundOrder),
          dbProductFact: false,
          order: safeOrderForChat,
        },
      };
    } else {
      const createdTicket = CommerceDB.createSupportTicket({
        source: "OFFLINE_HANDOFF",
        sessionId: scopedSessionId || undefined,
        ownerKey,
        customerPhone: normalizedPhone || undefined,
        customerName: customerPreferredName || undefined,
        subject: normalizedText.slice(0, 90) || "درخواست ارتباط با گوردیه",
        category: dissatisfaction.level === "SERIOUS" ? "complaint" : "human_handoff",
        priority: dissatisfaction.level === "SERIOUS" ? "HIGH" : "NORMAL",
        status: "NEW",
        initialMessage: normalizedText || "درخواست پیگیری توسط گوردیه",
        senderActor: customerPreferredName || "مشتری",
        attachmentIds: authorizedImages.map((i) => i.id),
        contextPacket,
      });

      return {
        httpStatus: 200,
        payload: {
          success: true,
          chatUserId,
          sessionId: scopedSessionId || null,
          reply: `در حال حاضر امکان اتصال زنده فراهم نیست. درخواست شما همراه با سابقه همین گفتگو در تیکت شماره ${createdTicket.ticketNumber} ثبت شد تا از طریق گوردیه پیگیری و در همین بخش اطلاع‌رسانی شود.`,
          source: "human-handoff-ticket",
          aiCapabilities: capabilities,
          liveAvailability,
          operatorRequested: true,
          handoffMode: "OFFLINE_TICKET",
          ticket: {
            id: createdTicket.id,
            ticketNumber: createdTicket.ticketNumber,
            status: createdTicket.status,
          },
          contextPacket,
          flowState: { ...nextFlowState, flow: "TICKET_HANDOFF", escalated: true, ticketNumber: createdTicket.ticketNumber },
          recommendedProducts: [],
          dbOrderFact: Boolean(foundOrder),
          dbProductFact: false,
          order: safeOrderForChat,
        },
      };
    }
  }

  // --- RULE 2: Owner-only Financial/Policy Exceptions ---
  if (financialException.requiresOwner && financialException.decisionType) {
    const contextPacket = buildContext("owner_decision", "HIGH");
    const ticket = CommerceDB.createSupportTicket({
      source: "OWNER_ESCALATION",
      sessionId: scopedSessionId || undefined,
      ownerKey,
      customerPhone: normalizedPhone || undefined,
      customerName: customerPreferredName || undefined,
      subject: financialException.labelFa,
      category: financialException.decisionType.toLowerCase(),
      priority: "HIGH",
      status: "AWAITING_OWNER_DECISION",
      initialMessage: normalizedText,
      senderActor: customerPreferredName || "مشتری",
      attachmentIds: authorizedImages.map((i) => i.id),
      contextPacket,
    });

    const decision = CommerceDB.createOwnerDecision({
      ticketId: ticket.id,
      sessionId: scopedSessionId || undefined,
      ownerKey,
      decisionType: financialException.decisionType,
      summary: `${financialException.labelFa}: ${normalizedText.slice(0, 220)}`,
      evidence: contextPacket,
    });

    return {
      httpStatus: 200,
      payload: {
        success: true,
        chatUserId,
        sessionId: scopedSessionId || null,
        reply: `این مورد (${financialException.labelFa}) جزو تصمیم‌های تجاری و مالی اختصاصی است و دستیار هوشمند مجاز به تایید یا قول مساعد درباره آن نیست. درخواست شما با کد پیگیری ${ticket.ticketNumber} در وضعیت «در انتظار تایید مالک گوردیه» ثبت شد و پس از ثبت نظر قطعی مالک به شما اطلاع داده می‌شود.`,
        source: "owner-authority-guard",
        aiCapabilities: capabilities,
        liveAvailability,
        ownerDecisionRequired: true,
        ownerDecision: {
          id: decision.id,
          decisionType: decision.decisionType,
          status: decision.status,
        },
        ticket: {
          id: ticket.id,
          ticketNumber: ticket.ticketNumber,
          status: ticket.status,
        },
        flowState: { ...nextFlowState, flow: "AWAITING_OWNER_DECISION", ticketNumber: ticket.ticketNumber },
        recommendedProducts: [],
        dbOrderFact: Boolean(foundOrder),
        dbProductFact: false,
        order: safeOrderForChat,
      },
    };
  }

  // --- RULE 3: Customer declined escalation ---
  if (declinedEscalation && action === "DECLINE_ESCALATION") {
    return {
      httpStatus: 200,
      payload: {
        success: true,
        chatUserId,
        sessionId: scopedSessionId || null,
        reply: "بسیار خب، حتماً همین‌جا با هم ادامه می‌دهیم. دقیق‌تر بفرمایید الان روی چه مرحله یا سؤالی تمرکز کنیم؟",
        source: "escalation-declined-continue",
        aiCapabilities: capabilities,
        liveAvailability,
        escalationOffer: null,
        flowState: nextFlowState,
        recommendedProducts: [],
        dbOrderFact: false,
        dbProductFact: false,
      },
    };
  }

  // --- RULE 4: Conversation Closure ---
  if (wantsClosure) {
    return {
      httpStatus: 200,
      payload: {
        success: true,
        chatUserId,
        sessionId: scopedSessionId || null,
        reply: "خوشحالم که موضوع برطرف شد. هر زمان نیاز به راهنمایی دیگری داشتید، گوردیه در دسترس شماست. روز خوشی داشته باشید.",
        source: "conversation-closure",
        aiCapabilities: capabilities,
        liveAvailability,
        conversationClosed: true,
        suggestedStatus: "RESOLVED",
        flowState: { ...nextFlowState, flow: "CLOSED" },
        recommendedProducts: [],
        dbOrderFact: false,
        dbProductFact: false,
      },
    };
  }

  // --- RULE 5: Unauthorized order access notice ---
  if (unauthorizedOrderAttempt) {
    return {
      httpStatus: 200,
      payload: {
        success: true,
        chatUserId,
        sessionId: scopedSessionId || null,
        reply: "برای حفظ محرمانگی اطلاعات مشتریان، جزئیات سفارش فقط پس از تایید شماره موبایل ثبت‌کننده سفارش قابل نمایش است. لطفاً ابتدا از بخش حساب کاربری وارد شوید یا با شماره تماس ثبت‌شده در سفارش پیام بدهید؛ همچنین می‌توانید از گزینه «ارتباط با گوردیه» برای بررسی دستی کمک بگیرید.",
        source: "order-ownership-guard",
        aiCapabilities: capabilities,
        liveAvailability,
        orderAccessBlocked: true,
        flowState: nextFlowState,
        recommendedProducts: [],
        dbOrderFact: false,
        dbProductFact: false,
      },
    };
  }

  // Check if previous turn failed or repeated
  const botHistory = Array.isArray(chatHistory)
    ? chatHistory.filter((m: any) => m?.sender === "bot").map((m: any) => String(m.text || ""))
    : [];
  const lastBotMsg = botHistory[botHistory.length - 1] || "";

  let failedAttemptsCount = Number(prevFlowState.failedAttemptsCount || 0);
  if (dissatisfaction.level === "MILD" || dissatisfaction.level === "SERIOUS") {
    failedAttemptsCount += 1;
  }

  const coolingDownDecline =
    typeof nextFlowState.escalationDeclinedAtTurn === "number" &&
    turnCount - nextFlowState.escalationDeclinedAtTurn <= 4;

  // --- RULE 6: Deterministic Catalog Scenario A / B guarantees (never fabricate) ---
  let visionAnalyzed = false;
  let visionUnavailableReason: string | null = null;
  if (authorizedImages.length > 0 && !capabilities.visionSupported) {
    visionUnavailableReason = capabilities.visionUnavailableReason || "تحلیل خودکار تصویر در حال حاضر متصل نیست.";
  }

  // Try Real Multimodal Gemini if enabled & key present
  const client = capabilities.aiEnabled && capabilities.provider === "gemini" ? getGenAIClient() : null;
  let aiReplyText = "";
  let recommendedProducts: any[] = [];
  let sourcingSuggested = false;
  let requestedProductSummary = "";
  let suggestedSessionTitle = "";
  let usedModelName = "deterministic-guardrail";

  if (client) {
    try {
      const sanitizedHistory = Array.isArray(chatHistory)
        ? chatHistory
            .slice(-12)
            .filter((m: any) => m && typeof m.text === "string" && m.text.trim())
            .map((m: any) => ({
              role: m.sender === "user" ? "user" : "model",
              parts: [{ text: m.text.trim().slice(0, 1200) }],
            }))
        : [];

      const catalogContext = publishedProducts.slice(0, 40).map((p) => {
        const offer = p.supplierOffers?.find((o: any) => o.id === p.selectedOfferId) || p.supplierOffers?.[0];
        const stock = Number(offer?.stock ?? 0);
        return {
          id: p.id,
          sku: p.sku,
          title: p.title,
          category: p.category,
          priceToman: Number(p.retailPrice || 0) > 0 ? p.retailPrice : null,
          priceStatus: Number(p.retailPrice || 0) > 0 ? "CONFIRMED" : "UNVERIFIED",
          inStock: stock > 0,
          stockCount: stock,
          keyFeatures: (p.keyFeatures || []).slice(0, 5),
          suitableFor: p.suitableFor || "",
          notSuitableFor: p.notSuitableFor || "",
          warranty: p.warranty || "",
        };
      });

      const orderFactBlock = foundOrder
        ? `سفارش تاییدشده مشتری در دیتابیس: شماره ${foundOrder.orderNumber}، وضعیت: ${foundOrder.status}، پرداخت: ${foundOrder.paymentStatus || "نامشخص"}، کد رهگیری: ${foundOrder.trackingCode || "در حال آماده‌سازی دستی"}، مبلغ: ${Number(foundOrder.totalAmount || 0).toLocaleString("fa-IR")} تومان، اقلام: ${(foundOrder.items || []).map((i: any) => `${i.title} (${i.quantity || 1})`).join("، ")}.`
        : "هیچ سفارشی برای این کاربر بارگذاری نشده است (وضعیت سفارش یا ارسال را حدس نزن).";

      const scenarioRules =
        catalogScenario.scenario === "A_EMPTY_CATALOG"
          ? "هشدار قطعی (سناریو A): کاتالوگ محصولات هم‌اکنون خالی است. به هیچ وجه محصول، قیمت یا موجودی خیالی نساز و صادقانه بگو هنوز محصولی ثبت نشده است."
          : catalogScenario.scenario === "B_UNVERIFIED_PRICE"
          ? `هشدار قطعی (سناریو B): قیمت تاییدشده برای محصول «${focusedProduct?.title}» ثبت نشده است (UNVERIFIED). به هیچ وجه قیمت حدسی نگو.`
          : catalogScenario.scenario === "C_UNLISTED_ITEM"
          ? "هشدار قطعی (سناریو C): محصول درخواستی مشتری در کاتالوگ موجود نیست. در صورت وجود کالای مشابه در کاتالوگ واقعی می‌توانی آن را با ذکر تفاوت‌ها (بدون ادعای مشابهت یکسان) معرفی کنی و ثبت درخواست تامین با رضایت مشتری پیشنهاد دهی."
          : "";

      const imageNotice =
        authorizedImages.length > 0
          ? `مشتری ${authorizedImages.length} تصویر پیوست کرده است. فقط جزئیاتی را توصیف کن که واقعاً در تصویر دیده می‌شوند. اگر تصویر تار یا نامشخص است یک سؤال دقیق و متمرکز بپرس و هرگز جزئیات خیالی نساز.`
          : "";

      const sysInstruction = `شما دستیار هوشمند و صادق پشتیبانی فروشگاه اینترنتی گُردیه هستید.

اصول قطعی:
- فارسی روان، محترمانه، کوتاه و کاربردی (حداکثر ۳ گام عملی در راهنمایی فنی). بدون نشانه‌های مارک‌داون (** یا #).
- هرگز خودت را انسان یا مالک فروشگاه معرفی نکن.
- برای تماس با انسان همیشه از عبارت «ارتباط با گوردیه» استفاده کن.
- هرگز درباره خسارت، استرداد خارج از مهلت، اعتبار مالی یا تخفیف استثنایی قولی نده؛ بگو نیازمند تایید مالک گوردیه است.
- اگر مشتری نارضایتی دارد بدون حالت دفاعی یا سرزنش همدلی کن و اصل مشکل را شناسایی کن.
- پاسخ قبلی خودت را تکرار نکن؛ اگر راهکار قبلی اثر نداشت روش را تغییر بده.
- نام خطاب: ${customerPreferredName || "مشخص نیست"}
${declinedEscalation || coolingDownDecline ? "- مشتری ارتباط انسانی را رد کرده؛ فعلاً دوباره پیشنهاد ارتباط انسانی نده." : ""}
${scenarioRules}
${imageNotice}

حافظه و سوابق تاییدشده:
${customerMemorySummary ? JSON.stringify(customerMemorySummary) : "سابقه احرازشده ندارد."}

دانش پایه تاییدشده گُردیه:
${JSON.stringify(kbEntries.slice(0, 12).map((k) => ({ title: k.title, answer: k.content })))}

وضعیت سفارش:
${orderFactBlock}

کاتالوگ واقعی محصولات:
${JSON.stringify(catalogContext)}`;

      const userParts: any[] = [{ text: normalizedText || "لطفاً این تصویر را بررسی کن." }];
      for (const img of authorizedImages) {
        userParts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.buffer.toString("base64"),
          },
        });
      }

      const modelsToTry = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
      let aiResp: any = null;
      for (const m of modelsToTry) {
        try {
          usedModelName = m;
          aiResp = await client.models.generateContent({
            model: m,
            contents: [...sanitizedHistory, { role: "user", parts: userParts }],
            config: {
              systemInstruction: sysInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  reply: { type: Type.STRING },
                  recommendedProductIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  sourcingSuggested: { type: Type.BOOLEAN },
                  requestedProductSummary: { type: Type.STRING },
                  suggestedSessionTitle: { type: Type.STRING },
                },
                required: ["reply", "recommendedProductIds"],
              },
            },
          });
          if (authorizedImages.length > 0) {
            visionAnalyzed = true;
          }
          break;
        } catch (err: any) {
          const st = Number(err?.status) || 0;
          if (st === 503 || st === 429) continue;
          throw err;
        }
      }

      if (aiResp?.text) {
        const parsed = JSON.parse(aiResp.text);
        aiReplyText = stripMarkdownSymbols(parsed.reply || "");
        sourcingSuggested = Boolean(parsed.sourcingSuggested);
        requestedProductSummary = String(parsed.requestedProductSummary || "").slice(0, 140);
        suggestedSessionTitle = stripMarkdownSymbols(parsed.suggestedSessionTitle || "").slice(0, 48);
        if (Array.isArray(parsed.recommendedProductIds) && catalogScenario.scenario !== "A_EMPTY_CATALOG") {
          recommendedProducts = parsed.recommendedProductIds
            .slice(0, 3)
            .map((id: string) => publishedProducts.find((p) => p.id === id))
            .filter(Boolean)
            .map(sanitizeProductForPublic);
        }
      }
    } catch (err: any) {
      console.warn("Support Chat AI fallback active:", err?.message || err);
      if (authorizedImages.length > 0 && !visionAnalyzed) {
        visionUnavailableReason = "تحلیل خودکار تصویر به دلیل اختلال موقت سرویس هوش مصنوعی انجام نشد.";
      }
      usedModelName = "manual-fallback";
    }
  }

  // Deterministic Verified Fallback when LLM is disabled/unavailable or empty
  if (!aiReplyText) {
    if (!supportConfig.aiEnabled) {
      aiReplyText =
        "در حال حاضر دستیار هوشمند به دستور مدیریت موقتاً غیرفعال است. برای دریافت پاسخ دقیق می‌توانید از دکمه «ارتباط با گوردیه» پیام یا تیکت ثبت کنید.";
    } else if (catalogScenario.scenario === "A_EMPTY_CATALOG") {
      aiReplyText =
        "در حال حاضر هیچ محصول فعالی در کاتالوگ فروشگاه گوردیه ثبت نشده است و امکان اعلام قیمت یا موجودی واقعی وجود ندارد. در صورت تمایل می‌توانید نام کالای مدنظرتان را با رضایت خودتان ثبت کنید تا بررسی و اطلاع‌رسانی شود.";
      sourcingSuggested = true;
      requestedProductSummary = normalizedText.slice(0, 120);
    } else if (catalogScenario.scenario === "B_UNVERIFIED_PRICE" && focusedProduct) {
      aiReplyText = `محصول «${focusedProduct.title}» در فهرست فروشگاه وجود دارد، اما قیمت تاییدشده برای آن در سیستم ثبت نشده است؛ بنابراین نمی‌توانم مبلغی را تخمینی اعلام کنم. می‌توانید از طریق «ارتباط با گوردیه» استعلام قیمت روز را ثبت کنید.`;
    } else if (catalogScenario.scenario === "C_UNLISTED_ITEM") {
      recommendedProducts = catalogScenario.alternativeProducts.map(sanitizeProductForPublic);
      aiReplyText =
        recommendedProducts.length > 0
          ? `مدل دقیق درخواستی شما در کاتالوگ فعلی گوردیه ثبت نشده است. به‌عنوان گزینه‌های مشابه و موجود در فروشگاه می‌توانید «${recommendedProducts.map((p) => p.title).join("»، «")}» را بررسی کنید (توجه کنید این موارد لزوماً یکسان نیستند). همچنین با اجازه شما می‌توانم درخواست تامین کالای مدنظرتان را ثبت کنم.`
          : "این محصول در کاتالوگ فعلی گوردیه موجود نیست. اگر مایل هستید، با رضایت شما درخواست تامین این کالا ثبت می‌شود تا همکاران بررسی کنند (بدون تعهد به تامین یا قیمت قطعی).";
      sourcingSuggested = true;
      requestedProductSummary = normalizedText.slice(0, 120);
    } else if (foundOrder) {
      aiReplyText = `وضعیت سفارش ${foundOrder.orderNumber}: ${foundOrder.status}. وضعیت پرداخت: ${foundOrder.paymentStatus || "ثبت‌شده"}. کد رهگیری ارسال: ${foundOrder.trackingCode || "هنوز ثبت نشده و در مرحله پیگیری دستی است"}.`;
    } else if (focusedProduct) {
      const offer =
        focusedProduct.supplierOffers?.find((o: any) => o.id === focusedProduct.selectedOfferId) ||
        focusedProduct.supplierOffers?.[0];
      const stock = Number(offer?.stock ?? 0);
      recommendedProducts = [sanitizeProductForPublic(focusedProduct)];
      aiReplyText = `درباره «${focusedProduct.title}»: قیمت تاییدشده ${Number(focusedProduct.retailPrice).toLocaleString("fa-IR")} تومان و وضعیت انبار ${stock > 0 ? `موجود (${stock} عدد)` : "ناموجود"} است. ${focusedProduct.notSuitableFor ? `محدودیت ثبت‌شده: ${focusedProduct.notSuitableFor}.` : ""}`;
    } else if (dissatisfaction.level === "SERIOUS") {
      aiReplyText =
        "متأسفم که این تجربه مطابق انتظارتان نبوده است. لطفاً دقیق‌تر بفرمایید مشکل مربوط به کیفیت محصول، ارسال یا مورد دیگری است تا بر اساس اطلاعات واقعی بررسی کنم؛ در صورت تمایل همیشه امکان «ارتباط با گوردیه» نیز در دسترس است.";
    } else {
      // Match verified Knowledge Base entry
      const kbMatch = kbEntries.find((k) => {
        const keywords = [...(k.tags || []), ...String(k.title || "").split(/\s+/)].filter((w) => w.length >= 3);
        return keywords.some((kw) => normalizedText.includes(kw));
      });
      if (kbMatch) {
        aiReplyText = kbMatch.content;
      } else if (authorizedImages.length > 0 && !visionAnalyzed) {
        aiReplyText = `${visionUnavailableReason || "تحلیل خودکار تصویر هم‌اکنون در دسترس نیست."} تصویر شما با امنیت ذخیره شد؛ لطفاً مشکل را به‌صورت کوتاه توضیح دهید یا از طریق «ارتباط با گوردیه» آن را به کارشناس بسپارید.`;
      } else {
        aiReplyText =
          "پاسخ خودکار هوش مصنوعی در حال حاضر به سرویس مدل متصل نیست؛ اما می‌توانم وضعیت سفارش احرازشده، اطلاعات کالاهای موجود یا قوانین فروشگاه را دقیق بررسی کنم، یا از دکمه «ارتباط با گوردیه» برایتان تیکت ثبت کنم.";
      }
    }
  }

  // Post-validate Scenarios A & B + Anti-Repetition + Promise Guard
  if (catalogScenario.scenario === "A_EMPTY_CATALOG") {
    recommendedProducts = [];
  }
  if (catalogScenario.scenario === "B_UNVERIFIED_PRICE" && /\d{2,}\s*(تومان|ریال)/.test(aiReplyText)) {
    aiReplyText = `محصول «${focusedProduct?.title}» در سیستم ثبت شده اما قیمت تاییدشده برای آن در دسترس نیست و مبلغی برای آن تایید نشده است.`;
  }

  const authorityCheck = sanitizeUnauthorizedPromises(aiReplyText);
  aiReplyText = authorityCheck.sanitized;

  // Repetition Guard
  if (lastBotMsg && computeTokenSimilarity(aiReplyText, lastBotMsg) >= 0.72) {
    failedAttemptsCount += 1;
    aiReplyText =
      "برای اینکه پاسخ تکراری ندهم، روش بررسی را تغییر می‌دهم: اگر راه‌حل قبلی نتیجه‌بخش نبوده، می‌توانید جزئیات دقیق‌تری بفرستید یا مستقیماً از طریق «ارتباط با گوردیه» ادامه دهید.";
  }

  // Image honesty suffix if LLM answered text-only without vision
  if (authorizedImages.length > 0 && !visionAnalyzed && !aiReplyText.includes("تصویر")) {
    aiReplyText = `${visionUnavailableReason || "تحلیل خودکار تصویر در حال حاضر متصل نیست."} تصویر شما ذخیره شده است و در پاسخ بالا تنها اطلاعات متنی بررسی شده‌اند.`;
  }

  // Determine optional Escalation Offer (Rule: NOT on turn 1 unless SERIOUS, NOT if declined recently, YES if failedAttempts >= threshold)
  const escalationOffersAllowed =
    (supportConfig as any).escalationOffersEnabled ?? supportConfig.escalationEnabled ?? true;
  const shouldOfferEscalation =
    escalationOffersAllowed &&
    !declinedEscalation &&
    !coolingDownDecline &&
    (failedAttemptsCount >= supportConfig.escalationFailureThreshold ||
      (dissatisfaction.level === "SERIOUS" && turnCount >= 2));

  if (shouldOfferEscalation) {
    nextFlowState.escalationOffered = true;
    nextFlowState.escalationOfferedAtTurn = turnCount;
  }
  nextFlowState.failedAttemptsCount = failedAttemptsCount;
  nextFlowState.lastReplySummary = aiReplyText.slice(0, 140);

  return {
    httpStatus: 200,
    payload: {
      success: true,
      chatUserId,
      sessionId: scopedSessionId || null,
      reply: aiReplyText,
      source: usedModelName,
      aiCapabilities: capabilities,
      visionAnalyzed,
      visionUnavailableReason,
      liveAvailability,
      catalogScenario: catalogScenario.scenario,
      dissatisfaction,
      sourcingSuggested: sourcingSuggested || catalogScenario.scenario === "C_UNLISTED_ITEM",
      requestedProductSummary,
      escalationOffer: shouldOfferEscalation
        ? {
            label: "ارتباط با گوردیه",
            reason:
              failedAttemptsCount >= supportConfig.escalationFailureThreshold
                ? "پس از چند تلاش هنوز موضوع حل نشده است؛ در صورت تمایل می‌توانیم پیگیری را به تیم پشتیبانی گوردیه بسپاریم."
                : "برای بررسی دقیق‌تر می‌توانید گفت‌وگو را با «ارتباط با گوردیه» ادامه دهید.",
            liveAvailable: liveAvailability.liveAvailable,
          }
        : null,
      flowState: nextFlowState,
      focusedProductId: focusedProduct?.id || null,
      dbOrderFact: Boolean(foundOrder),
      dbProductFact: recommendedProducts.length > 0 || Boolean(focusedProduct),
      order: safeOrderForChat,
      matchedProduct: recommendedProducts[0] || undefined,
      recommendedProducts,
      operatorRequested: false,
      suggestedSessionTitle,
    },
  };
}
