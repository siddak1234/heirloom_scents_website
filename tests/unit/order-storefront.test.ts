// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GENERIC_PICTURE, ORDER_COPY } from "@/content/order";
import {
  fitsOneParcel,
  MAX_ORDER_ML,
  maxAddable,
  parseVolumeMl,
} from "@/features/order/lib/parcel";
import {
  bottleVolumeMl,
  cartIdSchema,
  cartVolumeMl,
  isAcceptableCheckoutUrl,
  isPublicIp,
  lineFor,
  lineVolumeMl,
  payloadMessage,
  quantityOf,
  redact,
  soldOutElsewhere,
  toCartView,
  toCatalog,
  unrecognisedCodes,
  type CartPayload,
  type ProductsData,
  type ShopifyCart,
} from "@/features/order/lib/storefront";
import { SHOPIFY_CDN_ORIGIN, shopifyImageLoader } from "@/features/order/lib/shopify-image";
import { addToCartFormSchema, changeLineFormSchema } from "@/features/order/schema";

/*
 * The rules between Shopify's answers and the page: bottle sizes and the
 * one-parcel limit, matching Shopify's scents to the site's, what the browser
 * may see of a cart, and the hygiene checks on ids, URLs and addresses.
 */

const usd = (amount: string) => ({ amount, currencyCode: "USD" });

interface Image {
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
}

/** A photo as Shopify's CDN addresses one. */
const photo = (file: string, overrides: Partial<Image> = {}): Image => ({
  url: `https://cdn.shopify.com/s/files/1/0551/4566/0472/files/${file}?v=1765152000`,
  altText: null,
  width: 1600,
  height: 1200,
  ...overrides,
});

function variant(
  id: number,
  options: { name: string; value: string }[],
  {
    price = "48.0",
    available = true,
    image = null,
  }: { price?: string; available?: boolean; image?: Image | null } = {},
) {
  return {
    id: `gid://shopify/ProductVariant/${String(id)}`,
    availableForSale: available,
    price: usd(price),
    selectedOptions: options,
    image,
  };
}

/**
 * Products as the Storefront API answers. As on Shopify, a variant with no
 * photo of its own answers with its product's main one.
 */
function products(
  nodes: {
    title: string;
    variants: ReturnType<typeof variant>[];
    more?: boolean;
    main?: Image;
  }[],
  more = false,
): ProductsData {
  return {
    products: {
      pageInfo: { hasNextPage: more },
      nodes: nodes.map((p) => ({
        title: p.title,
        featuredImage: p.main ? { url: p.main.url } : null,
        variants: {
          pageInfo: { hasNextPage: p.more ?? false },
          nodes: p.variants.map((v) => ({ ...v, image: v.image ?? p.main ?? null })),
        },
      })),
    },
  };
}

const scent = (value: string) => ({ name: "Scent", value });
const size = (value: string) => ({ name: "Size", value });

