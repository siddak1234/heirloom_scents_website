// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * What each Storefront API call sends, and how every way it can fail becomes
 * an error that names the operation — never the token, never a cart's key.
 */

const cacheCalls = vi.hoisted(
  () =>
    [] as {
      fn: (...args: unknown[]) => unknown;
      keyParts: string[];
      options: { tags?: string[] } | undefined;
    }[],
);

vi.mock("next/cache", () => ({
  unstable_cache: (
    fn: (...args: unknown[]) => unknown,
    keyParts: string[],
    options?: { tags?: string[] },
  ) => {
    cacheCalls.push({ fn, keyParts, options });
    return fn;
  },
  refresh: vi.fn(),
}));

const { CATALOG_TAG, createCart, getCart, getCatalog, ShopifyError, ShopifyNotConfiguredError } =
  await import("@/features/order/lib/shopify-api");

const TOKEN = "shpss_secret_token_value";
const ENDPOINT = "https://heirloom.myshopify.com/api/2026-10/graphql.json";
const CART_ID = "gid://shopify/Cart/c1-abc123?key=deadbeef";

type FetchArgs = [RequestInfo | URL, RequestInit | undefined];

function respond(body: unknown, init: ResponseInit = {}) {
  const fetchSpy = vi.fn<(...args: FetchArgs) => Promise<Response>>(() =>
    Promise.resolve(
      typeof body === "string"
        ? new Response(body, init)
        : Response.json(body, {
            ...init,
            headers: { "X-Shopify-API-Version": "2026-10", ...init.headers },
          }),
    ),
  );
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

const productsBody = {
  data: {
    products: {
      pageInfo: { hasNextPage: false },
      nodes: [
        {
          title: "Eau de Parfum",
          featuredImage: null,
          variants: {
            pageInfo: { hasNextPage: false },
            nodes: [
              {
                id: "gid://shopify/ProductVariant/1",
                availableForSale: true,
                price: { amount: "48.0", currencyCode: "USD" },
                selectedOptions: [
                  { name: "Scent", value: "Saffron Amber" },
                  { name: "Size", value: "50 mL" },
                ],
                image: null,
              },
            ],
          },
        },
      ],
    },
  },
};

beforeEach(() => {
  vi.stubEnv("SHOPIFY_STORE_DOMAIN", "heirloom.myshopify.com");
  vi.stubEnv("SHOPIFY_STOREFRONT_PRIVATE_TOKEN", TOKEN);
  vi.stubEnv("SHOPIFY_STOREFRONT_API_BASE", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  cacheCalls.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Storefront API requests", () => {
  it("post to the pinned version with the private token, uncached", async () => {
    const fetchSpy = respond(productsBody);
    await getCatalog();
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(String(url)).toBe(ENDPOINT);
    expect(init?.method).toBe("POST");
    expect(init?.cache).toBe("no-store");
    const headers = new Headers(init?.headers);
    expect(headers.get("Shopify-Storefront-Private-Token")).toBe(TOKEN);
    expect(headers.get("Content-Type")).toBe("application/json");
    // The catalog is shared by every visitor, so it is not sent as anyone's.
    expect(headers.has("Shopify-Storefront-Buyer-IP")).toBe(false);
    expect(JSON.parse(String(init?.body)).query).toContain("query OrderProducts");
  });

  it("send the buyer's address on a call made for them", async () => {
    const fetchSpy = respond({ data: { cart: null } });
    await getCart(CART_ID, "203.0.113.9");
    const headers = new Headers(fetchSpy.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Shopify-Storefront-Buyer-IP")).toBe("203.0.113.9");
    expect(JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)).variables).toEqual({
      id: CART_ID,
    });
  });

  it("make no call at all when the shop isn't configured", async () => {
    vi.stubEnv("SHOPIFY_STOREFRONT_PRIVATE_TOKEN", "");
    const fetchSpy = respond(productsBody);
    await expect(getCatalog()).rejects.toBeInstanceOf(ShopifyNotConfiguredError);
    await expect(getCart(CART_ID)).rejects.toBeInstanceOf(ShopifyNotConfiguredError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("treat Shopify's HTTP-200 errors as failures, naming the code", async () => {
    respond({ errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }] });
    await expect(getCart(CART_ID)).rejects.toThrow("Shopify OrderCart → errors: THROTTLED");
  });

  it("name the status of a refused call, without the token or the cart's key", async () => {
    respond(`no such cart gid://shopify/Cart/c1-abc123?key=deadbeef for ${"x".repeat(10)}`, {
      status: 403,
    });
    const error = await getCart(CART_ID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ShopifyError);
    const message = (error as Error).message;
    expect(message).toMatch(/^Shopify OrderCart → 403 /);
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain("deadbeef");
  });

  it("report an unexpected shape rather than render it", async () => {
    respond({ data: { cart: { id: 1 } } });
    await expect(getCart(CART_ID)).rejects.toThrow(/unexpected response shape at cart\./);
  });

  it("report a timeout as one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(Object.assign(new Error("aborted"), { name: "TimeoutError" }))),
    );
    await expect(
      createCart([{ merchandiseId: "gid://shopify/ProductVariant/1", quantity: 1 }]),
    ).rejects.toThrow("Shopify OrderCartCreate → timed out after 5s");
  });

  it("cut the token out of a refused-header error before it can be logged", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.reject(new TypeError(`Headers.append: "${TOKEN}" is an invalid header value.`)),
      ),
    );
    const error = await getCart(CART_ID).catch((e: unknown) => e);
    expect((error as Error).message).toBe(
      'Shopify OrderCart → unreachable (Headers.append: "[token]" is an invalid header value.)',
    );
  });

  it("warn once when Shopify answers with a different API version", async () => {
    respond({ data: { cart: null } }, { headers: { "X-Shopify-API-Version": "2027-01" } });
    await getCart(CART_ID);
    await getCart(CART_ID);
    const warnings = vi
      .mocked(console.warn)
      .mock.calls.filter((c) => String(c[0]).includes("2027-01"));
    expect(warnings).toHaveLength(1);
  });
});

