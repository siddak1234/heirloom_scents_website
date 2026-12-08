import type { ImageLoaderProps } from "next/image";

/*
 * Photos uploaded to Shopify, shown for a scent the site has no photograph of.
 *
 * Shopify serves them from its CDN, which resizes on request: `width=` scales
 * a photo to that many pixels wide, keeping its proportions and never
 * enlarging past the original, and the format follows the browser's Accept
 * header (AVIF, WebP or the original). Shopify's own Next.js example sizes its
 * images the same way (Shopify/hydrogen, examples/nextjs/lib/image.ts). So
 * these bypass the site's image optimizer: the browser loads them straight
 * from Shopify, which the Content-Security-Policy's img-src admits
 * (src/proxy.ts) — the only call the browser makes to Shopify before checkout.
 *
 * Safe on both sides of the server/client line: no environment, no secret.
 */

/** Where Shopify hosts its photos: the only origin a photo is taken from, and the one Shopify origin img-src admits. */
export const SHOPIFY_CDN_ORIGIN = "https://cdn.shopify.com";

/** For next/image: the photo at each width the browser may ask for, its version (`?v=`) kept. */
export function shopifyImageLoader({ src, width }: ImageLoaderProps): string {
  const url = new URL(src);
  url.searchParams.set("width", String(width));
  return url.href;
}
