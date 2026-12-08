// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { standInBase } from "@/lib/stand-in";

/*
 * The test-only API overrides both integrations share: a stand-in on this
 * machine is used, and nothing else, so neither token can be sent away.
 */

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("standInBase", () => {
  it("takes a loopback address with a port, without a trailing slash", () => {
    vi.stubEnv("VERCEL", "");
    expect(standInBase("http://127.0.0.1:3101")).toBe("http://127.0.0.1:3101");
    expect(standInBase(" http://localhost:3102/ ")).toBe("http://localhost:3102");
  });

  it("refuses any other address", () => {
    vi.stubEnv("VERCEL", "");
    for (const value of [
      "https://attacker.example",
      "http://attacker.example:3101",
      "https://127.0.0.1:3101",
      "http://127.0.0.1",
      "http://127.0.0.1:3101/api",
      "http://user@127.0.0.1:3101",
      "http://127.0.0.1.attacker.example:3101",
    ]) {
      expect(standInBase(value), value).toBeNull();
    }
  });

  it("is null when unset or blank", () => {
    expect(standInBase(undefined)).toBeNull();
    expect(standInBase("")).toBeNull();
    expect(standInBase("   ")).toBeNull();
  });

  it("is never used on Vercel, even for a loopback address", () => {
    vi.stubEnv("VERCEL", "1");
    expect(standInBase("http://127.0.0.1:3101")).toBeNull();
  });
});
