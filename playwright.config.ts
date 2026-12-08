import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const baseURL = `http://127.0.0.1:${String(PORT)}`;

/** tests/mocks/calendly-api.mjs — the stand-in for Calendly's API. */
const CALENDLY_MOCK_PORT = 3101;
const CALENDLY_MOCK = `http://127.0.0.1:${String(CALENDLY_MOCK_PORT)}`;

/** tests/mocks/shopify-storefront.mjs — the stand-in for Shopify's Storefront API. */
const SHOPIFY_MOCK_PORT = 3102;
export const SHOPIFY_MOCK = `http://127.0.0.1:${String(SHOPIFY_MOCK_PORT)}`;

/**
 * The same build again with no Shopify values, which is what production
 * serves until the shop is set up: /order says "Opening soon".
 */
const CLOSED_PORT = 3103;
export const CLOSED_SHOP = `http://127.0.0.1:${String(CLOSED_PORT)}`;

export default defineConfig({
  testDir: "./tests",
  testMatch: /.*\.(spec|e2e)\.ts/,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  /*
   * Four browser projects share one Next server. At the default (half the cores)
   * the browsers themselves saturate the machine and a random assertion times
   * out roughly one run in four. Two workers measured 6/6 clean and costs about
   * ten seconds.
   *
   * This is contention, not a product defect — the one genuine bug this
   * flakiness was hiding (typing before hydration) is fixed in booking.spec.ts.
   */
  workers: 2,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  /*
   * All four projects share one Next server, so a render can occasionally take
   * longer than the 5s default under parallel load. The app itself is fine —
   * four concurrent bookings all return 201 — this just stops the suite from
   * reporting contention as a failure.
   */
  expect: { timeout: 10_000 },
  /*
   * Times are rendered in the visitor's own zone. Pinning the browser to the
   * business's zone makes "3:00 PM" a stable assertion on any machine.
   */
  use: { baseURL, trace: "on-first-retry", timezoneId: "America/Chicago", locale: "en-US" },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "laptop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 800 } },
    },
    {
      name: "tablet",
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 900 } },
    },
    { name: "mobile", use: { ...devices["iPhone 13"] } },
  ],
  webServer: [
    {
      command: "node tests/mocks/calendly-api.mjs",
      url: `${CALENDLY_MOCK}/health`,
      env: { CALENDLY_MOCK_PORT: String(CALENDLY_MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
    {
      command: "node tests/mocks/shopify-storefront.mjs",
      url: `${SHOPIFY_MOCK}/health`,
      env: { SHOPIFY_MOCK_PORT: String(SHOPIFY_MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
    {
      command: `npm run build && npm run start -- --port ${String(PORT)}`,
      url: baseURL,
      /*
       * Read at request time, so `start` is what needs them. Every Shopify
       * variable is set here, so a real token in a developer's .env.local can
       * never reach the suite: process.env always wins over .env files.
       */
      env: {
        CALENDLY_TOKEN: "e2e-token",
        CALENDLY_API_BASE: CALENDLY_MOCK,
        SHOPIFY_STORE_DOMAIN: "heirloom-e2e.myshopify.com",
        SHOPIFY_STOREFRONT_PRIVATE_TOKEN: "e2e-token",
        SHOPIFY_STOREFRONT_API_BASE: SHOPIFY_MOCK,
      },
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      // Started after the build above finishes, so it reuses it.
      command: `npm run start -- --port ${String(CLOSED_PORT)}`,
      url: CLOSED_SHOP,
      env: {
        SHOPIFY_STORE_DOMAIN: "",
        SHOPIFY_STOREFRONT_PRIVATE_TOKEN: "",
        SHOPIFY_STOREFRONT_API_BASE: "",
      },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