describe("the cached catalog", () => {
  it("is cached by a function that takes no arguments, keyed without the token", async () => {
    respond(productsBody);
    const catalog = await getCatalog();
    expect(catalog.items.map((i) => i.name)).toEqual(["Saffron Amber"]);
    const [call] = cacheCalls;
    expect(call?.fn.length).toBe(0);
    expect(call?.keyParts).toEqual(["order-catalog", "2", "2026-10", "heirloom.myshopify.com"]);
    expect(JSON.stringify(call?.keyParts)).not.toContain(TOKEN);
    // The tag the actions expire when Shopify says the catalog is stale.
    expect(call?.options?.tags).toEqual([CATALOG_TAG]);
  });

  it("logs a failure where it happens, so a swallowed refresh still leaves a trace", async () => {
    respond({ errors: [{ message: "Access denied", extensions: { code: "ACCESS_DENIED" } }] });
    await expect(getCatalog()).rejects.toThrow("ACCESS_DENIED");
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("[order] Shopify OrderProducts → errors: ACCESS_DENIED"),
    );
  });

  it("names a scent not on /scents, and says when it has no photo of its own", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const newScent = (id: number, title: string, image: { url: string } | null) => ({
      title,
      featuredImage: image ? { url: image.url } : null,
      variants: {
        pageInfo: { hasNextPage: false },
        nodes: [
          {
            id: `gid://shopify/ProductVariant/${String(id)}`,
            availableForSale: true,
            price: { amount: "36.0", currencyCode: "USD" },
            selectedOptions: [{ name: "Size", value: "30 mL" }],
            image,
          },
        ],
      },
    });
    const ember = {
      url: "https://cdn.shopify.com/s/files/1/0551/4566/0472/files/winter-ember.jpg?v=1765152000",
      altText: null,
      width: 1008,
      height: 889,
    };
    respond({
      data: {
        products: {
          pageInfo: { hasNextPage: false },
          nodes: [newScent(2, "Winter Ember", ember), newScent(3, "Cedar Smoke", null)],
        },
      },
    });
    const catalog = await getCatalog();
    expect(catalog.items.map((i) => i.photo?.url ?? null)).toEqual([ember.url, null]);
    expect(info).toHaveBeenCalledWith(
      "[order] Not on /scents, so listed last, with a photo from Shopify: Winter Ember",
    );
    expect(console.warn).toHaveBeenCalledWith(
      "[order] Shown with the generic picture — not on /scents, and no usable photo of its own in Shopify: Cedar Smoke (no photo in Shopify)",
    );
  });
});
