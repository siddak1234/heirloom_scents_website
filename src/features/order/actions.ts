"use server";

import { refresh, updateTag } from "next/cache";
import { ORDER_COPY } from "@/content/order";
import { isShopConfigured } from "./lib/config";
import { fitsOneParcel, maxAddable } from "./lib/parcel";
import { buyerIp, clearCartId, readCartId, writeCartId } from "./lib/session";
import {
  addCartLines,
  CATALOG_TAG,
  createCart,
  getCart,
  getCatalog,
  removeCartLines,
  ShopifyNotConfiguredError,
  updateCartLines,
} from "./lib/shopify-api";
import {
  bottleVolumeMl,
  cartVolumeMl,
  lineFor,
  lineName,
  lineVolumeMl,
  payloadMessage,
  quantityOf,
  redact,
  soldOutElsewhere,
  unrecognisedCodes,
  type CartPayload,
  type ShopifyCart,
} from "./lib/storefront";
import {
  addToCartFormSchema,
  changeLineFormSchema,
  type CartActionState,
  type CartActionStatus,
} from "./schema";

/*
 * The cart's two Server Actions. Each is a public POST endpoint, so neither
 * trusts the form: the variant is checked against the catalog (cached for up
 * to five minutes; Shopify re-checks stock on every change), the cart comes
 * from the httpOnly cookie, and a line is found by its variant — Shopify's
 * line ids never reach the page.
 *
 * Every answer from Shopify that carries the cart re-sets the cookie, which
 * also re-renders /order in the same response — a change held back for stock
 * included. A refusal without a cart, or the parcel limit, calls refresh()
 * instead, so the page shows the cart as Shopify has it now. Transport
 * failures do neither: re-rendering would only ask Shopify again.
 */

function result(status: CartActionStatus, message: string): CartActionState {
  return { status, message, at: Date.now() };
}

function bottles(n: number): string {
  return `${String(n)} ${n === 1 ? "bottle" : "bottles"}`;
}

/** Refused for the parcel limit — refreshed, so a stale tab shows the cart Shopify holds. */
function overLimit(room: number): CartActionState {
  refresh();
  return result(
    "error",
    room > 0
      ? `${ORDER_COPY.messages.overLimit} You can add ${bottles(room)} more of this size.`
      : ORDER_COPY.messages.overLimit,
  );
}

function failed(error: unknown): CartActionState {
  if (error instanceof ShopifyNotConfiguredError) {
    return result("unavailable", ORDER_COPY.messages.unavailable);
  }
  console.error(
    `[order] Cart change failed: ${redact(error instanceof Error ? error.message : String(error))}`,
  );
  return result("error", ORDER_COPY.messages.generic);
}

/** "Saffron Amber has sold out …", for bottles Shopify sold out while making another change. */
function soldOutNote(names: readonly string[]): string {
  const list = new Intl.ListFormat("en-US", { type: "conjunction" }).format(names);
  const { one, many } = ORDER_COPY.messages.soldOutInCart;
  return ` ${list} ${names.length === 1 ? one : many}`;
}

/** One bottle's line, as the buyer asked to change it. */
interface Asked {
  readonly variantId: string;
  /** Bottles of it in the cart before the change. */
  readonly before: number;
  /** Bottles of it the buyer asked the cart to hold. */
  readonly wanted: number;
}

/** Turns Shopify's answer into the state the form shows, and keeps the cookie in step. */
async function settle(
  payload: CartPayload,
  asked: Asked,
  status: CartActionStatus,
  done: (cart: ShopifyCart) => string,
): Promise<CartActionState> {
  const unworded = unrecognisedCodes(payload);
  if (unworded.length) console.warn(`[order] Shopify cart codes: ${unworded.join(", ")}`);

  const codes = [...payload.warnings.map((w) => w.code), ...payload.userErrors.map((e) => e.code)];
  // The catalog said available and Shopify says otherwise: it is stale, so
  // expire it and the page re-renders with "Sold out" at once.
  if (codes.includes("MERCHANDISE_OUT_OF_STOCK") || codes.includes("MERCHANDISE_NOT_APPLICABLE")) {
    updateTag(CATALOG_TAG);
  }
  if (!payload.cart) {
    refresh();
    return result("error", payloadMessage(payload) ?? ORDER_COPY.messages.generic);
  }
  await writeCartId(payload.cart.id);
  if (payload.userErrors.length) {
    return result("error", payloadMessage(payload) ?? ORDER_COPY.messages.generic);
  }

  // A warning can be about another line — Shopify sells out a bottle already
  // in the cart while adding a different one — so what happened to this
  // bottle is read from the cart itself.
  const now = quantityOf(payload.cart, asked.variantId);
  const count = ` Your cart has ${bottles(payload.cart.totalQuantity)}.`;
  const elsewhere = soldOutElsewhere(payload, asked.variantId);
  const note = elsewhere.length ? soldOutNote(elsewhere) : "";
  const adding = asked.wanted > asked.before;

  // Another tab may have added the same bottle meanwhile, so an add counts as
  // done once the cart holds at least what was asked for.
  if (adding ? now >= asked.wanted : now === asked.wanted) {
    return result(status, `${done(payload.cart)}${note}`);
  }
  // Not what was asked, and not for want of stock: nothing to explain it by.
  if (asked.wanted === 0 || now > asked.wanted) {
    return result("error", `${ORDER_COPY.messages.generic}${note}`);
  }
  if (now === 0) {
    // Bottles the buyer had are gone with it, so say what is left.
    return result("error", `${ORDER_COPY.messages.soldOut}${asked.before > 0 ? count : ""}${note}`);
  }
  // Shopify sent what it has. Part of the way is still the change the buyer
  // asked for; no way at all is a refusal.
  const moved = adding ? now > asked.before : now < asked.before;
  return result(moved ? status : "error", `${ORDER_COPY.messages.notEnoughStock}${count}${note}`);
}