describe("bottle sizes and the one-parcel limit", () => {
  it("reads millilitres and fluid ounces, and nothing else", () => {
    expect(parseVolumeMl("50 mL")).toBe(50);
    expect(parseVolumeMl("50ml")).toBe(50);
    expect(parseVolumeMl("100 ML")).toBe(100);
    expect(parseVolumeMl("1.7 oz")).toBeCloseTo(50.28, 2);
    expect(parseVolumeMl("3.4 fl oz")).toBeCloseTo(100.55, 2);
    expect(parseVolumeMl("3.4 fl. oz")).toBeCloseTo(100.55, 2);
    expect(parseVolumeMl("Large")).toBeNull();
    expect(parseVolumeMl("Default Title")).toBeNull();
    expect(parseVolumeMl("0 mL")).toBeNull();
  });

  it("reads a sample's size however it is written", () => {
    // Not 5 oz or 2 oz: read as such, they would refuse orders that fit.
    expect(parseVolumeMl(".5 oz")).toBeCloseTo(14.79, 2);
    expect(parseVolumeMl("0.5oz")).toBeCloseTo(14.79, 2);
    expect(parseVolumeMl("1/2 oz")).toBeCloseTo(14.79, 2);
    expect(parseVolumeMl("1 1/2 fl oz")).toBeCloseTo(44.36, 2);
    // Not 1/2 oz: read as such, they would let three times as much through.
    expect(parseVolumeMl("1-1/2 oz")).toBeCloseTo(44.36, 2);
    expect(parseVolumeMl("2–1/2 fl oz")).toBeCloseTo(73.93, 2);
  });

  it("refuses anything that may be more than one bottle", () => {
    // Read as one bottle, each of these would under-count the parcel.
    for (const several of [
      "5 x 2 mL",
      "2×50ml",
      "50 mL x 2",
      "3 x 1/2 oz",
      "2-pack 50 mL",
      "50 mL + 50 mL",
      "50 mL & 50 mL",
      "50 mL, 50 mL",
      "1.7 oz, 1.7 oz",
      "10 mL, 10 mL, 10 mL",
      "10 mL each",
      "30/50 mL",
      "50/100 ml",
      "30/50 oz",
      "4/8 oz",
      "2 mL ea.",
      "10 mL per vial",
      "50ml/pcs",
      // Two things in two units, not one bottle in both.
      "50 mL Eau de Parfum and 1.7 oz Body Mist",
      "30 mL EDP with 1 oz Hair Mist",
      // A part in a numeral the digits check can't see.
      "1.7 oz Eau de Parfum, ½ oz Travel Spray",
      "50 mL ×２",
    ]) {
      expect(parseVolumeMl(several), several).toBeNull();
    }
  });

  it("refuses a label with any figure that isn't plainly part of a size", () => {
    // A range, a decimal comma, a fraction slash, a stray number, a period
    // glued between a word and the figure (not a decimal point), "½".
    for (const unclear of [
      "1.7-3.4 oz",
      "1,7 oz",
      "1⁄2 oz",
      "No. 5 50 mL",
      "1/0 oz",
      "3/2 oz",
      "Vol.100ml",
      "Approx.2oz",
      "½ oz / 14 mL",
    ]) {
      expect(parseVolumeMl(unclear), unclear).toBeNull();
    }
    // The same with a space, and ordinary words, still read.
    expect(parseVolumeMl("Vol. 100ml")).toBe(100);
    expect(parseVolumeMl("Peach Tea 50 mL")).toBe(50);
    expect(parseVolumeMl("Eau de Parfum 1.7 oz / 50 mL")).toBeCloseTo(50.28, 2);
    expect(parseVolumeMl("50 mL (approx. 1.7 oz)")).toBeCloseTo(50.28, 2);
  });

  it("takes the larger reading of a size given in both units, and refuses two sizes", () => {
    expect(parseVolumeMl("1.7 oz / 50 mL")).toBeCloseTo(50.28, 2);
    expect(parseVolumeMl("Size 1.7oz (50ml)")).toBeCloseTo(50.28, 2);
    // Ounces rounded down, as labels round them, still name the one bottle.
    expect(parseVolumeMl("50 mL / 1.6 fl oz")).toBe(50);
    expect(parseVolumeMl("5 mL / 0.2 oz")).toBeCloseTo(5.91, 2);
    for (const two of ["50 mL / 100 mL", "50 mL / 3.4 oz", "30 mL / 1.7 oz"]) {
      expect(parseVolumeMl(two), two).toBeNull();
    }
  });

  it("is 16 US fluid ounces", () => {
    expect(MAX_ORDER_ML).toBeCloseTo(473.18, 2);
  });

  it("allows exactly 16 fl oz and refuses a drop more", () => {
    expect(fitsOneParcel(MAX_ORDER_ML)).toBe(true);
    expect(fitsOneParcel(16 * 29.5735)).toBe(true);
    expect(fitsOneParcel(MAX_ORDER_ML + 1)).toBe(false);
    expect(fitsOneParcel(Number.NaN)).toBe(false);
  });

  it("counts how many more bottles fit", () => {
    expect(maxAddable(0, 50)).toBe(9);
    expect(maxAddable(0, 100)).toBe(4);
    expect(maxAddable(400, 50)).toBe(1);
    expect(maxAddable(450, 50)).toBe(0);
    expect(maxAddable(0, 30)).toBe(15);
    // An unknown volume never lets anything in.
    expect(maxAddable(Number.NaN, 50)).toBe(0);
    expect(maxAddable(0, 0)).toBe(0);
  });
});

