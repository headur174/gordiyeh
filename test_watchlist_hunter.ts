/**
 * test_watchlist_hunter.ts — Integration Verification Suite for:
 * 1. Startup reliability & CLI --port precedence over env PORT ("Failed to load app" fix)
 * 2. RBAC & SSRF protection on /api/v1/admin/watchlist/*
 * 3. Watchlist Targets (FULL_SITE & CATEGORIES, configurable scheduleMinutes)
 * 4. Extraction Engine (JSON-LD ItemList / WooCommerce JSON / HTML)
 * 5. Two-List + Similar Review Supplier Matching (EXACT_SUPPLIER, SIMILAR_SUPPLIER, NO_SUPPLIER)
 * 6. AI Content Rewriter (honest 503 when key unset + verbatim-copy import block)
 * 7. Publishing IN_STOCK and COMING_SOON ("به‌زودی") products + public customer Stock Alert capture
 */
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { assertSafeTestEnvironment } from "./test_support_auth";
import {
  extractSingleProductFromUrlPayload,
  extractTrendingProductsFromPayload,
  getComparableSourcePriceToman,
} from "./server/services/watchlistHunterService";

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
      const res = await fetch(`${baseUrl}/api/v1/site-config`);
      if (res.ok) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} failed to become ready within ${timeoutMs}ms`);
}

function spawnServerProcess(
  envOverrides: Record<string, string>,
  extraArgs: string[] = []
): {
  proc: ChildProcess;
  getLogs: () => string;
} {
  let logs = "";
  const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
  const cmd = fs.existsSync(tsxBin) ? tsxBin : "npx";
  const args = fs.existsSync(tsxBin)
    ? ["server.ts", ...extraArgs]
    : ["tsx", "server.ts", ...extraArgs];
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

let passed = 0;
let failed = 0;

function assert(cond: boolean, code: string, message: string, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${code}: ${message}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${code}: ${message}${detail ? ` (${detail})` : ""}`);
  }
}

