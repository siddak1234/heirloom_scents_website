import "server-only";
import { isIP } from "node:net";
import { z } from "zod";
import type { ImageKey } from "@/content/media-manifest";
import { ORDER_COPY } from "@/content/order";
import { SCENTS } from "@/content/scents";
import type { CartView, CartViewLine, Catalog, CatalogItem, ShopifyPhoto } from "../schema";
import { MAX_ORDER_ML, parseVolumeMl } from "./parcel";
import { SHOPIFY_CDN_ORIGIN } from "./shopify-image";

/*
 * The rules half of the Shopify integration: the response shapes, and how they
 * become what the page shows. No environment and no network, so every rule
 * here is unit-tested directly. Server-only because it handles cart ids, whose
 * secret key must never reach the browser.
 */

/* ── Response shapes ──────────────────────────────────────────────────────── */

const moneySchema = z.object({ amount: z.string(), currencyCode: z.string() });
type Money = z.infer<typeof moneySchema>;

const selectedOptionSchema = z.object({ name: z.string(), value: z.string() });
type SelectedOption = z.infer<typeof selectedOptionSchema>;

/** Shopify gives no width or height for a photo it doesn't host. */
const imageSchema = z.object({
  url: z.string(),
  altText: z.string().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
});
type ShopifyImage = z.infer<typeof imageSchema>;

export const productsDataSchema = z.object({
  products: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    nodes: z.array(
      z.object({
        title: z.string(),
        featuredImage: z.object({ url: z.string() }).nullable(),
        variants: z.object({
          pageInfo: z.object({ hasNextPage: z.boolean() }),
          nodes: z.array(
            z.object({
              id: z.string(),
              availableForSale: z.boolean(),
              price: moneySchema,
              selectedOptions: z.array(selectedOptionSchema),
              image: imageSchema.nullable(),
            }),
          ),
        }),
      }),
    ),
  }),
});
export type ProductsData = z.infer<typeof productsDataSchema>;

const cartLineSchema = z.object({
  id: z.string(),
  quantity: z.number().int(),
  cost: z.object({ amountPerQuantity: moneySchema, totalAmount: moneySchema }),
  merchandise: z.object({
    id: z.string(),
    selectedOptions: z.array(selectedOptionSchema),
    product: z.object({ title: z.string() }),
  }),
});
type ShopifyCartLine = z.infer<typeof cartLineSchema>;

const cartSchema = z.object({
  id: z.string(),
  checkoutUrl: z.string(),
  totalQuantity: z.number().int(),
  cost: z.object({ subtotalAmount: moneySchema }),
  lines: z.object({ nodes: z.array(cartLineSchema) }),
});
export type ShopifyCart = z.infer<typeof cartSchema>;

export const cartDataSchema = z.object({ cart: cartSchema.nullable() });

const payloadSchema = z.object({
  cart: cartSchema.nullable(),
  userErrors: z.array(
    z.object({
      code: z.string().nullable(),
      field: z.array(z.string()).nullable(),
      message: z.string(),
    }),
  ),
  warnings: z.array(z.object({ code: z.string(), message: z.string(), target: z.string() })),
});
export type CartPayload = z.infer<typeof payloadSchema>;

export const cartCreateDataSchema = z.object({ cartCreate: payloadSchema });
export const cartLinesAddDataSchema = z.object({ cartLinesAdd: payloadSchema });
export const cartLinesUpdateDataSchema = z.object({ cartLinesUpdate: payloadSchema });
export const cartLinesRemoveDataSchema = z.object({ cartLinesRemove: payloadSchema });

/**
 * A Storefront cart id: `gid://shopify/Cart/<token>?key=<secret>`. The key is
 * what lets anyone holding the id read the cart, so it lives in an httpOnly
 * cookie and never reaches the page.
 */
export const cartIdSchema = z
  .string()
  .max(512)
  .regex(/^gid:\/\/shopify\/Cart\/[A-Za-z0-9-]+\?key=[A-Za-z0-9]+$/);

/* ── Matching Shopify's scents to the site's ──────────────────────────────── */