export async function addToCart(
  _previous: CartActionState,
  formData: FormData,
): Promise<CartActionState> {
  if (!isShopConfigured()) return result("unavailable", ORDER_COPY.messages.unavailable);

  const parsed = addToCartFormSchema.safeParse({
    variantId: formData.get("variantId"),
    quantity: formData.get("quantity"),
  });
  if (!parsed.success) return result("error", ORDER_COPY.messages.invalid);
  const { variantId, quantity } = parsed.data;
  return { ...(await addBottles(variantId, quantity)), variantId };
}

async function addBottles(variantId: string, quantity: number): Promise<CartActionState> {
  try {
    const item = (await getCatalog()).items.find((i) => i.variantId === variantId);
    if (!item) {
      refresh();
      return result("error", ORDER_COPY.messages.gone);
    }
    if (!item.available) {
      refresh();
      return result("error", ORDER_COPY.messages.soldOut);
    }

    const ip = await buyerIp();
    const cartId = await readCartId();
    const cart = cartId ? await getCart(cartId, ip) : null;

    const room = maxAddable(cart ? cartVolumeMl(cart) : 0, item.bottleMl);
    if (quantity > room) return overLimit(room);

    const line = { merchandiseId: variantId, quantity };
    let before = cart ? quantityOf(cart, variantId) : 0;
    let payload: CartPayload;
    if (cart && cartId) {
      payload = await addCartLines(cartId, [line], ip);
      // No cart comes back both when the cart has gone and when Shopify refused
      // the line. Only a cart that is really gone is replaced — never a live one.
      if (!payload.cart && !(await getCart(cartId, ip))) {
        payload = await createCart([line], ip);
        before = 0;
      }
    } else {
      payload = await createCart([line], ip);
    }

    return await settle(
      payload,
      { variantId, before, wanted: before + quantity },
      "added",
      (c) => `Added ${item.name}. Your cart has ${bottles(c.totalQuantity)}.`,
    );
  } catch (error) {
    return failed(error);
  }
}

export async function changeCartLine(
  _previous: CartActionState,
  formData: FormData,
): Promise<CartActionState> {
  if (!isShopConfigured()) return result("unavailable", ORDER_COPY.messages.unavailable);

  const parsed = changeLineFormSchema.safeParse({
    intent: formData.get("intent"),
    variantId: formData.get("variantId"),
    quantity: formData.get("quantity") ?? undefined,
  });
  if (!parsed.success) return result("error", ORDER_COPY.messages.invalid);
  const change = parsed.data;

  try {
    const cartId = await readCartId();
    if (!cartId) {
      refresh();
      return result("error", ORDER_COPY.messages.expired);
    }
    const ip = await buyerIp();
    const cart = await getCart(cartId, ip);
    if (!cart) {
      // Deleting the cookie also re-renders the page, with an empty cart.
      await clearCartId();
      return result("error", ORDER_COPY.messages.expired);
    }

    const line = lineFor(cart, change.variantId);
    if (!line) {
      refresh();
      return result("error", ORDER_COPY.messages.lineGone);
    }
    const name = lineName(line);
    const before = quantityOf(cart, change.variantId);

    if (change.intent === "remove" || change.quantity === 0) {
      const payload = await removeCartLines(cartId, [line.id], ip);
      return await settle(
        payload,
        { variantId: change.variantId, before, wanted: 0 },
        "removed",
        (c) => `Removed ${name}. Your cart has ${bottles(c.totalQuantity)}.`,
      );
    }

    // Fewer bottles can only lower the volume, so a decrease always goes
    // through — even in a cart already over the limit, which is how it is fixed.
    // The bottle's size comes from its label, not the line's total: a line
    // Shopify sold out holds 0, which can't be divided by.
    if (change.quantity > line.quantity) {
      const bottleMl = bottleVolumeMl(line);
      const after = cartVolumeMl(cart) - lineVolumeMl(line) + bottleMl * change.quantity;
      if (!fitsOneParcel(after)) {
        return overLimit(maxAddable(cartVolumeMl(cart), bottleMl));
      }
    }

    const payload = await updateCartLines(cartId, [{ id: line.id, quantity: change.quantity }], ip);
    return await settle(
      payload,
      { variantId: change.variantId, before, wanted: change.quantity },
      "updated",
      (c) => `Updated ${name}. Your cart has ${bottles(c.totalQuantity)}.`,
    );
  } catch (error) {
    return failed(error);
  }
}
