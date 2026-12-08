// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { isShopConfigured, readShopConfig, shopConfigProblem } from "@/features/order/lib/config";

/*
 * The two Vercel values the shop needs. Pasted as Shopify shows them — with or
 * without https:// and a trailing slash — and refused when they can't work.
 */

afterEach(() => {
  vi.unstubAllEnvs();
});

function setShop(domain: string, token: string) {
  vi.stubEnv("SHOPIFY_STORE_DOMAIN", domain);
  vi.stubEnv("SHOPIFY_STOREFRONT_PRIVATE_TOKEN", token);
  vi.stubEnv("SHOPIFY_STOREFRONT_API_BASE", "");
  vi.stubEnv("VERCEL", "");
}

describe("the shop's configuration", () => {
  it("is closed, and says so quietly, before either value is set", () => {
    setShop("", "");
    expect(isShopConfigured()).toBe(false);
    expect(shopConfigProblem()).toEqual({
      kind: "unset",
      message: "SHOPIFY_STORE_DOMAIN and SHOPIFY_STOREFRONT_PRIVATE_TOKEN not set",
    });
  });

  it("names whichever value is missing", () => {
    setShop("heirloom.myshopify.com", "");
    expect(shopConfigProblem()?.message).toBe("SHOPIFY_STOREFRONT_PRIVATE_TOKEN not set");
    setShop("", "token");
    expect(shopConfigProblem()?.message).toBe("SHOPIFY_STORE_DOMAIN not set");
  });

  it("accepts the store's address however it was pasted", () => {
    for (const pasted of [
      "heirloom-scents.myshopify.com",
      " https://Heirloom-Scents.myshopify.com/ ",
      "http://heirloom-scents.myshopify.com//",
    ]) {
      setShop(pasted, " shpss_token ");
      expect(readShopConfig()).toEqual({
        domain: "heirloom-scents.myshopify.com",
        token: "shpss_token",
        endpoint: "https://heirloom-scents.myshopify.com/api/2026-10/graphql.json",
        standIn: false,
      });
    }
  });

  it("refuses the site's own domain or any other address, without echoing the token", () => {
    for (const wrong of [
      "heirloomscents.com",
      "checkout.heirloomscents.com",
      "admin.shopify.com/store/heirloom",
      "heirloom.myshopify.com.evil.com",
    ]) {
      setShop(wrong, "secret-token");
      expect(isShopConfigured(), wrong).toBe(false);
      const problem = shopConfigProblem();
      expect(problem?.kind).toBe("malformed");
      expect(problem?.message).toContain("SHOPIFY_STORE_DOMAIN");
      expect(problem?.message).not.toContain("secret-token");
    }
  });

  it("never logs the token when the two values are swapped", () => {
    setShop("shpss_0123456789abcdef", "heirloom.myshopify.com");
    const problem = shopConfigProblem();
    expect(problem?.kind).toBe("malformed");
    expect(problem?.message).not.toContain("shpss_0123456789abcdef");
    expect(problem?.message).toContain("check the two values aren't swapped");
  });

  it("still names an ordinary wrong address, so the log says what was pasted", () => {
    setShop("heirloomscents.com", "token");
    expect(shopConfigProblem()?.message).toContain('"heirloomscents.com"');
  });

  it("refuses a token pasted with a line break or space inside it, without printing it", () => {
    for (const token of ["shpss_abc\ndef", "shpss_abc def"]) {
      setShop("heirloom.myshopify.com", token);
      expect(isShopConfigured()).toBe(false);
      expect(shopConfigProblem()).toEqual({
        kind: "malformed",
        message:
          "SHOPIFY_STOREFRONT_PRIVATE_TOKEN contains spaces or line breaks — copy it again from Shopify",
      });
    }
  });

  it("uses the local stand-in only on a loopback address, and never on Vercel", () => {
    setShop("heirloom-e2e.myshopify.com", "e2e-token");
    vi.stubEnv("SHOPIFY_STOREFRONT_API_BASE", "http://127.0.0.1:3102/");
    expect(readShopConfig()).toMatchObject({
      endpoint: "http://127.0.0.1:3102/api/2026-10/graphql.json",
      standIn: true,
    });

    vi.stubEnv("SHOPIFY_STOREFRONT_API_BASE", "https://attacker.example");
    expect(readShopConfig()).toMatchObject({
      endpoint: "https://heirloom-e2e.myshopify.com/api/2026-10/graphql.json",
      standIn: false,
    });

    vi.stubEnv("SHOPIFY_STOREFRONT_API_BASE", "http://127.0.0.1:3102");
    vi.stubEnv("VERCEL", "1");
    expect(readShopConfig()?.standIn).toBe(false);
  });
});
