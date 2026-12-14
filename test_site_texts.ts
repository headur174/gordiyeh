/**
 * test_site_texts.ts — Integration Verification Suite for Site-Wide Editable, Addable & Deletable Texts
 * Tests /api/v1/site-config, /api/v1/site-config/reset, /api/bootstrap, RBAC enforcement,
 * URL sanitization, explicit empty-string deletion persistence, and collection CRUD against
 * an isolated /tmp SQLite database and real HTTP server.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { assertSafeTestEnvironment } from "./test_support_auth";
import { INITIAL_SITE_CONFIG, mergeSiteConfig, pickSiteText } from "./src/utils/cmsStore";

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

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gordiyeh-site-texts-"));
  const dbPath = path.join(tmpDir, "commerce.db");
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const adminSecret = "test_site_texts_secret_" + crypto.randomBytes(12).toString("hex");
  const encryptionKey = crypto.randomBytes(32).toString("hex");

  const { proc, getLogs } = spawnServerProcess({
    PORT: String(port),
    NODE_ENV: "test",
    COMMERCE_DB_PATH: dbPath,
    ADMIN_SECRET_KEY: adminSecret,
    DB_ENCRYPTION_KEY: encryptionKey,
    APP_URL: baseUrl,
  });

  const adminHeaders = (extra: Record<string, string> = {}) => ({
    ...extra,
    Authorization: `Bearer ${adminSecret}`,
  });

  try {
    await waitForServerReady(baseUrl);
    console.log(`\nRunning Site-Wide Text Management Tests against ${baseUrl}\n`);

    // 1. Unit checks for mergeSiteConfig & pickSiteText empty-string preservation and URL sanitization
    const mergedDeleted = mergeSiteConfig({
      announcementText: "",
      headerTexts: { brandEnLabel: "", homeNavLabel: "خانه جدید" },
      heroSlides: [
        {
          id: "slide_safe_test",
          badge: "بج آزمایشی",
          headline: "عنوان آزمایشی",
          subheadline: "توضیح آزمایشی",
          ctaLabel: "مشاهده",
          ctaAction: "CATALOG",
          imageUrl: "javascript:alert(1)",
        },
      ],
    });
    assert(
      mergedDeleted.announcementText === "" &&
        mergedDeleted.headerTexts?.brandEnLabel === "" &&
        mergedDeleted.headerTexts?.homeNavLabel === "خانه جدید" &&
        pickSiteText(mergedDeleted.announcementText, "fallback") === "" &&
        pickSiteText(undefined, "fallback") === "fallback",
      "TXT-1.1",
      "mergeSiteConfig and pickSiteText preserve explicit empty strings as deleted texts"
    );
    assert(
      mergedDeleted.heroSlides?.[0]?.imageUrl === "",
      "TXT-1.2",
      "mergeSiteConfig strips unsafe javascript: URL schemes to empty string"
    );

    // 2. Public GET /api/v1/site-config returns full initialized sections
    const initialRes = await fetch(`${baseUrl}/api/v1/site-config`);
    const initialJson = (await initialRes.json()) as any;
    const cfg = initialJson?.config || {};
    assert(
      initialRes.status === 200 &&
        initialJson.success === true &&
        Boolean(cfg.headerTexts) &&
        Array.isArray(cfg.heroSlides) &&
        Array.isArray(cfg.spotlightCards) &&
        Array.isArray(cfg.categoryTiles) &&
        Array.isArray(cfg.situationalTiles) &&
        Boolean(cfg.homeSections) &&
        Array.isArray(cfg.homeFaqs) &&
        Array.isArray(cfg.trustPillars) &&
        Boolean(cfg.catalogTexts) &&
        Boolean(cfg.productDetailTexts) &&
        Boolean(cfg.blogTexts) &&
        Boolean(cfg.helpCenterTexts) &&
        Array.isArray(cfg.helpCenterTexts?.helpFaqs) &&
        Boolean(cfg.checkoutTexts) &&
        Boolean(cfg.dashboardTexts) &&
        Boolean(cfg.footerTexts) &&
        Array.isArray(cfg.footerTexts?.quickLinks) &&
        Array.isArray(cfg.footerTexts?.guideLinks) &&
        Array.isArray(cfg.footerTexts?.trustTiles) &&
        Array.isArray(cfg.sectionTextBlocks),
      "TXT-2.1",
      "Public GET /api/v1/site-config returns complete initialized structure across all site sections"
    );

    // 3. Unauthenticated PUT & POST /reset fail closed with 401
    const anonPut = await fetch(`${baseUrl}/api/v1/site-config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    });
    const anonReset = await fetch(`${baseUrl}/api/v1/site-config/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section: "ALL" }),
    });
    assert(
      anonPut.status === 401 && anonReset.status === 401,
      "TXT-3.1",
      "Unauthenticated PUT /site-config and POST /site-config/reset fail closed with 401"
    );

    // 4. Create SUPPORT_AGENT (no cms.content/cms.design) and EDITOR (has cms.content) and verify RBAC
    const supportPass = "SupportTextTest#2026";
    const editorPass = "EditorTextTest#2026";
    const createSupportRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        username: "texts_support_agent",
        displayName: "پشتیبان تست",
        role: "SUPPORT_AGENT",
        password: supportPass,
      }),
    });
    const createEditorRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: "POST",
      headers: adminHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        username: "texts_editor",
        displayName: "ویرایشگر متن",
        role: "EDITOR",
        password: editorPass,
      }),
    });
    assert(
      createSupportRes.status === 201 && createEditorRes.status === 201,
      "TXT-4.1",
      "Created SUPPORT_AGENT and EDITOR staff users for RBAC tests"
    );

    const supportLogin = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "texts_support_agent", password: supportPass }),
    });
    const supportCookie = (supportLogin.headers.get("set-cookie") || "").split(";")[0];

    const editorLogin = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "texts_editor", password: editorPass }),
    });
    const editorCookie = (editorLogin.headers.get("set-cookie") || "").split(";")[0];
    assert(
      supportLogin.status === 200 &&
        editorLogin.status === 200 &&
        supportCookie.includes("gordiyeh_admin_session=") &&
        editorCookie.includes("gordiyeh_admin_session="),
      "TXT-4.2",
      "Both staff accounts authenticated with HttpOnly session cookies"
    );

    const supportPut = await fetch(`${baseUrl}/api/v1/site-config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: supportCookie },
      body: JSON.stringify({ ...cfg, announcementText: "تلاش غیرمجاز" }),
    });
    const supportReset = await fetch(`${baseUrl}/api/v1/site-config/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: supportCookie },
      body: JSON.stringify({ section: "ALL" }),
    });
    assert(
      supportPut.status === 403 && supportReset.status === 403,
      "TXT-4.3",
      "SUPPORT_AGENT without cms.content/cms.design is blocked (403) from editing or resetting site texts"
    );

    // 5. Unsafe URLs rejected with 400
    for (const unsafeUrl of [
      "javascript:alert(1)",
      "vbscript:msgbox(1)",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      const badRes = await fetch(`${baseUrl}/api/v1/site-config`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: editorCookie },
        body: JSON.stringify({
          ...cfg,
          sectionTextBlocks: [
            {
              id: "bad_block_1",
              slot: "TOP_BAR",
              title: "تست",
              body: "بدنه",
              ctaLabel: "لینک",
              ctaUrl: unsafeUrl,
              enabled: true,
            },
          ],
        }),
      });
      assert(
        badRes.status === 400,
        `TXT-5.${unsafeUrl.split(":")[0]}`,
        `Unsafe URL scheme (${unsafeUrl.split(":")[0]}:) rejected with 400`
      );
    }

    // 6. EDITOR edits every section, deletes specific texts (""), adds & removes collection items
    const editedPayload = {
      ...cfg,
      announcementText: "",
      siteSlogan: "شعار سفارشی فروشگاه گوردیه",
      headerTexts: {
        ...cfg.headerTexts,
        brandEnLabel: "",
        homeNavLabel: "ویترین اصلی",
        blogNavLabel: "مجله سلامت",
        searchPlaceholder: "جستجوی شیکر و مچ‌بند...",
        navLinks: [
          ...(cfg.headerTexts?.navLinks || []).slice(0, 1),
          {
            id: "nav_added_custom",
            label: "پیشنهاد ویژه هفته",
            targetType: "CATALOG",
            targetValue: "همه",
            enabled: true,
          },
        ],
        trendingSearches: ["بطری جدید", "مچ‌بند تستی"],
      },
      heroSlides: [
        ...cfg.heroSlides,
        {
          id: "hero_added_slide",
          badge: "کمپین جدید",
          title: "اسلاید افزوده‌شده",
          subtitle: "زیرعنوان اسلاید جدید",
          ctaLabel: "دیدن محصولات",
          category: "ALL",
          imageUrl: "/assets/hero-added.jpg",
          enabled: true,
        },
      ],
      homeSections: {
        ...cfg.homeSections,
        bestSellersTitle: "منتخب پرفروش‌ترین‌ها",
        consultationTitle: "مشاوره تخصصی رایگان",
      },
      homeFaqs: [
        ...(cfg.homeFaqs || []).slice(0, 1),
        {
          id: "home_faq_added",
          question: "آیا ارسال فوری دارید؟",
          answer: "بله، در تهران همان روز و برای شهرستان با پست پیشتاز ارسال می‌شود.",
          enabled: true,
        },
      ],
      trustPillars: [
        ...(cfg.trustPillars || []).slice(0, 2),
        {
          id: "pillar_added",
          tag: "ضمانت",
          title: "بسته‌بندی ایمن",
          text: "ضمانت سلامت فیزیکی مرسوله",
          enabled: true,
        },
      ],
      catalogTexts: {
        ...cfg.catalogTexts,
        pageTitle: "کاتالوگ کامل تجهیزات",
        emptyTitle: "موردی یافت نشد",
      },
      productDetailTexts: {
        ...cfg.productDetailTexts,
        addToCartLabel: "افزودن فوری به سبد",
        guaranteesTitle: "تضمین اصالت کالا",
      },
      blogTexts: {
        ...cfg.blogTexts,
        headerTitle: "مجله تغذیه و تمرین",
      },
      helpCenterTexts: {
        ...cfg.helpCenterTexts,
        heroTitle: "پشتیبانی سریع گوردیه",
        helpFaqs: [
          ...(cfg.helpCenterTexts?.helpFaqs || []).slice(0, 1),
          {
            id: "help_faq_added",
            question: "شماره پیگیری چه زمانی ارسال می‌شود؟",
            answer: "بلافاصله پس از تحویل به شرکت حمل پیامک می‌شود.",
            category: "ارسال",
            enabled: true,
          },
        ],
      },
      checkoutTexts: {
        ...cfg.checkoutTexts,
        step1Title: "بررسی سبد و آدرس",
        emptyCartTitle: "سبد فعلاً خالی است",
      },
      dashboardTexts: {
        ...cfg.dashboardTexts,
        pageTitle: "پنل سفارش‌های من",
      },
      footerTexts: {
        ...cfg.footerTexts,
        copyrightText: "",
        quickLinksTitle: "دسترسی سریع",
        quickLinks: [
          ...(cfg.footerTexts?.quickLinks || []).slice(0, 1),
          {
            id: "footer_ql_added",
            label: "پیگیری مرسوله",
            actionType: "HELP_CENTER",
            enabled: true,
          },
        ],
      },
      sectionTextBlocks: [
        {
          id: "blk_top_1",
          slot: "TOP_BAR",
          title: "اطلاعیه ارسال رایگان",
          body: "برای سفارش‌های بالای ۲ میلیون تومان ارسال رایگان است.",
          ctaLabel: "خرید کنید",
          ctaUrl: "/products",
          enabled: true,
        },
        {
          id: "blk_footer_1",
          slot: "FOOTER_TOP",
          title: "پشتیبانی تلفنی",
          body: "پاسخگویی همه‌روزه از ۹ تا ۱۸.",
          ctaLabel: "تماس",
          ctaUrl: "tel:02112345678",
          enabled: true,
        },
      ],
    };

    const saveRes = await fetch(`${baseUrl}/api/v1/site-config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify(editedPayload),
    });
    const saveJson = (await saveRes.json()) as any;
    assert(saveRes.status === 200 && saveJson.success === true, "TXT-6.1", "EDITOR saved edited site-wide texts and blocks");

    // Verify persistence via fresh GET /site-config & /api/bootstrap
    const [verifyRes, bootstrapRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/site-config`),
      fetch(`${baseUrl}/api/bootstrap`),
    ]);
    const verifyJson = (await verifyRes.json()) as any;
    const bootstrapJson = (await bootstrapRes.json()) as any;
    const saved = verifyJson.config;
    const bootCfg = bootstrapJson?.data?.siteConfig;

    assert(
      saved.announcementText === "" &&
        saved.headerTexts?.brandEnLabel === "" &&
        saved.footerTexts?.copyrightText === "" &&
        bootCfg?.announcementText === "" &&
        bootCfg?.footerTexts?.copyrightText === "",
      "TXT-6.2",
      "Explicit empty strings ('') stayed deleted in both /site-config and /bootstrap without reverting to defaults"
    );

    assert(
      saved.siteSlogan === "شعار سفارشی فروشگاه گوردیه" &&
        saved.headerTexts?.homeNavLabel === "ویترین اصلی" &&
        saved.homeSections?.bestSellersTitle === "منتخب پرفروش‌ترین‌ها" &&
        saved.catalogTexts?.pageTitle === "کاتالوگ کامل تجهیزات" &&
        saved.productDetailTexts?.addToCartLabel === "افزودن فوری به سبد" &&
        saved.blogTexts?.headerTitle === "مجله تغذیه و تمرین" &&
        saved.helpCenterTexts?.heroTitle === "پشتیبانی سریع گوردیه" &&
        saved.checkoutTexts?.step1Title === "بررسی سبد و آدرس" &&
        saved.dashboardTexts?.pageTitle === "پنل سفارش‌های من",
      "TXT-6.3",
      "Edited texts across all storefront sections persisted accurately"
    );

    assert(
      saved.headerTexts?.navLinks?.length === 2 &&
        saved.headerTexts?.navLinks?.[1]?.id === "nav_added_custom" &&
        saved.heroSlides?.some((s: any) => s.id === "hero_added_slide") &&
        saved.homeFaqs?.length === 2 &&
        saved.homeFaqs?.[1]?.id === "home_faq_added" &&
        saved.trustPillars?.length === 3 &&
        saved.trustPillars?.[2]?.id === "pillar_added" &&
        saved.helpCenterTexts?.helpFaqs?.length === 2 &&
        saved.helpCenterTexts?.helpFaqs?.[1]?.id === "help_faq_added" &&
        saved.footerTexts?.quickLinks?.length === 2 &&
        saved.footerTexts?.quickLinks?.[1]?.id === "footer_ql_added" &&
        saved.sectionTextBlocks?.length === 2,
      "TXT-6.4",
      "Added and removed items in navLinks, heroSlides, homeFaqs, trustPillars, helpFaqs, quickLinks, and sectionTextBlocks persisted"
    );

    // 7. Reset single section preserves edits in other sections
    const resetHomeFaqsRes = await fetch(`${baseUrl}/api/v1/site-config/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({ section: "homeFaqs" }),
    });
    const resetHomeFaqsJson = (await resetHomeFaqsRes.json()) as any;
    assert(
      resetHomeFaqsRes.status === 200 &&
        resetHomeFaqsJson.config?.homeFaqs?.length === INITIAL_SITE_CONFIG.homeFaqs?.length &&
        resetHomeFaqsJson.config?.headerTexts?.homeNavLabel === "ویترین اصلی" &&
        resetHomeFaqsJson.config?.sectionTextBlocks?.length === 2,
      "TXT-7.1",
      "Section reset ('homeFaqs') restores default homeFaqs while preserving other sections"
    );

    // 8. Full reset restores INITIAL_SITE_CONFIG
    const resetAllRes = await fetch(`${baseUrl}/api/v1/site-config/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: editorCookie },
      body: JSON.stringify({ section: "ALL" }),
    });
    const resetAllJson = (await resetAllRes.json()) as any;
    assert(
      resetAllRes.status === 200 &&
        resetAllJson.config?.announcementText === INITIAL_SITE_CONFIG.announcementText &&
        resetAllJson.config?.headerTexts?.homeNavLabel === INITIAL_SITE_CONFIG.headerTexts?.homeNavLabel &&
        resetAllJson.config?.sectionTextBlocks?.length === 0,
      "TXT-8.1",
      "Full reset ('ALL') restores INITIAL_SITE_CONFIG cleanly"
    );
  } catch (err: any) {
    console.error("Test runner crashed:", err);
    console.error("Server logs:\n" + getLogs());
    failed++;
  } finally {
    await stopServerProcess(proc);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }

  console.log(`\nSite Texts Test Summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

runTests();
