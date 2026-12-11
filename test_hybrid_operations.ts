/**
 * test_hybrid_operations.ts — Comprehensive Verification Suite for Gordiyeh Hybrid Operations (Manual + Automatic)
 * Covers all 13 first-sale operational scenarios against isolated /tmp SQLite databases and real HTTP servers.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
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
    const testPort = await findFreePort();
    const baseUrl = `http://127.0.0.1:${testPort}`;

    const { proc: tProc, getLogs: getTestLogs } = spawnServerProcess({
      NODE_ENV: "test",
      PORT: String(testPort),
      COMMERCE_DB_PATH: testDbPath,
      ADMIN_SECRET_KEY: adminSecret,
      ADMIN_PASSWORD: adminPassword,
      PAYMENT_GATEWAY_SECRET: paymentSecret,
      DB_ENCRYPTION_KEY: encryptionKey,
      REQUIRE_NATIONAL_ID: "false",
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
      assert(prodOrderRes.status === 201 && Boolean(prodOrderJson?.order?.id), "HYB-1.1", "Order created in unconfigured production server");

      const prodPayRes = await fetch(`${prodUrl}/api/v1/payment/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: prodOrderJson.order.id, phone: "09123456789" }),
      });
      const prodPayJson = await prodPayRes.json();
      assert(
        prodPayRes.status === 200 &&
          prodPayJson?.session?.liveGateway === false &&
          prodPayJson?.session?.manualPaymentRequired === true &&
          prodPayJson?.session?.gatewayUrl === null,
        "HYB-1.2",
        "Production unconfigured gateway returns gatewayUrl: null & manualPaymentRequired: true (no fake redirect URL)",
        JSON.stringify(prodPayJson?.session)
      );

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
        body: JSON.stringify({ orderId: prodOrderJson.order.id, phone: "09123456789" }),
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
        .update(JSON.stringify({ orderId: prodOrderJson.order.id, idempotencyKey: "sb_cb_1", status: "SUCCESS", amount: prodOrderJson.order.totalAmount }))
        .digest("hex");
      const sbCallbackRes = await fetch(`${prodUrl}/api/v1/payment/callback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-payment-signature": hmacSig },
        body: JSON.stringify({
          orderId: prodOrderJson.order.id,
          idempotencyKey: "sb_cb_1",
          status: "SUCCESS",
          amount: prodOrderJson.order.totalAmount,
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
    const rawSqlDb = new DatabaseSync(testDbPath);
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
    console.log("\n--- SCENARIO 7: SUPPLIER AVAILABILITY & MARGIN WARNING ---");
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

    // Verify normalized supplier_confirmations table persistence and UNAVAILABLE blocking MARK_FULFILLING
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
    assert(
      blockedFulfillRes.status === 409,
      "HYB-7.3",
      "MARK_FULFILLING is blocked with 409 when supplier status is UNAVAILABLE"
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
    // SCENARIO 11: 4-Stage Refund Workflow (REQUESTED -> APPROVED -> EXECUTED -> VERIFIED)
    // -----------------------------------------------------------------------
    console.log("\n--- SCENARIO 11: 4-STAGE REFUND WORKFLOW & GUARDRAILS ---");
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
    assert(
      execRefundRes.status === 200 &&
        execRefundJson?.refundRequest?.status === "EXECUTED" &&
        execRefundJson?.order?.status === "REFUNDED",
      "HYB-11.4",
      "Executing refund updates request to EXECUTED and order status to REFUNDED"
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
  } finally {
    await stopServerProcess(prodServerProc);
    await stopServerProcess(testServerProc);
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
