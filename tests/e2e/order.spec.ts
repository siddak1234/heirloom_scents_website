import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { CLOSED_SHOP, SHOPIFY_MOCK } from "../../playwright.config";

/**
 * The order page against tests/mocks/shopify-storefront.mjs, at all four
 * viewports. The stand-in sells the eight scents at 50 mL (Velvet Coffee has
 * two left, Berry Cloud is sold out); two the site has no photo of — "Winter
 * Ember" at 30 mL, with a photo of its own in Shopify, and "Cedar Smoke" at
 * 50 mL, whose only photo in Shopify is Saffron Amber's; and a "Gift Card"
 * with no size, which must not be offered.
 *
 * Every test has its own browser context, so its own cart.
 */

/** What every photo on Shopify's CDN is served as, so no test reaches the internet. */
const SHOPIFY_PHOTO = "public/images/photos/photo-bottle-hand.png";

test.beforeEach(async ({ page }) => {
  await page.route("https://cdn.shopify.com/**", (route) =>
    route.fulfill({ path: SHOPIFY_PHOTO, contentType: "image/png" }),
  );
});

const cart = (page: Page) => page.getByRole("dialog", { name: /Your cart/ });
/**
 * What the page says: an answer that came back while the cart was shut, and
 * every add without JavaScript.
 */
const status = (page: Page) => page.locator("#order-status");
/** What the cart says: any answer that came back while it was open, or that opened it. */
const cartStatus = (page: Page) => page.locator("#cart-status");
const cartLink = (page: Page) => page.getByRole("link", { name: /^Cart \(\d+\)$/ });
/**
 * A scent's choice on the page. Only labels holding a radio: once a scent is
 * in the cart, its line's "Quantity, <scent>" label carries the name too.
 */
const scentChoice = (page: Page, scent: string) =>
  page.locator("label:has(input[type=radio])", { hasText: scent });
/** The stand-in's Saffron Amber, the first scent on the page. */
const SAFFRON_AMBER = "gid://shopify/ProductVariant/1001";

async function add(page: Page, scent: string, quantity = 1) {
  await scentChoice(page, scent).click();
  await page.getByLabel("Quantity", { exact: true }).selectOption(String(quantity));
  await page.getByRole("button", { name: "Add to cart" }).click();
}

/** A promise to hold requests on, and what lets them go (Node 20 has no Promise.withResolvers). */
function gate(): { readonly held: Promise<void>; readonly release: () => void } {
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { held, release };
}

/** Whether the control with focus in the cart's list is covered, e.g. by its stuck answer. */
function focusCovered(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !active.closest("#cart ul")) return false;
    const box = active.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit === null || !(hit === active || active.contains(hit));
  });
}

