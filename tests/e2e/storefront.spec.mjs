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

test("opens the mobile navigation drawer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "منوی دسته‌بندی و صفحات" }).click();
  await expect(page.getByText("حالت نمایش فراست")).toBeVisible();
});
