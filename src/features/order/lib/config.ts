import "server-only";
import { STOREFRONT_API_VERSION } from "./storefront-queries";

/*
 * The two values the shop needs, and the only module that reads them.
 *
 * Both live in Vercel (Settings → Environment Variables), never in the repo:
 *
 *   SHOPIFY_STORE_DOMAIN               <handle>.myshopify.com — type Config
 *   SHOPIFY_STOREFRONT_PRIVATE_TOKEN   the Headless channel's private Storefront
 *                                      API token — type Secret
 *
 * The names must be exact. Named with a NEXT_PUBLIC_ prefix, the site would
 * not see them and would stay on "Opening soon" — and any code that read such
 * a name would copy the token into the browser's JavaScript. Until both are
 * present and well-formed, /order shows "Opening soon" and makes no call to
 * Shopify. docs/SHOPIFY.md has the setup steps.
 *
 * SHOPIFY_STOREFRONT_API_BASE exists for the end-to-end suite only: Playwright
 * points it at tests/mocks/shopify-storefront.mjs. It is honoured only for a
 * loopback address and never on Vercel, so a stray value cannot send the token
 * anywhere else.
 */

export interface ShopConfig {
  readonly domain: string;
  readonly token: string;
  /** The Storefront API's GraphQL endpoint, version included. */
  readonly endpoint: string;
  /** True when talking to the local stand-in rather than Shopify. */
  readonly standIn: boolean;
}

const STORE_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
/** Something that reads as a web address. A token never does: no dot, or an underscore. */
const LOOKS_LIKE_A_HOST = /^[a-z0-9.-]+\.[a-z]{2,}$/;
/** A token is one unbroken run of printable characters; a paste with a line break is not. */
const TOKEN_SHAPE = /^[\x21-\x7e]+$/;
const LOOPBACK_BASE = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

/** Accepts the domain as pasted from Shopify, with or without https:// and a trailing slash. */
function normaliseDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

function standInBase(): string | null {
  const base = process.env.SHOPIFY_STOREFRONT_API_BASE?.trim().replace(/\/+$/, "");
  if (!base) return null;
  return LOOPBACK_BASE.test(base) && !process.env.VERCEL ? base : null;
}

export interface ShopConfigProblem {
  /** "unset" is the normal state before launch; "malformed" is a paste to fix. */
  readonly kind: "unset" | "malformed";
  /** For the log. Names the variable, and never prints anything that could be the token. */
  readonly message: string;
}

/** Why the shop is closed, or null when it is open. */
export function shopConfigProblem(): ShopConfigProblem | null {
  const domain = normaliseDomain(process.env.SHOPIFY_STORE_DOMAIN ?? "");
  const token = process.env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN?.trim() ?? "";
  if (!domain || !token) {
    const missing = [
      ...(domain ? [] : ["SHOPIFY_STORE_DOMAIN"]),
      ...(token ? [] : ["SHOPIFY_STOREFRONT_PRIVATE_TOKEN"]),
    ];
    return { kind: "unset", message: `${missing.join(" and ")} not set` };
  }
  if (!STORE_DOMAIN.test(domain)) {
    // Shown only when it reads as a web address: if the two values were
    // swapped, this field holds the token, which must never reach a log.
    const shown = LOOKS_LIKE_A_HOST.test(domain)
      ? `"${domain}"`
      : "(not a web address — check the two values aren't swapped)";
    return {
      kind: "malformed",
      message: `SHOPIFY_STORE_DOMAIN ${shown} is not a <handle>.myshopify.com address — copy it from Shopify's Settings → Domains`,
    };
  }
  if (!TOKEN_SHAPE.test(token)) {
    return {
      kind: "malformed",
      message:
        "SHOPIFY_STOREFRONT_PRIVATE_TOKEN contains spaces or line breaks — copy it again from Shopify",
    };
  }
  return null;
}

export function readShopConfig(): ShopConfig | null {
  if (shopConfigProblem() !== null) return null;
  const domain = normaliseDomain(process.env.SHOPIFY_STORE_DOMAIN ?? "");
  const token = process.env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN?.trim() ?? "";
  const base = standInBase();
  return {
    domain,
    token,
    endpoint: `${base ?? `https://${domain}`}/api/${STOREFRONT_API_VERSION}/graphql.json`,
    standIn: base !== null,
  };
}

export function isShopConfigured(): boolean {
  return readShopConfig() !== null;
}
