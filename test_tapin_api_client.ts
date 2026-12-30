import assert from "node:assert/strict";
import {
  TapinApiClient,
  TapinApiError,
  TAPIN_V2_ENDPOINTS,
  TAPIN_TIPAX_V4_ENDPOINTS,
  isTapinShopDetailActive,
} from "./server/services/tapinApiClient";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: Array<{ url: string; init: RequestInit }> = [];
const fetchMock: typeof fetch = async (input, init: RequestInit = {}) => {
  calls.push({ url: String(input), init });
  const url = new URL(String(input));
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.orderOptions) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { payment_types: [{ pk: 10, title: "آنلاین" }], service_types: [{ pk: 2, title: "بین‌شهری" }], pack_types: [{ pk: 2, title: "کارتن تست", length: 20, width: 15, height: 10, max_weight: 30000 }] },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.provinceFilter) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { provinces: [{ pk: 1, title: "تهران" }] },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.cityFilter) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { cities: [{ pk: 1, title: "تهران", province_pk: 1, tipax: { is_available: true, payment_types: [10], order_types: [2] } }] },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.readyToSend) {
    return jsonResponse(200, {
      returns: { status: 21, message: "عملیات با موفقیت انجام شد" },
      entries: { uuid: "tipax-order-uuid", status: 0 },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.cancelOrder) {
    return jsonResponse(200, {
      returns: { status: 21, message: "عملیات با موفقیت انجام شد" },
      entries: { uuid: "tipax-order-uuid", status: 4 },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.statusBulk) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { list: [{ uuid: "tipax-order-uuid", manual_id: "gordiyeh-tipax-test-order", contract_code: "tipax-barcode-test", status: 50 }] },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.fullDetail) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { transactions: [
        { transaction_for_display: "ثبت سفارش تیپاکس", amount: -618636 },
        { transaction_for_display: "کنسل کردن سفارشات تیپاکس", amount: 618636 },
      ], order: { uuid: "tipax-order-uuid", contract_code: "tipax-barcode-test" } },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.filterOrders) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { list: [{ uuid: "tipax-order-uuid", contract_code: "tipax-barcode-test", hash_raw: "a".repeat(64) }] },
    });
  }
  if (url.pathname.startsWith("/api/v4/tipax/public/all/order/parcel/label/") && init.method === "GET") {
    return new Response(new Uint8Array([37, 80, 68, 70]), {
      status: 200,
      headers: { "Content-Type": "application/pdf" },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.checkPrice) {
    return jsonResponse(200, {
      returns: { status: 20, message: "موفق" },
      entries: { send_price: 618636, send_tax: 30896, total_send_price: 618636, total_receive_price: 948636, total_weight: 2000 },
    });
  }
  if (url.pathname === TAPIN_TIPAX_V4_ENDPOINTS.registerOrder) {
    return jsonResponse(200, {
      returns: { status: 21, message: "موفق" },
      entries: { uuid: "tipax-order-uuid", status: 50, contract_code: "tipax-barcode-test" },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.checkPrice) {
    return jsonResponse(200, {
      returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
      entries: { send_price: 182500, send_price_tax: 18250, total_price: 254650, total_weight: 600 },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.registerOrder) {
    return jsonResponse(200, {
      returns: { status: 201, message: "ثبت با موفقیت انجام شد." },
      entries: {
        id: "uuid-tapin-order-1",
        barcode: "21242000512705555221",
        order_id: 16013,
        status: 2,
        total_price: 254650,
      },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.getBulkStatus) {
    return jsonResponse(200, {
      returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
      entries: { list: [{ id: "uuid-tapin-order-1", order_id: 19393, barcode: "21242000512705555221", status: 100 }], count: 1 },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.changeStatus || url.pathname === TAPIN_V2_ENDPOINTS.shopDetail) {
    return jsonResponse(200, {
      returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
      entries: { status: 1, status_display: "فعال", title: "Test shop" },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.provinceTree) {
    return jsonResponse(200, {
      returns: { status: 200, message: "success" },
      entries: [{ code: 1, title: "تهران", cities: [{ code: 1, title: "تهران" }] }],
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.packingBoxes) {
    return jsonResponse(200, {
      returns: { status: 200, message: "success" },
      entries: { list: [{ pk: 10, length: 20, width: 15, height: 10, title: "جعبه تست" }] },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.orderLabel) {
    return jsonResponse(200, {
      returns: { status: 200, message: "success" },
      entries: { label: "opaque-label-payload" },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.orderDetail) {
    return jsonResponse(200, {
      returns: { status: 200, message: "success" },
      entries: { id: "uuid-tapin-order-1", order_id: 16013, barcode: "21242000512705555221", status: 2 },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.invoiceHtml) {
    return jsonResponse(200, {
      returns: { status: 200, message: "success" },
      entries: { html: "<div>label</div>" },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.barcodeHtml) {
    return new Response("<html><body>barcode-sheet</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  if (url.pathname === TAPIN_V2_ENDPOINTS.shopCredit) {
    return jsonResponse(200, {
      returns: { status: 200, message: "success" },
      entries: { credit: 990000 },
    });
  }
  return jsonResponse(404, { returns: { status: 404, message: "not found" }, entries: {} });
};

const client = new TapinApiClient({
  baseUrl: "https://api.tapin.ir",
  token: "unit-test-token",
  fetchImpl: fetchMock,
});
assert.equal(client.isConfigured, true);
assert.equal(isTapinShopDetailActive({ status: 1, status_display: "فعال" }), true);
assert.equal(isTapinShopDetailActive({ status: 1, status_display: "غیرفعال" }), false);
assert.equal(isTapinShopDetailActive({ status: 0, status_display: "فعال" }), false);
assert.equal(isTapinShopDetailActive({ status: 1 }), false);
assert.equal(isTapinShopDetailActive({ status: 2, status_display: "مسدود شده" }), false);

const commonOrderPayload = {
  shop_id: "shop-test",
  address: "نشانی تست",
  city_code: 1,
  province_code: 1,
  first_name: "کاربر",
  last_name: "تست",
  mobile: "09000000000",
  postal_code: "1111111111",
  pay_type: 1,
  order_type: 1,
  packet_type: 2,
  box_id: 10,
  package_weight: 100,
  products: [{ count: 1, discount: 0, price: 500000, title: "محصول تست", weight: 500 }],
};

const price = await client.checkPrice(commonOrderPayload);
assert.equal(price.entries.total_price, 254650);
assert.equal(calls[0].url, `https://api.tapin.ir${TAPIN_V2_ENDPOINTS.checkPrice}`);
assert.equal(calls[0].init.method, "POST");
const firstHeaders = new Headers(calls[0].init.headers);
assert.equal(firstHeaders.get("Authorization"), "unit-test-token");
assert.equal(firstHeaders.get("Content-Type"), "application/json");
const priceBody = JSON.parse(String(calls[0].init.body));
assert.equal(priceBody.shop_id, "shop-test");
assert.equal(priceBody.package_weight, 100); // The API client does not guess or convert units.

const registered = await client.registerOrder({
  ...commonOrderPayload,
  register_type: 1,
  manual_id: "gordiyeh-order-123-supplier-1-parcel-1",
});
assert.equal(registered.entries.barcode, "21242000512705555221");
assert.equal(registered.entries.id, "uuid-tapin-order-1");
assert.equal(registered.entries.order_id, 16013);
assert.equal(JSON.parse(String(calls[1].init.body)).register_type, 1);
assert.equal(JSON.parse(String(calls[1].init.body)).manual_id, "gordiyeh-order-123-supplier-1-parcel-1");
assert.equal(calls.length, 2); // No retries or hidden extra calls.

const bulk = await client.getBulkStatus("shop-test", [{ id: "uuid-tapin-order-1" }]);
assert.equal((bulk.entries.list as Array<Record<string, unknown>>)[0].status, 100);
assert.equal(calls[2].url, `https://api.tapin.ir${TAPIN_V2_ENDPOINTS.getBulkStatus}`);
assert.deepEqual(JSON.parse(String(calls[2].init.body)), {
  shop_id: "shop-test",
  orders: [{ id: "uuid-tapin-order-1" }],
});

await client.changeStatus({ shop_id: "shop-test", order_id: 16013, status: 3 });
await client.changeStatus({ shop_id: "shop-test", order_id: 16013, status: 80 });
const shop = await client.getShopDetail("shop-test");
assert.equal(shop.entries.status_display, "فعال");
const provinces = await client.getProvinceTree();
assert.equal(provinces[0].cities[0].code, 1);
const boxes = await client.getPackingBoxes("shop-test");
assert.equal(boxes[0].pk, 10);
const labels = await client.getLabels("shop-test", ["uuid-tapin-order-1"]);
assert.equal((labels.entries as Record<string, unknown>).label, "opaque-label-payload");
const detail = await client.getOrderDetail("shop-test", 16013);
assert.equal(detail.entries.order_id, 16013);
const invoiceHtml = await client.getInvoiceHtml("shop-test", 16013);
assert.equal(invoiceHtml, "<div>label</div>");
const barcodeHtml = await client.getBarcodeHtml("shop-test", "1404-12-01 09:00", "1404-12-01 18:00");
assert.match(barcodeHtml, /barcode-sheet/);
const barcodeRequest = calls.find((call) => new URL(call.url).pathname === TAPIN_V2_ENDPOINTS.barcodeHtml);
assert.deepEqual(JSON.parse(String(barcodeRequest?.init.body)), {
  shop_id: "shop-test",
  from_date: "1404-12-01 09:00",
  to_date: "1404-12-01 18:00",
});
assert.throws(() => client.getBarcodeHtml("shop-test", "1404-13-01", "1404-13-02"), TapinApiError);
const credit = await client.getShopCredit("shop-test");
assert.equal(credit.credit, 990000);

const tipaxOptions = await client.getTipaxOrderOptions("shop-test");
assert.equal((tipaxOptions.entries.payment_types as any[])[0].pk, 10);
const tipaxProvinces = await client.getTipaxProvinces();
assert.equal((tipaxProvinces.entries.provinces as any[])[0].pk, 1);
const tipaxCities = await client.getTipaxCities("shop-test");
assert.equal((tipaxCities.entries.cities as any[])[0].tipax.is_available, true);
const tipaxPricePayload = {
  shop_id: "shop-test",
  receiver_province_id: 1,
  receiver_city_id: 1,
  product_type_id: 1,
  packing_type_id: 2,
  payment_type: 10,
  service_type: 2,
  delivery_type: 10,
  pickup_type: 20,
  length: 20,
  width: 15,
  height: 10,
  package_weight: 1000,
  products: [{ discount_per_count: 0, amount_per_count: 5000000, weight_per_count: 800, count: 1 }],
};
const tipaxPrice = await client.checkTipaxPrice(tipaxPricePayload);
assert.equal(tipaxPrice.entries.total_send_price, 618636);
assert.equal(new URL(calls.at(-1)!.url).pathname, TAPIN_TIPAX_V4_ENDPOINTS.checkPrice);
assert.deepEqual(JSON.parse(String(calls.at(-1)!.init.body)), tipaxPricePayload);
const tipaxRegistration = await client.registerTipaxOrder({
  ...tipaxPricePayload,
  receiver_first_name: "کاربر",
  receiver_last_name: "آزمایشی",
  receiver_mobile: "09120000000",
  receiver_address: "نشانی تست",
  receiver_postal_code: "1111111111",
  receiver_lat: 35.7,
  receiver_long: 51.4,
  enable_label_privacy: false,
  register_type: 0,
  manual_id: "gordiyeh-tipax-test-order",
});
assert.equal(tipaxRegistration.entries.contract_code, "tipax-barcode-test");
const readyResponse = await client.setTipaxOrderReadyToSend("shop-test", "tipax-order-uuid");
assert.equal(readyResponse.entries.status, 0);
const cancelledResponse = await client.cancelTipaxOrder("shop-test", "tipax-order-uuid");
assert.equal(cancelledResponse.entries.status, 4);
const statusResponse = await client.getTipaxStatusBulk("shop-test", ["gordiyeh-tipax-test-order"], ["tipax-barcode-test"]);
assert.equal((statusResponse.entries.list as any[])[0].status, 50);
const fullDetail = await client.getTipaxFullDetail("shop-test", "tipax-order-uuid");
assert.equal((fullDetail.entries.transactions as any[])[0].amount, -618636);
const tipaxFiltered = await client.filterTipaxOrders({ shop_id: "shop-test", page: 1, count: 20 });
assert.equal((tipaxFiltered.entries.list as any[])[0].hash_raw, "a".repeat(64));
const tipaxLabel = await client.getTipaxParcelLabel("a".repeat(64));
assert.equal(tipaxLabel.contentType, "application/pdf");
assert.equal(tipaxLabel.base64, Buffer.from("%PDF").toString("base64"));


// Current official v2 contract: raw token in Authorization, with no implicit JWT/Bearer prefix.
assert.equal(new Headers(calls[0].init.headers).get("Authorization")?.startsWith("Bearer "), false);
assert.equal(calls.filter((call) => new URL(call.url).pathname !== TAPIN_TIPAX_V4_ENDPOINTS.parcelLabel.replace("{raw_hash}", "a".repeat(64))).every((call) => call.init.method === "POST"), true);
const tipaxLabelCall = calls.find((call) => new URL(call.url).pathname === TAPIN_TIPAX_V4_ENDPOINTS.parcelLabel.replace("{raw_hash}", "a".repeat(64)));
assert.equal(tipaxLabelCall?.init.method || "GET", "GET");

// Missing or partial auth must fail closed before any network call.
let networkCallsWithoutAuth = 0;
const noAuthClient = new TapinApiClient({
  fetchImpl: async () => {
    networkCallsWithoutAuth += 1;
    return jsonResponse(200, { returns: { status: 200 }, entries: {} });
  },
});
assert.equal(noAuthClient.isConfigured, false);
await assert.rejects(() => noAuthClient.getShopDetail("shop-test"), TapinApiError);
assert.equal(networkCallsWithoutAuth, 0);

// Reject unsafe or malformed base URLs and unsafe auth header overrides.
assert.throws(() => new TapinApiClient({ baseUrl: "http://api.tapin.ir" }), /HTTPS/);
assert.throws(() => new TapinApiClient({ baseUrl: "https://api.tapin.ir/path/" }), /origin/);
assert.throws(() => new TapinApiClient({ baseUrl: "https://api.tapin.ir.attacker.invalid", token: "test" }), /HTTPS/);
assert.throws(() => new TapinApiClient({ baseUrl: "https://example.com", token: "test" }), /HTTPS/);
assert.throws(() => new TapinApiClient({ authHeaderName: "Host", token: "test" }), /Header/);

// Provider-level errors become typed errors; secrets and request bodies are not added to the error.
const failedClient = new TapinApiClient({
  token: "never-echo-this",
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

// A transport timeout during registration is never retried automatically.
let registrationAttempts = 0;
const timeoutClient = new TapinApiClient({
  token: "unit-test-token",
  fetchImpl: async () => {
    registrationAttempts += 1;
    throw new Error("simulated network timeout");
  },
});
await assert.rejects(
  () => timeoutClient.registerOrder({
    ...commonOrderPayload,
    register_type: 1,
    manual_id: "stable-order-key",
  }),
  (error: unknown) => {
    assert(error instanceof TapinApiError);
    assert.equal(error.retryable, false);
    return true;
  }
);
assert.equal(registrationAttempts, 1);

// Mutating calls with invalid provider status fail closed.
assert.throws(
  () => client.changeStatus({ shop_id: "shop-test", order_id: 16013, status: 9 }),
  TapinApiError
);
assert.throws(
  () => client.registerOrder({ ...commonOrderPayload, register_type: 9, manual_id: "bad" }),
  TapinApiError
);

console.log("TAPIN V2 API CLIENT TESTS PASSED");
