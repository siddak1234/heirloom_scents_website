import { ORDER_RULES } from "@/content/order";

/*
 * The one-parcel rule, in millilitres. Shared by the server, which enforces it,
 * and the page, which only uses it to offer quantities that would pass.
 */

const ML_PER_FL_OZ = 29.5735295625;

/** The most perfume one order may hold. */
export const MAX_ORDER_ML = ORDER_RULES.maxParcelFlOz * ML_PER_FL_OZ;

/** Rounding slack, so 16 fl oz of bottles labelled in mL is not refused by a hair. */
const ML_TOLERANCE = 0.05;

/** A whole number or a decimal (".5" too). Millilitres are only ever written so. */
const DECIMAL = String.raw`\d*\.\d+|\d+`;
/** Ounces may also be a fraction ("1/2") or a mixed number ("1 1/2", or "1-1/2"). */
const OUNCES = String.raw`\d+(?:\s+|\s*[-–]\s*)\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|${DECIMAL}`;
/** An amount can't begin partway through a number. */
const BEFORE = String.raw`(^|[^\d.])`;
const UNITS = [
  { pattern: new RegExp(String.raw`${BEFORE}(${DECIMAL})\s*ml\b`, "gi"), ml: 1 },
  {
    pattern: new RegExp(String.raw`${BEFORE}(${OUNCES})\s*(?:fl\.?\s*)?oz\b`, "gi"),
    ml: ML_PER_FL_OZ,
  },
];
/**
 * A sum ("50 mL + 50 mL") or a size per bottle ("10 mL each", "2 mL ea.",
 * "10 mL per vial", "50 mL/pcs") is never one bottle.
 */
const SEVERAL = /[+&＋＆]|\b(?:each|ea|per|apiece|piece|pcs?)\b/i;
/** A period between a word and a figure ("Vol.50ml") is not a decimal point. */
const GLUED = /\p{L}\.\d/u;
/** Marks where a reading was, so the text between two of them can be checked. */
const MARK = "\u0001";
/** All that may stand between one size in mL and the same size in oz, besides punctuation. */
const SAME_SIZE_WORDS = /\b(?:or|approx(?:imately)?)\b\.?/gi;
/**
 * How far the two units may differ and still name one bottle, with the ounces
 * rounded as labels round them ("50 mL / 1.6 fl oz"). The larger counts.
 */
const SAME_SIZE = 1.2;
/** The fractions an ounce is written in: halves to sixteenths. */
const OUNCE_DENOMINATORS = new Set([2, 3, 4, 8, 16]);

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

function amount(text: string): number {
  const fraction = /^(?:(\d+)(?:\s+|\s*[-–]\s*))?(\d+)\s*\/\s*(\d+)$/.exec(text);
  if (!fraction) return Number(text);
  const [, whole = "0", topText = "", bottomText = ""] = fraction;
  const top = Number(topText);
  const bottom = Number(bottomText);
  // Proper and in lowest terms: "30/50" or "4/8" is a pair of sizes, not a fraction.
  if (!(top > 0 && top < bottom) || gcd(top, bottom) !== 1 || !OUNCE_DENOMINATORS.has(bottom)) {
    return Number.NaN;
  }
  return Number(whole) + top / bottom;
}

/**
 * Reads one bottle's size: "50 mL", "50ml", "1.7 oz", "3.4 fl oz", ".5 oz",
 * "1/2 oz", "1-1/2 oz", or the same size in both units side by side
 * ("1.7 oz / 50 mL").
 *
 * Returns null for anything else — the parcel limit cannot be checked for a
 * bottle whose size is unknown, so such a bottle is not offered. That
 * includes anything that may be more than one bottle — "5 x 2 mL",
 * "50 mL + 50 mL", "50 mL, 50 mL", "30/50 mL", "10 mL each", "50 mL Eau de
 * Parfum and 1.7 oz Body Mist" — and any figure that isn't plainly part of a
 * size: a range, a decimal comma ("1,7 oz"), "½", "Vol.50ml". Read as one
 * bottle, those would let an order past the limit.
 *
 * Where a label gives the size in both units, the larger reading counts, so
 * the limit can only ever be cautious.
 */
export function parseVolumeMl(label: string): number | null {
  if (SEVERAL.test(label) || GLUED.test(label)) return null;
  const readings: number[] = [];
  let rest = label;
  for (const unit of UNITS) {
    let found = 0;
    rest = rest.replace(unit.pattern, (_whole, before: string, figure: string) => {
      found += 1;
      readings.push(amount(figure) * unit.ml);
      return `${before}${MARK}`;
    });
    // One bottle has one size in each unit; a unit given twice is two bottles.
    if (found > 1) return null;
  }
  const parts = rest.split(MARK);
  // Words between the two readings make them two things, not one bottle in
  // two units.
  if (parts.length === 3 && /\p{L}/u.test((parts[1] ?? "").replace(SAME_SIZE_WORDS, ""))) {
    return null;
  }
  // Anything numeric left unread — "½", a full-width digit — or a unit left
  // without its figure means part of the size went unread.
  const leftover = parts.join("");
  if (readings.length === 0 || /\p{N}/u.test(leftover) || /\b(?:ml|oz)\b/i.test(leftover)) {
    return null;
  }
  const largest = Math.max(...readings);
  const smallest = Math.min(...readings);
  // The two units must name one size, not two sizes.
  if (!Number.isFinite(largest) || !(smallest > 0) || largest > smallest * SAME_SIZE) return null;
  return largest;
}

export function fitsOneParcel(volumeMl: number): boolean {
  return volumeMl <= MAX_ORDER_ML + ML_TOLERANCE;
}

/** How many more bottles of `bottleMl` fit alongside `cartMl` already in the cart. */
export function maxAddable(cartMl: number, bottleMl: number): number {
  if (!(bottleMl > 0) || !Number.isFinite(cartMl)) return 0;
  return Math.max(0, Math.floor((MAX_ORDER_ML + ML_TOLERANCE - cartMl) / bottleMl));
}
