/*
 * The end-to-end suite runs local stand-ins for Calendly's and Shopify's APIs
 * (tests/mocks), and each integration reads a test-only variable pointing at
 * its stand-in — named in the one module that reads that integration's
 * settings. Both send their token with every request, so an override must
 * never reach anywhere but this machine.
 */

const LOOPBACK_BASE = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

/**
 * A stand-in's base URL from a test-only variable, or null to use the real
 * API. Honoured only for a loopback address and never on Vercel, so a stray
 * value can't send a token anywhere else.
 */
export function standInBase(value: string | undefined): string | null {
  const base = value?.trim().replace(/\/+$/, "");
  if (!base) return null;
  return LOOPBACK_BASE.test(base) && !process.env.VERCEL ? base : null;
}
