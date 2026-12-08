/**
 * A stand-in for the Shopify Storefront API, for the end-to-end suite.
 * Playwright starts it and points the Next server at it with
 * SHOPIFY_STOREFRONT_API_BASE, so the suite exercises the real Server Actions,
 * the real parsing and the real checkout hand-off without a Shopify store.
 *
 * It answers the six operations the site sends, by operation name, and
 * behaves the way the live API was observed to (2026-10, checked against
 * Shopify's public mock.shop store when this was written):
 *
 *   - the private token is required on every call
 *   - cart ids look like gid://shopify/Cart/c1-<hex>?key=<hex>; a wrong key or
 *     an unknown cart reads as `cart: null`, and a mutation on one answers
 *     `cart: null` with an INVALID "The specified cart does not exist." error
 *   - adding more than is in stock keeps the cart, trims the quantity and warns
 *     MERCHANDISE_NOT_ENOUGH_STOCK; the same variant added twice is one line
 *   - a bottle already in the cart that has sold out since is held at
 *     quantity 0 when another is added, with a MERCHANDISE_OUT_OF_STOCK warning
 *     naming its line — the example in Shopify's cart-warnings guide
 *   - checkoutUrl points back here, at a page whose "Complete order" button
 *     deletes the cart, as Shopify does once an order is placed
 *
 * One test-only endpoint, POST /test/sell-out {cartId, variantId}, sells a
 * variant out for that one cart, so a test can sell out a bottle already in
 * its own cart without changing any other test's stock.
 *
 * The catalog, with placeholder prices:
 *   one product with a Scent and a Size option — the site's eight scents, and
 *   "Cedar Smoke", which the site has no photo of, all 50 mL
 *     Velvet Coffee  only 2 in stock
 *     Berry Cloud    sold out
 *   "Winter Ember"   a product per scent, 30 mL, which the site has no photo of
 *   "Gift Card"      no Size option, so the site must leave it off the page
 *
 * Photos, as Shopify's CDN addresses them (order.spec.ts serves them). As on
 * Shopify, a variant with no photo of its own answers with its product's main
 * one: the first product's is Saffron Amber's, so Cedar Smoke shows it too
 * and the site must pass it over; Winter Ember's product holds only it.
 *
 * Two deliberate faults, keyed so parallel tests can't trigger them by accident:
 *   adding exactly 7 Golden Vanilla   → HTTP 503
 *   adding exactly 6 Golden Vanilla   → HTTP 200 with a THROTTLED error
 */
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.SHOPIFY_MOCK_PORT ?? 3102);
const TOKEN = process.env.SHOPIFY_MOCK_TOKEN ?? "e2e-token";
const BASE = `http://127.0.0.1:${String(PORT)}`;
const API_VERSION = "2026-10";
const ENDPOINT = `/api/${API_VERSION}/graphql.json`;

const SCENTS = [
  ["Saffron Amber", 4800, 50],
  ["Golden Vanilla", 4800, 50],
  ["Midnight Vanilla", 5200, 50],
  ["Velvet Coffee", 4800, 2],
  ["Citrus Rose", 4400, 50],
  ["Ivory Petals", 4400, 50],
  ["Berry Cloud", 4400, 0],
  ["Velvet Lychee Rose", 5200, 50],
  ["Cedar Smoke", 4400, 50],
];

/** A photo on Shopify's CDN, as the Storefront API describes one. */
const photo = (file, width, height) => ({
  url: `https://cdn.shopify.com/s/files/1/0000/0001/files/${file}?v=1765152000`,
  altText: null,
  width,
  height,
});
const SAFFRON_PHOTO = photo("saffron-amber.png", 2048, 2048);

const PRODUCTS = [
  {
    title: "Heirloom Scents Eau de Parfum",
    image: SAFFRON_PHOTO,
    variants: SCENTS.map(([scent, cents, stock], i) => ({
      id: `gid://shopify/ProductVariant/${String(1001 + i)}`,
      cents,
      stock,
      selectedOptions: [
        { name: "Scent", value: scent },
        { name: "Size", value: "50 mL" },
      ],
      image: scent === "Saffron Amber" ? SAFFRON_PHOTO : null,
    })),
  },
  {
    title: "Winter Ember",
    image: photo("winter-ember.png", 1008, 889),
    variants: [
      {
        id: "gid://shopify/ProductVariant/2001",
        cents: 3600,
        stock: 50,
        selectedOptions: [{ name: "Size", value: "30 mL" }],
        image: null,
      },
    ],
  },
  {
    title: "Gift Card",
    variants: [
      {
        id: "gid://shopify/ProductVariant/3001",
        cents: 5000,
        stock: 50,
        selectedOptions: [{ name: "Title", value: "Default Title" }],
      },
    ],
  },
];

const VARIANTS = new Map(
  PRODUCTS.flatMap((product) => product.variants.map((v) => [v.id, { ...v, product }])),
);
const FAULT_VARIANT = "gid://shopify/ProductVariant/1002";

/** token → { key, lines: [{ id, variantId, quantity }], soldOut: Set<variantId> } */
const carts = new Map();
let nextLine = 1;