const normalise = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

const SCENT_BY_NAME = new Map(SCENTS.map((s) => [normalise(s.name), s]));

/** A scent with no photograph on the site, and no usable photo of its own in Shopify, is shown with this one. */
export const FALLBACK_PICTURE: ImageKey = "brand-bottles";

function option(options: readonly SelectedOption[], name: string): string | null {
  return options.find((o) => normalise(o.name) === name)?.value ?? null;
}

/**
 * The values of any options besides Scent and Size — "Default Title" aside,
 * which is how Shopify fills in a product with no options. A product given a
 * third option, or its scents under an option not named Scent, has variants
 * that only these tell apart.
 */
function extrasOf(options: readonly SelectedOption[]): string[] {
  return options
    .filter((o) => {
      const name = normalise(o.name);
      if (name === "scent" || name === "size") return false;
      return !(name === "title" && normalise(o.value) === "default title");
    })
    .map((o) => o.value.trim())
    .filter(Boolean);
}

/**
 * The scent a variant is: its "Scent" option when the product has one (one
 * product, a variant per scent), otherwise the product's own title (a product
 * per scent). Matched to /scents by name, ignoring case and spacing.
 *
 * Any other option's value is added to the name, so two variants never share
 * a label on the page or in the cart.
 *
 * `key` says which variants are one scent, for telling whose photo is whose,
 * ignoring case and spacing. Under a Scent option the other options can't be
 * the scent, so they are left out of it. Without one they may be — scents
 * under an option named something else — so they count.
 */
function scentOf(options: readonly SelectedOption[], productTitle: string) {
  const fromOption = option(options, "scent");
  const raw = fromOption ?? productTitle;
  const known = SCENT_BY_NAME.get(normalise(raw));
  const extras = extrasOf(options);
  const named = (base: string) => (extras.length ? `${base} — ${extras.join(" / ")}` : base);
  const key = normalise(fromOption === null ? named(raw) : raw);
  return known
    ? {
        name: named(known.name),
        key,
        known: true,
        picture: known.image,
        pictureAlt: `${known.name} bottle`,
        rank: known.index,
      }
    : {
        name: named(raw.trim()),
        key,
        known: false,
        picture: FALLBACK_PICTURE,
        pictureAlt: ORDER_COPY.genericPictureAlt,
        rank: Number.POSITIVE_INFINITY,
      };
}

/** The bottle size, read from an option named "Size" such as "50 mL". */
function sizeOf(options: readonly SelectedOption[]) {
  const label = option(options, "size")?.trim() ?? null;
  return { label, volumeMl: label ? parseVolumeMl(label) : null };
}

/** A size Shopify measured: a whole number of pixels. */
const isPixels = (n: number | null): n is number => Number.isInteger(n) && Number(n) > 0;

const CDN = new URL(SHOPIFY_CDN_ORIGIN);