describe("the catalog", () => {
  it("matches one product's Scent option to /scents, in /scents order, with each bottle's photo", () => {
    const { catalog, hidden, withShopifyPhoto, withGenericPicture } = toCatalog(
      products([
        {
          title: "Heirloom Eau de Parfum",
          variants: [
            variant(2, [scent("golden vanilla"), size("50 mL")]),
            variant(1, [scent("Saffron  Amber"), size("50 mL")]),
          ],
        },
      ]),
    );
    expect(hidden).toEqual([]);
    expect(withShopifyPhoto).toEqual([]);
    expect(withGenericPicture).toEqual([]);
    expect(catalog.items.map((i) => i.name)).toEqual(["Saffron Amber", "Golden Vanilla"]);
    expect(catalog.items[0]).toEqual({
      variantId: "gid://shopify/ProductVariant/1",
      name: "Saffron Amber",
      sizeLabel: "50 mL",
      volumeMl: 50,
      price: "$48.00",
      available: true,
      picture: "bottle-saffron-amber",
      photo: null,
      pictureAlt: "Saffron Amber bottle",
    });
    expect(catalog.showSize).toBe(false);
  });

  it("reads a product per scent from its title", () => {
    const { catalog } = toCatalog(
      products([{ title: "Citrus Rose", variants: [variant(5, [size("50 mL")])] }]),
    );
    expect(catalog.items[0]).toMatchObject({ name: "Citrus Rose", picture: "bottle-citrus-rose" });
  });

  it("names any other option, so no two bottles share a label", () => {
    const { catalog, withGenericPicture } = toCatalog(
      products([
        // The scents under an option not named Scent.
        {
          title: "Eau de Parfum",
          variants: [
            variant(1, [{ name: "Fragrance", value: "Citrus Rose" }, size("50 mL")]),
            variant(2, [{ name: "Fragrance", value: "Ivory Petals" }, size("50 mL")]),
          ],
        },
        // A third option beside Scent and Size.
        {
          title: "Collection",
          variants: [
            variant(3, [
              scent("Golden Vanilla"),
              size("50 mL"),
              { name: "Strength", value: "Extrait" },
            ]),
          ],
        },
      ]),
    );
    expect(catalog.items.map((i) => i.name)).toEqual([
      "Golden Vanilla — Extrait",
      "Eau de Parfum — Citrus Rose",
      "Eau de Parfum — Ivory Petals",
    ]);
    // Still Golden Vanilla's bottle; the others can't be matched, and are logged.
    expect(catalog.items[0]?.picture).toBe("bottle-golden-vanilla");
    expect(withGenericPicture).toEqual([
      "Eau de Parfum — Citrus Rose (no photo in Shopify)",
      "Eau de Parfum — Ivory Petals (no photo in Shopify)",
    ]);
  });

  it("lists a scent the site doesn't know last, with the generic picture when Shopify has no photo of it", () => {
    const { catalog, withShopifyPhoto, withGenericPicture } = toCatalog(
      products([
        { title: "Winter Ember", variants: [variant(9, [size("30 mL")])] },
        { title: "Berry Cloud", variants: [variant(7, [size("50 mL")], { available: false })] },
      ]),
    );
    expect(catalog.items.map((i) => i.name)).toEqual(["Berry Cloud", "Winter Ember"]);
    expect(catalog.items[1]).toMatchObject({
      picture: GENERIC_PICTURE,
      photo: null,
      pictureAlt: ORDER_COPY.genericPictureAlt,
    });
    expect(catalog.items[0]?.available).toBe(false);
    expect(withShopifyPhoto).toEqual([]);
    expect(withGenericPicture).toEqual(["Winter Ember (no photo in Shopify)"]);
    expect(catalog.showSize).toBe(true);
  });

  it("leaves off a bottle whose size it can't read, and says which", () => {
    const { catalog, hidden } = toCatalog(
      products([
        { title: "Gift Card", variants: [variant(3, [{ name: "Title", value: "Default Title" }])] },
        { title: "Ivory Petals", variants: [variant(4, [size("Large")])] },
      ]),
    );
    expect(catalog.items).toEqual([]);
    expect(hidden).toEqual([
      "Gift Card — Gift Card, Size missing",
      'Ivory Petals — Ivory Petals, Size "Large"',
    ]);
    // Published, so the log can say the problem is the size, not publishing.
    expect(toCatalog(products([{ title: "Gift Card", variants: [] }])).products).toBe(1);
  });

  it("orders sizes smallest first within a scent", () => {
    const { catalog } = toCatalog(
      products([
        {
          title: "Eau de Parfum",
          variants: [
            variant(1, [scent("Citrus Rose"), size("100 mL")]),
            variant(2, [scent("Citrus Rose"), size("50 mL")]),
          ],
        },
      ]),
    );
    expect(catalog.items.map((i) => i.sizeLabel)).toEqual(["50 mL", "100 mL"]);
    expect(catalog.showSize).toBe(true);
  });

  it("says when Shopify had more than one request reads", () => {
    expect(toCatalog(products([], true)).truncated).toBe(true);
    expect(
      toCatalog(
        products([{ title: "Citrus Rose", variants: [variant(5, [size("50 mL")])], more: true }]),
      ).truncated,
    ).toBe(true);
  });
});