/** Holds every POST to /order — a Server Action — until released. */
async function holdActions(page: Page): Promise<() => void> {
  const { held, release } = gate();
  await page.route("**/order", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  return release;
}

test.describe("the catalog", () => {
  test("lists what Shopify publishes, with prices, sizes and the sold-out scent", async ({
    page,
  }) => {
    await page.goto("/order");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Order a bottle.");
    const choices = page.getByRole("radio");
    await expect(choices).toHaveCount(10);
    await expect(scentChoice(page, "Saffron Amber")).toContainText("$48.00");
    await expect(scentChoice(page, "Winter Ember")).toContainText("30 mL");
    await expect(scentChoice(page, "Cedar Smoke")).toContainText("$44.00");
    await expect(page.getByRole("radio", { name: /Berry Cloud/ })).toBeDisabled();
    await expect(scentChoice(page, "Berry Cloud")).toContainText("Sold out");
    // No readable size, so the 16 fl oz limit couldn't be checked: not offered.
    await expect(page.getByText("Gift Card")).toHaveCount(0);
    // The first scent in stock is chosen, and pictured.
    await expect(page.getByRole("radio", { name: /Saffron Amber/ })).toBeChecked();
    await expect(page.locator("figure img")).toHaveAttribute("alt", "Saffron Amber bottle");
  });

  test("choosing a scent shows its bottle; one whose only Shopify photo is its product's main one gets the generic picture", async ({
    page,
  }) => {
    await page.goto("/order");
    await scentChoice(page, "Midnight Vanilla").click();
    await expect(page.locator("figure img")).toHaveAttribute("alt", "Midnight Vanilla bottle");
    await expect(page.locator("figcaption")).toHaveText("Midnight Vanilla · 50 mL");
    // Cedar Smoke's only photo in Shopify is the product's main one, Saffron Amber's.
    await scentChoice(page, "Cedar Smoke").click();
    await expect(page.locator("figure img")).toHaveAttribute("alt", "Heirloom Scents bottles");
    await expect(page.locator("figure img")).toHaveAttribute("src", /brand-bottles/);
  });

  test("a scent the site has no photo of shows its own from Shopify, framed like the bottles", async ({
    page,
  }) => {
    const fromShopify: string[] = [];
    page.on("request", (request) => {
      if (request.url().startsWith("https://cdn.shopify.com/")) fromShopify.push(request.url());
    });
    await page.goto("/order");
    const picture = page.locator("figure img");
    const frame = page.locator("figure > div").first();
    // Saffron Amber has a photo in Shopify too, but the site's own is shown.
    await expect(picture).toHaveAttribute("alt", "Saffron Amber bottle");
    await expect(picture).toHaveAttribute("src", /bottle-saffron-amber/);
    const bottle = await frame.boundingBox();

    await scentChoice(page, "Winter Ember").click();
    await expect(page.locator("figcaption")).toHaveText("Winter Ember · 30 mL");
    await expect(picture).toHaveAttribute("alt", "Winter Ember bottle");
    // Straight from Shopify's CDN, sized by it, its version kept.
    await expect(picture).toHaveAttribute(
      "src",
      /^https:\/\/cdn\.shopify\.com\/s\/files\/1\/0000\/0001\/files\/winter-ember\.png\?v=1765152000&width=\d+$/,
    );
    // Loaded: the Content-Security-Policy admits Shopify's CDN.
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);
    // The same mat at the bottles' shape, the photo cropped to fill it.
    await expect(picture).toHaveCSS("object-fit", "cover");
    const ember = await frame.boundingBox();
    expect(bottle).not.toBeNull();
    expect(ember).not.toBeNull();
    if (bottle && ember) {
      expect(ember.width / ember.height).toBeCloseTo(bottle.width / bottle.height, 2);
      expect(ember.width).toBeCloseTo(bottle.width, 0);
    }
    expect(fromShopify.length).toBeGreaterThan(0);
    for (const url of fromShopify)
      expect(url).toMatch(/winter-ember\.png\?v=1765152000&width=\d+$/);
  });
});

