import "server-only";
import { unstable_cache } from "next/cache";
import type { z } from "zod";
import type { Catalog } from "../schema";
import { readShopConfig, type ShopConfig } from "./config";
import {
  cartCreateDataSchema,
  cartDataSchema,
  cartLinesAddDataSchema,
  cartLinesRemoveDataSchema,
  cartLinesUpdateDataSchema,
  productsDataSchema,
  redact,
  toCatalog,
  type CartPayload,
  type ShopifyCart,
} from "./storefront";
import {
  ORDER_CART_CREATE_MUTATION,
  ORDER_CART_LINES_ADD_MUTATION,
  ORDER_CART_LINES_REMOVE_MUTATION,
  ORDER_CART_LINES_UPDATE_MUTATION,
  ORDER_CART_QUERY,
  ORDER_PRODUCTS_QUERY,
  STOREFRONT_API_VERSION,
} from "./storefront-queries";

/*
 * Shopify's Storefront API, called only from this server with the Headless
 * channel's private token. The browser never calls it: before checkout, all it
 * loads from Shopify is a new scent's photo, from Shopify's CDN
 * (shopify-image.ts), so the Content-Security-Policy admits only that.
 *
 * `server-only` makes importing this file from a client component a build
 * error, and scripts/audit-bundle.mjs checks the built output.
 */

export class ShopifyNotConfiguredError extends Error {}

/** A failed call. The message names the operation and Shopify's answer, never the token. */
export class ShopifyError extends Error {}

/** The catalog is shared by every visitor; the cart is per buyer and never cached. */
const CATALOG_REVALIDATE_SECONDS = 300;

/** The cached catalog's tag. An action that learns the catalog is stale expires it. */
export const CATALOG_TAG = "shopify-products";
const CATALOG_TIMEOUT_MS = 10_000;
/** Cart calls sit behind a button press, so they give up sooner. */
const CART_TIMEOUT_MS = 5_000;

/**
 * Bumped whenever the products query or the shape `toCatalog` returns changes.
 * Vercel's data cache outlives deployments, and this keeps a new deployment
 * from reading an old deployment's catalog.
 */
const CATALOG_SHAPE = "2";

let warnedVersion = false;

async function request<T>(
  config: ShopConfig,
  operation: string,
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
  opts: { readonly timeoutMs: number; readonly buyerIp?: string | undefined },
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Shopify-Storefront-Private-Token": config.token,
        ...(opts.buyerIp ? { "Shopify-Storefront-Buyer-IP": opts.buyerIp } : {}),
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (error) {
    // Node's fetch quotes a header value it refuses, so the token is cut out
    // of the reason before anything is logged.
    const said = (error instanceof Error ? error.message : String(error))
      .split(config.token)
      .join("[token]");
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? `timed out after ${String(opts.timeoutMs / 1000)}s`
        : `unreachable (${redact(said)})`;
    throw new ShopifyError(`Shopify ${operation} → ${reason}`);
  }

  // Shopify answers with the oldest version it still serves once ours retires.
  const served = res.headers.get("x-shopify-api-version");
  if (served && served !== STOREFRONT_API_VERSION && !warnedVersion) {
    warnedVersion = true;
    console.warn(
      `[order] Shopify served Storefront API ${served}, not ${STOREFRONT_API_VERSION}. Update STOREFRONT_API_VERSION in storefront-queries.ts and re-test.`,
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ShopifyError(
      `Shopify ${operation} → ${String(res.status)} ${redact(body.slice(0, 300))}`,
    );
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ShopifyError(`Shopify ${operation} → response was not JSON`);
  }

  // Throttling, a missing permission and a frozen store all arrive as HTTP 200
  // with an `errors` array — never cache or render those as data.
  const errors = (json as { errors?: unknown }).errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const codes = errors.map((e: { extensions?: { code?: unknown }; message?: unknown }) =>
      typeof e.extensions?.code === "string"
        ? e.extensions.code
        : typeof e.message === "string"
          ? e.message
          : "unknown",
    );
    throw new ShopifyError(`Shopify ${operation} → errors: ${redact(codes.join(", "))}`);
  }

  const parsed = schema.safeParse((json as { data?: unknown }).data);
  if (!parsed.success) {
    const where = parsed.error.issues
      .slice(0, 3)
      .map((i) => i.path.join("."))
      .join(", ");
    throw new ShopifyError(`Shopify ${operation} → unexpected response shape at ${where}`);
  }
  return parsed.data;
}

function configOrThrow(): ShopConfig {
  const config = readShopConfig();
  if (!config) throw new ShopifyNotConfiguredError("The shop is not configured");
  return config;
}

/* ── The catalog ──────────────────────────────────────────────────────────── */

/*
 * Takes no arguments on purpose. unstable_cache keys on its function's
 * arguments and prints that key when a refresh fails, so the token must never
 * be one — it is read inside.
 */
