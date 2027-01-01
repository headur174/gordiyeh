import { expect, test } from "@playwright/test";

test("renders the Persian RTL storefront without a browser runtime error", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);

  await expect(page.locator("#main-content")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("#root")).not.toBeEmpty();

  expect(pageErrors).toEqual([]);
});

test("opens and closes the empty cart", async ({ page }) => {
  await page.goto("/");

  await page.locator("header").getByRole("button", { name: /سبد خرید/ }).click();
  await expect(page.getByText(/^۱\.\s*سبد خرید\s*\(0\)/)).toBeVisible();

  await page.getByRole("button", { name: "بستن" }).click();
  await expect(page.getByText(/^۱\.\s*سبد خرید\s*\(0\)/)).toHaveCount(0);
});

test("mobile navigation traps focus, closes with Escape, and restores its trigger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const trigger = page.getByRole("button", { name: "منوی دسته‌بندی و صفحات" });
  await trigger.focus();
  await trigger.click();

  const drawer = page.getByRole("dialog", { name: "منوی موبایل فروشگاه گوردیه" });
  await expect(drawer).toBeVisible();
  await expect(page.getByText("حالت نمایش فراست")).toBeVisible();

  const focusable = drawer.locator(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
  ).filter({ visible: true });

  await expect(focusable.first()).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(focusable.last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(focusable.first()).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("cart dialog traps focus, closes with Escape, and restores focus to its trigger", async ({ page }) => {
  await page.goto("/");

  const cartTrigger = page.locator("header").getByRole("button", { name: /سبد خرید/ });
  await cartTrigger.focus();
  await cartTrigger.click();

  const dialog = page.getByRole("dialog", { name: /سبد خرید/ });
  await expect(dialog).toBeVisible();

  const focusable = dialog.locator(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
  ).filter({ visible: true });

  await expect(focusable.first()).toBeFocused();

  await page.keyboard.press("Shift+Tab");
  await expect(focusable.last()).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(focusable.first()).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(cartTrigger).toBeFocused();
});

test("checkout validation focuses the invalid field and clears the error after correction", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "رد کوکی‌های غیراختیاری" }).click();

  const addToCart = page.getByRole("button", { name: /به سبد خرید با قیمت/ }).first();
  await expect(addToCart).toBeVisible();
  await addToCart.click();

  const cartTrigger = page.locator("header").getByRole("button", { name: /سبد خرید/ });
  await cartTrigger.click();

  const dialog = page.locator('[role="dialog"]').filter({
    has: page.locator("#checkout-modal-title"),
  });
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#checkout-modal-title")).toContainText(/سبد خرید/);
  await dialog.getByRole("button", { name: "ادامه و ثبت آدرس" }).click();

  // The dialog stays open, but its accessible name changes with the active step.
  await expect(dialog.locator("#checkout-modal-title")).toHaveText("اطلاعات ارسال");
  const nameField = dialog.getByRole("textbox", { name: "نام و نام خانوادگی تحویل‌گیرنده" });
  const phoneField = dialog.getByRole("textbox", { name: "شماره موبایل تحویل‌گیرنده" });
  await expect(nameField).toBeVisible();
  await nameField.fill("کاربر آزمایشی");
  await phoneField.fill("123");

  const continueButton = dialog.getByRole("button", { name: "استعلام ارسال و ادامه پرداخت" });
  await expect(continueButton).toBeEnabled();
  await continueButton.click();

  const addressError = dialog.locator("#checkout-address-error");
  await expect(addressError).toContainText("شماره موبایل معتبر");
  await expect(phoneField).toHaveAttribute("aria-invalid", "true");
  await expect(phoneField).toHaveAttribute("aria-describedby", "checkout-address-error");
  await expect(phoneField).toBeFocused();

  await phoneField.fill("09123456789");
  await expect(phoneField).toHaveAttribute("aria-invalid", "false");
  await expect(addressError).toHaveCount(0);
});


test("mobile cookie consent stays compact and does not cover the fixed bottom navigation", async ({ page }) => {
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");

    const banner = page.getByRole("dialog", { name: "تنظیمات کوکی‌ها و حریم خصوصی" });
    const bottomNav = page.getByTestId("mobile-bottom-nav");
    await expect(banner).toBeVisible();
    await expect(bottomNav).toBeVisible();

    const layout = await page.evaluate(() => {
      const banner = document.querySelector('[role="dialog"][aria-label="تنظیمات کوکی‌ها و حریم خصوصی"]');
      const nav = document.querySelector('[data-testid="mobile-bottom-nav"]');
      if (!(banner instanceof HTMLElement) || !(nav instanceof HTMLElement)) {
        throw new Error("Cookie banner or mobile navigation is missing.");
      }
      const bannerRect = banner.getBoundingClientRect();
      const navRect = nav.getBoundingClientRect();
      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        banner: {
          top: bannerRect.top,
          bottom: bannerRect.bottom,
          height: bannerRect.height,
          clientWidth: banner.clientWidth,
          scrollWidth: banner.scrollWidth,
        },
        nav: { top: navRect.top, bottom: navRect.bottom, height: navRect.height },
      };
    });

    expect(layout.viewportWidth).toBe(viewport.width);
    expect(layout.viewportHeight).toBe(viewport.height);
    expect(layout.banner.height).toBeLessThanOrEqual(viewport.height * 0.35);
    expect(layout.banner.bottom).toBeLessThanOrEqual(layout.nav.top - 4);
    expect(layout.banner.scrollWidth).toBeLessThanOrEqual(layout.banner.clientWidth + 1);

    for (const label of ["پذیرش همه", "رد کوکی‌های غیراختیاری", "تنظیمات انتخابی"]) {
      const button = banner.getByRole("button", { name: label });
      await expect(button).toBeVisible();
      await expect(button).toHaveCSS("min-height", "40px");
    }

    await banner.locator("details > summary").click();
    const privacyDetails = banner.locator("details p");
    await expect(privacyDetails).toBeVisible();
    await expect(privacyDetails).toContainText("هیچ ردیاب تبلیغاتی شخص ثالثی بدون اجازه شما اجرا نمی‌شود");

    const expandedLayout = await page.evaluate(() => {
      const banner = document.querySelector('[role="dialog"][aria-label="تنظیمات کوکی‌ها و حریم خصوصی"]');
      const nav = document.querySelector('[data-testid="mobile-bottom-nav"]');
      if (!(banner instanceof HTMLElement) || !(nav instanceof HTMLElement)) {
        throw new Error("Cookie banner or mobile navigation is missing.");
      }
      return {
        bannerHeight: banner.getBoundingClientRect().height,
        bannerBottom: banner.getBoundingClientRect().bottom,
        navTop: nav.getBoundingClientRect().top,
        bannerScrollHeight: banner.scrollHeight,
        bannerClientHeight: banner.clientHeight,
      };
    });
    expect(expandedLayout.bannerHeight).toBeLessThanOrEqual(viewport.height * 0.52 + 1);
    expect(expandedLayout.bannerBottom).toBeLessThanOrEqual(expandedLayout.navTop - 4);
    expect(expandedLayout.bannerScrollHeight).toBeGreaterThanOrEqual(expandedLayout.bannerClientHeight);
  }
});