test.describe("the cart", () => {
  test("adding opens the cart, where a line can be changed and removed", async ({ page }) => {
    await page.goto("/order");
    await add(page, "Citrus Rose", 2);
    await expect(cart(page)).toBeVisible();
    // Said where the buyer is looking, once: in the cart, which covers the page.
    await expect(cartStatus(page)).toHaveText("Added Citrus Rose. Your cart has 2 bottles.");
    await expect(cartStatus(page)).toBeVisible();
    await expect(status(page)).toHaveText("");
    await expect(cart(page)).toContainText("Citrus Rose · 50 mL");
    await expect(cart(page)).toContainText("$88.00");
    // React resets an action's form after it succeeds; the scent on screen
    // must still be the one a second Add would send.
    await expect(page.getByRole("radio", { name: /Citrus Rose/ })).toBeChecked();

    await cart(page)
      .getByLabel(/Quantity/)
      .selectOption("3");
    await cart(page).getByRole("button", { name: "Update Citrus Rose" }).click();
    await expect(cartStatus(page)).toHaveText("Updated Citrus Rose. Your cart has 3 bottles.");
    await expect(cart(page)).toContainText("$132.00");
    await expect(cartLink(page)).toHaveText("Cart (3)");

    await cart(page).getByRole("button", { name: "Remove Citrus Rose" }).click();
    await expect(cartStatus(page)).toHaveText("Removed Citrus Rose. Your cart has 0 bottles.");
    await expect(cart(page)).toContainText("Your cart is empty.");
    await expect(cartLink(page)).toHaveText("Cart (0)");
  });

  test("stops at one 16 fl oz parcel", async ({ page }) => {
    await page.goto("/order");
    // Nine 50 mL bottles are the most a 16 fl oz parcel holds.
    await scentChoice(page, "Ivory Petals").click();
    await expect(page.getByLabel("Quantity", { exact: true }).locator("option")).toHaveCount(9);
    await add(page, "Ivory Petals", 9);
    await expect(cartStatus(page)).toHaveText("Added Ivory Petals. Your cart has 9 bottles.");
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Quantity", { exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Add to cart" })).toBeDisabled();
    await expect(
      page.getByText("Your cart has reached the 16 fl oz limit for one order."),
    ).toBeVisible();
  });

  test("trims an add to what is in stock, and says so in the cart it opens", async ({ page }) => {
    await page.goto("/order");
    await add(page, "Velvet Coffee", 3);
    await expect(cart(page)).toBeVisible();
    await expect(cartStatus(page)).toHaveText(
      "We don’t have that many left — your cart has the most we can send. Your cart has 2 bottles.",
    );
    await expect(cartStatus(page)).toBeVisible();
    await expect(cartLink(page)).toHaveText("Cart (2)");
  });

  test("refuses an add of which no part can be sent, on the page, leaving the cart shut", async ({
    page,
  }) => {
    await page.goto("/order");
    // The stand-in has two Velvet Coffee; the cart takes both, then one more is asked for.
    await add(page, "Velvet Coffee", 2);
    await expect(cartStatus(page)).toHaveText("Added Velvet Coffee. Your cart has 2 bottles.");
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    await add(page, "Velvet Coffee", 1);
    await expect(status(page)).toHaveText(
      "We don’t have that many left — your cart has the most we can send. Your cart has 2 bottles.",
    );
    await expect(cart(page)).toHaveCount(0);
  });

  test("still adds when a bottle already in the cart has sold out, and says which", async ({
    page,
    context,
    request,
  }) => {
    await page.goto("/order");
    await add(page, "Saffron Amber");
    await expect(cart(page)).toBeVisible();
    await page.keyboard.press("Escape");
    // Saffron Amber sells out in Shopify while it sits in this cart.
    const cookie = (await context.cookies()).find((c) => c.name === "hs_cart");
    const sold = await request.post(`${SHOPIFY_MOCK}/test/sell-out`, {
      data: { cartId: decodeURIComponent(cookie?.value ?? ""), variantId: SAFFRON_AMBER },
    });
    expect(sold.ok()).toBe(true);

    await add(page, "Citrus Rose");
    await expect(cart(page)).toBeVisible();
    await expect(cartStatus(page)).toHaveText(
      "Added Citrus Rose. Your cart has 1 bottle. Saffron Amber has sold out and is no longer in your cart.",
    );
    // Shopify keeps the sold-out line at 0; the cart leaves it out.
    await expect(cart(page).getByRole("listitem")).toHaveCount(1);
    await expect(cart(page).getByRole("listitem")).toContainText("Citrus Rose · 50 mL");
    await expect(cartLink(page)).toHaveText("Cart (1)");
  });

  test("shows a change's answer however far the list is scrolled", async ({ page }) => {
    await page.goto("/order");
    for (const scent of ["Citrus Rose", "Ivory Petals"]) {
      await add(page, scent);
      await expect(cartStatus(page)).toHaveText(new RegExp(`^Added ${scent}\\.`));
      await page.keyboard.press("Escape");
    }
    await add(page, "Velvet Coffee");
    await expect(cartStatus(page)).toHaveText(/^Added Velvet Coffee\./);
    // The last line, scrolled to on a phone; the stand-in has two, so 3 is trimmed.
    await cart(page)
      .getByLabel(/Quantity, Velvet Coffee/)
      .selectOption("3");
    await cart(page)
      .getByRole("button", { name: /^Update Velvet Coffee/ })
      .click();
    await expect(cartStatus(page)).toHaveText(
      "We don’t have that many left — your cart has the most we can send. Your cart has 4 bottles.",
    );
    await expect(cartStatus(page)).toBeInViewport();
  });

  test("on a short screen the whole cart scrolls, and its answer stays in view", async ({
    page,
  }) => {
    // A phone on its side: too short for a fixed header, answer and checkout
    // to leave any room for the lines.
    await page.setViewportSize({ width: 750, height: 342 });
    await page.goto("/order");
    for (const scent of ["Citrus Rose", "Ivory Petals"]) {
      await add(page, scent);
      await expect(cartStatus(page)).toHaveText(new RegExp(`^Added ${scent}\\.`));
      await page.keyboard.press("Escape");
    }
    await add(page, "Velvet Coffee");
    await expect(cartStatus(page)).toHaveText(/^Added Velvet Coffee\./);
    const update = cart(page).getByRole("button", { name: /^Update Velvet Coffee/ });
    await cart(page)
      .getByLabel(/Quantity, Velvet Coffee/)
      .selectOption("3");
    await update.click();
    await expect(cartStatus(page)).toHaveText(
      "We don’t have that many left — your cart has the most we can send. Your cart has 4 bottles.",
    );
    await expect(cartStatus(page)).toBeInViewport();
    await expect(update).toBeInViewport();
    // The panel itself scrolled to the last line.
    expect(await page.locator("#cart").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    // Back up the list from the keyboard, nothing that takes focus is hidden
    // under the answer stuck over the panel's top.
    for (let i = 1; i <= 12; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await focusCovered(page), `focus hidden after ${String(i)} Shift+Tab`).toBe(false);
    }

    // Opened afresh the cart has no answer, so the first line's Update can sit
    // at the very top. The answer to it then appears over the button that
    // still has focus, which must move clear of it.
    await page.reload();
    await cartLink(page).click();
    await expect(cart(page)).toBeVisible();
    await page.locator("#cart").evaluate((panel) => {
      panel.scrollTop = panel.scrollHeight;
    });
    await cart(page)
      .getByRole("button", { name: /^Update Citrus Rose/ })
      .focus();
    await page.keyboard.press("Enter");
    await expect(cartStatus(page)).toHaveText(/^Updated Citrus Rose\./);
    await expect.poll(() => focusCovered(page)).toBe(false);
  });

  test("reports a change answered after the cart was closed on the page", async ({ page }) => {
    await page.goto("/order");
    await add(page, "Citrus Rose", 2);
    await expect(cart(page)).toBeVisible();
    // Hold the Remove until the cart has been closed.
    const release = await holdActions(page);
    await cart(page)
      .getByRole("button", { name: /^Remove Citrus Rose/ })
      .click();
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    release();
    await expect(status(page)).toHaveText("Removed Citrus Rose. Your cart has 0 bottles.");
    await expect(cartLink(page)).toHaveText("Cart (0)");
  });

  test("reports an add answered while the buyer had the cart open in the cart", async ({
    page,
  }) => {
    await page.goto("/order");
    // The stand-in's last two Velvet Coffee, then one more, held until the
    // cart has been opened by hand.
    await add(page, "Velvet Coffee", 2);
    await expect(cartStatus(page)).toHaveText("Added Velvet Coffee. Your cart has 2 bottles.");
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    const release = await holdActions(page);
    await add(page, "Velvet Coffee", 1);
    await cartLink(page).click();
    await expect(cart(page)).toBeVisible();
    release();
    await expect(cartStatus(page)).toHaveText(
      "We don’t have that many left — your cart has the most we can send. Your cart has 2 bottles.",
    );
    await expect(status(page)).toHaveText("");
    // Seen in the cart, so closing it doesn't make the page say it again.
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    await expect(status(page)).toHaveText("");
  });

  /** Closes the cart by pointer, and says how far the page moved once focus left it. */
  async function closeAndMeasure(page: Page): Promise<number> {
    const before = await page.evaluate(() => scrollY);
    await cart(page).getByRole("link", { name: "Close cart" }).click();
    await expect(cart(page)).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const active = document.activeElement;
          return active !== null && active !== document.body && !active.closest("#cart");
        }),
      )
      .toBe(true);
    return (await page.evaluate(() => scrollY)) - before;
  }

  test("closing the cart leaves the page where the buyer was", async ({ page }) => {
    // Without smooth scrolling, any jump would already have happened when
    // focus leaves the cart.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/order");
    // The last scent, far down the list on a phone. Safari focuses no button
    // it is tapped on: what has focus as the cart opens is the page's <main>.
    // Recreated here, so every engine takes Safari's path.
    const release = await holdActions(page);
    await add(page, "Velvet Lychee Rose");
    await page.evaluate(() => document.getElementById("main")?.focus({ preventScroll: true }));
    release();
    await expect(cart(page)).toBeVisible();
    expect(await closeAndMeasure(page)).toBe(0);
    await expect(cartLink(page)).toBeFocused();
  });

  test("closing the cart leaves the page where it was when the add filled the parcel", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/order");
    await add(page, "Ivory Petals", 8);
    await expect(cart(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    // A ninth bottle fills the parcel, which disables Add to cart: focus has
    // to go to the Cart link instead, and a press must not scroll to it.
    await add(page, "Velvet Lychee Rose");
    await expect(cartStatus(page)).toHaveText(/Your cart has 9 bottles\.$/);
    await expect(page.getByRole("button", { name: "Add to cart" })).toBeDisabled();
    expect(await closeAndMeasure(page)).toBe(0);
  });

  test("keeps a scent and quantity chosen before the page hydrated", async ({ page }) => {
    // Hold the app's scripts: until they arrive the page is server-rendered
    // HTML, and a choice made then is the page's alone.
    const { held, release } = gate();
    await page.route("**/_next/static/**/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/order", { waitUntil: "domcontentloaded" });
    // Another size than the 50 mL chosen to begin with, so its range differs.
    await scentChoice(page, "Winter Ember").click();
    await page.getByLabel("Quantity", { exact: true }).selectOption("3");
    release();
    // Inert once hydrated and closed.
    await expect(page.locator("#cart")).toHaveAttribute("inert", "");
    await expect(page.locator("figcaption")).toHaveText("Winter Ember · 30 mL");
    await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("3");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(cartStatus(page)).toHaveText("Added Winter Ember. Your cart has 3 bottles.");
  });

  test("a failed call to Shopify leaves the bottles and the cart standing", async ({ page }) => {
    await page.goto("/order");
    // The stand-in answers 503 to exactly seven Golden Vanilla, and THROTTLED to six.
    await add(page, "Golden Vanilla", 7);
    await expect(status(page)).toHaveText("We couldn’t update your cart. Please try again.");
    await add(page, "Golden Vanilla", 6);
    await expect(status(page)).toHaveText("We couldn’t update your cart. Please try again.");
    await expect(page.getByRole("radio")).toHaveCount(10);
    await expect(cartLink(page)).toHaveText("Cart (0)");
  });

  test("never puts the cart's id or key in the page", async ({ page }) => {
    await page.goto("/order");
    await add(page, "Saffron Amber");
    await expect(cart(page)).toBeVisible();
    await page.reload();
    const html = await page.content();
    expect(html).not.toContain("gid://shopify/Cart");
    expect(html).not.toMatch(/key=[0-9a-f]{8}/);
  });
});

