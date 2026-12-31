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
