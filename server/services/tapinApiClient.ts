/**
 * Server-only Tapin v2 API client.
 *
 * The documented endpoints and request bodies are defined by Tapin's public v2 docs.
 * Authentication for these v2 endpoints is intentionally configurable: do not infer
 * the v4 Tipax OAuth/JWT header contract for v2. The client fails closed until an
 * operator supplies the exact header name/prefix confirmed for their Tapin account.
 *
 * Mutation requests are never retried automatically. A network timeout after an
 * order-registration request has an unknown outcome and must be reconciled before
 * another registration is attempted.
 */

export const TAPIN_V2_BASE_URL = "https://api.tapin.ir";
export const TAPIN_V2_ENDPOINTS = {
  checkPrice: "/api/v2/public/order/post/check-price/",
  registerOrder: "/api/v2/public/order/post/register/",
  changeStatus: "/api/v2/public/order/post/change-status/",
  getBulkStatus: "/api/v2/public/order/post/get-status/bulk/",
  shopDetail: "/api/v2/public/shop/detail/",
} as const;

export type TapinApiOptions = {
  baseUrl?: string;
  token?: string;
  authHeaderName?: string;
  authHeaderPrefix?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type TapinApiEnvelope<T> = {
  returns: { status: number; message?: string };
  entries: T;
};

export class TapinApiError extends Error {
  readonly httpStatus: number | null;
  readonly providerStatus: number | null;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: { httpStatus?: number | null; providerStatus?: number | null; retryable?: boolean } = {}
  ) {
    super(message);
    this.name = "TapinApiError";
    this.httpStatus = options.httpStatus ?? null;
    this.providerStatus = options.providerStatus ?? null;
    this.retryable = options.retryable ?? false;
  }
}

function cleanMessage(value: unknown): string {
  return String(value || "")
    .replace(/[\r\n\u0000-\u001f]+/g, " ")
    .trim()
    .slice(0, 180);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TapinApiError("ساختار پاسخ تاپین معتبر نیست.");
  }
  return value as Record<string, unknown>;
}

function requireNonEmptyString(value: unknown, label: string, maxLength = 180): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new TapinApiError(`${label} معتبر نیست.`);
  }
  return value.trim();
}

function assertBodySize(body: string): void {
  if (Buffer.byteLength(body, "utf8") > 512 * 1024) {
    throw new TapinApiError("حجم درخواست تاپین از حد مجاز داخلی بیشتر است.");
  }
}

