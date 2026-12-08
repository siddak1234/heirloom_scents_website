// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CartPayload, ShopifyCart } from "@/features/order/lib/storefront";
import type { Catalog } from "@/features/order/schema";
import { ORDER_COPY } from "@/content/order";

/*
 * The cart's two Server Actions, with Shopify and the cookie replaced by
 * fakes. Each is a public endpoint, so these pin what it refuses before
 * Shopify is ever asked, and that a live cart is never thrown away.
 */

const shop = vi.hoisted(() => ({
  getCatalog: vi.fn(),
  getCart: vi.fn(),
  createCart: vi.fn(),
  addCartLines: vi.fn(),
  updateCartLines: vi.fn(),
  removeCartLines: vi.fn(),
}));
const session = vi.hoisted(() => ({
  readCartId: vi.fn(),
  writeCartId: vi.fn(),
  clearCartId: vi.fn(),
  buyerIp: vi.fn(),
}));
const configured = vi.hoisted(() => ({ value: true }));
const refresh = vi.hoisted(() => vi.fn());
const updateTag = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ refresh, updateTag, unstable_cache: (fn: unknown) => fn }));
vi.mock("@/features/order/lib/config", () => ({ isShopConfigured: () => configured.value }));
vi.mock("@/features/order/lib/session", () => session);
vi.mock("@/features/order/lib/shopify-api", async (original) => {
  const actual = await original<typeof import("@/features/order/lib/shopify-api")>();
  return { ...actual, ...shop };
});

const { addToCart, changeCartLine } = await import("@/features/order/actions");
const { CATALOG_TAG } = await import("@/features/order/lib/shopify-api");
const { INITIAL_CART_ACTION } = await import("@/features/order/schema");

const CART_ID = "gid://shopify/Cart/c1-abc123?key=deadbeef";
const NEW_CART_ID = "gid://shopify/Cart/c1-new456?key=cafe";
const SAFFRON = "gid://shopify/ProductVariant/1";
const CITRUS = "gid://shopify/ProductVariant/5";
const BERRY = "gid://shopify/ProductVariant/7";
const usd = (amount: string) => ({ amount, currencyCode: "USD" });
/** Line ids follow a line's place in the cart: the first line is LINE(1). */
const LINE = (n: number) => `gid://shopify/CartLine/${String(n)}?cart=c1-abc123`;

const catalog: Catalog = {
  showSize: false,
  items: [
    {
      variantId: SAFFRON,
      name: "Saffron Amber",
      sizeLabel: "50 mL",
      bottleMl: 50,
      price: "$48.00",
      available: true,
      picture: "bottle-saffron-amber",
      photo: null,
      pictureAlt: "Saffron Amber bottle",
    },
    {
      variantId: CITRUS,
      name: "Citrus Rose",
      sizeLabel: "50 mL",
      bottleMl: 50,
      price: "$44.00",
      available: true,
      picture: "bottle-citrus-rose",
      photo: null,
      pictureAlt: "Citrus Rose bottle",
    },
    {
      variantId: BERRY,
      name: "Berry Cloud",
      sizeLabel: "50 mL",
      bottleMl: 50,
      price: "$44.00",
      available: false,
      picture: "bottle-berry-cloud",
      photo: null,
      pictureAlt: "Berry Cloud bottle",
    },
  ],
};

const NAMES: Readonly<Record<string, string>> = {
  [SAFFRON]: "Saffron Amber",
  [CITRUS]: "Citrus Rose",
  [BERRY]: "Berry Cloud",
};

/** A cart holding [variant, quantity] lines, in order; a line at 0 is one Shopify sold out. */
function cartWith(held: readonly (readonly [string, number])[], id = CART_ID): ShopifyCart {
  const total = held.reduce((sum, [, quantity]) => sum + quantity, 0);
  return {
    id,
    checkoutUrl: "https://checkout.heirloomscents.com/cart/c/x?key=y",
    totalQuantity: total,
    cost: { subtotalAmount: usd(String(48 * total)) },
    lines: {
      nodes: held.map(([variantId, quantity], i) => ({
        id: LINE(i + 1),
        quantity,
        cost: { amountPerQuantity: usd("48.0"), totalAmount: usd(String(48 * quantity)) },
        merchandise: {
          id: variantId,
          selectedOptions: [
            { name: "Scent", value: NAMES[variantId] ?? "" },
            { name: "Size", value: "50 mL" },
          ],
          product: { title: "Eau de Parfum" },
        },
      })),
    },
  };
}