describe("photos from Shopify", () => {
  const ember = photo("winter-ember.jpg", { width: 1008, height: 889 });

  it("shows a scent the site has no photograph of with its own photo from Shopify", () => {
    // A product per scent: its main photo is the scent's, given to every variant.
    const { catalog, withShopifyPhoto, withGenericPicture } = toCatalog(
      products([{ title: "Winter Ember", main: ember, variants: [variant(9, [size("30 mL")])] }]),
    );
    expect(catalog.items[0]).toMatchObject({
      name: "Winter Ember",
      photo: { url: ember.url, width: 1008, height: 889 },
      pictureAlt: "Winter Ember bottle",
    });
    expect(withShopifyPhoto).toEqual(["Winter Ember"]);
    expect(withGenericPicture).toEqual([]);
  });

  it("describes the photo with its alt text from Shopify, when it has some", () => {
    const altOf = (altText: string | null) =>
      toCatalog(
        products([
          {
            title: "Winter Ember",
            variants: [variant(9, [size("30 mL")], { image: { ...ember, altText } })],
          },
        ]),
      ).catalog.items[0]?.pictureAlt;
    expect(altOf("  Winter Ember beside a lit candle ")).toBe("Winter Ember beside a lit candle");
    expect(altOf("   ")).toBe("Winter Ember bottle");
    expect(altOf(null)).toBe("Winter Ember bottle");
  });

  it("keeps the site's own photograph of a scent it knows, whatever Shopify holds", () => {
    const { catalog, withShopifyPhoto } = toCatalog(
      products([
        {
          title: "Saffron Amber",
          variants: [variant(1, [size("50 mL")], { image: photo("saffron.jpg") })],
        },
      ]),
    );
    expect(catalog.items[0]).toMatchObject({
      picture: "bottle-saffron-amber",
      photo: null,
      pictureAlt: "Saffron Amber bottle",
    });
    expect(withShopifyPhoto).toEqual([]);
  });

  const MAIN_PHOTO =
    "its photo is its product's main one, which Shopify shows for any variant without its own";

  it("passes over the main photo of a product holding several scents, which no scent may own", () => {
    // Every other scent has a photo of its own, so only Cedar Smoke shows the
    // main photo — a group shot Shopify fills in because it was given none.
    const { catalog, withShopifyPhoto, withGenericPicture } = toCatalog(
      products([
        {
          title: "Eau de Parfum",
          main: photo("group.jpg"),
          variants: [
            variant(1, [scent("Saffron Amber"), size("50 mL")], { image: photo("saffron.jpg") }),
            variant(2, [scent("Golden Vanilla"), size("50 mL")], { image: photo("vanilla.jpg") }),
            variant(3, [scent("Cedar Smoke"), size("50 mL")]),
          ],
        },
      ]),
    );
    expect(catalog.items[2]).toMatchObject({
      name: "Cedar Smoke",
      picture: GENERIC_PICTURE,
      photo: null,
      pictureAlt: ORDER_COPY.genericPictureAlt,
    });
    expect(withShopifyPhoto).toEqual([]);
    expect(withGenericPicture).toEqual([`Cedar Smoke (${MAIN_PHOTO})`]);

    // Its own photo, given to it, but also the product's main one: Shopify
    // shows it for every variant without a photo, so it still can't be told apart.
    const ownButMain = photo("cedar-smoke.jpg");
    const report = toCatalog(
      products([
        {
          title: "Eau de Parfum",
          main: ownButMain,
          variants: [
            variant(1, [scent("Saffron Amber"), size("50 mL")]),
            variant(3, [scent("Cedar Smoke"), size("50 mL")], { image: ownButMain }),
          ],
        },
      ]),
    );
    expect(report.catalog.items[1]?.photo).toBeNull();
    expect(report.withGenericPicture).toEqual([`Cedar Smoke (${MAIN_PHOTO})`]);
  });

  it("passes over a photo another scent shows too", () => {
    // Two products, one per scent, made with the same file.
    const same = photo("bottle.jpg");
    const twoProducts = toCatalog(
      products([
        { title: "Cedar Smoke", main: same, variants: [variant(1, [size("50 mL")])] },
        { title: "Winter Ember", main: same, variants: [variant(2, [size("30 mL")])] },
      ]),
    );
    expect(twoProducts.catalog.items.map((i) => i.photo)).toEqual([null, null]);
    expect(twoProducts.withGenericPicture).toEqual([
      "Cedar Smoke (shares its photo in Shopify with Winter Ember)",
      "Winter Ember (shares its photo in Shopify with Cedar Smoke)",
    ]);

    // One product, two scents given the same photo.
    const oneProduct = toCatalog(
      products([
        {
          title: "Eau de Parfum",
          main: photo("group.jpg"),
          variants: [
            variant(1, [scent("Cedar Smoke"), size("50 mL")], { image: same }),
            variant(2, [scent("Winter Ember"), size("50 mL")], { image: same }),
          ],
        },
      ]),
    );
    expect(oneProduct.catalog.items.map((i) => i.photo)).toEqual([null, null]);
    expect(oneProduct.withGenericPicture).toEqual([
      "Cedar Smoke (shares its photo in Shopify with Winter Ember)",
      "Winter Ember (shares its photo in Shopify with Cedar Smoke)",
    ]);
  });

  it("knows one scent under a Scent option whatever its other options, case or spacing", () => {
    const own = photo("winter-ember.jpg");
    const { catalog, withShopifyPhoto, withGenericPicture } = toCatalog(
      products([
        {
          title: "Eau de Parfum",
          main: photo("group.jpg"),
          variants: [
            variant(
              1,
              [scent("Winter Ember"), size("50 mL"), { name: "Strength", value: "Extrait" }],
              {
                image: own,
              },
            ),
            variant(
              2,
              [scent("winter  ember"), size("50 mL"), { name: "Strength", value: "EDP" }],
              {
                image: own,
              },
            ),
            variant(3, [scent("Saffron Amber"), size("50 mL"), { name: "Strength", value: "EDP" }]),
          ],
        },
      ]),
    );
    expect(catalog.items.slice(1).map((i) => [i.name, i.photo?.url])).toEqual([
      ["Winter Ember — Extrait", own.url],
      ["winter  ember — EDP", own.url],
    ]);
    expect(withShopifyPhoto).toEqual(["Winter Ember — Extrait", "winter  ember — EDP"]);
    expect(withGenericPicture).toEqual([]);
  });

  it("counts other options as possibly the scent when there is no Scent option", () => {
    // Scents under an option named something else: the product's photo can't be both's.
    const misnamed = toCatalog(
      products([
        {
          title: "Eau de Parfum",
          main: photo("cedar-smoke.jpg"),
          variants: [
            variant(1, [{ name: "Fragrance", value: "Cedar Smoke" }, size("50 mL")]),
            variant(2, [{ name: "Fragrance", value: "Winter Ember" }, size("50 mL")]),
          ],
        },
      ]),
    );
    expect(misnamed.catalog.items.map((i) => i.photo)).toEqual([null, null]);
    expect(misnamed.withGenericPicture).toEqual([
      `Eau de Parfum — Cedar Smoke (${MAIN_PHOTO})`,
      `Eau de Parfum — Winter Ember (${MAIN_PHOTO})`,
    ]);
    // A product per scent with a third option reads the same way, so its main
    // photo is passed over too: the site can't tell the two apart.
    const strengths = toCatalog(
      products([
        {
          title: "Winter Ember",
          main: ember,
          variants: [
            variant(1, [size("30 mL"), { name: "Strength", value: "Extrait" }]),
            variant(2, [size("30 mL"), { name: "Strength", value: "EDP" }]),
          ],
        },
      ]),
    );
    expect(strengths.catalog.items.map((i) => i.photo)).toEqual([null, null]);
  });

  it("shares a photo between the sizes of one scent, and between variants the page leaves off", () => {
    const { catalog, withShopifyPhoto, hidden } = toCatalog(
      products([
        {
          title: "Winter Ember",
          variants: [
            variant(9, [size("30 mL")], { image: ember }),
            variant(10, [size("50 mL")], { image: ember }),
            variant(11, [size("Gift set")], { image: ember }),
          ],
        },
      ]),
    );
    expect(catalog.items.map((i) => i.photo?.url)).toEqual([ember.url, ember.url]);
    expect(withShopifyPhoto).toEqual(["Winter Ember"]);
    expect(hidden).toEqual(['Winter Ember — Winter Ember, Size "Gift set"']);
  });

  it("takes only a photo on Shopify's CDN, over https, with its size known", () => {
    const tried = (image: Image) =>
      toCatalog(
        products([{ title: "Winter Ember", variants: [variant(9, [size("30 mL")], { image })] }]),
      );
    const refused = [
      { ...ember, url: ember.url.replace("https:", "http:") },
      { ...ember, url: "https://example.com/winter-ember.jpg" },
      { ...ember, url: "https://cdn.shopify.com.example.com/winter-ember.jpg" },
      { ...ember, url: "https://cdn.shopify.com:8443/winter-ember.jpg" },
      { ...ember, url: "blob:https://cdn.shopify.com/0b1a2c3d-4e5f-6789-abcd-ef0123456789" },
      { ...ember, url: ember.url.replace("https://", "https://user:secret@") },
      { ...ember, url: ember.url.replace("https://", "https://user@") },
      { ...ember, url: "not a url" },
      { ...ember, width: null },
      { ...ember, height: 0 },
      { ...ember, width: 1008.5 },
    ];
    for (const image of refused) {
      const report = tried(image);
      expect(report.catalog.items[0]?.photo, JSON.stringify(image)).toBeNull();
      expect(report.withGenericPicture).toEqual([
        `Winter Ember (its photo isn't on Shopify's CDN (${SHOPIFY_CDN_ORIGIN}))`,
      ]);
    }
    // The address as Shopify gave it, version and all; a host in capitals is the same host.
    expect(tried(ember).catalog.items[0]?.photo?.url).toBe(ember.url);
    expect(
      tried({ ...ember, url: ember.url.replace("cdn.shopify.com", "CDN.Shopify.com") }).catalog
        .items[0]?.photo?.url,
    ).toBe(ember.url);
  });

  it("sizes a photo through Shopify's CDN, keeping its version", () => {
    expect(shopifyImageLoader({ src: ember.url, width: 640, quality: 75 })).toBe(
      `${ember.url}&width=640`,
    );
    // Asked again at another width, the width is replaced, not repeated.
    expect(shopifyImageLoader({ src: `${ember.url}&width=640`, width: 1080 })).toBe(
      `${ember.url}&width=1080`,
    );
  });
});

