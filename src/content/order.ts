import { z } from "zod";
import type { ImageKey } from "./media-manifest";

/*
 * /order — the wording and the one shipping rule the page enforces.
 *
 * Prices, stock, which scents are for sale and their bottle sizes are never
 * written here. They come from Shopify, so the owner changes them there.
 */

const orderRulesSchema = z.object({
  /**
   * The most perfume one order may hold, in US fluid ounces.
   *
   * Alcohol-based perfume is a flammable liquid. USPS carries it by ground
   * only, and USPS's own guidance to its counter staff allows 16 oz per
   * package. Publication 52 (PI 3A) permits a quart for some flash points,
   * but a counter following the staff guidance may refuse one, so every order
   * is capped at a single 16 oz parcel.
   */
  maxParcelFlOz: z.number().positive(),
});

export const ORDER_RULES = orderRulesSchema.parse({ maxParcelFlOz: 16 });

/**
 * The picture /order shows when it has no photograph of the scent — none on
 * the site, and no usable photo of its own in Shopify — and while it can't
 * take orders.
 */
export const GENERIC_PICTURE: ImageKey = "brand-bottles";

export const ORDER_COPY = {
  metaTitle: "Order",
  metaDescription:
    "Order Heirloom Scents bottles online. Choose a scent, add it to your cart and check out.",
  eyebrow: "Order online",
  heading: "Order a bottle.",
  intro:
    "Choose a scent and add it to your cart. Shipping, tax and payment are completed at checkout.",
  scentLegend: "Scent",
  quantityLabel: "Quantity",
  soldOut: "Sold out",
  addToCart: "Add to cart",
  adding: "Adding…",
  /** No room left in a 16 oz parcel for even one more of the chosen bottle. */
  atLimit: "Your cart has reached the 16 fl oz limit for one order.",
  /** The chosen size no longer fits, but a smaller bottle on sale still would. */
  sizeFull: "This size no longer fits in a 16 fl oz order — a smaller bottle still does.",
  shippingNote:
    "Ships by ground within the US — alcohol-based perfume can’t travel by air. Up to 16 fl oz per order; delivery options for your address appear at checkout.",
  cartButton: "Cart",
  cartHeading: "Your cart",
  closeCart: "Close cart",
  cartEmpty: "Your cart is empty.",
  cartLoadError: "We couldn’t load your cart. Please try again in a moment.",
  update: "Update",
  remove: "Remove",
  subtotal: "Subtotal",
  subtotalNote: "Shipping and tax are added at checkout.",
  checkout: "Checkout",
  /** Alt text for GENERIC_PICTURE. */
  genericPictureAlt: "Heirloom Scents bottles",
  opening: {
    heading: "Opening soon.",
    body: "Online ordering opens soon. Questions in the meantime? Message us on Instagram.",
  },
  loadError: {
    heading: "We couldn’t load the bottles.",
    body: "Something went wrong reaching our shop. Please try again in a moment.",
    retry: "Try again",
  },
  empty: {
    heading: "Nothing to order right now.",
    body: "No bottles are available at the moment. Check back soon, or message us on Instagram.",
  },
  instagram: "Message us on Instagram",
  /** The order page's own error boundary. */
  errorPage: {
    heading: "Something went wrong on our side.",
    body: "The order page didn’t load correctly. Trying again usually fixes it.",
    retry: "Try again",
    /** A tab left open across a deploy holds actions the new version no longer has. */
    staleHeading: "This page has been updated.",
    staleBody: "Reload to pick up the latest version. Your cart is kept.",
    reload: "Reload page",
  },
  notices: {
    "checkout-failed": "We couldn’t open checkout. Please try again.",
    "over-limit":
      "Your cart is over the 16 fl oz limit for one order. Remove a bottle, then check out.",
    "cart-empty": "Your cart is empty or has expired. Add a scent to start again.",
  },
  messages: {
    unavailable: "Ordering isn’t open yet.",
    generic: "We couldn’t update your cart. Please try again.",
    gone: "That scent isn’t available any more.",
    soldOut: "That scent just sold out.",
    /** After the names of bottles already in the cart that Shopify sold out during a change. */
    soldOutInCart: {
      one: "has sold out and is no longer in your cart.",
      many: "have sold out and are no longer in your cart.",
    },
    notEnoughStock: "We don’t have that many left — your cart has the most we can send.",
    lineGone: "That bottle is no longer in your cart.",
    expired: "Your cart had expired, so it’s been emptied.",
    overLimit: "That would take your order past the 16 fl oz limit for one parcel.",
    invalid: "Please choose a scent and a quantity.",
  },
} as const;