test.describe("checkout", () => {
  test("hands the cart to Shopify's checkout, and a paid cart is empty afterwards", async ({
    page,
  }) => {
    await page.goto("/order");
    await add(page, "Velvet Lychee Rose", 2);
    await cart(page).getByRole("link", { name: "Checkout" }).click();
    await expect(page).toHaveURL(new RegExp(`^${SHOPIFY_MOCK}/cart/c/c1-[0-9a-f]+\\?key=`));
    await expect(page.getByTestId("checkout-count")).toHaveText("2 bottles");

    await page.getByRole("button", { name: "Complete order" }).click();
    await page.goto("/order");
    await expect(cartLink(page)).toHaveText("Cart (0)");
  });

  test("without a cart, checkout comes back and says why", async ({ page }) => {
    await page.goto("/order/checkout");
    await expect(page).toHaveURL(/\/order\?checkout=cart-empty$/);
    // Scoped to the page: Next's route announcer is a role="alert" too.
    const notice = page.locator("#order").getByRole("alert");
    await expect(notice).toHaveText(
      "Your cart is empty or has expired. Add a scent to start again.",
    );
    // The note explains the trip back; once the buyer adds a bottle it goes.
    await add(page, "Saffron Amber");
    await expect(cart(page)).toBeVisible();
    await expect(notice).toHaveCount(0);
  });
});

