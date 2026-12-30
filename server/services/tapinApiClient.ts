/**
 * Server-only Tapin v2 API client.
 *
 * The current official Tapin docs use api.tapin.ir/api/v2/public/... and require the
 * raw web-service token in the Authorization header (no Bearer/JWT prefix).
 * Mutating requests are never retried: after a timeout their upstream outcome is unknown.
 */

export const TAPIN_V2_BASE_URL = "https://api.tapin.ir";
export const TAPIN_V2_ENDPOINTS = {
  checkPrice: "/api/v2/public/order/post/check-price/",
  registerOrder: "/api/v2/public/order/post/register/",
  changeStatus: "/api/v2/public/order/post/change-status/",
  changeStatusBulk: "/api/v2/public/order/post/change-status/bulk/",
  getBulkStatus: "/api/v2/public/order/post/get-status/bulk/",
  orderDetail: "/api/v2/public/order/post/detail/",
  orderLabel: "/api/v2/public/order/post/detail/label/",
  invoiceHtml: "/api/v2/public/order/post/detail/html/",
  barcodeHtml: "/api/v2/public/order/post/barcode/html/",
  packingBoxes: "/api/v2/public/order/post/packing-box/",
  provinceTree: "/api/v2/public/state/tree/",
  shopList: "/api/v2/public/shop/list/",
  shopDetail: "/api/v2/public/shop/detail/",
  shopCredit: "/api/v2/public/transaction/credit/",
} as const;

/** Tapin v4 Tipax contract. Kept separate from the v2 Post API paths and payloads. */
export const TAPIN_TIPAX_V4_ENDPOINTS = {
  orderOptions: "/api/v4/tipax/public/user/order/options/",
  provinceFilter: "/api/v4/location/public/all/province/filter/",
  cityFilter: "/api/v4/location/public/all/city/filter/",
  checkPrice: "/api/v4/tipax/public/user/order/check-price/",
  registerOrder: "/api/v4/tipax/public/user/order/register/",
  readyToSend: "/api/v4/tipax/public/user/order/change-status/ready-to-send/",
  cancelOrder: "/api/v4/tipax/public/user/order/change-status/cancel",
  filterOrders: "/api/v4/tipax/public/user/order/filter/",
  statusBulk: "/api/v4/tipax/public/user/order/get-status/bulk/",
  fullDetail: "/api/v4/tipax/public/user/order/full-detail/",
  parcelLabel: "/api/v4/tipax/public/all/order/parcel/label/{raw_hash}",
} as const;

function isAllowedTapinBaseUrl(url: URL): boolean {
  const isOfficialTapinHttps =
    url.protocol === "https:" &&
    url.hostname === "api.tapin.ir" &&
    (url.port === "" || url.port === "443");
  const isTestLoopbackHttp =
    process.env.NODE_ENV === "test" &&
    url.protocol === "http:" &&
    url.hostname === "127.0.0.1";
  return isOfficialTapinHttps || isTestLoopbackHttp;
}

let tapinRequestGuard: (() => Promise<void>) | null = null;

/** Install a server-side policy guard for every Tapin API request. */
export function setTapinRequestGuard(guard?: (() => Promise<void>) | null): void {
  tapinRequestGuard = guard || null;
}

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

function parseEnvelope<T>(responseStatus: number, responseOk: boolean, text: string): TapinApiEnvelope<T> {
  let parsed: Record<string, unknown>;
  try {
    parsed = asRecord(JSON.parse(text));
  } catch (error) {
    if (error instanceof TapinApiError) throw error;
    throw new TapinApiError("پاسخ تاپین JSON معتبر نیست.", { httpStatus: responseStatus });
  }
  const returns = parsed.returns && typeof parsed.returns === "object"
    ? parsed.returns as Record<string, unknown>
    : {};
  const providerStatus = Number(returns.status);
  const providerMessage = cleanMessage(returns.message);

  if (!responseOk) {
    throw new TapinApiError(
      providerMessage || `درخواست تاپین با HTTP ${responseStatus} ناموفق بود.`,
      { httpStatus: responseStatus, providerStatus: Number.isFinite(providerStatus) ? providerStatus : null }
    );
  }
  if (!Number.isFinite(providerStatus) || ![0, 20, 21, 200, 201].includes(providerStatus)) {
    throw new TapinApiError(
      providerMessage || "تاپین درخواست را نپذیرفت.",
      { httpStatus: responseStatus, providerStatus: Number.isFinite(providerStatus) ? providerStatus : null }
    );
  }
  const entries = parsed.entries;
  if (entries === undefined || entries === null) {
    throw new TapinApiError("تاپین نتیجه موفق اعلام کرد اما entries برنگرداند.", {
      httpStatus: responseStatus,
      providerStatus,
    });
  }
  return {
    returns: { status: providerStatus, ...(providerMessage ? { message: providerMessage } : {}) },
    entries: entries as T,
  };
}