export class TapinApiClient {
  private readonly baseUrl: URL;
  private readonly token: string;
  private readonly authHeaderName: string;
  private readonly authHeaderPrefix: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: TapinApiOptions = {}) {
    const rawBaseUrl = options.baseUrl || TAPIN_V2_BASE_URL;
    let baseUrl: URL;
    try {
      baseUrl = new URL(rawBaseUrl);
    } catch {
      throw new Error("TAPIN_API_BASE_URL باید یک URL معتبر باشد.");
    }
    if (
      baseUrl.protocol !== "https:" ||
      baseUrl.username ||
      baseUrl.password ||
      baseUrl.search ||
      baseUrl.hash ||
      baseUrl.pathname !== "/"
    ) {
      throw new Error("آدرس پایه تاپین باید یک origin ساده و امن HTTPS باشد.");
    }
    this.baseUrl = baseUrl;

    this.token = String(options.token || "").trim();
    this.authHeaderName = String(options.authHeaderName || "").trim();
    this.authHeaderPrefix = String(options.authHeaderPrefix || "");
    this.timeoutMs = Number(options.timeoutMs ?? 15000);
    this.fetchImpl = options.fetchImpl || globalThis.fetch;

    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1000 || this.timeoutMs > 60000) {
      throw new Error("TAPIN_API_TIMEOUT_MS باید بین ۱۰۰۰ تا ۶۰۰۰۰ میلی‌ثانیه باشد.");
    }
    if (this.token.length > 8192 || /[\r\n]/.test(this.token)) {
      throw new Error("مقدار توکن تاپین معتبر نیست.");
    }
    if (
      this.authHeaderName &&
      (!/^[A-Za-z0-9-]{1,64}$/.test(this.authHeaderName) ||
        /^(host|content-length|connection|transfer-encoding)$/i.test(this.authHeaderName))
    ) {
      throw new Error("نام Header احراز هویت تاپین معتبر یا مجاز نیست.");
    }
    if (this.authHeaderPrefix.length > 32 || /[\r\n]/.test(this.authHeaderPrefix)) {
      throw new Error("پیشوند Header احراز هویت تاپین معتبر نیست.");
    }
    if ((this.token && !this.authHeaderName) || (!this.token && this.authHeaderName)) {
      // Do not guess whether this account expects Authorization, Jwt, Bearer, or another header.
      // An empty token or a header-only configuration cannot reach Tapin.
    }
  }

  get isConfigured(): boolean {
    return Boolean(this.token && this.authHeaderName);
  }

  private buildHeaders(): Headers {
    if (!this.isConfigured) {
      throw new TapinApiError(
        "اتصال API نسخه ۲ تاپین پیکربندی نشده است؛ توکن و نام/قالب Header تأییدشده باید فقط در تنظیمات امن سرور ثبت شوند."
      );
    }
    const headers = new Headers({
      Accept: "application/json",
      "Content-Type": "application/json",
    });
    headers.set(this.authHeaderName, `${this.authHeaderPrefix}${this.token}`);
    return headers;
  }

  private async post<T>(path: string, payload: Record<string, unknown>): Promise<TapinApiEnvelope<T>> {
    const body = JSON.stringify(payload);
    assertBodySize(body);
    const headers = this.buildHeaders();

    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, this.baseUrl), {
        method: "POST",
        headers,
        body,
        // No retry: registration/status mutations may have succeeded upstream before a timeout.
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new TapinApiError(
        "ارتباط با تاپین برقرار نشد یا مهلت پاسخ به پایان رسید؛ نتیجه عملیات نامشخص است و درخواست ثبت سفارش نباید خودکار تکرار شود.",
        { retryable: false }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = asRecord(JSON.parse(await response.text()));
    } catch (error) {
      if (error instanceof TapinApiError) throw error;
      throw new TapinApiError("پاسخ تاپین JSON معتبر نیست.", { httpStatus: response.status });
    }

    const returns = parsed.returns && typeof parsed.returns === "object"
      ? parsed.returns as Record<string, unknown>
      : {};
    const providerStatus = Number(returns.status);
    const providerMessage = cleanMessage(returns.message);

    if (!response.ok) {
      throw new TapinApiError(
        providerMessage || `درخواست تاپین با HTTP ${response.status} ناموفق بود.`,
        { httpStatus: response.status, providerStatus: Number.isFinite(providerStatus) ? providerStatus : null }
      );
    }
    if (!Number.isFinite(providerStatus) || ![0, 200, 201].includes(providerStatus)) {
      throw new TapinApiError(
        providerMessage || "تاپین درخواست را نپذیرفت.",
        { httpStatus: response.status, providerStatus: Number.isFinite(providerStatus) ? providerStatus : null }
      );
    }

    const entries = parsed.entries;
    if (!entries || typeof entries !== "object") {
      throw new TapinApiError("تاپین نتیجه موفق اعلام کرد اما entries معتبر برنگرداند.", {
        httpStatus: response.status,
        providerStatus,
      });
    }
    return {
      returns: { status: providerStatus, ...(providerMessage ? { message: providerMessage } : {}) },
      entries: entries as T,
    };
  }

  checkPrice(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.checkPrice, payload);
  }

  registerOrder(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    requireNonEmptyString(payload.manual_id, "شناسه یکتای داخلی سفارش تاپین", 120);
    const products = payload.products;
    if (!Array.isArray(products) || products.length === 0) {
      throw new TapinApiError("برای ثبت سفارش تاپین، حداقل یک محصول لازم است.");
    }
    // This is a mutating upstream call. Never retry automatically after timeout or transport failure.
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.registerOrder, payload);
  }

  changeStatus(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    if (!Number.isSafeInteger(Number(payload.order_id)) || !Number.isSafeInteger(Number(payload.status))) {
      throw new TapinApiError("شناسه مرسوله و وضعیت در درخواست تغییر وضعیت تاپین باید عدد صحیح باشند.");
    }
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.changeStatus, payload);
  }

  getBulkStatus(shopId: string, orders: Array<{ id: string }>) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    if (!Array.isArray(orders) || orders.length === 0 || orders.length > 100) {
      throw new TapinApiError("برای دریافت گروهی وضعیت، بین ۱ تا ۱۰۰ شناسه مرسوله لازم است.");
    }
    const safeOrders = orders.map((order) => ({
      id: requireNonEmptyString(order?.id, "شناسه مرسوله", 120),
    }));
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.getBulkStatus, {
      shop_id: shopId,
      orders: safeOrders,
    });
  }

  getShopDetail(shopId: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.shopDetail, { shop_id: shopId });
  }
}

/**
 * The shop-detail endpoint documents both the numeric code and a display label.
 * The general API index and endpoint-specific page disagree about the active
 * numeric code; require the explicit endpoint response label plus documented
 * shop-detail code=1 so an ambiguous response never enables the account.
 */
export function isTapinShopDetailActive(shop: Record<string, unknown>): boolean {
  const status = Number(shop.status);
  const display = String(shop.status_display || "")
    .replace(/[\u200c\u200f\u202a-\u202e]/g, "")
    .trim();
  return status === 1 && display === "فعال";
}

export function createTapinApiClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = globalThis.fetch
): TapinApiClient {
  return new TapinApiClient({
    baseUrl: env.TAPIN_API_BASE_URL || TAPIN_V2_BASE_URL,
    token: env.TAPIN_API_TOKEN,
    authHeaderName: env.TAPIN_API_AUTH_HEADER_NAME,
    authHeaderPrefix: env.TAPIN_API_AUTH_HEADER_PREFIX,
    timeoutMs: env.TAPIN_API_TIMEOUT_MS ? Number(env.TAPIN_API_TIMEOUT_MS) : 15000,
    fetchImpl,
  });
}
