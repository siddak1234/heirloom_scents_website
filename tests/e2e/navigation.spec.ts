import { expect, test } from "@playwright/test";

/** The six nav destinations — five from the artboards, plus Order — with each page's own h1. */
const NAV = [
  { label: "Home", path: "/", heading: "Scents that speak to you" },
  { label: "Events", path: "/events", heading: "A luxury perfume bar for your event." },
  { label: "Experience", path: "/experience", heading: "Your guests become the perfumer." },
  { label: "Scents", path: "/scents", heading: "Our Scents" },
  { label: "Order", path: "/order", heading: "Order a bottle." },
  { label: "About", path: "/about", heading: "A Dallas house of memory." },
] as const;

const nav = (page: import("@playwright/test").Page) =>
  page.getByRole("navigation", { name: "Primary" });

test.describe("the shell, at every width", () => {
  test("the announcement bar reaches booking", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Book Now" }).click();
    await expect(page).toHaveURL(/\/booking$/);
  });

  for (const item of NAV.filter((i) => i.path !== "/")) {
    test(`nav link "${item.label}" reaches ${item.path}`, async ({ page }) => {
      await page.goto("/");
      await nav(page).getByRole("link", { name: item.label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${item.path}$`));
      await expect(page.getByRole("heading", { level: 1 })).toContainText(item.heading);
    });
  }

  test('nav link "Home" reaches /', async ({ page }) => {
    await page.goto("/about");
    await nav(page).getByRole("link", { name: "Home", exact: true }).click();
    await expect(page).toHaveURL(/:\d+\/$/);
  });

  test("Book an Event reaches the booking page", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Book an Event" }).click();
    await expect(page).toHaveURL(/\/booking$/);
  });

  test("the current route is marked and is not a link", async ({ page }) => {
    for (const item of NAV) {
      await page.goto(item.path);
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText(item.label);
      await expect(nav(page).getByRole("link", { name: item.label, exact: true })).toHaveCount(0);
    }
  });

  test("on /booking the CTA is a span, not a link", async ({ page }) => {
    await page.goto("/booking");
    const header = page.getByRole("banner");
    await expect(header.getByRole("link", { name: "Book an Event" })).toHaveCount(0);
    await expect(
      header.locator('[aria-current="page"]', { hasText: "Book an Event" }),
    ).toBeVisible();
  });

  /*
   * Starts from /about rather than /events. The wordmark lives in the shared
   * header, so the page it is clicked from is incidental to what this asserts —
   * and /events decodes five reels, which on a constrained WebKit CI runner was
   * enough to make the synthetic tap miss. /about carries no video.
   */
  test("the wordmark returns home", async ({ page }) => {
    await page.goto("/about");
    await page.getByRole("link", { name: /Heirloom Scents — home/ }).click();
    await expect(page).toHaveURL(/:\d+\/$/);
  });

  test("the nav sticks to the top once the announcement scrolls away", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => {
      window.scrollTo({ top: 600, behavior: "instant" });
    });
    await expect
      .poll(async () => (await page.getByRole("banner").boundingBox())?.y ?? 99, {
        timeout: 5000,
      })
      .toBeLessThanOrEqual(1);
    const box = await page.getByRole("banner").boundingBox();
    expect(box?.y ?? 99, "header should be pinned at the viewport top").toBeLessThanOrEqual(1);
  });

  /*
   * There is no drawer. The artboards wrap the whole bar into centred rows
   * below their single 861px breakpoint, so every destination stays reachable
   * without a trigger — which is what this asserts.
   */
  test("there is no menu trigger at any width", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /menu/i })).toHaveCount(0);
  });

  test("every destination is visible without opening anything", async ({ page }) => {
    await page.goto("/");
    for (const item of NAV.filter((i) => i.path !== "/")) {
      await expect(nav(page).getByRole("link", { name: item.label, exact: true })).toBeVisible();
    }
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Book an Event" }),
    ).toBeVisible();
  });

  /*
   * The scroll offset and the scent deck's panes follow the header's real
   * height (globals.css, --nav-h). An inline script measures it as the page
   * is parsed, and again whenever the header re-wraps; were it left to the
   * header's effect, which runs only after hydration, the panes would be laid
   * out for the no-JavaScript fallback first and grow by up to 102px as the
   * page hydrated. With the app's scripts blocked, only the inline one runs.
   */
  test("clears the real header from the first paint, before the page hydrates", async ({
    page,
    viewport,
  }) => {
    await page.route("**/_next/static/**/*.js", (route) => route.abort());
    await page.goto("/scents");
    const read = () =>
      page.evaluate(() => {
        const root = document.documentElement;
        const header = document.getElementById("site-header")?.getBoundingClientRect().height;
        return {
          published: root.style.getPropertyValue("--header-h"),
          measured: `${String(Math.ceil(header ?? 0))}px`,
          offset: parseFloat(getComputedStyle(root).scrollPaddingTop),
        };
      });
    const first = await read();
    expect(first.published).toBe(first.measured);
    expect(first.offset).toBe(Math.max(79, parseFloat(first.measured)));

    // Re-wrapped — as a scrollbar or a late font can do before hydration —
    // it is measured again.
    const width = viewport?.width === 1024 ? 1440 : 1024;
    await page.setViewportSize({ width, height: viewport?.height ?? 900 });
    await expect
      .poll(async () => {
        const now = await read();
        return now.published === now.measured && now.measured !== first.measured;
      })
      .toBe(true);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  // Nothing measures the header, so the offset falls back to the tallest the
  // header gets at this width: an anchor may land a little low, never under it.
  test("nothing lands under the header", async ({ page }) => {
    await page.goto("/scents");
    const { header, offset } = await page.evaluate(() => ({
      header: document.getElementById("site-header")?.getBoundingClientRect().height ?? 0,
      offset: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
    }));
    expect(offset).toBeGreaterThanOrEqual(header);
  });
});

test.describe("footers", () => {
  const FOOTERS = [
    {
      path: "/",
      links: ["Home", "Scents", "Order", "Experience", "Events", "About", "Book an Event"],
    },
    { path: "/about", links: ["Home", "Booking"] },
    { path: "/events", links: ["Home", "Booking"] },
    { path: "/experience", links: ["Home", "Events", "Booking"] },
    { path: "/scents", links: ["Home", "Experience", "Order", "Booking"] },
    { path: "/order", links: ["Home", "Scents", "Booking"] },
  ] as const;

  for (const footer of FOOTERS) {
    test(`${footer.path} footer carries its own link set, all resolving`, async ({
      page,
      request,
    }) => {
      await page.goto(footer.path);
      const region = page.locator("footer").last();
      for (const label of footer.links) {
        const link = region.getByRole("link", { name: label, exact: true });
        await expect(link).toHaveAttribute("href", /^\//);
        const href = (await link.getAttribute("href")) ?? "";
        const res = await request.get(href);
        expect(res.status(), `${label} → ${href}`).toBeLessThan(400);
      }
    });
  }

  test("the home footer links the Instagram handle to its profile", async ({ page }) => {
    await page.goto("/");
    const link = page
      .locator("footer")
      .last()
      .getByRole("link", { name: "Instagram @heirloomscents" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "https://www.instagram.com/heirloomscents");
  });

  test("the booking footer carries the tagline instead of links, by design", async ({ page }) => {
    await page.goto("/booking");
    const footer = page.locator("footer").last();
    await expect(footer).toContainText("Memory, bottled.");
    await expect(footer.getByRole("link")).toHaveCount(0);
  });
});
