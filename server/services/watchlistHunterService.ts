import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { CommerceDB } from "../db";
import { SOURCED_SUPPLIERS_DATA } from "../data/procurementSuppliers";
import { validateWebhookUrlAsync } from "../utils/ssrfGuard";
import type {
  ApprovalItem,
  CanonicalProduct,
  ManualTask,
  SimilarStrategyAdvice,
  Supplier,
  WatchlistFinding,
  WatchlistRewrittenContent,
  WatchlistSupplierMatch,
  WatchlistTarget,
} from "../../src/types";

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const SCAN_TIMEOUT_MS = 12_000;
const MAX_REDIRECT_HOPS = 3;

const STOP_WORDS = new Set([
  "مدل",
  "طرح",
  "اصل",
  "اصلی",
  "اورجینال",
  "جدید",
  "فروش",
  "ویژه",
  "پرفروش",
  "ارزان",
  "قیمت",
  "خرید",
  "با",
  "در",
  "برای",
  "مناسب",
  "و",
  "به",
  "از",
  "این",
  "که",
  "رو",
  "را",
  "نوع",
  "رنگ",
  "سایز",
  "کیفیت",
  "درجه",
  "یک",
  "عالی",
  "گجت",
  "دستگاه",
  "لوازم",
  "محصول",
  "کالا",
  "the",
  "and",
  "for",
  "with",
  "pro",
  "plus",
  "new",
  "mini",
]);

export function normalizeTextForMatch(input: string): string {
  return String(input || "")
    .replace(/[\u200c\u200f\u200e]/g, " ")
    .replace(/[يی]/g, "ی")
    .replace(/[كک]/g, "ک")
    .replace(/[ۀه]/g, "ه")
    .replace(/[آأإا]/g, "ا")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractMatchTokens(input: string): string[] {
  const norm = normalizeTextForMatch(input);
  if (!norm) return [];
  const rawTokens = norm.split(" ").filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(rawTokens));
}

function extractModelCodes(input: string): string[] {
  const norm = normalizeTextForMatch(input);
  const matches = norm.match(/\b[a-z]{1,5}[- ]?\d{2,5}[a-z0-9]*\b/gi) || [];
  return Array.from(new Set(matches.map((m) => m.replace(/[\s-]+/g, ""))));
}

function computeProductSimilarity(
  sourceTitle: string,
  sourceCategory: string,
  candidateTitle: string,
  candidateCategory: string
): { score: number; matchedTerms: string[]; modelExactHit: boolean } {
  const srcTokens = extractMatchTokens(sourceTitle);
  const candTokens = extractMatchTokens(candidateTitle);
  if (srcTokens.length === 0 || candTokens.length === 0) {
    return { score: 0, matchedTerms: [], modelExactHit: false };
  }

  const candSet = new Set(candTokens);
  const overlap = srcTokens.filter((t) => candSet.has(t));

  // Partial substring hits for compound Persian words (e.g. "اسپرسوساز" vs "اسپرسو")
  const softHits: string[] = [];
  for (const st of srcTokens) {
    if (overlap.includes(st)) continue;
    if (st.length >= 4 && candTokens.some((ct) => ct.includes(st) || st.includes(ct))) {
      softHits.push(st);
    }
  }

  const srcModels = extractModelCodes(sourceTitle);
  const candModels = extractModelCodes(candidateTitle);
  const modelExactHit = srcModels.length > 0 && srcModels.some((m) => candModels.includes(m));

  const jaccard = overlap.length / Math.max(1, new Set([...srcTokens, ...candTokens]).size);
  const recallMin = (overlap.length + softHits.length * 0.55) / Math.max(1, Math.min(srcTokens.length, candTokens.length));

  const normSrcCat = normalizeTextForMatch(sourceCategory);
  const normCandCat = normalizeTextForMatch(candidateCategory);
  const categoryBonus = normSrcCat && normCandCat && (normSrcCat.includes(normCandCat) || normCandCat.includes(normSrcCat)) ? 0.08 : 0;

  let score = recallMin * 0.62 + jaccard * 0.38 + categoryBonus;
  if (modelExactHit) {
    score = Math.max(score, 0.85);
  }
  score = Math.min(1, Math.round(score * 100) / 100);

  return {
    score,
    matchedTerms: Array.from(new Set([...overlap, ...softHits])),
    modelExactHit,
  };
}

export function matchFindingAgainstSuppliers(input: {
  sourceTitle: string;
  sourceCategory?: string;
  sourcePrice?: number;
  sourceCurrency?: string;
}): {
  matchStatus: "EXACT_SUPPLIER" | "SIMILAR_SUPPLIER" | "NO_SUPPLIER";
  matchedSuppliers: WatchlistSupplierMatch[];
  supplierCount: number;
  bestSupplierCost: number;
  totalSupplierStock: number;
} {
  const suppliers = CommerceDB.getSuppliers() as Supplier[];
  const products = CommerceDB.getProducts() as CanonicalProduct[];
  const supplierById = new Map<string, Supplier>(suppliers.map((s) => [s.id, s]));

  const candidates: WatchlistSupplierMatch[] = [];
  const seenKeys = new Set<string>();
  const sourcePriceToman = getComparableSourcePriceToman(input.sourcePrice, input.sourceCurrency);

  // 1. Match against live Catalog Products & their attached SupplierOffers
  for (const prod of products) {
    if (prod.status === "KILL_LIST") continue;
    const sim = computeProductSimilarity(
      input.sourceTitle,
      input.sourceCategory || "",
      `${prod.title} ${prod.titleEn || ""}`,
      prod.category || ""
    );
    if (sim.score < 0.28) continue;

    const matchType: "EXACT" | "SIMILAR" = sim.modelExactHit || sim.score >= 0.62 ? "EXACT" : "SIMILAR";
    const offers = Array.isArray(prod.supplierOffers) && prod.supplierOffers.length > 0
      ? prod.supplierOffers.filter((o) => o.isActive !== false)
      : [];

    if (offers.length > 0) {
      for (const offer of offers) {
        const supMeta = supplierById.get(offer.supplierId);
        if (supMeta?.status === "BLACK_LISTED") continue;
        const dedupeKey = `${offer.supplierId}::${prod.id}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);
        candidates.push({
          supplierId: offer.supplierId,
          supplierName: offer.supplierName || supMeta?.name || "تأمین‌کننده کاتالوگ",
          productName: prod.title,
          productId: prod.id,
          matchType,
          similarityScore: sim.score,
          matchedTerms: sim.matchedTerms,
          purchasePrice: Math.max(0, Number(offer.costPrice || offer.offerPrice || prod.baseCost || 0)),
          estimatedStock: Math.max(0, Number(offer.stock || 0)),
          leadTimeHours: Math.max(1, Number(offer.leadTimeHours || supMeta?.avgDispatchHours || 24)),
          phone: supMeta?.phone,
          website: supMeta?.website,
          source: "CATALOG_OFFER",
        });
      }
    } else {
      const dedupeKey = `catalog::${prod.id}`;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        candidates.push({
          supplierId: "sup_catalog_internal",
          supplierName: "تأمین مستقیم کاتالوگ گُردیه",
          productName: prod.title,
          productId: prod.id,
          matchType,
          similarityScore: sim.score,
          matchedTerms: sim.matchedTerms,
          purchasePrice: Math.max(0, Number(prod.baseCost || 0)),
          estimatedStock: 10,
          leadTimeHours: 24,
          source: "CATALOG_OFFER",
        });
      }
    }
  }

  // 2. Match against SOURCED_SUPPLIERS_DATA (Procurement OS directory)
  for (const sourced of SOURCED_SUPPLIERS_DATA) {
    const sim = computeProductSimilarity(
      input.sourceTitle,
      input.sourceCategory || "",
      sourced.productName,
      sourced.productCategory
    );
    if (sim.score < 0.28) continue;

    const matchType: "EXACT" | "SIMILAR" = sim.modelExactHit || sim.score >= 0.62 ? "EXACT" : "SIMILAR";
    const linkedSupplier = suppliers.find(
      (s) =>
        (s.phone && sourced.phone && s.phone.slice(-4) === sourced.phone.slice(-4)) ||
        normalizeTextForMatch(s.name).includes(normalizeTextForMatch(sourced.supplierName.split("(")[0]))
    );
    if (linkedSupplier?.status === "BLACK_LISTED") continue;

    const supId = linkedSupplier?.id || `sourced_${sourced.row}`;
    const dedupeKey = `sourced::${supId}::${normalizeTextForMatch(sourced.productName)}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    // Avoid duplicating identical supplier if already matched from catalog offers for same item
    const alreadyInCatalog = candidates.some(
      (c) =>
        c.source === "CATALOG_OFFER" &&
        normalizeTextForMatch(c.supplierName).includes(normalizeTextForMatch(sourced.supplierName)) &&
        normalizeTextForMatch(c.productName) === normalizeTextForMatch(sourced.productName)
    );
    if (alreadyInCatalog) continue;

    const estimatedCost = sourcePriceToman > 0 ? Math.round(sourcePriceToman * 0.72) : 0;

    candidates.push({
      supplierId: supId,
      supplierName: sourced.supplierName,
      productName: sourced.productName,
      matchType,
      similarityScore: sim.score,
      matchedTerms: sim.matchedTerms,
      purchasePrice: estimatedCost,
      estimatedStock: 15,
      leadTimeHours: linkedSupplier?.avgDispatchHours || 24,
      phone: sourced.phone,
      website: sourced.website,
      source: "SOURCED_LIST",
    });
  }

  // 3. Category-level fallback against dynamic Suppliers table (for SIMILAR_SUPPLIER suggestions)
  for (const sup of suppliers) {
    if (sup.status === "BLACK_LISTED") continue;
    const catCombined = `${sup.name} ${(sup.categories || []).join(" ")} ${sup.notes || ""}`;
    const sim = computeProductSimilarity(
      input.sourceTitle,
      input.sourceCategory || "",
      catCombined,
      (sup.categories || []).join(" ")
    );
    if (sim.score < 0.34) continue;
    const alreadyListed = candidates.some((c) => c.supplierId === sup.id);
    if (alreadyListed) continue;

    candidates.push({
      supplierId: sup.id,
      supplierName: sup.name,
      productName: `همکار تخصصی در ${sup.categories?.[0] || "این دسته"}`,
      matchType: "SIMILAR",
      similarityScore: Math.min(0.58, sim.score),
      matchedTerms: sim.matchedTerms,
      purchasePrice: sourcePriceToman > 0 ? Math.round(sourcePriceToman * 0.74) : 0,
      estimatedStock: 10,
      leadTimeHours: sup.avgDispatchHours || 24,
      phone: sup.phone,
      website: sup.website,
      source: "SUPPLIER_DB",
    });
  }

  // Sort exact first, then highest similarity score
  candidates.sort((a, b) => {
    if (a.matchType !== b.matchType) return a.matchType === "EXACT" ? -1 : 1;
    return b.similarityScore - a.similarityScore;
  });

  const exactMatches = candidates.filter((c) => c.matchType === "EXACT");
  const similarMatches = candidates.filter((c) => c.matchType === "SIMILAR");

  if (exactMatches.length > 0) {
    const validPrices = exactMatches.map((m) => m.purchasePrice).filter((p) => p > 0);
    return {
      matchStatus: "EXACT_SUPPLIER",
      matchedSuppliers: [...exactMatches, ...similarMatches.slice(0, 3)].slice(0, 10),
      supplierCount: exactMatches.length,
      bestSupplierCost: validPrices.length > 0 ? Math.min(...validPrices) : 0,
      totalSupplierStock: exactMatches.reduce((acc, m) => acc + Math.max(0, m.estimatedStock), 0),
    };
  }

  if (similarMatches.length > 0) {
    const validPrices = similarMatches.map((m) => m.purchasePrice).filter((p) => p > 0);
    return {
      matchStatus: "SIMILAR_SUPPLIER",
      matchedSuppliers: similarMatches.slice(0, 6),
      supplierCount: similarMatches.length,
      bestSupplierCost: validPrices.length > 0 ? Math.min(...validPrices) : 0,
      totalSupplierStock: similarMatches.reduce((acc, m) => acc + Math.max(0, m.estimatedStock), 0),
    };
  }

  return {
    matchStatus: "NO_SUPPLIER",
    matchedSuppliers: [],
    supplierCount: 0,
    bestSupplierCost: 0,
    totalSupplierStock: 0,
  };
}

function stripHtmlTags(input: string): string {
  return String(input || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&zwnj;/gi, "\u200c")
    .replace(/\s+/g, " ")
    .trim();
}

function safeImageUrl(raw: unknown, baseOrigin: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const resolved = s.startsWith("/") ? new URL(s, baseOrigin).toString() : s;
    const parsed = new URL(resolved);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return "";
}

function safeExternalUrl(raw: unknown, baseOrigin: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const resolved = s.startsWith("/") ? new URL(s, baseOrigin).toString() : s;
    const parsed = new URL(resolved);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // ignore
  }
  return "";
}

export function getDefaultSourceCurrency(sourceUrl: string): "TOMAN" | "USD" {
  try {
    const host = new URL(sourceUrl).hostname.toLowerCase().replace(/^www\./, "");
    const iranianCommercialDomains = [
      "digikala.com",
      "technolife.com",
      "torob.com",
      "higajet.com",
      "gajetlife.com",
    ];
    const isIranianSource =
      host.endsWith(".ir") ||
      iranianCommercialDomains.some((domain) => host === domain || host.endsWith("." + domain));
    return isIranianSource ? "TOMAN" : "USD";
  } catch {
    return "USD";
  }
}

function detectSourceCurrency(explicitCurrency: unknown, rawPrice?: unknown, fallbackCurrency = "UNKNOWN"): string {
  const explicit = String(explicitCurrency || "").trim().toUpperCase();
  if (explicit) {
    if (["IRT", "IRR", "TOMAN", "RIAL", "RIYAL"].includes(explicit)) return "TOMAN";
    if (/^[A-Z]{3}$/.test(explicit)) return explicit;
  }
  const raw = String(rawPrice || "");
  if (/تومان|تومن|ریال|\bIRR\b/i.test(raw)) return "TOMAN";
  if (/\bUSD\b|dollars?|\$/i.test(raw)) return "USD";
  if (/\bEUR\b|euros?|€/i.test(raw)) return "EUR";
  if (/\bGBP\b|pounds?|£/i.test(raw)) return "GBP";
  if (/\bCNY\b|yuan|¥/i.test(raw)) return "CNY";
  if (/\bAED\b|درهم/i.test(raw)) return "AED";
  return fallbackCurrency;
}

export function getComparableSourcePriceToman(price: number | undefined, currency: string | undefined): number {
  const amount = Number(price || 0);
  return String(currency || "").toUpperCase() === "TOMAN" && Number.isFinite(amount) && amount > 0
    ? Math.round(amount)
    : 0;
}

function parsePersianOrLatinPrice(raw: unknown): number {
  const normalized = String(raw || "")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,٬\s]/g, "");
  const m = normalized.match(/\d{3,10}/);
  if (!m) return 0;
  let val = parseInt(m[0], 10);
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (/ریال|IRR/i.test(String(raw || "")) && val >= 10000) val = Math.round(val / 10);
  return val;
}

