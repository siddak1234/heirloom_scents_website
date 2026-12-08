// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  cartCreateDataSchema,
  cartDataSchema,
  cartLinesAddDataSchema,
  cartLinesRemoveDataSchema,
  cartLinesUpdateDataSchema,
  productsDataSchema,
} from "@/features/order/lib/storefront";
import {
  ORDER_CART_CREATE_MUTATION,
  ORDER_CART_LINES_ADD_MUTATION,
  ORDER_CART_LINES_REMOVE_MUTATION,
  ORDER_CART_LINES_UPDATE_MUTATION,
  ORDER_CART_QUERY,
  ORDER_PRODUCTS_QUERY,
} from "@/features/order/lib/storefront-queries";

/*
 * Every field a response schema needs must be asked for in its operation.
 * Shopify leaves out what a query doesn't name, and the schema then refuses
 * the whole answer — but the end-to-end stand-in answers with every field
 * whatever it is asked, so only this test notices a field dropped from a
 * query. (The queries themselves are checked against Shopify's published
 * schema separately, when they change.)
 */

function fieldsOf(schema: z.ZodType): string[] {
  if (schema instanceof z.ZodNullable || schema instanceof z.ZodOptional) {
    return fieldsOf(schema.unwrap() as z.ZodType);
  }
  if (schema instanceof z.ZodArray) return fieldsOf(schema.element as z.ZodType);
  if (schema instanceof z.ZodObject) {
    return Object.entries(schema.shape as Record<string, z.ZodType>).flatMap(([key, value]) => [
      key,
      ...fieldsOf(value),
    ]);
  }
  return [];
}

const OPERATIONS = [
  ["OrderProducts", productsDataSchema, ORDER_PRODUCTS_QUERY],
  ["OrderCart", cartDataSchema, ORDER_CART_QUERY],
  ["OrderCartCreate", cartCreateDataSchema, ORDER_CART_CREATE_MUTATION],
  ["OrderCartLinesAdd", cartLinesAddDataSchema, ORDER_CART_LINES_ADD_MUTATION],
  ["OrderCartLinesUpdate", cartLinesUpdateDataSchema, ORDER_CART_LINES_UPDATE_MUTATION],
  ["OrderCartLinesRemove", cartLinesRemoveDataSchema, ORDER_CART_LINES_REMOVE_MUTATION],
] as const;

describe("the Storefront operations", () => {
  it.each(OPERATIONS)("%s asks for every field its schema needs", (_name, schema, query) => {
    const fields = fieldsOf(schema);
    expect(fields.length).toBeGreaterThan(3);
    const missing = fields.filter((field) => !new RegExp(`\\b${field}\\b`).test(query));
    expect(missing).toEqual([]);
  });
});