test.describe("the cart drawer", () => {
  test("closes on Escape and returns focus", async ({ page }) => {
    await page.goto("/order");
    await cartLink(page).click();
    await expect(cart(page)).toBeVisible();
    await expect(cart(page).getByRole("heading", { name: /Your cart/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    await expect(cartLink(page)).toBeFocused();
  });

  test("keeps keyboard focus inside while open", async ({ page, browserName }) => {
    await page.goto("/order");
    await add(page, "Saffron Amber");
    await expect(cart(page)).toBeVisible();
    await expect(cart(page).getByRole("heading", { name: /Your cart/ })).toBeFocused();
    if (browserName !== "webkit") {
      // From the heading, Shift+Tab wraps to the last control, and Tab from there to the first.
      await page.keyboard.press("Shift+Tab");
      await expect(cart(page).getByRole("link", { name: "Checkout" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(cart(page).getByRole("link", { name: "Close cart" })).toBeFocused();
    }
    // Safari's Tab skips links, so it never reaches the two ends the trap
    // watches; the page behind is inert, so focus still cannot land there.
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press(key);
        const where = await page.evaluate(() => {
          const active = document.activeElement;
          if (!active || active === document.body) return "nowhere";
          return document.getElementById("cart")?.contains(active) ? "cart" : "behind";
        });
        expect(where, `focus went behind the cart after ${String(i + 1)} ${key} presses`).not.toBe(
          "behind",
        );
      }
    }
    // Closing gives the page back.
    await page.keyboard.press("Escape");
    await expect(page.locator("[inert]")).toHaveCount(1);
    await expect(page.locator("#cart")).toHaveAttribute("inert", "");
  });

  test("keeps keyboard focus in the cart when a line is updated or removed", async ({ page }) => {
    await page.goto("/order");
    await add(page, "Citrus Rose", 2);
    await expect(cart(page)).toBeVisible();
    await cart(page)
      .getByLabel(/Quantity/)
      .selectOption("3");
    // From the keyboard, as the person this protects would: Safari doesn't
    // focus a clicked button, so a click would prove nothing there.
    const update = cart(page).getByRole("button", { name: /^Update Citrus Rose/ });
    await update.focus();
    await page.keyboard.press("Enter");
    await expect(cartStatus(page)).toHaveText("Updated Citrus Rose. Your cart has 3 bottles.");
    await expect(update).toBeFocused();
    await cart(page)
      .getByRole("button", { name: /^Remove Citrus Rose/ })
      .focus();
    await page.keyboard.press("Enter");
    await expect(cartStatus(page)).toHaveText("Removed Citrus Rose. Your cart has 0 bottles.");
    await expect(cart(page).getByRole("heading", { name: /Your cart/ })).toBeFocused();
  });

  test("returns focus to the Cart link when what opened the cart can no longer take it", async ({
    page,
  }) => {
    await page.goto("/order");
    await scentChoice(page, "Ivory Petals").click();
    await page.getByLabel("Quantity", { exact: true }).selectOption("8");
    // From the keyboard, so Add to cart has focus as it opens the cart.
    const addButton = page.getByRole("button", { name: "Add to cart" });
    await addButton.focus();
    await page.keyboard.press("Enter");
    await expect(cartStatus(page)).toHaveText("Added Ivory Petals. Your cart has 8 bottles.");
    // A ninth fills the parcel, which disables Add to cart behind the cart.
    await cart(page)
      .getByLabel(/Quantity/)
      .selectOption("9");
    await cart(page)
      .getByRole("button", { name: /^Update Ivory Petals/ })
      .focus();
    await page.keyboard.press("Enter");
    await expect(cartStatus(page)).toHaveText("Updated Ivory Petals. Your cart has 9 bottles.");
    await expect(addButton).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(cartLink(page)).toBeFocused();
    // Opened from the keyboard, so its focus is brought into view.
    await expect(cartLink(page)).toBeInViewport();
  });

  test("waits off-screen clear of its shadow, as it did before the page hydrated", async ({
    page,
  }) => {
    await page.goto("/order");
    // Inert once hydrated and closed; the panel moves nothing as it gets there.
    await expect(page.locator("#cart")).toHaveAttribute("inert", "");
    const gap = await page.evaluate(
      () =>
        (document.getElementById("cart")?.getBoundingClientRect().left ?? 0) -
        document.documentElement.clientWidth,
    );
    expect(gap).toBe(40);
  });

  test("opens on load when the address ends in #cart, and closing clears it", async ({ page }) => {
    await page.goto("/order#cart");
    await expect(cart(page)).toBeVisible();
    await expect(cart(page)).toContainText("Your cart is empty.");
    await page.keyboard.press("Escape");
    await expect(cart(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/order$/);
  });

  test("passes WCAG 2.2 AA while open", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/order");
    await add(page, "Saffron Amber", 2);
    await expect(cart(page)).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations,
      results.violations.map((v) => `${v.id}: ${v.description}`).join("\n"),
    ).toEqual([]);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a scent can be added, changed and checked out", async ({ page }) => {
    await page.goto("/order");
    await scentChoice(page, "Golden Vanilla").click();
    await page.getByLabel("Quantity", { exact: true }).selectOption("3");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(status(page)).toHaveText("Added Golden Vanilla. Your cart has 3 bottles.");
    // The answer is a new page, which keeps the bottle chosen rather than
    // going back to the first in stock.
    await expect(page.getByRole("radio", { name: /Golden Vanilla/ })).toBeChecked();
    await expect(page.locator("figcaption")).toHaveText("Golden Vanilla · 50 mL");

    await page.getByRole("link", { name: "Cart (3)" }).click();
    const panel = page.locator("#cart");
    await expect(panel).toBeVisible();
    await panel.getByLabel(/Quantity/).selectOption("2");
    await panel.getByRole("button", { name: "Update Golden Vanilla" }).click();
    await expect(cartStatus(page)).toHaveText("Updated Golden Vanilla. Your cart has 2 bottles.");

    // The update was sent from the open cart (#cart), which it reopens on.
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("$96.00");
    await panel.getByRole("link", { name: "Checkout" }).click();
    await expect(page).toHaveURL(new RegExp(`^${SHOPIFY_MOCK}/cart/c/`));
    await expect(page.getByTestId("checkout-count")).toHaveText("2 bottles");
  });

  test("a smaller bottle can still be added once the first scent's size no longer fits", async ({
    page,
  }) => {
    await page.goto("/order");
    // Saffron Amber, 50 mL, is chosen to begin with.
    await page.getByLabel("Quantity", { exact: true }).selectOption("8");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(status(page)).toHaveText("Added Saffron Amber. Your cart has 8 bottles.");
    await scentChoice(page, "Winter Ember").click();
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(status(page)).toHaveText("Added Winter Ember. Your cart has 9 bottles.");

    // 430 mL: no room for another 50 mL, but a 30 mL still fits. Without
    // JavaScript, choosing it can't re-render the form, so the form must
    // already be open for it.
    await scentChoice(page, "Winter Ember").click();
    await expect(page.getByRole("button", { name: "Add to cart" })).toBeEnabled();
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(status(page)).toHaveText("Added Winter Ember. Your cart has 10 bottles.");
  });

  test("the closed cart waits off-screen where it will after hydrating", async ({ page }) => {
    await page.goto("/order");
    const gap = await page.evaluate(
      () =>
        (document.getElementById("cart")?.getBoundingClientRect().left ?? 0) -
        document.documentElement.clientWidth,
    );
    expect(gap).toBe(40);
  });
});

test.describe("before the shop is connected", () => {
  test("/order says Opening soon, offers Instagram, and asks not to be indexed", async ({
    page,
  }) => {
    await page.goto(`${CLOSED_SHOP}/order`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Order a bottle.");
    await expect(page.getByRole("heading", { name: "Opening soon." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Message us on Instagram" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/heirloomscents",
    );
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    // The nav still carries Order: the page is there, saying when it opens.
    await expect(
      page.getByRole("navigation", { name: "Primary" }).getByText("Order"),
    ).toBeVisible();
  });

  test("checkout goes straight back to /order", async ({ page }) => {
    await page.goto(`${CLOSED_SHOP}/order/checkout`);
    await expect(page).toHaveURL(`${CLOSED_SHOP}/order`);
  });
});