async function fetchCatalog(): Promise<Catalog> {
  const config = configOrThrow();
  try {
    const data = await request(
      config,
      "OrderProducts",
      ORDER_PRODUCTS_QUERY,
      {},
      productsDataSchema,
      {
        timeoutMs: CATALOG_TIMEOUT_MS,
      },
    );
    const report = toCatalog(data);
    if (report.hidden.length) {
      console.warn(
        `[order] Not offered on /order — no readable Size option (e.g. "50 mL"), so the 16 fl oz parcel limit can't be checked: ${report.hidden.join("; ")}`,
      );
    }
    if (report.withShopifyPhoto.length) {
      // Expected for a new scent; it also catches a /scents scent whose name in Shopify doesn't match.
      console.info(
        `[order] Not on /scents, so listed last, with a photo from Shopify: ${report.withShopifyPhoto.join(", ")}`,
      );
    }
    if (report.withGenericPicture.length) {
      console.warn(
        `[order] Shown with the generic picture — not on /scents, and no usable photo of its own in Shopify: ${report.withGenericPicture.join("; ")}`,
      );
    }
    if (report.truncated) {
      console.warn(
        "[order] Shopify lists more than 50 products or 100 variants; the rest are not shown",
      );
    }
    if (report.products === 0) {
      console.warn("[order] No products are published to this Headless storefront");
    } else if (report.catalog.items.length === 0) {
      console.warn(
        `[order] ${String(report.products)} product(s) published, but none has a readable Size option — nothing to offer`,
      );
    }
    return report.catalog;
  } catch (error) {
    // Logged here, inside the cache: once a catalog is cached, a failed
    // refresh is swallowed and the last good copy keeps serving.
    console.error(`[order] ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  }
}

/**
 * Every bottle on offer, cached for five minutes and shared by all visitors.
 * Only successful results are cached, so an outage is never stored. Checkout
 * always charges Shopify's live price.
 */
export async function getCatalog(): Promise<Catalog> {
  const config = configOrThrow();
  return unstable_cache(
    fetchCatalog,
    ["order-catalog", CATALOG_SHAPE, STOREFRONT_API_VERSION, config.domain],
    { revalidate: CATALOG_REVALIDATE_SECONDS, tags: [CATALOG_TAG] },
  )();
}

/* ── The cart — always live ───────────────────────────────────────────────── */

export interface CartLineInput {
  readonly merchandiseId: string;
  readonly quantity: number;
}

/** The cart, or null when Shopify has none by that id (expired, or already checked out). */
export async function getCart(cartId: string, buyerIp?: string): Promise<ShopifyCart | null> {
  const data = await request(
    configOrThrow(),
    "OrderCart",
    ORDER_CART_QUERY,
    { id: cartId },
    cartDataSchema,
    { timeoutMs: CART_TIMEOUT_MS, buyerIp },
  );
  return data.cart;
}

export async function createCart(
  lines: readonly CartLineInput[],
  buyerIp?: string,
): Promise<CartPayload> {
  const data = await request(
    configOrThrow(),
    "OrderCartCreate",
    ORDER_CART_CREATE_MUTATION,
    { lines },
    cartCreateDataSchema,
    { timeoutMs: CART_TIMEOUT_MS, buyerIp },
  );
  return data.cartCreate;
}

export async function addCartLines(
  cartId: string,
  lines: readonly CartLineInput[],
  buyerIp?: string,
): Promise<CartPayload> {
  const data = await request(
    configOrThrow(),
    "OrderCartLinesAdd",
    ORDER_CART_LINES_ADD_MUTATION,
    { cartId, lines },
    cartLinesAddDataSchema,
    { timeoutMs: CART_TIMEOUT_MS, buyerIp },
  );
  return data.cartLinesAdd;
}

export async function updateCartLines(
  cartId: string,
  lines: readonly { readonly id: string; readonly quantity: number }[],
  buyerIp?: string,
): Promise<CartPayload> {
  const data = await request(
    configOrThrow(),
    "OrderCartLinesUpdate",
    ORDER_CART_LINES_UPDATE_MUTATION,
    { cartId, lines },
    cartLinesUpdateDataSchema,
    { timeoutMs: CART_TIMEOUT_MS, buyerIp },
  );
  return data.cartLinesUpdate;
}

export async function removeCartLines(
  cartId: string,
  lineIds: readonly string[],
  buyerIp?: string,
): Promise<CartPayload> {
  const data = await request(
    configOrThrow(),
    "OrderCartLinesRemove",
    ORDER_CART_LINES_REMOVE_MUTATION,
    { cartId, lineIds },
    cartLinesRemoveDataSchema,
    { timeoutMs: CART_TIMEOUT_MS, buyerIp },
  );
  return data.cartLinesRemove;
}