function cart(
  lines: { variant: number; quantity: number; size?: string; scentName?: string }[],
): ShopifyCart {
  return {
    id: "gid://shopify/Cart/c1-abc123?key=deadbeef",
    checkoutUrl: "https://checkout.heirloomscents.com/cart/c/c1-abc123?key=deadbeef",
    totalQuantity: lines.reduce((s, l) => s + l.quantity, 0),
    cost: { subtotalAmount: usd("96.0") },
    lines: {
      nodes: lines.map((l) => ({
        id: `gid://shopify/CartLine/${String(l.variant)}?cart=c1-abc123`,
        quantity: l.quantity,
        cost: { amountPerQuantity: usd("48.0"), totalAmount: usd(String(48 * l.quantity)) },
        merchandise: {
          id: `gid://shopify/ProductVariant/${String(l.variant)}`,
          selectedOptions: [
            scent(l.scentName ?? "Saffron Amber"),
            ...(l.size === undefined ? [size("50 mL")] : l.size ? [size(l.size)] : []),
          ],
          product: { title: "Eau de Parfum" },
        },
      })),
    },
  };
}

describe("the cart the page may see", () => {
  it("carries neither the cart id nor the checkout URL", () => {
    const view = toCartView(cart([{ variant: 1, quantity: 2 }]));
    const json = JSON.stringify(view);
    expect(json).not.toContain("gid://shopify/Cart/");
    expect(json).not.toContain("key=");
    expect(json).not.toContain("checkout");
    expect(view).toMatchObject({
      totalQuantity: 2,
      subtotal: "$96.00",
      volumeMl: 100,
      lines: [
        {
          variantId: "gid://shopify/ProductVariant/1",
          name: "Saffron Amber",
          sizeLabel: "50 mL",
          quantity: 2,
          unitPrice: "$48.00",
          lineTotal: "$96.00",
        },
      ],
    });
  });

  it("counts the cart's volume, and treats an unreadable size as a full parcel", () => {
    expect(
      cartVolumeMl(
        cart([
          { variant: 1, quantity: 2 },
          { variant: 2, quantity: 1 },
        ]),
      ),
    ).toBe(150);
    expect(Number.isNaN(cartVolumeMl(cart([{ variant: 1, quantity: 1, size: "" }])))).toBe(true);
    expect(toCartView(cart([{ variant: 1, quantity: 1, size: "" }]))?.volumeMl).toBe(MAX_ORDER_ML);
  });

  it("finds a line by its variant, never by Shopify's line id", () => {
    const c = cart([
      { variant: 1, quantity: 1 },
      { variant: 2, quantity: 1 },
    ]);
    expect(lineFor(c, "gid://shopify/ProductVariant/2")?.id).toContain("CartLine/2");
    expect(lineFor(c, "gid://shopify/ProductVariant/9")).toBeUndefined();
    expect(quantityOf(c, "gid://shopify/ProductVariant/2")).toBe(1);
    expect(quantityOf(c, "gid://shopify/ProductVariant/9")).toBe(0);
  });

  it("leaves out a line Shopify has sold out, which it keeps at quantity 0", () => {
    const c = cart([
      { variant: 1, quantity: 0, scentName: "Saffron Amber" },
      { variant: 2, quantity: 1, scentName: "Citrus Rose" },
    ]);
    const view = toCartView(c);
    expect(view?.lines.map((l) => l.name)).toEqual(["Citrus Rose"]);
    expect(view).toMatchObject({ totalQuantity: 1, volumeMl: 50 });
  });

  it("reads one bottle's volume from its size, so a line at 0 still has one", () => {
    const [sold] = cart([{ variant: 1, quantity: 0 }]).lines.nodes;
    if (!sold) throw new Error("no line");
    expect(bottleVolumeMl(sold)).toBe(50);
    expect(lineVolumeMl(sold)).toBe(0);
    // Holding nothing, an unreadable size can't make the cart's volume unknown.
    expect(cartVolumeMl(cart([{ variant: 1, quantity: 0, size: "" }]))).toBe(0);
  });

  it("names the other bottles Shopify sold out during a change, and only those", () => {
    const c = cart([
      { variant: 1, quantity: 0, scentName: "Saffron Amber" },
      { variant: 2, quantity: 0, scentName: "Citrus Rose" },
      { variant: 3, quantity: 1, scentName: "Ivory Petals" },
    ]);
    const warn = (variant: number) => ({
      code: "MERCHANDISE_OUT_OF_STOCK",
      message: "sold out",
      target: `gid://shopify/CartLine/${String(variant)}?cart=c1-abc123`,
    });
    const answer: CartPayload = {
      cart: c,
      userErrors: [],
      warnings: [
        warn(1),
        warn(2),
        warn(3),
        { code: "MERCHANDISE_NOT_ENOUGH_STOCK", message: "low", target: "x" },
      ],
    };
    // Not the bottle being changed (2), nor a line still holding bottles (3).
    expect(soldOutElsewhere(answer, "gid://shopify/ProductVariant/2")).toEqual(["Saffron Amber"]);
    expect(soldOutElsewhere({ ...answer, cart: null }, "x")).toEqual([]);
  });

  it("gives the size of a sold-out bottle when another size of the scent stays", () => {
    const answer: CartPayload = {
      cart: cart([
        { variant: 1, quantity: 0, scentName: "Saffron Amber", size: "50 mL" },
        { variant: 2, quantity: 1, scentName: "Saffron Amber", size: "30 mL" },
        { variant: 3, quantity: 1, scentName: "Citrus Rose" },
      ]),
      userErrors: [],
      warnings: [
        {
          code: "MERCHANDISE_OUT_OF_STOCK",
          message: "sold out",
          target: "gid://shopify/CartLine/1?cart=c1-abc123",
        },
      ],
    };
    expect(soldOutElsewhere(answer, "gid://shopify/ProductVariant/3")).toEqual([
      "Saffron Amber (50 mL)",
    ]);
  });

  it("is null when there is no cart", () => {
    expect(toCartView(null)).toBeNull();
  });
});

