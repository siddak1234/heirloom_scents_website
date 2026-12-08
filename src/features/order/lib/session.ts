import "server-only";
import { cookies, headers } from "next/headers";
import { cartIdSchema, isPublicIp } from "./storefront";

/*
 * The buyer's cart id, kept in an httpOnly cookie so the page's JavaScript
 * never holds it. Scoped to /order (which covers /order/checkout), so no
 * other page sends it and the rest of the site stays statically rendered.
 *
 * Cookies can be written only from a Server Action or a Route Handler, never
 * while a page renders.
 */

const CART_COOKIE = {
  name: "hs_cart",
  path: "/order",
  /** Shopify keeps a cart for 30 days after its last change; so does the cookie. */
  maxAge: 60 * 60 * 24 * 30,
} as const;

/** The cookie's cart id, or null when there is none or it isn't a well-formed id. */
export async function readCartId(): Promise<string | null> {
  const value = (await cookies()).get(CART_COOKIE.name)?.value;
  return value && cartIdSchema.safeParse(value).success ? value : null;
}

/**
 * Secure is set only when the request really arrived over https. On Vercel it
 * always does; the end-to-end suite runs over plain http, where WebKit would
 * drop a Secure cookie.
 */
async function arrivedOverHttps(): Promise<boolean> {
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https";
}

/** Sets (or renews) the cookie. Called after every successful cart change. */
export async function writeCartId(cartId: string): Promise<void> {
  const secure = await arrivedOverHttps();
  (await cookies()).set({
    name: CART_COOKIE.name,
    value: cartId,
    path: CART_COOKIE.path,
    maxAge: CART_COOKIE.maxAge,
    httpOnly: true,
    sameSite: "lax",
    secure,
  });
}

/** Clears the cookie. The path must match the one it was set with, or nothing is deleted. */
export async function clearCartId(): Promise<void> {
  (await cookies()).delete({ name: CART_COOKIE.name, path: CART_COOKIE.path });
}

/**
 * The visitor's address, for Shopify's bot protection on calls made on their
 * behalf. Vercel overwrites x-forwarded-for with the client's real address; a
 * private or loopback address (local runs) is not passed on.
 */
export async function buyerIp(): Promise<string | undefined> {
  const first = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  return first && isPublicIp(first) ? first : undefined;
}
