# Playwright browser checks

This repository runs a small Playwright suite in GitHub Actions for the public storefront.

## What is covered

- Persian document language and RTL layout.
- Storefront mount and uncaught browser runtime errors.
- Opening and closing the empty cart.
- Opening the mobile navigation drawer.

The same checks run in desktop Chromium and a Pixel 7 mobile emulation.

## Safety model

The browser suite starts the built application on `127.0.0.1:4173`. Its server process receives:
- a unique database file under the operating system temporary directory;
- a separate temporary uploads directory;
- randomly generated, throwaway encryption and admin credentials;
- empty database/payment connection settings.

The tests do not target `gordiyeh.ir`, Liara, a production database, real payment gateways, or customer data. The older API integration suites are deliberately not run by this initial browser workflow because some of them create orders or require test authentication setup.

## Dependency handling

The GitHub Actions workflow installs `@playwright/test@1.66.1` temporarily after `npm ci`, without saving changes to `package.json` or `package-lock.json`. This keeps the first CI rollout limited to test infrastructure and avoids hand-editing the npm lockfile. Upgrade the pinned version deliberately when updating the browser test stack.

## Where to see results

On a pull request or workflow run, open the **Playwright browser checks** job. The HTML report, failure screenshots, and traces are uploaded as the `gordiyeh-playwright-report` artifact for seven days.