async function runTests(): Promise<void> {
  assertSafeTestEnvironment();

  // 1. Unit tests for HTML / JSON-LD / JSON extraction
  const sampleHtml = `
    <html><head>
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"ItemList","itemListElement":[
          {"@type":"ListItem","position":1,"item":{"@type":"Product","name":"پاوربانک ۲۰۰۰۰ انکر مدل A1289","url":"/product/anker-a1289","offers":{"price":"3450000"}}},
          {"@type":"ListItem","position":2,"item":{"@type":"Product","name":"کابل شارژ تایپ سی باسئوس ۱۰۰ وات","url":"https://shop.example.com/p/baseus-100w","offers":{"price":"480000"}}}
        ]}
      </script>
    </head><body></body></html>
  `;
  const extractedHtml = extractTrendingProductsFromPayload(sampleHtml, "https://shop.example.com/bestsellers", "پرفروش‌ها", 10);
  assert(
    extractedHtml.length === 2 &&
      extractedHtml[0].sourceTitle.includes("A1289") &&
      extractedHtml[0].sourceUrl === "https://shop.example.com/product/anker-a1289" &&
      extractedHtml[0].sourcePrice === 3450000,
    "WL-EXTRACT-01",
    "JSON-LD ItemList extractor parses best-sellers, relative URLs, and prices accurately"
  );

  const sampleWooJson = JSON.stringify([
    {
      name: "اسپیکر رومیزی ادیفایر G2000",
      permalink: "https://woo.example.com/p/g2000",
      prices: { price: "52000000", currency_code: "IRR" },
    },
  ]);
  const extractedJson = extractTrendingProductsFromPayload(sampleWooJson, "https://woo.example.com/wp-json/wc/store/products", "اسپیکر", 5);
  assert(
    extractedJson.length === 1 && extractedJson[0].sourceTitle.includes("G2000") &&
      extractedJson[0].sourcePrice === 5200000 && extractedJson[0].sourceCurrency === "TOMAN",
    "WL-EXTRACT-02",
    "WooCommerce Store JSON extractor normalizes rials/price cleanly"
  );

  const sampleUsdJson = JSON.stringify([
    { name: "Compact Travel Gadget", permalink: "https://woo.example.com/p/usb-gadget", price: "49.99", currency_code: "USD" },
  ]);
  const extractedUsd = extractTrendingProductsFromPayload(sampleUsdJson, "https://woo.example.com/shop", "Gadgets", 5);
  assert(
    extractedUsd.length === 1 && extractedUsd[0].sourcePrice === 49.99 && extractedUsd[0].sourceCurrency === "USD",
    "WL-EXTRACT-03",
    "Foreign source prices preserve their currency and are not classified as Toman"
  );

  const extractedIranianDefault = extractTrendingProductsFromPayload(
    JSON.stringify([{ name: "کابل شارژ سریع", permalink: "https://www.higajet.com/p/fast-cable", price: "1850000" }]),
    "https://www.higajet.com/",
    "لوازم جانبی",
    5
  );
  assert(
    extractedIranianDefault.length === 1 &&
      extractedIranianDefault[0].sourcePrice === 1850000 &&
      extractedIranianDefault[0].sourceCurrency === "TOMAN",
    "WL-CURRENCY-04",
    "Known Iranian .com sources default to Toman when the API omits currency metadata"
  );

  const extractedIranianIrDomain = extractTrendingProductsFromPayload(
    JSON.stringify([{ name: "پایه نگهدارنده موبایل", price: "740000" }]),
    "https://gadgetim.ir/shop/",
    "گجت",
    5
  );
  assert(
    extractedIranianIrDomain.length === 1 &&
      extractedIranianIrDomain[0].sourcePrice === 740000 &&
      extractedIranianIrDomain[0].sourceCurrency === "TOMAN",
    "WL-CURRENCY-05",
    "Iranian .ir sources default to Toman"
  );

  const extractedForeignDefault = extractTrendingProductsFromPayload(
    JSON.stringify([{ name: "USB-C Travel Hub", permalink: "https://www.geekbuying.com/item/usb-hub", price: "49.99" }]),
    "https://www.geekbuying.com/bestselling",
    "Gadgets",
    5
  );
  assert(
    extractedForeignDefault.length === 1 &&
      extractedForeignDefault[0].sourcePrice === 49.99 &&
      extractedForeignDefault[0].sourceCurrency === "USD",
    "WL-CURRENCY-06",
    "Foreign sources default to USD when currency metadata is absent"
  );

  const extractedExplicitEur = extractTrendingProductsFromPayload(
    JSON.stringify([{ name: "European Gadget", price: "39.95", currency_code: "EUR" }]),
    "https://www.geekbuying.com/shop",
    "Gadgets",
    5
  );
  assert(
    extractedExplicitEur.length === 1 &&
      extractedExplicitEur[0].sourcePrice === 39.95 &&
      extractedExplicitEur[0].sourceCurrency === "EUR",
    "WL-CURRENCY-07",
    "A source-declared non-USD currency takes precedence over the country default"
  );

  assert(getComparableSourcePriceToman(5200000, "TOMAN") === 5200000, "WL-CURRENCY-01", "Toman source price can be compared to local supplier cost");
  assert(getComparableSourcePriceToman(49.99, "USD") === 0, "WL-CURRENCY-02", "USD source price is excluded from local supplier cost estimation until a real FX conversion is available");
  assert(getComparableSourcePriceToman(0, "UNKNOWN") === 0, "WL-CURRENCY-03", "Unknown currency cannot be used for supplier cost or margin estimates");

  // 2. Real HTTP server + CLI --port precedence over PORT=8080
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gordiyeh-watchlist-"));
  const dbPath = path.join(tmpDir, "commerce.db");
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const adminSecret = "test_wl_secret_" + crypto.randomBytes(12).toString("hex");
  const encryptionKey = crypto.randomBytes(32).toString("hex");

  const { proc, getLogs } = spawnServerProcess(
    {
      NODE_ENV: "test",
      PORT: "8080", // Intentionally set conflicting PORT to verify --port overrides it
      COMMERCE_DB_PATH: dbPath,
      ADMIN_SECRET_KEY: adminSecret,
      DB_ENCRYPTION_KEY: encryptionKey,
      GEMINI_API_KEY: "",
      RATE_LIMIT_MAX_REQUESTS: "2000",
    },
    ["--port", String(port)]
  );

  const adminHeaders = {
    Authorization: `Bearer ${adminSecret}`,
    "Content-Type": "application/json",
  };

  try {
    await waitForServerReady(baseUrl);
    assert(true, "WL-BOOT-01", `--port ${port} overrides conflicting env PORT=8080 and serves requests immediately`);

    // 3. Unauthenticated request blocked
    const unauthRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/overview`);
    assert(unauthRes.status === 401, "WL-AUTH-01", "Unauthenticated /admin/watchlist/overview returns 401");

    // 4. Support Agent (no catalog.manage permission) blocked with 403
    const supportPassword = "SupportPass!9988";
    const createStaffRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        username: "wl_support_only",
        displayName: "پشتیبان تست دیده‌بان",
        role: "SUPPORT_AGENT",
        password: supportPassword,
      }),
    });
    assert(createStaffRes.status === 201 || createStaffRes.status === 200, "WL-AUTH-02", "Created SUPPORT_AGENT staff user");

    const loginSupportRes = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "wl_support_only", password: supportPassword }),
    });
    const supportCookie = (loginSupportRes.headers.get("set-cookie") || "").split(";")[0];
    const supportOverviewRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/overview`, {
      headers: { Cookie: supportCookie },
    });
    assert(supportOverviewRes.status === 403, "WL-AUTH-03", "SUPPORT_AGENT denied catalog.manage watchlist access (403)");

    // 5. SSRF protection on target URLs
    for (const [idx, badUrl] of [
      "http://127.0.0.1:8080/bestsellers",
      "http://localhost:3000/internal",
      "http://169.254.169.254/latest/meta-data",
    ].entries()) {
      const ssrfRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          name: "SSRF Test",
          siteUrl: badUrl,
          scope: "FULL_SITE",
          scheduleMinutes: 60,
        }),
      });
      assert(ssrfRes.status === 400, `WL-SSRF-0${idx + 1}`, `Rejected SSRF URL ${badUrl} with 400`);
    }

    // 6. Create CATEGORIES target & FULL_SITE target with configurable scheduleMinutes
    const catTargetRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "فروشگاه مرجع دیجیتال",
        siteUrl: "https://example.com/bestsellers",
        scope: "CATEGORIES",
        categoryUrls: [
          { id: "c1", label: "پاوربانک پرفروش", url: "https://example.com/cat/powerbank" },
          { id: "c2", label: "اسپیکر و صدا", url: "https://example.com/cat/speakers" },
        ],
        scheduleMinutes: 15,
        maxItemsPerScan: 20,
        enabled: true,
      }),
    });
    const catTargetData = await catTargetRes.json();
    assert(
      catTargetRes.status === 201 &&
        catTargetData.target?.scope === "CATEGORIES" &&
        catTargetData.target?.scheduleMinutes === 15 &&
        catTargetData.target?.categoryUrls?.length === 2,
      "WL-TARGET-01",
      "Created CATEGORIES watchlist target with multiple category URLs and 15m schedule"
    );

    const fullTargetRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "کل سایت رقیب مرجع",
        siteUrl: "https://example.com/",
        scope: "FULL_SITE",
        scheduleMinutes: 720,
        enabled: true,
      }),
    });
    const fullTargetData = await fullTargetRes.json();
    assert(
      fullTargetRes.status === 201 && fullTargetData.target?.scope === "FULL_SITE" && fullTargetData.target?.scheduleMinutes === 720,
      "WL-TARGET-02",
      "Created FULL_SITE watchlist target with 720m schedule"
    );

    // 6b. Bulk source import groups multiple category rows and remains idempotent.
    const bulkSources = [
      { name: "مثال گجت", siteUrl: "https://example.com/", sourceType: "SPECIALTY_STORE", scope: "CATEGORIES", categoryLabel: "پاوربانک", categoryUrl: "https://example.com/category/powerbank", scheduleMinutes: 1440, maxItemsPerScan: 20, enabled: false },
      { name: "مثال گجت", siteUrl: "https://www.example.com/", sourceType: "SPECIALTY_STORE", scope: "CATEGORIES", categoryLabel: "اسپیکر", categoryUrl: "https://www.example.com/category/speaker", scheduleMinutes: 1440, maxItemsPerScan: 20, enabled: false },
    ];
    const bulkImportRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/import-targets`, {
      method: "POST", headers: adminHeaders, body: JSON.stringify({ sources: bulkSources }),
    });
    const bulkImportData = await bulkImportRes.json();
    const bulkTarget = (bulkImportData.targets || []).find((target: any) => target.name === "مثال گجت");
    assert(
      bulkImportRes.status === 200 && bulkImportData.createdCount === 1 &&
        bulkTarget?.categoryUrls?.length === 2 && bulkTarget?.sourceType === "SPECIALTY_STORE" &&
        bulkTarget?.enabled === false,
      "WL-BULK-01",
      "Bulk import groups same-host categories, persists source type and leaves new sources paused"
    );
    const repeatedBulkRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/import-targets`, {
      method: "POST", headers: adminHeaders, body: JSON.stringify({ sources: bulkSources }),
    });
    const repeatedBulkData = await repeatedBulkRes.json();
    assert(
      repeatedBulkRes.status === 200 && repeatedBulkData.createdCount === 0 &&
        repeatedBulkData.updatedCount === 1 && repeatedBulkData.targets?.[0]?.categoryUrls?.length === 2,
      "WL-BULK-02",
      "Repeated import merges the existing source and avoids duplicate category URLs"
    );

    // Inspect bootstrap catalog so we pick an exact seeded catalog product for deterministic EXACT vs SIMILAR tests
    const bootRes = await fetch(`${baseUrl}/api/bootstrap`);
    const bootJson = await bootRes.json();
    const firstCatalogProd = bootJson.data?.products?.[0];
    const firstCatalogTitle: string = firstCatalogProd?.title || "اسپرسو ساز مسافرتی";
    const titleTokens = firstCatalogTitle.split(/\s+/).filter((t: string) => t.length >= 3);
    const partialPhrase = titleTokens.slice(0, 2).join(" ") || "اسپرسو";

    // 7. Ingest 3 findings: Exact match, Similar match, and No-supplier match
    const targetId = catTargetData.target.id;
    const ingestRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets/${encodeURIComponent(targetId)}/ingest`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        items: [
          {
            title: firstCatalogTitle,
            price: 3900000,
            currency: "TOMAN",
            category: firstCatalogProd?.category || "کالای دیجیتال",
            url: "https://example.com/item-exact",
          },
          {
            title: `${partialPhrase} مسافرتی نسل آلومینیومی صنعتی مدل Z9`,
            price: 2900000,
            currency: "TOMAN",
            category: firstCatalogProd?.category || "لوازم تخصصی",
            url: "https://example.com/item-similar",
          },
          {
            title: "تلسکوپ لیزری کوانتومی فرابنفش مدل Q998877",
            price: 4500000,
            currency: "TOMAN",
            category: "تجهیزات فضایی",
            url: "https://example.com/item-none",
          },
        ],
      }),
    });
    const ingestData = await ingestRes.json();
    assert(ingestRes.status === 200 && ingestData.findings?.length === 3, "WL-INGEST-01", "Ingested 3 findings cleanly");

    const foreignManualRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets/${encodeURIComponent(bulkTarget.id)}/ingest`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        rawText: "USB-C Travel Hub | 49.99 | https://www.geekbuying.com/item/usb-hub | Gadgets",
      }),
    });
    const foreignManualData = await foreignManualRes.json();
    assert(
      foreignManualRes.status === 200 &&
        foreignManualData.findings?.[0]?.sourcePrice === 49.99 &&
        foreignManualData.findings?.[0]?.sourceCurrency === "USD",
      "WL-CURRENCY-08",
      "Manual foreign-source imports preserve decimal USD prices"
    );

    const iranianTargetRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "فروشگاه ایرانی برای تست ارز",
        siteUrl: "https://higajet.com/",
        scope: "FULL_SITE",
        scheduleMinutes: 1440,
        enabled: false,
      }),
    });
    const iranianTargetData = await iranianTargetRes.json();
    const iranianManualRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/targets/${encodeURIComponent(iranianTargetData.target.id)}/ingest`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        rawText: "کابل شارژ سریع | 1,850,000 تومان | https://higajet.com/p/fast-cable | لوازم جانبی\nپایه نگهدارنده | 18,500,000 ریال | https://higajet.com/p/phone-stand | گجت",
      }),
    });
    const iranianManualData = await iranianManualRes.json();
    assert(
      iranianTargetRes.status === 201 &&
        iranianManualRes.status === 200 &&
        iranianManualData.findings?.length === 2 &&
        iranianManualData.findings[0].sourcePrice === 1850000 &&
        iranianManualData.findings[0].sourceCurrency === "TOMAN" &&
        iranianManualData.findings[1].sourcePrice === 1850000 &&
        iranianManualData.findings[1].sourceCurrency === "TOMAN",
      "WL-CURRENCY-09",
      "Iranian manual entries default to Toman and normalize explicit Rials by 10"
    );

    const overviewWithSnapshotsRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/overview`, { headers: adminHeaders });
    const overviewWithSnapshots = await overviewWithSnapshotsRes.json();
    assert(
      overviewWithSnapshotsRes.status === 200 && overviewWithSnapshots.marketAnalytics?.snapshotCount >= 3 &&
        overviewWithSnapshots.marketAnalytics?.trackedProductsCount >= 3,
      "WL-SNAPSHOT-01",
      "Manual product imports create history snapshots surfaced in market analytics"
    );

    const exactFinding = ingestData.findings.find((f: any) => f.sourceTitle === firstCatalogTitle);
    const similarFinding = ingestData.findings.find((f: any) => f.sourceUrl.endsWith("item-similar"));
    const noneFinding = ingestData.findings.find((f: any) => f.sourceUrl.endsWith("item-none"));

    assert(
      exactFinding?.matchStatus === "EXACT_SUPPLIER" &&
        exactFinding.supplierCount >= 1 &&
        exactFinding.totalSupplierStock >= 1 &&
        exactFinding.bestSupplierCost >= 0,
      "WL-MATCH-01",
      "Exact catalog/supplier match yields EXACT_SUPPLIER with supplierCount, stock, and cost"
    );
    assert(
      noneFinding?.matchStatus === "NO_SUPPLIER" && noneFinding.supplierCount === 0,
      "WL-MATCH-02",
      "Unmatched product lands in NO_SUPPLIER list with 0 suppliers"
    );
    assert(
      similarFinding && (similarFinding.matchStatus === "SIMILAR_SUPPLIER" || similarFinding.matchStatus === "EXACT_SUPPLIER"),
      "WL-MATCH-03",
      `Partial keyword item matched for review (${similarFinding?.matchStatus})`
    );

    // 8. AI Rewrite fails honestly with 503 when GEMINI_API_KEY is unset
    const rewriteRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(exactFinding.id)}/rewrite`, {
      method: "POST",
      headers: adminHeaders,
    });
    assert(
      rewriteRes.status === 503,
      "WL-AI-01",
      "AI rewriter returns honest 503 when GEMINI_API_KEY is not configured"
    );

    // 9. Verbatim copy or missing rewrite is blocked on import (400)
    const missingDraftImport = await fetch(`${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(exactFinding.id)}/import`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ mode: "IN_STOCK" }),
    });
    assert(missingDraftImport.status === 400, "WL-COPY-01", "Blocks import without rewritten non-copied content (400)");

    const verbatimImport = await fetch(`${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(exactFinding.id)}/import`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        mode: "IN_STOCK",
        draftOverride: {
          title: exactFinding.sourceTitle,
          description: "توضیح کوتاه",
        },
      }),
    });
    assert(verbatimImport.status === 400, "WL-COPY-02", "Blocks import when rewritten title copies sourceTitle verbatim (400)");

    // 10. Save original Gordiyeh draft and import List 1 (IN_STOCK)
    const uniqueInStockTitle = `بررسی تخصصی گُردیه: نسخه تست‌شده ${partialPhrase} هوشمند سری جدید`;
    const draftPatchRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(exactFinding.id)}/draft`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({
        draft: {
          title: uniqueInStockTitle,
          titleEn: "Gordiyeh Curated Edition",
          slug: `gordiyeh-curated-${Date.now()}`,
          category: exactFinding.sourceCategory,
          description: "این کالا پیش از عرضه در گُردیه از نظر دوام باتری، ایمنی مدار و کیفیت ساخت آزمایش شده و با ۷ روز مهلت تست واقعی عرضه می‌شود.",
          keyFeatures: ["تست فنی پیش از ارسال", "مهلت تست ۷ روزه شفاف"],
          notSuitableFor: "مناسب کاربری صنعتی ۲۴ ساعته نیست.",
          seoTitle: uniqueInStockTitle,
          seoDescription: "خرید بررسی‌شده از گُردیه",
          suggestedRetailPrice: 4100000,
          generatedBy: "MANUAL",
        },
      }),
    });
    assert(draftPatchRes.status === 200, "WL-DRAFT-01", "Saved original rewritten Gordiyeh draft");

    const importInStockRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(exactFinding.id)}/import`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ mode: "IN_STOCK" }),
    });
    const importInStockData = await importInStockRes.json();
    assert(
      importInStockRes.status === 201 &&
        importInStockData.product?.availabilityStatus === "IN_STOCK" &&
        importInStockData.product?.status === "UNPUBLISHED" &&
        importInStockData.product?.supplierOffers?.[0]?.stock > 0,
      "WL-IMPORT-01",
      "Imported List 1 as an unpublished draft with matched supplier offers and positive stock"
    );

    // 11. Import List 2 (NO_SUPPLIER) as COMING_SOON ("به‌زودی")
    const comingSoonTitle = "کیت رصد نوری گُردیه نسخه پیش‌تأمین — به‌زودی";
    const importComingRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(noneFinding.id)}/import`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        mode: "COMING_SOON",
        draftOverride: {
          title: comingSoonTitle,
          titleEn: "Gordiyeh Quantum Optics Coming Soon",
          category: "تجهیزات تخصصی",
          description: "این محصول جزو پرفروش‌های رصدشده است و تیم تأمین گُردیه در حال مذاکره برای واردات مستقیم بدون واسطه آن است.",
          keyFeatures: ["در صف تأمین مستقیم"],
          notSuitableFor: "برای تحویل فوری امروز فعلاً آماده نیست.",
          suggestedRetailPrice: 4650000,
        },
      }),
    });
    const importComingData = await importComingRes.json();
    const comingSoonProdId = importComingData.product?.id;
    assert(
      importComingRes.status === 201 &&
        importComingData.product?.availabilityStatus === "COMING_SOON" &&
        importComingData.product?.status === "UNPUBLISHED" &&
        importComingData.product?.supplierOffers?.[0]?.stock === 0,
      "WL-IMPORT-02",
      "Imported List 2 as an unpublished COMING_SOON draft with 0 stock"
    );

    // Unpublished drafts must stay hidden from public APIs until a manager approves them.
    const pendingBootRes = await fetch(`${baseUrl}/api/bootstrap`);
    const pendingBootJson = await pendingBootRes.json();
    const pendingDraft = (pendingBootJson.data?.products || []).find((p: any) => p.id === comingSoonProdId);
    const pendingProductDetail = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(comingSoonProdId)}`);
    assert(
      !pendingDraft && pendingProductDetail.status === 404,
      "WL-PUB-01",
      "Unpublished draft is absent from public bootstrap and direct product detail APIs"
    );

    const bypassDraft = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(comingSoonProdId)}`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ id: comingSoonProdId, status: "PUBLISHED" }),
    });
    const stillPrivateDraft = await fetch(`${baseUrl}/api/bootstrap`);
    const stillPrivateJson = await stillPrivateDraft.json();
    assert(
      bypassDraft.status === 409 &&
        !(stillPrivateJson.data?.products || []).some((product: any) => product.id === comingSoonProdId),
      "WL-PUB-04",
      "Generic product updates cannot bypass the explicit manager publication approval route"
    );

    const approvalRes = await fetch(`${baseUrl}/api/v1/admin/products/${encodeURIComponent(comingSoonProdId)}/approve-publication`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ confirmReview: true, reviewNote: "محتوا، قیمت و وضعیت به‌زودی بررسی شد." }),
    });
    const approvalData = await approvalRes.json();
    assert(
      approvalRes.status === 200 &&
        approvalData.product?.status === "PUBLISHED" &&
        approvalData.product?.publicationApproval?.note === "محتوا، قیمت و وضعیت به‌زودی بررسی شد.",
      "WL-PUB-02",
      "Explicit manager approval publishes the draft and records an approval note"
    );

    const postBootRes = await fetch(`${baseUrl}/api/bootstrap`);
    const postBootJson = await postBootRes.json();
    const publicComingSoon = (postBootJson.data?.products || []).find((p: any) => p.id === comingSoonProdId);
    assert(
      publicComingSoon?.availabilityStatus === "COMING_SOON" && publicComingSoon?.status === "PUBLISHED",
      "WL-PUB-03",
      "Only the manually approved COMING_SOON product appears on the public storefront"
    );

    // 12. Customer Stock Alert ("خبرم کن") validation and persistence
    const badAlertRes = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(comingSoonProdId)}/stock-alert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact: "123" }),
    });
    assert(badAlertRes.status === 400, "WL-ALERT-01", "Rejects invalid customer contact on stock-alert (400)");

    const okAlertRes = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(comingSoonProdId)}/stock-alert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact: "09123456789" }),
    });
    assert(okAlertRes.status === 201, "WL-ALERT-02", "Records customer phone alert on COMING_SOON product (201)");

    const finalOverviewRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/overview`, {
      headers: adminHeaders,
    });
    const finalOverview = await finalOverviewRes.json();
    assert(
      finalOverviewRes.status === 200 &&
        finalOverview.summary?.importedInStockCount >= 1 &&
        finalOverview.summary?.importedComingSoonCount >= 1 &&
        (finalOverview.stockAlerts || []).some((a: any) => a.contact === "09123456789"),
      "WL-OVERVIEW-01",
      "Overview summary and stockAlerts reflect imported in-stock, coming-soon, and waiting customer phone"
    );

    // 13. Rematch endpoint
    const rematchRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/rematch`, {
      method: "POST",
      headers: adminHeaders,
    });
    assert(rematchRes.status === 200, "WL-REMATCH-01", "Rematch endpoint recalculates supplier matches");

    // 14. Single-product URL extractor unit tests (JSON + HTML OpenGraph/H1)
    const singleJsonPayload = JSON.stringify({
      product: {
        name: "اسپیکر بلوتوثی ضدآب شیائومی مدل MDZ36",
        price: 28500000,
        currency_code: "IRR",
        category: "اسپیکر",
        image: "https://shop.example.com/img/mdz36.jpg",
      },
    });
    const singleJsonItem = extractSingleProductFromUrlPayload(
      singleJsonPayload,
      "https://shop.example.com/product/mdz36",
      "صوتی"
    );
    assert(
      Boolean(singleJsonItem) &&
        singleJsonItem!.sourceTitle.includes("MDZ36") &&
        singleJsonItem!.sourcePrice === 2850000 &&
        singleJsonItem!.sourceCurrency === "TOMAN",
      "WL-URL-01",
      "Single-product JSON extractor parses direct product title & rial price as Toman"
    );

    const foreignSingleJsonPayload = JSON.stringify({
      product: {
        name: "Compact USB-C Travel Hub",
        price: "49.99",
        image: "https://www.geekbuying.com/images/hub.jpg",
      },
    });
    const foreignSingleJsonItem = extractSingleProductFromUrlPayload(
      foreignSingleJsonPayload,
      "https://www.geekbuying.com/item/usb-c-hub",
      "Gadgets"
    );
    assert(
      Boolean(foreignSingleJsonItem) &&
        foreignSingleJsonItem!.sourcePrice === 49.99 &&
        foreignSingleJsonItem!.sourceCurrency === "USD",
      "WL-CURRENCY-10",
      "Direct foreign product URL defaults to USD and preserves decimal price when currency metadata is absent"
    );

    const singleHtmlPayload = `
      <html><head>
        <meta property="og:title" content="فلاسک هوشمند نمایشگر دما سری کوهستان" />
        <meta property="product:price:amount" content="940000" />
        <meta property="og:image" content="https://shop.example.com/flask.jpg" />
      </head><body><h1>فلاسک هوشمند نمایشگر دما سری کوهستان</h1></body></html>
    `;
    const singleHtmlItem = extractSingleProductFromUrlPayload(
      singleHtmlPayload,
      "https://shop.example.com/product/smart-flask",
      "سفر"
    );
    assert(
      Boolean(singleHtmlItem) &&
        singleHtmlItem!.sourceTitle.includes("فلاسک هوشمند") &&
        singleHtmlItem!.sourcePrice === 940000,
      "WL-URL-02",
      "Single-product HTML/OpenGraph extractor parses product page details"
    );

    // 15. Direct URL Importer API: SSRF rejection + URL creation with manual fallback
    const ssrfUrlImportRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/import-url`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        productUrl: "http://127.0.0.1:8080/p/internal-secret",
        overrideTitle: "محصول تست داخلی",
      }),
    });
    assert(ssrfUrlImportRes.status === 400, "WL-URL-03", "Direct URL importer rejects loopback SSRF targets (400)");

    const urlImportRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/import-url`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        productUrl: "https://example.com/product/direct-curated-item",
        overrideTitle: `${partialPhrase} مسافرتی مدل اختصاصی لینک مستقیم`,
        overridePrice: 49.99,
        categoryHint: firstCatalogProd?.category || "لوازم تخصصی",
      }),
    });
    const urlImportData = await urlImportRes.json();
    assert(
      urlImportRes.status === 201 &&
        urlImportData.finding?.targetId === "wt_direct_links" &&
        urlImportData.finding?.sourcePrice === 49.99 &&
        urlImportData.finding?.sourceCurrency === "USD" &&
        Array.isArray(urlImportData.similarStrategyAdvice) &&
        urlImportData.similarStrategyAdvice.length === 3,
      "WL-URL-04",
      "Direct URL importer saves finding into wt_direct_links with supplier match and 3 strategy recommendations"
    );

    // 16. Similar-product strategy advice & 1-click supplier sourcing request
    const postUrlOverviewRes = await fetch(`${baseUrl}/api/v1/admin/watchlist/overview`, {
      headers: adminHeaders,
    });
    const postUrlOverview = await postUrlOverviewRes.json();
    const overviewSimilarFinding = (postUrlOverview.findings || []).find(
      (f: any) => f.id === urlImportData.finding?.id
    );
    assert(
      postUrlOverviewRes.status === 200 &&
        Array.isArray(overviewSimilarFinding?.similarStrategyAdvice) &&
        overviewSimilarFinding.similarStrategyAdvice.length === 3,
      "WL-SIM-01",
      "Watchlist overview enriches SIMILAR_SUPPLIER findings with 3 actionable strategy recommendations"
    );

    const sourcingTargetId = urlImportData.finding?.matchedSuppliers?.length
      ? urlImportData.finding.id
      : similarFinding?.id;
    const sourcingRes = await fetch(
      `${baseUrl}/api/v1/admin/watchlist/findings/${encodeURIComponent(sourcingTargetId)}/request-sourcing`,
      {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ note: "استعلام فوری برای تست یکپارچه" }),
      }
    );
    const sourcingData = await sourcingRes.json();
    const afterSourcingBootRes = await fetch(`${baseUrl}/api/bootstrap`, { headers: adminHeaders });
    const afterSourcingBoot = await afterSourcingBootRes.json();
    const persistedSourcingTask = (afterSourcingBoot.data?.manualTasks || []).find(
      (t: any) => t.id === sourcingData.task?.id
    );
    assert(
      sourcingRes.status === 201 &&
        sourcingData.task?.category === "SUPPLIER_CALL" &&
        Boolean(persistedSourcingTask),
      "WL-SIM-02",
      "Request similar-supplier sourcing creates persisted SUPPLIER_CALL manual task"
    );

    // 17. Per-Product Price + Daily Ad Budget Surge Policy (REQUIRE_APPROVAL <-> AUTO_APPLY)
    const surgeProdId: string = importInStockData.product.id;

    // 17a. Set explicit REQUIRE_APPROVAL policy with adBudgetDaily = 500,000
    const policyRequireRes = await fetch(
      `${baseUrl}/api/v1/admin/products/${encodeURIComponent(surgeProdId)}/auto-surge-policy`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          autoSurgeMode: "REQUIRE_APPROVAL",
          adBudgetDaily: 500000,
          autoSurgeMaxPricePercent: 15,
          autoSurgeMaxAdPercent: 35,
        }),
      }
    );
    const policyRequireData = await policyRequireRes.json();
    const priceBeforeSurge = Number(policyRequireData.product?.retailPrice || 0);
    assert(
      policyRequireRes.status === 200 &&
        policyRequireData.product?.autoSurgeMode === "REQUIRE_APPROVAL" &&
        policyRequireData.product?.adBudgetDaily === 500000,
      "WL-SURGE-01",
      "Configured product in REQUIRE_APPROVAL surge mode with initial daily ad budget"
    );

    // 17b. Trigger surge signal -> must queue into Human Approval Queue without mutating price/ad yet
    const queuedSurgeRes = await fetch(
      `${baseUrl}/api/v1/admin/products/${encodeURIComponent(surgeProdId)}/surge-proposal`,
      {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ signalType: "COMPETITOR_OUT_OF_STOCK" }),
      }
    );
    const queuedSurgeData = await queuedSurgeRes.json();
    const queuedProdCheckRes = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(surgeProdId)}`, { headers: adminHeaders });
    const queuedProdCheck = await queuedProdCheckRes.json();
    assert(
      queuedSurgeRes.status === 201 &&
        queuedSurgeData.executionMode === "QUEUED_FOR_APPROVAL" &&
        queuedSurgeData.approvalItem?.payload?.kind === "PRICE_AND_AD_SURGE" &&
        queuedProdCheck.product?.retailPrice === priceBeforeSurge &&
        queuedProdCheck.product?.adBudgetDaily === 500000,
      "WL-SURGE-02",
      "REQUIRE_APPROVAL queues coordinated price & ad surge proposal without mutating product prematurely"
    );

    // 17c. Human approves the proposal -> atomically applies proposedRetailPrice & proposedAdBudgetDaily
    const invalidPriceApproveRes = await fetch(
      `${baseUrl}/api/v1/approvals/${encodeURIComponent(queuedSurgeData.approvalItem.id)}`,
      {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({
          status: "APPROVED",
          payloadOverride: { proposedRetailPrice: "not-a-number", proposedAdBudgetDaily: 750000 },
        }),
      }
    );
    const invalidBudgetApproveRes = await fetch(
      `${baseUrl}/api/v1/approvals/${encodeURIComponent(queuedSurgeData.approvalItem.id)}`,
      {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({
          status: "APPROVED",
          payloadOverride: { proposedRetailPrice: 1250000, proposedAdBudgetDaily: -1 },
        }),
      }
    );
    const afterInvalidApproveRes = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(surgeProdId)}`, { headers: adminHeaders });
    const afterInvalidApprove = await afterInvalidApproveRes.json();
    assert(
      invalidPriceApproveRes.status === 400 &&
        invalidBudgetApproveRes.status === 400 &&
        afterInvalidApprove.product?.retailPrice === priceBeforeSurge &&
        afterInvalidApprove.product?.adBudgetDaily === 500000,
      "WL-SURGE-02A",
      "Invalid numeric and negative approval overrides are rejected without mutating catalog values"
    );

    const approveSurgeRes = await fetch(
      `${baseUrl}/api/v1/approvals/${encodeURIComponent(queuedSurgeData.approvalItem.id)}`,
      {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ status: "APPROVED" }),
      }
    );
    const approveSurgeData = await approveSurgeRes.json();
    const expectedPriceAfterApprove = queuedSurgeData.approvalItem.payload.proposedRetailPrice;
    const expectedAdAfterApprove = queuedSurgeData.approvalItem.payload.proposedAdBudgetDaily;
    assert(
      approveSurgeRes.status === 200 &&
        approveSurgeData.updatedProduct?.retailPrice === expectedPriceAfterApprove &&
        approveSurgeData.updatedProduct?.adBudgetDaily === expectedAdAfterApprove &&
        expectedPriceAfterApprove > priceBeforeSurge &&
        expectedAdAfterApprove > 500000,
      "WL-SURGE-03",
      "Approving surge item atomically updates both retailPrice and adBudgetDaily in database"
    );

    const duplicateApproveRes = await fetch(
      `${baseUrl}/api/v1/approvals/${encodeURIComponent(queuedSurgeData.approvalItem.id)}`,
      {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ status: "APPROVED" }),
      }
    );
    assert(
      duplicateApproveRes.status === 409,
      "WL-SURGE-03A",
      "A finalized approval cannot be approved a second time"
    );

    // 17d. Switch product to AUTO_APPLY -> next surge executes immediately without queuing
    const policyAutoRes = await fetch(
      `${baseUrl}/api/v1/admin/products/${encodeURIComponent(surgeProdId)}/auto-surge-policy`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ autoSurgeMode: "AUTO_APPLY" }),
      }
    );
    const policyAutoData = await policyAutoRes.json();
    assert(
      policyAutoRes.status === 200 && policyAutoData.product?.autoSurgeMode === "AUTO_APPLY",
      "WL-SURGE-04",
      "Switched individual product from REQUIRE_APPROVAL to AUTO_APPLY"
    );

    const autoSurgeRes = await fetch(
      `${baseUrl}/api/v1/admin/products/${encodeURIComponent(surgeProdId)}/surge-proposal`,
      {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          signalType: "COMPETITOR_PRICE_SPIKE",
          competitorPrice: Math.round(expectedPriceAfterApprove * 1.25),
        }),
      }
    );
    const autoSurgeData = await autoSurgeRes.json();
    const afterAutoProdRes = await fetch(`${baseUrl}/api/v1/products/${encodeURIComponent(surgeProdId)}`, { headers: adminHeaders });
    const afterAutoProd = await afterAutoProdRes.json();
    assert(
      autoSurgeRes.status === 201 &&
        autoSurgeData.executionMode === "AUTO_APPLIED" &&
        autoSurgeData.approvalItem === null &&
        afterAutoProd.product?.retailPrice > expectedPriceAfterApprove &&
        afterAutoProd.product?.adBudgetDaily > expectedAdAfterApprove,
      "WL-SURGE-05",
      "AUTO_APPLY executes price & ad budget boost immediately without human queue block"
    );

    // 17e. Switch product back to REQUIRE_APPROVAL to verify round-trip toggle
    const switchBackRes = await fetch(
      `${baseUrl}/api/v1/admin/products/${encodeURIComponent(surgeProdId)}/auto-surge-policy`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ autoSurgeMode: "REQUIRE_APPROVAL" }),
      }
    );
    const switchBackData = await switchBackRes.json();
    assert(
      switchBackRes.status === 200 && switchBackData.product?.autoSurgeMode === "REQUIRE_APPROVAL",
      "WL-SURGE-06",
      "Switched product back from AUTO_APPLY to REQUIRE_APPROVAL cleanly"
    );
  } catch (err: any) {
    failed++;
    console.error("  [ERROR] Unhandled test exception:", err?.message || err);
    console.error("  Server logs:", getLogs().slice(-1500));
  } finally {
    await stopServerProcess(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\nWatchlist Hunter Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

void runTests();