/** An address as the URL parser writes it, so two spellings of one compare equal. */
function addressOf(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/**
 * A photo the page can show: over https on Shopify's CDN — the one origin the
 * Content-Security-Policy admits — with no user name in the address, and its
 * size known.
 */
function hostedPhoto(image: ShopifyImage): ShopifyPhoto | null {
  let url: URL;
  try {
    url = new URL(image.url);
  } catch {
    return null;
  }
  const { width, height } = image;
  const onCdn =
    url.protocol === CDN.protocol && url.host === CDN.host && !url.username && !url.password;
  if (!onCdn || !isPixels(width) || !isPixels(height)) return null;
  return { url: url.href, width, height };
}

/** Every scent each photo is shown for, by the photo's address: scent key → name. */
type ScentsByPhoto = ReadonlyMap<string, ReadonlyMap<string, string>>;

interface ProductPhotos {
  /** The product's main photo, which Shopify shows for any variant without one of its own. */
  readonly main: string | null;
  /** Whether the product's variants are more than one scent. */
  readonly severalScents: boolean;
}

type PhotoChoice =
  | { readonly photo: ShopifyPhoto; readonly alt: string }
  | { readonly photo: null; readonly why: string };

/**
 * The photo in Shopify for a scent the site has no photograph of: its
 * variant's, which Shopify fills in with the product's main photo when the
 * variant has none of its own.
 *
 * Only a photo that is plainly this scent's alone is taken, rather than show
 * one scent's bottle, or a group shot, under another's name. So in a product
 * holding several scents the main photo is passed over — a variant showing it
 * may have been given nothing — and so is a photo another scent shows too.
 */
function photoFor(
  image: ShopifyImage | null,
  scent: { readonly key: string; readonly name: string },
  product: ProductPhotos,
  byPhoto: ScentsByPhoto,
): PhotoChoice {
  if (!image) return { photo: null, why: "no photo in Shopify" };
  const photo = hostedPhoto(image);
  if (!photo) {
    return { photo: null, why: `its photo isn't on Shopify's CDN (${SHOPIFY_CDN_ORIGIN})` };
  }
  if (product.severalScents && photo.url === product.main) {
    return {
      photo: null,
      why: "its photo is its product's main one, which Shopify shows for any variant without its own",
    };
  }
  const others = [...(byPhoto.get(photo.url) ?? new Map<string, string>())]
    .filter(([key]) => key !== scent.key)
    .map(([, name]) => name);
  if (others.length) {
    return { photo: null, why: `shares its photo in Shopify with ${others.join(", ")}` };
  }
  return { photo, alt: image.altText?.trim() || `${scent.name} bottle` };
}

function formatMoney(money: Money): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: money.currencyCode }).format(
    Number(money.amount),
  );
}

export interface CatalogReport {
  readonly catalog: Catalog;
  /** Products published to the storefront, before any variant is left off. */
  readonly products: number;
  /** Variants left off the page because their size is missing or unreadable. */
  readonly hidden: readonly string[];
  /** Scents not on /scents, shown with their own photo from Shopify. */
  readonly shopifyPhotos: readonly string[];
  /** Scents not on /scents, with no usable photo of their own in Shopify either — and why. */
  readonly genericPicture: readonly string[];
  /** True when Shopify had more products or variants than one request reads. */
  readonly truncated: boolean;
}

export function toCatalog(data: ProductsData): CatalogReport {
  const hidden: string[] = [];
  const shopifyPhotos = new Set<string>();
  const genericPicture = new Set<string>();
  const ranked: { readonly item: CatalogItem; readonly rank: number; readonly order: number }[] =
    [];
  let truncated = data.products.pageInfo.hasNextPage;

  // Read first: whether a photo is one scent's own depends on every variant.
  const byPhoto = new Map<string, Map<string, string>>();
  const productPhotos = data.products.nodes.map((product): ProductPhotos => {
    const keys = new Set<string>();
    for (const variant of product.variants.nodes) {
      const scent = scentOf(variant.selectedOptions, product.title);
      keys.add(scent.key);
      const photo = variant.image && hostedPhoto(variant.image);
      if (!photo) continue;
      const shown = byPhoto.get(photo.url) ?? new Map<string, string>();
      if (!shown.has(scent.key)) shown.set(scent.key, scent.name);
      byPhoto.set(photo.url, shown);
    }
    return {
      main: product.featuredImage ? addressOf(product.featuredImage.url) : null,
      severalScents: keys.size > 1,
    };
  });

  for (const [index, product] of data.products.nodes.entries()) {
    truncated ||= product.variants.pageInfo.hasNextPage;
    const photos = productPhotos[index] ?? { main: null, severalScents: false };
    for (const variant of product.variants.nodes) {
      const scent = scentOf(variant.selectedOptions, product.title);
      const size = sizeOf(variant.selectedOptions);
      if (size.label === null || size.volumeMl === null) {
        // With the value, so the owner can see which variant, and what to fix.
        const value = size.label === null ? "missing" : `"${size.label}"`;
        hidden.push(`${product.title} — ${scent.name}, Size ${value}`);
        continue;
      }
      // The site's own photograph wins; Shopify's stands in only for a scent it has none of.
      const choice = scent.known ? null : photoFor(variant.image, scent, photos, byPhoto);
      if (choice?.photo) shopifyPhotos.add(scent.name);
      else if (choice) genericPicture.add(`${scent.name} (${choice.why})`);
      ranked.push({
        item: {
          variantId: variant.id,
          name: scent.name,
          sizeLabel: size.label,
          volumeMl: size.volumeMl,
          price: formatMoney(variant.price),
          available: variant.availableForSale,
          picture: scent.picture,
          photo: choice?.photo ?? null,
          pictureAlt: choice?.photo ? choice.alt : scent.pictureAlt,
        },
        rank: scent.rank,
        order: ranked.length,
      });
    }
  }

  // /scents order first, then anything the site doesn't know; smallest bottle first.
  ranked.sort((a, b) => a.rank - b.rank || a.item.volumeMl - b.item.volumeMl || a.order - b.order);
  const items = ranked.map((r) => r.item);
  const sizes = new Set(items.map((i) => i.sizeLabel.toLowerCase()));

  return {
    catalog: { items, showSize: sizes.size > 1 },
    products: data.products.nodes.length,
    hidden,
    shopifyPhotos: [...shopifyPhotos],
    genericPicture: [...genericPicture],
    truncated,
  };
}

