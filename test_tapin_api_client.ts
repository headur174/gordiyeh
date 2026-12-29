import assert from "node:assert/strict";
import {
  TapinApiClient,
  TapinApiError,
  TAPIN_V2_ENDPOINTS,
  TAPIN_PUBLIC_V1_ENDPOINTS,
  TapinPublicApiClient,
  isTapinShopDetailActive,
} from "./server/services/tapinApiClient";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: Array<{ url: string; init: RequestInit }> = [];
const fetchMock: typeof fetch = async (input, init = {}) => {
  calls.push({ url: String(input), init });
  const url = new URL(String(input));
  if (url.pathname === TAPIN_V2_ENDPOINTS.checkPrice) {
    return jsonResponse(200, {
      returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
      entries: {
        send_price: 182500,
        send_price_tax: 18250,
        total_price: 254650,
        total_weight: 600,
      },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.registerOrder) {
    return jsonResponse(200, {
      returns: { status: 201, message: "ثبت با موفقیت انجام شد." },
      entries: { barcode: "21242000512705555221", order_id: 16013, status: 2 },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.getBulkStatus) {
    return jsonResponse(200, {
      returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
      entries: { list: [{ id: "external-order-1", order_id: 19393, barcode: "", status: 100 }], count: 1 },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.changeStatus || url.pathname === TAPIN_V2_ENDPOINTS.shopDetail) {
    return jsonResponse(200, {
      returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
      entries: { status: 1, title: "Test shop" },
    });
  }
  return jsonResponse(404, { returns: { status: 404, message: "not found" }, entries: {} });
};

const client = new TapinApiClient({
  baseUrl: "https://api.tapin.ir",
  token: "unit-test-token",
  authHeaderName: "X-Tapin-Token",
  authHeaderPrefix: "",
  fetchImpl: fetchMock,
});
assert.equal(client.isConfigured, true);
assert.equal(isTapinShopDetailActive({ status: 1, status_display: "فعال" }), true);
assert.equal(isTapinShopDetailActive({ status: 1, status_display: "غیرفعال" }), false);
assert.equal(isTapinShopDetailActive({ status: 0, status_display: "فعال" }), false);
assert.equal(isTapinShopDetailActive({ status: 1 }), false);
assert.equal(isTapinShopDetailActive({ status: 2, status_display: "مسدود شده" }), false);

const price = await client.checkPrice({
  shop_id: "shop-test",
  address: "نشانی تست",
  city_code: 1,
  province_code: 1,
  first_name: "کاربر",
  last_name: "تست",
  mobile: "09000000000",
  postal_code: "1111111111",
  pay_type: 1,
  order_type: 0,
  package_weight: 600,
  box_id: 10,
  products: [{ count: 1, discount: 0, price: 50000, title: "محصول تست", weight: 600, product_id: null }],
});
assert.equal(price.entries.total_price, 254650);
assert.equal(calls[0].url, `https://api.tapin.ir${TAPIN_V2_ENDPOINTS.checkPrice}`);
const firstHeaders = new Headers(calls[0].init.headers);
assert.equal(firstHeaders.get("X-Tapin-Token"), "unit-test-token");
assert.equal(firstHeaders.get("Content-Type"), "application/json");
const priceBody = JSON.parse(String(calls[0].init.body));
assert.equal(priceBody.shop_id, "shop-test");
assert.equal(priceBody.package_weight, 600); // No unit conversion is guessed by the API client.

const registered = await client.registerOrder({
  register_type: 0,
  shop_id: "shop-test",
  address: "نشانی تست",
  city_code: 1,
  province_code: 1,
  first_name: "کاربر",
  last_name: "تست",
  mobile: "09000000000",
  postal_code: "1111111111",
  pay_type: 1,
  order_type: 0,
  box_id: 10,
  package_weight: 600,
  manual_id: "gordiyeh-order-123-supplier-1-parcel-1",
  content_type: 1,
  products: [{ count: 1, discount: 0, price: 50000, title: "محصول تست", weight: 600, product_id: null }],
});
assert.equal(registered.entries.barcode, "21242000512705555221");
assert.equal(registered.entries.order_id, 16013);
assert.equal(calls.length, 2); // No retries or hidden extra calls.

const bulk = await client.getBulkStatus("shop-test", [{ id: "external-order-1" }]);
assert.equal((bulk.entries.list as Array<Record<string, unknown>>)[0].status, 100);
assert.equal(calls[2].url, `https://api.tapin.ir${TAPIN_V2_ENDPOINTS.getBulkStatus}`);
assert.deepEqual(JSON.parse(String(calls[2].init.body)), {
  shop_id: "shop-test",
  orders: [{ id: "external-order-1" }],
});

await client.changeStatus({ shop_id: "shop-test", order_id: 16013, status: 1 });
await client.getShopDetail("shop-test");
assert.equal(calls.length, 5);

// Missing or partial auth must fail closed before any network call.
let networkCallsWithoutAuth = 0;
const noAuthClient = new TapinApiClient({
  fetchImpl: async () => {
    networkCallsWithoutAuth += 1;
    return jsonResponse(200, { returns: { status: 200 }, entries: {} });
  },
});
assert.equal(noAuthClient.isConfigured, false);
await assert.rejects(() => noAuthClient.checkPrice({ shop_id: "shop-test" }), TapinApiError);
assert.equal(networkCallsWithoutAuth, 0);

// Never guess an auth header or prefix from a similarly named API.
const partialAuthClient = new TapinApiClient({ token: "secret-but-no-header", fetchImpl: fetchMock });
await assert.rejects(() => partialAuthClient.getShopDetail("shop-test"), /نام\/قالب Header/);

// Reject insecure or malformed base URLs.
assert.throws(() => new TapinApiClient({ baseUrl: "http://api.tapin.ir" }), /HTTPS/);
assert.throws(() => new TapinApiClient({ baseUrl: "https://api.tapin.ir/path/" }), /origin/);

// Provider-level errors become typed errors; secrets and request bodies are not added to the error.
const failedClient = new TapinApiClient({
  token: "never-echo-this",
  authHeaderName: "Authorization",
  authHeaderPrefix: "Unknown ",
  fetchImpl: async () => jsonResponse(200, {
    returns: { status: 405, message: "امکان استفاده از این سرویس ارسال برای این فروشگاه امکان پذیر نیست" },
    entries: {},
  }),
});
await assert.rejects(
  () => failedClient.getShopDetail("shop-test"),
  (error: unknown) => {
    assert(error instanceof TapinApiError);
    assert.equal(error.providerStatus, 405);
    assert.equal(error.message.includes("never-echo-this"), false);
    return true;
  }
);

// A transport timeout during registration is not retried automatically.
let registrationAttempts = 0;
const timeoutClient = new TapinApiClient({
  token: "unit-test-token",
  authHeaderName: "X-Tapin-Token",
  fetchImpl: async () => {
    registrationAttempts += 1;
    throw new Error("simulated network timeout");
  },
});
await assert.rejects(
  () => timeoutClient.registerOrder({
    shop_id: "shop-test",
    manual_id: "stable-order-key",
    products: [{ count: 1 }],
  }),
  (error: unknown) => {
    assert(error instanceof TapinApiError);
    assert.equal(error.retryable, false);
    return true;
  }
);
assert.equal(registrationAttempts, 1);

// Public v1 endpoints are separate from the shop-authenticated v2 API.
const publicCalls: Array<{ url: string; init: RequestInit }> = [];
const publicClient = new TapinPublicApiClient({
  fetchImpl: async (input, init = {}) => {
    publicCalls.push({ url: String(input), init });
    const url = new URL(String(input));
    if (url.pathname === TAPIN_PUBLIC_V1_ENDPOINTS.provinceTree) {
      return jsonResponse(200, {
        returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
        entries: [
          { code: 1, title: "تهران", cities: [{ code: 1, title: "تهران" }, { code: 331, title: "اسلام شهر" }] },
        ],
      });
    }
    if (url.pathname === TAPIN_PUBLIC_V1_ENDPOINTS.checkPrice) {
      return jsonResponse(200, {
        returns: { status: 200, message: "success." },
        entries: { send_price: 135700, just_send_price: 135700, tax: 12213, total: 147913 },
      });
    }
    return jsonResponse(404, { returns: { status: 404 }, entries: {} });
  },
});
const provinceTree = await publicClient.getProvinceTree();
assert.deepEqual(provinceTree, [{ code: 1, title: "تهران", cities: [{ code: 1, title: "تهران" }, { code: 331, title: "اسلام شهر" }] }]);
assert.equal(publicCalls[0].url, `https://public.api.tapin.ir${TAPIN_PUBLIC_V1_ENDPOINTS.provinceTree}`);
assert.equal(publicCalls[0].init.method, "GET");
assert.equal(publicCalls[0].init.headers && new Headers(publicCalls[0].init.headers).get("Authorization"), null);

const publicQuote = await publicClient.checkPrice({
  price: 500000,
  weight: 10000,
  orderType: 0,
  payType: 1,
  toProvince: 1,
  fromProvince: 1,
  toCity: 331,
  fromCity: 1,
  boxId: 10,
});
assert.equal(publicQuote.send_price, 135700);
assert.equal(publicQuote.total, 147913);
assert.equal(publicCalls[1].url, `https://public.api.tapin.ir${TAPIN_PUBLIC_V1_ENDPOINTS.checkPrice}`);
assert.deepEqual(JSON.parse(String(publicCalls[1].init.body)), {
  rate_type: "tapin",
  price: "500000",
  weight: "10000",
  order_type: "0",
  pay_type: "1",
  to_province: "1",
  from_province: "1",
  to_city: "331",
  from_city: "1",
  box_id: "10",
});
await assert.rejects(() => publicClient.checkPrice({
  price: -1, weight: 10000, orderType: 0, payType: 1,
  toProvince: 1, fromProvince: 1, toCity: 1, fromCity: 1, boxId: 10,
}), TapinApiError);

// Currency is intentionally not inferred from the public quote response.
assert.equal("currency" in publicQuote, false);

console.log("TAPIN API CLIENT TESTS PASSED");