export type TapinProvince = {
  code: number;
  title: string;
  cities: Array<{ code: number; title: string }>;
};

export type TapinPackingBox = {
  pk: number;
  length: number;
  width: number;
  height: number;
  title: string;
};

export type TapinQuoteEntries = {
  send_price: number;
  send_price_tax?: number;
  service_price?: number;
  service_price_tax?: number;
  post_service_price?: number;
  post_service_price_tax?: number;
  sms_price?: number;
  sms_price_tax?: number;
  logistic_price?: number;
  logistic_price_tax?: number;
  post_pickup_price?: number;
  post_pickup_price_tax?: number;
  tapin_pickup_price?: number;
  tapin_pickup_price_tax?: number;
  kiosk_price?: number;
  kiosk_price_tax?: number;
  total_send_price?: number;
  total_service_price?: number;
  total_price: number;
  total_send_price_discount?: number;
  total_weight: number;
  [key: string]: unknown;
};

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
      !isAllowedTapinBaseUrl(baseUrl) ||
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
    // Tapin's current documentation explicitly specifies Authorization: YOUR_TOKEN.
    this.authHeaderName = String(options.authHeaderName || "Authorization").trim();
    this.authHeaderPrefix = String(options.authHeaderPrefix ?? "");
    this.timeoutMs = Number(options.timeoutMs ?? 15000);
    this.fetchImpl = options.fetchImpl || globalThis.fetch;

    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1000 || this.timeoutMs > 60000) {
      throw new Error("TAPIN_API_TIMEOUT_MS باید بین ۱۰۰۰ تا ۶۰۰۰۰ میلی‌ثانیه باشد.");
    }
    if (this.token.length > 8192 || /[\r\n]/.test(this.token)) {
      throw new Error("مقدار توکن تاپین معتبر نیست.");
    }
    if (
      !/^[A-Za-z0-9-]{1,64}$/.test(this.authHeaderName) ||
      /^(host|content-length|connection|transfer-encoding)$/i.test(this.authHeaderName)
    ) {
      throw new Error("نام Header احراز هویت تاپین معتبر یا مجاز نیست.");
    }
    if (this.authHeaderPrefix.length > 32 || /[\r\n]/.test(this.authHeaderPrefix)) {
      throw new Error("پیشوند Header احراز هویت تاپین معتبر نیست.");
    }
  }

  get isConfigured(): boolean {
    return Boolean(this.token);
  }

  private buildHeaders(): Headers {
    if (!this.isConfigured) {
      throw new TapinApiError(
        "توکن API تاپین در تنظیمات امن سرور ثبت نشده است؛ مقدار توکن را در TAPIN_API_TOKEN قرار بده."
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
    if (tapinRequestGuard) await tapinRequestGuard();
    const body = JSON.stringify(payload);
    assertBodySize(body);
    const headers = this.buildHeaders();

    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, this.baseUrl), {
        method: "POST",
        headers,
        body,
        // A timeout on a mutation has an unknown outcome; never retry automatically.
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new TapinApiError(
        "ارتباط با تاپین برقرار نشد یا مهلت پاسخ به پایان رسید؛ نتیجه عملیات نامشخص است و درخواست ثبت سفارش نباید خودکار تکرار شود.",
        { retryable: false }
      );
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new TapinApiError("خواندن پاسخ تاپین ناموفق بود؛ نتیجه عملیات ممکن است نامشخص باشد.", {
        httpStatus: response.status,
        retryable: false,
      });
    }
    if (Buffer.byteLength(text, "utf8") > 5 * 1024 * 1024) {
      throw new TapinApiError("حجم پاسخ تاپین از حد مجاز داخلی بیشتر است.", { httpStatus: response.status });
    }
    return parseEnvelope<T>(response.status, response.ok, text);
  }

  private async postHtml(path: string, payload: Record<string, unknown>): Promise<string> {
    if (tapinRequestGuard) await tapinRequestGuard();
    const body = JSON.stringify(payload);
    assertBodySize(body);
    const headers = this.buildHeaders();
    headers.set("Accept", "text/html, application/json");
    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, this.baseUrl), {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new TapinApiError(
        "دریافت HTML از تاپین ناموفق بود یا مهلت پاسخ به پایان رسید.",
        { retryable: false }
      );
    }
    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new TapinApiError("خواندن خروجی HTML تاپین ناموفق بود.", { httpStatus: response.status });
    }
    if (Buffer.byteLength(text, "utf8") > 5 * 1024 * 1024) {
      throw new TapinApiError("حجم HTML تاپین از حد مجاز داخلی بیشتر است.", { httpStatus: response.status });
    }
    if (!response.ok) {
      try {
        parseEnvelope<unknown>(response.status, false, text);
      } catch (error) {
        if (error instanceof TapinApiError) throw error;
      }
      throw new TapinApiError(`دریافت HTML تاپین با HTTP ${response.status} ناموفق بود.`, {
        httpStatus: response.status,
      });
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/html") || /^\s*</.test(text)) return text;
    const envelope = parseEnvelope<unknown>(response.status, response.ok, text);
    if (typeof envelope.entries === "string" && envelope.entries.trim()) return envelope.entries;
    if (envelope.entries && typeof envelope.entries === "object") {
      const html = (envelope.entries as Record<string, unknown>).html;
      if (typeof html === "string" && html.trim()) return html;
    }
    throw new TapinApiError("تاپین در پاسخ موفق، محتوای HTML برنگرداند.", {
      httpStatus: response.status,
      providerStatus: envelope.returns.status,
    });
  }

  checkPrice(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    for (const key of ["address", "first_name", "last_name", "mobile", "postal_code", "pay_type", "order_type", "box_id", "packet_type", "package_weight", "products"]) {
      if (payload[key] === undefined || payload[key] === null || payload[key] === "") {
        throw new TapinApiError(`فیلد ${key} برای استعلام نرخ تاپین الزامی است.`);
      }
    }
    if (!Array.isArray(payload.products) || payload.products.length < 1 || payload.products.length > 50) {
      throw new TapinApiError("برای استعلام نرخ تاپین باید بین ۱ تا ۵۰ قلم کالا ارسال شود.");
    }
    return this.post<TapinQuoteEntries>(TAPIN_V2_ENDPOINTS.checkPrice, payload);
  }

  registerOrder(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    requireNonEmptyString(payload.manual_id, "شناسه یکتای داخلی سفارش تاپین", 120);
    const registerType = Number(payload.register_type);
    if (![0, 1, 2].includes(registerType)) throw new TapinApiError("نوع ثبت سفارش تاپین معتبر نیست.");
    const products = payload.products;
    if (!Array.isArray(products) || products.length === 0 || products.length > 50) {
      throw new TapinApiError("برای ثبت سفارش تاپین باید بین ۱ تا ۵۰ قلم کالا وجود داشته باشد.");
    }
    for (const key of ["address", "city_code", "province_code", "first_name", "last_name", "mobile", "postal_code", "pay_type", "order_type", "packet_type", "box_id", "package_weight"]) {
      if (payload[key] === undefined || payload[key] === null || payload[key] === "") {
        throw new TapinApiError(`فیلد ${key} برای ثبت سفارش تاپین الزامی است.`);
      }
    }
    // Tapin returns the existing order when manual_id is repeated; no hidden retry is done.
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.registerOrder, payload);
  }

  changeStatus(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    if (!Number.isSafeInteger(Number(payload.order_id)) || ![1, 2, 3, 80].includes(Number(payload.status))) {
      throw new TapinApiError("شناسه سفارش یا وضعیت در درخواست تغییر وضعیت تاپین معتبر نیست.");
    }
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.changeStatus, payload);
  }

  getBulkStatus(shopId: string, orders: Array<{ id: string }>) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    if (!Array.isArray(orders) || orders.length === 0 || orders.length > 200) {
      throw new TapinApiError("برای دریافت گروهی وضعیت، بین ۱ تا ۲۰۰ شناسه مرسوله لازم است.");
    }
    const safeOrders = orders.map((order) => ({
      id: requireNonEmptyString(order?.id, "شناسه مرسوله", 120),
    }));
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.getBulkStatus, {
      shop_id: shopId,
      orders: safeOrders,
    });
  }

  getProvinceTree(): Promise<TapinProvince[]> {
    return this.post<unknown>(TAPIN_V2_ENDPOINTS.provinceTree, {}).then((result) => {
      if (!Array.isArray(result.entries) || result.entries.length > 100) {
        throw new TapinApiError("ساختار فهرست استان‌ها و شهرهای تاپین معتبر نیست.");
      }
      return result.entries.map((entry) => {
        const row = asRecord(entry);
        const code = Number(row.code);
        const title = requireNonEmptyString(row.title, "نام استان", 100);
        if (!Number.isSafeInteger(code) || code <= 0 || !Array.isArray(row.cities) || row.cities.length > 2000) {
          throw new TapinApiError("ساختار یکی از استان‌های تاپین معتبر نیست.");
        }
        const cities = row.cities.map((city) => {
          const item = asRecord(city);
          const cityCode = Number(item.code);
          if (!Number.isSafeInteger(cityCode) || cityCode <= 0) throw new TapinApiError("کد شهر تاپین معتبر نیست.");
          return { code: cityCode, title: requireNonEmptyString(item.title, "نام شهر", 120) };
        });
        return { code, title, cities };
      });
    });
  }

  /** Dynamic Tipax choices; do not use these identifiers in the v2 Post API. */
  getTipaxOrderOptions(shopId: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.orderOptions, { shop_id: shopId });
  }

  getTipaxProvinces() {
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.provinceFilter, {});
  }

  getTipaxCities(shopId: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.cityFilter, { shop_id: shopId });
  }

  checkTipaxPrice(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    for (const key of [
      "receiver_province_id", "receiver_city_id", "product_type_id", "packing_type_id",
      "payment_type", "service_type", "delivery_type", "pickup_type",
      "length", "width", "height", "package_weight", "products",
    ]) {
      if (payload[key] === undefined || payload[key] === null || payload[key] === "") {
        throw new TapinApiError(`فیلد ${key} برای استعلام قیمت تیپاکس الزامی است.`);
      }
    }
    for (const key of ["receiver_province_id", "receiver_city_id", "product_type_id", "packing_type_id", "payment_type", "service_type", "delivery_type", "pickup_type", "length", "width", "height", "package_weight"]) {
      const value = Number(payload[key]);
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new TapinApiError(`فیلد ${key} در استعلام تیپاکس باید عدد صحیح بزرگ‌تر از صفر باشد.`);
      }
    }
    if (!Array.isArray(payload.products) || payload.products.length < 1 || payload.products.length > 50) {
      throw new TapinApiError("برای استعلام تیپاکس باید بین ۱ تا ۵۰ قلم کالا ارسال شود.");
    }
    payload.products.forEach((value, index) => {
      const product = asRecord(value);
      for (const key of ["discount_per_count", "amount_per_count", "weight_per_count", "count"]) {
        const amount = Number(product[key]);
        if (!Number.isSafeInteger(amount) || amount < 0 || (key !== "discount_per_count" && amount === 0)) {
          throw new TapinApiError(`فیلد ${key} در قلم ${index + 1} تیپاکس معتبر نیست.`);
        }
      }
    });
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.checkPrice, payload);
  }

  registerTipaxOrder(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    requireNonEmptyString(payload.manual_id, "شناسه یکتای داخلی سفارش تیپاکس", 120);
    const registerType = Number(payload.register_type);
    if (![0, 2].includes(registerType)) throw new TapinApiError("نوع ثبت سفارش تیپاکس باید یکی از گزینه‌های مستندشده باشد.");
    for (const key of [
      "receiver_province_id", "receiver_city_id", "receiver_first_name", "receiver_last_name",
      "receiver_mobile", "receiver_address", "receiver_postal_code", "product_type_id",
      "packing_type_id", "payment_type", "service_type", "delivery_type", "pickup_type",
      "package_weight", "receiver_lat", "receiver_long", "length", "width", "height", "products",
    ]) {
      if (payload[key] === undefined || payload[key] === null || payload[key] === "") {
        throw new TapinApiError(`فیلد ${key} برای ثبت سفارش تیپاکس الزامی است.`);
      }
    }
    if (typeof payload.enable_label_privacy !== "boolean") {
      throw new TapinApiError("وضعیت خصوصی‌سازی فاکتور تیپاکس باید صریحاً مشخص شود.");
    }
    if (!Array.isArray(payload.products) || payload.products.length < 1 || payload.products.length > 50) {
      throw new TapinApiError("برای ثبت سفارش تیپاکس باید بین ۱ تا ۵۰ قلم کالا ارسال شود.");
    }
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.registerOrder, payload);
  }

  setTipaxOrderReadyToSend(shopId: string, orderUuid: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    requireNonEmptyString(orderUuid, "شناسه سفارش تیپاکس", 120);
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.readyToSend, {
      shop_id: shopId,
      order_uuid: orderUuid,
    });
  }

  cancelTipaxOrder(shopId: string, orderUuid: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    requireNonEmptyString(orderUuid, "شناسه سفارش تیپاکس", 120);
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.cancelOrder, {
      shop_id: shopId,
      order_uuid: orderUuid,
    });
  }

  filterTipaxOrders(payload: Record<string, unknown>) {
    requireNonEmptyString(payload.shop_id, "Shop ID", 100);
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.filterOrders, payload);
  }

  getTipaxStatusBulk(shopId: string, manualIds: string[] = [], barcodes: string[] = []) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    if (!Array.isArray(manualIds) || !Array.isArray(barcodes) ||
        manualIds.length > 200 || barcodes.length > 200 || manualIds.length + barcodes.length < 1) {
      throw new TapinApiError("برای دریافت وضعیت تیپاکس باید حداقل یک manual_id یا بارکد معتبر ارسال شود.");
    }
    const cleanManualIds = manualIds.map((id) => requireNonEmptyString(id, "شناسه دستی تیپاکس", 120));
    const cleanBarcodes = barcodes.map((code) => requireNonEmptyString(code, "بارکد تیپاکس", 120));
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.statusBulk, {
      shop_id: shopId,
      manual_ids: cleanManualIds,
      barcodes: cleanBarcodes,
    });
  }

  getTipaxFullDetail(shopId: string, orderUuid: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    requireNonEmptyString(orderUuid, "شناسه سفارش تیپاکس", 120);
    return this.post<Record<string, unknown>>(TAPIN_TIPAX_V4_ENDPOINTS.fullDetail, {
      shop_id: shopId,
      order_uuid: orderUuid,
    });
  }

  async getTipaxParcelLabel(rawHash: string): Promise<{ contentType: string; base64: string; bytes: number }> {
    const hash = requireNonEmptyString(rawHash, "Hash خام فاکتور تیپاکس", 128);
    if (!/^[a-f0-9]{64}$/i.test(hash)) throw new TapinApiError("hash_raw فاکتور تیپاکس معتبر نیست.");
    if (tapinRequestGuard) await tapinRequestGuard();
    const headers = this.buildHeaders();
    headers.set("Accept", "application/pdf, application/octet-stream, application/json");
    let response: Response;
    try {
      response = await this.fetchImpl(new URL(TAPIN_TIPAX_V4_ENDPOINTS.parcelLabel.replace("{raw_hash}", encodeURIComponent(hash)), this.baseUrl), {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new TapinApiError("دریافت لیبل تیپاکس برقرار نشد یا مهلت پاسخ به پایان رسید.", { retryable: false });
    }
    if (!response.ok) {
      const message = (await response.text().catch(() => "")).slice(0, 180);
      throw new TapinApiError(message || `دریافت لیبل تیپاکس با HTTP ${response.status} ناموفق بود.`, { httpStatus: response.status });
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
      throw new TapinApiError("حجم فایل لیبل تیپاکس خالی یا از حد مجاز داخلی بیشتر است.");
    }
    return {
      contentType: response.headers.get("content-type") || "application/octet-stream",
      base64: buffer.toString("base64"),
      bytes: buffer.length,
    };
  }

  getPackingBoxes(shopId: string): Promise<TapinPackingBox[]> {
    requireNonEmptyString(shopId, "Shop ID", 100);
    return this.post<unknown>(TAPIN_V2_ENDPOINTS.packingBoxes, { shop_id: shopId }).then((result) => {
      const entries = asRecord(result.entries);
      if (!Array.isArray(entries.list) || entries.list.length > 100) {
        throw new TapinApiError("ساختار فهرست بسته‌های پستی تاپین معتبر نیست.");
      }
      return entries.list.map((entry) => {
        const row = asRecord(entry);
        const pk = Number(row.pk);
        const length = Number(row.length);
        const width = Number(row.width);
        const height = Number(row.height);
        if (![pk, length, width, height].every((value) => Number.isSafeInteger(value) && value > 0)) {
          throw new TapinApiError("ابعاد یکی از بسته‌های پستی تاپین معتبر نیست.");
        }
        return { pk, length, width, height, title: requireNonEmptyString(row.title, "عنوان بسته", 120) };
      });
    });
  }

  getShopDetail(shopId: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.shopDetail, { shop_id: shopId });
  }

  getOrderDetail(shopId: string, orderId: number) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) throw new TapinApiError("شناسه سفارش تاپین معتبر نیست.");
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.orderDetail, { shop_id: shopId, order_id: orderId });
  }

  getLabels(shopId: string, orders: string[]) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    if (!Array.isArray(orders) || orders.length < 1 || orders.length > 50) {
      throw new TapinApiError("برای دریافت لیبل بین ۱ تا ۵۰ شناسه سفارش تاپین لازم است.");
    }
    return this.post<Record<string, unknown>>(TAPIN_V2_ENDPOINTS.orderLabel, {
      shop_id: shopId,
      orders: orders.map((id) => requireNonEmptyString(id, "شناسه یکتای مرسوله تاپین", 120)),
    });
  }

  getInvoiceHtml(shopId: string, orderId: number): Promise<string> {
    requireNonEmptyString(shopId, "Shop ID", 100);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) throw new TapinApiError("شناسه سفارش تاپین معتبر نیست.");
    return this.postHtml(TAPIN_V2_ENDPOINTS.invoiceHtml, { shop_id: shopId, order_id: orderId });
  }

  getBarcodeHtml(shopId: string, fromDate: string, toDate: string): Promise<string> {
    requireNonEmptyString(shopId, "Shop ID", 100);
    const from = requireNonEmptyString(fromDate, "تاریخ شروع", 32);
    const to = requireNonEmptyString(toDate, "تاریخ پایان", 32);
    const parseDate = (value: string): number[] | null => {
      const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?: (\d{1,2}):(\d{2}))?$/.exec(value);
      if (!match) return null;
      const parts = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] || 0), Number(match[5] || 0)];
      if (parts[0] < 1300 || parts[0] > 1600 || parts[1] < 1 || parts[1] > 12 || parts[2] < 1 || parts[2] > 31 || parts[3] > 23 || parts[4] > 59) return null;
      return parts;
    };
    const fromParts = parseDate(from);
    const toParts = parseDate(to);
    const key = (parts: number[]) => parts[0] * 100000000 + parts[1] * 1000000 + parts[2] * 10000 + parts[3] * 100 + parts[4];
    if (!fromParts || !toParts || key(fromParts) > key(toParts)) {
      throw new TapinApiError("بازه تاریخ تاپین معتبر نیست؛ از قالب شمسی YYYY-MM-DD یا YYYY-MM-DD HH:mm استفاده کن.");
    }
    return this.postHtml(TAPIN_V2_ENDPOINTS.barcodeHtml, { shop_id: shopId, from_date: from, to_date: to });
  }

  getShopCredit(shopId: string) {
    requireNonEmptyString(shopId, "Shop ID", 100);
    return this.post<{ credit: number }>(TAPIN_V2_ENDPOINTS.shopCredit, { shop_id: shopId }).then((result) => {
      const credit = Number(result.entries?.credit);
      if (!Number.isSafeInteger(credit) || credit < 0) throw new TapinApiError("اعتبار کیف پول تاپین معتبر نیست.");
      return { credit };
    });
  }
}

/**
 * The shop-detail endpoint documents both the numeric code and a display label.
 * To avoid enabling an account when a response is ambiguous, require both signals.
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
    authHeaderName: env.TAPIN_API_AUTH_HEADER_NAME || "Authorization",
    authHeaderPrefix: env.TAPIN_API_AUTH_HEADER_PREFIX ?? "",
    timeoutMs: env.TAPIN_API_TIMEOUT_MS ? Number(env.TAPIN_API_TIMEOUT_MS) : 15000,
    fetchImpl,
  });
}
