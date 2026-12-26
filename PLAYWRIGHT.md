# Playwright browser checks and Liara deployment

This repository runs isolated Playwright checks for the public storefront and can deploy the exact tested commit to Liara.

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

The GitHub Actions workflow installs `@playwright/test@1.66.1` temporarily after `npm ci`, without saving changes to `package.json` or `package-lock.json`. This keeps the test infrastructure independent from production dependencies.

## Liara production deployment

The `deploy` job runs only when the workflow is running on `main`, and only after the browser/type-check/build job succeeds. Pull requests and non-main branches never deploy.

Before enabling production deployment, add a repository Actions secret named `LIARA_API_TOKEN`. Its value must be an API access token generated in the Liara Console. Do not put the token in source code, workflow YAML, commit messages, or chat.

The deployment job:
- installs the official `@liara/cli@9`;
- deploys app `gordiyeh` using the repository's `liara.json`;
- disables Liara build cache to ensure the uploaded commit is built freshly;
- uses the exact GitHub commit checked out by the workflow.

On a push to `main`, GitHub Actions first runs Playwright checks, then deploys to Liara only if those checks pass. Manual workflow dispatch is also supported on `main`.

## Where to see results

On a pull request or workflow run, open the **Playwright CI and Liara deployment** workflow. The HTML report, failure screenshots, and traces are uploaded as the `gordiyeh-playwright-report` artifact for seven days. The Liara deploy job shows the deployment result and build logs.
