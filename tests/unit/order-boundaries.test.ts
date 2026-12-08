// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Where the Shopify token may live, checked in the source.
 *
 * scripts/audit-bundle.mjs checks the built client chunks for secret names,
 * but it can't see a NEXT_PUBLIC_ value (that is copied in as the value, not
 * the name) or a token read somewhere it shouldn't be. These can.
 */

const CONFIG = "src/features/order/lib/config.ts";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(entry) ? [path] : [];
  });
}

const files = sources("src").map((path) => ({
  path: relative(".", path),
  text: readFileSync(path, "utf8"),
}));

describe("the Shopify token's boundary", () => {
  it("is named in exactly one module, so no other code can read it by any route", () => {
    // By name, not by read pattern: destructuring process.env or aliasing it
    // would slip past a pattern, but the variable's name still has to appear.
    const names = /SHOPIFY_(STORE_DOMAIN|STOREFRONT_PRIVATE_TOKEN|STOREFRONT_API_BASE)\b/;
    expect(files.filter((f) => names.test(f.text)).map((f) => f.path)).toEqual([CONFIG]);
  });

  it("never gets a NEXT_PUBLIC_ name, which would copy it into the browser", () => {
    expect(files.filter((f) => f.text.includes("NEXT_PUBLIC_SHOPIFY")).map((f) => f.path)).toEqual(
      [],
    );
  });

  it("can't reach the browser through next.config either", () => {
    const config = readFileSync("next.config.ts", "utf8");
    // `env` in next.config inlines values into client code; NEXT_PUBLIC_ does the same.
    expect(config).not.toMatch(/^\s*env\s*:/m);
    expect(config).not.toMatch(/NEXT_PUBLIC_\w*(TOKEN|SECRET|PRIVATE|KEY)/);
  });

  it("keeps the server-only modules out of the layout shell, which client components import", () => {
    const serverOnly = /features\/order\/lib\/(config|shopify-api|session|storefront)\b/;
    const shell = files.filter(
      (f) => f.path.startsWith("src/components/layout/") || f.path.startsWith("src/content/"),
    );
    expect(shell.filter((f) => serverOnly.test(f.text)).map((f) => f.path)).toEqual([]);
  });

  it("marks every module that touches the token or a cart id as server-only", () => {
    for (const path of [
      CONFIG,
      "src/features/order/lib/shopify-api.ts",
      "src/features/order/lib/session.ts",
      "src/features/order/lib/storefront.ts",
    ]) {
      expect(readFileSync(path, "utf8").startsWith('import "server-only";'), path).toBe(true);
    }
  });
});