/** A cart of Saffron Amber alone. */
function cart(quantity: number, id = CART_ID): ShopifyCart {
  return cartWith(quantity ? [[SAFFRON, quantity]] : [], id);
}

const soldOut = (target: string) => ({
  code: "MERCHANDISE_OUT_OF_STOCK",
  message: "The product 'Eau de Parfum' is already sold out.",
  target,
});
const notEnough = (target: string) => ({
  code: "MERCHANDISE_NOT_ENOUGH_STOCK",
  message: "Only 2 items were added to your cart due to availability.",
  target,
});

const ok = (c: ShopifyCart): CartPayload => ({ cart: c, userErrors: [], warnings: [] });

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  configured.value = true;
  shop.getCatalog.mockResolvedValue(catalog);
  session.buyerIp.mockResolvedValue("203.0.113.9");
  session.readCartId.mockResolvedValue(null);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("addToCart", () => {
  it("refuses everything while the shop is closed, asking Shopify nothing", async () => {
    configured.value = false;
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(state.status).toBe("unavailable");
    expect(shop.getCatalog).not.toHaveBeenCalled();
  });

  it("refuses a malformed form before asking Shopify", async () => {
    for (const fields of [
      { variantId: SAFFRON, quantity: "0" },
      { variantId: SAFFRON, quantity: "2.5" },
      { variantId: "gid://shopify/Cart/1", quantity: "1" },
      { quantity: "1" },
    ]) {
      const state = await addToCart(INITIAL_CART_ACTION, form(fields));
      expect(state).toMatchObject({ status: "error", message: ORDER_COPY.messages.invalid });
    }
    expect(shop.getCatalog).not.toHaveBeenCalled();
  });

  it("refuses a variant that isn't in the live catalog, or is sold out", async () => {
    let state = await addToCart(
      INITIAL_CART_ACTION,
      form({ variantId: "gid://shopify/ProductVariant/999", quantity: "1" }),
    );
    expect(state.message).toBe(ORDER_COPY.messages.gone);
    state = await addToCart(INITIAL_CART_ACTION, form({ variantId: BERRY, quantity: "1" }));
    expect(state.message).toBe(ORDER_COPY.messages.soldOut);
    expect(shop.createCart).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("refuses to pass 16 fl oz, and says how many more fit", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(8));
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "2" }));
    expect(state.status).toBe("error");
    expect(state.message).toContain("You can add 1 bottle more of this size.");
    expect(shop.addCartLines).not.toHaveBeenCalled();
  });

  it("creates the cart on the first add, and keeps its id in the cookie", async () => {
    shop.createCart.mockResolvedValue(ok(cart(2, NEW_CART_ID)));
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "2" }));
    expect(shop.createCart).toHaveBeenCalledWith(
      [{ merchandiseId: SAFFRON, quantity: 2 }],
      "203.0.113.9",
    );
    expect(session.writeCartId).toHaveBeenCalledWith(NEW_CART_ID);
    expect(state).toMatchObject({
      status: "added",
      message: "Added Saffron Amber. Your cart has 2 bottles.",
    });
  });

  it("adds to the existing cart after that", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(1));
    shop.addCartLines.mockResolvedValue(ok(cart(2)));
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(shop.addCartLines).toHaveBeenCalledWith(
      CART_ID,
      [{ merchandiseId: SAFFRON, quantity: 1 }],
      "203.0.113.9",
    );
    expect(shop.createCart).not.toHaveBeenCalled();
    expect(state.status).toBe("added");
  });

  it("starts a new cart when the old one has expired", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(null);
    shop.createCart.mockResolvedValue(ok(cart(1, NEW_CART_ID)));
    await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(shop.addCartLines).not.toHaveBeenCalled();
    expect(session.writeCartId).toHaveBeenCalledWith(NEW_CART_ID);
  });

  it("replaces the cart when Shopify says it no longer exists", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValueOnce(cart(1)).mockResolvedValueOnce(null);
    shop.addCartLines.mockResolvedValue({
      cart: null,
      userErrors: [
        { code: "INVALID", field: ["cartId"], message: "The specified cart does not exist." },
      ],
      warnings: [],
    });
    shop.createCart.mockResolvedValue(ok(cart(1, NEW_CART_ID)));
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(shop.createCart).toHaveBeenCalled();
    expect(session.writeCartId).toHaveBeenCalledWith(NEW_CART_ID);
    expect(state.status).toBe("added");
  });

  it("never replaces a live cart when Shopify refuses the line", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(1));
    shop.addCartLines.mockResolvedValue({
      cart: null,
      userErrors: [{ code: "MERCHANDISE_NOT_APPLICABLE", field: ["lines"], message: "nope" }],
      warnings: [],
    });
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(shop.createCart).not.toHaveBeenCalled();
    expect(session.writeCartId).not.toHaveBeenCalled();
    expect(state).toMatchObject({ status: "error", message: ORDER_COPY.messages.gone });
    expect(refresh).toHaveBeenCalled();
    // The catalog offered a bottle Shopify no longer sells: it is out of date.
    expect(updateTag).toHaveBeenCalledWith(CATALOG_TAG);
  });

  it("says so when Shopify trimmed the quantity to its stock", async () => {
    shop.createCart.mockResolvedValue({
      ...ok(cart(2, NEW_CART_ID)),
      warnings: [notEnough(LINE(1))],
    });
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "3" }));
    expect(state).toMatchObject({
      status: "added",
      message: `${ORDER_COPY.messages.notEnoughStock} Your cart has 2 bottles.`,
    });
  });

  it("refuses an add Shopify could make no part of, when the cart already has every bottle left", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(2));
    shop.addCartLines.mockResolvedValue({ ...ok(cart(2)), warnings: [notEnough(LINE(1))] });
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(state).toMatchObject({
      status: "error",
      message: `${ORDER_COPY.messages.notEnoughStock} Your cart has 2 bottles.`,
    });
  });

  it("reports an out-of-stock add as an error, and expires the stale catalog", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cartWith([[CITRUS, 1]]));
    shop.addCartLines.mockResolvedValue({
      ...ok(cartWith([[CITRUS, 1]])),
      warnings: [soldOut("gid://shopify/CartLine/0")],
    });
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(state).toMatchObject({ status: "error", message: ORDER_COPY.messages.soldOut });
    expect(updateTag).toHaveBeenCalledWith(CATALOG_TAG);
  });

  it("still adds when Shopify sells out a different bottle already in the cart, and names it", async () => {
    // Shopify's documented answer: the new line is added, the sold-out one is
    // held at 0, and the warning names the sold-out line — not the add.
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cartWith([[SAFFRON, 1]]));
    shop.addCartLines.mockResolvedValue({
      ...ok(
        cartWith([
          [SAFFRON, 0],
          [CITRUS, 1],
        ]),
      ),
      warnings: [soldOut(LINE(1))],
    });
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: CITRUS, quantity: "1" }));
    expect(state).toMatchObject({
      status: "added",
      message:
        "Added Citrus Rose. Your cart has 1 bottle. Saffron Amber has sold out and is no longer in your cart.",
    });
    expect(updateTag).toHaveBeenCalledWith(CATALOG_TAG);
  });

  it("words a trim of the bottle added, not a sell-out elsewhere listed first", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cartWith([[SAFFRON, 1]]));
    shop.addCartLines.mockResolvedValue({
      ...ok(
        cartWith([
          [SAFFRON, 0],
          [CITRUS, 2],
        ]),
      ),
      warnings: [soldOut(LINE(1)), notEnough(LINE(2))],
    });
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: CITRUS, quantity: "3" }));
    expect(state).toMatchObject({
      status: "added",
      message: `${ORDER_COPY.messages.notEnoughStock} Your cart has 2 bottles. Saffron Amber has sold out and is no longer in your cart.`,
    });
  });

  it("counts an add as done when another tab added the same bottle meanwhile", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(1));
    shop.addCartLines.mockResolvedValue(ok(cart(3)));
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(state).toMatchObject({
      status: "added",
      message: "Added Saffron Amber. Your cart has 3 bottles.",
    });
  });

  it("refreshes the page when the parcel limit refuses an add", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(9));
    await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(refresh).toHaveBeenCalled();
  });

  it("reports a failed call without re-rendering or leaking the cart id", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockRejectedValue(new Error(`Shopify OrderCart → 503 for ${CART_ID}`));
    const state = await addToCart(INITIAL_CART_ACTION, form({ variantId: SAFFRON, quantity: "1" }));
    expect(state).toMatchObject({ status: "error", message: ORDER_COPY.messages.generic });
    expect(refresh).not.toHaveBeenCalled();
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("[order] Cart change failed");
    expect(logged).not.toContain("deadbeef");
  });
});

