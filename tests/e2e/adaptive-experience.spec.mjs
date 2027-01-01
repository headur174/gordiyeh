import { expect, test } from "@playwright/test";

async function mockAdaptiveConfig(page, config) {
  await page.route("**/api/v1/adaptive-experience", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ success: true, config }),
  }));
}
const enabledProfiles = {
  schemaVersion: 1,
  defaultPurpose: "commerce",
  display: { enabled: true, playlist: [
    { id: "ad-test", title: "بنر آزمایشی نمایشگاه", mediaUrl: "/uploads/test.webp", mediaType: "image", durationSeconds: 12, enabled: true },
    { id: "ad-test-2", title: "اسلاید دوم کمپین", mediaUrl: "/uploads/test-2.webp", mediaType: "image", durationSeconds: 12, enabled: true },
  ] },
  kiosk: { enabled: true, inactivityTimeoutSeconds: 60, warningSeconds: 5, resetOnIdle: true },
};


test("adaptive engine follows the browser viewport rather than physical screen assumptions", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/");
  const root = page.locator('html');
  await expect(root).toHaveAttribute("data-adaptive-viewport-width", "1366");
  await expect(root).toHaveAttribute("data-adaptive-visual-height");
  await expect(root).toHaveAttribute("data-adaptive-primary-pointer");
  await expect(root).toHaveAttribute("data-adaptive-display-mode", "browser");
  const main = page.locator('#main-content');
  const initial = await main.evaluate((element) => element.getBoundingClientRect().width);
  expect(initial).toBeCloseTo(1280, 0);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(root).toHaveAttribute("data-adaptive-viewport-width", "1920");
  const wide = await main.evaluate((element) => element.getBoundingClientRect().width);
  expect(wide).toBeCloseTo(1600, 0);
  expect(wide).toBeGreaterThan(initial);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect(root).toHaveAttribute("data-adaptive-viewport-width", "2560");
  const ultraWide = await main.evaluate((element) => element.getBoundingClientRect().width);
  expect(ultraWide).toBeCloseTo(1920, 0);
});

test("adaptive engine tracks observed input without excluding hybrid devices", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })));
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-last-input", "touch");
  await page.keyboard.press('ArrowDown');
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-last-input", "keyboard");
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true })));
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-last-input", "mouse");
});

test("adaptive layout stays within narrow, standard and split-screen viewports", async ({ page }) => {
  await page.goto("/");
  for (const width of [360, 768, 1024, 1366, 1536, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("html")).toHaveAttribute("data-adaptive-viewport-width", String(width));
    const metrics = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      main: document.getElementById('main-content')?.getBoundingClientRect().width ?? 0,
    }));
    expect(metrics.main).toBeGreaterThan(0);
    expect(metrics.document).toBeLessThanOrEqual(metrics.viewport);
  }
});

test("experience purpose is explicit and disabled or invalid profiles fail safely", async ({ page }) => {
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "commerce");

  await page.goto("/?experience=display");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "display");

  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");

  await page.goto("/?experience=unknown");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "commerce");
});

test("TV remote arrow keys move focus spatially in kiosk mode", async ({ page }) => {
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<main><button id="remote-a" style="position:absolute;left:20px;top:20px">A</button><button id="remote-b" style="position:absolute;left:220px;top:20px">B</button></main>';
    document.getElementById("remote-a")?.focus();
  });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#remote-b")).toBeFocused();
});

test("remote navigation does not hijack arrow keys inside editable controls", async ({ page }) => {
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<input id="remote-input" dir="ltr" value="abcd" />';
    const input = document.getElementById("remote-input");
    input?.focus();
    if (input instanceof HTMLInputElement) input.setSelectionRange(2, 2);
  });
  await page.keyboard.press("ArrowRight");
  const position = await page.locator("#remote-input").evaluate((element) => element.selectionStart);
  expect(position).toBe(3);
});


test("remote focus stays inside the active dialog", async ({ page }) => {
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<main><button id="outside">Outside</button><section role="dialog" aria-modal="true"><button id="dialog-a" style="position:absolute;left:20px;top:80px">A</button><button id="dialog-b" style="position:absolute;left:220px;top:80px">B</button></section></main>';
    document.getElementById("dialog-a")?.focus();
  });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#dialog-b")).toBeFocused();
});


test("display profile rotates active playlist entries after each dwell time", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00Z") });
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=display");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "display");
  await expect(page.getByTestId("adaptive-display-view")).toBeVisible();
  await expect(page.getByRole("heading", { name: "بنر آزمایشی نمایشگاه" })).toBeVisible();
  await page.clock.fastForward(12_000);
  await expect(page.getByRole("heading", { name: "اسلاید دوم کمپین" })).toBeVisible();
});