/* ── The cart, as the page may see it ─────────────────────────────────────── */

/** One bottle's volume; NaN when its size can't be read, which fails every limit check. */
export function bottleVolumeMl(line: ShopifyCartLine): number {
  return sizeOf(line.merchandise.selectedOptions).volumeMl ?? Number.NaN;
}

/** A cart line's volume. A line Shopify has sold out holds nothing, whatever its size. */
export function lineVolumeMl(line: ShopifyCartLine): number {
  return line.quantity === 0 ? 0 : bottleVolumeMl(line) * line.quantity;
}

export function cartVolumeMl(cart: ShopifyCart): number {
  return cart.lines.nodes.reduce((sum, line) => sum + lineVolumeMl(line), 0);
}

/** The line holding a variant, found server-side from the cookie's cart. */
export function lineFor(cart: ShopifyCart, variantId: string): ShopifyCartLine | undefined {
  return cart.lines.nodes.find((l) => l.merchandise.id === variantId);
}

/** How many bottles of a variant the cart holds. */
export function quantityOf(cart: ShopifyCart, variantId: string): number {
  return cart.lines.nodes.reduce(
    (sum, line) => (line.merchandise.id === variantId ? sum + line.quantity : sum),
    0,
  );
}

/** The name the page gives a cart line. */
export function lineName(line: ShopifyCartLine): string {
  return scentOf(line.merchandise.selectedOptions, line.merchandise.product.title).name;
}

/**
 * Bottles other than `variantId` that Shopify sold out while making a change.
 * It warns MERCHANDISE_OUT_OF_STOCK naming the line, and keeps that line at
 * quantity 0 rather than removing it.
 */
export function soldOutElsewhere(payload: CartPayload, variantId: string): string[] {
  const lines = payload.cart?.lines.nodes ?? [];
  const names = new Set<string>();
  for (const warning of payload.warnings) {
    if (warning.code !== "MERCHANDISE_OUT_OF_STOCK") continue;
    const line = lines.find((l) => l.id === warning.target);
    if (!line || line.quantity !== 0 || line.merchandise.id === variantId) continue;
    const name = lineName(line);
    const size = sizeOf(line.merchandise.selectedOptions).label;
    // With another size of the scent still in the cart, the name alone would
    // say that one went too.
    const otherSizeKept = lines.some(
      (l) => l.quantity > 0 && l.merchandise.id !== line.merchandise.id && lineName(l) === name,
    );
    names.add(size && otherSizeKept ? `${name} (${size})` : name);
  }
  return [...names];
}

/**
 * The cart without its id or checkout URL. Both carry the cart's secret key,
 * so neither may reach the browser — the page only ever gets this view.
 *
 * A line Shopify has sold out stays in its cart at quantity 0. There is
 * nothing left to change or pay for, so the view leaves it out.
 */
