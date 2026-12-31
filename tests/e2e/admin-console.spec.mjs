import { expect, test } from "@playwright/test";

test("admin route hides the protected workspace until the server verifies a session", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/admin?tab=finances");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { name: "ورود امن به پنل مدیریت گُردیه" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /حاکمیت مالی/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /ورود و تأیید دسترسی/ })).toBeDisabled();

  expect(pageErrors).toEqual([]);
});

test("admin access gate remains usable on a narrow mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/admin");

  await expect(page.getByRole("heading", { name: "ورود امن به پنل مدیریت گُردیه" })).toBeVisible();
  await expect(page.getByLabel("نام کاربری مدیر")).toBeVisible();
  await expect(page.getByLabel("رمز عبور")).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test("encryption metadata endpoint rejects anonymous access", async ({ request }) => {
  const response = await request.get("/api/security/vault-status");
  expect([401, 403]).toContain(response.status());
});


test("admin workspace remains locked when identity verification returns a server error", async ({ page }) => {
  await page.route("**/api/v1/admin/me", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ success: false, error: "identity service unavailable" }),
    });
  });

  await page.goto("/admin?tab=finances");
  await expect(page.getByRole("heading", { name: "ورود امن به پنل مدیریت گُردیه" })).toBeVisible();
  await expect(page.locator("#admin-main-content")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "فهرست اصلی مدیریت" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("دریافت هویت مدیر از سرور ناموفق بود");
});


test("admin command search opens with Ctrl+K and navigates to matching accessible section", async ({ page }) => {
  await page.route("**/api/v1/admin/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        actor: { id: "qa-admin", username: "qa-admin", displayName: "مدیر آزمایشی", role: "SUPER_ADMIN" },
        isSuperAdmin: true,
        permissions: [],
        permissionDetails: {},
      }),
    });
  });

  await page.goto("/admin");
  const searchButton = page.getByRole("button", { name: "جست‌وجوی سریع مدیریت" });
  await expect(searchButton).toBeVisible();
  await page.keyboard.press("Control+k");

  const searchInput = page.getByRole("combobox", { name: "جست‌وجوی مدیریت" });
  await expect(searchInput).toBeFocused();
  await searchInput.fill("تاپین");

  const shippingResult = page.getByRole("option", { name: /عملیات سفارش هیبریدی/ });
  await expect(shippingResult).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("dialog", { name: "جست‌وجوی سریع مدیریت" })).toHaveCount(0);
  await expect(page.locator("#tab-hybrid_ops")).toHaveAttribute("aria-current", "page");
});

test("hybrid operation tabs support RTL arrow keys and Home/End navigation", async ({ page }) => {
  await page.route("**/api/v1/admin/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        actor: { id: "qa-admin", username: "qa-admin", displayName: "مدیر آزمایشی", role: "SUPER_ADMIN" },
        isSuperAdmin: true,
        permissions: [],
        permissionDetails: {},
      }),
    });
  });

  await page.route("**/api/v1/admin/hybrid-operations/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        currentActor: {
          id: "qa-admin",
          username: "qa-admin",
          displayName: "مدیر آزمایشی",
          role: "SUPER_ADMIN",
          permissions: [],
          permissionDetails: {},
        },
        capabilities: [],
        gatewayReadiness: {},
        counts: {},
        recentOperations: [],
      }),
    });
  });

  await page.route("**/api/v1/orders", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, orders: [] }),
    });
  });

  await page.goto("/admin");
  await expect(page.getByRole("button", { name: "جست‌وجوی سریع مدیریت" })).toBeVisible();
  await page.keyboard.press("Control+k");

  const searchInput = page.getByRole("combobox", { name: "جست‌وجوی مدیریت" });
  await expect(searchInput).toBeFocused();
  await searchInput.fill("تاپین");
  await page.getByRole("option", { name: /عملیات سفارش هیبریدی/ }).click();

  const tabList = page.getByRole("tablist", { name: "بخش‌های عملیات ترکیبی" });
  await expect(tabList).toBeVisible();
  const tabs = tabList.getByRole("tab");
  await expect(tabs).toHaveCount(6);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");

  await tabs.nth(0).press("ArrowLeft");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("End");
  await expect(tabs.last()).toBeFocused();
  await expect(tabs.last()).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("ArrowLeft");
  await expect(tabs.first()).toBeFocused();
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
});