function parsePriceWithCurrency(raw: unknown, currency?: unknown): number {
  const code = String(currency || "").trim().toUpperCase();
  if (code && !["IRR", "IRT", "TOMAN"].includes(code)) {
    const normalized = String(raw || "")
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[,٬\s]/g, "")
      .replace(/[^0-9.]/g, "");
    const amount = Number(normalized);
    return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
  }
  const plain = String(raw || "").replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,٬\s]/g, "");
  if (!code && /^\d+\.\d{1,2}$/.test(plain)) {
    const amount = Number(plain);
    return Number.isFinite(amount) && amount > 0 ? amount : 0;
  }
  return parsePersianOrLatinPrice(raw);
}

export interface ExtractedTrendProduct {
  sourceUrl: string;
  sourceTitle: string;
  sourceCategory: string;
  sourcePrice: number;
  sourceCurrency?: string;
  sourceImage: string;
  sourceRank: number;
  sourceSalesBadge: string;
  sourceSpecs: string[];
  sourceStock?: number | null;
  sourceAvailability?: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
}

/**
 * Fetches an external target page safely with SSRF validation on every redirect hop.
 */
async function safeFetchPageText(rawUrl: string): Promise<{ finalUrl: string; status: number; contentType: string; body: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const ssrf = await validateWebhookUrlAsync(currentUrl);
    if (!ssrf.isSafe) {
      throw new Error(`نشانی مسدود شد (${ssrf.reason || "SSRF"})`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS);
    try {
      const res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; GordiyehTrendMonitor/1.0)",
          Accept: "application/json, text/html, application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "fa-IR,fa;q=0.9,en-US;q=0.8",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) {
          throw new Error(`ریدایرکت نامعتبر از سایت هدف (HTTP ${res.status})`);
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      const contentType = String(res.headers.get("content-type") || "").toLowerCase();
      const reader = res.body?.getReader();
      let received = 0;
      const chunks: Uint8Array[] = [];
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            received += value.byteLength;
            if (received > MAX_HTML_BYTES) {
              await reader.cancel();
              break;
            }
            chunks.push(value);
          }
        }
      }
      const body = Buffer.concat(chunks).toString("utf-8");
      return { finalUrl: currentUrl, status: res.status, contentType, body };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("تعداد ریدایرکت‌های نشانی بیش از حد مجاز بود.");
}