const money = (cents) => ({ amount: (cents / 100).toFixed(1), currencyCode: "USD" });
const hex = () => randomBytes(16).toString("hex");

function cartJson(token, cart) {
  const lines = cart.lines.map((line) => {
    const variant = VARIANTS.get(line.variantId);
    return {
      id: line.id,
      quantity: line.quantity,
      cost: {
        amountPerQuantity: money(variant.cents),
        totalAmount: money(variant.cents * line.quantity),
      },
      merchandise: {
        id: variant.id,
        selectedOptions: variant.selectedOptions,
        product: { title: variant.product.title },
      },
    };
  });
  const subtotal = cart.lines.reduce((s, l) => s + VARIANTS.get(l.variantId).cents * l.quantity, 0);
  return {
    id: `gid://shopify/Cart/${token}?key=${cart.key}`,
    checkoutUrl: `${BASE}/cart/c/${token}?key=${cart.key}`,
    totalQuantity: cart.lines.reduce((s, l) => s + l.quantity, 0),
    cost: { subtotalAmount: money(subtotal) },
    lines: { nodes: lines },
  };
}

/** The cart a full id names, or null — a wrong key is the same as no cart. */
function findCart(id) {
  const match = /^gid:\/\/shopify\/Cart\/([A-Za-z0-9-]+)\?key=([A-Za-z0-9]+)$/.exec(String(id));
  if (!match) return null;
  const cart = carts.get(match[1]);
  return cart && cart.key === match[2] ? { token: match[1], cart } : null;
}

const missingCart = () => ({
  cart: null,
  userErrors: [
    { code: "INVALID", field: ["cartId"], message: "The specified cart does not exist." },
  ],
  warnings: [],
});

/** Stock as one cart sees it: a test can sell a variant out for its own cart alone. */
function stockOf(found, variant) {
  return found.cart.soldOut.has(variant.id) ? 0 : variant.stock;
}

/** Adds lines, merging a repeated variant and trimming to stock the way Shopify does. */
function addLines(found, lines) {
  const warnings = [];
  const userErrors = [];
  // A bottle already in the cart that has sold out since is held at 0, and
  // the warning names its line.
  for (const line of found.cart.lines) {
    const variant = VARIANTS.get(line.variantId);
    if (line.quantity > 0 && stockOf(found, variant) === 0) {
      line.quantity = 0;
      warnings.push({
        code: "MERCHANDISE_OUT_OF_STOCK",
        message: `The product '${variant.product.title}' is already sold out.`,
        target: line.id,
      });
    }
  }
  for (const input of lines) {
    const variant = VARIANTS.get(input.merchandiseId);
    const quantity = input.quantity ?? 1;
    if (!variant) {
      userErrors.push({
        code: "MERCHANDISE_NOT_APPLICABLE",
        field: ["lines"],
        message: "The merchandise is not available.",
      });
      continue;
    }
    const stock = stockOf(found, variant);
    let line = found.cart.lines.find((l) => l.variantId === variant.id);
    const wanted = (line?.quantity ?? 0) + quantity;
    if (stock === 0) {
      const target = line?.id ?? "gid://shopify/CartLine/0";
      if (!warnings.some((w) => w.target === target)) {
        warnings.push({
          code: "MERCHANDISE_OUT_OF_STOCK",
          message: "The merchandise is out of stock.",
          target,
        });
      }
      continue;
    }
    if (!line) {
      line = {
        id: `gid://shopify/CartLine/${String(nextLine++)}?cart=${found.token}`,
        variantId: variant.id,
        quantity: 0,
      };
      found.cart.lines.push(line);
    }
    line.quantity = Math.min(wanted, stock);
    if (wanted > stock) {
      warnings.push({
        code: "MERCHANDISE_NOT_ENOUGH_STOCK",
        message: `Only ${String(stock)} items were added to your cart due to availability.`,
        target: line.id,
      });
    }
  }
  return { cart: cartJson(found.token, found.cart), userErrors, warnings };
}

function lineError() {
  return {
    code: "INVALID_MERCHANDISE_LINE",
    field: ["lines"],
    message: "Merchandise line was not found in cart.",
  };
}

