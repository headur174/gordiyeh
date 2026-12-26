import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = "4173";
const baseURL = `http://127.0.0.1:${port}`;
const tempRoot = process.env.RUNNER_TEMP || tmpdir();
const runSuffix = `${process.env.GITHUB_RUN_ID || "local"}-${process.pid}`;

// The test server always gets an isolated database, uploads folder and fresh
// throwaway credentials. No Liara or payment credentials are read from secrets.
const isolatedDbPath = join(tempRoot, `gordiyeh-playwright-${runSuffix}.db`);
const isolatedUploadsPath = join(tempRoot, `gordiyeh-playwright-uploads-${runSuffix}`);

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.mjs",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  reporter: process.env.CI
    ? [["github"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : "list",
  outputDir: "test-results",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    command: "node dist-server/server.cjs",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NODE_ENV: "production",
      STRICT_PRODUCTION_ENV: "false",
      PORT: port,
      COMMERCE_DB_PATH: isolatedDbPath,
      UPLOADS_DIR: isolatedUploadsPath,
      DB_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
      DB_ENCRYPTION_KEY_ID: "ci-playwright",
      ADMIN_SECRET_KEY: randomBytes(32).toString("hex"),
      ADMIN_PASSWORD: randomBytes(24).toString("base64url"),
      DATABASE_URL: "",
      LIARA_POSTGRES_URL: "",
      PAYMENT_GATEWAY_SECRET: "",
      DRAFT_PREVIEW_TOKEN: "",
    },
  },
});
