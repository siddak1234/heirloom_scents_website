import { SITE } from "@/content/site";
import { readShopConfig } from "@/features/order/lib/config";
import { fitsOneParcel } from "@/features/order/lib/parcel";
import { buyerIp, clearCartId, readCartId } from "@/features/order/lib/session";
import { getCart } from "@/features/order/lib/shopify-api";
import { cartVolumeMl, isAcceptableCheckoutUrl, redact } from "@/features/order/lib/storefront";
import type { CheckoutNotice } from "@/features/order/schema";

/*
 * The hand-off to Shopify's checkout.
 *
 * The Checkout button is a plain link here, not a form: a navigation needs no
 * Content-Security-Policy change, while a form's redirect would be checked
 * against form-action 'self'. The cart is re-read from Shopify so the checkout
 * URL is current, the one-parcel limit is checked once more, and the URL is
 * checked before the buyer is sent to it.
 */

const SITE_HOST = new URL(SITE.url).hostname;

/**
 * A 303 that is never cached. Cookies set through cookies() are added to it by
 * Next. The way back to /order is a relative Location, which the browser
 * resolves against the address it actually used — request.url can carry a
 * different host behind a proxy, which would also drop the cart cookie.
 */
function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

function backToOrder(notice?: CheckoutNotice): Response {
  return seeOther(notice ? `/order?checkout=${notice}` : "/order");
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "(not a URL)";
  }
}

export async function GET() {
  const config = readShopConfig();
  if (!config) return backToOrder();

  const cartId = await readCartId();
  if (!cartId) return backToOrder("cart-empty");

  try {
    const cart = await getCart(cartId, await buyerIp());
    if (!cart) {
      // Expired, or already checked out — Shopify deletes a cart once it's paid for.
      await clearCartId();
      return backToOrder("cart-empty");
    }
    if (cart.totalQuantity === 0) return backToOrder("cart-empty");
    // Two tabs can each pass their own check; this is the one that counts.
    if (!fitsOneParcel(cartVolumeMl(cart))) return backToOrder("over-limit");

    if (
      !isAcceptableCheckoutUrl(cart.checkoutUrl, {
        siteHost: SITE_HOST,
        allowLoopbackHttp: config.standIn,
      })
    ) {
      console.error(
        `[order] Refused a checkout URL on ${hostOf(cart.checkoutUrl)}. It must be https and must not be ${SITE_HOST} — if heirloomscents.com is connected to Shopify as its primary domain, make checkout.heirloomscents.com or the myshopify.com address primary instead.`,
      );
      return backToOrder("checkout-failed");
    }

    return seeOther(cart.checkoutUrl);
  } catch (error) {
    console.error(
      `[order] Checkout failed: ${redact(error instanceof Error ? error.message : String(error))}`,
    );
    return backToOrder("checkout-failed");
  }
}
