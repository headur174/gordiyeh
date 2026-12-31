import { expect, test } from "@playwright/test";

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

test("experience purpose is explicit and defaults to commerce", async ({ page }) => {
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
  await page.goto("/?experience=kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<main><button id="remote-a" style="position:absolute;left:20px;top:20px">A</button><button id="remote-b" style="position:absolute;left:220px;top:20px">B</button></main>';
    document.getElementById("remote-a")?.focus();
  });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#remote-b")).toBeFocused();
});

test("remote navigation does not hijack arrow keys inside editable controls", async ({ page }) => {
  await page.goto("/?experience=kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<input id="remote-input" value="abcd" />';
    const input = document.getElementById("remote-input");
    input?.focus();
    if (input instanceof HTMLInputElement) input.setSelectionRange(2, 2);
  });
  await page.keyboard.press("ArrowRight");
  const position = await page.locator("#remote-input").evaluate((element) => element.selectionStart);
  expect(position).toBe(3);
});


test("remote focus stays inside the active dialog", async ({ page }) => {
  await page.goto("/?experience=kiosk");
  await page.evaluate(() => {
    document.body.innerHTML = '<main><button id="outside">Outside</button><section role="dialog" aria-modal="true"><button id="dialog-a" style="position:absolute;left:20px;top:80px">A</button><button id="dialog-b" style="position:absolute;left:220px;top:80px">B</button></section></main>';
    document.getElementById("dialog-a")?.focus();
  });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#dialog-b")).toBeFocused();
});