test("disabled display or kiosk profiles cannot be enabled by a URL override", async ({ page }) => {
  await mockAdaptiveConfig(page, {
    schemaVersion: 1, defaultPurpose: "commerce",
    display: { enabled: false, playlist: [] },
    kiosk: { enabled: false, inactivityTimeoutSeconds: 300, warningSeconds: 20, resetOnIdle: true },
  });
  await page.goto("/?experience=display");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "commerce");
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "commerce");
});

test("kiosk idle warning resets only browser-local customer context", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00Z") });
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  const origin = await page.evaluate(() => window.location.origin);
  await page.context().addCookies([
    { name: "gordiyeh_customer_session", value: "previous-customer-session", url: origin, httpOnly: true, sameSite: "Lax" },
    { name: "gordiyeh_guest_session", value: "previous-guest-session", url: origin, httpOnly: true, sameSite: "Lax" },
  ]);
  await page.evaluate(() => {
    localStorage.setItem("commerce_os_support_phone", "09123456789");
    localStorage.setItem("commerce_os_customer_accounts_v1", JSON.stringify({ sample: { fullName: "نمونه" } }));
    localStorage.setItem("commerce_os_orders", JSON.stringify([{ orderNumber: "TEST" }]));
    sessionStorage.setItem("gordiyeh_checkout_idem_v2", JSON.stringify({ key: "idem_test_key" }));
    sessionStorage.setItem("gordiyeh_pay_verify_ORDER-123", "temporary-payment-token");
  });
  await page.clock.fastForward(55_000);
  await expect(page.getByRole("alertdialog")).toBeVisible();
  const kioskReload = page.waitForNavigation({ waitUntil: "domcontentloaded" });
  await page.clock.fastForward(5_000);
  await kioskReload;
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("commerce_os_support_phone"))).toBeNull();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("commerce_os_customer_accounts_v1"))).toBeNull();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("commerce_os_orders"))).toBeNull();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("gordiyeh_checkout_idem_v2"))).toBeNull();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("gordiyeh_pay_verify_ORDER-123"))).toBeNull();
  const remainingCookies = await page.context().cookies();
  expect(remainingCookies.some((cookie) => cookie.name === "gordiyeh_customer_session")).toBe(false);
  expect(remainingCookies.some((cookie) => cookie.name === "gordiyeh_guest_session")).toBe(false);
});


test("kiosk remains blocked and preserves customer data when server logout cannot be confirmed", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00Z") });
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.route("**/api/v1/auth/session/logout", (route) => route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ success: false, error: "temporary failure" }),
  }));
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  await page.evaluate(() => localStorage.setItem("commerce_os_support_phone", "09123456789"));
  await page.clock.fastForward(60_000);
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("خروج امن از حساب قبلی");
  await expect(page).toHaveURL(/experience=kiosk/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("commerce_os_support_phone"))).toBe("09123456789");
  await expect(page.getByRole("button", { name: "تلاش دوباره برای پاک‌سازی امن" })).toBeEnabled();
});

test("adaptive experience public feed is available without admin credentials", async ({ page }) => {
  const response = await page.request.get("/api/v1/adaptive-experience");
  expect(response.status()).toBe(200);
  const payload = await response.json();
  expect(payload.success).toBe(true);
  expect(payload.config.defaultPurpose).toBe("commerce");
  expect(payload.config.display.playlist).toEqual([]);
});