export function toCartView(cart: ShopifyCart | null): CartView | null {
  if (!cart) return null;
  const lines: CartViewLine[] = cart.lines.nodes
    .filter((line) => line.quantity > 0)
    .map((line) => {
      const size = sizeOf(line.merchandise.selectedOptions);
      return {
        variantId: line.merchandise.id,
        name: lineName(line),
        sizeLabel: size.label ?? "",
        bottleMl: size.volumeMl ?? 0,
        quantity: line.quantity,
        unitPrice: formatMoney(line.cost.amountPerQuantity),
        lineTotal: formatMoney(line.cost.totalAmount),
      };
    });
  const volumeMl = cartVolumeMl(cart);
  return {
    lines,
    totalQuantity: cart.totalQuantity,
    subtotal: formatMoney(cart.cost.subtotalAmount),
    // An unreadable size makes the cart's volume unknown: treat it as full.
    volumeMl: Number.isFinite(volumeMl) ? volumeMl : MAX_ORDER_ML,
  };
}

/* ── Shopify's answers, in the site's words ───────────────────────────────── */

const WORDED_CODES: Readonly<Record<string, string>> = {
  MERCHANDISE_OUT_OF_STOCK: ORDER_COPY.messages.soldOut,
  MERCHANDISE_NOT_ENOUGH_STOCK: ORDER_COPY.messages.notEnoughStock,
  MERCHANDISE_NOT_APPLICABLE: ORDER_COPY.messages.gone,
  INVALID_MERCHANDISE_LINE: ORDER_COPY.messages.lineGone,
};

function codesOf(payload: CartPayload): string[] {
  return [
    ...payload.warnings.map((w) => w.code),
    ...payload.userErrors.map((e) => e.code ?? "(no code)"),
  ];
}

/**
 * The message for a cart change Shopify accepted with a warning, or refused.
 * Stock problems can arrive as either, so both are read; the first worded
 * code wins, in the order Shopify listed them.
 */
export function payloadMessage(payload: CartPayload): string | null {
  for (const code of codesOf(payload)) {
    const worded = WORDED_CODES[code];
    if (worded) return worded;
  }
  return payload.userErrors.length ? ORDER_COPY.messages.generic : null;
}

/** Codes this file has no wording for, so the log can name them. */
export function unrecognisedCodes(payload: CartPayload): string[] {
  return codesOf(payload).filter((c) => !(c in WORDED_CODES));
}

/* ── Checkout and request hygiene ─────────────────────────────────────────── */

/**
 * Whether a checkout URL is safe to send a buyer to.
 *
 * It must be https. It must also not be this site's own domain: that happens
 * only when heirloomscents.com itself is connected to Shopify as the primary
 * domain, and then every checkout link lands on Vercel and 404s.
 */
export function isAcceptableCheckoutUrl(
  url: string,
  opts: { readonly siteHost: string; readonly allowLoopbackHttp: boolean },
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === opts.siteHost || host === `www.${opts.siteHost}`) return false;
  if (parsed.protocol === "https:") return true;
  return opts.allowLoopbackHttp && parsed.protocol === "http:" && host === "127.0.0.1";
}

/**
 * Whether an address is a public one worth passing to Shopify as the buyer's.
 * On Vercel, x-forwarded-for holds the visitor's address; locally it holds a
 * loopback address, which would only confuse Shopify's bot protection.
 */
export function isPublicIp(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a = 0, b = 0] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (version === 6) {
    const v6 = address.toLowerCase();
    if (v6.startsWith("::ffff:")) return isPublicIp(v6.slice(7));
    return !(v6 === "::1" || v6 === "::" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6));
  }
  return false;
}

/** Strips cart ids and their keys from anything about to be logged. */
export function redact(text: string): string {
  return text
    .replace(/gid:\/\/shopify\/Cart\/[A-Za-z0-9-]+/g, "gid://shopify/Cart/[redacted]")
    .replace(/key=[A-Za-z0-9]+/g, "key=[redacted]");
}
