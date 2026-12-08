// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

/*
 * The security headers, exactly. Every outside origin the site admits is
 * listed here, so widening the policy has to change this test on purpose.
 */

function headersFor(proto: "http" | "https") {
  const request = new NextRequest("http://127.0.0.1:3000/order", {
    headers: { "x-forwarded-proto": proto },
  });
  return proxy(request).headers;
}

function directives(headers: Headers): Record<string, string[]> {
  const policy = headers.get("Content-Security-Policy") ?? "";
  return Object.fromEntries(
    policy
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name = "", ...sources]) => [name, sources]),
  );
}

describe("the Content-Security-Policy", () => {
  it("admits Calendly's widget and Shopify's photo CDN, and nothing else from outside", () => {
    expect(directives(headersFor("http"))).toEqual({
      "default-src": ["'self'"],
      "script-src": ["'self'", "'unsafe-inline'", "https://assets.calendly.com"],
      "style-src": ["'self'", "'unsafe-inline'", "https://assets.calendly.com"],
      "img-src": [
        "'self'",
        "data:",
        "blob:",
        "https://assets.calendly.com",
        "https://cdn.shopify.com",
      ],
      "font-src": ["'self'", "data:"],
      "connect-src": ["'self'"],
      "form-action": ["'self'"],
      "frame-src": ["https://calendly.com"],
      "frame-ancestors": ["'none'"],
      "base-uri": ["'self'"],
      "object-src": ["'none'"],
    });
  });

  it("upgrades subresources, and sends HSTS, only over TLS", () => {
    const secure = headersFor("https");
    expect(directives(secure)["upgrade-insecure-requests"]).toEqual([]);
    expect(secure.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );

    const plain = headersFor("http");
    expect(directives(plain)).not.toHaveProperty("upgrade-insecure-requests");
    expect(plain.has("Strict-Transport-Security")).toBe(false);
  });
});

describe("the other security headers", () => {
  it("are set on every response", () => {
    const headers = headersFor("https");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  });
});