describe("Shopify's answers in the site's words", () => {
  const payload = (codes: { warnings?: string[]; errors?: (string | null)[] }): CartPayload => ({
    cart: null,
    warnings: (codes.warnings ?? []).map((code) => ({ code, message: code, target: "x" })),
    userErrors: (codes.errors ?? []).map((code) => ({ code, field: null, message: String(code) })),
  });

  it("words the stock and availability codes, from warnings and errors alike", () => {
    expect(payloadMessage(payload({ warnings: ["MERCHANDISE_NOT_ENOUGH_STOCK"] }))).toBe(
      ORDER_COPY.messages.notEnoughStock,
    );
    expect(payloadMessage(payload({ warnings: ["MERCHANDISE_OUT_OF_STOCK"] }))).toBe(
      ORDER_COPY.messages.soldOut,
    );
    expect(payloadMessage(payload({ errors: ["MERCHANDISE_NOT_APPLICABLE"] }))).toBe(
      ORDER_COPY.messages.gone,
    );
    expect(payloadMessage(payload({ errors: ["INVALID_MERCHANDISE_LINE"] }))).toBe(
      ORDER_COPY.messages.lineGone,
    );
  });

  it("falls back to a generic message for an error it has no words for", () => {
    expect(payloadMessage(payload({ errors: ["INVALID"] }))).toBe(ORDER_COPY.messages.generic);
    expect(payloadMessage(payload({ errors: [null] }))).toBe(ORDER_COPY.messages.generic);
  });

  it("says nothing for a clean answer", () => {
    expect(payloadMessage(payload({}))).toBeNull();
  });

  it("names the codes it has no words for, for the log", () => {
    expect(
      unrecognisedCodes(
        payload({
          warnings: ["MERCHANDISE_NOT_ENOUGH_STOCK", "DISCOUNT_NOT_FOUND"],
          errors: [null],
        }),
      ),
    ).toEqual(["DISCOUNT_NOT_FOUND", "(no code)"]);
  });
});