export function extractTrendingProductsFromPayload(
  body: string,
  pageUrl: string,
  categoryHint: string,
  maxItems: number
): ExtractedTrendProduct[] {
  const origin = new URL(pageUrl).origin;
  const defaultCurrency = getDefaultSourceCurrency(pageUrl);
  const results: ExtractedTrendProduct[] = [];
  const seenUrls = new Set<string>();

  const pushCandidate = (item: Partial<ExtractedTrendProduct> & { sourceTitle: string }) => {
    const cleanTitle = stripHtmlTags(item.sourceTitle).slice(0, 180);
    if (cleanTitle.length < 3) return;
    const cleanUrl = safeExternalUrl(item.sourceUrl || pageUrl, origin) || `${pageUrl}#item-${results.length + 1}`;
    const dedupeKey = `${normalizeTextForMatch(cleanTitle)}::${cleanUrl}`;
    if (seenUrls.has(dedupeKey)) return;
    seenUrls.add(dedupeKey);

    results.push({
      sourceUrl: cleanUrl,
      sourceTitle: cleanTitle,
      sourceCategory: stripHtmlTags(item.sourceCategory || categoryHint || "عمومی").slice(0, 80),
      sourcePrice: Math.max(0, Math.round(Number(item.sourcePrice || 0) * 100) / 100),
      sourceCurrency: detectSourceCurrency(item.sourceCurrency, item.sourcePrice, defaultCurrency),
      sourceImage: safeImageUrl(item.sourceImage, origin),
      sourceRank: Math.max(1, Math.round(Number(item.sourceRank || results.length + 1))),
      sourceSalesBadge: stripHtmlTags(item.sourceSalesBadge || "ترتیب استخراج صفحه؛ فروش واقعی تأیید نشده").slice(0, 120),
      sourceSpecs: (item.sourceSpecs || []).map((s) => stripHtmlTags(s)).filter(Boolean).slice(0, 6),
      sourceStock: item.sourceStock === null || item.sourceStock === undefined || !Number.isFinite(Number(item.sourceStock))
        ? null
        : Math.max(0, Math.round(Number(item.sourceStock))),
      sourceAvailability: item.sourceAvailability || "UNKNOWN",
    });
  };

  // Strategy 1: JSON API (WooCommerce Store API / Torob / Digikala / Custom JSON)
  const trimmed = body.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.products)
        ? parsed.products
        : Array.isArray(parsed?.results)
        ? parsed.results
        : Array.isArray(parsed?.data?.products)
        ? parsed.data.products
        : [];
      for (const node of arr) {
        if (results.length >= maxItems) break;
        if (!node || typeof node !== "object") continue;
        const title = node.name || node.title || node.title_fa || node.headline;
        if (!title) continue;
        const stockRaw = node.stock_quantity ?? node.stockQuantity ?? node.inventory_quantity ?? node.stock;
        const stockNumber = stockRaw === null || stockRaw === undefined || stockRaw === "" ? null : Number(stockRaw);
        const availabilityRaw = String(node.stock_status ?? node.availability ?? "").toLowerCase();
        const sourceAvailability = node.is_in_stock === true || availabilityRaw.includes("instock") || availabilityRaw.includes("in_stock")
          ? "IN_STOCK"
          : node.is_in_stock === false || availabilityRaw.includes("outofstock") || availabilityRaw.includes("out_of_stock")
          ? "OUT_OF_STOCK"
          : stockNumber !== null && Number.isFinite(stockNumber)
          ? stockNumber > 0 ? "IN_STOCK" : "OUT_OF_STOCK"
          : "UNKNOWN";
        const rawPrice =
          node.prices?.price ??
          node.price ??
          node.default_variant?.price?.selling_price ??
          node.retailPrice ??
          0;
        const priceDivisor = node.prices?.currency_minor_unit ? Math.pow(10, Number(node.prices.currency_minor_unit)) : 1;
        const rawCurrency = String(node.currency_code || node.prices?.currency_code ||
          node.default_variant?.price?.currency_code || "").toUpperCase();
        const sourceCurrency = detectSourceCurrency(rawCurrency, rawPrice, defaultCurrency);
        const parsedPrice = typeof rawPrice === "number" ? rawPrice : parsePriceWithCurrency(rawPrice, rawCurrency || sourceCurrency);
        const numericPrice = Math.round((parsedPrice / priceDivisor) * 100) / 100;
        const finalPrice = rawCurrency === "IRR" && !/ریال|IRR/i.test(String(rawPrice))
          ? Math.round((numericPrice / 10) * 100) / 100
          : numericPrice;
        pushCandidate({
          sourceTitle: String(title),
          sourceUrl: String(node.permalink || node.url?.uri || node.url || pageUrl),
          sourceCategory: node.categories?.[0]?.name || node.category || categoryHint,
          sourcePrice: finalPrice,
          sourceCurrency,
          sourceImage: node.images?.[0]?.src || node.images?.main?.url?.[0] || node.image || "",
          sourceSalesBadge: node.total_sales
            ? `${node.total_sales} فروش اعلام‌شده در API`
            : "ترتیب بازگشتی API؛ فروش واقعی تأیید نشده",
          sourceSpecs: node.short_description ? [stripHtmlTags(node.short_description)] : [],
          sourceStock: stockNumber !== null && Number.isFinite(stockNumber) ? stockNumber : null,
          sourceAvailability,
        });
      }
      if (results.length > 0) return results.slice(0, maxItems);
    } catch {
      // Fall through to HTML parsing
    }
  }

  // Strategy 2: JSON-LD structured Product / ItemList metadata in HTML
  const jsonLdRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = jsonLdRegex.exec(body)) !== null && results.length < maxItems) {
    try {
      const ldRaw = JSON.parse(ldMatch[1].trim());
      const nodes = Array.isArray(ldRaw) ? ldRaw : ldRaw?.["@graph"] ? ldRaw["@graph"] : [ldRaw];
      for (const node of nodes) {
        if (results.length >= maxItems) break;
        if (!node || typeof node !== "object") continue;
        if (node["@type"] === "ItemList" && Array.isArray(node.itemListElement)) {
          for (const el of node.itemListElement) {
            if (results.length >= maxItems) break;
            const itemObj = el?.item || el;
            const name = itemObj?.name || el?.name;
            if (!name) continue;
            const offer = Array.isArray(itemObj?.offers) ? itemObj.offers[0] : itemObj?.offers;
            const rawOfferPrice = offer?.priceSpecification?.price || offer?.price || offer?.lowPrice || 0;
            const currency = String(offer?.priceCurrency || "").toUpperCase();
            const sourceCurrency = detectSourceCurrency(currency, rawOfferPrice, defaultCurrency);
            const parsedOfferPrice = parsePriceWithCurrency(rawOfferPrice, currency || sourceCurrency);
            const normalizedOfferPrice = currency === "IRR" && !/ریال|IRR/i.test(String(rawOfferPrice))
              ? Math.round((parsedOfferPrice / 10) * 100) / 100
              : parsedOfferPrice;
            pushCandidate({
              sourceTitle: String(name),
              sourceUrl: String(itemObj?.url || el?.url || pageUrl),
              sourceCategory: itemObj?.category || categoryHint,
              sourcePrice: normalizedOfferPrice,
              sourceCurrency,
              sourceImage: Array.isArray(itemObj?.image) ? itemObj.image[0] : itemObj?.image || "",
              sourceRank: Math.max(1, Number(el?.position || results.length + 1)),
              sourceSalesBadge: `موقعیت ${el?.position || results.length + 1} در فهرست؛ فروش واقعی تأیید نشده`,
              sourceSpecs: itemObj?.description ? [String(itemObj.description).slice(0, 160)] : [],
              sourceAvailability: String(offer?.availability || "").toLowerCase().includes("instock")
                ? "IN_STOCK"
                : String(offer?.availability || "").toLowerCase().includes("outofstock")
                ? "OUT_OF_STOCK"
                : "UNKNOWN",
              sourceStock: Number.isFinite(Number(offer?.inventoryLevel?.value)) ? Number(offer.inventoryLevel.value) : null,
            });
          }
        } else if (node["@type"] === "Product" && node.name) {
          const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          const rawOfferPrice = offer?.price || offer?.lowPrice || 0;
          const currency = String(offer?.priceCurrency || "").toUpperCase();
          const sourceCurrency = detectSourceCurrency(currency, rawOfferPrice, defaultCurrency);
          const parsedOfferPrice = parsePriceWithCurrency(rawOfferPrice, currency || sourceCurrency);
          const sourcePrice = currency === "IRR" && !/ریال|IRR/i.test(String(rawOfferPrice))
            ? Math.round((parsedOfferPrice / 10) * 100) / 100
            : parsedOfferPrice;
          pushCandidate({
            sourceTitle: String(node.name),
            sourceUrl: String(node.url || pageUrl),
            sourceCategory: node.category || categoryHint,
            sourcePrice,
            sourceCurrency,
            sourceImage: Array.isArray(node.image) ? node.image[0] : node.image || "",
            sourceSalesBadge: "کالای پرفروش صفحه",
            sourceSpecs: node.description ? [String(node.description).slice(0, 160)] : [],
          });
        }
      }
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  if (results.length > 0) return results.slice(0, maxItems);

  // Strategy 3: WooCommerce / E-commerce HTML product card patterns
  const cardRegex =
    /<(?:li|div|article)[^>]*class=["'][^"']*(?:product|woocommerce-LoopProduct|product-card|product-item)[^"']*["'][^>]*>([\s\S]{40,4500}?)<\/(?:li|div|article)>/gi;
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardRegex.exec(body)) !== null && results.length < maxItems) {
    const chunk = cardMatch[1];
    const hrefMatch = chunk.match(/href=["']([^"']+)["']/i);
    const titleMatch =
      chunk.match(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i) ||
      chunk.match(/alt=["']([^"']{4,160})["']/i);
    const imgMatch = chunk.match(/(?:data-src|src)=["']([^"']+\.(?:webp|jpg|jpeg|png)[^"']*)["']/i);
    const priceMatch = chunk.match(/(?:amount|price)[^>]*>([^<]*\d[\d,٬۰-۹]+[^<]*)</i);
    if (titleMatch) {
      pushCandidate({
        sourceTitle: titleMatch[1],
        sourceUrl: hrefMatch ? hrefMatch[1] : pageUrl,
        sourceCategory: categoryHint,
        sourceCurrency: detectSourceCurrency("", priceMatch?.[1], defaultCurrency),
        sourcePrice: priceMatch
          ? parsePriceWithCurrency(priceMatch[1], detectSourceCurrency("", priceMatch?.[1], defaultCurrency))
          : 0,
        sourceImage: imgMatch ? imgMatch[1] : "",
        sourceSalesBadge: "ترتیب استخراج کارت؛ فروش واقعی تأیید نشده",
        sourceAvailability: /ناموجود|اتمام موجودی|out of stock|sold out/i.test(chunk)
          ? "OUT_OF_STOCK"
          : /موجود|in stock|available/i.test(chunk)
          ? "IN_STOCK"
          : "UNKNOWN",
      });
    }
  }
  if (results.length > 0) return results.slice(0, maxItems);

  // Strategy 4: OpenGraph / H1 single-product fallback if user added a direct product URL
  const h1Title = body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  const ogTitle =
    body.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    h1Title ||
    body.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const ogImg = body.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const ogDesc = body.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const ogPrice =
    body.match(/<meta[^>]+(?:property|name)=["']product:price:amount["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    body.match(/(?:woocommerce-Price-amount|amount|price)[^>]*>([^<]*\d[\d,٬۰-۹]+[^<]*)</i)?.[1] ||
    "";
  if (ogTitle && (ogPrice || /\/product|\/p\//i.test(pageUrl) || maxItems === 1)) {
    pushCandidate({
      sourceTitle: ogTitle,
      sourceUrl: pageUrl,
      sourceCategory: categoryHint,
      sourcePrice: parsePriceWithCurrency(ogPrice, detectSourceCurrency("", ogPrice, defaultCurrency)),
      sourceCurrency: detectSourceCurrency("", ogPrice, defaultCurrency),
      sourceImage: ogImg || "",
      sourceSalesBadge: "استخراج صفحه محصول",
      sourceSpecs: ogDesc ? [ogDesc.slice(0, 180)] : [],
    });
  }

  return results.slice(0, maxItems);
}

export function extractSingleProductFromUrlPayload(
  body: string,
  pageUrl: string,
  categoryHint = "لینک مستقیم محصول"
): ExtractedTrendProduct | null {
  const trimmed = body.trim();
  // Support single-product JSON endpoints (e.g. Digikala product API / WooCommerce Store single product JSON)
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const node = parsed?.data?.product || parsed?.product || parsed;
      const singleTitle = node?.title_fa || node?.name || node?.title;
      if (node && typeof node === "object" && singleTitle && !Array.isArray(parsed?.products)) {
        const rawPrice =
          node.prices?.price ??
          node.default_variant?.price?.selling_price ??
          node.price ??
          0;
        const priceDivisor = node.prices?.currency_minor_unit ? Math.pow(10, Number(node.prices.currency_minor_unit)) : 1;
        const rawCurrency = String(node.currency_code || node.prices?.currency_code ||
          node.default_variant?.price?.currency_code || "").toUpperCase();
        const sourceCurrency = detectSourceCurrency(rawCurrency, rawPrice, getDefaultSourceCurrency(pageUrl));
        const parsedPrice = typeof rawPrice === "number"
          ? rawPrice
          : parsePriceWithCurrency(rawPrice, rawCurrency || sourceCurrency);
        const numeric = parsedPrice / priceDivisor;
        const finalPrice = rawCurrency === "IRR" && !/ریال|IRR/i.test(String(rawPrice))
          ? Math.round((numeric / 10) * 100) / 100
          : Math.round(numeric * 100) / 100;
        return {
          sourceUrl: pageUrl,
          sourceTitle: stripHtmlTags(String(singleTitle)).slice(0, 180),
          sourceCategory: stripHtmlTags(String(node.category?.title_fa || node.categories?.[0]?.name || categoryHint)).slice(0, 80),
          sourcePrice: Math.max(0, finalPrice),
          sourceCurrency,
          sourceImage: safeImageUrl(node.images?.main?.url?.[0] || node.images?.[0]?.src || node.image, new URL(pageUrl).origin),
          sourceRank: 1,
          sourceSalesBadge: "ورود با لینک مستقیم",
          sourceSpecs: node.short_description ? [stripHtmlTags(String(node.short_description)).slice(0, 160)] : [],
        };
      }
    } catch {
      // fall through to HTML extraction
    }
  }

  const list = extractTrendingProductsFromPayload(body, pageUrl, categoryHint, 1);
  return list[0] || null;
}

/**
 * Discovers scan URLs for FULL_SITE or CATEGORIES targets and executes a complete watchlist scan.
 */
export async function scanWatchlistTarget(
  targetId: string,
  triggerType: "MANUAL" | "SCHEDULED" = "MANUAL"
): Promise<{
  target: WatchlistTarget;
  findings: WatchlistFinding[];
  stats: { foundCount: number; exactCount: number; similarCount: number; noSupplierCount: number };
  warnings: string[];
}> {
  const target = CommerceDB.getWatchlistTarget(targetId) as WatchlistTarget | null;
  if (!target) {
    throw new Error("هدف دیده‌بان یافت نشد.");
  }

  const startedAt = new Date().toISOString();
  const origin = new URL(target.siteUrl).origin;
  const scanJobs: Array<{ url: string; label: string }> = [];

  if (target.scope === "FULL_SITE") {
    // Attempt WooCommerce Store API best-sellers endpoint + site root/shop bestseller discovery
    scanJobs.push({
      url: `${origin}/wp-json/wc/store/v1/products?orderby=popularity&per_page=${Math.min(25, target.maxItemsPerScan)}`,
      label: "پرفروش‌ترین‌های کل سایت (Store API)",
    });
    scanJobs.push({ url: target.siteUrl, label: "صفحه اصلی / پرفروش‌ها" });
    for (const c of target.categoryUrls || []) {
      if (c.url) scanJobs.push({ url: c.url, label: c.label || "دسته‌بندی هدف" });
    }
  } else {
    for (const c of target.categoryUrls || []) {
      if (c.url) scanJobs.push({ url: c.url, label: c.label || "دسته‌بندی هدف" });
    }
    if (scanJobs.length === 0) {
      scanJobs.push({ url: target.siteUrl, label: "صفحه هدف" });
    }
  }

  const collected: ExtractedTrendProduct[] = [];
  const scannedUrls: string[] = [];
  const warnings: string[] = [];

  for (const job of scanJobs.slice(0, 6)) {
    try {
      scannedUrls.push(job.url);
      const res = await safeFetchPageText(job.url);
      if (res.status >= 400) {
        if (!job.url.includes("/wp-json/wc/store/v1")) {
          warnings.push(
            `آدرس «${job.label}» پاسخ HTTP ${res.status} برگرداند (در صورت وجود محدودیت ضدربات می‌توانید فهرست محصولات صفحه را در بخش «ثبت سریع از صفحه» وارد کنید).`
          );
        }
        continue;
      }
      const remaining = Math.max(1, target.maxItemsPerScan - collected.length);
      const extracted = extractTrendingProductsFromPayload(res.body, res.finalUrl, job.label, remaining);
      for (const item of extracted) {
        if (collected.length >= target.maxItemsPerScan) break;
        if (!collected.some((c) => c.sourceUrl === item.sourceUrl || normalizeTextForMatch(c.sourceTitle) === normalizeTextForMatch(item.sourceTitle))) {
          collected.push({ ...item, sourceRank: collected.length + 1 });
        }
      }
    } catch (err: any) {
      if (!job.url.includes("/wp-json/wc/store/v1")) {
        warnings.push(`خطا در بررسی «${job.label}»: ${err?.message || "عدم دسترسی شبکه"}`);
      }
    }
  }

  const savedFindings: WatchlistFinding[] = [];
  let exactCount = 0;
  let similarCount = 0;
  let noSupplierCount = 0;

  for (const item of collected) {
    const match = matchFindingAgainstSuppliers({
      sourceTitle: item.sourceTitle,
      sourceCategory: item.sourceCategory,
      sourcePrice: item.sourcePrice,
      sourceCurrency: item.sourceCurrency,
    });
    if (match.matchStatus === "EXACT_SUPPLIER") exactCount++;
    else if (match.matchStatus === "SIMILAR_SUPPLIER") similarCount++;
    else noSupplierCount++;

    const deterministicId = `wf_${crypto
      .createHash("sha256")
      .update(`${target.id}::${item.sourceUrl}`)
      .digest("hex")
      .slice(0, 14)}`;

    const saved = CommerceDB.upsertWatchlistFinding({
      id: deterministicId,
      targetId: target.id,
      targetName: target.name,
      sourceUrl: item.sourceUrl,
      sourceTitle: item.sourceTitle,
      sourceCategory: item.sourceCategory,
      sourcePrice: item.sourcePrice,
      sourceImage: item.sourceImage,
      sourceRank: item.sourceRank,
      sourceSalesBadge: item.sourceSalesBadge,
      sourceSpecs: item.sourceSpecs,
      matchStatus: match.matchStatus,
      matchedSuppliers: match.matchedSuppliers,
      supplierCount: match.supplierCount,
      bestSupplierCost: match.bestSupplierCost,
      totalSupplierStock: match.totalSupplierStock,
    }) as WatchlistFinding;

    savedFindings.push(saved);
    CommerceDB.recordWatchlistSnapshot({
      findingId: saved.id,
      productKey: normalizeTextForMatch(item.sourceTitle),
      targetId: target.id,
      targetName: target.name,
      sourceTitle: item.sourceTitle,
      sourceCategory: item.sourceCategory,
      sourceUrl: item.sourceUrl,
      sourcePrice: item.sourcePrice,
      sourceCurrency: item.sourceCurrency,
      sourceRank: item.sourceRank,
      sourceStock: item.sourceStock,
      sourceAvailability: item.sourceAvailability,
      sourceSalesBadge: item.sourceSalesBadge,
    });
  }

  const finishedAt = new Date().toISOString();
  const nextRunAt = target.enabled
    ? new Date(Date.now() + target.scheduleMinutes * 60_000).toISOString()
    : null;

  const finalStatus: "SUCCESS" | "PARTIAL" | "ERROR" =
    collected.length > 0 ? (warnings.length > 0 ? "PARTIAL" : "SUCCESS") : warnings.length > 0 ? "ERROR" : "PARTIAL";

  const errorMessage =
    collected.length === 0 && warnings.length === 0
      ? "محصول ساختاریافته‌ای در HTML این صفحه شناسایی نشد (می‌توانید لیست متنی یا لینک محصولات را از دکمه ثبت سریع وارد کنید)."
      : warnings.join(" | ") || null;

  const updatedTarget = CommerceDB.saveWatchlistTarget({
    ...target,
    lastRunAt: finishedAt,
    nextRunAt,
    lastStatus: finalStatus,
    lastError: errorMessage,
  }) as WatchlistTarget;

  CommerceDB.recordWatchlistRun({
    id: `wrun_${crypto.randomUUID().slice(0, 10)}`,
    targetId: target.id,
    targetName: target.name,
    triggerType,
    status: finalStatus,
    scannedUrls,
    foundCount: savedFindings.length,
    exactMatchCount: exactCount,
    similarMatchCount: similarCount,
    noSupplierCount: noSupplierCount,
    errorMessage,
    startedAt,
    finishedAt,
  });

  return {
    target: updatedTarget,
    findings: savedFindings,
    stats: {
      foundCount: savedFindings.length,
      exactCount,
      similarCount,
      noSupplierCount,
    },
    warnings,
  };
}

/**
 * Ingests manually pasted lines/links or structured items for a Watchlist target
 * (useful when target competitor websites block automated bots with Cloudflare/Captchas).
 */
export function ingestWatchlistManualItems(
  targetId: string,
  items: Array<{
    title: string;
    url?: string;
    category?: string;
    price?: number;
    image?: string;
    salesBadge?: string;
    specs?: string[];
    currency?: string;
  }>
): WatchlistFinding[] {
  const target = CommerceDB.getWatchlistTarget(targetId) as WatchlistTarget | null;
  if (!target) {
    throw new Error("هدف دیده‌بان یافت نشد.");
  }

  const startedAt = new Date().toISOString();
  const origin = new URL(target.siteUrl).origin;
  const savedFindings: WatchlistFinding[] = [];
  let exactCount = 0;
  let similarCount = 0;
  let noSupplierCount = 0;

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    const cleanTitle = stripHtmlTags(raw.title || "").slice(0, 180);
    if (cleanTitle.length < 3) continue;

    const cleanUrl =
      safeExternalUrl(raw.url || "", origin) ||
      `${origin}/trending/${encodeURIComponent(cleanTitle.slice(0, 40))}#${i + 1}`;
    const cleanCategory = stripHtmlTags(raw.category || "عمومی").slice(0, 80);
    const rawAmount = Number(raw.price || 0);
    const rawCurrency = String(raw.currency || "").trim().toUpperCase();
    const sourceCurrency = rawCurrency
      ? detectSourceCurrency(rawCurrency, undefined, getDefaultSourceCurrency(cleanUrl))
      : getDefaultSourceCurrency(cleanUrl);
    const isRialAmount = ["IRR", "RIAL", "RIYAL", "ریال"].includes(rawCurrency);
    const cleanPrice = sourceCurrency === "TOMAN"
      ? Math.max(0, Math.round(isRialAmount ? rawAmount / 10 : rawAmount))
      : Math.max(0, Math.round(rawAmount * 100) / 100);

    const match = matchFindingAgainstSuppliers({
      sourceTitle: cleanTitle,
      sourceCategory: cleanCategory,
      sourcePrice: cleanPrice,
      sourceCurrency,
    });
    if (match.matchStatus === "EXACT_SUPPLIER") exactCount++;
    else if (match.matchStatus === "SIMILAR_SUPPLIER") similarCount++;
    else noSupplierCount++;

    const deterministicId = `wf_${crypto
      .createHash("sha256")
      .update(`${target.id}::${cleanUrl}::${normalizeTextForMatch(cleanTitle)}`)
      .digest("hex")
      .slice(0, 14)}`;

    const saved = CommerceDB.upsertWatchlistFinding({
      id: deterministicId,
      targetId: target.id,
      targetName: target.name,
      sourceUrl: cleanUrl,
      sourceTitle: cleanTitle,
      sourceCategory: cleanCategory,
      sourcePrice: cleanPrice,
      sourceCurrency,
      sourceImage: safeImageUrl(raw.image || "", origin),
      sourceRank: i + 1,
      sourceSalesBadge: stripHtmlTags(raw.salesBadge || "ثبت از لیست دیده‌بان").slice(0, 60),
      sourceSpecs: (raw.specs || []).map((s) => stripHtmlTags(s)).filter(Boolean).slice(0, 6),
      matchStatus: match.matchStatus,
      matchedSuppliers: match.matchedSuppliers,
      supplierCount: match.supplierCount,
      bestSupplierCost: match.bestSupplierCost,
      totalSupplierStock: match.totalSupplierStock,
    }) as WatchlistFinding;

    savedFindings.push(saved);
    CommerceDB.recordWatchlistSnapshot({
      findingId: saved.id,
      productKey: normalizeTextForMatch(cleanTitle),
      targetId: target.id,
      targetName: target.name,
      sourceTitle: cleanTitle,
      sourceCategory: cleanCategory,
      sourceUrl: cleanUrl,
      sourcePrice: cleanPrice,
      sourceCurrency,
      sourceRank: i + 1,
      sourceAvailability: "UNKNOWN",
    });
  }

  const finishedAt = new Date().toISOString();
  CommerceDB.saveWatchlistTarget({
    ...target,
    lastRunAt: finishedAt,
    lastStatus: "SUCCESS",
    lastError: null,
  });

  CommerceDB.recordWatchlistRun({
    id: `wrun_${crypto.randomUUID().slice(0, 10)}`,
    targetId: target.id,
    targetName: target.name,
    triggerType: "PASTE_IMPORT",
    status: "SUCCESS",
    scannedUrls: [target.siteUrl],
    foundCount: savedFindings.length,
    exactMatchCount: exactCount,
    similarMatchCount: similarCount,
    noSupplierCount: noSupplierCount,
    errorMessage: null,
    startedAt,
    finishedAt,
  });

  return savedFindings;
}

export function rematchAllFindingsWithSuppliers(): { updatedCount: number; exactCount: number; similarCount: number; noSupplierCount: number } {
  const all = CommerceDB.listWatchlistFindings() as WatchlistFinding[];
  let exactCount = 0;
  let similarCount = 0;
  let noSupplierCount = 0;

  for (const f of all) {
    const match = matchFindingAgainstSuppliers({
      sourceTitle: f.sourceTitle,
      sourceCategory: f.sourceCategory,
      sourcePrice: f.sourcePrice,
      sourceCurrency: f.sourceCurrency,
    });
    if (match.matchStatus === "EXACT_SUPPLIER") exactCount++;
    else if (match.matchStatus === "SIMILAR_SUPPLIER") similarCount++;
    else noSupplierCount++;

    CommerceDB.upsertWatchlistFinding({
      ...f,
      matchStatus: match.matchStatus,
      matchedSuppliers: match.matchedSuppliers,
      supplierCount: match.supplierCount,
      bestSupplierCost: match.bestSupplierCost,
      totalSupplierStock: match.totalSupplierStock,
    });
  }

  return {
    updatedCount: all.length,
    exactCount,
    similarCount,
    noSupplierCount,
  };
}

/**
 * Rewrites product copy into 100% original Gordiyeh tone using Gemini Interactions API (gemini-4-hydrogen).
 * Never copies source description verbatim; enforces structured JSON output.
 */
export async function rewriteFindingWithGemini(findingId: string): Promise<{
  finding: WatchlistFinding;
  draft: WatchlistRewrittenContent;
}> {
  const finding = CommerceDB.getWatchlistFinding(findingId) as WatchlistFinding | null;
  if (!finding) {
    throw new Error("رکورد محصول دیده‌بان یافت نشد.");
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    const err = new Error("کلید سرویس هوش مصنوعی (GEMINI_API_KEY) برای بازتولید محتوا تنظیم نشده است. می‌توانید متن را به‌صورت دستی ویرایش کنید یا کلید را در Settings > Secrets قرار دهید.");
    (err as any).statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const prompt = [
    `عنوان منبع مرجع (کپی نکن، مفهوم را بازنویسی کن): ${finding.sourceTitle}`,
    `دسته‌بندی: ${finding.sourceCategory}`,
    `قیمت مشاهده‌شده در بازار: ${finding.sourcePrice > 0 ? `${finding.sourcePrice.toLocaleString("en-US")} ${finding.sourceCurrency || "واحد پول نامشخص"}` : "نامشخص"}`,
    finding.bestSupplierCost > 0 ? `کمترین هزینه تأمین ثبت‌شده در گوردیه: ${finding.bestSupplierCost.toLocaleString("en-US")} تومان` : "",
    finding.sourceSpecs.length > 0 ? `نکات مرجع: ${finding.sourceSpecs.join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const systemInstruction =
    "تو نویسنده ارشد محتوای فروشگاه گُردیه هستی. هیچ‌وقت متن سایت دیگر را عیناً کپی نکن. " +
    "برای هر محصول، متن فارسی کاملاً جدید، صادقانه، محترمانه و کاربردی تولید کن: بگو چه مشکلی را حل می‌کند و حتماً یک بخش صادقانه درباره محدودیت‌ها (به چه کاری نمی‌آید) بنویس. " +
    "از بزرگ‌نمایی تبلیغاتی و کلماتی مثل «معجزه»، «بهترین در جهان» یا ادعاهای پزشکی پرهیز کن.";

  const interaction = await ai.interactions.create({
    model: "gemini-4-hydrogen",
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Unique concise Persian product title (5-12 words), never copied verbatim." },
          titleEn: { type: "string", description: "Clean English model/product title." },
          slug: { type: "string", description: "Lowercase hyphenated English URL slug." },
          category: { type: "string", description: "Persian category name (e.g. کالای دیجیتال، لوازم خانگی هوشمند، سفر و کمپینگ، زیبایی و سلامت)." },
          description: { type: "string", description: "Completely rewritten 2-3 sentence honest Persian product overview in Gordiyeh tone." },
          keyFeatures: {
            type: "array",
            items: { type: "string" },
            description: "3 to 5 concise, factual Persian bullet points.",
          },
          notSuitableFor: { type: "string", description: "Honest sentence explaining limitations or who should NOT buy this item." },
          seoTitle: { type: "string", description: "Unique SEO title up to 65 chars ending with | گُردیه." },
          seoDescription: { type: "string", description: "Unique SEO meta description 90-155 chars in Persian." },
        },
        required: [
          "title",
          "titleEn",
          "slug",
          "category",
          "description",
          "keyFeatures",
          "notSuitableFor",
          "seoTitle",
          "seoDescription",
        ],
      },
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error("پاسخ متنی از مدل هوش مصنوعی دریافت نشد.");
  }

  const parsed = JSON.parse(rawJson);
  const comparableSourcePriceToman = getComparableSourcePriceToman(finding.sourcePrice, finding.sourceCurrency);
  const baseCost = Math.max(0, finding.bestSupplierCost || 0);
  const suggestedRetailPrice =
    comparableSourcePriceToman > 0
      ? comparableSourcePriceToman
      : baseCost > 0
      ? Math.max(baseCost + 150000, Math.round(baseCost * 1.32))
      : 0;

  const draft: WatchlistRewrittenContent = {
    title: String(parsed.title || finding.sourceTitle).trim().slice(0, 140),
    titleEn: String(parsed.titleEn || "Gordiyeh Gadget").trim().slice(0, 140),
    slug: String(parsed.slug || `gordiyeh-${Date.now()}`)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-|-$/g, "") || `gordiyeh-${Date.now()}`,
    category: String(parsed.category || finding.sourceCategory || "کالای دیجیتال").trim().slice(0, 60),
    description: String(parsed.description || "").trim().slice(0, 1200),
    keyFeatures: Array.isArray(parsed.keyFeatures)
      ? parsed.keyFeatures.map((x: any) => String(x || "").trim()).filter(Boolean).slice(0, 6)
      : [],
    notSuitableFor: String(parsed.notSuitableFor || "برای استفاده‌های سنگین صنعتی یا غیرمرتبط با مشخصات استاندارد توصیه نمی‌شود.").trim().slice(0, 400),
    seoTitle: String(parsed.seoTitle || `${parsed.title} | گُردیه`).trim().slice(0, 90),
    seoDescription: String(parsed.seoDescription || "").trim().slice(0, 220),
    suggestedRetailPrice,
    generatedBy: "GEMINI",
    updatedAt: new Date().toISOString(),
  };

  const updatedFinding = CommerceDB.upsertWatchlistFinding({
    ...finding,
    rewrittenDraft: draft,
  }) as WatchlistFinding;

  return { finding: updatedFinding, draft };
}

/**
 * Imports a WatchlistFinding into the Catalog either as IN_STOCK (with supplier offers) or COMING_SOON (به‌زودی).
 */
export function importWatchlistFindingToCatalog(input: {
  findingId: string;
  mode: "IN_STOCK" | "COMING_SOON";
  draftOverride?: Partial<WatchlistRewrittenContent>;
  retailPrice?: number;
  selectedSupplierId?: string;
}): {
  product: CanonicalProduct;
  finding: WatchlistFinding;
} {
  const finding = CommerceDB.getWatchlistFinding(input.findingId) as WatchlistFinding | null;
  if (!finding) {
    throw new Error("آیتم دیده‌بان یافت نشد.");
  }

  const baseDraft = finding.rewrittenDraft || null;
  const override = input.draftOverride || {};
  const title = (override.title ?? baseDraft?.title ?? "").trim();
  const description = (override.description ?? baseDraft?.description ?? "").trim();

  if (title.length < 3 || description.length < 10) {
    const err = new Error("برای جلوگیری از کپی‌برداری از سایت مبدا، ابتدا متن محصول را با هوش مصنوعی بازتولید کنید یا عنوان و توضیح اختصاصی بنویسید.");
    (err as any).statusCode = 400;
    throw err;
  }

  if (normalizeTextForMatch(title) === normalizeTextForMatch(finding.sourceTitle)) {
    const err = new Error("عنوان محصول نباید عیناً کپی عنوان سایت مرجع باشد؛ لطفاً با هوش مصنوعی یا به‌صورت دستی عنوان اختصاصی گُردیه بنویسید.");
    (err as any).statusCode = 400;
    throw err;
  }

  const isComingSoon = input.mode === "COMING_SOON";
  const matchedList = finding.matchedSuppliers || [];

  if (!isComingSoon && matchedList.length === 0) {
    const err = new Error("این محصول تأمین‌کننده تأییدشده ندارد؛ از دکمه «ایمپورت با وضعیت به‌زودی» استفاده کنید.");
    (err as any).statusCode = 400;
    throw err;
  }

  const chosenSupplier =
    (input.selectedSupplierId && matchedList.find((m) => m.supplierId === input.selectedSupplierId)) ||
    matchedList[0];

  const comparableSourcePriceToman = getComparableSourcePriceToman(finding.sourcePrice, finding.sourceCurrency);
  const baseCost = isComingSoon
    ? Math.max(0, finding.bestSupplierCost || (comparableSourcePriceToman > 0 ? Math.round(comparableSourcePriceToman * 0.72) : 0))
    : Math.max(0, Number(chosenSupplier?.purchasePrice || finding.bestSupplierCost || (comparableSourcePriceToman > 0 ? Math.round(comparableSourcePriceToman * 0.72) : 0)));

  const proposedRetailPrice = Number(
    input.retailPrice ||
    override.suggestedRetailPrice ||
    baseDraft?.suggestedRetailPrice ||
    comparableSourcePriceToman ||
    (baseCost > 0 ? Math.round(baseCost * 1.32) : 0)
  );
  if (!Number.isFinite(proposedRetailPrice) || proposedRetailPrice < 10000) {
    throw new Error("قیمت فروش معتبر به تومان وارد کنید؛ قیمت منبع خارجی بدون نرخ تبدیل معتبر برای قیمت‌گذاری گوردیه استفاده نمی‌شود.");
  }
  const retailPrice = Math.round(proposedRetailPrice);

  const productId = finding.importedProductId || `prod_wl_${crypto.randomUUID().slice(0, 8)}`;
  const slug =
    (override.slug ?? baseDraft?.slug ?? `wl-${productId.replace(/[^a-z0-9]/gi, "")}`)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-|-$/g, "") || productId;

  const supplierOffers = isComingSoon
    ? [
        {
          id: `off_soon_${Date.now()}`,
          supplierId: "sup_coming_soon",
          supplierName: "در حال تأمین (به‌زودی)",
          offerPrice: baseCost || Math.round(retailPrice * 0.72),
          costPrice: baseCost || Math.round(retailPrice * 0.72),
          stock: 0,
          leadTimeHours: 72,
          reliabilityScore: 85,
          fulfillmentRate: 90,
          dispatchTimeHours: 72,
          returnRate: 0,
          complaintRate: 0,
          isActive: true,
          verificationNote: "پیش‌نویس دیده‌بان؛ نیازمند بررسی و تأیید دستی مدیر",
        },
      ]
    : matchedList.map((m, idx) => ({
        id: `off_wl_${idx}_${Date.now().toString().slice(-4)}`,
        supplierId: m.supplierId,
        supplierName: m.supplierName,
        offerPrice: m.purchasePrice > 0 ? m.purchasePrice : baseCost,
        costPrice: m.purchasePrice > 0 ? m.purchasePrice : baseCost,
        stock: Math.max(1, m.estimatedStock || 5),
        leadTimeHours: Math.max(4, m.leadTimeHours || 24),
        reliabilityScore: Math.round(m.similarityScore * 100),
        fulfillmentRate: 94,
        dispatchTimeHours: Math.max(4, m.leadTimeHours || 24),
        returnRate: 1.5,
        complaintRate: 0.5,
        isActive: true,
        verificationNote:
          m.matchType === "EXACT"
            ? `تطبیق خودکار اولیه با منبع (${Math.round(m.similarityScore * 100)}٪)؛ نیازمند تأیید دستی مدیر`
            : `تطبیق مشابه خودکار با منبع (${Math.round(m.similarityScore * 100)}٪)؛ نیازمند تأیید دستی مدیر`,
      }));

  const selectedOfferId = supplierOffers[0].id;
  const marginPct = retailPrice > 0 ? Math.round(((retailPrice - baseCost) / retailPrice) * 1000) / 10 : 25;

  const product: CanonicalProduct = {
    id: productId,
    slug,
    updatedAt: new Date().toISOString(),
    title,
    titleEn: (override.titleEn ?? baseDraft?.titleEn ?? finding.sourceTitle).slice(0, 140),
    description,
    sku: `WL-${productId.slice(-6).toUpperCase()}`,
    category: (override.category ?? baseDraft?.category ?? finding.sourceCategory ?? "کالای دیجیتال").slice(0, 60),
    image: finding.sourceImage || "/assets/gordiyeh-logo-emblem.webp",
    gallery: finding.sourceImage ? [finding.sourceImage] : [],
    retailPrice,
    baseCost,
    targetMargin: 28,
    minMargin: 15,
    status: "UNPUBLISHED",
    availabilityStatus: isComingSoon ? "COMING_SOON" : "IN_STOCK",
    comingSoonNote: isComingSoon ? "این محصول به‌زودی توسط تیم تأمین گُردیه موجود می‌شود." : undefined,
    sourceWatchlistId: finding.id,
    winnerScore: isComingSoon ? 78 : 88,
    confidenceScore: isComingSoon ? 72 : 86,
    rating: 4.8,
    ratingCount: 1,
    warranty: "۷ روز مهلت تست فنی گُردیه",
    seoTitle: (override.seoTitle ?? baseDraft?.seoTitle ?? `${title} | گُردیه`).slice(0, 90),
    seoDescription: (override.seoDescription ?? baseDraft?.seoDescription ?? description.slice(0, 155)).slice(0, 220),
    notSuitableFor:
      (override.notSuitableFor ?? baseDraft?.notSuitableFor ?? "موارد غیرمرتبط با مشخصات استاندارد محصول").slice(0, 400),
    keyFeatures:
      override.keyFeatures && override.keyFeatures.length > 0
        ? override.keyFeatures
        : baseDraft?.keyFeatures && baseDraft.keyFeatures.length > 0
        ? baseDraft.keyFeatures
        : finding.sourceSpecs.slice(0, 4),
    evidence: [
      `واردشده از دیده‌بان پرفروش‌ها (${finding.targetName})`,
      isComingSoon
        ? "منتشرشده با وضعیت «به‌زودی» برای سنجش تقاضای واقعی پیش از خرید انبار"
        : `متصل به ${supplierOffers.length} تأمین‌کننده با مجموع موجودی ${finding.totalSupplierStock} عدد`,
    ],
    supplierOffers,
    selectedOfferId,
    dna: {
      demandScore: 86,
      competitionDensity: "MEDIUM",
      priceElasticity: -1.2,
      currentMarginPercent: marginPct,
      supplierReliability: isComingSoon ? 75 : 92,
      returnRiskScore: 15,
      deliveryQuality: 90,
      seasonalityTrend: "UPWARD",
      customerSegment: "عمومی / ترند بازار",
      eventAffinity: { yalda: 70, nowruz: 80, blackFriday: 85, valentine: 65 },
    },
    isFeatured: false,
    totalSold30d: 0,
    marketMedianPrice: finding.sourcePrice || retailPrice,
  };

  CommerceDB.saveProduct(product);

  const updatedFinding = CommerceDB.upsertWatchlistFinding({
    ...finding,
    rewrittenDraft: {
      title,
      titleEn: product.titleEn,
      slug,
      category: product.category,
      description,
      keyFeatures: product.keyFeatures || [],
      notSuitableFor: product.notSuitableFor || "",
      seoTitle: product.seoTitle || "",
      seoDescription: product.seoDescription || "",
      suggestedRetailPrice: retailPrice,
      generatedBy: baseDraft?.generatedBy || "MANUAL",
      updatedAt: new Date().toISOString(),
    },
    importStatus: isComingSoon ? "IMPORTED_COMING_SOON" : "IMPORTED_IN_STOCK",
    importedProductId: product.id,
  }) as WatchlistFinding;

  return { product, finding: updatedFinding };
}

/**
 * Generates actionable business recommendations when suppliers carry SIMILAR (not exact) products.
 */
export function buildSimilarProductAdvice(finding: WatchlistFinding): SimilarStrategyAdvice[] {
  if (finding.matchStatus !== "SIMILAR_SUPPLIER" || !finding.matchedSuppliers?.length) {
    return [];
  }
  const best = finding.matchedSuppliers[0];
  const advice: SimilarStrategyAdvice[] = [];

  const refPrice = getComparableSourcePriceToman(finding.sourcePrice, finding.sourceCurrency);
  const estMargin =
    refPrice > 0 && best.purchasePrice > 0
      ? Math.round(((refPrice - best.purchasePrice) / refPrice) * 100)
      : undefined;

  advice.push({
    strategyCode: "BETTER_MARGIN_ALT",
    headlineFa: `عرضه به‌عنوان «جایگزین هم‌رده و تست‌شده» (${best.supplierName})`,
    explanationFa:
      estMargin !== undefined
        ? `کالای مشابه «${best.productName}» با حاشیه ناخالص تقریبی ${estMargin}٪ در انبار ${best.supplierName} موجود است (${best.estimatedStock} عدد). اگر در رده فنی هم‌ارز باشد، بدون نیاز به صبر برای واردات می‌توانید آن را با برچسب شفاف «گزینه پیشنهادی گُردیه» بفروشید.`
        : `تأمین‌کننده «${best.supplierName}» کالای مشابه «${best.productName}» را آماده ارسال (${best.estimatedStock} عدد) دارد.`,
    suggestedActionFa: "تأیید مشابه و ایمپورت فوری با موجودی",
    marginDeltaPercent: estMargin,
  });

  advice.push({
    strategyCode: "TARGETED_RFQ",
    headlineFa: "استعلام مستقیم مدل دقیق از همین تأمین‌کننده",
    explanationFa: `چون «${best.supplierName}» هم‌اکنون در همین رده/برند فعال است (${Math.round(best.similarityScore * 100)}٪ هم‌پوشانی)، به احتمال زیاد مدل دقیق یا سری بعدی را در پارت وارداتی دارد. هم‌زمان می‌توانید این محصول را در فروشگاه «به‌زودی» بگذارید تا میزان تقاضا سنجیده شود.`,
    suggestedActionFa: "ارسال استعلام تأمین برای این تأمین‌کننده",
  });

  advice.push({
    strategyCode: "BUNDLE_UPGRADE",
    headlineFa: "پکیج ارزش‌افزوده برای حذف مقایسه قیمتی مستقیم",
    explanationFa: `با اضافه کردن یک اکسسوری کم‌هزینه (مثل کابل/کیف محافظ/آداپتور) به «${best.productName}»، محصول یک‌دست‌تر از لینک مرجع رقیب دیده می‌شود و مقایسه قیمت یک‌به‌یک را به مزیت رقابتی تبدیل می‌کنید.`,
    suggestedActionFa: "بازتولید متن با تمرکز روی پکیج اختصاصی",
  });

  return advice;
}

/**
 * Direct Single-Product URL Importer:
 * User pastes any product link -> SSRF validation -> extract title/price/image/specs -> match against suppliers -> optionally AI rewrite.
 */
export async function importWatchlistProductByUrl(input: {
  productUrl: string;
  overrideTitle?: string;
  overridePrice?: number;
  categoryHint?: string;
  autoRewrite?: boolean;
}): Promise<{
  finding: WatchlistFinding;
  similarStrategyAdvice: SimilarStrategyAdvice[];
  autoRewritten: boolean;
  extractionSource: "LIVE_FETCH" | "MANUAL_FALLBACK";
}> {
  const url = String(input.productUrl || "").trim();
  const ssrf = await validateWebhookUrlAsync(url);
  if (!ssrf.isSafe) {
    const err = new Error(`نشانی محصول نامعتبر یا غیرمجاز است: ${ssrf.reason}`);
    (err as any).statusCode = 400;
    throw err;
  }

  // Ensure built-in Direct Links target exists
  const DIRECT_TARGET_ID = "wt_direct_links";
  let target = CommerceDB.getWatchlistTarget(DIRECT_TARGET_ID) as WatchlistTarget | null;
  if (!target) {
    target = CommerceDB.saveWatchlistTarget({
      id: DIRECT_TARGET_ID,
      name: "ورودی مستقیم لینک محصول",
      siteUrl: "https://gordiyeh.ir",
      scope: "CATEGORIES",
      categoryUrls: [],
      scheduleMinutes: 1440,
      enabled: false,
      maxItemsPerScan: 40,
    }) as WatchlistTarget;
  }

  let extracted: ExtractedTrendProduct | null = null;
  let extractionSource: "LIVE_FETCH" | "MANUAL_FALLBACK" = "LIVE_FETCH";
  let fetchError: string | null = null;

  try {
    const page = await safeFetchPageText(url);
    extracted = extractSingleProductFromUrlPayload(page.body, url, input.categoryHint || "کالای دیجیتال");
  } catch (err: any) {
    fetchError = err?.message || "امکان خواندن مستقیم این صفحه وجود نداشت.";
  }

  const overrideTitle = String(input.overrideTitle || "").trim();
  const rawOverridePrice = Number(input.overridePrice || 0);
  const overrideCurrency =
    extracted?.sourceCurrency && extracted.sourceCurrency !== "UNKNOWN"
      ? extracted.sourceCurrency
      : getDefaultSourceCurrency(url);
  const overridePrice =
    Number.isFinite(rawOverridePrice) && rawOverridePrice > 0
      ? overrideCurrency === "TOMAN"
        ? Math.round(rawOverridePrice)
        : Math.round(rawOverridePrice * 100) / 100
      : 0;

  if (!extracted && overrideTitle.length >= 3) {
    extractionSource = "MANUAL_FALLBACK";
    extracted = {
      sourceUrl: url,
      sourceTitle: overrideTitle.slice(0, 180),
      sourceCategory: String(input.categoryHint || "کالای دیجیتال").slice(0, 80),
      sourcePrice: overridePrice,
      sourceCurrency: overridePrice > 0 ? overrideCurrency : "UNKNOWN",
      sourceImage: "",
      sourceRank: 1,
      sourceSalesBadge: "ورود با لینک مستقیم",
      sourceSpecs: [],
    };
  }

  if (!extracted) {
    const err = new Error(
      fetchError
        ? `خواندن خودکار لینک با محدودیت سایت مقصد روبه‌رو شد (${fetchError}). لطفاً عنوان کالا را در همین بخش وارد کنید تا لینک و مشخصات ثبت شوند.`
        : "اطلاعات محصول در این صفحه شناسایی نشد. عنوان محصول را به‌صورت دستی وارد کنید."
    );
    (err as any).statusCode = 422;
    (err as any).blockedByAntiBot = true;
    throw err;
  }

  if (overrideTitle.length >= 3) extracted.sourceTitle = overrideTitle.slice(0, 180);
  if (overridePrice > 0) {
    extracted.sourcePrice = overridePrice;
    extracted.sourceCurrency = overrideCurrency;
  }
  if (input.categoryHint) extracted.sourceCategory = input.categoryHint.slice(0, 80);

  const match = matchFindingAgainstSuppliers({
    sourceTitle: extracted.sourceTitle,
    sourceCategory: extracted.sourceCategory,
    sourcePrice: extracted.sourcePrice,
    sourceCurrency: extracted.sourceCurrency,
  });

  const existing = CommerceDB.getWatchlistFindingBySourceUrl(target.id, extracted.sourceUrl) as WatchlistFinding | null;
  let savedFinding = CommerceDB.upsertWatchlistFinding({
    id: existing?.id || `wf_url_${crypto.randomUUID().slice(0, 10)}`,
    targetId: target.id,
    targetName: target.name,
    sourceUrl: extracted.sourceUrl,
    sourceTitle: extracted.sourceTitle,
    sourceCategory: extracted.sourceCategory,
    sourcePrice: extracted.sourcePrice,
    sourceCurrency: extracted.sourceCurrency || "UNKNOWN",
    sourceImage: extracted.sourceImage,
    sourceRank: 1,
    sourceSalesBadge: extracted.sourceSalesBadge,
    sourceSpecs: extracted.sourceSpecs,
    matchStatus: match.matchStatus,
    matchedSuppliers: match.matchedSuppliers,
    supplierCount: match.supplierCount,
    bestSupplierCost: match.bestSupplierCost,
    totalSupplierStock: match.totalSupplierStock,
    importStatus: existing?.importStatus || "PENDING",
    importedProductId: existing?.importedProductId || null,
    rewrittenDraft: existing?.rewrittenDraft || null,
    discoveredAt: existing?.discoveredAt || new Date().toISOString(),
  }) as WatchlistFinding;

  CommerceDB.recordWatchlistSnapshot({
    findingId: savedFinding.id,
    productKey: normalizeTextForMatch(extracted.sourceTitle),
    targetId: target.id,
    targetName: target.name,
    sourceTitle: extracted.sourceTitle,
    sourceCategory: extracted.sourceCategory,
    sourceUrl: extracted.sourceUrl,
    sourcePrice: extracted.sourcePrice,
    sourceCurrency: extracted.sourceCurrency || "UNKNOWN",
    sourceRank: 1,
    sourceAvailability: extracted.sourceAvailability || "UNKNOWN",
    sourceStock: extracted.sourceStock ?? null,
    sourceSalesBadge: extracted.sourceSalesBadge,
  });

  let autoRewritten = false;
  if (input.autoRewrite && process.env.GEMINI_API_KEY) {
    try {
      const rw = await rewriteFindingWithGemini(savedFinding.id);
      savedFinding = rw.finding;
      autoRewritten = true;
    } catch {
      // Non-fatal: user can still rewrite or edit manually in drawer
    }
  }

  const advice = buildSimilarProductAdvice(savedFinding);
  return {
    finding: { ...savedFinding, similarStrategyAdvice: advice },
    similarStrategyAdvice: advice,
    autoRewritten,
    extractionSource,
  };
}

/**
 * Creates a procurement follow-up ManualTask targeting the supplier that already carries a similar product.
 */
export function requestSimilarSupplierSourcing(input: {
  findingId: string;
  supplierId?: string;
  note?: string;
  actorUsername?: string;
}): { task: ManualTask; supplier: WatchlistSupplierMatch } {
  const finding = CommerceDB.getWatchlistFinding(input.findingId) as WatchlistFinding | null;
  if (!finding) {
    const err = new Error("آیتم دیده‌بان یافت نشد.");
    (err as any).statusCode = 404;
    throw err;
  }
  const suppliers = finding.matchedSuppliers || [];
  const chosen =
    (input.supplierId && suppliers.find((s) => s.supplierId === input.supplierId)) || suppliers[0];
  if (!chosen) {
    const err = new Error("برای این آیتم هیچ تأمین‌کننده مشابهی جهت استعلام ثبت نشده است.");
    (err as any).statusCode = 400;
    throw err;
  }

  const task: ManualTask = {
    id: `task_sourcing_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    title: `استعلام مدل دقیق «${finding.sourceTitle.slice(0, 60)}» از ${chosen.supplierName}`,
    category: "SUPPLIER_CALL",
    priority: "HIGH",
    status: "PENDING",
    amount: chosen.purchasePrice || finding.sourcePrice || 0,
    description: `در بررسی محصولات مشابه (${Math.round(chosen.similarityScore * 100)}٪ شباهت با «${chosen.productName}»)، این تأمین‌کننده بهترین گزینه برای استعلام موجودی مدل دقیق است. ${input.note ? `توضیح: ${input.note}` : ""}`,
    actionRequired: `تماس یا پیام با ${chosen.supplierName}${chosen.phone ? ` (${chosen.phone})` : ""} جهت استعلام موجودی و قیمت عمده مدل دقیق یا تایید جایگزین فنی.`,
    templateText: `سلام؛ برای مدل «${finding.sourceTitle}» (مشابه ${chosen.productName} در لیست شما) موجودی، گارانتی و قیمت همکاری روی تعداد چقدر است؟`,
    metadata: {
      supplierName: chosen.supplierName,
      supplierPhone: chosen.phone || "",
      platform: "PHONE",
    },
    createdAt: new Date().toISOString(),
  };

  CommerceDB.saveManualTask(task);
  CommerceDB.addDecisionLog({
    id: `log_sourcing_${Date.now()}`,
    timestamp: "هم‌اکنون",
    eventTrigger: `درخواست استعلام تأمین‌کننده مشابه: ${finding.sourceTitle}`,
    decisionTaken: `ایجاد کار پیگیری برای ${chosen.supplierName}`,
    reason: `شباهت ${Math.round(chosen.similarityScore * 100)}٪ با «${chosen.productName}» توسط ${input.actorUsername || "اپراتور"}`,
    evidence: [
      `کالای مرجع: ${finding.sourceTitle}`,
      `کالای مشابه تأمین‌کننده: ${chosen.productName}`,
      `قیمت مرجع: ${finding.sourcePrice.toLocaleString()} تومان | خرید مشابه: ${chosen.purchasePrice.toLocaleString()} تومان`,
    ],
    ruleMatched: "Similar Product Sourcing Workflow",
    status: "APPROVED_BY_OPERATOR",
    outcome: `وظیفه استعلام در صف کارهای تأمین ثبت شد.`,
  });

  return { task, supplier: chosen };
}

/**
 * Toggles or configures per-product auto-surge behavior:
 * 'REQUIRE_APPROVAL' -> sends suggested Price & Ad Budget increases to Human Approval Queue.
 * 'AUTO_APPLY' -> executes approved-range Price & Ad Budget boosts automatically without stopping.
 */
export function updateProductAutoSurgePolicy(input: {
  productId: string;
  autoSurgeMode?: "REQUIRE_APPROVAL" | "AUTO_APPLY";
  adBudgetDaily?: number;
  autoSurgeMaxPricePercent?: number;
  autoSurgeMaxAdPercent?: number;
  actorUsername?: string;
}): CanonicalProduct {
  const existing = CommerceDB.getProductById(input.productId);
  if (!existing) {
    const err = new Error("محصول یافت نشد.");
    (err as any).statusCode = 404;
    throw err;
  }

  const nextMode =
    input.autoSurgeMode === "AUTO_APPLY"
      ? "AUTO_APPLY"
      : input.autoSurgeMode === "REQUIRE_APPROVAL"
      ? "REQUIRE_APPROVAL"
      : existing.autoSurgeMode || "REQUIRE_APPROVAL";

  const nextAdBudget =
    input.adBudgetDaily !== undefined
      ? Math.max(0, Math.round(Number(input.adBudgetDaily || 0)))
      : existing.adBudgetDaily ?? 500_000;

  const nextMaxPricePct =
    input.autoSurgeMaxPricePercent !== undefined
      ? Math.max(1, Math.min(50, Math.round(Number(input.autoSurgeMaxPricePercent))))
      : existing.autoSurgeMaxPricePercent ?? 15;

  const nextMaxAdPct =
    input.autoSurgeMaxAdPercent !== undefined
      ? Math.max(5, Math.min(100, Math.round(Number(input.autoSurgeMaxAdPercent))))
      : existing.autoSurgeMaxAdPercent ?? 35;

  const updated: CanonicalProduct = {
    ...existing,
    autoSurgeMode: nextMode,
    adBudgetDaily: nextAdBudget,
    autoSurgeMaxPricePercent: nextMaxPricePct,
    autoSurgeMaxAdPercent: nextMaxAdPct,
    updatedAt: new Date().toISOString(),
  };

  CommerceDB.saveProduct(updated);
  CommerceDB.addDecisionLog({
    id: `log_policy_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    timestamp: "هم‌اکنون",
    eventTrigger: `تغییر سیاست افزایش خودکار قیمت و بودجه تبلیغ: ${updated.title}`,
    decisionTaken:
      nextMode === "AUTO_APPLY"
        ? `حالت خودکار بدون نیاز به تأیید فعال شد (سقف قیمت ${nextMaxPricePct}٪ / بودجه ${nextMaxAdPct}٪)`
        : "حالت نیازمند تأیید انسانی در صف ناظر فعال شد",
    reason: `بروزرسانی توسط ${input.actorUsername || "مدیر سیستم"}`,
    evidence: [
      `قیمت فعلی: ${updated.retailPrice.toLocaleString()} تومان`,
      `بودجه تبلیغ روزانه: ${(updated.adBudgetDaily || 0).toLocaleString()} تومان`,
    ],
    ruleMatched: "Per-Product Auto-Surge Governance",
    status: "RULE_CREATED",
    outcome: `سیاست محصول بین دو حالت به‌روزرسانی و ذخیره شد.`,
  });

  return updated;
}

/**
 * Evaluates a competitor stock-out, competitor price spike, or demand spike signal for a product
 * and proposes or auto-applies a coordinated Retail Price + Daily Ad Budget boost.
 */
export function evaluatePriceAndAdSurgeOpportunity(input: {
  productId: string;
  signalType: "COMPETITOR_OUT_OF_STOCK" | "COMPETITOR_PRICE_SPIKE" | "DEMAND_SPIKE";
  competitorPrice?: number;
  watchlistFindingId?: string;
  note?: string;
  actorUsername?: string;
}): {
  executionMode: "AUTO_APPLIED" | "QUEUED_FOR_APPROVAL";
  product: CanonicalProduct;
  approvalItem: ApprovalItem | null;
  proposedRetailPrice: number;
  proposedAdBudgetDaily: number;
  priceIncreasePercent: number;
  adIncreasePercent: number;
} {
  const existing = CommerceDB.getProductById(input.productId);
  if (!existing) {
    const err = new Error("محصول یافت نشد.");
    (err as any).statusCode = 404;
    throw err;
  }

  const maxPricePct = Math.max(1, Math.min(50, existing.autoSurgeMaxPricePercent ?? 15));
  const maxAdPct = Math.max(5, Math.min(100, existing.autoSurgeMaxAdPercent ?? 35));
  const mode = existing.autoSurgeMode || "REQUIRE_APPROVAL";

  const currentPrice = Math.max(10000, Math.round(existing.retailPrice));
  const currentAdBudget = Math.max(0, Math.round(existing.adBudgetDaily ?? 500_000));
  const baseAdForCalc = currentAdBudget > 0 ? currentAdBudget : 500_000;

  let pricePct = 7;
  let adPct = 25;
  let signalTitle = "رشد تقاضای بازار";

  if (input.signalType === "COMPETITOR_OUT_OF_STOCK") {
    pricePct = Math.min(maxPricePct, 9);
    adPct = Math.min(maxAdPct, 30);
    signalTitle = "اتمام موجودی رقیب مرجع";
  } else if (input.signalType === "COMPETITOR_PRICE_SPIKE") {
    signalTitle = "افزایش قیمت در سایت رقیب";
    if (input.competitorPrice && input.competitorPrice > currentPrice * 1.04) {
      const gapPct = Math.round(((input.competitorPrice * 0.96 - currentPrice) / currentPrice) * 100);
      pricePct = Math.max(4, Math.min(maxPricePct, gapPct));
    } else {
      pricePct = Math.min(maxPricePct, 8);
    }
    adPct = Math.min(maxAdPct, 20);
  } else {
    pricePct = Math.min(maxPricePct, 6);
    adPct = Math.min(maxAdPct, 25);
  }

  const proposedRetailPrice = Math.round((currentPrice * (1 + pricePct / 100)) / 1000) * 1000;
  const proposedAdBudgetDaily = Math.round((baseAdForCalc * (1 + adPct / 100)) / 10000) * 10000;

  const evidence = [
    `سیگنال تشخیصی: ${signalTitle}${input.note ? ` (${input.note})` : ""}`,
    `قیمت فعلی گُردیه: ${currentPrice.toLocaleString()} تومان → پیشنهادی: ${proposedRetailPrice.toLocaleString()} تومان (+${pricePct}٪)`,
    `بودجه تبلیغ روزانه: ${currentAdBudget.toLocaleString()} تومان → پیشنهادی: ${proposedAdBudgetDaily.toLocaleString()} تومان (+${adPct}٪)`,
    input.competitorPrice ? `قیمت مرجع رقیب: ${Math.round(input.competitorPrice).toLocaleString()} تومان` : "منبع سیگنال: پایش وضعیت رقابت",
  ];

  const withinCaps = pricePct <= maxPricePct && adPct <= maxAdPct;

  if (mode === "AUTO_APPLY" && withinCaps) {
    const updatedProduct: CanonicalProduct = {
      ...existing,
      retailPrice: proposedRetailPrice,
      adBudgetDaily: proposedAdBudgetDaily,
      updatedAt: new Date().toISOString(),
    };
    CommerceDB.saveProduct(updatedProduct);

    CommerceDB.addDecisionLog({
      id: `log_surge_auto_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: "هم‌اکنون",
      eventTrigger: `افزایش خودکار قیمت و بودجه تبلیغ (${signalTitle}): ${existing.title}`,
      decisionTaken: `اعمال خودکار بدون نیاز به تأیید: قیمت ${proposedRetailPrice.toLocaleString()} تومان (+${pricePct}٪) | بودجه تبلیغ ${proposedAdBudgetDaily.toLocaleString()} تومان (+${adPct}٪)`,
      reason: "این کالا در حالت «افزایش خودکار بدون تأیید (AUTO_APPLY)» قرار دارد و درصد افزایش در سقف مجاز بود.",
      evidence,
      ruleMatched: `Auto-Surge Cap (${maxPricePct}% price / ${maxAdPct}% ad)`,
      status: "AUTO_APPLIED",
      outcome: "قیمت جدید و بودجه تبلیغ فوراً در کاتالوگ ثبت شد.",
    });

    return {
      executionMode: "AUTO_APPLIED",
      product: updatedProduct,
      approvalItem: null,
      proposedRetailPrice,
      proposedAdBudgetDaily,
      priceIncreasePercent: pricePct,
      adIncreasePercent: adPct,
    };
  }

  const approvalItem: ApprovalItem = {
    id: `appr_surge_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    priority: input.signalType === "COMPETITOR_OUT_OF_STOCK" ? "HIGH" : "RECOMMENDED",
    productTitle: existing.title,
    productId: existing.id,
    actionType: `افزایش قیمت (+${pricePct}٪) و بودجه تبلیغ (+${adPct}٪)`,
    reason: `به دلیل «${signalTitle}»، افزایش هماهنگ قیمت و بودجه تبلیغ پیشنهاد شد تا سهم بازار و حاشیه سود افزایش یابد.`,
    evidence,
    expectedImpact: `حاشیه سود بیشتر روی هر فروش و جذب مشتریان رقیب بدون افت نرخ تبدیل`,
    riskScore: Math.min(80, Math.max(15, pricePct * 3)),
    currentValue: `قیمت: ${currentPrice.toLocaleString()} ت | تبلیغ: ${currentAdBudget.toLocaleString()} ت/روز`,
    proposedValue: `قیمت: ${proposedRetailPrice.toLocaleString()} ت | تبلیغ: ${proposedAdBudgetDaily.toLocaleString()} ت/روز`,
    status: "PENDING",
    createdAt: "هم‌اکنون",
    ruleRefId: "PRICE_AND_AD_SURGE_POLICY",
    category: "PRICING",
    payload: {
      kind: "PRICE_AND_AD_SURGE",
      productId: existing.id,
      previousRetailPrice: currentPrice,
      proposedRetailPrice,
      previousAdBudgetDaily: currentAdBudget,
      proposedAdBudgetDaily,
      competitorSignal: input.signalType,
      watchlistFindingId: input.watchlistFindingId,
    },
  };

  CommerceDB.createApproval(approvalItem);
  CommerceDB.addDecisionLog({
    id: `log_surge_q_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    timestamp: "هم‌اکنون",
    eventTrigger: `ارسال پیشنهاد افزایش قیمت و تبلیغ به صف ناظر: ${existing.title}`,
    decisionTaken: `ایجاد درخواست تأیید انسانی (${approvalItem.id})`,
    reason: "این کالا در حالت «نیازمند تأیید کاربر انسانی» است؛ تا قبل از تأیید مدیر هیچ تغییری روی قیمت یا بودجه تبلیغ اعمال نمی‌شود.",
    evidence,
    ruleMatched: "Human-In-The-Loop Surge Approval",
    status: "RULE_CREATED",
    outcome: "در صف تأیید ناظر برای تایید، ویرایش یا رد ثبت شد.",
  });

  return {
    executionMode: "QUEUED_FOR_APPROVAL",
    product: existing,
    approvalItem,
    proposedRetailPrice,
    proposedAdBudgetDaily,
    priceIncreasePercent: pricePct,
    adIncreasePercent: adPct,
  };
}

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;

export function startWatchlistSchedulerLoop(intervalMs = 60_000): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      const targets = CommerceDB.listWatchlistTargets() as WatchlistTarget[];
      const nowMs = Date.now();
      for (const target of targets) {
        if (!target.enabled) continue;
        const nextMs = target.nextRunAt ? Date.parse(target.nextRunAt) : 0;
        if (!nextMs || nextMs <= nowMs) {
          try {
            await scanWatchlistTarget(target.id, "SCHEDULED");
          } catch (err: any) {
            console.warn(`[WatchlistScheduler] Failed target ${target.name}:`, err?.message || err);
          }
        }
      }
    } catch (err: any) {
      console.warn("[WatchlistScheduler] Tick error:", err?.message || err);
    } finally {
      schedulerRunning = false;
    }
  }, Math.max(15_000, intervalMs));
  schedulerTimer.unref?.();
}

export function stopWatchlistSchedulerLoop(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
