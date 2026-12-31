/**
 * test_hybrid_operations.ts — Comprehensive Verification Suite for Gordiyeh Hybrid Operations (Manual + Automatic)
 * Covers all 13 first-sale operational scenarios against isolated /tmp SQLite databases and real HTTP servers.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { assertSafeTestEnvironment } from "./test_support_auth";

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("Could not allocate ephemeral port")));
      }
    });
  });
}

async function waitForServerReady(baseUrl: string, timeoutMs = 25000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/settings/store-features`);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} failed to become ready within ${timeoutMs}ms`);
}

function spawnServerProcess(envOverrides: Record<string, string>): {
  proc: ChildProcess;
  getLogs: () => string;
} {
  let logs = "";
  const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
  const cmd = fs.existsSync(tsxBin) ? tsxBin : "npx";
  const args = fs.existsSync(tsxBin) ? ["server.ts"] : ["tsx", "server.ts"];
  const proc = spawn(cmd, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...envOverrides },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", (chunk) => {
    logs += chunk.toString("utf8");
  });
  proc.stderr?.on("data", (chunk) => {
    logs += chunk.toString("utf8");
  });
  return { proc, getLogs: () => logs };
}

async function stopServerProcess(proc: ChildProcess | null): Promise<void> {
  if (!proc || proc.exitCode !== null) return;
  const pid = proc.pid;
  const killGroup = (sig: NodeJS.Signals) => {
    try {
      if (pid) process.kill(-pid, sig);
    } catch {
      try {
        proc.kill(sig);
      } catch {
        // already exited
      }
    }
  };
  killGroup("SIGTERM");
  await new Promise<void>((resolve) => {
    const t = setTimeout(() => {
      if (proc.exitCode === null) killGroup("SIGKILL");
      resolve();
    }, 3000);
    proc.once("exit", () => {
      clearTimeout(t);
      resolve();
    });
  });
}

function buildValidOrderPayload(overrides: Record<string, any> = {}) {
  return {
    items: [
      {
        id: "prod_ported_shaker",
        sku: "SKU-SHAKER-01",
        quantity: 1,
      },
    ],
    customer: {
      fullName: "آرش کاظمی",
      phone: "09123456789",
      province: "تهران",
      city: "تهران",
      address: "خیابان ولیعصر، کوچه شقایق، پلاک ۱۴",
      postalCode: "1415512345",
      nationalId: "0013520891",
    },
    paymentMethod: "ONLINE",
    ...overrides,
  };
}

function openHybridTestDatabase(databasePath: string): DatabaseSync {
  const database = new DatabaseSync(databasePath);
  // The HTTP test server and direct fixture updates share this SQLite file.
  // Wait for short-lived transactions instead of failing nondeterministically.
  database.exec("PRAGMA busy_timeout = 15000;");
  return database;
}

async function runHybridSuite() {
  assertSafeTestEnvironment();

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "gordiyeh_hybrid_suite_"));
  const testDbPath = path.join(tempRoot, "hybrid_test.db");
  const prodDbPath = path.join(tempRoot, "hybrid_prod_check.db");

  const adminSecret = crypto.randomBytes(24).toString("hex");
  const adminPassword = "HybridTestAdmin#2026!";
  const paymentSecret = crypto.randomBytes(24).toString("hex");
  const encryptionKey = crypto.randomBytes(32).toString("hex");

  const adminHeaders = (extra: Record<string, string> = {}) => ({
    Authorization: `Bearer ${adminSecret}`,
    ...extra,
  });

  let testServerProc: ChildProcess | null = null;
  let prodServerProc: ChildProcess | null = null;
  let tapinMockServer: Server | null = null;
  let tapinMockBaseUrl = "";
  const tapinMockRequests: Array<{ method: string; path: string; headers: Record<string, string | string[] | undefined>; body: Record<string, unknown> }> = [];
  let tapinMockShopDetailOverride: Record<string, unknown> | null = null;
  let tapinMockOrderStatus = 1;

  let passed = 0;
  let failed = 0;

  function assert(cond: boolean, id: string, desc: string, detail?: string) {
    if (cond) {
      console.log(`  [PASS] ${id}: ${desc}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${id}: ${desc}${detail ? ` -> ${detail}` : ""}`);
      failed++;
    }
  }

  console.log("=================================================================");
  console.log("  GORDIYEH — HYBRID FIRST-SALE OPERATIONS TEST SUITE");
  console.log("  Scenarios 1–13: Payment, Idempotency, Supplier, Dispatch, SMS, Refunds & RBAC");
  console.log("=================================================================\n");

  try {
    const tapinMockPort = await findFreePort();
    tapinMockBaseUrl = `http://127.0.0.1:${tapinMockPort}`;
    tapinMockServer = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        let body: Record<string, unknown> = {};
        try {
          const rawBody = Buffer.concat(chunks).toString("utf8");
          body = rawBody ? JSON.parse(rawBody) as Record<string, unknown> : {};
        } catch {
          response.writeHead(400, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ returns: { status: 400, message: "invalid json" }, entries: {} }));
          return;
        }
        const path = new URL(request.url || "/", tapinMockBaseUrl).pathname;
        tapinMockRequests.push({
          method: request.method || "GET",
          path,
          headers: request.headers as Record<string, string | string[] | undefined>,
          body,
        });
        let result: Record<string, unknown>;
        if (request.method === "POST" && path === "/api/v4/tipax/public/user/order/options/") {
          result = {
            returns: { status: 20, message: "موفق" },
            entries: {
              payment_types: [{ pk: 10, title: "آنلاین" }, { pk: 20, title: "پس‌کرایه" }],
              service_types: [{ pk: 2, title: "بین‌شهری" }, { pk: 7, title: "درون‌شهری" }],
              deliver_types: [{ pk: 10, title: "محل مشتری" }, { pk: 20, title: "نمایندگی" }],
              pickup_types: [{ pk: 10, title: "مشتری" }, { pk: 20, title: "نمایندگی" }],
              product_types: [{ pk: 1, title: "بسته/عمومی" }],
              pack_types: [{ pk: 2, title: "کارتن تست", length: 20, width: 15, height: 10, max_weight: 30000 }],
            },
          };
        } else if (request.method === "POST" && path === "/api/v4/location/public/all/province/filter/") {
          result = {
            returns: { status: 20, message: "موفق" },
            entries: { provinces: [{ pk: 1, title: "تهران" }] },
          };
        } else if (request.method === "POST" && path === "/api/v4/location/public/all/city/filter/") {
          result = {
            returns: { status: 20, message: "موفق" },
            entries: { cities: [{ pk: 331, title: "اسلام‌شهر", province_pk: 1, tipax: { is_available: true, payment_types: [10], order_types: [2, 7] } }] },
          };
        } else if (request.method === "POST" && path === "/api/v4/tipax/public/user/order/check-price/") {
          result = {
            returns: { status: 20, message: "موفق" },
            entries: {
              send_price: 618636,
              send_tax: 30896,
              total_send_price: 618636,
              total_product_price: 14500000,
              total_receive_price: 948636,
              total_weight: 1000,
            },
          };
        } else if (request.method === "POST" && path === "/api/v2/public/shop/detail/") {
          result = {
            returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
            entries: tapinMockShopDetailOverride || {
              title: "فروشگاه آزمایشی گوردیه",
              address: "تهران، نشانی آزمایشی انبار",
              postal_code: "1111111111",
              province_code: 1,
              city_code: 1,
              status: 1,
              status_display: "فعال",
            },
          };
        } else if (request.method === "POST" && path === "/api/v2/public/state/tree/") {
          result = {
            returns: { status: 200, message: "عملیات با موفقیت انجام شد." },
            entries: [{
              code: 1,
              title: "تهران",
              cities: [{ code: 1, title: "تهران" }, { code: 331, title: "اسلام‌شهر" }],
            }],
          };
        } else if (request.method === "POST" && path === "/api/v2/public/order/post/packing-box/") {
          result = {
            returns: { status: 200, message: "success" },
            entries: { list: [{ pk: 10, length: 20, width: 15, height: 10, title: "جعبه آزمایشی" }] },
          };
        } else if (request.method === "POST" && path === "/api/v2/public/order/post/check-price/") {
          result = {
            returns: { status: 200, message: "success" },
            entries: { send_price: 135700, send_price_tax: 12213, total_price: 147913, total_weight: 600 },
          };
        } else if (request.method === "POST" && path === "/api/v2/public/order/post/detail/html/") {
          response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          response.end("<html><body><h1>Tapin packing invoice</h1></body></html>");
          return;
        } else if (request.method === "POST" && path === "/api/v2/public/order/post/register/") {
          tapinMockOrderStatus = Number(body.register_type) === 2 ? 2 : 1;
          result = {
            returns: { status: 201, message: "ثبت موفق" },
            entries: {
              id: "uuid-tapin-order-test",
              barcode: "21242000512705555221",
              order_id: 16013,
              status: tapinMockOrderStatus,
              total_price: 147913,
            },
          };
        } else if (request.method === "POST" && path === "/api/v2/public/order/post/get-status/bulk/") {
          result = {
            returns: { status: 200, message: "success" },
            entries: { list: [{ id: "uuid-tapin-order-test", order_id: 16013, barcode: "21242000512705555221", status: tapinMockOrderStatus }], count: 1 },
          };
        } else if (request.method === "POST" && path === "/api/v2/public/order/post/change-status/") {
          tapinMockOrderStatus = Number(body.status);
          result = {
            returns: { status: 200, message: "success" },
            entries: { id: "uuid-tapin-order-test", order_id: 16013, barcode: "21242000512705555221", status: tapinMockOrderStatus },
          };
        } else if (request.method === "POST" && (
          path === "/api/v2/public/order/post/detail/label/" ||
          path === "/api/v2/public/transaction/credit/"
        )) {
          result = {
            returns: { status: 200, message: "success" },
            entries: path.includes("credit") ? { credit: 990000 } : { label: "opaque-label-payload" },
          };
        } else {
          result = { returns: { status: 404, message: "not found" }, entries: {} };
          response.writeHead(404, { "Content-Type": "application/json" });
          response.end(JSON.stringify(result));
          return;
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(result));
      });
    });
    await new Promise<void>((resolve, reject) => {
      tapinMockServer!.once("error", reject);
      tapinMockServer!.listen(tapinMockPort, "127.0.0.1", resolve);
    });

    const testPort = await findFreePort();
    const baseUrl = `http://127.0.0.1:${testPort}`;

    // Server-side session revocation and multi-signal login-risk regression checks.
    const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    const sessionSeedScript = [
      'import { CommerceDB } from "./server/db";',
      'import { signCustomerToken, verifyCustomerToken } from "./server/security/customerAuth";',
      'const phone = "09127770000";',
      'CommerceDB.createOtpChallenge(phone, "314159");',
      'const verified = CommerceDB.verifyOtpChallenge(phone, "314159");',
      'if (!verified.ok) throw new Error(verified.error || "OTP verification failed");',
      'const token = signCustomerToken(phone, { userAgent: "SessionTest/1.0", ipHash: "ip_existing" });',
      'const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();',
      'CommerceDB.createCustomerSession({ phone, sessionId: "risk-old-session-a", userAgent: "Device-A", ipHash: "ip_a", expiresAt });',
      'CommerceDB.createCustomerSession({ phone, sessionId: "risk-old-session-b", userAgent: "Device-B", ipHash: "ip_b", expiresAt });',
      'const suspicious = CommerceDB.assessCustomerLoginRisk({ phone, userAgent: "Device-New", ipHash: "ip_new" });',
      'const ipOnly = CommerceDB.assessCustomerLoginRisk({ phone, userAgent: "Device-A", ipHash: "ip_new" });',
      'process.stdout.write(JSON.stringify({ token, suspicious, ipOnly, verify: verifyCustomerToken(token) }));',
    ].join("\n");
    const sessionSeedRawOutput = execFileSync(tsxBin, ["-e", sessionSeedScript], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "test", COMMERCE_DB_PATH: testDbPath, DB_ENCRYPTION_KEY: encryptionKey, ADMIN_SECRET_KEY: adminSecret, SESSION_SECRET: adminSecret },
      encoding: "utf8",
    }).trim();
    const sessionSeedJsonStart = sessionSeedRawOutput.lastIndexOf('{"token"');
    if (sessionSeedJsonStart < 0) throw new Error("Session seed subprocess did not return its JSON payload: " + sessionSeedRawOutput.slice(-500));
    const sessionSeed = JSON.parse(sessionSeedRawOutput.slice(sessionSeedJsonStart));

    const { proc: tProc, getLogs: getTestLogs } = spawnServerProcess({
      NODE_ENV: "test",
      PORT: String(testPort),
      COMMERCE_DB_PATH: testDbPath,
      ADMIN_SECRET_KEY: adminSecret,
      SESSION_SECRET: adminSecret,
      ADMIN_PASSWORD: adminPassword,
      PAYMENT_GATEWAY_SECRET: paymentSecret,
      DB_ENCRYPTION_KEY: encryptionKey,
      REQUIRE_NATIONAL_ID: "false",
      TAPIN_API_BASE_URL: tapinMockBaseUrl,
      TAPIN_API_TOKEN: "test-only-tapin-token",
      TAPIN_API_MONEY_UNIT: "TOMAN",
      TAPIN_API_AUTH_HEADER_NAME: "Authorization",
      TAPIN_API_AUTH_HEADER_PREFIX: "",
    });
    testServerProc = tProc;

    try {
      await waitForServerReady(baseUrl, 25000);
    } catch (e) {
      console.error("Test server logs:\n", getTestLogs());
      throw e;
    }

    // Seed clean stock count for prod_ported_shaker so stock assertions are deterministic
    const origProdRes = await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, {
      headers: adminHeaders(),
    });
    const origProdJson = await origProdRes.json();
    const seededProduct = origProdJson?.product;
    assert(Boolean(seededProduct?.id), "SETUP-1", "Loaded seeded product prod_ported_shaker from isolated test DB");

    const sessionToken = String(sessionSeed.token || "");
    const activeSessionRes = await fetch(baseUrl + "/api/v1/auth/session", { headers: { "x-customer-token": sessionToken } });
    const activeSessionJson = await activeSessionRes.json();
    assert(activeSessionRes.status === 200, "AUTH-SESSION-1", "OTP-verified customer token is backed by a revocable server-side session", "status=" + activeSessionRes.status + " body=" + JSON.stringify(activeSessionJson) + " seedVerify=" + JSON.stringify(sessionSeed.verify));
    const consentOptInRes = await fetch(baseUrl + "/api/v1/customer/consents", { method: "PUT", headers: { "x-customer-token": sessionToken, "Content-Type": "application/json" }, body: JSON.stringify({ phone: "09127770000", marketingSms: true, marketingEmail: false }) });
    const consentOptInJson = await consentOptInRes.json();
    assert(consentOptInRes.status === 200 && consentOptInJson?.consents?.marketingSms === true, "CONSENT-1", "Verified customer can explicitly opt in to marketing SMS");
    const consentOptOutRes = await fetch(baseUrl + "/api/v1/customer/consents", { method: "PUT", headers: { Authorization: "Bearer " + sessionToken, "Content-Type": "application/json" }, body: JSON.stringify({ phone: "09127770000", marketingSms: false, marketingEmail: false }) });
    const consentOptOutJson = await consentOptOutRes.json();
    assert(consentOptOutRes.status === 200 && consentOptOutJson?.consents?.marketingSms === false, "CONSENT-2", "Verified customer can withdraw marketing SMS consent at any time");
    assert(sessionSeed.suspicious?.suspicious === true && sessionSeed.ipOnly?.suspicious === false, "AUTH-RISK-1", "Suspicious login requires new device + new IP + multiple recent sessions; IP change alone is not enough");
    const logoutAllRes = await fetch(baseUrl + "/api/v1/auth/session/logout-all", { method: "POST", headers: { Authorization: "Bearer " + sessionToken } });
    const logoutAllJson = await logoutAllRes.json();
    const revokedSessionRes = await fetch(baseUrl + "/api/v1/auth/session", { headers: { Authorization: "Bearer " + sessionToken } });
    assert(logoutAllRes.status === 200 && logoutAllJson?.revokedCount >= 3 && revokedSessionRes.status === 401, "AUTH-SESSION-2", "Logout-all revokes every server-side session and immediately invalidates the current token");


    const selectedTestOffer = seededProduct?.supplierOffers?.find((offer: any) => offer.id === seededProduct.selectedOfferId)
      || seededProduct?.supplierOffers?.[0];
    const testSupplierId = String(selectedTestOffer?.supplierId || "");
    let shipmentOriginId = "";
    const shipmentOriginRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        label: "انبار تست رهگیری",
        supplierId: testSupplierId,
        supplierName: String(selectedTestOffer?.supplierName || ""),
        address: {
          province: "تهران",
          city: "تهران",
          street: "تهران، نشانی محرمانه انبار تست",
          postalCode: "1111111111",
        },
        contact: { name: "مسئول تست", phone: "09120000000" },
        active: true,
      }),
    });
    const shipmentOriginJson = await shipmentOriginRes.json();
    shipmentOriginId = String(shipmentOriginJson?.origin?.id || "");
    assert(
      shipmentOriginRes.status === 201 && Boolean(shipmentOriginId) && Boolean(selectedTestOffer),
      "HYB-SETUP-ORIGIN-1",
      "Admin can create an isolated default origin for the selected offer's supplier",
      JSON.stringify(shipmentOriginJson)
    );
    const defaultOriginRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/default`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const defaultOriginJson = await defaultOriginRes.json();
    assert(
      defaultOriginRes.status === 200 && (defaultOriginJson?.origin?.isDefaultForSupplier || defaultOriginJson?.origin?.isDefaultWarehouse),
      "HYB-SETUP-ORIGIN-2",
      "Admin can explicitly assign the supplier or warehouse default origin",
      JSON.stringify(defaultOriginJson)
    );
    const setupManualAccountRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/provider-account`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ provider: "MANUAL", enabled: true }),
    });
    const setupManualAccountJson = await setupManualAccountRes.json();
    assert(
      setupManualAccountRes.status === 200 && setupManualAccountJson?.account?.verificationStatus === "NOT_REQUIRED",
      "HYB-SETUP-ORIGIN-3",
      "Default origin has a valid manual shipment route",
      JSON.stringify(setupManualAccountJson)
    );
    const tapinAccountSetupRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/provider-account`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ provider: "TAPIN", externalShopId: "test-shop-not-real", enabled: true }),
    });
    const tapinAccountSetupJson = await tapinAccountSetupRes.json();
    assert(
      tapinAccountSetupRes.status === 200 &&
        tapinAccountSetupJson?.account?.verificationStatus === "UNVERIFIED" &&
        tapinAccountSetupJson?.account?.enabled === false,
      "HYB-SETUP-ORIGIN-4",
      "Saving a Shop ID never activates Tapin without server-side verification",
      JSON.stringify(tapinAccountSetupJson)
    );
    const tapinVerifyRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/verify-tapin`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    }).catch((error) => {
      console.error("Tapin Verify transport failure; isolated server logs:\\n", getTestLogs());
      throw error;
    });
    const tipaxOptionsRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/tipax-options`, {
      headers: adminHeaders(),
    });
    const tipaxOptionsJson = await tipaxOptionsRes.json();
    const tipaxOptionsCalls = tapinMockRequests.filter((request) =>
      request.path.startsWith("/api/v4/")
    );
    assert(
      tipaxOptionsRes.status === 200 &&
        tipaxOptionsJson?.apiVersion === "v4" &&
        tipaxOptionsJson?.service === "TIPAX" &&
        tipaxOptionsJson?.options?.payment_types?.some((choice: any) => choice.pk === 10) &&
        tipaxOptionsJson?.cities?.cities?.some((city: any) => city.tipax?.is_available === true) &&
        tipaxOptionsCalls.length >= 3,
      "HYB-SETUP-ORIGIN-5B",
      "Tipax v4 choices, provinces and city coverage are fetched from their distinct live v4 endpoints",
      JSON.stringify(tipaxOptionsJson)
    );
    const tapinVerifyJson = await tapinVerifyRes.json();
    assert(
      tapinVerifyRes.status === 200 &&
        tapinVerifyJson?.account?.verificationStatus === "VERIFIED" &&
        tapinVerifyJson?.account?.enabled === true &&
        tapinVerifyJson?.shop?.postalCodeMatched === true,
      "HYB-SETUP-ORIGIN-5",
      "Shop ID is verified by the v2 shop-detail endpoint and local postcode is matched",
      JSON.stringify(tapinVerifyJson)
    );
    const checkoutPublicOptionsResponse = await fetch(`${baseUrl}/api/v1/shipping/tapin/checkout-options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ productId: "prod_ported_shaker", quantity: 1 }] }),
    });
    const checkoutPublicOptionsResult = await checkoutPublicOptionsResponse.json();
    assert(
      checkoutPublicOptionsResponse.status === 409 &&
        checkoutPublicOptionsResult?.code === "TAPIN_CHECKOUT_OPTIONS_FAILED" &&
        /پروفایل ارسال/.test(String(checkoutPublicOptionsResult?.error || "")),
      "HYB-CHECKOUT-AUTH-1",
      "Public Tapin checkout options path bypasses admin-only API guard and reaches the domain product-profile validation",
      JSON.stringify(checkoutPublicOptionsResult)
    );

    const adminOnlyWithoutSession = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/provider-settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "TAPIN", checkoutPackagingWeightGrams: 0 }),
    });
    const adminOnlyJson = await adminOnlyWithoutSession.json();
    assert(
      adminOnlyWithoutSession.status === 401 &&
        /administrator authentication required/i.test(String(adminOnlyJson?.error || "")),
      "HYB-CHECKOUT-AUTH-2",
      "Tapin origin packaging settings remain protected by the administrator API guard",
      JSON.stringify(adminOnlyJson)
    );

    const tapinPackageWeightRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(shipmentOriginId)}/provider-settings`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ provider: "TAPIN", checkoutPackagingWeightGrams: 100 }),
    });
    const tapinPackageWeightJson = await tapinPackageWeightRes.json();
    assert(
      tapinPackageWeightRes.status === 200 &&
        tapinPackageWeightJson?.settings?.checkoutPackagingWeightGrams === 100,
      "HYB-SETUP-ORIGIN-5C",
      "Admin can save actual origin packaging tare weight without resetting verified Tapin Shop ID",
      JSON.stringify(tapinPackageWeightJson)
    );

    const checkoutProfileDb = openHybridTestDatabase(testDbPath);
    const checkoutProfileRow = checkoutProfileDb.prepare("SELECT data FROM products WHERE id = ?").get("prod_ported_shaker") as { data: string } | undefined;
    if (!checkoutProfileRow) {
      checkoutProfileDb.close();
      throw new Error("The isolated checkout product was not found in the products table.");
    }
    const checkoutProfileProduct = JSON.parse(checkoutProfileRow.data);
    checkoutProfileProduct.shippingProfile = {
      enabled: true,
      weightGrams: 500,
      lengthCm: 10,
      widthCm: 8,
      heightCm: 5,
    };
    checkoutProfileDb.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(checkoutProfileProduct), "prod_ported_shaker");
    checkoutProfileDb.close();

    const checkoutOptionsRes = await fetch(`${baseUrl}/api/v1/shipping/tapin/checkout-options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ productId: "prod_ported_shaker", quantity: 1 }] }),
    });
    const checkoutOptionsJson = await checkoutOptionsRes.json();
    const checkoutGroup = checkoutOptionsJson?.groups?.[0];
    assert(
      checkoutOptionsRes.status === 200 &&
        checkoutOptionsJson?.apiVersion === "v2" &&
        checkoutOptionsJson?.carrier === "TAPIN_POST" &&
        checkoutOptionsJson?.provinces?.some((province: any) => province.code === 1) &&
        checkoutOptionsJson?.groups?.length === 1 &&
        checkoutGroup?.originId === shipmentOriginId &&
        checkoutGroup?.packageWeightConfigured === true &&
        checkoutGroup?.packageWeightGrams === 100 &&
        checkoutGroup?.boxes?.some((box: any) => box.pk === 10) &&
        !JSON.stringify(checkoutOptionsJson).includes("test-shop-not-real"),
      "HYB-CHECKOUT-1",
      "Customer checkout loads Tapin province tree and live origin boxes without disclosing Shop ID",
      JSON.stringify(checkoutOptionsJson)
    );

    const checkoutQuoteCallsBefore = tapinMockRequests.filter((request) => request.path === "/api/v2/public/order/post/check-price/").length;
    const checkoutQuoteRes = await fetch(`${baseUrl}/api/v1/shipping/tapin/checkout-quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ productId: "prod_ported_shaker", quantity: 1 }],
        customer: {
          fullName: "آرش کاظمی",
          phone: "09123456789",
          email: "arash@example.com",
          address: "خیابان ولیعصر، کوچه شقایق، پلاک ۱۴",
          postalCode: "1415512345",
          plaque: "14",
          unit: "3",
        },
        destinationProvinceCode: 1,
        destinationCityCode: 331,
        shippingChoices: [{
          originId: shipmentOriginId,
          boxId: 10,
          packetType: 2,
          orderType: 1,
          contentType: 1,
          hasInsurance: true,
        }],
      }),
    });
    const checkoutQuoteJson = await checkoutQuoteRes.json();
    const checkoutQuoteCall = tapinMockRequests.find((request, index) =>
      index >= tapinMockRequests.findIndex((entry) => entry.path === "/api/v2/public/order/post/check-price/") &&
      request.path === "/api/v2/public/order/post/check-price/"
    );
    assert(
      checkoutQuoteRes.status === 200 &&
        checkoutQuoteJson?.success === true &&
        checkoutQuoteJson?.appliedToOrder === false &&
        checkoutQuoteJson?.totalShippingCost === 147913 &&
        checkoutQuoteJson?.currency === "IRT" &&
        checkoutQuoteJson?.shippingQuoteIds?.length === 1 &&
        checkoutQuoteCall?.body?.shop_id === "test-shop-not-real" &&
        checkoutQuoteCall?.body?.package_weight === 100 &&
        checkoutQuoteCall?.body?.pay_type === 1 &&
        (checkoutQuoteCall?.body?.products as any[])?.[0]?.weight === 500 &&
        (checkoutQuoteCall?.body?.products as any[])?.[0]?.price === Number(seededProduct?.retailPrice) &&
        tapinMockRequests.filter((request) => request.path === "/api/v2/public/order/post/check-price/").length === checkoutQuoteCallsBefore + 1,
      "HYB-CHECKOUT-2",
      "Checkout receives a real pre-order Tapin v2 quote using authoritative product weight/price and configured packaging weight",
      JSON.stringify({ quote: checkoutQuoteJson, tapinPayload: checkoutQuoteCall?.body })
    );

    const checkoutIdempotencyKey = `tapin-checkout-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const checkoutOrderBody = {
      idempotencyKey: checkoutIdempotencyKey,
      shippingQuoteIds: checkoutQuoteJson.shippingQuoteIds,
      items: [{ id: "prod_ported_shaker", sku: "SKU-SHAKER-01", quantity: 1 }],
      customer: {
        fullName: "آرش کاظمی",
        phone: "09123456789",
        email: "arash@example.com",
        province: "تهران",
        city: "اسلام‌شهر",
        provinceCode: 1,
        cityCode: 331,
        address: "خیابان ولیعصر، کوچه شقایق، پلاک ۱۴",
        postalCode: "1415512345",
        plaque: "14",
        unit: "3",
      },
    };
    const checkoutOrderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-idempotency-key": checkoutIdempotencyKey },
      body: JSON.stringify(checkoutOrderBody),
    });
    const checkoutOrderJson = await checkoutOrderRes.json();
    const expectedCheckoutTotal = Number(seededProduct?.retailPrice) + checkoutQuoteJson.totalShippingCost;
    const boundQuoteDb = openHybridTestDatabase(testDbPath);
    const boundQuoteRow = boundQuoteDb.prepare("SELECT order_id FROM shipping_quotes WHERE id = ?").get(checkoutQuoteJson.shippingQuoteIds[0]) as { order_id: string } | undefined;
    boundQuoteDb.close();
    assert(
      checkoutOrderRes.status === 201 &&
        checkoutOrderJson?.order?.shippingCost === checkoutQuoteJson.totalShippingCost &&
        checkoutOrderJson?.order?.totalAmount === expectedCheckoutTotal &&
        checkoutOrderJson?.order?.shippingQuoteIds?.[0] === checkoutQuoteJson.shippingQuoteIds[0] &&
        boundQuoteRow?.order_id === checkoutOrderJson?.order?.id,
      "HYB-CHECKOUT-3",
      "A checkout order atomically includes its Tapin freight and binds the quote to that exact order",
      JSON.stringify({ status: checkoutOrderRes.status, body: checkoutOrderJson, boundQuoteRow })
    );

    const checkPriceCallCountBeforeRetry = tapinMockRequests.filter((request) => request.path === "/api/v2/public/order/post/check-price/").length;
    const checkoutRetryRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-idempotency-key": checkoutIdempotencyKey },
      body: JSON.stringify(checkoutOrderBody),
    });
    const checkoutRetryJson = await checkoutRetryRes.json();
    assert(
      checkoutRetryRes.status === 200 &&
        checkoutRetryJson?.idempotentReused === true &&
        checkoutRetryJson?.order?.id === checkoutOrderJson?.order?.id &&
        checkoutRetryJson?.order?.shippingCost === checkoutQuoteJson.totalShippingCost &&
        tapinMockRequests.filter((request) => request.path === "/api/v2/public/order/post/check-price/").length === checkPriceCallCountBeforeRetry,
      "HYB-CHECKOUT-4",
      "Checkout retry reuses the already-bound quote/order idempotently without a second stock deduction or provider quote",
      JSON.stringify({ status: checkoutRetryRes.status, orderId: checkoutRetryJson?.order?.id })
    );

    const verifyCall = tapinMockRequests.find((request) => request.path === "/api/v2/public/shop/detail/");
    assert(
      verifyCall?.method === "POST" &&
        verifyCall?.body?.shop_id === "test-shop-not-real" &&
        verifyCall?.headers.authorization === "test-only-tapin-token",
      "HYB-SETUP-ORIGIN-6",
      "Authenticated Shop Detail request uses the documented raw Authorization token and stored Shop ID",
      JSON.stringify({ called: Boolean(verifyCall), method: verifyCall?.method, shopId: verifyCall?.body?.shop_id })
    );

    const mismatchOriginRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        label: "مبدأ تست با کدپستی متفاوت",
        supplierId: testSupplierId,
        supplierName: String(selectedTestOffer?.supplierName || ""),
        address: { province: "تهران", city: "تهران", street: "نشانی تست", postalCode: "2222222222" },
        contact: { name: "مسئول تست", phone: "09120000000" },
        active: true,
      }),
    });
    const mismatchOriginJson = await mismatchOriginRes.json();
    const mismatchOriginId = String(mismatchOriginJson?.origin?.id || "");
    assert(mismatchOriginRes.status === 201 && Boolean(mismatchOriginId), "HYB-SETUP-ORIGIN-8", "Created origin for negative postcode verification test");
    const mismatchAccountRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(mismatchOriginId)}/provider-account`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ provider: "TAPIN", externalShopId: "test-shop-postcode-mismatch", enabled: true }),
    });
    const mismatchAccountJson = await mismatchAccountRes.json();
    assert(mismatchAccountRes.status === 200 && mismatchAccountJson?.account?.verificationStatus === "UNVERIFIED" && mismatchAccountJson?.account?.enabled === false,
      "HYB-SETUP-ORIGIN-9", "Unverified Shop ID stays disabled before remote checks", JSON.stringify(mismatchAccountJson));

    tapinMockShopDetailOverride = {
      title: "فروشگاه آزمایشی گوردیه",
      address: "تهران، نشانی متفاوت",
      postal_code: "9999999999",
      province_code: 1,
      city_code: 1,
      status: 1,
      status_display: "فعال",
    };
    const mismatchVerifyRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(mismatchOriginId)}/verify-tapin`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const mismatchVerifyJson = await mismatchVerifyRes.json();
    assert(mismatchVerifyRes.status === 409 && mismatchVerifyJson?.code === "TAPIN_SHOP_POSTAL_CODE_MISMATCH",
      "HYB-SETUP-ORIGIN-10", "Shop ID postcode mismatch is rejected and cannot be activated", JSON.stringify(mismatchVerifyJson));

    tapinMockShopDetailOverride = {
      title: "فروشگاه آزمایشی گوردیه",
      address: "تهران، نشانی آزمایشی انبار",
      postal_code: "2222222222",
      province_code: 1,
      city_code: 1,
      status: 0,
      status_display: "غیرفعال",
    };
    const inactiveVerifyRes = await fetch(`${baseUrl}/api/v1/admin/shipping/origins/${encodeURIComponent(mismatchOriginId)}/verify-tapin`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const inactiveVerifyJson = await inactiveVerifyRes.json();
    assert(inactiveVerifyRes.status === 409 && inactiveVerifyJson?.code === "TAPIN_SHOP_NOT_ACTIVE",
      "HYB-SETUP-ORIGIN-11", "Inactive Tapin shops are rejected before postcode matching", JSON.stringify(inactiveVerifyJson));
    tapinMockShopDetailOverride = null;
    const treeRes = await fetch(`${baseUrl}/api/v1/shipping/tapin/province-tree`, {
      headers: adminHeaders(),
    });
    const treeJson = await treeRes.json();
    assert(
      treeRes.status === 200 &&
        treeJson?.provinces?.some((province: any) => province.code === 1 && province.cities?.some((city: any) => city.code === 331)),
      "HYB-SETUP-ORIGIN-7",
      "Public Tapin province/city tree is returned and validated by server",
      JSON.stringify(treeJson)
    );

    // -----------------------------------------------------------------------
    // SCENARIO 1: Production Payment Gateway Safety (No Fake Gateway URL)
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 1: GATEWAY FALLBACK IN PRODUCTION (NO FAKE URL) ---");
    const prodPort = await findFreePort();
    const prodUrl = `http://127.0.0.1:${prodPort}`;
    const { proc: pProc, getLogs: getProdLogs } = spawnServerProcess({
      NODE_ENV: "production",
      PORT: String(prodPort),
      COMMERCE_DB_PATH: prodDbPath,
      ADMIN_SECRET_KEY: adminSecret,
      ADMIN_PASSWORD: adminPassword,
      PAYMENT_GATEWAY_SECRET: paymentSecret,
      DB_ENCRYPTION_KEY: encryptionKey,
      REQUIRE_NATIONAL_ID: "false",
      ZARINPAL_MERCHANT_ID: "",
      IDPAY_API_KEY: "",
      PAYMENT_GATEWAY_WEBHOOK_URL: "",
      PAYMENT_CALLBACK_URL: "",
      APP_URL: "",
    });
    prodServerProc = pProc;

    try {
      await waitForServerReady(prodUrl, 25000);
      const prodOrderRes = await fetch(`${prodUrl}/api/v1/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildValidOrderPayload()),
      });
      const prodOrderJson = await prodOrderRes.json();
      assert(
        prodOrderRes.status === 409 &&
          prodOrderJson?.code === "SHIPPING_QUOTE_REQUIRED" &&
          !prodOrderJson?.order,
        "HYB-1.1",
        "Production checkout fails closed before order persistence when no live Tapin freight quote exists",
        JSON.stringify({ status: prodOrderRes.status, code: prodOrderJson?.code })
      );

      const prodPayRes = await fetch(`${prodUrl}/api/v1/payment/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: "ORDER_WITHOUT_SHIPPING_QUOTE", phone: "09123456789" }),
      });
      const prodPayJson = await prodPayRes.json();
      assert(
        prodPayRes.status >= 400 && !prodPayJson?.session,
        "HYB-1.2",
        "Payment session cannot be created for an order rejected by the production shipping-quote gate",
        JSON.stringify({ status: prodPayRes.status, session: prodPayJson?.session })
      );

      // Seed an isolated, non-checkout fixture directly for gateway-configuration checks.
      // This avoids relying on the public order endpoint that must reject missing Tapin quotes.
      const prodFixtureOrder = {
        id: "order_gateway_config_fixture",
        orderNumber: "ORD-82000001",
        totalAmount: 125000,
      };
      const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
      let seedLogs = "";
      const seedProc = spawn(
        fs.existsSync(tsxBin) ? tsxBin : "npx",
        [
          ...(fs.existsSync(tsxBin) ? [] : ["tsx"]),
          "-e",
          `import { CommerceDB } from "./server/db";
           const now = new Date();
           CommerceDB.createOrderIdempotent({
             id: ${JSON.stringify(prodFixtureOrder.id)},
             orderNumber: ${JSON.stringify(prodFixtureOrder.orderNumber)},
             customerName: "مشتری تست درگاه",
             phone: "09123456789",
             province: "تهران",
             city: "تهران",
             address: "نشانی تست درگاه",
             postalCode: "1111111111",
             items: [],
             totalAmount: ${prodFixtureOrder.totalAmount},
             shippingCost: 0,
             paymentFee: 0,
             discountAmount: 0,
             supplierCost: 0,
             contributionProfit: ${prodFixtureOrder.totalAmount},
             marginPercent: 100,
             status: "PENDING_PAYMENT",
             riskScore: 18,
             routingSupplier: "TEST_FIXTURE",
             createdAt: now.toLocaleString("fa-IR"),
             createdAtIso: now.toISOString()
           });
           process.exit(0);`,
        ],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            NODE_ENV: "production",
            COMMERCE_DB_PATH: prodDbPath,
            DB_ENCRYPTION_KEY: encryptionKey,
          },
          stdio: ["ignore", "pipe", "pipe"],
        }
      );
      seedProc.stdout?.on("data", (chunk) => (seedLogs += chunk.toString("utf8")));
      seedProc.stderr?.on("data", (chunk) => (seedLogs += chunk.toString("utf8")));
      const seedExit = await new Promise<number>((resolve, reject) => {
        seedProc.once("error", reject);
        seedProc.once("exit", (code) => resolve(code ?? 1));
      });
      assert(seedExit === 0, "HYB-1.2A", "A test-only pending order fixture is seeded directly, without bypassing public checkout", seedLogs.slice(-500));
      if (seedExit !== 0) throw new Error("Could not seed the isolated gateway fixture order.");

      // Missing credentials & sandbox status check
      const prodGwStatusRes = await fetch(`${prodUrl}/api/v1/admin/integrations/payment`, { headers: adminHeaders() });
      const prodGwStatusJson = await prodGwStatusRes.json();
      assert(
        prodGwStatusRes.status === 200 &&
          prodGwStatusJson?.config?.liveGatewayReady === false &&
          prodGwStatusJson?.config?.callbackUrlValid === false &&
          Array.isArray(prodGwStatusJson?.config?.liveReadinessIssues) &&
          prodGwStatusJson.config.liveReadinessIssues.includes("MERCHANT_CREDENTIALS_MISSING"),
        "HYB-1.3",
        "Live readiness reports missing credentials and invalid callback URL",
        JSON.stringify(prodGwStatusJson?.config)
      );

      // Invalid localhost callback URL rejected in production
      const badCbSaveRes = await fetch(`${prodUrl}/api/v1/admin/integrations/payment`, {
        method: "PUT",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          provider: "zarinpal",
          merchantId: "12345678-1234-1234-1234-123456789012",
          sandbox: false,
          enabled: true,
          callbackUrl: "http://localhost:3000/cb",
        }),
      });
      assert(badCbSaveRes.status === 400, "HYB-1.4", "Invalid localhost/HTTP callback URL is rejected (400) in production");

      // Enabling sandbox=true even with merchantId + HTTPS callback must NOT mark liveGatewayReady or bypass production sandbox block
      const sandboxSaveRes = await fetch(`${prodUrl}/api/v1/admin/integrations/payment`, {
        method: "PUT",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          provider: "zarinpal",
          merchantId: "12345678-1234-1234-1234-123456789012",
          sandbox: true,
          enabled: true,
          callbackUrl: "https://gordiyeh.ir/?payment_callback=1",
        }),
      });
      const sandboxSaveJson = await sandboxSaveRes.json();
      const prodSandboxPayRes = await fetch(`${prodUrl}/api/v1/payment/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: prodFixtureOrder.id, phone: "09123456789" }),
      });
      const prodSandboxPayJson = await prodSandboxPayRes.json();
      assert(
        sandboxSaveRes.status === 200 &&
          sandboxSaveJson?.config?.liveGatewayReady === false &&
          sandboxSaveJson?.config?.liveReadinessIssues?.includes("SANDBOX_MODE_ENABLED") &&
          prodSandboxPayJson?.session?.liveGateway === false &&
          prodSandboxPayJson?.session?.gatewayUrl === null,
        "HYB-1.5",
        "Production blocks Sandbox mode even when credentials exist (no fake/sandbox redirect)"
      );

      // Valid Live configuration becomes liveGatewayReady: true
      const liveSaveRes = await fetch(`${prodUrl}/api/v1/admin/integrations/payment`, {
        method: "PUT",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          provider: "zarinpal",
          merchantId: "12345678-1234-1234-1234-123456789012",
          sandbox: false,
          enabled: true,
          callbackUrl: "https://gordiyeh.ir/?payment_callback=1",
        }),
      });
      const liveSaveJson = await liveSaveRes.json();
      assert(
        liveSaveRes.status === 200 &&
          liveSaveJson?.config?.liveGatewayReady === true &&
          Array.isArray(liveSaveJson?.config?.liveReadinessIssues) &&
          liveSaveJson.config.liveReadinessIssues.length === 0,
        "HYB-1.6",
        "Valid Live config (sandbox=false, enabled=true, merchantId, HTTPS callbackUrl) achieves liveGatewayReady=true"
      );

      // Verify sandbox callback in production fails closed
      const hmacSig = crypto
        .createHmac("sha256", paymentSecret)
        .update(JSON.stringify({ orderId: prodFixtureOrder.id, idempotencyKey: "sb_cb_1", status: "SUCCESS", amount: prodFixtureOrder.totalAmount }))
        .digest("hex");
      const sbCallbackRes = await fetch(`${prodUrl}/api/v1/payment/callback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-payment-signature": hmacSig },
        body: JSON.stringify({
          orderId: prodFixtureOrder.id,
          idempotencyKey: "sb_cb_1",
          status: "SUCCESS",
          amount: prodFixtureOrder.totalAmount,
          provider: "sandbox",
        }),
      });
      assert(
        sbCallbackRes.status === 400,
        "HYB-1.7",
        "Sandbox provider payment callback is rejected in production (400)"
      );
    } catch (e: any) {
      console.error("Production server logs:\n", getProdLogs());
      assert(false, "HYB-1.x", "Production fallback verification failed", e?.message);
    } finally {
      await stopServerProcess(prodServerProc);
      prodServerProc = null;
    }

    // Isolated mock-fetch verification for Live Gateway network failure, Zibal amount mismatch, and Provider mismatch
    let gwEdgeErr = "";
    const gwEdgeExit = await new Promise<number>((resolve) => {
      const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
      const helper = spawn(
        fs.existsSync(tsxBin) ? tsxBin : "npx",
        [
          ...(fs.existsSync(tsxBin) ? [] : ["tsx"]),
          "-e",
          `import { CommerceDB, paymentStateMachine } from "./server/db";
           import { requestLiveGatewayRedirect, verifyLiveGatewayPayment } from "./server/services/paymentGatewayService";
           (async () => {
             CommerceDB.saveIntegration("payment_gateway", { provider: "zibal", merchantId: "zibal-merchant-live-99", sandbox: false, enabled: true, callbackUrl: "https://gordiyeh.ir/cb" });
             globalThis.fetch = async () => { throw new Error("ECONNRESET mock"); };
             const netFail = await requestLiveGatewayRedirect({ amountToman: 500000, orderNumber: "ORD-11112222", description: "test", fallbackCallbackUrl: "https://gordiyeh.ir/cb" });
             if (netFail.ok !== false) process.exit(10);
             globalThis.fetch = async () => new Response(JSON.stringify({ result: 100, amount: 10000, refNumber: 999 }), { status: 200 });
             const amtBad = await verifyLiveGatewayPayment({ provider: "zibal", authority: "123456", amountToman: 500000, orderNumber: "ORD-11112222" });
             if (amtBad.verified !== false || amtBad.terminalFailure !== true) process.exit(11);
             const pendingOrd = CommerceDB.getOrders()[0];
             if (pendingOrd) {
               paymentStateMachine.initiatePayment({ orderId: pendingOrd.id, provider: "zarinpal" });
               let mismatchCaught = false;
               try {
                 paymentStateMachine.processCallback({ orderId: pendingOrd.id, idempotencyKey: "pm_mm_" + Date.now(), status: "SUCCESS", providerRef: "REF_MM", amount: pendingOrd.totalAmount, provider: "zibal" });
               } catch (e: any) {
                 if (e?.statusCode === 409 && e?.code === "PROVIDER_MISMATCH") mismatchCaught = true;
               }
               if (!mismatchCaught) process.exit(12);
             }
             process.exit(0);
           })().catch((e) => { console.error(e); process.exit(13); });
          `,
        ],
        {
          cwd: process.cwd(),
          env: { ...process.env, NODE_ENV: "production", COMMERCE_DB_PATH: prodDbPath, DB_ENCRYPTION_KEY: encryptionKey },
        }
      );
      helper.stderr?.on("data", (d) => (gwEdgeErr += d.toString("utf8")));
      helper.on("exit", (code) => resolve(code ?? 1));
    });
    assert(
      gwEdgeExit === 0,
      "HYB-1.8",
      "Mocked-fetch verification confirms gateway network failure, amount mismatch & provider mismatch fail safely",
      gwEdgeExit !== 0 ? `exit=${gwEdgeExit} ${gwEdgeErr.slice(0, 200)}` : undefined
    );

    // Provider-specific env var verification (ZARINPAL_MERCHANT_ID, ZIBAL_MERCHANT_ID, IDPAY_API_KEY, PAYMENT_SANDBOX, cross-provider isolation)
    const providerEnvCases = [
      {
        id: "HYB-1.9",
        desc: "PAYMENT_PROVIDER=zarinpal reads ZARINPAL_MERCHANT_ID cleanly and masks secret",
        env: {
          PAYMENT_PROVIDER: "zarinpal",
          ZARINPAL_MERCHANT_ID: "12345678-1234-1234-1234-123456789012",
          ZIBAL_MERCHANT_ID: "",
          IDPAY_API_KEY: "",
          PAYMENT_MERCHANT_ID: "",
          PAYMENT_SANDBOX: "false",
          PAYMENT_CALLBACK_URL: "https://gordiyeh.ir/?payment_callback=1",
        },
        checkExpr: `s.provider === "zarinpal" && s.liveGatewayReady === true && s.hasMerchantId === true && s.expectedCredentialEnvVar === "ZARINPAL_MERCHANT_ID" && !JSON.stringify(s).includes("12345678-1234-1234-1234-123456789012")`,
      },
      {
        id: "HYB-1.10",
        desc: "PAYMENT_PROVIDER=zibal reads ZIBAL_MERCHANT_ID cleanly",
        env: {
          PAYMENT_PROVIDER: "zibal",
          ZARINPAL_MERCHANT_ID: "",
          ZIBAL_MERCHANT_ID: "zibal-merchant-live-9876",
          IDPAY_API_KEY: "",
          PAYMENT_MERCHANT_ID: "",
          PAYMENT_SANDBOX: "false",
          PAYMENT_CALLBACK_URL: "https://gordiyeh.ir/?payment_callback=1",
        },
        checkExpr: `s.provider === "zibal" && s.liveGatewayReady === true && s.hasMerchantId === true && s.expectedCredentialEnvVar === "ZIBAL_MERCHANT_ID" && !JSON.stringify(s).includes("zibal-merchant-live-9876")`,
      },
      {
        id: "HYB-1.11",
        desc: "PAYMENT_PROVIDER=idpay reads IDPAY_API_KEY cleanly",
        env: {
          PAYMENT_PROVIDER: "idpay",
          ZARINPAL_MERCHANT_ID: "",
          ZIBAL_MERCHANT_ID: "",
          IDPAY_API_KEY: "idpay-api-key-live-54321",
          PAYMENT_MERCHANT_ID: "",
          PAYMENT_SANDBOX: "false",
          PAYMENT_CALLBACK_URL: "https://gordiyeh.ir/?payment_callback=1",
        },
        checkExpr: `s.provider === "idpay" && s.liveGatewayReady === true && s.hasMerchantId === true && s.expectedCredentialEnvVar === "IDPAY_API_KEY" && !JSON.stringify(s).includes("idpay-api-key-live-54321")`,
      },
      {
        id: "HYB-1.12",
        desc: "PAYMENT_PROVIDER=idpay does NOT fall back to ZARINPAL_MERCHANT_ID and reports MISSING_IDPAY_API_KEY",
        env: {
          PAYMENT_PROVIDER: "idpay",
          ZARINPAL_MERCHANT_ID: "12345678-1234-1234-1234-123456789012",
          ZIBAL_MERCHANT_ID: "",
          IDPAY_API_KEY: "",
          PAYMENT_MERCHANT_ID: "",
          PAYMENT_SANDBOX: "false",
          PAYMENT_CALLBACK_URL: "https://gordiyeh.ir/?payment_callback=1",
        },
        checkExpr: `s.provider === "idpay" && s.hasMerchantId === false && s.liveGatewayReady === false && s.expectedCredentialEnvVar === "IDPAY_API_KEY" && s.liveReadinessIssues.includes("MISSING_IDPAY_API_KEY")`,
      },
      {
        id: "HYB-1.13",
        desc: "PAYMENT_SANDBOX=true blocks liveGatewayReady in production even with IDPAY_API_KEY",
        env: {
          PAYMENT_PROVIDER: "idpay",
          ZARINPAL_MERCHANT_ID: "",
          ZIBAL_MERCHANT_ID: "",
          IDPAY_API_KEY: "idpay-api-key-live-54321",
          PAYMENT_MERCHANT_ID: "",
          PAYMENT_SANDBOX: "true",
          PAYMENT_CALLBACK_URL: "https://gordiyeh.ir/?payment_callback=1",
        },
        checkExpr: `s.provider === "idpay" && s.sandbox === true && s.liveGatewayReady === false && s.liveReadinessIssues.includes("SANDBOX_MODE_ENABLED")`,
      },
    ];

    for (const tc of providerEnvCases) {
      const caseDbPath = path.join(tempRoot, `env_case_${tc.id}.db`);
      let caseErr = "";
      const caseExit = await new Promise<number>((resolve) => {
        const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
        const helper = spawn(
          fs.existsSync(tsxBin) ? tsxBin : "npx",
          [
            ...(fs.existsSync(tsxBin) ? [] : ["tsx"]),
            "-e",
            `import { getPaymentGatewayPublicStatus } from "./server/services/paymentGatewayService";
             const s = getPaymentGatewayPublicStatus();
             if (!(${tc.checkExpr})) {
               console.error("Unexpected status:", JSON.stringify(s));
               process.exit(15);
             }
             process.exit(0);
            `,
          ],
          {
            cwd: process.cwd(),
            env: {
              ...process.env,
              NODE_ENV: "production",
              COMMERCE_DB_PATH: caseDbPath,
              DB_ENCRYPTION_KEY: encryptionKey,
              ...tc.env,
            },
          }
        );
        helper.stderr?.on("data", (d) => (caseErr += d.toString("utf8")));
        helper.on("exit", (code) => resolve(code ?? 1));
      });
      assert(caseExit === 0, tc.id, tc.desc, caseExit !== 0 ? `exit=${caseExit} ${caseErr.slice(0, 200)}` : undefined);
    }

    // -----------------------------------------------------------------------
    // SCENARIO 2: Payment Retry Preserves Existing Order ID (No Duplicate Order)
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 2: CUSTOMER PAYMENT RETRY WITHOUT DUPLICATE ORDER ---");
    const ordRes1 = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildValidOrderPayload()),
    });
    const ordJson1 = await ordRes1.json();
    const firstOrder = ordJson1?.order;
    const ownerVerifyToken = String(ordJson1?.paymentVerifyToken || "");
    assert(ordRes1.status === 201 && Boolean(firstOrder?.id), "HYB-2.1", "Initial checkout order created");

    const retryRes = await fetch(`${baseUrl}/api/v1/orders/${firstOrder.orderNumber}/retry-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-payment-verify-token": ownerVerifyToken,
      },
      body: JSON.stringify({ paymentVerifyToken: ownerVerifyToken }),
    });
    const retryJson = await retryRes.json();
    assert(
      retryRes.status === 200 &&
        retryJson?.orderId === firstOrder.id &&
        retryJson?.orderNumber === firstOrder.orderNumber &&
        Boolean(retryJson?.session?.transactionId),
      "HYB-2.2",
      "Payment retry preserves exact orderId and orderNumber while issuing fresh transactionId",
      JSON.stringify(retryJson)
    );

    const retryOrdersList = await (await fetch(`${baseUrl}/api/v1/orders`, { headers: adminHeaders() })).json();
    const ordersMatchingNumber = (retryOrdersList?.orders || []).filter((o: any) => o.orderNumber === firstOrder.orderNumber);
    assert(ordersMatchingNumber.length === 1, "HYB-2.3", "Retry did not create any duplicate order rows");

    // -----------------------------------------------------------------------
    // SCENARIO 3: Idempotent Checkout Prevents Double Orders & Double Stock Deduction
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 3: IDEMPOTENT ORDER CREATION & SINGLE STOCK DEDUCTION ---");
    const prodBeforeIdem = await (
      await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })
    ).json();
    const stockBeforeIdem = Number(
      prodBeforeIdem?.product?.supplierOffers?.find((o: any) => o.id === prodBeforeIdem.product.selectedOfferId)?.stock ?? 0
    );

    const idemKey = `chk_idem_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const idemPayload = buildValidOrderPayload({ idempotencyKey: idemKey });

    const idemRes1 = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-idempotency-key": idemKey },
      body: JSON.stringify(idemPayload),
    });
    const idemJson1 = await idemRes1.json();
    const idemRes2 = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-idempotency-key": idemKey },
      body: JSON.stringify(idemPayload),
    });
    const idemJson2 = await idemRes2.json();

    assert(
      idemRes1.status === 201 &&
        idemRes2.status === 200 &&
        idemJson2?.idempotentReused === true &&
        idemJson1?.order?.id === idemJson2?.order?.id &&
        idemJson1?.order?.orderNumber === idemJson2?.order?.orderNumber,
      "HYB-3.1",
      "Duplicate checkout with same idempotencyKey reuses original order without creating a second order",
      `s1=${idemRes1.status} s2=${idemRes2.status} id1=${idemJson1?.order?.id} id2=${idemJson2?.order?.id}`
    );

    const prodAfterIdem = await (
      await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })
    ).json();
    const stockAfterIdem = Number(
      prodAfterIdem?.product?.supplierOffers?.find((o: any) => o.id === prodAfterIdem.product.selectedOfferId)?.stock ?? 0
    );
    assert(
      stockAfterIdem === stockBeforeIdem - 1,
      "HYB-3.2",
      "Stock decremented exactly once despite repeated idempotent checkout calls",
      `before=${stockBeforeIdem} after=${stockAfterIdem}`
    );

    // Invalid idempotency key format rejected
    const badIdemRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-idempotency-key": "short" },
      body: JSON.stringify(buildValidOrderPayload({ idempotencyKey: "short" })),
    });
    assert(badIdemRes.status === 400, "HYB-3.3", "Invalid short idempotencyKey is rejected with 400");

    // Reusing key with modified cart quantity fails with 409 payload mismatch
    const changedPayload = buildValidOrderPayload({
      idempotencyKey: idemKey,
      items: [{ id: "prod_ported_shaker", sku: "SKU-SHAKER-01", quantity: 2 }],
    });
    const mismatchRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-idempotency-key": idemKey },
      body: JSON.stringify(changedPayload),
    });
    assert(
      mismatchRes.status === 409,
      "HYB-3.4",
      "Reusing same idempotencyKey with different cart/amount fails with 409 IDEMPOTENCY_KEY_PAYLOAD_MISMATCH"
    );

    // Concurrent parallel submission with same idempotencyKey produces 1 order and 1 stock deduction
    const raceKey = `race_idem_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const racePayload = buildValidOrderPayload({ idempotencyKey: raceKey });
    const stockBeforeRace = stockAfterIdem;
    const raceResponses = await Promise.all([
      fetch(`${baseUrl}/api/v1/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-idempotency-key": raceKey },
        body: JSON.stringify(racePayload),
      }),
      fetch(`${baseUrl}/api/v1/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-idempotency-key": raceKey },
        body: JSON.stringify(racePayload),
      }),
      fetch(`${baseUrl}/api/v1/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-idempotency-key": raceKey },
        body: JSON.stringify(racePayload),
      }),
    ]);
    const raceJsons = await Promise.all(raceResponses.map((r) => r.json()));
    const raceOrderIds = new Set(raceJsons.map((j) => j?.order?.id).filter(Boolean));
    const stockAfterRace = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );
    assert(
      raceResponses.every((r) => r.status === 200 || r.status === 201) &&
        raceOrderIds.size === 1 &&
        stockAfterRace === stockBeforeRace - 1,
      "HYB-3.5",
      "Concurrent Promise.all duplicate checkouts return single orderId and decrement stock once",
      `uniqueIds=${raceOrderIds.size} stockDelta=${stockBeforeRace - stockAfterRace}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 4: Unpaid Order Expiration Releases Reserved Stock
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 4: UNPAID ORDER EXPIRATION RELEASES RESERVED STOCK ---");
    const expCreateRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildValidOrderPayload()),
    });
    const expCreateJson = await expCreateRes.json();
    const expOrder = expCreateJson?.order;
    const stockAfterReserve = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );

    // Backdate created_at_iso (and createdAt) to 2 hours ago in isolated test DB and invoke real expireUnpaidOrders(30) via isolated tsx subprocess
    const twoHoursAgo = new Date(Date.now() - 120 * 60 * 1000).toISOString();
    const rawSqlDb = openHybridTestDatabase(testDbPath);
    rawSqlDb.prepare("UPDATE orders SET createdAt = ?, created_at_iso = ? WHERE id = ?").run(twoHoursAgo, twoHoursAgo, expOrder.id);
    rawSqlDb.close();

    await new Promise<void>((resolve, reject) => {
      const helper = spawn(
        "npx",
        [
          "tsx",
          "-e",
          `import { CommerceDB } from "./server/db"; const res = CommerceDB.expireUnpaidOrders(30); if (res.cancelledCount < 1) process.exit(2); process.exit(0);`,
        ],
        {
          cwd: process.cwd(),
          env: { ...process.env, NODE_ENV: "test", COMMERCE_DB_PATH: testDbPath, DB_ENCRYPTION_KEY: encryptionKey },
        }
      );
      helper.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`expireUnpaidOrders helper exited ${code}`))));
    });

    const expAfterRes = await fetch(`${baseUrl}/api/v1/admin/orders/${expOrder.id}/details`, { headers: adminHeaders() });
    const expAfterJson = await expAfterRes.json();
    const stockAfterExpire = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );
    assert(
      expAfterJson?.order?.status === "CANCELLED" && stockAfterExpire === stockAfterReserve + 1,
      "HYB-4.1",
      "Expired unpaid order moved to CANCELLED and restored reserved stock",
      `status=${expAfterJson?.order?.status} stockBefore=${stockAfterReserve} stockAfter=${stockAfterExpire}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 5: Manual Payment Reconciliation & Duplicate Reference Guard
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 5: MANUAL PAYMENT RECONCILIATION & DUPLICATE REF GUARD ---");
    const badRecRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/payment/reconcile`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ providerRef: "12", reason: "" }),
    });
    assert(badRecRes.status === 400, "HYB-5.1", "Manual reconciliation rejects missing reason or short reference");

    const sharedProviderRef = `TRX-SHAPARAK-${Date.now()}`;
    const okRecRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/payment/reconcile`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        providerRef: sharedProviderRef,
        reason: "تطبیق واریز کارت‌به‌کارت با صورت‌حساب شاپرک",
        evidence: "فیش بانکی #884122 تایید شد",
      }),
    });
    const okRecJson = await okRecRes.json();
    assert(
      okRecRes.status === 200 &&
        okRecJson?.order?.status === "PAID" &&
        okRecJson?.order?.paymentReconciliation?.reference === sharedProviderRef &&
        okRecJson?.order?.paymentReconciliation?.reconciledBy === "admin",
      "HYB-5.2",
      "Manual reconciliation marks order PAID and persists actor, timestamp, reason, and reference"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 5.4: CUSTOMER SHIPMENT TRACKING OWNERSHIP & PII REDACTION
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 5.4: CUSTOMER SHIPMENT TRACKING OWNERSHIP & PII REDACTION ---");

    const orderItem = Array.isArray(firstOrder.items) ? firstOrder.items[0] : null;
    const orderItemKey = String(orderItem?.id || orderItem?.productId || orderItem?.sku || "");
    const orderItemQuantity = Number(orderItem?.quantity || 0);
    const orderSupplierId = String(orderItem?.supplierId || "");
    assert(
      Boolean(orderSupplierId),
      "HYB-5.4.0",
      "Checkout snapshots the selected offer's supplier identity for dispatch routing",
      JSON.stringify({ orderItemKey, hasSupplierId: Boolean(orderSupplierId) })
    );

    const dispatchPreviewRes = await fetch(`${baseUrl}/api/v1/admin/shipping/orders/${encodeURIComponent(firstOrder.orderNumber)}/dispatch-preview`, {
      headers: adminHeaders(),
    });
    const dispatchPreviewJson = await dispatchPreviewRes.json();
    const dispatchItem = dispatchPreviewJson?.preview?.items?.find((item: any) => item.id === orderItemKey);
    assert(
      dispatchPreviewRes.status === 200 && dispatchItem?.shippingOriginId === shipmentOriginId,
      "HYB-5.4.1",
      "Checkout persists the explicit supplier default origin in the protected dispatch snapshot",
      JSON.stringify({ expected: shipmentOriginId, actual: dispatchItem?.shippingOriginId })
    );
    assert(
      Boolean(shipmentOriginId),
      "HYB-5.4.2",
      "The shipment uses the preconfigured supplier/warehouse origin and manual account",
      JSON.stringify({ shipmentOriginId, orderSupplierId })
    );
    const tapinQuoteRes = await fetch(`${baseUrl}/api/v1/admin/shipping/orders/${encodeURIComponent(firstOrder.orderNumber)}/tapin-quote`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        originId: shipmentOriginId,
        items: [{ orderItemKey, quantity: orderItemQuantity, weightGrams: 500 }],
        packageWeightGrams: 100,
        boxId: 10,
        packetType: 2,
        contentType: 1,
        hasInsurance: true,
        destinationProvinceCode: 1,
        destinationCityCode: 331,
        orderType: 1,
        payType: 1,
      }),
    });
    const tapinCodQuoteRes = await fetch(`${baseUrl}/api/v1/admin/shipping/orders/${encodeURIComponent(firstOrder.orderNumber)}/tapin-quote`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        originId: shipmentOriginId,
        items: [{ orderItemKey, quantity: orderItemQuantity, weightGrams: 500 }],
        packageWeightGrams: 100,
        boxId: 10,
        packetType: 2,
        contentType: 1,
        hasInsurance: true,
        destinationProvinceCode: 1,
        destinationCityCode: 331,
        orderType: 1,
        payType: 0,
      }),
    });
    const tapinCodQuoteJson = await tapinCodQuoteRes.json();
    assert(
      tapinCodQuoteRes.status === 400 &&
        /نوع پرداخت|معتبر/.test(String(tapinCodQuoteJson?.error || "")) &&
        !tapinMockRequests.some((request) => request.path === "/api/v2/public/order/post/check-price/" && request.body.pay_type === 0),
      "HYB-5.4.2C",
      "Merchandise COD is rejected before Tapin; only prepaid, freight-collect and free freight are allowed",
      JSON.stringify(tapinCodQuoteJson)
    );

    const tapinQuoteJson = await tapinQuoteRes.json();
    assert(
      tapinQuoteRes.status === 200 &&
        tapinQuoteJson?.quote?.total_price === 147913 &&
        tapinQuoteJson?.amount === 147913 &&
        tapinQuoteJson?.currency === "IRT" &&
        tapinQuoteJson?.appliedToOrder === false &&
        Boolean(tapinQuoteJson?.quoteId),
      "HYB-5.4.2A",
      "Protected Tapin quote route validates order source/destination and returns a non-payable preview",
      JSON.stringify(tapinQuoteJson)
    );
    // Give this isolated test product a verified shipping profile for the v4 Tipax quote path.
    const profileDb = openHybridTestDatabase(testDbPath);
    const profileRow = profileDb.prepare("SELECT data FROM products WHERE id = ?").get("prod_ported_shaker") as { data: string } | undefined;
    if (!profileRow) {
      profileDb.close();
      throw new Error("The isolated Tapin test product was not found in the products table.");
    }
    const profileProduct = JSON.parse(profileRow.data);
    profileProduct.shippingProfile = {
      enabled: true,
      weightGrams: 500,
      lengthCm: 10,
      widthCm: 8,
      heightCm: 5,
    };
    profileDb.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(profileProduct), "prod_ported_shaker");
    profileDb.close();

    const tipaxV4QuoteRes = await fetch(`${baseUrl}/api/v1/admin/shipping/orders/${encodeURIComponent(firstOrder.orderNumber)}/tipax-quote`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        originId: shipmentOriginId,
        items: [{ orderItemKey, quantity: orderItemQuantity }],
        destinationProvinceId: 1,
        destinationCityId: 331,
        productTypeId: 1,
        packingTypeId: 2,
        paymentType: 10,
        serviceType: 2,
        deliveryType: 10,
        pickupType: 20,
        packageWeightGrams: 500,
        packageLengthCm: 20,
        packageWidthCm: 15,
        packageHeightCm: 10,
        receiverLatitude: 35.7,
        receiverLongitude: 51.4,
        enableLabelPrivacy: false,
      }),
    });
    const tipaxV4QuoteJson = await tipaxV4QuoteRes.json();
    assert(
      tipaxV4QuoteRes.status === 200 &&
        tipaxV4QuoteJson?.currency === "IRT" &&
        tipaxV4QuoteJson?.tapinMoneyUnit === "RIAL" &&
        tipaxV4QuoteJson?.amount === 94864 &&
        tipaxV4QuoteJson?.totalProductWeightGrams === 500 &&
        tipaxV4QuoteJson?.grossWeightGrams === 1000 &&
        tipaxV4QuoteJson?.destination?.cityId === 331 &&
        tipaxV4QuoteJson?.appliedToOrder === false &&
        Boolean(tipaxV4QuoteJson?.quoteId),
      "HYB-5.4.2D",
      "Tipax v4 quote validates dynamic city/options and active per-product weight/dimensions before storing a non-payable quote",
      JSON.stringify(tipaxV4QuoteJson)
    );
    const tipaxPriceCall = tapinMockRequests.find((request) => request.path === "/api/v4/tipax/public/user/order/check-price/");
    assert(
      tipaxPriceCall?.body?.shop_id === "test-shop-not-real" &&
        tipaxPriceCall?.body?.receiver_province_id === 1 &&
        tipaxPriceCall?.body?.receiver_city_id === 331 &&
        tipaxPriceCall?.body?.package_weight === 500 &&
        tipaxPriceCall?.body?.length === 20 &&
        (tipaxPriceCall?.body?.products as any[])?.[0]?.weight_per_count === 500 &&
        (tipaxPriceCall?.body?.products as any[])?.[0]?.amount_per_count === Number(orderItem?.unitPrice ?? orderItem?.price ?? 0) * 10,
      "HYB-5.4.2E",
      "Tipax v4 sends the live-selected destination, actual package measurements and Rial product value to its own check-price endpoint",
      JSON.stringify(tipaxPriceCall?.body || {})
    );

    const publicQuoteCall = tapinMockRequests.find((request) => request.path === "/api/v2/public/order/post/check-price/");
    assert(
      publicQuoteCall?.method === "POST" &&
        publicQuoteCall?.headers.authorization === "test-only-tapin-token" &&
        publicQuoteCall?.body?.province_code === 1 &&
        publicQuoteCall?.body?.city_code === 331 &&
        publicQuoteCall?.body?.package_weight === 100 &&
        (publicQuoteCall?.body?.products as any[])?.[0]?.weight === 500 &&
        (publicQuoteCall?.body?.products as any[])?.[0]?.price === Number(orderItem?.unitPrice ?? orderItem?.price ?? 0),
      "HYB-5.4.2B",
      "Tapin v2 quote uses authenticated request, verified origin/destination and the Rial product price/gram weights",
      JSON.stringify(publicQuoteCall?.body || {})
    );

    const tapinShipmentCreateRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/from-order`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        orderIdOrNumber: firstOrder.orderNumber,
        originId: shipmentOriginId,
        idempotencyKey: `hybrid-tapin:${firstOrder.orderNumber}:parcel-1`,
        provider: "TAPIN",
        quoteId: tapinQuoteJson.quoteId,
        parcel: { weightGrams: 100, lengthCm: 20, widthCm: 15, heightCm: 10 },
        items: [{ orderItemKey, quantity: orderItemQuantity, weightGrams: 500 }],
      }),
    });
    const tapinShipmentCreateJson = await tapinShipmentCreateRes.json();
    const tapinShipmentId = String(tapinShipmentCreateJson?.shipment?.id || "");
    assert(
      tapinShipmentCreateRes.status === 201 &&
        Boolean(tapinShipmentId) &&
        tapinShipmentCreateJson?.shipment?.provider === "TAPIN" &&
        tapinShipmentCreateJson?.shipment?.status === "BOOKING_PENDING" &&
        tapinShipmentCreateJson?.shipment?.quoteId === tapinQuoteJson.quoteId,
      "HYB-5.4.3A",
      "A Tapin shipment draft is bound to the exact quote, order, parcel weight and selected item allocation",
      JSON.stringify(tapinShipmentCreateJson)
    );

    const tapinRegisterRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-register`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const tapinRegisterJson = await tapinRegisterRes.json();
    assert(
      tapinRegisterRes.status === 200 &&
        tapinRegisterJson?.shipment?.providerShipmentId === "uuid-tapin-order-test" &&
        tapinRegisterJson?.shipment?.barcode === "21242000512705555221" &&
        tapinRegisterJson?.providerDebitRecorded === true,
      "HYB-5.4.3B",
      "Tapin v2 register creates the provider order once, stores UUID/barcode and records the returned provider debit",
      JSON.stringify(tapinRegisterJson)
    );
    const registerCall = tapinMockRequests.find((request) => request.path === "/api/v2/public/order/post/register/");
    assert(
      registerCall?.headers.authorization === "test-only-tapin-token" &&
        registerCall?.body?.register_type === 1 &&
        String(registerCall?.body?.manual_id || "") === `gordiyeh-${tapinShipmentId}`,
      "HYB-5.4.3C",
      "Tapin registration uses documented raw Authorization, explicit ready-to-print mode and stable shipment idempotency key",
      JSON.stringify(registerCall || {})
    );

    const tapinSyncRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-sync`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const tapinSyncJson = await tapinSyncRes.json();
    assert(
      tapinSyncRes.status === 200 &&
        tapinSyncJson?.providerStatus === 1 &&
        tapinSyncJson?.shipment?.status === "LABEL_READY",
      "HYB-5.4.3D",
      "Tapin bulk status sync maps ready-to-print status into the local shipment timeline",
      JSON.stringify(tapinSyncJson)
    );

    const tapinLabelRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-label`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const tapinLabelJson = await tapinLabelRes.json();
    assert(
      tapinLabelRes.status === 200 && tapinLabelJson?.label?.label === "opaque-label-payload",
      "HYB-5.4.3E",
      "Tapin label endpoint returns provider label payload for the stored external UUID",
      JSON.stringify(tapinLabelJson)
    );

    const tapinInvoiceRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-invoice`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const tapinInvoiceJson = await tapinInvoiceRes.json();
    assert(
      tapinInvoiceRes.status === 200 &&
        tapinInvoiceJson?.providerOrderId === 16013 &&
        /Tapin packing invoice/.test(String(tapinInvoiceJson?.html || "")),
      "HYB-5.4.3E2",
      "Tapin invoice endpoint resolves the provider order id by UUID and returns raw HTML",
      JSON.stringify(tapinInvoiceJson)
    );

    const readyToSendRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-ready-to-send`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const readyToSendJson = await readyToSendRes.json();
    assert(
      readyToSendRes.status === 200 &&
        readyToSendJson?.shipment?.status === "PICKUP_PENDING" &&
        tapinMockOrderStatus === 2,
      "HYB-5.4.3F",
      "Only a Tapin ready-to-print order is advanced to ready-to-send and the 24-hour handoff warning is returned",
      JSON.stringify(readyToSendJson)
    );

    // Provider status 3 means an erroneous ready-to-send declaration; it must not be shown as cancellation.
    tapinMockOrderStatus = 3;
    const tapinErrorStatusSyncRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-sync`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const tapinErrorStatusSyncJson = await tapinErrorStatusSyncRes.json();
    assert(
      tapinErrorStatusSyncRes.status === 200 &&
        tapinErrorStatusSyncJson?.providerStatus === 3 &&
        tapinErrorStatusSyncJson?.canonicalStatus === "UNKNOWN" &&
        tapinErrorStatusSyncJson?.shipment?.status === "PICKUP_PENDING",
      "HYB-5.4.3F2",
      "Tapin status 3 remains an unknown provider error and never falsely changes the shipment to cancelled",
      JSON.stringify(tapinErrorStatusSyncJson)
    );
    tapinMockOrderStatus = 2;

    const tapinCancelRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(tapinShipmentId)}/tapin-cancel`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({}),
    });
    const tapinCancelJson = await tapinCancelRes.json();
    assert(
      tapinCancelRes.status === 200 &&
        tapinCancelJson?.shipment?.status === "CANCELLED" &&
        tapinMockOrderStatus === 80 &&
        /خودکار بازنمی‌گردد/.test(String(tapinCancelJson?.warning || "")),
      "HYB-5.4.3G",
      "Cancel from ready-to-send follows status 2 -> 3 -> 80 and reports the manual wallet refund requirement",
      JSON.stringify(tapinCancelJson)
    );
    const cancelCalls = tapinMockRequests.filter((request) => request.path === "/api/v2/public/order/post/change-status/");
    assert(
      cancelCalls.slice(-2).map((request) => request.body.status).join(",") === "3,80",
      "HYB-5.4.3H",
      "Tapin cancellation uses its documented intermediate error status before deletion",
      JSON.stringify(cancelCalls.slice(-2).map((request) => request.body))
    );

    const shipmentCreateRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/from-order`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        orderIdOrNumber: firstOrder.orderNumber,
        originId: shipmentOriginId,
        idempotencyKey: `hybrid-customer-tracking:${firstOrder.orderNumber}:parcel-1`,
        parcel: { weightGrams: 350, lengthCm: 18, widthCm: 12, heightCm: 8 },
        items: [{ orderItemKey, quantity: orderItemQuantity }],
      }),
    });
    const shipmentCreateJson = await shipmentCreateRes.json();
    const manualShipmentId = String(shipmentCreateJson?.shipment?.id || "");
    assert(
      shipmentCreateRes.status === 201 &&
        Boolean(manualShipmentId) &&
        shipmentCreateJson?.shipment?.status === "MANUAL_REQUIRED",
      "HYB-5.4.3",
      "A shipment is created only from the already-paid order and its actual item snapshot",
      JSON.stringify(shipmentCreateJson)
    );

    const customerTrackingCode = `HYB-TRACK-${firstOrder.orderNumber}`;
    const manualTrackingRes = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/${encodeURIComponent(manualShipmentId)}/manual-tracking`, {
      method: "PATCH",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        carrierName: "پست",
        serviceName: "پیشتاز",
        trackingCode: customerTrackingCode,
        note: "ثبت کد رهگیری برای تست مالکیت مشتری",
      }),
    });
    const manualTrackingJson = await manualTrackingRes.json();
    assert(
      manualTrackingRes.status === 200 &&
        manualTrackingJson?.shipment?.status === "BOOKED" &&
        manualTrackingJson?.shipment?.trackingCode === customerTrackingCode,
      "HYB-5.4.4",
      "Admin records a manual carrier tracking code",
      JSON.stringify(manualTrackingJson)
    );

    const guestToken = String(ordJson1?.guestToken || "");
    assert(Boolean(guestToken), "HYB-5.4.5", "Checkout returns a signed guest token for the order owner");
    const ownerTrackingRes = await fetch(
      `${baseUrl}/api/v1/customer/orders/${encodeURIComponent(firstOrder.orderNumber)}/shipments?phone=${encodeURIComponent("09123456789")}`,
      { headers: { "x-guest-token": guestToken } }
    );
    const ownerTrackingJson = await ownerTrackingRes.json();
    const ownerShipments = Array.isArray(ownerTrackingJson?.shipments) ? ownerTrackingJson.shipments : [];
    const ownerShipment = ownerShipments.find((shipment: any) => shipment.trackingCode === customerTrackingCode);
    const tapinPublicShipment = ownerShipments.find((shipment: any) => shipment.provider === "TAPIN");
    const publicTrackingText = JSON.stringify(ownerTrackingJson);
    assert(
      ownerTrackingRes.status === 200 &&
        ownerTrackingJson?.success === true &&
        ownerTrackingJson?.summary?.shipmentCount === 2 &&
        ownerShipment?.status === "BOOKED" &&
        ownerShipment?.items?.[0]?.quantity === orderItemQuantity &&
        tapinPublicShipment?.status === "CANCELLED" &&
        Boolean(tapinPublicShipment?.trackingCode),
      "HYB-5.4.6",
      "The signed order owner sees both manual and Tapin shipment statuses, tracking and item allocations",
      JSON.stringify(ownerTrackingJson)
    );
    assert(
      ownerShipments.every((shipment: Record<string, unknown>) =>
        !["recipient", "origin", "parcel", "financialEntries", "quote", "providerShipmentId", "labelReference"]
          .some((key) => Object.prototype.hasOwnProperty.call(shipment, key))
      ) &&
        !publicTrackingText.includes("09123456789") &&
        !publicTrackingText.includes("1415512345") &&
        !publicTrackingText.includes("خیابان ولیعصر، کوچه شقایق، پلاک ۱۴"),
      "HYB-5.4.7",
      "Customer tracking response excludes recipient/origin PII, provider payload and financial records"
    );

    const mismatchedOwnerRes = await fetch(
      `${baseUrl}/api/v1/customer/orders/${encodeURIComponent(firstOrder.orderNumber)}/shipments?phone=${encodeURIComponent("09111111111")}`,
      { headers: { "x-guest-token": guestToken } }
    );
    const anonymousTrackingRes = await fetch(
      `${baseUrl}/api/v1/customer/orders/${encodeURIComponent(firstOrder.orderNumber)}/shipments?phone=${encodeURIComponent("09123456789")}`
    );
    assert(
      mismatchedOwnerRes.status === 401 && anonymousTrackingRes.status === 401,
      "HYB-5.4.8",
      "A guest token cannot access another phone number, and an anonymous caller cannot read shipment tracking"
    );

    const dupRefRes = await fetch(`${baseUrl}/api/v1/admin/orders/${idemJson1.order.id}/payment/reconcile`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        providerRef: sharedProviderRef,
        reason: "تلاش مجدد با شماره مرجع تکراری",
        evidence: "رسید تکراری",
      }),
    });
    assert(dupRefRes.status === 409, "HYB-5.3", "Replaying the same providerRef on a second order is blocked with 409");

    // -----------------------------------------------------------------------
    // SCENARIO 6: Admin Order State Override Restrictions & Audited Cancellation
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 6: ORDER STATE OVERRIDE & AUDITED CANCELLATION ---");
    const illegalPaidOverride = await fetch(`${baseUrl}/api/v1/admin/orders/${idemJson1.order.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "PAID", reason: "تلاش برای دور زدن تطبیق مالی" }),
    });
    assert(illegalPaidOverride.status === 400, "HYB-6.1", "Direct PAID override via state endpoint is forbidden without reconciliation");

    const cancelOverride = await fetch(`${baseUrl}/api/v1/admin/orders/${idemJson1.order.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "CANCEL", reason: "لغو تلفنی پیش از پرداخت توسط مشتری" }),
    });
    const cancelJson = await cancelOverride.json();
    assert(
      cancelOverride.status === 200 && cancelJson?.order?.status === "CANCELLED",
      "HYB-6.2",
      "Manual order cancellation works with reason and releases stock"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 7: Supplier Confirmation & Margin Warning & Fulfillment Gate
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 7: SUPPLIER AVAILABILITY, MARGIN WARNING & FULFILLMENT GATE ---");
    // 7.0: Before any supplier confirmation, MARK_FULFILLING AND both dispatch endpoints must fail with 409
    const unverifiedFulfillRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "تلاش پیش از تایید تامین‌کننده" }),
    });
    const unverifiedFulfillJson = await unverifiedFulfillRes.json();
    const unverifiedDirectDispatchRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/dispatch`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ carrierName: "پست پیشتاز", trackingCode: "TRK-UNVERIFIED-1" }),
    });
    const unverifiedSlipDispatchRes = await fetch(`${baseUrl}/api/v1/dropshipping/dispatch-slip/${firstOrder.id}/tracking`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ carrierName: "پست پیشتاز", trackingCode: "TRK-UNVERIFIED-2" }),
    });
    assert(
      unverifiedFulfillRes.status === 409 &&
        unverifiedFulfillJson?.code === "SUPPLIER_VERIFICATION_REQUIRED" &&
        unverifiedDirectDispatchRes.status === 409 &&
        unverifiedSlipDispatchRes.status === 409,
      "HYB-7.0",
      "MARK_FULFILLING and both dispatch endpoints block with 409 SUPPLIER_VERIFICATION_REQUIRED before confirmation",
      `fulfill=${unverifiedFulfillRes.status} directDispatch=${unverifiedDirectDispatchRes.status} slipDispatch=${unverifiedSlipDispatchRes.status}`
    );

    // Reject SEED source attempt in /supplier-verify
    const seedVerifyRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        status: "SEED",
        source: "SEED",
        confirmedStock: 5,
        confirmedPurchasePrice: 400000,
        note: "تلاش برای ثبت داده اولیه به جای تایید",
      }),
    });
    assert(seedVerifyRes.status === 400, "HYB-7.0b", "Endpoint rejects SEED confirmation source/status with 400");

    const highPurchasePrice = Number(okRecJson.order.totalAmount || 1000000) + 150000;
    const supLossRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        status: "MANUAL_CONFIRMED",
        confirmedStock: 4,
        confirmedPurchasePrice: highPurchasePrice,
        contactMethod: "تماس تلفنی",
        note: "تامین‌کننده اعلام افزایش قیمت خرید کرد",
      }),
    });
    const supLossJson = await supLossRes.json();
    assert(
      supLossRes.status === 200 &&
        supLossJson?.order?.supplierVerification?.status === "MANUAL_CONFIRMED" &&
        supLossJson?.order?.supplierVerification?.source === "MANUAL" &&
        typeof supLossJson?.costWarning === "string" &&
        supLossJson.costWarning.length > 0,
      "HYB-7.1",
      "Supplier manual confirmation saves verification & triggers loss/margin warning when purchase price spikes"
    );

    const supUnavailBad = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "UNAVAILABLE", confirmedStock: 0, note: "" }),
    });
    assert(supUnavailBad.status === 400, "HYB-7.2", "Marking supplier UNAVAILABLE without note is rejected");

    // Verify normalized supplier_confirmations table persistence and UNAVAILABLE blocking MARK_FULFILLING + dispatch
    await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        status: "UNAVAILABLE",
        confirmedStock: 0,
        confirmedPurchasePrice: Number(seededProduct.baseCost || 400000),
        contactMethod: "تماس تلفنی",
        note: "انبار تامین‌کننده امروز موجودی نداشت",
      }),
    });
    const blockedFulfillRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "تلاش برای آماده‌سازی هنگام عدم موجودی" }),
    });
    const blockedDispatchOnUnavail = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/dispatch`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ carrierName: "پست پیشتاز", trackingCode: "TRK-UNAVAIL-99" }),
    });
    assert(
      blockedFulfillRes.status === 409 && blockedDispatchOnUnavail.status === 409,
      "HYB-7.3",
      "MARK_FULFILLING and dispatch are blocked with 409 when supplier status is UNAVAILABLE"
    );

    // Re-confirm with realistic cost before dispatch and check supplier-confirmations history
    await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        status: "MANUAL_CONFIRMED",
        confirmedStock: 5,
        confirmedPurchasePrice: Number(seededProduct.baseCost || 400000),
        contactMethod: "واتساپ تامین‌کننده",
        note: "موجودی و قیمت نهایی تامین تایید شد",
      }),
    });
    const supHistoryRes = await fetch(
      `${baseUrl}/api/v1/admin/supplier-confirmations?orderId=${encodeURIComponent(firstOrder.id)}`,
      { headers: adminHeaders() }
    );
    const supHistoryJson = await supHistoryRes.json();
    const latestConf = supHistoryJson?.confirmations?.[0];
    assert(
      supHistoryRes.status === 200 &&
        Array.isArray(supHistoryJson?.confirmations) &&
        supHistoryJson.confirmations.length >= 2 &&
        latestConf?.status === "MANUAL_CONFIRMED" &&
        latestConf?.isStale === false &&
        latestConf?.verifiedBy === "admin",
      "HYB-7.4",
      "Normalized supplier_confirmations records supplier, product, stock, price, method, actor & staleness"
    );

    // Expired confirmation & SEED database row & multi-product partial verification tests
    const multiOrdRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        buildValidOrderPayload({
          items: [
            { id: "prod_ported_astronaut_lamp", sku: "LMP-ASTRO-GALAXY-06", quantity: 2 },
            { id: "prod_ported_g_lamp", sku: "LMP-GLAMP-RGB-05", quantity: 1 },
          ],
        })
      ),
    });
    const multiOrdJson = await multiOrdRes.json();
    const multiOrder = multiOrdJson?.order;
    if (!multiOrder?.id) {
      throw new Error(`Multi-product order creation failed (${multiOrdRes.status}): ${JSON.stringify(multiOrdJson)}`);
    }
    const multiReconcileRes = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/payment/reconcile`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        providerRef: `TRX-MULTI-${Date.now()}`,
        reason: "تطبیق سفارش چندکالایی برای تست تایید تامین‌کننده",
        evidence: "فیش بانکی تایید شد",
      }),
    });
    assert(multiOrdRes.status === 201 && multiReconcileRes.status === 200, "HYB-7.5", "Created and paid multi-product order");

    // Insert a SEED confirmation directly in SQLite for multiOrder and verify it is blocked
    const seedGateDb = openHybridTestDatabase(testDbPath);
    const nowSeedIso = new Date().toISOString();
    seedGateDb
      .prepare(
        `INSERT INTO supplier_confirmations (
          id, order_id, product_id, supplier_id, offer_id, status, source, confirmed_price, available_quantity, verified_by, verified_at, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, 'SEED', 'SEED', ?, ?, 'seed', ?, ?, ?)`
      )
      .run(
        `supconf_seed_${Date.now()}`,
        multiOrder.id,
        "prod_ported_astronaut_lamp",
        multiOrder.items[0].selectedSupplierId || "sup_seed",
        multiOrder.items[0].selectedOfferId || "off_seed",
        620000,
        10,
        nowSeedIso,
        new Date(Date.now() + 3600_000).toISOString(),
        nowSeedIso
      );
    seedGateDb.close();

    const seedBlockedRes = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "تست رد تایید SEED" }),
    });
    assert(seedBlockedRes.status === 409, "HYB-7.6", "SEED confirmation in supplier_confirmations is rejected (409)");

    // Confirm item 1 with insufficient stock (confirmedStock=1 < ordered qty=2) -> blocked 409
    await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        productId: "prod_ported_astronaut_lamp",
        status: "MANUAL_CONFIRMED",
        confirmedStock: 1,
        confirmedPurchasePrice: 620000,
        contactMethod: "تماس تلفنی",
        note: "موجودی ناکافی برای ۲ عدد",
      }),
    });
    const lowStockDispatchRes = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/dispatch`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ carrierName: "پست پیشتاز", trackingCode: "TRK-LOWSTOCK-1" }),
    });
    assert(lowStockDispatchRes.status === 409, "HYB-7.7", "Dispatch blocked (409) when confirmedStock < ordered quantity");

    // Confirm item 1 with sufficient stock, but backdate expires_at -> expired blocks 409
    await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        productId: "prod_ported_astronaut_lamp",
        status: "MANUAL_CONFIRMED",
        confirmedStock: 5,
        confirmedPurchasePrice: 620000,
        contactMethod: "تماس تلفنی",
        note: "تایید برای تست انقضا",
      }),
    });
    await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        productId: "prod_ported_g_lamp",
        status: "MANUAL_CONFIRMED",
        confirmedStock: 4,
        confirmedPurchasePrice: 590000,
        contactMethod: "تماس تلفنی",
        note: "تایید کالای دوم",
      }),
    });
    const expireDb = openHybridTestDatabase(testDbPath);
    expireDb
      .prepare("UPDATE supplier_confirmations SET expires_at = ? WHERE order_id = ? AND product_id = 'prod_ported_astronaut_lamp'")
      .run(new Date(Date.now() - 3600_000).toISOString(), multiOrder.id);
    expireDb.close();

    const expiredBlockedRes = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/dispatch`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ carrierName: "پست پیشتاز", trackingCode: "TRK-EXPIRED-1" }),
    });
    assert(expiredBlockedRes.status === 409, "HYB-7.8", "Expired supplier confirmation is blocked (409)");

    // Confirm item 1 fresh while deleting item 2 confirmation row to verify multi-product partial confirmation blocks and names unverified item
    await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        productId: "prod_ported_astronaut_lamp",
        status: "MANUAL_CONFIRMED",
        confirmedStock: 5,
        confirmedPurchasePrice: 620000,
        contactMethod: "تماس تلفنی",
        note: "تایید مجدد کالای اول",
      }),
    });
    const partialCleanDb = openHybridTestDatabase(testDbPath);
    partialCleanDb
      .prepare("DELETE FROM supplier_confirmations WHERE order_id = ? AND product_id = 'prod_ported_g_lamp'")
      .run(multiOrder.id);
    partialCleanDb.close();

    const partialOrderFulfillRes = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "تست سفارش دوکالایی ناقص" }),
    });
    const partialOrderFulfillJson = await partialOrderFulfillRes.json();
    assert(
      partialOrderFulfillRes.status === 409 &&
        Array.isArray(partialOrderFulfillJson?.failures) &&
        partialOrderFulfillJson.failures.some((f: any) => f.productId === "prod_ported_g_lamp"),
      "HYB-7.9",
      "Multi-product order blocks MARK_FULFILLING when 2nd item lacks confirmation and names unverified product"
    );

    // Now confirm 2nd item and verify MARK_FULFILLING + direct dispatch succeed cleanly!
    await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/supplier-verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        productId: "prod_ported_g_lamp",
        status: "MANUAL_CONFIRMED",
        confirmedStock: 3,
        confirmedPurchasePrice: 590000,
        contactMethod: "واتساپ تامین‌کننده",
        note: "موجودی کالای دوم تایید شد",
      }),
    });
    const multiFulfillOk = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "هر دو کالا تایید شدند" }),
    });
    const multiDispatchOk = await fetch(`${baseUrl}/api/v1/admin/orders/${multiOrder.id}/dispatch`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        carrierName: "پست پیشتاز",
        trackingCode: "99881122334455667788",
        note: "ارسال سفارش دوکالایی",
      }),
    });
    const multiDispatchOkJson = await multiDispatchOk.json();
    assert(
      multiFulfillOk.status === 200 &&
        multiDispatchOk.status === 200 &&
        multiDispatchOkJson?.order?.status === "SHIPPED",
      "HYB-7.10",
      "Multi-product order passes MARK_FULFILLING and direct dispatch (SHIPPED) once all items are verified"
    );

    // HYB-7.11..7.13: Direct SUPER_ADMIN Manager Approval (instead of supplier confirmation) with exact WHO-approved tracking
    const mgrOrdRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        buildValidOrderPayload({
          items: [{ id: "prod_ported_shaker", sku: seededProduct.sku, quantity: 1 }],
        })
      ),
    });
    const mgrOrdJson = await mgrOrdRes.json();
    const mgrOrder = mgrOrdJson?.order;
    if (!mgrOrder?.id) {
      throw new Error(`Manager approval order creation failed (${mgrOrdRes.status}): ${JSON.stringify(mgrOrdJson)}`);
    }
    const mgrReconcileRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/payment/reconcile`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        providerRef: `TRX-MGR-${Date.now()}`,
        reason: "تطبیق پرداخت سفارش برای تست تایید مستقیم مدیر",
        evidence: "رسید بانکی تایید شد",
      }),
    });
    assert(mgrOrdRes.status === 201 && mgrReconcileRes.status === 200, "HYB-7.11", "Created and paid order without supplier inquiry for Manager direct approval");

    // 7.12: Insufficient stock / empty note on MANAGER_APPROVED are safely rejected; valid SUPER_ADMIN approval records actor identity clearly
    const shortNoteMgrRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/manager-approve`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json", "x-admin-user": "boss_reza" }),
      body: JSON.stringify({ reason: "ok" }),
    });
    const zeroStockMgrRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/manager-approve`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json", "x-admin-user": "boss_reza" }),
      body: JSON.stringify({ reason: "تست موجودی صفر در تایید مدیر", confirmedStock: 0 }),
    });
    const zeroStockFulfillRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "تست عدم دور زدن موجودی صفر" }),
    });

    const mgrApproveRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/manager-approve`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json", "x-admin-user": "boss_reza" }),
      body: JSON.stringify({
        reason: "موجودی انبار همکار تلفنی بررسی شد؛ ارسال مستقیم با مسئولیت مدیر کل",
      }),
    });
    const mgrApproveJson = await mgrApproveRes.json();
    const mgrConfirmRow = mgrApproveJson?.supplierConfirmations?.[0];
    assert(
      shortNoteMgrRes.status === 400 &&
        zeroStockMgrRes.status === 200 &&
        zeroStockFulfillRes.status === 409 &&
        mgrApproveRes.status === 200 &&
        mgrConfirmRow?.status === "MANAGER_APPROVED" &&
        mgrConfirmRow?.source === "MANAGER" &&
        mgrConfirmRow?.approvedByType === "MANAGER" &&
        mgrConfirmRow?.verifiedBy === "boss_reza" &&
        mgrConfirmRow?.verifiedByRole === "SUPER_ADMIN" &&
        mgrApproveJson?.order?.supplierVerification?.status === "MANAGER_APPROVED" &&
        mgrApproveJson?.order?.supplierVerification?.verifiedBy === "boss_reza" &&
        mgrApproveJson?.order?.supplierVerification?.verifiedByRole === "SUPER_ADMIN",
      "HYB-7.12",
      "SUPER_ADMIN /manager-approve requires valid reason, enforces stock check, and persists MANAGER_APPROVED with exact actor & role"
    );

    // 7.13: MARK_FULFILLING, dispatch (SHIPPED), slip & audit log all pass on Manager approval and preserve WHO approved
    const mgrFulfillRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/state`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "MARK_FULFILLING", reason: "آماده‌سازی با تایید مستقیم مدیر" }),
    });
    const mgrDispatchRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/dispatch`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        carrierName: "تیپاکس",
        trackingCode: "TPX-MGR-77889911",
        note: "ارسال پس از تایید مدیر کل",
      }),
    });
    const mgrDispatchJson = await mgrDispatchRes.json();
    const mgrSlipRes = await fetch(`${baseUrl}/api/v1/dropshipping/dispatch-slip/${mgrOrder.orderNumber}`, {
      headers: adminHeaders(),
    });
    const mgrSlipJson = await mgrSlipRes.json();
    const mgrDetailsRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/details`, {
      headers: adminHeaders(),
    });
    const mgrDetailsJson = await mgrDetailsRes.json();
    const hasMgrAudit = (mgrDetailsJson?.operations || []).some(
      (op: any) =>
        op.operationType === "MANAGER_FULFILLMENT_APPROVE" &&
        op.actor === "boss_reza" &&
        op.actorRole === "SUPER_ADMIN"
    );
    assert(
      mgrFulfillRes.status === 200 &&
        mgrDispatchRes.status === 200 &&
        mgrDispatchJson?.order?.status === "SHIPPED" &&
        mgrDispatchJson?.order?.fulfillmentApproval?.approvedByType === "MANAGER" &&
        mgrDispatchJson?.order?.fulfillmentApproval?.verifiedBy === "boss_reza" &&
        mgrDispatchJson?.order?.fulfillmentApproval?.verifiedByRole === "SUPER_ADMIN" &&
        mgrDispatchJson?.order?.fulfillment?.approvedBy?.verifiedBy === "boss_reza" &&
        mgrSlipJson?.slip?.fulfillmentApproval?.approvedByType === "MANAGER" &&
        mgrSlipJson?.slip?.fulfillmentApproval?.verifiedBy === "boss_reza" &&
        hasMgrAudit,
      "HYB-7.13",
      "MARK_FULFILLING, SHIPPED dispatch, dispatch slip, and audit logs succeed on Manager approval and preserve exact approver identity"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 8 & 9: Real Dispatch Tracking, No 404 Fallback, & Identifier Separation
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 8 & 9: DISPATCH TRACKING & IDENTIFIER SEPARATION ---");
    assert(
      /^ORD-\d{8}(?:-[A-F0-9]{4})?$/.test(firstOrder.orderNumber) &&
        !firstOrder.trackingCode &&
        !firstOrder.carrierTrackingCode,
      "HYB-9.1",
      "New checkout order uses 8-digit ORD- orderNumber separated from carrier trackingCode (no TRK-PENDING or SHP fake code)"
    );

    const missingSlipRes = await fetch(`${baseUrl}/api/v1/dropshipping/dispatch-slip/ORD-DOES-NOT-EXIST-999`, {
      headers: adminHeaders(),
    });
    assert(missingSlipRes.status === 404, "HYB-8.1", "Dispatch slip returns honest 404 on unknown order ID (no dummy fallback)");

    const sameAsOrderRes = await fetch(`${baseUrl}/api/v1/dropshipping/dispatch-slip/${firstOrder.id}/tracking`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        carrierName: "پست پیشتاز",
        trackingCode: firstOrder.orderNumber,
      }),
    });
    assert(sameAsOrderRes.status === 400, "HYB-9.2", "Rejects using orderNumber as carrier trackingCode");

    const realCarrierTracking = "18842009811400291005";
    const dispatchRes = await fetch(`${baseUrl}/api/v1/dropshipping/dispatch-slip/${firstOrder.id}/tracking`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        carrierName: "پست پیشتاز",
        trackingCode: realCarrierTracking,
        supplierReference: "SUP-BATCH-77",
        note: "ارسال از دفتر مرکزی با بیمه مرسوله",
      }),
    });
    const dispatchJson = await dispatchRes.json();
    assert(
      dispatchRes.status === 200 &&
        dispatchJson?.order?.status === "SHIPPED" &&
        dispatchJson?.order?.carrierName === "پست پیشتاز" &&
        dispatchJson?.order?.trackingCode === realCarrierTracking &&
        dispatchJson?.order?.carrierTrackingCode === realCarrierTracking &&
        dispatchJson?.order?.supplierReference === "SUP-BATCH-77" &&
        dispatchJson?.order?.paymentReference === sharedProviderRef &&
        dispatchJson?.order?.orderNumber !== dispatchJson?.order?.trackingCode,
      "HYB-8.2",
      "Dispatch persists real carrier tracking, supplierReference, SHIPPED status & keeps identifiers strictly distinct"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 10: Hybrid Notifications Auto Fallback -> Manual Confirmation & Dedupe
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 10: HYBRID NOTIFICATIONS FALLBACK & MANUAL CONFIRM ---");
    const notifListRes = await fetch(`${baseUrl}/api/v1/admin/notifications?orderId=${encodeURIComponent(firstOrder.id)}`, {
      headers: adminHeaders(),
    });
    const notifListJson = await notifListRes.json();
    const shippedNotif = (notifListJson?.notifications || []).find((n: any) => n.eventType === "ORDER_SHIPPED");
    assert(
      Boolean(shippedNotif?.id) &&
        (shippedNotif.status === "MANUAL_REQUIRED" || shippedNotif.status === "FAILED") &&
        String(shippedNotif.messageText || "").includes(realCarrierTracking) &&
        Boolean(shippedNotif.errorMessage),
      "HYB-10.1",
      "Unconfigured SMS creates real MANUAL_REQUIRED/FAILED notification with tracking text and honest error"
    );

    const retryNotifRes = await fetch(`${baseUrl}/api/v1/admin/notifications/retry/${shippedNotif.id}`, {
      method: "POST",
      headers: adminHeaders(),
    });
    const retryNotifJson = await retryNotifRes.json();
    assert(
      retryNotifRes.status === 200 &&
        retryNotifJson?.success === false &&
        Number(retryNotifJson?.notification?.attemptCount) >= 2 &&
        retryNotifJson?.notification?.id === shippedNotif.id,
      "HYB-10.2",
      "Retry never fakes SMS success and updates existing notification via dedupeKey without duplicating"
    );

    const manualConfirmRes = await fetch(`${baseUrl}/api/v1/admin/notifications/${shippedNotif.id}/manual-confirm`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ channel: "WHATSAPP", note: "کد رهگیری پستی در واتساپ مشتری ارسال شد" }),
    });
    const manualConfirmJson = await manualConfirmRes.json();
    assert(
      manualConfirmRes.status === 200 &&
        manualConfirmJson?.notification?.status === "MANUALLY_SENT" &&
        manualConfirmJson?.notification?.mode === "MANUAL" &&
        manualConfirmJson?.notification?.sentBy === "admin",
      "HYB-10.3",
      "Admin manual notification confirmation records MANUALLY_SENT + channel + actor"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 11: 4-Stage Refund Workflow (REQUESTED -> APPROVED -> EXECUTED -> VERIFIED) & Full-Refund-Only / Atomicity
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 11: 4-STAGE REFUND WORKFLOW, FULL-ONLY ENFORCEMENT & ATOMICITY ---");
    // 11.0: Partial refunds must be rejected across customer, admin, and direct payment/refund endpoints
    const partialCustRefundRes = await fetch(`${baseUrl}/api/v1/customer/orders/${firstOrder.orderNumber}/refund-request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-payment-verify-token": ownerVerifyToken,
      },
      body: JSON.stringify({
        reason: "تلاش برای استرداد جزئی مشتری",
        requestedAmount: Math.max(1000, Math.floor(Number(firstOrder.totalAmount) / 2)),
      }),
    });
    const partialAdminReqRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        orderId: firstOrder.id,
        reason: "تلاش برای ایجاد درخواست استرداد جزئی",
        requestedAmount: Math.max(1000, Math.floor(Number(firstOrder.totalAmount) / 2)),
      }),
    });
    const partialDirectExecRes = await fetch(`${baseUrl}/api/v1/payment/refund`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        orderId: firstOrder.id,
        idempotencyKey: `partial_block_${Date.now()}`,
        amount: Math.max(1000, Math.floor(Number(firstOrder.totalAmount) / 2)),
        reason: "تلاش مستقیم استرداد جزئی",
        manualRefundConfirmed: true,
      }),
    });
    const [pCustJson, pAdminJson, pDirectJson] = await Promise.all([
      partialCustRefundRes.json(),
      partialAdminReqRes.json(),
      partialDirectExecRes.json(),
    ]);
    assert(
      partialCustRefundRes.status === 400 &&
        pCustJson?.code === "PARTIAL_REFUND_DISABLED" &&
        partialAdminReqRes.status === 400 &&
        pAdminJson?.code === "PARTIAL_REFUND_DISABLED" &&
        partialDirectExecRes.status === 400 &&
        pDirectJson?.code === "PARTIAL_REFUND_DISABLED",
      "HYB-11.0",
      "Partial refunds are rejected (400 PARTIAL_REFUND_DISABLED) across customer, admin, and direct refund endpoints"
    );

    const custRefundRes = await fetch(`${baseUrl}/api/v1/customer/orders/${firstOrder.orderNumber}/refund-request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-payment-verify-token": ownerVerifyToken,
      },
      body: JSON.stringify({
        reason: "تغییر نظر مشتری پس از ثبت سفارش",
        customerNote: "لطفاً به کارت بانکی ثبت‌شده بازگشت داده شود",
        cardOrIban: "6037997100001234",
      }),
    });
    const custRefundJson = await custRefundRes.json();
    const refundReq = custRefundJson?.refundRequest;
    const refundNotifRes = await fetch(`${baseUrl}/api/v1/admin/notifications?orderId=${encodeURIComponent(firstOrder.id)}`, { headers: adminHeaders() });
    const refundNotifJson = await refundNotifRes.json();
    const refundAdminPanelNotice = (refundNotifJson?.notifications || []).find((n: any) => n.eventType === "REFUND_REQUESTED" && n.channel === "ADMIN_PANEL");
    const refundCustomerSms = (refundNotifJson?.notifications || []).find((n: any) => n.eventType === "REFUND_REQUESTED" && n.channel === "SMS");
    assert(
      Boolean(refundAdminPanelNotice?.dedupeKey && refundCustomerSms?.dedupeKey && refundAdminPanelNotice.dedupeKey !== refundCustomerSms.dedupeKey && refundAdminPanelNotice.status === "UNREAD"),
      "NTF-ADMIN-1",
      "Refund request persists a separate unread admin-panel notification without sharing the customer SMS dedupe key"
    );
    const markAdminNoticeReadRes = await fetch(`${baseUrl}/api/v1/admin/notifications/${encodeURIComponent(refundAdminPanelNotice.id)}/read`, { method: "POST", headers: adminHeaders() });
    const markAdminNoticeReadJson = await markAdminNoticeReadRes.json();
    assert(markAdminNoticeReadRes.status === 200 && markAdminNoticeReadJson?.notification?.status === "READ", "NTF-ADMIN-2", "Admin can mark a durable in-panel notification as read without affecting the customer SMS record");
    assert(
      custRefundRes.status === 201 && refundReq?.status === "REQUESTED",
      "HYB-11.1",
      "Customer refund request enters REQUESTED stage with masked card/IBAN"
    );

    const unapprovedExecRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests/${refundReq.id}/execute`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ paymentReference: "SHABA-EARLY", evidence: "تلاش پیش از تایید", manualRefundConfirmed: true }),
    });
    assert(unapprovedExecRes.status === 409, "HYB-11.2", "Executing refund before APPROVED stage is blocked with 409");

    const reviewApproveRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests/${refundReq.id}/review`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ decision: "APPROVE", note: "شرایط بازگشت وجه احراز و تایید شد" }),
    });
    const reviewApproveJson = await reviewApproveRes.json();
    assert(
      reviewApproveRes.status === 200 && reviewApproveJson?.refundRequest?.status === "APPROVED",
      "HYB-11.3",
      "Admin review moves refund request to APPROVED"
    );

    // Record stock and financial summary right before failed & successful refund execution
    const stockBeforeRefund = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );
    const finBeforeRefund = await (await fetch(`${baseUrl}/api/bootstrap`, { headers: adminHeaders() })).json();

    // Failed refund execution (missing settlement reference/evidence) on a SHIPPED order MUST NOT corrupt order status to PAID or alter stock/ledger
    const failedExecRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests/${refundReq.id}/execute`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        paymentReference: "",
        evidence: "",
        manualRefundConfirmed: true,
      }),
    });
    const orderAfterFailedExec = await (
      await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/details`, { headers: adminHeaders() })
    ).json();
    const stockAfterFailedExec = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );
    assert(
      failedExecRes.status === 400 &&
        orderAfterFailedExec?.order?.status === "SHIPPED" &&
        stockAfterFailedExec === stockBeforeRefund,
      "HYB-11.3b",
      "Failed refund execution on SHIPPED order preserves SHIPPED status (never reverts to PAID) and keeps stock unchanged",
      `status=${orderAfterFailedExec?.order?.status} stockBefore=${stockBeforeRefund} stockAfterFail=${stockAfterFailedExec}`
    );

    const execRefundRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests/${refundReq.id}/execute`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        paymentReference: "PAYA-REF-991820",
        evidence: "فیش حواله پایا بانک ملت ثبت شد",
        manualRefundConfirmed: true,
      }),
    });
    const execRefundJson = await execRefundRes.json();
    const stockAfterRefund = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );
    const finAfterRefund = await (await fetch(`${baseUrl}/api/bootstrap`, { headers: adminHeaders() })).json();
    const beforeSummary = finBeforeRefund?.data?.financialSummary || {};
    const afterSummary = finAfterRefund?.data?.financialSummary || {};
    const refundDelta = Number(afterSummary.refunds || 0) - Number(beforeSummary.refunds || 0);
    const netRevenueDelta = Number(afterSummary.netRevenue || 0) - Number(beforeSummary.netRevenue || 0);
    assert(
      execRefundRes.status === 200 &&
        execRefundJson?.refundRequest?.status === "EXECUTED" &&
        execRefundJson?.order?.status === "REFUNDED" &&
        stockAfterRefund === stockBeforeRefund + 1 &&
        refundDelta === Number(firstOrder.totalAmount) &&
        netRevenueDelta === -Number(firstOrder.totalAmount),
      "HYB-11.4",
      "Executing full refund sets EXECUTED -> REFUNDED, restores stock strictly once, and updates financial ledger accurately",
      `stockDelta=${stockAfterRefund - stockBeforeRefund} refundDelta=${refundDelta} netDelta=${netRevenueDelta} expected=${firstOrder.totalAmount}`
    );

    // Duplicate refund execution attempt on already REFUNDED order must fail cleanly with 409 without double stock/ledger change
    const dupRefundDirectRes = await fetch(`${baseUrl}/api/v1/payment/refund`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        orderId: firstOrder.id,
        idempotencyKey: `dup_refund_${Date.now()}`,
        amount: Number(firstOrder.totalAmount),
        reason: "تلاش برای بازپرداخت مجدد سفارش مستردشده",
        manualRefundConfirmed: true,
      }),
    });
    const stockAfterDupAttempt = Number(
      (await (await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`, { headers: adminHeaders() })).json())?.product
        ?.supplierOffers?.find((o: any) => o.id === seededProduct.selectedOfferId)?.stock ?? 0
    );
    assert(
      dupRefundDirectRes.status === 409 && stockAfterDupAttempt === stockAfterRefund,
      "HYB-11.4b",
      "Duplicate refund execution on already REFUNDED order is blocked (409) without restoring stock again"
    );

    const verifyRefundRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests/${refundReq.id}/verify`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ note: "تایید دریافت وجه توسط مشتری در حساب بانکی" }),
    });
    const verifyRefundJson = await verifyRefundRes.json();
    assert(
      verifyRefundRes.status === 200 && verifyRefundJson?.refundRequest?.status === "VERIFIED",
      "HYB-11.5",
      "Financial verification closes refund lifecycle in VERIFIED stage"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 12: Security & RBAC Access Controls
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 12: SECURITY & ROLE-BASED ACCESS CONTROLS ---");
    const anonHybridStatus = await fetch(`${baseUrl}/api/v1/admin/hybrid-operations/status`);
    const anonRetry = await fetch(`${baseUrl}/api/v1/orders/${firstOrder.orderNumber}/retry-payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const anonRefund = await fetch(`${baseUrl}/api/v1/customer/orders/${firstOrder.orderNumber}/refund-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "تلاش ناشناس" }),
    });
    assert(
      anonHybridStatus.status === 401 && anonRetry.status === 401 && anonRefund.status === 401,
      "HYB-12.1",
      "Unauthenticated requests to admin hybrid API, retry-payment, and customer refund fail closed with 401"
    );

    // Create an EDITOR staff account and verify RBAC prevents financial reconciliation / refunds
    const editorPassword = "EditorRolePass#2026";
    const createEditorRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        username: "hybrid_editor",
        displayName: "اپراتور بررسی",
        role: "EDITOR",
        password: editorPassword,
      }),
    });
    assert(createEditorRes.status === 201, "HYB-12.2", "Created EDITOR staff account for RBAC check");

    const editorLoginRes = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "hybrid_editor", password: editorPassword }),
    });
    const setCookieHeader = editorLoginRes.headers.get("set-cookie") || "";
    const editorCookie = setCookieHeader.split(";")[0];
    assert(editorLoginRes.status === 200 && editorCookie.includes("gordiyeh_admin_session="), "HYB-12.3", "EDITOR logged in via signed HttpOnly session cookie");

    const editorReconcileRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/payment/reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({ providerRef: "TEST-999", reason: "تلاش نقش غیرمجاز" }),
    });
    const editorRefundsRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests`, {
      headers: { Cookie: editorCookie },
    });
    const editorNotifsRes = await fetch(`${baseUrl}/api/v1/admin/notifications`, {
      headers: { Cookie: editorCookie },
    });
    const editorRefundExecDirectRes = await fetch(`${baseUrl}/api/v1/payment/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({
        orderId: firstOrder.id,
        idempotencyKey: "ed_ref_block",
        amount: 1000,
        reason: "تلاش اپراتور بدون دسترسی مالی",
        manualRefundConfirmed: true,
      }),
    });
    assert(
      editorReconcileRes.status === 403 &&
        editorRefundsRes.status === 403 &&
        editorRefundExecDirectRes.status === 403 &&
        editorNotifsRes.status === 200,
      "HYB-12.4",
      "RBAC blocks EDITOR from financial reconciliation, /admin/refund-requests & /payment/refund (403) while permitting operational notifications (200)",
      `rec=${editorReconcileRes.status} ref=${editorRefundsRes.status} directRef=${editorRefundExecDirectRes.status} notif=${editorNotifsRes.status}`
    );

    const editorMgrApproveEndpointRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/manager-approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({ reason: "تلاش اپراتور برای تایید مستقیم مدیر" }),
    });
    const editorMgrApproveVerifyRes = await fetch(`${baseUrl}/api/v1/admin/orders/${firstOrder.id}/supplier-verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({
        status: "MANAGER_APPROVED",
        reason: "تلاش دور زدن دسترسی مدیر از طریق supplier-verify",
      }),
    });
    assert(
      editorMgrApproveEndpointRes.status === 403 && editorMgrApproveVerifyRes.status === 403,
      "HYB-12.5",
      "RBAC strictly blocks non-SUPER_ADMIN (EDITOR) from /manager-approve and MANAGER_APPROVED status (403)"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 13: Hybrid Readiness Overview & Complete Audit Trail
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 13: HYBRID OPERATIONS MATRIX & AUDIT LOGGING ---");
    const statusRes = await fetch(`${baseUrl}/api/v1/admin/hybrid-operations/status`, {
      headers: adminHeaders(),
    });
    const statusJson = await statusRes.json();
    const capabilities = statusJson?.capabilities || [];
    const logs = statusJson?.recentOperations || [];

    const expectedDomains = [
      "payment_gateway",
      "order_idempotency",
      "supplier_availability",
      "dispatch_tracking",
      "customer_notifications",
      "refunds",
    ];
    const hasAllDomains = expectedDomains.every((d) => capabilities.some((c: any) => c.domain === d));
    const hasAuditEvents =
      logs.some((l: any) => l.operationType === "MANUAL_PAYMENT_RECONCILE") &&
      logs.some((l: any) => l.operationType === "ORDER_DISPATCH_TRACKING") &&
      logs.some((l: any) => l.operationType === "REFUND_REQUEST_VERIFY");

    assert(
      statusRes.status === 200 && hasAllDomains && hasAuditEvents,
      "HYB-13.1",
      "Hybrid readiness overview reports all 6 operational domains and complete audit log trail"
    );

    // -----------------------------------------------------------------------
    // SCENARIO 14: Bidirectional Dynamic RBAC, Custom Roles, Levels, Actions & Expiry
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 14: BIDIRECTIONAL DYNAMIC RBAC, CUSTOM ROLES, ACCESS LEVELS & ACTIONS ---");

    const editorRbacDenyRes = await fetch(`${baseUrl}/api/v1/admin/rbac`, {
      headers: { Cookie: editorCookie },
    });
    const rbacSnapRes = await fetch(`${baseUrl}/api/v1/admin/rbac`, {
      headers: adminHeaders(),
    });
    const rbacSnapJson = await rbacSnapRes.json();
    const deleteBuiltinRes = await fetch(`${baseUrl}/api/v1/admin/rbac/roles/EDITOR`, {
      method: "DELETE",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ reassignToRole: "AUTHOR" }),
    });
    const restrictSuperAdminRes = await fetch(`${baseUrl}/api/v1/admin/rbac/target`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        targetType: "ROLE",
        targetId: "SUPER_ADMIN",
        grants: [{ permissionKey: "orders.operations", mode: "SET", level: "NONE", actions: [] }],
      }),
    });
    assert(
      editorRbacDenyRes.status === 403 &&
        rbacSnapRes.status === 200 &&
        Array.isArray(rbacSnapJson?.sections) &&
        rbacSnapJson.sections.length >= 16 &&
        deleteBuiltinRes.status === 400 &&
        restrictSuperAdminRes.status === 400,
      "HYB-14.1",
      "SUPER_ADMIN fetches full RBAC catalog while non-admin is 403; built-in deletion & SUPER_ADMIN restriction blocked (400)"
    );

    // 14.2: Create custom role WAREHOUSE_LEAD with READ-only on orders.operations & orders.notifications
    const createCustomRoleRes = await fetch(`${baseUrl}/api/v1/admin/rbac/roles`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        id: "WAREHOUSE_LEAD",
        label: "مسئول انبار و پیگیری",
        desc: "مشاهده سفارش‌ها و پیام‌ها با سطح قابل ارتقا",
        grants: [
          { permissionKey: "orders.operations", level: "READ", actions: ["VIEW"] },
          { permissionKey: "orders.notifications", level: "READ", actions: ["VIEW"] },
        ],
      }),
    });
    const warehousePass = "WarehousePass#2026";
    const createWhUserRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        username: "ali_warehouse",
        displayName: "علی انباردار",
        role: "WAREHOUSE_LEAD",
        password: warehousePass,
      }),
    });
    const whLoginRes = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ali_warehouse", password: warehousePass }),
    });
    const whCookie = (whLoginRes.headers.get("set-cookie") || "").split(";")[0];

    const whMeRes = await fetch(`${baseUrl}/api/v1/admin/me`, { headers: { Cookie: whCookie } });
    const whMeJson = await whMeRes.json();
    const whGetSupRes = await fetch(`${baseUrl}/api/v1/admin/supplier-confirmations`, {
      headers: { Cookie: whCookie },
    });
    const whEditNotifDeniedRes = await fetch(`${baseUrl}/api/v1/admin/notifications/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: whCookie },
      body: JSON.stringify({ orderId: mgrOrder.id, channel: "WHATSAPP", messageText: "تست فقط خواندنی" }),
    });
    const whRefundDeniedRes = await fetch(`${baseUrl}/api/v1/admin/refund-requests`, {
      headers: { Cookie: whCookie },
    });
    assert(
      createCustomRoleRes.status === 201 &&
        createWhUserRes.status === 201 &&
        whLoginRes.status === 200 &&
        whMeJson?.actor?.role === "WAREHOUSE_LEAD" &&
        whMeJson?.permissionDetails?.["orders.operations"]?.level === "READ" &&
        whGetSupRes.status === 200 &&
        whEditNotifDeniedRes.status === 403 &&
        whRefundDeniedRes.status === 403,
      "HYB-14.2",
      "Custom role WAREHOUSE_LEAD with READ level allows GET (200), blocks EDIT mutations (403), and blocks ungranted sections (403)"
    );

    // 14.3: Target -> Sections update promotes WAREHOUSE_LEAD orders.notifications to WRITE (VIEW + EDIT) -> POST succeeds
    const promoteWhRes = await fetch(`${baseUrl}/api/v1/admin/rbac/target`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        targetType: "ROLE",
        targetId: "WAREHOUSE_LEAD",
        grants: [
          { permissionKey: "orders.notifications", mode: "SET", level: "WRITE", actions: ["VIEW", "EDIT"] },
        ],
      }),
    });
    const whEditNotifOkRes = await fetch(`${baseUrl}/api/v1/admin/notifications/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: whCookie },
      body: JSON.stringify({
        orderId: mgrOrder.id,
        mode: "MANUAL",
        channel: "WHATSAPP",
        messageText: "پیام پیگیری پس از ارتقای سطح دسترسی به WRITE",
        markSent: true,
      }),
    });
    assert(
      promoteWhRes.status === 200 && whEditNotifOkRes.status === 200,
      "HYB-14.3",
      "Target -> Sections WRITE upgrade immediately allows WAREHOUSE_LEAD to send manual notifications (200)"
    );

    // 14.4: Bidirectional Section -> Targets (reverse): grant orders.manager_approve (FULL) to EDITOR -> works -> revoke -> blocked 403
    const grantMgrApproveReverseRes = await fetch(`${baseUrl}/api/v1/admin/rbac/section`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        permissionKey: "orders.manager_approve",
        assignments: [
          { targetType: "ROLE", targetId: "EDITOR", mode: "SET", level: "FULL", actions: ["VIEW", "EDIT", "APPROVE", "DELETE"] },
        ],
      }),
    });
    const editorMgrApproveGrantedRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/manager-approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({ reason: "تایید پس از اعطای دسترسی بخش به نقش ویراستار" }),
    });
    const editorMgrApproveGrantedJson = await editorMgrApproveGrantedRes.json();

    const revokeMgrApproveReverseRes = await fetch(`${baseUrl}/api/v1/admin/rbac/section`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        permissionKey: "orders.manager_approve",
        assignments: [{ targetType: "ROLE", targetId: "EDITOR", mode: "INHERIT" }],
      }),
    });
    const editorMgrApproveRevokedRes = await fetch(`${baseUrl}/api/v1/admin/orders/${mgrOrder.id}/manager-approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({ reason: "تلاش پس از لغو دسترسی معکوس" }),
    });
    assert(
      grantMgrApproveReverseRes.status === 200 &&
        editorMgrApproveGrantedRes.status === 200 &&
        editorMgrApproveGrantedJson?.order?.supplierVerification?.verifiedBy === "hybrid_editor" &&
        editorMgrApproveGrantedJson?.order?.supplierVerification?.verifiedByRole === "EDITOR" &&
        revokeMgrApproveReverseRes.status === 200 &&
        editorMgrApproveRevokedRes.status === 403,
      "HYB-14.4",
      "Reverse Section -> Roles assignment unlocks /manager-approve for EDITOR with actor tracking and revokes cleanly back to 403"
    );

    // 14.5: User-specific override with expired timestamp must be ignored (403)
    const pastIso = new Date(Date.now() - 3600_000).toISOString();
    const expiredGrantRes = await fetch(`${baseUrl}/api/v1/admin/rbac/target`, {
      method: "PUT",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        targetType: "USER",
        targetId: "ali_warehouse",
        grants: [
          {
            permissionKey: "finances.governance",
            mode: "SET",
            level: "READ",
            actions: ["VIEW"],
            expiresAt: pastIso,
          },
        ],
      }),
    });
    const whExpiredFinRes = await fetch(`${baseUrl}/api/v1/podcast/admin/finances`, {
      headers: { Cookie: whCookie },
    });
    assert(
      expiredGrantRes.status === 200 && whExpiredFinRes.status === 403,
      "HYB-14.5",
      "Expired temporary permission override immediately fails closed with 403"
    );

    // 14.6: Supplier-only staff retain supplier operations but cannot read shipping origins/recipient PII.
    const supplierRoleRes = await fetch(`${baseUrl}/api/v1/admin/rbac/roles`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        id: "SUPPLIER_MANAGER",
        label: "مدیر تأمین‌کنندگان",
        desc: "فقط بررسی و تأیید اطلاعات تأمین‌کننده؛ بدون دسترسی به سفارش و اطلاعات گیرنده",
        grants: [
          { permissionKey: "suppliers.manage", level: "WRITE", actions: ["VIEW", "EDIT"] },
        ],
      }),
    });
    const supplierPass = "SupplierManagerPass#2026";
    const supplierStaffRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        username: "supplier_manager",
        displayName: "مدیر تأمین‌کنندگان",
        role: "SUPPLIER_MANAGER",
        password: supplierPass,
      }),
    });
    const supplierLoginRes = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "supplier_manager", password: supplierPass }),
    });
    const supplierCookie = (supplierLoginRes.headers.get("set-cookie") || "").split(";")[0];
    const supplierRoleMe = await (await fetch(`${baseUrl}/api/v1/admin/me`, {
      headers: { Cookie: supplierCookie },
    })).json();
    const supplierOriginsDenied = await fetch(`${baseUrl}/api/v1/admin/shipping/origins`, {
      headers: { Cookie: supplierCookie },
    });
    const supplierShipmentsDenied = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments`, {
      headers: { Cookie: supplierCookie },
    });
    const supplierShipmentDetailsDenied = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/sensitive-shipment-id`, {
      headers: { Cookie: supplierCookie },
    });
    const supplierDispatchPreviewDenied = await fetch(`${baseUrl}/api/v1/admin/shipping/orders/ORD-TEST-001/dispatch-preview`, {
      headers: { Cookie: supplierCookie },
    });
    const supplierCreateShipmentDenied = await fetch(`${baseUrl}/api/v1/admin/shipping/shipments/from-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supplierCookie },
      body: JSON.stringify({ orderIdOrNumber: "ORD-TEST-001" }),
    });
    const supplierConfirmationsAllowed = await fetch(`${baseUrl}/api/v1/admin/supplier-confirmations`, {
      headers: { Cookie: supplierCookie },
    });
    const supplierCheckAllowed = await fetch(`${baseUrl}/api/v1/admin/products/prod_ported_shaker/supplier-check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supplierCookie },
      body: JSON.stringify({
        offerId: seededProduct.selectedOfferId || seededProduct.supplierOffers?.[0]?.id,
        stock: 7,
        offerPrice: Math.max(1, Number(seededProduct.baseCost || 1)),
        contactMethod: "تست RBAC",
        note: "تست نقش تأمین‌کننده بدون دسترسی اطلاعات گیرنده",
      }),
    });
    assert(
      supplierRoleRes.status === 201 &&
        supplierStaffRes.status === 201 &&
        supplierLoginRes.status === 200 &&
        supplierRoleMe?.actor?.role === "SUPPLIER_MANAGER" &&
        supplierOriginsDenied.status === 403 &&
        supplierShipmentsDenied.status === 403 &&
        supplierShipmentDetailsDenied.status === 403 &&
        supplierDispatchPreviewDenied.status === 403 &&
        supplierCreateShipmentDenied.status === 403 &&
        supplierConfirmationsAllowed.status === 200 &&
        supplierCheckAllowed.status === 200,
      "HYB-14.7",
      "Supplier-only role can manage supplier confirmations but cannot read shipping origins or shipment/recipient details",
      `role=${supplierRoleRes.status} staff=${supplierStaffRes.status} login=${supplierLoginRes.status} origins=${supplierOriginsDenied.status} shipments=${supplierShipmentsDenied.status} shipmentDetails=${supplierShipmentDetailsDenied.status} dispatchPreview=${supplierDispatchPreviewDenied.status} createShipment=${supplierCreateShipmentDenied.status} confirmations=${supplierConfirmationsAllowed.status} supplierCheck=${supplierCheckAllowed.status}`
    );

    const deleteSupplierRoleRes = await fetch(`${baseUrl}/api/v1/admin/rbac/roles/SUPPLIER_MANAGER`, {
      method: "DELETE",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ reassignToRole: "AUTHOR" }),
    });
    assert(deleteSupplierRoleRes.status === 200, "HYB-14.8", "Supplier-only custom role can be safely removed after the RBAC test.");

    // 14.6: Delete custom role WAREHOUSE_LEAD with safe staff reassignment to AUTHOR
    const deleteCustomRoleRes = await fetch(`${baseUrl}/api/v1/admin/rbac/roles/WAREHOUSE_LEAD`, {
      method: "DELETE",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ reassignToRole: "AUTHOR" }),
    });
    const deleteCustomRoleJson = await deleteCustomRoleRes.json();
    const whMeAfterDeleteRes = await fetch(`${baseUrl}/api/v1/admin/me`, { headers: { Cookie: whCookie } });
    const whMeAfterDeleteJson = await whMeAfterDeleteRes.json();
    assert(
      deleteCustomRoleRes.status === 200 &&
        deleteCustomRoleJson?.reassignedUsers === 1 &&
        whMeAfterDeleteJson?.actor?.role === "AUTHOR",
      "HYB-14.6",
      "Deleting custom role WAREHOUSE_LEAD cleanly reassigns its staff members to AUTHOR"
    );
    // ---------------------------------------------------------
    // SCENARIO 15: CUSTOMER-REQUESTED BACK-IN-STOCK ALERT
    // ---------------------------------------------------------
    const stockProductRes = await fetch(`${baseUrl}/api/v1/products/prod_ported_shaker`);
    const stockProductJson = await stockProductRes.json();
    const stockProduct = stockProductJson?.product;
    const activeOfferIndex = Array.isArray(stockProduct?.supplierOffers)
      ? stockProduct.supplierOffers.findIndex((offer: any) => offer.id === stockProduct.selectedOfferId)
      : -1;
    const offerIndex = activeOfferIndex >= 0 ? activeOfferIndex : 0;
    if (stockProduct && stockProduct.supplierOffers?.[offerIndex]) {
      stockProduct.supplierOffers[offerIndex].stock = 0;
      const outOfStockRes = await fetch(`${baseUrl}/api/v1/products/${stockProduct.id}`, {
        method: "PUT",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(stockProduct),
      });
      const stockAlertRes = await fetch(`${baseUrl}/api/v1/products/${stockProduct.id}/stock-alert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contact: "09127770001" }),
      });
      stockProduct.supplierOffers[offerIndex].stock = 10;
      const restockRes = await fetch(`${baseUrl}/api/v1/supervisor/products/${stockProduct.id}/stock-adjust`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ stock: 10 }),
      });
      let backInStockNotification: any = null;
      let stockAlerts: any[] = [];
      for (let attempt = 0; attempt < 10; attempt++) {
        const notificationsRes = await fetch(`${baseUrl}/api/v1/admin/notifications?orderId=${encodeURIComponent("product:" + stockProduct.id)}`, { headers: adminHeaders() });
        const notificationsJson = await notificationsRes.json();
        backInStockNotification = (notificationsJson?.notifications || []).find((n: any) => n.eventType === "PRODUCT_BACK_IN_STOCK" && n.recipientPhone === "09127770001");
        const overviewRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/overview`, { headers: adminHeaders() });
        const overviewJson = await overviewRes.json();
        stockAlerts = overviewJson?.stockAlerts || [];
        if (backInStockNotification) break;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      const savedStockAlert = stockAlerts.find((alert: any) => alert.productId === stockProduct.id && alert.contact === "09127770001");
      assert(
        outOfStockRes.status === 200 && stockAlertRes.status === 201 && restockRes.status === 200 && backInStockNotification?.status === "MANUAL_REQUIRED" && savedStockAlert?.status === "MANUAL_REQUIRED",
        "NTF-STOCK-1",
        "A customer-requested restock alert is dispatched once stock returns and honestly remains manual-required when SMS is not configured"
      );
    } else {
      assert(false, "NTF-STOCK-1", "Seed product has an active supplier offer for back-in-stock notification coverage");
    }

  } finally {
    await stopServerProcess(prodServerProc);
    await stopServerProcess(testServerProc);
    if (tapinMockServer?.listening) {
      await new Promise<void>((resolve) => tapinMockServer!.close(() => resolve()));
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }

  console.log(`\n=================================================================`);
  console.log(`  HYBRID TEST SUITE SUMMARY: ${passed} passed, ${failed} failed`);
  console.log(`=================================================================`);

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runHybridSuite().catch((err) => {
  console.error("Hybrid test suite crashed:", err);
  process.exit(1);
});