describe("ids, URLs and addresses", () => {
  it("accepts a real cart id and nothing that merely looks like one", () => {
    expect(
      cartIdSchema.safeParse("gid://shopify/Cart/c1-7a2abe82733a34e84aa4?key=d7d5e1f4c7c2").success,
    ).toBe(true);
    expect(cartIdSchema.safeParse("gid://shopify/Cart/c1-7a2abe82733a34e84aa4").success).toBe(
      false,
    );
    expect(cartIdSchema.safeParse("gid://shopify/Cart/x?key=1&evil=2").success).toBe(false);
    expect(cartIdSchema.safeParse(`gid://shopify/Cart/${"a".repeat(600)}?key=1`).success).toBe(
      false,
    );
  });

  it("checks the add and change forms, ignoring anything extra", () => {
    expect(
      addToCartFormSchema.safeParse({ variantId: "gid://shopify/ProductVariant/1", quantity: "2" })
        .data,
    ).toEqual({ variantId: "gid://shopify/ProductVariant/1", quantity: 2 });
    expect(
      addToCartFormSchema.safeParse({ variantId: "gid://shopify/ProductVariant/1", quantity: "0" })
        .success,
    ).toBe(false);
    expect(addToCartFormSchema.safeParse({ variantId: "1", quantity: "1" }).success).toBe(false);
    expect(
      changeLineFormSchema.safeParse({
        intent: "remove",
        variantId: "gid://shopify/ProductVariant/1",
        cartId: "gid://shopify/Cart/c1-x?key=y",
      }).data,
    ).toEqual({ intent: "remove", variantId: "gid://shopify/ProductVariant/1" });
    expect(
      changeLineFormSchema.safeParse({
        intent: "update",
        variantId: "gid://shopify/ProductVariant/1",
      }).success,
    ).toBe(false);
  });

  it("sends a buyer only to https, and never to this site", () => {
    const opts = { siteHost: "heirloomscents.com", allowLoopbackHttp: false };
    expect(
      isAcceptableCheckoutUrl("https://checkout.heirloomscents.com/cart/c/x?key=y", opts),
    ).toBe(true);
    expect(isAcceptableCheckoutUrl("https://heirloom.myshopify.com/cart/c/x?key=y", opts)).toBe(
      true,
    );
    expect(isAcceptableCheckoutUrl("https://heirloomscents.com/cart/c/x?key=y", opts)).toBe(false);
    expect(isAcceptableCheckoutUrl("https://www.heirloomscents.com/cart/c/x", opts)).toBe(false);
    expect(isAcceptableCheckoutUrl("http://heirloom.myshopify.com/cart/c/x", opts)).toBe(false);
    expect(isAcceptableCheckoutUrl("javascript:alert(1)", opts)).toBe(false);
    expect(isAcceptableCheckoutUrl("not a url", opts)).toBe(false);
    expect(isAcceptableCheckoutUrl("http://127.0.0.1:3102/cart/c/x", opts)).toBe(false);
    expect(
      isAcceptableCheckoutUrl("http://127.0.0.1:3102/cart/c/x", {
        ...opts,
        allowLoopbackHttp: true,
      }),
    ).toBe(true);
  });

  it("passes on only a public buyer address", () => {
    expect(isPublicIp("203.0.113.9")).toBe(true);
    expect(isPublicIp("2001:4860:4860::8888")).toBe(true);
    for (const local of [
      "127.0.0.1",
      "10.1.2.3",
      "192.168.0.4",
      "172.16.0.1",
      "169.254.1.1",
      "100.64.0.1",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "nonsense",
      "",
    ]) {
      expect(isPublicIp(local), local).toBe(false);
    }
  });

  it("redacts cart ids and keys from anything logged", () => {
    expect(
      redact(
        'bad cart "gid://shopify/Cart/c1-abc?key=deadbeef" at https://x/cart/c/c1-abc?key=deadbeef',
      ),
    ).toBe(
      'bad cart "gid://shopify/Cart/[redacted]?key=[redacted]" at https://x/cart/c/c1-abc?key=[redacted]',
    );
  });
});
