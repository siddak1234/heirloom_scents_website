/*
 * The six Storefront API operations the order page uses.
 *
 * Plain strings with no imports, so they can be checked against Shopify's
 * published schema outside the app. All six were validated against the
 * 2026-10 Storefront API schema when this file was written.
 *
 * The version is pinned rather than "latest": queries are written against one
 * schema, and a version change should be a deliberate, tested edit. Shopify
 * serves each stable version for twelve months — 2026-10 until 2027-10-16.
 * After that it silently answers with the oldest version it still supports;
 * shopify-api.ts logs a warning when the response's version differs.
 */

export const STOREFRONT_API_VERSION = "2026-10";

const CART_FIELDS = /* GraphQL */ `
  fragment OrderCart on Cart {
    id
    checkoutUrl
    totalQuantity
    cost {
      subtotalAmount {
        amount
        currencyCode
      }
    }
    lines(first: 100) {
      nodes {
        id
        quantity
        cost {
          amountPerQuantity {
            amount
            currencyCode
          }
          totalAmount {
            amount
            currencyCode
          }
        }
        merchandise {
          ... on ProductVariant {
            id
            selectedOptions {
              name
              value
            }
            product {
              title
            }
          }
        }
      }
    }
  }
`;

const PAYLOAD_FIELDS = /* GraphQL */ `
  cart {
    ...OrderCart
  }
  userErrors {
    code
    field
    message
  }
  warnings {
    code
    message
    target
  }
`;

/**
 * Every product published to this storefront, with its variants. A variant's
 * image is its own photo, or — Shopify fills it in — the product's main one,
 * its featuredImage.
 */
export const ORDER_PRODUCTS_QUERY = /* GraphQL */ `
  query OrderProducts {
    products(first: 50) {
      pageInfo {
        hasNextPage
      }
      nodes {
        title
        featuredImage {
          url
        }
        variants(first: 100) {
          pageInfo {
            hasNextPage
          }
          nodes {
            id
            availableForSale
            price {
              amount
              currencyCode
            }
            selectedOptions {
              name
              value
            }
            image {
              url
              altText
              width
              height
            }
          }
        }
      }
    }
  }
`;

export const ORDER_CART_QUERY = /* GraphQL */ `
  query OrderCart($id: ID!) {
    cart(id: $id) {
      ...OrderCart
    }
  }
  ${CART_FIELDS}
`;

export const ORDER_CART_CREATE_MUTATION = /* GraphQL */ `
  mutation OrderCartCreate($lines: [CartLineInput!]!) {
    cartCreate(input: { lines: $lines, buyerIdentity: { countryCode: US } }) {
      ${PAYLOAD_FIELDS}
    }
  }
  ${CART_FIELDS}
`;

export const ORDER_CART_LINES_ADD_MUTATION = /* GraphQL */ `
  mutation OrderCartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) {
    cartLinesAdd(cartId: $cartId, lines: $lines) {
      ${PAYLOAD_FIELDS}
    }
  }
  ${CART_FIELDS}
`;

export const ORDER_CART_LINES_UPDATE_MUTATION = /* GraphQL */ `
  mutation OrderCartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
    cartLinesUpdate(cartId: $cartId, lines: $lines) {
      ${PAYLOAD_FIELDS}
    }
  }
  ${CART_FIELDS}
`;

export const ORDER_CART_LINES_REMOVE_MUTATION = /* GraphQL */ `
  mutation OrderCartLinesRemove($cartId: ID!, $lineIds: [ID!]!) {
    cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
      ${PAYLOAD_FIELDS}
    }
  }
  ${CART_FIELDS}
`;