describe("changeCartLine", () => {
  it("updates the line found by its variant, ignoring any cart id in the form", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(1));
    shop.updateCartLines.mockResolvedValue(ok(cart(3)));
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({
        intent: "update",
        variantId: SAFFRON,
        quantity: "3",
        cartId: "gid://shopify/Cart/c1-other?key=evil",
      }),
    );
    expect(shop.getCart).toHaveBeenCalledWith(CART_ID, "203.0.113.9");
    expect(shop.updateCartLines).toHaveBeenCalledWith(
      CART_ID,
      [{ id: "gid://shopify/CartLine/1?cart=c1-abc123", quantity: 3 }],
      "203.0.113.9",
    );
    expect(state).toMatchObject({
      status: "updated",
      message: "Updated Saffron Amber. Your cart has 3 bottles.",
    });
  });

  it("refuses an update past 16 fl oz", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(2));
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "update", variantId: SAFFRON, quantity: "10" }),
    );
    expect(state.status).toBe("error");
    expect(shop.updateCartLines).not.toHaveBeenCalled();
  });

  it("reports an update Shopify trimmed to its stock as an update, saying why", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(1));
    shop.updateCartLines.mockResolvedValue({ ...ok(cart(2)), warnings: [notEnough(LINE(1))] });
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "update", variantId: SAFFRON, quantity: "3" }),
    );
    expect(state).toMatchObject({
      status: "updated",
      message: `${ORDER_COPY.messages.notEnoughStock} Your cart has 2 bottles.`,
    });
  });

  it("says so when the bottle being changed has sold out", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(
      cartWith([
        [SAFFRON, 2],
        [CITRUS, 1],
      ]),
    );
    shop.updateCartLines.mockResolvedValue({
      ...ok(
        cartWith([
          [SAFFRON, 0],
          [CITRUS, 1],
        ]),
      ),
      warnings: [soldOut(LINE(1))],
    });
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "update", variantId: SAFFRON, quantity: "3" }),
    );
    expect(state).toMatchObject({
      status: "error",
      message: `${ORDER_COPY.messages.soldOut} Your cart has 1 bottle.`,
    });
  });

  it("can raise a line Shopify holds at 0, checking the parcel by the bottle's size", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(
      cartWith([
        [SAFFRON, 0],
        [CITRUS, 1],
      ]),
    );
    shop.updateCartLines.mockResolvedValue(
      ok(
        cartWith([
          [SAFFRON, 1],
          [CITRUS, 1],
        ]),
      ),
    );
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "update", variantId: SAFFRON, quantity: "1" }),
    );
    expect(shop.updateCartLines).toHaveBeenCalledWith(
      CART_ID,
      [{ id: LINE(1), quantity: 1 }],
      "203.0.113.9",
    );
    expect(state).toMatchObject({
      status: "updated",
      message: "Updated Saffron Amber. Your cart has 2 bottles.",
    });
  });

  it("lets a quantity go down even when the cart is already over the limit", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(12));
    shop.updateCartLines.mockResolvedValue(ok(cart(11)));
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "update", variantId: SAFFRON, quantity: "11" }),
    );
    expect(state.status).toBe("updated");
    expect(shop.updateCartLines).toHaveBeenCalled();
  });

  it("removes a line, and treats quantity 0 as a removal", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(2));
    shop.removeCartLines.mockResolvedValue(ok(cart(0)));
    let state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "remove", variantId: SAFFRON }),
    );
    expect(state).toMatchObject({
      status: "removed",
      message: "Removed Saffron Amber. Your cart has 0 bottles.",
    });
    state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "update", variantId: SAFFRON, quantity: "0" }),
    );
    expect(state.status).toBe("removed");
    expect(shop.removeCartLines).toHaveBeenCalledTimes(2);
  });

  it("clears the cookie when the cart has expired", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(null);
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "remove", variantId: SAFFRON }),
    );
    expect(session.clearCartId).toHaveBeenCalled();
    expect(state.message).toBe(ORDER_COPY.messages.expired);
  });

  it("says when the line is already gone", async () => {
    session.readCartId.mockResolvedValue(CART_ID);
    shop.getCart.mockResolvedValue(cart(1));
    const state = await changeCartLine(
      INITIAL_CART_ACTION,
      form({ intent: "remove", variantId: BERRY }),
    );
    expect(state.message).toBe(ORDER_COPY.messages.lineGone);
    expect(shop.removeCartLines).not.toHaveBeenCalled();
  });
});
