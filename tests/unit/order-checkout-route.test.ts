// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShopifyCart } from "@/features/order/lib/storefront";

/*
 * The hand-off to Shopify's checkout: where each case sends the buyer, and
 * that a checkout URL is checked before anyone is sent to it.
 */

const getCart = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({
  readCartId: vi.fn(),
  clearCartId: vi.fn(),
  buyerIp: vi.fn(),
}));
const config = vi.hoisted(() => ({
  value: { domain: "heirloom.myshopify.com", token: "t", endpoint: "e", standIn: false } as {
    domain: string;
    token: string;
    endpoint: string;
    standIn: boolean;
  } | null,
}));

vi.mock("@/features/order/lib/config", () => ({ readShopConfig: () => config.value }));
vi.mock("@/features/order/lib/session", () => session);
vi.mock("@/features/order/lib/shopify-api", () => ({ getCart }));

const { GET } = await import("@/app/order/checkout/route");

const CART_ID = "gid://shopify/Cart/c1-abc123?key=deadbeef";

function cart({
  quantity = 2,
  checkoutUrl = "https://checkout.heirloomscents.com/cart/c/c1-abc123?key=deadbeef",
} = {}): ShopifyCart {
  return {
    id: CART_ID,
    checkoutUrl,
    totalQuantity: quantity,
    cost: { subtotalAmount: { amount: "96.0", currencyCode: "USD" } },
    lines: {
      nodes: [
        {
          id: "gid://shopify/CartLine/1",
          quantity,
          cost: {
            amountPerQuantity: { amount: "48.0", currencyCode: "USD" },
            totalAmount: { amount: "96.0", currencyCode: "USD" },
          },
          merchandise: {
            id: "gid://shopify/ProductVariant/1",
            selectedOptions: [{ name: "Size", value: "50 mL" }],
            product: { title: "Saffron Amber" },
          },
        },
      ],
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  config.value = { domain: "heirloom.myshopify.com", token: "t", endpoint: "e", standIn: false };
  session.readCartId.mockResolvedValue(CART_ID);
  session.buyerIp.mockResolvedValue("203.0.113.9");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("GET /order/checkout", () => {
  it("sends the buyer to Shopify's checkout, never cached", async () => {
    getCart.mockResolvedValue(cart());
    const res = await GET();
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(
      "https://checkout.heirloomscents.com/cart/c/c1-abc123?key=deadbeef",
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(getCart).toHaveBeenCalledWith(CART_ID, "203.0.113.9");
  });

  it("goes back to /order while the shop is closed", async () => {
    config.value = null;
    const res = await GET();
    expect(res.headers.get("Location")).toBe("/order");
    expect(getCart).not.toHaveBeenCalled();
  });

  it("says the cart is empty when there is no cart, or it has gone", async () => {
    session.readCartId.mockResolvedValue(null);
    expect((await GET()).headers.get("Location")).toBe("/order?checkout=cart-empty");

    session.readCartId.mockResolvedValue(CART_ID);
    getCart.mockResolvedValue(null);
    expect((await GET()).headers.get("Location")).toBe("/order?checkout=cart-empty");
    expect(session.clearCartId).toHaveBeenCalled();

    getCart.mockResolvedValue({ ...cart(), totalQuantity: 0, lines: { nodes: [] } });
    expect((await GET()).headers.get("Location")).toBe("/order?checkout=cart-empty");
  });

  it("refuses a cart over 16 fl oz", async () => {
    getCart.mockResolvedValue(cart({ quantity: 10 }));
    expect((await GET()).headers.get("Location")).toBe("/order?checkout=over-limit");
  });

  it("refuses a checkout URL on this site's own domain, or not on https", async () => {
    for (const checkoutUrl of [
      "https://heirloomscents.com/cart/c/c1-abc123?key=deadbeef",
      "https://www.heirloomscents.com/cart/c/x",
      "http://heirloom.myshopify.com/cart/c/x",
    ]) {
      getCart.mockResolvedValue(cart({ checkoutUrl }));
      expect((await GET()).headers.get("Location"), checkoutUrl).toBe(
        "/order?checkout=checkout-failed",
      );
    }
  });

  it("comes back with a message, and a log without the cart's key, when Shopify fails", async () => {
    getCart.mockRejectedValue(new Error(`Shopify OrderCart → 503 ${CART_ID}`));
    expect((await GET()).headers.get("Location")).toBe("/order?checkout=checkout-failed");
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("[order] Checkout failed");
    expect(logged).not.toContain("deadbeef");
  });
});