const operations = {
  OrderProducts: () => ({
    products: {
      pageInfo: { hasNextPage: false },
      nodes: PRODUCTS.map((product) => ({
        title: product.title,
        featuredImage: product.image ? { url: product.image.url } : null,
        variants: {
          pageInfo: { hasNextPage: false },
          nodes: product.variants.map((v) => ({
            id: v.id,
            availableForSale: v.stock > 0,
            price: money(v.cents),
            selectedOptions: v.selectedOptions,
            // "This field falls back to the product image if no image is available."
            image: v.image ?? product.image ?? null,
          })),
        },
      })),
    },
  }),

  OrderCart: ({ id }) => {
    const found = findCart(id);
    return { cart: found ? cartJson(found.token, found.cart) : null };
  },

  OrderCartCreate: ({ lines }) => {
    const token = `c1-${hex()}`;
    carts.set(token, { key: hex(), lines: [], soldOut: new Set() });
    return { cartCreate: addLines({ token, cart: carts.get(token) }, lines ?? []) };
  },

  OrderCartLinesAdd: ({ cartId, lines }) => {
    const found = findCart(cartId);
    return { cartLinesAdd: found ? addLines(found, lines) : missingCart() };
  },

  OrderCartLinesUpdate: ({ cartId, lines }) => {
    const found = findCart(cartId);
    if (!found) return { cartLinesUpdate: missingCart() };
    const userErrors = [];
    const warnings = [];
    for (const input of lines) {
      const line = found.cart.lines.find((l) => l.id === input.id);
      if (!line) {
        userErrors.push(lineError());
        continue;
      }
      const variant = VARIANTS.get(line.variantId);
      if (input.quantity === 0) {
        found.cart.lines = found.cart.lines.filter((l) => l !== line);
        continue;
      }
      const stock = stockOf(found, variant);
      line.quantity = Math.min(input.quantity, stock);
      if (input.quantity > stock) {
        warnings.push({
          code: "MERCHANDISE_NOT_ENOUGH_STOCK",
          message: `Only ${String(stock)} items were added to your cart due to availability.`,
          target: line.id,
        });
      }
    }
    return { cartLinesUpdate: { cart: cartJson(found.token, found.cart), userErrors, warnings } };
  },

  OrderCartLinesRemove: ({ cartId, lineIds }) => {
    const found = findCart(cartId);
    if (!found) return { cartLinesRemove: missingCart() };
    const userErrors = [];
    for (const id of lineIds) {
      if (!found.cart.lines.some((l) => l.id === id)) userErrors.push(lineError());
    }
    found.cart.lines = found.cart.lines.filter((l) => !lineIds.includes(l.id));
    return {
      cartLinesRemove: { cart: cartJson(found.token, found.cart), userErrors, warnings: [] },
    };
  },
};

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type, "X-Shopify-API-Version": API_VERSION });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

/** The stand-in checkout page that Shopify's hosted checkout replaces in production. */
function checkoutPage(res, token, key) {
  const cart = carts.get(token);
  if (!cart || cart.key !== key) {
    return send(
      res,
      404,
      "<!doctype html><title>No cart</title><h1>No such cart</h1>",
      "text/html",
    );
  }
  const count = cart.lines.reduce((s, l) => s + l.quantity, 0);
  send(
    res,
    200,
    `<!doctype html><title>Stand-in checkout</title><h1>Stand-in checkout</h1>
<p data-testid="checkout-count">${String(count)} bottles</p>
<form method="post" action="/cart/c/${token}/complete?key=${key}"><button type="submit">Complete order</button></form>`,
    "text/html",
  );
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? "/", BASE);
    if (url.pathname === "/health") return send(res, 200, { ok: true });

    if (url.pathname === "/test/sell-out" && req.method === "POST") {
      let found = null;
      let variantId = "";
      try {
        const body = JSON.parse(await readBody(req));
        found = findCart(body.cartId);
        variantId = String(body.variantId);
      } catch {
        return send(res, 400, { errors: "Bad Request" });
      }
      if (!found || !VARIANTS.has(variantId)) return send(res, 404, { errors: "Not Found" });
      found.cart.soldOut.add(variantId);
      return send(res, 200, { ok: true });
    }

    const checkout = /^\/cart\/c\/([A-Za-z0-9-]+)(\/complete)?$/.exec(url.pathname);
    if (checkout) {
      const [, token, complete] = checkout;
      const key = url.searchParams.get("key") ?? "";
      if (complete && req.method === "POST") {
        const cart = carts.get(token);
        if (cart && cart.key === key) carts.delete(token);
        return send(
          res,
          200,
          "<!doctype html><title>Thank you</title><h1>Thank you</h1>",
          "text/html",
        );
      }
      return checkoutPage(res, token, key);
    }

    if (url.pathname !== ENDPOINT || req.method !== "POST") {
      return send(res, 404, { errors: "Not Found" });
    }
    if (req.headers["shopify-storefront-private-token"] !== TOKEN) {
      return send(res, 401, {
        errors: "[API] Invalid API key or access token (unrecognized login or wrong password)",
      });
    }

    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return send(res, 400, { errors: "Bad Request" });
    }
    const name = /\b(?:query|mutation)\s+(\w+)/.exec(body.query ?? "")?.[1];
    const run = name ? operations[name] : undefined;
    if (!run) {
      return send(res, 200, {
        errors: [{ message: `Unknown operation ${String(name)}`, extensions: { code: "UNKNOWN" } }],
      });
    }

    const variables = body.variables ?? {};
    const faulty = (variables.lines ?? []).find((l) => l.merchandiseId === FAULT_VARIANT);
    if (faulty?.quantity === 7) return send(res, 503, { errors: "Service Unavailable" });
    if (faulty?.quantity === 6) {
      return send(res, 200, {
        errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }],
      });
    }

    return send(res, 200, { data: run(variables) });
  })();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`shopify storefront mock on ${BASE}`);
});