test("TV remote Back key cannot leave display or kiosk profiles accidentally", async ({ page }) => {
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  const prevented = await page.evaluate(() => {
    const event = new KeyboardEvent("keydown", { key: "BrowserBack", code: "BrowserBack", bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await expect(page).toHaveURL(/experience=kiosk/);
});

test("Backspace remains available while editing text in kiosk mode", async ({ page }) => {
  await mockAdaptiveConfig(page, enabledProfiles);
  await page.goto("/?experience=kiosk");
  await expect(page.locator("html")).toHaveAttribute("data-adaptive-purpose", "kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<input id="remote-back-input" value="abcd" />';
    const input = document.getElementById("remote-back-input");
    input?.focus();
    if (input instanceof HTMLInputElement) input.setSelectionRange(4, 4);
  });
  await page.keyboard.press("Backspace");
  await expect(page.locator("#remote-back-input")).toHaveValue("abc");
});


test("storefront responsive QA covers real mobile, tablet and desktop viewport dimensions", async ({ page }, testInfo) => {
  const viewports = [
    { name: "mobile-360", width: 360, height: 800 },
    { name: "mobile-390", width: 390, height: 844 },
    { name: "tablet-portrait", width: 768, height: 1024 },
    { name: "tablet-landscape", width: 1024, height: 768 },
    { name: "desktop-1440", width: 1440, height: 900 },
  ];

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.locator("#main-content")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.locator("html")).toHaveAttribute(
      "data-adaptive-viewport-width",
      String(viewport.width)
    );
    await expect(page.locator("html")).toHaveAttribute(
      "data-adaptive-viewport-height",
      String(viewport.height)
    );

    const metrics = await page.evaluate(() => {
      const elementIsVisible = (element) => {
        if (!(element instanceof HTMLElement)) return false;
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
      };
      const box = (selector) => {
        const element = document.querySelector(selector);
        if (!(element instanceof HTMLElement)) return null;
        const rect = element.getBoundingClientRect();
        return {
          left: Math.round(rect.left * 100) / 100,
          right: Math.round(rect.right * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
        };
      };
      const target = (name, selector) => {
        const element = document.querySelector(selector);
        const rect = element instanceof HTMLElement ? element.getBoundingClientRect() : null;
        return {
          name,
          visible: elementIsVisible(element),
          width: rect ? Math.round(rect.width * 100) / 100 : 0,
          height: rect ? Math.round(rect.height * 100) / 100 : 0,
        };
      };
      const header = box("header .gordiyeh-adaptive-container");
      const main = box("#main-content");
      const footer = box("footer .gordiyeh-adaptive-container");
      const regions = [
        ["header", header],
        ["main", main],
        ["footer", footer],
      ].filter(([, region]) => region !== null);
      const outsideViewport = regions
        .filter(([, region]) => region.left < -1 || region.right > window.innerWidth + 1)
        .map(([name, region]) => ({ name, left: region.left, right: region.right }));

      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        documentClientWidth: document.documentElement.clientWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        bodyClientWidth: document.body.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
        header,
        main,
        footer,
        outsideViewport,
        headerContentOverflow: Boolean(header && header.scrollWidth > header.clientWidth + 1),
        footerContentOverflow: Boolean(footer && footer.scrollWidth > footer.clientWidth + 1),
        mobileMenuVisible: elementIsVisible(document.querySelector('button[aria-label="منوی دسته‌بندی و صفحات"]')),
        desktopNavVisible: elementIsVisible(document.querySelector('nav[aria-label="ناوبری اصلی"]')),
        touchTargets: [
          target("mobile-menu", 'button[aria-label="منوی دسته‌بندی و صفحات"]'),
          target("search", 'button[aria-label="جستجو در محصولات"]'),
          target("accessibility", 'button[aria-label^="تنظیمات دسترس‌پذیری ویژه"]'),
        ],
      };
    });

    // Attach viewport-specific evidence to the HTML report even when an assertion below fails.
    await testInfo.attach(`${viewport.name}-${viewport.width}x${viewport.height}.json`, {
      body: Buffer.from(JSON.stringify(metrics, null, 2)),
      contentType: "application/json",
    });
    await testInfo.attach(`${viewport.name}-${viewport.width}x${viewport.height}.png`, {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    });

    expect(metrics.viewportWidth, `${viewport.name}: actual layout viewport width`).toBe(viewport.width);
    expect(metrics.viewportHeight, `${viewport.name}: actual layout viewport height`).toBe(viewport.height);
    expect(metrics.documentScrollWidth, `${viewport.name}: document horizontal overflow`).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    expect(metrics.bodyScrollWidth, `${viewport.name}: body horizontal overflow`).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    expect(metrics.outsideViewport, `${viewport.name}: primary shell regions outside viewport`).toEqual([]);
    expect(metrics.headerContentOverflow, `${viewport.name}: header content exceeds its shell`).toBe(false);
    expect(metrics.footerContentOverflow, `${viewport.name}: footer content exceeds its shell`).toBe(false);

    const isMobileNavigation = viewport.width < 1024;
    expect(metrics.mobileMenuVisible, `${viewport.name}: mobile menu breakpoint`).toBe(isMobileNavigation);
    expect(metrics.desktopNavVisible, `${viewport.name}: desktop navigation breakpoint`).toBe(!isMobileNavigation);

    for (const control of metrics.touchTargets.filter((item) => item.visible)) {
      expect(control.width, `${viewport.name}: ${control.name} width`).toBeGreaterThanOrEqual(38);
      expect(control.height, `${viewport.name}: ${control.name} height`).toBeGreaterThanOrEqual(38);
    }
  }
});
