import { z } from "zod";
import type { ImageKey } from "@/content/media-manifest";

/*
 * What the order page and its actions exchange. Safe on both sides of the
 * server/client line: no ids that carry a secret, no environment.
 */

/** A photo uploaded to Shopify, on Shopify's CDN, at its original size. */
export interface ShopifyPhoto {
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

/** One bottle on offer: a scent at a size, as Shopify sells it. */
export interface CatalogItem {
  readonly variantId: string;
  readonly name: string;
  readonly sizeLabel: string;
  /** One bottle's volume. */
  readonly bottleMl: number;
  /** Already formatted, e.g. "$48.00". */
  readonly price: string;
  readonly available: boolean;
  /** The site's photograph of the scent, or the generic one when the site has none. */
  readonly picture: ImageKey;
  /** For a scent the site has no photograph of: its own photo in Shopify, shown instead. */
  readonly photo: ShopifyPhoto | null;
  /** Describes whichever of the two is shown. */
  readonly pictureAlt: string;
}

export interface Catalog {
  readonly items: readonly CatalogItem[];
  /** True when more than one bottle size is on offer, so labels must say which. */
  readonly showSize: boolean;
}

export interface CartViewLine {
  readonly variantId: string;
  readonly name: string;
  readonly sizeLabel: string;
  readonly bottleMl: number;
  readonly quantity: number;
  readonly unitPrice: string;
  readonly lineTotal: string;
}

/** The cart as the page sees it: never its id or checkout URL. */
export interface CartView {
  readonly lines: readonly CartViewLine[];
  readonly totalQuantity: number;
  readonly subtotal: string;
  /** Every bottle in the cart together, for the one-parcel limit. */
  readonly totalMl: number;
}

/** Why /order/checkout sent the buyer back, carried in ?checkout=. */
export const checkoutNoticeSchema = z.enum(["checkout-failed", "over-limit", "cart-empty"]);
export type CheckoutNotice = z.infer<typeof checkoutNoticeSchema>;

export type CartActionStatus = "idle" | "added" | "updated" | "removed" | "error" | "unavailable";

export interface CartActionState {
  readonly status: CartActionStatus;
  readonly message: string;
  /** Changes on every result, so a repeated message is still announced and acted on. */
  readonly at: number;
  /**
   * The bottle an add was for. Without JavaScript every answer is a fresh
   * page, and this keeps that bottle chosen on it.
   */
  readonly variantId?: string | undefined;
}

export const INITIAL_CART_ACTION: CartActionState = { status: "idle", message: "", at: 0 };

/** Variant ids are public — they appear in every Shopify storefront's markup. */
const variantIdSchema = z
  .string()
  .max(128)
  .regex(/^gid:\/\/shopify\/ProductVariant\/\d+$/);

/** The add form: which bottle, and how many. Everything else is re-read on the server. */
export const addToCartFormSchema = z.object({
  variantId: variantIdSchema,
  quantity: z.coerce.number().int().min(1).max(50),
});

/** A change to one cart line, named by its variant — never by Shopify's line id. */
export const changeLineFormSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("update"),
    variantId: variantIdSchema,
    quantity: z.coerce.number().int().min(0).max(50),
  }),
  z.object({ intent: z.literal("remove"), variantId: variantIdSchema }),
]);
